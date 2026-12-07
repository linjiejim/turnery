// Keeping built steps in a StepStore (the desktop app's on disk) and bringing them back in a later
// session: plain data, shapes as B-rep text read only when a step needs them.
import { deserializeDrawing, deserializeShape, type Shape3D } from "replicad"
import type { Feature } from "../dsl"
import { BOUNDS, faceIds, MASS, STATS, VOLUMES } from "./body"
import type { CheckResult } from "./check"
import type { StepGeom } from "./dims"
import type { FaceSig, FaceStatus } from "./mesh"
import { edgesOf } from "./topo"
import type { BodyStats, FeatureResult, Mass, ResolvedPlane, Step, StepStore, Thread, Tool } from "./types"
import type { V3 } from "./vec"

/** Bumped when what a record holds, or how a step is built, changes in a way the app's build hash misses. */
export const STORE_VERSION = 1
/** A step that took longer than this to build is kept right away (Kernel.rebuild). */
export const KEEP_AT_ONCE_MS = 1000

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
export const KEPT = new WeakMap<Step, Kept>()
/** Steps built in this kernel and not yet put in its store. */
export const DIRTY = new WeakSet<Step>()

/**
 * A step an earlier session built with exactly this key, brought back from the store: its body stays
 * B-rep text until something reads it. Null: not kept (or unreadable), so it is built.
 */
export function restoreStep(store: StepStore, storeKey: string, f: Feature, key: string, prev: Step | null): Step | null {
  let rec: StepRecord
  try {
    rec = store.get(storeKey) as StepRecord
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
 * A kept step's display mesh, with this session's face and edge hashes put on it (taken from what it
 * keeps: it's used once). False when the body no longer matches it.
 */
export function restoreMesh(step: Step): boolean {
  const kept = KEPT.get(step)
  if (!kept?.mesh || !kept.edges || !step.body) return false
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
    return true
  }
  return false
}

/**
 * A step as plain data for the store; null for what isn't kept (assemblies, imports, split parts, errors).
 * `last`: the last body, kept with its display mesh (`meshed` makes it when nothing showed it yet).
 */
export function recordOf(s: Step, last: boolean, meshed: (s: Step) => void): StepRecord | null {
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
    if (last && !s.mesh) meshed(s)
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

/** The requirements as kept for this body (by its key and the requirements as written), or null to measure them. */
export function keptChecks(store: StepStore, key: string, body: Shape3D): CheckResult[] | null {
  try {
    const rec = store.get(key) as ChecksRecord | null
    if (rec?.kind === "checks" && Array.isArray(rec.results)) {
      const faces = faceIds(body)
      const es = edgesOf(body)
      const edges = es.map((e) => e.hashCode)
      es.forEach((e) => e.delete())
      if (rec.results.every((r) => r.faces.every((i) => i in faces) && r.edges.every((i) => i in edges)))
        return rec.results.map((r) => ({ ...r, faces: r.faces.map((i) => faces[i]), edges: r.edges.map((i) => edges[i]) }))
    }
  } catch {
    /* measured again */
  }
  return null
}

/** Keep the requirements measured on this body, faces and edges by their place in it. */
export function keepChecks(store: StepStore, key: string, body: Shape3D, results: CheckResult[]) {
  try {
    const faces = new Map(faceIds(body).map((h, i) => [h, i]))
    const es = edgesOf(body)
    const edges = new Map(es.map((e, i) => [e.hashCode, i]))
    es.forEach((e) => e.delete())
    const kept = results.map((r) => ({ ...r, faces: r.faces.map((h) => faces.get(h) ?? -1), edges: r.edges.map((h) => edges.get(h) ?? -1) }))
    if (kept.every((r) => !r.faces.includes(-1) && !r.edges.includes(-1))) store.put(key, { kind: "checks", results: kept } satisfies ChecksRecord)
  } catch {
    /* not kept: measured again next time */
  }
}
