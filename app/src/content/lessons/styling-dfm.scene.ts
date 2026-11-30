import * as THREE from "three"
import { edgeLine, label, line } from "@/three/build"
import { filletCorner, type V2 } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import { cap, merge, planRing, segment, sweep, withNormals, type Plan, type PV } from "./shell-split.form"

/**
 * 5.6.2 「造型件的 DFM 回检」: the top cover of a handheld, open at the
 * bottom, pulled along Z. Its outside is the Class-A surface from design: a
 * tuck-under below a crisp character line, walls drafted 6°, a shoulder
 * radius and a raised thumb pad on top. No fix changes it.
 * The inside is an engineer's quick shell: vertical walls (no draft) and a
 * flat ceiling under the pad (thick). Three checks run on it: draft,
 * wall thickness and undercuts. Each is fixed on the inside or in the
 * tooling: draft on the inner walls, the pad cored out from inside, and the
 * parting line moved from the bottom edge up to the character line.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, the `…To` methods act a fix out with a tween (a tween from an earlier step, an older
 * `gen`, never writes into this one), and the learner's setters cancel the demo of the same value.
 * Turned too far, things fail in the scene: Class-A walls with too little draft (nothing inside can
 * fix them), inner draft the wrong way (the core is locked in), the pad cored out so deep the top is
 * too thin, and the parting line off the character line (the tuck-under or the wall above it hooks).
 */
export type Check = "draft" | "thick" | "undercut"
export type Cls = "good" | "low" | "under"

export type DfmState = {
  step: number
  check: Check
  /** The Class-A walls' draft (°): design's, never changed by a fix. Turned only to see what too little does. */
  outerDraft: number
  /** Fix 1: inner wall draft (°; 0 = none, below 0 = the wrong way). */
  draftIn: number
  /** Fix 2: how deep the thumb pad is cored out from inside (mm; PAD.h follows the bump exactly). */
  core: number
  /** Fix 3: the parting line's height above the bottom edge (mm; CREASE = on the character line). */
  pl: number
  section: boolean
  /** Results of the three checks on the current state. */
  lowCount: number
  underCount: number
  /** Inner faces leaning the wrong way: the core is locked in. */
  revCount: number
  /** Class-A faces short of draft: nothing on the inside can fix them. */
  aLowCount: number
  tMax: number
  tMin: number
  /** What the learner did themselves (the optional 「试一试」); the demo doesn't count. */
  lookedInside: boolean
  triedReverse: boolean
  triedOvercore: boolean
  triedPlHigh: boolean
  sawBefore: boolean
  ranAll: Record<Check, boolean>
}

export const PLAN: Plan = { a: 48, b: 30, r: 18, nA: 16, nB: 10, nArc: 9 }
export const H = 20
export const WALL = 2
/** Tuck-under: 1 mm in over the bottom 4 mm, below the character line at z = 4. */
export const CREASE = 4
const TUCK = 1
export const OUTER_DRAFT = 6
const R_SH = 8
/** Inner wall at the bottom, inset from the outline; inner ceiling. */
const D_IN = 2.5
const CEIL = H - WALL
/** Raised thumb pad on top: height, half lengths, centre. */
export const PAD = { h: 3.5, a: 20, b: 13, x: 10 }
/** Checks: minimum draft (°); thickness band around the 2 mm nominal wall. Rules of thumb for this lesson. */
export const MIN_DRAFT = 1
export const T_OK: [number, number] = [1.2, 3]
/** The fixes this lesson lands on. */
export const FIX = { draftIn: 1.5, core: PAD.h, pl: CREASE }
/** The parting line's range and the rows it can sit on (the outside is meshed every half millimetre up to there). */
export const PL_MAX = 10
const ROW = 0.5

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** The whole cover, for framing. */
const BOX = new THREE.Box3(V(-PLAN.a, -PLAN.b, 0), V(PLAN.a, PLAN.b, H + PAD.h))
/** The cut through the thumb pad: the back half, where the section shows the wall. */
const CUT_BOX = new THREE.Box3(V(-PLAN.a, 0, 0), V(PLAN.a, PLAN.b * 0.6, H + PAD.h))
/** Key view directions (from the target towards the camera). */
const DIR = {
  outside: V(125, -150, 97),
  inside: V(115, -140, -91),
  thick: V(30, -160, 80),
  side: V(120, -175, 23),
  below: V(120, -150, -66),
}

/** Smooth bump with zero slope at its edge. */
export function pad(x: number, y: number) {
  const u = 1 - ((x - PAD.x) / PAD.a) ** 2 - (y / PAD.b) ** 2
  return u <= 0 ? 0 : PAD.h * u * u * (3 - 2 * u)
}

/** The outside's section: tuck-under, character line, drafted wall, shoulder radius (d inward from the plan outline). */
function outerPoints(draft: number): [number, number, string][] {
  const k = Math.tan(THREE.MathUtils.degToRad(draft))
  const D: V2 = [(H - CREASE) * k, H]
  const top = filletCorner([0, CREASE], D, [30, H], R_SH, 14).pts
  const pts: [number, number, string][] = []
  // A row every half millimetre from the bottom edge up to PL_MAX: the parting line can sit on any of them.
  for (let i = 0; i * ROW < CREASE - 1e-6; i++) pts.push([TUCK * (1 - (i * ROW) / CREASE), i * ROW, "tuck"])
  pts.push([0, CREASE, "crease"])
  let last: V2 = [0, CREASE]
  for (let i = 1; CREASE + i * ROW <= PL_MAX + 1e-6 && CREASE + i * ROW < top[0][1] - ROW; i++) {
    last = [i * ROW * k, CREASE + i * ROW]
    pts.push([last[0], last[1], "outer"])
  }
  for (const [d, z] of segment(last, top[0], 3).slice(1)) pts.push([d, z, "outer"])
  for (const [d, z] of top) pts.push([d, z, "outer"])
  return pts
}

function outerProfile(draft: number): PV[] {
  const pv = withNormals(outerPoints(draft), 10)
  // The crease splits in two: the lower copy belongs to the tuck-under.
  const i = pv.findIndex((p) => p.tag === "crease")
  pv[i].tag = "tuck"
  pv[i + 1].tag = "outer"
  return pv
}

/** How far in from the plan outline the outside is at height z (the parting line follows it). */
export function outerInset(draft: number, z: number) {
  if (z <= CREASE) return TUCK * (1 - z / CREASE)
  return (z - CREASE) * Math.tan(THREE.MathUtils.degToRad(draft))
}

function innerProfile(draftIn: number): PV[] {
  const k = Math.tan(THREE.MathUtils.degToRad(draftIn))
  const B: V2 = [D_IN + CEIL * k, CEIL]
  const top = filletCorner([D_IN, 0], B, [30, CEIL], 6, 10).pts
  return withNormals([[D_IN, 0], ...segment([D_IN, 0], top[0], 4).slice(1), ...top])
}

type Where = "outer" | "top" | "inner" | "ceiling" | "rim"

type Part = {
  geo: THREE.BufferGeometry
  /** Per vertex: which surface it is on. */
  where: Where[]
  thick: number[]
}

/** The cover's geometry and wall thickness (the draft classes follow from the parting line: `classify`). */
export function buildPart(o: { outerDraft: number; draftIn: number; core: number }): Part {
  const base = planRing(PLAN, 0)
  const cols = base.x.length
  const outer = outerProfile(o.outerDraft)
  const inner = innerProfile(o.draftIn)
  const rows = (p: PV[]) => Array.from({ length: cols }, () => p)
  const outerS = sweep(PLAN, rows(outer))
  const topS = cap(PLAN, outer[outer.length - 1].d, (x, y) => H + pad(x, y), 16)
  const innerS = sweep(PLAN, rows(inner), true)
  const k = o.core / PAD.h
  const ceilS = cap(PLAN, inner[inner.length - 1].d, (x, y) => CEIL + pad(x, y) * k, 16, true)
  const rimS = sweep(PLAN, rows(withNormals([[D_IN, 0], [TUCK, 0]])))
  const m = merge([
    { s: outerS, flip: false },
    { s: topS, flip: false },
    { s: innerS, flip: true },
    { s: ceilS, flip: true },
    { s: rimS, flip: false },
  ])
  const where: Where[] = []
  const push = (n: number, w: Where) => {
    for (let i = 0; i < n; i++) where.push(w)
  }
  push(outerS.cols * outerS.rows, "outer")
  push(topS.cols * topS.rows, "top")
  push(innerS.cols * innerS.rows, "inner")
  push(ceilS.cols * ceilS.rows, "ceiling")
  push(rimS.cols * rimS.rows, "rim")

  const pos = m.geo.getAttribute("position") as THREE.BufferAttribute
  const nor = m.geo.getAttribute("normal") as THREE.BufferAttribute
  const n = pos.count
  // Wall thickness: distance from each vertex to the nearest point of the opposite surface (nearest vertex, then its tangent plane).
  const isOut = (w: string) => w === "outer" || w === "top"
  const isIn = (w: string) => w === "inner" || w === "ceiling"
  const thick = new Array<number>(n).fill(NaN)
  const P = new THREE.Vector3()
  const Q = new THREE.Vector3()
  const N = new THREE.Vector3()
  for (const [from, to] of [
    [isOut, isIn],
    [isIn, isOut],
  ] as const) {
    const grid = new Map<number, number[]>()
    const cell = 3
    const key = (ix: number, iy: number, iz: number) => ((ix + 64) * 128 + (iy + 64)) * 128 + (iz + 64)
    for (let i = 0; i < n; i++) {
      if (!to(where[i])) continue
      const k = key(Math.floor(pos.getX(i) / cell), Math.floor(pos.getY(i) / cell), Math.floor(pos.getZ(i) / cell))
      const list = grid.get(k)
      if (list) list.push(i)
      else grid.set(k, [i])
    }
    for (let i = 0; i < n; i++) {
      if (!from(where[i])) continue
      P.fromBufferAttribute(pos, i)
      const cx = Math.floor(P.x / cell)
      const cy = Math.floor(P.y / cell)
      const cz = Math.floor(P.z / cell)
      let best = -1
      let bestD = Infinity
      // The cells next to P first: anything nearer than one cell is surely the nearest. Thick spots look one ring further.
      for (let r = 1; r <= 2 && !(r === 2 && bestD <= cell * cell); r++)
        for (let dx = -r; dx <= r; dx++)
          for (let dy = -r; dy <= r; dy++)
            for (let dz = -r; dz <= r; dz++) {
              if (r === 2 && Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) < 2) continue
              const list = grid.get(key(cx + dx, cy + dy, cz + dz))
              if (!list) continue
              for (const j of list) {
                Q.fromBufferAttribute(pos, j)
                const d = Q.distanceToSquared(P)
                if (d < bestD) {
                  bestD = d
                  best = j
                }
              }
            }
      if (best < 0) continue
      Q.fromBufferAttribute(pos, best)
      N.fromBufferAttribute(nor, best)
      thick[i] = Math.abs(P.sub(Q).dot(N))
    }
  }
  return { geo: m.geo, where, thick }
}

/**
 * Draft class of every vertex for a parting line at height `pl`: the cavity (+Z) forms the outside above
 * it, the core (−Z) the outside below it and everything inside. On the line itself a face goes with the
 * half it faces (down: the core).
 */
export function classify(p: Part, pl: number): Cls[] {
  const pos = p.geo.getAttribute("position") as THREE.BufferAttribute
  const nor = p.geo.getAttribute("normal") as THREE.BufferAttribute
  const cls: Cls[] = []
  for (let i = 0; i < pos.count; i++) {
    const w = p.where[i]
    const z = pos.getZ(i)
    const nz = nor.getZ(i)
    const below = w === "outer" && (z < pl - 1e-4 || (Math.abs(z - pl) <= 1e-4 && nz < 0))
    const coreSide = w === "inner" || w === "ceiling" || w === "rim" || below
    const dr = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(coreSide ? -nz : nz, -1, 1)))
    cls.push(dr < -0.25 ? "under" : dr < MIN_DRAFT - 1e-6 ? "low" : "good")
  }
  return cls
}

export function summarise(p: Part, cls: Cls[]) {
  let lowCount = 0
  let underCount = 0
  let revCount = 0
  let aLowCount = 0
  let tMax = 0
  let tMin = Infinity
  cls.forEach((c, i) => {
    const w = p.where[i]
    if (w === "rim") return
    if (c === "low") lowCount++
    if (c === "under") underCount++
    if (c === "under" && (w === "inner" || w === "ceiling")) revCount++
    if (c === "low" && (w === "outer" || w === "top")) aLowCount++
  })
  for (const v of p.thick) {
    if (Number.isNaN(v)) continue
    tMax = Math.max(tMax, v)
    tMin = Math.min(tMin, v)
  }
  return { lowCount, underCount, revCount, aLowCount, tMax: Math.round(tMax * 10) / 10, tMin: Math.round(tMin * 10) / 10 }
}

export const passes = (s: DfmState): Record<Check, boolean> => ({
  draft: s.lowCount === 0 && s.revCount === 0,
  thick: s.tMax <= T_OK[1] && s.tMin >= T_OK[0],
  undercut: s.underCount === 0,
})

/** Turned too far: what fails, for the panel's warnings and the scene's labels. */
export const aShort = (s: DfmState) => s.aLowCount > 0
export const reversed = (s: DfmState) => s.revCount > 0
export const overCored = (s: DfmState) => s.core > PAD.h && s.tMin < T_OK[0]
export const plOff = (s: DfmState): "low" | "high" | null => (s.pl < CREASE ? "low" : s.pl > CREASE ? "high" : null)
/** Every fix in place (the Class-A surface as design gave it). */
export const allFixed = (s: DfmState) => s.outerDraft === OUTER_DRAFT && s.draftIn >= MIN_DRAFT && s.core === FIX.core && s.pl === FIX.pl
export const noneFixed = (s: DfmState) => s.draftIn === 0 && s.core === 0 && s.pl === 0

const initial = (): DfmState => ({
  step: 0,
  check: "draft",
  outerDraft: OUTER_DRAFT,
  draftIn: 0,
  core: 0,
  pl: 0,
  section: false,
  lowCount: 0,
  underCount: 0,
  revCount: 0,
  aLowCount: 0,
  tMax: 0,
  tMin: 0,
  lookedInside: false,
  triedReverse: false,
  triedOvercore: false,
  triedPlHigh: false,
  sawBefore: false,
  ranAll: { draft: false, thick: false, undercut: false },
})

export class DfmScene extends LessonScene<DfmState> {
  private body = new THREE.Group()
  private marks = new THREE.Group()
  private mat: THREE.MeshStandardMaterial
  private uCut = { value: new THREE.Color() }
  private clip = new THREE.Plane(V(0, 1, 0), 0)
  private cache: { key: string; part: Part } | null = null
  private clsCache: { key: string; cls: Cls[] } | null = null
  private gridHidden = false
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0
  /** The learner has orbited since the step began (the demo's own camera moves don't count). */
  private orbited = false

  constructor(v: Viewer, emit: (s: DfmState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    // Inside faces seen through the section are painted flat, like the kit's section view.
    this.mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCutColor = this.uCut
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uCutColor;")
        .replace("#include <opaque_fragment>", "#include <opaque_fragment>\nif (!gl_FrontFacing) gl_FragColor = vec4(uCutColor, 1.0);")
    }
    this.mat.customProgramCacheKey = () => "ft-dfm-cut"
    this.root.add(this.body, this.marks)
    const onStart = () => (this.orbited = true)
    v.controls.addEventListener("start", onStart)
    this.own(() => v.controls.removeEventListener("start", onStart))
    this.own(
      v.onCameraChange(() => {
        const dir = v.camera.position.clone().sub(v.controls.target).normalize()
        const below = dir.z < 0
        if (below !== this.gridHidden) {
          this.gridHidden = below
          v.showGrid(!below)
        }
        if (this.state.step === 0 && this.orbited && !this.state.lookedInside && dir.z < -0.3) this.set({ lookedInside: true })
      }),
    )
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of ["draftIn", "outerDraft", "core", "pl"]) this.v.tweens.cancel(tag)
    this.orbited = false
    const s = this.state
    const next: DfmState = {
      ...initial(),
      step,
      // What the learner did themselves stays done.
      lookedInside: s.lookedInside,
      triedReverse: s.triedReverse,
      triedOvercore: s.triedOvercore,
      triedPlHigh: s.triedPlHigh,
      sawBefore: s.sawBefore,
      ranAll: s.ranAll,
    }
    // Each check starts from its "before"; fixes from earlier checks stay applied.
    if (step >= 2) next.draftIn = FIX.draftIn
    if (step >= 3) next.core = FIX.core
    if (step >= 4) next.pl = FIX.pl
    next.check = step === 2 ? "thick" : step === 3 ? "undercut" : "draft"
    next.section = step === 2
    this.update(next)
    const v = this.v
    if (step === 0) v.fit(BOX, { dir: DIR.outside, padding: 1.02 })
    else if (step === 1) v.fit(BOX, { dir: DIR.inside, padding: 1 })
    else if (step === 2) v.fit(CUT_BOX, { dir: DIR.thick, padding: 1.05 })
    else if (step === 3) v.fit(BOX, { dir: DIR.side, padding: 1 })
    else v.fit(BOX, { dir: DIR.below, padding: 1 })
  }

  // ------------------------------------------------------------ played (the step's demo; not counted as the learner's own)

  /** Turn underneath, into the shell; or back to the outside. */
  peek(inside: boolean) {
    this.v.fit(BOX, { dir: inside ? DIR.inside : DIR.outside, padding: inside ? 1 : 1.02 })
  }

  /** Lean the inner walls to `deg` from where they are. */
  draftInTo(deg: number, ms = 900) {
    const g = this.gen
    const from = this.state.draftIn
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyDraftIn(Math.round((from + (deg - from) * k) * 4) / 4), { tag: "draftIn" })
  }

  /** Core the thumb pad out from inside to `mm`. */
  coreTo(mm: number, ms = 1000) {
    const g = this.gen
    const from = this.state.core
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyCore(Math.round((from + (mm - from) * k) * 2) / 2), { tag: "core" })
  }

  /** Move the parting line to height `z`. */
  plTo(z: number, ms = 900) {
    const g = this.gen
    const from = this.state.pl
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyPl(Math.round((from + (z - from) * k) * 2) / 2), { tag: "pl" })
  }

  /** Show one check's colours. */
  showCheck(check: Check) {
    this.set({ check })
  }

  // ------------------------------------------------------------ actions (the learner's)

  lookInside() {
    this.orbited = true
    this.peek(true)
  }

  lookOutside() {
    this.peek(false)
  }

  setOuterDraft(deg: number) {
    this.v.tweens.cancel("outerDraft")
    this.update({ outerDraft: deg })
  }

  setDraftIn(deg: number) {
    this.v.tweens.cancel("draftIn")
    this.update({ draftIn: deg, triedReverse: this.state.triedReverse || deg < 0 })
  }

  setCore(mm: number) {
    this.v.tweens.cancel("core")
    this.update({ core: mm, triedOvercore: this.state.triedOvercore || mm >= FIX.core + 1 })
  }

  setPl(z: number) {
    this.v.tweens.cancel("pl")
    this.update({ pl: z, triedPlHigh: this.state.triedPlHigh || z > CREASE })
  }

  setSection(section: boolean) {
    this.set({ section })
  }

  setCheck(check: Check) {
    this.set({ check, ranAll: { ...this.state.ranAll, [check]: true } })
  }

  /** All three fixes in place, or none (the Class-A surface stays as design gave it). */
  setFixed(on: boolean) {
    for (const tag of ["draftIn", "outerDraft", "core", "pl"]) this.v.tweens.cancel(tag)
    this.update({ outerDraft: OUTER_DRAFT, ...(on ? FIX : { draftIn: 0, core: 0, pl: 0 }), sawBefore: this.state.sawBefore || !on })
  }

  private applyDraftIn(draftIn: number) {
    this.update({ draftIn })
  }

  private applyCore(core: number) {
    this.update({ core })
  }

  private applyPl(pl: number) {
    this.update({ pl })
  }

  private model(s: Pick<DfmState, "outerDraft" | "draftIn" | "core">) {
    const key = `${s.outerDraft}|${s.draftIn}|${s.core}`
    if (this.cache?.key !== key) {
      this.cache?.part.geo.dispose()
      const part = buildPart(s)
      part.geo.userData.shared = true
      this.cache = { key, part }
      this.clsCache = null
    }
    return this.cache.part
  }

  private classes(s: Pick<DfmState, "outerDraft" | "draftIn" | "core" | "pl">) {
    const part = this.model(s)
    const key = `${this.cache!.key}|${s.pl}`
    if (this.clsCache?.key !== key) this.clsCache = { key, cls: classify(part, s.pl) }
    return this.clsCache.cls
  }

  private update(patch: Partial<DfmState>) {
    const n = { ...this.state, ...patch }
    this.set({ ...patch, ...summarise(this.model(n), this.classes(n)) })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.clear(this.body)
    this.clear(this.marks)
    this.uCut.value.copy(tk.cut)
    const on = s.section
    if (on !== !!this.mat.clippingPlanes) {
      this.mat.clippingPlanes = on ? [this.clip] : null
      this.mat.side = on ? THREE.DoubleSide : THREE.FrontSide
      this.mat.needsUpdate = true
    }

    const part = this.model(s)
    const cls = this.classes(s)
    const col = part.geo.getAttribute("color") as THREE.BufferAttribute
    const arr = col.array as Float32Array
    const c = new THREE.Color()
    const intro = s.step === 0
    cls.forEach((k, i) => {
      const w = part.where[i]
      if (intro) c.copy(w === "outer" || w === "top" ? tk.highlight : tk.model)
      else if (w === "rim") c.copy(tk.model)
      else if (s.check === "thick") heat(c, part.thick[i], tk)
      else if (s.check === "undercut") c.copy(k === "under" ? tk.bad : tk.model)
      else c.copy(k === "good" ? tk.good : k === "low" ? tk.warn : tk.bad)
      arr.set([c.r, c.g, c.b], i * 3)
    })
    col.needsUpdate = true
    const mesh = new THREE.Mesh(part.geo, this.mat)
    mesh.userData = { kind: "face", feature: "cover", role: "model" }
    this.body.add(mesh)
    // Crisp edges only: the bottom rim inside and out, and the character line.
    for (const [d, z] of [
      [TUCK, 0],
      [D_IN, 0],
      [0, CREASE],
    ] as const) {
      const r = planRing(PLAN, d)
      const pts = r.x.map((x, i) => V(x, r.y[i], z))
      // Cut open: only the half that is still there (the ring runs from +X through +Y to −X).
      mesh.add(edgeLine(on ? pts.filter((p) => p.y >= -1e-6) : pts.concat(pts[0]), kit, d === 0))
    }

    const warn = "border-destructive text-destructive font-sans"
    // The parting line, on the outside at its height.
    if (s.step >= 3 || s.check === "undercut") {
      const ring = planRing(PLAN, outerInset(s.outerDraft, s.pl))
      const pts = ring.x.map((x, i) => V(x + ring.nx[i] * 0.15, ring.y[i] + ring.ny[i] * 0.15, s.pl))
      this.marks.add(line(pts.concat(pts[0]), kit.sketch))
      this.marks.add(label(t("分型线", "Parting line"), pts[Math.round(pts.length * 0.72)].clone().add(V(0, -2, -3)), "border-primary text-primary font-sans"))
      const off = plOff(s)
      if (off && s.check === "undercut") {
        const txt =
          off === "low"
            ? t("分型线太低：内收的一圈朝下，型腔拔不出来", "Parting line too low: the tucked band faces down, and the cavity can't pull off it")
            : t("分型线太高：腰线以上的斜壁归了型芯，成了倒扣", "Parting line too high: the wall above the crease goes with the core, an undercut")
        this.marks.add(label(txt, V(PLAN.a * 0.3, -PLAN.b, off === "low" ? -9 : H + 9), warn))
      }
    }
    if (intro) {
      this.marks.add(label(t("A 面：造型给定，不能动", "Class-A surface: from design, not to be touched"), V(PLAN.a * 0.3, -PLAN.b, H + 4), "border-primary text-primary font-sans"))
    }
    if (!intro && s.check === "draft") {
      if (aShort(s)) {
        this.marks.add(label(t("A 面拔模不足：内侧怎么改都补不了", "Class-A walls short of draft: nothing inside can fix that"), V(PLAN.a * 0.4, -PLAN.b - 2, 12), warn))
      }
      if (reversed(s)) {
        this.marks.add(label(t("拔模反了：内腔口小里大，型芯拔不出来", "Draft the wrong way: the opening is narrower than inside, the core is locked in"), V(-PLAN.a * 0.15, 0, 2), warn))
      }
    }
    if (!intro && s.check === "thick") {
      const where = V(PAD.x, 0, H + PAD.h + 9)
      if (overCored(s)) {
        this.marks.add(label(t(`掏得太深：顶上只剩 ${s.tMin.toFixed(1)} mm`, `Cored too deep: only ${s.tMin.toFixed(1)} mm left on top`), where, warn))
      } else {
        const txt = t(`最厚 ${s.tMax.toFixed(1)} mm`, `Thickest ${s.tMax.toFixed(1)} mm`)
        this.marks.add(label(txt, where, s.tMax > T_OK[1] ? "border-warning text-warning" : ""))
      }
    }
    this.v.invalidate()
  }

  dispose() {
    this.v.showGrid(true)
    super.dispose()
    this.cache?.part.geo.dispose()
    this.mat.dispose()
  }
}

/** Wall thickness to a colour: thin blue, nominal green, thick orange to red. */
function heat(out: THREE.Color, v: number, tk: Viewer["tokens"]) {
  if (Number.isNaN(v)) return out.copy(tk.model)
  if (v < 1.2) return out.copy(tk.highlight)
  if (v < 1.6) return out.copy(tk.highlight).lerp(tk.good, (v - 1.2) / 0.4)
  if (v <= 2.8) return out.copy(tk.good)
  if (v < 3.6) return out.copy(tk.good).lerp(tk.warn, (v - 2.8) / 0.8)
  if (v < 4.4) return out.copy(tk.warn).lerp(tk.bad, (v - 3.6) / 0.8)
  return out.copy(tk.bad)
}
