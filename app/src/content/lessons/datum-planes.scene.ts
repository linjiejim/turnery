import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { datumPlane, face, label, line, linearDim, tag } from "@/three/build"
import { arc } from "@/three/geom"
import type { MaterialKit } from "@/three/materials"
import { VIEW_DIRS, type Viewer } from "@/three/viewer"
import { byLocale, t } from "@/lib/i18n"
import { WORLD, boxFaces, cap, circle, walls } from "./coordinates.solid"
import { LessonScene } from "./scene"

/**
 * 0.1.3 「基准面」: the three default planes, then the three ways to make a
 * new one: offset (drag a handle), at an angle through an axis (drag or
 * slider), and mid-plane between two faces (click both). A sketch hangs on
 * the offset plane and rides along when the offset changes; a boss is
 * mirrored about the mid-plane, and about a wrong plane it lands off centre
 * or off the block.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, so the lesson can jump back as well as on; the `…To` methods act a step out with tweens
 * that stop writing once another step has been entered (`gen`).
 */
export type PlaneId = "XY" | "XZ" | "YZ"
export type EndFace = "-x" | "+x"
/** What the boss is mirrored about: the mid-plane of the end faces, the left end face, or a plane 50 from the Right plane. */
export type MirrorRef = "mid" | "face" | "offset"

export type DatumState = {
  step: number
  clicked: PlaneId[]
  lastClicked: PlaneId | null
  offset: number
  offsetDragged: boolean
  sketchMoved: boolean
  angle: number
  angleTouched: boolean
  picked: EndFace[]
  width: number
  widthChanged: boolean
  mirror: MirrorRef
}

export const PLANE_NAMES: Record<PlaneId, string> = byLocale(
  { XY: "上视基准面", XZ: "前视基准面", YZ: "右视基准面" },
  { XY: "Top plane", XZ: "Front plane", YZ: "Right plane" },
)

const PLANE = 80
/** Step 2 pushes 基准面1 to this; step 3 moves it up by OFFSET_MOVE. */
export const OFFSET_SHOWN = 30
export const OFFSET_MOVE = 20
export const ANGLE_SHOWN = 30
const SKETCH_R = 14

/** The block of step 5: its left end face stays at x = BLOCK_X0, it grows towards +X. */
export const BLOCK_X0 = 20
const BLOCK_Y = 25
const BLOCK_H = 30
export const WIDTH_START = 60
export const WIDTH_SHOWN = 80
/** The boss on the top face, BOSS_IN from the left end face; its mirror copy should sit BOSS_IN from the right one. */
export const BOSS_IN = 12
const BOSS_R = 5
const BOSS_H = 6
/** The fixed plane: 50 from the Right plane, which is the middle only while the block is 60 wide. */
export const FIXED_X = BLOCK_X0 + WIDTH_START / 2

/** Where the mirror plane is along X (null: no mid-plane picked yet). */
export function mirrorX(s: DatumState): number | null {
  if (s.mirror === "face") return BLOCK_X0
  if (s.mirror === "offset") return FIXED_X
  return s.picked.length === 2 ? BLOCK_X0 + s.width / 2 : null
}

/** Where the mirrored boss's centre lands. */
export function mirroredBossX(s: DatumState) {
  const m = mirrorX(s)
  return m === null ? null : 2 * m - (BLOCK_X0 + BOSS_IN)
}

/**
 * What went wrong with the mirror copy: it hangs off the block (`outside`), or it's on the block but
 * not where the symmetric twin belongs (`offCenter`); null when it is right (or there's no mirror yet).
 */
export function mirrorFault(s: DatumState): "outside" | "offCenter" | null {
  const x = mirroredBossX(s)
  if (x === null) return null
  if (x - BOSS_R < BLOCK_X0 - 0.01 || x + BOSS_R > BLOCK_X0 + s.width + 0.01) return "outside"
  if (Math.abs(x - (BLOCK_X0 + s.width - BOSS_IN)) > 0.5) return "offCenter"
  return null
}

const initial = (): DatumState => ({
  step: 0,
  clicked: [],
  lastClicked: null,
  offset: 0,
  offsetDragged: false,
  sketchMoved: false,
  angle: 0,
  angleTouched: false,
  picked: [],
  width: WIDTH_START,
  widthChanged: false,
  mirror: "mid",
})

export class DatumPlanesScene extends LessonScene<DatumState> {
  private defaults = new Map<PlaneId, THREE.Group>()
  private hover: PlaneId | EndFace | null = null
  private offsetGroup = new THREE.Group()
  private angleGroup = new THREE.Group()
  private block = new THREE.Group()
  private mid = new THREE.Group()
  private offsetHandle: CSS2DObject
  private angleHandle: CSS2DObject
  private down: { x: number; y: number } | null = null
  private originLabel: THREE.Object3D
  /** How much of Sketch1's circle is drawn (it is drawn as step 3 begins). */
  private draw = 1
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: DatumState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    for (const id of ["XY", "XZ", "YZ"] as PlaneId[]) {
      const corner: [number, number] = id === "XY" ? [1, -1] : id === "XZ" ? [-1, 1] : [1, 1]
      const p = datumPlane(v.kit, id, 100, `${PLANE_NAMES[id]} ${id}`, corner)
      this.defaults.set(id, p)
      this.root.add(p)
    }
    const dot = new THREE.Mesh(new THREE.SphereGeometry(1.4, 16, 12), v.kit.modelDark)
    this.originLabel = label(t("原点", "Origin"), new THREE.Vector3(0, 0, 0), "translate-x-6 border-transparent bg-transparent font-sans text-faint-foreground")
    this.root.add(dot, this.originLabel)

    this.offsetHandle = this.handle(t("拖动，改变偏移距离", "Drag to change the offset distance"), (e) => this.dragOffset(e))
    this.angleHandle = this.handle(t("拖动，改变角度", "Drag to change the angle"), (e) => this.dragAngle(e))
    this.root.add(this.offsetGroup, this.angleGroup, this.block, this.mid, this.offsetHandle, this.angleHandle)

    const el = v.renderer.domElement
    const onMove = (e: PointerEvent) => this.onHover(e)
    const onDown = (e: PointerEvent) => {
      this.down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null
    }
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 4) this.onClick(e)
    }
    el.addEventListener("pointermove", onMove)
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    this.own(() => el.removeEventListener("pointermove", onMove))
    this.own(() => el.removeEventListener("pointerdown", onDown))
    this.own(() => el.removeEventListener("pointerup", onUp))
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of ["offset", "angle", "width", "draw"]) this.v.tweens.cancel(tg)
    this.hover = null
    this.v.renderer.domElement.style.cursor = ""
    const s = this.state
    const next: DatumState = {
      ...initial(),
      step,
      // What the learner did themselves stays done.
      clicked: s.clicked,
      offsetDragged: s.offsetDragged,
      sketchMoved: s.sketchMoved,
      angleTouched: s.angleTouched,
      widthChanged: s.widthChanged,
    }
    // 基准面1 is pushed up in step 2 and moved again in step 3; 基准面2 is turned in step 4.
    if (step === 2) next.offset = OFFSET_SHOWN
    if (step >= 3) next.offset = OFFSET_SHOWN + OFFSET_MOVE
    if (step >= 4) next.angle = ANGLE_SHOWN
    // Sketch1's circle is drawn as step 3 begins (below); elsewhere it's whole.
    this.draw = step === 2 ? 0 : 1
    this.set(next)

    const v = this.v
    const fly = (target: THREE.Vector3, dir: THREE.Vector3, dist: number) => v.flyTo(target.clone().addScaledVector(dir.clone().normalize(), dist), target, 800)
    if (step === 0) fly(new THREE.Vector3(0, 0, 8), VIEW_DIRS.iso, 340)
    if (step === 1) fly(new THREE.Vector3(0, 0, 26), new THREE.Vector3(0.8, -1, 0.55), 300)
    if (step === 2) fly(new THREE.Vector3(0, 0, 34), new THREE.Vector3(0.8, -1, 0.55), 310)
    if (step === 3) fly(new THREE.Vector3(0, 26, 18), new THREE.Vector3(-1, -0.75, 0.55), 290)
    if (step === 4) fly(new THREE.Vector3(BLOCK_X0 + WIDTH_START / 2, 0, 14), VIEW_DIRS.iso, 300)

    if (step === 2) {
      const g = this.gen
      v.tweens.run(
        700,
        (k) => {
          if (g !== this.gen) return
          this.draw = k
          this.render()
        },
        { tag: "draw" },
      )
    }
  }

  // ------------------------------------------------------------ played (show)

  /** Light one of the default planes as its name is said (null: none). */
  point(id: PlaneId | null) {
    this.set({ lastClicked: id })
  }

  /** 基准面1 moves from where it is to `d`. */
  offsetTo(d: number, ms = 1000) {
    const g = this.gen
    const from = this.state.offset
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyOffset(from + (d - from) * k), { tag: "offset" })
  }

  /** 基准面2 turns from where it is to `deg`. */
  angleTo(deg: number, ms = 1000) {
    const g = this.gen
    const from = this.state.angle
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyAngle(from + (deg - from) * k), { tag: "angle" })
  }

  /** The block widens (or narrows) to `w`, and the view follows its middle (the learner's own slider leaves the view alone). */
  widthTo(w: number, ms = 900) {
    const g = this.gen
    const from = this.state.width
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyWidth(from + (w - from) * k), { tag: "width" })
    this.frameBlock(w, ms)
  }

  /** Keep the block and the mirrored boss (wherever it landed) in the middle of the view, from the same side. */
  private frameBlock(width = this.state.width, ms = 800) {
    const v = this.v
    const bx = mirroredBossX({ ...this.state, width })
    const lo = Math.min(BLOCK_X0, bx === null ? BLOCK_X0 : bx - BOSS_R)
    const hi = Math.max(BLOCK_X0 + width, bx === null ? BLOCK_X0 : bx + BOSS_R)
    const c = new THREE.Vector3((lo + hi) / 2, 0, 14)
    const off = v.camera.position.clone().sub(v.controls.target)
    v.flyTo(c.clone().add(off), c, ms)
  }

  // ------------------------------------------------------------ actions (the learner)

  /** The learner's offset (the handle, a slider): a demo still moving it stops. */
  setOffset(d: number) {
    this.v.tweens.cancel("offset")
    const s = this.state
    const offset = clamp(Math.round(d), 5, 80)
    this.set({
      offset,
      offsetDragged: s.offsetDragged || s.step === 1,
      sketchMoved: s.sketchMoved || (s.step === 2 && offset !== s.offset),
    })
  }

  /** The predict reveal: the learner asked to see the plane move up by `dd`. */
  moveOffsetBy(dd: number) {
    this.set({ sketchMoved: true })
    this.offsetTo(clamp(this.state.offset + dd, 5, 80), 900)
  }

  private applyOffset(d: number) {
    this.set({ offset: clamp(Math.round(d), 0, 80) })
  }

  /** The learner's angle: a demo still turning it stops. */
  setAngle(a: number) {
    this.v.tweens.cancel("angle")
    this.set({ angle: clamp(Math.round(a), 0, 90), angleTouched: true })
  }

  private applyAngle(a: number) {
    this.set({ angle: clamp(Math.round(a), 0, 90) })
  }

  /** The learner's width: a demo still widening the block stops. */
  setWidth(w: number) {
    this.v.tweens.cancel("width")
    const width = clamp(Math.round(w), 30, 90)
    this.set({ width, widthChanged: this.state.widthChanged || width !== this.state.width })
  }

  private applyWidth(w: number) {
    this.set({ width: clamp(Math.round(w), 30, 90) })
  }

  /** What the boss is mirrored about. Choosing the mid-plane picks both end faces if they aren't yet. */
  setMirror(mirror: MirrorRef) {
    const patch: Partial<DatumState> = { mirror }
    if (mirror === "mid" && this.state.picked.length < 2) patch.picked = ["+x", "-x"]
    this.set(patch)
    // A boss mirrored off the block must stay in view.
    this.frameBlock()
  }

  /** Pick an end face for the mid-plane; the view turns so the other one can be seen, then faces the result. */
  pickFace(f: EndFace) {
    const s = this.state
    if (s.step !== 4 || s.mirror !== "mid" || s.picked.includes(f)) return
    this.set({ picked: [...s.picked, f] })
    const c = new THREE.Vector3(BLOCK_X0 + s.width / 2, 0, 14)
    // Last, from the front and a little left: the mid-plane at a slant, the far end towards the top right (clear of the feature tree).
    const dir = this.state.picked.length === 1 ? new THREE.Vector3(f === "+x" ? -1 : 1, -1.1, 0.85) : new THREE.Vector3(-0.35, -1, 0.6)
    this.v.flyTo(c.clone().addScaledVector(dir.normalize(), this.state.picked.length === 1 ? 300 : 320), c, 900)
  }

  // ------------------------------------------------------------ input

  private planeHit(e: PointerEvent): PlaneId | null {
    const hit = this.v.pick(e, [...this.defaults.values()].map((p) => p.children[0]), false)
    return (hit?.object.userData.plane as PlaneId | undefined) ?? null
  }

  private faceHit(e: PointerEvent): EndFace | null {
    const hit = this.v.pick(e, this.block.children)
    const n = hit?.object.name
    return n === "-x" || n === "+x" ? n : null
  }

  private onHover(e: PointerEvent) {
    if (e.buttons) return
    const s = this.state
    const h = s.step === 0 ? this.planeHit(e) : s.step === 4 && s.mirror === "mid" && s.picked.length < 2 ? this.faceHit(e) : null
    if (h !== this.hover) {
      this.hover = h
      this.v.renderer.domElement.style.cursor = h ? "pointer" : ""
      this.render()
    }
  }

  private onClick(e: PointerEvent) {
    const s = this.state
    if (s.step === 0) {
      const id = this.planeHit(e)
      if (id) this.set({ lastClicked: id, clicked: s.clicked.includes(id) ? s.clicked : [...s.clicked, id] })
    }
    if (s.step === 4) {
      const f = this.faceHit(e)
      if (f) this.pickFace(f)
    }
  }

  private dragOffset(e: PointerEvent) {
    // Closest point on the vertical line through the handle to the pointer ray.
    const k = closestOnLine(this.v.ray(e), new THREE.Vector3(-PLANE / 2, -PLANE / 2, 0), new THREE.Vector3(0, 0, 1))
    // Snap to 5 mm while dragging; the slider gives exact values.
    if (k !== null) this.setOffset(Math.round(k / 5) * 5)
  }

  private dragAngle(e: PointerEvent) {
    const hit = this.v.rayOnPlane(e, new THREE.Plane(new THREE.Vector3(1, 0, 0), 0))
    if (!hit) return
    this.setAngle(Math.round(THREE.MathUtils.radToDeg(Math.atan2(hit.z, Math.max(0.001, hit.y))) / 5) * 5)
  }

  private handle(title: string, onDrag: (e: PointerEvent) => void) {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = title
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      const move = (ev: PointerEvent) => onDrag(ev)
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        el.removeEventListener("pointercancel", up)
        this.v.controls.enabled = true
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
      el.addEventListener("pointercancel", up)
    })
    const o = new CSS2DObject(el)
    o.visible = false
    return o
  }

  // ------------------------------------------------------------ scene

  protected render() {
    const s = this.state
    const kit = this.v.kit

    for (const [id, p] of this.defaults) {
      const fill = p.children[0] as THREE.Mesh
      const lit = s.step === 0 && (this.hover === id || s.lastClicked === id)
      // After the tour only 上视 stays: it is the reference for the offset and the angle.
      p.visible = s.step === 0 || id === "XY"
      fill.material = lit || (s.step >= 1 && s.step <= 3 && id === "XY") ? kit.planeHover : kit.plane
    }

    // 基准面1: offset from 上视, with its distance and (from step 3) a sketch on it.
    this.clear(this.offsetGroup)
    const showOffset = s.step === 1 || s.step === 2
    if (showOffset && s.offset >= 1) {
      const z = s.offset
      const p = datumPlane(kit, "XY", PLANE, t("基准面1", "Plane1"), [1, 1])
      p.position.z = z
      ;(p.children[0] as THREE.Mesh).material = kit.planeHover
      this.offsetGroup.add(p)
      const a = new THREE.Vector3(PLANE / 2, -PLANE / 2, 0)
      this.offsetGroup.add(linearDim(kit, a, a.clone().setZ(z), new THREE.Vector3(1, 0, 0), 10, `${z} mm`))
      if (s.step === 2) {
        const pts = arc([0, 0], SKETCH_R, 0, Math.PI * 2 * Math.max(0.02, this.draw), 64).map(([x, y]) => new THREE.Vector3(x, y, z + 0.05))
        this.offsetGroup.add(line(pts, kit.sketch))
        this.offsetGroup.add(line([new THREE.Vector3(-3, 0, z + 0.05), new THREE.Vector3(3, 0, z + 0.05)], kit.sketchThin))
        this.offsetGroup.add(line([new THREE.Vector3(0, -3, z + 0.05), new THREE.Vector3(0, 3, z + 0.05)], kit.sketchThin))
        if (this.draw >= 1) this.offsetGroup.add(tag(t("草图1", "Sketch1"), new THREE.Vector3(SKETCH_R + 2, -SKETCH_R, z)))
      }
    }
    this.offsetHandle.visible = showOffset
    this.offsetHandle.position.set(-PLANE / 2, -PLANE / 2, s.offset)

    // 基准面2: through the X axis, at an angle to 上视.
    this.clear(this.angleGroup)
    const showAngle = s.step === 3
    const th = THREE.MathUtils.degToRad(s.angle)
    if (showAngle) {
      const pivot = new THREE.Group()
      const p = datumPlane(kit, "XY", PLANE, t(`基准面2 · ${s.angle}°`, `Plane2 · ${s.angle}°`), [1, 1])
      p.position.y = PLANE / 2
      ;(p.children[0] as THREE.Mesh).material = kit.planeHover
      pivot.add(p)
      pivot.rotation.x = th
      this.angleGroup.add(pivot)
      this.angleGroup.add(line([new THREE.Vector3(-PLANE / 2 - 12, 0, 0), new THREE.Vector3(PLANE / 2 + 12, 0, 0)], kit.construction))
      this.angleGroup.add(label(t("参考轴：X 轴", "Reference axis: X axis"), new THREE.Vector3(PLANE / 2 + 14, 0, 0), "border-transparent bg-transparent font-sans text-faint-foreground"))
      if (s.angle > 0) {
        const r = 34
        const pts = arc([0, 0], r, 0, th, 32).map(([y, z]) => new THREE.Vector3(-PLANE / 2, y, z))
        this.angleGroup.add(line(pts, kit.dimension))
      }
      const mid = th / 2
      this.angleGroup.add(label(`${s.angle}°`, new THREE.Vector3(-PLANE / 2, Math.cos(mid) * 42, Math.sin(mid) * 42), "border-primary"))
      // At either end of its range it is one of the default planes again: nothing new to build.
      if (s.angleTouched && (s.angle === 0 || s.angle === 90)) {
        const text = s.angle === 0 ? t("0°：和上视基准面重合", "0°: the same as the Top plane") : t("90°：和前视基准面重合", "90°: the same as the Front plane")
        const at = new THREE.Vector3(PLANE / 4, Math.cos(th) * PLANE * 0.6, Math.sin(th) * PLANE * 0.6)
        this.angleGroup.add(label(text, at, "border-transparent bg-transparent font-sans text-muted-foreground"))
      }
    }
    this.angleHandle.visible = showAngle
    this.angleHandle.position.set(0, Math.cos(th) * PLANE, Math.sin(th) * PLANE)

    this.originLabel.visible = s.step !== 4

    // A block with a boss, and what the boss is mirrored about.
    this.clear(this.block)
    this.clear(this.mid)
    if (s.step === 4) this.renderBlock()
    this.v.invalidate()
  }

  private renderBlock() {
    const s = this.state
    const kit = this.v.kit
    const x0 = BLOCK_X0
    const x1 = BLOCK_X0 + s.width
    const fs = boxFaces(x0, x1, -BLOCK_Y, BLOCK_Y, 0, BLOCK_H)
    for (const [name, geo] of Object.entries(fs)) {
      const end = name === "-x" || name === "+x"
      const picked = s.mirror === "mid" && end && s.picked.includes(name as EndFace)
      // Mirrored about the left end face: that face is the mirror plane.
      const mirrorFace = s.mirror === "face" && name === "-x"
      const m = face(geo, kit, { name, role: picked || mirrorFace ? "highlight" : "model" })
      if (end && !picked && this.hover === name) m.material = kit.highlight
      this.block.add(m)
    }
    this.block.add(boss(kit, x0 + BOSS_IN, "model"))
    // Above the boss rather than on it.
    this.block.add(tag(t("凸台", "Boss"), new THREE.Vector3(x0 + BOSS_IN, 0, BLOCK_H + BOSS_H), "-translate-y-6"))

    const m = mirrorX(s)
    if (m === null) return
    const fault = mirrorFault(s)
    if (s.mirror !== "face") {
      const name = s.mirror === "mid" ? t("基准面3 · 中面", "Plane3 · Mid-plane") : t("基准面3 · 右视偏移 50", "Plane3 · Right plane + 50")
      const p = datumPlane(kit, "YZ", 70, name, [1, 1])
      p.position.set(m, 0, 15)
      ;(p.children[0] as THREE.Mesh).material = kit.planeHover
      this.mid.add(p)
      // The two sides of the plane: equal halves for the mid-plane; for the fixed plane, only while 60 wide.
      const y = -BLOCK_Y
      if (m - x0 >= 1) this.mid.add(linearDim(kit, new THREE.Vector3(x0, y, BLOCK_H), new THREE.Vector3(m, y, BLOCK_H), new THREE.Vector3(0, 0, 1), 10, fmt(m - x0)))
      if (x1 - m >= 1) this.mid.add(linearDim(kit, new THREE.Vector3(m, y, BLOCK_H), new THREE.Vector3(x1, y, BLOCK_H), new THREE.Vector3(0, 0, 1), 10, fmt(x1 - m)))
    } else {
      this.mid.add(label(t("镜像面：左端面", "Mirror plane: left end face"), new THREE.Vector3(x0, -BLOCK_Y, BLOCK_H + 4), "border-transparent bg-transparent font-sans text-faint-foreground"))
    }
    const bx = 2 * m - (BLOCK_X0 + BOSS_IN)
    this.mid.add(boss(kit, bx, "highlight"))
    if (fault) {
      const text =
        fault === "outside"
          ? s.mirror === "face"
            ? t("以左端面镜像：凸台被镜像到块外面了", "Mirrored about the left end face: the boss lands outside the block")
            : t("镜像面不在正中：凸台跑出了块", "The mirror plane is off centre: the boss runs off the block")
          : t("镜像面不在正中：两个凸台不对称", "The mirror plane is off centre: the bosses aren't symmetric")
      // In front of the boss and lower down: above it, the label would sit under the feature tree.
      this.mid.add(label(text, new THREE.Vector3(bx, -BLOCK_Y - 6, BLOCK_H / 2), "border-destructive text-destructive font-sans"))
    }
  }
}

/** A round boss Ø10 × 6 standing on the block's top face at x. */
function boss(kit: MaterialKit, x: number, role: "model" | "highlight") {
  const g = new THREE.Group()
  const loop = circle(x, 0, BOSS_R, 40)
  g.add(face(walls(loop, BLOCK_H, BLOCK_H + BOSS_H, WORLD, { smooth: true }), kit, { role }))
  g.add(face(cap(loop, [], BLOCK_H + BOSS_H, WORLD, true), kit, { role }))
  return g
}

const fmt = (v: number) => `${Math.round(v * 10) / 10}`

/** Parameter t along the line p0 + t·dir closest to the ray (null when parallel). */
function closestOnLine(ray: THREE.Ray, p0: THREE.Vector3, dir: THREE.Vector3) {
  const w0 = ray.origin.clone().sub(p0)
  const a = ray.direction.dot(ray.direction)
  const b = ray.direction.dot(dir)
  const c = dir.dot(dir)
  const d = ray.direction.dot(w0)
  const e = dir.dot(w0)
  const den = a * c - b * b
  if (Math.abs(den) < 1e-6) return null
  return (a * e - b * d) / den
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
