// Semantic face / edge selection. Selectors describe *what* to pick (the top
// face, the vertical edges of the pocket…) and are re-resolved on every
// rebuild, so they survive upstream parameter changes — the opposite of
// "edge #7", which is exactly the topological naming problem.
import { getOC, makeVertex, measureDistanceBetween, Wire, type Edge, type Face, type Shape3D } from "replicad"
import type { EdgeSelector, FaceSelector } from "../dsl"
import { num, type Scope } from "../expr"
import { InputError } from "./errors"
import { agentLang, byAgentLang, ta } from "../../lib/agent-lang"
import { coneOf } from "./cone"
import { edgesOf, faceProps, facesOf, normalOf } from "./topo"
import { add, mul, sub, unit } from "./vec"

type V3 = [number, number, number]

export type FaceInfo = {
  index: number
  face: Face
  kind: "plane" | "cylinder" | "cone" | "sphere" | "torus" | "freeform"
  normal?: V3
  center: V3
  area: number
  radius?: number
  origin: string
}

export type EdgeInfo = {
  index: number
  edge: Edge
  kind: "line" | "circle" | "freeform"
  dir?: V3
  start: V3
  mid: V3
  end: V3
  length: number
  radius?: number
  faces: number[]
}

const SURF: Record<string, FaceInfo["kind"]> = { PLANE: "plane", CYLINDRE: "cylinder", CONE: "cone", SPHERE: "sphere", TORUS: "torus" }
const AXES: Record<string, V3> = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }
export const DIRS: Record<string, V3> = {
  "+X": [1, 0, 0],
  "-X": [-1, 0, 0],
  "+Y": [0, 1, 0],
  "-Y": [0, -1, 0],
  "+Z": [0, 0, 1],
  "-Z": [0, 0, -1],
}
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const v3 = (v: any): V3 => {
  const out: V3 = [v.x, v.y, v.z]
  v.delete?.()
  return out
}
const r2 = (x: number) => Math.round(x * 100) / 100

/** Per-face facts used by selectors, inspect and the UI. `origins[i]` = feature that first made face i. */
export function faceInfos(shape: Shape3D, origins: string[]): FaceInfo[] {
  return facesOf(shape).map((face, index) => faceInfo(face, index, origins))
}

/** The facts of one face: what `faceInfos` gives each, for callers that need only the face they were pointed at. */
export function faceInfo(face: Face, index: number, origins: string[]): FaceInfo {
  const kind = SURF[face.geomType] ?? "freeform"
  const { area, center } = faceProps(face)
  const info: FaceInfo = { index, face, kind, center, area, origin: origins[index] ?? "?" }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const adaptor: any = (face as any)._geomAdaptor()
    if (kind === "cylinder") info.radius = adaptor.Cylinder().Radius()
    else if (kind === "sphere") info.radius = adaptor.Sphere().Radius()
    else if (kind === "cone") {
      // The wide end (a countersink's mouth, a chamfer's outer edge); cone.ts says why not Cone().
      const c = coneOf(face)
      if (c) info.radius = Math.max(c.r0, c.r1)
    }
    else if (kind === "torus") info.radius = adaptor.Torus().MinorRadius()
    adaptor.delete?.()
  } catch {
    /* radius is optional */
  }
  if (kind === "plane") info.normal = normalOf(face)
  return info
}

export function edgeInfos(shape: Shape3D, faces: FaceInfo[]): EdgeInfo[] {
  const edges = edgesOf(shape)
  const byHash = new Map<number, number[]>()
  edges.forEach((e, i) => byHash.set(e.hashCode, [...(byHash.get(e.hashCode) ?? []), i]))
  const adjacent: number[][] = edges.map(() => [])
  for (const f of faces) {
    for (const fe of edgesOf(f.face)) {
      for (const i of byHash.get(fe.hashCode) ?? []) {
        if (edges[i].isSame(fe) && !adjacent[i].includes(f.index)) adjacent[i].push(f.index)
      }
      fe.delete()
    }
  }
  // A seam (where a cylinder or a revolved face closes on itself) borders one
  // face on both sides. It isn't an edge anyone means, and filleting it fails.
  const real = edges.flatMap((edge, i) => {
    if (adjacent[i].length >= 2) return [{ edge, faces: adjacent[i] }]
    edge.delete()
    return []
  })
  return real.map(({ edge, faces: adj }, index) => edgeInfo(edge, index, adj))
}

/** The facts of one edge (`adj`: the faces it borders, when known): what `edgeInfos` gives each. */
export function edgeInfo(edge: Edge, index: number, adj: number[] = []): EdgeInfo {
  const t = edge.geomType
  const kind: EdgeInfo["kind"] = t === "LINE" ? "line" : t === "CIRCLE" ? "circle" : "freeform"
  const start = v3(edge.startPoint)
  const end = v3(edge.endPoint)
  const mid = v3(edge.pointAt(0.5))
  const info: EdgeInfo = { index, edge, kind, start, mid, end, length: edge.length, faces: adj }
  if (kind === "line") {
    const d: V3 = [end[0] - start[0], end[1] - start[1], end[2] - start[2]]
    const n = Math.hypot(...d) || 1
    info.dir = [d[0] / n, d[1] / n, d[2] / n]
  }
  if (kind === "circle") {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const adaptor: any = (edge as any)._geomAdaptor()
      info.radius = adaptor.Circle().Radius()
      adaptor.delete?.()
    } catch {
      /* optional */
    }
  }
  return info
}

/** The edges of a face's outer boundary (its outer wire), not of the holes in it. */
function outerEdges(face: Face): Edge[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc: any = getOC()
  try {
    const wire = oc.BRepTools.OuterWire(face.wrapped)
    if (!wire || wire.IsNull()) return []
    const w = new Wire(wire)
    const edges = w.edges as Edge[]
    w.delete()
    return edges
  } catch {
    return []
  }
}

export function disposeInfos(faces: FaceInfo[], edges: EdgeInfo[] = []) {
  faces.forEach((f) => f.face.delete())
  edges.forEach((e) => e.edge.delete())
}

function sizeOf(items: { center?: V3; mid?: V3 }[]) {
  let m = 1
  for (const it of items) for (const c of it.center ?? it.mid ?? [0, 0, 0]) m = Math.max(m, Math.abs(c))
  return m
}

function extremeFilter<T>(items: T[], coord: (t: T) => number, tol: number) {
  if (!items.length) return items
  const best = Math.max(...items.map(coord))
  return items.filter((t) => coord(t) >= best - tol)
}

function nearest<T>(items: T[], shapeOf: (t: T) => Face | Edge, p: V3): T[] {
  if (items.length <= 1) return items
  const vtx = makeVertex(p)
  let best = items[0]
  let bestD = Infinity
  for (const it of items) {
    const d = measureDistanceBetween(shapeOf(it), vtx)
    if (d < bestD) {
      bestD = d
      best = it
    }
  }
  vtx.delete()
  return [best]
}

/** A face in a listing: 「面#3 平面 法向 +Z 中心(0, 0, 10) 来自 ext1」. */
export function describeFace(f: FaceInfo) {
  return ta(`${faceShape(f)} 来自 ${f.origin}`, `${faceShape(f)} from ${f.origin}`)
}

/** The face without the feature it came from: 「面#3 平面 法向 +Z 中心(0, 0, 10)」. */
export function faceShape(f: FaceInfo) {
  const kindName = byAgentLang(
    { plane: "平面", cylinder: "圆柱面", cone: "圆锥面", sphere: "球面", torus: "环面", freeform: "自由曲面" },
    { plane: "plane", cylinder: "cylinder", cone: "cone", sphere: "sphere", torus: "torus", freeform: "freeform surface" },
  )[f.kind]
  const n = f.normal ? ta(` 法向 ${dirName(f.normal)}`, ` normal ${dirName(f.normal)}`) : ""
  const r = f.radius !== undefined ? ` R${r2(f.radius)}` : ""
  const c = f.center.map(r2).join(", ")
  return ta(`面#${f.index} ${kindName}${n}${r} 中心(${c})`, `face#${f.index} ${kindName}${n}${r} center(${c})`)
}

export function describeEdge(e: EdgeInfo) {
  const kindName = byAgentLang({ line: "直线", circle: "圆弧", freeform: "曲线" }, { line: "line", circle: "arc", freeform: "curve" })[e.kind]
  const d = e.dir ? ta(` 方向 ${dirName(e.dir)}`, ` direction ${dirName(e.dir)}`) : ""
  const r = e.radius !== undefined ? ` R${r2(e.radius)}` : ""
  const m = e.mid.map(r2).join(", ")
  return ta(`边#${e.index} ${kindName}${d}${r} 中点(${m}) 长 ${r2(e.length)}`, `edge#${e.index} ${kindName}${d}${r} midpoint(${m}) length ${r2(e.length)}`)
}

function dirName(v: V3) {
  return axisDir(v) ?? `(${v.map(r2).join(", ")})`
}

function checkCount<T>(found: T[], expect: number | undefined, kind: "face" | "edge", all: T[], describe: (t: T) => string, hint?: string) {
  if (found.length && (expect === undefined || found.length === expect)) return found
  const list = all.slice(0, 16).map(describe).join("\n")
  const what = kind === "face" ? "面" : "边"
  const en = (k: number) => `${kind}${k === 1 ? "" : "s"}`
  if (agentLang() === "en") {
    const more = all.length > 16 ? `\n…${all.length} in all` : ""
    const head = found.length ? `Selected ${found.length} ${en(found.length)}, expected ${expect}` : `No ${kind} matches this selector`
    throw new InputError(`${head}${!found.length && hint ? `. ${hint}` : ""}. Candidates:\n${list}${more}`)
  }
  const more = all.length > 16 ? `\n…共 ${all.length} 个` : ""
  const head = found.length ? `选中了 ${found.length} 个${what}，预期 ${expect} 个` : `没有${what}满足这个选择条件`
  throw new InputError(`${head}${!found.length && hint ? `。${hint}` : ""}。候选：\n${list}${more}`)
}

/**
 * Why `of` found nothing although the rest of the selector matches: a face the feature made merged into a
 * coplanar one made earlier (a post flush with the rim becomes part of the rim face, which keeps the older
 * feature's name), or a later feature replaced it.
 */
function ofHint(of: string | undefined, without: FaceInfo[]) {
  if (!of || !without.length) return undefined
  const names = [...new Set(without.map((f) => f.origin))].map((o) => `「${o}」`).join("、")
  if (agentLang() === "en") {
    const en = [...new Set(without.map((f) => f.origin))].map((o) => `“${o}”`).join(", ")
    return `The faces that meet the rest of the selector are recorded under ${en}, not under “${of}”: the faces “${of}” made may have merged with coplanar faces made earlier (a merged face is recorded under the feature that made it first), or a later feature changed them. Drop of and select with normal, extreme, at or near`
  }
  return `满足其余条件的面记在${names}名下，不在「${of}」名下：「${of}」生成的面可能和先有的共面的面合成了一个（合并后的面记在先生成它的特征名下），或者被后面的特征改掉了。去掉 of，用 normal、extreme、at 或 near 来选`
}

export function selectFaces(sel: FaceSelector, faces: FaceInfo[], scope: Scope): FaceInfo[] {
  let out = filterFaces(sel, faces, scope)
  if (sel.not) {
    const drop = new Set(filterFaces(sel.not, faces, scope).map((f) => f.index))
    out = out.filter((f) => !drop.has(f.index))
  }
  const hint = !out.length && sel.of ? ofHint(sel.of, filterFaces({ ...sel, of: undefined }, faces, scope)) : undefined
  return checkCount(out, sel.expect, "face", faces, describeFace, hint)
}

function filterFaces(sel: Omit<FaceSelector, "not" | "expect">, faces: FaceInfo[], scope: Scope): FaceInfo[] {
  const tol = 1e-3 * Math.max(1, sizeOf(faces) / 100)
  let out = faces
  if (sel.of) out = out.filter((f) => f.origin === sel.of)
  if (sel.kind) out = out.filter((f) => f.kind === sel.kind)
  if (sel.normal) {
    const n = DIRS[sel.normal]
    out = out.filter((f) => f.normal && dot(f.normal, n) > 0.9999)
  }
  if (sel.radius !== undefined) {
    const r = num(sel.radius, scope)
    out = out.filter((f) => f.radius !== undefined && Math.abs(f.radius - r) <= tol)
  }
  if (sel.at) {
    const a = AXES[sel.at.axis]
    const v = num(sel.at.value, scope)
    out = out.filter((f) => Math.abs(dot(f.center, a) - v) <= tol)
  }
  if (sel.extreme) {
    const d = DIRS[sel.extreme]
    out = extremeFilter(out, (f) => dot(f.center, d), tol)
  }
  if (sel.near) {
    const p = sel.near.map((c) => num(c, scope)) as V3
    out = nearest(out, (f) => f.face, p)
  }
  return out
}

export function selectEdges(sel: EdgeSelector, edges: EdgeInfo[], faces: FaceInfo[], scope: Scope): EdgeInfo[] {
  let out = filterEdges(sel, edges, faces, scope)
  if (sel.not) {
    const drop = new Set(filterEdges(sel.not, edges, faces, scope).map((e) => e.index))
    out = out.filter((e) => !drop.has(e.index))
  }
  const hint =
    !out.length && sel.outer && !sel.faces
      ? ta("outer 要和 faces 一起写：选这些面的外轮廓边", "Write outer together with faces: it selects the outer boundary edges of those faces")
      : !out.length && sel.of && filterEdges({ ...sel, of: undefined }, edges, faces, scope).length
        ? ta(
            `满足其余条件的边不在「${sel.of}」生成的面上：它的面可能和先有的共面的面合成了一个，或者被后面的特征改掉了。去掉 of 再选`,
            `The edges that meet the rest of the selector are not on faces “${sel.of}” made: its faces may have merged with coplanar faces made earlier, or a later feature changed them. Drop of and select again`,
          )
        : undefined
  return checkCount(out, sel.expect, "edge", edges, describeEdge, hint)
}

function filterEdges(sel: Omit<EdgeSelector, "not" | "expect">, edges: EdgeInfo[], faces: FaceInfo[], scope: Scope): EdgeInfo[] {
  const tol = 1e-3 * Math.max(1, sizeOf(edges) / 100)
  let out = edges
  if (sel.of) {
    const ids = new Set(faces.filter((f) => f.origin === sel.of).map((f) => f.index))
    out = out.filter((e) => e.faces.some((i) => ids.has(i)))
  }
  if (sel.faces) {
    const picked = selectFaces(sel.faces, faces, scope)
    if (sel.outer) {
      // The outer boundary of each picked face, worked out only when asked for.
      const rims = picked.flatMap((f) => outerEdges(f.face))
      out = out.filter((e) => rims.some((r) => r.hashCode === e.edge.hashCode && r.isSame(e.edge)))
      rims.forEach((r) => r.delete())
    } else {
      const ids = new Set(picked.map((f) => f.index))
      out = out.filter((e) => e.faces.some((i) => ids.has(i)))
    }
  } else if (sel.outer) out = []
  if (sel.kind) out = out.filter((e) => e.kind === sel.kind)
  if (sel.parallel) {
    const a = AXES[sel.parallel]
    out = out.filter((e) => e.dir && Math.abs(dot(e.dir, a)) > 0.9999)
  }
  if (sel.radius !== undefined) {
    const r = num(sel.radius, scope)
    out = out.filter((e) => e.radius !== undefined && Math.abs(e.radius - r) <= tol)
  }
  if (sel.at) {
    const a = AXES[sel.at.axis]
    const v = num(sel.at.value, scope)
    out = out.filter((e) => [e.start, e.mid, e.end].every((p) => Math.abs(dot(p, a) - v) <= tol))
  }
  if (sel.extreme) {
    const d = DIRS[sel.extreme]
    out = extremeFilter(out, (e) => dot(e.mid, d), tol)
  }
  if (sel.near) {
    const p = sel.near.map((c) => num(c, scope)) as V3
    out = nearest(out, (e) => e.edge, p)
  }
  return out
}

// ------------------------------------------------------- selectors for a pick

const round3 = (x: number) => Math.round(x * 1000) / 1000
const SIX = ["+Z", "-Z", "+X", "-X", "+Y", "-Y"] as const
type Sel = Record<string, unknown>

/** "+Z" etc. when `v` points along an axis, else null. */
export function axisDir(v: V3): string | null {
  for (const [name, d] of Object.entries(DIRS)) if (dot(v, d) > 0.9999) return name
  return null
}

/** The first candidate that, run against the current shape, picks exactly the target. */
function firstUnique<T>(candidates: Sel[], run: (sel: Sel) => T[], isTarget: (t: T) => boolean): Sel | null {
  const seen = new Set<string>()
  for (const c of candidates) {
    const key = JSON.stringify(c)
    if (seen.has(key)) continue
    seen.add(key)
    try {
      const got = run(c)
      if (got.length === 1 && isTarget(got[0])) return { ...c, expect: 1 }
    } catch {
      /* nothing matched */
    }
  }
  return null
}

/**
 * A selector that picks exactly this face, as semantic as possible: which
 * feature made it, what it is, which way it faces; then "outermost", a
 * coordinate, and only as a last resort the point that was clicked.
 */
export function uniqueFaceSelector(target: FaceInfo, faces: FaceInfo[], scope: Scope, point: V3): Sel | null {
  const base: Sel = {}
  if (target.origin && target.origin !== "?") base.of = target.origin
  if (target.kind !== "plane") base.kind = target.kind
  const n = target.normal ? axisDir(target.normal) : null
  if (n) base.normal = n
  if (target.radius !== undefined) base.radius = round3(target.radius)
  const extremes = n ? [n, ...SIX.filter((d) => d !== n)] : [...SIX]
  const axis = n ? n[1] : null
  const at = axis ? { axis, value: round3(target.center["XYZ".indexOf(axis)]) } : null
  const candidates: Sel[] = [base, ...extremes.map((e) => ({ ...base, extreme: e })), ...(at ? [{ ...base, at }] : []), { ...base, near: point.map(round3) }]
  return firstUnique(candidates, (sel) => selectFaces(sel as FaceSelector, faces, scope), (f) => f.index === target.index)
}

/** Same for an edge: its kind and direction or radius, the feature(s) whose faces it bounds, then position. */
export function uniqueEdgeSelector(target: EdgeInfo, edges: EdgeInfo[], faces: FaceInfo[], scope: Scope, point: V3): Sel | null {
  const base: Sel = { kind: target.kind }
  const d = target.dir ? axisDir(target.dir) : null
  if (d) base.parallel = d[1]
  if (target.radius !== undefined) base.radius = round3(target.radius)
  const origins = [...new Set(target.faces.map((i) => faces[i]?.origin).filter((o): o is string => !!o && o !== "?"))]
  const bases = [base, ...origins.map((o) => ({ of: o, ...base }))]
  // Axes along which the whole edge sits at one coordinate (a rim at Z = 30).
  const ats = (["X", "Y", "Z"] as const).flatMap((ax, k) => {
    const v = [target.start[k], target.mid[k], target.end[k]]
    return Math.max(...v) - Math.min(...v) < 1e-6 ? [{ axis: ax, value: round3(target.mid[k]) }] : []
  })
  const candidates: Sel[] = [
    ...bases,
    ...bases.flatMap((b) => SIX.map((e) => ({ ...b, extreme: e }))),
    ...bases.flatMap((b) => ats.map((at) => ({ ...b, at }))),
    ...bases.flatMap((b) => ats.flatMap((at) => SIX.map((e) => ({ ...b, at, extreme: e })))),
    { ...bases[bases.length - 1], near: point.map(round3) },
  ]
  return firstUnique(candidates, (sel) => selectEdges(sel as EdgeSelector, edges, faces, scope), (e) => e.index === target.index)
}

/**
 * A selector for exactly these items (several clicked edges or faces): what
 * they share (kind, direction, radius, the feature they come from), then
 * narrowed by an extreme, a coordinate, or "all but the outermost ring". Every
 * candidate is run; the first that picks exactly this set wins. null when no
 * plain description fits.
 */
export function groupEdgeSelector(targets: EdgeInfo[], edges: EdgeInfo[], faces: FaceInfo[], scope: Scope): Sel | null {
  if (!targets.length) return null
  if (targets.length === 1) return uniqueEdgeSelector(targets[0], edges, faces, scope, targets[0].mid)
  const base: Sel = {}
  const kind = shared(targets, (t) => t.kind)
  if (kind) base.kind = kind
  const parallel = shared(targets, (t) => (t.dir ? axisDir(t.dir)?.[1] : undefined))
  if (parallel) base.parallel = parallel
  const radius = shared(targets, (t) => (t.radius !== undefined ? round3(t.radius) : undefined))
  if (radius !== undefined) base.radius = radius
  const originSets = targets.map((t) => new Set(t.faces.map((i) => faces[i]?.origin).filter((o): o is string => !!o && o !== "?")))
  const common = [...originSets[0]].filter((o) => originSets.every((s) => s.has(o)))
  const ats = commonAts(targets.map((t) => [t.start, t.mid, t.end]))
  const want = new Set(targets.map((t) => t.index))
  return firstExact(candidatesFor(base, common, ats), (sel) => selectEdges(sel as EdgeSelector, edges, faces, scope).map((e) => e.index), want)
}

export function groupFaceSelector(targets: FaceInfo[], faces: FaceInfo[], scope: Scope): Sel | null {
  if (!targets.length) return null
  if (targets.length === 1) return uniqueFaceSelector(targets[0], faces, scope, targets[0].center)
  const base: Sel = {}
  const kind = shared(targets, (t) => (t.kind === "plane" ? undefined : t.kind))
  if (kind) base.kind = kind
  const normal = shared(targets, (t) => (t.normal ? (axisDir(t.normal) ?? undefined) : undefined))
  if (normal) base.normal = normal
  const radius = shared(targets, (t) => (t.radius !== undefined ? round3(t.radius) : undefined))
  if (radius !== undefined) base.radius = radius
  const common = shared(targets, (t) => (t.origin && t.origin !== "?" ? t.origin : undefined))
  const ats = normal ? commonAts(targets.map((t) => [t.center])) : []
  const want = new Set(targets.map((t) => t.index))
  return firstExact(candidatesFor(base, common ? [common] : [], ats), (sel) => selectFaces(sel as FaceSelector, faces, scope).map((f) => f.index), want)
}

/** The value every item has in common, or undefined. */
function shared<T, V>(items: T[], f: (t: T) => V | undefined): V | undefined {
  const vs = items.map(f)
  return vs.every((v) => v !== undefined && JSON.stringify(v) === JSON.stringify(vs[0])) ? vs[0] : undefined
}

/** Axes on which every point of every item sits at one coordinate (a rim at Z = 30). */
function commonAts(pointSets: V3[][]): { axis: "X" | "Y" | "Z"; value: number }[] {
  return (["X", "Y", "Z"] as const).flatMap((axis, k) => {
    const v = pointSets.flat().map((p) => p[k])
    return Math.max(...v) - Math.min(...v) < 1e-6 ? [{ axis, value: round3(v[0]) }] : []
  })
}

function candidatesFor(base: Sel, origins: string[], ats: { axis: string; value: number }[]): Sel[] {
  const bases = [base, ...origins.map((o) => ({ of: o, ...base }))]
  return [
    ...bases,
    ...bases.flatMap((b) => SIX.map((e) => ({ ...b, extreme: e }))),
    ...bases.flatMap((b) => ats.map((at) => ({ ...b, at }))),
    ...bases.flatMap((b) => SIX.map((e) => ({ ...b, not: { extreme: e } }))),
    ...bases.flatMap((b) => ats.flatMap((at) => SIX.map((e) => ({ ...b, at, extreme: e })))),
  ]
}

function firstExact(candidates: Sel[], run: (sel: Sel) => number[], want: Set<number>): Sel | null {
  const seen = new Set<string>()
  for (const c of candidates) {
    const key = JSON.stringify(c)
    if (seen.has(key)) continue
    seen.add(key)
    try {
      const got = run(c)
      if (got.length === want.size && got.every((i) => want.has(i))) return { ...c, expect: want.size }
    } catch {
      /* nothing matched */
    }
  }
  return null
}

/** Does the cylinder face bulge outwards (a shaft) rather than inwards (a bore)? Its outward normal points away from the axis. */
export function isConvexCylinder(f: FaceInfo, ax: { p: V3; d: V3 }): boolean {
  const pt = f.face.pointOnSurface(0.5, 0.5)
  try {
    const p: V3 = [pt.x, pt.y, pt.z]
    const k = dot(sub(p, ax.p), ax.d)
    const radial = sub(p, add(ax.p, mul(ax.d, k)))
    return dot(normalOf(f.face, p), radial) > 0
  } finally {
    pt.delete()
  }
}

/** Away from the part at an edge: the mean of its two faces' normals there. */
export function outward(e: EdgeInfo, faces: FaceInfo[]): V3 {
  let sum: V3 = [0, 0, 0]
  for (const i of e.faces) sum = add(sum, normalOf(faces[i].face, e.mid))
  return unit(Math.hypot(...sum) > 1e-9 ? sum : [0, 0, 1])
}
