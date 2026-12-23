// What the kernel builds and reports, and what a step holds while it's kept. build.ts exports the public
// types (the hosts import them from there); the rest are shared by the kernel's own modules and the
// features' kernels (features/<op>/kernel.ts).
import type { AnyShape, Drawing, Shape3D } from "replicad"
import type { Appearance, Look } from "../appearance"
import type { Feature, FeatureOp, PlaneRef, Tree } from "../dsl"
import type { Scope } from "../expr"
import { ta } from "../../lib/agent-lang"
import type { CheckResult } from "./check"
import type { ComponentDisplay } from "./component-display"
import type { Dim, StepGeom } from "./dims"
import type { DrawingJob, DrawingPage } from "./drawing"
import type { ExplodeHint } from "./explode"
import type { EdgeMesh, FaceSig, FaceStatus, Mesh } from "./mesh"
import type { V3 } from "./vec"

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

/** What a body is exported as by the kernel (code, JSON and the rest need no kernel). */
export type BodyFormat = "step" | "stl" | "3mf" | "glb"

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

export type CompiledComponent = {
  parts: ({ name: string | null; brep: string; display?: ComponentDisplay; bounds?: [V3, V3]; own?: [V3, V3]; volume?: number; mass?: Mass; trail?: Trail; faceColors?: FaceColors } & Hardware)[]
  failed: number
  /** The file's own dimensions (kernel/dims.ts), in its own frame: an assembly shows them where the part sits. */
  dims?: Dim[]
}

/** A standard part's flags (see Part), kept through sub-assemblies: a screw two levels down is still a screw. */
export type Hardware = { standard?: boolean; bites?: boolean }

/** A STEP file's colours, one per face in facesOf order (null: none set there). */
export type FaceColors = (string | null)[]

/**
 * Where a part of an assembly comes from, outermost first: the component feature that placed it and the
 * part's name in what it placed (null: a single body). Deeper entries: inside a sub-assembly. Structure
 * only (never colours), so it survives every cache that ignores looks.
 */
export type Trail = { component: string; sub: string | null }[]

/** A built component: its parts' final shapes (unnamed: a single-body part), and how many features failed. */
export type Built = { parts: ({ name: string | null; shape: Shape3D; own?: [V3, V3]; trail?: Trail; faceColors?: FaceColors } & Hardware)[]; failed: number; dims?: Dim[] }

/** A placement in an assembly, numbers already worked out: rotations about axes through the origin (a name or a direction), then a move. */
export type Placement = { rotate: { axis: "X" | "Y" | "Z" | V3; angle: number }[]; at: V3 }

/**
 * Editing a part inside an assembly: the assembly's tree (parameters worked out) and what its components
 * read, and which component file is the part being edited. The kernel builds the assembly (components are
 * cached) to get where everything sits, mates included.
 */
export type ContextSource = { assembly: string; tree: Tree; components: ComponentSource[]; self: string }

/** A file `import` reads, as the host handed it over: parsed once per content. */
export type Asset = { hash: string; shape: AnyShape | null; error?: string }

export type Thread = { r: number; major: number }

/** Volume, centre of mass and how many solids, faces and edges: what `stats` reports, unrounded. */
export type Mass = { volume: number; center: V3; solids: number; faces: number; edges: number }

export type PlaneName = "XY" | "XZ" | "YZ"

/**
 * Where a sketch lies: the datum plane it was named after, and its actual frame
 * (sketch x → `x`, y → `y`, extrusion along `normal`). `flipped`: sketched on a
 * face that looks the other way from its datum plane (the back, the bottom…).
 * `custom`: an inclined face or a tilted datum, not an axis-aligned plane.
 */
export type ResolvedPlane = { name: PlaneName; origin: V3; x: V3; y: V3; normal: V3; label: string; flipped?: boolean; custom?: boolean }

export type Tool = { tool: Shape3D; mode: "add" | "cut" | "intersect" }

/**
 * A named part after a split. `explode`: where it moves at full explode (each
 * split moves the normal side along the normal). `owned`: made by this step
 * (else carried over, and freed by the step that made it).
 * `auto`: made by adding material under a new name (or the body that was there), or placed by a component: explodes by explode.ts.
 */
export type Part = {
  name: string
  body: Shape3D
  explode: V3
  owned: boolean
  auto?: boolean
  hidden?: boolean
  /** An assembly's component: which `component` feature placed it, and where. */
  component?: string
  placement?: Placement
  /** An assembly's component: its box in the frame of the file it was placed from (what `sizes` calls its own size). */
  own?: [V3, V3]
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

/** A reference body: shown and measured against, not part of the model. `owned`: made by this step. */
export type Ref = { id: string; name: string; shape: AnyShape; mesh: Mesh; edges: EdgeMesh; owned: boolean; standard?: boolean; bites?: boolean }

/** Two parts whose overlap the rebuild measures once every step is built. */
export type OverlapJob = { id: string; a: Part; b: Part }

/** A sketch as built: `drawing`: the closed regions (null when only open paths); `paths`: open paths as points. */
export type SketchData = { drawing: Drawing | null; paths: [number, number][][]; plane: ResolvedPlane; lines: Float32Array }

export type Step = {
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
  sketch?: SketchData
  tools?: Tool[]
  /** Tapped holes this step drilled: drill radius and the thread's nominal diameter. */
  threads?: Thread[]
  /** Where this step's dimensions go (kernel/dims.ts). */
  geom?: StepGeom
  /** After a split: the parts (`body` is their compound), and each part's face origins. */
  parts?: Part[]
  partOrigins?: string[][]
  interferences?: BuildReport["interferences"]
  pendingOverlaps?: OverlapJob[]
  /** The name the first feature gave the body (`part` on the first addition), before there are parts. */
  mainName?: string
  /** Reference bodies so far (`import` with mode reference): carried along, never merged. */
  refs?: Ref[]
}

/** What one feature made: a new body (or a reference body), and what the step keeps besides. */
export type ApplyOut = { body?: Shape3D; ref?: AnyShape; summary: string; selected?: number; sketch?: SketchData; tools?: Tool[]; threads?: Thread[]; geom?: StepGeom; parts?: Part[] }

/** A kernel of its own, for a component's file: build.ts's Kernel, handed to the modules it imports. */
export interface SubKernel {
  setAssets(list: { name: string; bytes: Uint8Array | null; error?: string }[]): void
  setComponents(list: ComponentSource[]): void
  rebuild(tree: Tree): BuildReport
  lastBuilt(i: number): Step | null
  drawingJob(): { job: DrawingJob; pages?: DrawingPage[] } | null
  dimensions(): Dim[]
  dispose(): void
}

/**
 * What a feature's build (features/<op>/kernel.ts) gets from the kernel: the step it builds on, its
 * parameters, and lookups into the steps before it and into what the host handed over.
 */
export type OpContext = {
  /** The step before this one (null for the first feature), and its body. */
  prev: Step | null
  body: Shape3D | null
  /** Where this step's warnings go. */
  warnings: string[]
  scope: Scope
  /** A number field worked out: a number, a parameter or an expression. */
  n: (v: number | string) => number
  /** A count field: a whole number, at least `min` (`count` in tool-body.ts). */
  int: (v: number | string, min: number, what: string) => number
  /** Preparing a component (a kernel of its own): booleans skip their diagnostics. */
  quiet: boolean
  /** A sketch plane, worked out on the body before this step (or on a reference body `face.of` names). */
  plane: (ref: PlaneRef) => ResolvedPlane
  /** An earlier sketch, as built (it must come before this feature). */
  sketch: (id: string) => SketchData
  /** The tool bodies an earlier feature added or cut with: what patterns and mirrors copy. */
  tools: (id: string) => Tool[]
  /** The files `import` reads, by the name written in the feature; `assetsGiven`: the host handed them over. */
  assets: ReadonlyMap<string, Asset>
  assetsGiven: boolean
  /** An assembly's component files, by the name written in the feature; `componentsGiven`: the host handed them over. */
  components: ReadonlyMap<string, { source: ComponentSource; key: string }>
  componentsGiven: boolean
  /** Where a component puts the pairs of parts whose overlap the rebuild measures. */
  overlaps: OverlapJob[]
  /** A kernel of its own, for a component's part file. */
  newKernel: () => SubKernel
}
