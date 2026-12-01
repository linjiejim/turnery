import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { edgeLine, label, line } from "@/three/build"
import { ease } from "@/three/tween"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import { lineMaterial, surfaceMaterial, tessellate, trackResolution, type Surf } from "./surface-from-curves.patch"

/**
 * 5.2.3 「修剪、分割、缝合与封闭」. Six surfaces that should close a small
 * housing (100 × 60 mm, crowned top) but don't: the front wall stops 0.8 mm
 * short of the top, the right wall sticks up through it, the top's back edge
 * is 0.4 mm short of the back wall, the left wall is 0.004 mm off, and the
 * bottom is missing. Naked edges are drawn thick; a join tolerance decides
 * which gaps count as closed.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md), one repair a step: naked edges → tolerance →
 * extend (then trim) the front → trim the right → match the top's back edge → cap the bottom → join
 * (the volume appears) → split versus trim. `enter(step)` rebuilds the step's start from scratch, so
 * the lesson can jump back as well as on; the demos (`tolTo`, `extendTo`, `trimFront`…) record
 * nothing, and their tweens carry the step's `gen`. Each repair has a way to go wrong, drawn when the
 * learner turns it: an extension short of the gap leaves nothing to trim along, a trim keeping the
 * wrong side, a G1 match rolling the top over a sharp corner, a cap over an opening that isn't planar,
 * a join tolerance under the left wall's offset.
 *
 * Simplified: each seam is modelled as a pair of edges with a known largest
 * gap, rather than by a general edge-matching algorithm.
 */
export type Tool = "extend" | "trim" | "match" | "cap"
export type Problem = "front" | "right" | "back" | "left" | "bottom"
export type CutMode = "none" | "split" | "trim"
/** Which side of the top the right wall's trim keeps. */
export type Keep = "below" | "above"
/** The continuity the match asks for at the top's back edge. */
export type Cont = "G0" | "G1"

/** The steps in order (the lesson's `steps` follow it). */
export const STEP = { edges: 0, tol: 1, extend: 2, trim: 3, match: 4, cap: 5, join: 6, split: 7 } as const

export type TrimState = {
  step: number
  /** Join tolerance, mm. */
  tol: number
  front: "short" | "extended" | "trimmed"
  /** How far the front wall was extended before the trim, mm. */
  ext: number
  right: "long" | "trimmed"
  keep: Keep
  back: "gap" | "matched"
  cont: Cont
  /** A cap was asked for (it fails when the opening isn't planar). */
  bottom: boolean
  /** How far the bottom's front-right corner is lifted off the plane, mm. */
  warp: number
  /** The 试一试 tool, and what the last click did (or why it didn't). */
  tool: Tool
  feedback: { ok: boolean; text: string } | null
  lastChanged: string | null
  /** The problem being looked at (the learner's, or the one being named while step 1 plays). */
  inspecting: Problem | null
  joined: boolean
  cut: CutMode
  // What the learner did themselves (the 试一试 ticks); demos record nothing.
  inspected: Problem[]
  triedLarge: boolean
  selfFixed: Problem[]
  triedSplit: boolean
  triedCutTrim: boolean
}

export const TOLS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2]
export const PROBLEMS: Problem[] = ["front", "right", "back", "left", "bottom"]
/** The tolerance the housing is modelled at, mm: a gap joined only above it is a false join. */
export const MODEL_TOL = 0.01
/** How short the front wall is, how short the top's back edge is, how far the left wall is off (mm). */
export const FRONT_GAP = 0.8
export const BACK_GAP = 0.4
export const LEFT_OFF = 0.004
/** How far the played extend goes, and the most the slider allows (mm). */
export const DEMO_EXT = 5
export const MAX_EXT = 8
export const MAX_WARP = 4

const HX = 50
const HY = 30
const TALL = 36
const ELL = { a: 18, b: 10 }
/**
 * A G1 match onto the back wall: the top's edge has to turn vertical to be tangent to the wall, so
 * over its last ROLL_L mm it rolls over (the second row of control points lifted ROLL_H above the
 * edge). ROLL_V is the share of the top's v before that strip.
 */
const ROLL_L = 14
const ROLL_H = 9
const ROLL_V = 0.8
const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["tol", "ext"]

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
export const zTop = (x: number, y: number) => 26 + 3 * (1 - (x / HX) ** 2) + 2 * (1 - (y / HY) ** 2)

/** Volume under the top over the footprint, mm³ (midpoint rule; the bottom is z = 0). */
export const VOLUME = (() => {
  let v = 0
  const n = 200
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) v += zTop(-HX + (2 * HX * (i + 0.5)) / n, -HY + (2 * HY * (j + 0.5)) / n) * ((2 * HX) / n) * ((2 * HY) / n)
  return v
})()

const initial = (): TrimState => ({
  step: 0,
  tol: 0.001,
  front: "short",
  ext: 0,
  right: "long",
  keep: "below",
  back: "gap",
  cont: "G0",
  bottom: false,
  warp: 0,
  tool: "extend",
  feedback: null,
  lastChanged: null,
  inspecting: null,
  joined: false,
  cut: "none",
  inspected: [],
  triedLarge: false,
  selfFixed: [],
  triedSplit: false,
  triedCutTrim: false,
})

// ------------------------------------------------------------ what each repair did

/** The extension reaches the top (touching counts): there is an intersection to trim along. */
export const frontReaches = (s: TrimState) => s.ext >= FRONT_GAP - 1e-9
/** A trim asked for with an extension short of the gap: the surfaces never meet, nothing to trim along. */
export const frontTrimFailed = (s: TrimState) => s.front === "trimmed" && !frontReaches(s)
export const rightWrongSide = (s: TrimState) => s.right === "trimmed" && s.keep === "above"
export const rolled = (s: TrimState) => s.back === "matched" && s.cont === "G1"
/** A cap over an opening that isn't planar (one corner lifted more than the tolerance). */
export const capFails = (s: TrimState) => s.bottom && s.warp > s.tol + 1e-9
const capped = (s: TrimState) => s.bottom && !capFails(s)
export const allFixed = (s: TrimState) => s.front === "trimmed" && frontReaches(s) && s.right === "trimmed" && s.keep === "below" && s.back === "matched" && s.cont === "G0" && capped(s)

/** The bottom edge's height: the front-right corner lifted by `warp`, the opposite corner not at all. */
const bottomZ = (s: TrimState, x: number, y: number) => s.warp * ((x + HX) / (2 * HX)) * ((HY - y) / (2 * HY))

function frontTop(s: TrimState, x: number) {
  const z = zTop(x, -HY)
  if (s.front === "short") return z - FRONT_GAP
  if (s.front === "trimmed" && frontReaches(s)) return z
  return z - FRONT_GAP + s.ext
}
const frontGap = (s: TrimState) => (s.front === "short" ? FRONT_GAP : s.front === "trimmed" && frontReaches(s) ? 0 : Math.abs(s.ext - FRONT_GAP))

/** The right wall's span at y: all of it while too tall, below the top once trimmed (or the sliver above it, kept by mistake). */
function rightSpan(s: TrimState, y: number): [number, number] {
  if (s.right === "long") return [bottomZ(s, HX, y), TALL]
  return s.keep === "above" ? [zTop(HX, y), TALL] : [bottomZ(s, HX, y), zTop(HX, y)]
}
const topBackY = (s: TrimState) => (s.back === "gap" ? HY - BACK_GAP : HY)

/** The rolled strip of a G1 match, at x, k from where the roll starts (0) to the back edge (1): a cubic in (y, z). */
function rollPoint(x: number, k: number) {
  const y0 = HY - ROLL_L
  const z0 = zTop(x, y0)
  const slope = (-4 * y0) / (HY * HY)
  const zE = zTop(x, HY)
  const P: [number, number][] = [
    [y0, z0],
    [y0 + ROLL_L / 3, z0 + (slope * ROLL_L) / 3],
    [HY, zE + ROLL_H],
    [HY, zE],
  ]
  const w = [(1 - k) ** 3, 3 * (1 - k) ** 2 * k, 3 * (1 - k) * k * k, k ** 3]
  return V(x, w.reduce((a, wi, i) => a + wi * P[i][0], 0), w.reduce((a, wi, i) => a + wi * P[i][1], 0))
}

function topSurf(s: TrimState): Surf {
  const X = (u: number) => -HX + 2 * HX * u
  if (!rolled(s)) {
    const yb = topBackY(s)
    return (u, v) => {
      const x = X(u)
      const y = -HY + (yb + HY) * v
      return V(x, y, zTop(x, y))
    }
  }
  const y0 = HY - ROLL_L
  return (u, v) => {
    const x = X(u)
    if (v > ROLL_V) return rollPoint(x, (v - ROLL_V) / (1 - ROLL_V))
    const y = -HY + (y0 + HY) * (v / ROLL_V)
    return V(x, y, zTop(x, y))
  }
}

type Seam = { id: string; gap: number; edges: THREE.Vector3[][]; problem: Problem | null }

const along = (n: number, f: (k: number) => THREE.Vector3) => Array.from({ length: n + 1 }, (_, i) => f(i / n))

/** Every seam of the would-be body, with its largest gap and the edges that should meet there. */
export function seams(s: TrimState): Seam[] {
  const out: Seam[] = []
  const X = (k: number) => -HX + 2 * HX * k
  const Y = (k: number) => -HY + 2 * HY * k
  const roll = rolled(s)
  // Where the top's side edges still follow the walls (a G1 roll lifts them off near the back).
  const yEnd = roll ? HY - ROLL_L : HY
  const side = (x: number) =>
    along(30, (k) => {
      const y = -HY + (yEnd + HY) * k
      return V(x, y, zTop(x, y))
    })
  out.push({
    id: "top-front",
    problem: "front",
    gap: frontGap(s),
    edges: [along(40, (k) => V(X(k), -HY, zTop(X(k), -HY))), along(40, (k) => V(X(k), -HY, frontTop(s, X(k))))],
  })
  out.push(
    s.right === "long"
      ? { id: "top-right", problem: "right", gap: TALL - zTop(HX, HY), edges: [side(HX), along(30, (k) => V(HX, Y(k), TALL))] }
      : { id: "top-right", problem: null, gap: 0, edges: [side(HX)] },
  )
  // Kept the wrong side: the sliver's top edge hangs in the air.
  if (rightWrongSide(s)) out.push({ id: "right-sliver", problem: "right", gap: Infinity, edges: [along(30, (k) => V(HX, Y(k), TALL))] })
  const yb = topBackY(s)
  out.push({
    id: "top-back",
    problem: "back",
    gap: s.back === "gap" ? BACK_GAP : 0,
    edges: [along(40, (k) => V(X(k), yb, zTop(X(k), yb))), along(40, (k) => V(X(k), HY, zTop(X(k), HY)))],
  })
  out.push({ id: "top-left", problem: "left", gap: LEFT_OFF, edges: [side(-HX)] })
  if (roll)
    for (const x of [-HX, HX])
      out.push({
        id: x < 0 ? "roll-left" : "roll-right",
        problem: "back",
        gap: ROLL_H / 2,
        edges: [
          along(16, (k) => rollPoint(x, k)),
          along(16, (k) => {
            const y = HY - ROLL_L + ROLL_L * k
            return V(x, y, zTop(x, y))
          }),
        ],
      })
  const corners: [string, "front" | "back", "left" | "right", number, number][] = [
    ["front-left", "front", "left", -HX, -HY],
    ["front-right", "front", "right", HX, -HY],
    ["back-right", "back", "right", HX, HY],
    ["back-left", "back", "left", -HX, HY],
  ]
  for (const [id, a, b, x, y] of corners) {
    const z0 = bottomZ(s, x, y)
    // No right wall below the top: the corner is open all the way up.
    if (b === "right" && rightWrongSide(s)) {
      out.push({ id, problem: "right", gap: Infinity, edges: [[V(x, y, z0), V(x, y, TALL)]] })
      continue
    }
    const ha = a === "front" ? frontTop(s, x) : zTop(x, HY)
    const hb = b === "right" ? rightSpan(s, y)[1] : zTop(x, y)
    out.push({
      id,
      problem: a === "front" && frontGap(s) > 0 ? "front" : b === "right" && s.right === "long" ? "right" : b === "left" ? "left" : null,
      gap: Math.max(Math.abs(ha - hb), b === "left" ? LEFT_OFF : 0),
      edges: [[V(x, y, z0), V(x, y, Math.max(ha, hb))]],
    })
  }
  const rect = [V(-HX, -HY, 0), V(HX, -HY, 0), V(HX, HY, 0), V(-HX, HY, 0)].map((p) => p.setZ(bottomZ(s, p.x, p.y)))
  for (let i = 0; i < 4; i++)
    out.push({
      id: `bottom-${i}`,
      problem: "bottom",
      gap: capped(s) ? (i === 3 ? LEFT_OFF : 0) : Infinity,
      edges: [[rect[i], rect[(i + 1) % 4]]],
    })
  return out
}

/** Seams left open at a tolerance. */
export const openSeams = (s: TrimState, tol = s.tol) => seams(s).filter((m) => m.gap > tol + 1e-9)
/** Seams that only close because the tolerance is larger than the modelling tolerance. */
export const fakeSeams = (s: TrimState, tol = s.tol) => seams(s).filter((m) => m.gap > MODEL_TOL + 1e-9 && m.gap <= tol + 1e-9)

/** Where each problem is, for its marker and close-up. */
const SPOTS: Record<Problem, { at: THREE.Vector3; eye: THREE.Vector3 }> = {
  front: { at: V(0, -HY, 28.6), eye: V(55, -165, 95) },
  right: { at: V(HX, 0, 33), eye: V(175, -95, 100) },
  back: { at: V(0, HY, 29), eye: V(-40, 160, 110) },
  left: { at: V(-HX, 0, 14), eye: V(-175, -70, 80) },
  bottom: { at: V(0, 0, 0), eye: V(90, -150, -120) },
}

/** Each step's key view: eye, target. The targets sit low so the housing clears the subtitles. */
const VIEWS: [THREE.Vector3, THREE.Vector3][] = [
  [V(150, -196, 137), V(0, 0, 8)],
  [V(138, -190, 171), V(0, 0, 8)],
  [V(119, -241, 140), V(0, -12, 16)],
  [V(215, -150, 130), V(30, 0, 18)],
  [V(204, 182, 114), V(10, HY - 6, 20)],
  [V(126, -200, -136), V(0, 0, 12)],
  [V(150, -196, 137), V(0, 0, 8)],
  [V(95, -185, 200), V(0, 0, 14)],
]

export class TrimStitchScene extends LessonScene<TrimState> {
  private body = new THREE.Group()
  private marks = new THREE.Group()
  private mat = surfaceMaterial()
  private matChanged = surfaceMaterial()
  private matSolid = surfaceMaterial()
  private matInner = surfaceMaterial()
  private nakedMat: ReturnType<typeof lineMaterial>
  private fakeMat: ReturnType<typeof lineMaterial>
  private faces: THREE.Mesh[] = []
  private markers = new Map<Problem, CSS2DObject>()
  private down: { x: number; y: number } | null = null
  private gridHidden = false
  /** Bumped on every enter(): a demo of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: TrimState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    this.nakedMat = lineMaterial(v, 3.2)
    this.fakeMat = lineMaterial(v, 2.4, true)
    this.own(trackResolution(v, [this.nakedMat, this.fakeMat]))
    this.root.add(this.body, this.marks)
    for (const p of PROBLEMS) {
      const m = this.makeMarker(p)
      this.markers.set(p, m)
      this.root.add(m)
    }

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
    // Looking from below, the grid would sit between the eye and the open bottom.
    this.own(
      v.onCameraChange(() => {
        const below = v.camera.position.z < v.controls.target.z - 5 && v.camera.position.z < 0
        if (below !== this.gridHidden) {
          this.gridHidden = below
          v.showGrid(!below)
        }
      }),
    )
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played: it can jump back as well as on).
    this.gen++
    for (const tag of TAGS) this.v.tweens.cancel(tag)
    const s = this.state
    const tools: Tool[] = ["extend", "trim", "match", "cap"]
    const next: TrimState = {
      ...initial(),
      step,
      tol: step <= STEP.tol ? 0.001 : MODEL_TOL,
      tool: tools[step - STEP.extend] ?? "extend",
      // What the learner did themselves stays done.
      inspected: s.inspected,
      triedLarge: s.triedLarge,
      selfFixed: s.selfFixed,
      triedSplit: s.triedSplit,
      triedCutTrim: s.triedCutTrim,
    }
    if (step > STEP.extend) Object.assign(next, { front: "trimmed", ext: DEMO_EXT })
    if (step > STEP.trim) Object.assign(next, { right: "trimmed", keep: "below" })
    if (step > STEP.match) Object.assign(next, { back: "matched", cont: "G0" })
    if (step > STEP.cap) next.bottom = true
    if (step > STEP.join) next.joined = true
    this.set(next)
    const [eye, at] = VIEWS[step] ?? VIEWS[0]
    this.v.flyTo(eye.clone(), at.clone(), 900)
  }

  // ------------------------------------------------------------ played (demos record nothing)

  /** Light up the problem being named, without flying there. */
  point(p: Problem | null) {
    this.set({ inspecting: p })
  }

  /** Turn the join tolerance through the values in between, to `tol`. */
  tolTo(tol: number, ms = 900) {
    const g = this.gen
    const i0 = Math.max(0, TOLS.indexOf(this.state.tol))
    const i1 = Math.max(0, TOLS.indexOf(tol))
    this.v.tweens.run(
      ms,
      (k) => {
        if (g !== this.gen) return
        const next = TOLS[Math.round(i0 + (i1 - i0) * k)]
        if (next !== this.state.tol) this.set({ tol: next })
      },
      { tag: "tol", ease: ease.linear },
    )
  }

  /** The front wall grows by `ext`, up through the top. */
  extendTo(ext: number, ms = 1000) {
    const g = this.gen
    const from = this.state.front === "short" ? 0 : this.state.ext
    this.set({ front: "extended", lastChanged: "front" })
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ ext: round1(from + (ext - from) * k) }), { tag: "ext" })
  }

  trimFront() {
    if (this.state.front !== "short") this.set({ front: "trimmed", lastChanged: "front" })
  }

  trimRight() {
    this.set({ right: "trimmed", keep: "below", lastChanged: "right" })
  }

  match() {
    this.set({ back: "matched", cont: "G0", lastChanged: "top" })
  }

  cap() {
    this.set({ bottom: true, lastChanged: "bottom" })
  }

  join() {
    this.set({ joined: true })
  }

  cutTo(cut: CutMode) {
    this.set({ cut })
  }

  // ------------------------------------------------------------ the learner's controls

  inspect(p: Problem) {
    const s = this.state
    this.set({ inspecting: p, inspected: s.inspected.includes(p) ? s.inspected : [...s.inspected, p] })
    const spot = SPOTS[p]
    this.v.flyTo(spot.eye.clone(), spot.at.clone(), 800)
  }

  overview() {
    this.set({ inspecting: null })
    const [eye, at] = VIEWS[STEP.edges]
    this.v.flyTo(eye.clone(), at.clone(), 800)
  }

  /** The learner's tolerance: a demo still turning it stops. */
  setTol(tol: number) {
    this.v.tweens.cancel("tol")
    this.set({ tol, triedLarge: this.state.triedLarge || tol >= 0.5 })
  }

  /** Extend the front wall by `ext`, then trim it with the top. */
  setExt(ext: number) {
    this.v.tweens.cancel("ext")
    this.set({ front: "trimmed", ext: clamp(round1(ext), 0, MAX_EXT), lastChanged: "front", feedback: null })
  }

  setKeep(keep: Keep) {
    this.set({ right: "trimmed", keep, lastChanged: "right", feedback: null })
  }

  setCont(cont: Cont) {
    this.set({ back: "matched", cont, lastChanged: "top", feedback: null })
  }

  /** Lift the bottom's front-right corner by `warp`, then cap the opening. */
  setWarp(warp: number) {
    this.set({ bottom: true, warp: clamp(round1(warp), 0, MAX_WARP), lastChanged: "bottom", feedback: null })
  }

  setCut(cut: CutMode) {
    const s = this.state
    this.set({ cut, triedSplit: s.triedSplit || cut === "split", triedCutTrim: s.triedCutTrim || cut === "trim" })
  }

  setTool(tool: Tool) {
    this.set({ tool, feedback: null })
  }

  /** 试一试: put one problem back, to repair it by hand. */
  reset(p: Problem) {
    this.v.tweens.cancel("ext")
    const patch: Partial<TrimState> =
      p === "front" ? { front: "short", ext: 0 } : p === "right" ? { right: "long", keep: "below" } : p === "back" ? { back: "gap", cont: "G0" } : { bottom: false, warp: 0 }
    this.set({ ...patch, feedback: null, lastChanged: null })
  }

  private apply(id: string) {
    const s = this.state
    const no = (text: string) => this.set({ feedback: { ok: false, text } })
    const yes = (patch: Partial<TrimState>, text: string, changed: string, fixed?: Problem) =>
      this.set({ ...patch, feedback: { ok: true, text }, lastChanged: changed, selfFixed: fixed && !s.selfFixed.includes(fixed) ? [...s.selfFixed, fixed] : s.selfFixed })
    switch (s.tool) {
      case "extend":
        if (id === "front" && (s.front === "short" || frontTrimFailed(s)))
          return yes(
            { front: "extended", ext: DEMO_EXT },
            t("前壁延伸到顶面以上，两面相交了。下一步：用顶面把多出来的修剪掉。", "The front wall now reaches past the top, so the two intersect. Next: trim off the excess with the top."),
            "front",
          )
        if (id === "front" && s.front === "extended") return no(t("前壁已经够长了，现在该修剪。", "The front wall is long enough now; it's time to trim."))
        if (id === "top" && s.back === "gap")
          return no(
            t(
              "顶面后边只差 0.4 mm，两条边几乎重合：用「匹配」把顶面的边拉到后壁上，比延伸再修剪干净。",
              "The top's back edge is only 0.4 mm short and almost on the wall's edge: matching it onto the back wall is cleaner than extending and trimming.",
            ),
          )
        return no(t("这个面不短，不用延伸。", "This surface isn't short; it doesn't need extending."))
      case "trim":
        if (id === "front" && s.front === "extended")
          return frontReaches(s)
            ? yes({ front: "trimmed" }, t("以顶面为切割物修剪：前壁的上边现在正好落在顶面上。", "Trimmed with the top as the cutter: the front wall's top edge now lies exactly on the top."), "front", "front")
            : no(t("延伸得不够，前壁还碰不到顶面，没有交线可剪。", "Not extended far enough: the front wall still doesn't reach the top, so there's no intersection to trim along."))
        if (id === "front" && (s.front === "short" || frontTrimFailed(s)))
          return no(t("前壁还没碰到顶面，没有交线可剪。先延伸。", "The front wall doesn't reach the top yet, so there is no intersection to trim along. Extend it first."))
        if (id === "right" && s.right === "long")
          return yes({ right: "trimmed", keep: "below" }, t("右壁高出顶面的部分剪掉了，交线就是新的边。", "The part of the right wall above the top is trimmed off; the intersection is its new edge."), "right", "right")
        return no(t("这里没有多出来的部分可剪。", "There's nothing extra to trim here."))
      case "match":
        if ((id === "top" || id === "back") && s.back === "gap")
          return yes(
            { back: "matched", cont: "G0" },
            t("顶面的后边匹配到后壁的上边：后壁不动，顶面的边被拉过去 0.4 mm。", "The top's back edge is matched onto the back wall's top edge: the wall stays, the top's edge moves 0.4 mm."),
            "top",
            "back",
          )
        if (id === "front" && s.front === "short")
          return no(
            t(
              "前壁的上边整条都差 0.8 mm，匹配会把整条边硬拉过去；延伸再修剪更稳，交线由顶面决定。",
              "The front wall is 0.8 mm short along its whole edge; matching would drag the edge over. Extending and trimming is safer: the top decides the intersection.",
            ),
          )
        return no(t("这里的边没有错开，不用匹配。", "These edges aren't offset; no match needed."))
      case "cap":
        if (capFails(s))
          return no(t("底边不在一个平面上，加盖补不了。先把翘起调回 0。", "The bottom edges aren't in one plane, so a cap can't fill them. Set the lift back to 0 first."))
        if (!s.bottom) return yes({ bottom: true, warp: 0 }, t("底部的洞口在一个平面上，加盖补上了一块平面。", "The opening at the bottom is planar, so capping fills it with a flat face."), "bottom", "bottom")
        return no(t("已经没有平面洞口了。", "There are no planar openings left."))
    }
  }

  private onClick(e: PointerEvent) {
    const s = this.state
    if (s.step < STEP.extend || s.step > STEP.cap) return
    const hit = this.v.pick(e, this.faces, false)
    if (hit) this.apply(hit.object.userData.id as string)
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.clear(this.body)
    this.clear(this.marks)
    this.faces = []
    this.mat.color.copy(tk.model)
    this.matChanged.color.copy(tk.modified)
    this.matSolid.color.copy(tk.model).lerp(tk.good, 0.22)
    this.matInner.color.copy(tk.highlight)
    this.nakedMat.color.copy(tk.bad)
    this.fakeMat.color.copy(tk.warn)

    const holed = s.step === STEP.split && s.cut === "trim"
    const open = openSeams(s)
    const closed = s.joined && open.length === 0 && !holed
    const base = closed ? this.matSolid : this.mat
    const add = (id: string, S: Surf, nu: number, nv: number, mat?: THREE.Material) => {
      const { geo } = tessellate(S, nu, nv)
      const m = new THREE.Mesh(geo, mat ?? (s.step >= STEP.extend && s.lastChanged === id ? this.matChanged : base))
      m.userData = { id }
      this.faces.push(m)
      this.body.add(m)
    }
    const X = (u: number) => -HX + 2 * HX * u
    const Y = (v: number) => -HY + 2 * HY * v
    // Top: a plain patch, or (last step) a ring around the ellipse and the patch inside it.
    if (s.step === STEP.split) this.addCutTop(add)
    else add("top", topSurf(s), 40, 30)
    add(
      "front",
      (u, v) => {
        const x = X(u)
        return V(x, -HY, lerp(bottomZ(s, x, -HY), frontTop(s, x), v))
      },
      30,
      6,
    )
    add(
      "back",
      (u, v) => {
        const x = X(u)
        return V(x, HY, lerp(bottomZ(s, x, HY), zTop(x, HY), v))
      },
      30,
      6,
    )
    add(
      "right",
      (u, v) => {
        const y = Y(u)
        const [lo, hi] = rightSpan(s, y)
        return V(HX, y, lerp(lo, hi, v))
      },
      20,
      6,
    )
    add(
      "left",
      (u, v) => {
        const y = Y(u)
        return V(-HX - LEFT_OFF, y, lerp(bottomZ(s, -HX, y), zTop(-HX, y), v))
      },
      20,
      6,
    )
    if (capped(s)) add("bottom", (u, v) => V(X(u), Y(v), 0), 4, 4)

    // Seams: joined edges thin, open ones thick red, ones closed only by a too-large tolerance dashed orange.
    const openIds = new Set(open.map((m) => m.id))
    const fake = new Set(fakeSeams(s).map((m) => m.id))
    for (const m of seams(s)) {
      for (const e of m.edges) {
        if (openIds.has(m.id)) this.marks.add(line(e, this.nakedMat))
        else if (fake.has(m.id)) this.marks.add(line(e, this.fakeMat))
        else this.body.add(edgeLine(e, kit))
      }
    }
    if (holed) this.marks.add(line(along(96, (k) => this.ellipse(k)), this.nakedMat))

    // What a trim cut off, dashed, while its step is on.
    if (s.step === STEP.extend && s.front === "trimmed" && frontReaches(s) && s.ext > FRONT_GAP + 0.05) {
      const h = (x: number) => zTop(x, -HY) - FRONT_GAP + s.ext
      this.marks.add(line(along(40, (k) => V(X(k), -HY, h(X(k)))), kit.construction))
      for (const x of [-HX, HX]) this.marks.add(line([V(x, -HY, zTop(x, -HY)), V(x, -HY, h(x))], kit.construction))
    }
    if (s.step === STEP.trim && s.right === "trimmed" && s.keep === "below") {
      this.marks.add(line(along(30, (k) => V(HX, Y(k), TALL)), kit.construction))
      for (const y of [-HY, HY]) this.marks.add(line([V(HX, y, zTop(HX, y)), V(HX, y, TALL)], kit.construction))
    }

    // Fake joins get their real gap written beside them.
    if (s.step === STEP.tol)
      for (const m of fakeSeams(s)) {
        if (m.id !== "top-front" && m.id !== "top-back") continue
        const mid = m.edges[0][Math.floor(m.edges[0].length / 2)]
        this.marks.add(label(t(`当成接上了，缝 ${m.gap} mm 还在`, `Counted as joined; the ${m.gap} mm gap is still there`), mid.clone().add(V(0, 0, 6)), "border-warning text-warning font-sans"))
      }

    // Each repair's way of going wrong.
    if (frontTrimFailed(s))
      this.marks.add(label(t("延伸不够：前壁碰不到顶面，没有交线，修剪不了", "Not extended enough: the front wall never meets the top, so there's nothing to trim along"), V(0, -HY, 38), FAIL))
    if (rightWrongSide(s)) this.marks.add(label(t("留错了一侧：右壁只剩顶面以上那一条", "Kept the wrong side: only the strip above the top is left"), V(HX, 0, 44), FAIL))
    if (rolled(s)) this.marks.add(label(t("选了相切 G1：顶面在边上转成竖直，翻卷下去", "Asked for tangency (G1): the top turns vertical at the edge and rolls over"), V(0, HY, 42), FAIL))
    if (capFails(s)) this.marks.add(label(t("洞口不在一个平面上：加盖补不了", "The opening isn't planar: a cap can't fill it"), V(0, 0, -6), FAIL))

    if (closed) this.marks.add(label(t(`封闭实体 · 体积 ${(this.volume() / 1000).toFixed(1)} cm³`, `Closed solid · volume ${(this.volume() / 1000).toFixed(1)} cm³`), V(0, 0, 44), "border-success text-success font-sans"))
    else if (holed) this.marks.add(label(t("开了一个洞：不再封闭，没有体积", "There's a hole: no longer closed, no volume"), V(0, 0, 44), FAIL))
    else if (s.joined) this.marks.add(label(t(`开放的多重曲面：${open.length} 处外露边缘，没有体积`, `Open polysurface: ${open.length} naked edges, no volume`), V(0, 0, 44), FAIL))

    for (const [p, m] of this.markers) {
      m.visible = s.step === STEP.edges
      m.position.copy(SPOTS[p].at)
      m.element.className = markerClass(s.inspecting === p, s.inspected.includes(p))
    }
    this.v.invalidate()
  }

  private ellipse(k: number) {
    const th = 2 * Math.PI * k
    const x = ELL.a * Math.cos(th)
    const y = ELL.b * Math.sin(th)
    return V(x, y, zTop(x, y) + 0.15)
  }

  /** The top split along an ellipse: ring outside, patch inside (gone when trimmed). */
  private addCutTop(add: (id: string, S: Surf, nu: number, nv: number, mat?: THREE.Material) => void) {
    const s = this.state
    const rectHit = (th: number) => {
      const d = V(Math.cos(th), Math.sin(th), 0)
      return Math.min(HX / Math.max(1e-6, Math.abs(d.x)), HY / Math.max(1e-6, Math.abs(d.y)))
    }
    const ring: Surf = (u, v) => {
      const th = 2 * Math.PI * u
      const ex = ELL.a * Math.cos(th)
      const ey = ELL.b * Math.sin(th)
      // March from the ellipse out to the rectangle along the same direction from the centre.
      const dir = Math.atan2(ey, ex)
      const r = rectHit(dir)
      const x = ex + (r * Math.cos(dir) - ex) * v
      const y = ey + (r * Math.sin(dir) - ey) * v
      return V(x, y, zTop(x, y))
    }
    add("top", ring, 96, 10)
    if (s.cut !== "trim") {
      const inner: Surf = (u, v) => {
        const th = 2 * Math.PI * u
        const x = ELL.a * Math.cos(th) * v
        const y = ELL.b * Math.sin(th) * v
        return V(x, y, zTop(x, y))
      }
      add("top-inner", inner, 48, 6, s.cut === "split" ? this.matInner : undefined)
    }
    const curve = along(96, (k) => this.ellipse(k))
    if (s.cut === "none") this.marks.add(line(curve, this.v.kit.sketch))
    else if (s.cut === "split") this.body.add(edgeLine(curve, this.v.kit))
  }

  volume() {
    return VOLUME
  }

  private makeMarker(p: Problem) {
    const el = document.createElement("button")
    el.type = "button"
    el.textContent = String(PROBLEMS.indexOf(p) + 1)
    el.title = t("看看这里", "Look here")
    el.addEventListener("pointerdown", (e) => e.stopPropagation())
    el.addEventListener("click", () => this.inspect(p))
    return new CSS2DObject(el)
  }

  dispose() {
    for (const tag of TAGS) this.v.tweens.cancel(tag)
    this.v.showGrid(true)
    super.dispose()
    for (const m of [this.mat, this.matChanged, this.matSolid, this.matInner, this.nakedMat, this.fakeMat]) m.dispose()
  }
}

function markerClass(active: boolean, done: boolean) {
  const base = "interactive flex size-6 items-center justify-center rounded-full border-2 font-mono text-caption font-medium cursor-pointer transition-shadow hover:ring-4 hover:ring-primary/25"
  if (active) return `${base} border-primary bg-primary text-primary-foreground`
  if (done) return `${base} border-success bg-background text-success`
  return `${base} border-destructive bg-background text-destructive`
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const round1 = (v: number) => Math.round(v * 10) / 10
