import * as THREE from "three"
import type { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { label } from "@/three/build"
import { arc, type V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import { breakpoints, clampedKnots, evalCurve, greville, influence, interpolate, knotSpans, sampleCurve, spansInfluenced, type Nurbs } from "./nurbs-curves.nurbs"
import { comb, dotMesh, dragHandle, onTop, poly, styleHandle, thin } from "./nurbs-curves.draw"

/**
 * 5.1.1 「NURBS 曲线：控制点、阶数、节点」: a clamped B-spline on the top plane. Drag control
 * points and see which spans move (degree + 1 of them); switch the degree (1, 2, 3, 5) and the
 * point count; read the knots; drag Rhino-style edit points (Greville points) and watch several
 * control points move; then a rational quadratic whose middle weight makes an exact quarter circle.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from the
 * standard curve, the played moves (`liftTo`, `showDegree`, `countTo`, `pullTo`, `weightTo`) tween under
 * the step's `gen`, and what goes too far is drawn as a failure: one point moving the whole curve, a
 * degree too low to be smooth, too few points for the degree, an edit point pulled into ripples, a
 * weight that crowds the bend into a corner.
 */
export type Degree = 1 | 2 | 3 | 5
export type PullMode = "edit" | "control"

export type NurbsState = {
  step: number
  degree: Degree
  count: number
  pts: V2[]
  /** Control point whose reach is highlighted (last dragged or pointed at). */
  focus: number | null
  showComb: boolean
  combScale: number
  /** Weight of the middle point of the quarter arc (last step). */
  weight: number
  /** How many control points the last edit-point drag moved. */
  moved: number
  /** Steps 1–2: the control point lifted off the standard curve, and by how much (mm, 0 = none). */
  liftAt: number
  lift: number
  /** Step 5: pull the middle edit point, or its control point, this far up (mm, 0 = none or a drag of the learner's own). */
  pullMode: PullMode
  pull: number
  dragged: boolean
  draggedLocal: boolean
  tried: Degree[]
  draggedEdit: boolean
  circle: boolean
}

export const DEFAULT_COUNT = 10
export const MAX_COUNT = 14
/** The point the played steps lift and pull: the middle of the standard curve. */
export const MID = Math.floor(DEFAULT_COUNT / 2) - 1
/** Step 1 lifts the crest on the left: the curve misses it by more the higher it goes. */
export const CREST = 2
const HALF = 110
const R = 70
export const EXACT_W = Math.SQRT1_2
/** Opposite dips this deep beside a pulled edit point count as ripples, mm. */
export const RIPPLE_MM = 4
/** A bend this tight on the R 70 arc counts as a near corner, mm. */
export const CORNER_MM = 10
/** Below this line of the scene: the failure labels (the curve stays above −42). */
const NOTE_Y = -66
const MUTED = "border-transparent bg-transparent font-sans text-muted-foreground"
/** A failure on the curve: label()'s own classes, wrapping on a narrow screen. */
const FAIL = "border-destructive font-sans text-destructive whitespace-normal w-max max-w-52 text-center lg:max-w-none"

/** The starting shape: a gentle wave, the same at any point count. */
export function basePoints(n: number): V2[] {
  return Array.from({ length: n }, (_, i) => {
    const s = i / (n - 1)
    return [-HALF + 2 * HALF * s, 40 * Math.sin(2 * Math.PI * (1.45 * s - 0.06))] as V2
  })
}

const copy = (pts: V2[]) => pts.map((p) => [p[0], p[1]] as V2)

/** Enough points for the degree: spans = points − degree has to be at least 1. */
export const valid = (s: Pick<NurbsState, "count" | "degree">) => s.count >= s.degree + 1

export function curveOf(s: Pick<NurbsState, "pts" | "degree">): Nurbs {
  return { pts: s.pts, p: s.degree, U: clampedKnots(s.pts.length, s.degree) }
}

/** Step 1 failure: the lifted point reaches every span, so lifting it moves the whole curve (too few points for local control). */
export function wholeCurve(s: NurbsState) {
  if (s.step !== 1 || !valid(s) || s.lift === 0) return false
  const c = curveOf(s)
  return spansInfluenced(c, s.liftAt) >= knotSpans(c).length
}

/** Step 0: how close the curve comes to the lifted control point, mm (it never passes through an inner one). */
export function gapTo(s: NurbsState, i: number) {
  const q = s.pts[i]
  let d = Infinity
  for (const x of sampleCurve(curveOf(s), 60)) d = Math.min(d, Math.hypot(x.p[0] - q[0], x.p[1] - q[1]))
  return d
}

/** Step 5: the pull acted out on the standard curve. Edit: the curve passes the target, its neighbours dip. Control: it only rises, short of the target. */
export function pulled(count: number, mode: PullMode, h: number) {
  const base = basePoints(count)
  const c: Nurbs = { pts: base, p: 3, U: clampedKnots(count, 3) }
  const g = greville(c)
  const E = g.map((u) => evalCurve(c, u).p)
  const j = Math.floor(count / 2) - 1
  const target: V2 = [E[j][0], E[j][1] + h]
  let pts: V2[]
  if (mode === "edit") {
    const E2 = copy(E)
    E2[j] = target
    pts = interpolate(3, c.U, g, E2)
  } else {
    pts = copy(base)
    pts[j] = [base[j][0], base[j][1] + h]
  }
  return { pts, target, j, u: g[j] }
}

/**
 * Step 5: the curve against the standard one along the pull, sampled at the same parameter: how far
 * it went the other way on each side of the pulled point (and where), and how far it is from the target.
 */
export function rippleOf(s: NurbsState) {
  if (s.step !== 4 || s.pull <= 0 || s.degree !== 3) return null
  const { target, u: uj } = pulled(s.count, s.pullMode, s.pull)
  const c0: Nurbs = { pts: basePoints(s.count), p: 3, U: clampedKnots(s.count, 3) }
  const c1 = curveOf(s)
  const dips: { d: number; at: V2 }[] = [
    { d: 0, at: [0, 0] },
    { d: 0, at: [0, 0] },
  ]
  let miss = Infinity
  for (let k = 0; k <= 240; k++) {
    const u = k / 240
    const p = evalCurve(c1, u).p
    const d = p[1] - evalCurve(c0, u).p[1]
    const side = u < uj ? 0 : 1
    if (d < dips[side].d) dips[side] = { d, at: p }
    miss = Math.min(miss, Math.hypot(p[0] - target[0], p[1] - target[1]))
  }
  const dip = Math.max(-dips[0].d, -dips[1].d)
  return { dips: dips.filter((x) => x.d < -0.3), dip, miss, target }
}

/** The quarter arc: quadratic, corner point weighted. Centre at the origin, radius R. */
export function quarter(w: number): Nurbs {
  return {
    pts: [
      [R, 0],
      [R, R],
      [0, R],
    ],
    w: [1, w, 1],
    p: 2,
    U: [0, 0, 0, 1, 1, 1],
  }
}

/** Largest |distance from centre − R| along the quarter arc, mm. */
export function radiusError(w: number) {
  let e = 0
  const c = quarter(w)
  for (let i = 0; i <= 40; i++) {
    const p = evalCurve(c, i / 40).p
    e = Math.max(e, Math.abs(Math.hypot(p[0], p[1]) - R))
  }
  return e
}

/** The tightest bend of the quarter arc: its radius (mm) and where. A big weight puts it at the corner point, a small one at the two ends. */
export function tightest(w: number) {
  let k = 0
  let at: V2 = [R, R]
  for (const q of sampleCurve(quarter(w), 200)) {
    if (Math.abs(q.k) > k + 1e-12) {
      k = Math.abs(q.k)
      at = q.p
    }
  }
  return { r: k > 0 ? 1 / k : Infinity, at }
}

/** Step 6 failure: the weight crowds the bend into a near corner (too big: at the corner point; too small: at both ends). */
export const cornered = (w: number) => tightest(w).r < CORNER_MM

const initial = (): NurbsState => ({
  step: 0,
  degree: 3,
  count: DEFAULT_COUNT,
  pts: basePoints(DEFAULT_COUNT),
  focus: null,
  showComb: false,
  combScale: 400,
  weight: 1,
  moved: 0,
  liftAt: MID,
  lift: 0,
  pullMode: "edit",
  pull: 0,
  dragged: false,
  draggedLocal: false,
  tried: [3],
  draggedEdit: false,
  circle: false,
})

export class NurbsScene extends LessonScene<NurbsState> {
  private ghost = new THREE.Group()
  private curve = new THREE.Group()
  private marks = new THREE.Group()
  private handles: CSS2DObject[] = []
  private edits: CSS2DObject[] = []
  /** The curve before the current change, drawn faintly so what moved is obvious. */
  private before: V2[] | null = null
  private editStart: { E: V2[]; pts: V2[] } | null = null
  /** Bumped on every enter(): a played move of the step before must not write into this one. */
  private gen = 0
  /** The latest weight move: an older one's ending doesn't land on top of it. */
  private weightRun = 0

  constructor(v: Viewer, emit: (s: NurbsState) => void) {
    super(v, emit, initial())
    v.setGrid(150, 10)
    this.root.add(this.ghost, this.curve, this.marks)
  }

  enter(step: number) {
    // The step's start, rebuilt from the standard curve (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of ["lift", "count", "pull", "weight"]) this.v.tweens.cancel(tag)
    const s = this.state
    const next: NurbsState = {
      ...initial(),
      step,
      // What the learner did themselves stays done.
      dragged: s.dragged,
      draggedLocal: s.draggedLocal,
      tried: s.tried,
      draggedEdit: s.draggedEdit,
      circle: s.circle,
    }
    if (step === 1) next.focus = MID
    if (step === 2) Object.assign(next, { showComb: true, combScale: 300, focus: MID })
    if (step === 5) Object.assign(next, { showComb: true, combScale: 900 })
    this.before = null
    this.editStart = null
    this.syncHandles(next.count)
    this.state = next
    this.set({})
    // The curve with its labels and the lifted point, a margin under it for the notes; the arc with the comb a big weight throws out.
    if (step === 5) this.frame(-95, 130, -130, 140)
    else this.frame(-135, 135, -100, 95)
  }

  /** Top view, as close as this x and y range fits the viewport (wide or narrow). */
  private frame(x0: number, x1: number, y0: number, y1: number) {
    const cam = this.v.camera
    const tan = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
    const distance = Math.max((y1 - y0) / 2 / tan, (x1 - x0) / 2 / (tan * (cam.aspect || 1)))
    this.v.setView("top", { target: new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, 0), distance })
  }

  // ------------------------------------------------------------ played moves (tweened, under the step's gen)

  /** Lift control point i to `dy` off the standard curve; with `back`, up and down again. */
  liftTo(i: number, dy: number, back = false, ms = back ? 1400 : 900) {
    const g = this.gen
    const from = this.state.liftAt === i ? this.state.lift : 0
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyLift(i, back ? dy * Math.sin(Math.PI * k) : from + (dy - from) * k), { tag: "lift" })
  }

  /** Switch the degree as the words name it (not the learner's try). */
  showDegree(d: Degree) {
    this.applyDegree(d)
  }

  /** Take points away one by one down to `n` (or add them). */
  countTo(n: number, ms = 1400) {
    const g = this.gen
    const from = this.state.count
    let last = from
    this.v.tweens.run(ms, (k) => {
      const c = Math.round(from + (n - from) * k)
      if (g !== this.gen || c === last) return
      last = c
      this.applyCount(c)
    }, { tag: "count" })
  }

  /** Pull the middle edit point (or its control point) up to `h` mm. */
  pullTo(h: number, mode: PullMode = "edit", ms = 900) {
    const g = this.gen
    const from = this.state.pullMode === mode ? this.state.pull : 0
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyPull(mode, from + (h - from) * k), { tag: "pull" })
  }

  /** Turn the middle weight to `w` (log scale, so pulling and pushing take the same time); with `back`, there and back to the circle. */
  weightTo(w: number, back = false, ms = back ? 1800 : 900) {
    const g = this.gen
    const run = ++this.weightRun
    const a = Math.log(back ? EXACT_W : this.state.weight)
    const b = Math.log(w)
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyWeight(Math.exp(back ? a + (b - a) * Math.sin(Math.PI * k) : a + (b - a) * k)), { tag: "weight" }).then(() => {
      // Land exactly (the logs don't give √2/2 back to the last bit); not after a newer move took over.
      if (g === this.gen && run === this.weightRun) this.applyWeight(back ? EXACT_W : w)
    })
  }

  // ------------------------------------------------------------ actions (the learner's: a played move of the same thing stops)

  setLift(i: number, dy: number) {
    this.v.tweens.cancel("lift")
    this.applyLift(i, dy)
  }

  setDegree(degree: Degree) {
    const s = this.state
    this.applyDegree(degree)
    if (!s.tried.includes(degree)) this.set({ tried: [...s.tried, degree] })
  }

  setCount(count: number) {
    this.v.tweens.cancel("count")
    this.applyCount(count)
  }

  setPull(mode: PullMode, h: number) {
    this.v.tweens.cancel("pull")
    this.applyPull(mode, h)
  }

  setCombScale(combScale: number) {
    this.set({ combScale })
  }

  setWeight(w: number) {
    this.weightRun++
    this.v.tweens.cancel("weight")
    // Snap onto √2/2 near it: the slider can't hit an irrational number by itself.
    const weight = Math.abs(w - EXACT_W) < 0.012 ? EXACT_W : w
    this.applyWeight(weight)
    if (weight === EXACT_W) this.set({ circle: true })
  }

  reset() {
    for (const tag of ["lift", "pull"]) this.v.tweens.cancel(tag)
    this.before = null
    this.set({ pts: basePoints(this.state.count), focus: this.state.step === 1 || this.state.step === 2 ? this.state.focus : null, lift: 0, pull: 0, moved: 0 })
  }

  private applyLift(i: number, dy: number) {
    const s = this.state
    const n = s.count
    const at = clamp(Math.round(i), 0, n - 1)
    const base = basePoints(n)
    const pts = copy(base)
    pts[at] = [base[at][0], base[at][1] + dy]
    this.before = Math.abs(dy) > 0.01 ? base : null
    this.set({ pts, liftAt: at, lift: dy, focus: s.step === 1 || s.step === 2 ? at : s.focus })
  }

  private applyDegree(degree: Degree) {
    this.before = null
    this.set({ degree })
  }

  /**
   * A new point count: the standard shape again. Step 2 keeps its lifted point lifted, at the same place
   * along the curve (the middle one stays the middle one). Step 4 lets it go below degree + 1 (that is its failure).
   */
  private applyCount(count: number) {
    const s = this.state
    const lo = s.step === 3 ? 2 : s.degree + 1
    const n = clamp(Math.round(count), lo, MAX_COUNT)
    if (n === s.count) return
    const at = clamp(Math.round((s.liftAt * (n - 1)) / (s.count - 1)), 0, n - 1)
    this.before = null
    this.syncHandles(n)
    this.set({ count: n, pts: basePoints(n), liftAt: at, focus: s.step === 1 ? at : null })
    if (s.step === 1 && s.lift !== 0) this.applyLift(at, s.lift)
  }

  private applyPull(mode: PullMode, h: number) {
    const s = this.state
    const { pts, j } = pulled(s.count, mode, h)
    const base = basePoints(s.count)
    this.before = h > 0.01 ? base : null
    this.set({ pts, pullMode: mode, pull: h, focus: mode === "control" ? j : null, moved: movedCount(base, pts) })
  }

  private applyWeight(w: number) {
    this.set({ weight: w })
  }

  // ------------------------------------------------------------ handles

  /** One handle per control point, and one per edit point (shown in the edit-point step). */
  private syncHandles(n: number) {
    while (this.handles.length < n) {
      const i = this.handles.length
      const h = dragHandle(this.v, {
        plane: () => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
        start: () => {
          for (const tag of ["lift", "count", "pull"]) this.v.tweens.cancel(tag)
          this.before = copy(this.state.pts)
        },
        move: (hit) => this.dragPoint(i, [clamp(hit.x, -150, 150), clamp(hit.y, -100, 100)]),
        hover: (on) => {
          if (this.state.step >= 1 && this.state.step <= 2 && on) this.set({ focus: i })
        },
      })
      this.handles.push(h)
      this.root.add(h)
    }
    while (this.handles.length > n) {
      const h = this.handles.pop()!
      this.root.remove(h)
      h.element.remove()
    }
    while (this.edits.length < n) {
      const j = this.edits.length
      const h = dragHandle(this.v, {
        plane: () => new THREE.Plane(new THREE.Vector3(0, 0, 1), 0),
        start: () => {
          this.v.tweens.cancel("pull")
          const c = curveOf(this.state)
          this.before = copy(this.state.pts)
          this.editStart = { E: greville(c).map((u) => evalCurve(c, u).p), pts: copy(this.state.pts) }
        },
        move: (hit) => this.dragEdit(j, [clamp(hit.x, -150, 150), clamp(hit.y, -100, 100)]),
        end: () => (this.editStart = null),
      })
      this.edits.push(h)
      this.root.add(h)
    }
    while (this.edits.length > n) {
      const h = this.edits.pop()!
      this.root.remove(h)
      h.element.remove()
    }
  }

  private dragPoint(i: number, p: V2) {
    const s = this.state
    const pts = copy(s.pts)
    pts[i] = p
    const patch: Partial<NurbsState> = { pts, focus: i, dragged: true, lift: 0, pull: 0 }
    if (valid(s)) {
      const c = curveOf({ pts, degree: s.degree })
      patch.draggedLocal = s.draggedLocal || (s.step >= 1 && spansInfluenced(c, i) < knotSpans(c).length)
    }
    this.set(patch)
  }

  private dragEdit(j: number, p: V2) {
    const st = this.editStart
    if (!st) return
    const s = this.state
    const c = curveOf(s)
    const E = copy(st.E)
    E[j] = p
    const pts = interpolate(c.p, c.U, greville(c), E)
    this.set({ pts, moved: movedCount(st.pts, pts), draggedEdit: true, pull: 0 })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    this.clear(this.ghost)
    this.clear(this.curve)
    this.clear(this.marks)
    if (s.step === 5) {
      this.renderCircle()
      return
    }
    this.curve.add(poly(s.pts, kit.construction, onTop(0.2)))
    this.placeHandles()
    if (!valid(s)) {
      // Too few points for the degree: no span, so no curve to draw.
      for (const h of this.edits) h.visible = false
      this.marks.add(
        label(
          t(`${s.degree} 阶至少要 ${s.degree + 1} 个控制点：只有 ${s.count} 个，构不成曲线`, `Degree ${s.degree} needs at least ${s.degree + 1} control points: with ${s.count}, there is no curve`),
          onTop(0.1)([0, NOTE_Y]),
          FAIL,
        ),
      )
      this.v.invalidate()
      return
    }
    const c = curveOf(s)
    const smp = sampleCurve(c, s.degree === 1 ? 2 : 28)

    if (this.before) this.ghost.add(thin(sampleCurve({ ...c, pts: this.before }, 28).map((q) => q.p), kit.edgeSoft, onTop(0.1)))
    this.curve.add(poly(smp.map((q) => q.p), kit.sketchDefined, onTop(0.4)))
    if (s.showComb) this.curve.add(comb(smp, s.combScale, kit, { maxTooth: 45, envelope: kit.edge }))

    // The reach of the focused point, in the accent colour.
    if (s.focus !== null && s.focus < s.count && s.step >= 1 && s.step <= 3) {
      const [a, b] = influence(c, s.focus)
      const part = sampleCurve(c, 28, a, b)
      this.curve.add(poly(part.map((q) => q.p), kit.sketch, onTop(0.8)))
      const mid = evalCurve(c, (a + b) / 2).p
      const n = spansInfluenced(c, s.focus)
      this.marks.add(label(t(`影响 ${n} 个跨度`, `Moves ${n} span${n === 1 ? "" : "s"}`), onTop(0.1)([mid[0], mid[1] - 14]), "border-primary font-sans text-primary"))
    }

    // Span boundaries: short ticks across the curve.
    const bps = breakpoints(c)
    const spans = knotSpans(c)
    bps.forEach((u, idx) => {
      const q = evalCurve(c, u, spans[Math.min(idx, spans.length - 1)].k)
      const a: V2 = [q.p[0] + q.normal[0] * 4, q.p[1] + q.normal[1] * 4]
      const b: V2 = [q.p[0] - q.normal[0] * 4, q.p[1] - q.normal[1] * 4]
      this.marks.add(poly([a, b], kit.dimension, onTop(0.6)))
      if (s.step === 3 && bps.length <= 10) {
        const off: V2 = [q.p[0] - q.normal[0] * 11, q.p[1] - q.normal[1] * 11]
        this.marks.add(label(fmtKnot(u), onTop(0.1)(off), "border-transparent bg-transparent text-muted-foreground"))
      }
    })
    if (s.step === 3) {
      spans.forEach((sp, idx) => {
        const q = evalCurve(c, (sp.a + sp.b) / 2)
        this.marks.add(label(String(idx + 1), onTop(0.1)([q.p[0] + q.normal[0] * 10, q.p[1] + q.normal[1] * 10]), "border-transparent bg-transparent font-sans text-primary"))
      })
      if (spans.length === 1) this.marks.add(label(t("只有 1 个跨度：贝塞尔曲线", "A single span: a Bézier curve"), onTop(0.1)([0, NOTE_Y]), "border-primary font-sans text-primary"))
    }

    if (s.step === 0) {
      const first = s.pts[0]
      const last = s.pts[s.count - 1]
      // Anchored at their ends (inward), so a narrow view doesn't cut them off.
      this.marks.add(label(t("曲线从首点开始", "The curve starts here"), onTop(0.1)([first[0] - 3, first[1] - 12]), `${MUTED} translate-x-1/2`))
      this.marks.add(label(t("到末点结束", "and ends here"), onTop(0.1)([last[0] + 3, last[1] - 12]), `${MUTED} -translate-x-1/2`))
      if (s.lift !== 0 && s.liftAt > 0 && s.liftAt < s.count - 1) {
        const p = s.pts[s.liftAt]
        const gap = gapTo(s, s.liftAt)
        this.marks.add(label(t(`曲线离 P${s.liftAt} 还有 ${gap.toFixed(1)} mm`, `The curve stays ${gap.toFixed(1)} mm from P${s.liftAt}`), onTop(0.1)([p[0] + 40, p[1]]), "border-primary font-sans text-primary"))
      }
    }
    if (wholeCurve(s)) this.marks.add(label(t("点太少：拉一个点，整条曲线都跟着动", "Too few points: lift one, and the whole curve moves"), onTop(0.1)([0, NOTE_Y]), FAIL))
    if (s.step === 2 && s.degree === 1) this.marks.add(label(t("1 阶：折线，跨度之间是尖角，切线不连续", "Degree 1: a polyline, with sharp corners between spans"), onTop(0.1)([0, NOTE_Y]), FAIL))
    if (s.step === 2 && s.degree === 2) this.marks.add(label(t("2 阶：节点处曲率跳变，曲率梳上有台阶", "Degree 2: the curvature jumps at the knots, steps in the comb"), onTop(0.1)([0, NOTE_Y]), FAIL))
    if (s.step === 2 && s.degree === 5) this.marks.add(label(t("5 阶：更顺，但离控制多边形更远，每个点管得更宽", "Degree 5: smoother, further from the polygon, and each point reaches wider"), onTop(0.1)([0, NOTE_Y]), MUTED))
    if (s.step === 4) this.renderPull()

    // Edit points (Rhino: at the Greville parameters, one per control point).
    const showEdits = s.step === 4
    const g = greville(c)
    this.edits.forEach((h, j) => {
      h.visible = showEdits && j < s.count
      if (!h.visible) return
      const p = evalCurve(c, g[j]).p
      h.position.set(p[0], p[1], 1.2)
      styleHandle(h.element, "edit")
      h.element.title = t("拖动编辑点：曲线会穿过它", "Drag the edit point: the curve passes through it")
    })
    this.v.invalidate()
  }

  private placeHandles() {
    const s = this.state
    const showEdits = s.step === 4
    this.handles.forEach((h, i) => {
      h.visible = i < s.count
      if (!h.visible) return
      const p = s.pts[i]
      h.position.set(p[0], p[1], 1)
      const moved = showEdits && this.before && Math.hypot(p[0] - this.before[i][0], p[1] - this.before[i][1]) > 0.3
      const isEnd = i === 0 || i === s.count - 1
      styleHandle(h.element, isEnd && s.step === 0 ? "end" : "point", s.focus === i || !!moved)
      h.element.title = t(`控制点 P${i}`, `Control point P${i}`)
    })
  }

  /** Step 5: the dips beside a pulled edit point, or how short a pulled control point falls. */
  private renderPull() {
    const s = this.state
    const r = rippleOf(s)
    if (!r) return
    if (s.pullMode === "edit") {
      for (const d of r.dips) this.marks.add(label(t(`反向 ${(-d.d).toFixed(1)} mm`, `${(-d.d).toFixed(1)} mm the other way`), onTop(0.1)([d.at[0], d.at[1] - 10]), r.dip >= RIPPLE_MM ? "border-destructive font-sans text-destructive" : "border-primary font-sans text-primary"))
      if (r.dip >= RIPPLE_MM)
        this.marks.add(
          label(t(`拉过头：两侧反向凹下 ${r.dip.toFixed(1)} mm，曲线起了波纹`, `Pulled too far: it dips ${r.dip.toFixed(1)} mm the other way on both sides, ripples`), onTop(0.1)([0, NOTE_Y]), FAIL),
        )
    } else {
      this.marks.add(dotMesh(onTop(0.15)(r.target), 1.6, this.v.kit.modelDark))
      this.marks.add(label(t("目标", "Target"), onTop(0.1)([r.target[0] + 12, r.target[1] + 4]), MUTED))
      this.marks.add(
        label(t(`只往上走，没有反向的起伏；离目标还差 ${r.miss.toFixed(1)} mm`, `It only rises, nowhere the other way; ${r.miss.toFixed(1)} mm short of the target`), onTop(0.1)([0, NOTE_Y]), "border-primary font-sans text-primary"),
      )
    }
  }

  private renderCircle() {
    const s = this.state
    const kit = this.v.kit
    for (const h of [...this.handles, ...this.edits]) h.visible = false
    const c = quarter(s.weight)
    const smp = sampleCurve(c, 60)
    // The true circle, dashed, for reference.
    this.ghost.add(poly(arc([0, 0], R, 0, Math.PI * 2, 120), kit.construction, onTop(0.01)))
    this.curve.add(poly(c.pts, kit.construction, onTop(0.02)))
    this.curve.add(poly(smp.map((q) => q.p), kit.sketchDefined))
    this.curve.add(comb(smp, s.combScale, kit, { maxTooth: 45 }))
    for (const p of c.pts) this.marks.add(dotMesh(onTop(0.12)(p), 1.6, kit.modelDark))
    this.marks.add(label(`w = ${fmtW(s.weight)}`, onTop(0.1)([R + 6, R + 6]), "border-primary text-primary"))
    this.marks.add(label("w = 1", onTop(0.1)([R + 6, -6]), MUTED))
    this.marks.add(label("w = 1", onTop(0.1)([-6, R + 8]), MUTED))
    const tight = tightest(s.weight)
    if (s.weight === EXACT_W) {
      // The rest of Rhino's circle: three more quarters, 9 control points in all.
      const square: V2[] = [
        [R, 0],
        [R, R],
        [0, R],
        [-R, R],
        [-R, 0],
        [-R, -R],
        [0, -R],
        [R, -R],
        [R, 0],
      ]
      this.ghost.add(poly(square, kit.construction, onTop(0.02)))
      for (const q of [1, 2, 3]) {
        const rot = (p: V2): V2 => {
          const a = (q * Math.PI) / 2
          return [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)]
        }
        this.ghost.add(poly(smp.map((x) => rot(x.p)), kit.sketchThin, onTop(0.03)))
      }
      for (const p of square.slice(0, 8)) if (!(p[0] === R && p[1] >= 0) && !(p[0] === 0 && p[1] === R)) this.ghost.add(dotMesh(onTop(0.12)(p), 1.2, kit.modelDark))
      this.marks.add(label(t("整圆：2 阶 · 9 个控制点 · 4 个跨度", "Full circle: degree 2 · 9 control points · 4 spans"), onTop(0.1)([0, -12]), "border-primary font-sans text-primary"))
    } else if (tight.r < CORNER_MM) {
      const big = s.weight > 1
      this.marks.add(dotMesh(onTop(0.14)(tight.at), 1.4, kit.modelDark))
      if (!big) this.marks.add(dotMesh(onTop(0.14)([tight.at[1], tight.at[0]]), 1.4, kit.modelDark))
      this.marks.add(
        label(
          big
            ? t(`权重太大：曲线被拉到角点上，最小半径只剩 ${tight.r.toFixed(1)} mm，几乎是尖角`, `Weight too big: the curve is pulled onto the corner, its tightest radius ${tight.r.toFixed(1)} mm, nearly a sharp corner`)
            : t(`权重太小：中间被推平，弯挤到两端，最小半径只剩 ${tight.r.toFixed(1)} mm`, `Weight too small: the middle is pushed flat and the bend crowds into the ends, radius ${tight.r.toFixed(1)} mm`),
          onTop(0.1)([0, -12]),
          FAIL,
        ),
      )
    } else if (Math.abs(s.weight - 1) < 0.005) {
      this.marks.add(label(t("权重都是 1：一段抛物线", "All weights 1: a parabola"), onTop(0.1)([0, -12]), MUTED))
    }
    this.v.invalidate()
  }
}

function movedCount(a: V2[], b: V2[]) {
  return a.filter((p, i) => b[i] && Math.hypot(p[0] - b[i][0], p[1] - b[i][1]) > 0.3).length
}

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

export const fmtW = (w: number) => (w === EXACT_W ? "0.707" : w.toFixed(2))

function fmtKnot(u: number) {
  if (u === 0 || u === 1) return String(u)
  return u.toFixed(2).replace(/^0/, "")
}
