import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { t as tr } from "@/lib/i18n"
import { face, label, line } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import { cap, circle, rect, walls, WORLD } from "./coordinates.solid"
import { LessonScene } from "./scene"

/**
 * 3.2.1 「尺寸公差与配合」: a Ø20 hole in a housing and a Ø20 shaft above it,
 * cut in half through the axis so the gap (or the overlap) shows. The
 * learner picks tolerance classes; the band diagram (公差带图) in the
 * overlay and the 3D sizes follow. Dragging the shaft down tries to fit it
 * by hand: with clearance it drops in and rocks, with interference it stops
 * at the hole and has to be pressed in.
 *
 * Deviations from nominal are exaggerated 100× in 3D (1 µm shows as 0.1 mm
 * on the diameter); the numbers in the panel are the real ones.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, so the lesson can jump back as well as on. The demo methods (`sweepHole`, `showFit`,
 * `showPair`, `dropIn`, `press(false)`) tween with the step's `gen` and record nothing; the learner's
 * setters cancel the demo of the same quantity, record what was tried, and (from step 3 on) push the
 * shaft in at once, so a choice shows its fit. Failures are drawn, not refused: a hole out of its
 * tolerance zone, a shaft thicker than the hole, a pair that won't go in by hand.
 */

// ------------------------------------------------------------------ ISO 286 values

/**
 * Limit deviations in µm for nominal sizes over 18 up to 30 mm (so Ø20 and
 * Ø25 alike), from ISO 286-2:2010 Tables 2–17, identical in GB/T 1800.2-2020.
 * Every value was checked against two independent copies of the ISO 286-2
 * tables (roymech.co.uk ISO_286_2H / ISO_286_2S, and the simplybearings.co.uk
 * ISO limits tables); s6 against metricmech.com's ISO 286 table and the
 * ASME B4.2 preferred fits for 20 mm (H7/s6: shaft 20.035–20.048).
 * Holes: [ES, EI]. Shafts: [es, ei].
 */
export const HOLES = {
  H6: [13, 0],
  H7: [21, 0],
  H8: [33, 0],
  H9: [52, 0],
  F8: [53, 20],
  G7: [28, 7],
  K7: [6, -15],
  N7: [-7, -28],
  P7: [-14, -35],
} as const
export const SHAFTS = {
  f7: [-20, -41],
  g6: [-7, -20],
  h6: [0, -13],
  h7: [0, -21],
  k6: [15, 2],
  n6: [28, 15],
  p6: [35, 22],
  s6: [48, 35],
} as const
/** Standard tolerance grades, µm, over 18 up to 30 mm (ISO 286-1:2010 Table 1 = GB/T 1800.1-2020 表 1). */
export const IT: Record<number, number> = { 5: 9, 6: 13, 7: 21, 8: 33, 9: 52 }
/** IT7 across neighbouring size ranges (same table): the same grade is wider on a bigger part. */
export const IT7_BY_SIZE: [string, number][] = [
  ["10–18", 18],
  ["18–30", 21],
  ["30–50", 25],
  ["50–80", 30],
]
export const NOMINAL = 20

export type HoleId = keyof typeof HOLES
export type ShaftId = keyof typeof SHAFTS
export type FitKind = "clearance" | "transition" | "interference"
export const FIT_NAME: Record<FitKind, string> = {
  clearance: tr("间隙配合", "Clearance fit"),
  transition: tr("过渡配合", "Transition fit"),
  interference: tr("过盈配合", "Interference fit"),
}

export type Fit = { kind: FitKind; maxClear: number; minClear: number }

/** Max clearance = ES − ei, min clearance = EI − es (negative = interference). */
export function fitOf(hole: HoleId, shaft: ShaftId): Fit {
  const [ES, EI] = HOLES[hole]
  const [es, ei] = SHAFTS[shaft]
  const maxClear = ES - ei
  const minClear = EI - es
  const kind: FitKind = minClear >= 0 ? "clearance" : maxClear <= 0 ? "interference" : "transition"
  return { kind, maxClear, minClear }
}

/** µm → "+0.041" style millimetres. */
export const mm = (um: number) => `${um > 0 ? "+" : um < 0 ? "−" : ""}${(Math.abs(um) / 1000).toFixed(3)}`
/** Actual size in mm for a deviation. */
export const size = (um: number) => (NOMINAL + um / 1000).toFixed(3)

// ------------------------------------------------------------------ state

/** Which actual pair is shown: band middles, the loosest pair, the tightest, a random one, or a hole size set by hand. */
export type Pair = "mid" | "loose" | "tight" | "sample" | "custom"
export type System = "hole" | "shaft"

export type FitState = {
  step: number
  system: System
  hole: HoleId
  shaft: ShaftId
  pair: Pair
  /** Actual deviations (µm) of the hole and the shaft in 3D. */
  dHole: number
  dShaft: number
  /** 0: shaft above the hole … 1: all the way in. */
  insert: number
  pressed: boolean
  /** The learner pushed and the shaft wouldn't go in. */
  blocked: boolean
  grades: HoleId[]
  sawOut: boolean
  letters: ShaftId[]
  fits: FitKind[]
  /** Clearances (µm) of the random pairs drawn in step 4. */
  samples: number[]
  pairs: string[]
}

// ------------------------------------------------------------------ the scene (mm)

const BLOCK = { x: 30, y: 20, h: 24 }
const LEN = 52
/** Shaft bottom height when it hovers above the hole, and when it's all the way in. */
const Z_UP = BLOCK.h + 8
const Z_IN = 0
const ENTRY = (Z_UP - BLOCK.h) / (Z_UP - Z_IN)
/** Exaggeration of the deviations in 3D. */
export const EXAG = 100
const radius = (um: number) => (NOMINAL + (um * EXAG) / 1000) / 2
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** Each step's starting classes and the pair shown. */
const PRESETS: [HoleId, ShaftId, Pair][] = [
  ["H7", "g6", "custom"],
  ["H7", "g6", "mid"],
  ["H7", "g6", "mid"],
  ["H7", "k6", "mid"],
  ["H7", "g6", "mid"],
]

/** Steps from here on push the shaft in as soon as a class or a pair is picked. */
const FIT_STEP = 2

const initial = (): FitState => ({
  step: 0,
  system: "hole",
  hole: "H7",
  shaft: "g6",
  pair: "mid",
  dHole: 10.5,
  dShaft: -13.5,
  insert: 0,
  pressed: false,
  blocked: false,
  grades: ["H7"],
  sawOut: false,
  letters: [],
  fits: [],
  samples: [],
  pairs: [],
})

export class ToleranceFitsScene extends LessonScene<FitState> {
  private housing = new THREE.Group()
  private shaftG = new THREE.Group()
  private marks = new THREE.Group()
  private ram = new THREE.Group()
  private handle: CSS2DObject
  private tilt = 0
  private ramZ: number | null = null
  private builtHole = NaN
  private builtTone = ""
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0
  /** Bumped whenever the shaft's motion restarts: a push or a press cut short doesn't land. */
  private motion = 0
  /** Hole wall coloured by the step 1 check: inside the band or not. */
  private okMat: THREE.MeshStandardMaterial
  private badMat: THREE.MeshStandardMaterial
  /** The shaft stays whole (not cut by the section), so its outline reads against the cut hole. */
  private shaftMat = new THREE.MeshStandardMaterial({ roughness: 0.38, metalness: 0.55 })
  private ramMat = new THREE.MeshStandardMaterial({ roughness: 0.6 })

  constructor(v: Viewer, emit: (s: FitState) => void) {
    super(v, emit, initial())
    v.setGrid(80, 10)
    v.kit.setSection(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0))
    this.own(() => v.kit.setSection(null))
    this.okMat = new THREE.MeshStandardMaterial({ roughness: 0.5, side: THREE.DoubleSide, clippingPlanes: v.kit.clipping })
    this.badMat = this.okMat.clone()
    this.own(() => this.okMat.dispose())
    this.own(() => this.badMat.dispose())
    this.own(() => this.shaftMat.dispose())
    this.own(() => this.ramMat.dispose())
    this.handle = this.makeHandle()
    this.root.add(this.housing, this.shaftG, this.marks, this.ram, this.handle)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    this.stopMotion()
    for (const tg of ["hole", "size"]) this.v.tweens.cancel(tg)
    const s = this.state
    const [hole, shaft, pair] = PRESETS[step]
    this.set({
      ...initial(),
      step,
      hole,
      shaft,
      ...this.pairPatch(hole, shaft, pair),
      // What the learner tried themselves stays.
      grades: s.grades,
      sawOut: s.sawOut,
      letters: s.letters,
      fits: s.fits,
      samples: s.samples,
      pairs: s.pairs,
    })
    this.frame(step)
  }

  /**
   * Frame the part in what the overlays leave free: on a wide screen the band diagram covers the view's
   * left, and the subtitles and the play bar its bottom edge; the hole's tag needs room on the left and the
   * failure labels some on the right and above. On a narrow screen the diagram is in the panel below, and
   * the view cube and the axes take the top right.
   */
  private frame(step: number) {
    const v = this.v
    const wide = window.matchMedia("(min-width: 1024px)").matches
    const dir = new THREE.Vector3(0.38, -1, 0.3).normalize()
    const fwd = dir.clone().negate()
    const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 0, 1)).normalize()
    const up = new THREE.Vector3().crossVectors(right, fwd)
    const box = new THREE.Box3(new THREE.Vector3(-BLOCK.x, -BLOCK.y, 0), new THREE.Vector3(BLOCK.x, BLOCK.y, step === 0 ? BLOCK.h : Z_UP + LEN))
    const centre = box.getCenter(new THREE.Vector3())
    let hx = 0
    let hy = 0
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const p = new THREE.Vector3(x, y, z).sub(centre)
          hx = Math.max(hx, Math.abs(p.dot(right)))
          hy = Math.max(hy, Math.abs(p.dot(up)))
        }
    // Pixels kept clear: left, right, top, bottom.
    const [l, r, t, b] = wide ? [312 + 100, 60, 56, 130] : [76, 16, 96, 90]
    const { w, h } = v.size
    const tanV = Math.tan(THREE.MathUtils.degToRad(v.camera.fov / 2))
    const dist = Math.max((hx * h) / (Math.max(80, w - l - r) * tanV), (hy * h) / (Math.max(80, h - t - b) * tanV)) * 1.05
    const perPx = (2 * dist * tanV) / h
    const target = centre
      .clone()
      .addScaledVector(right, (-(l - r) / 2) * perPx)
      .addScaledVector(up, (-(b - t) / 2) * perPx)
    v.flyTo(target.clone().addScaledVector(dir, dist), target, 800)
  }

  // ------------------------------------------------------------ played (the demo: records nothing)

  /** Played: the hole's actual size moves to `um` (µm off nominal), through its tolerance zone or out of it. */
  sweepHole(um: number, ms = 650) {
    const g = this.gen
    const from = this.state.dHole
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ pair: "custom", dHole: Math.round(lerp(from, um, k)) }), { tag: "hole" })
  }

  /** Played: another hole and shaft class at their band middles; the shaft lifts out and eases to its new size. */
  showFit(hole: HoleId, shaft: ShaftId, system: System = this.state.system) {
    this.stopMotion()
    const g = this.gen
    const s = this.state
    const from = { hole: s.dHole, shaft: s.dShaft, insert: s.insert }
    const [ES, EI] = HOLES[hole]
    const [es, ei] = SHAFTS[shaft]
    const to = { hole: (ES + EI) / 2, shaft: (es + ei) / 2 }
    this.set({ hole, shaft, system, pair: "mid", pressed: false, blocked: false })
    this.v.tweens.run(
      550,
      (k) => g === this.gen && this.set({ dHole: lerp(from.hole, to.hole, k), dShaft: lerp(from.shaft, to.shaft, k), insert: from.insert * (1 - k) }),
      { tag: "size" },
    )
  }

  /** Played: one given pair out of the batch (deviations in µm, inside their bands), pushed in by hand. */
  showPair(dHole: number, dShaft: number) {
    this.stopMotion()
    this.v.tweens.cancel("size")
    this.set({ pair: "sample", dHole, dShaft, insert: 0, pressed: false, blocked: false })
    this.push(false)
  }

  /** Played: the shaft pushed in by hand (not counted as the learner's). */
  dropIn() {
    this.push(false)
  }

  // ------------------------------------------------------------ the learner's (cancel the demo, record)

  /** Step 1: the actual size the hole came out at. */
  setActualHole(um: number) {
    this.v.tweens.cancel("hole")
    this.set({ pair: "custom", dHole: um, insert: 0, pressed: false })
    this.checkOut()
  }

  /** Step 4: the actual sizes of one pair, each inside its band; the shaft goes in, or stops at the hole. */
  setActual(which: "hole" | "shaft", um: number) {
    this.stopMotion()
    this.v.tweens.cancel("size")
    const s = this.state
    const dHole = which === "hole" ? um : s.dHole
    const dShaft = which === "shaft" ? um : s.dShaft
    const free = dHole - dShaft >= 0
    this.set({ pair: "custom", dHole, dShaft, insert: free ? 1 : ENTRY, pressed: false, blocked: !free })
  }

  setHole(hole: HoleId) {
    this.quiet()
    const s = this.state
    const grades = s.grades.includes(hole) ? s.grades : [...s.grades, hole]
    const patch: Partial<FitState> = { hole, grades, insert: 0, pressed: false, blocked: false, ...this.pairPatch(hole, s.shaft, s.pair) }
    if (s.pair === "custom") patch.dHole = s.dHole
    this.set(patch)
    this.notePair()
    this.checkOut()
    this.tryFit()
  }

  setShaft(shaft: ShaftId) {
    this.quiet()
    const s = this.state
    const letters = s.letters.includes(shaft) ? s.letters : [...s.letters, shaft]
    const pair = s.pair === "sample" || s.pair === "custom" ? "mid" : s.pair
    this.set({ shaft, letters, insert: 0, pressed: false, blocked: false, ...this.pairPatch(s.hole, shaft, pair) })
    this.notePair()
    this.tryFit()
  }

  /** 基孔制 keeps the hole at H7 and changes the shaft; 基轴制 keeps the shaft at h6. */
  setSystem(system: System) {
    this.quiet()
    const s = this.state
    const hole: HoleId = "H7"
    const shaft: ShaftId = system === "hole" ? "g6" : "h6"
    this.set({ system, hole, shaft, insert: 0, pressed: false, blocked: false, ...this.pairPatch(hole, shaft, s.pair) })
    this.notePair()
    this.tryFit()
  }

  setPair(pair: Pair) {
    this.quiet()
    const s = this.state
    this.set({ insert: 0, pressed: false, blocked: false, ...this.pairPatch(s.hole, s.shaft, pair) })
    this.tryFit()
  }

  /** A random hole and a random shaft from their tolerance bands. */
  sample() {
    this.quiet()
    const s = this.state
    const [ES, EI] = HOLES[s.hole]
    const [es, ei] = SHAFTS[s.shaft]
    const dHole = Math.round(EI + Math.random() * (ES - EI))
    let dShaft = Math.round(ei + Math.random() * (es - ei))
    // An exact zero would be neither: nudge it so every pair is clearly one or the other.
    if (dHole === dShaft) dShaft += Math.random() < 0.5 ? 1 : -1
    dShaft = Math.max(ei, Math.min(es, dShaft))
    const samples = [...s.samples, dHole - dShaft].slice(-24)
    this.set({ pair: "sample", dHole, dShaft, samples, insert: 0, pressed: false, blocked: false })
    this.tryFit()
  }

  /** Drop the shaft in by hand (the Predict reveal, a new choice from step 3 on). */
  pushIn() {
    this.push(true)
  }

  /** Press the shaft in: a ram comes down and pushes it home. */
  press(own = true) {
    const s = this.state
    if (s.pressed || s.dHole - s.dShaft >= 0) return
    this.stopMotion()
    const g = this.gen
    const m = this.motion
    this.set({ blocked: true, pressed: true })
    const from = Math.max(s.insert, ENTRY)
    this.v.tweens
      .run(1400, (k) => {
        if (g !== this.gen || m !== this.motion) return
        const ramTop = Z_UP + LEN + 10
        const contact = this.shaftBottom(from) + LEN
        // The ram drops onto the shaft in the first quarter, then pushes it down.
        if (k < 0.25) this.ramZ = ramTop + (contact - ramTop) * (k / 0.25)
        else {
          const ins = from + (1 - from) * ((k - 0.25) / 0.75)
          this.state.insert = ins
          this.ramZ = this.shaftBottom(ins) + LEN
        }
        this.render()
      }, { tag: "press" })
      .then(() => {
        if (g !== this.gen || m !== this.motion) return
        this.ramZ = null
        this.set({ insert: 1 })
        this.landed(own)
      })
  }

  // ------------------------------------------------------------ motion

  /** Stop the push, the press and the rocking where they are (a new step, a new choice, a drag). */
  private stopMotion() {
    this.motion++
    for (const tg of ["insert", "press", "wobble"]) this.v.tweens.cancel(tg)
    this.tilt = 0
    this.ramZ = null
  }

  /** The learner takes over: every demo tween stops. */
  private quiet() {
    this.stopMotion()
    for (const tg of ["hole", "size"]) this.v.tweens.cancel(tg)
  }

  /** From step 3 on a choice is tried at once: the shaft is pushed in by hand. */
  private tryFit() {
    if (this.state.step >= FIT_STEP) this.push(true)
  }

  private push(own: boolean) {
    const s = this.state
    if (s.pressed && s.insert >= 1) return
    this.stopMotion()
    const g = this.gen
    const m = this.motion
    const from = s.insert
    const free = s.dHole - s.dShaft >= 0
    const to = free ? 1 : ENTRY
    this.v.tweens
      .run(free ? 900 : 500, (k) => g === this.gen && m === this.motion && this.setInsert(lerp(from, to, k)), { tag: "insert" })
      .then(() => {
        if (g !== this.gen || m !== this.motion) return
        if (!free) this.set({ blocked: true })
        else this.landed(own)
      })
  }

  /** Called by dragging and by the push animation. With interference the shaft stops at the hole (zero clearance still slides). */
  private setInsert(k: number) {
    const s = this.state
    let insert = Math.max(0, Math.min(1, k))
    let blocked = s.blocked
    if (!s.pressed && s.dHole - s.dShaft < 0 && insert > ENTRY) {
      insert = ENTRY
      blocked = true
    }
    if (insert !== s.insert || blocked !== s.blocked) this.set({ insert, blocked })
  }

  private landed(own: boolean) {
    const s = this.state
    if (s.insert < 0.999) return
    const kind = fitOf(s.hole, s.shaft).kind
    if (own && s.step === 2 && !s.fits.includes(kind)) this.set({ fits: [...s.fits, kind] })
    const gap = s.dHole - s.dShaft
    if (gap <= 0) return
    // A loose shaft rocks in its hole: the tilt the clearance allows over the engaged length.
    const max = ((gap * EXAG) / 1000 / BLOCK.h) * 0.9
    const g = this.gen
    const m = this.motion
    this.v.tweens.run(1600, (k) => {
      if (g !== this.gen || m !== this.motion) return
      this.tilt = max * Math.sin(k * Math.PI * 4) * (1 - k)
      this.render()
    }, { tag: "wobble", ease: (t) => t })
  }

  private notePair() {
    const s = this.state
    if (s.step !== 4) return
    const key = `${s.hole}/${s.shaft}`
    if (!s.pairs.includes(key)) this.set({ pairs: [...s.pairs, key] })
  }

  private checkOut() {
    const s = this.state
    if (s.step !== 0 || s.sawOut) return
    const [ES, EI] = HOLES[s.hole]
    if (s.dHole > ES || s.dHole < EI) this.set({ sawOut: true })
  }

  private pairPatch(hole: HoleId, shaft: ShaftId, pair: Pair): Partial<FitState> {
    const [ES, EI] = HOLES[hole]
    const [es, ei] = SHAFTS[shaft]
    if (pair === "loose") return { pair, dHole: ES, dShaft: ei }
    if (pair === "tight") return { pair, dHole: EI, dShaft: es }
    // A new random pair is drawn on demand; until then show the band middles.
    return { pair: pair === "sample" ? "mid" : pair, dHole: (ES + EI) / 2, dShaft: (es + ei) / 2 }
  }

  private shaftBottom(insert: number) {
    return Z_UP + (Z_IN - Z_UP) * insert
  }

  // ------------------------------------------------------------ build

  private makeHandle() {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-grab transition-colors hover:bg-selected"
    el.title = tr("往下拖，把轴装进孔里", "Drag down to fit the shaft into the hole")
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      this.stopMotion()
      this.render()
      const cam = this.v.camera.position
      const plane = new THREE.Plane(new THREE.Vector3(cam.x, cam.y, 0).normalize(), 0)
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (!hit) return
        const bottom = hit.z - LEN
        this.setInsert((Z_UP - bottom) / (Z_UP - Z_IN))
      }
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        el.removeEventListener("pointercancel", up)
        this.v.controls.enabled = true
        this.landed(true)
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
      el.addEventListener("pointercancel", up)
    })
    return new CSS2DObject(el)
  }

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const rh = radius(s.dHole)
    const rs = radius(s.dShaft)

    // Step 1 colours the hole wall: inside the tolerance zone or out of it.
    const [ES, EI] = HOLES[s.hole]
    const tone = s.step === 0 ? (s.dHole > ES || s.dHole < EI ? "bad" : "ok") : ""
    this.okMat.color.copy(this.v.tokens.good)
    this.badMat.color.copy(this.v.tokens.bad)
    this.shaftMat.color.copy(this.v.tokens.metal)
    this.ramMat.color.copy(this.v.tokens.modelDark)
    if (rh !== this.builtHole || tone !== this.builtTone) {
      this.builtHole = rh
      this.builtTone = tone
      this.clear(this.housing)
      const outer = rect(-BLOCK.x, -BLOCK.y, BLOCK.x, BLOCK.y)
      const hole = circle(0, 0, rh, 72)
      const add = (geo: THREE.BufferGeometry) => this.housing.add(face(geo, kit, { feature: "housing" }))
      add(walls(outer, 0, BLOCK.h, WORLD))
      add(cap(outer, [hole], BLOCK.h, WORLD, true))
      add(cap(outer, [hole], 0, WORLD, false))
      const wall = face(walls(hole, 0, BLOCK.h, WORLD, { inward: true, smooth: true }), kit, { feature: "housing", edges: 40 })
      if (tone) wall.material = tone === "ok" ? this.okMat : this.badMat
      this.housing.add(wall)
    }

    // The shaft: pressed in, the part inside the hole is squeezed to the hole's size.
    this.clear(this.shaftG)
    const zb = this.shaftBottom(s.insert)
    const squeezed = s.dHole - s.dShaft < 0 && zb < BLOCK.h - 0.01
    const pieces: [number, number, number][] = squeezed ? [[zb, BLOCK.h, rh * 0.995], [BLOCK.h, zb + LEN, rs]] : [[zb, zb + LEN, rs]]
    for (const [z0, z1, r] of pieces) {
      const c = circle(0, 0, r, 72)
      for (const geo of [walls(c, z0, z1, WORLD, { smooth: true }), cap(c, [], z1, WORLD, true), cap(c, [], z0, WORLD, false)]) {
        const m = face(geo, kit, { feature: "shaft", role: "metal", edges: false })
        m.material = this.shaftMat
        this.shaftG.add(m)
      }
    }
    // A loose shaft rocks about the middle of the hole.
    const pivot = new THREE.Vector3(0, 0, BLOCK.h / 2)
    this.shaftG.position.copy(pivot).sub(pivot.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.tilt))
    this.shaftG.rotation.set(0, this.tilt, 0)

    // The ram of the press.
    this.clear(this.ram)
    if (this.ramZ !== null) {
      const g = new THREE.BoxGeometry(32, 32, 10)
      g.translate(0, 0, this.ramZ + 5)
      const m = face(g, kit, { feature: "press", role: "modelDark", edges: false })
      m.material = this.ramMat
      this.ram.add(m)
    }

    // Labels and the nominal Ø20 ring (the zero line, in 3D).
    this.clear(this.marks)
    const ring: THREE.Vector3[] = []
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI
      ring.push(new THREE.Vector3(Math.cos(a) * (NOMINAL / 2), Math.sin(a) * (NOMINAL / 2), BLOCK.h + 0.2))
    }
    this.marks.add(line(ring, kit.construction))
    const holeTag = label(tr(`孔 Ø${size(s.dHole)}`, `Hole Ø${size(s.dHole)}`), new THREE.Vector3(-BLOCK.x, 0, BLOCK.h * 0.55), "font-sans")
    holeTag.center.set(1.08, 0.5)
    const shaftTag = label(tr(`轴 Ø${size(s.dShaft)}`, `Shaft Ø${size(s.dShaft)}`), new THREE.Vector3(-rs, 0, zb + LEN * 0.7), "font-sans")
    shaftTag.center.set(1.1, 0.5)
    this.marks.add(holeTag)
    if (s.step > 0) this.marks.add(shaftTag)
    // The failures, drawn: a hole out of its zone, a shaft class thicker than the hole, a pair that won't go in.
    const fail = "border-destructive text-destructive font-sans"
    if (tone === "bad") {
      const t = label(
        s.dHole > ES ? tr("超差：孔做大了，不合格", "Out of tolerance: the hole is too big, rejected") : tr("超差：孔做小了，不合格", "Out of tolerance: the hole is too small, rejected"),
        new THREE.Vector3(0, 0, BLOCK.h + 6),
        fail,
      )
      t.center.set(0.5, 1)
      this.marks.add(t)
    }
    if (s.step === 1 && fitOf(s.hole, s.shaft).kind === "interference") {
      const t = label(tr(`${s.shaft} 的轴比孔还粗：手推不进去`, `${s.shaft} shaft: thicker than the hole`), new THREE.Vector3(0, 0, Z_UP + LEN + 3), fail)
      t.center.set(0.5, 1)
      this.marks.add(t)
    }
    if (s.blocked && !s.pressed && s.dHole - s.dShaft < 0) {
      const t = label(tr("推不进去：轴比孔大", "Won't go in: shaft too big"), new THREE.Vector3(rs + 2, 0, BLOCK.h + 4), fail)
      t.center.set(0, 0.5)
      this.marks.add(t)
    }

    this.shaftG.visible = s.step > 0
    this.handle.visible = s.step >= 2 && this.ramZ === null && !s.pressed
    this.handle.position.set(0, 0, zb + LEN)
    this.v.invalidate()
  }
}
