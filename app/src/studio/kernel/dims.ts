// Dimensions on the model: for each feature that built, what its numbers are,
// where they come from (dim-source.ts) and where to draw them. The kernel
// records a little geometry per step while building (`StepGeom`); everything
// here is plain arithmetic on it, so it runs after every rebuild for free.
// Each kind of feature says what its dimensions are (`dims` in features/<op>/kernel.ts).
import type { Feature, Tree } from "../dsl"
import { num, type Scope } from "../expr"
import { dimSource, dimText, type DimKind, type DimSource } from "../dim-source"
import { fieldLabel } from "../param-uses"
import { ta } from "../../lib/agent-lang"
import { add, mul, sub, unit, type V3 } from "./vec"

type V2 = [number, number]
export type Frame = { origin: V3; x: V3; y: V3; normal: V3 }

/** What a step leaves behind for its dimensions. */
export type StepGeom =
  | { op: "sketch"; plane: Frame }
  | { op: "extrude"; plane: Frame; start: V3; dir: V3; box: [V2, V2] }
  | { op: "revolve"; plane: Frame }
  | { op: "edges"; at: V3; out: V3; count: number }
  | { op: "shell"; at: V3; inward: V3; out: V3 }
  | { op: "hole"; plane: Frame; centers: V3[]; r: number }
  | { op: "faces"; at: V3; out: V3 }
  | { op: "pattern"; seed: V3 | null }
  /** An assembly's component: its part file's dimensions, already placed (assembly-dims.ts). Worked out when first asked for. */
  | { op: "component"; dims: () => Dim[] }

export type DimGeom = { type: "line"; a: V3; b: V3; offset: V3 } | { type: "leader"; at: V3; dir: V3 } | { type: "circle"; center: V3; normal: V3; r: number }

export type Dim = {
  /** Stable within a tree: feature id + field path. */
  id: string
  feature: string
  /** The field in the feature this number lives in. */
  path: (string | number)[]
  kind: DimKind
  value: number
  source: DimSource
  /** In words: the parameter's note, else the field's name (「矩形宽」). */
  label: string
  /** What the label on the model says. */
  text: string
  geom: DimGeom
  /** Higher first when only a few fit: parameter, factor, number. */
  priority: number
  /** False for callouts that aren't one number (a standard hole). */
  editable: boolean
  /**
   * In an assembly: which part this belongs to, by the name a click on that part selects (`wholeName`).
   * Its number lives in that part's own file, so it is read-only here.
   */
  part?: string
  /**
   * True for a part file's dimension carried into an assembly (assembly-dims.ts): it is there for the view's
   * rulers only. The step's card doesn't list it and nothing edits it, since the number lives in the part's file.
   */
  placed?: true
}

/** How many parameter-driven dimensions a part file offers when 「显示尺寸」 is on; the screen then keeps what fits. */
export const DESIGN_DIMS = 6

/** The part file's design dimensions to show: driven by a parameter, the highest priority first, then the larger. */
export function designDims(dims: readonly Dim[], max = DESIGN_DIMS): Dim[] {
  return dims
    .filter((d) => d.part === undefined && (d.source.type === "param" || d.source.type === "factor"))
    .sort((a, b) => b.priority - a.priority || Math.abs(b.value) - Math.abs(a.value) || (a.id < b.id ? -1 : 1))
    .slice(0, max)
}

/** Two dimension lines that measure the same length along the same axis (within 0.01 mm): one of them says nothing more. */
export function sameSize(a: Dim, b: Dim): boolean {
  if (a.geom.type !== "line" || b.geom.type !== "line") return false
  const vec = (g: Extract<DimGeom, { type: "line" }>) => [g.b[0] - g.a[0], g.b[1] - g.a[1], g.b[2] - g.a[2]] as V3
  const u = vec(a.geom)
  const v = vec(b.geom)
  const lu = Math.hypot(...u)
  const lv = Math.hypot(...v)
  if (lu < 1e-9 || lv < 1e-9 || Math.abs(lu - lv) >= 0.01) return false
  return Math.abs(u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv) > 1 - 1e-6
}

/** The dimensions a step's card lists: its own, not the part files' sizes an assembly only draws. */
export const cardDims = (dims: readonly Dim[], feature: string) => dims.filter((d) => d.feature === feature && !d.placed)

const PRIORITY: Record<DimSource["type"], number> = { param: 3, factor: 2, literal: 1, derived: 0 }

/** What a feature's dimensions (`dims` in features/<op>/kernel.ts) are worked out and drawn with. */
export type DimDraw = {
  tree: Tree
  scope: Scope
  /** What each step that built left for its dimensions, by feature id. */
  geoms: Map<string, StepGeom>
  /** How far dimension lines stand off the part. */
  off: number
  /** Holes copied by a circular pattern: their position is drawn as the pitch circle instead. */
  pitched: Set<string>
  n: (v: number | string) => number
  /** Add a dimension (`raw`: the field as written) and return it, to adjust its text or label. */
  push: (path: (string | number)[], kind: DimKind, raw: number | string, geom: DimGeom, o?: { value?: number; count?: number; words?: string; editable?: boolean; source?: DimSource; label?: string }) => Dim
  line: (a: V3, b: V3, offset: V3) => DimGeom
  leader: (at: V3, dir: V3) => DimGeom
}

/** A kind of feature's dimensions, from what its build left in `g`. */
export type OpDims = (f: Feature, g: StepGeom, d: DimDraw) => void

/** All dimensions of the features that built, in tree order. `off` = how far dimension lines stand off the part; `dimsOf`: each kind's. */
export function dimensionsOf(tree: Tree, scope: Scope, geoms: Map<string, StepGeom>, off: number, dimsOf: (op: Feature["op"]) => OpDims | undefined): Dim[] {
  // Holes copied by a circular pattern: their position is drawn as the pitch circle instead.
  const pitched = new Set(tree.features.flatMap((f) => (f.op === "circular_pattern" ? f.features : [])))
  return tree.features.flatMap((f) => {
    const g = geoms.get(f.id)
    if (!g) return []
    if (g.op === "component") {
      try {
        return g.dims()
      } catch {
        return []
      }
    }
    try {
      return featureDims(f, g, { tree, scope, off, geoms }, pitched, dimsOf(f.op))
    } catch {
      return []
    }
  })
}

function featureDims(f: Feature, g: StepGeom, ctx: { tree: Tree; scope: Scope; off: number; geoms: Map<string, StepGeom> }, pitched: Set<string>, dims: OpDims | undefined): Dim[] {
  const out: Dim[] = []
  const n = (v: number | string) => num(v, ctx.scope)
  const push: DimDraw["push"] = (path, kind, raw, geom, o = {}) => {
    const value = o.value ?? n(raw)
    const source = o.source ?? dimSource(raw, ctx.scope)
    const bound = source.type === "param" || source.type === "factor" ? ctx.tree.paramNotes?.[source.name] : undefined
    const text = dimText(kind, value, source, o.count)
    const dim: Dim = {
      id: `${f.id}:${path.join(".")}`,
      feature: f.id,
      path,
      kind,
      value,
      source,
      label: bound ?? o.label ?? fieldLabel(f, path),
      text: o.words && source.type !== "param" ? `${o.words}${text}` : text,
      geom,
      priority: PRIORITY[source.type],
      editable: o.editable ?? true,
    }
    out.push(dim)
    return dim
  }
  const line = (a: V3, b: V3, offset: V3): DimGeom => ({ type: "line", a, b, offset })
  const leader = (at: V3, dir: V3): DimGeom => ({ type: "leader", at, dir: unit(dir) })
  dims?.(f, g, { ...ctx, pitched, n, push, line, leader })
  return out
}

/** A point of a plane's frame, by its sketch coordinates. */
export const framePoint =
  (p: Frame) =>
  (u: number, v: number): V3 =>
    add(p.origin, add(mul(p.x, u), mul(p.y, v)))

/** A datum plane moved along its normal: drawn from the datum to the sketch plane. */
export function planeOffset(on: { offset?: number | string; face?: unknown } | undefined, plane: Frame, path: (string | number)[], d: DimDraw) {
  if (!on || on.offset === undefined || on.face) return
  const v = d.n(on.offset)
  if (Math.abs(v) < 1e-9) return
  d.push(path, "linear", on.offset, d.line(sub(plane.origin, mul(plane.normal, v)), plane.origin, mul(plane.x, -d.off)), { words: ta("偏移 ", "Offset ") })
}

/** Where `off` stands off a box: a few percent of its diagonal, at least 3 mm. */
export const boxOffset = (box: [V3, V3]) => Math.max(3, 0.06 * Math.hypot(box[1][0] - box[0][0], box[1][1] - box[0][1], box[1][2] - box[0][2]))

/**
 * The three sides of a box as dimensions: length along X, width along Y, height along Z, each standing off the
 * box on a different side so they don't cross. For the whole model, and for a part that has no design
 * dimensions of its own (a STEP file, a standard part).
 */
export function boxDims(box: [V3, V3], id: string, o: { feature?: string; part?: string; label?: [string, string, string] } = {}): Dim[] {
  const [lo, hi] = box
  const off = boxOffset(box)
  const label = o.label ?? [ta("长", "Length"), ta("宽", "Width"), ta("高", "Height")]
  const side = (k: 0 | 1 | 2, a: V3, b: V3, offset: V3): Dim => {
    const value = b[k] - a[k]
    const source: DimSource = { type: "literal" }
    return {
      id: `${id}:${"xyz"[k]}`,
      feature: o.feature ?? "",
      path: [k],
      kind: "linear",
      value,
      source,
      label: label[k],
      text: dimText("linear", value, source),
      geom: { type: "line", a, b, offset },
      priority: 0,
      editable: false,
      ...(o.part !== undefined ? { part: o.part } : {}),
    }
  }
  return [
    side(0, [lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [0, -off, 0]),
    side(1, [hi[0], lo[1], lo[2]], [hi[0], hi[1], lo[2]], [off, 0, 0]),
    side(2, [lo[0], lo[1], lo[2]], [lo[0], lo[1], hi[2]], [-off, 0, 0]),
  ]
}
