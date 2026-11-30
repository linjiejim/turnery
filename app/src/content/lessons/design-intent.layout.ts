/**
 * 1.1.5 「设计意图入门」: where the cover plate and its two holes end up under
 * each dimensioning scheme. Pure numbers (no three.js), so the rules the
 * lesson teaches are unit-tested on their own.
 *
 * The plate lies along X, `length` long; both holes sit on its center line.
 * - "ends": each hole is dimensioned from its nearest end (left, right).
 * - "left": the left hole from the left end, the right hole from the left hole (pitch).
 * - "sym": the two holes are symmetric about the plate's center, `pitch` apart.
 * The first two anchor the left end at X0, the third the center at 0, so all
 * three start out as the same 80 mm plate with holes at ±20.
 */
export type Scheme = "ends" | "left" | "sym"
export type DimId = "length" | "left" | "right" | "pitch"

export const L0 = 80
export const WIDTH = 40
export const THICK = 5
export const EDGE0 = 20
export const PITCH0 = 40
export const X0 = -L0 / 2
/** Clearance holes for M5 and M6, medium series (GB/T 5277 / ISO 273). */
export const HOLE = { 5: 5.5, 6: 6.6 } as const
export type Bolt = keyof typeof HOLE

/** The dimensions each scheme writes down, in the order they're shown. */
export const DIMS: Record<Scheme, DimId[]> = {
  ends: ["length", "left", "right"],
  left: ["length", "left", "pitch"],
  sym: ["length", "pitch"],
}

export type Dims = { scheme: Scheme; length: number; left: number; right: number; pitch: number }

export const DEFAULT_DIMS = { left: EDGE0, right: EDGE0, pitch: PITCH0 }

/** Plate ends and hole centers along X, in sketch coordinates. */
export function layout(d: Dims) {
  const x0 = d.scheme === "sym" ? -d.length / 2 : X0
  const x1 = x0 + d.length
  const h1 = d.scheme === "sym" ? -d.pitch / 2 : x0 + d.left
  const h2 = d.scheme === "ends" ? x1 - d.right : d.scheme === "left" ? h1 + d.pitch : d.pitch / 2
  return { x0, x1, h1, h2 }
}

export type Measure = ReturnType<typeof measure>

/**
 * What the learner reads off the part: the hole pitch, how far the plate
 * reaches past the holes' midpoint on each side, and what's broken.
 * With a base (`basePitch`), the plate is bolted on: the bolts sit at
 * ±basePitch/2 around the holes' midpoint, and each must pass through its hole.
 */
export function measure(d: Dims & { dia1: number; dia2: number; basePitch?: number; bolt?: Bolt }) {
  const { x0, x1, h1, h2 } = layout(d)
  const r1 = d.dia1 / 2
  const r2 = d.dia2 / 2
  const pitch = h2 - h1
  const mid = (h1 + h2) / 2
  const overL = mid - x0
  const overR = x1 - mid
  /** A hole that cuts through an end of the plate. */
  const breakout = h1 - x0 < r1 || x1 - h2 < r2
  /** The two holes touch, overlap or have swapped sides. */
  const clash = pitch < r1 + r2
  const centered = Math.abs(overL - overR) < 0.01
  let boltFit: [boolean, boolean] = [true, true]
  if (d.basePitch != null) {
    const rb = (d.bolt ?? 5) / 2
    const fit = (h: number, b: number, r: number) => Math.abs(h - mid - b) + rb <= r + 1e-6
    boltFit = [fit(h1, -d.basePitch / 2, r1), fit(h2, d.basePitch / 2, r2)]
  }
  const fits = !breakout && !clash && boltFit[0] && boltFit[1] && centered
  return { x0, x1, h1, h2, mid, pitch, overL, overR, breakout, clash, centered, boltFit, fits }
}

/** 60, 62.5: whole numbers without a decimal point, halves with one. */
export const fmt = (n: number) => (Math.abs(n - Math.round(n)) < 1e-6 ? `${Math.round(n)}` : n.toFixed(1))
