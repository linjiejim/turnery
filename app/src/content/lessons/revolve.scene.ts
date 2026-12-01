import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { datumPlane, edgeLine, face, label, line, linearDim } from "@/three/build"
import { flipFaces, lathe, ringPoints, type V2 } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"

/**
 * 1.2.2 「旋转」: a half profile on the front plane, revolved about the Z
 * axis. The learner drags profile points, scrubs the angle, moves the axis
 * away (a ring), and pushes the profile across the axis (the classic failure).
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, so the lesson can jump back as well as on; the `…To` methods act a step out with tweens
 * that stop writing once another step has been entered (`gen`), and the learner's own setters cancel the
 * demo of the same quantity.
 */
export type RevolveState = {
  step: number
  pts: V2[]
  angle: number
  /** How far the profile's inner edge is from the axis: > 0 gives a ring, < 0 pushes the profile across the axis. */
  axisOffset: number
  // What the learner did themselves (kept across steps).
  dragged: boolean
  scrubbed: boolean
  triedQuarter: boolean
  triedCross: boolean
  triedOffset: boolean
}

/** The half profile, as (distance from the axis, height): its first and last points lie on the axis. */
export const PROFILE: V2[] = [
  [0, 0],
  [22, 0],
  [24, 6],
  [14, 26],
  [16, 44],
  [19, 52],
  [0, 52],
]
/** Indices of the points the learner may drag (the outline, not the axis ends). */
const EDITABLE = [1, 3, 4, 5]
/** The waist: the point step 4 pushes across the axis. */
export const WAIST = 3
/** Where step 4's demo takes the waist: 10 past the axis. */
export const WAIST_CROSSED = -10
/** Step 5's demo: the profile moves this far from the axis. */
export const OFFSET_SHOWN = 12

const TAGS = ["draw", "angle", "waist", "offset"]

const initial = (): RevolveState => ({
  step: 0,
  pts: PROFILE.map((p) => [...p] as V2),
  angle: 0,
  axisOffset: 0,
  dragged: false,
  scrubbed: false,
  triedQuarter: false,
  triedCross: false,
  triedOffset: false,
})

/** The closed profile as it is revolved: every point, the inner edge included, moved `axisOffset` from the axis. */
export function profileLoop(s: Pick<RevolveState, "pts" | "axisOffset">): V2[] {
  return s.pts.map(([r, z]) => [r + s.axisOffset, z])
}

/** Part of the profile is on the other side of the axis: turning it self-intersects, and there is no solid. */
export function crossesAxis(s: Pick<RevolveState, "pts" | "axisOffset">) {
  return profileLoop(s).some(([r]) => r < -0.01)
}

export class RevolveScene extends LessonScene<RevolveState> {
  private profile = new THREE.Group()
  private solid = new THREE.Group()
  private handles: CSS2DObject[] = []
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0
  /** How much of the profile is drawn (it is drawn as step 1 is said). */
  private draw = 1
  /** Step 1: the axis is named, and the other half is shown as what the revolve will make. */
  private axisLit = false
  private otherHalf = false
  /** Step 5: the gap between the axis and the profile is dimensioned (the hole's radius). */
  private gapShown = false

  constructor(v: Viewer, emit: (s: RevolveState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    const plane = datumPlane(v.kit, "XZ", 120, t("前视基准面", "Front plane"))
    plane.position.set(12, 0, 30)
    this.root.add(plane, this.profile, this.solid)
    this.handles = EDITABLE.map((i) => this.handle(i))
    this.root.add(...this.handles)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = this.state
    const next: RevolveState = {
      ...initial(),
      step,
      dragged: s.dragged,
      scrubbed: s.scrubbed,
      triedQuarter: s.triedQuarter,
      triedCross: s.triedCross,
      triedOffset: s.triedOffset,
    }
    // Step 2 grows the revolve from 0; from step 3 on it starts whole.
    if (step >= 2) next.angle = 360
    // The profile is drawn as step 1 is said (show); elsewhere it's whole.
    this.draw = step === 0 ? 0 : 1
    this.axisLit = false
    this.otherHalf = false
    this.gapShown = false
    this.set(next)

    const v = this.v
    if (step === 0) v.setView("front", { target: new THREE.Vector3(0, 0, 24), distance: 220 })
    // Step 4 looks more squarely at the sketch plane, to see the profile cross the axis.
    else if (step === 3) v.flyTo(new THREE.Vector3(75, -190, 95), new THREE.Vector3(0, 0, 24), 800)
    // Step 5 looks down a little more, into the hole.
    else if (step === 4) v.flyTo(new THREE.Vector3(140, -170, 200), new THREE.Vector3(0, 0, 20), 800)
    else v.flyTo(new THREE.Vector3(130, -150, 120), new THREE.Vector3(0, 0, 22), 800)
  }

  // ------------------------------------------------------------ played (show)

  /** Step 1: the profile is drawn, from the axis out and round. */
  drawProfile(ms = 1400) {
    const g = this.gen
    this.v.tweens.run(
      ms,
      (k) => {
        if (g !== this.gen) return
        this.draw = k
        this.render()
      },
      { tag: "draw" },
    )
  }

  /** Step 1: the edge on the centerline is named the axis. */
  markAxis() {
    this.axisLit = true
    this.render()
  }

  /** Step 1: the half the revolve will make, mirrored across the axis. */
  showOtherHalf() {
    this.otherHalf = true
    this.render()
  }

  /** Step 5: dimension the gap between the axis and the profile's inner edge. */
  markGap() {
    this.gapShown = true
    this.render()
  }

  /** The revolve turns from where it is to `deg`. */
  angleTo(deg: number, ms = 1400) {
    const g = this.gen
    const from = this.state.angle
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyAngle(from + (deg - from) * k), { tag: "angle" })
  }

  /** The waist moves to `x` (step 4 pushes it across the axis and back). */
  waistTo(x: number, ms = 1100) {
    const g = this.gen
    const from = this.state.pts[WAIST][0]
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyWaist(from + (x - from) * k), { tag: "waist" })
  }

  /** The profile moves away from the axis to `d`. */
  offsetTo(d: number, ms = 1200) {
    const g = this.gen
    const from = this.state.axisOffset
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyOffset(from + (d - from) * k), { tag: "offset" })
  }

  // ------------------------------------------------------------ actions (the learner)

  /** The learner's angle: a demo still turning it stops. */
  setAngle(angle: number) {
    this.v.tweens.cancel("angle")
    const a = clamp(Math.round(angle), 0, 360)
    this.set({ angle: a, scrubbed: true, triedQuarter: this.state.triedQuarter || (a >= 80 && a <= 100) })
  }

  /** The learner's waist (distance from the axis; below 0 it is across it): a demo still moving it stops. */
  setWaist(x: number) {
    this.v.tweens.cancel("waist")
    this.applyWaist(x)
    if (crossesAxis(this.state) && !this.state.triedCross) this.set({ triedCross: true })
  }

  /** The learner's axis offset: a demo still moving it stops. */
  setAxisOffset(d: number) {
    this.v.tweens.cancel("offset")
    const off = clamp(Math.round(d), -10, 30)
    this.set({ axisOffset: off, triedOffset: this.state.triedOffset || off >= 10, triedCross: this.state.triedCross || off < 0 })
  }

  /** Put the profile back as it was drawn. */
  reset() {
    this.v.tweens.cancel("waist")
    this.set({ pts: PROFILE.map((p) => [...p] as V2) })
  }

  private applyAngle(a: number) {
    this.set({ angle: clamp(Math.round(a), 0, 360) })
  }

  private applyWaist(x: number) {
    const pts = this.state.pts.map((p) => [...p] as V2)
    pts[WAIST] = [clamp(Math.round(x), -15, 40), pts[WAIST][1]]
    this.set({ pts })
  }

  private applyOffset(d: number) {
    this.set({ axisOffset: clamp(Math.round(d), -10, 30) })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const loop = profileLoop(s)
    const crossed = crossesAxis(s)

    this.clear(this.profile)
    const pts3 = partial([...loop, loop[0]], this.draw).map(([r, z]) => new THREE.Vector3(r, -0.05, z))
    if (pts3.length >= 2) this.profile.add(line(pts3, crossed ? kit.sketchThin : kit.sketch))
    if (crossed) this.profile.add(label(t("轮廓越过了旋转轴", "The profile crosses the axis"), new THREE.Vector3(0, 0, 58), "border-destructive text-destructive font-sans"))
    if (this.otherHalf && s.step === 0) {
      // What the revolve will make: the profile mirrored across the axis, as a dashed outline.
      const mirror = loop.map(([r, z]) => new THREE.Vector3(-r, -0.05, z))
      this.profile.add(line(mirror, kit.construction))
      // Its label over the top, clear of the dashes (a narrow screen has no room inside the outline) and of the subtitles.
      this.profile.add(label(t("另一半：旋转生成", "The other half: from the revolve"), new THREE.Vector3(-26, 0, 58), "border-transparent bg-transparent font-sans text-muted-foreground"))
    }
    // Step 5 dimensions the hole over the top: the axis reaches higher there, so its name stays clear of the value.
    const axisTop = s.step === 4 ? 72 : 62
    this.profile.add(line([new THREE.Vector3(0, 0, -8), new THREE.Vector3(0, 0, axisTop)], kit.construction))
    this.profile.add(
      label(
        t("旋转轴", "Axis of revolution"),
        new THREE.Vector3(0, 0, axisTop + 2),
        this.axisLit && s.step === 0 ? "border-primary font-sans font-medium text-primary" : "border-transparent bg-transparent font-sans text-faint-foreground",
      ),
    )
    if (this.gapShown && s.step === 4 && s.axisOffset > 0) {
      // The hole's radius: from the axis to the profile's inner edge, over the top.
      const top = PROFILE[PROFILE.length - 1][1]
      this.profile.add(linearDim(kit, new THREE.Vector3(0, 0, top), new THREE.Vector3(s.axisOffset, 0, top), new THREE.Vector3(0, 0, 1), 5, `${s.axisOffset}`))
    }

    this.clear(this.solid)
    if (!crossed && s.angle > 0) {
      const phi = THREE.MathUtils.degToRad(Math.min(360, s.angle))
      const ccw = signedArea(loop) > 0 ? loop : [...loop].reverse()
      for (let i = 0; i < ccw.length; i++) {
        const a = ccw[i]
        const b = ccw[(i + 1) % ccw.length]
        if (a[0] < 0.01 && b[0] < 0.01) continue // the axis itself makes no surface
        const geo = lathe([a, b], phi)
        this.solid.add(face(geo, kit, { feature: "revolve", edges: false }))
        if (a[0] > 0.01) this.solid.add(edgeLine(ringPoints(a[0], a[1], phi), kit))
      }
      if (phi < Math.PI * 2 - 1e-3) {
        const shape = new THREE.Shape(ccw.map(([r, z]) => new THREE.Vector2(r, z)))
        const start = new THREE.ShapeGeometry(shape)
        start.rotateX(Math.PI / 2)
        const end = flipFaces(start.clone())
        end.rotateZ(phi)
        this.solid.add(face(start, kit, { feature: "revolve", role: "highlight" }), face(end, kit, { feature: "revolve", role: "highlight" }))
      }
    }

    EDITABLE.forEach((idx, k) => {
      const h = this.handles[k]
      h.visible = (s.step === 0 && this.draw >= 1) || s.step === 3
      const [r, z] = loop[idx]
      h.position.set(r, -0.1, z)
    })
    this.v.invalidate()
  }

  private handle(idx: number) {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = t("拖动轮廓点", "Drag the profile point")
    const o = new CSS2DObject(el)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      // The learner takes the profile over: a demo still moving the waist stops.
      this.v.tweens.cancel("waist")
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (!hit) return
        const pts = this.state.pts.map((p) => [...p] as V2)
        // Free on step 4 (so the point can cross the axis); otherwise kept on the right of it.
        const minR = this.state.step === 3 ? -30 : 2
        pts[idx] = [Math.round(Math.max(minR, Math.min(45, hit.x - this.state.axisOffset))), Math.round(Math.max(1, Math.min(51, hit.z)))]
        const crossed = crossesAxis({ pts, axisOffset: this.state.axisOffset })
        this.set({ pts, dragged: true, triedCross: this.state.triedCross || crossed })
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

/** The first `k` (0–1) of a polyline, by length. */
function partial(pts: V2[], k: number): V2[] {
  if (k >= 1) return pts
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
  let left = k * lens.reduce((a, b) => a + b, 0)
  const out: V2[] = [pts[0]]
  for (let i = 0; i < lens.length; i++) {
    if (left >= lens[i]) {
      out.push(pts[i + 1])
      left -= lens[i]
      continue
    }
    const f = lens[i] > 0 ? left / lens[i] : 0
    out.push([pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f])
    break
  }
  return out
}

function signedArea(pts: V2[]) {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    a += x1 * y2 - x2 * y1
  }
  return a / 2
}

function clamp(x: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, x))
}
