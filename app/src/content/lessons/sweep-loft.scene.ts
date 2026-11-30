import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { datumPlane, edgeLine, face, label, line } from "@/three/build"
import { capLoop, ellipsePoints, filletCorner, type V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import { byLocale } from "@/lib/i18n"
import { LessonScene } from "./scene"

/**
 * 1.2.8 「扫掠与放样」.
 * Sweep: a round profile follows a path sketched on the front plane (XZ), straight lines with their two
 * corners rounded, so the bend radius is a number on the sketch. A bend radius no bigger than the profile
 * radius folds the inside of the bend onto itself: the swept solid self-intersects.
 * Loft: square → circle (optionally through a middle circle), then the top section's start point is turned
 * (the loft twists), then a guide curve bends the sides (and the loft fails when it misses the top section).
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point from
 * scratch, so the lesson can jump back as well as on; the `…To` methods act a step out with tweens that
 * stop writing once another step has been entered (`gen`), and the learner's own `set…` cancels the demo's
 * tween of the same quantity.
 */
export type SweepLoftState = {
  step: number
  /** Path corners on the front plane, [x, z]: the start, two bends, the end. */
  path: V2[]
  /** Radius the path's corners are rounded with, mm. */
  bend: number
  /** Profile radius, mm. */
  radius: number
  /** Sweep process, %. */
  sweep: number
  /** Smallest bend radius along the path, mm (a corner whose lines are too short for its rounding gets less). */
  minBend: number
  scrubbed: boolean
  dragged: boolean
  /** The learner turned a failed sweep back into one that builds. */
  fixed: boolean
  /** Loft process, %. */
  loft: number
  loftScrubbed: boolean
  sections: 2 | 3
  /** Diameter of the middle section (three sections), mm. */
  mid: number
  /** Rotation of the top section's start point, degrees. */
  twist: number
  triedTwist: boolean
  /** Guide curve bulge, mm. */
  bulge: number
  triedBulge: boolean
  /** How far the guide curve's top end misses the top section, mm (0: it ends on it). */
  miss: number
}

/** The path: level at Z 20, up a 60 rise over 30, level again; both corners rounded R24. */
const PATH: V2[] = [
  [-60, 20],
  [-15, 20],
  [15, 80],
  [60, 80],
]
export const BEND = 24
export const RADIUS = 7
export const RISE = 60
/** Loft: a 40 square at Z 0 to a ⌀40 circle at Z 60; the middle section when there are three. */
export const LOFT_H = 60
export const SQUARE = 40
export const TOP_D = 40
export const MID_D = 24
/** From here on a twisted loft has nearly collapsed to a point halfway up. */
export const TWIST_COLLAPSE = 150

const N = 64
const ROWS = 48
const OVERVIEW = new THREE.Vector3(150, -230, 140)
/** The loft from the front right, far enough back for a label over its top on a phone (the view cube is up there). */
const LOFT_TARGET = new THREE.Vector3(0, 0, 38)
const LOFT_VIEW = new THREE.Vector3(150, -200, 122).setLength(330).add(LOFT_TARGET)
const TAGS = ["sweep", "radius", "bend", "path", "loft", "twist", "bulge"]
const FAIL = "border-destructive text-destructive font-sans"
const WARN = "border-warning text-warning font-sans"
const QUIET = "border-transparent bg-transparent font-sans text-faint-foreground"

/** The sweep can't be built: somewhere the path bends tighter than the profile reaches in (at equal, the inside pinches to a point). */
export const isTight = (s: Pick<SweepLoftState, "minBend" | "radius">) => s.minBend <= s.radius
/** The guide curve ends off the top section: there is no loft to compute. */
export const guideMisses = (s: Pick<SweepLoftState, "step" | "miss">) => s.step === 5 && s.miss > 0
/** The path's rise: how far its last corner sits above its first, mm. */
export const riseOf = (s: Pick<SweepLoftState, "path">) => Math.round(s.path[3][1] - s.path[0][1])

export const fmt = (n: number) => (n >= 100 ? "∞" : Math.abs(n - Math.round(n)) < 0.05 ? String(Math.round(n)) : n.toFixed(1))

const copyPath = (p: V2[]) => p.map((q) => [...q] as V2)

const initial = (): SweepLoftState => ({
  step: 0,
  path: copyPath(PATH),
  bend: BEND,
  radius: RADIUS,
  sweep: 0,
  minBend: pathOf(PATH, BEND).minBend,
  scrubbed: false,
  dragged: false,
  fixed: false,
  loft: 0,
  loftScrubbed: false,
  sections: 2,
  mid: MID_D,
  twist: 0,
  triedTwist: false,
  bulge: 0,
  triedBulge: false,
  miss: 0,
})

export class SweepLoftScene extends LessonScene<SweepLoftState> {
  private sweepGroup = new THREE.Group()
  private loftGroup = new THREE.Group()
  private front: THREE.Group
  /** Kept across renders: re-creating them mid-drag would drop the pointer capture. */
  private handles: CSS2DObject[] = []
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: SweepLoftState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    this.front = datumPlane(v.kit, "XZ", 150, byLocale("前视基准面 XZ", "Front plane XZ"), [1, -1])
    this.front.position.set(0, 0, 45)
    this.root.add(this.front, this.sweepGroup, this.loftGroup)
    this.handles = PATH.map((_, i) => this.handle(i))
    this.root.add(...this.handles)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = this.state
    const next: SweepLoftState = {
      ...initial(),
      step,
      // What the learner did themselves stays done.
      scrubbed: s.scrubbed,
      dragged: s.dragged,
      fixed: s.fixed,
      loftScrubbed: s.loftScrubbed,
      triedTwist: s.triedTwist,
      triedBulge: s.triedBulge,
    }
    // Step 0 sweeps the profile along; the sweep is there from step 1 on. Step 3 lofts; the loft is there from step 4 on.
    if (step >= 1) next.sweep = 100
    if (step >= 4) next.loft = 100
    this.set(next)
    const v = this.v
    if (step === 0) v.flyTo(OVERVIEW.clone(), new THREE.Vector3(0, 0, 45), 800)
    // The whole path, its profile and the label beside it, on a phone as well.
    else if (step === 1) v.setView("front", { target: new THREE.Vector3(0, 0, 50), distance: 340 })
    // Close on the first bend (the fold is a few millimetres), with room above it for the label.
    else if (step === 2) v.setView("front", { target: new THREE.Vector3(-18, 0, 32), distance: 125 })
    else v.flyTo(LOFT_VIEW.clone(), LOFT_TARGET.clone(), 800)
  }

  // ------------------------------------------------------------ played (show)

  /** A tween of this step only: once another step is entered it stops writing. */
  private tween(tg: string, ms: number, fn: (k: number) => void) {
    const g = this.gen
    this.v.tweens.run(ms, (k) => g === this.gen && fn(k), { tag: tg })
  }

  /** Played: the profile travels along the path to `p` %. */
  sweepTo(p: number, ms = 1800) {
    const from = this.state.sweep
    this.tween("sweep", ms, (k) => this.applySweep(from + (p - from) * k))
  }

  /** Played: the path's corners are rounded with `r`. */
  bendTo(r: number, ms = 1300) {
    const from = this.state.bend
    this.tween("bend", ms, (k) => this.applyBend(from + (r - from) * k))
  }

  /** Played: the path's upper run moves to `h` above the lower one. */
  riseTo(h: number, ms = 1100) {
    const from = copyPath(this.state.path)
    const to = withRise(from, h)
    this.tween("path", ms, (k) => this.applyPath(from.map((p, i) => [p[0] + (to[i][0] - p[0]) * k, p[1] + (to[i][1] - p[1]) * k] as V2)))
  }

  /** Played: the loft grows from the bottom section to `p` %. */
  loftTo(p: number, ms = 1600) {
    const from = this.state.loft
    this.tween("loft", ms, (k) => this.applyLoft(from + (p - from) * k))
  }

  /** Played: the top section's start point turns to `deg`. */
  twistTo(deg: number, ms = 1200) {
    const from = this.state.twist
    this.tween("twist", ms, (k) => this.set({ twist: Math.round(from + (deg - from) * k) }))
  }

  /** Played: the guide curve bows out (or in) by `mm`. */
  bulgeTo(mm: number, ms = 1100) {
    const from = this.state.bulge
    this.tween("bulge", ms, (k) => this.set({ bulge: Math.round((from + (mm - from) * k) * 2) / 2 }))
  }

  // ------------------------------------------------------------ actions (the learner's; each stops the demo of the same quantity)

  setSweep(p: number) {
    this.v.tweens.cancel("sweep")
    this.applySweep(p)
    if (!this.state.scrubbed) this.set({ scrubbed: true })
  }

  setRadius(r: number) {
    this.v.tweens.cancel("radius")
    this.learnerFix(() => this.set({ radius: r }))
  }

  setBend(r: number) {
    this.v.tweens.cancel("bend")
    this.learnerFix(() => this.applyBend(r))
  }

  setRise(h: number) {
    this.v.tweens.cancel("path")
    this.learnerFix(() => this.applyPath(withRise(this.state.path, h)))
  }

  setLoft(p: number) {
    this.v.tweens.cancel("loft")
    this.applyLoft(p)
    if (!this.state.loftScrubbed) this.set({ loftScrubbed: true })
  }

  setSections(n: 2 | 3) {
    this.set({ sections: n })
  }

  setMid(d: number) {
    this.set({ mid: d, sections: 3 })
  }

  setTwist(deg: number) {
    this.v.tweens.cancel("twist")
    this.set({ twist: Math.round(deg), triedTwist: this.state.triedTwist || Math.abs(deg) >= 30 })
  }

  setBulge(mm: number) {
    this.v.tweens.cancel("bulge")
    this.set({ bulge: mm, triedBulge: this.state.triedBulge || Math.abs(mm) >= 4 })
  }

  setMiss(mm: number) {
    this.set({ miss: mm })
  }

  /** A change of the learner's: when it turns a failed sweep into one that builds, the 「修好它」 try is done. */
  private learnerFix(change: () => void) {
    const was = isTight(this.state)
    change()
    if (was && !isTight(this.state) && !this.state.fixed) this.set({ fixed: true })
  }

  private applySweep(p: number) {
    this.set({ sweep: Math.round(Math.max(0, Math.min(100, p))) })
  }

  private applyBend(r: number) {
    const bend = Math.round(r * 2) / 2
    this.set({ bend, minBend: pathOf(this.state.path, bend).minBend })
  }

  private applyPath(path: V2[]) {
    this.set({ path, minBend: pathOf(path, this.state.bend).minBend })
  }

  private applyLoft(p: number) {
    this.set({ loft: Math.round(Math.max(0, Math.min(100, p))) })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const sweepStep = s.step <= 2
    this.sweepGroup.visible = sweepStep
    this.loftGroup.visible = !sweepStep
    this.front.visible = sweepStep
    this.handles.forEach((h, i) => {
      h.visible = s.step === 1 && i > 0
      h.position.set(s.path[i][0], -(s.radius + 2), s.path[i][1])
    })
    if (sweepStep) this.renderSweep()
    else this.renderLoft()
    this.v.invalidate()
  }

  private renderSweep() {
    const s = this.state
    const kit = this.v.kit
    const g = this.sweepGroup
    this.clear(g)
    const shape = pathOf(s.path, s.bend)
    const stations = shape.stations
    const tight = isTight(s)
    // In front of the tube in the front view, so the 2D marks read over it.
    const yFront = -(s.radius + 1)

    // The path (dashed: a sketch used as a path) and the profile at its start, perpendicular to it.
    g.add(line(stations.map(({ p }) => new THREE.Vector3(p[0], 0, p[1])), kit.path))
    if (s.step >= 1) g.add(line(s.path.map(([x, z]) => new THREE.Vector3(x, 0, z)), kit.construction))
    const { p: p0, t: t0 } = stations[0]
    const start = new THREE.Vector3(p0[0], 0, p0[1])
    const n0 = new THREE.Vector3(t0[1], 0, -t0[0])
    g.add(line(ellipsePoints(start, n0, new THREE.Vector3(0, 1, 0), s.radius, s.radius), kit.sketch))
    if (s.step === 0) {
      g.add(label(byLocale("截面", "Profile"), start.clone().add(new THREE.Vector3(-4, 0, s.radius + 7)), QUIET))
      const mid = stations[Math.floor(stations.length * 0.55)].p
      g.add(label(byLocale("路径", "Path"), new THREE.Vector3(mid[0] + 14, 0, mid[1] - 4), QUIET))
    }
    if (s.step === 1) g.add(label(byLocale("截面 ⟂ 路径", "Profile ⟂ path"), new THREE.Vector3(p0[0] - 4, yFront, p0[1] + s.radius + 7), QUIET))

    if (s.sweep > 0) {
      const part = cut(stations, s.sweep / 100)
      const role = tight ? "ghost" : s.step === 0 ? "highlight" : "model"
      g.add(face(tube(part, s.radius), kit, { feature: "sweep", role, edges: false }))
      if (!tight) for (const st of [part[0], part[part.length - 1]]) g.add(edgeLine(rim(st, s.radius), kit))
      // A sweep that can't be built: its outline in the sketch plane, where the inside edge crosses itself.
      if (tight) {
        for (const side of [1, -1]) g.add(line(part.map(({ p, t }) => new THREE.Vector3(p[0] + side * t[1] * s.radius, yFront, p[1] - side * t[0] * s.radius)), kit.sketchThin))
      }
    }

    // The tightest bend, against the profile radius: from step 2 on, and wherever the sweep fails.
    const b = shape.tightest
    if (!b || (s.step !== 2 && !tight)) return
    const c = new THREE.Vector3(b.center[0], yFront, b.center[1])
    const m = new THREE.Vector3(b.mid[0], yFront, b.mid[1])
    const inward = c.clone().sub(m)
    const out = inward.lengthSq() > 1e-6 ? inward.clone().normalize().negate() : new THREE.Vector3(0, 0, -1)
    if (s.step === 2) {
      // The bend's circle (dashed) and its centre; the profile seen edge-on at points along the bend: each reaches
      // in by the profile radius, stopping short of the centre, or crossing over it (and its neighbours) when the bend is too tight.
      if (b.r > 0.05) {
        const ring: THREE.Vector3[] = []
        for (let i = 0; i <= 96; i++) {
          const a = (i / 96) * Math.PI * 2
          ring.push(new THREE.Vector3(c.x + Math.cos(a) * b.r, yFront, c.z + Math.sin(a) * b.r))
        }
        g.add(line(ring, kit.construction))
        for (let i = 0; i <= 6; i++) {
          const p = b.arc[Math.round(((b.arc.length - 1) * i) / 6)]
          const [ux, uz] = unit(p, b.center)
          g.add(line([new THREE.Vector3(p[0] + ux * s.radius, yFront, p[1] + uz * s.radius), new THREE.Vector3(p[0] - ux * s.radius, yFront, p[1] - uz * s.radius)], kit.sketchThin))
        }
      }
      g.add(dot(c, "size-2 rounded-full bg-foreground"))
      g.add(line([m, m.clone().addScaledVector(out, -s.radius)], kit.sketch))
    }
    const text = tight
      ? byLocale(`弯曲半径 R${fmt(b.r)} ${b.r < s.radius ? "<" : "="} 截面半径 R${fmt(s.radius)}：自交`, `Bend radius R${fmt(b.r)} ${b.r < s.radius ? "<" : "="} profile radius R${fmt(s.radius)}: self-intersects`)
      : byLocale(`弯曲半径 R${fmt(b.r)} > 截面半径 R${fmt(s.radius)}`, `Bend radius R${fmt(b.r)} > profile radius R${fmt(s.radius)}`)
    // Above the bend: below it, the subtitles cover the view.
    g.add(label(text, new THREE.Vector3(m.x - 4, yFront, m.z + Math.max(b.r, s.radius) + 14), tight ? FAIL : "font-sans"))
  }

  private renderLoft() {
    const s = this.state
    const kit = this.v.kit
    const g = this.loftGroup
    this.clear(g)
    const secs = this.sections()
    const k = s.loft / 100
    const misses = guideMisses(s)
    // Section sketches and their start points.
    for (const sec of secs) {
      g.add(line([...sec, sec[0]], kit.sketch))
      if (s.step >= 4) g.add(dot(sec[0]))
    }
    if (s.step >= 4) {
      // The line through the start points; in step 5, the guide curve (its top end off the section when it misses).
      const conn: THREE.Vector3[] = []
      for (let i = 0; i <= ROWS; i++) {
        const t = i / ROWS
        const p = this.loftPoint(secs, t, 0)
        if (misses) {
          const r = Math.hypot(p.x, p.y) || 1
          p.x += (p.x / r) * s.miss * t
          p.y += (p.y / r) * s.miss * t
        }
        conn.push(p)
      }
      g.add(line(conn, s.step === 5 ? kit.sketch : kit.path))
      g.add(label(s.step === 5 ? byLocale("引导线", "Guide curve") : byLocale("起点连线", "Line through start points"), conn[Math.round(ROWS * 0.55)].clone().add(new THREE.Vector3(8, 0, 0)), QUIET))
      if (misses) {
        g.add(dot(conn[ROWS], "size-2 rounded-full bg-destructive"))
        g.add(label(byLocale(`引导线差 ${fmt(s.miss)} mm 碰不到顶部截面：放样失败`, `The guide curve misses the top section by ${fmt(s.miss)} mm: the loft fails`), new THREE.Vector3(0, 0, LOFT_H + 16), FAIL))
        return
      }
    }
    if (s.step === 4 && s.twist !== 0) {
      const text =
        Math.abs(s.twist) >= TWIST_COLLAPSE
          ? byLocale(`起点错开 ${s.twist}°：中间几乎收成一点`, `Start points ${s.twist}° apart: the middle all but shrinks to a point`)
          : byLocale(`起点错开 ${s.twist}°：侧面扭了`, `Start points ${s.twist}° apart: the sides twist`)
      g.add(label(text, new THREE.Vector3(0, 0, LOFT_H + 16), Math.abs(s.twist) >= TWIST_COLLAPSE ? FAIL : WARN))
    }
    if (k <= 0) return

    const rows = Math.max(1, Math.round(ROWS * k))
    const pos: number[] = []
    const idx: number[] = []
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j < N; j++) {
        const p = this.loftPoint(secs, i / ROWS, j)
        pos.push(p.x, p.y, p.z)
      }
    }
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < N; j++) {
        const j2 = (j + 1) % N
        idx.push(i * N + j, i * N + j2, (i + 1) * N + j2, i * N + j, (i + 1) * N + j2, (i + 1) * N + j)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const role = s.step === 3 ? "highlight" : "model"
    g.add(face(geo, kit, { feature: "loft", role, edges: false }))
    g.add(face(capLoop(secs[0], true), kit, { feature: "loft", role }))
    const topRow: THREE.Vector3[] = []
    for (let j = 0; j <= N; j++) topRow.push(this.loftPoint(secs, rows / ROWS, j % N))
    g.add(edgeLine(topRow, kit))
    if (k >= 1) g.add(face(capLoop(topRow.slice(0, N)), kit, { feature: "loft", role }))
    // A few rulings make the twist readable.
    for (let j = 0; j < N; j += 8) {
      const r: THREE.Vector3[] = []
      for (let i = 0; i <= rows; i++) r.push(this.loftPoint(secs, i / ROWS, j))
      g.add(edgeLine(r, kit, true))
    }
  }

  /** Sections, each resampled to N points from its start point, counter-clockwise seen from above. */
  private sections(): THREE.Vector3[][] {
    const s = this.state
    const start = THREE.MathUtils.degToRad(-45)
    const bottom = squarePoints(SQUARE, 0)
    const top = circlePoints(TOP_D / 2, LOFT_H, start + THREE.MathUtils.degToRad(s.twist))
    return s.sections === 3 ? [bottom, circlePoints(s.mid / 2, LOFT_H / 2, start), top] : [bottom, top]
  }

  /** Point j at height fraction t: linear between two sections, a smooth quadratic through three; plus the guide's bulge. */
  private loftPoint(secs: THREE.Vector3[][], t: number, j: number) {
    let p: THREE.Vector3
    if (secs.length === 2) p = secs[0][j].clone().lerp(secs[1][j], t)
    else {
      const [a, b, c] = [secs[0][j], secs[1][j], secs[2][j]]
      p = a
        .clone()
        .multiplyScalar(2 * t * t - 3 * t + 1)
        .addScaledVector(b, -4 * t * t + 4 * t)
        .addScaledVector(c, 2 * t * t - t)
    }
    const bulge = this.state.step === 5 ? this.state.bulge : 0
    if (bulge) {
      const r = Math.hypot(p.x, p.y) || 1
      const k = 1 + (bulge * 4 * t * (1 - t)) / r
      p.x *= k
      p.y *= k
    }
    return p
  }

  private handle(i: number) {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = byLocale("拖动路径的拐点", "Drag the path's corner")
    const o = new CSS2DObject(el)
    o.visible = false
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      this.v.tweens.cancel("path")
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (!hit) return
        const path = copyPath(this.state.path)
        const to: V2 = [Math.round(clamp(hit.x, -70, 75)), Math.round(clamp(hit.z, 0, 110))]
        // A corner on top of its neighbour leaves no line to round.
        if (path.some((q, k) => Math.abs(k - i) === 1 && Math.hypot(q[0] - to[0], q[1] - to[1]) < 6)) return
        path[i] = to
        if (!this.state.dragged) this.set({ dragged: true })
        this.learnerFix(() => this.applyPath(path))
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

// ------------------------------------------------------------ the path

/** A rounded corner: its centre, radius, the middle of its arc, and the arc itself. */
type Bend = { center: V2; r: number; mid: V2; arc: V2[] }
/** A point along the path and its unit tangent, on the front plane [x, z]. */
type Station = { p: V2; t: V2 }

/**
 * The path as its sketch draws it: straight lines between the corners, each corner rounded with a tangent
 * arc of radius `bend` (less where the lines beside it are too short to hold it), sampled densely enough to
 * sweep along. `tightest` is the corner with the smallest bend radius (a sharp corner is radius 0).
 */
function pathOf(corners: V2[], bend: number) {
  const pts: V2[] = [corners[0]]
  const bends: Bend[] = []
  const last = corners.length - 1
  for (let i = 1; i < last; i++) {
    const [a, b, c] = [corners[i - 1], corners[i], corners[i + 1]]
    // A corner may use most of an end line, but only its half of a line shared with the other corner.
    const back = dist(a, b) * (i === 1 ? 0.95 : 0.5)
    const fwd = dist(b, c) * (i === last - 1 ? 0.95 : 0.5)
    // filletCorner keeps 2% of the shorter line spare: hand it the share this corner may use.
    const f = filletCorner(toward(b, a, back / 0.98), b, toward(b, c, fwd / 0.98), bend, 40)
    pts.push(...f.pts)
    const u = unit(a, b)
    const v = unit(c, b)
    // No rounding: a straight run is no bend, a point turned back on itself is a sharp one.
    if (f.r > 0) bends.push({ center: f.center, r: f.r, mid: f.pts[Math.floor(f.pts.length / 2)], arc: f.pts })
    else if (u[0] * v[0] + u[1] * v[1] > -0.999) bends.push({ center: b, r: 0, mid: b, arc: [b] })
  }
  pts.push(corners[last])

  // Dense points: straight lines cut every 3 mm or less (the arcs are dense already), no repeats.
  const dense: V2[] = []
  for (const p of pts) {
    const q = dense[dense.length - 1]
    if (q && dist(p, q) < 1e-6) continue
    if (q) {
      const n = Math.ceil(dist(p, q) / 3)
      for (let k = 1; k < n; k++) dense.push([q[0] + ((p[0] - q[0]) * k) / n, q[1] + ((p[1] - q[1]) * k) / n])
    }
    dense.push(p)
  }
  const stations: Station[] = dense.map((p, i) => {
    const a = dense[Math.max(0, i - 1)]
    const b = dense[Math.min(dense.length - 1, i + 1)]
    return { p, t: unit(b, a) }
  })
  let tightest: Bend | null = null
  for (const b of bends) if (!tightest || b.r < tightest.r) tightest = b
  return { stations, tightest, minBend: tightest ? tightest.r : Infinity }
}

/** The path cut at fraction k of its length (the sweep in progress). */
function cut(st: Station[], k: number): Station[] {
  if (k >= 1) return st
  const lens = [0]
  for (let i = 1; i < st.length; i++) lens.push(lens[i - 1] + dist(st[i].p, st[i - 1].p))
  const end = lens[lens.length - 1] * Math.max(0.002, k)
  const out: Station[] = [st[0]]
  for (let i = 1; i < st.length; i++) {
    if (lens[i] < end) {
      out.push(st[i])
      continue
    }
    const f = (end - lens[i - 1]) / Math.max(1e-9, lens[i] - lens[i - 1])
    const a = st[i - 1]
    const b = st[i]
    out.push({ p: [a.p[0] + (b.p[0] - a.p[0]) * f, a.p[1] + (b.p[1] - a.p[1]) * f], t: unit(b.p, a.p) })
    break
  }
  return out
}

/**
 * A round profile of radius r carried along the stations, perpendicular to the path, with flat ends. Where the
 * path bends tighter than r, the rings on the inside of the bend cross each other: the self-intersection, as is.
 * Frame as `sweepEllipse` (binormal +Y, the front plane's normal), so the winding matches.
 */
function tube(st: Station[], r: number, radial = 40) {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const ringAt = ({ p, t }: Station, th: number) => {
    const c = Math.cos(th)
    const sn = Math.sin(th)
    // N = (tz, 0, −tx), B = (0, 1, 0).
    return { x: p[0] + t[1] * c * r, y: sn * r, z: p[1] - t[0] * c * r, nx: t[1] * c, ny: sn, nz: -t[0] * c }
  }
  for (const s of st) {
    for (let j = 0; j <= radial; j++) {
      const v = ringAt(s, (j / radial) * Math.PI * 2)
      pos.push(v.x, v.y, v.z)
      nor.push(v.nx, v.ny, v.nz)
    }
  }
  const row = radial + 1
  for (let i = 0; i < st.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * row + j
      const b = (i + 1) * row + j
      const c = (i + 1) * row + j + 1
      const d = i * row + j + 1
      idx.push(a, d, b, b, d, c)
    }
  }
  for (const [s, sign] of [
    [st[0], -1],
    [st[st.length - 1], 1],
  ] as const) {
    const center = pos.length / 3
    pos.push(s.p[0], 0, s.p[1])
    nor.push(s.t[0] * sign, 0, s.t[1] * sign)
    const start = pos.length / 3
    for (let j = 0; j <= radial; j++) {
      const v = ringAt(s, (j / radial) * Math.PI * 2)
      pos.push(v.x, v.y, v.z)
      nor.push(s.t[0] * sign, 0, s.t[1] * sign)
    }
    for (let j = 0; j < radial; j++) {
      if (sign > 0) idx.push(center, start + j, start + j + 1)
      else idx.push(center, start + j + 1, start + j)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  return g
}

/** The tube's end edge at a station. */
function rim({ p, t }: Station, r: number) {
  const out: THREE.Vector3[] = []
  for (let j = 0; j <= 48; j++) {
    const th = (j / 48) * Math.PI * 2
    out.push(new THREE.Vector3(p[0] + t[1] * Math.cos(th) * r, Math.sin(th) * r, p[1] - t[0] * Math.cos(th) * r))
  }
  return out
}

/** The path with its upper run (the last two corners) `h` above its start. */
function withRise(path: V2[], h: number): V2[] {
  const out = copyPath(path)
  out[2][1] = out[0][1] + h
  out[3][1] = out[0][1] + h
  return out
}

// ------------------------------------------------------------ the loft's sections

function squarePoints(size: number, z: number) {
  const h = size / 2
  const corners = [new THREE.Vector3(h, -h, z), new THREE.Vector3(h, h, z), new THREE.Vector3(-h, h, z), new THREE.Vector3(-h, -h, z)]
  const per = N / 4
  const out: THREE.Vector3[] = []
  for (let c = 0; c < 4; c++) for (let i = 0; i < per; i++) out.push(corners[c].clone().lerp(corners[(c + 1) % 4], i / per))
  return out
}

function circlePoints(r: number, z: number, start: number) {
  const out: THREE.Vector3[] = []
  for (let i = 0; i < N; i++) {
    const a = start + (i / N) * Math.PI * 2
    out.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z))
  }
  return out
}

function dot(p: THREE.Vector3, className = "size-2.5 rounded-full border-2 border-background bg-primary") {
  const el = document.createElement("div")
  el.className = className
  const o = new CSS2DObject(el)
  o.position.copy(p)
  return o
}

const dist = (a: V2, b: V2) => Math.hypot(a[0] - b[0], a[1] - b[1])
/** Unit vector from b to a. */
function unit(a: V2, b: V2): V2 {
  const l = dist(a, b) || 1
  return [(a[0] - b[0]) / l, (a[1] - b[1]) / l]
}
/** The point `d` from `from` towards `to`. */
function toward(from: V2, to: V2, d: number): V2 {
  const u = unit(to, from)
  return [from[0] + u[0] * d, from[1] + u[1] * d]
}
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
