import * as THREE from "three"
import type { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { face, label, line } from "@/three/build"
import type { V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import { countInflections, knotSpans, sampleCurve, type CurveSample } from "./nurbs-curves.nurbs"
import { comb, dragHandle, fixedDot, styleHandle } from "./nurbs-curves.draw"
import { bezierPatch, elevateNet, evalPatch, gridNet, isoparm, patchGeometry, patchOf, section, zebraMaterial, type Patch, type V3 } from "./bezier-class-a.surface"

/**
 * 5.4.3 · 5.4.4 「Bezier 与 NURBS、单跨度面与升阶；Class-A 的概念与质量标准」: a gently crowned
 * panel with its control net, played step by step (docs/specs/2026-11-30-lesson-playback.md). One
 * point pulled on a single span (too far, and the comb flips at the far end); one net read three ways
 * (single-span degree 5, three cubic spans, four quadratic spans, where the curvature jumps at the
 * knots); degree elevation that adds rows without changing the shape (too few rows, and G2 or G3 on
 * two opposite edges would need the same points); a lumpy, unevenly spaced row of the net to smooth;
 * two patches joined G1 / G2 / G3 (move B's third row and G2 is gone); and the sample closest to Class-A.
 */
export type Reading = "bezier" | "cubic" | "quadratic"
export type Joint = "G1" | "G2" | "G3"

export type ClassAState = {
  step: number
  zebra: boolean
  reading: Reading
  net: V3[][]
  /** Degree both ways in the elevation step: the bicubic as built (3), elevated up to 7. */
  deg: number
  /** Elevation step: the continuity wanted on both of the patch's left and right edges. */
  target: Joint
  joint: Joint
  /** How far B's third row from the seam sits off where G2 puts it (mm). */
  row3: number
  /** How far apart the two middle columns are (mm) in the step that smooths the net; even is 32. */
  gap: number
  sample: number
  guess: number | null
  /** The samples' verdicts are on screen: the playback named them, or the learner picked. */
  named: boolean
  focus: [number, number] | null
  /** Turns in the wrong direction along the lumpy row of the net. */
  folds: number
  /** The fold-backs come from the spacing alone: evenly spaced, the row wouldn't fold. */
  crowded: boolean
  inflections: number
  /** Rises and dips in the curvature along the section beyond the single peak of the crown. */
  bumps: number
  dragged: boolean
  readings: Reading[]
  smoothed: boolean
  joints: Joint[]
  guessedRight: boolean
}

const W = 160
const H = 100
const ZU = [0, 10, 16, 18, 15, 8]
const ZV = [0, 5, 6, 3]
/** Row 1 of the net, pushed up and down: the lumpy polygon to smooth. */
const LUMPS = [0, 3.5, -4, 4.5, -3, 0]
const LUMPY_ROW = 1
/** The point pulled in the first step: column 4, row 3, near the top of the crown. */
export const LIFT: [number, number] = [3, 2]
const LIFT_Z = ZU[LIFT[0]] + ZV[LIFT[1]]
/** Even spacing of the columns along the length (mm). */
export const EVEN_GAP = W / 5
const KEY_POS = new THREE.Vector3(70, -340, 210)
const KEY_TARGET = new THREE.Vector3(0, 2, 6)
const JOINT_K: Record<Joint, number> = { G1: 1, G2: 2, G3: 3 }

export const baseNet = (): V3[][] => gridNet(6, 4, W, H, (i, j) => ZU[i] + ZV[j])
export const lumpyNet = (): V3[][] => gridNet(6, 4, W, H, (i, j) => ZU[i] + ZV[j] + (j === LUMPY_ROW ? LUMPS[i] : 0))
/** A bicubic patch for the elevation step. */
const cubicNet = (): V3[][] => gridNet(4, 4, W, H, (i, j) => [0, 15, 17, 6][i] + [0, 6, 6, 1][j])
/** The same crown with ten cubic columns: 7 spans along u. */
const denseNet = (): V3[][] => {
  const bz = bezierPatch(baseNet())
  const U = patchOf(gridNet(10, 4, W, H, () => 0), 3, 3).Uu
  return Array.from({ length: 10 }, (_, i) => {
    let g = 0
    for (let k = 1; k <= 3; k++) g += U[i + k]
    g /= 3
    // The crown is separable (z = profile(u) + ZV[j]): sample the profile at this column's Greville point.
    const profile = evalPatch(bz, g, 0).p.z - ZV[0]
    return Array.from({ length: 4 }, (_, j) => [-W / 2 + W * g, -H / 2 + (H * j) / 3, profile + ZV[j]] as V3)
  })
}

const copyNet = (net: V3[][]) => net.map((col) => col.map((p) => [...p] as V3))

/** The lumpy row with `amount` of its lumps (1 = as found, 0 = smooth); the other rows stay as they are. */
function withLumps(net: V3[][], amount: number): V3[][] {
  const out = copyNet(net)
  for (let i = 1; i < 5; i++) out[i][LUMPY_ROW][2] = ZU[i] + ZV[LUMPY_ROW] + amount * LUMPS[i]
  return out
}

/** The two middle columns moved symmetrically so they are `gap` apart. */
function withGap(net: V3[][], gap: number): V3[][] {
  const out = copyNet(net)
  for (const j of out[2].keys()) {
    out[2][j][0] = -gap / 2
    out[3][j][0] = gap / 2
  }
  return out
}

/** How much of the lumps the row still has: its heights off the smooth row, projected on the lumps. */
export function lumpOf(net: V3[][]) {
  let num = 0
  let den = 0
  for (let i = 1; i < 5; i++) {
    num += (net[i][LUMPY_ROW][2] - ZU[i] - ZV[LUMPY_ROW]) * LUMPS[i]
    den += LUMPS[i] ** 2
  }
  return num / den
}

/** How far the lifted point sits above or below where the crown puts it (mm). */
export const liftOf = (net: V3[][]) => net[LIFT[0]][LIFT[1]][2] - LIFT_Z

/** Heights of a profile row, for joining two patches with continuity k across their seam. */
const PA = [0, 9, 15, 18, 19.5, 19.4]
const PB = [19.4, 19.3, 15.5, 11.5, 5, -5]

/** B's leading heights forced so the forward differences at the seam match A's (C^k → G^k). */
export function joinProfile(a: number[], b: number[], k: number) {
  const out = [...b]
  const n = a.length - 1
  out[0] = a[n]
  // Δ^r b_0 = Δ^r a_{n−r} for r = 1..k with equal spacing and degree: solve for b_r in turn.
  for (let r = 1; r <= k; r++) {
    let diffA = 0
    for (let m = 0; m <= r; m++) diffA += (-1) ** (r - m) * binom(r, m) * a[n - r + m]
    let rest = 0
    for (let m = 0; m < r; m++) rest += (-1) ** (r - m) * binom(r, m) * out[m]
    out[r] = diffA - rest
  }
  return out
}

function binom(n: number, k: number) {
  let r = 1
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i
  return r
}

function pairNets(joint: Joint, row3: number): [V3[][], V3[][]] {
  const b = joinProfile(PA, PB, JOINT_K[joint])
  // The third row from the seam, moved off: past G1 it no longer follows A.
  b[2] += row3
  const zv = [0, 4, 5, 2]
  const A = gridNet(6, 4, 100, H, (i, j) => PA[i] + zv[j], -100)
  const B = gridNet(6, 4, 100, H, (i, j) => b[i] + zv[j], 0)
  return [A, B]
}

/** What the seam really is: G2 and G3 need B's third row where A puts it. */
export function seamJoint(s: Pick<ClassAState, "joint" | "row3">): Joint {
  return s.row3 !== 0 && JOINT_K[s.joint] >= 2 ? "G1" : s.joint
}

/** Rows of points each of the two edges uses for G_k: k + 1 each. */
export const rowsFor = (j: Joint) => JOINT_K[j] + 1

/** Elevation step: enough rows for the target on both edges without sharing any (n + 1 ≥ 2(k + 1)). */
export function rowsFit(s: Pick<ClassAState, "deg" | "target">) {
  return s.deg + 1 >= 2 * rowsFor(s.target)
}

/** The lowest degree that gives both edges their rows. */
export const degreeFor = (j: Joint) => 2 * rowsFor(j) - 1

/** Samples in the blind test: what each one is. */
export const SAMPLES = ["dense", "smooth", "lumpy"] as const
export type SampleKind = (typeof SAMPLES)[number]

export function samplePatch(kind: SampleKind): Patch {
  if (kind === "dense") return patchOf(denseNet(), 3, 3)
  return bezierPatch(kind === "lumpy" ? lumpyNet() : baseNet())
}

export function readingPatch(net: V3[][], r: Reading): Patch {
  return r === "bezier" ? bezierPatch(net) : patchOf(net, r === "cubic" ? 3 : 2, net[0].length - 1)
}

/** Turns the wrong way along the lumpy row: the slope should keep falling from leg to leg. */
function folds(net: V3[][]) {
  const row = net.map((col) => col[LUMPY_ROW])
  let n = 0
  for (let i = 1; i < row.length - 1; i++) {
    const s0 = (row[i][2] - row[i - 1][2]) / (row[i][0] - row[i - 1][0])
    const s1 = (row[i + 1][2] - row[i][2]) / (row[i + 1][0] - row[i][0])
    // With even spacing this is the second difference of the heights against −0.3 mm.
    if (s1 - s0 > -0.3 / EVEN_GAP) n++
  }
  return n
}

/**
 * Rises and dips in the curvature beyond the one peak of a crown: turning points of k that stand out
 * by more than a tenth of its largest value (hysteresis, so a flat stretch isn't counted twice).
 */
function curvatureBumps(smp: CurveSample[]) {
  const ks = smp.map((q) => q.k)
  const tol = 0.1 * Math.max(...ks.map(Math.abs))
  let dir = 0
  let hi = ks[0]
  let lo = ks[0]
  let turns = 0
  for (const k of ks) {
    if (dir === 0) {
      hi = Math.max(hi, k)
      lo = Math.min(lo, k)
      if (hi - k > tol) [dir, lo] = [-1, k]
      else if (k - lo > tol) [dir, hi] = [1, k]
    } else if (dir === 1) {
      if (k > hi) hi = k
      else if (hi - k > tol) [turns, dir, lo] = [turns + 1, -1, k]
    } else if (k < lo) lo = k
    else if (k - lo > tol) [turns, dir, hi] = [turns + 1, 1, k]
  }
  return Math.max(0, turns - 1)
}

/** Where the comb first flips sides along the samples, if it does. */
function flipAt(smp: CurveSample[]) {
  let sign = 0
  for (const q of smp) {
    const s = q.k > 1e-4 ? 1 : q.k < -1e-4 ? -1 : 0
    if (!s) continue
    if (sign && s !== sign) return q
    sign = s
  }
  return null
}

const initial = (): ClassAState => ({
  step: 0,
  zebra: false,
  reading: "bezier",
  net: baseNet(),
  deg: 3,
  target: "G1",
  joint: "G1",
  row3: 0,
  gap: EVEN_GAP,
  sample: 0,
  guess: null,
  named: false,
  focus: null,
  folds: 0,
  crowded: false,
  inflections: 0,
  bumps: 0,
  dragged: false,
  readings: ["bezier"],
  smoothed: false,
  joints: [],
  guessedRight: false,
})

const DOT_FIXED = "pointer-events-none size-2.5 rounded-full border-2 border-foreground bg-background"
const DOT_USED = "pointer-events-none size-2.5 rounded-full border-2 border-primary bg-primary"
const DOT_CLASH = "pointer-events-none size-3 rounded-full border-2 border-destructive bg-destructive"
const FAIL = "border-destructive text-destructive font-sans"

export class ClassAScene extends LessonScene<ClassAState> {
  private surf = new THREE.Group()
  private wires = new THREE.Group()
  private marks = new THREE.Group()
  private handles: CSS2DObject[][] = []
  private dots: CSS2DObject[] = []
  private zebraMat = zebraMaterial()
  private teethMat = new THREE.LineBasicMaterial({ depthTest: false, transparent: true, opacity: 0.8 })
  private envMat = new THREE.LineBasicMaterial({ depthTest: false })
  private clashMat = new THREE.LineBasicMaterial({ depthTest: false })
  private animNet: V3[][] | null = null
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0
  /** Bumped by every elevation, so a cancelled one doesn't land later on. */
  private elevRun = 0

  constructor(v: Viewer, emit: (s: ClassAState) => void) {
    super(v, emit, initial())
    v.setGrid(150, 10)
    v.showGrid(false)
    this.root.add(this.surf, this.wires, this.marks)
    for (let i = 0; i < 6; i++) {
      const col: CSS2DObject[] = []
      for (let j = 0; j < 4; j++) {
        const h = dragHandle(v, {
          plane: () => {
            const p = this.state.net[i][j]
            const f = v.forward().setZ(0)
            if (f.lengthSq() < 1e-6) f.set(0, 1, 0)
            return new THREE.Plane().setFromNormalAndCoplanarPoint(f.normalize(), new THREE.Vector3(p[0], p[1], p[2]))
          },
          move: (hit) => this.dragPoint(i, j, Math.max(-25, Math.min(60, hit.z))),
          hover: (on) => {
            if (on && this.state.step <= 1) this.set({ focus: [i, j] })
          },
        })
        col.push(h)
        this.root.add(h)
      }
      this.handles.push(col)
    }
    // Up to 8 × 8 points once elevated to degree 7.
    for (let k = 0; k < 64; k++) {
      const d = fixedDot()
      this.dots.push(d)
      this.root.add(d)
    }
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of ["lift", "lump"]) this.v.tweens.cancel(tag)
    this.stopElevation()
    const s = this.state
    const next: ClassAState = {
      ...initial(),
      step,
      // What the learner did themselves stays done.
      dragged: s.dragged,
      readings: s.readings,
      smoothed: s.smoothed,
      joints: s.joints,
      guessedRight: s.guessedRight,
    }
    if (step === 1 || step >= 3) next.zebra = true
    if (step === 3) next.net = lumpyNet()
    this.state = next
    this.update({})
    const pos = step === 4 ? new THREE.Vector3(80, -430, 260) : step === 3 ? new THREE.Vector3(60, -350, 160) : KEY_POS.clone()
    this.v.flyTo(pos, KEY_TARGET.clone(), 900)
  }

  // ------------------------------------------------------------ played (show)

  /** Pull the point near the top of the crown up and back: the frame says it moves the whole patch. */
  wiggle() {
    const g = this.gen
    const from = liftOf(this.state.net)
    this.set({ focus: LIFT })
    this.v.tweens.run(1600, (k) => g === this.gen && this.applyLift(from + 8 * Math.sin(Math.PI * k)), { tag: "lift" })
  }

  readingTo(reading: Reading) {
    this.update({ reading })
  }

  targetTo(target: Joint) {
    this.set({ target })
  }

  /** The lumpy row eases to `amount` of its lumps. */
  lumpTo(amount: number, ms = 1300) {
    const g = this.gen
    const from = lumpOf(this.state.net)
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyLumps(from + (amount - from) * k), { tag: "lump" })
  }

  jointTo(joint: Joint) {
    this.set({ joint })
  }

  /** Turn to a sample and name it. */
  showSample(sample: number) {
    this.update({ sample, named: true })
  }

  // ------------------------------------------------------------ actions (called by the UI)

  setZebra(zebra: boolean) {
    this.set({ zebra })
  }

  setReading(reading: Reading) {
    const s = this.state
    this.update({ reading, readings: s.readings.includes(reading) ? s.readings : [...s.readings, reading] })
  }

  /** The learner's height for the lifted point: a demo still moving it stops. */
  setLift(d: number) {
    this.v.tweens.cancel("lift")
    this.applyLift(d)
  }

  private applyLift(d: number) {
    const net = copyNet(this.state.net)
    net[LIFT[0]][LIFT[1]][2] = LIFT_Z + d
    this.update({ net, focus: LIFT })
  }

  /** The learner's amount of lumps (0–1.5): a demo still smoothing the row stops. */
  setLumps(amount: number) {
    this.v.tweens.cancel("lump")
    this.applyLumps(amount)
  }

  private applyLumps(amount: number) {
    this.update({ net: withLumps(this.state.net, amount) })
  }

  setGap(gap: number) {
    this.update({ gap, net: withGap(this.state.net, gap) })
  }

  setJoint(joint: Joint) {
    const s = this.state
    this.set({ joint, joints: s.joints.includes(joint) ? s.joints : [...s.joints, joint] })
  }

  setRow3(row3: number) {
    this.set({ row3 })
  }

  setTarget(target: Joint) {
    this.set({ target })
  }

  setSample(sample: number) {
    this.update({ sample, guess: null })
  }

  guess() {
    const s = this.state
    this.set({ guess: s.sample, named: true, guessedRight: s.guessedRight || SAMPLES[s.sample] === "smooth" })
  }

  /** Raise the degree one step both ways, sliding the new points along the old net. Resolves true once it landed. */
  elevateOnce(): Promise<boolean> {
    const s = this.state
    if (s.deg >= 7 || this.animNet) return Promise.resolve(false)
    const from = this.elevNet(s.deg)
    const g = this.gen
    const run = ++this.elevRun
    return this.v.tweens
      .run(
        1000,
        (k) => {
          if (g !== this.gen || run !== this.elevRun) return
          this.animNet = elevateNet(from, k)
          this.render()
        },
        { tag: "elevate" },
      )
      .then(() => {
        if (g !== this.gen || run !== this.elevRun) return false
        this.animNet = null
        this.set({ deg: s.deg + 1 })
        return true
      })
  }

  /** Played: elevate one degree at a time up to `deg`. */
  elevateTo(deg: number) {
    const next = (ok: boolean) => {
      if (ok && this.state.deg < deg) void this.elevateOnce().then(next)
    }
    next(true)
  }

  /** The learner's degree: jumps there (an elevation still running stops). */
  setDeg(deg: number) {
    this.stopElevation()
    this.set({ deg: Math.max(3, Math.min(7, Math.round(deg))) })
  }

  private stopElevation() {
    this.elevRun++
    this.v.tweens.cancel("elevate")
    this.animNet = null
  }

  resetNet() {
    const s = this.state
    this.v.tweens.cancel("lift")
    this.v.tweens.cancel("lump")
    this.update({ net: s.step === 3 ? withGap(lumpyNet(), s.gap) : baseNet() })
  }

  /** The bicubic net elevated to `deg`. */
  elevNet(deg: number) {
    let n = cubicNet()
    for (let i = 3; i < deg; i++) n = elevateNet(n)
    return n
  }

  /** Largest distance between the bicubic patch and the elevated one, sampled (mm). */
  elevationError() {
    const a = bezierPatch(cubicNet())
    const b = bezierPatch(this.elevNet(this.state.deg))
    let e = 0
    for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) e = Math.max(e, evalPatch(a, i / 8, j / 8).p.distanceTo(evalPatch(b, i / 8, j / 8).p))
    return e
  }

  private dragPoint(i: number, j: number, z: number) {
    const s = this.state
    if (s.step === 3 && (j !== LUMPY_ROW || i === 0 || i === 5)) return
    if (s.step > 3 || s.step === 2) return
    this.v.tweens.cancel("lift")
    this.v.tweens.cancel("lump")
    const net = copyNet(s.net)
    net[i][j][2] = z
    this.update({ net, focus: [i, j], dragged: true }, true)
  }

  /** Set state, with the net's folds and the comb on the section on screen counted again. */
  private update(patch: Partial<ClassAState>, byHand = false) {
    const next = { ...this.state, ...patch }
    const { patches, v0 } = this.shown(next)
    const smp = sampleCurve(section(patches[0], v0).curve, 40)
    const f = folds(next.net)
    const infl = countInflections(smp, 1e-4)
    // Only the learner's own dragging counts as having smoothed the row.
    const smoothed = this.state.smoothed || (byHand && next.step === 3 && f === 0 && infl === 0)
    const crowded = f > 0 && next.gap !== EVEN_GAP && folds(withGap(next.net, EVEN_GAP)) === 0
    this.set({ ...patch, folds: f, crowded, inflections: infl, bumps: curvatureBumps(smp), smoothed })
  }

  // ------------------------------------------------------------ rendering

  /** What the viewport shows: one patch or two, and which section gets a comb. */
  private shown(s: ClassAState): { patches: Patch[]; v0: number; editable: boolean } {
    if (s.step === 2) return { patches: [bezierPatch(this.elevNet(s.deg))], v0: 0.5, editable: false }
    if (s.step === 3) return { patches: [bezierPatch(s.net)], v0: 1 / 3, editable: true }
    if (s.step === 4) return { patches: pairNets(s.joint, s.row3).map((n) => bezierPatch(n)), v0: 0.5, editable: false }
    if (s.step === 5) return { patches: [samplePatch(SAMPLES[s.sample])], v0: 1 / 3, editable: false }
    return { patches: [readingPatch(s.net, s.step === 0 ? "bezier" : s.reading)], v0: 0.5, editable: true }
  }

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.clear(this.surf)
    this.clear(this.wires)
    this.clear(this.marks)
    const u = this.zebraMat.uniforms
    ;(u.uA.value as THREE.Color).copy(tk.defined)
    ;(u.uB.value as THREE.Color).copy(tk.bg)
    this.teethMat.color.copy(tk.edgeSoft)
    this.envMat.color.copy(tk.sketch)
    this.clashMat.color.copy(tk.bad)

    const { patches, v0, editable } = this.shown(s)
    const muted = "border-transparent bg-transparent font-sans text-muted-foreground"
    let flip: THREE.Vector3 | null = null
    for (const [n, p] of patches.entries()) {
      const m = face(patchGeometry(p), kit, { feature: "patch", edges: false })
      if (s.zebra) m.material = this.zebraMat
      this.surf.add(m)
      // Patch boundary.
      for (const at of [0, 1]) {
        this.wires.add(thinLine(isoparm(p, "u", at, 0, 1, 24, 0.1), kit.edge))
        this.wires.add(thinLine(isoparm(p, "v", at, 0, 1, 48, 0.1), kit.edge))
      }
      // Span boundaries inside the patch.
      for (const sp of knotSpans({ pts: p.net.map(() => [0, 0] as V2), p: p.pu, U: p.Uu }).slice(1))
        this.wires.add(line(isoparm(p, "u", sp.a, 0, 1, 24, 0.3), kit.sketch))
      // The section with its comb.
      const sec = section(p, v0)
      // About 160 teeth across the patch, however many spans it has.
      const smp = sampleCurve(sec.curve, Math.max(10, Math.round(160 / (p.net.length - p.pu))))
      const to3 = (q: V2) => new THREE.Vector3(q[0], sec.y, q[1] + 0.35)
      this.wires.add(line(smp.map((q) => to3(q.p)), kit.sketchDefined))
      this.wires.add(comb(smp, s.step === 4 ? 4000 : 6000, kit, { maxTooth: 34, to3, teeth: this.teethMat, envelope: this.envMat }))
      const q = n === 0 ? flipAt(smp) : null
      if (q) flip = to3(q.p)
    }

    // The control net: dashed rows and columns.
    const net = this.animNet ?? (s.step === 2 ? this.elevNet(s.deg) : s.step === 4 ? null : s.step === 5 ? samplePatch(SAMPLES[s.sample]).net : s.net)
    const nets = s.step === 4 ? pairNets(s.joint, s.row3) : net ? [net] : []
    for (const n of nets) {
      for (const col of n) this.wires.add(line(col.map(v3), kit.construction))
      for (let j = 0; j < n[0].length; j++) this.wires.add(line(n.map((col) => v3(col[j])), kit.construction))
    }
    if (s.step === 2 && (this.animNet || s.deg > 3)) {
      // The net before this elevation, faint: the new points sit on its legs.
      const old = this.elevNet(this.animNet ? s.deg : s.deg - 1)
      for (const col of old) this.wires.add(thinLine(col.map(v3), kit.edgeSoft))
      for (let j = 0; j < old[0].length; j++) this.wires.add(thinLine(old.map((col) => v3(col[j])), kit.edgeSoft))
    }
    if (s.step === 3) {
      const row = s.net.map((col) => v3(col[LUMPY_ROW]))
      this.wires.add(line(row, kit.path))
    }

    // What each dot is: plain, used by a seam, or wanted by both edges at once.
    const dotPts: V3[] = []
    const dotKind: string[] = []
    const dot = (p: V3, kind = DOT_FIXED) => {
      dotPts.push(p)
      dotKind.push(kind)
    }

    if (s.step === 2 && !this.animNet && net) {
      // The rows each edge needs for the target: k + 1 at the left, k + 1 at the right.
      const last = net.length - 1
      const k = rowsFor(s.target)
      const role = (i: number) => {
        const left = i < k
        const right = i > last - k
        return left && right ? "clash" : left || right ? "used" : "free"
      }
      net.forEach((col, i) => {
        const r = role(i)
        if (r === "used") this.wires.add(line(col.map(v3), kit.sketch))
        if (r === "clash") this.wires.add(thinLine(col.map(v3), this.clashMat))
        for (const p of col) dot(p, r === "clash" ? DOT_CLASH : r === "used" ? DOT_USED : DOT_FIXED)
      })
      this.marks.add(label(t(`左边 ${s.target} 用 ${k} 排`, `${k} rows for ${s.target} on the left`), new THREE.Vector3(-W / 2 + 35, -H / 2 - 12, 0), muted))
      this.marks.add(label(t(`右边 ${s.target} 用 ${k} 排`, `${k} rows for ${s.target} on the right`), new THREE.Vector3(W / 2 - 35, -H / 2 - 12, 0), muted))
      if (!rowsFit(s)) {
        const need = 2 * k
        this.marks.add(
          label(
            t(`排数不够：两边各 ${s.target} 要 ${need} 排，这里只有 ${s.deg + 1} 排`, `Too few rows: ${s.target} on both edges takes ${need}, there are ${s.deg + 1}`),
            new THREE.Vector3(0, H / 2 + 8, 34),
            FAIL,
          ),
        )
      }
    }

    // Reach of the focused point (steps 0–1): the part of the patch it can move.
    if (s.focus && s.step <= 1) {
      const p = patches[0]
      const [i, j] = s.focus
      const ua = p.Uu[i]
      const ub = p.Uu[i + p.pu + 1]
      const va = p.Uv[j]
      const vb = p.Uv[j + p.pv + 1]
      const loop = [...isoparm(p, "v", va, ua, ub, 24, 0.5), ...isoparm(p, "u", ub, va, vb, 16, 0.5), ...isoparm(p, "v", vb, ub, ua, 24, 0.5), ...isoparm(p, "u", ua, vb, va, 16, 0.5)]
      this.wires.add(line(loop, kit.sketch))
      const mid = evalPatch(p, (ua + ub) / 2, (va + vb) / 2).p
      const whole = ua === 0 && ub === 1 && va === 0 && vb === 1
      this.marks.add(label(whole ? t("影响整块面", "Moves the whole patch") : t("只影响框内", "Moves only inside the frame"), mid.add(new THREE.Vector3(0, 0, 4)), "border-primary font-sans text-primary"))
    }

    // Failures, where they happen.
    if (s.step <= 1 && flip) this.marks.add(label(t("曲率梳换边：面上多出一道拐点", "The comb flips: an inflection on the surface"), flip.clone().add(new THREE.Vector3(0, 0, 14)), FAIL))
    if (s.step === 1 && s.reading === "quadratic") {
      const at = evalPatch(patches[0], 0.5, v0).p
      this.marks.add(label(t("2 阶：节点线上曲率跳变，只有 G1", "Degree 2: the curvature jumps at the knot lines, only G1"), at.add(new THREE.Vector3(0, 0, 22)), FAIL))
    }
    if (s.step === 3) {
      const text = s.crowded
        ? t("间距太挤：控制网折了回来，曲率梳起伏", "Crowded points: the net folds back, the comb rises and falls")
        : s.folds > 0
          ? s.inflections > 0
            ? t("控制网回折：曲率梳起伏，还换了边", "The net folds back: the comb rises and falls, and flips")
            : t("控制网回折：曲率梳起伏", "The net folds back: the comb rises and falls")
          : s.inflections > 0
            ? t("曲率梳换边：面上多出一道拐点", "The comb flips: an inflection on the surface")
            : s.bumps > 0
              ? s.gap !== EVEN_GAP
                ? t("间距不匀：曲率梳起伏", "Uneven spacing: the comb rises and falls")
                : t("曲率梳起伏", "The comb rises and falls")
              : null
      if (text) this.marks.add(label(text, new THREE.Vector3(0, -H / 2 + H / 3, 46), FAIL))
    }

    if (s.step === 4) {
      this.marks.add(label("A", new THREE.Vector3(-90, -H / 2 - 10, 0), muted))
      this.marks.add(label("B", new THREE.Vector3(90, -H / 2 - 10, 0), muted))
      const seam = seamJoint(s)
      if (seam === "G1")
        this.marks.add(
          label(
            s.joint === "G1" ? t("G1：接缝上曲率跳变", "G1: the curvature jumps at the seam") : t("第 3 排动了：曲率对不上，只剩 G1", "Third row moved: the curvature no longer matches, only G1"),
            new THREE.Vector3(0, H / 2 + 6, 40),
            FAIL,
          ),
        )
      // B's rows that follow A, and the third one when it has been moved off where G2 puts it.
      const k = JOINT_K[s.joint]
      nets.forEach((n, side) =>
        n.forEach((col, i) => {
          const broken = side === 1 && i === 2 && s.row3 !== 0 && k >= 2
          const follows = side === 1 && i <= k
          for (const p of col) dot(p, broken ? DOT_CLASH : follows ? DOT_USED : DOT_FIXED)
        }),
      )
    }

    if (s.step === 5 && s.named) {
      const kind = SAMPLES[s.sample]
      const at = new THREE.Vector3(0, H / 2 + 6, 40)
      if (kind === "lumpy") this.marks.add(label(t("控制网回折：高光发抖", "The net folds back: the highlights wobble"), at, FAIL))
      else if (kind === "dense") this.marks.add(label(t("高光顺，但 7 个跨度、40 个点", "Smooth highlights, but 7 spans and 40 points"), at, "border-border font-sans text-muted-foreground"))
      else this.marks.add(label(t("单跨度，控制网平顺：最接近 Class-A", "One span, a smooth net: closest to Class-A"), at, "border-primary font-sans text-primary"))
    }

    // Handles: draggable where the step edits the net, plain dots elsewhere.
    const handleNet = editable ? s.net : null
    this.handles.forEach((col, i) =>
      col.forEach((h, j) => {
        const draggable = !!handleNet && (s.step !== 3 || (j === LUMPY_ROW && i > 0 && i < 5))
        h.visible = draggable
        if (!draggable) return
        const p = handleNet![i][j]
        h.position.set(p[0], p[1], p[2])
        styleHandle(h.element, "point", !!s.focus && s.focus[0] === i && s.focus[1] === j)
        h.element.title = t("上下拖动控制点", "Drag the control point up or down")
      }),
    )
    if (!editable && s.step !== 2 && s.step !== 4) for (const n of nets) for (const col of n) for (const p of col) dot(p)
    if (s.step === 3) s.net.forEach((col, i) => col.forEach((p, j) => !(j === LUMPY_ROW && i > 0 && i < 5) && dot(p)))
    if (this.animNet) {
      dotPts.length = 0
      dotKind.length = 0
      for (const p of this.animNet.flat()) dot(p)
    }
    this.dots.forEach((d, k) => {
      d.visible = k < dotPts.length
      if (!d.visible) return
      d.position.set(...dotPts[k])
      if (d.element.className !== dotKind[k]) d.element.className = dotKind[k]
    })
    this.v.invalidate()
  }

  dispose() {
    this.v.showGrid(true)
    super.dispose()
    this.zebraMat.dispose()
    this.teethMat.dispose()
    this.envMat.dispose()
    this.clashMat.dispose()
  }
}

const v3 = (p: V3) => new THREE.Vector3(p[0], p[1], p[2])

function thinLine(pts: THREE.Vector3[], mat: THREE.LineBasicMaterial) {
  const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat)
  l.raycast = () => {}
  return l
}
