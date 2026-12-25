/**
 * 4.1.3 · 4.1.4 「打印：壁厚、细节和配合间隙」: what an FDM printer's line does to walls, pins and gaps. Real
 * millimetres; the scene draws them enlarged.
 */

/** One perimeter from a 0.4 nozzle, as PrusaSlicer lays it (Prusa: 1 line ≈ 0.45, 2 ≈ 0.9, 3 ≈ 1.35, 4 ≈ 1.8 mm). */
export const LINE = 0.45

/** Whole lines that fit in a wall, and the slit left over in its middle. */
export function wallLines(t: number) {
  const n = Math.floor(t / LINE + 1e-6)
  return { n, slit: n ? Math.max(0, t - n * LINE) : t }
}
/** Middle of each line across the wall, laid from both outsides in. */
export function linePositions(t: number) {
  const { n } = wallLines(t)
  const out: number[] = []
  for (let i = 0; i < Math.floor(n / 2); i++) out.push(-t / 2 + LINE * (i + 0.5), t / 2 - LINE * (i + 0.5))
  if (n % 2) out.push(0)
  return out.sort((a, b) => a - b)
}

/** Bending strength of a round pin against a 5 mm one: it goes with the cube of the diameter. */
export const pinStrength = (d: number) => (d / 5) ** 3
/** Below this a pin is walls only, with no infill (Hubs, FDM design guide). */
export const PIN_SOLID = 5

/** How much smaller a small hole comes out: an example; it depends on the printer, the material and the size. */
export const SHRINK = 0.2
export const printed = (drawn: number) => Math.round((drawn - SHRINK) * 100) / 100
export const SCREW = 3

/** How a gap per side behaves on a tuned FDM printer: Prusa starts moving parts at 0.3 and gives 0.2 as its accuracy. */
export type Fit = "stuck" | "tight" | "free" | "loose"
export const fitOf = (gap: number): Fit => (gap < 0.15 ? "stuck" : gap < 0.3 ? "tight" : gap <= 0.5 ? "free" : "loose")
export const MOVES = 0.3

/** The first layer is squashed and spreads this far on each side: an example. */
export const FOOT = 0.2

/** The test piece: a gap per side for each peg. */
export const COUPON = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]
/** The smallest gap that comes loose on a printer that eats this much of it. */
export const smallestFree = (eats: number) => COUPON.find((g) => g > eats + 1e-9) ?? null
