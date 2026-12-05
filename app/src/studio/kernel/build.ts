// The feature-tree interpreter. Rebuilds a Tree feature by feature with
// replicad (OpenCascade), caches every step by tree prefix so an edit only
// recomputes what follows it, and records for every face which feature first
// made it (face provenance) and whether this step made it new / modified it.
//
// Runs unchanged in a Web Worker (the studio) and in Node (evals, tests).
import {
  Blueprints,
  cast,
  deserializeDrawing,
  deserializeShape,
  draw,
  Drawing,
  drawCircle,
  drawPolysides,
  drawRectangle,
  drawRoundedRectangle,
  getOC,
  makeCompound,
  makeCylinder,
  makePlane,
  measureArea,
  measureShapeVolumeProperties,
  Plane,
  sketchCircle,
  sketchRectangle,
  CompoundBlueprint,
  type Blueprint,
  type AnyShape,
  type Face,
  type Shape3D,
} from "replicad"
import type { PickInfo } from "../annotations"
import { ownLook, mergeLook, withoutLooks, hexOf, colorName, isSet, type Appearance, type Look } from "../appearance"
import { mainColor, stepFaceColors } from "./step-colors"
import { componentName, displayName, EMPTY_TREE, OP_NAMES, type EdgeSelector, type Feature, type FeatureOp, type FaceSelector, type PlaneRef, type Point, type SketchShape, type Tree } from "../dsl"
import { num, resolveParams, type Scope } from "../expr"
import { MAX_COUNT } from "../limits"
import { referencesOf } from "../apply"
import { describeError, explain, InputError } from "./errors"
import { agentLang, byAgentLang, ta } from "../../lib/agent-lang"
import { normalizeText, textDrawing } from "./fonts"
import { betweenName, measure, type MeasureResult, type MeasureSpec, type MeasureTarget } from "./measure"
import { closest, narrowSpot, TOUCH } from "./proximity"
import { overlapVolume, Pieces, relation, TooComplex } from "./pieces"
import { bounded, compoundOf, countOf, edgesOf, facesOf, solidsOf } from "./topo"
import { dimensionsOf, type Dim, type Frame, type StepGeom } from "./dims"
import { cylinderAxis, runChecks, type CheckBodies, type CheckResult } from "./check"
import { addLip } from "./lip"
import { coneOf } from "./cone"
import { analyzeSeams, formatSeamsReport, type SeamPart } from "./seams"
import { pathPoints, planeFace, ribTool, splineBeziers, tapered, thinProfile, untilNext } from "./features2"
import { axisSide, polesAtCurveEnds, reach } from "./revolve-profile"
import { stepAscii, zipStore } from "../zip"
import { DrawingJob, MESH_DRAWING_TRIANGLES, PRINCIPAL, type DrawingData, type DrawingPage, type DrawingRequest, type ViewName } from "./drawing"
import { METRIC, standardHole } from "../holes"
import { cutThreads, DEPTH, type ThreadJob } from "./thread"
import { applyMate, applyRigid, axisAngle, FREE, IDENTITY, rotation, type Freedom, type MateGeo, type MateKind, type Rigid } from "./mates"
import { explodeVectors, type ExplodeHint } from "./explode"
import { fastenerShape } from "./fastener-shapes"
import { designation, type FastenerSpec } from "../fasteners"
import { packDisplay, restoreDisplay, placeDisplay, assemblyDisplay, type ComponentDisplay } from "./component-display"
import { classifyFaces, faceSignatures, meshBody, meshEdges, meshFaces, meshShape, type EdgeMesh, type FaceSig, type FaceStatus, type Mesh } from "./mesh"
import {
  axisDir,
  DIRS,
  describeEdge,
  describeFace,
  disposeInfos,
  faceShape,
  edgeInfos,
  faceInfos,
  groupEdgeSelector,
  groupFaceSelector,
  selectEdges,
  selectFaces,
  uniqueEdgeSelector,
  uniqueFaceSelector,
  type EdgeInfo,
  type FaceInfo,
} from "./select"

type V3 = [number, number, number]
type PlaneName = "XY" | "XZ" | "YZ"
type Tool = { tool: Shape3D; mode: "add" | "cut" | "intersect" }

const PLANES: Record<PlaneName, { normal: V3; x: V3; y: V3; axis: 0 | 1 | 2; label: string; en: string }> = {
  XY: { normal: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0], axis: 2, label: "上视基准面", en: "Top plane" },
  XZ: { normal: [0, -1, 0], x: [1, 0, 0], y: [0, 0, 1], axis: 1, label: "前视基准面", en: "Front plane" },
  YZ: { normal: [1, 0, 0], x: [0, 1, 0], y: [0, 0, 1], axis: 0, label: "右视基准面", en: "Right plane" },
}
/** A datum plane's name in the agent's language. */
const planeLabel = (p: PlaneName) => ta(PLANES[p].label, PLANES[p].en)
/** 「3 个面」 / "3 faces": a count in the agent's language (`zh` the measure word and noun). */
const many = (n: number, zh: string, one: string, more = `${one}s`) => ta(`${n} ${zh}`, `${n} ${n === 1 ? one : more}`)
/** Names listed in a message: 「a、b」 / "a, b". */
const listed = (names: string[]) => names.join(ta("、", ", "))
const suppressedBy = (name: string) => ta(`已压缩（它用到的「${name}」被压缩了）`, `Suppressed (“${name}”, which it uses, is suppressed)`)
const moreFaces = (n: number) => ta(`\n…共 ${n} 个面`, `\n…${n} faces in all`)
const moreEdges = (n: number) => ta(`\n…共 ${n} 条边`, `\n…${n} edges in all`)
const lostTarget = () => ta("要量的面或边找不到了", "The face or edge to measure can't be found anymore")
const noSolid = () => ta("还没有实体", "No solid yet")
const noAxis = () => ta("读不出这个圆柱面的轴线", "Can't read this cylinder face's axis")
/** Warnings about the body as a whole, which a step run on one part drops (matched in either language). */
const APART = /不相连的实体|separate solids/
const MISSED = /没有碰到实体|doesn't touch the solid/
/** The part of APART that's news even on one part: the added material doesn't join it. */
const JOIN = /新加的料|The new material/
const AXIS: Record<string, V3> = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const r2 = (x: number) => Math.round(x * 100) / 100
const fmt = (x: number) => String(r2(x))

/**
 * Where a sketch lies: the datum plane it was named after, and its actual frame
 * (sketch x → `x`, y → `y`, extrusion along `normal`). `flipped`: sketched on a
 * face that looks the other way from its datum plane (the back, the bottom…).
 * `custom`: an inclined face or a tilted datum, not an axis-aligned plane.
 */
type ResolvedPlane = { name: PlaneName; origin: V3; x: V3; y: V3; normal: V3; label: string; flipped?: boolean; custom?: boolean }

const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1))

/** `v` turned `deg` degrees about the unit vector `k` (right-hand rule). */
function rotate(v: V3, k: V3, deg: number): V3 {
  const t = (deg * Math.PI) / 180
  const c = Math.cos(t)
  const s = Math.sin(t)
  return add(add(mul(v, c), mul(cross(k, v), s)), mul(k, dot(k, v) * (1 - c)))
}

/** Put a drawing (or blueprint) on a resolved plane, optionally moved to `origin`. */
function sketchOn<T>(d: { sketchOnPlane(p: Plane): T }, p: ResolvedPlane, origin: V3 = p.origin): T {
  const pl = new Plane(origin, p.x, p.normal)
  try {
    return d.sketchOnPlane(pl)
  } finally {
    pl.delete()
  }
}

/**
 * The face or faces a sketch covers. `sketchOnPlane` returns one of three kinds of sketch, and they
 * don't share a name for this: a single outline (Sketch) and a list of regions (Sketches) have
 * `faces()`; a region with holes on its own (CompoundSketch) only has `face()`. Which one comes
 * back depends on what the 2D booleans left: with holes cut one after another it alternates between
 * the last two.
 */
function sketchFaces(sk: unknown): AnyShape {
  const s = sk as { faces?: () => AnyShape; face?: () => AnyShape }
  if (typeof s.faces === "function") return s.faces()
  if (typeof s.face === "function") return s.face()
  throw new Error("sketch has neither faces() nor face()")
}

type Loftable = { loftWith(others: unknown[], config: { ruled: boolean }): Shape3D }

/**
 * An extrusion `d` long with its walls drafted by `angle`. OpenCascade's draft gives up on a solid
 * with a hole or on several solids at once, so each region's outline and each of its holes is
 * drafted on its own, the holes the other way so they open up as the outside closes in (as a
 * moulded part's would), and the holes are then cut out. An outline the draft can't take is lofted
 * to a mitred offset of itself instead: mitred, so straight edges keep sharp corners.
 */
function taperedExtrude(profile: Drawing, angle: number, d: number, plane: ResolvedPlane, origin: V3, dir: V3): Shape3D {
  const shape = (profile as unknown as { innerShape: Blueprint | Blueprints | CompoundBlueprint | null }).innerShape
  const pieces = !shape ? [] : shape instanceof Blueprints ? shape.blueprints : [shape]
  const far = add(origin, mul(dir, d))
  const wall = (bp: Blueprint, a: number, what: string) => {
    const outline = new Drawing(bp)
    const inset = d * Math.tan((a * Math.PI) / 180)
    // The outline at the far end. Asked for up front when the walls close in: the draft happily
    // runs them past each other into a solid that crosses itself.
    const farEnd = () => {
      let end: Drawing | null = null
      try {
        end = outline.offset(-inset, { lineJoinType: "miter" })
      } catch {
        // checked below
      }
      const one = (end as unknown as { innerShape: unknown } | null)?.innerShape
      // Moved in by `inset` all round, it is at least 2 × inset narrower both ways. A circle moved
      // in past its centre comes back as a circle of the leftover radius, which this catches.
      const span = (x: Drawing) => {
        const [lo, hi] = x.boundingBox.bounds
        return [hi[0] - lo[0], hi[1] - lo[1]]
      }
      const shrunk = () => span(end!).every((w, i) => w <= span(outline)[i] - 2 * inset + 1e-6)
      if (!one || one instanceof Blueprints || one instanceof CompoundBlueprint || !shrunk())
        throw new InputError(
          ta(
            `拔模角太大：${what}在拉伸的另一头收没了或断成了几块，减小拔模角或拉伸距离`,
            `Draft angle too big: the ${what} shrinks to nothing or breaks into pieces at the far end of the extrusion. Reduce the draft angle or the extrude distance`,
          ),
        )
      return end!
    }
    const end = inset > 0 ? farEnd() : null
    return tapered(
      () => sketchOn(outline.clone(), plane, origin).extrude(d, { extrusionDirection: dir }) as Shape3D,
      () => sketchOn(outline.clone() as unknown as { sketchOnPlane(p: Plane): Loftable }, plane, origin).loftWith([sketchOn(end ?? farEnd(), plane, far)], { ruled: true }),
      origin,
      plane.x,
      dir,
      a,
    )
  }
  const solids = pieces.map((p) => {
    const [outer, ...holes] = p instanceof CompoundBlueprint ? p.blueprints : [p]
    let solid = wall(outer as Blueprint, angle, ta("轮廓", "outline"))
    for (const h of holes) {
      const tool = wall(h as Blueprint, -angle, ta("孔", "hole"))
      const next = solid.cut(tool)
      solid.delete()
      tool.delete()
      solid = next
    }
    return solid
  })
  if (!solids.length) throw new InputError(ta("草图里没有能拉伸的面", "The sketch has no region to extrude"))
  return solids.length === 1 ? solids[0] : mergeOverlaps(makeCompound(solids) as unknown as Shape3D)
}

export type FeatureResult = {
  id: string
  op: FeatureOp
  name: string
  state: "ok" | "error" | "skipped" | "suppressed"
  summary?: string
  message?: string
  hint?: string
  warnings?: string[]
  /** How many edges / faces a selector picked. */
  selected?: number
  /** Faces this step created and modified. */
  faces?: { new: number; modified: number }
  ms: number
}

export type BodyStats = {
  bbox: [V3, V3]
  size: V3
  volume: number
  centerOfMass: V3
  faces: number
  edges: number
  solids: number
}

export type BuildReport = {
  checksPending?: boolean
  checksError?: string
  params: Record<string, number>
  paramError?: string
  features: FeatureResult[]
  /** Index of the last feature that built. -1 = nothing built. */
  lastOk: number
  body: BodyStats | null
  /** The learner's requirements (`tree.checks`) measured on the latest body. */
  checks?: CheckResult[]
  /** After a split: each part's name, volume and size. */
  parts?: { name: string; volume: number; size: V3 }[]
  /** Reference bodies brought in with `import`. */
  refs?: { id: string; name: string; size: V3 }[]
  /** Exact assembly intersections, reusable only for the identical source/placement content. */
  interferences?: { feature: string; a: string; b: string; volume: number }[]
  /** Steps brought back from the store (StepStore) rather than built. */
  kept?: number
  ms: number
}

/** Actual work completed, not a time estimate. */
export type BuildProgress = { stage: "prepare" | "build" | "mesh" | "checks"; completed: number; total: number; label?: string }
/** `stop`: asked between features; true ends the rebuild with BuildStopped (the steps built so far stay). */
export type BuildHooks = { deferChecks?: boolean; progress?: (p: BuildProgress) => void; preview?: (d: DisplayData) => void; interferences?: BuildReport["interferences"]; stop?: () => boolean }

/** A rebuild ended early because the host asked it to (another part was opened, or the person cancelled). */
export class BuildStopped extends Error {
  constructor() {
    super(ta("加载已取消", "Loading was canceled"))
    this.name = "BuildStopped"
  }
}

/**
 * Where a kernel keeps what its steps built, to bring them back in a later session instead of building
 * them again (the desktop app keeps it on disk; the site has none). Keyed by everything a step's result
 * depends on; a value is a StepRecord or a ChecksRecord. Both calls may throw: the kernel builds then.
 */
export interface StepStore {
  get(key: string): unknown
  put(key: string, value: unknown): void
}

/** A face or edge of a kept mesh by its place in the body (facesOf / edgesOf order): hashes don't outlive the process. */
type KeptMesh = { vertices: Float32Array; normals: Float32Array; triangles: Uint32Array; faceGroups: { start: number; count: number; face: number }[] }
type KeptEdges = { lines: Float32Array; edgeGroups: { start: number; count: number; edge: number }[] }

/** One step as kept in a StepStore: plain data, shapes as B-rep text. */
export type StepRecord = {
  kind: "step"
  result: FeatureResult
  /** The B-rep of the body this step made; null: it passes the body before it through (a sketch, a suppressed step). */
  body: string | null
  origins: string[]
  status: FaceStatus[]
  sigs: FaceSig[]
  /** The body's measurements as far as they were worked out (each takes up to a second on a big body). */
  bounds?: [V3, V3]
  mass?: Mass
  stats?: BodyStats
  /** The display mesh, kept for the last body only. */
  mesh?: KeptMesh
  edges?: KeptEdges
  sketch?: { drawing: string | null; paths: [number, number][][]; plane: ResolvedPlane; lines: Float32Array }
  tools?: { brep: string; mode: Tool["mode"] }[]
  threads?: Thread[]
  geom?: StepGeom
  mainName?: string
}

/** The requirements measured on a kept body; faces and edges by their place in it. */
type ChecksRecord = { kind: "checks"; results: (Omit<CheckResult, "faces" | "edges"> & { faces: number[]; edges: number[] })[] }

/** A shape kept as text until a step needs it: bringing a part back reads only the bodies it uses. */
class LazyShape {
  shape: Shape3D | null = null
  private text: string
  private readonly known: Pick<StepRecord, "bounds" | "mass" | "stats">
  constructor(text: string, known: Pick<StepRecord, "bounds" | "mass" | "stats"> = {}) {
    this.text = text
    this.known = { bounds: known.bounds, mass: known.mass, stats: known.stats }
  }
  get(): Shape3D {
    if (!this.shape) {
      const shape = deserializeShape(this.text) as Shape3D
      this.text = ""
      if (this.known.bounds) BOUNDS.set(shape, this.known.bounds)
      if (this.known.mass) {
        MASS.set(shape, this.known.mass)
        VOLUMES.set(shape, this.known.mass.volume)
      }
      if (this.known.stats) STATS.set(shape, this.known.stats)
      this.shape = shape
    }
    return this.shape
  }
}

/** A property worked out the first time it is read; setting it makes it a plain one. */
function readOnUse<T extends object, K extends keyof T>(obj: T, key: K, read: () => T[K]) {
  Object.defineProperty(obj, key, {
    get: read,
    set(value: T[K]) {
      Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true })
    },
    enumerable: true,
    configurable: true,
  })
}

/** What a step brought back from a store still holds as text (and the mesh to put on its body once loaded). */
type Kept = { body?: LazyShape; tools?: { records: NonNullable<StepRecord["tools"]>; loaded: Tool[] | null }; mesh?: KeptMesh; edges?: KeptEdges }
const KEPT = new WeakMap<Step, Kept>()
/** Steps built in this kernel and not yet put in its store. */
const DIRTY = new WeakSet<Step>()
/** Bumped when what a record holds, or how a step is built, changes in a way the app's build hash misses. */
const STORE_VERSION = 1
const SKIPPED = () => ta("前面的特征失败了，这一步没有重建", "An earlier feature failed: this step wasn't rebuilt")
/** A step that took longer than this to build is kept right away (Kernel.rebuild). */
const KEEP_AT_ONCE_MS = 1000

export type DisplayData = {
  /** Transport preview; wait for the current interactive kernel before using its face hashes. */
  provisional?: boolean
  index: number
  mesh: { vertices: Float32Array; normals: Float32Array; triangles: Uint32Array } | null
  /** One per B-rep face, in mesh order. `hash` identifies the face for picking; `part` indexes `parts`; `color`: its STEP file's. */
  groups: { start: number; count: number; status: FaceStatus; origin: string; hash: number; part?: number; color?: string }[]
  edges: Float32Array | null
  /** One per edge: a run of points in `edges` (segment pairs). */
  edgeGroups: { start: number; count: number; hash: number; part?: number }[]
  /**
   * After a split: the parts, with where each moves at full explode, their colour and finish, and in an
   * assembly which component placed each (`sub`: its name inside that component's file). `here`: what
   * this assembly sets for the part (over its file); `under`: how it would look without that.
   * `whole`: the part file's instance this piece belongs to (「外壳/上盖」→「外壳」, 「风扇组/风筒/前半」→
   * 「风扇组/风筒」), when the part was split into several: what a click in the view selects.
   */
  parts?: {
    name: string
    explode: V3
    center: V3
    hidden?: boolean
    look?: Look
    component?: string
    sub?: string
    whole?: string
    here?: Appearance
    under?: Look
    /** In an assembly: which copy of its component (0 for the first; a mate onto 4 holes places 4). */
    copy?: number
    /** The way it comes out, from its mates or a written `explode` (signed); `axis`: a coaxial mate's, either way. */
    exit?: V3
    axis?: V3
  }[]
  /** The whole body's look when it isn't split into parts. */
  look?: Look
  /** Reference bodies (`import`, desktop app): drawn see-through, not part of the model. */
  refs?: { id: string; name: string; mesh: { vertices: Float32Array; normals: Float32Array; triangles: Uint32Array }; edges: Float32Array | null }[]
  /** Outline of the sketch, when the shown step is a sketch. */
  sketch: Float32Array | null
  /** Cosmetic threads: a ring at the nominal diameter at each end of a tapped hole. */
  threads: { center: V3; axis: V3; r: number }[]
  bbox: [V3, V3] | null
}

type Step = {
  key: string
  feature: Feature
  result: FeatureResult
  body: Shape3D | null
  ownsBody: boolean
  origins: string[]
  status: FaceStatus[]
  sigs: FaceSig[]
  mesh: Mesh | null
  edges: EdgeMesh | null
  /** `drawing`: the closed regions (null when only open paths); `paths`: open paths as points. */
  sketch?: { drawing: Drawing | null; paths: [number, number][][]; plane: ResolvedPlane; lines: Float32Array }
  tools?: Tool[]
  /** Tapped holes this step drilled: drill radius and the thread's nominal diameter. */
  threads?: Thread[]
  /** Where this step's dimensions go (kernel/dims.ts). */
  geom?: StepGeom
  /** After a split: the parts (`body` is their compound), and each part's face origins. */
  parts?: Part[]
  partOrigins?: string[][]
  interferences?: BuildReport["interferences"]
  pendingOverlaps?: { id: string; a: Part; b: Part }[]
  /** The name the first feature gave the body (`part` on the first addition), before there are parts. */
  mainName?: string
  /** Reference bodies so far (`import` with mode reference): carried along, never merged. */
  refs?: Ref[]
}

/** A reference body: shown and measured against, not part of the model. `owned`: made by this step. */
type Ref = { id: string; name: string; shape: AnyShape; mesh: Mesh; edges: EdgeMesh; owned: boolean; standard?: boolean; bites?: boolean }

/**
 * A component of an assembly as the host read it: a STEP file's bytes, or a part (or sub-assembly) file's
 * tree, already merged with its shared parameters, with what it imports and its own components.
 */
export type ComponentSource = {
  file: string
  error?: string
  bytes?: Uint8Array | null
  tree?: Tree
  assets?: { name: string; bytes: Uint8Array | null; error?: string }[]
  components?: ComponentSource[]
  /** Content-validated native shapes prepared by the desktop worker pool. */
  compiled?: CompiledComponent
}

export type CompiledComponent = { parts: ({ name: string | null; brep: string; display?: ComponentDisplay; bounds?: [V3, V3]; volume?: number; mass?: Mass; trail?: Trail; faceColors?: FaceColors } & Hardware)[]; failed: number }

/** A standard part's flags (see Part), kept through sub-assemblies: a screw two levels down is still a screw. */
type Hardware = { standard?: boolean; bites?: boolean }
const hardwareOf = (p: Hardware): Hardware => (p.standard ? { standard: true, ...(p.bites ? { bites: true } : {}) } : {})

/** A STEP file's colours, one per face in facesOf order (null: none set there). */
export type FaceColors = (string | null)[]

/**
 * Where a part of an assembly comes from, outermost first: the component feature that placed it and the
 * part's name in what it placed (null: a single body). Deeper entries: inside a sub-assembly. Structure
 * only (never colours), so it survives every cache that ignores looks.
 */
export type Trail = { component: string; sub: string | null }[]

/** A built component: its parts' final shapes (unnamed: a single-body part), and how many features failed. */
type Built = { parts: ({ name: string | null; shape: Shape3D; trail?: Trail; faceColors?: FaceColors } & Hardware)[]; failed: number }

/** Built components by content, shared by every kernel in the thread (switching parts doesn't rebuild them). */
const BUILT = new Map<string, Built>()
const MAX_BUILT = 64

/** A placement in an assembly, numbers already worked out. */
/** A placement in an assembly, numbers already worked out: rotations about axes through the origin (a name or a direction), then a move. */
export type Placement = { rotate: { axis: "X" | "Y" | "Z" | V3; angle: number }[]; at: V3 }

/** Editing a part inside an assembly: where it sits, and the other components with where they sit. */
/**
 * Editing a part inside an assembly: the assembly's tree (parameters worked out) and what its components
 * read, and which component file is the part being edited. The kernel builds the assembly (components are
 * cached) to get where everything sits, mates included.
 */
export type ContextSource = { assembly: string; tree: Tree; components: ComponentSource[]; self: string }

/** A file `import` reads, as the host handed it over: parsed once per content. */
type Asset = { hash: string; shape: AnyShape | null; error?: string }

type Thread = { r: number; major: number }

/**
 * A named part after a split. `explode`: where it moves at full explode (each
 * split moves the normal side along the normal). `owned`: made by this step
 * (else carried over, and freed by the step that made it).
 */
/** `auto`: made by adding material under a new name (or the body that was there), or placed by a component: explodes by explode.ts. */
type Part = {
  name: string
  body: Shape3D
  explode: V3
  owned: boolean
  auto?: boolean
  hidden?: boolean
  /** An assembly's component: which `component` feature placed it, and where. */
  component?: string
  placement?: Placement
  /** An assembly's component: which way its mates (or its `explode`) take it in the exploded view. */
  explodeHint?: ExplodeHint
  /** In an assembly: where it comes from, for its colour (see Trail). */
  trail?: Trail
  /** A STEP file's own colours, per face (placing a shape keeps its faces' order). */
  faceColors?: FaceColors
  /** Standard hardware (screw, nut, washer, heat-set insert). */
  standard?: boolean
  /** Screw or heat-set insert whose overlap with its host hole is intentional. */
  bites?: boolean
}

/** New faces smaller than this (mm²) are reported as slivers. */
const SLIVER_AREA = 0.01

/** Features that change the body; after a split they run on each part (see `onParts`). */
const BODY_OPS = new Set<FeatureOp>(["extrude", "revolve", "fillet", "chamfer", "shell", "hole", "linear_pattern", "circular_pattern", "mirror", "sweep", "loft", "draft", "rib", "thread"])

export class Kernel {
  /** Component preparation needs exact geometry and selectors, not the part editor's diagnostics. */
  private readonly componentOnly: boolean
  /** Where built steps are kept between sessions (none: every session builds from scratch). */
  private readonly store: StepStore | null
  constructor(componentOnly = false, store: StepStore | null = null) {
    this.componentOnly = componentOnly
    this.store = componentOnly ? null : store
  }

  private steps: Step[] = []
  private paramsKey = ""
  private scope: Scope = {}
  private tree: Tree = EMPTY_TREE
  /** Files the tree imports, by the name written in the feature. Empty on the site (no files to read). */
  private assets = new Map<string, Asset>()
  private assetsGiven = false
  /** Parsed files by content, so switching parts doesn't parse them again. */
  private parsed = new Map<string, AnyShape>()
  /** Editing a part inside an assembly: the other parts, placed in this part's frame, drawn see-through (read-only). */
  private context: Ref[] = []
  private contextSelfName: string | null = null
  private contextKey = ""
  /** The context the last rebuild measured its checks against (a restyle must not keep checks of an old one). */
  private builtContextKey = ""
  /** An assembly's components as the host read them, by the file name written in the feature, and their content keys. */
  private components = new Map<string, { source: ComponentSource; key: string }>()
  private componentsGiven = false
  private overlapJobs: { id: string; a: Part; b: Part }[] = []
  private trackOrigins = true
  /** The requirements as last measured, on which step's body. */
  private checked: { step: Step; same: string; results: CheckResult[] } | null = null

  /** The host hands over what an assembly's `component` features read. Call before `rebuild`. */
  setComponents(list: ComponentSource[]) {
    this.componentsGiven = true
    this.components = new Map(list.map((c) => [c.file, { source: c, key: componentKey(c) }]))
    // A component file changed (or went): the drawing pages built from the old content go, kernels and all;
    // the others (by content, sub-assemblies' parts too) stay.
    if (!this.pages.size) return
    const now = new Set<string>()
    const reach = (l: ComponentSource[]) => l.forEach((c) => (now.add(componentKey(c)), reach(c.components ?? [])))
    reach(list)
    for (const [key, page] of this.pages)
      if (!now.has(key)) {
        page.dispose()
        this.pages.delete(key)
      }
  }

  /** Let go of the drawing pages' kernels (this model isn't the one shown any more). */
  releaseDrawings() {
    this.dropPages()
  }

  /** An assembly's later drawing pages, by component content: each holds the kernel its part was built in (the last few kept). */
  private pages: Pages = new Map()
  private dropPages() {
    for (const p of this.pages.values()) p.dispose()
    this.pages.clear()
  }

  /**
   * Editing a part inside an assembly: build the other components (cached) and place them in this part's
   * frame as see-through, read-only reference bodies. Null leaves the assembly.
   */
  setContext(ctx: ContextSource | null) {
    // Context parts draw see-through and uncoloured: their colours never rebuild the context.
    const key = ctx ? JSON.stringify([ctx.self, withoutLooks(ctx.tree), ctx.components.map(componentKey)]) : ""
    if (key === this.contextKey) return
    this.context.forEach((r) => r.shape.delete())
    this.context = []
    this.contextSelfName = null
    this.contextKey = key
    if (!ctx) return
    // Where everything sits, mates included: the assembly built in a kernel of its own (components cached).
    const sub = new Kernel()
    try {
      sub.setComponents(ctx.components)
      sub.rebuild(ctx.tree)
      const parts = sub.lastBuilt(Infinity)?.parts ?? []
      const comp = (id?: string) => ctx.tree.features.find((x) => x.id === id)
      const self = parts.find((p) => { const c = comp(p.component); return c?.op === "component" && c.file === ctx.self })
      // A part with nothing in it yet has no shape to place: it sits where its own rotate / at put it.
      let where = self?.placement
      let selfId = self?.component
      if (!where) {
        const f = ctx.tree.features.find((x): x is Extract<Feature, { op: "component" }> => x.op === "component" && x.file === ctx.self)
        if (!f) return
        // A placement that doesn't work out (an unknown parameter) just leaves the context empty.
        try {
          const scope = resolveParams(ctx.tree.params)
          where = { rotate: (f.rotate ?? []).map((r) => ({ axis: r.axis, angle: num(r.angle, scope) })), at: (f.at ?? [0, 0, 0]).map((v) => num(v, scope)) as V3 }
        } catch {
          return
        }
        selfId = f.id
      }
      this.contextSelfName = self?.name ?? (selfId ? componentName(comp(selfId) as Extract<Feature, { op: "component" }>) : null)
      for (const p of parts) {
        if (p.hidden || (p.component === selfId && (!self || p.name.split("/")[0] === self.name.split("/")[0]))) continue
        const shape = unplace(p.body.clone(), where)
        this.context.push({ id: p.name, name: p.name, shape, ...meshBody(shape), owned: true, standard: p.standard, bites: p.bites })
      }
    } finally {
      sub.dispose()
    }
  }

  /**
   * The host (the desktop app) hands over the files `import` features read: the bytes, or why it
   * couldn't read them. Call before `rebuild`; a changed file rebuilds from its import on.
   */
  setAssets(list: { name: string; bytes: Uint8Array | null; error?: string }[]) {
    this.assetsGiven = true
    const next = new Map<string, Asset>()
    for (const a of list) {
      if (!a.bytes) {
        next.set(a.name, { hash: `missing:${a.error ?? ""}`, shape: null, error: a.error ?? ta("读不到这个文件", "Can't read this file") })
        continue
      }
      const hash = contentHash(a.bytes)
      let shape = this.parsed.get(hash) ?? null
      let error: string | undefined
      if (!shape) {
        try {
          shape = readStep(a.bytes)
          this.parsed.set(hash, shape)
        } catch (e) {
          error = (e as Error).message
        }
      }
      next.set(a.name, { hash, shape, error })
    }
    // Keep a few parsed files beyond the ones in use (another open part may need them back).
    const used = new Set([...next.values()].map((a) => a.hash))
    for (const [hash, shape] of [...this.parsed]) {
      if (used.has(hash) || this.parsed.size <= used.size + 4) continue
      shape.delete()
      this.parsed.delete(hash)
    }
    this.assets = next
  }

  rebuild(tree: Tree, hooks: BuildHooks = {}): BuildReport {
    const t0 = performance.now()
    this.overlapJobs = []
    this.builtContextKey = this.contextKey
    // Purely geometric selectors never read feature provenance. Intermediate
    // tessellations then exist only for the part editor's colours, not geometry.
    const trackOrigins = !this.componentOnly || usesOrigins(tree.features)
    if (trackOrigins !== this.trackOrigins) this.disposeFrom(0)
    this.trackOrigins = trackOrigins
    this.tree = tree
    const paramsKey = JSON.stringify(tree.params)
    let paramError: string | undefined
    try {
      this.scope = resolveParams(tree.params)
    } catch (e) {
      paramError = (e as Error).message
      this.scope = {}
    }
    if (paramsKey !== this.paramsKey) {
      this.disposeFrom(0)
      this.paramsKey = paramsKey
    }

    const off = suppressedOf(tree)
    const keys = this.keysOf(tree)
    let failed = paramError !== undefined
    let restored = 0
    for (let i = 0; i < tree.features.length; i++) {
      const f = tree.features[i]
      // Between features, never inside one: the steps built so far stay valid for the next rebuild.
      if (hooks.stop?.()) throw new BuildStopped()
      hooks.progress?.({ stage: "build", completed: i, total: tree.features.length, label: displayName(tree, f) })
      const key = keys[i]
      const cached = this.steps[i]
      if (cached && cached.key === key) {
        if (cached.result.state === "error" || cached.result.state === "skipped") failed = true
        continue
      }
      this.disposeFrom(i)
      const prev = this.lastBuilt(i)
      const kept = failed ? null : this.restore(f, key, prev)
      // A suppressed feature passes the body through untouched; what depends on it fails on its own.
      const step =
        kept ??
        (off.has(f.id)
          ? this.base(f, key, prev, tree, { state: "suppressed", summary: off.get(f.id) ? suppressedBy(displayName(tree, tree.features.find((x) => x.id === off.get(f.id))!)) : ta("已压缩", "Suppressed") })
          : failed
            ? this.skip(f, key, prev, tree)
            : this.run(f, key, prev, tree))
      if (kept) restored++
      else DIRTY.add(step)
      if (step.result.state === "error" || step.result.state === "skipped") failed = true
      step.pendingOverlaps = this.overlapJobs.filter((job) => job.id === f.id)
      this.steps.push(step)
      // A slow step is kept as soon as it is built (with what came before it): when this rebuild is stopped,
      // its thread ended or the app quits, opening the part again starts from here. The last feature is
      // kept when the host is idle, with the display mesh.
      if (!kept && this.store && step.result.ms > KEEP_AT_ONCE_MS && i < tree.features.length - 1) this.persist(Infinity, false)
    }
    this.disposeFrom(tree.features.length)
    // Before the checks, which can't stop half way: every step is built and kept for the next rebuild.
    if (hooks.stop?.()) throw new BuildStopped()

    // The geometry is now stable: show it while exact interference/check results
    // are deferred to an independent worker or calculated below for explicit checks.
    if (hooks.preview && tree.features.some((f) => f.op === "component")) {
      hooks.progress?.({ stage: "mesh", completed: 0, total: 1 })
      hooks.preview(this.display())
    }
    this.overlapJobs = this.steps.flatMap((s) => s.pendingOverlaps ?? [])
    const known = new Map(hooks.interferences?.map((r) => [JSON.stringify([r.feature, r.a, r.b]), r.volume]))
    // Parts taken apart into solids once for all the pairs (a vendor's board is in most of them).
    const pieces = new Pieces()
    try {
      for (let i = 0; i < this.overlapJobs.length && !hooks.deferChecks; i++) {
        const { id, a, b } = this.overlapJobs[i]
        hooks.progress?.({ stage: "checks", completed: i, total: this.overlapJobs.length, label: `${a.name} · ${b.name}` })
        const step = this.steps.find((s) => s.feature.id === id)
        const result = step?.result
        if (!result || result.state !== "ok") continue
        try {
          const overlap = known.get(JSON.stringify([id, a.name, b.name])) ?? overlapVolume(a.body, b.body, pieces)
          const measured = step!.interferences ??= []
          measured.push({ feature: id, a: a.name, b: b.name, volume: overlap })
          if (overlap > 1e-6) (result.warnings ??= []).push(ta(`「${a.name}」和「${b.name}」重叠 ${fmt(overlap)} mm³`, `“${a.name}” and “${b.name}” overlap by ${fmt(overlap)} mm³`))
        } catch (e) {
          (result.warnings ??= []).push(
            e instanceof TooComplex
              ? ta(
                  `「${a.name}」和「${b.name}」太复杂，没有查干涉：${e.message}。可以换成精简的模型（例如外购件只留包络盒）再查`,
                  `“${a.name}” and “${b.name}” are too complex; interference not checked: ${e.message}. You can swap in simplified models (e.g. only a bounding box for a purchased part) and check again`,
                )
              : ta(`「${a.name}」和「${b.name}」的干涉检查失败：${describeError(e)}`, `Interference check between “${a.name}” and “${b.name}” failed: ${describeError(e)}`),
          )
        }
      }
    } finally {
      pieces.dispose()
    }
    if (!hooks.deferChecks) this.steps.forEach((s) => { s.pendingOverlaps = undefined })
    this.overlapJobs = []
    hooks.progress?.({ stage: "checks", completed: 0, total: tree.checks?.length ?? 0, label: ta("装配要求", "Assembly requirements") })

    let last = this.lastBuilt(this.steps.length)
    let body: BodyStats | null = null
    while (!this.componentOnly && last?.body) {
      try {
        body = stats(last.body)
        break
      } catch (e) {
        // A body the kernel can't measure (a profile revolved about an axis outside its plane) is the error of
        // the step that made it, not the whole rebuild's; what was built on it is skipped. Measured here, on
        // the last body only: measuring every step's took over a second a step on a lofted part.
        const shape = last.body
        const at = this.steps.findIndex((s) => s.ownsBody && (KEPT.get(s)?.body ? KEPT.get(s)!.body!.shape : s.body) === shape)
        const maker = at >= 0 ? at : this.steps.indexOf(last)
        const ex = explain(this.steps[maker].feature.op, describeError(e))
        Object.assign(this.steps[maker].result, { state: "error", message: ex.message, hint: ex.hint })
        for (const s of this.steps.slice(maker + 1)) if (s.result.state === "ok") Object.assign(s.result, { state: "skipped", message: SKIPPED() })
        last = this.lastBuilt(maker)
      }
    }
    const features = this.steps.map((s) => s.result)
    let lastOk = -1
    features.forEach((r, i) => {
      if (r.state === "ok") lastOk = i
    })
    return {
      checksPending: hooks.deferChecks || undefined,
      params: this.scope,
      paramError,
      features,
      interferences: this.steps.flatMap((s) => s.interferences ?? []),
      lastOk,
      body,
      checks: !hooks.deferChecks && !this.componentOnly && tree.checks?.length && last?.body ? this.checksOf(last, tree) : undefined,
      refs: last?.refs?.length || this.context.length ? [...(last?.refs ?? []), ...this.context].map((r) => ({ id: r.id, name: r.name, size: sizeOf(r.shape) })) : undefined,
      parts: !this.componentOnly && last?.parts && last.parts.length > 1 ? last.parts.map((p) => ({ name: p.name, volume: stats(p.body).volume, size: stats(p.body).size })) : undefined,
      ...(restored ? { kept: restored } : {}),
      ms: performance.now() - t0,
    }
  }

  /**
   * Each step's cache key: everything its result depends on (parameters, the features up to it, the files
   * they read), never colours or finishes.
   */
  private keysOf(tree: Tree): string[] {
    const off = suppressedOf(tree)
    let key = JSON.stringify(tree.params)
    return tree.features.map((f) => {
      key +=
        "\n" +
        featureKey(f) +
        (off.has(f.id) ? "\noff" : "") +
        (f.op === "import" ? `\n${this.assets.get(f.file)?.hash ?? "-"}` : "") +
        (f.op === "component" ? `\n${(f.file && this.components.get(f.file)?.key) ?? "-"}` : "")
      return key
    })
  }

  /**
   * Only colours or finishes changed (here or in a component's file, handed over with setComponents):
   * take the new tree for drawing and exporting without rebuilding anything. False when anything else
   * changed too (the caller rebuilds then).
   */
  restyle(tree: Tree): boolean {
    // Checks measure against the assembly around a part too: a moved neighbour means measuring again.
    if (!this.steps.length || this.steps.length !== tree.features.length || this.contextKey !== this.builtContextKey || JSON.stringify(tree.checks) !== JSON.stringify(this.tree.checks)) return false
    const keys = this.keysOf(tree)
    if (keys.some((k, i) => this.steps[i].key !== k)) return false
    this.tree = tree
    return true
  }

  /**
   * How a part is drawn: in a part file, the file's own look for it; in an assembly, the component's
   * look in this assembly over the look its file gives it (a sub-assembly: followed down its trail),
   * standard parts and STEP files by what they are.
   */
  private lookOf(p: Pick<Part, "name" | "trail" | "faceColors">): Look {
    if (!p.trail?.length) return { ...ownLook(this.tree.appearance, p.name), source: "part" }
    return withFileColor(trailLook(this.tree, this.components, p.trail, 0).look, p.faceColors)
  }

  /** An assembly's part: what this assembly sets for it, and how it looks without that (for the sidebar). */
  private layersOf(p: Pick<Part, "trail" | "faceColors">): { here?: Appearance; under: Look } | null {
    if (!p.trail?.length) return null
    const { here, under } = trailLook(this.tree, this.components, p.trail, 0)
    return { ...(isSet(here) ? { here } : {}), under: withFileColor(under, p.faceColors) }
  }

  /** Each part of the last body that built and how it looks (one entry for an unsplit body). */
  looks(): { name: string; look: Look; here?: Appearance }[] {
    const last = this.lastBuilt(this.steps.length)
    return last?.body ? this.looksOf(last).map(({ name, look, here }) => ({ name, look, ...(here ? { here } : {}) })) : []
  }

  /** The look of each part of a step's body (one entry for an unsplit body), for exports; `here`: what this assembly sets for it. */
  private looksOf(step: Step): { name: string; body: Shape3D; look: Look; here?: Appearance }[] {
    const one = (p: Part) => ({ look: this.lookOf(p), ...(this.layersOf(p)?.here ? { here: this.layersOf(p)!.here } : {}) })
    if (step.parts && step.parts.length > 1) return step.parts.map((p) => ({ name: p.name, body: p.body, ...one(p) }))
    const only = step.parts?.length === 1 ? step.parts[0] : null
    return [{ name: only?.name ?? step.mainName ?? "零件", body: step.body!, ...(only ? one(only) : { look: { ...ownLook(this.tree.appearance, step.mainName), source: "part" as const } }) }]
  }

  /** What checks can name: reference bodies (and the assembly context) by id and name, parts by name. */
  private checkBodies(step: Step): CheckBodies {
    const refs = new Map<string, AnyShape>()
    for (const r of [...(step.refs ?? []), ...this.context]) {
      refs.set(r.id, r.shape)
      refs.set(r.name, r.shape)
    }
    const contextParts = this.context.map((r) => ({ name: r.name, body: r.shape as Shape3D, standard: r.standard, bites: r.bites }))
    return {
      refs,
      parts: step.parts ?? [],
      ...(contextParts.length ? { contextParts, selfName: this.contextSelfName ?? step.mainName } : {}),
      ...(step.body ? { bounds: boundsOf(step.body) } : {}),
    }
  }

  /** Mesh + per-face status of one step (default: the last that built). */
  display(index?: number): DisplayData {
    const i = index ?? this.steps.findLastIndex((s) => s.result.state === "ok")
    const step = this.steps[i]
    const empty: DisplayData = { index: i, mesh: null, groups: [], edges: null, edgeGroups: [], sketch: null, bbox: null, threads: [] }
    if (!step) return empty
    const body = step.result.state === "ok" ? step : this.lastBuilt(i)
    const out: DisplayData = { ...empty, sketch: step.sketch ? step.sketch.lines.slice() : null }
    // Assemblies only place existing solids. Mesh the requested view once, rather
    // than re-triangulating every growing prefix of the assembly during rebuild.
    if (body) this.meshed(body)
    if (body?.body && body.mesh) {
      const faces = facesOf(body.body)
      const indexByHash = new Map(faces.map((f, k) => [f.hashCode, k]))
      faces.forEach((f) => f.delete())
      const isThisStep = body === step && step.ownsBody
      out.mesh = { vertices: body.mesh.vertices.slice(), normals: body.mesh.normals.slice(), triangles: body.mesh.triangles.slice() }
      out.groups = body.mesh.faceGroups.map((g) => {
        const k = indexByHash.get(g.faceId) ?? -1
        return {
          start: g.start,
          count: g.count,
          status: isThisStep && k >= 0 ? body.status[k] : "kept",
          origin: k >= 0 ? body.origins[k] : "?",
          hash: g.faceId,
        }
      })
      out.edges = body.edges ? body.edges.lines.slice() : null
      out.edgeGroups = body.edges ? body.edges.edgeGroups.map((g) => ({ start: g.start, count: g.count, hash: g.edgeId })) : []
      const bb = boundsOf(body.body)
      out.bbox = [[...bb[0]], [...bb[1]]] as [V3, V3]
      out.threads = this.threadRings(this.steps.indexOf(body), body)
      // An assembly lists its parts even when there is one: each has a row (and a colour dot) in the sidebar.
      if (body.parts && (body.parts.length > 1 || body.parts.some((p) => p.hidden || p.trail))) {
        // Which part each face and edge belongs to, for colouring, hiding and exploding parts.
        const faceToPart = new Map<number, number>()
        const faceColor = new Map<number, string>()
        const edgeToPart = new Map<number, number>()
        const boxes = body.parts.map((p) => boundsOf(p.body))
        const exploded = explodeVectors(body.parts.map((p, k) => ({ name: p.name, box: boxes[k], base: p.explode, moves: !!p.auto, hint: p.explodeHint, volume: () => volumeOf(p.body) })))
        out.parts = body.parts.map((p, k) => {
          const fs = facesOf(p.body)
          const es = edgesOf(p.body)
          fs.forEach((f, i) => {
            faceToPart.set(f.hashCode, k)
            if (p.faceColors?.[i]) faceColor.set(f.hashCode, p.faceColors[i]!)
          })
          es.forEach((e) => edgeToPart.set(e.hashCode, k))
          fs.forEach((f) => f.delete())
          es.forEach((e) => e.delete())
          const [a, b] = boxes[k]
          const where = p.trail?.[0]
          // The innermost file is the part itself: what it names inside (a split piece) comes off the end.
          const piece = p.trail?.at(-1)?.sub
          const whole = piece && p.name.endsWith(`/${piece}`) ? p.name.slice(0, -piece.length - 1) : undefined
          // Which copy of its component it is, and the way its mates (or a written `explode`) say it
          // comes out: the assembly timeline flies it in along that way (assembly-steps.ts).
          const hint = p.explodeHint
          const copy = hint?.group ? Number(hint.group.slice(hint.group.lastIndexOf("#") + 1)) : undefined
          return {
            name: p.name,
            explode: exploded[k],
            center: mul(add(a, b), 0.5),
            hidden: p.hidden,
            look: this.lookOf(p),
            ...(copy !== undefined && Number.isFinite(copy) ? { copy } : {}),
            ...(hint?.dir ? { exit: hint.dir } : hint?.axis ? { axis: hint.axis } : {}),
            ...(where ? { component: where.component, ...(where.sub ? { sub: where.sub } : {}), ...(whole ? { whole } : {}), ...this.layersOf(p) } : {}),
          }
        })
        out.groups = out.groups.map((g) => ({ ...g, part: faceToPart.get(g.hash), ...(faceColor.has(g.hash) ? { color: faceColor.get(g.hash) } : {}) }))
        out.edgeGroups = out.edgeGroups.map((g) => ({ ...g, part: edgeToPart.get(g.hash) }))
      }
    }
    if (body?.body && !out.parts) {
      const only = body.parts?.length === 1 ? body.parts[0] : null
      out.look = only ? this.lookOf(only) : { ...ownLook(this.tree.appearance, body.mainName), source: "part" }
      // A single STEP component: its own colours on its faces.
      if (only?.faceColors) {
        const fs = facesOf(only.body)
        const colors = new Map(fs.flatMap((f, i) => (only.faceColors![i] ? [[f.hashCode, only.faceColors![i]!] as const] : [])))
        fs.forEach((f) => f.delete())
        out.groups = out.groups.map((g) => (colors.has(g.hash) ? { ...g, color: colors.get(g.hash) } : g))
      }
    }
    // The assembly around a part being edited in context draws like reference bodies.
    const refs = [...((body ?? step)?.refs ?? []), ...this.context]
    if (refs.length) {
      out.refs = refs.map((r) => ({
        id: r.id,
        name: r.name,
        mesh: { vertices: r.mesh.vertices.slice(), normals: r.mesh.normals.slice(), triangles: r.mesh.triangles.slice() },
        edges: r.edges.lines.slice(),
      }))
      // Only a reference so far: frame the view on it.
      if (!out.bbox) {
        const boxes = refs.map((r) => r.shape.boundingBox.bounds as [V3, V3])
        out.bbox = [[0, 1, 2].map((k) => Math.min(...boxes.map((b) => b[0][k]))) as V3, [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b[1][k]))) as V3]
      }
    }
    return out
  }

  /** Rings for the tapped holes in `step`'s body, the ones patterns and mirrors copied included. */
  private threadRings(upto: number, step: Step): DisplayData["threads"] {
    const tapped = new Map<string, Thread[]>()
    for (const s of this.steps.slice(0, upto + 1)) {
      if (s.result.state !== "ok") continue
      if (s.threads) tapped.set(s.feature.id, s.threads)
      const f = s.feature
      if (f.op === "linear_pattern" || f.op === "circular_pattern" || f.op === "mirror") {
        const copied = (f.features ?? [...tapped.keys()]).flatMap((id) => tapped.get(id) ?? [])
        if (copied.length) tapped.set(f.id, copied)
      }
    }
    if (!tapped.size || !step.body || !step.mesh) return []
    const out: DisplayData["threads"] = []
    const faces = faceInfos(step.body, step.origins)
    try {
      const groups = new Map(step.mesh.faceGroups.map((g) => [g.faceId, g]))
      for (const f of faces) {
        const t = f.kind === "cylinder" && f.radius !== undefined ? tapped.get(f.origin)?.find((x) => Math.abs(x.r - f.radius!) < 1e-4) : undefined
        const g = t && groups.get(f.face.hashCode)
        if (!t || !g) continue
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const ad: any = (f.face as any)._geomAdaptor()
        try {
          const ax = ad.Cylinder().Axis()
          const lp = ax.Location()
          const dp = ax.Direction()
          const p: V3 = [lp.X(), lp.Y(), lp.Z()]
          const a: V3 = [dp.X(), dp.Y(), dp.Z()]
          // The hole's extent along its axis, from the face's own triangles.
          const v = step.mesh.vertices
          const tri = step.mesh.triangles
          let lo = Infinity
          let hi = -Infinity
          for (let k = g.start; k < g.start + g.count; k++) {
            const q: V3 = [v[tri[k] * 3], v[tri[k] * 3 + 1], v[tri[k] * 3 + 2]]
            const s = dot([q[0] - p[0], q[1] - p[1], q[2] - p[2]], a)
            lo = Math.min(lo, s)
            hi = Math.max(hi, s)
          }
          for (const s of [lo, hi]) out.push({ center: add(p, mul(a, s)), axis: a, r: t.major / 2 })
        } finally {
          ad.delete?.()
        }
      }
    } finally {
      disposeInfos(faces)
    }
    return out
  }

  /** Text the model (or a curious learner) can read: faces, edges, seams, or the body. */
  inspect(what: "body" | "faces" | "edges" | "seams", index?: number, selector?: unknown): string {
    const step = this.lastBuilt(index === undefined ? this.steps.length : index + 1)
    if (what === "seams") {
      if (!step?.body) return ta("还没有实体。", "No solid yet.")
      const own: SeamPart[] = step.parts?.length
        ? step.parts.map((p) => ({ name: p.name, body: p.body, standard: p.standard, bites: p.bites }))
        : [{ name: this.contextSelfName ?? step.mainName ?? ta("当前零件", "Current part"), body: step.body }]
      const seamParts = [...own]
      for (const r of this.context) {
        if (!seamParts.some((p) => p.name === r.name)) seamParts.push({ name: r.name, body: r.shape as Shape3D, standard: r.standard, bites: r.bites })
      }
      if (seamParts.length < 2) return formatSeamsReport([], seamParts.length)
      // In an assembly's context: this part's seams, not the ones its neighbours make with each other.
      const focus = this.context.length ? own.map((p) => p.name) : undefined
      const skipped: string[] = []
      const reports = analyzeSeams(seamParts, { focus, skipped })
      return formatSeamsReport(reports, seamParts.length, skipped)
    }
    // Reference bodies (`import`): where they are, and — with `of` naming one — their own faces and edges.
    const refs = step?.refs ?? []
    const ref = refs.find((r) => r.id === (selector as { of?: unknown } | undefined)?.of)
    if (ref && what !== "body") {
      const shape = ref.shape as Shape3D
      const faces = faceInfos(shape, new Array(countOf(shape, "face")).fill(ref.id))
      try {
        if (what === "faces") {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const list = selectFaces(selector as any, faces, this.scope)
          return list.slice(0, 40).map(describeFace).join("\n") + (list.length > 40 ? moreFaces(list.length) : "")
        }
        const edges = edgeInfos(shape, faces)
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const list = selectEdges(selector as any, edges, faces, this.scope)
          return list.slice(0, 40).map(describeEdge).join("\n") + (list.length > 40 ? moreEdges(list.length) : "")
        } finally {
          disposeInfos([], edges)
        }
      } catch (e) {
        return describeError(e).message
      } finally {
        disposeInfos(faces)
      }
    }
    const refLines = refs.map((r) => {
      const [a, b] = r.shape.boundingBox.bounds as [V3, V3]
      const size = sizeOf(r.shape)
      return ta(
        `参考体 ${r.id}（${r.name}）：包围盒 X ${fmt(a[0])}…${fmt(b[0])}，Y ${fmt(a[1])}…${fmt(b[1])}，Z ${fmt(a[2])}…${fmt(b[2])}，尺寸 ${size.map(fmt).join(" × ")} mm。它自己的面和边：inspect faces / edges 加 of: "${r.id}"`,
        `Reference body ${r.id} (${r.name}): bounding box X ${fmt(a[0])}…${fmt(b[0])}, Y ${fmt(a[1])}…${fmt(b[1])}, Z ${fmt(a[2])}…${fmt(b[2])}, size ${size.map(fmt).join(" × ")} mm. Its own faces and edges: inspect faces / edges with of: "${r.id}"`,
      )
    })
    const none = ta("还没有实体。", "No solid yet.")
    if (!step?.body) return what === "body" && refLines.length ? [none, ...refLines].join("\n") : none
    if (what === "body" && agentLang() === "en") {
      const s = stats(step.body)
      return [
        `Bounding box X ${fmt(s.bbox[0][0])}…${fmt(s.bbox[1][0])}, Y ${fmt(s.bbox[0][1])}…${fmt(s.bbox[1][1])}, Z ${fmt(s.bbox[0][2])}…${fmt(s.bbox[1][2])}`,
        `Size ${s.size.map(fmt).join(" × ")} mm, volume ${fmt(s.volume / 1000)} cm³, center of mass (${s.centerOfMass.map(fmt).join(", ")})`,
        `${many(s.solids, "", "solid")}, ${many(s.faces, "", "face")}, ${many(s.edges, "", "edge")}`,
        ...(step.parts && step.parts.length > 1
          ? [
              `Parts: ${step.parts
                .map((p) => {
                  const ps = stats(p.body)
                  return `${p.name} (${ps.size.map(fmt).join(" × ")} mm, Z ${fmt(ps.bbox[0][2])}…${fmt(ps.bbox[1][2])}, volume ${fmt(ps.volume / 1000)} cm³)`
                })
                .join("; ")}`,
            ]
          : []),
        ...refLines,
      ].join("\n")
    }
    if (what === "body") {
      const s = stats(step.body)
      return [
        `包围盒 X ${fmt(s.bbox[0][0])}…${fmt(s.bbox[1][0])}，Y ${fmt(s.bbox[0][1])}…${fmt(s.bbox[1][1])}，Z ${fmt(s.bbox[0][2])}…${fmt(s.bbox[1][2])}`,
        `尺寸 ${s.size.map(fmt).join(" × ")} mm，体积 ${fmt(s.volume / 1000)} cm³，质心 (${s.centerOfMass.map(fmt).join(", ")})`,
        `${s.solids} 个实体，${s.faces} 个面，${s.edges} 条边`,
        ...(step.parts && step.parts.length > 1
          ? [
              `零件：${step.parts
                .map((p) => {
                  const ps = stats(p.body)
                  return `${p.name}（${ps.size.map(fmt).join(" × ")} mm，Z ${fmt(ps.bbox[0][2])}…${fmt(ps.bbox[1][2])}，体积 ${fmt(ps.volume / 1000)} cm³）`
                })
                .join("；")}`,
            ]
          : []),
        ...refLines,
      ].join("\n")
    }
    const faces = faceInfos(step.body, step.origins)
    try {
      if (what === "faces") {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const list = selector ? selectFaces(selector as any, faces, this.scope) : faces
        return list.slice(0, 40).map(describeFace).join("\n") + (list.length > 40 ? moreFaces(list.length) : "")
      }
      const edges = edgeInfos(step.body, faces)
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const list = selector ? selectEdges(selector as any, edges, faces, this.scope) : edges
        return list.slice(0, 40).map(describeEdge).join("\n") + (list.length > 40 ? moreEdges(list.length) : "")
      } finally {
        disposeInfos([], edges)
      }
    } catch (e) {
      return describeError(e).message
    } finally {
      disposeInfos(faces)
    }
  }

  /**
   * What the learner clicked on the latest body (by mesh hash): a description,
   * a selector verified to pick exactly it, and sketch coordinates on a face.
   */
  pick(target: { kind: "face" | "edge"; hash: number; point: V3 }): PickInfo | null {
    const step = this.lastBuilt(this.steps.length)
    if (!step?.body) return null
    const info = this.pickOn(step, target)
    const part = info && this.partOf(step, target.kind, target.hash)
    return info && part ? { ...info, where: `${part} · ${info.where}` } : info
  }

  /** The part a face or edge of a split body belongs to. */
  private partOf(step: Step, kind: "face" | "edge", hash: number): string | null {
    if (!step.parts || step.parts.length < 2) return null
    for (const p of step.parts) {
      const items = kind === "face" ? facesOf(p.body) : edgesOf(p.body)
      const hit = items.some((x) => x.hashCode === hash)
      items.forEach((x) => x.delete())
      if (hit) return p.name
    }
    return null
  }

  private pickOn(step: Step, target: { kind: "face" | "edge"; hash: number; point: V3 }): PickInfo | null {
    if (!step.body) return null
    const faces = faceInfos(step.body, step.origins)
    const name = (id: string) => {
      const f = this.tree.features.find((x) => x.id === id)
      return f ? displayName(this.tree, f) : id
    }
    try {
      if (target.kind === "face") {
        const face = faces.find((f) => f.face.hashCode === target.hash)
        if (!face) return null
        const n = face.normal ? axisDir(face.normal) : null
        const en = agentLang() === "en"
        const kind = byAgentLang(
          { plane: "平面", cylinder: "圆柱面", cone: "圆锥面", sphere: "球面", torus: "环面", freeform: "自由曲面" },
          { plane: "Plane", cylinder: "Cylinder", cone: "Cone", sphere: "Sphere", torus: "Torus", freeform: "Freeform surface" },
        )[face.kind]
        const facing = !n
          ? null
          : en
            ? `facing ${{ "+Z": "up", "-Z": "down", "+X": "right (+X)", "-X": "left (-X)", "+Y": "back (+Y)", "-Y": "front (-Y)" }[n]}`
            : `朝${{ "+Z": "上", "-Z": "下", "+X": "右（+X）", "-X": "左（-X）", "+Y": "后（+Y）", "-Y": "前（-Y）" }[n]}`
        const what = [kind, facing && `${facing}${n?.[1] === "Z" ? (en ? ` (${n})` : `（${n}）`) : ""}`, face.radius !== undefined && `R${fmt(face.radius)}`].filter(Boolean).join(" · ")
        const origins = face.origin && face.origin !== "?" ? [face.origin] : []
        const plane = n ? ({ Z: "XY", Y: "XZ", X: "YZ" } as const)[n[1] as "X" | "Y" | "Z"] : null
        const uv = (p: V3): [number, number] => (plane === "XY" ? [p[0], p[1]] : plane === "XZ" ? [p[0], p[2]] : [p[1], p[2]])
        return {
          kind: "face",
          hash: target.hash,
          point: target.point,
          what,
          where: origins.length ? ta(`来自「${name(origins[0])}」`, `from “${name(origins[0])}”`) : ta("来源不明", "origin unknown"),
          origins,
          facts: ta(`面积 ${fmt(measureArea(face.face))} mm²`, `Area ${fmt(measureArea(face.face))} mm²`),
          selector: uniqueFaceSelector(face, faces, this.scope, target.point),
          sketch:
            plane && n
              ? { plane, offset: r2(face.center["XYZ".indexOf(n[1])]), uv: uv(target.point).map(r2) as [number, number] }
              : face.kind === "plane" && face.normal
                ? slopeSketch(face.center, face.normal, target.point)
                : null,
        }
      }
      const edges = edgeInfos(step.body, faces)
      try {
        const edge = edges.find((e) => e.edge.hashCode === target.hash)
        if (!edge) return null
        const d = edge.dir ? axisDir(edge.dir) : null
        const kind = byAgentLang({ line: "直线边", circle: "圆弧边", freeform: "曲线边" }, { line: "Line edge", circle: "Arc edge", freeform: "Curve edge" })[edge.kind]
        const what = [kind, d && ta(`沿 ${d[1]} 方向`, `along ${d[1]}`), edge.radius !== undefined && `R${fmt(edge.radius)}`].filter(Boolean).join(" · ")
        const origins = [...new Set(edge.faces.map((i) => faces[i]?.origin).filter((o): o is string => !!o && o !== "?"))]
        const where =
          origins.length === 0
            ? ta("来源不明", "origin unknown")
            : origins.length === 1
              ? ta(`「${name(origins[0])}」的面相交处`, `where faces of “${name(origins[0])}” meet`)
              : ta(`在「${name(origins[0])}」和「${name(origins[1])}」的面之间`, `between faces of “${name(origins[0])}” and “${name(origins[1])}”`)
        // Tangent line between a fillet and its neighbour: drawn like an edge, but there's no corner there.
        let smooth = false
        if (edge.faces.length === 2) {
          const [na, nb] = edge.faces.map((i) => faces[i].face.normalAt(edge.mid))
          smooth = na.dot(nb) > 0.999
          na.delete()
          nb.delete()
        }
        return {
          kind: "edge",
          hash: target.hash,
          point: target.point,
          what,
          where,
          origins,
          facts: ta(`长 ${fmt(edge.length)} mm`, `Length ${fmt(edge.length)} mm`),
          selector: uniqueEdgeSelector(edge, edges, faces, this.scope, target.point),
          smooth,
          sketch: null,
        }
      } finally {
        disposeInfos([], edges)
      }
    } finally {
      disposeInfos(faces)
    }
  }

  /**
   * A selector for exactly these clicked faces / edges of the body that step
   * `before` starts from (what a fillet is applied to), with what it says and
   * picks; null when there's no plain description for this set.
   */
  selectorFor(kind: "face" | "edge", hashes: number[], before: number): { selector: Record<string, unknown>; count: number } | null {
    const step = this.lastBuilt(before)
    if (!step?.body || !hashes.length) return null
    const faces = faceInfos(step.body, step.origins)
    try {
      if (kind === "face") {
        const targets = faces.filter((f) => hashes.includes(f.face.hashCode))
        const sel = targets.length === hashes.length ? groupFaceSelector(targets, faces, this.scope) : null
        return sel ? { selector: sel, count: targets.length } : null
      }
      const edges = edgeInfos(step.body, faces)
      try {
        const targets = edges.filter((e) => hashes.includes(e.edge.hashCode))
        const sel = targets.length === hashes.length ? groupEdgeSelector(targets, edges, faces, this.scope) : null
        return sel ? { selector: sel, count: targets.length } : null
      } finally {
        disposeInfos([], edges)
      }
    } finally {
      disposeInfos(faces)
    }
  }

  /** The edges around a face of the body step `before` starts from (clicking a face in an edge box picks its rim). */
  faceEdges(faceHash: number, before: number): number[] {
    const step = this.lastBuilt(before)
    if (!step?.body) return []
    const faces = faceInfos(step.body, step.origins)
    const edges = edgeInfos(step.body, faces)
    try {
      const face = faces.find((f) => f.face.hashCode === faceHash)
      return face ? edges.filter((e) => e.faces.includes(face.index)).map((e) => e.edge.hashCode) : []
    } finally {
      disposeInfos(faces, edges)
    }
  }

  /** Mesh hashes a selector picks on the latest body now (or on the body step `before` starts from); null when it no longer resolves. */
  locate(kind: "face" | "edge", selector: unknown, before?: number): number[] | null {
    const step = this.lastBuilt(before ?? this.steps.length)
    const of = kind === "face" ? (selector as FaceSelector | undefined)?.of : ((selector as EdgeSelector | undefined)?.of ?? (selector as EdgeSelector | undefined)?.faces?.of)
    const src = step ? this.facesSource(step, of) : null
    if (!src) return null
    const faces = faceInfos(src.shape, src.origins)
    try {
      if (kind === "face") return selectFaces(selector as FaceSelector, faces, this.scope).map((f) => f.face.hashCode)
      const edges = edgeInfos(src.shape, faces)
      try {
        return selectEdges(selector as EdgeSelector, edges, faces, this.scope).map((e) => e.edge.hashCode)
      } finally {
        disposeInfos([], edges)
      }
    } catch {
      return null
    } finally {
      disposeInfos(faces)
    }
  }

  /**
   * An engineering drawing of the latest body (kernel/drawing.ts), or of one of an assembly's
   * components (`req.page`, from the first page's `pages`), only the views asked for (`req.views`;
   * the sheet asks one at a time to show its progress). Text has thousands of edges and is a note on
   * a drawing anyway: the views are made from the body before the first lettering feature.
   *
   * An assembly's own drawing is its overall views with its overall size (where its parts sit is no
   * size of any part); each part file it places gets a page of its own, made when asked for.
   */
  drawing(withIso: boolean, req: DrawingRequest = {}): DrawingData | null {
    const names = req.views ?? (withIso ? [...PRINCIPAL, "iso" as const] : PRINCIPAL)
    if (req.page) return pageDrawing(this.pages, this.components, req.page.split(PAGE_SEP), names)
    const made = this.drawingJob()
    if (!made) return null
    const data = made.job.data(names)
    return made.pages ? { ...data, pages: made.pages } : data
  }

  /** The open model's drawing, made once per build (its views are kept as they're made). */
  private drawn: { step: Step; text: boolean; job: DrawingJob; pages?: DrawingPage[] } | null = null
  drawingJob(): { job: DrawingJob; pages?: DrawingPage[] } | null {
    const cut = this.tree.features.findIndex((f) => this.lettering(f))
    const until = cut >= 0 ? cut : this.steps.length
    const step = this.lastBuilt(until)
    if (!step?.body) return null
    // The same body, and still (or still not) lettered after it: the 「文字见模型」 note follows the tree.
    if (this.drawn?.step === step && this.drawn.text === cut >= 0) return this.drawn
    const assembly = this.tree.features.some((f) => f.op === "component")
    const before = new Set(this.tree.features.slice(0, until).map((f) => f.id))
    const dims = assembly ? [] : this.dimensions().filter((d) => before.has(d.feature))
    // A big model (an assembly of many parts): the views come from its mesh, in seconds rather than minutes.
    this.meshed(step)
    const big = step.mesh && step.mesh.triangles.length / 3 > MESH_DRAWING_TRIANGLES
    const job = new DrawingJob({
      body: step.body,
      bounds: boundsOf(step.body),
      dims,
      note: cut >= 0 ? ta("文字见模型", "For the text, see the model") : undefined,
      mesh: big ? { mesh: step.mesh!, edges: step.edges } : undefined,
      overview: assembly,
    })
    this.drawn = { step, text: cut >= 0, job, ...(assembly ? { pages: drawingPages(this.tree, this.components, step.parts ?? []) } : {}) }
    return this.drawn
  }

  /** A step's body meshed, once: assemblies place their parts' meshes rather than meshing the whole again. */
  private meshed(step: Step) {
    if (step.body && !step.mesh) {
      const kept = KEPT.get(step)
      if (kept?.mesh && kept.edges) {
        // Kept with the step: put this session's face and edge hashes on it.
        const faces = faceIds(step.body)
        const es = edgesOf(step.body)
        const edges = es.map((e) => e.hashCode)
        es.forEach((e) => e.delete())
        const m = kept.mesh
        const e = kept.edges
        delete kept.mesh
        delete kept.edges
        if (m.faceGroups.every((g) => g.face in faces) && e.edgeGroups.every((g) => g.edge in edges)) {
          step.mesh = { vertices: m.vertices, normals: m.normals, triangles: m.triangles, faceGroups: m.faceGroups.map((g) => ({ start: g.start, count: g.count, faceId: faces[g.face] })) }
          step.edges = { lines: e.lines, edgeGroups: e.edgeGroups.map((g) => ({ start: g.start, count: g.count, edgeId: edges[g.edge] })) }
          return
        }
      }
      Object.assign(step, step.feature.op === "component" && step.parts ? assemblyDisplay(step.parts.map((p) => p.body)) : meshBody(step.body))
    }
  }

  /** Dimensions of every feature that built (kernel/dims.ts). */
  dimensions(): Dim[] {
    const geoms = new Map<string, StepGeom>()
    for (const s of this.steps) if (s.result.state === "ok" && s.geom) geoms.set(s.feature.id, s.geom)
    const last = this.lastBuilt(this.steps.length)
    const bb = last?.body ? boundsOf(last.body) : null
    const diag = bb ? Math.hypot(bb[1][0] - bb[0][0], bb[1][1] - bb[0][1], bb[1][2] - bb[0][2]) : 50
    return dimensionsOf(this.tree, this.scope, geoms, Math.max(3, 0.06 * diag))
  }

  /**
   * Where a selector looks: a reference body's faces when `of` names one (an imported board, the part
   * next door in an assembly), else the model's. Reference faces are there to measure against and to
   * place things on; they are never edited.
   */
  private facesSource(step: Step, of: string | undefined): { shape: Shape3D; origins: string[]; ref: boolean } | null {
    const ref = of ? [...(step.refs ?? []), ...this.context].find((r) => r.id === of || r.name === of) : undefined
    if (ref) return { shape: ref.shape as Shape3D, origins: new Array(countOf(ref.shape as Shape3D, "face")).fill(of), ref: true }
    return step.body ? { shape: step.body, origins: step.origins, ref: false } : null
  }

  /** The model and its reference bodies as one shape, for finding a face or edge by its hash wherever it is. */
  private withRefs<T>(step: Step, fn: (shape: Shape3D) => T): T {
    const refs = [...(step.refs ?? []), ...this.context]
    if (!refs.length) return fn(step.body!)
    const all = compoundOf([step.body!, ...refs.map((r) => r.shape)])
    try {
      return fn(all)
    } finally {
      all.delete()
    }
  }

  /** Sizes of one or two clicked faces / edges of the latest body, and how they relate. */
  measure(targets: MeasureSpec[]): MeasureResult | null {
    const step = this.lastBuilt(this.steps.length)
    if (!step?.body || !targets.length) return null
    const two = targets.slice(0, 2)
    if (two.every((t) => t.kind === "face" || t.kind === "edge"))
      return measure(step.body, step.origins, two as MeasureTarget[]) ?? this.withRefs(step, (all) => measure(all, step.origins, two as MeasureTarget[]))
    const owned: AnyShape[] = []
    try {
      const items = two.map((t) => this.targetShape(step, t, owned))
      if (items.length < 2) return { items: [items[0].item], between: [], segment: null }
      let r: ReturnType<typeof relation>
      try {
        r = relation(items[0].shape, items[1].shape, items[0].solid && items[1].solid)
      } catch (e) {
        if (!(e instanceof TooComplex)) throw e
        return { items: items.map((x) => x.item), between: [{ name: betweenName("shortest"), value: ta(`太复杂，没有算：${e.message}`, `Too complex, not worked out: ${e.message}`) }], segment: null }
      }
      const between = [{ name: betweenName("shortest"), value: r.d <= TOUCH ? ta("0（接触）", "0 (touching)") : `${fmt(r.d)} mm` }]
      if (r.overlap > 1e-6) between.push({ name: betweenName("overlap"), value: ta(`${fmt(r.overlap)} mm³（相交）`, `${fmt(r.overlap)} mm³ (intersecting)`) })
      return { items: items.map((x) => x.item), between, segment: r.segment }
    } finally {
      owned.forEach((x) => x.delete())
    }
  }

  /** The shape a measure target stands for; shapes made here go into `owned` to be freed. */
  private targetShape(step: Step, t: MeasureSpec, owned: AnyShape[]): { shape: AnyShape; solid: boolean; item: MeasureResult["items"][number] } {
    const body = step.body!
    if (t.kind === "part") {
      const part = step.parts?.find((p) => p.name === t.name)
      if (part) {
        const st = stats(part.body)
        return {
          shape: part.body,
          solid: true,
          item: { kind: "part", hash: -1, what: ta(`零件「${t.name}」`, `Part “${t.name}”`), facts: [ta(`体积 ${fmt(st.volume)} mm³`, `Volume ${fmt(st.volume)} mm³`), ta(`外形 ${st.size.map(fmt).join("×")}`, `Overall size ${st.size.map(fmt).join("×")}`)] },
        }
      }
      const ref = [...(step.refs ?? []), ...this.context].find((r) => r.name === t.name || r.id === t.name)
      if (ref)
        return {
          shape: ref.shape,
          solid: true,
          item: { kind: "part", hash: -1, what: ta(`参考体「${ref.name}」`, `Reference body “${ref.name}”`), facts: [ta(`外形 ${sizeOf(ref.shape).map(fmt).join("×")}`, `Overall size ${sizeOf(ref.shape).map(fmt).join("×")}`)] },
        }
      const names = [...(step.parts ?? []).map((p) => p.name), ...(step.refs ?? []).map((r) => r.name), ...this.context.map((r) => r.name)]
      throw new InputError(
        ta(
          `没有叫「${t.name}」的零件或参考体${names.length ? `：现在有 ${names.join("、")}` : "（还没有拆件，整个模型只有一个实体）"}`,
          `No part or reference body named “${t.name}”${names.length ? `: there are ${names.join(", ")}` : " (nothing is split yet: the whole model is one solid)"}`,
        ),
      )
    }
    // A face or an edge is found by its hash, on the model or on a reference body.
    if (t.kind === "face" || t.kind === "edge")
      return this.withRefs(step, (all) => {
        const fs = faceInfos(all, step.origins)
        const es = t.kind === "edge" ? edgeInfos(all, fs) : []
        try {
          const x = t.kind === "face" ? fs.find((f) => f.face.hashCode === t.hash) : es.find((e) => e.edge.hashCode === t.hash)
          if (!x) throw new InputError(lostTarget())
          const shape = ("face" in x ? x.face : x.edge).clone() as AnyShape
          owned.push(shape)
          const res = measure(all, step.origins, [t])
          return { shape, solid: false, item: res?.items[0] ?? { kind: t.kind, hash: t.hash, what: t.kind === "face" ? ta("面", "Face") : ta("边", "Edge"), facts: [] } }
        } finally {
          disposeInfos(fs, es)
        }
      })
    const faces = faceInfos(body, step.origins)
    const edges: EdgeInfo[] = []
    try {
      if (t.kind === "feature") {
        const mine = faces.filter((f) => f.origin === t.id)
        const f = this.tree.features.find((x) => x.id === t.id)
        if (!f) throw new InputError(ta(`找不到特征「${t.id}」`, `Can't find feature “${t.id}”`))
        if (!mine.length)
          throw new InputError(
            ta(`「${displayName(this.tree, f)}」生成的面现在都不在了（被后面的特征盖掉或切掉了）`, `None of the faces “${displayName(this.tree, f)}” made are left (later features covered or cut them away)`),
          )
        const shape = makeCompound(mine.map((x) => x.face.clone())) as unknown as AnyShape
        owned.push(shape)
        return { shape, solid: false, item: { kind: "feature", hash: -1, what: ta(`「${displayName(this.tree, f)}」的面`, `Faces of “${displayName(this.tree, f)}”`), facts: [many(mine.length, "个面", "face")] } }
      }
      throw new InputError(lostTarget())
    } finally {
      disposeInfos(faces, edges)
    }
  }

  /**
   * STEP or STL of the body; after a split, one STEP with a named solid per part, or a zip of one STL per
   * part. STEP and 3MF carry the colours set on the parts (STL has none).
   */
  async exportBody(format: "step" | "stl" | "3mf", index?: number): Promise<Blob | null> {
    const step = this.lastBuilt(index === undefined ? this.steps.length : index + 1)
    if (!step?.body) return null
    const split = !!step.parts && step.parts.length > 1
    // A STEP part with nothing set is exported in its file's main colour.
    const looks = this.looksOf(step).map((l) => (l.look.color || !l.look.fileColor ? l : { ...l, look: { ...l.look, color: l.look.fileColor } }))
    if (format === "3mf") return threeMF(looks)
    if (!split && format === "step" && !hexOf(looks[0].look.color)) return step.body.blobSTEP()
    if (!split && format === "stl") return stlOf(step.body, step.mainName ?? "零件")
    if (format === "step") return new Blob([stepAscii(new TextDecoder().decode(stepWithLooks(looks)))], { type: "application/STEP" })
    const files = await Promise.all(
      looks.map(async (p) => ({ name: `${p.name.replace(/[\\/:*?"<>|]/g, "_")}.stl`, data: new Uint8Array(await stlOf(p.body, p.name).arrayBuffer()) })),
    )
    return zipStore(files)
  }

  dispose() {
    this.disposeFrom(0)
    this.checked = null
    this.drawn = null
    this.dropPages()
    for (const shape of this.parsed.values()) shape.delete()
    this.parsed.clear()
    this.context.forEach((r) => r.shape.delete())
    this.context = []
  }

  // ---------------------------------------------------------------- internals

  /** Last step before `i` that produced a body (ok state). */
  lastBuilt(i: number): Step | null {
    for (let k = Math.min(i, this.steps.length) - 1; k >= 0; k--) if (this.steps[k].result.state === "ok") return this.steps[k]
    return null
  }

  private disposeFrom(i: number) {
    // The drawing made from a step that goes holds its body and mesh: let go of it too.
    if (this.drawn && this.steps.indexOf(this.drawn.step) >= i) this.drawn = null
    for (const s of this.steps.slice(i)) {
      // A step brought back from the store frees only what it loaded (reading it just to free it would be silly).
      const kept = KEPT.get(s)
      if (s.ownsBody) (kept?.body ? kept.body.shape : s.body)?.delete()
      s.parts?.forEach((p) => p.owned && p.body.delete())
      s.refs?.forEach((r) => r.owned && r.shape.delete())
      ;(kept?.tools ? kept.tools.loaded : s.tools)?.forEach((t) => t.tool.delete())
    }
    this.steps.length = Math.min(this.steps.length, i)
  }

  // ------------------------------------------------------------- the store

  /** The store's key for a step key: also what else a step's result depends on (the words it is written in, the assembly around it). */
  private storeKey(key: string) {
    return `turnery-step ${STORE_VERSION}\n${agentLang()}\n${this.trackOrigins ? 1 : 0}\n${this.contextKey}\n${key}`
  }

  /**
   * A step an earlier session built with exactly this key, brought back from the store: its body stays
   * B-rep text until something reads it. Null: not kept (or unreadable), so it is built.
   */
  private restore(f: Feature, key: string, prev: Step | null): Step | null {
    if (!this.store) return null
    let rec: StepRecord
    try {
      rec = this.store.get(this.storeKey(key)) as StepRecord
    } catch {
      return null
    }
    if (!rec || rec.kind !== "step" || rec.result?.id !== f.id || rec.result.op !== f.op) return null
    // A step that passes its body through needs the one before it, as it is now.
    if (rec.body === null && prev && (prev.parts || prev.refs?.length)) return null
    const kept: Kept = {}
    const step: Step = {
      key,
      feature: f,
      result: { ...rec.result },
      body: null,
      ownsBody: false,
      origins: rec.origins,
      status: rec.status,
      sigs: rec.sigs,
      mesh: null,
      edges: null,
      ...(rec.threads ? { threads: rec.threads } : {}),
      ...(rec.geom ? { geom: rec.geom } : {}),
      ...(rec.mainName !== undefined ? { mainName: rec.mainName } : {}),
    }
    try {
      if (rec.sketch) step.sketch = { ...rec.sketch, drawing: rec.sketch.drawing === null ? null : deserializeDrawing(rec.sketch.drawing) }
    } catch {
      return null
    }
    if (rec.body !== null) {
      kept.body = new LazyShape(rec.body, rec)
      step.ownsBody = true
      if (rec.mesh) kept.mesh = rec.mesh
      if (rec.edges) kept.edges = rec.edges
    } else if (prev) {
      const before = KEPT.get(prev)
      if (before?.body) kept.body = before.body
      else step.body = prev.body
      step.mesh = prev.mesh
      step.edges = prev.edges
      if (!step.mesh && before?.mesh && before.edges) {
        kept.mesh = before.mesh
        kept.edges = before.edges
      }
      step.mainName ??= prev.mainName
    }
    if (kept.body) {
      const lazy = kept.body
      readOnUse(step, "body", () => lazy.get())
    }
    if (rec.tools?.length) {
      const tools = (kept.tools = { records: rec.tools, loaded: null as Tool[] | null })
      readOnUse(step, "tools", () => (tools.loaded ??= tools.records.map((t) => ({ tool: deserializeShape(t.brep) as Shape3D, mode: t.mode }))))
    }
    KEPT.set(step, kept)
    return step
  }

  /**
   * Put the steps this kernel built (and hasn't kept yet) in its store, within about `budgetMs`: the host
   * calls it when idle, so a cold open isn't held up writing. Returns how many are left for the next call.
   */
  persist(budgetMs = Infinity, withMesh = true): number {
    if (!this.store) return 0
    const t0 = performance.now()
    // The last body keeps its display mesh too (opening the part shows it). Not read just to compare.
    const last = this.lastBuilt(this.steps.length)
    const lazy = last ? KEPT.get(last)?.body : undefined
    const lastBody = lazy ? lazy.shape : (last?.body ?? null)
    let left = 0
    for (const s of this.steps) {
      if (!DIRTY.has(s)) continue
      if (performance.now() - t0 > budgetMs) {
        left++
        continue
      }
      DIRTY.delete(s)
      try {
        const rec = this.recordOf(s, withMesh && s.ownsBody && s.body === lastBody)
        if (rec) this.store.put(this.storeKey(s.key), rec)
      } catch {
        /* a step that can't be kept is built again next time */
      }
    }
    return left
  }

  /** A step as plain data for the store; null for what isn't kept (assemblies, imports, split parts, errors). */
  private recordOf(s: Step, last: boolean): StepRecord | null {
    if (s.result.state !== "ok" && s.result.state !== "suppressed") return null
    if (s.parts || s.refs?.length || s.interferences?.length || s.pendingOverlaps?.length || s.feature.op === "component" || s.feature.op === "import") return null
    const body = s.ownsBody ? s.body : null
    const rec: StepRecord = {
      kind: "step",
      result: { ...s.result },
      body: body ? body.serialize() : null,
      origins: s.origins,
      status: s.status,
      sigs: s.sigs,
      ...(s.sketch ? { sketch: { drawing: s.sketch.drawing ? s.sketch.drawing.serialize() : null, paths: s.sketch.paths, plane: s.sketch.plane, lines: s.sketch.lines } } : {}),
      ...(s.tools?.length ? { tools: s.tools.map((t) => ({ brep: t.tool.serialize(), mode: t.mode })) } : {}),
      ...(s.threads ? { threads: s.threads } : {}),
      ...(s.geom ? { geom: s.geom } : {}),
      ...(s.mainName !== undefined ? { mainName: s.mainName } : {}),
    }
    if (body) {
      const bounds = BOUNDS.get(body)
      const mass = MASS.get(body)
      const stats = STATS.get(body)
      if (bounds) rec.bounds = bounds
      if (mass) rec.mass = mass
      if (stats) rec.stats = stats
      // Meshed now if nothing showed it yet (a part built by the CLI): opening it then shows it at once.
      if (last && !s.mesh) this.meshed(s)
      if (last && s.mesh) {
        const faces = new Map(faceIds(body).map((h, i) => [h, i]))
        rec.mesh = { vertices: s.mesh.vertices, normals: s.mesh.normals, triangles: s.mesh.triangles, faceGroups: s.mesh.faceGroups.map((g) => ({ start: g.start, count: g.count, face: faces.get(g.faceId) ?? -1 })) }
        if (rec.mesh.faceGroups.some((g) => g.face < 0)) delete rec.mesh
      }
      if (last && s.edges && rec.mesh) {
        const es = edgesOf(body)
        const edges = new Map(es.map((e, i) => [e.hashCode, i]))
        es.forEach((e) => e.delete())
        rec.edges = { lines: s.edges.lines, edgeGroups: s.edges.edgeGroups.map((g) => ({ start: g.start, count: g.count, edge: edges.get(g.edgeId) ?? -1 })) }
        if (rec.edges.edgeGroups.some((g) => g.edge < 0)) {
          delete rec.mesh
          delete rec.edges
        }
      }
    }
    return rec
  }

  /**
   * The requirements measured on the last body. A body brought back from the store brings its results back
   * too (they take seconds on a big part): kept by the step's key and the requirements as written.
   */
  private checksOf(last: Step, tree: Tree): CheckResult[] {
    // The same body and requirements as the last rebuild (a tool that rebuilds to read the report): the same results.
    const same = JSON.stringify([tree.checks, this.contextKey])
    const copy = (rs: CheckResult[]) => rs.map((r) => ({ ...r, faces: [...r.faces], edges: [...r.edges] }))
    if (this.checked?.step === last && this.checked.same === same) return copy(this.checked.results)
    const results = this.measureChecks(last, tree)
    this.checked = { step: last, same, results: copy(results) }
    return results
  }

  private measureChecks(last: Step, tree: Tree): CheckResult[] {
    const run = () => runChecks(last.body!, last.origins, tree.checks!, this.scope, this.checkBodies(last))
    if (!this.store || last.parts || last.refs?.length || this.context.length) return run()
    const key = this.storeKey(`checks\n${JSON.stringify(tree.checks)}\n${last.key}`)
    const body = last.body!
    try {
      const rec = this.store.get(key) as ChecksRecord | null
      if (rec?.kind === "checks" && Array.isArray(rec.results)) {
        const faces = faceIds(body)
        const es = edgesOf(body)
        const edges = es.map((e) => e.hashCode)
        es.forEach((e) => e.delete())
        if (rec.results.every((r) => r.faces.every((i) => i in faces) && r.edges.every((i) => i in edges)))
          return rec.results.map((r) => ({ ...r, faces: r.faces.map((i) => faces[i]), edges: r.edges.map((i) => edges[i]) }))
      }
    } catch {
      /* measured again below */
    }
    const results = run()
    try {
      const faces = new Map(faceIds(body).map((h, i) => [h, i]))
      const es = edgesOf(body)
      const edges = new Map(es.map((e, i) => [e.hashCode, i]))
      es.forEach((e) => e.delete())
      const kept = results.map((r) => ({ ...r, faces: r.faces.map((h) => faces.get(h) ?? -1), edges: r.edges.map((h) => edges.get(h) ?? -1) }))
      if (kept.every((r) => !r.faces.includes(-1) && !r.edges.includes(-1))) this.store.put(key, { kind: "checks", results: kept } satisfies ChecksRecord)
    } catch {
      /* not kept: measured again next time */
    }
    return results
  }

  private base(f: Feature, key: string, prev: Step | null, tree: Tree, result: Partial<FeatureResult>): Step {
    return {
      key,
      feature: f,
      result: { id: f.id, op: f.op, name: displayName(tree, f), state: "ok", ms: 0, ...result },
      body: prev?.body ?? null,
      ownsBody: false,
      origins: prev?.origins ?? [],
      status: (prev?.origins ?? []).map(() => "kept"),
      sigs: prev?.sigs ?? [],
      mesh: prev?.mesh ?? null,
      edges: prev?.edges ?? null,
      parts: prev?.parts?.map((p) => ({ ...p, owned: false })),
      partOrigins: prev?.partOrigins,
      mainName: prev?.mainName,
      refs: prev?.refs?.map((r) => ({ ...r, owned: false })),
    }
  }

  private skip(f: Feature, key: string, prev: Step | null, tree: Tree): Step {
    return this.base(f, key, prev, tree, { state: "skipped", message: SKIPPED() })
  }

  private run(f: Feature, key: string, prev: Step | null, tree: Tree): Step {
    const t0 = performance.now()
    const step = this.base(f, key, prev, tree, {})
    const warnings: string[] = []
    try {
      const dup = tree.features.findIndex((x) => x.id === f.id)
      if (tree.features[dup] !== f) throw new InputError(ta(`特征 id「${f.id}」重复了`, `Feature id “${f.id}” is used twice`))
      const part = partOf(f, tree)
      const g = part !== f.part ? ({ ...f, part } as Feature) : f
      const isNew = startsPart(g, prev)
      if (!isNew && g.part && BODY_OPS.has(f.op) && prev?.body && !(prev.parts && prev.parts.length > 1) && g.part !== (prev.mainName ?? "主体"))
        throw new InputError(
          ta(
            `没有叫「${g.part}」的零件：现在只有一个实体${prev.mainName ? `「${prev.mainName}」` : ""}。要新建零件，就在加料（拉伸、旋转、扫掠、放样）时写这个名字`,
            `No part named “${g.part}”: there is only one solid${prev.mainName ? ` “${prev.mainName}”` : ""}. To make a new part, write this name on a feature that adds material (extrude, revolve, sweep, loft)`,
          ),
        )
      const assembly = tree.features.some((x) => x.op === "component")
      if (assembly && f.op !== "component")
        throw new InputError(ta("装配里只能放零件（component）。要改零件的形状，用 open_part 打开它的文件", "An assembly can hold only parts (component). To change a part's shape, open its file with open_part"))
      const out =
        f.op === "split"
          ? this.split(f, prev, warnings)
          : f.op === "component"
            ? this.component(f, prev, warnings)
            : isNew
            ? this.newPart(g, prev!, warnings)
            : prev?.parts && prev.parts.length > 1 && (BODY_OPS.has(f.op) || (f.op === "import" && (f.mode ?? "reference") !== "reference"))
              ? this.onParts(g, prev, prev.parts, warnings)
              : this.apply(f, prev, warnings)
      // The first addition may name the body: it is that part until a second one comes.
      if (!prev?.body && g.part && addsMaterial(g)) step.mainName = g.part
      if (out.parts) step.parts = out.parts
      if (out.ref) step.refs = [...(step.refs ?? []), { id: f.id, name: displayName(tree, f), shape: out.ref, ...meshBody(out.ref as Shape3D), owned: true }]
      Object.assign(step.result, { summary: out.summary, selected: out.selected })
      if (out.sketch) step.sketch = out.sketch
      if (out.tools) step.tools = out.tools
      if (out.threads) step.threads = out.threads
      if (out.geom) step.geom = out.geom
      if (out.body) {
        // Nothing left (a cut through the whole solid): this step's error, not the whole rebuild's.
        // The body's size and volume are measured once, on the last body (rebuild), not after every step:
        // on a lofted body the exact box and volume took over a second per step.
        if (!faceIds(out.body).length)
          throw new InputError(
            ta("这一步之后什么都不剩了：切除把整个实体都去掉了。改小切除的范围，或者换一个草图", "Nothing is left after this step: the cut removed the whole solid. Make the cut smaller, or use another sketch"),
          )
        this.commitBody(step, prev, out.body, f.id)
        // A component's faces are its part file's: its slivers are reported there, not in the assembly.
        const sliver = this.componentOnly || f.op === "sketch" || f.op === "import" || f.op === "component" ? null : this.slivers(step)
        if (sliver) warnings.push(sliver)
        const narrow = !this.componentOnly && BODY_OPS.has(f.op) && !this.lettering(f) ? this.narrows(step) : null
        if (narrow) warnings.push(narrow)
      }
      // Each part's faces are a run of the compound's, in part order.
      if (out.body && step.parts) {
        let at = 0
        step.partOrigins = step.parts.map((p) => {
          const n = faceIds(p.body).length
          const o = step.origins.slice(at, at + n)
          at += n
          return o
        })
      }
    } catch (e) {
      const ex = explain(f.op, describeError(e))
      Object.assign(step.result, { state: "error", message: ex.message, hint: ex.hint })
    }
    if (warnings.length) step.result.warnings = warnings
    step.result.ms = performance.now() - t0
    return step
  }

  /** Mesh the new body, classify its faces against the previous one, carry provenance forward. */
  private commitBody(step: Step, prev: Step | null, body: Shape3D, id: string) {
    const identity = step.feature.op === "component" || !this.trackOrigins
    if (identity) {
      const ids = step.parts ? [...new Set(step.parts.flatMap((p) => faceIds(p.body)))] : faceIds(body)
      FACE_IDS.set(body, ids)
      const byHash = new Map(prev?.body ? faceIds(prev.body).map((h, i) => [h, i]) : [])
      step.body = body
      step.ownsBody = true
      step.mesh = null
      step.edges = null
      step.sigs = []
      step.status = ids.map((h) => byHash.has(h) ? "kept" : "new")
      step.origins = ids.map((h) => { const i = byHash.get(h); return i === undefined || !prev ? id : prev.origins[i] })
      step.result.faces = { new: step.status.filter((s) => s === "new").length, modified: 0 }
      return
    }
    const faces = facesOf(body)
    const prevFaces = prev?.body ? facesOf(prev.body) : null
    // A face the step left alone is the very same face in the new body (booleans and fillets keep
    // untouched faces): its signature is the old one, and it is kept. Only the faces the step made or
    // changed are integrated and projected, not every face of a big body after every step.
    const same = prevFaces && prev && prev.sigs.length === prevFaces.length ? sameFaces(faces, prevFaces) : null
    const known = same ? (i: number) => (same[i] >= 0 ? prev!.sigs[same[i]] : null) : undefined
    // Only those faces are meshed, for their signatures; the body's display mesh is made when the step is
    // shown (meshing the whole of a big body after every step took a third of a rebuild).
    const fresh = known ? faces.filter((_, i) => !known(i)) : faces
    const part = fresh.length === faces.length ? null : compoundOf(fresh)
    const mesh = !fresh.length ? NO_MESH : meshFaces(part ?? body)
    part?.delete()
    const sigs = faceSignatures(faces, mesh, known)
    const cls = classifyFaces(prevFaces, prev?.sigs ?? null, sigs, 1e-4, same)
    prevFaces?.forEach((pf) => pf.delete())
    faces.forEach((x) => x.delete())
    step.body = body
    step.ownsBody = true
    step.mesh = null
    step.edges = null
    step.sigs = sigs
    step.status = cls.map((c) => c.status)
    step.origins = cls.map((c) => (c.match >= 0 && prev ? prev.origins[c.match] : id))
    step.result.faces = {
      new: step.status.filter((s) => s === "new").length,
      modified: step.status.filter((s) => s === "modified").length,
    }
  }

  /** New faces too small to be meant: two faces nearly coinciding, or a cut grazing a face. */
  private slivers(step: Step): string | null {
    if (!step.body || !step.status.some((s) => s === "new")) return null
    const faces = facesOf(step.body)
    try {
      // The faces' signatures measured their areas already (the same integration).
      const areas = step.sigs.length === faces.length ? step.sigs.map((s) => s.area) : faces.map((f) => measureArea(f))
      const total = areas.reduce((a, b) => a + b, 0)
      let tiny = areas.filter((a, i) => step.status[i] === "new" && a < SLIVER_AREA && a < 1e-5 * total)
      if (!tiny.length) return null
      // Lettering: where a glyph's strokes cross (the leg of an R into its bowl) the
      // fused strokes keep a wall a few µm wide. It is the font's shape, already in
      // the tool before any boolean; only slivers the boolean made are reported.
      if (this.lettering(step.feature)) {
        const own = (step.tools ?? []).flatMap((t) => toolSlivers(t.tool))
        tiny = tiny.filter((a) => {
          const k = own.findIndex((b) => Math.abs(a - b) <= 1e-3 * b + 1e-9)
          if (k < 0) return true
          own.splice(k, 1)
          return false
        })
        if (!tiny.length) return null
      }
      return ta(
        `生成了 ${tiny.length} 个极小的面（最小 ${Math.min(...tiny).toPrecision(2)} mm²）：多半是两个面几乎重合，或者切除擦着面切过去`,
        `Made ${many(tiny.length, "", "tiny face")} (smallest ${Math.min(...tiny).toPrecision(2)} mm²): most likely two faces almost coincide, or a cut grazes a face`,
      )
    } finally {
      faces.forEach((f) => f.delete())
    }
  }

  /**
   * A slit or a thin wall this step left: faces of the same solid facing each other closer than a
   * 3D printer can make (proximity.ts). Skipped on big bodies (it's a hint, not worth seconds).
   */
  private narrows(step: Step): string | null {
    if (!step.body) return null
    const fresh = step.status.filter((s) => s === "new").length
    if (!fresh || fresh > 150 || step.status.length > 3000) return null
    const faces = facesOf(step.body)
    const solids = solidsOf(step.body)
    try {
      // Which solid each face is on: parts and pieces that are apart on purpose aren't compared.
      const group = faces.map(() => 0)
      if (solids.length > 1) {
        const byHash = new Map<number, number[]>()
        faces.forEach((f, i) => byHash.set(f.hashCode, [...(byHash.get(f.hashCode) ?? []), i]))
        solids.forEach((so, k) => {
          for (const sf of facesOf(so)) {
            for (const i of byHash.get(sf.hashCode) ?? []) if (faces[i].isSame(sf)) group[i] = k
            sf.delete()
          }
        })
      }
      // Boxes from the display mesh (each face's triangles, padded by more than the mesh's deflection):
      // exact boxes of spline faces took seconds per step, and this only picks which pairs to measure.
      const boxes = step.sigs.length === faces.length ? step.sigs.map((s) => (s.box ? padBox(s.box, MESH_SLACK) : null)) : undefined
      const spot = narrowSpot(faces, step.status.map((s) => s === "new"), group, undefined, boxes)
      if (!spot) return null
      const p = `(${spot.at.map((x) => fmt(x)).join(", ")})`
      if (agentLang() === "en")
        return spot.kind === "slit"
          ? `Left a narrow slit only ${fmt(spot.d)} mm wide (near ${p}): two faces facing each other this close are most likely misaligned and meant to touch. If the gap is on purpose, 3D printing usually needs at least 0.4 mm`
          : `Left a thin wall only ${fmt(spot.d)} mm thick (near ${p}): 3D printing usually needs at least 0.8 mm (two line widths), injection molding about 1 mm. If it's this thin on purpose, ignore this`
      const at = `${p} 附近`
      return spot.kind === "slit"
        ? `留下了一条只有 ${fmt(spot.d)} mm 的窄缝（${at}）：两个面对面的面隔得这么近，多半是没对齐、本来要贴上；有意留缝的话，3D 打印一般至少要 0.4 mm`
        : `留下了只有 ${fmt(spot.d)} mm 的薄壁（${at}）：3D 打印一般至少要 0.8 mm（两圈线宽），注塑约 1 mm；有意这么薄就可以不管`
    } finally {
      faces.forEach((f) => f.delete())
      solids.forEach((so) => so.delete())
    }
  }

  /** Does this feature make its shape from a sketch with text in it? */
  private lettering(f: Feature): boolean {
    const sk = "sketch" in f && typeof f.sketch === "string" ? this.tree.features.find((x) => x.id === f.sketch) : undefined
    return sk?.op === "sketch" && sk.shapes.some((x) => x.type === "text")
  }

  private plane(ref: PlaneRef, prev: Step | null): ResolvedPlane {
    const P = PLANES[ref.plane]
    let coord = ref.offset !== undefined ? num(ref.offset, this.scope) : 0
    let label = ref.offset !== undefined && coord !== 0 ? ta(`${P.label}偏移 ${fmt(coord)}`, `${P.en} offset ${fmt(coord)}`) : planeLabel(ref.plane)
    let flipped = false
    if (ref.face) {
      const src = prev ? this.facesSource(prev, ref.face.of) : null
      if (!src) throw new InputError(ta("还没有实体，草图不能贴在面上", "No solid yet: the sketch can't go on a face"))
      const faces = faceInfos(src.shape, src.origins)
      try {
        const sel = selectFaces(ref.face, faces, this.scope)
        if (sel.some((x) => x.kind !== "plane" || !x.normal)) throw new InputError(ta("选中的面不是平面，草图贴不上去", "The selected face isn't planar: the sketch can't go on it"))
        // An inclined face: the sketch lies on it, centred on it, x level, y up the slope.
        if (sel.some((x) => Math.abs(dot(x.normal!, P.normal)) < 0.9999)) {
          if (sel.length > 1) throw new InputError(ta("斜面只能选一个：加 near 或 expect: 1", "Select only one inclined face: add near or expect: 1"))
          if (ref.tilt) throw new InputError(ta("贴在斜面上时不用 tilt", "Don't use tilt on an inclined face"))
          const f = sel[0]
          const fr = faceFrame(f.center, f.normal!)
          return { name: ref.plane, origin: add(fr.origin, mul(fr.normal, coord)), x: fr.x, y: fr.y, normal: fr.normal, label: ta(`斜面（${faceShape(f)}）`, `Inclined face (${faceShape(f)})`), custom: true }
        }
        const coords = new Set(sel.map((x) => r2(x.center[P.axis])))
        if (coords.size > 1) throw new InputError(ta("选中的面不在同一高度，加 near 或 expect 只选一个", "The selected faces aren't at the same height: add near or expect to select only one"))
        coord += sel[0].center[P.axis]
        flipped = dot(sel[0].normal!, P.normal) < 0
        label = ta(`面（${faceShape(sel[0])}）`, `Face (${faceShape(sel[0])})`)
      } finally {
        disposeInfos(faces)
      }
    }
    // A datum plane flush with the body's far side (the back, the bottom…) is seen from outside that side too.
    // The exact box of a big body takes a second: only worked out when the plane is near a side of the box
    // its mesh spans (the exact one is that, grown by less than MESH_SPREAD).
    const inner = prev?.body && !ref.face && !ref.tilt ? meshBounds(prev.sigs) : null
    const nearSide = !inner || (coord > inner[1][P.axis] - 1e-3 && coord < inner[1][P.axis] + MESH_SPREAD) || (coord < inner[0][P.axis] + 1e-3 && coord > inner[0][P.axis] - MESH_SPREAD)
    if (!ref.face && !ref.tilt && prev?.body && nearSide) {
      // Cached per body: every sketch on it asks.
      const [lo, hi] = boundsOf(prev.body).map((b) => b[P.axis])
      const outward = Math.abs(coord - hi) < 1e-3 ? 1 : Math.abs(coord - lo) < 1e-3 ? -1 : 0
      flipped = outward !== 0 && outward !== Math.sign(P.normal[P.axis])
    }
    const origin: V3 = [0, 0, 0]
    origin[P.axis] = coord
    if (ref.tilt) {
      const k = AXIS[ref.tilt.axis]
      const a = num(ref.tilt.angle, this.scope)
      const turn = (v: V3) => rotate(v, k, a)
      return { name: ref.plane, origin: turn(origin), x: turn(P.x), y: turn(P.y), normal: turn(P.normal), label: ta(`${label} · 绕 ${ref.tilt.axis} 转 ${fmt(a)}°`, `${label} · turned ${fmt(a)}° about ${ref.tilt.axis}`), custom: true }
    }
    return { name: ref.plane, origin, x: P.x, y: P.y, normal: P.normal, label, flipped }
  }

  private sketchOf(id: string): NonNullable<Step["sketch"]> {
    const s = this.steps.find((x) => x.feature.id === id)
    if (!s) throw new InputError(ta(`找不到草图「${id}」（必须在这个特征之前）`, `Can't find sketch “${id}” (it must come before this feature)`))
    if (s.result.state === "suppressed") throw new InputError(ta(`草图「${id}」被压缩了`, `Sketch “${id}” is suppressed`))
    if (s.feature.op !== "sketch" || !s.sketch) throw new InputError(ta(`「${id}」不是草图`, `“${id}” isn't a sketch`))
    return s.sketch
  }

  private toolsOf(id: string): Tool[] {
    const s = this.steps.find((x) => x.feature.id === id)
    if (!s) throw new InputError(ta(`找不到特征「${id}」（必须在这个特征之前）`, `Can't find feature “${id}” (it must come before this feature)`))
    if (s.result.state === "suppressed") throw new InputError(ta(`「${id}」被压缩了，不能阵列或镜像`, `“${id}” is suppressed: it can't be patterned or mirrored`))
    if (!s.tools?.length) throw new InputError(ta(`「${id}」不是加料、切除或孔特征，不能阵列或镜像`, `“${id}” isn't a feature that adds material, cuts or makes holes: it can't be patterned or mirrored`))
    return s.tools
  }

  private bigLength(body: Shape3D | null) {
    if (!body) return 1000
    const [a, b] = body.boundingBox.bounds as [V3, V3]
    return 2 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + 10
  }

  /** One feature on one body. A new body has every face bounded, so it meshes (see `bounded`). */
  private apply(f: Feature, prev: Step | null, warnings: string[]): ApplyOut {
    const out = this.applyOp(f, prev, warnings)
    if (out.body && out.body !== prev?.body) out.body = bounded(out.body)
    return out
  }

  private applyOp(
    f: Feature,
    prev: Step | null,
    warnings: string[],
  ): ApplyOut {
    const n = (v: number | string) => num(v, this.scope)
    const int = (v: number | string, min: number, what: string) => count(n(v), min, what)
    const body = prev?.body ?? null
    switch (f.op) {
      case "sketch": {
        const plane = this.plane(f.on, prev)
        const { drawing, paths } = sketchDrawing(f.shapes, this.scope, plane.flipped)
        let lines: number[] = []
        if (drawing) {
          const sk = sketchOn(drawing.clone(), plane)
          const faceShape = sketchFaces(sk)
          lines = Array.from(meshEdges(faceShape).lines)
          faceShape.delete?.()
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ;(sk as any).delete?.()
        }
        // Open paths drawn as their segments, on the plane.
        const at = (p: [number, number]) => add(plane.origin, add(mul(plane.x, p[0]), mul(plane.y, p[1])))
        const pathLines = paths.flatMap((pts) => pts.slice(1).flatMap((p, i) => [...at(pts[i]), ...at(p)]))
        return { sketch: { drawing, paths, plane, lines: Float32Array.from([...lines, ...pathLines]) }, geom: { op: "sketch", plane: frameOf(plane) }, summary: `${plane.label} · ${listed(f.shapes.map(shapeName))}` }
      }
      case "import": {
        const asset = this.assets.get(f.file)
        if (!asset)
          throw new InputError(
            this.assetsGiven
              ? ta(`没有读到「${f.file}」`, `Couldn't read “${f.file}”`)
              : ta("导入 STEP 要在项目里打开这个零件（工作台或桌面版）：这里读不到它引用的文件", "Importing STEP needs this part opened in a project (the workbench or the desktop app): the files it refers to can't be read here"),
          )
        if (!asset.shape) throw new InputError(ta(`「${f.file}」读不了：${asset.error ?? "不是能读的 STEP 文件"}`, `Can't read “${f.file}”: ${asset.error ?? "not a readable STEP file"}`))
        let shape = asset.shape.clone() as AnyShape
        for (const r of f.rotate ?? []) shape = shape.rotate(n(r.angle), [0, 0, 0], AXIS[r.axis])
        if (f.at) shape = shape.translate(f.at.map(n) as V3)
        const mode = f.mode ?? "reference"
        const summary = `${mode === "reference" ? ta("参考体", "Reference body") : mode === "add" ? ta("并入", "Added") : ta("减去", "Subtracted")} ${f.file} · ${sizeOf(shape).map(fmt).join(" × ")}`
        if (mode === "reference") return { ref: shape, summary }
        if (!body) {
          if (mode === "add") return { body: shape as Shape3D, summary }
          shape.delete()
          throw new InputError(ta("还没有实体，没有东西可以减", "No solid yet: nothing to subtract from"))
        }
        const out = mode === "add" ? body.fuse(shape as Shape3D) : body.cut(shape as Shape3D)
        shape.delete()
        return { body: out, summary }
      }
      case "extrude": {
        const sk = this.sketchOf(f.sketch)
        const { plane } = sk
        const mode = f.mode ?? "add"
        const ways = [f.distance !== undefined, !!f.through, !!f.until].filter(Boolean).length
        if (ways !== 1) throw new InputError(ta("拉伸的 distance、until、through 正好写一个", "Write exactly one of the extrude's distance, until, through"))
        const profile = f.thin ? thinProfile(sk.drawing, sk.paths, n(f.thin.t), f.thin.side ?? "center") : regionOf(sk, f.sketch)
        let origin = plane.origin
        let dir = plane.normal
        if (f.direction === "reverse") dir = mul(plane.normal, -1)
        let tool: Shape3D
        let how: string
        if (f.through) {
          if (mode !== "cut") throw new InputError(ta("「贯穿」只用于切除", "“Through all” is only for cuts"))
          if (f.draft) throw new InputError(ta("贯穿切除不能带拔模角", "A through-all cut can't have a draft angle"))
          const d = 2 * this.bigLength(body)
          origin = add(plane.origin, mul(plane.normal, -d / 2))
          dir = plane.normal
          tool = mergeOverlaps(sketchOn(profile.clone(), plane, origin).extrude(d, { extrusionDirection: dir }) as Shape3D)
          how = ta("贯穿", "through all")
        } else if (f.until) {
          if (mode === "intersect") throw new InputError(ta("求交不能和成形到（until）一起用", "Intersect can't be used with up to (until)"))
          if (f.direction === "both") throw new InputError(ta("两侧对称（both）不能和成形到（until）一起用", "Symmetric (both) can't be used with up to (until)"))
          if (f.draft) throw new InputError(ta("成形到不能带拔模角：先成形到，再用拔模特征", "Up to can't have a draft angle: extrude up to first, then add a draft feature"))
          if (!body || !prev) throw new InputError(ta("还没有实体，没有可以成形到的面", "No solid yet: there is no face to extrude up to"))
          if (f.until === "next") {
            const long = mergeOverlaps(sketchOn(profile.clone(), plane, origin).extrude(2 * this.bigLength(body), { extrusionDirection: dir }) as Shape3D)
            const got = untilNext(long, body, origin, dir, mode)
            long.delete()
            tool = got.tool
            how = ta(`成形到下一面（实际 ${fmt(got.length)} mm）`, `up to next (actually ${fmt(got.length)} mm)`)
          } else {
            const target = planeFace(body, prev.origins, f.until.face, this.scope, ta("成形到的面", "The up-to face"))
            const offset = f.until.offset !== undefined ? n(f.until.offset) : 0
            if (Math.abs(Math.abs(dot(target.normal, dir)) - 1) < 1e-6) {
              const d = dot(sub(target.center, origin), dir) - offset
              if (!(d > 1e-6)) throw new InputError(ta("这个面在草图的另一侧：换个方向（direction: reverse），或者选别的面", "This face is on the other side of the sketch: flip the direction (direction: reverse), or select another face"))
              tool = mergeOverlaps(sketchOn(profile.clone(), plane, origin).extrude(d, { extrusionDirection: dir }) as Shape3D)
              how = ta(`成形到面（${fmt(d)} mm）`, `up to face (${fmt(d)} mm)`)
            } else {
              if (offset) throw new InputError(ta("成形到斜面时不能带 offset", "Up to an inclined face can't have an offset"))
              const faces = faceInfos(body, prev.origins)
              try {
                const face = selectFaces(f.until.face, faces, this.scope)[0]
                const skt = sketchOn(profile.clone(), plane, origin)
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                if (!("extrudeUntil" in (skt as any))) throw new InputError(ta("成形到斜面只支持一个闭合轮廓", "Up to an inclined face supports only one closed profile"))
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                tool = (skt as any).extrudeUntil(face.face, { extrusionDirection: dir }) as Shape3D
              } catch (e) {
                if (e instanceof InputError) throw e
                throw new InputError(ta("这个面挡不住整个轮廓：选一个能盖住整个草图的面", "This face doesn't cover the whole profile: select a face that covers the whole sketch"))
              } finally {
                disposeInfos(faces)
              }
              how = ta("成形到斜面", "up to inclined face")
            }
          }
        } else {
          const d = n(f.distance!)
          if (!(d > 0)) throw new InputError(ta("拉伸距离必须大于 0", "The extrude distance must be greater than 0"))
          if (f.direction === "both") origin = add(origin, mul(plane.normal, -d / 2))
          if (f.draft !== undefined && n(f.draft) !== 0) {
            const angle = n(f.draft)
            if (f.direction === "both") throw new InputError(ta("两侧对称（both）不能带拔模角", "Symmetric (both) can't have a draft angle"))
            tool = taperedExtrude(profile, angle, d, plane, origin, dir)
          } else tool = mergeOverlaps(sketchOn(profile.clone(), plane, origin).extrude(d, { extrusionDirection: dir }) as Shape3D)
          how = ta(
            `${f.direction === "both" ? "两侧对称 " : f.direction === "reverse" ? "反向 " : ""}${fmt(d)} mm${f.draft ? ` · 拔模 ${fmt(n(f.draft))}°` : ""}`,
            `${f.direction === "both" ? "symmetric " : f.direction === "reverse" ? "reversed " : ""}${fmt(d)} mm${f.draft ? ` · draft ${fmt(n(f.draft))}°` : ""}`,
          )
        }
        if (f.onto) {
          if (f.through || f.until || f.draft) throw new InputError(ta("onto（沿面等深）只和 distance 一起用，不能带 through、until、draft", "onto (same depth along a face) goes only with distance, not with through, until, draft"))
          if (mode === "intersect") throw new InputError(ta("onto 用于切除或加料", "onto is for cutting or adding material"))
          if (!body || !prev) throw new InputError(ta("还没有实体，没有面可以贴", "No solid yet: there is no face to follow"))
          tool.delete()
          const long = mergeOverlaps(sketchOn(profile.clone(), plane, add(plane.origin, mul(plane.normal, -this.bigLength(body)))).extrude(2 * this.bigLength(body), { extrusionDirection: plane.normal }) as Shape3D)
          const band = this.band(body, prev.origins, f.onto, n(f.distance!), mode)
          tool = long.intersect(band.shape)
          long.delete()
          band.shape.delete()
          // Projected straight through, the sketch also lands on the far side of a cylinder: keep the side it faces.
          if (band.axis) {
            const side = dot(sub(plane.origin, band.axis.p), plane.normal)
            if (Math.abs(side) > 1e-6) {
              const near = solidsOf(tool).filter((x) => {
                const [a, b] = x.boundingBox.bounds as [V3, V3]
                return dot(sub(mul(add(a, b), 0.5), band.axis!.p), plane.normal) * side > 0
              })
              if (!near.length) throw new InputError(ta("草图投影不到这个圆柱面上：把草图挪到面的正前方", "The sketch doesn't project onto this cylinder face: move the sketch to directly in front of the face"))
              const kept = compoundOf(near)
              tool.delete()
              tool = kept
            }
          }
          if (measureShapeVolumeProperties(tool).volume < 1e-9) throw new InputError(ta("草图投影不到选中的面上：把草图挪到面的正前方", "The sketch doesn't project onto the selected face: move the sketch to directly in front of the face"))
          how = ta(`沿${band.what}等深 ${fmt(n(f.distance!))} mm`, `${fmt(n(f.distance!))} mm deep along the ${band.what}`)
        }
        const next = applyTool(body, tool, mode, warnings, this.componentOnly)
        const box = profile.boundingBox.bounds as [[number, number], [number, number]]
        return {
          body: next,
          tools: [{ tool, mode }],
          geom: f.through ? undefined : { op: "extrude", plane: frameOf(plane), start: origin, dir, box: [box[0], box[1]] },
          summary: ta(
            `${f.thin ? `薄壁 ${fmt(n(f.thin.t))} · ` : ""}${mode === "cut" ? "切除" : mode === "intersect" ? "求交" : "加料"} ${how}`,
            `${f.thin ? `Thin ${fmt(n(f.thin.t))} · ` : ""}${mode === "cut" ? "Cut" : mode === "intersect" ? "Intersect" : "Add"} ${how}`,
          ),
        }
      }
      case "revolve": {
        const sk = this.sketchOf(f.sketch)
        const { plane } = sk
        let drawing = regionOf(sk, f.sketch)
        const axis = AXIS[f.axis]
        const angle = f.angle !== undefined ? n(f.angle) : 360
        if (!(angle > 0 && angle <= 360)) throw new InputError(ta("旋转角度要在 0–360° 之间", "The revolve angle must be between 0 and 360°"))
        // The profile may touch the axis but not cross it.
        const side = axisSide(plane, axis)
        if (side) {
          const [lo, hi] = reach(drawing, side)
          if (lo < -1e-6 && hi > 1e-6) throw new InputError(ta("轮廓跨过了旋转轴：旋转体只画轴一侧的半截面", "The profile crosses the revolve axis: for a revolve, draw only the half section on one side of the axis"))
          drawing = polesAtCurveEnds(drawing, side)
        }
        const mode = f.mode ?? "add"
        if (f.symmetric && f.start !== undefined) throw new InputError(ta("start 和 symmetric 只写一个", "Write only one of start and symmetric"))
        const start = f.symmetric ? -angle / 2 : f.start !== undefined ? n(f.start) : 0
        let tool = mergeOverlaps(sketchOn(drawing.clone(), plane).revolve(axis, { origin: [0, 0, 0], angle }) as Shape3D)
        if (start) tool = tool.rotate(start, [0, 0, 0], axis)
        const next = applyTool(body, tool, mode, warnings, this.componentOnly)
        const from = f.symmetric ? ta(" · 两侧对称", " · symmetric") : start ? ta(` · 从 ${fmt(start)}° 起`, ` · from ${fmt(start)}°`) : ""
        return {
          body: next,
          tools: [{ tool, mode }],
          geom: { op: "revolve", plane: frameOf(plane) },
          summary: ta(
            `${mode === "cut" ? "旋转切除" : mode === "intersect" ? "旋转求交" : "旋转"} ${fmt(angle)}°${from} · 绕 ${f.axis} 轴`,
            `${mode === "cut" ? "Revolve cut" : mode === "intersect" ? "Revolve intersect" : "Revolve"} ${fmt(angle)}°${from} · about the ${f.axis} axis`,
          ),
        }
      }
      case "fillet":
      case "chamfer": {
        if (!body) throw new InputError(noSolid())
        const size = n(f.op === "fillet" ? f.r : f.d)
        if (!(size > 0)) throw new InputError(ta(`${f.op === "fillet" ? "半径" : "距离"}必须大于 0`, `The ${f.op === "fillet" ? "radius" : "distance"} must be greater than 0`))
        const faces = faceInfos(body, prev!.origins)
        const edges = edgeInfos(body, faces)
        try {
          const sel = selectEdges(f.edges, edges, faces, this.scope)
          const list = sel.map((e) => e.edge)
          const next = f.op === "fillet" ? body.fillet(size, (e) => e.inList(list)) : body.chamfer(size, (e) => e.inList(list))
          const first = sel[0]
          const geom: StepGeom = { op: "edges", at: first.mid, out: outward(first, faces), count: sel.length }
          return { body: next, selected: sel.length, geom, summary: `${f.op === "fillet" ? "R" : "C"}${fmt(size)} · ${many(sel.length, "条边", "edge")}` }
        } finally {
          disposeInfos(faces, edges)
        }
      }
      case "shell": {
        if (!body) throw new InputError(noSolid())
        const t = n(f.t)
        if (!(t > 0)) throw new InputError(ta("壁厚必须大于 0", "The wall thickness must be greater than 0"))
        const faces = faceInfos(body, prev!.origins)
        try {
          const sel = selectFaces(f.open, faces, this.scope)
          const list = sel.map((x) => x.face)
          const next = body.shell(t, (ff) => ff.inList(list))
          const before = measureShapeVolumeProperties(body).volume
          const after = measureShapeVolumeProperties(next).volume
          if (after > before * 0.98) throw new InputError(ta("抽壳后体积几乎没变：内核没有真正抽空，试试更小的壁厚", "The volume barely changed after the shell: the kernel didn't really hollow it out. Try a smaller wall thickness"))
          return { body: next, selected: sel.length, geom: shellGeom(sel[0]), summary: ta(`壁厚 ${fmt(t)} · 开口 ${sel.length} 个面`, `Wall ${fmt(t)} · ${many(sel.length, "", "open face")}`) }
        } finally {
          disposeInfos(faces)
        }
      }
      case "hole": {
        if (!body) throw new InputError(ta("还没有实体，不能打孔", "No solid yet: can't make a hole"))
        const plane = this.plane(f.on, prev)
        let std: ReturnType<typeof standardHole> | null = null
        try {
          std = f.standard ? standardHole(f.standard) : null
        } catch (e) {
          throw new InputError((e as Error).message)
        }
        if (!std && f.d === undefined) throw new InputError(ta("孔要么给 d（孔径），要么给 standard（标准孔）", "A hole needs either d (the diameter) or standard (a standard hole)"))
        const d = std ? std.d : n(f.d!)
        if (!(d > 0)) throw new InputError(ta("孔径必须大于 0", "The hole diameter must be greater than 0"))
        // A heat-set insert's hole is blind (insert length + 1); every other hole goes through unless told.
        const depth = f.depth !== undefined ? n(f.depth) : (std?.depth ?? this.bigLength(body))
        const drill = f.reverse ? plane.normal : mul(plane.normal, -1)
        const cbore = f.cbore ? { r: n(f.cbore.d) / 2, depth: n(f.cbore.depth) } : std?.cbore && { r: std.cbore.d / 2, depth: std.cbore.depth }
        const csink = f.csink ? { r: n(f.csink.d) / 2, angle: f.csink.angle !== undefined ? n(f.csink.angle) : 90 } : std?.csink && { r: std.csink.d / 2, angle: 90 }
        const template = () => holeTool(d / 2, depth, cbore, csink)
        const centers = f.at.map(([u, v]) => add(plane.origin, add(mul(plane.x, n(u)), mul(plane.y, n(v)))))
        const parts = centers.map((c) => orient(template(), drill, c))
        const tool = parts.length === 1 ? parts[0] : (makeCompound(parts) as unknown as Shape3D)
        const next = applyTool(body, tool, "cut", warnings, this.componentOnly)
        const kind = std ? std.label : `${cbore ? ta("沉头孔", "Counterbored hole") : csink ? ta("埋头孔", "Countersunk hole") : ta("孔", "Hole")} ⌀${fmt(d)}`
        return {
          body: next,
          tools: [{ tool, mode: "cut" }],
          summary: `${kind} × ${f.at.length} · ${f.depth !== undefined || std?.depth !== undefined ? ta(`深 ${fmt(depth)}`, `depth ${fmt(depth)}`) : ta("贯穿", "through all")}`,
          threads: std?.thread ? [{ r: d / 2, major: std.thread.major }] : undefined,
          geom: { op: "hole", plane: frameOf(plane), centers, r: d / 2 },
        }
      }
      case "linear_pattern":
      case "circular_pattern": {
        if (!body) throw new InputError(noSolid())
        const sources = f.features.flatMap((id) => this.toolsOf(id))
        const moves: ((s: Shape3D) => Shape3D)[] = []
        let summary: string
        if (f.op === "linear_pattern") {
          const v = mul(DIRS[f.dir], n(f.spacing))
          const v2 = f.dir2 && f.count2 !== undefined && f.spacing2 !== undefined ? mul(DIRS[f.dir2], n(f.spacing2)) : null
          const c1 = int(f.count, 2, ta("个数", "count"))
          const c2 = v2 ? int(f.count2!, 2, ta("第二方向的个数", "count in the second direction")) : 1
          if (c1 * c2 > MAX_COUNT) throw new InputError(ta(`两个方向一共最多 ${MAX_COUNT} 个，现在是 ${c1} × ${c2}`, `At most ${MAX_COUNT} in both directions together; it is ${c1} × ${c2}`))
          for (let i = 0; i < c1; i++)
            for (let j = 0; j < c2; j++) {
              if (i === 0 && j === 0) continue
              const t = add(mul(v, i), v2 ? mul(v2, j) : [0, 0, 0])
              moves.push((s) => s.translate(t))
            }
          summary = `×${c1}${v2 ? ` × ${c2}` : ""} · ${ta("间距", "spacing")} ${fmt(n(f.spacing))}`
        } else {
          const total = f.angle !== undefined ? n(f.angle) : 360
          const c = int(f.count, 2, ta("个数", "count"))
          const stepA = total >= 360 - 1e-9 ? 360 / c : total / (c - 1)
          for (let i = 1; i < c; i++) moves.push((s) => s.rotate(stepA * i, [0, 0, 0], AXIS[f.axis]))
          summary = `×${c} · ${fmt(total)}° · ${ta(`绕 ${f.axis} 轴`, `about the ${f.axis} axis`)}`
        }
        return { ...this.copyTools(body, sources, moves, summary, warnings), geom: { op: "pattern", seed: centerOf(sources) } as StepGeom }
      }
      case "sweep": {
        const plane = this.plane(f.path.on, prev)
        const pts = evalPoints(f.path.points, n)
        const corner = f.path.corner !== undefined ? n(f.path.corner) : 0
        let pen = draw(pts[0].to)
        const straight = (p: PathPoint) => !p.via && !p.spline
        pts.slice(1).forEach((p, i) => {
          const next = pts[i + 2]
          if (p.r !== undefined && !next) throw new InputError(ta("路径的终点不是拐角，不能倒圆角：r 写在中间的点上", "The path's end point isn't a corner and can't be rounded: put r on a point in between"))
          // path.corner rounds the corners between two straight segments a point doesn't round itself.
          const r = p.r ?? (corner > 0 && next && straight(p) && straight(next) ? corner : undefined)
          pen = penTo(pen, pts[i].to, { ...p, r })
        })
        const path = sketchOn(pen.done(), plane)
        const prof = f.profile
        const tool = (path as unknown as { sweepSketch: (fn: unknown) => Shape3D }).sweepSketch((pl: unknown, origin: unknown) =>
          prof.type === "circle" ? sketchCircle(n(prof.d) / 2, { plane: pl as never, origin: origin as never }) : sketchRectangle(n(prof.w), n(prof.h), { plane: pl as never, origin: origin as never }),
        )
        const mode = f.mode ?? "add"
        const next = applyTool(body, tool, mode, warnings, this.componentOnly)
        const shape = prof.type === "circle" ? `⌀${fmt(n(prof.d))}` : `${fmt(n(prof.w))}×${fmt(n(prof.h))}`
        return { body: next, tools: [{ tool, mode }], summary: ta(`${mode === "cut" ? "扫掠切除" : "扫掠"} · 截面 ${shape} · 路径 ${pts.length} 点`, `${mode === "cut" ? "Sweep cut" : "Sweep"} · profile ${shape} · path of ${pts.length} points`) }
      }
      case "loft": {
        const sketches = f.sketches.map((id) => {
          const src = this.sketchOf(id)
          const { plane } = src
          const drawing = regionOf(src, id)
          const sk = sketchOn(drawing.clone(), plane)
          if (!("wire" in sk)) throw new InputError(ta(`放样的草图「${id}」有多个轮廓：每个截面只能是一个闭合轮廓`, `Loft sketch “${id}” has more than one profile: each section must be a single closed profile`))
          return sk
        })
        const [first, ...rest] = sketches
        const tool = (first as unknown as { loftWith: (o: unknown[], c: unknown) => Shape3D }).loftWith(rest, { ruled: f.ruled ?? false })
        const mode = f.mode ?? "add"
        const next = applyTool(body, tool, mode, warnings, this.componentOnly)
        return { body: next, tools: [{ tool, mode }], summary: ta(`${mode === "cut" ? "放样切除" : "放样"} · ${f.sketches.length} 个截面${f.ruled ? " · 直纹" : ""}`, `${mode === "cut" ? "Loft cut" : "Loft"} · ${many(f.sketches.length, "", "section")}${f.ruled ? " · ruled" : ""}`) }
      }
      case "draft": {
        if (!body) throw new InputError(noSolid())
        const angle = n(f.angle)
        if (!(Math.abs(angle) > 0 && Math.abs(angle) < 45)) throw new InputError(ta("拔模角要在 0–45° 之间（常用 1–3°）", "The draft angle must be between 0 and 45° (1–3° is common)"))
        const faces = faceInfos(body, prev!.origins)
        try {
          const sel = selectFaces(f.faces, faces, this.scope)
          const list = sel.map((x) => x.face)
          let neutral: Plane
          if (f.neutral.face) {
            const nf = planeFace(body, prev!.origins, f.neutral.face, this.scope, ta("中性面", "The neutral face"))
            const x: V3 = Math.abs(nf.normal[2]) < 0.9 ? unit(cross([0, 0, 1], nf.normal)) : [1, 0, 0]
            neutral = new Plane(nf.center, x, nf.normal)
          } else {
            const origin: V3 = [0, 0, 0]
            origin[PLANES[f.neutral.plane].axis] = f.neutral.offset !== undefined ? n(f.neutral.offset) : 0
            neutral = makePlane(f.neutral.plane, origin)
          }
          const next = body.draft(angle, (ff) => ff.inList(list), neutral)
          const geom: StepGeom = { op: "faces", at: sel[0].center, out: sel[0].normal ?? [0, 0, 1] }
          return { body: next, selected: sel.length, geom, summary: ta(
              `${fmt(angle)}° · ${sel.length} 个面 · 中性面 ${f.neutral.face ? "选中的面" : PLANES[f.neutral.plane].label}`,
              `${fmt(angle)}° · ${many(sel.length, "", "face")} · neutral ${f.neutral.face ? "selected face" : PLANES[f.neutral.plane].en}`,
            ),
          }
        } finally {
          disposeInfos(faces)
        }
      }
      case "split":
        throw new InputError(ta("拆件不在这里处理", "Split isn't handled here"))
      case "rib": {
        if (!body) throw new InputError(ta("还没有实体，筋要长在实体上", "No solid yet: a rib grows on a solid"))
        const sk = this.sketchOf(f.sketch)
        if (sk.drawing || sk.paths.length !== 1) throw new InputError(ta("筋的草图只能有一条开放的线（path）", "A rib's sketch can have only one open line (path)"))
        const tool = ribTool(body, sk.paths[0], frameOf(sk.plane), n(f.t), 2 * this.bigLength(body), !!f.flip)
        const next = applyTool(body, tool, "add", warnings, this.componentOnly)
        const pts = sk.paths[0]
        const mid = pts[Math.floor(pts.length / 2)]
        const geom: StepGeom = { op: "faces", at: add(sk.plane.origin, add(mul(sk.plane.x, mid[0]), mul(sk.plane.y, mid[1]))), out: sk.plane.normal }
        return { body: next, tools: [{ tool, mode: "add" }], geom, summary: ta(`筋 厚 ${fmt(n(f.t))}`, `Rib ${fmt(n(f.t))} thick`) }
      }
      case "mirror": {
        if (!body) throw new InputError(noSolid())
        const off = f.offset !== undefined ? n(f.offset) : 0
        const origin: V3 = [0, 0, 0]
        origin[PLANES[f.plane].axis] = off
        const label = ta(`关于${PLANES[f.plane].label}${off ? `偏移 ${fmt(off)}` : ""}`, `about the ${PLANES[f.plane].en}${off ? ` offset ${fmt(off)}` : ""}`)
        if (!f.features?.length) {
          const mirrored = body.clone().mirror(f.plane, origin)
          const next = body.fuse(mirrored)
          mirrored.delete()
          return { body: next, summary: ta(`镜像整个实体 · ${label}`, `Mirror the whole solid · ${label}`) }
        }
        const sources = f.features.flatMap((id) => this.toolsOf(id))
        return this.copyTools(body, sources, [(s) => s.mirror(f.plane, origin)], ta(`镜像 ${f.features.length} 个特征 · ${label}`, `Mirror ${many(f.features.length, "", "feature")} · ${label}`), warnings)
      }
      case "component":
        // Routed by `run` (it changes the parts, not one body).
        throw new InputError(ta("装配里的零件不在这里处理", "Parts in an assembly aren't handled here"))
      case "thread": {
        if (!body || !prev) throw new InputError(ta("还没有实体，没有圆柱面可以做螺纹", "No solid yet: there is no cylinder face to thread"))
        return this.thread(f, body, prev.origins)
      }
    }
  }

  /** Real threads on the selected cylinders (thread.ts): external on a shaft, internal in a bore. */
  private thread(f: Extract<Feature, { op: "thread" }>, body: Shape3D, origins: string[]): ApplyOut {
    const n = (v: number | string) => num(v, this.scope)
    const row = f.size ? METRIC[f.size] : null
    if (!row && f.d === undefined) throw new InputError(ta("螺纹要么写 size（如 M8），要么写 d（大径）和 pitch（螺距）", "A thread needs either size (e.g. M8), or d (the major diameter) and pitch"))
    const major = row && f.d === undefined ? Number(f.size!.slice(1)) : n(f.d!)
    const pitch = f.pitch !== undefined ? n(f.pitch) : row ? row.pitch : NaN
    if (!(pitch > 0)) throw new InputError(ta("不用 size 时要写 pitch（螺距）", "Without size, write pitch"))
    if (!(major > 2 * DEPTH * pitch)) throw new InputError(ta(`螺距 ${fmt(pitch)} 对 ⌀${fmt(major)} 太粗了`, `Pitch ${fmt(pitch)} is too coarse for ⌀${fmt(major)}`))
    const clearance = f.clearance !== undefined ? n(f.clearance) : 0
    if (clearance < 0 || clearance > 0.25 * pitch) throw new InputError(ta(`clearance 要在 0 到 ${fmt(0.25 * pitch)} 之间（螺距的四分之一）`, `clearance must be between 0 and ${fmt(0.25 * pitch)} (a quarter of the pitch)`))
    const faces = faceInfos(body, origins)
    try {
      const sel = selectFaces(f.faces, faces, this.scope)
      const jobs: ThreadJob[] = []
      let internal: boolean | null = null
      for (const face of sel) {
        if (face.kind !== "cylinder" || face.radius === undefined) throw new InputError(ta(`螺纹只能做在圆柱面上，选中的有${faceShape(face)}`, `Threads go only on cylinder faces; the selection includes ${faceShape(face)}`))
        const ax = cylinderAxis(face)
        if (!ax) throw new InputError(noAxis())
        const inside = !isConvexCylinder(face, ax)
        if (internal !== null && internal !== inside) throw new InputError(ta("一次只能都是外螺纹（轴）或都是内螺纹（孔）", "One feature makes either all external threads (shafts) or all internal threads (holes)"))
        internal = inside
        const r = face.radius
        const depth = DEPTH * pitch
        if (!inside && r < major / 2 - depth)
          throw new InputError(
            ta(
              `圆柱 ⌀${fmt(2 * r)} 比 ${fmt(major)} 螺纹的小径（⌀${fmt(major - 2 * depth)}）还细：先把轴做成 ⌀${fmt(major)}`,
              `Cylinder ⌀${fmt(2 * r)} is thinner than the minor diameter of the ⌀${fmt(major)} thread (⌀${fmt(major - 2 * depth)}): make the shaft ⌀${fmt(major)} first`,
            ),
          )
        if (!inside && r > major / 2 + 0.4 * pitch)
          throw new InputError(
            ta(`圆柱 ⌀${fmt(2 * r)} 比螺纹大径 ⌀${fmt(major)} 粗太多：先把轴做成 ⌀${fmt(major)}`, `Cylinder ⌀${fmt(2 * r)} is much thicker than the thread's major diameter ⌀${fmt(major)}: make the shaft ⌀${fmt(major)} first`),
          )
        if (inside && r > major / 2)
          throw new InputError(
            ta(
              `孔 ⌀${fmt(2 * r)} 比螺纹大径 ⌀${fmt(major)} 还大：内螺纹的孔先打成 ⌀${fmt(major - 2 * depth)} 左右（小径），或者用 hole 的 standard（fit: tap）打攻丝底孔`,
              `Hole ⌀${fmt(2 * r)} is larger than the thread's major diameter ⌀${fmt(major)}: for an internal thread, first make the hole about ⌀${fmt(major - 2 * depth)} (the minor diameter), or drill a tap hole with hole's standard (fit: tap)`,
            ),
          )
        // Along the axis: the face's parameter range is where it starts and ends.
        const { vMin, vMax } = face.face.UVBounds
        let [t0, t1] = [vMin, vMax]
        if (f.length !== undefined) {
          const len = n(f.length)
          if (!(len > 0) || len > t1 - t0 + 1e-6) throw new InputError(ta(`螺纹长度要在 0 到 ${fmt(t1 - t0)}（圆柱面的长度）之间`, `The thread length must be between 0 and ${fmt(t1 - t0)} (the length of the cylinder face)`))
          const towards = f.from ? dot(DIRS[f.from], ax.d) : 1
          if (f.from && Math.abs(towards) < 1e-6) throw new InputError(ta(`from 要沿圆柱的轴线方向，${f.from} 和轴线垂直`, `from must point along the cylinder's axis; ${f.from} is perpendicular to the axis`))
          if (towards > 0) t0 = t1 - len
          else t1 = t0 + len
        }
        jobs.push({ p: ax.p, d: ax.d, t0, t1, major, pitch, internal: inside, clearance, left: !!f.left, faceR: r })
      }
      const next = cutThreads(body, jobs)
      const name = row && f.d === undefined && f.pitch === undefined ? f.size! : `M${fmt(major)}×${fmt(pitch)}`
      const len = jobs[0].t1 - jobs[0].t0
      return {
        body: next,
        summary: ta(
          `${name} ${internal ? "内" : "外"}螺纹${f.left ? "（左旋）" : ""} × ${jobs.length} · 长 ${fmt(len)} · 螺距 ${fmt(pitch)}${clearance ? ` · 间隙 ${fmt(clearance)}` : ""}`,
          `${name} ${internal ? "internal" : "external"} thread${f.left ? " (left-hand)" : ""} × ${jobs.length} · length ${fmt(len)} · pitch ${fmt(pitch)}${clearance ? ` · clearance ${fmt(clearance)}` : ""}`,
        ),
      }
    } finally {
      disposeInfos(faces)
    }
  }

  /** Cut the body (or one part of it) in two by a plane: two named parts. */
  private split(f: Extract<Feature, { op: "split" }>, prev: Step | null, warnings: string[]): ApplyOut {
    if (!prev?.body) throw new InputError(ta("还没有实体，没有可以拆的", "No solid yet: nothing to split"))
    const parts: Part[] = prev.parts ?? [{ name: "", body: prev.body, explode: [0, 0, 0], owned: false }]
    const i = parts.length > 1 ? parts.findIndex((p) => p.name === f.of) : 0
    if (i < 0)
      throw new InputError(
        f.of
          ? ta(`没有叫「${f.of}」的零件：现在有 ${parts.map((p) => p.name).join("、")}`, `No part named “${f.of}”: there are ${parts.map((p) => p.name).join(", ")}`)
          : ta(`已经有 ${parts.length} 个零件，要用 of 指定拆哪一个`, `There are already ${parts.length} parts: use of to say which one to split`),
      )
    const [back, front] = f.parts
    if (back === front) throw new InputError(ta("两个零件要起不同的名字", "Give the two parts different names"))
    const clash = parts.filter((_, k) => k !== i).find((p) => p.name === back || p.name === front)
    if (clash) throw new InputError(ta(`已经有叫「${clash.name}」的零件了`, `There is already a part named “${clash.name}”`))
    const plane = this.plane(f.by, prev)
    const target = parts[i].body
    const big = 2 * this.bigLength(target)
    // The half space on the normal side, as a big slab starting at the plane.
    const pl = new Plane(plane.origin, plane.x, plane.normal)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const slab = (drawRectangle(4 * big, 4 * big).sketchOnPlane(pl) as any).extrude(2 * big) as Shape3D
    pl.delete()
    let upper = bounded(target.intersect(slab))
    let lower = bounded(target.cut(slab))
    slab.delete()
    const vol = (x: Shape3D) => measureShapeVolumeProperties(x).volume
    const [vl, vu] = [vol(lower), vol(upper)]
    if (vl < 1e-6 || vu < 1e-6) {
      lower.delete()
      upper.delete()
      const [lo, hi] = target.boundingBox.bounds as [V3, V3]
      const along = [lo, hi].flatMap((a) => [lo, hi].map((b) => dot([a[0], b[1], (a[2] + b[2]) / 2], plane.normal)))
      const at = dot(plane.origin, plane.normal)
      throw new InputError(
        ta(
          `切面没有碰到实体：沿切面法向的范围大约是 ${fmt(Math.min(...along))}–${fmt(Math.max(...along))}，现在切在 ${fmt(at)}`,
          `The cutting plane doesn't touch the solid: along the plane's normal the solid spans about ${fmt(Math.min(...along))}–${fmt(Math.max(...along))}; the cut is at ${fmt(at)}`,
        ),
      )
    }
    let lipped = ""
    if (f.lip) {
      // A lid's inner lip: lip.ts.
      const n = (v: number | string) => num(v, this.scope)
      const w = n(f.lip.w ?? 1.2)
      const h = n(f.lip.h ?? 3)
      const fit = n(f.lip.fit ?? 0.2)
      const chamfer = n(f.lip.chamfer ?? 0.4)
      const on = f.lip.part ?? front
      if (on !== back && on !== front) throw new InputError(ta(`lip 的 part 要写「${back}」或「${front}」`, `lip's part must be “${back}” or “${front}”`))
      if (!(w > 0) || !(h > 0)) throw new InputError(ta("止口的厚 w 和深 h 都要大于 0", "The lip's thickness w and depth h must both be over 0"))
      if (!(fit >= 0)) throw new InputError(ta("止口的间隙 fit 不能小于 0", "The lip's clearance fit can't be below 0"))
      if (!(chamfer >= 0) || chamfer >= w / 2 || chamfer >= h)
        throw new InputError(ta(`导入倒角要小于止口厚度的一半（${fmt(w / 2)}）和深度`, `The lead-in chamfer must be under half the lip's thickness (${fmt(w / 2)}) and under its depth`))
      const top = on === front
      const { body, openings } = addLip(top ? upper : lower, top ? lower : upper, top ? back : front, target, plane.origin, top ? mul(plane.normal, -1) : plane.normal, { w, h, fit, chamfer }, warnings)
      if (top) {
        upper.delete()
        upper = body
      } else {
        lower.delete()
        lower = body
      }
      lipped = ta(
        ` · ${on}带内止口（厚 ${fmt(w)}、深 ${fmt(h)}、单边 ${fmt(fit)}${openings > 1 ? `，${openings} 个开口` : ""}）`,
        ` · inner lip on ${on} (${fmt(w)} thick, ${fmt(h)} deep, ${fmt(fit)} a side${openings > 1 ? `, ${openings} openings` : ""})`,
      )
    }
    // Explode: the normal side moves off along the normal by most of the part's size across the cut.
    const [lo, hi] = target.boundingBox.bounds as [V3, V3]
    const across = Math.abs(dot(sub(hi, lo), plane.normal))
    const d = Math.max(15, 0.6 * across)
    const base = parts[i].explode
    const next: Part[] = [
      ...parts.slice(0, i).map((p) => ({ ...p, owned: false })),
      { name: back, body: lower, explode: base, owned: true },
      { name: front, body: upper, explode: add(base, mul(plane.normal, d)), owned: true },
      ...parts.slice(i + 1).map((p) => ({ ...p, owned: false })),
    ]
    const body = compoundOf(next.map((p) => p.body))
    const [ml, mu] = lipped ? [vol(lower), vol(upper)] : [vl, vu]
    return { body, parts: next, geom: { op: "sketch", plane: frameOf(plane) }, summary: ta(`拆成 ${back}（V=${fmt(ml)}）、${front}（V=${fmt(mu)}）`, `Split into ${back} (V=${fmt(ml)}), ${front} (V=${fmt(mu)})`) + lipped }
  }

  /**
   * An assembly's component: a part file's final shape (built in a kernel of its own, cached) or a standard
   * part, placed by rotate / at and then by its mates; a mate onto several faces (four holes) places a copy
   * on each.
   */
  private component(f: Extract<Feature, { op: "component" }>, prev: Step | null, warnings: string[]): ApplyOut {
    const n = (v: number | string) => num(v, this.scope)
    if (!!f.file === !!f.standard)
      throw new InputError(
        f.file
          ? ta("file 和 standard 只写一个：放零件文件写 file，放标准件写 standard", "Write only one of file and standard: file to place a part file, standard to place a standard part")
          : ta("component 要写 file（零件文件）或 standard（标准件）", "component needs file (a part file) or standard (a standard part)"),
      )
    let built: Built
    let source: string
    let fastener: FastenerSpec | null = null
    if (f.standard) {
      fastener = { ...f.standard, length: f.standard.length !== undefined ? n(f.standard.length) : undefined }
      let des: ReturnType<typeof designation>
      try {
        des = designation(fastener)
      } catch (e) {
        throw new InputError((e as Error).message)
      }
      if (des.note) warnings.push(des.note)
      built = standardPart(fastener)
      source = ta(`标准件 ${des.name}`, `standard part ${des.name}`)
    } else {
      const got = this.components.get(f.file!)
      if (!got)
        throw new InputError(
          this.componentsGiven
            ? ta(`没有读到「${f.file}」`, `Couldn't read “${f.file}”`)
            : ta("装配要在项目里打开（工作台或桌面版）：这里读不到它引用的零件文件", "An assembly needs to be opened in a project (the workbench or the desktop app): the part files it refers to can't be read here"),
        )
      built = buildComponent(got.source)
      source = f.file!
    }
    const base = componentName(f)
    if (!built.parts.length) {
      warnings.push(ta(`零件「${base}」还是空的：在装配里编辑它（open_part 加 context）`, `Part “${base}” is still empty: edit it in the assembly (open_part with context)`))
      return { summary: ta(`零件「${base}」← ${source} · 还是空的`, `Part “${base}” ← ${source} · still empty`) }
    }
    if (built.failed)
      warnings.push(ta(`零件「${base}」有 ${built.failed} 个特征失败，用的是失败前的形状`, `${many(built.failed, "", "feature")} of part “${base}” failed: it uses the shape from before the failure`))
    const before: Part[] = !prev?.body ? [] : prev.parts?.length ? prev.parts.map((p) => ({ ...p, owned: false })) : [{ name: prev.mainName ?? "主体", body: prev.body, explode: [0, 0, 0], owned: false, auto: true }]
    const start: Placement = { rotate: (f.rotate ?? []).map((r) => ({ axis: r.axis, angle: n(r.angle) })), at: (f.at ?? [0, 0, 0]).map(n) as V3 }
    const placed = f.mates?.length ? this.mate(f, built, start, before, warnings) : [{ placement: start, hint: {} as ExplodeHint }]
    const placements = placed.map((p) => p.placement)
    // Written on the component, the way it comes out wins over the one its mates give.
    const written = f.explode ? DIRS[f.explode] : undefined
    if (placements.length > MAX_COUNT) throw new InputError(ta(`贴合一次最多放 ${MAX_COUNT} 个，选中了 ${placements.length} 个面`, `One mate places at most ${MAX_COUNT} copies; ${placements.length} faces are selected`))
    // A screw or an insert bites into the material it goes in: overlap is the point, not news.
    const bites = fastener?.type === "screw" || fastener?.type === "insert"
    const added: Part[] = placements.flatMap((pl, i) =>
      built.parts.map((p) => ({
        name: `${placements.length > 1 ? `${base}#${i + 1}` : base}${p.name && built.parts.length > 1 ? `/${p.name}` : ""}`,
        body: placeComponent(p.shape, pl),
        explode: [0, 0, 0] as V3,
        owned: true,
        auto: true,
        hidden: f.hidden,
        component: f.id,
        placement: pl,
        explodeHint: { ...placed[i].hint, ...(written ? { dir: written, axis: undefined } : {}), group: `${f.id}#${i}` },
        trail: [{ component: f.id, sub: p.name }, ...(p.trail ?? [])],
        faceColors: p.faceColors,
        ...hardwareOf({ standard: !!fastener || p.standard, bites: bites || p.bites }),
      })),
    )
    const boxes = before.map((p) => boundsOf(p.body))
    for (const a of added) {
      if (before.some((p) => p.name === a.name)) {
        added.forEach((x) => x.body.delete())
        throw new InputError(ta(`零件名「${a.name}」重复了：给 component 写不同的 name`, `Part name “${a.name}” is used twice: give the component a different name`))
      }
      if (bites || this.componentOnly) continue
      const box = boundsOf(a.body)
      for (let i = 0; i < before.length; i++) {
        // Only overlap diagnostics are needed here. Separated bounding boxes prove
        // the solids cannot touch; exact distances remain available through measure.
        if (box[0].some((lo, axis) => lo > boxes[i][1][axis] + TOUCH || box[1][axis] < boxes[i][0][axis] - TOUCH)) continue
        const p = before[i]
        // We only report intersection volume, so don't first solve the much more
        // expensive nearest-point problem (especially on nested perforated shells).
        this.overlapJobs.push({ id: f.id, a, b: p })
      }
    }
    const parts = [...before, ...added]
    const one = added.filter((a) => a.placement === placements[0])
    const all = one.length === 1 ? null : compoundOf(one.map((a) => a.body))
    const size = sizeOf(all ?? one[0].body)
    all?.delete()
    const copies = placements.length > 1 ? ` × ${placements.length}` : ""
    const mates = f.mates?.length ? ta(` · 贴合 ${f.mates.length} 条`, ` · ${many(f.mates.length, "", "mate")}`) : ""
    // Even a single component stays a named part (measure, checks and hiding go by its name).
    const body = compoundOf(parts.map((p) => p.body))
    PARTS_OF.set(body, parts.map((p) => p.body))
    const bounds = parts.map((p) => boundsOf(p.body))
    BOUNDS.set(body, [[0, 1, 2].map((k) => Math.min(...bounds.map((b) => b[0][k]))) as V3, [0, 1, 2].map((k) => Math.max(...bounds.map((b) => b[1][k]))) as V3])
    return { body, parts, summary: `${ta(`零件「${base}」`, `Part “${base}”`)} ← ${source} · ${size.map(fmt).join(" × ")}${copies}${mates}` }
  }

  /**
   * Where the mates put a component (mates.ts): one placement, or one per face the first mate onto several
   * faces picked. Faces on the component are picked in its own frame; faces on the others where they sit.
   */
  private mate(f: Extract<Feature, { op: "component" }>, built: Built, start: Placement, before: Part[], warnings: string[]): { placement: Placement; hint: ExplodeHint }[] {
    const own = built.parts.length === 1 ? built.parts[0].shape : compoundOf(built.parts.map((p) => p.shape))
    // What each copy was mated onto (in the assembly), for the way it comes apart in the exploded view.
    let copies: { T: Rigid; free: Freedom; onto: Onto[] }[] = [{ T: rigidOf(start), free: FREE, onto: [] }]
    let fanned = false
    try {
      f.mates!.forEach((m, k) => {
        const what = ta(`第 ${k + 1} 条贴合`, `Mate ${k + 1}`)
        // Coplanar faces (a lid's underside around its lip) are one plane, as on the other side.
        const mine = distinctGeos(this.mateFaces(own, m.face, ta(`${what}的 face（这个零件上）`, `${what}'s face (on this part)`)))
        if (mine.length !== 1)
          throw new InputError(
            ta(
              `${what}的 face 要正好选中这个零件上的一个平面或一根轴，现在选中了 ${mine.length} 个（加 extreme、radius 或 near 缩小）`,
              `${what}'s face must select exactly one plane or one axis on this part; it selects ${mine.length} (narrow it with extreme, radius or near)`,
            ),
          )
        const target = before.find((p) => p.name === m.to.part)
        if (!target)
          throw new InputError(
            ta(
              `${what}：没有叫「${m.to.part}」的零件${before.length ? `（前面放好的有 ${before.map((p) => p.name).join("、")}）` : "（要贴合的零件写在这个 component 前面）"}`,
              `${what}: no part named “${m.to.part}”${before.length ? ` (placed before it: ${before.map((p) => p.name).join(", ")})` : " (write the part to mate to before this component)"}`,
            ),
          )
        // Faces in one plane (a rim and the posts flush with it) or holes on one axis are one target.
        const theirs = distinctGeos(this.mateFaces(target.body, m.to.face, ta(`${what}的 to.face（「${m.to.part}」上）`, `${what}'s to.face (on “${m.to.part}”)`)))
        if (theirs.length > 1 && copies.length === 1 && !fanned) {
          // A mate onto several faces: one copy per face (a screw in each of four holes).
          copies = theirs.map(() => ({ ...copies[0] }))
          fanned = true
          copies = copies.map((c, i) => ({ ...this.applyOne(c, m, mine[0], theirs[i], what, warnings), onto: [...c.onto, { kind: m.type, geo: theirs[i], part: m.to.part }] }))
          return
        }
        copies = copies.map((c) => {
          // Several faces but one copy each: the one nearest where this copy's face is now.
          const here = applyRigid(c.T, geoPoint(mine[0]))
          const pick = theirs.length === 1 ? theirs[0] : theirs.reduce((a, b) => (dist(geoPoint(b), here) < dist(geoPoint(a), here) ? b : a))
          return { ...this.applyOne(c, m, mine[0], pick, what, warnings), onto: [...c.onto, { kind: m.type, geo: pick, part: m.to.part }] }
        })
      })
    } finally {
      if (own !== built.parts[0].shape) own.delete()
    }
    return copies.map((c) => {
      const { axis, angle } = axisAngle(c.T.R)
      return { placement: { rotate: angle ? [{ axis, angle }] : [], at: c.T.t }, hint: explodeHintOf(c.onto) }
    })
  }

  private applyOne(c: { T: Rigid; free: Freedom }, m: NonNullable<Extract<Feature, { op: "component" }>["mates"]>[number], mine: MateGeo, theirs: MateGeo, what: string, warnings: string[]) {
    try {
      const r = applyMate(c.T, c.free, { kind: m.type, mine, target: theirs, offset: m.offset !== undefined ? num(m.offset, this.scope) : 0, flip: m.flip })
      // Once per mate ("Mate 1" alone would also start "Mate 10 …").
      const lead = ta(`${what}没有完全做到`, `${what} isn't fully met`)
      if (r.miss && !warnings.some((w) => w.startsWith(lead)))
        warnings.push(ta(`${lead}：${r.miss}。调整顺序（先同轴、再贴合），或者用 rotate 先转到大致方向`, `${lead}: ${r.miss}. Change the order (coaxial first, then contact), or first turn the part roughly into place with rotate`))
      return { T: r.T, free: r.free }
    } catch (e) {
      throw new InputError(ta(`${what}：${(e as Error).message}`, `${what}: ${(e as Error).message}`))
    }
  }

  /** The faces a mate names on a shape, as planes or axes. */
  private mateFaces(shape: Shape3D, sel: FaceSelector, what: string): MateGeo[] {
    if (sel.of) throw new InputError(ta(`${what}不能写 of：装配里的零件不记特征名，用 normal、kind、extreme、near 选`, `${what} can't use of: parts in an assembly don't keep feature names. Select with normal, kind, extreme, near`))
    const faces = faceInfos(shape, [])
    try {
      let got: FaceInfo[]
      try {
        got = selectFaces(sel, faces, this.scope)
      } catch (e) {
        throw new InputError(ta(`${what}：${(e as Error).message}`, `${what}: ${(e as Error).message}`))
      }
      return got.map((x) => {
        if (x.kind === "plane" && x.normal) return { kind: "plane" as const, n: x.normal, p: x.center }
        const ax = x.kind === "cylinder" ? cylinderAxis(x) : x.kind === "cone" ? coneAxis(x) : null
        if (ax) return { kind: "axis" as const, a: ax.p, d: ax.d }
        throw new InputError(ta(`${what}选中的${faceShape(x)}既不是平面，也不是圆柱面或圆锥面`, `${what} selects ${faceShape(x)}, which is neither a plane nor a cylinder or cone face`))
      })
    } finally {
      disposeInfos(faces)
    }
  }

  /**
   * The layer `depth` thick under (cut) or over (add) one planar or cylindrical face: cutting a projected
   * sketch with it gives the same depth everywhere on the face (text on a cap, a groove round a shaft).
   */
  private band(body: Shape3D, origins: string[], sel: FaceSelector, depth: number, mode: "add" | "cut"): { shape: Shape3D; what: string; axis?: { p: V3; d: V3 } } {
    if (!(depth > 0)) throw new InputError(ta("深度（distance）必须大于 0", "The depth (distance) must be greater than 0"))
    const faces = faceInfos(body, origins)
    try {
      const got = selectFaces(sel, faces, this.scope)
      if (got.length !== 1) throw new InputError(ta(`onto 要正好选中一个面，现在选中了 ${got.length} 个`, `onto must select exactly one face; it selects ${got.length}`))
      const f = got[0]
      const big = 2 * this.bigLength(body)
      if (f.kind === "plane" && f.normal) {
        // Outward normal: a cut goes in against it, an addition out along it.
        const dir = mode === "cut" ? mul(f.normal, -1) : f.normal
        const x: V3 = Math.abs(f.normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
        const xd = cross(f.normal, x)
        const pl = new Plane(f.center, xd, dir)
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          return { shape: (drawRectangle(2 * big, 2 * big).sketchOnPlane(pl) as any).extrude(depth) as Shape3D, what: ta("平面", "plane") }
        } finally {
          pl.delete()
        }
      }
      if (f.kind === "cylinder" && f.radius !== undefined) {
        const ax = cylinderAxis(f)
        if (!ax) throw new InputError(noAxis())
        // Convex (a shaft, a cap) or concave (a bore): which way is into the material.
        const convex = isConvexCylinder(f, ax)
        const r = f.radius
        const [inner, outer] = (mode === "cut") === convex ? [r - depth, r] : [r, r + depth]
        if (inner <= 1e-6) throw new InputError(ta(`深度 ${fmt(depth)} 超过了圆柱面的半径 R${fmt(r)}`, `Depth ${fmt(depth)} is more than the cylinder face's radius R${fmt(r)}`))
        const base = add(ax.p, mul(ax.d, -big))
        const cyl = (rad: number) => makeCylinder(rad, 2 * big, base, ax.d) as unknown as Shape3D
        const o = cyl(outer)
        const i = cyl(inner)
        const shape = o.cut(i)
        o.delete()
        i.delete()
        return { shape, what: ta(`圆柱面（R${fmt(r)}）`, `cylinder face (R${fmt(r)})`), axis: { p: ax.p, d: ax.d } }
      }
      throw new InputError(ta("onto 只支持平面和圆柱面", "onto supports only planes and cylinder faces"))
    } finally {
      disposeInfos(faces)
    }
  }

  /**
   * Material added under a part name that doesn't exist yet: the tool body alone becomes a new part,
   * not merged with anything. The body that was there becomes a part too (its first name, or 「主体」).
   */
  private newPart(f: Feature, prev: Step, warnings: string[]): ApplyOut {
    const name = f.part!
    if ("until" in f && f.until)
      throw new InputError(
        ta(
          `新建零件「${name}」时不能用 until：新零件不和别的料合并，没有「碰到为止」。写 distance`,
          `A new part (“${name}”) can't use until: a new part doesn't merge with other material, so there is no “until it touches”. Write distance`,
        ),
      )
    const alone: Step = { ...prev, body: null, origins: [], parts: undefined, partOrigins: undefined }
    const w: string[] = []
    const out = this.apply(f, alone, w)
    warnings.push(...w.filter((x) => !APART.test(x)))
    if (!out.body) throw new InputError(ta("这一步没有生成实体", "This step made no solid"))
    const before: Part[] =
      prev.parts && prev.parts.length > 1
        ? prev.parts.map((p) => ({ ...p, owned: false }))
        : [{ name: prev.mainName ?? "主体", body: prev.body!, explode: [0, 0, 0], owned: false, auto: true }]
    for (const p of before) {
      try {
        const r = relation(out.body, p.body, true)
        if (r.overlap > 1e-6) warnings.push(ta(`新零件「${name}」和「${p.name}」重叠 ${fmt(r.overlap)} mm³`, `New part “${name}” overlaps “${p.name}” by ${fmt(r.overlap)} mm³`))
      } catch (e) {
        if (!(e instanceof TooComplex)) throw e
        warnings.push(ta(`新零件「${name}」和「${p.name}」太复杂，没有查重叠：${e.message}`, `New part “${name}” and “${p.name}” are too complex; overlap not checked: ${e.message}`))
      }
    }
    const parts: Part[] = [...before, { name, body: out.body, explode: [0, 0, 0], owned: true, auto: true }]
    const named = prev.parts && prev.parts.length > 1 ? "" : prev.mainName ? "" : ta("；原来的实体叫作「主体」", "; the original solid is named “主体”")
    return { ...out, body: compoundOf(parts.map((p) => p.body)), parts, summary: `${out.summary} · ${ta(`新零件「${name}」`, `new part “${name}”`)}${named}` }
  }

  /**
   * A body feature after a split, run on the parts: `part` picks one; else a
   * cut changes every part it reaches, an addition must join exactly one part,
   * and shell / draft / whole-body mirror must say which part.
   */
  private onParts(f: Feature, prev: Step, parts: Part[], warnings: string[]): ApplyOut {
    const names = listed(parts.map((p) => p.name))
    const named = f.part ? parts.filter((p) => p.name === f.part) : parts
    if (f.part && !named.length) throw new InputError(ta(`没有叫「${f.part}」的零件：现在有 ${names}`, `No part named “${f.part}”: there are ${names}`))
    if (!f.part && (f.op === "shell" || f.op === "draft" || (f.op === "mirror" && !f.features?.length)))
      throw new InputError(ta(`拆件之后${OP_NAMES[f.op]}要写 part，指定作用在哪个零件上（${names}）`, `After a split, ${f.op} needs part to say which part it acts on (${names})`))
    const runs: { p: Part; out: ApplyOut; w: string[] }[] = []
    let firstError: unknown = null
    for (const p of named) {
      const k = parts.indexOf(p)
      const own: Step = { ...prev, body: p.body, origins: prev.partOrigins?.[k] ?? [], parts: undefined }
      const w: string[] = []
      try {
        runs.push({ p, out: this.apply(f, own, w), w })
      } catch (e) {
        firstError ??= e
      }
    }
    if (!runs.length) throw firstError
    const vol = (x: Shape3D) => measureShapeVolumeProperties(x).volume
    const changed = runs.filter((r) => r.out.body && Math.abs(vol(r.out.body) - vol(r.p.body)) > 1e-6 * Math.max(1, vol(r.p.body)))
    const adds = f.op === "rib" || (f.op === "import" && f.mode === "add") || runs.some((r) => r.out.tools?.some((t) => t.mode === "add"))
    let used = changed
    if (adds && !f.part) {
      used = changed.filter((r) => countOf(r.out.body!, "solid") === countOf(r.p.body, "solid"))
      if (used.length !== 1) {
        for (const r of runs) if (r.out.body && r.out.body !== r.p.body) r.out.body.delete()
        throw new InputError(
          used.length
            ? ta(`加的料碰到了 ${used.map((r) => r.p.name).join("、")}：写 part 指定加在哪个零件上`, `The added material touches ${used.map((r) => r.p.name).join(", ")}: write part to say which part it goes on`)
            : ta(`加的料没有接上任何零件：写 part 指定加在哪个零件上（${names}）`, `The added material doesn't join any part: write part to say which part it goes on (${names})`),
        )
      }
    }
    if (!used.length) warnings.push(ta("这一步没有改到任何零件", "This step didn't change any part"))
    // A run on one part drops what's about the whole body ("now N separate solids"), not that the material added
    // to a part it was named for doesn't join it.
    for (const r of used) warnings.push(...r.w.filter((w) => !MISSED.test(w) && !(APART.test(w) && !(f.part && JOIN.test(w)))))
    // Outputs not used, and the tools of all but the first run, are freed.
    for (const r of runs) if (!used.includes(r) && r.out.body && r.out.body !== r.p.body) r.out.body.delete()
    runs.slice(1).forEach((r) => r.out.tools?.forEach((t) => t.tool.delete()))
    const next: Part[] = parts.map((p) => {
      const r = used.find((x) => x.p === p)
      return r ? { ...p, body: r.out.body!, owned: true } : { ...p, owned: false }
    })
    const body = compoundOf(next.map((p) => p.body))
    const first = (used[0] ?? runs[0]).out
    return { ...first, body, parts: next, summary: `${first.summary} · ${used.length ? listed(used.map((r) => r.p.name)) : ta("没有改到零件", "no part changed")}` }
  }

  private copyTools(body: Shape3D, sources: Tool[], moves: ((s: Shape3D) => Shape3D)[], summary: string, warnings: string[]) {
    // A pattern of a pattern (or of a many-hole feature) multiplies: count the bodies this step makes.
    const made = sources.reduce((n, s) => n + countOf(s.tool, "solid"), 0) * moves.length
    if (made > MAX_COUNT) throw new InputError(ta(`这一步要复制出 ${made} 个实体，最多 ${MAX_COUNT} 个`, `This step would copy out ${made} solids; at most ${MAX_COUNT}`))
    if (sources.some((s) => s.mode === "intersect")) throw new InputError(ta("求交的特征不能阵列或镜像", "An intersect feature can't be patterned or mirrored"))
    let cur = body
    const tools: Tool[] = []
    for (const { tool, mode } of sources) {
      const copies = moves.map((m) => m(tool.clone()))
      const comp = makeCompound(copies) as unknown as Shape3D
      const next = applyTool(cur, comp, mode, warnings, this.componentOnly)
      if (cur !== body) cur.delete()
      cur = next
      tools.push({ tool: comp, mode })
    }
    return { body: cur, tools, summary }
  }
}

/** Does the cylinder face bulge outwards (a shaft) rather than inwards (a bore)? Its outward normal points away from the axis. */
function isConvexCylinder(f: FaceInfo, ax: { p: V3; d: V3 }): boolean {
  const pt = f.face.pointOnSurface(0.5, 0.5)
  const nrm = f.face.normalAt(pt)
  try {
    const p: V3 = [pt.x, pt.y, pt.z]
    const k = dot(sub(p, ax.p), ax.d)
    const radial = sub(p, add(ax.p, mul(ax.d, k)))
    return dot([nrm.x, nrm.y, nrm.z], radial) > 0
  } finally {
    pt.delete()
    nrm.delete()
  }
}

/** Conservative: any `of` reference keeps full provenance for component preparation. */
function usesOrigins(value: unknown): boolean {
  if (!value || typeof value !== "object") return false
  return Object.entries(value).some(([key, child]) => key === "of" || usesOrigins(child))
}

/** A feature as far as building it goes: a component's colour in the assembly never rebuilds it. */
function featureKey(f: Feature) {
  if (f.op !== "component" || !f.appearance) return JSON.stringify(f)
  const { appearance: _a, ...rest } = f
  void _a
  return JSON.stringify(rest)
}

/** Suppressing a feature suppresses what is built on it, as in SolidWorks. Value: the suppressed one it uses (null: itself). */
function suppressedOf(tree: Tree) {
  const off = new Map<string, string | null>()
  for (const f of tree.features) {
    if (f.suppressed) off.set(f.id, null)
    else {
      const parent = referencesOf(f).find((r) => off.has(r))
      if (parent) off.set(f.id, parent)
    }
  }
  return off
}

/**
 * Follow a part's trail from `tree` (an assembly) down to the file it comes from; nearer looks win.
 * `here`: what this assembly's component sets for the part (its name inside the component over the
 * whole component); `under`: the look from below it.
 */
function trailLook(tree: Tree, components: Map<string, { source: ComponentSource }>, trail: Trail, i: number): { look: Look; here: Appearance; under: Look } {
  const at = trail[i]
  const f = tree.features.find((x): x is Extract<Feature, { op: "component" }> => x.op === "component" && x.id === at.component)
  if (!f) return { look: { source: "part" }, here: {}, under: { source: "part" } }
  let inner: Look
  if (f.standard) inner = { source: "standard" }
  else {
    const src = f.file ? components.get(f.file)?.source : undefined
    if (f.file && /\.(step|stp)$/i.test(f.file)) inner = { source: "step" }
    else if (!src?.tree) inner = { source: "part" }
    else if (i + 1 < trail.length) inner = trailLook(src.tree, new Map((src.components ?? []).map((c) => [c.file, { source: c }])), trail, i + 1).look
    else inner = { ...ownLook(src.tree.appearance, at.sub), source: "part" }
  }
  const here = ownLook(f.appearance, at.sub)
  return { look: { ...mergeLook(here, inner), source: inner.source }, here, under: inner }
}

/** A STEP file's own colour (the one most faces have) on a look. */
function withFileColor(look: Look, faceColors: FaceColors | undefined): Look {
  const file = faceColors ? mainColor(faceColors) : undefined
  return file ? { ...look, fileColor: file } : look
}

/** What a component's built shape depends on: its tree, the bytes it reads, its own components. */
export function componentKey(c: ComponentSource): string {
  if (c.error) return `error:${c.error}`
  if (c.bytes !== undefined) return `step:${c.bytes ? contentHash(c.bytes) : "missing"}`
  return JSON.stringify([c.tree ? withoutLooks(c.tree) : c.tree, (c.assets ?? []).map((a) => [a.name, a.bytes ? contentHash(a.bytes) : a.error]), (c.components ?? []).map(componentKey)])
}

/** Build a component (a part file in a kernel of its own, or a STEP file), or take it from the cache. */
function buildComponent(src: ComponentSource): Built {
  const key = componentKey(src)
  const hit = BUILT.get(key)
  if (hit) {
    BUILT.delete(key)
    BUILT.set(key, hit)
    return hit
  }
  if (src.error) throw new InputError(src.error)
  let built: Built
  if (src.compiled) {
    const parts: Built["parts"] = []
    try {
      for (const p of src.compiled.parts) {
        const shape = deserializeShape(p.brep) as Shape3D
        parts.push({ name: p.name, shape, trail: p.trail, faceColors: p.faceColors, ...hardwareOf(p) })
        if (p.display) restoreDisplay(shape, p.display)
        if (p.bounds) BOUNDS.set(shape, p.bounds)
        if (p.volume !== undefined) VOLUMES.set(shape, p.volume)
        if (p.mass) MASS.set(shape, p.mass)
      }
      built = { parts, failed: src.compiled.failed }
    } catch (e) {
      parts.forEach((p) => p.shape.delete())
      throw e
    }
  } else if (src.bytes !== undefined) {
    if (!src.bytes) throw new InputError(ta(`读不到「${src.file}」`, `Can't read “${src.file}”`))
    const shape = readStep(src.bytes) as Shape3D
    // Its own colours, when it has any (a vendor's board model): shown until a colour is set on it.
    let faceColors: FaceColors | undefined
    try {
      faceColors = stepFaceColors(src.bytes, shape) ?? undefined
    } catch {
      faceColors = undefined
    }
    built = { parts: [{ name: null, shape, faceColors }], failed: 0 }
  } else {
    const sub = new Kernel(true)
    try {
      sub.setAssets(src.assets ?? [])
      sub.setComponents(src.components ?? [])
      const rep = sub.rebuild(src.tree ?? EMPTY_TREE)
      const last = sub.lastBuilt(Infinity)
      // A part just added to the assembly, nothing in it yet: a place holder, not a failure.
      if (!last?.body && !(src.tree?.features.length ?? 0)) return { parts: [], failed: 0 }
      if (!last?.body) {
        const err = rep.paramError ?? rep.features.find((x) => x.state === "error")?.message
        throw new InputError(ta(`「${src.file}」一步都没有建成${err ? `：${err}` : ""}`, `Not a single step of “${src.file}” built${err ? `: ${err}` : ""}`))
      }
      const failed = rep.features.filter((x) => x.state === "error").length
      const parts = last.parts && last.parts.length > 1 ? last.parts.map((p) => ({ name: p.name, shape: p.body.clone(), trail: p.trail, faceColors: p.faceColors, ...hardwareOf(p) })) : [{ name: null, shape: last.body.clone(), trail: last.parts?.[0]?.trail, faceColors: last.parts?.[0]?.faceColors, ...hardwareOf(last.parts?.[0] ?? {}) }]
      built = { parts, failed }
    } finally {
      sub.dispose()
    }
  }
  BUILT.set(key, built)
  for (const [k, b] of BUILT) {
    if (BUILT.size <= MAX_BUILT) break
    b.parts.forEach((p) => p.shape.delete())
    BUILT.delete(k)
  }
  return built
}

/** Between the files of a page's id: a part inside a sub-assembly is reached through it. */
const PAGE_SEP = "\n"
const isAssemblyFile = (file: string) => /\.(turnery|arbor)-asm\.json$/i.test(file)
const sourcesOf = (list: ComponentSource[] = []) => new Map(list.map((c) => [c.file, { source: c, key: componentKey(c) }]))

/**
 * An assembly's pages after its first: one per distinct component file (the same content placed from
 * two folders is one), sub-assemblies' parts too, in the order they first come. `parts`: what the
 * assembly placed (copies made by a mate onto several faces count); inside a sub-assembly each
 * feature counts once per copy of the sub-assembly.
 */
function drawingPages(tree: Tree, components: Map<string, { source: ComponentSource; key: string }>, parts: Part[]): DrawingPage[] {
  const pages = new Map<string, DrawingPage>()
  const walk = (t: Tree, comps: Map<string, { source: ComponentSource; key: string }>, path: string[], times: number, placed: Part[] | null) => {
    // Inside a sub-assembly (nothing placed to count): a suppressed component, or one under a suppressed step, isn't in it.
    const off = placed ? null : suppressedOf(t)
    for (const f of t.features) {
      if (f.op !== "component" || !f.file || off?.has(f.id)) continue
      const got = comps.get(f.file)
      if (!got || got.source.error) continue
      const copies = placed ? new Set(placed.filter((p) => p.component === f.id).map((p) => p.explodeHint?.group ?? f.id)).size : 1
      if (!copies) continue
      const kind = got.source.bytes !== undefined ? "step" : isAssemblyFile(f.file) ? "assembly" : "part"
      const page = pages.get(got.key)
      if (page) page.count += copies * times
      else pages.set(got.key, { id: [...path, f.file].join(PAGE_SEP), name: componentName(f), count: copies * times, kind })
      if (kind === "assembly" && got.source.tree) walk(got.source.tree, sourcesOf(got.source.components), [...path, f.file], copies * times, null)
    }
  }
  walk(tree, components, [], 1, parts)
  return [...pages.values()]
}

/** Component pages being drawn, by content: each holds the kernel its part was built in. */
type Pages = Map<string, { job: DrawingJob | null; dispose: () => void }>
const MAX_PAGES = 4

/**
 * A component's page: the drawing of its file as if it were open, its own dimensions with it (built
 * again in a kernel of its own: a component's build keeps only its shape). A STEP file's: its views
 * and overall size.
 */
function pageDrawing(pages: Pages, components: Map<string, { source: ComponentSource; key: string }>, path: string[], names: ViewName[]): DrawingData | null {
  let comps = components
  let got: { source: ComponentSource; key: string } | undefined
  for (const file of path) {
    got = comps.get(file)
    if (!got) return null
    comps = sourcesOf(got.source.components)
  }
  if (!got || got.source.error) return null
  const { source, key } = got
  let page = pages.get(key)
  if (page) {
    pages.delete(key)
    pages.set(key, page)
  } else {
    page = source.bytes !== undefined ? stepPage(source) : partPage(source)
    pages.set(key, page)
    for (const [k, p] of pages) {
      if (pages.size <= MAX_PAGES) break
      p.dispose()
      pages.delete(k)
    }
  }
  return page.job?.data(names) ?? null
}

function partPage(source: ComponentSource): { job: DrawingJob | null; dispose: () => void } {
  const sub = new Kernel(true)
  try {
    sub.setAssets(source.assets ?? [])
    sub.setComponents(source.components ?? [])
    sub.rebuild(source.tree ?? EMPTY_TREE)
    return { job: sub.drawingJob()?.job ?? null, dispose: () => sub.dispose() }
  } catch (e) {
    sub.dispose()
    throw e
  }
}

function stepPage(source: ComponentSource): { job: DrawingJob | null; dispose: () => void } {
  const built = buildComponent(source)
  if (!built.parts.length) return { job: null, dispose: () => {} }
  // Its own compound: the cache may drop (and free) the built shapes while this page is still open.
  const body = compoundOf(built.parts.map((p) => p.shape))
  const display = assemblyDisplay(built.parts.map((p) => p.shape))
  const big = display.mesh.triangles.length / 3 > MESH_DRAWING_TRIANGLES
  const box = built.parts.map((p) => boundsOf(p.shape))
  const bounds: [V3, V3] = [[0, 1, 2].map((k) => Math.min(...box.map((b) => b[0][k]))) as V3, [0, 1, 2].map((k) => Math.max(...box.map((b) => b[1][k]))) as V3]
  const note = ta("外购件（STEP）：只标外形尺寸", "Bought-in part (STEP): overall size only")
  return { job: new DrawingJob({ body, bounds, dims: [], note, mesh: big ? display : undefined, overview: true }), dispose: () => body.delete() }
}

/** Portable OCCT geometry for a component worker/cache; no session-specific face hashes. */
export function compileComponent(source: ComponentSource): CompiledComponent {
  const built = buildComponent(source)
  return { parts: built.parts.map((p) => ({ name: p.name, brep: p.shape.serialize(), display: packDisplay(p.shape), bounds: boundsOf(p.shape), volume: volumeOf(p.shape), mass: massOf(p.shape), trail: p.trail, faceColors: p.faceColors, ...hardwareOf(p) })), failed: built.failed }
}

/** Rotate (in order, about the origin) then move: a component's place in its assembly. */
function place<T extends AnyShape>(shape: T, p: Placement): T {
  let s = shape as AnyShape
  for (const r of p.rotate) s = s.rotate(r.angle, [0, 0, 0], typeof r.axis === "string" ? AXIS[r.axis] : r.axis)
  if (p.at.some((x) => x !== 0)) s = s.translate(p.at)
  return s as T
}

/** Native placement and its display travel together. Axis-aligned rotations preserve exact bounds. */
function placeComponent(source: Shape3D, placement: Placement): Shape3D {
  const shape = place(source.clone(), placement)
  const rigid = rigidOf(placement)
  placeDisplay(source, shape, rigid)
  const volume = VOLUMES.get(source)
  if (volume !== undefined) VOLUMES.set(shape, volume)
  // Mass and counts don't change when it moves; its centre moves with it.
  const mass = MASS.get(source)
  if (mass) {
    const c = mass.center
    MASS.set(shape, { ...mass, center: [0, 1, 2].map((k) => rigid.R[k * 3] * c[0] + rigid.R[k * 3 + 1] * c[1] + rigid.R[k * 3 + 2] * c[2] + rigid.t[k]) as V3 })
  }
  const box = BOUNDS.get(source)
  if (box && rigid.R.every((v) => Math.abs(v) < 1e-10 || Math.abs(Math.abs(v) - 1) < 1e-10)) {
    const corners: V3[] = []
    for (const x of [box[0][0], box[1][0]]) for (const y of [box[0][1], box[1][1]]) for (const z of [box[0][2], box[1][2]]) {
      corners.push([0, 1, 2].map((k) => rigid.R[k * 3] * x + rigid.R[k * 3 + 1] * y + rigid.R[k * 3 + 2] * z + rigid.t[k]) as V3)
    }
    BOUNDS.set(shape, [[0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k]))) as V3, [0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k]))) as V3])
  }
  return shape
}

/** A placement as a rigid transform (mates.ts). */
function rigidOf(p: Placement): Rigid {
  let R = IDENTITY.R
  for (const r of p.rotate) R = mulR(rotation(typeof r.axis === "string" ? AXIS[r.axis] : r.axis, (r.angle * Math.PI) / 180), R)
  return { R, t: p.at }
}

function mulR(A: number[], B: number[]) {
  const out = new Array(9).fill(0)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) out[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j]
  return out
}

/** One of each plane (same normal, same offset) and each axis line among `gs`. */
function distinctGeos(gs: MateGeo[]): MateGeo[] {
  const same = (a: MateGeo, b: MateGeo) => {
    if (a.kind === "plane" && b.kind === "plane") return dot(a.n, b.n) > 1 - 1e-9 && Math.abs(dot(sub(b.p, a.p), a.n)) < 1e-6
    if (a.kind === "axis" && b.kind === "axis") {
      if (Math.abs(dot(a.d, b.d)) < 1 - 1e-9) return false
      const g = sub(b.a, a.a)
      return Math.hypot(...sub(g, mul(a.d, dot(g, a.d)))) < 1e-6
    }
    return false
  }
  return gs.filter((g, i) => !gs.slice(0, i).some((h) => same(g, h)))
}

/** Where a mate's plane or axis is (for picking the nearest of several). */
const geoPoint = (g: MateGeo): V3 => (g.kind === "plane" ? g.p : g.a)
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** A cone's axis (a countersink, a flat head). */
function coneAxis(f: FaceInfo): { p: V3; d: V3 } | null {
  const c = coneOf(f.face)
  return c && { p: c.a, d: c.d }
}

/** A standard part's shape (fastener-shapes.ts), built once per size. */
function standardPart(spec: FastenerSpec): Built {
  const key = `std:${JSON.stringify(spec)}`
  const hit = BUILT.get(key)
  if (hit) return hit
  let shape: Shape3D
  try {
    shape = fastenerShape(spec)
  } catch (e) {
    throw new InputError((e as Error).message)
  }
  const built: Built = { parts: [{ name: null, shape }], failed: 0 }
  BUILT.set(key, built)
  return built
}

/** The inverse of `place`: from the assembly back into the part's own frame. */
function unplace<T extends AnyShape>(shape: T, p: Placement): T {
  let s = shape as AnyShape
  if (p.at.some((x) => x !== 0)) s = s.translate(mul(p.at, -1))
  for (const r of [...p.rotate].reverse()) s = s.rotate(-r.angle, [0, 0, 0], typeof r.axis === "string" ? AXIS[r.axis] : r.axis)
  return s as T
}

/** A mate as it was met: its kind, the plane or axis it went onto (in the assembly), on which part. */
type Onto = { kind: MateKind; geo: MateGeo; part: string }

/**
 * Which way a part placed by mates comes out (explode.ts): along a coaxial mate's axis, signed by a
 * contact or flush across it (a screw head on the lid, a pot's rim level with it) or else by how it sits;
 * without one, away from the face of its first contact (else flush) mate.
 */
function explodeHintOf(onto: Onto[]): ExplodeHint {
  const axis = onto.find((o) => o.geo.kind === "axis")
  const planes = onto.flatMap((o) => (o.geo.kind === "plane" ? [{ ...o, n: o.geo.n }] : []))
  if (axis?.geo.kind === "axis") {
    const a = axis.geo.d
    const across = planes.find((p) => Math.abs(dot(p.n, a)) > 0.9 * Math.hypot(...a))
    return across ? { parent: axis.part, dir: mul(a, Math.sign(dot(across.n, a))) } : { parent: axis.part, axis: a }
  }
  const face = planes.find((p) => p.kind === "contact") ?? planes[0]
  return face ? { parent: face.part, dir: face.n } : {}
}

/** Features that add material through a tool body (so can start a part). */
function addsMaterial(f: Feature) {
  if (f.op === "extrude" || f.op === "revolve" || f.op === "sweep" || f.op === "loft") return (f.mode ?? "add") === "add"
  return f.op === "import" && f.mode === "add"
}

/** Does `f` add material under a part name the model doesn't have yet (with a body already there)? */
function startsPart(f: Feature, prev: Step | null) {
  if (!f.part || !addsMaterial(f) || !prev?.body) return false
  if (prev.parts && prev.parts.length > 1) return !prev.parts.some((p) => p.name === f.part)
  return f.part !== (prev.mainName ?? "主体")
}

/** A pattern or mirror of features that all went to one part goes to that part too. */
function partOf(f: Feature, tree: Tree): string | undefined {
  if (f.part || !((f.op === "linear_pattern" || f.op === "circular_pattern" || f.op === "mirror") && f.features?.length)) return f.part
  const parts = new Set(f.features.map((id) => tree.features.find((x) => x.id === id)?.part))
  const [only] = parts
  return parts.size === 1 && only ? only : undefined
}

/** A sketch's closed regions, for features that need an area. */
function regionOf(sk: NonNullable<Step["sketch"]>, id: string): Drawing {
  if (!sk.drawing) throw new InputError(ta(`草图「${id}」只有开放的线：开放的线只能做薄壁拉伸（thin）或筋（rib）`, `Sketch “${id}” has only open lines: open lines work only for a thin extrude (thin) or a rib (rib)`))
  return sk.drawing
}

/**
 * The sketch frame of an inclined plane face, the one rule `on.face` and
 * annotations share: origin at the face's centre, x level (Z × n; X when the
 * face is nearly flat, made square to n), y = n × x, up the slope.
 */
function faceFrame(center: V3, n: V3): Frame {
  const normal = unit(n)
  const x = Math.abs(normal[2]) < 0.999 ? unit(cross([0, 0, 1], normal)) : unit(sub([1, 0, 0], mul(normal, normal[0])))
  return { origin: center, x, y: cross(normal, x), normal }
}

/** A click on an inclined face, in that face's own sketch coordinates. */
function slopeSketch(center: V3, n: V3, p: V3): PickInfo["sketch"] {
  const fr = faceFrame(center, n)
  const d = sub(p, fr.origin)
  const r = (v: V3) => v.map(r2) as V3
  return { plane: "XY", offset: 0, uv: [r2(dot(d, fr.x)), r2(dot(d, fr.y))], face: { origin: r(fr.origin), x: r(fr.x), y: r(fr.y), normal: r(fr.normal) } }
}

type ApplyOut = { body?: Shape3D; ref?: AnyShape; summary: string; selected?: number; sketch?: Step["sketch"]; tools?: Tool[]; threads?: Thread[]; geom?: StepGeom; parts?: Part[] }

const frameOf = (p: ResolvedPlane): Frame => ({ origin: p.origin, x: p.x, y: p.y, normal: p.normal })

/** Away from the part at an edge: the mean of its two faces' normals there. */
function outward(e: EdgeInfo, faces: FaceInfo[]): V3 {
  let sum: V3 = [0, 0, 0]
  for (const i of e.faces) {
    const n = faces[i].face.normalAt(e.mid)
    sum = add(sum, [n.x, n.y, n.z])
    n.delete?.()
  }
  return unit(Math.hypot(...sum) > 1e-9 ? sum : [0, 0, 1])
}

/** The wall thickness at the opening: from the middle of its longest edge, inwards. */
function shellGeom(open: FaceInfo): StepGeom | undefined {
  const edges = edgesOf(open.face)
  try {
    const longest = edges.reduce((a, b) => (b.length > a.length ? b : a))
    const p = longest.pointAt(0.5)
    const mid: V3 = [p.x, p.y, p.z]
    p.delete?.()
    const n = open.normal ?? [0, 0, 1]
    const toward = sub(open.center, mid)
    const inward = unit(sub(toward, mul(n, dot(toward, n))))
    return { op: "shell", at: mid, inward, out: n }
  } catch {
    return undefined
  } finally {
    edges.forEach((e) => e.delete())
  }
}

/** Middle of the first tool a pattern copies. */
function centerOf(tools: Tool[]): V3 | null {
  if (!tools.length) return null
  const [a, b] = tools[0].tool.boundingBox.bounds as [V3, V3]
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
}

function applyTool(body: Shape3D | null, tool: Shape3D, mode: "add" | "cut" | "intersect", warnings: string[], quiet = false): Shape3D {
  if (mode === "intersect") {
    if (!body) throw new InputError(ta("还没有实体，不能求交", "No solid yet: can't intersect"))
    const next = body.intersect(tool)
    const v = measureShapeVolumeProperties(next).volume
    if (v < 1e-9) {
      next.delete()
      throw new InputError(ta("求交后什么都没剩下：工具体和实体不重叠", "Nothing is left after the intersect: the tool body and the solid don't overlap"))
    }
    return next
  }
  if (mode === "cut") {
    if (!body) throw new InputError(ta("还没有实体，不能切除", "No solid yet: can't cut"))
    const before = quiet ? 0 : volumeOf(body)
    const next = body.cut(tool)
    const after = quiet ? 0 : volumeOf(next)
    if (!quiet && Math.abs(before - after) < 1e-6 * Math.max(1, before)) warnings.push(ta("切除没有碰到实体，模型没有变化", "The cut doesn't touch the solid: the model didn't change"))
    return next
  }
  // Booleans already unify same-domain faces; the first solid needs it too,
  // or an extruded circle keeps two half-cylinders and two half-arcs per rim.
  const solidsBefore = body ? countOf(body, "solid") : 0
  const next = body ? body.fuse(tool) : unified(tool)
  if (body && !quiet) {
    const before = volumeOf(body)
    const after = volumeOf(next)
    if (Math.abs(after - before) < 1e-6 * Math.max(1, before)) warnings.push(ta("加的料完全在原实体里面，模型没有变化", "The added material is entirely inside the solid: the model didn't change"))
  }
  const solids = countOf(next, "solid")
  if (body && !quiet && solids > solidsBefore) {
    // Apart, or touching only along an edge or at a point (sharing a face would have merged them).
    const c = closest(tool, body)
    warnings.push(
      c && c.d > TOUCH
        ? ta(`新加的料离已有实体 ${fmt(c.d)} mm，没接上：现在是 ${solids} 个不相连的实体`, `The new material is ${fmt(c.d)} mm from the existing solid and doesn't join it: there are now ${solids} separate solids`)
        : ta(
            `新加的料只碰到已有实体的边或点，没有共用的面：合并后还是 ${solids} 个不相连的实体`,
            `The new material touches the existing solid only along an edge or at a point, with no shared face: after merging there are still ${solids} separate solids`,
          ),
    )
  } else if (solids > 1) warnings.push(ta(`现在是 ${solids} 个不相连的实体`, `There are now ${solids} separate solids`))
  return next
}

/** Counts may be expressions; they must land on a whole number, and not one that would freeze the tab. */
function count(v: number, min: number, what: string): number {
  const r = Math.round(v)
  if (Math.abs(v - r) > 1e-6 || r < min) throw new InputError(ta(`${what}要是不小于 ${min} 的整数，现在是 ${fmt(v)}`, `The ${what} must be a whole number no less than ${min}; it is ${fmt(v)}`))
  if (r > MAX_COUNT) throw new InputError(ta(`${what}最多 ${MAX_COUNT}，现在是 ${r}`, `The ${what} can be at most ${MAX_COUNT}; it is ${r}`))
  return r
}

/**
 * Binary STL of a body. Chords stay within 0.01 mm of the surface, ten times finer than a 0.1 mm print
 * layer; replicad's default of 0.001 mm made a 1.9 mm O-ring 5 MB and a whole assembly 160 MB.
 */
/**
 * 3MF for a slicer: one object per part in one file, millimetres, meshed as finely as the STL.
 * A zip of three XML files (stored, like the STL zip).
 */
function threeMF(parts: { name: string; body: Shape3D; look?: Appearance }[]): Blob {
  const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!)
  const num = (x: number) => String(Math.round(x * 1e4) / 1e4)
  const colored = parts.filter((p) => hexOf(p.look?.color))
  // Resource ids: the materials first, the objects after them (ids are unique across resources).
  const MATERIALS = parts.length + 1
  const objects = parts.map((p, i) => {
    let m
    try {
      m = meshShape(p.body, 0.01, 0.1)
    } catch (e) {
      throw new Error(ta(`「${p.name}」没能三角化成 3MF（${describeError(e).message}）；可以先导出 STEP`, `Couldn't triangulate “${p.name}” for 3MF (${describeError(e).message}); you can export STEP for now`))
    }
    // Each face is meshed with its own copy of its border: one vertex per point as written (0.1 µm),
    // so faces share their edges, and no triangle left with two corners on one point (at a pole).
    const v: string[] = []
    const ids = new Map<string, number>()
    const id = new Uint32Array(m.vertices.length / 3)
    for (let k = 0; k < m.vertices.length; k += 3) {
      const at = `x="${num(m.vertices[k])}" y="${num(m.vertices[k + 1])}" z="${num(m.vertices[k + 2])}"`
      let n = ids.get(at)
      if (n === undefined) {
        ids.set(at, (n = v.length))
        v.push(`<vertex ${at}/>`)
      }
      id[k / 3] = n
    }
    const t: string[] = []
    for (let k = 0; k < m.triangles.length; k += 3) {
      const [a, b, c] = [id[m.triangles[k]], id[m.triangles[k + 1]], id[m.triangles[k + 2]]]
      if (a !== b && b !== c && c !== a) t.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`)
    }
    const k = colored.indexOf(p)
    const material = k >= 0 ? ` pid="${MATERIALS}" pindex="${k}"` : ""
    return `<object id="${i + 1}" type="model" name="${esc(p.name)}"${material}><mesh><vertices>${v.join("")}</vertices><triangles>${t.join("")}</triangles></mesh></object>`
  })
  // The core spec's base materials: one per coloured part, its display colour sRGB (clear ones see-through).
  const bases = colored.map((p) => `<base name="${esc(colorName(p.look!.color))}" displaycolor="${hexOf(p.look!.color)!.toUpperCase()}${p.look!.finish === "clear" ? "66" : "FF"}"/>`)
  const resources = (bases.length ? `<basematerials id="${MATERIALS}">${bases.join("")}</basematerials>` : "") + objects.join("")
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">Turnery</metadata><resources>${resources}</resources><build>${parts.map((_, i) => `<item objectid="${i + 1}"/>`).join("")}</build></model>\n`
  const types = `<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n`
  const rels = `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n`
  const enc = new TextEncoder()
  return zipStore([
    { name: "[Content_Types].xml", data: enc.encode(types) },
    { name: "_rels/.rels", data: enc.encode(rels) },
    { name: "3D/3dmodel.model", data: enc.encode(model) },
  ])
}

/** sRGB 0–1 → linear: OpenCascade keeps colours linear and writes them to STEP as sRGB again. */
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

/**
 * STEP with a named solid per part, coloured where a colour is set (clear ones partly see-through).
 * replicad's exportSTEP colours every part, red when none is given; here an unset part stays unset.
 */
function stepWithLooks(parts: { name: string; body: Shape3D; look?: Appearance }[]): Uint8Array {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = getOC() as any
  const made: { delete(): void }[] = []
  const keep = <T extends { delete(): void }>(x: T) => (made.push(x), x)
  const text = (s: string) => keep(new oc.TCollection_ExtendedString(s, true))
  const file = `/turnery-export-${Math.random().toString(36).slice(2)}.step`
  try {
    const doc = keep(new oc.TDocStd_Document(text("XmlOcaf")))
    oc.XCAFDoc_ShapeTool.SetAutoNaming(false)
    const main = keep(doc.Main())
    const shapes = oc.XCAFDoc_DocumentTool.ShapeTool(main)
    const colors = oc.XCAFDoc_DocumentTool.ColorTool(main)
    for (const p of parts) {
      const node = keep(shapes.NewShape())
      shapes.SetShape(node, p.body.wrapped)
      oc.TDataStd_Name.Set(node, text(p.name))
      const hex = hexOf(p.look?.color)
      if (!hex) continue
      const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255))
      colors.SetColor(node, keep(new oc.Quantity_ColorRGBA(r, g, b, p.look?.finish === "clear" ? 0.4 : 1)), oc.XCAFDoc_ColorType.XCAFDoc_ColorSurf)
    }
    shapes.UpdateAssemblies()
    const writer = keep(new oc.STEPCAFControl_Writer(keep(new oc.XSControl_WorkSession()), false))
    writer.SetColorMode(true)
    writer.SetNameMode(true)
    writer.SetLayerMode(true)
    oc.Interface_Static.SetIVal("write.surfacecurve.mode", 1)
    oc.Interface_Static.SetIVal("write.precision.mode", 0)
    oc.Interface_Static.SetIVal("write.step.assembly", 2)
    oc.Interface_Static.SetIVal("write.step.schema", 5)
    if (!writer.Perform(doc, file, keep(new oc.Message_ProgressRange()))) throw new Error(ta("STEP 文件没能写出来", "Couldn't write the STEP file"))
    return oc.FS.readFile(file) as Uint8Array
  } finally {
    try {
      getOC().FS.unlink(file)
    } catch {
      /* never written */
    }
    for (const x of made.reverse()) {
      try {
        x.delete()
      } catch {
        /* owned by the document */
      }
    }
  }
}

function stlOf(body: Shape3D, name: string): Blob {
  try {
    return body.blobSTL({ binary: true, tolerance: 0.01, angularTolerance: 0.1 }) as Blob
  } catch (e) {
    throw new Error(ta(`「${name}」没能三角化成 STL（${describeError(e).message}）；可以先导出 STEP`, `Couldn't triangulate “${name}” for STL (${describeError(e).message}); you can export STEP for now`))
  }
}

function unified(tool: Shape3D): Shape3D {
  const copy = tool.clone()
  const out = copy.simplify()
  copy.delete()
  return out
}

/** Which face of `before` each face is (the same B-rep face, not just one like it), else -1. */
function sameFaces(faces: Face[], before: Face[]): number[] {
  const byHash = new Map<number, number[]>()
  before.forEach((f, i) => byHash.set(f.hashCode, [...(byHash.get(f.hashCode) ?? []), i]))
  return faces.map((f) => byHash.get(f.hashCode)?.find((i) => f.isSame(before[i])) ?? -1)
}

/** More than the display mesh strays from the exact surface (it is meshed to 0.05 mm). */
const MESH_SLACK = 0.1
/** Further than any mesh of a body strays from it (with room to spare): see `plane`. */
const MESH_SPREAD = 0.5
const NO_MESH: Mesh = { vertices: new Float32Array(0), normals: new Float32Array(0), triangles: new Uint32Array(0), faceGroups: [] }

/**
 * Where a body surely reaches, from its faces' mesh boxes (their points lie on it): its exact box is this
 * one, grown by at most the mesh's slack. Null when a face has no box.
 */
function meshBounds(sigs: FaceSig[]): [V3, V3] | null {
  if (!sigs.length || sigs.some((s) => !s.box)) return null
  const lo: V3 = [Infinity, Infinity, Infinity]
  const hi: V3 = [-Infinity, -Infinity, -Infinity]
  for (const s of sigs)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], s.box![0][k])
      hi[k] = Math.max(hi[k], s.box![1][k])
    }
  return [lo, hi]
}
const padBox = (b: [V3, V3], d: number): [V3, V3] => [[b[0][0] - d, b[0][1] - d, b[0][2] - d], [b[1][0] + d, b[1][1] + d, b[1][2] + d]]

// Committed bodies are immutable. Weak caches retain no OCCT handles and expire
// with their JS wrappers, including when a tree prefix is invalidated.
const FACE_IDS = new WeakMap<AnyShape, number[]>()
function faceIds(body: AnyShape): number[] {
  let ids = FACE_IDS.get(body)
  if (!ids) {
    const faces = facesOf(body)
    ids = faces.map((f) => f.hashCode)
    faces.forEach((f) => f.delete())
    FACE_IDS.set(body, ids)
  }
  return ids
}

const BOUNDS = new WeakMap<AnyShape, [V3, V3]>()
const STATS = new WeakMap<Shape3D, BodyStats>()
const VOLUMES = new WeakMap<Shape3D, number>()
/** One integration gives the volume and the centre of mass: the body's stats then don't integrate it again. */
function volumeOf(body: Shape3D): number {
  return VOLUMES.get(body) ?? massOf(body).volume
}
function boundsOf(body: AnyShape): [V3, V3] {
  let bounds = BOUNDS.get(body)
  if (!bounds) {
    const box = body.boundingBox
    bounds = box.bounds as [V3, V3]
    box.delete()
    BOUNDS.set(body, bounds)
  }
  return bounds
}

/** Volume, centre of mass and how many solids, faces and edges: what `stats` reports, unrounded. */
type Mass = { volume: number; center: V3; solids: number; faces: number; edges: number }
const MASS = new WeakMap<AnyShape, Mass>()
/** An assembly step's body: the compound of these part bodies (its mass is theirs added up). */
const PARTS_OF = new WeakMap<AnyShape, Shape3D[]>()

/**
 * A body's mass properties. An assembly's add up its parts', and a placed component's come with it from
 * its worker (moved with it): integrating a vendor's 546-solid board twice took 9 s of every rebuild.
 */
function massOf(body: Shape3D): Mass {
  const cached = MASS.get(body)
  if (cached) return cached
  let out: Mass | null = null
  const parts = PARTS_OF.get(body)
  if (parts?.length) {
    const ms = parts.map(massOf)
    const volume = ms.reduce((v, m) => v + m.volume, 0)
    if (volume > 0) {
      const center = [0, 1, 2].map((k) => ms.reduce((c, m) => c + m.volume * m.center[k], 0) / volume) as V3
      out = { volume, center, solids: ms.reduce((n, m) => n + m.solids, 0), faces: ms.reduce((n, m) => n + m.faces, 0), edges: ms.reduce((n, m) => n + m.edges, 0) }
    }
  }
  if (!out) {
    const props = measureShapeVolumeProperties(body)
    const c = props.centerOfMass as unknown as V3
    out = { volume: props.volume, center: [c[0], c[1], c[2]], solids: countOf(body, "solid"), faces: countOf(body, "face"), edges: countOf(body, "edge") }
    props.delete?.()
  }
  MASS.set(body, out)
  VOLUMES.set(body, out.volume)
  return out
}

function stats(body: Shape3D): BodyStats {
  const cached = STATS.get(body)
  if (cached) return cached
  const [a, b] = boundsOf(body)
  const m = massOf(body)
  const c = m.center
  const out: BodyStats = {
    bbox: [[r2(a[0]), r2(a[1]), r2(a[2])], [r2(b[0]), r2(b[1]), r2(b[2])]],
    size: [r2(b[0] - a[0]), r2(b[1] - a[1]), r2(b[2] - a[2])],
    volume: r2(m.volume),
    centerOfMass: [r2(c[0]), r2(c[1]), r2(c[2])],
    faces: m.faces,
    edges: m.edges,
    solids: m.solids,
  }
  STATS.set(body, out)
  return out
}

function shapeName(s: SketchShape) {
  if (agentLang() === "en") return shapeNameEn(s)
  const tag = "cut" in s && s.cut ? "（挖）" : ""
  switch (s.type) {
    case "rect":
      return `矩形 ${s.w}×${s.h}${tag}`
    case "circle":
      return `圆 ⌀${s.d}${tag}`
    case "polygon":
      return `正${s.sides}边形${tag}`
    case "slot":
      return `长圆孔 ${s.length}×${s.width}${tag}`
    case "polyline":
      return `轮廓 ${s.points.length} 点${tag}`
    case "path":
      return `开放的线 ${s.points.length} 点`
    case "text":
      return `文字「${s.text.replace(/\n/g, " ")}」${tag}`
  }
}

function shapeNameEn(s: SketchShape) {
  const tag = "cut" in s && s.cut ? " (cut)" : ""
  switch (s.type) {
    case "rect":
      return `Rectangle ${s.w}×${s.h}${tag}`
    case "circle":
      return `Circle ⌀${s.d}${tag}`
    case "polygon":
      return `${s.sides}-sided polygon${tag}`
    case "slot":
      return `Slot ${s.length}×${s.width}${tag}`
    case "polyline":
      return `Outline of ${s.points.length} points${tag}`
    case "path":
      return `Open line of ${s.points.length} points`
    case "text":
      return `Text “${s.text.replace(/\n/g, " ")}”${tag}`
  }
}

type V2 = [number, number]
type PathPoint = { to: V2; via?: V2; r?: number; spline?: V2[] }

/** Sketch points with numbers worked out: a corner (rounded by r), an arc through `via`, or a spline ending at `to`. */
function evalPoints(points: Point[], n: (v: number | string) => number): PathPoint[] {
  const v2 = (p: (number | string)[]): V2 => [n(p[0]), n(p[1])]
  return points.map((p) => {
    if (Array.isArray(p)) return { to: v2(p) }
    if ("spline" in p) {
      const sp = p.spline.map(v2)
      return { to: sp[sp.length - 1], spline: sp }
    }
    if ("via" in p) return { to: v2(p.to), via: v2(p.via) }
    return { to: v2(p.to), r: n(p.r) }
  })
}

/**
 * One point of a sketch outline or a sweep path, drawn from where the pen is (`from`): a line, a
 * three-point arc or a smooth spline through each point, then the corner rounded by `r`.
 */
function penTo(pen: ReturnType<typeof draw>, from: V2, p: PathPoint): ReturnType<typeof draw> {
  if (p.via) pen = pen.threePointsArcTo(p.to, p.via)
  // The same curve as an open path's spline (splinePoints), span by span.
  else if (p.spline) for (const [, c1, c2, end] of splineBeziers([from, ...p.spline])) pen = pen.cubicBezierCurveTo(end, c1, c2)
  else pen = pen.lineTo(p.to)
  if (p.r === undefined) return pen
  if (!(p.r > 0)) throw new InputError(ta("拐角圆角半径必须大于 0", "The corner radius must be greater than 0"))
  return pen.customCorner(p.r)
}

/** `mirrorText`: the sketch is seen from behind its datum plane, so text is mirrored to read right from outside. */
function sketchDrawing(shapes: SketchShape[], scope: Scope, mirrorText = false): { drawing: Drawing | null; paths: [number, number][][] } {
  const n = (v: number | string) => num(v, scope)
  let parts: Drawing[] = []
  const paths: [number, number][][] = []
  for (const s of shapes) {
    if (s.type === "path") {
      paths.push(pathPoints(evalPoints(s.points, n)))
      continue
    }
    const c = s.type !== "polyline" && s.center ? [n(s.center[0]), n(s.center[1])] : [0, 0]
    let d: Drawing
    switch (s.type) {
      case "rect": {
        const w = n(s.w)
        const h = n(s.h)
        const r = s.r !== undefined ? n(s.r) : 0
        if (!(w > 0 && h > 0)) throw new InputError(ta("矩形的宽和高必须大于 0", "The rectangle's width and height must be greater than 0"))
        if (r < 0 || r >= Math.min(w, h) / 2) throw new InputError(ta("矩形圆角半径要小于短边的一半", "The rectangle's corner radius must be less than half its shorter side"))
        d = drawRoundedRectangle(w, h, r).translate(c[0], c[1])
        break
      }
      case "circle": {
        const dd = n(s.d)
        if (!(dd > 0)) throw new InputError(ta("圆的直径必须大于 0", "The circle's diameter must be greater than 0"))
        d = drawCircle(dd / 2).translate(c[0], c[1])
        break
      }
      case "polygon": {
        const dd = n(s.d)
        if (!(dd > 0)) throw new InputError(ta("多边形的外接圆直径必须大于 0", "The polygon's circumscribed diameter must be greater than 0"))
        d = drawPolysides(dd / 2, count(n(s.sides), 3, ta("边数", "number of sides")))
        if (s.rotate !== undefined) d = d.rotate(n(s.rotate), [0, 0])
        d = d.translate(c[0], c[1])
        break
      }
      case "slot": {
        const L = n(s.length)
        const W = n(s.width)
        if (!(W > 0 && L > W)) throw new InputError(ta("长圆孔的总长必须大于宽", "The slot's overall length must be greater than its width"))
        const a = (L - W) / 2
        d = draw([-a, -W / 2])
          .lineTo([a, -W / 2])
          .threePointsArcTo([a, W / 2], [a + W / 2, 0])
          .lineTo([-a, W / 2])
          .threePointsArcTo([-a, -W / 2], [-a - W / 2, 0])
          .close()
        if (s.angle !== undefined) d = d.rotate(n(s.angle), [0, 0])
        d = d.translate(c[0], c[1])
        break
      }
      case "text": {
        const size = n(s.size)
        if (!(size > 0)) throw new InputError(ta("字号必须大于 0", "The text size must be greater than 0"))
        d = textDrawing(normalizeText(s.text), size)
        if (s.angle !== undefined) d = d.rotate(n(s.angle), [0, 0])
        if (mirrorText) d = d.mirror([0, 1], [0, 0], "plane")
        d = d.translate(c[0], c[1])
        break
      }
      case "polyline": {
        const pts = evalPoints(s.points, n)
        const first = pts[0].to
        const last = pts[pts.length - 1]
        if (!last.via && !last.spline && Math.hypot(last.to[0] - first[0], last.to[1] - first[1]) < 1e-9) pts.pop()
        if (pts.length < 3 && !pts.some((p) => p.via || p.spline)) throw new InputError(ta("轮廓至少要 3 个点才能围成面", "An outline needs at least 3 points to enclose a region"))
        let pen = draw(first)
        pts.slice(1).forEach((p, i) => (pen = penTo(pen, pts[i].to, p)))
        try {
          d = pen.close()
        } catch {
          throw new InputError(ta("轮廓画不出来：拐角圆角太大（大于相邻的边），或者样条自己交叉了", "Can't draw the outline: a corner radius is too big (bigger than the neighboring edges), or a spline crosses itself"))
        }
        break
      }
    }
    // 2D booleans only between shapes that overlap: separate shapes (a circle beside a
    // text) stay separate regions. replicad's 2D boolean can fail on glyph outlines.
    const hit = parts.filter((p) => overlaps(p.boundingBox.bounds, d.boundingBox.bounds))
    if (s.cut) {
      if (!parts.length) throw new InputError(ta("「挖掉」的图形前面要先有图形", "A shape that cuts (cut) needs a shape before it"))
      for (const p of hit) parts[parts.indexOf(p)] = p.cut(d)
    } else {
      const merged = hit.reduce((acc, p) => acc.fuse(p), d)
      parts = [...parts.filter((p) => !hit.includes(p)), merged]
    }
  }
  if (!parts.length) return { drawing: null, paths }
  if (parts.length === 1) return { drawing: parts[0], paths }
  // Drawing keeps its shape private; disjoint regions are just listed together.
  const inner = (x: Drawing) => (x as unknown as { innerShape: Blueprint | Blueprints | CompoundBlueprint | null }).innerShape
  return { drawing: new Drawing(new Blueprints(parts.flatMap((p) => { const i = inner(p); return !i ? [] : i instanceof Blueprints ? i.blueprints : [i] }))), paths }
}

const overlaps = (a: [number[], number[]], b: [number[], number[]]) => a[0][0] <= b[1][0] && b[0][0] <= a[1][0] && a[0][1] <= b[1][1] && b[0][1] <= a[1][1]

/**
 * A sketch may hold regions that overlap (a text's strokes): its extrusion is
 * then several solids crossing each other, which a boolean can't take as a
 * tool. Fuse them; separate ones come out as separate solids of the compound.
 */
export function mergeOverlaps(shape: Shape3D): Shape3D {
  const solids = solidsOf(shape)
  const boxes = solids.map((s) => s.boundingBox.bounds as [V3, V3])
  const meet = (a: [V3, V3], b: [V3, V3]) => [0, 1, 2].every((k) => a[0][k] <= b[1][k] + 1e-9 && b[0][k] <= a[1][k] + 1e-9)
  const crossing = boxes.some((a, i) => boxes.some((b, j) => j > i && meet(a, b)))
  if (!crossing) {
    solids.forEach((s) => s.delete())
    return shape
  }
  // One fuse with every other solid as a tool: five hanzi take 0.27 s instead of
  // 1.4 s fused pair by pair, and the wasm heap grows a quarter as much. No
  // same-domain clean-up: on these polyline walls it loses whole strokes (偶 kept
  // a quarter of its area). The body's own boolean cleans up afterwards.
  const oc = getOC() as unknown as OCFuse
  const args = new oc.NCollection_List_TopoDS_Shape()
  const tools = new oc.NCollection_List_TopoDS_Shape()
  const progress = new oc.Message_ProgressRange()
  const fuse = new oc.BRepAlgoAPI_Fuse()
  try {
    args.Append(solids[0].wrapped)
    for (const s of solids.slice(1)) tools.Append(s.wrapped)
    fuse.SetArguments(args)
    fuse.SetTools(tools)
    fuse.Build(progress)
    if (!fuse.IsDone()) throw new Error(ta("重叠的笔画没能合并", "Couldn't merge the overlapping strokes"))
    return cast(fuse.Shape() as never) as Shape3D
  } finally {
    for (const x of [fuse, progress, args, tools, ...solids, shape]) x.delete()
  }
}

/** Areas of the tool's own faces small enough to count as slivers. */
function toolSlivers(tool: Shape3D): number[] {
  const faces = facesOf(tool)
  try {
    return faces.map((f) => measureArea(f)).filter((a) => a < SLIVER_AREA)
  } finally {
    faces.forEach((f) => f.delete())
  }
}

type OCList = { Append(s: unknown): unknown; delete(): void }
type OCFuse = {
  NCollection_List_TopoDS_Shape: new () => OCList
  Message_ProgressRange: new () => { delete(): void }
  BRepAlgoAPI_Fuse: new () => { SetArguments(l: OCList): void; SetTools(l: OCList): void; Build(p: unknown): void; IsDone(): boolean; Shape(): unknown; delete(): void }
}

/** A hole as a revolved half-section pointing down -Z from the origin. */
function holeTool(r: number, depth: number, cbore?: { r: number; depth: number }, csink?: { r: number; angle: number }): Shape3D {
  if (!(depth > 0)) throw new InputError(ta("孔深必须大于 0", "The hole depth must be greater than 0"))
  const pts: [number, number][] = [[0, 0]]
  if (cbore) {
    if (!(cbore.r > r && cbore.depth > 0 && cbore.depth < depth)) throw new InputError(ta("沉孔直径要大于孔径，沉孔深度要小于孔深", "The counterbore diameter must be larger than the hole diameter, and the counterbore depth less than the hole depth"))
    pts.push([cbore.r, 0], [cbore.r, -cbore.depth], [r, -cbore.depth])
  } else if (csink) {
    if (!(csink.r > r)) throw new InputError(ta("埋头孔直径要大于孔径", "The countersink diameter must be larger than the hole diameter"))
    const h = (csink.r - r) / Math.tan(((csink.angle / 2) * Math.PI) / 180)
    if (!(h < depth)) throw new InputError(ta("埋头锥比孔还深", "The countersink cone is deeper than the hole"))
    pts.push([csink.r, 0], [r, -h])
  } else pts.push([r, 0])
  pts.push([r, -depth], [0, -depth])
  let pen = draw(pts[0])
  for (const p of pts.slice(1)) pen = pen.lineTo(p)
  return pen.close().sketchOnPlane("XZ").revolve([0, 0, 1], { origin: [0, 0, 0] }) as Shape3D
}

/** Turn a tool built along -Z at the origin to point along `dir`, then move it to `at`. */
function orient(shape: Shape3D, dir: V3, at: V3): Shape3D {
  const from: V3 = [0, 0, -1]
  const c = cross(from, dir)
  const s = Math.hypot(...c)
  const cosA = dot(from, dir)
  let out = shape
  if (s < 1e-9) {
    if (cosA < 0) out = out.rotate(180, [0, 0, 0], [1, 0, 0])
  } else out = out.rotate((Math.atan2(s, cosA) * 180) / Math.PI, [0, 0, 0], mul(c, 1 / s))
  return out.translate(at)
}

function sizeOf(shape: AnyShape): V3 {
  const [a, b] = boundsOf(shape)
  return [r2(b[0] - a[0]), r2(b[1] - a[1]), r2(b[2] - a[2])]
}

/** FNV-1a over the bytes, and their length: tells one version of a file from another. */
function contentHash(bytes: Uint8Array) {
  let h = 0x811c9dc5
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]
    h = Math.imul(h, 0x01000193)
  }
  return `${bytes.length}:${(h >>> 0).toString(16)}`
}

/** A STEP file as a shape, read synchronously through the wasm file system (replicad's importSTEP is async). */
function readStep(bytes: Uint8Array): AnyShape {
  const oc = getOC()
  const name = `/turnery-import-${Math.random().toString(36).slice(2)}.step`
  oc.FS.writeFile(name, bytes)
  const reader = new oc.STEPControl_Reader()
  try {
    if (!reader.ReadFile(name)) throw new InputError(ta("不是能读的 STEP 文件", "Not a readable STEP file"))
    reader.TransferRoots()
    const raw = reader.OneShape()
    if (raw.IsNull()) {
      raw.delete()
      throw new InputError(ta("STEP 文件里没有形体", "The STEP file has no shapes"))
    }
    return cast(raw)
  } finally {
    reader.delete()
    oc.FS.unlink(name)
  }
}
