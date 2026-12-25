import type { V2 } from "@/three/geom"
import type { Ring } from "./solids"

/**
 * 2.2.2 「典型机构」: the motions, worked out from the links' lengths and the gears' teeth. Everything moves in the plane
 * (X, Y); lengths in millimetres, angles in degrees unless said.
 */
const rad = (d: number) => (d * Math.PI) / 180

// ---------------------------------------------------------------- slider-crank

/** The slider's distance from the crank's axis, or null where the rod is too short to reach the line. */
export function sliderAt(theta: number, r: number, rod: number): number | null {
  const y = r * Math.sin(rad(theta))
  return Math.abs(y) > rod ? null : r * Math.cos(rad(theta)) + Math.sqrt(rod * rod - y * y)
}
export const stroke = (r: number) => 2 * r
/** The crank angle at which a rod shorter than the crank gives out (90 when it never does). */
export const jamAngle = (r: number, rod: number) => (rod >= r ? null : (Math.asin(rod / r) * 180) / Math.PI)

// ---------------------------------------------------------------- four-bar

export const FOUR = { ground: 60, coupler: 50, rocker: 40 }
export type Bars = { ground: number; crank: number; coupler: number; rocker: number }

/** The coupler–rocker joint for a crank angle: where two circles meet, on the upper side; null if they don't. */
export function fourBar(theta: number, b: Bars): { a: V2; b: V2 } | null {
  const a: V2 = [b.crank * Math.cos(rad(theta)), b.crank * Math.sin(rad(theta))]
  const [dx, dy] = [b.ground - a[0], -a[1]]
  const d = Math.hypot(dx, dy)
  if (d > b.coupler + b.rocker || d < Math.abs(b.coupler - b.rocker) || d < 1e-9) return null
  const u = (b.coupler ** 2 - b.rocker ** 2 + d * d) / (2 * d)
  const h = Math.sqrt(Math.max(0, b.coupler ** 2 - u * u))
  return { a, b: [a[0] + (dx * u) / d - (dy * h) / d, a[1] + (dy * u) / d + (dx * h) / d] }
}
/** Grashof: the crank turns all the way round when it is the shortest bar and shortest + longest ≤ the other two. */
export function turnsFully(b: Bars) {
  const all = [b.ground, b.crank, b.coupler, b.rocker].sort((p, q) => p - q)
  return b.crank <= all[0] && all[0] + all[3] <= all[1] + all[2]
}
/** How far the crank gets either side of 0° … 180° when it can't: the first angle, going up from `from`, with no solution. */
export function stopAngle(b: Bars, from = 90): number | null {
  for (let a = from; a < from + 360; a += 0.5) if (!fourBar(a, b)) return a
  return null
}

// ---------------------------------------------------------------- gears

/** Module 2 and at least 17 teeth: fewer than that at 20° and a cutter would undercut the roots. */
export const MODULE = 2
export const PRESSURE = 20
export type Gear = { rp: number; rb: number; ra: number; rf: number }
export const gear = (z: number, m = MODULE): Gear => {
  const rp = (m * z) / 2
  return { rp, rb: rp * Math.cos(rad(PRESSURE)), ra: rp + m, rf: rp - 1.25 * m }
}
export const centreDistance = (z1: number, z2: number, m = MODULE) => (m * (z1 + z2)) / 2

const inv = (a: number) => Math.tan(a) - a

/** Involute outline of a gear, a tooth pointing along +X; teeth a little thin, so a pair turns freely. */
export function gearRing(z: number, m = MODULE, thin = 0.12): Ring {
  const g = gear(z, m)
  const half = Math.PI / (2 * z) - thin / (2 * g.rp)
  const at = (r: number) => half + inv(rad(PRESSURE)) - inv(Math.acos(Math.min(1, g.rb / r)))
  const start = Math.max(g.rb, g.rf)
  const out: Ring = []
  for (let i = 0; i < z; i++) {
    const c = (2 * Math.PI * i) / z
    const put = (r: number, a: number) => out.push([r * Math.cos(c + a), r * Math.sin(c + a)])
    if (g.rf < g.rb) put(g.rf, -at(start))
    for (let k = 0; k <= 6; k++) put(start + ((g.ra - start) * k) / 6, -at(start + ((g.ra - start) * k) / 6))
    for (let k = 6; k >= 0; k--) put(start + ((g.ra - start) * k) / 6, at(start + ((g.ra - start) * k) / 6))
    if (g.rf < g.rb) put(g.rf, at(start))
  }
  return out
}

/** How many teeth share the work on average, at this centre distance. Below 1 one tooth lets go before the next takes over. */
export function contactRatio(z1: number, z2: number, distance: number, m = MODULE) {
  const [a, b] = [gear(z1, m), gear(z2, m)]
  const cos = (a.rb + b.rb) / distance
  if (cos >= 1) return 0
  const length = Math.sqrt(a.ra ** 2 - a.rb ** 2) + Math.sqrt(b.ra ** 2 - b.rb ** 2) - distance * Math.sqrt(1 - cos * cos)
  return length / (Math.PI * m * Math.cos(rad(PRESSURE)))
}

/** What a wrong centre distance does: the teeth's own play takes up a third of a millimetre. */
export const spacing = (z1: number, z2: number, off: number): "near" | "ok" | "far" =>
  off < -0.33 ? "near" : contactRatio(z1, z2, centreDistance(z1, z2) + off) < 1 ? "far" : "ok"

/** How far a rack moves for one turn of its pinion. */
export const rackTravel = (z: number, m = MODULE) => Math.PI * m * z
/** Rack teeth over [x0, x1], pitch line at y = 0, teeth pointing up, a gap centred on x = 0. */
export function rackRing(x0: number, x1: number, depth: number, m = MODULE, thin = 0.12): Ring {
  const p = Math.PI * m
  const tan = Math.tan(rad(PRESSURE))
  const out: Ring = [[x0, -depth], [x1, -depth], [x1, -1.25 * m]]
  for (let k = Math.floor((x1 - p / 2) / p); k >= Math.ceil((x0 - p / 2) / p); k--) {
    const c = p / 2 + k * p
    const at = (y: number) => p / 4 - thin / 2 - y * tan
    if (c + at(-1.25 * m) > x1 || c - at(-1.25 * m) < x0) continue
    out.push([c + at(-1.25 * m), -1.25 * m], [c + at(m), m], [c - at(m), m], [c - at(-1.25 * m), -1.25 * m])
  }
  out.push([x0, -1.25 * m])
  return out
}

// ---------------------------------------------------------------- counting

/** Degrees of freedom of a flat linkage: 3 for each bar but the fixed one, less 2 for each pin. */
export const freedom = (bars: number, pins: number) => 3 * (bars - 1) - 2 * pins
