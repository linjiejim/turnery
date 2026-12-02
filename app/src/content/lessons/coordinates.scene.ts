import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { datumPlane, faces, label, paint } from "@/three/build"
import { shownBounds, VIEW_DIRS, type ViewName, type Viewer } from "@/three/viewer"
import { byLocale, t } from "@/lib/i18n"
import { L, SIDE, WORLD, cap, lBlock, rect } from "./coordinates.solid"
import { LessonScene } from "./scene"

/**
 * 0.1.1 · 0.1.2 「坐标系与视图」: three labelled axes at the origin and an asymmetric L-block beside
 * them, played step by step (docs/specs/2026-11-30-lesson-playback.md). +Z is found by the right-hand
 * rule (a left-handed frame mirrors the part), the camera orbits / pans / zooms around a center (moved
 * off the part, a turn swings the part out of view), the standard views each face one set of faces,
 * the hole is found with them, and Z-up turns into Y-up (a part brought over as-is lies down).
 *
 * The viewer's world is always Z-up. "Y-up" turns the axis frame a quarter turn about X while the part
 * stays upright on screen: the same picture, different names (上视 looks at XZ instead of XY).
 *
 * `enter(step)` rebuilds the step's starting point from scratch, so the lesson can jump back as well as
 * on; what the learner did themselves (the checklists, the face they found) stays done.
 */
export type Up = "z" | "y"
export type Hand = "right" | "left"

export type CoordState = {
  step: number
  /** The learner clicked the right way for +Z (step 1's try). */
  zFound: boolean
  wrongZ: boolean
  orbited: boolean
  panned: boolean
  zoomed: boolean
  backToIso: boolean
  atRight: boolean
  foundHole: boolean
  /** Direction (+X, −Y…) of the last face clicked that has no hole. */
  wrongFace: string | null
  /** Looked straight down (上视) while in Y-up mode. */
  topInY: boolean
  /** The demo has grown +Z. */
  zShown: boolean
  /** Step 1: a left-handed frame flips Z, and the part drawn in it is mirrored. */
  hand: Hand
  /** Step 2: the camera turned about the center (degrees from isometric) and the center moved along +X (mm). */
  orbit: number
  pan: number
  /** Step 2: no corner of the part is on screen. */
  lost: boolean
  /** The standard view the camera is at, if any. */
  view: ViewName | null
  up: Up
  /** Step 6: the part came from a Z-up package with its coordinates as they were. */
  asIs: boolean
}

const AXIS_LEN = 62
/** The part sits beside the origin so the axes stay readable. */
const PART_AT = new THREE.Vector3(-52, 40, 0)
const FOCUS = new THREE.Vector3(-20, 20, 6)
const DIST = 360
/** Step 2 moves the center along +X: far enough, a turn swings the part out of any view's frame. */
const PAN_DIR = new THREE.Vector3(1, 0, 0)
const X = new THREE.Vector3(1, 0, 0)
const Z = new THREE.Vector3(0, 0, 1)
const DIR_NAMES: [THREE.Vector3, string][] = [
  [new THREE.Vector3(1, 0, 0), "+X"],
  [new THREE.Vector3(-1, 0, 0), "−X"],
  [new THREE.Vector3(0, 1, 0), "+Y"],
  [new THREE.Vector3(0, -1, 0), "−Y"],
  [new THREE.Vector3(0, 0, 1), "+Z"],
  [new THREE.Vector3(0, 0, -1), "−Z"],
]
const VIEW_ORDER: ViewName[] = ["front", "back", "left", "right", "top", "bottom", "iso"]
/** Faces of the part named in coordinates.solid.ts that each straight-on view looks at. */
const NAMED_FACING: Partial<Record<ViewName, string[]>> = { front: ["front"], back: ["back"], left: ["left", "hole", "hole-bottom"] }

/** Step 6's failure: Y-up, and the Z-up part brought over as it was, so its +Z points to the front. */
export const lyingDown = (s: CoordState) => s.step === 5 && s.up === "y" && s.asIs

const initial = (): CoordState => ({
  step: 0,
  zFound: false,
  wrongZ: false,
  orbited: false,
  panned: false,
  zoomed: false,
  backToIso: false,
  atRight: false,
  foundHole: false,
  wrongFace: null,
  topInY: false,
  zShown: false,
  hand: "right",
  orbit: 0,
  pan: 0,
  lost: false,
  view: null,
  up: "z",
  asIs: false,
})

export class CoordinatesScene extends LessonScene<CoordState> {
  /** The model coordinate frame: arrows + labels. Rotated a quarter turn for Y-up. */
  private frame = new THREE.Group()
  private arrows: THREE.Group[] = []
  private axisMats = [0, 1, 2].map(() => new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0 }))
  private candidates = new THREE.Group()
  private part: THREE.Group
  /** Highlights laid over the faces that share one mesh in the part ("sides"), per view. */
  private patches = new Map<ViewName, THREE.Group>()
  private planes = new THREE.Group()
  private planesFor: Up | null = null
  /** Step 2's orbit center, drawn where the camera turns about. */
  private pivot = new THREE.Group()
  private handLabel: THREE.Object3D
  private lostLabel: THREE.Object3D
  private lyingLabel: THREE.Object3D
  private frameAngle = 0
  /** +Z's length (grows when found), its sign (−1 when left-handed), the part's tip-over angle, axis pulses. */
  private zGrow = 1
  private zScale = 1
  private tilt = 0
  private pulses = [1, 1, 1]
  private zoom = 1
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0
  /** Where the last scripted camera move left the view; the learner's own moves are measured from it. */
  private track: { dir: THREE.Vector3; target: THREE.Vector3; dist: number } | null = null
  private moveToken = 0
  /** The learner has moved the camera since the script last placed it. */
  private moved = false
  private down: { x: number; y: number } | null = null

  constructor(v: Viewer, emit: (s: CoordState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.buildFrame()
    this.buildCandidates()
    const { group } = lBlock(v.kit, { kind: "left-blind" })
    group.position.copy(PART_AT)
    this.part = group
    this.buildPatches()
    this.buildPivot()
    const warn = "border-destructive text-destructive font-sans"
    this.handLabel = label(t("左手系：Z 反了，同样的坐标画出来是镜像", "Left-handed: Z flips, and the same coordinates draw a mirror image"), PART_AT.clone().add(new THREE.Vector3(0, 0, 24)), warn)
    this.lostLabel = label(t("零件甩出画面了：转的中心不在零件上", "The part swung out of view: the center isn't on it"), new THREE.Vector3(0, 0, 16), warn)
    this.pivot.add(this.lostLabel)
    this.lyingLabel = label(t("躺倒了：原来朝上的 +Z 在这里指向前方", "Lying down: the +Z that was up now points to the front"), PART_AT.clone().add(new THREE.Vector3(0, -20, 54)), warn)
    this.root.add(this.frame, this.candidates, this.part, this.planes, this.pivot, this.handLabel, this.lyingLabel)
    // Home centres on the part: not on the axes, nor on the pivot dot that follows the orbit centre wherever it was panned.
    this.own(v.setHome(() => shownBounds(this.part)))

    const el = v.renderer.domElement
    const onDown = (e: PointerEvent) => {
      // The learner takes the camera: a scripted move still under way stops where it is.
      this.v.tweens.cancel("camera")
      this.down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null
    }
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
      this.onClick(e)
    }
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    this.own(() => el.removeEventListener("pointerdown", onDown))
    this.own(() => el.removeEventListener("pointerup", onUp))
    this.own(v.onCameraChange(() => this.checkCamera()))
  }

  dispose() {
    super.dispose()
    for (const m of this.axisMats) m.dispose()
  }

  enter(step: number) {
    this.gen++
    for (const tag of ["z-grow", "hand", "frame", "tilt", "pulse0", "pulse1", "pulse2"]) this.v.tweens.cancel(tag)
    const s = this.state
    const up: Up = step >= 5 ? "y" : "z"
    this.frameAngle = up === "y" ? Math.PI / 2 : 0
    this.zGrow = 1
    this.zScale = 1
    this.tilt = 0
    this.pulses = [1, 1, 1]
    this.zoom = 1
    this.state = {
      ...initial(),
      step,
      up,
      view: s.view,
      // What the learner did themselves stays done; step 1 hides +Z again so it can be found again.
      zFound: step === 0 ? false : s.zFound,
      orbited: s.orbited,
      panned: s.panned,
      zoomed: s.zoomed,
      backToIso: s.backToIso,
      atRight: s.atRight,
      foundHole: s.foundHole,
      topInY: s.topInY,
    }
    this.set({})
    const { pos, target } = this.pose(0, 0, 1)
    this.script(this.v.flyTo(pos, target, 800))
  }

  // ------------------------------------------------------------ played (show)

  /** Played: an axis grows a little and back, as the words name it. */
  pulse(i: 0 | 1 | 2) {
    const g = this.gen
    this.v.tweens.run(700, (k) => {
      if (g !== this.gen) return
      this.pulses[i] = 1 + 0.3 * Math.sin(Math.PI * k)
      this.render()
    }, { tag: `pulse${i}` })
  }

  /** Played: +Z grows out of the origin, the way the right-hand rule says. */
  showZ() {
    if (this.zVisible()) return
    this.zGrow = 0
    this.set({ zShown: true })
    this.growZ()
  }

  /** Played: the camera glides to an orbit / pan / zoom, the sliders moving with it. */
  glide(to: { orbit?: number; pan?: number; zoom?: number }, ms = 1000) {
    const g = this.gen
    const from = { orbit: this.state.orbit, pan: this.state.pan, zoom: this.zoom }
    const end = { orbit: to.orbit ?? from.orbit, pan: to.pan ?? from.pan, zoom: to.zoom ?? from.zoom }
    this.script(
      this.v.tweens.run(ms, (k) => g === this.gen && this.place(lerp(from.orbit, end.orbit, k), lerp(from.pan, end.pan, k), lerp(from.zoom, end.zoom, k)), { tag: "camera" }),
    )
  }

  /** Played: fly to a standard view (the learner's own view changes go through `view`). */
  showView(name: ViewName) {
    this.script(this.v.setView(name, { target: FOCUS.clone(), distance: DIST }))
  }

  // ------------------------------------------------------------ actions (the learner)

  pickZ(upwards: boolean) {
    if (this.state.zFound) return
    if (!upwards) {
      this.set({ wrongZ: true })
      return
    }
    this.zGrow = 0
    this.set({ zFound: true, wrongZ: false })
    this.growZ()
  }

  /** Step 1's try: +Z hidden again, to find it yourself. */
  hideZ() {
    this.v.tweens.cancel("hand")
    this.zScale = 1
    this.set({ zShown: false, zFound: false, wrongZ: false, hand: "right" })
  }

  /** Right- or left-handed: Z flips sides, and the part, drawn from the same numbers, flips with it. */
  setHand(hand: Hand) {
    if (hand === this.state.hand) return
    const patch: Partial<CoordState> = { hand }
    if (!this.zVisible()) {
      this.zGrow = 1
      patch.zShown = true
    }
    this.set(patch)
    const g = this.gen
    const from = this.zScale
    const to = hand === "left" ? -1 : 1
    this.v.tweens.run(900, (k) => {
      if (g !== this.gen) return
      this.zScale = lerp(from, to, k)
      this.render()
    }, { tag: "hand" })
  }

  /** The learner's slider: turn about the center (a demo still gliding stops). */
  turn(orbit: number) {
    this.v.tweens.cancel("camera")
    this.place(orbit, this.state.pan, this.zoom)
    this.recapture()
  }

  /** The learner's slider: move the center along +X. */
  shift(pan: number) {
    this.v.tweens.cancel("camera")
    this.place(this.state.orbit, pan, this.zoom)
    this.recapture()
  }

  view(name: ViewName) {
    this.v.setView(name, { target: FOCUS.clone(), distance: DIST })
  }

  setUp(up: Up) {
    if (up === this.state.up) return
    const g = this.gen
    const from = this.frameAngle
    const to = up === "y" ? Math.PI / 2 : 0
    this.set({ up })
    this.v.tweens.run(1100, (k) => {
      if (g !== this.gen) return
      this.frameAngle = from + (to - from) * k
      this.render()
    }, { tag: "frame" })
    this.tiltTowards()
  }

  /** Step 6: the part brought over with its coordinates as they were, or stood up. */
  setAsIs(asIs: boolean) {
    if (asIs === this.state.asIs) return
    this.set({ asIs })
    this.tiltTowards()
  }

  /** Screen-space directions of the model axes (for the corner triad). */
  screenAxes() {
    const m = this.v.camera.matrixWorldInverse
    return [0, 1, 2].map((i) => {
      const d = new THREE.Vector3().setComponent(i, i === 2 ? Math.sign(this.zScale) || 1 : 1).applyQuaternion(this.frame.quaternion).transformDirection(m)
      return { x: d.x, y: -d.y }
    })
  }

  onCamera(cb: () => void) {
    return this.v.onCameraChange(cb)
  }

  // ------------------------------------------------------------ camera

  private pose(orbit: number, pan: number, zoom: number) {
    const target = FOCUS.clone().addScaledVector(PAN_DIR, pan)
    const dir = VIEW_DIRS.iso.clone().applyAxisAngle(Z, THREE.MathUtils.degToRad(orbit))
    return { pos: target.clone().addScaledVector(dir, DIST * zoom), target }
  }

  private place(orbit: number, pan: number, zoom: number) {
    const { pos, target } = this.pose(orbit, pan, zoom)
    const cam = this.v.camera
    cam.position.copy(pos)
    this.v.controls.target.copy(target)
    cam.lookAt(target)
    cam.updateMatrixWorld()
    this.zoom = zoom
    this.v.invalidate()
    const o = Math.round(orbit)
    const p = Math.round(pan)
    if (o !== this.state.orbit || p !== this.state.pan) this.set({ orbit: o, pan: p })
  }

  /** A camera move by the script: the learner's checklist ignores it, and measures from where it ends. */
  private script(p: Promise<void>) {
    const g = this.gen
    const token = ++this.moveToken
    this.track = null
    void p.then(() => {
      if (g === this.gen && token === this.moveToken) this.recapture()
    })
  }

  private recapture() {
    const v = this.v
    this.track = {
      dir: v.camera.position.clone().sub(v.controls.target).normalize(),
      target: v.controls.target.clone(),
      dist: v.camera.position.distanceTo(v.controls.target),
    }
    this.moved = false
  }

  /** Whether any corner of the part is on screen. */
  private offScreen() {
    const box = new THREE.Box3().setFromObject(this.part)
    const cam = this.v.camera
    cam.updateMatrixWorld()
    const p = new THREE.Vector3()
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          p.set(x, y, z).project(cam)
          if (p.z > -1 && p.z < 1 && Math.abs(p.x) <= 1 && Math.abs(p.y) <= 1) return false
        }
    return true
  }

  // ------------------------------------------------------------ input

  private onClick(e: PointerEvent) {
    if (this.state.step !== 3 || this.state.foundHole) return
    const hit = this.v.pick(e, faces(this.part))
    if (!hit) return
    const name = hit.object.name
    if (name === "left" || name === "hole" || name === "hole-bottom") {
      this.set({ foundHole: true, wrongFace: null })
      return
    }
    const n = hit.face?.normal.clone().transformDirection(hit.object.matrixWorld) ?? new THREE.Vector3()
    const best = DIR_NAMES.reduce((a, b) => (b[0].dot(n) > a[0].dot(n) ? b : a))
    this.set({ wrongFace: best[1] })
  }

  private checkCamera() {
    const s = this.state
    const v = this.v
    const dir = v.camera.position.clone().sub(v.controls.target).normalize()
    const near = (d: THREE.Vector3, deg: number) => dir.dot(d) > Math.cos(THREE.MathUtils.degToRad(deg))
    const patch: Partial<CoordState> = {}
    const view = VIEW_ORDER.find((n) => near(VIEW_DIRS[n], 2)) ?? null
    if (view !== s.view) patch.view = view
    if (s.step === 1) {
      if (this.pivot.position.distanceToSquared(v.controls.target) > 1e-4) {
        this.pivot.position.copy(v.controls.target)
        v.invalidate()
      }
      const lost = this.offScreen()
      if (lost !== s.lost) patch.lost = lost
    }
    const t = this.track
    if (t) {
      const dist = v.camera.position.distanceTo(v.controls.target)
      if (!this.moved && (dir.angleTo(t.dir) > 0.02 || v.controls.target.distanceTo(t.target) > 0.5 || Math.abs(dist - t.dist) > 0.5)) this.moved = true
      if (s.step === 1) {
        if (!s.orbited && dir.angleTo(t.dir) > THREE.MathUtils.degToRad(25)) patch.orbited = true
        if (!s.panned && v.controls.target.distanceTo(t.target) > 12) patch.panned = true
        if (!s.zoomed && Math.abs(dist - t.dist) > t.dist * 0.2) patch.zoomed = true
        if ((s.orbited || patch.orbited) && !s.backToIso && near(VIEW_DIRS.iso, 2)) patch.backToIso = true
      }
      if (s.step === 2 && !s.atRight && this.moved && near(VIEW_DIRS.right, 3)) patch.atRight = true
      if (s.step === 4 && s.up === "y" && !s.topInY && this.frameAngle > 1.5 && near(Z, 3)) patch.topInY = true
    }
    if (Object.keys(patch).length) this.set(patch)
  }

  // ------------------------------------------------------------ scene

  private zVisible() {
    const s = this.state
    return s.step > 0 || s.zShown || s.zFound
  }

  private growZ() {
    const g = this.gen
    this.v.tweens.run(700, (k) => {
      if (g !== this.gen) return
      this.zGrow = k
      this.render()
    }, { tag: "z-grow" })
  }

  private tiltTowards() {
    const g = this.gen
    const from = this.tilt
    const to = this.state.asIs && this.state.up === "y" ? Math.PI / 2 : 0
    this.v.tweens.run(1100, (k) => {
      if (g !== this.gen) return
      this.tilt = lerp(from, to, k)
      this.render()
    }, { tag: "tilt" })
  }

  private buildFrame() {
    const names = ["X", "Y", "Z"]
    const cls = ["text-axis-x", "text-axis-y", "text-axis-z"]
    for (let i = 0; i < 3; i++) {
      const dir = new THREE.Vector3().setComponent(i, 1)
      const g = arrow(dir, AXIS_LEN, this.axisMats[i], 1, 3, 9)
      const el = document.createElement("div")
      el.textContent = names[i]
      el.className = `font-sans text-title font-semibold ${cls[i]}`
      const l = new CSS2DObject(el)
      l.position.copy(dir).multiplyScalar(AXIS_LEN + 8)
      g.add(l)
      this.arrows.push(g)
      this.frame.add(g)
    }
    const dot = new THREE.Mesh(new THREE.SphereGeometry(2, 20, 14), this.v.kit.modelDark)
    this.frame.add(dot)
  }

  private buildCandidates() {
    for (const upwards of [true, false]) {
      const dir = new THREE.Vector3(0, 0, upwards ? 1 : -1)
      const g = arrow(dir, AXIS_LEN * 0.8, this.v.kit.ghost, 1, 3, 9)
      const el = document.createElement("button")
      el.type = "button"
      el.textContent = upwards ? t("Z 朝这边？", "Is Z this way?") : t("还是这边？", "Or this way?")
      el.className =
        "interactive cursor-pointer rounded-sm border border-primary bg-popover px-2 py-0.5 font-sans text-small text-primary transition-colors hover:bg-selected"
      el.addEventListener("pointerdown", (e) => e.stopPropagation())
      el.addEventListener("click", () => this.pickZ(upwards))
      const l = new CSS2DObject(el)
      l.position.copy(dir).multiplyScalar(AXIS_LEN * 0.8 + 10)
      g.add(l)
      this.candidates.add(g)
    }
  }

  /**
   * The faces "sides" holds as one mesh (bottom, right end, base top, upright's inner face and top), as
   * highlight patches a hair outside them, inset so the edges stay drawn. Front, back and left are their
   * own meshes and are painted instead.
   */
  private buildPatches() {
    const e = 0.15
    const i = 0.3
    const sets: [ViewName, THREE.BufferGeometry[]][] = [
      ["right", [cap(rect(L.y0 + i, i, L.y1 - i, L.base - i), [], L.x1 + e, SIDE, true), cap(rect(L.y0 + i, L.base + i, L.y1 - i, L.top - i), [], L.upX + e, SIDE, true)]],
      ["top", [cap(rect(L.upX + i, L.y0 + i, L.x1 - i, L.y1 - i), [], L.base + e, WORLD, true), cap(rect(L.x0 + i, L.y0 + i, L.upX - i, L.y1 - i), [], L.top + e, WORLD, true)]],
      ["bottom", [cap(rect(L.x0 + i, L.y0 + i, L.x1 - i, L.y1 - i), [], -e, WORLD, false)]],
    ]
    for (const [view, geos] of sets) {
      const g = new THREE.Group()
      for (const geo of geos) {
        const m = new THREE.Mesh(geo, this.v.kit.highlight)
        m.raycast = () => {}
        g.add(m)
      }
      g.visible = false
      this.patches.set(view, g)
      this.part.add(g)
    }
  }

  private buildPivot() {
    const dot = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 12), this.v.kit.highlight)
    const name = label(t("旋转中心", "Orbit center"), new THREE.Vector3(), "translate-x-12 border-transparent bg-transparent font-sans text-primary")
    this.pivot.add(dot, name)
    this.pivot.position.copy(FOCUS)
    this.pivot.visible = false
  }

  protected render() {
    const s = this.state
    const tk = this.v.tokens
    const kit = this.v.kit
    this.axisMats[0].color.copy(tk.axisX)
    this.axisMats[1].color.copy(tk.axisY)
    this.axisMats[2].color.copy(tk.axisZ)

    // Axes: X and Y pulse as they're named; +Z hides on step 1 until found, and flips when left-handed.
    const zs = Math.abs(this.zScale) < 0.001 ? 0.001 : this.zScale
    this.arrows[0].scale.setScalar(this.pulses[0])
    this.arrows[1].scale.setScalar(this.pulses[1])
    const zg = Math.max(0.001, this.zGrow) * this.pulses[2]
    this.arrows[2].scale.set(zg, zg, zg * zs)
    this.arrows[2].visible = this.zVisible()
    this.candidates.visible = s.step === 0 && !this.zVisible()
    this.frame.quaternion.setFromAxisAngle(X, this.frameAngle)

    // The part: mirrored with the frame (step 1), tipped onto its front when brought over as-is (step 6), resting on the grid.
    this.part.position.copy(PART_AT).setZ(PART_AT.z + L.y1 * Math.sin(this.tilt))
    this.part.quaternion.setFromAxisAngle(X, this.tilt)
    this.part.scale.set(1, 1, s.step === 0 ? zs : 1)

    // Steps 3–4: a straight-on view lights the faces it looks at; the face with the hole stays lit once found.
    const facing = (s.step === 2 || s.step === 3) && s.view && s.view !== "iso" ? s.view : null
    const lit = new Set(facing ? (NAMED_FACING[facing] ?? []) : [])
    if (s.foundHole && s.step === 3) for (const n of NAMED_FACING.left!) lit.add(n)
    paint(this.part, kit, () => "rest")
    for (const m of faces(this.part)) if (lit.has(m.name)) m.material = kit.highlight
    for (const [view, g] of this.patches) g.visible = facing === view

    // Datum planes (step 5): the same three squares, named after the current convention.
    const planeFor: Up | null = s.step === 4 && this.frameAngleSettled() ? s.up : null
    if (planeFor !== this.planesFor) {
      this.clear(this.planes)
      this.planesFor = planeFor
      if (planeFor) {
        const n = planeFor === "z" ? { top: "XY", front: "XZ" } : { top: "XZ", front: "XY" }
        const top = datumPlane(kit, "XY", 100, byLocale(`上视基准面 ${n.top}`, `Top plane ${n.top}`), [1, -1])
        ;(top.children[0] as THREE.Mesh).material = kit.planeHover
        const front = datumPlane(kit, "XZ", 100, byLocale(`前视基准面 ${n.front}`, `Front plane ${n.front}`), [-1, 1])
        // Its name grows away from the right plane's (on a phone the two met in the middle).
        front.children.find((o): o is CSS2DObject => o instanceof CSS2DObject)?.center.set(1, 0)
        const right = datumPlane(kit, "YZ", 100, byLocale("右视基准面 YZ", "Right plane YZ"), [1, 1])
        this.planes.add(top, front, right)
      }
    }

    this.pivot.visible = s.step === 1
    this.lostLabel.visible = s.step === 1 && s.lost
    this.handLabel.visible = s.step === 0 && s.hand === "left"
    this.lyingLabel.visible = lyingDown(s)
    this.v.invalidate()
  }

  private frameAngleSettled() {
    const target = this.state.up === "y" ? Math.PI / 2 : 0
    return Math.abs(this.frameAngle - target) < 1e-3
  }
}

/** An arrow from the origin along `dir`: shaft + cone. */
function arrow(dir: THREE.Vector3, length: number, mat: THREE.Material, shaftR: number, headR: number, headLen: number) {
  const g = new THREE.Group()
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(shaftR, shaftR, length - headLen, 16), mat)
  shaft.position.y = (length - headLen) / 2
  const head = new THREE.Mesh(new THREE.ConeGeometry(headR, headLen, 24), mat)
  head.position.y = length - headLen / 2
  const inner = new THREE.Group()
  inner.add(shaft, head)
  inner.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())
  g.add(inner)
  return g
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
