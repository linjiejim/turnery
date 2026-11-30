import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { t } from "@/lib/i18n"
import { face, label, line, linearDim } from "@/three/build"
import type { V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import { cap, circle, FRONT, rect, walls, WORLD } from "./coordinates.solid"
import { LessonScene } from "./scene"

/**
 * 0.2.3 「剖视」: a block with a counterbored through hole and a pocket
 * opening from the bottom (invisible from above). A section plane parallel
 * to the front plane is dragged through it; the kit's clipping fills the cut
 * solid, and the exact cross-section is drawn on the plane with optional
 * 45° hatching. The learner clicks the hollow regions that take no hatching.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, the demo moves (`look`, `slideTo`, `growHatch`, `markHollow`, `markSymbol`) are tweens that
 * a later step or the learner's own hand cancels, and the wrong choices are drawn: a cut off the hole's
 * center reads a chord, hatching inside the hollows reads as solid, a cut through solid only shows nothing.
 * Comments count steps from 1, as the page does; `state.step` counts from 0.
 */
export type Region = "solid" | "hole" | "cavity"

/** Hatching: none, on the cut solid only (right), or over the whole outline, hollows included (wrong). */
export type Hatch = "off" | "solid" | "all"

export type SectionState = {
  step: number
  /** Section plane position along Y (mm). The part spans y −25…25; the front part (y < cut) is removed. */
  cut: number
  /** Step 1: the hidden outlines drawn dashed on the front face, as an ordinary front view shows them. */
  hidden: boolean
  hatch: Hatch
  /** Step 4: the hollow regions named in the section. */
  marks: boolean
  /** Step 5: the cutting-plane symbol (thick strokes, arrows, letters) on the top. */
  symbol: boolean
  region: Region | null
  // What the learner did themselves (kept when the lesson jumps between steps).
  sawBelow: boolean
  moved: boolean
  triedOff: boolean
  foundHole: boolean
  foundCavity: boolean
}

// The part (mm): block 90 × 50 × 30.
const BX = 45
const BY = 25
const H = 30
// Counterbored through hole on the left: Ø10 through, Ø18 × 8 deep counterbore.
const HX = -22
const HR = 5
const CR = 9
const CB_Z = 22
// A pocket opening from the bottom on the right: 30 × 26 × 18 deep.
const CAV = { x0: 5, x1: 35, y: 13, h: 18 }

const START = -32
/** Step 3 starts this far off the hole's center: the chord reads 8 instead of 10. */
export const OFF = -3
/** Step 5's cut: through the cavity only. */
export const CAVITY_ONLY = 11

const initial = (): SectionState => ({
  step: 0,
  cut: START,
  hidden: false,
  hatch: "solid",
  marks: false,
  symbol: false,
  region: null,
  sawBelow: false,
  moved: false,
  triedOff: false,
  foundHole: false,
  foundCavity: false,
})

/** What a cut at y = d passes through. */
export function cutsThrough(d: number) {
  const a = Math.abs(d)
  return { part: a < BY, hole: a < HR, counterbore: a < CR, cavity: a < CAV.y }
}

/** Width of the hole and of the counterbore as they appear in a cut at y = d (0 when not cut). */
export function holeWidths(d: number) {
  const a = Math.abs(d)
  return { hole: a < HR ? 2 * Math.sqrt(HR * HR - d * d) : 0, counterbore: a < CR ? 2 * Math.sqrt(CR * CR - d * d) : 0 }
}

/**
 * Step 3's failure: a cut off the hole's center. Off by less than the radius it cuts a chord (narrower
 * than the diameter); further out it misses the through hole, then the counterbore too.
 */
export function offCenter(d: number): { kind: "chord"; width: number } | { kind: "counterbore" } | { kind: "none" } | null {
  const a = Math.abs(d)
  if (a === 0) return null
  if (a < HR) return { kind: "chord", width: holeWidths(d).hole }
  if (a < CR) return { kind: "counterbore" }
  return { kind: "none" }
}

/** Step 5's failure: a cut that shows nothing hidden, through solid only or past the part. */
export function showsNothing(d: number): "solid" | "missed" | null {
  const c = cutsThrough(d)
  if (!c.part) return "missed"
  return c.hole || c.counterbore || c.cavity ? null : "solid"
}

const TARGET = new THREE.Vector3(0, 0, 12)
/** Step 3 looks at the hole, a little from the front and above, to read its width in the section. */
const HOLE_VIEW = new THREE.Vector3(-6, 0, 13)
const dir = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize()

export class SectionViewsScene extends LessonScene<SectionState> {
  private part = new THREE.Group()
  private planeGroup = new THREE.Group()
  private section = new THREE.Group()
  private notes = new THREE.Group()
  private planeFill: THREE.Mesh | null = null
  private handleObj: CSS2DObject
  private clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), -START)
  private down: { x: number; y: number } | null = null
  /** The learner's own hand on the view (the demo's camera moves don't count as looking below). */
  private orbiting = false
  private gridOn = true
  /** How much of the hatching is drawn (it sweeps in when the demo turns it on). */
  private hatchK = 1
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0
  /** The learner has moved the plane in this step (step 2 starts outside the part: only their miss is a failure). */
  private handCut = false
  /** Flat fill for the cut, in the kit's cut colour: hides edges behind the plane that the back-face fill would let through. */
  private capMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })

  constructor(v: Viewer, emit: (s: SectionState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.buildPart()
    this.handleObj = this.handle()
    this.root.add(this.part, this.planeGroup, this.section, this.notes, this.handleObj)

    const el = v.renderer.domElement
    const onDown = (e: PointerEvent) => {
      this.down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null
      this.orbiting = true
    }
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      this.orbiting = false
      if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 4) this.onClick(e)
    }
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    el.addEventListener("pointercancel", onUp)
    this.own(() => el.removeEventListener("pointerdown", onDown))
    this.own(() => el.removeEventListener("pointerup", onUp))
    this.own(() => el.removeEventListener("pointercancel", onUp))
    this.own(v.onCameraChange(() => this.checkCamera()))
    // The kit's clipping is shared by every lesson: always switch it off on the way out.
    this.own(() => v.kit.setSection(null))
    this.own(() => v.showGrid(true))
    this.own(() => this.capMat.dispose())
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of ["cut", "hatch"]) this.v.tweens.cancel(tag)
    const s = this.state
    const next: SectionState = {
      ...initial(),
      step,
      // What the learner did themselves stays done.
      sawBelow: s.sawBelow,
      moved: s.moved,
      triedOff: s.triedOff,
      foundHole: s.foundHole,
      foundCavity: s.foundCavity,
    }
    if (step === 2) next.cut = OFF
    if (step >= 3) next.cut = 0
    // The hatching sweeps in as step 4 plays.
    if (step === 3) next.hatch = "off"
    this.hatchK = 1
    this.handCut = false
    this.state = next
    this.set({})

    const v = this.v
    if (step === 2) v.flyTo(HOLE_VIEW.clone().addScaledVector(dir(0.32, -1, 0.34), 250), HOLE_VIEW, 800)
    else if (step === 3) v.setView("front", { target: new THREE.Vector3(0, 0, 15), distance: 300 })
    else v.flyTo(TARGET.clone().addScaledVector(dir(0.85, -1.15, 0.8), 320), TARGET, 800)
  }

  // ------------------------------------------------------------ played (the demo)

  /** Played, step 1: look from below at the cavity, then from the front, where it is only dashed lines. */
  look(where: "below" | "front") {
    if (where === "below") {
      this.v.flyTo(TARGET.clone().addScaledVector(dir(0.7, -1, -0.85), 320), TARGET, 900)
      return
    }
    this.set({ hidden: true })
    this.v.setView("front", { target: new THREE.Vector3(0, 0, 15), distance: 300 })
  }

  /** Played: slide the plane to y = d (also the predict's reveal). */
  slideTo(d: number, ms = 1100) {
    const g = this.gen
    const from = this.state.cut
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyCut(from + (d - from) * k), { tag: "cut" })
  }

  /** Played, step 4: the hatching sweeps across the cut solid. */
  growHatch(ms = 1200) {
    const g = this.gen
    this.hatchK = 0
    this.set({ hatch: "solid" })
    this.v.tweens.run(ms, (k) => {
      if (g !== this.gen) return
      this.hatchK = k
      this.render()
    }, { tag: "hatch" })
  }

  /** Played, step 4: name the hollows in the section. */
  markHollow() {
    this.set({ marks: true })
  }

  /** Played, step 5: the cutting-plane symbol and its letter on the top. */
  markSymbol() {
    this.set({ symbol: true })
  }

  // ------------------------------------------------------------ actions (the learner)

  /** The learner's plane (handle, slider): a demo still sliding it stops. */
  setCut(d: number) {
    this.v.tweens.cancel("cut")
    const first = !this.handCut
    this.handCut = true
    const cut = Math.max(-32, Math.min(32, Math.round(d)))
    const s = this.state
    const patch: Partial<SectionState> = {}
    if (cut !== s.cut) patch.cut = cut
    if (!s.moved) patch.moved = true
    if (s.step === 2 && !s.triedOff && cut !== 0 && Math.abs(cut) < HR) patch.triedOff = true
    // The first touch redraws even at the same place: a miss by the learner's hand is drawn as one.
    if (first || Object.keys(patch).length) this.set(patch)
  }

  private applyCut(d: number) {
    const cut = Math.max(-32, Math.min(32, Math.round(d)))
    if (cut !== this.state.cut) this.set({ cut })
  }

  setHatch(h: Hatch) {
    this.v.tweens.cancel("hatch")
    this.hatchK = 1
    this.set({ hatch: h })
  }

  setHidden(on: boolean) {
    this.set({ hidden: on })
  }

  // ------------------------------------------------------------ input

  private checkCamera() {
    const v = this.v
    const d = v.camera.position.clone().sub(v.controls.target).normalize()
    // Seen from below, the ground grid would be drawn over the part's bottom face.
    const gridOn = d.z > -0.05
    if (gridOn !== this.gridOn) {
      this.gridOn = gridOn
      v.showGrid(gridOn)
    }
    if (!this.orbiting || this.state.step !== 0 || this.state.sawBelow) return
    if (d.z < -0.4) this.set({ sawBelow: true })
  }

  private onClick(e: PointerEvent) {
    const s = this.state
    if (s.step !== 3 || !this.planeFill) return
    const hit = this.v.pick(e, [this.planeFill], false)
    if (!hit) return
    const r = regionAt(hit.point.x, hit.point.z, s.cut)
    if (!r) return
    this.set({ region: r, foundHole: s.foundHole || r === "hole", foundCavity: s.foundCavity || r === "cavity" })
  }

  private handle() {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = t("拖动剖切平面", "Drag the cutting plane")
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(H + 8))
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (hit) this.setCut(hit.y)
      }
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

  private buildPart() {
    const kit = this.v.kit
    const outer = rect(-BX, -BY, BX, BY)
    const cb = circle(HX, 0, CR)
    const hole = circle(HX, 0, HR)
    const cav = rect(CAV.x0, -CAV.y, CAV.x1, CAV.y)
    const add = (geo: THREE.BufferGeometry, name: string, smooth = false) => this.part.add(face(geo, kit, { name, edges: smooth ? 40 : 30 }))
    add(walls(outer, 0, H, WORLD), "sides")
    add(cap(outer, [cb], H, WORLD, true), "top")
    add(walls(cb, CB_Z, H, WORLD, { inward: true, smooth: true }), "counterbore", true)
    add(cap(cb, [hole], CB_Z, WORLD, true), "counterbore-floor")
    add(walls(hole, 0, CB_Z, WORLD, { inward: true, smooth: true }), "hole", true)
    add(cap(outer, [hole, cav], 0, WORLD, false), "bottom")
    add(walls(cav, 0, CAV.h, WORLD, { inward: true }), "cavity")
    add(cap(cav, [], CAV.h, WORLD, false), "cavity-ceiling")
  }

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const d = s.cut
    const on = s.step >= 1

    this.clip.constant = -d
    kit.setSection(on ? this.clip : null)

    // The section plane itself.
    this.clear(this.planeGroup)
    this.planeFill = null
    if (on) {
      const w = BX + 12
      const z0 = -8
      const z1 = H + 8
      const corners = [new THREE.Vector3(-w, d, z0), new THREE.Vector3(w, d, z0), new THREE.Vector3(w, d, z1), new THREE.Vector3(-w, d, z1)]
      const geo = new THREE.BufferGeometry().setFromPoints([corners[0], corners[1], corners[2], corners[0], corners[2], corners[3]])
      this.planeFill = new THREE.Mesh(geo, kit.plane)
      const border = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(corners), kit.planeEdge)
      border.raycast = () => {}
      const name = label(t("剖切平面", "Cutting plane"), new THREE.Vector3(-w, d, z1), "border-transparent bg-transparent font-sans text-faint-foreground")
      name.center.set(0, 1)
      this.planeGroup.add(this.planeFill, border, name)
    }
    this.handleObj.visible = on && s.step !== 3
    this.handleObj.position.set(BX + 12, d, H + 8)

    // The exact cross-section on the plane, and its hatching.
    this.clear(this.section)
    const y = d - 0.06
    const at = (x: number, z: number, dy = 0) => new THREE.Vector3(x, y - dy, z)
    const loops = on ? sectionLoops(d) : []
    if (on) {
      this.capMat.color.copy(this.v.tokens.cut)
      for (const loop of loops) this.section.add(new THREE.Mesh(cap(loop, [], -(d - 0.02), FRONT, true), this.capMat))
      for (const loop of loops) this.section.add(line([...loop, loop[0]].map(([x, z]) => at(x, z)), kit.sketch))
      if (s.step >= 3 && s.hatch !== "off" && loops.length) {
        // Wrong on purpose: the whole outline, hollows and all.
        const area = s.hatch === "all" ? [rect(-BX, 0, BX, H)] : loops
        const segs = hatch(area, 3)
        const n = Math.round(segs.length * this.hatchK)
        for (const [a, b] of segs.slice(0, n)) this.section.add(line([at(a[0], a[1], 0.02), at(b[0], b[1], 0.02)], kit.dimension))
      }
    }

    // Notes: hidden lines, measured widths, the hollows' names, the cutting symbol, and what went wrong.
    this.clear(this.notes)
    const fail = (text: string, pos: THREE.Vector3) => this.notes.add(label(text, pos, "border-destructive text-destructive font-sans"))
    if (s.step === 0 && s.hidden) {
      // An ordinary front view: what is inside can only be drawn dashed, over the outline.
      const fy = -BY - 0.3
      const segs: [number, number, number, number][] = [
        [HX - HR, 0, HX - HR, CB_Z],
        [HX + HR, 0, HX + HR, CB_Z],
        [HX - CR, CB_Z, HX - CR, H],
        [HX + CR, CB_Z, HX + CR, H],
        [HX - CR, CB_Z, HX + CR, CB_Z],
        [CAV.x0, 0, CAV.x0, CAV.h],
        [CAV.x1, 0, CAV.x1, CAV.h],
        [CAV.x0, CAV.h, CAV.x1, CAV.h],
      ]
      for (const [x0, z0, x1, z1] of segs) this.notes.add(line([new THREE.Vector3(x0, fy, z0), new THREE.Vector3(x1, fy, z1)], kit.path))
    }
    if (s.step === 1 && this.handCut && !cutsThrough(d).part) fail(t("剖切平面在零件外面：什么也没切到", "The plane misses the part: nothing is cut"), at(0, H + 20, 0.1))
    if (s.step === 2 && on) {
      const w = holeWidths(d)
      const up = new THREE.Vector3(0, 0, 1)
      if (w.hole) this.notes.add(linearDim(kit, at(HX - w.hole / 2, 0, 0.1), at(HX + w.hole / 2, 0, 0.1), up, -8, w.hole.toFixed(1)))
      if (w.counterbore) this.notes.add(linearDim(kit, at(HX - w.counterbore / 2, H, 0.1), at(HX + w.counterbore / 2, H, 0.1), up, 8, w.counterbore.toFixed(1)))
      const off = offCenter(d)
      const a = Math.abs(d)
      if (off && cutsThrough(d).part) {
        const text =
          off.kind === "chord"
            ? t(`偏离孔中心 ${a} mm：孔宽只量到 ${off.width.toFixed(1)}，实际 Ø10`, `${a} mm off the hole's center: it reads ${off.width.toFixed(1)}, not Ø10`)
            : off.kind === "counterbore"
              ? t(`偏离孔中心 ${a} mm：通孔没切到`, `${a} mm off the hole's center: the through hole is missed`)
              : t("没切到孔", "The hole isn't cut")
        fail(text, at(HX + 8, H + 20, 0.1))
      } else if (off) fail(t("剖切平面在零件外面：什么也没切到", "The plane misses the part: nothing is cut"), at(0, H + 20, 0.1))
    }
    if (s.step === 3 && on && loops.length) {
      if (s.marks && s.hatch !== "all") {
        const c = cutsThrough(d)
        if (c.hole) this.notes.add(label(t("孔：空的", "Hole: empty"), at(HX, 11, 0.1), "font-sans"))
        if (c.cavity) this.notes.add(label(t("空腔：空的", "Cavity: empty"), at((CAV.x0 + CAV.x1) / 2, CAV.h / 2, 0.1), "font-sans"))
      }
      if (s.hatch === "all") fail(t("孔和空腔也画了剖面线：看着像实心的", "Hatching in the hole and the cavity: they read as solid"), at(0, H + 12, 0.1))
    }
    if (s.step === 4) {
      if (s.symbol) this.drawSymbol(d)
      const nothing = showsNothing(d)
      if (nothing === "solid") fail(t("只剖到实体：孔和空腔都没表达出来", "Solid only: neither the hole nor the cavity shows"), at(0, H + 18, 0.1))
      if (nothing === "missed") fail(t("剖切平面在零件外面：什么也没切到", "The plane misses the part: nothing is cut"), at(0, H + 18, 0.1))
    }
    this.v.invalidate()
  }

  /**
   * The cutting-plane symbol as a top view shows it: a short thick stroke at each end of the plane's
   * trace, just outside the outline, an arrow at its outer end pointing the way the section is viewed
   * (towards the part that stays, +y), and the letter A.
   */
  private drawSymbol(d: number) {
    const kit = this.v.kit
    const z = H + 0.3
    for (const side of [-1, 1]) {
      const inner = side * (BX + 3)
      const outer = side * (BX + 11)
      this.notes.add(line([new THREE.Vector3(inner, d, z), new THREE.Vector3(outer, d, z)], kit.sketch))
      const tip = new THREE.Vector3(outer, d + 9, z)
      this.notes.add(line([new THREE.Vector3(outer, d, z), tip], kit.dimension))
      this.notes.add(line([new THREE.Vector3(outer - 1.4, d + 6, z), tip, new THREE.Vector3(outer + 1.4, d + 6, z)], kit.dimension))
      this.notes.add(label("A", new THREE.Vector3(outer + side * 4, d + 9, z), "border-transparent bg-transparent font-sans font-semibold text-foreground"))
    }
  }
}

// ------------------------------------------------------------------ section geometry

/** Which region of the section (x, z) falls in, at a cut y = d; null outside the part. */
export function regionAt(x: number, z: number, d: number): Region | null {
  if (Math.abs(d) >= BY || x < -BX || x > BX || z < 0 || z > H) return null
  const hw = Math.abs(d) < HR ? Math.sqrt(HR * HR - d * d) : 0
  const cw = Math.abs(d) < CR ? Math.sqrt(CR * CR - d * d) : 0
  if ((z < CB_Z && Math.abs(x - HX) < hw) || (z >= CB_Z && Math.abs(x - HX) < cw)) return "hole"
  if (Math.abs(d) < CAV.y && x > CAV.x0 && x < CAV.x1 && z < CAV.h) return "cavity"
  return "solid"
}

/** The cross-section at y = d as closed (x, z) loops, counter-clockwise. */
export function sectionLoops(d: number): V2[][] {
  if (Math.abs(d) >= BY) return []
  const hw = Math.abs(d) < HR ? Math.sqrt(HR * HR - d * d) : 0
  const cw = Math.abs(d) < CR ? Math.sqrt(CR * CR - d * d) : 0
  const pocket: V2[] = Math.abs(d) < CAV.y ? [[CAV.x0, 0], [CAV.x0, CAV.h], [CAV.x1, CAV.h], [CAV.x1, 0]] : []
  if (hw > 0) {
    const left: V2[] = [[-BX, 0], [HX - hw, 0], [HX - hw, CB_Z], [HX - cw, CB_Z], [HX - cw, H], [-BX, H]]
    const right: V2[] = [[HX + hw, 0], ...pocket, [BX, 0], [BX, H], [HX + cw, H], [HX + cw, CB_Z], [HX + hw, CB_Z]]
    return [left, right]
  }
  const top: V2[] = cw > 0 ? [[HX + cw, H], [HX + cw, CB_Z], [HX - cw, CB_Z], [HX - cw, H]] : []
  return [[[-BX, 0], ...pocket, [BX, 0], [BX, H], ...top, [-BX, H]]]
}

/** 45° hatch segments inside the loops (even-odd), `gap` mm apart, swept from left to right. */
export function hatch(loops: V2[][], gap: number): [V2, V2][] {
  const out: [V2, V2][] = []
  if (!loops.length) return out
  const all = loops.flat()
  const cs = all.map(([x, z]) => x - z)
  const step = gap * Math.SQRT2
  const lo = Math.ceil(Math.min(...cs) / step) * step
  const hi = Math.max(...cs)
  for (let c = lo; c <= hi; c += step) {
    const ts: number[] = []
    for (const loop of loops) {
      for (let i = 0; i < loop.length; i++) {
        const p = loop[i]
        const q = loop[(i + 1) % loop.length]
        const fp = p[0] - p[1] - c
        const fq = q[0] - q[1] - c
        if (fp > 0 === fq > 0) continue
        const k = fp / (fp - fq)
        ts.push(p[1] + (q[1] - p[1]) * k)
      }
    }
    ts.sort((a, b) => a - b)
    for (let i = 0; i + 1 < ts.length; i += 2) out.push([[c + ts[i], ts[i]], [c + ts[i + 1], ts[i + 1]]])
  }
  return out
}
