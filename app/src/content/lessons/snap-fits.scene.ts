import * as THREE from "three"
import { LineMaterial } from "three/addons/lines/LineMaterial.js"
import { edges, face, label, line, tag } from "@/three/build"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"

/**
 * 4.4.6 「卡扣」: a cantilever snap hook standing on part A, and a plate
 * (part B) pushed down over it. The hook's lead face pushes the arm aside,
 * the plate's edge slides over the tip, and the arm snaps back under it.
 * The arm is coloured by its bending strain at the current deflection,
 * from the Covestro (Bayer) cantilever equations: constant section
 * y = 0.67·ε·L²/t, i.e. ε = 1.5·t·y/L²; thickness tapering to half at the
 * hook y = 1.09·ε·L²/t, i.e. ε ≈ 0.92·t·y/L² (t at the root).
 *
 * Layout: the arm's front face (the hook side) is the plane x = 0; the
 * hook sticks out along +X; the arm bends towards −X, so the front face is
 * the one stretched. Width along Y.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch (PRESETS), so the lesson can jump back as well as on. The demo methods (`progressTo`,
 * `dimsTo`, `showTaper`, `assemble`, `pullOff()`, `showMould`, `openMould()`) tween with the step's
 * `gen` and record nothing; the learner's setters cancel the demo of the same quantity and record
 * what was tried. Failures are drawn, not refused: a root strained past the material's limit (red,
 * cracked), a sharp root corner, a lead angle that won't go on, a hook the mould can't let go of.
 */
export type Material = "pc" | "pcabs" | "abs" | "pa" | "pcgf"
export type Mould = "none" | "window" | "slide"

export type SnapState = {
  step: number
  L: number
  t: number
  y: number
  /** Root fillet radius, mm (0: a sharp inside corner where the arm meets the base). */
  r: number
  tapered: boolean
  material: Material
  repeated: boolean
  /** Lead (insertion) and return (retention) angles, degrees from the insertion direction. */
  lead: number
  ret: number
  /** 0 apart … 1 snapped home. */
  progress: number
  /** Pull-off attempt: 0 seated … 1 off. */
  pull: number
  /** The return angle self-locked: a pull didn't let go. */
  locked: boolean
  /** The lead angle self-locks: part B stopped on the lead face and won't go on. */
  jammed: boolean
  mould: Mould
  open: number
  stuck: boolean
  // What the learner tried themselves (kept across steps).
  snapped: boolean
  sawOver: boolean
  sawSharp: boolean
  triedTaper: boolean
  triedConst: boolean
  pulledSeparable: boolean
  pulledLocked: boolean
  openedMould: boolean
}

/**
 * Permissible short-term strain for a single snap at 23 °C, from Covestro (Bayer) design guides
 * (Part and Mold Design, table 4-1). Rule-of-thumb values that depend on the grade; for repeated assembly use about 60%.
 */
export const MATERIALS: Record<Material, { name: string; strain: number }> = {
  pc: { name: t("PC", "PC"), strain: 4.0 },
  pcabs: { name: t("PC/ABS", "PC/ABS"), strain: 2.5 },
  abs: { name: t("ABS", "ABS"), strain: 1.8 },
  pa: { name: t("PA 调湿", "PA cond."), strain: 6.0 },
  pcgf: { name: t("PC+GF20", "PC+GF20"), strain: 2.0 },
}
export const REPEAT = 0.6
/** Friction between two parts of the same plastic, about 0.5 on steel × 1.2 (Covestro table 3, PC). */
export const MU = 0.6
export const LOCK_ANGLE = THREE.MathUtils.radToDeg(Math.atan(1 / MU))
/** Smallest root fillet radius the Covestro snap-fit guide suggests: 0.38 mm (0.015 in). */
export const MIN_R = 0.38
export const WIDTH = 8
const LAND = 0.6
const PLATE = 2.5
/** Clearance between plate B's edge and the arm's front face: the deflection equals the hook depth. */
const GAP = 0.05

/** Root strain (fraction) for a deflection d at the hook. */
export function strainAt(s: Pick<SnapState, "L" | "t" | "tapered">, d: number) {
  return s.tapered ? (s.t * d) / (1.09 * s.L * s.L) : (1.5 * s.t * d) / (s.L * s.L)
}
export const maxStrain = (s: SnapState) => strainAt(s, s.y) * 100
export const permissible = (s: SnapState) => MATERIALS[s.material].strain * (s.repeated ? REPEAT : 1)
export const passes = (s: SnapState) => maxStrain(s) <= permissible(s) + 1e-9
/** Mating force over deflection force for a face at `deg` to the insertion direction (∞ once self-locking). */
export function forceFactor(deg: number) {
  const k = Math.tan(THREE.MathUtils.degToRad(deg))
  const den = 1 - MU * k
  return den <= 0 ? Infinity : (MU + k) / den
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const cot = (deg: number) => 1 / Math.tan(THREE.MathUtils.degToRad(deg))
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

/** The hook's outline above the arm tip: heights of its corners. */
export function hookOf(s: Pick<SnapState, "L" | "y" | "lead" | "ret">) {
  const r1 = s.L + s.y * cot(s.ret)
  const r2 = r1 + LAND
  const top = r2 + s.y * cot(s.lead)
  return { r0: s.L, r1, r2, top }
}

/** How far the hook sticks out at height z (0 below or above it). */
function hookX(s: SnapState, z: number) {
  const h = hookOf(s)
  if (z < h.r0 || z > h.top) return 0
  if (z <= h.r1) return h.r1 > h.r0 ? (s.y * (z - h.r0)) / (h.r1 - h.r0) : s.y
  if (z <= h.r2) return s.y
  return (s.y * (h.top - z)) / (h.top - h.r2)
}

/** Where part B starts: its top this far above the hook. */
const startOf = (s: SnapState) => hookOf(s).top + PLATE + 3

/** Plate B's top for an assembly progress: from above the hook down to resting on its catch. */
function plateTop(s: SnapState, p: number) {
  const start = startOf(s)
  return start + (s.L - start) * p
}

const progressFor = (s: SnapState, zTop: number) => THREE.MathUtils.clamp((startOf(s) - zTop) / (startOf(s) - s.L), 0, 1)

/** Progress at which the plate's edge sits on the hook's tip (the largest deflection). */
function tipProgress(s: SnapState) {
  const h = hookOf(s)
  return progressFor(s, (h.r1 + h.r2) / 2 + PLATE * 0.5)
}

/** Progress at which the plate's lower edge just touches the lead face (where a self-locking lead angle stops it). */
function jamProgress(s: SnapState) {
  const h = hookOf(s)
  const contact = h.top - (GAP / s.y) * (h.top - h.r2)
  return progressFor(s, contact + PLATE + 0.05)
}

/** Deflection the plate's edge forces when its top is at zTop (the hook's widest point inside the plate band). */
function deflectionFor(s: SnapState, zTop: number) {
  let d = 0
  // Strictly inside the plate's edge: resting on the catch face doesn't bend the arm.
  for (let i = 0; i <= 24; i++) d = Math.max(d, hookX(s, zTop - 0.02 - ((PLATE - 0.04) * i) / 24) - GAP)
  return Math.max(0, d)
}

/** Steps where part B sits on the hook's tip: the strain steps. */
const atTip = (step: number) => step >= 1 && step <= 4

const initial = (): SnapState => ({
  step: 0,
  L: 12,
  t: 2,
  y: 1.4,
  r: 0,
  tapered: false,
  material: "pcabs",
  repeated: false,
  lead: 30,
  ret: 90,
  progress: 0,
  pull: 0,
  locked: false,
  jammed: false,
  mould: "none",
  open: 0,
  stuck: false,
  snapped: false,
  sawOver: false,
  sawSharp: false,
  triedTaper: false,
  triedConst: false,
  pulledSeparable: false,
  pulledLocked: false,
  openedMould: false,
})

/**
 * Each step's start, the result of the step before: 1 lengthens the arm to 14, 2 rounds the root to R1,
 * 3 deepens the hook to 2 and tapers the arm, 4 ends on PC taken apart often.
 */
const PRESETS: Partial<SnapState>[] = [
  {},
  {},
  { L: 14 },
  { L: 14, r: 1 },
  { L: 14, r: 1, y: 2, tapered: true },
  { L: 14, r: 1, y: 2, tapered: true, material: "pc", repeated: true },
  { L: 14, r: 1, y: 2, tapered: true, material: "pc", repeated: true },
]

type Dim = "L" | "t" | "y" | "r"

export class SnapScene extends LessonScene<SnapState> {
  private group = new THREE.Group()
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  /** A sharp root corner, in the theme's 「bad」. */
  private badLine = new LineMaterial({ linewidth: 3, worldUnits: false })
  /** A crack, in ink: it has to show on a root already coloured 「bad」. */
  private crackLine = new LineMaterial({ linewidth: 2.5, worldUnits: false })
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0
  /** Bumped whenever part B (or the mould) starts a new motion: one cut short doesn't land. */
  private motion = 0

  constructor(v: Viewer, emit: (s: SnapState) => void) {
    super(v, emit, initial())
    v.setGrid(60, 5)
    this.root.add(this.group)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    this.stopMotion()
    this.v.tweens.cancel("dims")
    const s = this.state
    const next: SnapState = {
      ...initial(),
      ...PRESETS[step],
      step,
      snapped: s.snapped,
      sawOver: s.sawOver,
      sawSharp: s.sawSharp,
      triedTaper: s.triedTaper,
      triedConst: s.triedConst,
      pulledSeparable: s.pulledSeparable,
      pulledLocked: s.pulledLocked,
      openedMould: s.openedMould,
    }
    // Strain steps show the arm at its largest deflection: the plate's edge on the hook's tip.
    next.progress = step === 0 ? 0 : atTip(step) ? tipProgress(next) : 1
    this.set(next)
    const v = this.v
    const mid = V(4, 0, next.L * 0.6)
    // Low, from the front and the hook's side: the face under the hook only shows from below its level.
    if (step === 6) v.flyTo(V(46, -62, 2), V(1, 0, 7), 900)
    // A narrow view (a phone) backs off: part B and the labels over it reach well to the right of the hook.
    else if (step === 5 && v.size.w < 700) v.flyTo(V(14, -120, mid.z + 8), mid.clone().add(V(6, 0, 4)), 900)
    else if (step === 5) v.flyTo(V(10, -78, mid.z + 6), mid.clone().add(V(2, 0, 3)), 900)
    // Close to the root, from the side: the fillets' profiles show on the arm's near face.
    else if (step === 2) v.flyTo(V(9, -62, 12), V(1, 0, 6.5), 900)
    // From the front and a little to the left: part B sits behind the beam, not in front of the hook.
    else v.flyTo(V(-24, -90, mid.z + 16), mid.clone().add(V(2, 0, 1)), 900)
  }

  // ------------------------------------------------------------ played (the demo: records nothing)

  /** Played: part B moves to `p` of the way home, pushing the hook aside on the way. */
  progressTo(p: number, ms = 1200) {
    const from = this.state.progress
    this.set({ pull: 0, locked: false, jammed: false })
    this.move(ms, (k) => (this.state.progress = lerp(from, p, k)), () => this.set({ progress: p }))
  }

  /** Played: part B down to the hook's tip, the arm pushed aside as far as it goes. */
  toTip(ms = 1200) {
    this.progressTo(tipProgress(this.state), ms)
  }

  /** Played: the arm's sizes ease to new values (the plate stays on the tip in the strain steps). */
  dimsTo(patch: Partial<Pick<SnapState, Dim>>, ms = 900) {
    const g = this.gen
    const s = this.state
    const from = { L: s.L, t: s.t, y: s.y, r: s.r }
    const to = { ...from, ...patch }
    const at = (k: number, d: Dim) => Math.round(lerp(from[d], to[d], k) * 20) / 20
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyDims({ L: at(k, "L"), t: at(k, "t"), y: at(k, "y"), r: at(k, "r") }), { tag: "dims" })
  }

  /** Played: a constant or a tapered arm. */
  showTaper(tapered: boolean) {
    this.set({ tapered })
  }

  /** Part B pushed on from above: home, or (a lead angle past self-locking) stopped on the lead face. */
  assemble(ms = 1600) {
    const s = this.state
    const jam = forceFactor(s.lead) === Infinity
    const to = jam ? jamProgress(s) : 1
    this.set({ pull: 0, locked: false, jammed: false, progress: 0 })
    this.move(jam ? ms * 0.7 : ms, (k) => (this.state.progress = to * k), () => this.set({ progress: to, jammed: jam }))
  }

  /** Try to pull part B off: a return angle past self-locking doesn't let go. `record`: the learner's own pull. */
  pullOff(record = false) {
    const locked = forceFactor(this.state.ret) === Infinity
    this.set({ progress: 1, pull: 0, locked: false, jammed: false })
    this.move(
      locked ? 600 : 1400,
      (k) => (this.state.pull = locked ? 0 : k),
      () => {
        const s = this.state
        this.set({
          pull: s.pull,
          locked,
          ...(record ? { pulledLocked: s.pulledLocked || locked, pulledSeparable: s.pulledSeparable || !locked } : {}),
        })
      },
    )
  }

  /** Played: another way of moulding the hook, the mould still closed. */
  showMould(mould: Mould) {
    this.stopMotion()
    this.set({ mould, open: 0, stuck: false })
  }

  /** Open the mould: with nothing under the hook, the steel there can't get out. `record`: the learner's own. */
  openMould(record = false) {
    const stuck = this.state.mould === "none"
    this.set({ open: 0, stuck: false })
    this.move(
      stuck ? 600 : 1600,
      (k) => (this.state.open = stuck ? k * 0.06 : k),
      () => this.set({ open: this.state.open, stuck, ...(record ? { openedMould: this.state.openedMould || !stuck } : {}) }),
    )
  }

  // ------------------------------------------------------------ the learner's (cancel the demo, record)

  setDims(patch: Partial<Pick<SnapState, Dim>>) {
    this.v.tweens.cancel("dims")
    this.applyDims(patch)
    const s = this.state
    if (atTip(s.step) && !passes(s) && !s.sawOver) this.set({ sawOver: true })
    if (s.step === 2 && s.r < MIN_R && !s.sawSharp) this.set({ sawSharp: true })
  }

  setTapered(tapered: boolean) {
    this.set({ tapered, triedTaper: this.state.triedTaper || tapered, triedConst: this.state.triedConst || !tapered })
  }

  setMaterial(material: Material) {
    this.set({ material })
  }

  setRepeated(repeated: boolean) {
    this.set({ repeated })
  }

  /** New angles on the seated joint; a lead angle past self-locking puts part B back on the lead face, stuck. */
  setAngles(patch: Partial<Pick<SnapState, "lead" | "ret">>) {
    this.stopMotion()
    const n = { ...this.state, ...patch }
    const jammed = forceFactor(n.lead) === Infinity
    this.set({ ...patch, pull: 0, locked: false, jammed, progress: jammed ? jamProgress(n) : 1 })
  }

  setProgress(progress: number) {
    this.stopMotion()
    this.set({ progress, pull: 0, locked: false, jammed: false, snapped: this.state.snapped || progress >= 0.999 })
  }

  /** Mould the hook another way, and open the mould to see if it lets go. */
  setMould(mould: Mould) {
    this.stopMotion()
    this.set({ mould, open: 0, stuck: false })
    this.openMould(true)
  }

  /** How far the hook is pushed aside, mm: the hook depth y with the plate's edge on its tip. */
  pushed(s = this.state) {
    const d = this.deflection(s)
    return d > 0.01 ? d + GAP : 0
  }

  /** Current deflection of the arm's front face, mm (the plate keeps GAP off it). */
  deflection(s = this.state) {
    if (s.pull > 0) {
      // Pulling up: the plate's edge rides back over the return face.
      const zTop = s.L + (startOf(s) - s.L) * s.pull
      return deflectionFor(s, zTop)
    }
    return deflectionFor(s, plateTop(s, s.progress))
  }

  private applyDims(patch: Partial<Pick<SnapState, Dim>>) {
    const n = { ...this.state, ...patch }
    this.set({ ...patch, progress: atTip(this.state.step) ? tipProgress(n) : this.state.progress })
  }

  /** Start a motion of part B or of the mould: the one before stops, and its ending doesn't land. */
  private move(ms: number, frame: (k: number) => void, end: () => void) {
    const g = this.gen
    const m = ++this.motion
    this.v.tweens
      .run(ms, (k) => {
        if (g !== this.gen || m !== this.motion) return
        frame(k)
        this.render()
      }, { tag: "snap" })
      .then(() => g === this.gen && m === this.motion && end())
  }

  private stopMotion() {
    this.motion++
    this.v.tweens.cancel("snap")
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.badLine.color.copy(tk.bad)
    this.crackLine.color.copy(tk.ink)
    for (const m of [this.badLine, this.crackLine]) m.resolution.set(this.v.size.w, this.v.size.h)
    this.clear(this.group)
    const d = this.deflection()
    const h = hookOf(s)
    const tz = (z: number) => (s.tapered ? s.t * (1 - z / (2 * s.L)) : s.t)
    const w = (z: number) => {
      const zz = Math.min(z, s.L)
      const base = (d * (3 * s.L * zz * zz - zz * zz * zz)) / (2 * s.L ** 3)
      return z > s.L ? base + ((1.5 * d) / s.L) * (z - s.L) : base
    }

    // The strain from how far the hook is pushed aside (the plate keeps a hair's gap off the arm's face).
    const root = strainAt(s, this.pushed()) * 100
    const pm = permissible(s)
    const showStrain = s.step >= 1 && s.step <= 5
    const over = showStrain && d > 0.01 && root > pm + 1e-9

    // The beam: rows of rectangular sections up to the hook, bent by w(z) and coloured by the local strain.
    const n = 24
    const rows: { z: number; c: THREE.Color }[] = []
    for (let i = 0; i <= n; i++) {
      const z = (s.L * i) / n
      const c = new THREE.Color()
      if (showStrain) heat(c, (root * (1 - z / s.L) * (s.t / tz(z)) ** 2) / pm, tk)
      else c.copy(tk.model)
      rows.push({ z, c })
    }
    const beam = this.beam(rows, (z) => -w(z), (z) => -tz(z) - w(z))
    beam.add(edges(beam.geometry, kit, 20))
    this.group.add(beam)

    // The hook: its outline in XZ (counter-clockwise), riding on the beam's tip.
    const outline: [number, number][] = [
      [-tz(s.L), s.L],
      [0, s.L],
      [s.y, h.r1],
      [s.y, h.r2],
      [0, h.top],
      [-tz(s.L), h.top],
    ]
    const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x - w(z), z)))
    const geo = new THREE.ExtrudeGeometry(shape, { depth: WIDTH, bevelEnabled: false, curveSegments: 1 })
    geo.rotateX(Math.PI / 2)
    geo.translate(0, WIDTH / 2, 0)
    // In the mould step, the face under the hook is the undercut (non-indexed: one colour per triangle).
    const pos = geo.getAttribute("position")
    const col = new Float32Array(pos.count * 3)
    const p0 = new THREE.Vector3()
    const p1 = new THREE.Vector3()
    const p2 = new THREE.Vector3()
    for (let i = 0; i < pos.count; i += 3) {
      p0.fromBufferAttribute(pos, i)
      p1.fromBufferAttribute(pos, i + 1)
      p2.fromBufferAttribute(pos, i + 2)
      const nrm = p1.clone().sub(p0).cross(p2.clone().sub(p0)).normalize()
      const cx = (p0.x + p1.x + p2.x) / 3
      const under = s.step === 6 && nrm.z < -0.2 && cx > 0.01
      const c = under ? (s.mould === "none" ? tk.bad : tk.highlight) : tk.model
      for (let j = 0; j < 3; j++) col.set([c.r, c.g, c.b], (i + j) * 3)
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3))
    const hook = new THREE.Mesh(geo, this.mat)
    hook.userData = { kind: "face", feature: "hook", role: "model" }
    hook.add(edges(geo, kit, 20))
    this.group.add(hook)

    // Root fillets where the arm meets the base. A window under the hook takes away the base in front of
    // the arm, so the front face runs straight down into it and has no inside corner to round.
    if (s.r > 0.01) {
      const role = s.step === 2 ? "highlight" : "model"
      this.group.add(this.fillet(-s.t, -1, s.r, role))
      if (!(s.step === 6 && s.mould === "window")) this.group.add(this.fillet(0, 1, s.r, role))
    }

    // Part A: the base plate, with a window under the hook if the mould needs one.
    this.group.add(this.base(s))

    // Part B: the plate pushed over the hook.
    if (s.step <= 5) {
      const zTop = s.pull > 0 ? s.L + (startOf(s) - s.L) * s.pull : plateTop(s, s.progress)
      const bGeo = new THREE.BoxGeometry(24, WIDTH + 6, PLATE)
      bGeo.translate(GAP + 12, 0, zTop - PLATE / 2)
      const b = face(bGeo, kit, { feature: "plate", role: "modelDark" })
      this.group.add(b)
      this.group.add(tag(t("零件 B", "Part B"), V(GAP + 24, -WIDTH / 2 - 3, zTop)))
      if (s.locked) this.group.add(label(t("自锁：拉不下来，要拨开卡钩", "Self-locking: it won't pull off; the hook has to be pushed back"), V(GAP + 12, 0, zTop + 8), "border-warning text-warning font-sans"))
      if (s.jammed) this.group.add(label(t("导入角太大：自锁，压不进去", "Lead angle too large: it self-locks and won't go on"), V(GAP + 12, 0, zTop + 4), "border-destructive text-destructive font-sans"))
    }
    this.group.add(tag(t("零件 A", "Part A"), V(-12, -WIDTH / 2 - 6, -3)))

    // Strain annotations: the root, where the strain peaks; past the limit it cracks there.
    if (showStrain && d > 0.01) {
      const txt = over
        ? t(`根部 ${root.toFixed(2)}% > 许用 ${pm.toFixed(2)}%：会发白、开裂`, `Root ${root.toFixed(2)}% > permissible ${pm.toFixed(2)}%: it whitens and cracks`)
        : t(`根部 ${root.toFixed(2)}%`, `Root ${root.toFixed(2)}%`)
      this.group.add(label(txt, V(over ? 10 : 2.5, -WIDTH / 2, s.step === 2 ? -1.2 : 1.5), over ? "border-destructive text-destructive font-sans" : ""))
      if (over) this.crack(s, w, tz)
    }
    if (s.step >= 2 && s.step <= 5 && s.r < MIN_R) this.sharpCorner(s)
    if (atTip(s.step)) this.dims(s, d)
    if (s.step === 5) this.angles(s, d)
    if (s.step === 6) this.mouldParts(s)
    this.v.invalidate()
  }

  /** A straight-sided beam from rows: front face at xf(z), back at xb(z), width WIDTH, each row one colour. */
  private beam(rows: { z: number; c: THREE.Color }[], xf: (z: number) => number, xb: (z: number) => number) {
    const pos: number[] = []
    const nor: number[] = []
    const col: number[] = []
    const hw = WIDTH / 2
    const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, ca: THREE.Color, cc: THREE.Color) => {
      const nrm = b.clone().sub(a).cross(d.clone().sub(a)).normalize()
      for (const [p, k] of [
        [a, ca],
        [b, ca],
        [c, cc],
        [a, ca],
        [c, cc],
        [d, cc],
      ] as const) {
        pos.push(p.x, p.y, p.z)
        nor.push(nrm.x, nrm.y, nrm.z)
        col.push(k.r, k.g, k.b)
      }
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const [r0, r1] = [rows[i], rows[i + 1]]
      const f0 = xf(r0.z)
      const f1 = xf(r1.z)
      const b0 = xb(r0.z)
      const b1 = xb(r1.z)
      // Front (+X), back (−X), and the two sides (±Y), each wound to face outward.
      quad(V(f0, -hw, r0.z), V(f0, hw, r0.z), V(f1, hw, r1.z), V(f1, -hw, r1.z), r0.c, r1.c)
      quad(V(b0, hw, r0.z), V(b0, -hw, r0.z), V(b1, -hw, r1.z), V(b1, hw, r1.z), r0.c, r1.c)
      quad(V(b0, -hw, r0.z), V(f0, -hw, r0.z), V(f1, -hw, r1.z), V(b1, -hw, r1.z), r0.c, r1.c)
      quad(V(f0, hw, r0.z), V(b0, hw, r0.z), V(b1, hw, r1.z), V(f1, hw, r1.z), r0.c, r1.c)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3))
    const m = new THREE.Mesh(g, this.mat)
    m.userData = { kind: "face", feature: "arm", role: "model" }
    return m
  }

  /** The fillet's profile in XZ: from the arm's face at x0, down round the corner and out along the base (dir: +1 front, −1 back). */
  private filletProfile(x0: number, dir: 1 | -1, r: number) {
    const pts: [number, number][] = [[x0, r]]
    for (let i = 1; i <= 12; i++) {
      const a = ((Math.PI / 2) * i) / 12
      pts.push([x0 + dir * r * (1 - Math.cos(a)), r * (1 - Math.sin(a))])
    }
    return pts
  }

  /** A concave root fillet of radius r, across the arm's width. */
  private fillet(x0: number, dir: 1 | -1, r: number, role: "model" | "highlight") {
    const sh = new THREE.Shape([new THREE.Vector2(x0, 0), ...this.filletProfile(x0, dir, r).map(([x, z]) => new THREE.Vector2(x, z))])
    const g = new THREE.ExtrudeGeometry(sh, { depth: WIDTH, bevelEnabled: false, curveSegments: 1 })
    g.rotateX(Math.PI / 2)
    g.translate(0, WIDTH / 2, 0)
    return face(g, this.v.kit, { feature: "fillet", role, edges: 40 })
  }

  /** The root's corner on the hook side, sharp or barely rounded: drawn red, and why. */
  private sharpCorner(s: SnapState) {
    const yS = -WIDTH / 2 - 0.03
    const prof = this.filletProfile(0, 1, s.r)
    const pts = [V(0, yS, s.r + 1.6), ...prof.map(([x, z]) => V(x, yS, z)), V(s.r + 1.6, yS, 0)]
    this.group.add(line(pts, this.badLine))
    this.group.add(label(t("尖角：应力集中，裂纹从这里开始", "Sharp corner: stress concentrates and cracks start here"), V(7, -WIDTH / 2, 2.2), "border-destructive text-destructive font-sans"))
  }

  /** A crack on the near side face, from the stretched front face in, just above the root fillet. */
  private crack(s: SnapState, w: (z: number) => number, tz: (z: number) => number) {
    const yS = -WIDTH / 2 - 0.03
    const z0 = s.r + 0.6
    const T = tz(z0)
    const zig: [number, number][] = [
      [0, 0],
      [0.18, 0.2],
      [0.36, -0.05],
      [0.54, 0.18],
      [0.72, -0.02],
      [0.85, 0.1],
    ]
    this.group.add(line(zig.map(([f, dz]) => V(-w(z0) - f * T, yS, z0 + dz * T)), this.crackLine))
  }

  private base(s: SnapState) {
    const sh = new THREE.Shape()
    sh.moveTo(-14, -12)
    sh.lineTo(20, -12)
    sh.lineTo(20, 12)
    sh.lineTo(-14, 12)
    sh.closePath()
    if (s.step === 6 && s.mould === "window") {
      const hole = new THREE.Path()
      const [x0, x1, y0, y1] = [0, s.y + 0.4, -WIDTH / 2 - 0.3, WIDTH / 2 + 0.3]
      hole.moveTo(x0, y0)
      hole.lineTo(x0, y1)
      hole.lineTo(x1, y1)
      hole.lineTo(x1, y0)
      hole.closePath()
      sh.holes.push(hole)
    }
    const g = new THREE.ExtrudeGeometry(sh, { depth: 3, bevelEnabled: false })
    g.translate(0, 0, -3)
    return face(g, this.v.kit, { feature: "base", role: "model" })
  }

  /** L, t and y dimensions on the front (XZ) plane; the root radius in the fillet step. */
  private dims(s: SnapState, d: number) {
    const kit = this.v.kit
    const yF = -WIDTH / 2 - 0.5
    const hk = hookOf(s)
    const fmt = (v: number) => String(Math.round(v * 100) / 100)
    const add = (a: THREE.Vector3, b: THREE.Vector3, text: string, at: THREE.Vector3) => {
      this.group.add(line([a, b], kit.dimension))
      this.group.add(label(text, at))
    }
    add(V(-s.t - 4, yF, 0), V(-s.t - 4, yF, s.L), `L ${fmt(s.L)}`, V(-s.t - 7, yF, s.L / 2))
    add(V(-s.t, yF, 0.4), V(0, yF, 0.4), `t ${fmt(s.t)}`, V(-s.t / 2, yF, -2))
    const zt = (hk.r1 + hk.r2) / 2
    const tipX = -d - ((1.5 * d) / s.L) * (hk.top - s.L)
    add(V(tipX, yF, hk.top + 1.2), V(tipX + s.y, yF, hk.top + 1.2), `y ${fmt(s.y)}`, V(tipX + s.y / 2, yF, hk.top + 3))
    if (s.step === 2 && s.r >= MIN_R) this.group.add(label(`R ${fmt(s.r)}`, V(s.r + 1.4, yF, s.r + 1.2), "border-primary text-primary"))
    // The undeflected arm, for reference.
    if (d > 0.05) this.group.add(line([V(0, yF, 0), V(0, yF, s.L), V(s.y, yF, zt)], kit.construction))
  }

  /** Lead and return angles drawn at the hook; one past self-locking says so. */
  private angles(s: SnapState, d: number) {
    const kit = this.v.kit
    const hk = hookOf(s)
    const yF = -WIDTH / 2 - 0.5
    const off = (1.5 * d) / s.L
    const x = (xx: number, z: number) => xx - d - off * (z - s.L)
    // Insertion direction reference lines (vertical) through the face ends.
    const leadA = V(x(s.y, hk.r2), yF, hk.r2)
    const leadB = V(x(0, hk.top), yF, hk.top)
    const retA = V(x(0, hk.r0), yF, hk.r0)
    const retB = V(x(s.y, hk.r1), yF, hk.r1)
    this.group.add(line([leadA, leadA.clone().add(V(0, 0, 4))], kit.construction))
    this.group.add(line([retA, retA.clone().add(V(0, 0, -3))], kit.construction))
    this.group.add(line([leadA, leadB], kit.sketch), line([retA, retB], kit.sketch))
    const leadLocks = forceFactor(s.lead) === Infinity
    const retLocks = forceFactor(s.ret) === Infinity
    this.group.add(
      label(
        leadLocks ? t(`导入角 ${s.lead}° · 自锁`, `Lead ${s.lead}° · self-locking`) : t(`导入角 ${s.lead}°`, `Lead ${s.lead}°`),
        leadA.clone().add(V(3.5, 0, 2)),
        leadLocks ? "border-destructive text-destructive" : "border-primary text-primary",
      ),
    )
    this.group.add(
      label(
        retLocks ? t(`退出角 ${s.ret}° · 自锁`, `Return ${s.ret}° · self-locking`) : t(`退出角 ${s.ret}°`, `Return ${s.ret}°`),
        retB.clone().add(V(3.5, 0, -1.2)),
        retLocks ? "border-warning text-warning" : "border-primary text-primary",
      ),
    )
  }

  /** Mould pieces for the hook: the cavity above, and from below a core pin through the window, or a slide. */
  private mouldParts(s: SnapState) {
    const kit = this.v.kit
    const hk = hookOf(s)
    const lift = s.open * 18
    const ghost = (g: THREE.BufferGeometry) => {
      const m = face(g, kit, { feature: "mould", role: "ghost", edges: false })
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), kit.edgeGhost)
      e.raycast = () => {}
      m.add(e)
      return m
    }
    const cav = new THREE.BoxGeometry(18, WIDTH + 8, hk.top + 3)
    cav.translate(1, 0, (hk.top + 3) / 2)
    const cavity = ghost(cav)
    cavity.position.z = lift
    this.group.add(cavity, tag(t("型腔 · 向上", "Cavity · up"), V(-8, -WIDTH / 2 - 4, hk.top + 3 + lift)))
    if (s.mould === "window") {
      const g = new THREE.BoxGeometry(s.y + 0.4, WIDTH + 0.6, s.L + 3 + 10)
      g.translate((s.y + 0.4) / 2, 0, (s.L + 3 + 10) / 2 - 13)
      const pin = face(g, kit, { feature: "mould", role: "highlight" })
      pin.position.z = -s.open * 12
      this.group.add(pin, tag(t("型芯镶针 · 穿过窗口向下退", "Core pin · drops back through the window"), V(s.y + 2, -WIDTH / 2, -4 - s.open * 12)))
    }
    if (s.mould === "slide") {
      // The steel under the hook, from the arm's front face outward; it backs out along +X.
      const g = new THREE.BoxGeometry(10, WIDTH + 4, s.L - 0.5)
      g.translate(5, 0, (s.L - 0.5) / 2 + 0.5)
      const sl = face(g, kit, { feature: "mould", role: "highlight" })
      sl.position.x = Math.min(1, s.open / 0.4) * 10
      this.group.add(sl, tag(t("滑块 · 先沿 +X 退出", "Slide · backs out along +X first"), V(s.y + 14 + sl.position.x, 0, hk.r2 + 2)))
    }
    if (s.stuck) this.group.add(label(t("钩子下面的钢拔不出来", "The steel under the hook can't get out"), V(s.y + 6, 0, hk.top + 3.5), "border-destructive text-destructive font-sans"))
    // Pull direction.
    const ax = -13
    const top = hk.top + 2
    this.group.add(line([V(ax, 0, 2), V(ax, 0, top)], kit.sketch), line([V(ax - 1.2, 0, top - 2.5), V(ax, 0, top), V(ax + 1.2, 0, top - 2.5)], kit.sketch))
    this.group.add(label(t("开模方向", "Pull direction"), V(ax, 0, top + 2), "border-primary text-primary font-sans"))
  }

  dispose() {
    super.dispose()
    this.mat.dispose()
    this.badLine.dispose()
    this.crackLine.dispose()
  }
}

/** Strain ratio to a colour: grey at rest, green, orange near the limit, red past it. */
function heat(out: THREE.Color, r: number, tk: Viewer["tokens"]) {
  if (r >= 1) return out.copy(tk.bad)
  if (r < 0.5) return out.copy(tk.model).lerp(tk.good, r / 0.5)
  if (r < 0.8) return out.copy(tk.good).lerp(tk.warn, (r - 0.5) / 0.3)
  return out.copy(tk.warn)
}
