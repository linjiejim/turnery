import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { edgeLine, label, line, tag } from "@/three/build"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import {
  boundary,
  isoU,
  isoV,
  loftPatch,
  paintZebra,
  patchKnots,
  patchSurf,
  sampleCurve,
  surfaceMaterial,
  tessellate,
  zebraMaterial,
  type Surf,
} from "./surface-from-curves.patch"

/**
 * 5.2.1 「由曲线生成曲面」. One design intent, a crowned panel 120 × 80 mm
 * (think of a roof or a lid), built five ways from curves: loft through
 * sections, sweep along one rail, sweep along two rails, a curve network,
 * and four edge curves. Each result shows its structure lines and how far it
 * strays from the intent. Then: dragging the middle crown (who listens to
 * interior curves), matching curve sets to methods, loft order and section
 * direction (folds and twists), and too many slightly-off sections (ripples).
 * Edge curves get a step of their own: a gap at a corner leaves no surface, and an edge shrunk to a
 * point leaves a singular point where the structure lines crowd together.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch (what the learner did themselves stays), and the `show*` / `*To` methods act it out; a
 * tween from an earlier step (an older `gen`) never writes into this one.
 *
 * The panel: z = 8(1 − Y²) + 6(1 − X²) + c(1 − X²)(1 − Y²), X = x/60, Y = y/40.
 * Its end sections, side edges, middle section and spine are the input curves.
 */
export type Method = "loft" | "sweep1" | "sweep2" | "network" | "edge"
export const METHODS: Method[] = ["loft", "sweep1", "sweep2", "network", "edge"]

/** The steps, in order. */
export const STEP = { methods: 0, crown: 1, match: 2, edges: 3, order: 4, ripples: 5 } as const

export type SfcState = {
  step: number
  method: Method
  crown: number
  /** Methods the learner switched to themselves. */
  seen: Method[]
  crownChanged: boolean
  sawEdgeAfterCrown: boolean
  /** Matching game: which curve set is shown, which the learner has solved, the command picked for it. */
  set: number
  matched: boolean[]
  pick: Method | null
  /** Edge curves: the gap left at one corner (mm), and the length of the far edge (0: shrunk to a point). */
  gap: number
  tip: number
  /** Loft order (section indices in the order picked) and each section's direction. */
  order: number[]
  flipped: boolean[]
  clean: boolean
  /** The learner picked the sections in order, all one way, by clicking them. */
  pickedClean: boolean
  /** Ripples: 9 measured sections instead of 3, each off by up to `err` mm. */
  many: boolean
  err: number
}

const HX = 60
const HY = 40
const CROWN = 4
/** The far edge's full length: the panel's width. */
export const TIP = 2 * HY
/** The measurement error the nine sections carry by default (± mm). */
export const ERR = 0.5
/** The loft orders the 「调一调」 offers: in turn, and B and C swapped. */
export const ORDERS = { abcd: [0, 1, 2, 3], acbd: [0, 2, 1, 3] } as const
export type OrderName = keyof typeof ORDERS
/** The panel and a little headroom: what each step frames, from its own direction (fits any viewport's shape). */
const PANEL = new THREE.Box3(new THREE.Vector3(-HX, -HY, 0), new THREE.Vector3(HX, HY, 22))
const VIEW_DIR = {
  key: new THREE.Vector3(150, -195, 129),
  edges: new THREE.Vector3(70, -200, 188),
  order: new THREE.Vector3(95, -215, 166),
  ripples: new THREE.Vector3(120, -185, 114),
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

// ------------------------------------------------------------------ the panel and its curves

export function intent(x: number, y: number, c: number) {
  const a = 1 - (x / HX) ** 2
  const b = 1 - (y / HY) ** 2
  return 8 * b + 6 * a + c * a * b
}
const endSec = (sx: number) => (y: number) => V(sx * HX, y, 8 * (1 - (y / HY) ** 2))
const midSec = (c: number) => (y: number) => V(0, y, intent(0, y, c))
const sideEdge = (sy: number) => (x: number) => V(x, sy * HY, 6 * (1 - (x / HX) ** 2))
const spine = (c: number) => (x: number) => V(x, 0, intent(x, 0, c))
const alongY = (f: (y: number) => THREE.Vector3, n = 40) => Array.from({ length: n + 1 }, (_, i) => f(-HY + (2 * HY * i) / n))
const alongX = (f: (x: number) => THREE.Vector3, n = 48) => Array.from({ length: n + 1 }, (_, i) => f(-HX + (2 * HX * i) / n))

/** Quadratic Lagrange through values at −1, 0, 1. */
const lag3 = (s: number, a: number, m: number, b: number) => (m + ((b - a) / 2) * s + ((a + b) / 2 - m) * s * s)

/** The result of each method, built from its own input curves only. */
export function methodSurf(method: Method, c: number): Surf {
  const X = (u: number) => -HX + 2 * HX * u
  const Y = (v: number) => -HY + 2 * HY * v
  switch (method) {
    case "loft":
      // Through three sections, quadratic across them: nothing else is known between the sections.
      return (u, v) => {
        const y = Y(v)
        return V(X(u), y, lag3(2 * u - 1, endSec(-1)(y).z, midSec(c)(y).z, endSec(1)(y).z))
      }
    case "sweep1": {
      // One profile (the middle section) carried along one rail (the spine), kept square to the rail.
      const h = (y: number) => midSec(c)(y).z - midSec(c)(0).z
      return (u, v) => {
        const x = X(u)
        const y = Y(v)
        const slope = -(6 + c) * (2 * x) / (HX * HX)
        const tx = 1 / Math.hypot(1, slope)
        const tz = slope * tx
        const r = spine(c)(x)
        return V(r.x - tz * h(y), y, r.z + tx * h(y))
      }
    }
    case "sweep2":
      // Two rails hold the side edges; the three profiles, measured from the rails, blend in between.
      return (u, v) => {
        const x = X(u)
        const y = Y(v)
        const shape = (f: (y: number) => THREE.Vector3) => f(y).z - f(HY).z
        const rail = sideEdge(-1)(x).z + (sideEdge(1)(x).z - sideEdge(-1)(x).z) * v
        return V(x, y, rail + lag3(2 * u - 1, shape(endSec(-1)), shape(midSec(c)), shape(endSec(1))))
      }
    case "network":
      // Gordon surface: loft one way + loft the other way − the tensor through the nine crossings.
      return (u, v) => {
        const x = X(u)
        const y = Y(v)
        const s = 2 * u - 1
        const w = 2 * v - 1
        const lx = lag3(s, endSec(-1)(y).z, midSec(c)(y).z, endSec(1)(y).z)
        const ly = lag3(w, sideEdge(-1)(x).z, spine(c)(x).z, sideEdge(1)(x).z)
        const at = (xx: number, yy: number) => intent(xx, yy, c)
        const tz = lag3(w, lag3(s, at(-HX, -HY), at(0, -HY), at(HX, -HY)), lag3(s, at(-HX, 0), at(0, 0), at(HX, 0)), lag3(s, at(-HX, HY), at(0, HY), at(HX, HY)))
        return V(x, y, lx + ly - tz)
      }
    case "edge":
      // Coons patch from the four edges: the inside is only a blend of the edges.
      return (u, v) => {
        const x = X(u)
        const y = Y(v)
        const z = (1 - u) * endSec(-1)(y).z + u * endSec(1)(y).z + (1 - v) * sideEdge(-1)(x).z + v * sideEdge(1)(x).z
        return V(x, y, z)
      }
  }
}

/** Largest distance (along Z) between a method's result and the design intent, and where. */
export function deviationOf(method: Method, c: number) {
  const S = methodSurf(method, c)
  let best = { d: 0, p: V(0, 0, 0) }
  for (let i = 0; i <= 24; i++)
    for (let j = 0; j <= 16; j++) {
      const p = S(i / 24, j / 16)
      const d = Math.abs(p.z - intent(p.x, p.y, c))
      if (d > best.d) best = { d, p }
    }
  return best
}

function methodCurves(method: Method, c: number): { pts: THREE.Vector3[]; role: "section" | "rail" | "edge" }[] {
  const ends = [endSec(-1), endSec(1)].map((f) => ({ pts: alongY(f), role: "section" as const }))
  const sides = [sideEdge(-1), sideEdge(1)]
  switch (method) {
    case "loft":
      return [ends[0], { pts: alongY(midSec(c)), role: "section" }, ends[1]]
    case "sweep1":
      return [
        { pts: alongX(spine(c)), role: "rail" },
        { pts: alongY(midSec(c)), role: "section" },
      ]
    case "sweep2":
      return [...sides.map((f) => ({ pts: alongX(f), role: "rail" as const })), ends[0], { pts: alongY(midSec(c)), role: "section" }, ends[1]]
    case "network":
      return [ends[0], { pts: alongY(midSec(c)), role: "section" }, ends[1], ...[sides[0], spine(c), sides[1]].map((f) => ({ pts: alongX(f), role: "rail" as const }))]
    case "edge":
      return [...ends.map((e) => ({ ...e, role: "edge" as const })), ...sides.map((f) => ({ pts: alongX(f), role: "edge" as const }))]
  }
}

/** Where each result's structure lines (isoparms) sit, in its own parameters. */
function methodIso(method: Method): { us: number[]; vs: number[] } {
  const q = [0, 0.25, 0.5, 0.75, 1]
  const sixth = [0, 1, 2, 3, 4, 5, 6].map((i) => i / 6)
  if (method === "loft") return { us: [0, 0.5, 1], vs: q }
  if (method === "network") return { us: [0, 0.5, 1], vs: [0, 0.5, 1] }
  if (method === "edge") return { us: q, vs: q }
  return { us: sixth, vs: q }
}

// ------------------------------------------------------------------ the matching game

export type CurveSet = {
  best: Method
  /** Methods that also build it properly. */
  also: Method[]
  curves: THREE.Vector3[][]
  surf: Surf
}

function polyline(f: (k: number) => THREE.Vector3, n = 48) {
  return Array.from({ length: n + 1 }, (_, i) => f(i / n))
}

export function curveSets(): CurveSet[] {
  // 1 · a 3 × 3 network on a saddle-like hump.
  const net = (x: number, y: number) => 14 + 8 * (1 - (x / 60) ** 2) - 6 * (1 - (y / 40) ** 2)
  const network: CurveSet = {
    best: "network",
    also: [],
    curves: [
      ...[-60, 0, 60].map((x) => polyline((k) => V(x, -40 + 80 * k, net(x, -40 + 80 * k)))),
      ...[-40, 0, 40].map((y) => polyline((k) => V(-60 + 120 * k, y, net(-60 + 120 * k, y)))),
    ],
    surf: (u, v) => V(-60 + 120 * u, -40 + 80 * v, net(-60 + 120 * u, -40 + 80 * v)),
  }
  // 2 · one U profile and one path: a gutter or a trim strip.
  const path = (k: number) => V(-60 + 120 * k, 18 * Math.sin(Math.PI * (k - 0.5) * 1.6), 16)
  const frame = (k: number) => {
    const d = path(Math.min(1, k + 1e-3)).sub(path(Math.max(0, k - 1e-3))).normalize()
    return V(-d.y, d.x, 0)
  }
  const prof = (k: number, t: number) => {
    const a = Math.PI + Math.PI * t
    return path(k).addScaledVector(frame(k), 10 * Math.cos(a)).add(V(0, 0, 10 * Math.sin(a)))
  }
  const sweep1: CurveSet = { best: "sweep1", also: [], curves: [polyline(path), polyline((t) => prof(0, t), 24)], surf: (u, v) => prof(u, v) }
  // 3 · four edges around a twisted corner patch.
  const corners = [V(-55, -40, 2), V(55, -40, 16), V(55, 40, 4), V(-55, 40, 22)]
  const edgeCurve = (a: THREE.Vector3, b: THREE.Vector3, bulge: THREE.Vector3) => (k: number) => a.clone().lerp(b, k).addScaledVector(bulge, 4 * k * (1 - k))
  const e0 = edgeCurve(corners[0], corners[1], V(0, -6, 8))
  const e1 = edgeCurve(corners[3], corners[2], V(0, 6, 6))
  const e2 = edgeCurve(corners[0], corners[3], V(-6, 0, 10))
  const e3 = edgeCurve(corners[1], corners[2], V(6, 0, 4))
  const coons: Surf = (u, v) =>
    e0(u)
      .multiplyScalar(1 - v)
      .addScaledVector(e1(u), v)
      .addScaledVector(e2(v), 1 - u)
      .addScaledVector(e3(v), u)
      .sub(
        corners[0]
          .clone()
          .multiplyScalar((1 - u) * (1 - v))
          .addScaledVector(corners[1], u * (1 - v))
          .addScaledVector(corners[2], u * v)
          .addScaledVector(corners[3], (1 - u) * v),
      )
  const edge: CurveSet = { best: "edge", also: ["network", "sweep2"], curves: [polyline(e0), polyline(e1), polyline(e2), polyline(e3)], surf: coons }
  // 4 · four sections of a hull: open U shapes of changing width and depth.
  const hull = [
    { x: -60, w: 18, d: 14 },
    { x: -20, w: 30, d: 24 },
    { x: 20, w: 28, d: 22 },
    { x: 60, w: 12, d: 9 },
  ]
  const sections = hull.map(({ x, w, d }) => Array.from({ length: 7 }, (_, i) => V(x, w * Math.sin(-Math.PI / 2 + (Math.PI * i) / 6), 30 - d * Math.cos(-Math.PI / 2 + (Math.PI * i) / 6))))
  const hullPatch = loftPatch(sections, 3, 3)
  const loft: CurveSet = { best: "loft", also: [], curves: sections.map((s) => sampleCurve(s, 3, 36)), surf: patchSurf(hullPatch) }
  // 5 · two rails and one profile at the start: a scoop that widens.
  const r1 = (k: number) => V(-55 + 110 * k, -18 - 16 * k * k, 0)
  const r2 = (k: number) => V(-55 + 110 * k, 18 + 16 * k * k, 0)
  const scoop = (u: number, v: number) => r1(u).lerp(r2(u), v).add(V(0, 0, 4 * v * (1 - v) * (22 - 6 * u)))
  const sweep2: CurveSet = { best: "sweep2", also: [], curves: [polyline(r1), polyline(r2), polyline((v) => scoop(0, v), 24)], surf: scoop }
  return [network, sweep1, edge, loft, sweep2]
}

/** Picks that do build something from a set but throw some of its curves away ("set:method"). */
const PARTLY = new Set(["0:loft", "0:sweep2", "2:loft", "4:sweep1"])

export type Verdict = "fits" | "partly" | "wrong"

export function verdictOf(cs: CurveSet, set: number, m: Method): Verdict {
  if (m === cs.best || cs.also.includes(m)) return "fits"
  return PARTLY.has(`${set}:${m}`) ? "partly" : "wrong"
}

// ------------------------------------------------------------------ edge curves: a gap, a collapsed edge

/**
 * The panel's four edges for edge curves, with a gap of `gap` mm at the far top corner (that edge's end
 * lifted) and the far edge `tip` long: at 0 it has shrunk to a point and the patch is a triangle.
 * With no gap they meet, and the result is a Coons patch: the inside a blend of the four edges.
 */
export function edgeLoop(gap: number, tip: number) {
  const hw = tip / 2
  const arch = (k: number) => 1 - (2 * k - 1) ** 2
  const L = (v: number) => V(-HX, -HY + 2 * HY * v, 8 * arch(v))
  const R = (v: number) => V(HX, (2 * v - 1) * hw, 8 * (hw / HY) * arch(v))
  const B = (u: number) => V(-HX + 2 * HX * u, -HY + (HY - hw) * u, 6 * arch(u))
  const T = (u: number) => V(-HX + 2 * HX * u, HY - (HY - hw) * u, 6 * arch(u) + gap * u * u)
  const [c00, c10, c01, c11] = [L(0), R(0), L(1), R(1)]
  const surf: Surf = (u, v) =>
    B(u)
      .multiplyScalar(1 - v)
      .addScaledVector(T(u), v)
      .addScaledVector(L(v), 1 - u)
      .addScaledVector(R(v), u)
      .addScaledVector(c00, -(1 - u) * (1 - v))
      .addScaledVector(c10, -u * (1 - v))
      .addScaledVector(c01, -(1 - u) * v)
      .addScaledVector(c11, -u * v)
  return { edges: [L, R, B, T], surf, corner: R(1), end: T(1), pole: R(0.5) }
}

/** The edges don't meet: the boundary isn't closed. */
export const edgeOpen = (s: Pick<SfcState, "gap">) => s.gap > 0
/** The far edge has shrunk to a point: a degenerate patch with a singular point. */
export const edgePole = (s: Pick<SfcState, "gap" | "tip">) => !edgeOpen(s) && s.tip < 1

// ------------------------------------------------------------------ loft order and ripples

/** The sections for the order lesson: x = −60, −20, 20, 60, five control points across. */
function orderSections() {
  return [-60, -20, 20, 60].map((x) => [-40, -20, 0, 20, 40].map((y) => V(x, y, intent(x, y, CROWN))))
}

/** A repeatable ±1 pseudo-random number (a "measurement error"). */
const noise = (i: number, j: number) => {
  const s = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453
  return (s - Math.floor(s)) * 2 - 1
}

/** Three clean sections, or nine measured ones: the inner seven each off by up to `err` mm. */
function rippleSections(many: boolean, err: number) {
  const xs = many ? Array.from({ length: 9 }, (_, i) => -60 + 15 * i) : [-60, 0, 60]
  return xs.map((x, i) => [-40, -20, 0, 20, 40].map((y, j) => V(x, y, intent(x, y, CROWN) + (many && i > 0 && i < 8 ? err * noise(i, j) : 0))))
}

/** Nine sections close together, with errors big enough to ripple the stripes. */
export const rippled = (s: Pick<SfcState, "many" | "err">) => s.many && s.err >= 0.15

export function orderIsClean(order: number[], flipped: boolean[]) {
  if (order.length !== 4) return false
  const up = order.every((o, i) => o === i)
  const down = order.every((o, i) => o === 3 - i)
  return (up || down) && flipped.every((f) => f === flipped[0])
}

/** What goes wrong with a loft through the sections picked so far: out of order (it folds back), or not all one way (it twists). */
export function loftTrouble(order: readonly number[], flipped: boolean[]) {
  if (order.length < 2) return { fold: false, twist: false }
  const steps = order.every((o, i) => i === 0 || Math.abs(o - order[i - 1]) === 1)
  const mono = order.every((o, i) => i < 2 || Math.sign(o - order[i - 1]) === Math.sign(order[1] - order[0]))
  return { fold: !(steps && mono), twist: new Set(order.map((o) => flipped[o])).size > 1 }
}

const initial = (): SfcState => ({
  step: 0,
  method: "loft",
  crown: CROWN,
  seen: ["loft"],
  crownChanged: false,
  sawEdgeAfterCrown: false,
  set: 0,
  matched: [false, false, false, false, false],
  pick: null,
  gap: 0,
  tip: TIP,
  order: [],
  flipped: [false, false, true, false],
  clean: false,
  pickedClean: false,
  many: false,
  err: ERR,
})

// ------------------------------------------------------------------ scene

export class SurfaceFromCurvesScene extends LessonScene<SfcState> {
  private body = new THREE.Group()
  private marks = new THREE.Group()
  private pickables = new THREE.Group()
  private surfMat = surfaceMaterial()
  private ghostMat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide })
  private zebra = zebraMaterial()
  private pickMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  private crownHandle: CSS2DObject
  private sets = curveSets()
  private down: { x: number; y: number } | null = null
  private dead = false
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: SfcState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    this.crownHandle = this.makeCrownHandle()
    this.root.add(this.body, this.marks, this.pickables, this.crownHandle)

    const el = v.renderer.domElement
    const onDown = (e: PointerEvent) => (this.down = { x: e.clientX, y: e.clientY })
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || this.state.step !== STEP.order) return
      this.onPick(e)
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
    for (const tag of ["crown", "gap", "tip"]) this.v.tweens.cancel(tag)
    const s = this.state
    this.set({
      ...initial(),
      step,
      // The crown step starts from a result that uses the middle curve.
      method: step === STEP.crown ? "network" : "loft",
      // What the learner did themselves stays done.
      seen: s.seen,
      crownChanged: s.crownChanged,
      sawEdgeAfterCrown: s.sawEdgeAfterCrown,
      matched: s.matched,
      pickedClean: s.pickedClean,
    })
    const v = this.v
    // Input curves are nudged towards the eye: draw them again once the camera has arrived.
    const settle = () => !this.dead && this.state.step === step && this.render()
    if (step === STEP.match) return this.fitSet()
    const dir = step === STEP.edges ? VIEW_DIR.edges : step === STEP.order ? VIEW_DIR.order : step === STEP.ripples ? VIEW_DIR.ripples : VIEW_DIR.key
    v.fit(PANEL, { dir, padding: 1 }).then(settle)
  }

  // ------------------------------------------------------------ played (the step's demo; not counted as the learner's own)

  /** Show another method's result. */
  showMethod(method: Method) {
    this.set({ method })
  }

  /** The crown in the middle rises (or falls) to `to`. */
  crownTo(to: number, ms = 1100, mine = false) {
    const g = this.gen
    const from = this.state.crown
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyCrown(Math.round((from + (to - from) * k) * 2) / 2, mine), { tag: "crown" })
  }

  /** Show a curve set and what a command makes of it. */
  showMatch(set: number, m: Method) {
    const moved = set !== this.state.set
    this.set({ set, pick: m })
    if (moved) this.fitSet()
  }

  /** Open (or close) the gap at the corner. */
  gapTo(to: number, ms = 700) {
    const g = this.gen
    const from = this.state.gap
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ gap: Math.round((from + (to - from) * k) * 2) / 2 }), { tag: "gap" })
  }

  /** Shrink (or grow) the far edge. */
  tipTo(to: number, ms = 1300) {
    const g = this.gen
    const from = this.state.tip
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ tip: Math.round(from + (to - from) * k) }), { tag: "tip" })
  }

  /** Loft these sections in this order, with these directions. */
  showOrder(order: readonly number[], flipped: boolean[]) {
    this.updateOrder([...order], flipped)
  }

  // ------------------------------------------------------------ actions (the learner's)

  setMethod(method: Method) {
    const s = this.state
    this.set({
      method,
      seen: s.seen.includes(method) ? s.seen : [...s.seen, method],
      sawEdgeAfterCrown: s.sawEdgeAfterCrown || (s.step === STEP.crown && method === "edge" && s.crownChanged),
    })
  }

  /** The learner's crown (the slider, the handle): a demo still raising it stops. */
  setCrown(crown: number) {
    this.v.tweens.cancel("crown")
    this.applyCrown(crown, true)
  }

  private applyCrown(crown: number, mine: boolean) {
    const s = this.state
    if (!mine) return this.set({ crown })
    const changed = s.crownChanged || Math.abs(crown - CROWN) >= 3
    this.set({ crown, crownChanged: changed, sawEdgeAfterCrown: s.sawEdgeAfterCrown || (changed && s.method === "edge") })
  }

  /** Predict reveal: show the edge-curve surface, then raise the middle section. */
  raiseCrown() {
    this.setMethod("edge")
    this.crownTo(this.state.crown < 9 ? 12 : 4, 1100, true)
  }

  setSet(set: number) {
    this.set({ set, pick: null })
    this.fitSet()
  }

  pickMethod(m: Method) {
    const s = this.state
    const ok = this.verdict(s.set, m) === "fits"
    const matched = ok ? s.matched.map((x, i) => (i === s.set ? true : x)) : s.matched
    this.set({ pick: m, matched })
  }

  curveSet(set: number) {
    return this.sets[set]
  }

  verdict(set: number, m: Method) {
    return verdictOf(this.sets[set], set, m)
  }

  /** The learner's gap: a demo still opening it stops. */
  setGap(gap: number) {
    this.v.tweens.cancel("gap")
    this.set({ gap })
  }

  /** The learner's far-edge length: a demo still shrinking it stops. */
  setTip(tip: number) {
    this.v.tweens.cancel("tip")
    this.set({ tip })
  }

  resetOrder() {
    this.set({ order: [], clean: false })
  }

  /** Predict reveal: loft all four in order, with C running the other way. */
  loftAsIs() {
    this.updateOrder([0, 1, 2, 3], [false, false, true, false])
  }

  /** 「调一调」: loft all four in one of the offered orders, keeping the directions. */
  setOrder(name: OrderName) {
    this.updateOrder([...ORDERS[name]], this.state.flipped)
  }

  /** 「调一调」: C runs the same way as the others, or the other way (lofting all four if nothing is picked yet). */
  setReversedC(reversed: boolean) {
    const s = this.state
    this.updateOrder(s.order.length >= 2 ? s.order : [0, 1, 2, 3], [false, false, reversed, false])
  }

  setMany(many: boolean) {
    this.set({ many })
  }

  setErr(err: number) {
    this.set({ err: Math.round(err * 10) / 10 })
  }

  private updateOrder(order: number[], flipped: boolean[], mine = false) {
    const clean = orderIsClean(order, flipped)
    this.set({ order, flipped, clean, pickedClean: this.state.pickedClean || (mine && clean) })
  }

  private onPick(e: PointerEvent) {
    const hit = this.v.pick(e, this.pickables.children, false)
    if (!hit) return
    const { kind, index } = hit.object.userData as { kind: string; index: number }
    const s = this.state
    if (kind === "arrow") this.updateOrder(s.order, s.flipped.map((f, i) => (i === index ? !f : f)), true)
    else if (kind === "section" && !s.order.includes(index)) this.updateOrder([...s.order, index], s.flipped, true)
  }

  private fitSet() {
    const S = this.sets[this.state.set].surf
    const box = new THREE.Box3()
    for (const c of this.sets[this.state.set].curves) for (const p of c) box.expandByPoint(p)
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) box.expandByPoint(S(i / 8, j / 8))
    const set = this.state.set
    this.v.fit(box, { dir: V(0.75, -1, 0.85), padding: 1.05 }).then(() => !this.dead && this.state.step === STEP.match && this.state.set === set && this.render())
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const tk = this.v.tokens
    this.clear(this.body)
    this.clear(this.marks)
    this.clear(this.pickables)
    this.surfMat.color.copy(tk.model)
    this.ghostMat.color.copy(tk.ghost)
    paintZebra(this.zebra, tk, 9)
    this.crownHandle.visible = s.step === STEP.crown
    if (s.step <= STEP.crown) this.renderMethod()
    else if (s.step === STEP.match) this.renderSet()
    else if (s.step === STEP.edges) this.renderEdges()
    else if (s.step === STEP.order) this.renderOrder()
    else this.renderRipples()
    this.v.invalidate()
  }

  private renderMethod() {
    const s = this.state
    const kit = this.v.kit
    const S = methodSurf(s.method, s.crown)
    const { geo } = tessellate(S, 48, 32)
    this.body.add(new THREE.Mesh(geo, this.surfMat))
    this.body.add(edgeLine(boundary(S), kit))
    const iso = methodIso(s.method)
    for (const u of iso.us) if (u > 0 && u < 1) this.body.add(edgeLine(isoU(S, u), kit, true))
    for (const v of iso.vs) if (v > 0 && v < 1) this.body.add(edgeLine(isoV(S, v), kit, true))

    const curves = methodCurves(s.method, s.crown)
    for (const c of curves) this.marks.add(line(this.towardEye(c.pts), kit.sketch))
    const roleText = { section: t("截面", "Section"), rail: t("轨道", "Rail"), edge: t("边", "Edge") }
    const shown = new Set<string>()
    for (const c of curves) {
      // One label per role is enough: put it at the curve's far end.
      const key = s.method === "network" ? c.pts[0].x.toFixed(0) + c.pts[0].y.toFixed(0) : c.role
      if (shown.has(key) || (s.method === "network" && shown.size >= 2)) continue
      shown.add(key)
      const text = s.method === "network" ? (c.role === "section" ? t("横向曲线", "Curves across") : t("纵向曲线", "Curves along")) : roleText[c.role]
      const end = c.pts[c.pts.length - 1].clone().add(V(0, 0, 3))
      this.marks.add(label(text, end, "border-transparent bg-transparent font-sans text-primary"))
    }

    const dev = deviationOf(s.method, s.crown)
    if (dev.d > 0.2) {
      const I: (u: number, v: number) => THREE.Vector3 = (u, v) => V(-HX + 2 * HX * u, -HY + 2 * HY * v, intent(-HX + 2 * HX * u, -HY + 2 * HY * v, s.crown))
      const ghost = tessellate(I, 24, 16)
      this.body.add(new THREE.Mesh(ghost.geo, this.ghostMat))
      // The intent's centre lines, dashed, so the gap reads even where the ghost hides behind the result.
      for (const k of [0.5]) this.marks.add(line(isoU(I, k).map((p) => p.add(V(0, 0, 0.3))), kit.construction), line(isoV(I, k).map((p) => p.add(V(0, 0, 0.3))), kit.construction))
      const q = V(dev.p.x, dev.p.y, intent(dev.p.x, dev.p.y, s.crown))
      this.marks.add(line([dev.p, q], kit.dimension))
      const txt = t(`离设计意图 ${dev.d.toFixed(1)} mm`, `${dev.d.toFixed(1)} mm off the intent`)
      this.marks.add(label(txt, dev.p.clone().lerp(q, 0.5).add(V(0, 0, 10)), "border-warning text-warning font-sans"))
    }
    if (s.step === STEP.crown) this.crownHandle.position.set(0, 0, intent(0, 0, s.crown) + 0.5)
  }

  private renderSet() {
    const s = this.state
    const kit = this.v.kit
    const cs = this.sets[s.set]
    for (const c of cs.curves) this.marks.add(line(this.towardEye(c), kit.sketch))
    // The command picked for this set decides what is drawn; with none picked, a set already solved shows its surface.
    const verdict = s.pick ? this.verdict(s.set, s.pick) : s.matched[s.set] ? "fits" : null
    if (verdict === "fits") {
      const { geo } = tessellate(cs.surf, 36, 24)
      this.body.add(new THREE.Mesh(geo, this.surfMat))
      this.body.add(edgeLine(boundary(cs.surf), kit))
      for (const k of [0.25, 0.5, 0.75]) this.body.add(edgeLine(isoU(cs.surf, k), kit, true), edgeLine(isoV(cs.surf, k), kit, true))
    } else if (verdict) {
      // Not drawn: what this command would make of these curves isn't the surface they describe.
      const box = new THREE.Box3()
      for (const c of cs.curves) for (const p of c) box.expandByPoint(p)
      const at = box.getCenter(V(0, 0, 0)).setZ(box.max.z + 12)
      this.marks.add(
        verdict === "partly"
          ? label(t("能建，但丢掉了一部分曲线", "It builds, but throws curves away"), at, "border-warning text-warning font-sans")
          : label(t("命令和曲线对不上：建不出想要的面", "The command doesn't fit these curves: no surface as intended"), at, "border-destructive text-destructive font-sans"),
      )
    }
  }

  private renderEdges() {
    const s = this.state
    const kit = this.v.kit
    const loop = edgeLoop(s.gap, s.tip)
    const [L, R, B, T] = loop.edges
    const along = (f: (k: number) => THREE.Vector3, n = 40) => Array.from({ length: n + 1 }, (_, i) => f(i / n))
    const curves = [L, B, T, ...(s.tip >= 1 ? [R] : [])].map((f) => along(f))
    if (edgeOpen(s)) {
      // No surface: the boundary isn't closed. The gap is measured off between the two loose ends.
      for (const c of curves) this.marks.add(line(c, kit.sketch))
      this.marks.add(line([loop.corner, loop.end], kit.dimension))
      for (const p of [loop.corner, loop.end]) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(1.3, 14, 10), kit.modified)
        dot.position.copy(p)
        this.marks.add(dot)
      }
      this.marks.add(
        label(
          t(`角上缺 ${fmt(s.gap)} mm：四条边没围成一圈，建不出面`, `A ${fmt(s.gap)} mm gap at the corner: the edges don't close, no surface`),
          loop.end.clone().add(V(-55, 0, 24)),
          "border-destructive text-destructive font-sans",
        ),
      )
      return
    }
    const S = loop.surf
    const { geo } = tessellate(S, 48, 32)
    this.body.add(new THREE.Mesh(geo, this.surfMat))
    this.body.add(edgeLine(boundary(S), kit))
    for (const k of [0.25, 0.5, 0.75]) this.body.add(edgeLine(isoU(S, k), kit, true), edgeLine(isoV(S, k), kit, true))
    for (const c of curves) this.marks.add(line(this.towardEye(c), kit.sketch))
    if (edgePole(s)) {
      const dot = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), kit.modified)
      dot.position.copy(loop.pole)
      this.marks.add(dot)
      // Left of the point and above it: the point sits at the panel's far end, near the view's edge.
      this.marks.add(line([loop.pole, loop.pole.clone().add(V(-40, 0, 15))], kit.dimension))
      this.marks.add(label(t("退化点：结构线全挤到这一点", "Singular point: the structure lines all crowd in here"), loop.pole.clone().add(V(-45, 0, 19)), "border-warning text-warning font-sans"))
    }
  }

  private renderOrder() {
    const s = this.state
    const kit = this.v.kit
    const secs = orderSections()
    const dirOf = (i: number) => (s.flipped[i] ? [...secs[i]].reverse() : secs[i])
    if (s.order.length >= 2) {
      const P = loftPatch(
        s.order.map((i) => dirOf(i)),
        3,
        3,
      )
      const S = patchSurf(P)
      const { geo } = tessellate(S, 48, 40)
      this.body.add(new THREE.Mesh(geo, this.surfMat))
      this.body.add(edgeLine(boundary(S, 64), kit))
      const { us } = patchKnots(P)
      for (const u of us) if (u > 0 && u < 1) this.body.add(edgeLine(isoU(S, u, 64), kit, true))
      for (const v of [0.25, 0.5, 0.75]) this.body.add(edgeLine(isoV(S, v, 64), kit, true))
    }
    secs.forEach((sec, i) => {
      const pts = sampleCurve(dirOf(i), 3, 40)
      const lifted = pts.map((p) => p.clone().add(V(0, 0, 0.4)))
      this.marks.add(line(lifted, s.order.includes(i) ? kit.sketchDefined : kit.sketch))
      // A fat invisible tube to click the section by.
      const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 3.2, 6), this.pickMat)
      tube.userData = { kind: "section", index: i }
      this.pickables.add(tube)
      // The direction arrow at the section's end; click it to flip the direction.
      const end = pts[pts.length - 1]
      const dir = end.clone().sub(pts[pts.length - 3]).normalize()
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 8, 18), kit.highlight)
      cone.position.copy(end).addScaledVector(dir, 4).add(V(0, 0, 0.4))
      cone.quaternion.setFromUnitVectors(V(0, 1, 0), dir)
      cone.userData = { kind: "arrow", index: i }
      this.pickables.add(cone)
      const start = pts[0]
      const dot = new THREE.Mesh(new THREE.SphereGeometry(1.4, 14, 10), kit.highlight)
      dot.position.copy(start).add(V(0, 0, 0.4))
      this.marks.add(dot)
      const k = s.order.indexOf(i)
      const name = k >= 0 ? t(`第 ${k + 1} 条`, `#${k + 1}`) : t(`截面 ${"ABCD"[i]}`, `Section ${"ABCD"[i]}`)
      this.marks.add(tag(name, V(sec[0].x, 0, intent(sec[0].x, 0, CROWN) + 9), k >= 0 ? "" : "bg-primary text-primary-foreground"))
    })
    const { fold, twist } = loftTrouble(s.order, s.flipped)
    if (fold || twist) {
      const text =
        fold && twist
          ? t("顺序乱了，方向也不一致：曲面又折又拧", "Out of order and not all one way: the surface folds and twists")
          : fold
            ? t("顺序乱了：曲面折回来了", "Out of order: the surface folds back")
            : t("截面方向不一致：曲面拧成了麻花", "Sections not all one way: the surface twists")
      this.marks.add(label(text, V(0, 0, 42), "border-destructive text-destructive font-sans"))
    }
  }

  private renderRipples() {
    const s = this.state
    const kit = this.v.kit
    const secs = rippleSections(s.many, s.err)
    const P = loftPatch(secs, 3, 3)
    const S = patchSurf(P)
    const { geo } = tessellate(S, 96, 64)
    this.body.add(new THREE.Mesh(geo, this.zebra))
    this.body.add(edgeLine(boundary(S, 64), kit))
    for (const sec of secs) this.marks.add(line(sampleCurve(sec, 3, 40).map((p) => p.add(V(0, 0, 0.4))), kit.sketch))
    if (rippled(s)) this.marks.add(label(t("截面太密：误差变成了波纹", "Sections too close: the errors became ripples"), V(0, 0, 34), "border-warning text-warning font-sans"))
  }

  /** Input curves lie on the result's edges: nudge them towards the eye so the surface doesn't hide them. */
  private towardEye(pts: THREE.Vector3[], by = 0.8) {
    const eye = this.v.camera.position
    return pts.map((p) => p.clone().addScaledVector(eye.clone().sub(p).normalize(), by))
  }

  private makeCrownHandle() {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-ns-resize transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = t("上下拖动，改中间的拱高", "Drag up or down to change the crown in the middle")
    const o = new CSS2DObject(el)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.tweens.cancel("crown")
      this.v.controls.enabled = false
      // Drag on a vertical plane facing the camera through the handle.
      const n = this.v.camera.position.clone().sub(this.v.controls.target).setZ(0).normalize()
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, V(0, 0, 0))
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (!hit) return
        const top = 14
        const c = Math.round(Math.max(0, Math.min(14, hit.z - top)) * 2) / 2
        if (c !== this.state.crown) this.setCrown(c)
      }
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        this.v.controls.enabled = true
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
    })
    return o
  }

  dispose() {
    this.dead = true
    super.dispose()
    this.surfMat.dispose()
    this.ghostMat.dispose()
    this.zebra.dispose()
    this.pickMat.dispose()
  }
}

/** 6 → 「6」, 6.5 → 「6.5」. */
export const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))
