import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { label, line } from "@/three/build"
import { arc, type V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import { addv, bezierSample, cross, dot, g2CornerBlend, length, sampleBezier, scale, sub, unit, type CurveSample } from "./curvature-continuity.bezier"

/**
 * 5.1.3–5.1.5 「曲率梳与 G0 / G1 / G2 连续」: two cubic Béziers on the top
 * plane meeting at a joint. Curvature combs on both; a G0 / G1 / G2 switch
 * that drives curve B's first control points from curve A (like Rhino's
 * MatchCrv); then a rounded rectangle with circular corners (G1) against
 * curvature-continuous blends (G2).
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, so a learner can jump back as well as on; the demo methods (`bendTo`, `swing`,
 * `setMode`, `wiggleA`, `radiusTo`, `cornerTo`) act a step out with tweens that stop writing once
 * another step has been entered (`gen`), and the learner's own setters cancel the demo of the same
 * quantity. What goes wrong is drawn: the corner a G0 joint leaves, the curvature step at a G1 joint,
 * B bent too tightly when a long first leg is matched to G2, and corners too big for the side they sit on.
 */
export type Continuity = "G0" | "G1" | "G2"
export type CornerKind = "arc" | "blend"
type HandleKey = "a0" | "a1" | "a2" | "a3" | "b1" | "b2" | "b3"

export type CurvatureState = {
  step: number
  a: V2[]
  b: V2[]
  mode: Continuity
  combScale: number
  corner: CornerKind
  /** Corner size of the rounded rectangle, mm (the arc's radius; the blend's peak curvature is about 1 / radius). */
  radius: number
  /** Derived at the joint. */
  angleDiff: number
  /** Signed angle from A's end tangent to B's start tangent, degrees (counter-clockwise positive). */
  turn: number
  kA: number
  kB: number
  inflection: boolean
  /** Under G2, somewhere along B the curvature is above KINK_K: bent too tightly (a long first leg matched to G2 does it). */
  kinkB: boolean
  // The learner's own tries (kept across steps; the demo doesn't count).
  madeInflection: boolean
  draggedB: boolean
  slidArm: boolean
  draggedInG2: boolean
  triedArc: boolean
  triedBlend: boolean
}

const A0: V2[] = [
  [-95, -18],
  [-68, 24],
  [-30, 32],
  [0, 12],
]
const B0: V2[] = [
  [0, 12],
  [10, -14],
  [36, -50],
  [88, -62],
]

export const RECT = { w: 150, h: 90, r: 22 }
/** Longest comb tooth drawn, mm: spikes near a cusp would swamp the view. */
const MAX_TOOTH = 70
/** B bent tighter than a 20 mm radius: in this layout only a stretched G2 match does that. */
export const KINK_K = 1 / 20
/** The comb's scale everywhere unless the learner changes it. */
const COMB = 500
const TAGS = ["match", "bend", "turn", "radius"]

const copy = (pts: V2[]) => pts.map((p) => [p[0], p[1]] as V2)
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const rot = (u: V2, deg: number): V2 => {
  const r = THREE.MathUtils.degToRad(deg)
  return [u[0] * Math.cos(r) - u[1] * Math.sin(r), u[0] * Math.sin(r) + u[1] * Math.cos(r)]
}

/** Drive curve B's leading control points from curve A for the chosen continuity. */
export function constrain(a: V2[], bIn: V2[], mode: Continuity): V2[] {
  const b = copy(bIn)
  b[0] = [a[3][0], a[3][1]]
  if (mode === "G0") return b
  const u = unit(sub(a[3], a[2]))
  const n: V2 = [-u[1], u[0]]
  const f = Math.max(4, length(sub(bIn[1], bIn[0])))
  b[1] = addv(b[0], scale(u, f))
  if (mode === "G2") {
    // κA(1) = 2/3 · hA / |a3 − a2|², κB(0) = 2/3 · hB / |b1 − b0|², h = signed distance of the third point from the tangent line.
    const dA = Math.max(1e-6, length(sub(a[3], a[2])))
    const hA = cross(u, sub(a[1], a[2]))
    const hB = hA * (f / dA) ** 2
    const along = dot(sub(bIn[2], bIn[1]), u)
    b[2] = addv(addv(b[1], scale(u, along)), scale(n, hB))
  }
  return b
}

/** Where A's curvature changes sign, or null. */
function inflectionAt(smp: CurveSample[]): V2 | null {
  for (let i = 1; i < smp.length; i++) if (Math.sign(smp[i].k) !== Math.sign(smp[i - 1].k) && Math.abs(smp[i].k) > 1e-5) return smp[i].p
  return null
}

function derive(a: V2[], b: V2[], mode: Continuity) {
  const ea = bezierSample(a, 1)
  const sb = bezierSample(b, 0)
  const turn = THREE.MathUtils.radToDeg(Math.atan2(cross(ea.tangent, sb.tangent), dot(ea.tangent, sb.tangent)))
  // Only a G2 match bends B on its own; a tight start under G0 or G1 is the joint's own curvature step.
  const kinkB = mode === "G2" && sampleBezier(b, 60).some((q) => Math.abs(q.k) > KINK_K)
  return { angleDiff: Math.abs(turn), turn, kA: ea.k, kB: sb.k, inflection: inflectionAt(sampleBezier(a, 60)) !== null, kinkB }
}

/** How far along each side a corner reaches from the corner point: the blend starts bending 1.5 × its size back. */
export const cornerReach = (kind: CornerKind, r: number) => (kind === "arc" ? r : 1.5 * r)
/** Two corners share the short side: they fit while their reaches don't overlap. */
export const cornerFits = (kind: CornerKind, r: number) => 2 * cornerReach(kind, r) <= Math.min(RECT.w, RECT.h) + 1e-6

const initial = (): CurvatureState => {
  const b = constrain(A0, B0, "G0")
  return {
    step: 0,
    a: copy(A0),
    b,
    mode: "G0",
    combScale: COMB,
    corner: "arc",
    radius: RECT.r,
    ...derive(A0, b, "G0"),
    madeInflection: false,
    draggedB: false,
    slidArm: false,
    draggedInG2: false,
    triedArc: false,
    triedBlend: false,
  }
}

export class CurvatureScene extends LessonScene<CurvatureState> {
  private curves = new THREE.Group()
  private combs = new THREE.Group()
  private marks = new THREE.Group()
  private handles = new Map<HandleKey, CSS2DObject>()
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0
  /** Bumped on every new continuity match: only the latest one lands. */
  private matchToken = 0

  constructor(v: Viewer, emit: (s: CurvatureState) => void) {
    super(v, emit, initial())
    v.setGrid(150, 10)
    this.root.add(this.combs, this.curves, this.marks)
    for (const k of ["a0", "a1", "a2", "a3", "b1", "b2", "b3"] as HandleKey[]) {
      const h = this.handle(k)
      this.handles.set(k, h)
      this.root.add(h)
    }
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    this.matchToken++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = this.state
    const base = initial()
    // Step 2 starts from G0 and matches to G1; step 3 starts from G1 and matches to G2.
    const mode: Continuity = step === 3 ? "G1" : "G0"
    this.update({
      ...base,
      step,
      mode,
      b: constrain(A0, B0, mode),
      // What the learner did themselves stays done.
      madeInflection: s.madeInflection,
      draggedB: s.draggedB,
      slidArm: s.slidArm,
      draggedInG2: s.draggedInG2,
      triedArc: s.triedArc,
      triedBlend: s.triedBlend,
    })
    // A phone's view is narrow, and the curves run wide: stand back a little.
    const back = this.v.renderer.domElement.clientWidth < 600 ? 1.35 : 1
    // Framed a little low: the subtitles and the play bar cover the bottom of the view.
    const target = step >= 4 ? new THREE.Vector3(0, -10, 0) : step === 0 ? new THREE.Vector3(-45, -2, 0) : new THREE.Vector3(0, -20, 0)
    this.v.setView("top", { target, distance: (step === 0 ? 260 : step >= 4 ? 440 : 420) * back })
  }

  // ------------------------------------------------------------ played (show)

  /** A tween of this step only: once another step is entered it stops writing. */
  private tween(tag: string, ms: number, fn: (k: number) => void) {
    const g = this.gen
    return this.v.tweens.run(ms, (k) => g === this.gen && fn(k), { tag })
  }

  /** Played: A's second control point moves to height `y` (low enough, the curve gets an inflection). */
  bendTo(y: number, ms = 1100) {
    const from = this.state.a[1][1]
    this.tween("bend", ms, (k) => this.applyBend(from + (y - from) * k))
  }

  /** Played: B's start swings to and fro about the joint: the ends stay together, the corner changes. */
  swing(ms = 1800) {
    const from = this.state.turn
    this.tween("turn", ms, (k) => this.applyTurn(from + 22 * Math.sin(2 * Math.PI * k)))
  }

  /** Played: A's third control point moves up and back; under G2, B's first three points follow. */
  wiggleA(ms = 1600) {
    const from = copy(this.state.a)
    this.tween("bend", ms, (k) => {
      const a = copy(from)
      a[2] = addv(a[2], [0, 16 * Math.sin(Math.PI * k)])
      this.update({ a })
    })
  }

  /** Played: the corners shrink or grow to `r`. */
  radiusTo(r: number, ms = 900) {
    const from = this.state.radius
    this.tween("radius", ms, (k) => this.set({ radius: Math.round(from + (r - from) * k) }))
  }

  /** Played: the corners change kind. */
  cornerTo(corner: CornerKind) {
    this.set({ corner })
  }

  // ------------------------------------------------------------ actions (the learner's, and the match)

  /** Match B to A at the chosen continuity: the switch shows first, then B's control points move into place. */
  setMode(mode: Continuity) {
    const from = copy(this.state.b)
    const to = constrain(this.state.a, from, mode)
    const token = ++this.matchToken
    this.set({ mode })
    this.tween("match", 650, (k) => {
      if (token !== this.matchToken) return
      this.state.b = from.map((p, i) => [p[0] + (to[i][0] - p[0]) * k, p[1] + (to[i][1] - p[1]) * k] as V2)
      this.render()
    }).then(() => {
      // The last frame left B on its constraint; this only refreshes the readouts.
      if (token === this.matchToken) this.update({ mode })
    })
  }

  /** Back to the corner B started with, then the match again (the 「先猜再看」 reveal). */
  replayMatch(mode: Continuity) {
    this.stopMatch()
    const s = this.state
    const u = unit(sub(s.a[3], s.a[2]))
    const b = copy(s.b)
    b[1] = addv(b[0], scale(rot(u, initial().turn), length(sub(b[1], b[0]))))
    this.update({ mode: "G0", b })
    this.setMode(mode)
  }

  setCombScale(combScale: number) {
    this.set({ combScale })
  }

  /** The learner's height for A's second control point: a demo still moving it stops. */
  setBend(y: number) {
    this.v.tweens.cancel("bend")
    const before = this.state.inflection
    this.applyBend(y)
    if (!before && this.state.inflection) this.set({ madeInflection: true })
  }

  private applyBend(y: number) {
    const a = copy(this.state.a)
    a[1] = [a[1][0], clamp(y, -45, 45)]
    this.update({ a })
  }

  /** The learner's angle between the tangents at a G0 joint: a demo still swinging it stops. */
  setTurn(deg: number) {
    this.v.tweens.cancel("turn")
    this.stopMatch()
    this.applyTurn(deg)
  }

  private applyTurn(deg: number) {
    const s = this.state
    const u = unit(sub(s.a[3], s.a[2]))
    const b = copy(s.b)
    b[1] = addv(b[0], scale(rot(u, clamp(deg, -60, 60)), length(sub(b[1], b[0]))))
    this.update({ b })
  }

  /** The length of B's first leg: the tangent stays, the curvature at the joint changes with it. */
  setArm(len: number) {
    this.stopMatch()
    const s = this.state
    const b = copy(s.b)
    const dir = s.mode === "G0" ? unit(sub(b[1], b[0])) : unit(sub(s.a[3], s.a[2]))
    // The third point moves with the first, so B keeps its shape further on.
    const d = scale(dir, clamp(len, 4, 80) - length(sub(b[1], b[0])))
    b[1] = addv(b[1], d)
    b[2] = addv(b[2], d)
    this.update({ b, slidArm: s.slidArm || (s.step === 2 && s.mode === "G1") })
  }

  setCorner(corner: CornerKind) {
    this.set({ corner, triedArc: this.state.triedArc || corner === "arc", triedBlend: this.state.triedBlend || corner === "blend" })
  }

  /** The learner's corner size: a demo still changing it stops. */
  setRadius(r: number) {
    this.v.tweens.cancel("radius")
    this.set({ radius: clamp(Math.round(r), 4, 50) })
  }

  reset() {
    this.stopMatch()
    for (const tg of ["bend", "turn"]) this.v.tweens.cancel(tg)
    this.update({ a: copy(A0), b: constrain(A0, B0, this.state.mode) })
  }

  private stopMatch() {
    this.matchToken++
    this.v.tweens.cancel("match")
  }

  /** Apply the continuity constraint and refresh the joint readouts. */
  private update(patch: Partial<CurvatureState>) {
    const next = { ...this.state, ...patch }
    const b = constrain(next.a, next.b, next.mode)
    this.set({ ...patch, b, ...derive(next.a, b, next.mode) })
  }

  private drag(key: HandleKey, p: V2) {
    // The learner takes over: whatever the demo was moving stops.
    this.stopMatch()
    for (const tg of ["bend", "turn"]) this.v.tweens.cancel(tg)
    const s = this.state
    const a = copy(s.a)
    const b = copy(s.b)
    const patch: Partial<CurvatureState> = {}
    if (key === "a3") {
      // Moving the joint carries both tangent arms with it.
      const d = sub(p, a[3])
      a[3] = p
      a[2] = addv(a[2], d)
      b[1] = addv(b[1], d)
    } else if (key[0] === "a") a[Number(key[1])] = p
    else {
      const i = Number(key[1])
      const u = unit(sub(a[3], a[2]))
      if (i === 1 && s.mode !== "G0") {
        b[1] = addv(b[0], scale(u, Math.max(4, dot(sub(p, b[0]), u))))
        if (s.step === 2) patch.slidArm = true
      } else if (i === 2 && s.mode === "G2") b[2] = addv(b[1], scale(u, dot(sub(p, b[1]), u)))
      else b[i] = p
      patch.draggedB = true
    }
    if (s.mode === "G2" && s.step === 3) patch.draggedInG2 = true
    this.update({ ...patch, a, b })
    if (!s.inflection && this.state.inflection && s.step === 0) this.set({ madeInflection: true })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    this.clear(this.curves)
    this.clear(this.combs)
    this.clear(this.marks)
    const z = 0.05
    const P = (p: V2, dz = z) => new THREE.Vector3(p[0], p[1], dz)
    const quiet = "border-transparent bg-transparent font-sans text-muted-foreground"

    if (s.step >= 4) {
      if (!cornerFits(s.corner, s.radius)) {
        // Too big for the short side: no rounded rectangle to draw, only the box it was meant to round.
        const hw = RECT.w / 2
        const hh = RECT.h / 2
        this.curves.add(line([P([-hw, -hh]), P([hw, -hh]), P([hw, hh]), P([-hw, hh]), P([-hw, -hh])], kit.sketchThin))
        this.marks.add(
          label(
            t("圆角太大：两个角的过渡在短边上重叠，做不出来", "Corners too big: the two on the short side overlap, so it can't be built"),
            new THREE.Vector3(0, 0, 0.1),
            "border-destructive text-destructive font-sans",
          ),
        )
      } else {
        const loop = roundedRectLoop(s.corner, s.radius)
        this.curves.add(line(loop.map((q) => P(q.p)), kit.sketchDefined))
        this.addComb(loop, s.combScale)
        for (const q of loop.filter((x) => x.joint)) this.marks.add(dot3(P(q.p, 0.1), kit))
        const caption = s.corner === "arc" ? t("直线 + 1/4 圆弧：G1", "Line + quarter arc: G1") : t("直线 + G2 混接", "Line + G2 blend")
        this.marks.add(label(caption, new THREE.Vector3(0, -RECT.h / 2 - 8, 0), quiet))
      }
    } else {
      const showB = s.step >= 1
      const curves = showB ? [s.a, s.b] : [s.a]
      for (const pts of curves) {
        const smp = sampleBezier(pts, 90)
        this.curves.add(line(smp.map((q) => P(q.p)), kit.sketchDefined))
        this.curves.add(line(pts.map((q) => P(q, 0.02)), kit.construction))
        this.addComb(smp, s.combScale)
      }
      this.marks.add(label("A", P(addv(s.a[0], [-6, 4])), quiet))
      if (s.step === 0) {
        const at = inflectionAt(sampleBezier(s.a, 90))
        if (at) this.marks.add(label(t("拐点", "Inflection"), P(addv(at, [-4, -4])), "-translate-x-1/2 translate-y-1/2 border-primary text-primary font-sans"))
      }
      if (showB) {
        this.marks.add(label("B", P(addv(s.b[3], [6, 4])), quiet))
        const corner = s.angleDiff > 0.5
        const jump = !corner && s.mode !== "G2" && Math.abs(s.kA - s.kB) >= 2e-4
        const text = corner
          ? t(`接点 · ${s.mode} · 折角 ${s.angleDiff.toFixed(0)}°`, `Joint · ${s.mode} · ${s.angleDiff.toFixed(0)}° corner`)
          : jump
            ? t(`接点 · ${s.mode} · 曲率跳变`, `Joint · ${s.mode} · curvature jumps`)
            : t(`接点 · ${s.mode}`, `Joint · ${s.mode}`)
        // Its right edge by the joint (a phone's view is too narrow for it to stand further left).
        this.marks.add(label(text, P(addv(s.a[3], [-4, -8])), `-translate-x-1/2 ${corner || jump ? "border-warning text-warning" : "border-primary text-primary"}`))
        if (s.kinkB) {
          // Where B bends tightest.
          const smp = sampleBezier(s.b, 60)
          const worst = smp.reduce((m, q) => (Math.abs(q.k) > Math.abs(m.k) ? q : m), smp[0])
          this.marks.add(
            label(
              t("B 弯得太急：梳齿突起一大截", "B bends too tightly: the comb spikes"),
              P(addv(worst.p, scale(worst.normal, Math.sign(worst.k) * 10))),
              "-translate-x-1/2 border-destructive text-destructive font-sans",
            ),
          )
        }
      }
    }

    const driven = (k: HandleKey) => (k === "b1" && s.mode !== "G0") || (k === "b2" && s.mode === "G2")
    for (const [k, h] of this.handles) {
      const isA = k[0] === "a"
      h.visible = s.step < 4 && (isA || s.step >= 1)
      const p = isA ? s.a[Number(k[1])] : s.b[Number(k[1])]
      h.position.set(p[0], p[1], 0.1)
      h.element.className = handleClass(isA, driven(k))
      h.element.title = driven(k)
        ? t(`由 ${s.mode} 约束：只能沿切线方向移动`, `Constrained by ${s.mode}: moves only along the tangent`)
        : k === "a3"
          ? t("拖动接点", "Drag the joint")
          : t("拖动控制点", "Drag the control point")
    }
    this.v.invalidate()
  }

  /** Porcupine plot: a tooth along the normal, length ∝ curvature, on the convex side; the envelope joins the tips. */
  private addComb(smp: CurveSample[], k: number) {
    const kit = this.v.kit
    const teeth: number[] = []
    const tips: THREE.Vector3[] = []
    for (const q of smp) {
      const len = Math.max(-MAX_TOOTH, Math.min(MAX_TOOTH, q.k * k))
      const tip = new THREE.Vector3(q.p[0] - q.normal[0] * len, q.p[1] - q.normal[1] * len, 0.03)
      teeth.push(q.p[0], q.p[1], 0.03, tip.x, tip.y, tip.z)
      tips.push(tip)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(teeth, 3))
    const l = new THREE.LineSegments(g, kit.edgeSoft)
    l.raycast = () => {}
    this.combs.add(l)
    // A jump in curvature shows as consecutive samples at the same point: draw each run separately so the step stays visible.
    let run: THREE.Vector3[] = []
    smp.forEach((q, i) => {
      run.push(tips[i])
      const next = smp[i + 1]
      const split = next && Math.hypot(next.p[0] - q.p[0], next.p[1] - q.p[1]) < 1e-6
      if (split || !next) {
        if (run.length > 1) this.combs.add(line(run, kit.sketchThin))
        run = []
      }
    })
  }

  private handle(key: HandleKey) {
    const el = document.createElement("div")
    const o = new CSS2DObject(el)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (!hit) return
        this.drag(key, [clamp(hit.x, -140, 140), clamp(hit.y, -90, 90)])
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
}

function handleClass(isA: boolean, driven: boolean) {
  const base = "interactive size-3.5 border-2 bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
  if (driven) return `${base} rounded-xs border-primary`
  return `${base} rounded-full ${isA ? "border-primary" : "border-foreground"}`
}

function dot3(p: THREE.Vector3, kit: Viewer["kit"]) {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1.1, 16), kit.modelDark)
  m.position.copy(p)
  return m
}

type LoopSample = CurveSample & { joint?: boolean }

/** A rounded rectangle walked counter-clockwise: lines plus either quarter arcs (G1) or G2 corner blends of size `r`. */
export function roundedRectLoop(kind: CornerKind, r = RECT.r): LoopSample[] {
  const { w, h } = RECT
  const hw = w / 2
  const hh = h / 2
  const corners: { c: V2; din: V2; dout: V2 }[] = [
    { c: [hw, -hh], din: [1, 0], dout: [0, 1] },
    { c: [hw, hh], din: [0, 1], dout: [-1, 0] },
    { c: [-hw, hh], din: [-1, 0], dout: [0, -1] },
    { c: [-hw, -hh], din: [0, -1], dout: [1, 0] },
  ]
  const reach = cornerReach(kind, r)
  const out: LoopSample[] = []
  const pushLine = (p0: V2, p1: V2) => {
    const t = unit(sub(p1, p0))
    const n: V2 = [-t[1], t[0]]
    for (let i = 0; i <= 12; i++) {
      const k = i / 12
      out.push({ p: [p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k], tangent: t, normal: n, k: 0, joint: i === 0 || i === 12 })
    }
  }
  corners.forEach((c, i) => {
    const prev = corners[(i + 3) % 4]
    const start: V2 = addv(prev.c, scale(prev.dout, reach))
    const end: V2 = sub(c.c, scale(c.din, reach))
    pushLine(start, end)
    if (kind === "arc") {
      const centre = addv(end, scale([-c.din[1], c.din[0]], r))
      const a0 = Math.atan2(end[1] - centre[1], end[0] - centre[0])
      arc(centre, r, a0, a0 + Math.PI / 2, 24).forEach((p, j) => {
        const ang = a0 + (Math.PI / 2) * (j / 24)
        const t: V2 = [-Math.sin(ang), Math.cos(ang)]
        out.push({ p, tangent: t, normal: [-t[1], t[0]], k: 1 / r })
      })
    } else sampleBezier(g2CornerBlend(c.c, c.din, c.dout, r), 36).forEach((q) => out.push(q))
  })
  return out
}
