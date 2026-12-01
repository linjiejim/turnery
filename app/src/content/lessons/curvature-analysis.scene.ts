import * as THREE from "three"
import { edgeLine, label, line, tag } from "@/three/build"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import { boundary, clampedKnots, curvature, curvePoint, derivs, diverging, lineMaterial, surfaceMaterial, tessellate, trackResolution, type Surf } from "./surface-from-curves.patch"

/**
 * 5.3.2 「曲率分析（高斯曲率、平均曲率）与拔模分析」. Four sample surfaces
 * (dome, saddle, cylinder, cone): their principal sections at a probed point, then colour-mapped by
 * Gaussian and mean curvature; a 0.3 mm dent hidden on a gently domed panel; developable surfaces
 * unrolled flat (and a sphere that can't be); and a draft analysis on a styled body with a movable
 * parting line.
 *
 * Curvature comes from finite differences of each surface's parametric
 * form (surface-from-curves.patch.ts), so the colours are what the surface
 * really does. Sign: convex (bending away from the outward normal) is positive.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch (what the learner did themselves stays), and the `show*` / `*To` methods act it out; a tween
 * from an earlier step (an older `gen`) never writes into this one. Turned too far, things fail in the
 * scene: a normal pointing in reads a convex surface as concave, a colour range too wide washes the dent
 * out, a sphere can't be flattened without stretching, and a parting line off the widest line leaves an undercut.
 */
export type Shape = "dome" | "saddle" | "cylinder" | "cone"
export type MapKind = "shaded" | "gauss" | "mean"
export type DevShape = "cylinder" | "cone" | "sphere"

export type Probe = { k1: number; k2: number; K: number; H: number }

/** The steps, in order. */
export const STEP = { principal: 0, gauss: 1, mean: 2, dent: 3, dev: 4, draft: 5 } as const

export type CurvState = {
  step: number
  shape: Shape
  map: MapKind
  /** Mean curvature read against the inward normal: its sign (and the principal curvatures') flips. */
  flip: boolean
  probe: Probe | null
  /** The learner clicked a point themselves. */
  probed: boolean
  /** Surfaces the learner switched to themselves (and those they saw in mean curvature). */
  seenShapes: Shape[]
  seenMean: Shape[]
  /** The hidden dent, mm, on the panel. */
  dent: { x: number; y: number }
  /** The panel's colour range: full colour at mean curvature ±1/range and Gaussian ±1/range² (range in mm). */
  range: number
  guesses: { x: number; y: number; hit: boolean }[]
  /** The learner clicked the dent. */
  found: boolean
  /** The demo marked the dent (not the learner's find). */
  revealed: boolean
  dev: DevShape
  unroll: number
  unrolledCyl: boolean
  unrolledCone: boolean
  triedSphere: boolean
  /** Draft step. */
  parting: number
  minDraft: number
  /** Draft added to the styling either side of the widest line, degrees. */
  taper: number
  undercut: number
  lowDraft: number
  /** The learner's own sliders left red or orange, and then cleared it all. */
  draftMessy: boolean
  cleanedDraft: boolean
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

// ------------------------------------------------------------------ sample shapes

export function shapeSurf(shape: Shape): Surf {
  const X = (u: number) => -45 + 90 * u
  const Y = (v: number) => -45 + 90 * v
  switch (shape) {
    case "dome": {
      const R = 80
      const base = Math.sqrt(R * R - 2 * 45 * 45)
      return (u, v) => {
        const x = X(u)
        const y = Y(v)
        return V(x, y, Math.sqrt(R * R - x * x - y * y) - base + 4)
      }
    }
    case "saddle":
      return (u, v) => {
        const x = X(u)
        const y = Y(v)
        return V(x, y, 18 + (x * x - y * y) / 140)
      }
    case "cylinder": {
      const R = 60
      const base = Math.sqrt(R * R - 45 * 45)
      return (u, v) => {
        const x = X(u)
        return V(x, Y(v), Math.sqrt(R * R - x * x) - base + 4)
      }
    }
    case "cone":
      // Axis along Y, radius growing from 38 to 70 mm; 100° of the circumference.
      return (u, v) => {
        const y = Y(v)
        const r = 38 + (32 * v)
        const a = THREE.MathUtils.degToRad(-50 + 100 * u)
        return V(r * Math.sin(a), y, r * Math.cos(a) - r * Math.cos(THREE.MathUtils.degToRad(50)) + 4)
      }
  }
}

/** Colour scales of the four sample surfaces: curvature that maps to full colour. */
const K_FULL = 1.5e-4
const H_FULL = 1 / 80
/** Where the four sample surfaces sit, and the key direction they're seen from. */
const SHAPES_BOX = new THREE.Box3(V(-45, -45, 0), V(45, 45, 34))
const SHAPES_DIR = V(150, -195, 150)

// ------------------------------------------------------------------ the dented panel

const PANEL = { hx: 80, hy: 55, R: 600, dent: 0.3, sigma: 6 }

export function panelSurf(dent: { x: number; y: number }, depth = PANEL.dent): Surf {
  return (u, v) => {
    const x = -PANEL.hx + 2 * PANEL.hx * u
    const y = -PANEL.hy + 2 * PANEL.hy * v
    const r2 = (x - dent.x) ** 2 + (y - dent.y) ** 2
    return V(x, y, 14 - (x * x + y * y) / (2 * PANEL.R) - depth * Math.exp(-r2 / (2 * PANEL.sigma ** 2)))
  }
}

const randomDent = () => ({ x: Math.round((Math.random() * 2 - 1) * 55), y: Math.round((Math.random() * 2 - 1) * 32) })

/** The colour ranges offered (R in mm: full colour at ±1/R), and the one that suits this panel. */
export const RANGES = [2000, 250, 60, 10] as const
export const RANGE = 250

/** The panel's own curvature, and the dent's centre: what a colour range has to tell apart. */
const PANEL_K = (() => {
  const plain = curvature(derivs(panelSurf({ x: 0, y: 0 }, 0), 0.5, 0.5))
  const dented = curvature(derivs(panelSurf({ x: 0, y: 0 }), 0.5, 0.5))
  return { H: plain.H, K: plain.K, dH: Math.abs(dented.H - plain.H), dK: Math.abs(dented.K - plain.K) }
})()

/** Full colour on the panel for this map and range. */
const fullOf = (map: "gauss" | "mean", range: number) => (map === "gauss" ? 1 / (range * range) : 1 / range)

/**
 * The colour range too wide for the dent: its change of curvature is under 30% of the way to full colour,
 * so it looks much like the panel round it.
 */
export function washedOut(s: Pick<CurvState, "map" | "range">) {
  if (s.map === "shaded") return false
  return (s.map === "gauss" ? PANEL_K.dK : PANEL_K.dH) / fullOf(s.map, s.range) < 0.3
}

/** The colour range too narrow: the panel's own curvature already reaches the end of the scale. */
export function saturated(s: Pick<CurvState, "map" | "range">) {
  if (s.map === "shaded") return false
  return Math.abs(s.map === "gauss" ? PANEL_K.K : PANEL_K.H) / fullOf(s.map, s.range) >= 1
}

// ------------------------------------------------------------------ developable or not

const CYL = { R: 40, angle: THREE.MathUtils.degToRad(150), len: 90 }
const CONE = { s0: 50, s1: 120, phi: THREE.MathUtils.degToRad(50), beta0: THREE.MathUtils.degToRad(25) }
const CAP = { R: 60, rho: 42 }

/** The shape bent part of the way from its curved state (k = 0) to flat (k = 1). Isometric for the cylinder and cone. */
export function devSurf(dev: DevShape, k: number): Surf {
  if (dev === "cylinder") {
    const L = CYL.R * CYL.angle
    const kappa = (1 - k) / CYL.R
    return (u, v) => {
      const s = (u - 0.5) * L
      const y = (v - 0.5) * CYL.len
      if (kappa < 1e-6) return V(s, y, 4)
      const rho = 1 / kappa
      return V(rho * Math.sin(s / rho), y, rho * Math.cos(s / rho) - rho + CYL.R * (1 - Math.cos(CYL.angle / 2)) * (1 - k) + 4)
    }
  }
  if (dev === "cone") {
    const beta = CONE.beta0 + (Math.PI / 2 - CONE.beta0) * k
    const mid = (CONE.s0 + CONE.s1) / 2
    return (u, v) => {
      const sig = CONE.s0 + (CONE.s1 - CONE.s0) * v
      const th = ((u - 0.5) * CONE.phi) / Math.sin(beta)
      const r = sig * Math.sin(beta)
      return V(r * Math.sin(th), -r * Math.cos(th) + mid * Math.sin(beta), (CONE.s1 - sig) * Math.cos(beta) + 2)
    }
  }
  // A spherical cap pressed flat, keeping distances from its centre (they can't all be kept).
  return (u, v) => {
    const rho = CAP.rho * u
    const phi = 2 * Math.PI * v
    const a = rho / CAP.R
    const sphere = V(CAP.R * Math.sin(a) * Math.cos(phi), CAP.R * Math.sin(a) * Math.sin(phi), CAP.R * Math.cos(a) - CAP.R * Math.cos(CAP.rho / CAP.R) + 2)
    const flat = V(rho * Math.cos(phi), rho * Math.sin(phi), 2)
    return sphere.lerp(flat, k)
  }
}

/** Stretch the cap's rim needs to lie flat: the flat circle is longer than the circle on the sphere. */
export const capStretch = (rho: number) => (rho < 1e-6 ? 0 : rho / (CAP.R * Math.sin(rho / CAP.R)) - 1)
export const CAP_MAX_STRETCH = capStretch(CAP.rho)
/** The cap pressed (nearly) all the way flat: it can't be, without stretching its rim. */
export const capFails = (s: Pick<CurvState, "dev" | "unroll">) => s.dev === "sphere" && s.unroll >= 0.95
const DEV_BOX = new THREE.Box3(V(-60, -50, 0), V(60, 50, 40))
const DEV_DIR = V(150, -210, 150)

// ------------------------------------------------------------------ the styled body for draft

/**
 * A styled body (a mouse or a remote): plan a rounded superellipse, side profile a cubic B-spline in
 * (scale, z) with a near-vertical band around z = 8 (its widest line) and a domed top. `taper` adds
 * draft to the styling: the sides lean in by that angle above and below z = 8, which leaves a crease there.
 */
export const BODY = { a: 60, b: 38, n: 2.6, zw: 8, top: 29 }
const PROFILE = [
  [0.93, 0],
  [0.975, 2.5],
  [1, 5],
  [1, 7],
  [1, 9],
  [1, 11],
  [0.97, 17],
  [0.8, 24],
  [0.45, 29],
  [0, 29],
].map(([s, z]) => new THREE.Vector3(s, z, 0))
const PROFILE_U = clampedKnots(PROFILE.length, 3)
/** The draft the demo adds to the sides, degrees. */
export const TAPER = 1.5
const DRAFT_BOX = new THREE.Box3(V(-84, -40, -8), V(62, 40, 34))
const DRAFT_DIR = V(150, -150, 70)

const sp = (c: number, e: number) => Math.sign(c) * Math.abs(c) ** e

/** u around the plan, v up the side profile from the bottom (v = 0) to the top centre (v = 1). */
export function bodySurf(taper: number): Surf {
  const k = Math.tan(THREE.MathUtils.degToRad(taper))
  return (u, v) => {
    const th = 2 * Math.PI * u
    const q = curvePoint(PROFILE, 3, PROFILE_U, v)
    const px = BODY.a * sp(Math.cos(th), 2 / BODY.n)
    const py = BODY.b * sp(Math.sin(th), 2 / BODY.n)
    const r = Math.hypot(px, py) || 1
    const sigma = q.x * (1 - (k * Math.abs(q.y - BODY.zw)) / r)
    return V(px * sigma, py * sigma, q.y)
  }
}

/** The v at which the body reaches height z (the profile's z rises monotonically with v). */
function vAt(S: Surf, z: number) {
  let lo = 0
  let hi = 1
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2
    if (S(0, mid).z < z) lo = mid
    else hi = mid
  }
  return lo
}

/** The parting line: where the body crosses height z. */
function partingLoop(z: number, taper: number) {
  const S = bodySurf(taper)
  const v = vAt(S, z)
  return Array.from({ length: 121 }, (_, i) => S(i / 120, v).add(V(0, 0, 0.05)))
}

type DraftClass = "ok" | "low" | "under"

/** Draft of a point: faces above the parting line release upward with the cavity, those below downward with the core. */
export function draftClass(n: THREE.Vector3, z: number, parting: number, min: number): DraftClass {
  const along = z >= parting ? n.z : -n.z
  const d = THREE.MathUtils.radToDeg(Math.asin(Math.max(-1, Math.min(1, along))))
  if (d >= min) return "ok"
  if (d > -min) return "low"
  return "under"
}

/** Share of the side area that is undercut or short of draft, %. */
export function draftStats(parting: number, min: number, taper: number) {
  const S = bodySurf(taper)
  let total = 0
  let under = 0
  let low = 0
  for (let i = 0; i < 96; i++)
    for (let j = 0; j < 40; j++) {
      const u = (i + 0.5) / 96
      const v = (j + 0.5) / 40
      const d = derivs(S, u, v)
      const n = d.su.clone().cross(d.sv)
      const a = n.length()
      n.normalize()
      // Normals point outward when su × sv does; flip if needed.
      if (n.dot(V(d.p.x, d.p.y, d.p.z - BODY.zw)) < 0) n.negate()
      total += a
      const c = draftClass(n, d.p.z, parting, min)
      if (c === "under") under += a
      if (c === "low") low += a
    }
  return { undercut: (100 * under) / total, lowDraft: (100 * low) / total }
}

/** No undercut left, and (almost) nothing short of draft. */
export const hasUndercut = (s: Pick<CurvState, "undercut">) => s.undercut >= 0.05
export const hasLowDraft = (s: Pick<CurvState, "lowDraft">) => s.lowDraft >= 0.2

const initial = (dent = randomDent()): CurvState => ({
  step: 0,
  shape: "cylinder",
  map: "shaded",
  flip: false,
  probe: null,
  probed: false,
  seenShapes: [],
  seenMean: [],
  dent,
  range: RANGE,
  guesses: [],
  found: false,
  revealed: false,
  dev: "cylinder",
  unroll: 0,
  unrolledCyl: false,
  unrolledCone: false,
  triedSphere: false,
  parting: 0,
  minDraft: 1,
  taper: 0,
  ...draftStats(0, 1, 0),
  draftMessy: false,
  cleanedDraft: false,
})

// ------------------------------------------------------------------ scene

export class CurvatureAnalysisScene extends LessonScene<CurvState> {
  private body = new THREE.Group()
  private marks = new THREE.Group()
  private mapMat = surfaceMaterial(true)
  private plainMat = surfaceMaterial()
  private partingMat: ReturnType<typeof lineMaterial>
  private mesh: THREE.Mesh | null = null
  private down: { x: number; y: number } | null = null
  /** The probed point on the sample surface, or none. */
  private probeUV: [number, number] | null = null
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: CurvState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    this.partingMat = lineMaterial(v, 3)
    this.own(trackResolution(v, [this.partingMat]))
    this.root.add(this.body, this.marks)

    const el = v.renderer.domElement
    const onDown = (e: PointerEvent) => (this.down = { x: e.clientX, y: e.clientY })
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
      this.onClick(e)
    }
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    this.own(() => {
      el.removeEventListener("pointerdown", onDown)
      el.removeEventListener("pointerup", onUp)
    })
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of ["unroll", "parting", "taper"]) this.v.tweens.cancel(tag)
    const s = this.state
    const next: CurvState = {
      ...initial(s.dent),
      step,
      // What the learner did themselves stays done.
      probed: s.probed,
      seenShapes: s.seenShapes,
      seenMean: s.seenMean,
      guesses: s.found ? s.guesses : [],
      found: s.found,
      unrolledCyl: s.unrolledCyl,
      unrolledCone: s.unrolledCone,
      triedSphere: s.triedSphere,
      cleanedDraft: s.cleanedDraft,
    }
    if (step === STEP.gauss) Object.assign(next, { shape: "dome", map: "gauss" })
    if (step === STEP.mean) Object.assign(next, { shape: "dome", map: "mean" })
    this.probeUV = null
    this.set(next)
    const v = this.v
    if (step <= STEP.mean) v.fit(SHAPES_BOX, { dir: SHAPES_DIR, padding: 1.05 })
    else if (step === STEP.dent) v.fit(new THREE.Box3(V(-PANEL.hx, -PANEL.hy, 0), V(PANEL.hx, PANEL.hy, 14)), { dir: V(0.12, -0.55, 1), padding: 1.02 })
    else if (step === STEP.dev) v.fit(DEV_BOX, { dir: DEV_DIR, padding: 1 })
    else v.fit(DRAFT_BOX, { dir: DRAFT_DIR, padding: 0.95 })
  }

  // ------------------------------------------------------------ played (the step's demo; not counted as the learner's own)

  /** Show another sample surface. */
  showShape(shape: Shape) {
    this.probeUV = null
    this.set({ shape, probe: null })
  }

  /** Probe a point (u, v) of the sample surface: its two principal sections. */
  probeAt(u: number, v: number) {
    this.probeUV = [u, v]
    this.set({ probe: this.probeOf(this.state.shape, this.state.flip) })
  }

  /** Show the surface and probe its middle. */
  showProbe(shape: Shape) {
    this.showShape(shape)
    this.probeAt(0.5, 0.5)
  }

  /** Read the mean curvature against the inward normal (or back to the outward one). */
  showFlip(flip: boolean) {
    this.set({ flip, probe: this.probeOf(this.state.shape, flip) })
  }

  showMap(map: MapKind) {
    this.set({ map })
  }

  /** Mark where the dent is. */
  reveal() {
    this.set({ revealed: true })
  }

  /** Bend the surface `dev` flat from where it is. */
  unrollTo(dev: DevShape, ms = 1300) {
    if (dev !== this.state.dev) this.set({ dev, unroll: 0 })
    this.tweenUnroll(ms, false)
  }

  /** Move the parting line to height `z`. */
  partingTo(z: number, ms = 900) {
    const g = this.gen
    const from = this.state.parting
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyParting(Math.round((from + (z - from) * k) * 2) / 2), { tag: "parting" })
  }

  /** Lean the sides in by `deg` above and below the widest line. */
  taperTo(deg: number, ms = 900) {
    const g = this.gen
    const from = this.state.taper
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyTaper(Math.round((from + (deg - from) * k) * 4) / 4), { tag: "taper" })
  }

  // ------------------------------------------------------------ actions (the learner's)

  setShape(shape: Shape) {
    const s = this.state
    this.probeUV = null
    this.set({
      shape,
      probe: null,
      seenShapes: s.seenShapes.includes(shape) ? s.seenShapes : [...s.seenShapes, shape],
      seenMean: s.map === "mean" && !s.seenMean.includes(shape) ? [...s.seenMean, shape] : s.seenMean,
    })
  }

  setMap(map: MapKind) {
    const s = this.state
    this.set({ map, seenMean: map === "mean" && s.step <= STEP.mean && !s.seenMean.includes(s.shape) ? [...s.seenMean, s.shape] : s.seenMean })
  }

  setFlip(flip: boolean) {
    this.showFlip(flip)
  }

  setRange(range: number) {
    this.set({ range })
  }

  newPanel() {
    this.set({ dent: randomDent(), guesses: [], found: false, revealed: false, map: "shaded" })
  }

  setDev(dev: DevShape) {
    this.v.tweens.cancel("unroll")
    this.set({ dev, unroll: 0 })
  }

  /** The learner's flattening: a demo still bending it stops. */
  setUnroll(unroll: number) {
    this.v.tweens.cancel("unroll")
    this.applyUnroll(unroll, true)
  }

  /** The learner's 「播放摊平」 (or a prediction revealed): counts as their own. */
  playUnroll(dev?: DevShape) {
    if (dev && dev !== this.state.dev) this.setDev(dev)
    this.tweenUnroll(1300, true)
  }

  /** The learner's parting line: a demo still moving it stops. */
  setParting(parting: number) {
    this.v.tweens.cancel("parting")
    this.applyParting(parting)
    this.judgeDraft()
  }

  /** The learner's side slope: a demo still turning it stops. */
  setTaper(taper: number) {
    this.v.tweens.cancel("taper")
    this.applyTaper(taper)
    this.judgeDraft()
  }

  /** After the learner's own change: red or orange left, or all cleared after some was. */
  private judgeDraft() {
    const s = this.state
    const messy = hasUndercut(s) || hasLowDraft(s)
    if (messy && !s.draftMessy) this.set({ draftMessy: true })
    else if (!messy && s.draftMessy && !s.cleanedDraft) this.set({ cleanedDraft: true })
  }

  private tweenUnroll(ms: number, mine: boolean) {
    const g = this.gen
    const from = this.state.unroll >= 1 ? 0 : this.state.unroll
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyUnroll(Math.round((from + (1 - from) * k) * 100) / 100, mine), { tag: "unroll" })
  }

  private applyUnroll(unroll: number, mine: boolean) {
    const s = this.state
    this.set({
      unroll,
      unrolledCyl: s.unrolledCyl || (mine && s.dev === "cylinder" && unroll >= 1),
      unrolledCone: s.unrolledCone || (mine && s.dev === "cone" && unroll >= 1),
      triedSphere: s.triedSphere || (mine && s.dev === "sphere" && unroll >= 0.9),
    })
  }

  private applyParting(parting: number) {
    this.set({ parting, ...draftStats(parting, this.state.minDraft, this.state.taper) })
  }

  private applyTaper(taper: number) {
    this.set({ taper, ...draftStats(this.state.parting, this.state.minDraft, taper) })
  }

  private probeOf(shape: Shape, flip: boolean): Probe | null {
    if (!this.probeUV) return null
    const c = curvature(derivs(shapeSurf(shape), this.probeUV[0], this.probeUV[1]))
    // Against the inward normal both principal curvatures change sign (and swap order); their product doesn't.
    return flip ? { k1: -c.k2, k2: -c.k1, K: c.K, H: -c.H } : { k1: c.k1, k2: c.k2, K: c.K, H: c.H }
  }

  private onClick(e: PointerEvent) {
    const s = this.state
    if (!this.mesh || s.step > STEP.dent) return
    const hit = this.v.pick(e, [this.mesh], false)
    if (!hit || !hit.uv) return
    if (s.step === STEP.dent) {
      if (s.found) return
      const p = hit.point
      const ok = Math.hypot(p.x - s.dent.x, p.y - s.dent.y) <= 11
      this.set({ guesses: [...s.guesses, { x: p.x, y: p.y, hit: ok }], found: ok })
      return
    }
    this.probeUV = [hit.uv.x, hit.uv.y]
    this.set({ probe: this.probeOf(s.shape, s.flip), probed: true })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const tk = this.v.tokens
    this.clear(this.body)
    this.clear(this.marks)
    this.mesh = null
    this.plainMat.color.copy(tk.model)
    this.partingMat.color.copy(tk.defined)
    if (s.step <= STEP.mean) this.renderShape()
    else if (s.step === STEP.dent) this.renderPanel()
    else if (s.step === STEP.dev) this.renderDev()
    else this.renderDraft()
    this.v.invalidate()
  }

  /** Colour by curvature; `flip` reads the mean curvature against the inward normal. */
  private colourBy(S: Surf, map: "gauss" | "mean", kFull: number, hFull: number, flip = false) {
    const tk = this.v.tokens
    return (u: number, v: number, _p: THREE.Vector3, out: THREE.Color) => {
      const c = curvature(derivs(S, u, v))
      diverging(map === "gauss" ? c.K / kFull : ((flip ? -1 : 1) * c.H) / hFull, tk, out)
    }
  }

  private renderShape() {
    const s = this.state
    const kit = this.v.kit
    const S = shapeSurf(s.shape)
    const colour = s.map === "shaded" ? undefined : this.colourBy(S, s.map, K_FULL, H_FULL, s.flip)
    const { geo } = tessellate(S, 40, 40, { colour })
    const mesh = new THREE.Mesh(geo, colour ? this.mapMat : this.plainMat)
    this.mesh = mesh
    this.body.add(mesh, edgeLine(boundary(S), kit))
    const above = S(0.5, 1).add(V(0, 0, 14))
    if (s.map === "gauss" && (s.shape === "cylinder" || s.shape === "cone"))
      this.marks.add(label(t("看着弯，高斯曲率却处处为 0", "Curved to the eye, yet 0 Gaussian curvature"), above, "font-sans"))
    if (s.map === "mean" && s.flip) this.marks.add(label(t("法向朝里：凸的显成了凹的", "Normal pointing in: convex reads as concave"), above, "border-destructive text-destructive font-sans"))
    else if (s.map === "mean" && s.shape === "saddle") this.marks.add(label(t("一正一负，平均接近 0", "One up, one down: they average to about 0"), above, "font-sans"))
    if (!s.probe || !this.probeUV) return
    const [u, v] = this.probeUV
    const d = derivs(S, u, v)
    const c = curvature(d)
    const p = d.p.clone().addScaledVector(c.n, 0.3)
    // The two principal normal sections, drawn as their osculating circles (a line where the curvature is 0).
    const arc = (k: number, dir: THREE.Vector3) =>
      Array.from({ length: 33 }, (_, i) => {
        const sLen = -26 + (52 * i) / 32
        if (Math.abs(k) < 1e-5) return p.clone().addScaledVector(dir, sLen)
        const ctr = p.clone().addScaledVector(c.n, -1 / k)
        return ctr.addScaledVector(c.n, Math.cos(sLen * k) / k).addScaledVector(dir, Math.sin(sLen * k) / k)
      })
    this.marks.add(line(arc(c.k1, c.d1), kit.sketchDefined), line(arc(c.k2, c.d2), kit.sketchDefined))
    const dot = new THREE.Mesh(new THREE.SphereGeometry(1.4, 14, 10), kit.modelDark)
    dot.position.copy(p)
    this.marks.add(dot)
    // Against the inward normal the larger one is the other section.
    const [n1, n2] = s.flip ? ["k2", "k1"] : ["k1", "k2"]
    const end1 = arc(c.k1, c.d1)[32]
    const end2 = arc(c.k2, c.d2)[32]
    this.marks.add(tag(n1, end1.add(V(0, 0, 3))), tag(n2, end2.add(V(0, 0, 3))))
  }

  private renderPanel() {
    const s = this.state
    const kit = this.v.kit
    const S = panelSurf(s.dent)
    const colour = s.map === "shaded" ? undefined : this.colourBy(S, s.map, fullOf(s.map, s.range), fullOf(s.map, s.range))
    const { geo } = tessellate(S, 128, 88, { colour })
    const mesh = new THREE.Mesh(geo, colour ? this.mapMat : this.plainMat)
    this.mesh = mesh
    this.body.add(mesh, edgeLine(boundary(S, 96), kit))
    const at = (x: number, y: number) => S((x + PANEL.hx) / (2 * PANEL.hx), (y + PANEL.hy) / (2 * PANEL.hy)).z + 0.3
    if (s.found || s.revealed) {
      const z = at(s.dent.x, s.dent.y)
      const ring = Array.from({ length: 49 }, (_, i) => V(s.dent.x + 11 * Math.cos((i / 48) * Math.PI * 2), s.dent.y + 11 * Math.sin((i / 48) * Math.PI * 2), z + 0.2))
      this.marks.add(line(ring, kit.sketch))
      this.marks.add(label(t("凹坑：深 0.3 mm，直径约 25 mm", "Dent: 0.3 mm deep, about 25 mm across"), V(s.dent.x, s.dent.y + 16, z + 4), "border-primary text-primary font-sans"))
    }
    for (const g of s.guesses) {
      if (g.hit) continue
      const z = at(g.x, g.y)
      const cross = (a: number) => [V(g.x - a, g.y - a, z), V(g.x + a, g.y + a, z)]
      this.marks.add(line(cross(2.5), kit.sketchThin), line([V(g.x - 2.5, g.y + 2.5, z), V(g.x + 2.5, g.y - 2.5, z)], kit.sketchThin))
    }
    if (washedOut(s))
      this.marks.add(label(t("色谱范围太宽：凹坑和周围几乎一个颜色", "Colour range too wide: the dent looks like the rest"), V(0, -PANEL.hy + 6, 22), "border-destructive text-destructive font-sans"))
  }

  private renderDev() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    const S = devSurf(s.dev, s.unroll)
    // Developable shapes bend without stretching (green). The cap must stretch at its rim to lie flat.
    const colour = (u: number, _v: number, _p: THREE.Vector3, out: THREE.Color) => diverging(s.dev === "sphere" ? (capStretch(CAP.rho * u) * s.unroll) / 0.1 : 0, tk, out)
    const { geo } = tessellate(S, s.dev === "sphere" ? 28 : 48, s.dev === "sphere" ? 72 : 24, { colour })
    this.body.add(new THREE.Mesh(geo, this.mapMat))
    if (s.dev === "sphere") {
      const rim = Array.from({ length: 97 }, (_, i) => S(1, i / 96))
      this.body.add(edgeLine(rim, kit))
      const pct = (CAP_MAX_STRETCH * s.unroll * 100).toFixed(1)
      const where = S(1, 0.875).add(V(0, 0, 8))
      if (capFails(s)) this.marks.add(label(t(`球面摊不平：边缘要拉长 ${pct}%`, `A sphere won't lie flat: the rim stretches ${pct}%`), where, "border-destructive text-destructive font-sans"))
      else if (s.unroll > 0.05) this.marks.add(label(t(`边缘拉长 ${pct}%`, `Rim stretched ${pct}%`), where, "border-warning text-warning font-sans"))
    } else {
      this.body.add(edgeLine(boundary(S), kit))
      if (s.unroll >= 1) this.marks.add(label(t("平整摊开，没有拉伸", "Lies flat with no stretching"), S(0.5, 1).add(V(0, 0, 8)), "border-success text-success font-sans"))
    }
  }

  private renderDraft() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    const S = bodySurf(s.taper)
    const colours: Record<DraftClass, THREE.Color> = { ok: tk.good, low: tk.warn, under: tk.bad }
    const colour = (u: number, v: number, p: THREE.Vector3, out: THREE.Color) => {
      const d = derivs(S, u, v)
      const n = d.su.clone().cross(d.sv).normalize()
      if (n.dot(V(p.x, p.y, p.z - BODY.zw)) < 0) n.negate()
      out.copy(colours[draftClass(n, p.z, s.parting, s.minDraft)])
    }
    const { geo } = tessellate(S, 120, 48, { colour })
    this.body.add(new THREE.Mesh(geo, this.mapMat))
    this.body.add(edgeLine(partingLoop(0.01, s.taper), kit))
    const loop = partingLoop(s.parting, s.taper)
    this.marks.add(line(loop, this.partingMat))
    this.marks.add(label(t(`分型线 · ${s.parting.toFixed(1)} mm`, `Parting line · ${s.parting.toFixed(1)} mm`), loop[100].clone().add(V(0, -6, 3)), "font-sans"))
    this.marks.add(...pullArrows(kit, V(-BODY.a - 22, 0, s.parting)))
    // What's wrong, on the side facing the camera: between the parting line and the widest line.
    const front = (z: number) => S(0.8, vAt(S, Math.max(0.5, Math.min(BODY.top - 1, z)))).add(V(0, -4, 0))
    if (hasUndercut(s)) {
      const z = (s.parting + BODY.zw) / 2
      this.marks.add(label(t("倒扣：反着开模方向倾斜", "Undercut: leans against the pull"), front(z).add(V(0, 0, s.parting < BODY.zw ? -14 : 14)), "border-destructive text-destructive font-sans"))
    } else if (hasLowDraft(s)) this.marks.add(label(t("拔模不足：接近竖直，不到 1°", "Too little draft: nearly vertical, under 1°"), front(BODY.zw).add(V(0, 0, -14)), "border-warning text-warning font-sans"))
  }

  dispose() {
    super.dispose()
    this.mapMat.dispose()
    this.plainMat.dispose()
    this.partingMat.dispose()
  }
}

/** Two arrows from the parting line: cavity up, core down. */
function pullArrows(kit: Viewer["kit"], at: THREE.Vector3) {
  const out: THREE.Object3D[] = []
  for (const dir of [1, -1]) {
    const g = new THREE.Group()
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 12, 10), kit.modelDark)
    shaft.rotation.x = Math.PI / 2
    shaft.position.z = 8
    const head = new THREE.Mesh(new THREE.ConeGeometry(2, 5, 16), kit.modelDark)
    head.rotation.x = Math.PI / 2
    head.position.z = 16
    g.add(shaft, head)
    g.position.copy(at)
    if (dir < 0) g.rotation.x = Math.PI
    out.push(g)
  }
  out.push(label(t("型腔 ↑ · 型芯 ↓", "Cavity ↑ · core ↓"), at.clone().add(V(-4, 0, 24)), "border-transparent bg-transparent font-sans text-muted-foreground"))
  return out
}
