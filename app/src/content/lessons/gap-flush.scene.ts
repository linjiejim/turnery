import * as THREE from "three"
import { face, label, linearDim, tag } from "@/three/build"
import { lathe } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { DEFAULT_TOL, defaultSetup, devOf, flushOf, GAP0, mm2, offTarget, seamOf, simulate, TARGET, worstDev, type ContribId, type Dev, type Mode, type Setup, type Tol } from "./gap-flush.model"
import { LessonScene } from "./scene"

/**
 * 6.5.1 「缝隙与段差」: a cover (A) screwed into the opening of a base (B), cut through the screws.
 * The close-up shows the right seam of one assembled unit at true scale; the unit is drawn from the
 * Monte Carlo run (gap-flush.model.ts), or is a worst case. Tolerances, the locating scheme, the
 * designed step and the shadow line all rebuild the parts.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, keeping only what the learner did. The played motions (`tolTo`, `stepTo`) move in a few
 * beats rather than every frame: each beat rebuilds the parts and re-runs the 1000 units. They are
 * tied to the step's `gen`, and a learner's own change of the same quantity cuts them short.
 *
 * What fails is drawn: a gap below 0 paints the cover red (it hits the base), a gap off the
 * 0.30–0.70 target or uneven left and right is flagged, and a step designed the wrong way (the cover
 * above the base) is called out.
 */
export type GapState = Setup & {
  step: number
  seed: number
  /** Which unit is shown: an index into the run, or one of PICK. */
  pick: number
  draws: number
  sawWorst: number[]
  ran: boolean
  picked: boolean
  shadow: boolean
  overview: boolean
  triedTol: ContribId[]
}

/** The units that aren't an index: the two worst cases, and the run's narrowest gap and proudest cover. */
export const PICK = { widest: -1, narrowest: -2, runNarrowest: -3, runProudest: -4 } as const

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/**
 * Everything that varies at the seam (the gap, the screw clearance, every deviation, the flush) is
 * drawn MAG times larger, so tenths of a millimetre show; the labels give the real values.
 */
export const MAG = 4
/** Base B and cover A, mm. Origin at the centre of the base's bottom; the seam studied is at +X. */
const A = { x: 50, y: 30, t: 3, top: 30 }
const B = { x: 56, y: 36, h: 30, wall: 2, floor: 2, rim: 6 }
const BOSS = { x: 44, ro: 4.5, pilot: 1.2, top: 21 }
const SCREW = { r: 1.45, head: 2.9, headH: 1.6 }
/** Real radial clearance of the screw in the cover's hole: located by the screws, or opened up. */
const CLEAR = { screw: 0.3, datum: 0.55 }
/** The cover's locating rib (datum mode): under the edge, bearing on the opening wall. */
const RIB = { w: 1.4, z0: 24.4 }
/** Shadow line: a real 0.3 mm chamfer on both edges. */
export const CHAMFER = 0.3

const CLOSE = { target: V(46.2, 0, 22.5), dir: V(0.26, -1, 0.5).normalize(), dist: 86 }
const WHOLE = new THREE.Box3(V(-B.x, -B.y, 0), V(B.x, B.y, B.h))

const initial = (): GapState => ({
  step: 0,
  ...defaultSetup(),
  seed: 1,
  pick: 0,
  draws: 0,
  sawWorst: [],
  ran: false,
  picked: false,
  shadow: false,
  overview: false,
  triedTol: [],
})

/** Where each step starts (on top of the initial state). */
const PRESETS: Partial<GapState>[] = [
  { pick: 0 },
  { pick: 0 },
  { pick: 0 },
  { pick: PICK.runNarrowest, ran: true },
  { pick: PICK.runNarrowest, ran: true },
  { pick: PICK.runProudest, ran: true },
]

const TAGS = ["tol", "step"] as const
type Tag = (typeof TAGS)[number]

export class GapFlushScene extends LessonScene<GapState> {
  private parts = new THREE.Group()
  private marks = new THREE.Group()
  private matA: THREE.MeshStandardMaterial
  private matB: THREE.MeshStandardMaterial
  private matBad: THREE.MeshStandardMaterial
  /** Bumped on every enter(): a motion of the step before must not write into this one. */
  private gen = 0
  /** Bumped whenever a quantity's motion starts or is cut short: only the latest one lands. */
  private tokens: Record<Tag, number> = { tol: 0, step: 0 }

  constructor(v: Viewer, emit: (s: GapState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    v.kit.setSection(new THREE.Plane(V(0, 1, 0), 0))
    this.matA = cutMaterial(v.kit.clipping)
    this.matB = cutMaterial(v.kit.clipping)
    this.matBad = cutMaterial(v.kit.clipping)
    this.root.add(this.parts, this.marks)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.stop(tg)
    const s = this.state
    this.set({
      ...initial(),
      ...PRESETS[step],
      step,
      // What the learner did themselves stays done.
      draws: s.draws,
      sawWorst: s.sawWorst,
      picked: s.picked,
      triedTol: s.triedTol,
    })
    if (step === 0) {
      // Start from the whole product, then close in on the seam.
      this.v.fit(WHOLE, { dir: V(0.55, -1, 0.75), animate: false })
      this.closeUp(1300)
    } else this.closeUp(900)
  }

  // ------------------------------------------------------------ played (the demo: records nothing)

  /** Played: show this unit (an index into the run, or one of PICK). */
  showUnit(pick: number) {
    this.set({ pick })
  }

  /** Played: step back to see both seams, or close in on the right one again. */
  overviewTo(overview: boolean) {
    this.set({ overview })
    if (overview) this.v.fit(WHOLE, { dir: V(0.55, -1, 0.75) })
    else this.closeUp(900)
  }

  /** Played: assemble the 1000 units (the same run every time it's played). */
  runAll() {
    this.set({ ran: true })
  }

  /** Played: tolerances turn to `to`, in a few beats. */
  tolTo(to: Partial<Tol>, ms = 900) {
    const from = { ...this.state.tol }
    const end = { ...from, ...to }
    this.run("tol", ms, (k) => {
      const tol = { ...end }
      for (const id of Object.keys(end) as (keyof Tol)[]) tol[id] = round2(lerp(from[id], end[id], k))
      this.set({ tol })
    })
  }

  /** Played: the designed step turns to `to`, in a few beats. */
  stepTo(to: number, ms = 900) {
    const from = this.state.designStep
    this.run("step", ms, (k) => this.set({ designStep: round2(lerp(from, to, k)) }))
  }

  // ------------------------------------------------------------ actions (the learner's)

  /** Assemble one more unit at random (a fresh index into the run). */
  draw() {
    const s = this.state
    this.set({ pick: Math.floor(Math.random() * 1000), draws: s.draws + 1 })
  }

  setOverview(overview: boolean) {
    if (overview !== this.state.overview) this.overviewTo(overview)
  }

  showWorst(side: 1 | -1) {
    const s = this.state
    this.set({ pick: side > 0 ? PICK.widest : PICK.narrowest, sawWorst: s.sawWorst.includes(side) ? s.sawWorst : [...s.sawWorst, side] })
  }

  setNominal(nominal: number) {
    this.set({ nominal })
  }

  /** The whole assembly off-centre: shown on the run's narrowest unit, where it fails first. */
  setBias(bias: number) {
    this.set({ bias, pick: PICK.runNarrowest, ran: true })
  }

  /** Assemble another 1000 (a new draw). */
  rerun() {
    this.set({ seed: this.state.ran ? this.state.seed + 1 : this.state.seed, ran: true })
  }

  pickUnit(i: number) {
    this.set({ pick: i, picked: true, ran: true })
  }

  setTol(id: keyof Tol, v: number) {
    this.stop("tol")
    const s = this.state
    const tried = id !== "rib" && !s.triedTol.includes(id) ? [...s.triedTol, id] : s.triedTol
    this.set({ tol: { ...s.tol, [id]: v }, triedTol: tried })
  }

  resetTol() {
    this.stop("tol")
    this.set({ tol: { ...DEFAULT_TOL } })
  }

  setMode(mode: Mode) {
    this.set({ mode })
  }

  setDesignStep(designStep: number) {
    this.stop("step")
    this.set({ designStep })
  }

  setShadow(shadow: boolean) {
    this.set({ shadow })
  }

  // ------------------------------------------------------------ reading

  /** The index of the unit on show in the run, or null for a worst case. */
  unitIndex(s = this.state): number | null {
    if (s.pick === PICK.runNarrowest) return simulate(s.seed, s).narrowest
    if (s.pick === PICK.runProudest) return simulate(s.seed, s).proudest
    return s.pick >= 0 ? s.pick : null
  }

  /** The deviations of the unit on show. */
  dev(s = this.state): Dev {
    if (s.pick === PICK.widest) return worstDev(s, 1)
    if (s.pick === PICK.narrowest) return worstDev(s, -1)
    return devOf(s.seed, this.unitIndex(s) ?? 0, s)
  }

  /**
   * The close-up. A narrow view (a phone) backs off a little and looks higher, so the seam lands in
   * the lower half, below the overlay's chips and histogram, with room for its labels.
   */
  private closeView() {
    const narrow = this.v.size.w < 700
    const target = narrow ? CLOSE.target.clone().add(V(6, 0, 13)) : CLOSE.target.clone()
    return { pos: target.clone().addScaledVector(CLOSE.dir, CLOSE.dist * (narrow ? 1.25 : 1)), target }
  }

  private closeUp(ms: number) {
    const { pos, target } = this.closeView()
    this.v.flyTo(pos, target, ms)
  }

  private stop(tg: Tag) {
    this.tokens[tg]++
    this.v.tweens.cancel(tg)
  }

  /**
   * A played motion of one quantity, in BEATS steps rather than every frame (each step rebuilds the
   * parts and re-runs the 1000 units). It stops writing once the step changes or the learner takes
   * the same quantity over.
   */
  private run(tg: Tag, ms: number, fn: (k: number) => void) {
    this.stop(tg)
    const g = this.gen
    const token = this.tokens[tg]
    const live = () => g === this.gen && token === this.tokens[tg]
    let last = 0
    this.v.tweens
      .run(
        ms,
        (k) => {
          const q = Math.round(k * BEATS)
          if (!live() || q === last) return
          last = q
          fn(q / BEATS)
        },
        { tag: tg },
      )
      .then(() => {
        if (live() && last !== BEATS) fn(1)
      })
  }

  // ------------------------------------------------------------ build

  protected render() {
    const s = this.state
    const v = this.v
    const kit = v.kit
    const tk = v.tokens
    this.matA.color.copy(tk.model).lerp(tk.highlight, 0.16)
    ;(this.matA.userData.uCut as { value: THREE.Color }).value.copy(tk.model).lerp(tk.highlight, 0.5)
    this.matB.color.copy(tk.model)
    ;(this.matB.userData.uCut as { value: THREE.Color }).value.copy(tk.cut)
    this.matBad.color.copy(tk.bad)
    ;(this.matBad.userData.uCut as { value: THREE.Color }).value.copy(tk.bad)
    this.clear(this.parts)
    this.clear(this.marks)

    const d = this.dev()
    const seam = seamOf(d, s)
    const flush = flushOf(d, s)
    const shiftX = MAG * seam.shift
    const ch = s.shadow ? MAG * CHAMFER : 0
    const clash = seam.gap < 0
    // The opening follows the nominal gap on the drawing.
    const openX = A.x + MAG * s.nominal
    const openY = A.y + MAG * s.nominal

    // ---- base B
    const addB = (g: THREE.BufferGeometry) => {
      const m = face(g, kit, { feature: "base", edges: 25 })
      m.material = this.matB
      this.parts.add(m)
    }
    addB(box(-B.x, -B.y, 0, B.x, B.y, B.floor))
    addB(box(B.x - B.wall, -B.y, B.floor - 0.3, B.x, B.y, B.h - B.rim + 0.3))
    addB(box(-B.x, -B.y, B.floor - 0.3, -B.x + B.wall, B.y, B.h - B.rim + 0.3))
    addB(box(-B.x + B.wall, -B.y, B.floor - 0.3, B.x - B.wall, -B.y + B.wall, B.h - B.rim + 0.3))
    addB(box(-B.x + B.wall, B.y - B.wall, B.floor - 0.3, B.x - B.wall, B.y, B.h - B.rim + 0.3))
    const rimShape = new THREE.Shape([V(-B.x, -B.y, 0), V(B.x, -B.y, 0), V(B.x, B.y, 0), V(-B.x, B.y, 0)].map((p) => new THREE.Vector2(p.x, p.y)))
    rimShape.holes.push(new THREE.Path([new THREE.Vector2(-openX, -openY), new THREE.Vector2(-openX, openY), new THREE.Vector2(openX, openY), new THREE.Vector2(openX, -openY)]))
    addB(slab(rimShape, B.h - B.rim, B.h, ch))
    // The designed step lowers the bosses, so the whole cover sits that much lower.
    const bossX = BOSS.x + MAG * d.bossX
    const leftX = -BOSS.x + shiftX
    const bossTop = BOSS.top + MAG * (d.bossZ - s.designStep)
    addB(tube(bossX, 0, BOSS.pilot, BOSS.ro, B.floor - 0.3, bossTop))
    addB(tube(leftX, 0, BOSS.pilot, BOSS.ro, B.floor - 0.3, BOSS.top - MAG * s.designStep))

    // ---- cover A, built at its own origin, then placed
    const a = new THREE.Group()
    const half = A.x + MAG * seam.grow
    const holeR = SCREW.r + MAG * CLEAR[s.mode]
    const holeX = BOSS.x + MAG * d.hole
    const plate = new THREE.Shape([new THREE.Vector2(-half, -A.y), new THREE.Vector2(half, -A.y), new THREE.Vector2(half, A.y), new THREE.Vector2(-half, A.y)])
    for (const x of [holeX, -BOSS.x]) plate.holes.push(new THREE.Path().absarc(x, 0, holeR, 0, Math.PI * 2, true))
    const thick = A.t + MAG * d.sizeZ
    const addA = (g: THREE.BufferGeometry) => {
      const m = face(g, kit, { feature: "cover", edges: 25 })
      m.material = clash ? this.matBad : this.matA
      a.add(m)
    }
    addA(slab(plate, A.top - A.t, A.top - A.t + thick, ch))
    for (const x of [holeX, -BOSS.x]) addA(tube(x, 0, holeR, BOSS.ro, BOSS.top, A.top - A.t + 0.01))
    if (s.mode === "datum") {
      // One locating rib under the right edge, designed with the rib's clearance to the opening wall: it floats within it.
      const out = openX - MAG * s.tol.rib
      addA(box(out - RIB.w, -A.y + 4, RIB.z0, out, A.y - 4, A.top - A.t + 0.01))
    }
    // The cover sits on the boss: its height follows the boss top; its top follows its thickness; minus the designed step.
    a.position.set(shiftX, 0, bossTop - BOSS.top)
    this.parts.add(a)

    // ---- screws: on the bosses, heads on the cover
    const coverTop = A.top - A.t + thick + bossTop - BOSS.top
    for (const x of [bossX, leftX]) {
      const shank = new THREE.CylinderGeometry(SCREW.r, SCREW.r, coverTop - 12, 24)
      shank.rotateX(Math.PI / 2)
      shank.translate(x, 0, 12 + (coverTop - 12) / 2)
      const hr = Math.max(SCREW.head, holeR + 0.8)
      const head = new THREE.CylinderGeometry(hr * 0.85, hr, SCREW.headH, 32)
      head.rotateX(Math.PI / 2)
      head.translate(x, 0, coverTop + SCREW.headH / 2)
      this.parts.add(face(shank, kit, { role: "metal", edges: false }), face(head, kit, { role: "metal", edges: 40 }))
    }

    // ---- what we read at the seam
    const edgeX = half + shiftX
    const zTop = Math.max(coverTop, B.h)
    const fail = "border-destructive text-destructive font-sans"
    // A phone: the overlay covers the view's top, and a label to the right runs off its edge. The flush
    // reading and the verdict stack under the seam instead.
    const narrow = v.size.w < 700
    const warn = "border-warning text-warning font-sans"
    const lo = (GAP0 - TARGET).toFixed(2)
    const hi = (GAP0 + TARGET).toFixed(2)
    if (!s.overview) {
      const dim = linearDim(kit, V(edgeX, -0.02, zTop), V(openX, -0.02, zTop), V(0, 0, 1), 1.4, t(`缝隙 ${seam.gap.toFixed(2)}`, `Gap ${seam.gap.toFixed(2)}`))
      this.marks.add(dim)
      // A step designed the wrong way (the cover above the base): every unit stands proud.
      const reversed = s.designStep < -0.005
      const fl =
        Math.abs(flush) < 0.005
          ? t("段差 0.00 · 齐平", "Flush 0.00 · level")
          : flush > 0
            ? reversed
              ? t(`段差 ${mm2(flush)} · 台阶反了，每台都凸出`, `Flush ${mm2(flush)} · step reversed, every cover proud`)
              : t(`段差 ${mm2(flush)} · 面盖凸出`, `Flush ${mm2(flush)} · cover proud`)
            : t(`段差 ${mm2(flush)} · 面盖低`, `Flush ${mm2(flush)} · cover low`)
      const fe = label(fl, narrow ? V(edgeX - 3, -0.02, A.top - 10.5) : V(openX + 0.9, -0.02, B.h + 0.15), flush > 0.005 ? (reversed ? fail : warn) : "font-sans")
      if (!narrow) fe.center.set(0, 0.5)
      this.marks.add(fe)
      // On a phone the seam is small next to the labels: only the readings and the failure stay.
      const minor = "max-lg:hidden"
      this.marks.add(tag(t("面盖 A", "Cover A"), V(48.2, -0.02, A.top + 2.6), minor), tag(t("底壳 B", "Base B"), V(55, -0.02, B.h - 3.6), minor))
      const fix = label(s.mode === "datum" ? t("孔放大：螺丝不再定位", "Oversized hole: the screw no longer locates") : t("螺丝与孔的间隙", "Screw-to-hole clearance"), V(bossX - holeR - 0.6, -0.02, A.top - A.t + 1.2), `font-sans ${minor}`)
      fix.center.set(1, 0.5)
      this.marks.add(fix)
      if (s.mode === "datum") {
        const r = label(t("定位筋靠着开口内壁", "Locating rib on the opening wall"), V(edgeX - 0.6, -0.02, RIB.z0 - 0.8), `border-primary text-primary font-sans ${minor}`)
        r.center.set(1, 0.5)
        this.marks.add(r)
      }
      // The verdict: above the seam, reading rightwards (the histogram card is on the left); on a phone, under it.
      const verdict = (text: string, cls: string) => {
        const l = label(text, V(narrow ? edgeX - 3 : edgeX - 5, -0.02, narrow ? A.top - 6 : A.top + 4.6), cls)
        if (!narrow) l.center.set(0, 0.5)
        this.marks.add(l)
      }
      if (clash) verdict(t("干涉：面盖顶到底壳，装不进去", "Interference: the cover hits the base and won't go in"), fail)
      else if (seam.gap < GAP0 - TARGET - 1e-9) verdict(t(`缝隙太窄：低于目标 ${lo}`, `Gap too narrow: under the ${lo} target`), warn)
      else if (seam.gap > GAP0 + TARGET + 1e-9) verdict(t(`缝隙太宽：超出目标 ${hi}`, `Gap too wide: over the ${hi} target`), warn)
    } else {
      const off = offTarget(seam.gap) || offTarget(seam.left)
      this.marks.add(
        label(t(`右缝 ${seam.gap.toFixed(2)}`, `Right gap ${seam.gap.toFixed(2)}`), V(openX, 0, B.h + 6), offTarget(seam.gap) ? warn : "font-sans"),
        label(t(`左缝 ${seam.left.toFixed(2)}`, `Left gap ${seam.left.toFixed(2)}`), V(-openX, 0, B.h + 6), offTarget(seam.left) ? warn : "font-sans"),
      )
      if (off) this.marks.add(label(t("一边宽一边窄：面盖整体偏了，看着装歪了", "Wide on one side, narrow on the other: the cover has shifted and looks crooked"), V(0, 0, B.h + 16), warn))
    }
    v.invalidate()
  }

  dispose() {
    this.v.kit.setSection(null)
    super.dispose()
    this.matA.dispose()
    this.matB.dispose()
    this.matBad.dispose()
  }
}

/** How many times a played motion rebuilds on its way (the first beat lands a sixth of the way in). */
const BEATS = 6

const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const round2 = (v: number) => Math.round(v * 100) / 100

// ------------------------------------------------------------ geometry helpers

function box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0)
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  return g
}

/** A flat shape (with holes) from z0 to z1; `ch` chamfers its top and bottom edges. */
function slab(shape: THREE.Shape, z0: number, z1: number, ch: number) {
  const c = Math.min(ch, (z1 - z0) / 2 - 0.05)
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: z1 - z0 - 2 * Math.max(0, c),
    bevelEnabled: c > 0,
    bevelThickness: c,
    bevelSize: c,
    bevelOffset: -c,
    bevelSegments: 1,
    curveSegments: 24,
  })
  g.translate(0, 0, z0 + Math.max(0, c))
  return g
}

/** A tube (boss) around (x, y) from z0 to z1. */
function tube(x: number, y: number, ri: number, ro: number, z0: number, z1: number) {
  const g = lathe(
    [
      [ri, z0],
      [ro, z0],
      [ro, z1],
      [ri, z1],
      [ri, z0],
    ],
    Math.PI * 2,
    40,
  )
  g.translate(x, y, 0)
  return g
}

/** A part material that, like the kit's, paints the inside of a cut solid flat: here in its own colour, so A and B read apart in section. */
function cutMaterial(clipping: THREE.Plane[]) {
  const uCut = { value: new THREE.Color() }
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, side: THREE.DoubleSide, clippingPlanes: clipping, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  m.userData.uCut = uCut
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCutColor = uCut
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uCutColor;")
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\nif (!gl_FrontFacing) gl_FragColor = vec4(uCutColor, 1.0);")
  }
  m.customProgramCacheKey = () => "gap-flush-cut"
  return m
}
