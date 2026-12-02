// How two shapes sit relative to each other: the shortest distance between
// two shapes (and where), and narrow spots inside one solid. Distances and
// overlaps between whole parts, solid by solid, are in pieces.ts.
import { getOC, type AnyShape } from "replicad"
import { ta } from "../../lib/agent-lang"

type V3 = [number, number, number]
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OC = any

/** Below this a distance is contact. */
export const TOUCH = 1e-3

/** Shortest distance between two shapes and the two closest points (null: OpenCascade found none). */
export function closest(a: AnyShape, b: AnyShape): { d: number; segment: [V3, V3] } | null {
  const oc: OC = getOC()
  const dss = new oc.BRepExtrema_DistShapeShape()
  try {
    dss.LoadS1(a.wrapped)
    dss.LoadS2(b.wrapped)
    dss.Perform()
    if (!dss.IsDone() || dss.NbSolution() < 1) return null
    const pa = dss.PointOnShape1(1)
    const pb = dss.PointOnShape2(1)
    const segment: [V3, V3] = [
      [pa.X(), pa.Y(), pa.Z()],
      [pb.X(), pb.Y(), pb.Z()],
    ]
    pa.delete()
    pb.delete()
    return { d: dss.Value(), segment }
  } finally {
    dss.delete()
  }
}

/** 「接触」「相交 12.4 mm³」「0.52 mm」 */
export function relationText(r: { d: number; overlap: number }) {
  if (r.overlap > 1e-6) return ta(`相交 ${fmt(r.overlap)} mm³`, `intersecting ${fmt(r.overlap)} mm³`)
  if (r.d <= TOUCH) return ta("接触（距离 0）", "touching (distance 0)")
  return `${fmt(r.d)} mm`
}

const fmt = (x: number) => String(Math.round(x * 100) / 100)

/** Faces closer than this, facing each other across empty space, are a slit (mm). */
export const SLIT = 1
/** Faces closer than this, back to back across material, are a thin wall (mm). */
export const THIN = 0.8

export type Narrow = { kind: "slit" | "thin"; d: number; at: V3 }

type FaceLike = {
  wrapped: unknown
  geomType: string
  boundingBox: { bounds: [number[], number[]] }
  normalAt(p?: unknown): { x: number; y: number; z: number; delete?(): void }
}

/** A face's surface when it is a plane or a cylinder (where slits and thin walls are): else null. */
type Geo = { kind: "plane"; n: V3; p: V3 } | { kind: "cyl"; a: V3; d: V3; r: number } | null

function geoOf(face: FaceLike): Geo {
  if (face.geomType !== "PLANE" && face.geomType !== "CYLINDRE") return null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ad: any = (face as any)._geomAdaptor()
  try {
    if (face.geomType === "PLANE") {
      const pl = ad.Plane()
      const loc = pl.Location()
      const n = face.normalAt()
      const out: Geo = { kind: "plane", n: [n.x, n.y, n.z], p: [loc.X(), loc.Y(), loc.Z()] }
      n.delete?.()
      return out
    }
    const c = ad.Cylinder()
    const ax = c.Axis()
    const loc = ax.Location()
    const dir = ax.Direction()
    return { kind: "cyl", a: [loc.X(), loc.Y(), loc.Z()], d: [dir.X(), dir.Y(), dir.Z()], r: c.Radius() }
  } catch {
    return null
  } finally {
    ad.delete?.()
  }
}

const sub3 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross3 = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** Could these two surfaces be closer than `reach` without touching, facing each other? Exact for the infinite surfaces. */
function mayBeNarrow(g: Geo, h: Geo, reach: number): boolean {
  if (!g || !h) return false
  const within = (gap: number) => gap > TOUCH && gap < reach
  if (g.kind === "plane" && h.kind === "plane") return dot3(g.n, h.n) < -0.99 && within(Math.abs(dot3(sub3(h.p, g.p), g.n)))
  if (g.kind === "cyl" && h.kind === "cyl") {
    if (Math.abs(dot3(g.d, h.d)) < 0.99) return false
    const axisGap = Math.hypot(...cross3(sub3(h.a, g.a), g.d))
    return within(axisGap - g.r - h.r) || within(Math.abs(g.r - h.r) - axisGap)
  }
  const [pl, cy] = g.kind === "plane" ? [g, h as Extract<Geo, { kind: "cyl" }>] : [h as Extract<Geo, { kind: "plane" }>, g]
  if (Math.abs(dot3(cy.d, pl.n)) > 0.01) return false
  return within(Math.abs(dot3(sub3(cy.a, pl.p), pl.n)) - cy.r)
}

/** Whether two faces overlap seen along `u` (their boxes, across it), by more than a sliver. */
function overlapAcross(a: FaceLike, b: FaceLike, u: number[]): boolean {
  const ref = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
  const c = [u[1] * ref[2] - u[2] * ref[1], u[2] * ref[0] - u[0] * ref[2], u[0] * ref[1] - u[1] * ref[0]]
  const l = Math.hypot(c[0], c[1], c[2])
  const t1 = c.map((x) => x / l)
  const t2 = [u[1] * t1[2] - u[2] * t1[1], u[2] * t1[0] - u[0] * t1[2], u[0] * t1[1] - u[1] * t1[0]]
  // The box's extent along t: the smaller and larger of each axis' two ends, summed.
  const span = ([lo, hi]: [number[], number[]], t: number[]) => [
    [0, 1, 2].reduce((sum, k) => sum + Math.min(lo[k] * t[k], hi[k] * t[k]), 0),
    [0, 1, 2].reduce((sum, k) => sum + Math.max(lo[k] * t[k], hi[k] * t[k]), 0),
  ]
  const A = a.boundingBox.bounds
  const B = b.boundingBox.bounds
  return [t1, t2].every((t) => {
    const [a0, a1] = span(A, t)
    const [b0, b1] = span(B, t)
    return Math.min(a1, b1) - Math.max(a0, b0) > 0.05
  })
}

/**
 * The narrowest slit or thin wall a step left between one of its new faces and another face of the same
 * solid: two faces facing each other (normals opposite, the gap along them) closer than SLIT across empty
 * space, or closer than THIN across material. Only planes and cylinders are looked at, screened by their
 * exact surfaces before OpenCascade measures the bounded faces, so it stays cheap. Faces that meet and
 * faces at an angle (the two sides of a small fillet) don't count. `group[i]`: which solid face i is on
 * (parts are apart on purpose). `boxes`: each face's box when the caller has one (they only pick which
 * pairs to measure), else measured here, for the pairs whose surfaces could be that close.
 */
export function narrowSpot(faces: FaceLike[], isNew: boolean[], group: number[], maxPairs = 60, boxes?: ([V3, V3] | null)[]): Narrow | null {
  const reach = Math.max(SLIT, THIN)
  const box = (f: FaceLike, i: number) => boxes?.[i] ?? (f.boundingBox.bounds as [V3, V3])
  const known: ([V3, V3] | undefined)[] = []
  const boxOf = (i: number) => (known[i] ??= box(faces[i], i))
  const near = (a: [V3, V3], b: [V3, V3]) => [0, 1, 2].every((k) => a[0][k] <= b[1][k] + reach && b[0][k] <= a[1][k] + reach)
  const geo = faces.map(geoOf)
  let best: Narrow | null = null
  let pairs = 0
  for (let i = 0; i < faces.length; i++) {
    if (!isNew[i] || !geo[i]) continue
    for (let j = 0; j < faces.length; j++) {
      if (j === i || (isNew[j] && j < i) || group[i] !== group[j] || !mayBeNarrow(geo[i], geo[j], reach) || !near(boxOf(i), boxOf(j))) continue
      if (++pairs > maxPairs) return best
      const c = closest(faces[i] as unknown as AnyShape, faces[j] as unknown as AnyShape)
      if (!c || c.d <= TOUCH || c.d >= reach || (best && c.d >= best.d)) continue
      const [pa, pb] = c.segment
      const v = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]
      const len = Math.hypot(...v)
      const u = v.map((x) => x / len)
      const na = normalAt(faces[i], pa)
      const nb = normalAt(faces[j], pb)
      if (!na || !nb) continue
      // Facing each other, the gap running along the normals.
      if (dot3(na, nb) > -0.7 || Math.abs(dot3(na, u)) < 0.7) continue
      // And facing each other over some area: two faces that only meet edge to edge across the gap (a lid's
      // inner lip 0.15 inside the wall above it, one below the other) leave no slit and no wall between them.
      if (!overlapAcross(faces[i], faces[j], u)) continue
      const kind = dot3(na, u) > 0 ? "slit" : "thin"
      // Exactly the limit is enough (two 0.4 lines make 0.8, which comes out 0.79999…).
      if (c.d >= (kind === "slit" ? SLIT : THIN) - 1e-6) continue
      best = { kind, d: c.d, at: [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2] }
    }
  }
  return best
}

/**
 * The thinnest wall of one solid below `limit`: two of its faces back to back across material, as
 * narrowSpot finds them, but among all faces and for any limit. Planes and cylinders only. `capped`:
 * more candidate pairs than `maxPairs`, so a thinner place may have gone unmeasured.
 */
export function thinnestWall(faces: FaceLike[], limit: number, maxPairs = 400): { d: number | null; at: V3 | null; pair: [number, number] | null; capped: boolean } {
  const boxes = faces.map((f) => f.boundingBox.bounds as [V3, V3])
  const near = (a: [V3, V3], b: [V3, V3]) => [0, 1, 2].every((k) => a[0][k] <= b[1][k] + limit && b[0][k] <= a[1][k] + limit)
  const geo = faces.map(geoOf)
  let best: { d: number; at: V3; pair: [number, number] } | null = null
  let pairs = 0
  for (let i = 0; i < faces.length; i++) {
    if (!geo[i]) continue
    for (let j = i + 1; j < faces.length; j++) {
      if (!geo[j] || !near(boxes[i], boxes[j]) || !mayBeNarrow(geo[i], geo[j], limit)) continue
      if (++pairs > maxPairs) return { d: best?.d ?? null, at: best?.at ?? null, pair: best?.pair ?? null, capped: true }
      const c = closest(faces[i] as unknown as AnyShape, faces[j] as unknown as AnyShape)
      if (!c || c.d <= TOUCH || c.d >= limit || (best && c.d >= best.d)) continue
      const [pa, pb] = c.segment
      const v = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]
      const len = Math.hypot(...v)
      const u = v.map((x) => x / len)
      const na = normalAt(faces[i], pa)
      const nb = normalAt(faces[j], pb)
      // Back to back: normals opposite, the line between them running into the material from each side.
      if (!na || !nb || dot3(na, nb) > -0.7 || dot3(na, u) > -0.7) continue
      best = { d: c.d, at: [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2, (pa[2] + pb[2]) / 2], pair: [i, j] }
    }
  }
  return { d: best?.d ?? null, at: best?.at ?? null, pair: best?.pair ?? null, capped: false }
}

const dot3 = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

/** Outward normal of a face at a point on it (null where OpenCascade can't tell). */
function normalAt(face: FaceLike, p: V3): V3 | null {
  try {
    const n = face.normalAt(p)
    const out: V3 = [n.x, n.y, n.z]
    n.delete?.()
    return out
  } catch {
    return null
  }
}
