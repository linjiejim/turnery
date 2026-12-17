// Measuring what the learner clicked: one face, edge or point (its extent, area, length, diameter, where it
// is), or two of them (shortest distance, angle, gap between parallel faces, distance between centres or
// axes, and how far apart they are along X, Y and Z).
import { BoundingBox, getOC, makeVertex, measureArea, Transformation, type AnyShape, type Edge, type Shape3D } from "replicad"
import { edgeInfo, faceInfo, type EdgeInfo, type FaceInfo } from "./select"
import { edgesOf, facesBordering, facesOf, isTangentLine } from "./topo"
import { add, AXIS, cross, dot, fmt, mul, sub, unit } from "./vec"
import { byAgentLang, ta } from "../../lib/agent-lang"

type V3 = [number, number, number]
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OC = any

export type ShapeTarget = {
  kind: "face" | "edge"
  hash: number
  point: V3
  /**
   * For an edge: the face under the pointer, meant instead where the edge is only the tangent line of a fillet.
   * The kernel decides, so the window needs no round trip of its own (the answer's `items` say which one it measured).
   */
  orFace?: { hash: number; point: V3 }
}
/** What a point snapped to on an edge: its nearer end (a vertex), its midpoint, or a circle's or arc's centre. */
export type SnapKind = "end" | "mid" | "centre"
/**
 * A point in model coordinates. One the window snapped to names its edge in `snap`: `at` is only where the
 * mesh put it, and the kernel works the exact point out from the edge.
 */
export type PointTarget = { kind: "point"; at: V3; snap?: { edge: number; to: SnapKind } }
export type MeasureTarget = ShapeTarget | PointTarget
/** What the agent can measure besides a face, edge or point: everything a feature made, or a whole part (or reference body). */
export type MeasureSpec = MeasureTarget | { kind: "feature"; id: string } | { kind: "part"; name: string }

export type MeasureResult = {
  /** One line per clicked item: what it is and its own size. `hash` is -1 for a point, feature or part. */
  items: { kind: "face" | "edge" | "point" | "feature" | "part"; hash: number; what: string; facts: string[] }[]
  /** Between the two items. */
  between: { name: string; value: string }[]
  /** The segment the distance between them is measured along, for a dimension line. */
  segment: [V3, V3] | null
  /** One face measured on its own: its extent as dimension lines (each with its length) to draw on it. */
  extent?: { a: V3; b: V3; value: string }[]
}

/** Analytic shape of an item, enough for angles and centre distances. */
type Geom =
  | { type: "plane"; n: V3; p: V3 }
  | { type: "axis"; p: V3; d: V3; r: number; full?: boolean; edge: boolean } // cylinder face, circle edge
  | { type: "line"; p: V3; d: V3 }
  | { type: "point"; p: V3 }
  | { type: "other" }

type PointInfo = { at: V3; what: string; facts: string[] }
/** An item found on the body: a face, an edge, or a point worked out from its edge. */
type Found = { kind: "face"; x: FaceInfo } | { kind: "edge"; x: EdgeInfo } | { kind: "point"; x: PointInfo }

const len = (a: V3) => Math.hypot(...a)
const deg = (rad: number) => (rad * 180) / Math.PI
const p3 = (p: { X(): number; Y(): number; Z(): number }): V3 => [p.X(), p.Y(), p.Z()]
/** Under half the last digit shown: the same number on screen. */
const SAME = 0.005

const FACE_KIND = () =>
  byAgentLang(
    { plane: "平面", cylinder: "圆柱面", cone: "圆锥面", sphere: "球面", torus: "环面", freeform: "自由曲面" },
    { plane: "Plane", cylinder: "Cylinder", cone: "Cone", sphere: "Sphere", torus: "Torus", freeform: "Freeform surface" },
  )
const EDGE_KIND = () => byAgentLang({ line: "直线边", circle: "圆弧边", freeform: "曲线边" }, { line: "Line edge", circle: "Arc edge", freeform: "Curve edge" })

/**
 * What `between` reports, by key, in both languages: the agent reads the name in its language (`betweenName`);
 * the checks and the viewport find a row in either (`isBetween`).
 */
const BETWEEN = {
  shortest: ["最短距离", "Shortest distance"],
  distance: ["距离", "Distance"],
  overlap: ["重叠体积", "Overlap volume"],
  planeGap: ["平行面间距", "Distance between parallel faces"],
  planeAngle: ["两面夹角", "Angle between faces"],
  centreToPlane: ["圆心到平面", "Center-to-plane distance"],
  axisPlaneAngle: ["轴线与平面夹角", "Angle between axis and plane"],
  edgePlaneAngle: ["边与平面夹角", "Angle between edge and plane"],
  edgeToPlane: ["边到平面", "Edge-to-plane distance"],
  centres: ["圆心距", "Center distance"],
  toCentre: ["到圆心", "To the center"],
  toPlane: ["到平面（延伸）", "To the plane (extended)"],
  toAxis: ["到轴线", "To the axis"],
  toLine: ["到直线（延伸）", "To the line (extended)"],
  axes: ["轴线", "Axes"],
  axisGap: ["轴线间距", "Distance between axes"],
  axisAngle: ["轴线夹角", "Angle between axes"],
  parallelGap: ["平行，间距", "Parallel, distance"],
  angle: ["夹角", "Angle"],
  delta: ["ΔX / ΔY / ΔZ", "ΔX / ΔY / ΔZ"],
} as const satisfies Record<string, readonly [string, string]>
export type BetweenKey = keyof typeof BETWEEN
export const betweenName = (k: BetweenKey) => ta(BETWEEN[k][0], BETWEEN[k][1])
/** Is a `between` row's name one of these, in either language? */
export const isBetween = (name: string, ...keys: BetweenKey[]) => keys.some((k) => (BETWEEN[k] as readonly string[]).includes(name))

export function measure(body: Shape3D, origins: string[], asked: MeasureTarget[]): MeasureResult | null {
  const oc: OC = getOC()
  // Only the one or two things asked about are worked out (area, centre, geometry): on an assembly with tens of
  // thousands of faces, doing it for every face took seconds, too long for measuring as the pointer moves.
  const all = { faces: facesOf(body), edges: asked.some((t) => t.kind === "edge" || (t.kind === "point" && t.snap)) ? edgesOf(body) : [] }
  const lookup = (t: ShapeTarget): Found | undefined => {
    if (t.kind === "face") {
      const i = all.faces.findIndex((f) => f.hashCode === t.hash)
      return i < 0 ? undefined : { kind: "face", x: faceInfo(all.faces[i], i, origins) }
    }
    const i = all.edges.findIndex((e) => e.hashCode === t.hash)
    return i < 0 ? undefined : { kind: "edge", x: edgeInfo(all.edges[i], i) }
  }
  // An edge that comes with a face is the edge unless it is a fillet's tangent line (or a seam), then the face:
  // the same rule as clicking on the model, worked out from this edge and its two faces only.
  const targets = asked.map((t): MeasureTarget => {
    if (t.kind !== "edge" || !t.orFace) return t
    const x = lookup(t)
    const e = x?.kind === "edge" ? x.x : undefined
    const bordering = e ? facesBordering(e.edge, all.faces) : []
    const real = bordering.length >= 3 || (bordering.length === 2 && !isTangentLine(bordering, e!.mid))
    return real ? { kind: "edge", hash: t.hash, point: t.point } : { kind: "face", ...t.orFace }
  })
  const vertices: AnyShape[] = []
  try {
    const found = targets.map((t) => (t.kind === "point" ? ({ kind: "point", x: pointOf(oc, t, all.edges) } as const) : lookup(t)))
    if (found.some((x) => !x)) return null
    const items = found as Found[]
    const geoms = items.map((x) => geomOf(oc, x))
    const described = items.map((x, i) => describe(targets[i], x, geoms[i]))
    if (items.length < 2) return { items: described.map((d) => d.item), between: [], segment: null, ...(described[0].extent && { extent: described[0].extent }) }

    const [a, b] = items.map((x): AnyShape => {
      if (x.kind === "face") return x.x.face
      if (x.kind === "edge") return x.x.edge
      const v = makeVertex(x.x.at)
      vertices.push(v)
      return v
    })
    const between: MeasureResult["between"] = []
    const [ga, gb] = geoms
    const pa = positionOfGeom(ga)
    const pb = positionOfGeom(gb)
    const points = ga.type === "point" || gb.type === "point"
    if (points && pa && pb) {
      // A point and a point, or a circle's centre: the straight line between them.
      const name = ga.type === "point" && gb.type === "point" ? "distance" : "toCentre"
      between.push({ name: betweenName(name), value: `${fmt(len(sub(pb, pa)))} mm` }, ...delta(pa, pb))
      return { items: described.map((d) => d.item), between, segment: [pa, pb] }
    }
    let segment: [V3, V3] | null = null
    const near = shortest(a, b)
    if (near) {
      segment = near.segment
      between.push({ name: betweenName("shortest"), value: `${fmt(near.d)} mm` })
      // From a point, the shortest way to a face or edge, along X, Y and Z.
      if (points) between.push(...delta(...near.segment))
    }
    between.push(...relate(ga, gb, near?.d ?? null))
    // Two circles' centres: the line between them, which the centre distance is measured along (unless they share one).
    if (pa && pb && len(sub(pb, pa)) > 1e-6) {
      segment = [pa, pb]
      const at = between.findIndex((r) => isBetween(r.name, "centres"))
      between.splice(at + 1, 0, ...delta(pa, pb))
    }
    return { items: described.map((d) => d.item), between, segment }
  } finally {
    all.faces.forEach((f) => f.delete())
    all.edges.forEach((e) => e.delete())
    vertices.forEach((v) => v.delete())
  }
}

/** The shortest segment between two shapes and its length (BRepExtrema), or null when it can't be found. */
export function shortest(a: AnyShape, b: AnyShape): { d: number; segment: [V3, V3] } | null {
  const oc: OC = getOC()
  const dss = new oc.BRepExtrema_DistShapeShape()
  try {
    dss.LoadS1(a.wrapped)
    dss.LoadS2(b.wrapped)
    dss.Perform()
    if (!dss.IsDone() || dss.NbSolution() < 1) return null
    const pa = dss.PointOnShape1(1)
    const pb = dss.PointOnShape2(1)
    const segment: [V3, V3] = [p3(pa), p3(pb)]
    pa.delete()
    pb.delete()
    return { d: dss.Value(), segment }
  } finally {
    dss.delete()
  }
}

/** How far apart two points are along X, Y and Z: only when along more than one (else the distance says it all). */
function delta(a: V3, b: V3): MeasureResult["between"] {
  const d = sub(b, a).map(Math.abs)
  if (d.filter((x) => x >= SAME).length < 2) return []
  return [{ name: betweenName("delta"), value: `${d.map(fmt).join(" / ")} mm` }]
}

/** The exact point a target stands for: worked out from its edge when it snapped to one. */
function pointOf(oc: OC, t: PointTarget, edges: Edge[]): PointInfo {
  const free: PointInfo = { at: t.at, what: ta("点", "Point"), facts: [] }
  const i = t.snap ? edges.findIndex((e) => e.hashCode === t.snap!.edge) : -1
  if (i < 0) return free
  const e = edgeInfo(edges[i], i)
  switch (t.snap!.to) {
    case "end":
      return { at: len(sub(e.start, t.at)) <= len(sub(e.end, t.at)) ? e.start : e.end, what: ta("顶点", "Vertex"), facts: [] }
    case "mid":
      return { at: e.mid, what: ta("边的中点", "Midpoint of an edge"), facts: [ta(`边长 ${fmt(e.length)} mm`, `Edge length ${fmt(e.length)} mm`)] }
    case "centre": {
      const g = geomOf(oc, { kind: "edge", x: e })
      return g.type === "axis" ? { at: g.p, what: ta("圆心", "Center"), facts: [ta(`圆 ⌀${fmt(2 * g.r)}`, `Circle ⌀${fmt(2 * g.r)}`)] } : free
    }
  }
}

function geomOf(oc: OC, found: Found): Geom {
  if (found.kind === "point") return { type: "point", p: found.x.at }
  if (found.kind === "face") {
    const f = found.x
    if (f.kind === "plane" && f.normal) return { type: "plane", n: f.normal, p: f.center }
    if (f.kind === "cylinder") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ad: any = (f.face as any)._geomAdaptor()
      try {
        const c = ad.Cylinder()
        const ax = c.Axis()
        const g: Geom = { type: "axis", p: p3(ax.Location()), d: p3(ax.Direction()), r: c.Radius(), edge: false }
        return g
      } catch {
        return { type: "other" }
      } finally {
        ad.delete?.()
      }
    }
    return { type: "other" }
  }
  const e = found.x
  if (e.kind === "line" && e.dir) return { type: "line", p: e.start, d: e.dir }
  if (e.kind === "circle") {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ad: any = (e.edge as any)._geomAdaptor()
    try {
      const c = ad.Circle()
      const r = c.Radius()
      return { type: "axis", p: p3(c.Location()), d: p3(c.Axis().Direction()), r, full: Math.abs(e.length - 2 * Math.PI * r) < 1e-6 * r + 1e-6, edge: true }
    } catch {
      return { type: "other" }
    } finally {
      ad.delete?.()
    }
  }
  void oc
  return { type: "other" }
}

/** A point's own place, or a circle's or arc's centre: what a straight distance can be measured from. */
const positionOfGeom = (g: Geom): V3 | null => (g.type === "point" ? g.p : g.type === "axis" && g.edge ? g.p : null)

type Described = { item: MeasureResult["items"][number]; extent?: MeasureResult["extent"] }

function describe(t: MeasureTarget, found: Found, g: Geom): Described {
  if (found.kind === "point") return { item: { kind: "point", hash: -1, what: found.x.what, facts: [pt(found.x.at), ...found.x.facts] } }
  const hash = (t as ShapeTarget).hash
  if (found.kind === "face") {
    const f = found.x
    const ext = extentOf(f, g)
    const facts = [ta(`面积 ${fmt(measureArea(f.face))} mm²`, `Area ${fmt(measureArea(f.face))} mm²`)]
    if (ext) facts.unshift(ext.fact)
    if (g.type === "axis") {
      facts.unshift(ta(`直径 ⌀${fmt(2 * g.r)}（R${fmt(g.r)}）`, `Diameter ⌀${fmt(2 * g.r)} (R${fmt(g.r)})`))
      facts.push(ta(`轴线过 ${pt(onAxis(g, f.center))}，方向 ${pt(g.d)}`, `Axis through ${pt(onAxis(g, f.center))}, direction ${pt(g.d)}`))
    }
    if (g.type === "plane") facts.push(ta(`中心 ${pt(f.center)}`, `Center ${pt(f.center)}`), ta(`法向 (${g.n.map(fmt).join(", ")})`, `Normal (${g.n.map(fmt).join(", ")})`))
    return { item: { kind: "face", hash, what: FACE_KIND()[f.kind], facts }, ...(ext?.lines.length && { extent: ext.lines }) }
  }
  const e = found.x
  const facts = [ta(`长 ${fmt(e.length)} mm`, `Length ${fmt(e.length)} mm`)]
  if (g.type === "axis") {
    facts.unshift(ta(`直径 ⌀${fmt(2 * g.r)}（R${fmt(g.r)}）`, `Diameter ⌀${fmt(2 * g.r)} (R${fmt(g.r)})`))
    if (!g.full) facts.push(ta(`圆心角 ${fmt(deg(e.length / g.r))}°`, `Arc angle ${fmt(deg(e.length / g.r))}°`))
    facts.push(ta(`圆心 ${pt(g.p)}，轴向 ${pt(g.d)}`, `Center ${pt(g.p)}, axis direction ${pt(g.d)}`))
  } else if (e.kind === "line") facts.push(ta(`从 ${pt(e.start)} 到 ${pt(e.end)}`, `From ${pt(e.start)} to ${pt(e.end)}`))
  else facts.push(ta(`中点 ${pt(e.mid)}`, `Midpoint ${pt(e.mid)}`))
  return { item: { kind: "edge", hash, what: g.type === "axis" && g.full ? ta("整圆边", "Full circle edge") : EDGE_KIND()[e.kind], facts } }
}

/**
 * How big a face is, the way a drawing would dimension it: a plane's outline as a rectangle along X / Y / Z
 * (or, tilted, along its longest straight edge), a cylinder's length along its axis, anything else its box.
 * A plane with rounded corners still gets its full width: the rectangle goes round the curves.
 */
function extentOf(f: FaceInfo, g: Geom): { fact: string; lines: NonNullable<MeasureResult["extent"]> } | null {
  try {
    if (g.type === "plane") {
      const { x, axes } = planeAxis(f, g.n)
      const y = cross(g.n, x)
      const [lo, hi] = boxIn(f.face, x, g.n)
      const [du, dv] = [hi[0] - lo[0], hi[1] - lo[1]]
      const at = (u: number, v: number): V3 => add(add(mul(x, u), mul(y, v)), mul(g.n, (lo[2] + hi[2]) / 2))
      return {
        fact: axes ? ta(`外廓 ${fmt(du)} × ${fmt(dv)} mm（${axes}）`, `Extent ${fmt(du)} × ${fmt(dv)} mm (${axes})`) : ta(`外廓 ${fmt(du)} × ${fmt(dv)} mm`, `Extent ${fmt(du)} × ${fmt(dv)} mm`),
        lines: [
          { a: at(lo[0], lo[1]), b: at(hi[0], lo[1]), value: `${fmt(du)} mm` },
          { a: at(lo[0], lo[1]), b: at(lo[0], hi[1]), value: `${fmt(dv)} mm` },
        ],
      }
    }
    if (g.type === "axis") {
      const d = unit(g.d)
      const [lo, hi] = boxIn(f.face, perpendicular(d), d)
      const length = hi[2] - lo[2]
      // Along the side of the cylinder the face is on (a whole one: any side).
      const off = sub(f.center, onAxis(g, f.center))
      const side = mul(len(off) > 1e-6 ? unit(off) : perpendicular(d), g.r)
      const at = (w: number) => add(add(g.p, mul(d, w - dot(g.p, d))), side)
      return { fact: ta(`沿轴线长 ${fmt(length)} mm`, `Length along the axis ${fmt(length)} mm`), lines: [{ a: at(lo[2]), b: at(hi[2]), value: `${fmt(length)} mm` }] }
    }
    const [lo, hi] = boxIn(f.face, AXIS.X, AXIS.Z)
    const size = sub(hi, lo).map(fmt).join(" × ")
    return { fact: ta(`外廓 ${size} mm（X × Y × Z）`, `Extent ${size} mm (X × Y × Z)`), lines: [] }
  } catch {
    return null
  }
}

/** The direction a plane's extent is measured along first: X, Y or Z for a plane square to them, else its longest straight edge. */
function planeAxis(f: FaceInfo, n: V3): { x: V3; axes?: string } {
  const names = ["X", "Y", "Z"] as const
  const k = names.findIndex((a) => Math.abs(dot(AXIS[a], n)) > 1 - 1e-9)
  if (k >= 0) {
    const [u, v] = names.filter((_, i) => i !== k)
    return { x: AXIS[u], axes: `${u} × ${v}` }
  }
  let best: { d: V3; length: number } | null = null
  for (const e of edgesOf(f.face)) {
    if (e.geomType === "LINE" && (!best || e.length > best.length)) {
      const [s, t] = [e.startPoint, e.endPoint]
      best = { d: unit(sub([t.x, t.y, t.z], [s.x, s.y, s.z])), length: e.length }
      s.delete?.()
      t.delete?.()
    }
    e.delete()
  }
  if (best) return { x: best.d }
  // No straight edge: along the world axis lying most in the plane.
  const a = names.map((n2) => AXIS[n2]).reduce((m, a2) => (Math.abs(dot(a2, n)) < Math.abs(dot(m, n)) ? a2 : m))
  return { x: unit(sub(a, mul(n, dot(a, n)))) }
}

/** Some unit vector square to `d`. */
const perpendicular = (d: V3): V3 => unit(cross(d, Math.abs(d[0]) < 0.9 ? AXIS.X : AXIS.Y))

/** The tight box round `shape` in the frame with these `x` and `z` axes (and the origin): least and greatest coordinates. */
function boxIn(shape: AnyShape, x: V3, z: V3): [V3, V3] {
  const oc: OC = getOC()
  const tr = new Transformation().coordSystemChange("reference", { origin: [0, 0, 0], zDir: z, xDir: x })
  const moved = tr.transform(shape.wrapped)
  const box = new BoundingBox()
  try {
    oc.BRepBndLib.AddOptimal(moved, box.wrapped, false, false)
    return box.bounds as [V3, V3]
  } finally {
    box.delete()
    moved.delete()
    tr.delete()
  }
}

const pt = (p: V3) => `(${p.map(fmt).join(", ")})`
/** The point on a cylinder's axis level with `c` (its location alone could be anywhere along the axis). */
function onAxis(g: { p: V3; d: V3 }, c: V3): V3 {
  const k = dot(sub(c, g.p), g.d) / dot(g.d, g.d)
  return [g.p[0] + g.d[0] * k, g.p[1] + g.d[1] * k, g.p[2] + g.d[2] * k]
}

/**
 * Where a face or edge is, as one point: a plane's centre, a cylinder's axis level with the face's
 * centre, a circle's centre, a line's midpoint (the `position` check).
 */
export function positionOf(kind: "face" | "edge", x: FaceInfo | EdgeInfo): V3 {
  const oc: OC = getOC()
  const g = geomOf(oc, kind === "face" ? { kind, x: x as FaceInfo } : { kind, x: x as EdgeInfo })
  if (kind === "face") {
    const f = x as FaceInfo
    return g.type === "axis" ? onAxis(g, f.center) : f.center
  }
  const e = x as EdgeInfo
  return g.type === "axis" ? g.p : e.mid
}

/** Angle between two directions as lines (0–90°). */
const lineAngle = (a: V3, b: V3) => deg(Math.acos(Math.min(1, Math.abs(dot(a, b)) / (len(a) * len(b)))))

/** How two items stand to each other, beyond the shortest distance (`d`, when it was found). */
function relate(a: Geom, b: Geom, d: number | null): MeasureResult["between"] {
  const out: MeasureResult["between"] = []
  if (a.type === "point" || b.type === "point") {
    // From a point to a face or edge, measured square to it (where the face or edge stops short, this is longer than the shortest).
    const [p, o] = (a.type === "point" ? [a, b] : [b, a]) as [Extract<Geom, { type: "point" }>, Geom]
    const differs = (x: number) => d === null || Math.abs(x - d) >= SAME
    if (o.type === "plane") {
      const x = Math.abs(dot(sub(p.p, o.p), o.n))
      if (differs(x)) out.push({ name: betweenName("toPlane"), value: `${fmt(x)} mm` })
    } else if (o.type === "axis") out.push({ name: betweenName("toAxis"), value: `${fmt(len(cross(sub(p.p, o.p), unit(o.d))))} mm` })
    else if (o.type === "line") {
      const x = len(cross(sub(p.p, o.p), unit(o.d)))
      if (differs(x)) out.push({ name: betweenName("toLine"), value: `${fmt(x)} mm` })
    }
    return out
  }
  const dirOf = (g: Geom) => (g.type === "plane" ? g.n : g.type === "axis" || g.type === "line" ? g.d : null)
  if (a.type === "plane" && b.type === "plane") {
    const ang = lineAngle(a.n, b.n)
    if (ang < 0.01) out.push({ name: betweenName("planeGap"), value: `${fmt(Math.abs(dot(sub(b.p, a.p), a.n)))} mm` })
    else out.push({ name: betweenName("planeAngle"), value: `${fmt(180 - deg(Math.acos(Math.max(-1, Math.min(1, dot(a.n, b.n))))))}°` })
    return out
  }
  if (a.type === "plane" || b.type === "plane") {
    const [pl, o] = (a.type === "plane" ? [a, b] : [b, a]) as [Extract<Geom, { type: "plane" }>, Geom]
    if (o.type === "axis") {
      out.push({ name: betweenName("centreToPlane"), value: `${fmt(Math.abs(dot(sub(o.p, pl.p), pl.n)))} mm` })
      out.push({ name: betweenName("axisPlaneAngle"), value: `${fmt(90 - lineAngle(o.d, pl.n))}°` })
    } else if (o.type === "line") {
      const ang = 90 - lineAngle(o.d, pl.n)
      out.push({ name: betweenName("edgePlaneAngle"), value: `${fmt(ang)}°` })
      if (ang < 0.01) out.push({ name: betweenName("edgeToPlane"), value: `${fmt(Math.abs(dot(sub(o.p, pl.p), pl.n)))} mm` })
    }
    return out
  }
  if (a.type === "axis" && b.type === "axis") {
    // A cylinder's axis point is anywhere along it: only circle edges have a centre.
    const centres = a.edge && b.edge ? len(sub(a.p, b.p)) : null
    if (centres !== null) out.push({ name: betweenName("centres"), value: `${fmt(centres)} mm` })
    if (lineAngle(a.d, b.d) < 0.01) {
      const gap = len(cross(sub(b.p, a.p), a.d))
      if (gap < 1e-6) out.push({ name: betweenName("axes"), value: ta("同轴", "coaxial") })
      else if (centres === null || Math.abs(gap - centres) > SAME) out.push({ name: betweenName("axisGap"), value: `${fmt(gap)} mm` })
    } else out.push({ name: betweenName("axisAngle"), value: `${fmt(lineAngle(a.d, b.d))}°` })
    return out
  }
  const da = dirOf(a)
  const db = dirOf(b)
  if (da && db) {
    const ang = lineAngle(da, db)
    if (ang < 0.01 && (a.type === "line" || a.type === "axis")) out.push({ name: betweenName("parallelGap"), value: `${fmt(len(cross(sub((b as { p: V3 }).p, a.p), da)) / len(da))} mm` })
    else out.push({ name: betweenName("angle"), value: `${fmt(ang)}°` })
  }
  return out
}
