import * as THREE from "three"
import { LineMaterial } from "three/addons/lines/LineMaterial.js"
import { edgeLine, face, label, line, tag } from "@/three/build"
import { filletCorner, type V2 } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import { cap, merge, planRing, segment, studioMaterial, sweep, withNormals, type Plan, type PV } from "./shell-split.form"

/**
 * 5.6.1 「外观件拆件与结构化」: a styled housing (rounded plan, a shoulder
 * radius on top, walls drafted 3° away from a waistline with a shadow
 * groove in it) split into a top and a bottom shell by a plane the learner
 * moves and tilts. Each shell is moulded on its own along ±Z: walking a
 * section from the shell's rim outward, faces first release toward the
 * rim side, then toward the far side; where that switch happens away from
 * the rim, that shell's mould needs a parting line of its own (an extra
 * line on the product), and a face that turns back after the switch is an
 * undercut. Then the parting line against the highlight, the lip and
 * groove (止口) in section, its clearances, and where the screws go.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch (PRESETS), so the lesson can jump back as well as on. The demo methods (`reveal`, `pullApart`,
 * `splitTo`, `showRegion`, `showLip`, `fitTo`, `assemble`, `showScrews`) tween with the step's `gen` and
 * record nothing; the learner's setters cancel the demo of the same quantity and record what was tried.
 * Failures are drawn, not refused: a closed shell whose core can't come out, a split that leaves the
 * groove as an undercut, a parting line across the highlight, a plain joint you can see through, a lip
 * with no clearance that won't go in or that bottoms out and holds the seam open, screws on the top.
 */
export type ScrewSide = "bottom" | "top"
export type Preset = "highlight" | "side" | "groove"

export type SplitState = {
  step: number
  /** Split height at the middle (x = 0), mm, and tilt about Y, degrees. */
  h: number
  tilt: number
  /** Shells pulled apart, mm. */
  explode: number
  /** Step 1's counter-example: the form left whole, a closed hollow shell (drawn see-through, with its core). */
  whole: boolean
  lip: boolean
  /** Lip clearance per side and at its top, mm; negative is interference (a lip wider or taller than its recess). */
  side: number
  top: number
  screws: ScrewSide
  /** Assembly animation 0 … 1 (top shell down, then the screws in). */
  assembly: number
  undercut: boolean
  extraLine: "top" | "bottom" | "both" | null
  // What the learner tried themselves (kept across steps).
  sawWhole: boolean
  triedOff: boolean
  foundClean: boolean
  sawHighlight: boolean
  sawGroove: boolean
  triedLip: boolean
  triedPlain: boolean
  sawStuck: boolean
  triedTop: boolean
}

export const PLAN: Plan = { a: 55, b: 36, r: 20, nA: 18, nB: 12, nArc: 10 }
export const H = 32
export const WALL = 2
/** Waistline: the widest section, with a shadow groove (drawn deeper than the usual 0.5 × 0.5 mm so it reads on screen). */
export const ZW = 13
export const GD = 0.8
export const GH = 0.8
export const DRAFT = 3
const R_BOT = 5
export const R_SH = 10
/** Lip (male, on the bottom shell's inner side) and its clearances. */
export const LIP = { w: 0.9, h: 1.4, side: 0.1, top: 0.2 }
export const BOSSES: V2[] = [
  [40, 22],
  [-40, 22],
  [40, -22],
  [-40, -22],
]
/** Boss outer diameter. */
export const BOSS_D = 6.4
/** Split heights of the three places step 2 compares. */
const PRESET_H: Record<Preset, number> = { groove: ZW, side: 21, highlight: H - 4 }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const K = Math.tan(THREE.MathUtils.degToRad(DRAFT))
const round = (v: number, step: number) => Math.round(v / step) * step
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const mm = (v: number) => v.toFixed(2)

/** Outer section, bottom cap edge → side → top cap edge. */
function outerProfile(): PV[] {
  const lowTop = ZW - GH
  const upBot = ZW + GH
  const B: V2 = [lowTop * K, 0]
  const bot = filletCorner([30, 0], B, [0, lowTop], R_BOT, 10).pts
  const D: V2 = [(H - upBot) * K, H]
  const top = filletCorner([0, upBot], D, [30, H], R_SH, 16).pts
  const pts: (V2 | [number, number, string])[] = [
    ...bot,
    [0, lowTop, "edge"],
    [GD, lowTop, "groove"],
    [GD, upBot, "groove"],
    [0, upBot, "edge"],
    ...segment([0, upBot], top[0], 4).slice(1),
    ...top,
  ]
  return withNormals(pts)
}

/** Inner section, the same way round (its normals are flipped when swept). */
function innerProfile(): PV[] {
  const B: V2 = [(ZW - WALL) * K + WALL, WALL]
  const bot = filletCorner([30, WALL], B, [WALL, ZW], R_BOT - WALL, 8).pts
  const D: V2 = [(H - WALL - ZW) * K + WALL, H - WALL]
  const top = filletCorner([WALL, ZW], D, [30, H - WALL], R_SH - WALL, 12).pts
  return withNormals([...bot, [WALL, ZW], ...top])
}

const OUTER = outerProfile()
const INNER = innerProfile()

/** Cut a z-monotonic profile at zs, keeping the part above (or below); cut-off vertices collapse onto the cut, so every column keeps the same length. */
function cut(prof: PV[], zs: number, keep: "above" | "below"): { rows: PV[]; at: PV } {
  const n = prof.length
  if (keep === "above") {
    let j = prof.findIndex((p) => p.z >= zs)
    if (j < 0) j = n - 1
    const at = j === 0 ? prof[0] : lerpPV(prof[j - 1], prof[j], zs)
    return { rows: prof.map((p, i) => (i < j ? at : p)), at }
  }
  let j = n - 1
  while (j > 0 && prof[j].z > zs) j--
  const at = j === n - 1 ? prof[n - 1] : lerpPV(prof[j], prof[j + 1], zs)
  return { rows: prof.map((p, i) => (i > j ? at : p)), at }
}

function lerpPV(a: PV, b: PV, z: number): PV {
  const k = b.z - a.z < 1e-9 ? 1 : (z - a.z) / (b.z - a.z)
  const no = a.no + (b.no - a.no) * k
  const nz = a.nz + (b.nz - a.nz) * k
  const l = Math.hypot(no, nz) || 1
  return { d: a.d + (b.d - a.d) * k, z, no: no / l, nz: nz / l, tag: a.tag === b.tag ? a.tag : undefined }
}

export type Shell = {
  geo: THREE.BufferGeometry
  meta: PV[]
  /** Outer split points (the parting line) and, where a shell needs its own mould parting line away from the rim, those points. */
  rim: THREE.Vector3[]
  extra: THREE.Vector3[]
  undercut: boolean
  /** Per vertex draft class of the outer surface (null elsewhere). */
  draft: ("good" | "low" | "under" | null)[]
}

/** Split height of each ring column. */
export function splitHeights(h: number, tilt: number) {
  const base = planRing(PLAN, 0)
  const k = Math.tan(THREE.MathUtils.degToRad(tilt))
  return base.x.map((x) => THREE.MathUtils.clamp(h + k * x, 3, H - 3))
}

type Fit = { side: number; top: number }

export function buildShells(h: number, tilt: number, lip: boolean, fit: Fit = LIP): { top: Shell; bottom: Shell } {
  const zs = splitHeights(h, tilt)
  const out = {} as { top: Shell; bottom: Shell }
  for (const which of ["top", "bottom"] as const) {
    const up = which === "top"
    const outerRows: PV[][] = []
    const innerRows: PV[][] = []
    const rimRows: PV[][] = []
    const rim: THREE.Vector3[] = []
    const extra: THREE.Vector3[] = []
    let extraCount = 0
    let undercut = false
    const draftCols: ("good" | "low" | "under" | null)[][] = []
    zs.forEach((z, c) => {
      const o = cut(OUTER, z, up ? "above" : "below")
      const zIn = up ? z + (lip ? LIP.h + fit.top : 0) : z + (lip ? LIP.h : 0)
      const i = cut(INNER, zIn, up ? "above" : "below")
      outerRows.push(o.rows)
      innerRows.push(i.rows)
      // Rim section: bottom shell walks outer → inner over the lip; top shell inner → outer under its recess.
      // The recess stays put; a different side clearance makes the lip narrower or wider (`lipOut`).
      const dO = o.at.d
      const dI = i.at.d
      const wOut = dI - dO - LIP.w
      const lipOut = dO + wOut + fit.side - LIP.side
      let pts: V2[]
      if (up) pts = lip ? [[dI, zIn], [dO + wOut - LIP.side, zIn], [dO + wOut - LIP.side, z], [dO, z]] : [[dI, z], [dO, z]]
      else pts = lip ? [[dO, z], [lipOut, z], [lipOut, zIn], [dI, zIn]] : [[dO, z], [dI, z]]
      rimRows.push(withNormals(pts.map(([d, zz]) => [d, zz, "rim"] as [number, number, string])))
      const onSurface = planRing(PLAN, o.at.d)
      rim.push(V(onSurface.x[c], onSurface.y[c], z))
      // Release walk from the rim outward: toward the rim side first, then (after the switch) toward the far side.
      const f = up ? 1 : -1
      const order = up ? o.rows.map((_, k) => k) : o.rows.map((_, k) => o.rows.length - 1 - k)
      const cls: ("good" | "low" | "under" | null)[] = new Array(o.rows.length).fill(null)
      let far = false
      let switchAt: PV | null = null
      for (const k of order) {
        const p = o.rows[k]
        if (!far && f * p.nz > 2e-3) {
          far = true
          switchAt = p
        }
        const dr = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(far ? f * p.nz : -f * p.nz, -1, 1)))
        cls[k] = dr < -0.25 ? "under" : dr < 1 ? "low" : "good"
        if (cls[k] === "under") undercut = true
      }
      draftCols.push(cls)
      if (switchAt && Math.abs(switchAt.z - z) > 2 * GH + 0.4) {
        const r = planRing(PLAN, switchAt.d)
        extra.push(V(r.x[c], r.y[c], switchAt.z))
        extraCount++
      } else extra.push(V(NaN, NaN, NaN))
    })
    const outer = sweep(PLAN, outerRows)
    const inner = sweep(PLAN, innerRows, true)
    const rimS = sweep(PLAN, rimRows)
    // Caps: the outer top or bottom, and the inner ceiling or floor.
    const capO = up ? cap(PLAN, OUTER[OUTER.length - 1].d, () => H) : cap(PLAN, OUTER[0].d, () => 0, 14, true)
    const capI = up ? cap(PLAN, INNER[INNER.length - 1].d, () => H - WALL, 14, true) : cap(PLAN, INNER[0].d, () => WALL)
    const m = merge([
      { s: outer, flip: false },
      { s: inner, flip: true },
      { s: rimS, flip: false },
      { s: capO, flip: !up },
      { s: capI, flip: up },
    ])
    // Draft classes follow the merge order: outer first (column-major, rows within).
    const draft: ("good" | "low" | "under" | null)[] = []
    for (let c = 0; c < outer.cols; c++) for (let k = 0; k < outer.rows; k++) draft.push(draftCols[c][k])
    while (draft.length < m.meta.length) draft.push(null)
    // Caps face their own pull: good.
    const capStart = (outer.cols * outer.rows + inner.cols * inner.rows + rimS.cols * rimS.rows) as number
    for (let k = capStart; k < capStart + capO.cols * capO.rows; k++) draft[k] = "good"
    out[which] = { geo: m.geo, meta: m.meta, rim, extra: extraCount > 4 ? extra : [], undercut, draft }
  }
  return out
}

/** The cavity of the closed shell: the core a one-piece mould would need, and could never pull out. */
function buildCore() {
  const cols = planRing(PLAN, 0).x.length
  const sideS = sweep(
    PLAN,
    Array.from({ length: cols }, () => INNER),
  )
  const top = cap(PLAN, INNER[INNER.length - 1].d, () => H - WALL)
  const bot = cap(PLAN, INNER[0].d, () => WALL, 14, true)
  return merge([
    { s: sideS, flip: false },
    { s: top, flip: false },
    { s: bot, flip: true },
  ]).geo
}

/**
 * How far above its seat the top shell stops: a lip with no side clearance (or wider than its recess)
 * lands on the top of the lip; a lip taller than its recess holds the rims apart by the difference.
 */
export function seat(s: Pick<SplitState, "lip" | "side" | "top">) {
  if (!s.lip) return 0
  return Math.max(s.side <= 0 ? LIP.h : 0, -s.top, 0)
}

/**
 * The lip's fit, from the common practice the lesson quotes (0.05–0.1 mm per side, 0.1–0.2 mm at the top):
 * `stuck` no side clearance, `bottomed` the lip taller than its recess (both drawn as failures), `tight`
 * inside the per-side or top minimum, `loose` side clearance so big the lip no longer locates.
 */
export type FitState = "ok" | "stuck" | "bottomed" | "tight" | "loose"
export const LOOSE = 0.2
export function fitOf(s: Pick<SplitState, "lip" | "side" | "top">): FitState {
  if (!s.lip) return "ok"
  if (s.side <= 0) return "stuck"
  if (s.top < 0) return "bottomed"
  if (s.side < 0.05 || s.top < 0.1) return "tight"
  if (s.side > LOOSE) return "loose"
  return "ok"
}

const initial = (): SplitState => ({
  step: 0,
  h: ZW,
  tilt: 0,
  explode: 0,
  whole: false,
  lip: true,
  side: LIP.side,
  top: LIP.top,
  screws: "bottom",
  assembly: 1,
  undercut: false,
  extraLine: null,
  sawWhole: false,
  triedOff: false,
  foundClean: false,
  sawHighlight: false,
  sawGroove: false,
  triedLip: false,
  triedPlain: false,
  sawStuck: false,
  triedTop: false,
})

/**
 * Each step's start: 0 the whole form; 1 the shells apart in draft colours, split on the waistline;
 * 2 together in the studio light; 3 in section, a plain joint first; 4 in section with the lip seated;
 * 5 apart, before the assembly.
 */
const PRESETS: Partial<SplitState>[] = [{}, { explode: 10 }, {}, { explode: 0.6, lip: false }, {}, { explode: 22, assembly: 0 }]

const LEARNER = ["sawWhole", "triedOff", "foundClean", "sawHighlight", "sawGroove", "triedLip", "triedPlain", "sawStuck", "triedTop"] as const

const TAGS = ["explode", "cut", "fit", "asm"] as const
type Tag = (typeof TAGS)[number]

export class SplitScene extends LessonScene<SplitState> {
  private shells = new THREE.Group()
  private marks = new THREE.Group()
  private studio = studioMaterial()
  private draftMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  private seam = new LineMaterial({ linewidth: 1.6, worldUnits: false })
  private cache: { key: string; top: Shell; bottom: Shell } | null = null
  private core: THREE.BufferGeometry | null = null
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0
  /** Bumped whenever a quantity's motion starts or is cut short: only the latest one lands. */
  private tokens: Record<Tag, number> = { explode: 0, cut: 0, fit: 0, asm: 0 }

  constructor(v: Viewer, emit: (s: SplitState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    this.root.add(this.shells, this.marks)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.stop(tg)
    const s = this.state
    const next: SplitState = { ...initial(), ...PRESETS[step], step }
    for (const k of LEARNER) next[k] = s[k]
    const section = step === 3 || step === 4
    this.v.kit.setSection(section ? new THREE.Plane(V(0, 1, 0), 0) : null)
    // The section reads like a drawing: no perspective, so the rim behind the cut doesn't recede into view.
    this.v.setProjection(section ? "orthographic" : "perspective")
    this.state = next
    this.apply({})
    // A narrow view (a phone) backs off: the housing and the labels beside it would run off its sides.
    const v = this.v
    const k = v.size.w < 700 ? 1.5 : 1
    const fly = (pos: THREE.Vector3, target: THREE.Vector3) => v.flyTo(pos.sub(target).multiplyScalar(k).add(target), target, 900)
    if (step === 0) fly(V(150, -190, 120), V(0, 0, 14))
    else if (step === 1) fly(V(140, -200, 70), V(0, 0, 16))
    else if (step === 2) fly(V(120, -200, 95), V(4, 0, 15))
    else if (step === 3) v.setView("front", { target: V(PLAN.a - 0.5, 0, ZW + 0.6), distance: 19 * k })
    else if (step === 4) v.setView("front", { target: V(PLAN.a - 0.5, 0, ZW + 1.2), distance: 19 * k })
    else fly(V(150, -170, 70), V(0, 0, 18))
  }

  // ------------------------------------------------------------ played (the demo: records nothing)

  /** Played: the closed form seen through, with the core it would need. */
  reveal(whole: boolean) {
    this.apply({ whole })
  }

  /** Played: split, and the two shells pulled apart. */
  pullApart(to = 14, ms = 1100) {
    const from = this.state.explode
    this.apply({ whole: false })
    this.run("explode", ms, (k) => this.apply({ explode: round(lerp(from, to, k), 0.1) }), () => this.apply({ explode: to }))
  }

  /** Played: the split moves to height `h` (and tilt). */
  splitTo(h: number, tilt = 0, ms = 900) {
    const { h: h0, tilt: t0 } = this.state
    this.run("cut", ms, (k) => this.apply({ h: round(lerp(h0, h, k), 0.1), tilt: round(lerp(t0, tilt, k), 0.1) }), () => this.apply({ h, tilt }))
  }

  showRegion(p: Preset, ms = 700) {
    this.splitTo(PRESET_H[p], 0, ms)
  }

  showLip(lip: boolean) {
    this.apply({ lip })
  }

  /** Played: the lip's clearances turn to `to`. */
  fitTo(to: Partial<Fit>, ms = 600) {
    const { side: s0, top: t0 } = this.state
    const s1 = to.side ?? s0
    const t1 = to.top ?? t0
    this.run("fit", ms, (k) => this.apply({ side: round(lerp(s0, s1, k), 0.01), top: round(lerp(t0, t1, k), 0.01) }), () => this.apply({ side: s1, top: t1 }))
  }

  /** Top shell down onto the bottom, then the screws in from their side (from `from` of the way: 0.6 is the screws alone). */
  assemble(from = 0, ms = 2200) {
    const e0 = this.state.explode
    const at = (k: number) => {
      const a = lerp(from, 1, k)
      this.state.assembly = a
      this.state.explode = from > 0 ? 0 : e0 * (1 - Math.min(1, a / 0.55))
      this.render()
    }
    at(0)
    this.run("asm", ms, at, () => this.set({ assembly: 1, explode: 0 }))
  }

  /** Played: the screws from the other side, driven in again. */
  showScrews(side: ScrewSide) {
    this.stop("asm")
    this.set({ screws: side, assembly: 0.6, explode: 0 })
    this.assemble(0.6, 900)
  }

  // ------------------------------------------------------------ actions (the learner's)

  setWhole(whole: boolean) {
    this.stop("explode")
    this.apply({ whole, sawWhole: this.state.sawWhole || whole })
    if (!whole && this.state.explode < 4) this.pullApart()
  }

  setExplode(explode: number) {
    this.stop("explode")
    this.stop("asm")
    this.apply({ explode, whole: false, assembly: 1 })
  }

  setSplit(patch: Partial<Pick<SplitState, "h" | "tilt">>) {
    this.stop("cut")
    this.apply(patch, true)
  }

  preset(p: Preset) {
    this.set({ sawHighlight: this.state.sawHighlight || p === "highlight", sawGroove: this.state.sawGroove || (p === "groove" && this.state.sawHighlight) })
    this.showRegion(p, 500)
  }

  setLip(lip: boolean) {
    this.apply({ lip, triedLip: this.state.triedLip || lip, triedPlain: this.state.triedPlain || !lip })
  }

  setFit(patch: Partial<Fit>) {
    this.stop("fit")
    const n = { ...this.state, ...patch }
    this.apply({ ...patch, sawStuck: this.state.sawStuck || seat(n) > 0 })
  }

  setScrews(screws: ScrewSide) {
    this.stop("asm")
    const together = this.state.explode < 0.5 && this.state.assembly >= 0.55
    this.set({ screws, triedTop: this.state.triedTop || screws === "top", assembly: together ? 0.6 : 0 })
    this.assemble(together ? 0.6 : 0, together ? 900 : 2200)
  }

  /** Where the split sits at the front, for the panel's verdict. */
  region(s = this.state): Preset {
    if (Math.abs(s.h - ZW) <= GH && Math.abs(s.tilt) < 0.5) return "groove"
    if (s.h > H - R_SH) return "highlight"
    return "side"
  }

  private stop(tg: Tag) {
    this.tokens[tg]++
    this.v.tweens.cancel(tg)
  }

  /** A tween of one quantity: it stops writing once the step changes or another motion of the same quantity starts. */
  private run(tg: Tag, ms: number, fn: (k: number) => void, done?: () => void) {
    this.stop(tg)
    const g = this.gen
    const token = this.tokens[tg]
    const live = () => g === this.gen && token === this.tokens[tg]
    this.v.tweens.run(ms, (k) => live() && fn(k), { tag: tg }).then(() => live() && done?.())
  }

  private apply(patch: Partial<SplitState>, record = false) {
    const n = { ...this.state, ...patch }
    const sh = this.model(n)
    const undercut = sh.top.undercut || sh.bottom.undercut
    const et = sh.top.extra.length > 0
    const eb = sh.bottom.extra.length > 0
    const extraLine = et && eb ? "both" : et ? "top" : eb ? "bottom" : null
    const clean = !undercut && !extraLine
    const learned: Partial<SplitState> = {}
    if (record && n.step === 1) {
      if (!clean) learned.triedOff = true
      else if (this.state.triedOff) learned.foundClean = true
    }
    this.set({ ...patch, undercut, extraLine, ...learned })
  }

  private model(s: Pick<SplitState, "h" | "tilt" | "lip" | "side" | "top">) {
    const key = `${s.h}|${s.tilt}|${s.lip}|${s.side}|${s.top}`
    if (this.cache?.key !== key) {
      if (this.cache) {
        this.cache.top.geo.dispose()
        this.cache.bottom.geo.dispose()
      }
      const sh = buildShells(s.h, s.tilt, s.lip, { side: s.side, top: s.top })
      sh.top.geo.userData.shared = true
      sh.bottom.geo.userData.shared = true
      this.cache = { key, ...sh }
    }
    return this.cache
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.clear(this.shells)
    this.clear(this.marks)
    const sh = this.model(s)
    const u = this.studio.uniforms
    ;(u.uBase.value as THREE.Color).copy(tk.model)
    ;(u.uLight.value as THREE.Color).copy(tk.dark ? tk.ink : tk.paper)
    ;(u.uDark.value as THREE.Color).copy(tk.modelDark)
    this.seam.color.copy(tk.modelDark)
    this.seam.resolution.set(this.v.size.w, this.v.size.h)

    // The top shell sits on its seat, or higher when pulled apart (or held off by a lip that doesn't fit).
    const lift = Math.max(s.explode, seat(s))
    const xray = s.step === 0 && s.whole
    const mode: "studio" | "draft" | "plain" = s.step === 1 ? "draft" : s.step === 0 || s.step === 2 ? "studio" : "plain"
    for (const which of ["top", "bottom"] as const) {
      const shell = sh[which]
      this.paint(shell, mode)
      // Screw step: the top shell see-through, so its bosses show; the closed form: both, to show what's inside.
      const mat = xray ? kit.glass : mode === "studio" ? this.studio : mode === "draft" ? this.draftMat : s.step === 5 && which === "top" ? kit.glass : kit.model
      const m = new THREE.Mesh(shell.geo, mat)
      m.userData = { kind: "face", feature: which, role: "model" }
      m.position.z = which === "top" ? lift : 0
      this.shells.add(m)
      // Silhouette-free outline: the rim and the extra mould lines.
      if (!xray && (mode !== "studio" || lift > 0.01)) m.add(edgeLine(shell.rim.concat(shell.rim[0]), kit, true))
      if (mode === "draft" && shell.extra.length) this.dashed(shell.extra, which === "top" ? lift : 0)
    }
    // The parting line on the assembled part (step 1 shows the form before it is split).
    if (mode === "studio" && lift <= 0.01 && s.step !== 0) {
      const out = this.outward(sh.top.rim, 0.05)
      this.marks.add(line(out.concat(out[0]), this.seam))
    }
    if (xray) this.closed()
    if (s.step === 0 && !s.whole && lift > 4) {
      this.marks.add(tag(t("上壳", "Top shell"), V(-PLAN.a + 12, -PLAN.b, H + lift)), tag(t("下壳", "Bottom shell"), V(-PLAN.a + 12, -PLAN.b, 2)))
    }
    if (s.step === 1) {
      this.pullArrows(lift)
      if (s.undercut) this.undercutLabel(sh, lift)
    }
    if (s.step === 2) this.lineVerdict(s)
    if (s.step === 3) this.section(s, lift)
    if (s.step === 4) this.fitMarks(s, lift)
    if (s.step === 5) this.bosses(s, lift)
    this.v.invalidate()
  }

  /** Vertex colours: ambient occlusion for the studio look, draft classes, or plain. */
  private paint(shell: Shell, mode: "studio" | "draft" | "plain") {
    const tk = this.v.tokens
    const col = shell.geo.getAttribute("color") as THREE.BufferAttribute
    const arr = col.array as Float32Array
    const c = new THREE.Color()
    shell.meta.forEach((p, i) => {
      if (mode === "studio") {
        const ao = p.tag === "groove" ? 0.3 : p.tag === "rim" ? 0.2 : 1
        arr.set([ao, ao, ao], i * 3)
        return
      }
      const d = shell.draft[i]
      if (mode === "draft" && d) c.copy(d === "good" ? tk.good : d === "low" ? tk.warn : tk.bad)
      else c.copy(tk.model).lerp(tk.modelDark, mode === "draft" ? 0.35 : 0)
      arr.set([c.r, c.g, c.b], i * 3)
    })
    col.needsUpdate = true
  }

  /** Nudge outline points outward in plan so a line drawn on the surface isn't hidden in it. */
  private outward(pts: THREE.Vector3[], by: number) {
    const base = planRing(PLAN, 0)
    return pts.map((p, i) => p.clone().add(V(base.nx[i] * by, base.ny[i] * by, 0)))
  }

  /** The closed form: its cavity is the core a one-piece mould would need, and it has no way out. */
  private closed() {
    this.core ??= buildCore()
    this.core.userData.shared = true
    const m = face(this.core, this.v.kit, { feature: "core", role: "highlight", edges: false })
    // A hair inside the cavity, so the see-through walls don't shimmer over it.
    m.scale.set(0.99, 0.985, 0.97)
    m.position.z = (H / 2) * 0.03
    this.shells.add(m)
    this.marks.add(
      label(t("封闭的空壳：型芯取不出来，电路板也放不进去", "A closed shell: the core can't come out, and the board can't go in"), V(0, 0, H + 16), "border-destructive text-destructive font-sans"),
      tag(t("型芯", "Core"), V(-PLAN.a * 0.55, -PLAN.b * 0.5, H * 0.5)),
    )
  }

  /** One entry per ring column (NaN where there is none): drawn dashed, in runs. */
  private dashed(pts: THREE.Vector3[], dz: number) {
    const base = planRing(PLAN, 0)
    let run: THREE.Vector3[] = []
    const flush = () => {
      if (run.length > 1) this.marks.add(line(run, this.v.kit.construction))
      run = []
    }
    pts.forEach((p, i) => (Number.isNaN(p.x) ? flush() : run.push(p.clone().add(V(base.nx[i] * 0.1, base.ny[i] * 0.1, dz)))))
    flush()
    const first = pts.find((p) => !Number.isNaN(p.x))
    if (first) this.marks.add(label(t("这个壳自己的分模线", "This shell's own mold parting line"), first.clone().add(V(4, -6, dz)), "border-warning text-warning font-sans"))
  }

  /** The groove left inside one shell: its recess is an undercut for that shell's mould. */
  private undercutLabel(sh: { top: Shell; bottom: Shell }, lift: number) {
    const inTop = sh.top.undercut
    const msg = inTop ? t("美工线落进上壳：凹槽成了倒扣，脱不了模", "The groove falls in the top shell: its recess is an undercut") : t("美工线落进下壳：凹槽成了倒扣，脱不了模", "The groove falls in the bottom shell: its recess is an undercut")
    this.marks.add(label(msg, V(8, -PLAN.b - 4, ZW + (inTop ? lift : 0) - 3), "border-destructive text-destructive font-sans"))
  }

  private pullArrows(lift: number) {
    const kit = this.v.kit
    const x = -PLAN.a - 14
    const arrow = (z0: number, z1: number, text: string) => {
      const dir = Math.sign(z1 - z0)
      this.marks.add(line([V(x, 0, z0), V(x, 0, z1)], kit.sketch), line([V(x - 2, 0, z1 - dir * 4), V(x, 0, z1), V(x + 2, 0, z1 - dir * 4)], kit.sketch))
      this.marks.add(label(text, V(x, 0, z1 + dir * 4), "border-primary text-primary font-sans"))
    }
    arrow(H + lift - 6, H + lift + 14, t("上壳的型腔 +Z", "Top shell cavity +Z"))
    arrow(4, -16, t("下壳的型腔 −Z", "Bottom shell cavity −Z"))
  }

  /** Step 2: where the line falls, against the highlight and the groove. */
  private lineVerdict(s: SplitState) {
    const pos = V(0, -PLAN.b, s.h + 8)
    if (Math.abs(s.tilt) >= 0.5 && s.undercut) {
      this.marks.add(label(t("斜着走出了美工线：缝露在侧面，凹槽还成了倒扣", "Tilted out of the groove: the gap shows on the side, and the recess becomes an undercut"), pos, "border-destructive text-destructive font-sans"))
      return
    }
    const r = this.region(s)
    if (r === "highlight") this.marks.add(label(t("分型线切过高光带：最显眼", "The parting line cuts the highlight: as visible as it gets"), pos, "border-destructive text-destructive font-sans"))
    else if (r === "side") this.marks.add(label(t("分型线在侧面上：看得见", "The parting line is on the side wall: visible"), pos, "border-warning text-warning font-sans"))
    else this.marks.add(label(t("分型线藏在美工线里", "The parting line hides in the groove"), pos, "border-primary text-primary font-sans"))
  }

  /** Section close-up at the right wall: the rim with or without the lip, and a line of sight through the gap. */
  private section(s: SplitState, lift: number) {
    const kit = this.v.kit
    const y = -0.05
    const xo = PLAN.a
    const zGap = ZW + lift / 2
    const lipX = xo - (WALL - LIP.w)
    const end = s.lip ? lipX + 0.15 : xo - 9
    this.marks.add(line([V(xo + 4, y, zGap), V(end, y, zGap)], kit.sketch))
    this.marks.add(line([V(end + 0.7, y, zGap + 0.35), V(end, y, zGap), V(end + 0.7, y, zGap - 0.35)], kit.sketch))
    this.marks.add(
      label(
        s.lip ? t("视线被止口挡住", "The line of sight is stopped by the lip") : t("一眼看到壳里：漏光、进灰", "You can see straight inside: light leaks, dust gets in"),
        V(xo + 2.6, y, zGap + 1.1),
        s.lip ? "border-primary text-primary font-sans" : "border-destructive text-destructive font-sans",
      ),
    )
    this.marks.add(tag(t("上壳", "Top shell"), V(xo - 3.5, y, ZW + 3.5 + lift)), tag(t("下壳", "Bottom shell"), V(xo - 3.5, y, ZW - 1.8)))
    if (s.lip) this.marks.add(label(t("止口", "Lip"), V(lipX - LIP.w / 2, y, ZW + LIP.h / 2), "font-sans"))
  }

  /** Section close-up of the lip's fit: the clearances, and what a lip that doesn't fit does to the top shell. */
  private fitMarks(s: SplitState, lift: number) {
    const y = -0.05
    const xo = PLAN.a
    // Where the lip's faces are at this wall (x = a − inset).
    const dIb = cut(INNER, ZW + LIP.h, "below").at.d
    const xLipIn = xo - dIb
    const xLipOut = xo - (dIb - LIP.w + s.side - LIP.side)
    const zLip = ZW + LIP.h
    const f = fitOf(s)
    this.marks.add(tag(t("上壳", "Top shell"), V(xo - 3.5, y, ZW + 3.5 + lift)), tag(t("下壳", "Bottom shell"), V(xo - 3.5, y, ZW - 1.8)))
    this.marks.add(label(t("止口", "Lip"), V((xLipOut + xLipIn) / 2, y, ZW + LIP.h / 2), "font-sans"))
    const fail = "border-destructive text-destructive font-sans"
    const at = V(xo + 2.4, y, ZW + lift + 2)
    if (f === "stuck")
      this.marks.add(
        label(
          s.side < 0
            ? t(`过盈 ${mm(-s.side)} mm：上壳压不下去`, `${mm(-s.side)} mm interference: the top shell won't go down`)
            : t("没有间隙：公差一叠加，上壳就压不下去", "No clearance: with tolerances, the top shell won't go down"),
          at,
          fail,
        ),
      )
    else if (f === "bottomed") this.marks.add(label(t(`止口先顶住：外面留下 ${mm(-s.top)} mm 的缝`, `The lip bottoms out first: a ${mm(-s.top)} mm gap stays open outside`), at, fail))
    else if (f === "loose") this.marks.add(label(t(`间隙太大：两个壳能错开 ${mm(s.side)} mm`, `Too loose: the shells can shift ${mm(s.side)} mm`), at, "border-warning text-warning font-sans"))
    // The two clearances, next to where they are.
    if (f !== "stuck")
      this.marks.add(
        tag(t(`侧面 ${mm(s.side)}`, `Side ${mm(s.side)}`), V(xo + 0.6, y, ZW + 0.4)),
        tag(t(`顶部 ${mm(s.top)}`, `Top ${mm(s.top)}`), V((xLipOut + xLipIn) / 2, y, zLip + Math.max(0, s.top) + lift + 0.45)),
      )
  }

  /** Screw bosses and screws, for the chosen screw side; animated by `assembly`. */
  private bosses(s: SplitState, lift: number) {
    const kit = this.v.kit
    const fromBottom = s.screws === "bottom"
    const screwK = Math.max(0, (s.assembly - 0.6) / 0.4)
    for (const [x, y] of BOSSES) {
      // The receiving boss is long; the other shell has a short sleeve with the clearance hole.
      const long = (z0: number, z1: number, r: number) => {
        const g = new THREE.CylinderGeometry(r, r * 1.06, Math.abs(z1 - z0), 20)
        g.rotateX(Math.PI / 2)
        g.translate(x, y, (z0 + z1) / 2)
        return g
      }
      const zs = ZW
      const topBoss = fromBottom ? long(zs + 0.6, H - WALL, BOSS_D / 2) : long(zs + 4, H - WALL, BOSS_D / 2)
      const botBoss = long(WALL, zs - 0.6, BOSS_D / 2)
      const tb = face(topBoss, kit, { feature: "boss", role: fromBottom ? "highlight" : "model" })
      tb.position.z = lift
      const bb = face(botBoss, kit, { feature: "boss", role: fromBottom ? "model" : "highlight" })
      this.shells.add(tb, bb)
      // The screw: from below through the bottom shell, or from above through the top.
      const g = new THREE.Group()
      const head = new THREE.CylinderGeometry(2.6, 2.6, 1.6, 20)
      head.rotateX(Math.PI / 2)
      const shank = new THREE.CylinderGeometry(1.2, 1.2, 14, 12)
      shank.rotateX(Math.PI / 2)
      shank.translate(0, 0, fromBottom ? 7.8 : -7.8)
      g.add(face(head, kit, { feature: "screw", role: "metal", edges: false }), face(shank, kit, { feature: "screw", role: "metal", edges: false }))
      const zEnd = fromBottom ? -0.8 : H + 0.8
      const zStart = fromBottom ? -30 : H + 30
      g.position.set(x, y, zStart + (zEnd - zStart) * screwK)
      this.shells.add(g)
    }
    const kitArrow = (z0: number, z1: number) => {
      const xA = -PLAN.a - 14
      const dir = Math.sign(z1 - z0)
      this.marks.add(line([V(xA, 0, z0), V(xA, 0, z1)], kit.sketch), line([V(xA - 2, 0, z1 - dir * 4), V(xA, 0, z1), V(xA + 2, 0, z1 - dir * 4)], kit.sketch))
    }
    kitArrow(H + 30, H + 4)
    this.marks.add(label(t("装配方向 = 开模方向", "Assembly direction = pull direction"), V(-PLAN.a - 14, 0, H + 34), "border-primary text-primary font-sans"))
    if (s.screws === "top" && s.assembly >= 0.99)
      this.marks.add(label(t("螺丝头露在外观面上", "Screw heads on the cosmetic surface"), V(BOSSES[0][0], BOSSES[0][1], H + 8), "border-destructive text-destructive font-sans"))
  }

  dispose() {
    this.v.kit.setSection(null)
    this.v.setProjection("perspective")
    super.dispose()
    if (this.cache) {
      this.cache.top.geo.dispose()
      this.cache.bottom.geo.dispose()
    }
    this.core?.dispose()
    this.studio.dispose()
    this.draftMat.dispose()
    this.seam.dispose()
  }
}
