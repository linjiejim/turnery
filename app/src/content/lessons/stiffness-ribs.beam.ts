/**
 * Simple beam theory for a moulded panel: a plate of width b and wall t, with n ribs under it (root
 * thickness r, height h, draft d degrees a side), simply supported over a span L with a load F at mid-span.
 *
 *   I (along the span) = plate + ribs about their common neutral axis (parallel axis theorem)
 *   deflection δ = F·L³ / (48·E·I)          (Roark, simply supported beam, centre load)
 *   mass = ρ · volume
 *
 * A rib with draft is a trapezoid: r at the root, r − 2·h·tan d at the tip; where the two faces meet
 * before the full height, it is a triangle that stops there. Ribs running across the span add no
 * bending stiffness along it (they are not continuous in the direction of bending); they only add mass.
 * Plate bending across its width, shear deflection and local effects at the load are ignored: an
 * idealisation that is good for comparing designs, not for signing one off.
 */
export type Rib = { n: number; h: number; r: number; across: boolean; /** Draft on each face of a rib, degrees. */ d: number }
export type Panel = { t: number } & Rib

/** ABS, typical values; grades differ (E roughly 2.0–2.6 GPa). */
export const MAT = { E: 2300, rho: 1.05e-3 }
/** Span, overall length, width (mm) and the load (N). */
export const GEO = { L: 150, len: 160, b: 80, F: 10 }
/** Ribs stop short of the supports by this much at each end, mm. */
export const RIB_END = 6

/**
 * A rib's cross-section with draft: the height it actually reaches (`he`, less than h where the faces meet
 * first), its tip thickness (`tip`, negative when they meet: how far short), area, centroid from the root
 * and its own second moment of area.
 */
export function ribSection(p: Pick<Panel, "h" | "r" | "d">) {
  const tan = Math.tan((p.d * Math.PI) / 180)
  const meet = tan > 0 ? p.r / (2 * tan) : Infinity
  const he = Math.max(0, Math.min(p.h, meet))
  const c = Math.max(0, p.r - 2 * he * tan)
  const A = (he * (p.r + c)) / 2
  const yc = A > 0 ? (he * (p.r + 2 * c)) / (3 * (p.r + c)) : 0
  const Ic = A > 0 ? (he ** 3 * (p.r ** 2 + 4 * p.r * c + c ** 2)) / (36 * (p.r + c)) : 0
  return { he, tip: p.r - 2 * p.h * tan, A, yc, Ic }
}

export function inertia(p: Panel) {
  const { b } = GEO
  const Ap = b * p.t
  const Ip = (b * p.t ** 3) / 12
  if (p.across || p.n === 0 || p.h <= 0) return { I: Ip, ybar: p.t / 2 }
  const rib = ribSection(p)
  const Ar = p.n * rib.A
  // Distances from the top (load) face, downwards.
  const yp = p.t / 2
  const yr = p.t + rib.yc
  const ybar = (Ap * yp + Ar * yr) / (Ap + Ar)
  const I = Ip + Ap * (yp - ybar) ** 2 + p.n * rib.Ic + Ar * (yr - ybar) ** 2
  return { I, ybar }
}

export const deflection = (p: Panel) => (GEO.F * GEO.L ** 3) / (48 * MAT.E * inertia(p).I)

export function mass(p: Panel) {
  const plate = GEO.len * GEO.b * p.t
  const ribLen = p.across ? GEO.b : GEO.L - 2 * RIB_END
  const ribs = p.n * ribSection(p).A * ribLen
  return MAT.rho * (plate + ribs)
}

/** Deflection at x (mm from mid-span), positive down; the overhangs beyond the supports tip up along the end slope. */
export function deflectionAt(p: Panel, x: number) {
  const { L, F } = GEO
  const EI = MAT.E * inertia(p).I
  const a = Math.abs(x)
  if (a <= L / 2) {
    const u = L / 2 - a
    return (F * u * (3 * L * L - 4 * u * u)) / (48 * EI)
  }
  return (-(F * L * L) / (16 * EI)) * (a - L / 2)
}

/** Wall thickness a plain plate needs for a given deflection. */
export function thicknessFor(delta: number) {
  const I = (GEO.F * GEO.L ** 3) / (48 * MAT.E * delta)
  return Math.cbrt((12 * I) / GEO.b)
}

/** Largest circle that fits where a rib meets the wall (no root fillet): touches the face and both inner corners. */
export const junctionDiameter = (t: number, r: number) => (t * t + (r * r) / 4) / t

/** Moulding rules of thumb (see the lesson note for sources): rib 40–60 % of the wall, no taller than 3 walls, at least 2 walls apart. */
export const RULE = { ribMax: 0.6, ribMin: 0.4, height: 3, spacing: 2 }

/** The clear space between neighbouring ribs at their roots, mm (Infinity with fewer than two). */
export function ribGap(p: Pick<Panel, "n" | "r">) {
  return p.n > 1 ? (GEO.b - 8) / (p.n - 1) - p.r : Infinity
}

export function ribChecks(p: Panel) {
  const has = p.n > 0 && p.h > 0
  const thick = has && p.r > RULE.ribMax * p.t + 1e-9
  const thin = has && p.r < RULE.ribMin * p.t - 1e-9
  const tall = has && p.h > RULE.height * p.t + 1e-9
  const crowded = has && !p.across && ribGap(p) < RULE.spacing * p.t - 1e-9
  // The draft closes the rib before its full height: it can't be built that tall.
  const pointed = has && ribSection(p).tip <= 0
  return { thick, thin, tall, crowded, pointed, ok: !thick && !thin && !tall && !crowded && !pointed }
}

/** Rib centre positions across the width (y, mm), evenly spread, 4 mm in from the edges. */
export function ribYs(n: number) {
  if (n <= 0) return []
  if (n === 1) return [0]
  const span = GEO.b - 8
  return Array.from({ length: n }, (_, i) => -span / 2 + (span * i) / (n - 1))
}

/** Rib positions along the span for ribs that run across (x, mm). */
export function ribXs(n: number) {
  if (n <= 0) return []
  const span = GEO.L - 2 * RIB_END
  return Array.from({ length: n }, (_, i) => -span / 2 + (span * (i + 0.5)) / n)
}
