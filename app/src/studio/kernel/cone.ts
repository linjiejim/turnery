// A cone face's axis, half-angle and end radii, read off the surface itself. replicad's OpenCascade has no
// gp_Cone binding: `_geomAdaptor().Cone()` throws ("unbound types: gp_Cone"), so every analytic read of a
// cone (a mate onto a countersink, a cone face's radius, a taper seam) used to fail without a word.
import type { Face } from "replicad"

type V3 = [number, number, number]

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])

/** The centre of the circle through three points (null: they're in a line). */
function circleCenter(p1: V3, p2: V3, p3: V3): V3 | null {
  const a = sub(p1, p3)
  const b = sub(p2, p3)
  const axb = cross(a, b)
  const l2 = dot(axb, axb)
  if (l2 < 1e-18) return null
  const c = cross(sub(mul(b, dot(a, a)), mul(a, dot(b, b))), axb)
  return [p3[0] + c[0] / (2 * l2), p3[1] + c[1] / (2 * l2), p3[2] + c[2] / (2 * l2)]
}

export type ConeGeom = {
  /** A point on the axis. */
  a: V3
  /** The axis, unit, the way the surface's v parameter runs (as OpenCascade's own axis does). */
  d: V3
  /** Half-angle, radians. */
  semiAngle: number
  /** Radius where the face starts and ends along d (0 at an apex). */
  r0: number
  r1: number
  /** Where along the axis (`dot(point, d)`) the face starts and ends. */
  t0: number
  t1: number
  /** A point on the face, half way across it. */
  mid: V3
}

/** The cone a face lies on, from two of its circles: their centres give the axis, their radii the angle. */
export function coneOf(face: Face): ConeGeom | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ad: any = (face as any)._geomAdaptor()
  try {
    // The face's own range: the adaptor's is the whole (endless) surface's.
    const { uMin, uMax, vMin, vMax } = face.UVBounds
    if (![uMin, uMax, vMin, vMax].every((x) => Number.isFinite(x) && Math.abs(x) < 1e6)) return null
    const at = (u: number, v: number): V3 => {
      const pt = ad.Value(uMin + (uMax - uMin) * u, vMin + (vMax - vMin) * v)
      try {
        return [pt.X(), pt.Y(), pt.Z()]
      } finally {
        pt.delete?.()
      }
    }
    const ring = (v: number) => {
      const pts = [0.1, 0.5, 0.9].map((u) => at(u, v))
      const c = circleCenter(pts[0], pts[1], pts[2])
      return c ? { c, r: len(sub(pts[1], c)) } : null
    }
    const lo = ring(0.2)
    const hi = ring(0.8)
    if (!lo || !hi) return null
    const h = len(sub(hi.c, lo.c))
    if (h < 1e-9) return null
    const d = mul(sub(hi.c, lo.c), 1 / h)
    // Radius and axial place change linearly along the face: out to its two ends from the circles at 20 % and 80 %.
    const r = (v: number) => Math.max(0, lo.r + ((hi.r - lo.r) * (v - 0.2)) / 0.6)
    const t = (v: number) => dot(lo.c, d) + (h * (v - 0.2)) / 0.6
    return { a: lo.c, d, semiAngle: Math.atan(Math.abs(hi.r - lo.r) / h), r0: r(0), r1: r(1), t0: t(0), t1: t(1), mid: at(0.5, 0.5) }
  } catch {
    return null
  } finally {
    ad.delete?.()
  }
}
