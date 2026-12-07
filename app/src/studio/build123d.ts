// Writing build123d (algebra mode) Python safely: what the code generator (codegen.ts) and each kind of
// feature's lines (features/<op>/codegen.ts) are built from. Nothing from the tree reaches the Python as
// written: expressions are parsed and printed back from the parse (numbers, known parameters, operators,
// the functions expr.ts allows), ids must be ids, text goes through JSON.stringify, and comments lose their
// line breaks. What can't be printed safely becomes None and is listed at the top of the file.
import { ta } from "../lib/agent-lang"
import type { EdgeSelector, FaceSelector, Feature, PlaneRef, Point, Tree } from "./dsl"
import { CONST_NAMES, FUNC_NAMES, parse, type ExprNode } from "./expr"

export type N = number | string

/** What is being written (for problem messages) and what may be referenced. */
type Ctx = { problems: string[]; params: Set<string>; badParams: Set<string>; where: string; feature: Feature | null }
const fresh = (): Ctx => ({ problems: [], params: new Set(), badParams: new Set(), where: "", feature: null })
// Generation is synchronous: one context at a time.
let ctx: Ctx = fresh()

/** Start a file: the parameters that may be referenced, and those whose names can't be written. */
export function startCode(params: Set<string>, badParams: Set<string>) {
  ctx = { problems: [], params, badParams, where: "", feature: null }
}
/** What is being written now (named in problem messages; `feature`: where a bad field is looked up). */
export function writing(where: string, feature: Feature | null) {
  ctx.where = where
  ctx.feature = feature
}
/** A parameter whose name can't be a Python variable. */
export const isBadParam = (name: string) => ctx.badParams.has(name)
/** End the file: what couldn't be written safely. */
export function finishCode(): string[] {
  const { problems } = ctx
  ctx = fresh()
  return problems
}

/** One physical line: no line breaks or other control characters (a comment can't end early). */
// eslint-disable-next-line no-control-regex
export const oneLine = (s: string) => s.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
export const clip = (s: string) => (s.length > 40 ? `${s.slice(0, 40)}…` : s)

export function problem(why: string, field?: string) {
  const msg = oneLine(ta(`${ctx.where}${field ? `的 ${field}` : ""}：${why}`, `${ctx.where}${field ? `, ${field}` : ""}: ${why}`))
  if (!ctx.problems.includes(msg)) ctx.problems.push(msg)
  return "None"
}

/** Where a value sits in the feature being written, e.g. "shapes[0].w". */
function fieldOf(v: unknown, target: unknown, path = ""): string | null {
  if (v === target) return path
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const p = fieldOf(v[i], target, `${path}[${i}]`)
      if (p !== null) return p
    }
  } else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) {
      const p = fieldOf(x, target, path ? `${path}.${k}` : k)
      if (p !== null) return p
    }
  return null
}

const bad = (raw: N, why: string) => problem(why, (ctx.feature && fieldOf(ctx.feature, raw)) || undefined)

/** A number or an expression, as Python: printed back from its parse, never copied. */
export const py = (raw: N): string => {
  if (typeof raw === "number") return Number.isFinite(raw) ? fmt(raw) : bad(raw, ta("数值不是有限数", "the number isn't finite"))
  if (typeof raw !== "string") return bad(raw, ta("不是数值或表达式", "not a number or an expression"))
  let node: ExprNode
  try {
    node = parse(raw)
  } catch (e) {
    // The reason without the expression itself: what can't be parsed is never written out, not even in a comment.
    // Messages read "reason：expression" (English: "reason: expression"); a ":" inside the reason, as in 「:」, isn't followed by a space.
    const reason = (e as Error).message.split(/：|: /)[0]
    return bad(raw, ta(`表达式解析不了（${reason}）`, `the expression can't be parsed (${reason})`))
  }
  for (const name of names(node)) {
    if (ctx.badParams.has(name)) return bad(raw, ta(`参数名「${clip(name)}」不能用作 Python 变量名`, `the parameter name “${clip(name)}” can't be a Python variable name`))
    if (!ctx.params.has(name) && !CONST_NAMES.includes(name)) return bad(raw, ta(`没有名为「${clip(name)}」的参数`, `there is no parameter named “${clip(name)}”`))
  }
  const out = pyExpr(node)
  return node.k === "name" || node.k === "num" || node.k === "call" ? out : `(${out})`
}

function names(n: ExprNode): string[] {
  if (n.k === "name") return [n.v]
  if (n.k === "neg") return names(n.a)
  if (n.k === "bin") return [...names(n.a), ...names(n.b)]
  if (n.k === "call") return n.args.flatMap(names)
  return []
}

/** Python precedence, high binds tighter: + - 1, * / 2, unary minus 3, ** 4, atoms 5. */
const prec = (n: ExprNode) => (n.k === "bin" ? (n.op === "^" ? 4 : n.op === "*" || n.op === "/" ? 2 : 1) : n.k === "neg" ? 3 : 5)
const wrap = (n: ExprNode, min: number) => (prec(n) < min ? `(${pyExpr(n)})` : pyExpr(n))

function pyExpr(n: ExprNode): string {
  switch (n.k) {
    case "num":
      return String(n.v)
    case "name":
      return n.v
    case "neg":
      return `-${wrap(n.a, 3)}`
    case "call":
      // Only FUNCS parse as calls; the file defines the ones Python lacks.
      return FUNC_NAMES.includes(n.f) ? `${n.f}(${n.args.map(pyExpr).join(", ")})` : "None"
    case "bin":
      // The expression grammar's base of ^ is a unary, so -2^2 is (-2)**2.
      if (n.op === "^") return `${wrap(n.a, 5)}**${wrap(n.b, 3)}`
      if (n.op === "+" || n.op === "-") return `${wrap(n.a, 1)} ${n.op} ${wrap(n.b, 2)}`
      return `${wrap(n.a, 2)}${n.op}${wrap(n.b, 3)}`
  }
}

/** Counts can be expressions; Python's range() needs an int. */
export const pyInt = (v: N) => (typeof v === "number" ? py(v) : `round(${py(v)})`)
const fmt = (x: number) => (Number.isInteger(x) ? String(x) : String(Math.round(x * 1e6) / 1e6))
export const neg = (v: N) => (typeof v === "number" ? py(-v) : `-${py(v)}`)

const ID = /^[A-Za-z][A-Za-z0-9_]*$/
/** A feature id inside a Python name (sk_base, tool_base). */
export const ref = (prefix: string, id: string) =>
  typeof id === "string" && ID.test(id)
    ? `${prefix}_${id}`
    : problem(ta(`引用的特征 id「${clip(oneLine(String(id)))}」不合法`, `the referenced feature id “${clip(oneLine(String(id)))}” isn't valid`))

export const AXIS: Record<string, string> = { X: "Axis.X", Y: "Axis.Y", Z: "Axis.Z" }
const KIND_FACE: Record<string, string> = { plane: "PLANE", cylinder: "CYLINDER", cone: "CONE", sphere: "SPHERE", torus: "TORUS", freeform: "BSPLINE" }
const KIND_EDGE: Record<string, string> = { line: "LINE", circle: "CIRCLE", freeform: "BSPLINE" }
export const DIR_VEC: Record<string, string> = { "+X": "(1, 0, 0)", "-X": "(-1, 0, 0)", "+Y": "(0, 1, 0)", "-Y": "(0, -1, 0)", "+Z": "(0, 0, 1)", "-Z": "(0, 0, -1)" }

export function plane(ref: { plane: "XY" | "XZ" | "YZ"; offset?: N }, extra?: string) {
  // build123d's XZ plane faces -Y, so a Y coordinate is a negative offset; XY and YZ offset along +Z / +X.
  const parts = [ref.offset !== undefined ? (ref.plane === "XZ" ? neg(ref.offset) : py(ref.offset)) : null, extra].filter(Boolean)
  return parts.length ? `Plane.${ref.plane}.offset(${parts.join(" + ")})` : `Plane.${ref.plane}`
}

export function sketchPlane(on: PlaneRef) {
  if (!on.face) {
    if (!on.tilt) return plane(on)
    const a = py(on.tilt.angle)
    return `${plane(on)}.move(Rot(${on.tilt.axis}=${a}))`
  }
  const axis = { XY: "Z", XZ: "Y", YZ: "X" }[on.plane]
  const sign = on.plane === "XZ" ? "-" : ""
  // The face's coordinate along the plane's axis, then the plane through it; an inclined face gets its own plane.
  const face = `${faces(on.face)}[0]`
  return `on_face(${face}, ${plane(on, `${sign}${face}.center().${axis}`)}, ${on.offset !== undefined ? py(on.offset) : "0"})`
}

export type Pt = { to: N[]; via?: N[]; r?: N; spline?: N[][] }
/** Points in one shape: a corner, an arc through `via`, a rounded corner, or a spline ending at its last point. */
export function points(raw: Point[]): Pt[] {
  return raw.map((p) => (Array.isArray(p) ? { to: p } : "spline" in p ? { to: p.spline[p.spline.length - 1], spline: p.spline } : p))
}
export const xy = (p: N[]) => `(${py(p[0])}, ${py(p[1])})`
/** The segment from `a` to the next point. */
export function segment(a: N[], p: Pt): string {
  if (p.via) return `ThreePointArc(${xy(a)}, ${xy(p.via)}, ${xy(p.to)})`
  if (p.spline) return `Spline(${[a, ...p.spline].map(xy).join(", ")})`
  return `Line(${xy(a)}, ${xy(p.to)})`
}

/** An open path as one curve: straight runs, arcs as ThreePointArc, splines as Spline. */
export function pathCurve(raw: Point[]): string {
  const pts = points(raw)
  const segs = pts.slice(1).map((p, i) => segment(pts[i].to, p))
  return segs.length === 1 ? segs[0] : `Curve() + [${segs.join(", ")}]`
}

export function faces(sel: FaceSelector, base = "part.faces()"): string {
  const main = faceFilter(sel, base)
  return sel.not ? `(${main} - ${faceFilter(sel.not, base)})` : main
}

function faceFilter(sel: Omit<FaceSelector, "not" | "expect">, base: string) {
  let e = base
  if (sel.of) e = `on_feature(${e}, ${ref("tool", sel.of)})`
  if (sel.kind) e += `.filter_by(GeomType.${KIND_FACE[sel.kind]})`
  if (sel.normal) {
    const [s, a] = [sel.normal[0], sel.normal[1]]
    e += `.filter_by(lambda f: f.geom_type == GeomType.PLANE and ${s === "-" ? "-" : ""}f.normal_at().${a} > 0.9999)`
  }
  if (sel.radius !== undefined) e += `.filter_by(lambda f: abs(f.radius - ${py(sel.radius)}) < 1e-3)`
  if (sel.at) e += `.filter_by_position(${AXIS[sel.at.axis]}, ${py(sel.at.value)} - 1e-3, ${py(sel.at.value)} + 1e-3)`
  if (sel.extreme) e += `.group_by(${AXIS[sel.extreme[1]]})[${sel.extreme[0] === "+" ? "-1" : "0"}]`
  if (sel.near) e += `.sort_by_distance(Vector(${sel.near.map(py).join(", ")}))[:1]`
  return e
}

export function edges(sel: EdgeSelector): string {
  const main = edgeFilter(sel)
  return sel.not ? `(${main} - ${edgeFilter(sel.not)})` : main
}

function edgeFilter(sel: Omit<EdgeSelector, "not" | "expect">) {
  let e = sel.faces
    ? sel.outer
      ? `ShapeList([e for f in ${faces(sel.faces)} for e in f.outer_wire().edges()])`
      : `${faces(sel.faces)}.edges()`
    : "part.edges()"
  if (sel.of) e = `on_feature(${e}, ${ref("tool", sel.of)})`
  if (sel.kind) e += `.filter_by(GeomType.${KIND_EDGE[sel.kind]})`
  if (sel.parallel) e += `.filter_by(${AXIS[sel.parallel]})`
  if (sel.radius !== undefined) e += `.filter_by(lambda e: abs(e.radius - ${py(sel.radius)}) < 1e-3)`
  if (sel.at) e += `.filter_by_position(${AXIS[sel.at.axis]}, ${py(sel.at.value)} - 1e-3, ${py(sel.at.value)} + 1e-3)`
  if (sel.extreme) e += `.group_by(${AXIS[sel.extreme[1]]})[${sel.extreme[0] === "+" ? "-1" : "0"}]`
  if (sel.near) e += `.sort_by_distance(Vector(${sel.near.map(py).join(", ")}))[:1]`
  return e
}

export function combine(id: string, mode: "add" | "cut" | "intersect" | undefined) {
  if (mode === "intersect") return `part = part & ${ref("tool", id)}`
  return mode === "cut" ? `part = part - ${ref("tool", id)}` : `part = ${ref("tool", id)} if part is None else part + ${ref("tool", id)}`
}

/** The mode of a feature a pattern or mirror copies. */
export function modeOf(tree: Tree, id: string) {
  const f = tree.features.find((x) => x.id === id)
  return f && "mode" in f ? f.mode : f?.op === "hole" ? "cut" : "add"
}
