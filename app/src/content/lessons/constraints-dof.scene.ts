import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import type { SketchPrimitive } from "@salusoft89/planegcs"
import { datumPlane, label, line, linearDim } from "@/three/build"
import type { V2 } from "@/three/geom"
import { prefersReducedMotion } from "@/three/tween"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import { loadSolver, type Param, type SolveResult, type Solver } from "./constraints-dof.solver"

/**
 * 1.1.2 · 1.1.3 「几何约束与自由度」: a free four-line profile on the top
 * plane, solved live by FreeCAD's sketch solver (planegcs, wasm). Played step
 * by step (docs/specs/2026-11-30-lesson-playback.md): the corners move freely,
 * geometric constraints go on one at a time and the DOF falls, the corner is
 * anchored, two dimensions bring it to 0, one constraint more over-defines it
 * (redundant, then conflicting, then resolved by deleting one), and three
 * schemes for the same rectangle grow three different ways.
 *
 * Steps (0-based): 0 DOF · 1 geometric · 2 position · 3 dimensions · 4 over-defined · 5 design intent.
 * `enter(step)` rebuilds the step's start from scratch, replaying the constraints in the order the
 * lesson adds them, so a jump back lands on the same shape as playing through.
 */
export type ConsId = "h" | "v" | "par" | "perp" | "vr" | "org" | "sym" | "w" | "ht" | "eq" | "top"
export type Scheme = "corner" | "sym" | "ratio"
/** Step 2: how the rectangle is placed. */
export type Anchor = "none" | "org" | "sym"
/** Step 3: what settles the height. */
export type HeightBy = "none" | "ht" | "eq" | "both"

export type DofState = {
  step: number
  solver: "loading" | "ready" | "failed"
  loadMs: number | null
  pts: V2[]
  cons: ConsId[]
  dof: number
  status: SolveResult["status"]
  /** Constraints the solver flags: the conflicting group, or the redundant ones. */
  flagged: ConsId[]
  /** Steps on which the learner dragged a corner. */
  draggedOn: number[]
  /** The learner tried to drag a fully defined sketch. */
  locked: boolean
  /** Step 3's width dimension. */
  dimW: number
  /** Step 4's extra dimension on the top side. */
  dimTop: number
  /** Step 4: the learner deleted a constraint themselves and the sketch solved again. */
  resolved: boolean
  scheme: Scheme
  width: number
  /** Schemes in which the learner changed the width. */
  tried: Scheme[]
}

export const GEO: ConsId[] = ["h", "v", "par", "perp"]
/** Fully defined the way steps 1–3 build it: the start of step 4. */
export const FULL: ConsId[] = [...GEO, "org", "w", "ht"]
export const WIDTH = 60
export const HEIGHT = 40
/** The top dimension that contradicts the width. */
export const TOP_CONFLICT = WIDTH + 10
/** Where steps 0–4 start (step 5 is the design-intent schemes). */
const START: ConsId[][] = [[], [], GEO, [...GEO, "org"], FULL]
const IDS = new Set<string>(["h", "v", "par", "perp", "vr", "org", "sym", "w", "ht", "eq", "top"])

/** A rough, hand-drawn quadrilateral: what a learner sketches before any constraint. */
const FREE: V2[] = [
  [-26, -16],
  [30, -22],
  [24, 20],
  [-20, 14],
]
/** Steps 3–4's fully defined rectangle: lower-left corner on the origin, 60 × 40. */
const RECT: V2[] = [
  [0, 0],
  [WIDTH, 0],
  [WIDTH, HEIGHT],
  [0, HEIGHT],
]
/** The rectangle every design-intent scheme starts from: 60 × 40, centred on the origin. */
const CENTRED: V2[] = [
  [-30, -20],
  [30, -20],
  [30, 20],
  [-30, 20],
]

export function consName(id: ConsId, s: Pick<DofState, "dimW" | "dimTop">): string {
  switch (id) {
    case "h":
      return t("水平：下边", "Horizontal: bottom side")
    case "v":
      return t("竖直：左边", "Vertical: left side")
    case "par":
      return t("平行：上边 ∥ 下边", "Parallel: top ∥ bottom")
    case "perp":
      return t("垂直：右边 ⊥ 下边", "Perpendicular: right ⊥ bottom")
    case "vr":
      return t("竖直：右边", "Vertical: right side")
    case "org":
      return t("重合：左下角 → 原点", "Coincident: lower-left corner → origin")
    case "sym":
      return t("对称：左下角、右上角关于原点", "Symmetric: lower-left and upper-right corners about the origin")
    case "w":
      return t(`尺寸：宽 ${s.dimW}`, `Dimension: width ${s.dimW}`)
    case "ht":
      return t(`尺寸：高 ${HEIGHT}`, `Dimension: height ${HEIGHT}`)
    case "eq":
      return t("相等：左边 = 下边", "Equal: left side = bottom side")
    case "top":
      return t(`尺寸：上边 ${s.dimTop}`, `Dimension: top ${s.dimTop}`)
  }
}

/** Step 4: the constraints of the fully defined set that are gone (deleted to resolve a conflict). */
export function dropped(s: Pick<DofState, "cons">) {
  return FULL.filter((id) => !s.cons.includes(id))
}

/** The three design-intent schemes, all fully defined, all starting as the same 60 × 40 rectangle. */
function schemeSketch(scheme: Scheme, width: number): { cons: SketchPrimitive[]; params: Param[] } {
  const base = GEO.map((id) => prim(id, { dimW: WIDTH, dimTop: TOP_CONFLICT }))
  const params: Param[] = [{ name: "w", value: width, fixed: true }]
  const dimW: SketchPrimitive = { id: "s_w", type: "p2p_distance", p1_id: "p1", p2_id: "p2", distance: "w" }
  const corner: SketchPrimitive[] = [
    { id: "s_x", type: "coordinate_x", p_id: "p1", x: -30 },
    { id: "s_y", type: "coordinate_y", p_id: "p1", y: -20 },
  ]
  if (scheme === "corner") return { params, cons: [...base, ...corner, dimW, { id: "s_h", type: "p2p_distance", p1_id: "p2", p2_id: "p3", distance: HEIGHT }] }
  if (scheme === "sym")
    return {
      params,
      cons: [...base, { id: "s_sym", type: "p2p_symmetric_ppp", p1_id: "p1", p2_id: "p3", p_id: "o" }, dimW, { id: "s_h", type: "p2p_distance", p1_id: "p2", p2_id: "p3", distance: HEIGHT }],
    }
  // Height tied to width by an equation: h = w × 2/3 (a free sketch parameter plus a proportional constraint).
  return {
    params: [...params, { name: "h", value: HEIGHT, fixed: false }],
    cons: [
      ...base,
      ...corner,
      dimW,
      { id: "s_h", type: "p2p_distance", p1_id: "p2", p2_id: "p3", distance: "h" },
      { id: "s_ratio", type: "proportional", param1: "h", param2: "w", ratio: 2 / 3 },
    ],
  }
}

function prim(id: ConsId, s: Pick<DofState, "dimW" | "dimTop">): SketchPrimitive {
  switch (id) {
    case "h":
      return { id, type: "horizontal_l", l_id: "l1" }
    case "v":
      return { id, type: "vertical_l", l_id: "l4" }
    case "par":
      return { id, type: "parallel", l1_id: "l3", l2_id: "l1" }
    case "perp":
      return { id, type: "perpendicular_ll", l1_id: "l2", l2_id: "l1" }
    case "vr":
      return { id, type: "vertical_l", l_id: "l2" }
    case "org":
      return { id, type: "p2p_coincident", p1_id: "p1", p2_id: "o" }
    case "sym":
      return { id, type: "p2p_symmetric_ppp", p1_id: "p1", p2_id: "p3", p_id: "o" }
    case "w":
      return { id, type: "p2p_distance", p1_id: "p1", p2_id: "p2", distance: s.dimW }
    case "ht":
      return { id, type: "p2p_distance", p1_id: "p2", p2_id: "p3", distance: HEIGHT }
    case "eq":
      return { id, type: "equal_length", l1_id: "l4", l2_id: "l1" }
    case "top":
      return { id, type: "p2p_distance", p1_id: "p3", p2_id: "p4", distance: s.dimTop }
  }
}

const Z = 0.05
const v3 = ([x, y]: V2, z = Z) => new THREE.Vector3(x, y, z)
const copy = (pts: V2[]) => pts.map((p) => [...p] as V2)

function initial(): DofState {
  return {
    step: 0,
    solver: "loading",
    loadMs: null,
    pts: copy(FREE),
    cons: [],
    dof: 8,
    status: "ok",
    flagged: [],
    draggedOn: [],
    locked: false,
    dimW: WIDTH,
    dimTop: TOP_CONFLICT,
    resolved: false,
    scheme: "corner",
    width: WIDTH,
    tried: [],
  }
}

export class ConstraintsDofScene extends LessonScene<DofState> {
  private sketch = new THREE.Group()
  private handles: CSS2DObject[] = []
  private solver: Solver | null = null
  private disposed = false
  /** What is drawn: follows state.pts, through a short tween when the solver snaps the shape. */
  private shown: V2[] = copy(FREE)
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0
  /** Where a demo tug started (it puts the corner back there); null when none is running. */
  private tugFrom: V2[] | null = null

  constructor(v: Viewer, emit: (s: DofState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    const plane = datumPlane(v.kit, "XY", 200, t("上视基准面 XY", "Top plane XY"), [1, -1])
    plane.position.set(20, 10, -0.03)
    const dot = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), v.kit.modelDark)
    this.root.add(plane, dot, this.sketch)
    this.handles = [0, 1, 2, 3].map((i) => this.handle(i))
    this.root.add(...this.handles)

    loadSolver().then(
      (s) => {
        if (this.disposed) return s.destroy()
        this.solver = s
        this.set({ solver: "ready", loadMs: Math.round(s.loadMs) })
        // Whatever the step holds by now (a beat may have added a constraint already), solved as if played up to here.
        if (this.state.step === 5) this.solveScheme(true)
        else this.replay(true)
      },
      (err) => {
        console.error("planegcs failed to load", err)
        if (!this.disposed) this.set({ solver: "failed" })
      },
    )
  }

  dispose() {
    this.disposed = true
    this.solver?.destroy()
    this.solver = null
    super.dispose()
  }

  // ------------------------------------------------------------ steps

  enter(step: number) {
    // The step's start, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    this.tugFrom = null
    for (const tag of ["tug", "width"]) this.v.tweens.cancel(tag)
    const s = this.state
    this.state = {
      ...initial(),
      step,
      solver: s.solver,
      loadMs: s.loadMs,
      // What the learner did themselves stays done.
      draggedOn: s.draggedOn,
      tried: s.tried,
      cons: step < 5 ? [...START[step]] : [],
      pts: step === 5 ? copy(CENTRED) : copy(FREE),
    }
    this.set({})
    if (step === 5) this.solveScheme(true)
    else this.replay(true)

    const target = step <= 1 ? new THREE.Vector3(2, 0, 0) : step === 2 ? new THREE.Vector3(12, 6, 0) : step === 5 ? new THREE.Vector3(22, 10, 0) : new THREE.Vector3(30, 14, 0)
    this.v.setView("top", { target, distance: step === 5 ? 350 : step === 2 ? 180 : step <= 1 ? 270 : 290 })
  }

  // ------------------------------------------------------------ actions (panel controls and show beats)

  /** Put one constraint on or take it off (step 1's checkboxes; the show adds them one by one). */
  toggle(id: ConsId, on = true) {
    if (this.state.cons.includes(id) === on) return
    this.setCons(on ? [...this.state.cons, id] : this.state.cons.filter((c) => c !== id))
  }

  /** Step 2: leave the rectangle free, pin its lower-left corner on the origin, or make it symmetric about it. */
  anchor(a: Anchor) {
    const cons = this.state.cons.filter((c) => c !== "org" && c !== "sym")
    this.stopTug()
    this.set({ cons: a === "none" ? cons : [...cons, a], locked: false })
    // Replayed from the hand-drawn start: from the corner-anchored rectangle, “symmetric” would squeeze it thin.
    this.replay(true)
  }

  /** Step 3: the height by its dimension, by “left = bottom”, or by both at once (over-defined). */
  heightBy(x: HeightBy) {
    const cons: ConsId[] = this.state.cons.filter((c) => c !== "ht" && c !== "eq")
    if (x === "ht" || x === "both") cons.push("ht")
    if (x === "eq" || x === "both") cons.push("eq")
    this.setCons(cons)
  }

  /** Step 3: the width dimension's value (adding the dimension if it isn't there yet). */
  setDimW(v: number) {
    const cons = this.state.cons.includes("w") ? this.state.cons : [...this.state.cons, "w" as const]
    this.setCons(cons, { dimW: Math.round(v) })
  }

  /** Step 4: one dimension more, on the top side. Equal to the width it is redundant; anything else conflicts. */
  setTop(v: number) {
    const cons = this.state.cons.includes("top") ? this.state.cons : [...this.state.cons, "top" as const]
    this.setCons(cons, { dimTop: Math.round(v) })
  }

  /** Step 4: resolve the conflict by deleting one constraint of the fully defined set (null: all of them back). */
  dropOne(id: ConsId | null) {
    const cons = FULL.filter((c) => c !== id)
    this.setCons(this.state.cons.includes("top") ? [...cons, "top"] : cons)
  }

  /** The constraint list's delete button. */
  remove(id: ConsId) {
    if (!this.state.cons.includes(id)) return
    const was = this.state.status
    this.setCons(this.state.cons.filter((c) => c !== id))
    if (was === "conflict" && this.state.status === "ok") this.set({ resolved: true })
  }

  /** The learner's scheme: the 60 × 40 start, solved the new way at the width they have. */
  setScheme(scheme: Scheme) {
    this.v.tweens.cancel("width")
    this.set({ scheme, pts: copy(CENTRED) })
    this.solveScheme(true)
  }

  /** The learner's width: a demo still growing it stops. */
  setWidth(width: number) {
    this.v.tweens.cancel("width")
    const w = Math.round(width)
    const tried = w !== WIDTH && !this.state.tried.includes(this.state.scheme) ? [...this.state.tried, this.state.scheme] : this.state.tried
    this.set({ width: w, tried })
    this.solveScheme(false)
  }

  /**
   * Played: pull a corner out and back, as a drag would. An under-defined sketch gives way (through the
   * solver, so the constraints hold); a fully defined one doesn't budge, and the corner shakes.
   */
  tug(index: number, by: V2 = [14, 10], ms = 1500) {
    const s = this.state
    if (!this.solver || s.step === 5 || s.status !== "ok") return
    if (s.dof === 0) return this.shake(index)
    this.stopTug()
    const g = this.gen
    const from = copy(s.pts)
    const cons = s.cons.map((id) => prim(id, s))
    this.tugFrom = from
    this.v.tweens.cancel("snap")
    this.shown = copy(from)
    void this.v.tweens
      .run(
        ms,
        (k) => {
          if (g !== this.gen || this.tugFrom !== from || !this.solver) return
          const b = Math.sin(Math.PI * k)
          const r = this.solver.solve(from, cons, { drag: { index, to: [from[index][0] + by[0] * b, from[index][1] + by[1] * b] } })
          this.state.pts = r.pts
          this.shown = copy(r.pts)
          this.render()
        },
        { tag: "tug" },
      )
      .then(() => {
        if (g !== this.gen || this.tugFrom !== from) return
        this.tugFrom = null
        this.shown = copy(from)
        this.set({ pts: from })
      })
  }

  /** Played: one scheme from its 60 × 40 start, its width then grown to `to`, to see which way it grows. */
  showScheme(scheme: Scheme, to = 90, ms = 1200) {
    const g = this.gen
    this.v.tweens.cancel("width")
    this.set({ scheme, width: WIDTH, pts: copy(CENTRED) })
    this.solveScheme(false)
    void this.v.tweens.run(
      ms,
      (k) => {
        if (g !== this.gen) return
        this.state = { ...this.state, width: Math.round(WIDTH + (to - WIDTH) * k) }
        this.solveScheme(false)
      },
      { tag: "width" },
    )
  }

  private setCons(cons: ConsId[], patch: Partial<DofState> = {}) {
    this.stopTug()
    // Step 4 solves every change from the fully defined 60 × 40, so a conflict always shows that rectangle
    // (not whatever an earlier deletion left), and each deletion shows what it alone leaves.
    const start = this.state.step === 4 ? { pts: copy(RECT) } : {}
    this.set({ ...patch, ...start, cons, locked: false })
    this.solveSketch(true)
  }

  /** A demo tug is cut short: the corner goes back to where it was. */
  private stopTug() {
    const from = this.tugFrom
    if (!from) return
    this.tugFrom = null
    this.v.tweens.cancel("tug")
    this.state.pts = from
    this.shown = copy(from)
  }

  private shake(index: number) {
    if (prefersReducedMotion()) return
    const x = [0, -4, 4, -4, 4, 0].map((d) => ({ transform: `translateX(${d}px)` }))
    this.handles[index].element.animate(x, { duration: 480 })
  }

  // ------------------------------------------------------------ solving

  /** The step's constraints added one at a time from the hand-drawn quadrilateral, the order the lesson adds them. */
  private replay(animate: boolean) {
    if (!this.solver) return this.render()
    const cons = this.state.cons.map((id) => prim(id, this.state))
    let pts = copy(FREE)
    let r = this.solver.solve(pts, [])
    for (let i = 1; i <= cons.length; i++) {
      r = this.solver.solve(pts, cons.slice(0, i))
      pts = r.pts
    }
    this.apply(r, animate)
  }

  private solveSketch(animate: boolean) {
    if (!this.solver) return this.render()
    const r = this.solver.solve(this.state.pts, this.state.cons.map((id) => prim(id, this.state)))
    this.apply(r, animate)
  }

  private solveScheme(animate: boolean) {
    if (!this.solver) return this.render()
    const { cons, params } = schemeSketch(this.state.scheme, this.state.width)
    this.apply(this.solver.solve(this.state.pts, cons, { params }), animate)
  }

  private apply(r: SolveResult, animate: boolean) {
    const flagged = (r.status === "conflict" ? r.conflicting : r.redundant).filter((id): id is ConsId => IDS.has(id))
    this.set({ pts: r.pts, dof: r.dof, status: r.status, flagged })
    const from = copy(this.shown)
    const to = copy(r.pts)
    if (!animate) {
      this.v.tweens.cancel("snap")
      this.shown = to
      return this.render()
    }
    void this.v.tweens.run(
      450,
      (k) => {
        this.shown = from.map((p, i) => [p[0] + (to[i][0] - p[0]) * k, p[1] + (to[i][1] - p[1]) * k] as V2)
        this.render()
      },
      { tag: "snap" },
    )
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    this.clear(this.sketch)
    const p = this.shown
    const loop = [...p, p[0]].map((q) => v3(q))
    const defined = s.solver === "ready" && s.dof === 0 && s.status === "ok"
    this.sketch.add(line(loop, s.status === "conflict" ? kit.sketchThin : defined ? kit.sketchDefined : kit.sketch))

    const flagged = (id: ConsId) => s.flagged.includes(id)
    const tone = (id: ConsId) => (!flagged(id) ? "normal" : s.status === "conflict" ? "conflict" : "redundant")
    if (s.step <= 4) {
      // Constraint glyphs sit just inside each line; dimensions outside.
      const c = centroid(p)
      const along: Record<string, string[]> = { l1: [], l2: [], l3: [], l4: [] }
      const glyphs: { line: keyof typeof along; text: string; id: ConsId }[] = []
      for (const id of s.cons) {
        if (id === "h") glyphs.push({ line: "l1", text: t("水平", "Horizontal"), id })
        if (id === "v") glyphs.push({ line: "l4", text: t("竖直", "Vertical"), id })
        if (id === "vr") glyphs.push({ line: "l2", text: t("竖直", "Vertical"), id })
        if (id === "par") glyphs.push({ line: "l3", text: "∥", id }, { line: "l1", text: "∥", id })
        if (id === "perp") glyphs.push({ line: "l2", text: "⊥", id })
        if (id === "eq") glyphs.push({ line: "l4", text: "=", id }, { line: "l1", text: "=", id })
      }
      for (const g of glyphs) along[g.line].push(g.text)
      const seen: Record<string, number> = { l1: 0, l2: 0, l3: 0, l4: 0 }
      for (const g of glyphs) {
        const i = ["l1", "l2", "l3", "l4"].indexOf(g.line)
        const a = p[i]
        const b = p[(i + 1) % 4]
        const n = along[g.line].length
        const k = seen[g.line]++
        // Spread along the line, at least 9 mm apart where it is short (the glyphs keep their size on screen).
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
        const f = 0.5 + (k - (n - 1) / 2) * Math.min(Math.max(0.2, 9 / len), 0.8 / Math.max(1, n - 1))
        const m: V2 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
        const inward = norm([c[0] - m[0], c[1] - m[1]])
        this.sketch.add(this.glyph(g.text, v3([m[0] + inward[0] * 5, m[1] + inward[1] * 5]), tone(g.id)))
      }
      if (s.cons.includes("org")) this.sketch.add(this.glyph(t("重合", "Coincident"), v3([p[0][0] - 7, p[0][1] - 5]), tone("org")))
      if (s.cons.includes("sym")) {
        this.sketch.add(line([v3(p[0], 0.02), v3(p[2], 0.02)], kit.construction))
        this.sketch.add(this.glyph(t("对称", "Symmetric"), v3([0, 0]), tone("sym")))
      }
      if (s.cons.includes("w")) this.dim(p[0], p[1], [0, -1], 10, `${s.dimW}`, tone("w"))
      if (s.cons.includes("ht")) this.dim(p[1], p[2], [1, 0], 10, `${HEIGHT}`, tone("ht"))
      if (s.cons.includes("top")) this.dim(p[3], p[2], [0, 1], 10, `${s.dimTop}`, tone("top"))
      if (!s.cons.includes("org") && !s.cons.includes("sym"))
        this.sketch.add(label(t("原点", "Origin"), v3([0, 0]), "translate-x-6 border-transparent bg-transparent font-sans text-faint-foreground"))

      // Over-defined: said in the view, under the sketch (the panel says why).
      if (s.status !== "ok") {
        const low = Math.min(...p.map((q) => q[1]))
        const text =
          s.status === "conflict"
            ? t("过定义：约束互相冲突，草图无解", "Over-defined: conflicting constraints, no solution")
            : t("过定义：有一条约束是多余的", "Over-defined: one constraint is redundant")
        const cls = s.status === "conflict" ? "border-destructive text-destructive" : "border-warning text-warning"
        this.sketch.add(label(text, v3([c[0], low - (s.cons.includes("w") ? 26 : 14)]), `${cls} font-sans`))
      }
    } else {
      // Design intent: the starting rectangle stays as a dashed reference.
      this.sketch.add(line([...CENTRED, CENTRED[0]].map((q) => v3(q, 0.02)), kit.construction))
      this.dim(p[0], p[1], [0, -1], s.scheme === "sym" ? 10 : 22, `${s.width}`, "normal")
      const h = p[2][1] - p[1][1]
      this.dim(p[1], p[2], [1, 0], 10, s.scheme === "ratio" ? t(`${Math.round(h)} = 宽 × 2/3`, `${Math.round(h)} = width × 2/3`) : `${HEIGHT}`, "normal")
      if (s.scheme === "sym") {
        this.sketch.add(line([v3(p[0]), v3(p[2])], kit.construction))
        this.sketch.add(this.glyph(t("对称", "Symmetric"), v3([0, 0]), "normal"))
      } else {
        // The corner is dimensioned from the origin: 30 across, 20 down.
        this.sketch.add(line([v3([0, 0]), v3([0, p[0][1]])], kit.construction), line([v3([0, 0]), v3([p[0][0], 0])], kit.construction))
        this.dim(p[0], [0, p[0][1]], [0, -1], 10, `${Math.round(-p[0][0])}`, "normal")
        this.dim(p[0], [p[0][0], 0], [-1, 0], 10, `${Math.round(-p[0][1])}`, "normal")
      }
    }

    const draggable = s.step <= 4 && s.solver === "ready"
    this.handles.forEach((hd, i) => {
      hd.visible = draggable
      hd.position.copy(v3(p[i], 0.1))
      hd.element.className = defined
        ? "interactive size-3 rounded-full border-2 border-foreground bg-background cursor-not-allowed"
        : "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
      hd.element.title = defined ? t("已完全定义：拖不动", "Fully defined: can't be dragged") : t("拖动这个角点", "Drag this corner")
    })
    this.v.invalidate()
  }

  private glyph(text: string, pos: THREE.Vector3, tone: "normal" | "conflict" | "redundant") {
    const el = document.createElement("div")
    el.textContent = text
    const colours =
      tone === "conflict" ? "bg-destructive text-background" : tone === "redundant" ? "bg-warning text-background" : "bg-inverse text-inverse-foreground"
    el.className = `rounded-sm px-1.5 py-px font-sans text-caption whitespace-nowrap ${colours}`
    const o = new CSS2DObject(el)
    o.position.copy(pos)
    return o
  }

  private dim(a: V2, b: V2, dir: V2, off: number, text: string, tone: "normal" | "conflict" | "redundant") {
    const g = linearDim(this.v.kit, v3(a), v3(b), new THREE.Vector3(dir[0], dir[1], 0), off, text)
    const el = (g.userData.label as CSS2DObject).element
    if (tone === "conflict") el.classList.add("border-destructive", "text-destructive")
    if (tone === "redundant") el.classList.add("border-warning", "text-warning")
    this.sketch.add(g)
  }

  private handle(index: number) {
    const el = document.createElement("div")
    const o = new CSS2DObject(el)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      if (!this.solver) return
      this.stopTug()
      if (this.state.dof === 0 && this.state.status === "ok") {
        this.set({ locked: true })
        el.animate([{ transform: "translateX(0)" }, { transform: "translateX(-3px)" }, { transform: "translateX(3px)" }, { transform: "translateX(0)" }], { duration: 240 })
        return
      }
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      this.v.tweens.cancel("snap")
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
      const cons = this.state.cons.map((id) => prim(id, this.state))
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (!hit || !this.solver) return
        const to: V2 = [clamp(hit.x, -90, 110), clamp(hit.y, -80, 90)]
        const r = this.solver.solve(this.state.pts, cons, { drag: { index, to } })
        // Mutate without emitting on every move: the DOF can't change while dragging.
        this.state.pts = r.pts
        this.shown = copy(r.pts)
        if (!this.state.draggedOn.includes(this.state.step)) this.set({ draggedOn: [...this.state.draggedOn, this.state.step] })
        else this.render()
      }
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        this.v.controls.enabled = true
        this.set({ pts: copy(this.state.pts) })
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
    })
    return o
  }
}

function centroid(p: V2[]): V2 {
  return [p.reduce((a, q) => a + q[0], 0) / p.length, p.reduce((a, q) => a + q[1], 0) / p.length]
}
function norm([x, y]: V2): V2 {
  const l = Math.hypot(x, y) || 1
  return [x / l, y / l]
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
