import * as THREE from "three"
import { edgeLine, edges, face, label, line, tag } from "@/three/build"
import { extrude, roundedRect } from "@/three/geom"
import { ease } from "@/three/tween"
import type { Viewer } from "@/three/viewer"
import { byLocale } from "@/lib/i18n"
import { LessonScene } from "./scene"

/**
 * 2.1.2–2.1.4 「零件的 6 个自由度与配合」: a fixed base with a hole and a free arm with a pin. Arrows
 * show the arm's remaining degrees of freedom; mates are added one at a time (同心, 重合, 角度), a
 * redundant parallel mate conflicts (过定义), and a lock that ignores the hole shows what mates keep.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, so the lesson can jump back as well as on; the demo methods tween the pose with the step's
 * `gen`, so a step left behind stops writing, and the learner's own setters cancel the demo of the same
 * quantity. Each step has a failure that is drawn, not refused: no fixed part (the base drifts), the
 * arm slid down the axis into the base, the coincident mate the other way round (the arm upside down in
 * the base), angle and parallel fighting over one rotation, and a lock left behind when the hole moves.
 */
export type Dof = "tx" | "ty" | "tz" | "rx" | "ry" | "rz"
export const DOFS: { id: Dof; name: string }[] = byLocale(
  [
    { id: "tx", name: "沿 X 移动" },
    { id: "ty", name: "沿 Y 移动" },
    { id: "tz", name: "沿 Z 移动" },
    { id: "rx", name: "绕 X 转动" },
    { id: "ry", name: "绕 Y 转动" },
    { id: "rz", name: "绕 Z 转动" },
  ],
  [
    { id: "tx", name: "Move X" },
    { id: "ty", name: "Move Y" },
    { id: "tz", name: "Move Z" },
    { id: "rx", name: "Rotate X" },
    { id: "ry", name: "Rotate Y" },
    { id: "rz", name: "Rotate Z" },
  ],
)

export type AsmState = {
  step: number
  pos: [number, number, number]
  quat: [number, number, number, number]
  /** The base is fixed in place (step 1 can let it go, to show why one part has to be). */
  baseFixed: boolean
  concentric: boolean
  coincident: boolean
  /** The coincident mate solved the other way round: the arm's bottom face points the same way as the base's top, so the arm lies upside down in the base. */
  flipped: boolean
  angleMate: boolean
  /** Angle mate value: the arm's side face vs the base's front face, degrees. */
  angle: number
  parallel: boolean
  /** The arm locked to the base (all 6 at once) instead of mated. */
  lock: boolean
  /** Where the base's hole is along X (the last step moves it). */
  holeX: number
  // What the learner did themselves (kept across steps).
  used: Dof[]
  slid: boolean
  turned: number
  drove: boolean
  deletedParallel: boolean
  relinked: boolean
}

/** The fixed base: 100 × 70 × 16 with an Ø12 through hole. */
export const BASE = { w: 100, d: 70, h: 16 }
export const HOLE = { x: -25, y: 0, r: 6 }
/** The arm: a 16 wide, 8 thick bar with round ends 70 apart; local origin = pin axis on its bottom face. */
export const LEVER = { len: 78, w: 16, t: 8 }
/** The pin: Ø11.2, 0.4 clear of the hole all round. */
export const PIN = { r: 5.6, len: 14 }
/** Where the concentric mate brings the arm's bottom face: above the base, the pin in the hole. */
const RAISED = BASE.h + 24
/** How low the arm can be slid along the axis (well into the base). */
export const SINK_MIN = 4
export const ANGLE0 = 40

const FREE_POS: [number, number, number] = [12, -34, 50]
const FREE_QUAT = (() => {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(14), THREE.MathUtils.degToRad(-10), THREE.MathUtils.degToRad(28)))
  return [q.x, q.y, q.z, q.w] as [number, number, number, number]
})()

const TAGS = ["pose", "hole", "base"]

const initial = (): AsmState => ({
  step: 0,
  pos: [...FREE_POS],
  quat: [...FREE_QUAT],
  baseFixed: true,
  concentric: false,
  coincident: false,
  flipped: false,
  angleMate: false,
  angle: ANGLE0,
  parallel: false,
  lock: false,
  holeX: HOLE.x,
  used: [],
  slid: false,
  turned: 0,
  drove: false,
  deletedParallel: false,
  relinked: false,
})

/** Which degrees of freedom each mate removes, and what is left. */
export function derive(s: AsmState) {
  const removed = new Set<Dof>()
  if (s.lock) for (const d of DOFS) removed.add(d.id)
  if (s.concentric) for (const d of ["tx", "ty", "rx", "ry"] as Dof[]) removed.add(d)
  if (s.coincident) for (const d of ["tz", "rx", "ry"] as Dof[]) removed.add(d)
  if (s.angleMate || s.parallel) removed.add("rz")
  const free = DOFS.map((d) => d.id).filter((d) => !removed.has(d))
  const both = s.angleMate && s.parallel
  const conflict = both && Math.round(s.angle) % 180 !== 0
  return { free, removed, conflict, redundant: both && !conflict }
}

/**
 * Where the arm and the base overlap (an interference: mates solve it all the same):
 * - `sunk`: concentric only, slid down the axis below the base's top face;
 * - `flipped`: the coincident mate the other way round, the arm upside down inside the base;
 * - `offHole`: locked where the hole used to be, the pin buried in the base.
 */
export function clash(s: AsmState): "sunk" | "flipped" | "offHole" | null {
  if (s.lock) {
    const off = Math.hypot(s.pos[0] - s.holeX, s.pos[1] - HOLE.y)
    return off > HOLE.r - PIN.r + 0.05 && s.pos[2] - PIN.len < BASE.h ? "offHole" : null
  }
  if (s.coincident && s.flipped) return "flipped"
  if (s.concentric && !s.coincident && s.pos[2] < BASE.h - 0.5) return "sunk"
  return null
}

const AXES: Record<"x" | "y" | "z", THREE.Vector3> = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }

const yawOf = (q: THREE.Quaternion) => {
  const x = new THREE.Vector3(1, 0, 0).applyQuaternion(q)
  return THREE.MathUtils.radToDeg(Math.atan2(x.y, x.x))
}
/** The arm's turn about the pin, degrees (−180–180). */
export const armYaw = (s: Pick<AsmState, "quat">) => yawOf(new THREE.Quaternion(...s.quat))
const yawQuat = (deg: number) => new THREE.Quaternion().setFromAxisAngle(AXES.z, THREE.MathUtils.degToRad(deg))
/** The arm turned `deg` about the pin, and turned over about its own length by `over` (0–1 of a half turn). */
const matedQuat = (deg: number, over: number) => yawQuat(deg).multiply(new THREE.Quaternion().setFromAxisAngle(AXES.x, Math.PI * over))
const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180
const arr = (q: THREE.Quaternion) => [q.x, q.y, q.z, q.w] as [number, number, number, number]
const YAW0 = yawOf(new THREE.Quaternion(...FREE_QUAT))
/** Where the gizmo sits: on the pin axis, on top of the arm. */
const pivotOf = (p: THREE.Vector3, q: THREE.Quaternion) => new THREE.Vector3(0, 0, LEVER.t + 0.5).applyQuaternion(q).add(p)
/** 0 → 1 → 0, easing in and out at both ends. */
const bump = (u: number) => (1 - Math.cos(2 * Math.PI * u)) / 2

type Drag = {
  dof: Dof
  axis: THREE.Vector3
  pivot: THREE.Vector3
  pos0: THREE.Vector3
  quat0: THREE.Quaternion
  t0: number
  a0: number
  x0: number
}

export class AssemblyScene extends LessonScene<AsmState> {
  private base = new THREE.Group()
  private builtHoleX = Number.NaN
  private baseHandles = new THREE.Group()
  private lever = new THREE.Group()
  private ghost = new THREE.Group()
  private handles = new THREE.Group()
  private marks = new THREE.Group()
  private mats: Record<"x" | "y" | "z", THREE.MeshBasicMaterial>
  private grab = new THREE.MeshBasicMaterial({ visible: false })
  private drag: Drag | null = null
  private yawAtStep = 0
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0
  /** Where the arm rests between demos (the pose its mates hold it in): a wiggle starts and ends here. */
  private home = { p: new THREE.Vector3(...FREE_POS), q: new THREE.Quaternion(...FREE_QUAT) }
  /** How far the unfixed base has drifted off its place (0–1). */
  private drift = 0

  constructor(v: Viewer, emit: (s: AsmState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    const kit = v.kit
    const handleMat = () => new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthTest: false, depthWrite: false })
    this.mats = { x: handleMat(), y: handleMat(), z: handleMat() }
    this.own(() => {
      for (const m of [...Object.values(this.mats), this.grab]) m.dispose()
    })

    // The arm with its pin, built once and moved by the pose; the ghost is where the parallel mate wants it.
    for (const target of [this.lever, this.ghost]) {
      const bar = roundedRect(new THREE.Shape(), LEVER.len + LEVER.w / 2, LEVER.w, LEVER.w / 2, (LEVER.len - LEVER.w / 2) / 2, 0)
      const role = target === this.ghost ? "ghost" : "model"
      const ghostEdges = (m: THREE.Mesh) => {
        if (target === this.ghost) {
          const e = edges(m.geometry, kit, 30)
          e.material = kit.edgeGhost
          m.add(e)
        }
        return m
      }
      target.add(ghostEdges(face(extrude(bar, LEVER.t, { curveSegments: 24 }), kit, { role, part: "lever", edges: target === this.ghost ? false : 30 })))
      const pin = new THREE.CylinderGeometry(PIN.r, PIN.r, PIN.len, 40)
      pin.rotateX(Math.PI / 2)
      pin.translate(0, 0, -PIN.len / 2)
      target.add(ghostEdges(face(pin, kit, { role, part: "lever", edges: target === this.ghost ? false : 30 })))
    }
    this.root.add(this.base, this.baseHandles, this.lever, this.ghost, this.handles, this.marks)

    const el = v.renderer.domElement
    const down = (e: PointerEvent) => this.onDown(e)
    const move = (e: PointerEvent) => this.onMove(e)
    const up = () => this.onUp()
    el.addEventListener("pointerdown", down, { capture: true })
    el.addEventListener("pointermove", move)
    window.addEventListener("pointerup", up)
    this.own(() => {
      el.removeEventListener("pointerdown", down, { capture: true })
      el.removeEventListener("pointermove", move)
      window.removeEventListener("pointerup", up)
    })
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    this.drag = null
    this.v.controls.enabled = true
    const s = this.state
    const next: AsmState = {
      ...initial(),
      step,
      used: s.used,
      slid: s.slid,
      turned: s.turned,
      drove: s.drove,
      deletedParallel: s.deletedParallel,
      relinked: s.relinked,
    }
    // Each step starts with the mates the steps before it added: 同心 from step 3, 重合 from 4, 角度 from 5.
    if (step >= 2) Object.assign(next, { concentric: true, pos: [HOLE.x, HOLE.y, RAISED], quat: arr(yawQuat(YAW0)) })
    if (step >= 3) Object.assign(next, { coincident: true, pos: [HOLE.x, HOLE.y, BASE.h] })
    if (step >= 4) Object.assign(next, { angleMate: true, quat: arr(yawQuat(ANGLE0)) })
    this.drift = 0
    this.set(next)
    this.settle()
    this.yawAtStep = yawOf(this.q())

    // Key views: the whole scene; lower, to see the arm slide and flip; from above, to read the angle.
    const v = this.v
    if (step === 0) v.flyTo(new THREE.Vector3(195, -265, 215), new THREE.Vector3(-4, 0, 22), 800)
    else if (step <= 2) v.flyTo(new THREE.Vector3(150, -235, 125), new THREE.Vector3(-8, 0, 18), 800)
    else if (step <= 4) v.flyTo(new THREE.Vector3(70, -185, 285), new THREE.Vector3(2, 6, 14), 800)
    else v.flyTo(new THREE.Vector3(150, -240, 205), new THREE.Vector3(-8, 0, 14), 800)
  }

  // ------------------------------------------------------------ played (show)

  /** The arm moves along each of these freedoms in turn, out and back, from where it rests. */
  wiggle(dofs: Dof[], per = 650, amount = 1) {
    const g = this.gen
    const p0 = this.home.p.clone()
    const q0 = this.home.q.clone()
    const pivot = pivotOf(p0, q0)
    const n = dofs.length
    this.v.tweens.run(
      per * n,
      (k) => {
        if (g !== this.gen) return
        const i = Math.min(n - 1, Math.floor(k * n))
        const b = bump(k * n - i) * amount
        const dof = dofs[i]
        const axis = AXES[dof[1] as "x" | "y" | "z"]
        if (dof[0] === "t") return this.pose(p0.clone().addScaledVector(axis, 14 * b), q0)
        const r = new THREE.Quaternion().setFromAxisAngle(axis, THREE.MathUtils.degToRad(25) * b)
        this.pose(p0.clone().sub(pivot).applyQuaternion(r).add(pivot), r.multiply(q0))
      },
      { tag: "pose", ease: ease.linear },
    )
  }

  /** Concentric only: the arm slides down the axis, most of the way into the base, and back up (nothing in the mate stops it). */
  dip(ms = 2000) {
    const g = this.gen
    const p0 = this.home.p.clone()
    const q0 = this.home.q.clone()
    const low = BASE.h - LEVER.t + 1
    this.v.tweens.run(ms, (k) => g === this.gen && this.pose(p0.clone().setZ(THREE.MathUtils.lerp(p0.z, low, bump(k))), q0), { tag: "pose", ease: ease.linear })
  }

  /** The coincident mate solved one way or the other: the arm turns over about its length. */
  flipTo(on: boolean, ms = 900) {
    const s = this.state
    if (!s.coincident) this.addCoincident(false)
    if (this.state.flipped === on) return
    const g = this.gen
    // From where it rests: a wiggle cut short mustn't tilt the flip.
    const yaw = yawOf(this.home.q)
    const p = this.home.p.clone()
    this.set({ flipped: on })
    this.home = { p, q: matedQuat(yaw, on ? 1 : 0) }
    this.v.tweens.run(ms, (k) => g === this.gen && this.pose(p, matedQuat(yaw, on ? k : 1 - k)), { tag: "pose" })
  }

  /** The angle mate's value turns from where it is to `deg`, and the arm with it. */
  angleTo(deg: number, ms = 900) {
    if (!this.state.angleMate) this.addAngle(false)
    const g = this.gen
    const from = this.state.angle
    this.home = { p: new THREE.Vector3(...this.state.pos), q: matedQuat(deg, this.state.flipped ? 1 : 0) }
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyAngle(from + (deg - from) * k), { tag: "pose" })
  }

  /** The base's hole moves along X; a mated arm follows it, a locked one stays. */
  holeTo(x: number, ms = 1000) {
    const g = this.gen
    const from = this.state.holeX
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyHole(from + (x - from) * k), { tag: "hole" })
  }

  // ------------------------------------------------------------ mates

  addConcentric(animate = true) {
    if (this.state.concentric) return
    this.set({ concentric: true })
    this.snap(animate)
  }

  addCoincident(animate = true) {
    if (this.state.coincident) return
    if (!this.state.concentric) this.set({ concentric: true })
    this.set({ coincident: true })
    this.snap(animate)
  }

  addAngle(animate = true) {
    if (this.state.angleMate) return
    if (!this.state.coincident) this.addCoincident(false)
    this.set({ angleMate: true, angle: ANGLE0 })
    this.snap(animate)
  }

  setParallel(on: boolean) {
    if (on && !this.state.angleMate) this.addAngle(false)
    this.set({ parallel: on, deletedParallel: this.state.deletedParallel || (!on && this.state.parallel) })
  }

  /** Lock the arm where it is (all 6 at once, no mates), or mate it back: then it goes to the hole. */
  setLock(on: boolean) {
    if (on === this.state.lock) return
    this.v.tweens.cancel("pose")
    if (on) {
      this.set({ lock: true, concentric: false, coincident: false, angleMate: false, parallel: false, flipped: false })
      this.settle()
      return
    }
    this.set({ lock: false, concentric: true, coincident: true, angleMate: true, relinked: true })
    this.snap(true)
  }

  // ------------------------------------------------------------ the learner's own (a demo of the same quantity stops)

  setBaseFixed(on: boolean) {
    if (on === this.state.baseFixed) return
    this.set({ baseFixed: on })
    const g = this.gen
    const from = this.drift
    this.v.tweens.run(700, (k) => {
      if (g !== this.gen) return
      this.drift = from + ((on ? 0 : 1) - from) * k
      this.render()
    }, { tag: "base" })
  }

  /** Concentric only: how high the arm's bottom face sits on the axis (below the base's top it overlaps the base). */
  setHeight(z: number) {
    this.v.tweens.cancel("pose")
    if (!this.state.concentric) this.addConcentric(false)
    const p = new THREE.Vector3(...this.state.pos)
    p.z = THREE.MathUtils.clamp(z, SINK_MIN, 60)
    this.pose(p, this.q())
    this.settle()
  }

  /** The turn about the pin (free while no angle mate holds it). */
  setYaw(deg: number) {
    this.v.tweens.cancel("pose")
    if (this.state.angleMate || this.state.lock) return
    const q = matedQuat(deg, this.state.coincident && this.state.flipped ? 1 : 0)
    this.pose(new THREE.Vector3(...this.state.pos), q)
    if (this.state.step === 2) this.set({ turned: Math.max(this.state.turned, Math.abs(wrap(deg - this.yawAtStep))) })
    this.settle()
  }

  setFlip(on: boolean) {
    this.v.tweens.cancel("pose")
    this.flipTo(on)
  }

  setAngle(deg: number) {
    this.v.tweens.cancel("pose")
    if (!this.state.angleMate) this.addAngle(false)
    this.applyAngle(deg)
    if (this.state.step === 3) this.set({ drove: true })
    this.settle()
  }

  setHoleX(x: number) {
    this.v.tweens.cancel("hole")
    this.applyHole(x)
  }

  // ------------------------------------------------------------ pose

  private pose(p: THREE.Vector3, q: THREE.Quaternion) {
    this.set({ pos: [p.x, p.y, p.z], quat: arr(q) })
  }

  /** The current pose is where the arm rests. */
  private settle() {
    this.home = { p: new THREE.Vector3(...this.state.pos), q: this.q() }
  }

  private applyAngle(deg: number) {
    const angle = Math.round(deg)
    this.set({ angle, quat: arr(matedQuat(angle, this.state.flipped ? 1 : 0)) })
  }

  private applyHole(x: number) {
    const holeX = Math.round(x * 2) / 2
    const s = this.state
    const pos: [number, number, number] = !s.lock && s.concentric ? [holeX, s.pos[1], s.pos[2]] : s.pos
    this.set({ holeX, pos })
    this.settle()
  }

  /** Move the arm to the pose its mates demand (animated when it visibly jumps). */
  private snap(animate: boolean) {
    const s = this.state
    const from = { p: new THREE.Vector3(...s.pos), q: this.q() }
    const to = { p: from.p.clone(), q: from.q.clone() }
    const over = s.coincident && s.flipped ? 1 : 0
    if (s.concentric || s.coincident) to.q.copy(matedQuat(yawOf(from.q), over))
    if (s.concentric) to.p.set(s.holeX, HOLE.y, s.coincident ? BASE.h : RAISED)
    if (s.angleMate) to.q.copy(matedQuat(s.angle, over))
    this.home = { p: to.p.clone(), q: to.q.clone() }
    if (from.p.distanceTo(to.p) < 1e-3 && from.q.angleTo(to.q) < 1e-4) return
    const g = this.gen
    const apply = (k: number) => g === this.gen && this.pose(from.p.clone().lerp(to.p, k), from.q.clone().slerp(to.q, k))
    if (animate) this.v.tweens.run(800, apply, { tag: "pose" })
    else apply(1)
  }

  private q() {
    return new THREE.Quaternion(...this.state.quat)
  }

  // ------------------------------------------------------------ dragging

  private onDown(e: PointerEvent) {
    if (e.button !== 0) return
    const hit = this.v.pick(e, [this.handles], true)
    const dof = hit?.object.userData.dof as Dof | undefined
    if (!dof || !derive(this.state).free.includes(dof)) return
    e.stopImmediatePropagation()
    this.v.controls.enabled = false
    this.v.tweens.cancel("pose")
    const axis = AXES[dof[1] as "x" | "y" | "z"].clone()
    const pivot = pivotOf(new THREE.Vector3(...this.state.pos), this.q())
    this.drag = { dof, axis, pivot, pos0: new THREE.Vector3(...this.state.pos), quat0: this.q(), t0: 0, a0: 0, x0: e.clientX }
    if (dof[0] === "t") this.drag.t0 = this.axisParam(e, pivot, axis) ?? 0
    else this.drag.a0 = this.angleAt(e, pivot, axis) ?? 0
  }

  private onMove(e: PointerEvent) {
    const d = this.drag
    if (!d) {
      const hit = this.v.pick(e, [this.handles], true)
      this.v.renderer.domElement.style.cursor = hit ? "grab" : ""
      return
    }
    const s = this.state
    const used = s.used.includes(d.dof) ? s.used : [...s.used, d.dof]
    if (d.dof[0] === "t") {
      const t = this.axisParam(e, d.pivot, d.axis)
      if (t === null) return
      const p = d.pos0.clone().addScaledVector(d.axis, t - d.t0)
      // Concentric only lets it slide along the axis, into the base as well: the mate doesn't check for collisions.
      if (s.concentric) p.z = THREE.MathUtils.clamp(p.z, SINK_MIN, 70)
      else p.set(THREE.MathUtils.clamp(p.x, -90, 90), THREE.MathUtils.clamp(p.y, -90, 90), THREE.MathUtils.clamp(p.z, 30, 95))
      this.set({ pos: [p.x, p.y, p.z], used, slid: s.slid || (s.step === 1 && d.dof === "tz" && Math.abs(p.z - d.pos0.z) > 4) })
    } else {
      const a = this.angleAt(e, d.pivot, d.axis)
      const delta = a === null ? (e.clientX - d.x0) * 0.012 : a - d.a0
      const r = new THREE.Quaternion().setFromAxisAngle(d.axis, delta)
      const q = r.clone().multiply(d.quat0)
      const p = d.pos0.clone().sub(d.pivot).applyQuaternion(r).add(d.pivot)
      const turned = s.step === 2 ? Math.max(s.turned, Math.abs(wrap(yawOf(q) - this.yawAtStep))) : s.turned
      this.set({ pos: [p.x, p.y, p.z], quat: arr(q), used, turned })
    }
  }

  private onUp() {
    if (!this.drag) return
    this.drag = null
    this.v.controls.enabled = true
    this.settle()
  }

  /** Parameter along the line (pivot, axis) closest to the pointer ray. */
  private axisParam(e: PointerEvent, o: THREE.Vector3, u: THREE.Vector3) {
    const ray = this.v.ray(e)
    const w0 = ray.origin.clone().sub(o)
    const b = ray.direction.dot(u)
    const den = 1 - b * b
    if (Math.abs(den) < 1e-4) return null
    const d = ray.direction.dot(w0)
    const ee = u.dot(w0)
    return (ee - b * d) / den
  }

  /** Pointer angle around the axis, in the plane through the pivot; null when that plane is edge-on. */
  private angleAt(e: PointerEvent, o: THREE.Vector3, u: THREE.Vector3) {
    const ray = this.v.ray(e)
    if (Math.abs(ray.direction.dot(u)) < 0.25) return null
    const hit = this.v.rayOnPlane(e, new THREE.Plane().setFromNormalAndCoplanarPoint(u, o))
    if (!hit) return null
    const a = Math.abs(u.x) > 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
    const b = u.clone().cross(a)
    const v = hit.sub(o)
    return Math.atan2(v.dot(b), v.dot(a))
  }

  // ------------------------------------------------------------ rendering

  /** The base, rebuilt when its hole moves. */
  private buildBase(holeX: number) {
    this.clear(this.base)
    const shape = roundedRect(new THREE.Shape(), BASE.w, BASE.d, 0)
    shape.holes.push(new THREE.Path().absarc(holeX, HOLE.y, HOLE.r, 0, Math.PI * 2, true))
    this.base.add(face(extrude(shape, BASE.h, { curveSegments: 40 }), this.v.kit, { role: "modelDark", part: "base" }))
    this.builtHoleX = holeX
  }

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const t = this.v.tokens
    this.mats.x.color.copy(t.axisX)
    this.mats.y.color.copy(t.axisY)
    this.mats.z.color.copy(t.axisZ)
    const d = derive(s)
    const k = clash(s)

    // Base: fixed in place, unless step 1 lets it go (then it drifts, with arrows of its own).
    if (s.holeX !== this.builtHoleX) this.buildBase(s.holeX)
    const dr = this.drift
    const rad = THREE.MathUtils.degToRad
    this.base.position.set(-12 * dr, 14 * dr, 16 * dr)
    this.base.rotation.set(rad(7) * dr, rad(-5) * dr, rad(-10) * dr)
    this.clear(this.baseHandles)
    if (!s.baseFixed && dr > 0.5) {
      // Smaller, at the front-right corner: clear of the arm's own arrows.
      this.baseHandles.position.copy(new THREE.Vector3(32, -18, BASE.h + 0.5).applyEuler(this.base.rotation).add(this.base.position))
      this.baseHandles.rotation.copy(this.base.rotation)
      this.baseHandles.scale.setScalar(0.6)
      for (const dof of DOFS) this.baseHandles.add(this.handle(dof.id, false))
    }

    this.lever.position.set(...s.pos)
    this.lever.quaternion.set(...s.quat)
    for (const c of this.lever.children) {
      const m = c as THREE.Mesh
      if (m.isMesh) m.material = d.conflict || k ? kit.modified : kit.model
    }
    // The pose the parallel mate wants, when it fights the angle mate.
    this.ghost.visible = d.conflict
    this.ghost.position.set(...s.pos)
    this.ghost.quaternion.copy(yawQuat(0))

    // Arrows for the degrees of freedom that are still free.
    this.clear(this.handles)
    const pivot = pivotOf(new THREE.Vector3(...s.pos), this.q())
    this.handles.position.copy(pivot)
    for (const dof of d.free) this.handles.add(this.handle(dof))

    this.clear(this.marks)
    const top = BASE.h + LEVER.t
    const hx = s.holeX
    const bad = "border-destructive text-destructive font-sans"
    const baseTagAt = new THREE.Vector3(BASE.w / 2 - 6, -BASE.d / 2, BASE.h + 2).applyEuler(this.base.rotation).add(this.base.position)
    if (s.baseFixed) this.marks.add(tag(byLocale("底座 · 固定", "Base · fixed"), baseTagAt))
    else if (dr > 0.5) {
      // Where it belongs, and a warning on its front face instead of its tag (clear of the panel at the top left on a phone).
      const outline = edges(new THREE.BoxGeometry(BASE.w, BASE.d, BASE.h).translate(0, 0, BASE.h / 2), kit, 30)
      outline.material = kit.edgeGhost
      this.marks.add(outline)
      const at = new THREE.Vector3(-14, -BASE.d / 2, 2).applyEuler(this.base.rotation).add(this.base.position)
      this.marks.add(label(byLocale("底座没固定：整个装配没有参照", "Base not fixed: the assembly has no reference"), at, bad))
    }
    if (s.concentric) {
      this.marks.add(line([new THREE.Vector3(hx, HOLE.y, -6), new THREE.Vector3(hx, HOLE.y, Math.max(s.pos[2] + 34, 60))], kit.construction))
      this.marks.add(tag(byLocale("同心1", "Concentric1"), new THREE.Vector3(hx, HOLE.y, Math.max(s.pos[2] + 36, 62))))
    }
    // Locked: the hole's axis, to see the pin isn't on it.
    if (s.lock) this.marks.add(line([new THREE.Vector3(hx, HOLE.y, -6), new THREE.Vector3(hx, HOLE.y, 52)], kit.construction))
    if (s.coincident) this.marks.add(tag(byLocale("重合1", "Coincident1"), new THREE.Vector3(hx - 14, -BASE.d / 2 + 4, BASE.h + 0.5), k === "flipped" ? "bg-destructive text-destructive-foreground" : ""))
    if (s.lock) this.marks.add(tag(byLocale("锁定1", "Lock1"), new THREE.Vector3(s.pos[0] + 30, s.pos[1] + 26, top + 2)))
    if (s.angleMate) {
      const r = 46
      const a1 = THREE.MathUtils.degToRad(s.angle)
      const n = 32
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= n; i++) {
        const a = (a1 * i) / n
        pts.push(new THREE.Vector3(hx + Math.cos(a) * r, HOLE.y + Math.sin(a) * r, top + 0.5))
      }
      this.marks.add(line([new THREE.Vector3(hx, HOLE.y, top + 0.5), new THREE.Vector3(hx + r + 8, HOLE.y, top + 0.5)], kit.construction))
      if (pts.length > 1 && s.angle > 0) this.marks.add(line(pts, kit.dimension))
      const mid = a1 / 2
      this.marks.add(
        label(byLocale(`角度1 · ${s.angle}°`, `Angle1 · ${s.angle}°`), new THREE.Vector3(hx + Math.cos(mid) * (r + 10), HOLE.y + Math.sin(mid) * (r + 10), top + 1), d.conflict ? "border-destructive text-destructive" : ""),
      )
    }
    if (d.conflict) {
      this.marks.add(label(byLocale("平行1 要它在这里", "Parallel1 wants it here"), new THREE.Vector3(hx + LEVER.len + 6, HOLE.y, top + 4), bad))
    }
    if (k) {
      const words = {
        sunk: byLocale("穿进底座了：同心不管碰撞", "Into the base: concentric ignores collisions"),
        flipped: byLocale("方向反了：摆臂翻过来压进底座", "Wrong way round: the arm is flipped into the base"),
        offHole: byLocale("锁定不跟孔走：销插进了底座", "The lock ignores the hole: the pin is in the base"),
      }[k]
      // On the base's front face, left of its tag: clear of the panel at the top left on a phone.
      this.marks.add(label(words, new THREE.Vector3(-18, -BASE.d / 2, 3), bad))
    }
    if (s.step === 0 && !s.concentric) {
      // Faint drop line so the floating part reads as "above the base".
      const p = new THREE.Vector3(...s.pos)
      this.marks.add(edgeLine([p.clone().setZ(BASE.h), p.clone().setZ(p.z - PIN.len)], kit, true))
    }
    this.v.invalidate()
  }

  /** A degree-of-freedom arrow; the base's (when it isn't fixed) only show, they can't be dragged. */
  private handle(dof: Dof, draggable = true) {
    const ax = dof[1] as "x" | "y" | "z"
    const mat = this.mats[ax]
    const g = new THREE.Group()
    const tagIt = (o: THREE.Object3D) => {
      if (draggable) o.userData.dof = dof
      o.renderOrder = 10
      return o
    }
    if (dof[0] === "t") {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 40, 10), mat)
      const h1 = new THREE.Mesh(new THREE.ConeGeometry(2.4, 6, 16), mat)
      h1.position.y = 23
      const h2 = new THREE.Mesh(new THREE.ConeGeometry(2.4, 6, 16), mat)
      h2.position.y = -23
      h2.rotation.z = Math.PI
      g.add(tagIt(shaft), tagIt(h1), tagIt(h2))
      if (draggable) g.add(tagIt(new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 52, 8), this.grab)))
      // Cylinders run along +Y; turn them onto the axis.
      if (ax === "x") g.rotation.z = -Math.PI / 2
      if (ax === "z") g.rotation.x = Math.PI / 2
    } else {
      const R = 15
      const sweep = Math.PI * 1.6
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.7, 8, 48, sweep), mat)
      const head = new THREE.Mesh(new THREE.ConeGeometry(2.2, 5.5, 16), mat)
      head.position.set(Math.cos(sweep) * R, Math.sin(sweep) * R, 0)
      head.rotation.z = sweep
      g.add(tagIt(ring), tagIt(head))
      if (draggable) g.add(tagIt(new THREE.Mesh(new THREE.TorusGeometry(R, 3.2, 6, 32, sweep), this.grab)))
      // Torus lies in XY (around Z); turn it to circle the right axis.
      if (ax === "x") g.rotation.y = Math.PI / 2
      if (ax === "y") g.rotation.x = Math.PI / 2
    }
    return g
  }
}
