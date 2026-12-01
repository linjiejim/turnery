import * as THREE from "three"
import type { Line2 } from "three/addons/lines/Line2.js"
import { LineMaterial } from "three/addons/lines/LineMaterial.js"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { face, label, line } from "@/three/build"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { lineAngle, projectCircle, screenToWorld, type ScreenEllipse } from "./perspective-ellipses.conic"
import { LessonScene } from "./scene"

/**
 * 6.4.1 「透视与椭圆」: the viewport camera is the eye. A box floats at a known height; the eye moves up
 * and down (the horizon line is always at eye height), the box turns (two vanishing points on the
 * horizon, or one), the lens widens while the eye comes closer (the vanishing points close in until the
 * box's nearest corner is drawn sharper than a right angle), and the eye looks down at it (verticals
 * converge to a third). Then a cylinder: its end ellipses are computed exactly from the camera
 * (perspective-ellipses.conic.ts), and an ellipse hung crooked on the axis reads as an end cut at a
 * slant. Last, five rings on a column: the further a ring is from the horizon, the rounder its ellipse,
 * and drawing that backwards is the common mistake.
 *
 * Every construction line is rebuilt from the real camera whenever it moves, so what is drawn is the
 * true perspective of what is rendered.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point from
 * scratch; the demo methods (`eyeTo`, `yawTo`, `lensTo`, `skewTo`) tween under the step's `gen`, so one from
 * an earlier step never writes into this one; the learner's own setters stop the demo of the same value.
 */
export type Visit = "below" | "through" | "above"

export type PerspState = {
  step: number
  /** Eye height, mm. */
  eye: number
  /** Box turned about the vertical, degrees (0 and 90: a face square to the view). */
  yaw: number
  /** Lens: the camera's vertical field of view, degrees. The eye moves in or out to keep the box the same size in the picture. */
  lens: number
  /** Look at the box (camera pitches) instead of straight ahead. */
  aim: boolean
  /** The vanishing lines are drawn (the vanishing-point step draws them as it names them). */
  vps: boolean
  seen: Visit[]
  oneSeen: boolean
  twoSeen: boolean
  /** Cylinder: turned about the vertical, and tilted from upright, degrees. */
  cylYaw: number
  cylTilt: number
  /**
   * Your ellipse on the cylinder's visible end: how far its minor axis is turned off the true one, degrees
   * (a line, so ±180° is the same answer; the handle keeps the end it was dragged by).
   */
  skew: number
  /** Angle between your minor axis and the true one on the last release of the handle, degrees. */
  err: number | null
  /** The cylinder's axis and the true minor axes are drawn. */
  revealed: boolean
  /** Poses where the learner's ellipse landed within tolerance. */
  matched: string[]
  /** Rings: degree labels. */
  degShown: boolean
  /** Rings drawn backwards: the one nearest the horizon roundest, the furthest flattest. */
  flip: boolean
}

/** The steps, by what they show. */
export const STEP = { horizon: 0, vp: 1, lens: 2, three: 3, cylinder: 4, rings: 5 } as const
const isBox = (step: number) => step <= STEP.three

/** The box: 120 × 80 × 80 mm, floating from z = 70 to 150 (as if on a glass shelf). */
export const BOX = { hx: 60, hy: 40, hz: 40, z: 110 }
export const BOX_BOTTOM = BOX.z - BOX.hz
export const BOX_TOP = BOX.z + BOX.hz
/** Eye distance from the box at the normal lens, and from the column, mm. */
const DIST = 480
/**
 * The lens step frames the box smaller (as if from 800 mm at the normal lens), so that the corner which
 * fails, about 45° off the line of sight, is still above the subtitles when it does.
 */
const LENS_DIST = 800
const RING_DIST = 320
/** The lesson's normal lens (vertical field of view), degrees: a normal-to-wide lens, so vanishing points come near the picture. */
export const FOV = 50
/** Rings on the column, mm. */
export const RINGS = [40, 85, 130, 175, 220]
export const COLUMN = { r: 30, z0: 20, z1: 240, mid: 130 }
const CYL = { r: 34, len: 130, z: 110 }
/** Within this angle your minor axis counts as on the true one, degrees. */
export const TOL = 4
/** Tweened by the demo; cancelled when the step changes. */
const TWEENS = ["eye", "yaw", "lens", "skew"]

export const visitOf = (eye: number): Visit => (eye < BOX_BOTTOM ? "below" : eye > BOX_TOP ? "above" : "through")

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const deg = THREE.MathUtils.degToRad
const lerp = THREE.MathUtils.lerp

/** Camera pitch, degrees, positive looking down. */
export const pitchOf = (s: Pick<PerspState, "aim" | "eye" | "step">) =>
  s.step === STEP.rings ? THREE.MathUtils.radToDeg(Math.atan((s.eye - COLUMN.mid) / RING_DIST)) : s.aim ? THREE.MathUtils.radToDeg(Math.atan((s.eye - BOX.z) / DIST)) : 0

/** How far the eye is from the box for a lens, mm: the wider the lens, the closer, so the box stays the same size in the picture. */
export const distOf = (lens: number) => (LENS_DIST * Math.tan(deg(FOV / 2))) / Math.tan(deg(lens / 2))

/** Where the eye is and what it looks at, for the box steps and the rings. */
function eyeOf(s: Pick<PerspState, "step" | "eye" | "lens" | "aim">) {
  const ring = s.step === STEP.rings
  const z = ring ? COLUMN.mid : BOX.z
  const pos = V(0, -(ring ? RING_DIST : s.step === STEP.lens ? distOf(s.lens) : DIST), s.eye)
  const target = ring || s.aim ? V(0, 0, z) : V(0, 0, s.eye)
  return { pos, target }
}

/** The box's corners, `sx`, `sy`, `sz` each ±1. */
function boxCorner(yawDeg: number, sx: number, sy: number, sz: number) {
  const y = deg(yawDeg)
  return V(0, 0, BOX.z + sz * BOX.hz)
    .addScaledVector(V(Math.cos(y), Math.sin(y), 0), sx * BOX.hx)
    .addScaledVector(V(-Math.sin(y), Math.cos(y), 0), sy * BOX.hy)
}

/**
 * The box's nearest corner as drawn: the angle between the two horizontal edges that meet there, in the
 * picture, for the top and the bottom face (the sharper of the two), and where that corner is. A right
 * angle on a horizontal face is drawn under 90° once its corner falls outside the circle whose diameter
 * joins the two vanishing points: the closer they are, the smaller that circle.
 */
export function nearCorner(s: Pick<PerspState, "step" | "eye" | "lens" | "aim" | "yaw">) {
  const { pos, target } = eyeOf(s)
  const cam = new THREE.PerspectiveCamera(s.lens, 1, 1, 100000)
  cam.up.set(0, 0, 1)
  cam.position.copy(pos)
  cam.lookAt(target)
  cam.updateMatrixWorld()
  const ring: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]
  let best = { angle: 180, at: V(0, 0, 0) }
  for (const sz of [-1, 1]) {
    const [sx, sy] = ring.reduce((a, b) => (boxCorner(s.yaw, ...b, sz).distanceTo(pos) < boxCorner(s.yaw, ...a, sz).distanceTo(pos) ? b : a))
    const p = boxCorner(s.yaw, sx, sy, sz)
    const o = p.clone().project(cam)
    const a = boxCorner(s.yaw, -sx, sy, sz).project(cam).sub(o)
    const b = boxCorner(s.yaw, sx, -sy, sz).project(cam).sub(o)
    const angle = THREE.MathUtils.radToDeg(new THREE.Vector2(a.x, a.y).angleTo(new THREE.Vector2(b.x, b.y)))
    if (angle < best.angle) best = { angle, at: p }
  }
  return best
}

/** The lens step's failure: the nearest corner drawn sharper than a right angle. */
export const cornerTooSharp = (s: PerspState) => s.step === STEP.lens && nearCorner(s).angle < 90

/** Your minor axis off the true one, as a line: degrees in (−90, 90]. */
export const skewOf = (s: Pick<PerspState, "skew">) => {
  let d = ((s.skew % 180) + 180) % 180
  if (d > 90) d -= 180
  return d
}

/** Unit axis of the cylinder from its two angles. */
const cylAxis = (yaw: number, tilt: number) => V(Math.sin(deg(tilt)) * Math.cos(deg(yaw)), Math.sin(deg(tilt)) * Math.sin(deg(yaw)), Math.cos(deg(tilt)))

const initial = (): PerspState => ({
  step: 0,
  eye: 200,
  yaw: 25,
  lens: FOV,
  aim: false,
  vps: true,
  seen: [],
  oneSeen: false,
  twoSeen: false,
  cylYaw: 35,
  cylTilt: 65,
  skew: 0,
  err: null,
  revealed: false,
  matched: [],
  degShown: false,
  flip: false,
})

export class PerspectiveScene extends LessonScene<PerspState> {
  private model = new THREE.Group()
  private guides = new THREE.Group()
  private fov0: number
  private sig = ""
  private mats: LineMaterial[] = []
  private hl = this.lm(2)
  private vp1 = this.lm(1.4)
  private vp2 = this.lm(1.4)
  private vp3 = this.lm(1.4)
  private ellipseMat = this.lm(2.2)
  private hiddenMat = this.lm(1.6, true)
  private guessMat = this.lm(2.4)
  private badMat = this.lm(2.4)
  private minorMat = this.lm(2.4)
  private axisMat = this.lm(1.4, true)
  /** The visible end's ellipse, from the last construction: the handle turns your line about it. */
  private ell: ScreenEllipse | null = null
  private handle: CSS2DObject
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: PerspState) => void) {
    super(v, emit, initial())
    this.fov0 = v.camera.fov
    this.applyFov(FOV)
    v.showGrid(false)
    this.handle = this.makeHandle()
    this.root.add(this.model, this.guides, this.handle)
    this.own(
      v.onFrame(() => {
        const c = v.camera
        const sig = [c.position.x, c.position.y, c.position.z, c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w, c.fov].map((n) => n.toFixed(4)).join() + `${v.size.w}x${v.size.h}`
        if (sig === this.sig) return false
        this.sig = sig
        this.construct()
        return true
      }),
    )
  }

  private lm(width: number, dashed = false) {
    const m = new LineMaterial({ linewidth: width, worldUnits: false, dashed, dashSize: 6, gapSize: 4, depthTest: false, transparent: true })
    this.mats.push(m)
    return m
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    const v = this.v
    for (const tag of TWEENS) v.tweens.cancel(tag)
    v.tweens.cancel("camera")
    const s = this.state
    const next: PerspState = {
      ...initial(),
      step,
      // What the learner did themselves stays done.
      seen: s.seen,
      oneSeen: s.oneSeen,
      twoSeen: s.twoSeen,
      matched: s.matched,
    }
    if (step === STEP.horizon) Object.assign(next, { eye: 200, yaw: 25 })
    // The vanishing lines are drawn as the step names them.
    if (step === STEP.vp) Object.assign(next, { eye: 210, yaw: 25, vps: false })
    // Turned to 40°, both vanishing points come into the picture as the lens widens.
    if (step === STEP.lens) Object.assign(next, { eye: 210, yaw: 40 })
    if (step === STEP.three) Object.assign(next, { eye: 230, yaw: 30 })
    // The ellipse starts hung crooked; the step hangs it on the axis.
    if (step === STEP.cylinder) Object.assign(next, { skew: 50 })
    if (step === STEP.rings) Object.assign(next, { eye: COLUMN.mid, aim: true })
    v.controls.enabled = step === STEP.cylinder
    this.state = next
    this.applyFov(next.lens)
    this.set({})
    if (step === STEP.cylinder) v.flyTo(V(-170, -430, 290), V(0, 0, CYL.z), 900)
    else this.place(900)
  }

  // ------------------------------------------------------------ played (the step's demo)

  /** A demo tween: tagged by what it turns, and silent once the step has changed. */
  private tween(tag: string, ms: number, fn: (k: number) => void) {
    const g = this.gen
    return this.v.tweens.run(ms, (k) => g === this.gen && fn(k), { tag })
  }

  /** Played: the eye rises or sinks to `eye`. */
  eyeTo(eye: number, ms = 1000) {
    const from = this.state.eye
    this.tween("eye", ms, (k) => this.applyEye(lerp(from, eye, k)))
  }

  /** Played: the box turns to `yaw`. */
  yawTo(yaw: number, ms = 1200) {
    const from = this.state.yaw
    this.tween("yaw", ms, (k) => this.set({ yaw: lerp(from, yaw, k) }))
  }

  /** Played: the lens widens or narrows to `lens`, the eye following in or out. */
  lensTo(lens: number, ms = 1400) {
    const from = this.state.lens
    this.tween("lens", ms, (k) => this.applyLens(lerp(from, lens, k)))
  }

  /** Played: your ellipse turns to `skew` off the true one. */
  skewTo(skew: number, ms = 1200) {
    const from = this.state.skew
    this.tween("skew", ms, (k) => this.set({ skew: lerp(from, skew, k) }))
  }

  /** Played: draw the vanishing lines. */
  showVps() {
    this.set({ vps: true })
  }

  // ------------------------------------------------------------ actions (the learner's own, and the demo's where nothing tweens)

  setEye(eye: number) {
    this.v.tweens.cancel("eye")
    const s = this.state
    const seen = s.step === STEP.horizon && !s.seen.includes(visitOf(eye)) ? [...s.seen, visitOf(eye)] : s.seen
    this.set({ seen })
    this.applyEye(eye)
  }

  private applyEye(eye: number) {
    this.set({ eye })
    this.place(0)
  }

  setYaw(yaw: number) {
    this.v.tweens.cancel("yaw")
    const s = this.state
    this.set({ yaw, vps: true, oneSeen: s.oneSeen || yaw <= 1 || yaw >= 89, twoSeen: s.twoSeen || (yaw >= 15 && yaw <= 75) })
  }

  setLens(lens: number) {
    this.v.tweens.cancel("lens")
    this.applyLens(lens)
  }

  private applyLens(lens: number) {
    this.set({ lens })
    this.place(0)
  }

  setAim(aim: boolean) {
    this.set({ aim })
    this.place(700)
  }

  setCylinder(cylYaw: number, cylTilt: number) {
    this.set({ cylYaw, cylTilt, err: null })
  }

  setSkew(skew: number) {
    this.v.tweens.cancel("skew")
    this.set({ skew, err: null })
  }

  reveal() {
    this.set({ revealed: true })
  }

  showDegrees() {
    this.set({ degShown: true })
  }

  setFlip(flip: boolean) {
    this.set({ flip })
  }

  private applyFov(lens: number) {
    const cam = this.v.camera
    if (cam.fov === lens) return
    cam.fov = lens
    cam.updateProjectionMatrix()
    this.v.invalidate()
  }

  /** Put the camera at the eye: straight ahead, or looking at the box / column. */
  private place(ms: number) {
    const s = this.state
    if (s.step === STEP.cylinder) return
    this.applyFov(s.lens)
    const { pos, target } = eyeOf(s)
    this.v.flyTo(pos, target, ms)
  }

  // ------------------------------------------------------------ model

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.hl.color.copy(tk.defined)
    this.vp1.color.copy(tk.highlight)
    this.vp2.color.copy(tk.modified)
    this.vp3.color.copy(tk.good)
    this.ellipseMat.color.copy(tk.highlight)
    this.hiddenMat.color.copy(tk.highlight)
    this.guessMat.color.copy(tk.modified)
    this.badMat.color.copy(tk.bad)
    this.minorMat.color.copy(tk.highlight)
    this.axisMat.color.copy(tk.defined)
    this.clear(this.model)
    if (isBox(s.step)) {
      const g = new THREE.BoxGeometry(BOX.hx * 2, BOX.hy * 2, BOX.hz * 2)
      g.rotateZ(deg(s.yaw))
      g.translate(0, 0, BOX.z)
      this.model.add(face(g, kit, { feature: "box" }))
    } else if (s.step === STEP.cylinder) {
      const a = cylAxis(s.cylYaw, s.cylTilt)
      const g = new THREE.CylinderGeometry(CYL.r, CYL.r, CYL.len, 72, 1)
      g.rotateX(Math.PI / 2)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), a))
      g.translate(0, 0, CYL.z)
      this.model.add(face(g, kit, { feature: "cylinder" }))
    } else {
      // An open tube, so its rims don't read as extra rings.
      const g = new THREE.CylinderGeometry(COLUMN.r, COLUMN.r, COLUMN.z1 - COLUMN.z0, 72, 1, true)
      g.rotateX(Math.PI / 2)
      g.translate(0, 0, (COLUMN.z0 + COLUMN.z1) / 2)
      this.model.add(face(g, kit, { feature: "column", role: "ghost", edges: false }))
    }
    this.construct()
  }

  // ------------------------------------------------------------ construction (camera dependent)

  private construct() {
    const v = this.v
    const cam = v.camera
    cam.updateMatrixWorld()
    for (const m of this.mats) m.resolution.set(v.size.w, v.size.h)
    this.clear(this.guides)
    const s = this.state
    this.handle.visible = false
    if (isBox(s.step)) this.boxGuides()
    else if (s.step === STEP.cylinder) this.cylinderGuides()
    else this.ringGuides()
    v.invalidate()
  }

  private add(o: THREE.Object3D) {
    if ((o as Line2).isLine2) o.renderOrder = 3
    this.guides.add(o)
  }

  private forward() {
    return this.v.forward(new THREE.Vector3())
  }

  /** The horizon: the image of the horizontal plane through the eye. */
  private horizon(name: string) {
    const cam = this.v.camera
    const f = this.forward()
    const fh = V(f.x, f.y, 0)
    if (fh.lengthSq() < 1e-6) return
    fh.normalize()
    const right = V(fh.y, -fh.x, 0)
    const mid = cam.position.clone().addScaledVector(fh, 8000)
    this.add(line([mid.clone().addScaledVector(right, -80000), mid.clone().addScaledVector(right, 80000)], this.hl))
    // At the right edge of the picture, under the line: the overlay holds the top left, and the
    // vanishing points' tags sit on the line or above it.
    const v = this.v
    const { w, h } = v.size
    const y = v.project(mid).y
    if (y < 0 || y > h) return
    // High in the picture, clear of the view cube and the home button in the top right corner.
    const x = y < 260 ? w - 100 : w - 12
    const tagEl = label(name, screenToWorld(cam, w, h, x, y, cam.position.clone().addScaledVector(this.forward(), 1000)), "border-transparent bg-background/80 font-sans font-medium text-foreground")
    tagEl.center.set(1, -0.7)
    this.add(tagEl)
  }

  private boxGuides() {
    const s = this.state
    this.horizon(t(`视平线 · 眼高 ${Math.round(s.eye)} mm`, `Horizon line · eye height ${Math.round(s.eye)} mm`))
    if (s.step === STEP.horizon || !s.vps) return
    const cam = this.v.camera
    const f = this.forward()
    const yaw = deg(s.yaw)
    const ex = V(Math.cos(yaw), Math.sin(yaw), 0)
    const ey = V(-Math.sin(yaw), Math.cos(yaw), 0)
    const ez = V(0, 0, 1)
    const corner = (sx: number, sy: number, sz: number) => boxCorner(s.yaw, sx, sy, sz)
    const families: { name: string; d: THREE.Vector3; mat: LineMaterial; tone: string; edges: [THREE.Vector3, THREE.Vector3][] }[] = [
      { name: "VP1", d: ex, mat: this.vp1, tone: "border-primary text-primary", edges: [-1, 1].flatMap((a) => [-1, 1].map((b) => [corner(-1, a, b), corner(1, a, b)] as [THREE.Vector3, THREE.Vector3])) },
      { name: "VP2", d: ey, mat: this.vp2, tone: "border-scene-modified text-scene-modified", edges: [-1, 1].flatMap((a) => [-1, 1].map((b) => [corner(a, -1, b), corner(a, 1, b)] as [THREE.Vector3, THREE.Vector3])) },
    ]
    if (s.step === STEP.three)
      families.push({ name: "VP3", d: ez, mat: this.vp3, tone: "border-scene-good text-scene-good", edges: [-1, 1].flatMap((a) => [-1, 1].map((b) => [corner(a, b, -1), corner(a, b, 1)] as [THREE.Vector3, THREE.Vector3])) })
    for (const fam of families) {
      const dot = fam.d.dot(f)
      if (Math.abs(dot) < 0.02) {
        // Parallel to the picture: these edges stay parallel and have no vanishing point.
        for (const [p, q] of fam.edges) this.add(line([p.clone().addScaledVector(fam.d, -90), q.clone().addScaledVector(fam.d, 90)], fam.mat))
        const where = fam.name === "VP3" ? V(-BOX.hx - 110, 0, BOX.z) : V(0, 0, BOX_TOP)
        const el = label(t(`这组边与画面平行：不汇聚，没有 ${fam.name}`, `These edges are parallel to the picture: they don't converge, so there's no ${fam.name}`), where, `${fam.tone} font-sans`)
        if (fam.name !== "VP3") el.center.set(0.5, 1.5)
        this.add(el)
        continue
      }
      const d = fam.d.clone().multiplyScalar(Math.sign(dot))
      for (const [p, q] of fam.edges) {
        const near = p.dot(d) < q.dot(d) ? p : q
        this.add(line([near, near.clone().addScaledVector(d, 12000)], fam.mat))
      }
      this.vpMarker(fam.name, cam.position.clone().addScaledVector(d, 9000), fam.tone)
    }
    if (s.step === STEP.lens) this.cornerTag()
  }

  /** The lens step: the nearest corner's angle as drawn, and the failure once it is sharper than a right angle. */
  private cornerTag() {
    const s = this.state
    const { angle, at } = nearCorner(s)
    const n = Math.round(angle)
    const bad = angle < 90
    const el = label(
      bad
        ? t(`最近的角只有 ${n}°，比直角还尖：灭点太近，盒子被拉变形了`, `The nearest corner is only ${n}°, sharper than a right angle: the vanishing points are too close, and the box is stretched`)
        : t(`最近的角 ${n}°`, `Nearest corner ${n}°`),
      at,
      bad ? "border-destructive text-destructive font-sans" : "font-sans",
    )
    el.center.set(0.5, -0.4)
    this.add(el)
  }

  /** A vanishing point's label: on it when it's in the picture, at the edge with an arrow when it's off. */
  private vpMarker(name: string, p: THREE.Vector3, tone: string) {
    const v = this.v
    const { w, h } = v.size
    const sp = v.project(p)
    const m = 12
    const dx = sp.x - w / 2
    const dy = sp.y - h / 2
    const k = Math.min(1, dx ? (w / 2 - m) / Math.abs(dx) : Infinity, dy ? (h / 2 - m) / Math.abs(dy) : Infinity)
    if (k >= 1) {
      const tagEl = label(name, p, `${tone} font-sans font-medium`)
      tagEl.center.set(0.5, 1.35)
      this.add(tagEl)
      const dot = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), this.v.kit.highlight)
      dot.position.copy(p)
      dot.scale.setScalar(v.worldPerPixel(p) * 4)
      this.add(dot)
      return
    }
    const x = w / 2 + dx * k
    const y = h / 2 + dy * k
    const arrow = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "→" : "←") : dy > 0 ? "↓" : "↑"
    const text = arrow === "←" || arrow === "↑" ? `${arrow} ${name}` : `${name} ${arrow}`
    const ref = v.camera.position.clone().addScaledVector(this.forward(), 1000)
    const at = screenToWorld(v.camera, w, h, x, y, ref)
    const tagEl = label(t(`${text}（在画面外）`, `${text} (off the picture)`), at, `${tone} font-sans`)
    // Anchor the tag on its edge of the view, so it stays inside.
    if (arrow === "→") tagEl.center.set(1, 0.5)
    else if (arrow === "←") tagEl.center.set(0, 0.5)
    else if (arrow === "↓") tagEl.center.set(0.5, 1)
    else tagEl.center.set(0.5, 0)
    this.add(tagEl)
  }

  private cylinderGuides() {
    const s = this.state
    const v = this.v
    const cam = v.camera
    const { w, h } = v.size
    const a = cylAxis(s.cylYaw, s.cylTilt)
    const c = V(0, 0, CYL.z)
    const ends = [c.clone().addScaledVector(a, CYL.len / 2), c.clone().addScaledVector(a, -CYL.len / 2)]
    const toEye = (p: THREE.Vector3) => cam.position.clone().sub(p)
    // The visible end faces the eye.
    const facing = ends.map((p, i) => toEye(p).normalize().dot(a) * (i === 0 ? 1 : -1))
    const vis = facing[0] >= facing[1] ? 0 : 1
    const ells = ends.map((p) => projectCircle(cam, w, h, p, a, CYL.r))
    ends.forEach((p, i) => {
      const ring: THREE.Vector3[] = []
      const e1 = new THREE.Vector3().crossVectors(a, Math.abs(a.z) < 0.9 ? V(0, 0, 1) : V(1, 0, 0)).normalize()
      const e2 = new THREE.Vector3().crossVectors(a, e1)
      for (let k = 0; k <= 96; k++) {
        const th = (k / 96) * Math.PI * 2
        ring.push(p.clone().addScaledVector(e1, Math.cos(th) * CYL.r).addScaledVector(e2, Math.sin(th) * CYL.r))
      }
      this.add(line(ring, i === vis ? this.ellipseMat : this.hiddenMat))
    })
    const e = ells[vis]
    this.ell = e
    // Edge-on, the end images to a line and its conic has no finite major axis: nothing to hang on it.
    if (!e || !Number.isFinite(e.a)) return
    const ref = ends[vis]
    const W = (x: number, y: number) => screenToWorld(cam, w, h, x, y, ref)
    const seg = (ang: number, len: number) => {
      const u = [Math.cos(ang), Math.sin(ang)]
      return [W(e.cx - u[0] * len, e.cy - u[1] * len), W(e.cx + u[0] * len, e.cy + u[1] * len)]
    }
    // Degree of the visible ellipse, to the right along the major axis.
    const flip = Math.cos(e.minor + Math.PI / 2) < 0 ? -1 : 1
    const mx = Math.cos(e.minor + Math.PI / 2) * flip
    const my = Math.sin(e.minor + Math.PI / 2) * flip
    const tagAt = W(e.cx + mx * (e.a + 14), e.cy + my * (e.a + 14))
    const tagEl = label(t(`椭圆 ${Math.round(e.degree)}°`, `${Math.round(e.degree)}° ellipse`), tagAt, "font-sans")
    tagEl.center.set(0, 0.5)
    this.add(tagEl)
    // Your ellipse, hung on your minor axis: the true one turned by the skew.
    const off = skewOf(s)
    const bad = Math.abs(off) > TOL
    const g = e.minor + deg(s.skew)
    if (Math.abs(off) > 0.25) {
      const pts: THREE.Vector3[] = []
      const ux = Math.cos(g + Math.PI / 2)
      const uy = Math.sin(g + Math.PI / 2)
      const vx = Math.cos(g)
      const vy = Math.sin(g)
      for (let k = 0; k <= 96; k++) {
        const th = (k / 96) * Math.PI * 2
        pts.push(W(e.cx + Math.cos(th) * e.a * ux + Math.sin(th) * e.b * vx, e.cy + Math.cos(th) * e.a * uy + Math.sin(th) * e.b * vy))
      }
      this.add(line(pts, bad ? this.badMat : this.guessMat))
    }
    if (bad) {
      // Above the ellipse on screen, clear of the degree tag and the axis note.
      const fail = label(
        t(`短轴偏离轴线 ${Math.round(Math.abs(off))}°：端面像斜着切的`, `Minor axis ${Math.round(Math.abs(off))}° off the axis: the end looks cut at a slant`),
        W(e.cx, e.cy - e.a - 24),
        "border-destructive text-destructive font-sans",
      )
      fail.center.set(0.5, 1)
      this.add(fail)
    }
    // Your minor axis, with the handle at its end.
    const len = e.a + 46
    this.add(line(seg(g, len), bad ? this.badMat : this.guessMat))
    this.handle.visible = true
    this.handle.position.copy(W(e.cx + Math.cos(g) * len, e.cy + Math.sin(g) * len))
    if (s.revealed) {
      for (const el of ells) {
        if (!el) continue
        const u = [Math.cos(el.minor), Math.sin(el.minor)]
        const l = el.b + 26
        this.add(line([W(el.cx - u[0] * l, el.cy - u[1] * l), W(el.cx + u[0] * l, el.cy + u[1] * l)], this.minorMat))
      }
      this.add(line([ends[1].clone().addScaledVector(a, -70), ends[0].clone().addScaledVector(a, 70)], this.axisMat))
      // The axis on screen: through the images of both end centres.
      const p0 = v.project(ends[0])
      const p1 = v.project(ends[1])
      const axisScreen = Math.atan2(p1.y - p0.y, p1.x - p0.x)
      const diff = THREE.MathUtils.radToDeg(lineAngle(e.minor, axisScreen))
      const tip = ends[vis].clone().addScaledVector(a, vis === 0 ? 74 : -74)
      const note = label(
        t(`轴线：和短轴相差 ${diff < 0.05 ? "0.0" : diff.toFixed(1)}°`, `Axis: ${diff < 0.05 ? "0.0" : diff.toFixed(1)}° from the minor axis`),
        tip,
        "border-transparent bg-transparent font-sans text-muted-foreground",
      )
      this.add(note)
    }
  }

  private ringGuides() {
    const s = this.state
    const v = this.v
    const cam = v.camera
    const { w, h } = v.size
    this.horizon(t(`视平线 · 眼高 ${Math.round(s.eye)} mm`, `Horizon line · eye height ${Math.round(s.eye)} mm`))
    const up = V(0, 0, 1)
    this.add(line([V(0, 0, COLUMN.z0 - 30), V(0, 0, COLUMN.z1 + 30)], this.axisMat))
    const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    // A ring right on the horizon images to a line: its conic is degenerate (none, or no finite major
    // axis), so take it as a 0° ellipse along the circle's drawn width.
    const ells = RINGS.map((z): ScreenEllipse => {
      const c = V(0, 0, z)
      const e = projectCircle(cam, w, h, c, up, COLUMN.r)
      if (e && Number.isFinite(e.a)) return e
      const p = v.project(c.clone().addScaledVector(right, COLUMN.r))
      const q = v.project(c.clone().addScaledVector(right, -COLUMN.r))
      const minor = (Math.atan2(q.y - p.y, q.x - p.x) + Math.PI * 1.5) % Math.PI
      return { cx: (p.x + q.x) / 2, cy: (p.y + q.y) / 2, a: Math.hypot(p.x - q.x, p.y - q.y) / 2, b: 0, minor, degree: 0 }
    })
    // Drawn backwards: the degrees mirrored, the flattest where the roundest should be.
    const ds = ells.map((e) => e.degree)
    const lo = Math.min(...ds)
    const hi = Math.max(...ds)
    RINGS.forEach((z, i) => {
      const c = V(0, 0, z)
      const e = ells[i]
      const W = (x: number, y: number) => screenToWorld(cam, w, h, x, y, c)
      let degree = e.degree
      if (s.flip) {
        degree = lo + hi - e.degree
        const b = e.a * Math.sin(deg(degree))
        const ux = Math.cos(e.minor + Math.PI / 2)
        const uy = Math.sin(e.minor + Math.PI / 2)
        const vx = Math.cos(e.minor)
        const vy = Math.sin(e.minor)
        const pts: THREE.Vector3[] = []
        for (let k = 0; k <= 96; k++) {
          const th = (k / 96) * Math.PI * 2
          pts.push(W(e.cx + Math.cos(th) * e.a * ux + Math.sin(th) * b * vx, e.cy + Math.cos(th) * e.a * uy + Math.sin(th) * b * vy))
        }
        this.add(line(pts, this.badMat))
      } else {
        const ring: THREE.Vector3[] = []
        for (let k = 0; k <= 96; k++) {
          const th = (k / 96) * Math.PI * 2
          ring.push(V(Math.cos(th) * COLUMN.r, Math.sin(th) * COLUMN.r, z))
        }
        this.add(line(ring, this.ellipseMat))
      }
      const u = [Math.cos(e.minor), Math.sin(e.minor)]
      const l = (s.flip ? e.a * Math.sin(deg(degree)) : e.b) + 10
      this.add(line([W(e.cx - u[0] * l, e.cy - u[1] * l), W(e.cx + u[0] * l, e.cy + u[1] * l)], this.guessMat))
      if (s.degShown) {
        const flat = degree < 1.5
        const el = label(flat ? t("0° · 一条直线", "0° · a straight line") : `${Math.round(degree)}°`, c.clone().addScaledVector(right, COLUMN.r + 10), flat && !s.flip ? "font-sans border-primary text-primary" : "font-sans")
        el.center.set(0, 0.5)
        this.add(el)
      }
    })
    if (s.flip) {
      const el = label(
        t("画反了：离视平线近的圈反而更圆，远的反而更扁", "Drawn backwards: the rings nearest the horizon are the roundest, the furthest the flattest"),
        V(0, 0, (RINGS[2] + RINGS[3]) / 2),
        "border-destructive text-destructive font-sans",
      )
      // Between the middle rings: under the column are the subtitles, over it the top of the view.
      el.center.set(0.5, 0.5)
      this.add(el)
    }
  }

  // ------------------------------------------------------------ the handle on your minor axis

  private makeHandle() {
    const el = document.createElement("div")
    el.className = "interactive size-4 rounded-full border-2 border-scene-modified bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = t("拖动，转这条线", "Drag to turn this line")
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      this.v.tweens.cancel("skew")
      const move = (ev: PointerEvent) => {
        const r = this.v.renderer.domElement.getBoundingClientRect()
        const ellipse = this.ell
        if (!ellipse) return
        // The handle stays under the pointer: keep the full direction; the comparison ignores which end.
        const a = Math.atan2(ev.clientY - r.top - ellipse.cy, ev.clientX - r.left - ellipse.cx) - ellipse.minor
        const d = THREE.MathUtils.radToDeg(Math.atan2(Math.sin(a), Math.cos(a)))
        this.set({ skew: Math.round(d * 2) / 2, err: null })
      }
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        el.removeEventListener("pointercancel", up)
        this.v.controls.enabled = this.state.step === STEP.cylinder
        this.judge()
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
      el.addEventListener("pointercancel", up)
    })
    return new CSS2DObject(el)
  }

  /** Compare your minor axis with the true one of the visible ellipse. */
  private judge() {
    const s = this.state
    const err = Math.abs(skewOf(s))
    const ok = err <= TOL
    const key = `${Math.round(s.cylYaw / 10)}/${Math.round(s.cylTilt / 10)}`
    this.set({ err, revealed: s.revealed || ok, matched: ok && !s.matched.includes(key) ? [...s.matched, key] : s.matched })
  }

  dispose() {
    const v = this.v
    v.camera.fov = this.fov0
    v.camera.updateProjectionMatrix()
    v.showGrid(true)
    v.controls.enabled = true
    super.dispose()
    for (const m of this.mats) m.dispose()
  }
}
