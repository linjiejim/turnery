import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { edges, face, label, line, linearDim } from "@/three/build"
import { roundedRect } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"

/**
 * 6.5.5 「电子件布局与开孔公差」: a small device (80 × 44 mm tub, clear lid)
 * with a PCB on four bosses, a pouch cell underneath, a radio module whose
 * PCB antenna sits at the −X end, a button, an LED under a light pipe, and a
 * USB-C receptacle at the +X end facing an opening in the wall.
 *
 * USB-C numbers: USB-IF "USB Type-C Connectors and Cable Assemblies
 * Compliance Document" Rev 1.2, Appendix B: plug overmold ≤ 12.35 × 6.5 mm,
 * plug (shell) 8.25 ± 0.03 × 2.40 ± 0.03 mm, plug length 6.65 ± 0.10 mm.
 * Antenna: Espressif hardware design guidelines, ≥ 15 mm clearance from
 * metal around a module's PCB antenna. Pouch swell: about 8–10 % of the
 * thickness over some 500 cycles is the commonly quoted figure.
 * The tolerance contributions are illustrative defaults.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, so the lesson can jump back as well as on; the demo moves (`dropPcb`, `holeErrTo`, `battTo`,
 * `age`, `cellTo`, `openTo`, `marginTo`, `insert`) tween with the step's `gen`, and the learner's own
 * setters stop the demo's tween of the same quantity. Each step can be pushed until it breaks: holes off
 * their bosses, symmetric bosses (the board fits turned round), a cell or a screw in the antenna keep-out,
 * a bay with no room to swell, an opening cut for the receptacle instead of the overmold, a margin under
 * the tolerance stack.
 */

export const OVERMOLD = { w: 12.35, h: 6.5 }
export const PLUG = { w: 8.25, h: 2.4, len: 6.65 }
export const KEEP_OUT = 15
export const SWELL = 0.1

/** Tolerance contributions (± mm) to where the receptacle sits relative to the opening. */
export type TolKey = "pcbHole" | "placement" | "housing" | "boss"
export const TOL_DEFAULTS: Record<TolKey, number> = { pcbHole: 0.15, placement: 0.1, housing: 0.1, boss: 0.15 }
/** Which contributions act sideways (y) and which up–down (z). */
export const TOL_AXES: Record<TolKey, { y: boolean; z: boolean }> = {
  pcbHole: { y: true, z: false },
  placement: { y: true, z: true },
  housing: { y: true, z: true },
  boss: { y: false, z: true },
}
const TOL_KEYS = Object.keys(TOL_DEFAULTS) as TolKey[]
export type Stack = { y: number; z: number }
export function worstCase(tol: Record<TolKey, number>): Stack {
  return {
    y: TOL_KEYS.reduce((a, k) => a + (TOL_AXES[k].y ? tol[k] : 0), 0),
    z: TOL_KEYS.reduce((a, k) => a + (TOL_AXES[k].z ? tol[k] : 0), 0),
  }
}
export function rss(tol: Record<TolKey, number>): Stack {
  return {
    y: Math.sqrt(TOL_KEYS.reduce((a, k) => a + (TOL_AXES[k].y ? tol[k] ** 2 : 0), 0)),
    z: Math.sqrt(TOL_KEYS.reduce((a, k) => a + (TOL_AXES[k].z ? tol[k] ** 2 : 0), 0)),
  }
}
/** Does the overmold, displaced by (dy, dz), pass through the opening? */
export const fits = (ow: number, oh: number, dy: number, dz: number) => OVERMOLD.w / 2 + Math.abs(dy) <= ow / 2 + 1e-9 && OVERMOLD.h / 2 + Math.abs(dz) <= oh / 2 + 1e-9
/** Does the metal shell alone get through? (An opening cut smaller than that takes no plug at all.) */
export const shellFits = (o: { w: number; h: number }, off: Stack) => PLUG.w / 2 + Math.abs(off.y) <= o.w / 2 + 1e-9 && PLUG.h / 2 + Math.abs(off.z) <= o.h / 2 + 1e-9

const round2 = (v: number) => Math.round(v * 100) / 100
/** The opening for a clearance of `m` per side all round the overmold. */
export const openFor = (m: number) => ({ w: round2(OVERMOLD.w + 2 * m), h: round2(OVERMOLD.h + 2 * m) })
/** The smaller of the two clearances per side. */
export const marginOf = (o: { w: number; h: number }) => round2(Math.min((o.w - OVERMOLD.w) / 2, (o.h - OVERMOLD.h) / 2))
/** A stack rounded up to the hundredth, the clearance it asks for. */
export const need = (st: Stack) => Math.ceil(Math.max(st.y, st.z) * 100 - 1e-6) / 100

/**
 * A batch of units: each contribution normal with ±tol as 3σ (the usual assumption behind a
 * root-sum-square stack), the same draws every time so the count doesn't flicker as a slider moves.
 */
export const BATCH = 1000
const DRAWS: number[][] = (() => {
  let a = 20261201
  const rand = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let x = a
    x = Math.imul(x ^ (x >>> 15), x | 1)
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  const normal = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand())
  return Array.from({ length: BATCH }, () => Array.from({ length: 2 * TOL_KEYS.length }, normal))
})()
/** How many of the batch won't take the plug through this opening. */
export function batchFails(open: { w: number; h: number }, tol: Record<TolKey, number>) {
  let n = 0
  for (const d of DRAWS) {
    let dy = 0
    let dz = 0
    TOL_KEYS.forEach((k, i) => {
      if (TOL_AXES[k].y) dy += (d[2 * i] * tol[k]) / 3
      if (TOL_AXES[k].z) dz += (d[2 * i + 1] * tol[k]) / 3
    })
    if (!fits(open.w, open.h, dy, dz)) n++
  }
  return n
}

// ------------------------------------------------------------------ layout (mm)

const OUT = { x: 40, y: 22 }
const WALL = 1.6
const IN = { x: OUT.x - WALL, y: OUT.y - WALL }
const TUB_H = 16
const FLOOR = 1.6
export const PCB = { x0: -37, x1: 37, y: 19, z: 8, t: 1 }
/** The bosses as laid out: the pairs sit at different distances from the middle, so the board only fits one way round. */
const BOSSES: [number, number][] = [
  [-12, -16],
  [-12, 16],
  [32, -16],
  [32, 16],
]
/** Symmetric bosses: the same pattern turned 180° lands on itself, and so does the board. */
const BOSSES_SYM: [number, number][] = [
  [-22, -16],
  [-22, 16],
  [22, -16],
  [22, 16],
]
/** Bosses for screws at the antenna end (the wrong way to hold it up). */
const ANT_BOSSES: [number, number][] = [
  [-33, -14],
  [-33, 14],
]
/** How far a board hole lets the board shift on its screw (± mm, illustrative: the 「板子定位」 term of the stack). */
export const HOLE_PLAY = TOL_DEFAULTS.pcbHole
/** The holes and bosses still meet: the board shifts half the error, within the play at both ends. */
export const holeOk = (s: Pick<ElecState, "holeErr">) => s.holeErr <= 2 * HOLE_PLAY + 1e-9
/** The antenna end of the module; the keep-out reaches 15 mm from it. */
const ANT = { x0: -37, x1: -31, y: 9 }
export const KEEP_X = ANT.x1 + KEEP_OUT
export const BATT = { lx: 32, ly: 24 }
export const BAY = PCB.z - FLOOR
/** The thickest new cell (to 0.1 mm) that still fits once swollen. */
export const MAX_CELL = Math.floor((BAY / (1 + SWELL)) * 10 + 1e-9) / 10
const REC = { w: 8.94, h: 3.26, len: 7.35, front: 37.9 }
const REC_Z = PCB.z + PCB.t + REC.h / 2
/** Fully plugged in, the overmold's face stops about this far in front of the receptacle (illustrative). */
const SEAT = 0.3
const PLUG_HOME = REC.front + SEAT
const PLUG_OUT = 54
const START = { x: 14, y: -30, z: 30 }
/** How much larger the lift of a board pushed up by a swollen cell is drawn. */
const LIFT_EXAG = 10
const BATT_X0 = -15
const BATT_X = 8

export type ElecState = {
  step: number
  pcb: { x: number; y: number; z: number }
  placed: boolean
  /** How far the board's hole spacing is off the bosses' (mm), at the +X pair. */
  holeErr: number
  /** Symmetric bosses: the board then fits turned round as well, and is drawn that way. */
  symBoss: boolean
  batt: { x: number; y: number }
  /** What holds up the antenna end: a plastic rib, or bosses with metal screws. */
  antSupport: "rib" | "screw"
  /** Nominal cell thickness, and how much of the 10 % swell has happened (0 … 1). */
  cellT: number
  aged: number
  open: { w: number; h: number }
  tol: Record<TolKey, number>
  /** Overmold face position along x (where the plug is), and the receptacle offset of this unit. */
  plugX: number
  off: { y: number; z: number }
  tried: "none" | "fit" | "stuck"
  /** Random units tried by hand, and how many of them wouldn't seat. */
  samples: number
  fails: number
  // What the learner did themselves (kept across steps): the optional 「试一试」.
  placedByHand: boolean
  battMoved: boolean
  /** The new cell thickness the learner last picked. */
  pickedCell: number | null
  fitNominal: boolean
  worstOk: boolean
}

export const battDist = (b: { x: number }) => b.x - BATT.lx / 2 - ANT.x1
export const battOk = (b: { x: number }) => battDist(b) >= KEEP_OUT - 1e-9
/** Nothing metal in the keep-out: the cell is clear and a plastic rib, not a screw, holds that end. */
export const antOk = (s: Pick<ElecState, "batt" | "antSupport">) => battOk(s.batt) && s.antSupport === "rib"
export const swollen = (s: Pick<ElecState, "cellT" | "aged">) => s.cellT * (1 + SWELL * s.aged)

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** A shape drawn in (y, z) and extruded along its own z: turn it so the extrusion runs along +X. */
function alongX(g: THREE.BufferGeometry) {
  for (const name of ["position", "normal"]) {
    const a = g.getAttribute(name)
    if (!a) continue
    for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getZ(i), a.getX(i), a.getY(i))
  }
  return g
}

function box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0)
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  return g
}

function cyl(r: number, h: number, x: number, y: number, z: number, seg = 20) {
  const g = new THREE.CylinderGeometry(r, r, h, seg)
  g.rotateX(Math.PI / 2)
  g.translate(x, y, z)
  return g
}

const initial = (): ElecState => ({
  step: 0,
  pcb: { ...START },
  placed: false,
  holeErr: 0,
  symBoss: false,
  batt: { x: BATT_X0, y: 0 },
  antSupport: "rib",
  cellT: 5,
  aged: 0,
  open: { w: 9, h: 3.2 },
  tol: { ...TOL_DEFAULTS },
  plugX: PLUG_OUT,
  off: { y: 0, z: 0 },
  tried: "none",
  samples: 0,
  fails: 0,
  placedByHand: false,
  battMoved: false,
  pickedCell: null,
  fitNominal: false,
  worstOk: false,
})

const TAGS = ["drop", "hole", "batt", "age", "cell", "open", "plug"] as const
type Tag = (typeof TAGS)[number]

export class ElectronicsLayoutScene extends LessonScene<ElecState> {
  private tub = new THREE.Group()
  private board = new THREE.Group()
  private screws = new THREE.Group()
  private cell = new THREE.Group()
  private plug = new THREE.Group()
  private notes = new THREE.Group()
  private dropping = false
  private pcbHandle: CSS2DObject
  private battHandle: CSS2DObject
  private pcbMat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 })
  private pcbClear = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, transparent: true, opacity: 0.35, depthWrite: false })
  private cellMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.55 })
  private zoneMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide })
  private rubberMat = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0 })
  private faceMat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 })
  private badMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.4 })
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0
  /** Bumped whenever a quantity's motion starts or is cut short: only the latest one lands. */
  private tokens: Record<Tag, number> = { drop: 0, hole: 0, batt: 0, age: 0, cell: 0, open: 0, plug: 0 }

  constructor(v: Viewer, emit: (s: ElecState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    for (const m of [this.pcbMat, this.pcbClear, this.cellMat, this.zoneMat, this.rubberMat, this.faceMat, this.badMat]) this.own(() => m.dispose())
    this.pcbHandle = this.makeHandle(t("拖动电路板，让孔对准螺柱", "Drag the board until its holes line up with the bosses"), (p) => this.dragPcb(p), () => this.state.pcb.z)
    this.battHandle = this.makeHandle(t("拖动电池", "Drag the battery"), (p) => this.dragBatt(p), () => FLOOR + this.state.cellT)
    this.root.add(this.tub, this.board, this.screws, this.cell, this.plug, this.notes, this.pcbHandle, this.battHandle)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.stop(tg)
    this.dropping = false
    const s = this.state
    const next: ElecState = {
      ...initial(),
      step,
      placedByHand: s.placedByHand,
      battMoved: s.battMoved,
      pickedCell: s.pickedCell,
      fitNominal: s.fitNominal,
      worstOk: s.worstOk,
    }
    if (step >= 1) Object.assign(next, { pcb: { x: 0, y: 0, z: PCB.z }, placed: true })
    if (step >= 2) next.batt = { x: BATT_X, y: 0 }
    if (step === 2) next.cellT = 5.9
    if (step >= 3) next.cellT = MAX_CELL
    // Step 4 starts from an opening that takes the overmold with a little to spare; step 5 from the worst-case one.
    if (step === 4) next.open = openFor(0.15)
    if (step === 5) next.open = openFor(need(worstCase(next.tol)))
    this.state = next
    this.set({})

    const v = this.v
    // The housing is wider than tall: a narrower view (beside the panel, or a phone) backs off so it stays in.
    const aspect = v.size.w / Math.max(1, v.size.h)
    const back = (wide: number) => Math.min(1.8, Math.max(1, wide / aspect))
    const fly = (pos: THREE.Vector3, target: THREE.Vector3, k: number) => v.flyTo(pos.sub(target).multiplyScalar(k).add(target), target, 900)
    if (step === 0) fly(V(70, -150, 120), V(-6, -6, 10), back(1.3))
    else if (step === 1) v.setView("top", { target: V(-6, -2, 0), distance: 180 * back(1.12) })
    else if (step === 2) v.setView("front", { target: V(-4, 0, 10), distance: 185 * back(1.12) })
    else fly(V(104, -92, 46), V(42, -4, 9), back(1))
  }

  // ------------------------------------------------------------ played (the demo: records nothing)

  /** The board flies onto its bosses. */
  dropPcb(byHand = false) {
    if (this.state.placed || this.dropping) return
    this.dropping = true
    const from = { ...this.state.pcb }
    this.run(
      "drop",
      900,
      (k) => this.set({ pcb: { x: from.x * (1 - k), y: from.y * (1 - k), z: lerp(from.z, PCB.z, k) } }),
      () => {
        this.dropping = false
        this.set({ placed: true, pcb: { x: 0, y: 0, z: PCB.z }, placedByHand: this.state.placedByHand || byHand })
      },
    )
  }

  /** The board's hole spacing drifts off the bosses' (and back). */
  holeErrTo(e: number, ms = 600) {
    const from = this.state.holeErr
    this.run("hole", ms, (k) => this.set({ holeErr: round2(lerp(from, e, k)) }), () => this.set({ holeErr: e }))
  }

  /** The battery slides along the tub to `x`. */
  battTo(x: number, ms = 1000) {
    const from = this.state.batt.x
    const y = this.state.batt.y
    this.run("batt", ms, (k) => this.set({ batt: { x: round2(lerp(from, x, k)), y } }), () => this.set({ batt: { x, y } }))
  }

  /** Two years on: the pouch swells by 10 % (to = 1), or back to new (to = 0). */
  age(to = 1, ms = 1100) {
    const from = this.state.aged
    this.run("age", ms, (k) => this.set({ aged: lerp(from, to, k) }), () => this.set({ aged: to }))
  }

  /** A thinner (or thicker) cell. */
  cellTo(cellT: number, ms = 700) {
    const from = this.state.cellT
    this.run("cell", ms, (k) => this.set({ cellT: Math.round(lerp(from, cellT, k) * 100) / 100 }), () => this.set({ cellT }))
  }

  /** The opening opens up to `o`; `then` runs once it's there. */
  openTo(o: { w: number; h: number }, then?: () => void, ms = 700) {
    const from = { ...this.state.open }
    this.run("open", ms, (k) => this.set({ open: { w: round2(lerp(from.w, o.w, k)), h: round2(lerp(from.h, o.h, k)) } }), () => {
      this.set({ open: o })
      then?.()
    })
  }

  /** The clearance per side all round the overmold turns to `m`; `then` runs once it's there. */
  marginTo(m: number, then?: () => void, ms = 700) {
    this.openTo(openFor(m), then, ms)
  }

  /** Plug in a unit whose receptacle sits `off` from the opening's centre: it slides in until it seats or catches. */
  insert(off: Stack = { y: 0, z: 0 }, byHand = false) {
    const s = this.state
    // A plug caught on the wall carries on from there; otherwise it comes from outside.
    const from = s.tried === "stuck" ? s.plugX : PLUG_OUT
    const r = this.rest(off)
    this.set({ off, plugX: from, tried: "none" })
    this.run("plug", r.tried === "fit" ? 1100 : 800, (k) => this.set({ plugX: lerp(from, r.plugX, k) }), () => {
      this.set({ ...r, ...(byHand ? this.learned(off, r.tried === "fit") : {}) })
    })
  }

  /** The worst corner of the stack. */
  insertWorst(byHand = false) {
    this.insert(worstCase(this.state.tol), byHand)
  }

  // ------------------------------------------------------------ actions (the learner's)

  /** Take the board off again, to fit it by hand. */
  liftBoard() {
    this.stop("drop")
    this.dropping = false
    this.set({ pcb: { ...START }, placed: false, symBoss: false })
  }

  private dragPcb(p: THREE.Vector3) {
    if (this.state.placed || this.dropping) return
    const x = Math.round(p.x * 2) / 2
    const y = Math.round(p.y * 2) / 2
    // Close enough: it drops onto the bosses.
    if (Math.abs(x) < 2 && Math.abs(y) < 2) this.dropPcb(true)
    else this.set({ pcb: { x, y, z: this.state.pcb.z } })
  }

  /** The board straight onto its bosses (a parameter turned while it's still in the air). */
  private seatBoard() {
    if (this.state.placed) return
    this.stop("drop")
    this.dropping = false
    this.set({ pcb: { x: 0, y: 0, z: PCB.z }, placed: true })
  }

  setHoleErr(holeErr: number) {
    this.stop("hole")
    this.seatBoard()
    this.set({ holeErr })
  }

  setSymBoss(symBoss: boolean) {
    this.seatBoard()
    this.set({ symBoss })
  }

  private dragBatt(p: THREE.Vector3) {
    this.stop("batt")
    const x = Math.max(-IN.x + BATT.lx / 2 + 0.5, Math.min(IN.x - BATT.lx / 2 - 0.5, Math.round(p.x * 2) / 2))
    const y = Math.max(-IN.y + BATT.ly / 2 + 0.5, Math.min(IN.y - BATT.ly / 2 - 0.5, Math.round(p.y * 2) / 2))
    this.set({ batt: { x, y }, battMoved: true })
  }

  /** The cell's distance from the antenna end, along the tub. */
  setBattDist(d: number) {
    this.stop("batt")
    this.set({ batt: { x: d - battDist({ x: 0 }), y: this.state.batt.y }, battMoved: true })
  }

  setAntSupport(antSupport: ElecState["antSupport"]) {
    this.set({ antSupport })
  }

  setCellT(cellT: number) {
    this.stop("cell")
    this.set({ cellT, pickedCell: cellT })
  }

  setAged(aged: number) {
    this.stop("age")
    this.set({ aged })
  }

  /** The opening, turned by hand: the plug (the nominal one on step 4, the worst one after) shows at once whether it seats. */
  setOpen(patch: Partial<{ w: number; h: number }>) {
    this.stop("open")
    this.set({ open: { ...this.state.open, ...patch } })
    this.place(true)
  }

  setMargin(m: number) {
    this.setOpen(openFor(m))
  }

  setTol(key: TolKey, v: number) {
    this.set({ tol: { ...this.state.tol, [key]: v }, samples: 0, fails: 0 })
    this.place(true)
  }

  /** A random unit: each contribution normal with ±tol as 3σ. */
  insertSample() {
    const s = this.state
    const g = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())
    let dy = 0
    let dz = 0
    for (const k of TOL_KEYS) {
      if (TOL_AXES[k].y) dy += (g() * s.tol[k]) / 3
      if (TOL_AXES[k].z) dz += (g() * s.tol[k]) / 3
    }
    const ok = fits(s.open.w, s.open.h, dy, dz)
    this.set({ samples: s.samples + 1, fails: s.fails + (ok ? 0 : 1) })
    this.insert({ y: dy, z: dz }, true)
  }

  // ------------------------------------------------------------ plug

  /** Where the plug comes to rest for a unit `off` from centre: seated, or caught on the wall. */
  private rest(off: Stack): Pick<ElecState, "plugX" | "tried"> {
    const s = this.state
    if (fits(s.open.w, s.open.h, off.y, off.z)) return { plugX: PLUG_HOME, tried: "fit" }
    // Caught by the overmold at the outer face, or (an opening smaller than the shell) by the shell's tip.
    return { plugX: shellFits(s.open, off) ? OUT.x : OUT.x + PLUG.len, tried: "stuck" }
  }

  /** The plug at rest at once, for the unit this step is about (nominal on step 4, the worst one after). */
  private place(byHand: boolean) {
    this.stop("plug")
    const off = this.state.step >= 4 ? worstCase(this.state.tol) : { y: 0, z: 0 }
    const r = this.rest(off)
    this.set({ off, ...r, ...(byHand ? this.learned(off, r.tried === "fit") : {}) })
  }

  /** The 「试一试」 a seated plug completes. */
  private learned(off: Stack, ok: boolean): Partial<ElecState> {
    const s = this.state
    const wc = worstCase(s.tol)
    if (s.step === 3 && ok && off.y === 0 && off.z === 0) return { fitNominal: true }
    if (s.step === 4 && ok && off.y === wc.y && off.z === wc.z) return { worstOk: true }
    return {}
  }

  // ------------------------------------------------------------ tweens

  private stop(tg: Tag) {
    this.tokens[tg]++
    this.v.tweens.cancel(tg)
    if (tg === "drop") this.dropping = false
  }

  /** A tween of one quantity: it stops writing once the step changes or another motion of the same quantity starts. */
  private run(tg: Tag, ms: number, fn: (k: number) => void, done?: () => void) {
    this.stop(tg)
    if (tg === "drop") this.dropping = true
    const g = this.gen
    const token = this.tokens[tg]
    const live = () => g === this.gen && token === this.tokens[tg]
    this.v.tweens.run(ms, (k) => live() && fn(k), { tag: tg }).then(() => live() && done?.())
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const tk = this.v.tokens
    this.pcbMat.color.copy(tk.modelDark).lerp(tk.good, 0.3)
    this.pcbClear.color.copy(tk.modelDark).lerp(tk.good, 0.3)
    this.rubberMat.color.copy(tk.modelDark)
    this.badMat.color.copy(tk.bad)
    this.clear(this.tub)
    this.clear(this.board)
    this.clear(this.screws)
    this.clear(this.cell)
    this.clear(this.plug)
    this.clear(this.notes)

    // A swollen cell lifts the board by a tenth of a millimetre or so: drawn 10× larger.
    const lift = Math.max(0, swollen(s) - BAY) * LIFT_EXAG
    this.buildTub(s, lift)
    this.buildBoard(s, lift)
    this.buildScrews(s, lift)
    this.buildCell(s, lift)
    this.buildPlug(s)
    this.annotate(s, lift)

    this.pcbHandle.visible = s.step === 0 && !s.placed
    this.pcbHandle.position.set(s.pcb.x, s.pcb.y, s.pcb.z + PCB.t)
    this.battHandle.visible = s.step === 1
    this.battHandle.position.set(s.batt.x, s.batt.y, FLOOR + s.cellT)
    this.v.invalidate()
  }

  private bosses(s: ElecState) {
    return s.symBoss ? BOSSES_SYM : BOSSES
  }

  /** The board fits and is screwed down: on its bosses, holes over them, the right way round. */
  private fitted(s: ElecState) {
    return s.placed && holeOk(s) && !s.symBoss
  }

  private buildTub(s: ElecState, lift: number) {
    const kit = this.v.kit
    const add = (g: THREE.BufferGeometry) => this.tub.add(face(g, kit, { edges: 20 }))
    add(box(-OUT.x, OUT.x, -OUT.y, OUT.y, 0, FLOOR))
    add(box(-OUT.x, -IN.x, -OUT.y, OUT.y, FLOOR, TUB_H))
    add(box(-IN.x, IN.x, IN.y, OUT.y, FLOOR, TUB_H))
    // The front wall is left out of the side view, so the battery bay shows.
    if (s.step !== 2) add(box(-IN.x, IN.x, -OUT.y, -IN.y, FLOOR, TUB_H))
    // +X wall with the USB-C opening (centred on the nominal receptacle).
    const wall = new THREE.Shape([V(-OUT.y, 0, 0), V(OUT.y, 0, 0), V(OUT.y, TUB_H, 0), V(-OUT.y, TUB_H, 0)].map((p) => new THREE.Vector2(p.x, p.y)))
    const r = Math.min(s.open.h / 2 - 0.01, 1.6)
    wall.holes.push(roundedRect(new THREE.Path(), s.open.w, s.open.h, r, 0, REC_Z))
    const wg = alongX(new THREE.ExtrudeGeometry(wall, { depth: WALL, bevelEnabled: false, curveSegments: 10 }))
    wg.translate(IN.x, 0, 0)
    add(wg)
    const boss = (x: number, y: number) => {
      const g = new THREE.CylinderGeometry(2.6, 2.9, PCB.z - FLOOR, 24)
      g.rotateX(Math.PI / 2)
      g.translate(x, y, FLOOR + (PCB.z - FLOOR) / 2)
      this.tub.add(face(g, kit, { role: s.step === 0 && !s.placed ? "highlight" : "model", edges: 40 }))
    }
    for (const [x, y] of this.bosses(s)) boss(x, y)
    // The antenna end: held up by a plastic rib (no metal near the antenna), or (the wrong way) by screws.
    if (s.antSupport === "rib") add(box(-34, -32, -8, 8, FLOOR, PCB.z))
    else for (const [x, y] of ANT_BOSSES) boss(x, y)
    // Clear lid, only where it matters (closing over a fitted board, and lifted by a swollen cell).
    if ((s.step === 0 && this.fitted(s)) || s.step === 2) {
      const g = box(-OUT.x, OUT.x, -OUT.y, OUT.y, TUB_H + lift, TUB_H + 1.6 + lift)
      const m = new THREE.Mesh(g, kit.glass)
      m.add(edges(g, kit, 20))
      this.tub.add(m)
      // Button cap and light pipe through the lid.
      const cap = new THREE.CylinderGeometry(3.4, 3.4, TUB_H + 2.6 - (PCB.z + PCB.t + 3.5), 24)
      cap.rotateX(Math.PI / 2)
      cap.translate(4, 9, (PCB.z + PCB.t + 3.5 + TUB_H + 2.6) / 2 + lift)
      this.tub.add(face(cap, kit, { edges: 40 }))
      const pipe = new THREE.CylinderGeometry(1.5, 1.5, TUB_H + 1.6 - (PCB.z + PCB.t + 1), 16)
      pipe.rotateX(Math.PI / 2)
      pipe.translate(20, -12, (PCB.z + PCB.t + 1 + TUB_H + 1.6) / 2 + lift)
      const pm = new THREE.Mesh(pipe, kit.glass)
      pm.add(edges(pipe, kit, 40))
      this.tub.add(pm)
    }
  }

  /** The board in its own frame (centred on its origin), placed and turned by the group. */
  private buildBoard(s: ElecState, lift: number) {
    const kit = this.v.kit
    const oz = s.pcb.z + lift
    const top = oz + PCB.t
    const shape = roundedRect(new THREE.Shape(), PCB.x1 - PCB.x0, PCB.y * 2, 1.5, 0, 0)
    const holes = this.bosses(s)
    const right = Math.max(...holes.map(([x]) => x))
    for (const [bx, by] of holes) shape.holes.push(new THREE.Path().absarc(bx + (bx === right ? s.holeErr : 0), by, 1.2, 0, Math.PI * 2, true))
    if (s.antSupport === "screw") for (const [bx, by] of ANT_BOSSES) shape.holes.push(new THREE.Path().absarc(bx, by, 1.2, 0, Math.PI * 2, true))
    const g = new THREE.ExtrudeGeometry(shape, { depth: PCB.t, bevelEnabled: false, curveSegments: 12 })
    g.translate(0, 0, oz)
    const m = new THREE.Mesh(g, s.step === 1 ? this.pcbClear : this.pcbMat)
    m.add(edges(g, kit, 30))
    this.board.add(m)
    const metal = (geo: THREE.BufferGeometry) => this.board.add(face(geo, kit, { role: "metal", edges: 30 }))
    const dark = (geo: THREE.BufferGeometry) => {
      const mm = new THREE.Mesh(geo, this.rubberMat)
      mm.add(edges(geo, kit, 30))
      this.board.add(mm)
    }
    // Radio module: shield can, and the PCB antenna past it (a meander on the board).
    metal(box(-31, -19, -ANT.y, ANT.y, top, top + 2.4))
    const ant: THREE.Vector3[] = []
    for (let i = 0; i <= 8; i++) {
      const y = -ANT.y + 1 + (i * (2 * ANT.y - 2)) / 8
      const [a, b] = i % 2 ? [-36, -32] : [-32, -36]
      ant.push(V(a, y, top + 0.05), V(b, y, top + 0.05))
    }
    this.board.add(line(ant, kit.sketch))
    // USB-C receptacle at the +X edge, the button switch and the LED.
    metal(box(REC.front - REC.len, REC.front, -REC.w / 2, REC.w / 2, top, top + REC.h))
    dark(box(1, 7, 6, 12, top, top + 3.5))
    dark(box(19.2, 20.8, -12.8, -11.2, top, top + 0.8))
    this.board.position.set(s.pcb.x, s.pcb.y, 0)
    this.board.rotation.z = s.symBoss ? Math.PI : 0
  }

  /** Screws once the board is on: driven home where hole and boss meet, left standing where they don't. */
  private buildScrews(s: ElecState, lift: number) {
    if (!s.placed) return
    const kit = this.v.kit
    const top = s.pcb.z + lift + PCB.t
    const holes = this.bosses(s)
    // The board's +X pair carries the hole error; turned round, that pair sits at −X.
    const right = Math.max(...holes.map(([x]) => x))
    const offX = s.symBoss ? -right : right
    const at: [number, number, boolean][] = holes.map(([x, y]) => [x, y, !(x === offX && !holeOk(s))])
    if (s.antSupport === "screw") for (const [x, y] of ANT_BOSSES) at.push([x, y, true])
    for (const [x, y, home] of at) {
      if (home) {
        this.screws.add(face(cyl(2.1, 1.2, x, y, top + 0.6), kit, { role: "metal", edges: 30 }))
        continue
      }
      // Standing on the board, its tip on the edge of a hole that isn't over the boss.
      const z = top + 4
      for (const geo of [cyl(2.1, 1.2, x, y, z + 3.6), cyl(0.9, 6, x, y, z)]) {
        const mm = new THREE.Mesh(geo, this.badMat)
        mm.add(edges(geo, kit, 30))
        this.screws.add(mm)
      }
    }
  }

  private buildCell(s: ElecState, lift: number) {
    const kit = this.v.kit
    const tk = this.v.tokens
    const bad = (s.step === 1 && !battOk(s.batt)) || (s.step === 2 && swollen(s) > BAY + 1e-9)
    this.cellMat.color.copy(bad ? tk.bad : tk.metal)
    const th = Math.min(swollen(s), BAY) + lift
    // The pouch: a box whose top bulges as it swells.
    const g = new THREE.BoxGeometry(BATT.lx, BATT.ly, s.cellT, 16, 12, 1)
    const p = g.getAttribute("position")
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) > 0) {
        const bx = Math.cos((p.getX(i) / BATT.lx) * Math.PI)
        const by = Math.cos((p.getY(i) / BATT.ly) * Math.PI)
        p.setZ(i, s.cellT / 2 + (th - s.cellT) * (0.35 + 0.65 * bx * by))
      }
    }
    g.computeVertexNormals()
    g.translate(s.batt.x, s.batt.y, FLOOR + s.cellT / 2)
    const m = new THREE.Mesh(g, this.cellMat)
    m.add(edges(g, kit, 40))
    this.cell.add(m)
  }

  private buildPlug(s: ElecState) {
    if (s.step < 3) return
    const kit = this.v.kit
    const x = s.plugX
    const cy = s.off.y
    const cz = REC_Z + s.off.z
    // Overmold: a rounded block; the metal shell sticks out 6.65 mm in front of it.
    const om = roundedRect(new THREE.Shape(), OVERMOLD.w, OVERMOLD.h, 1.6, cy, cz)
    const og = alongX(new THREE.ExtrudeGeometry(om, { depth: 16, bevelEnabled: false, curveSegments: 10 }))
    og.translate(x, 0, 0)
    const tone = s.tried === "stuck" ? this.v.tokens.bad : s.tried === "fit" ? this.v.tokens.good : this.v.tokens.modelDark
    this.faceMat.color.copy(tone)
    const om3 = new THREE.Mesh(og, s.tried === "none" ? this.rubberMat : this.faceMat)
    om3.add(edges(og, kit, 30))
    this.plug.add(om3)
    const sh = roundedRect(new THREE.Shape(), PLUG.w, PLUG.h, PLUG.h / 2 - 0.01, cy, cz)
    const sg = alongX(new THREE.ExtrudeGeometry(sh, { depth: PLUG.len, bevelEnabled: false, curveSegments: 10 }))
    sg.translate(x - PLUG.len, 0, 0)
    this.plug.add(face(sg, kit, { role: "metal", edges: 40 }))
    const cable = new THREE.CylinderGeometry(2, 2, 10, 20)
    cable.rotateZ(Math.PI / 2)
    cable.translate(x + 16 + 5, cy, cz)
    const cm = new THREE.Mesh(cable, this.rubberMat)
    this.plug.add(cm)
  }

  private annotate(s: ElecState, lift: number) {
    const kit = this.v.kit
    const tk = this.v.tokens
    const n = this.notes
    const plain = "border-transparent bg-transparent font-sans text-muted-foreground"
    const bad = "border-destructive text-destructive font-sans"
    const good = "border-success text-success font-sans"
    if (s.step === 0) {
      if (!s.placed) n.add(label(t("对准四个螺柱", "Line up with the four bosses"), V(0, -OUT.y - 4, TUB_H), plain))
      else if (s.symBoss)
        n.add(label(t("转了 180° 也装得上：USB-C 跑到另一头", "Fits turned 180° too: the USB-C ends up at the other end"), V(-22, 0, TUB_H + 10), bad))
      else if (!holeOk(s))
        n.add(label(t("孔对不上螺柱：螺钉拧不进", "Holes off the bosses: the screws won't go in"), V(26, 0, TUB_H + 10), bad))
      else {
        n.add(label(t("按键帽对准开关", "Button cap over the switch"), V(4, 9, TUB_H + 6), plain))
        n.add(label(t("导光柱对准 LED", "Light pipe over the LED"), V(20, -12, TUB_H + 6), plain))
        n.add(label(t("USB-C 对准开孔", "USB-C at the opening"), V(OUT.x + 2, 0, REC_Z + 6), plain))
      }
    }
    if (s.step === 1) {
      // The antenna keep-out: no metal within 15 mm of the antenna.
      const ok = antOk(s)
      this.zoneMat.color.copy(ok ? tk.warn : tk.bad)
      const g = box(-IN.x, KEEP_X, -IN.y, IN.y, FLOOR, TUB_H)
      const m = new THREE.Mesh(g, this.zoneMat)
      m.add(edges(g, kit, 30))
      n.add(m)
      n.add(label(t("天线净空：15 mm 内不放金属", "Antenna keep-out: no metal within 15 mm"), V((-IN.x + KEEP_X) / 2, IN.y + 4, TUB_H), "font-sans"))
      n.add(label(battOk(s.batt) ? t("电池在净空区外", "Battery clear of the keep-out") : t("电池的铝塑膜挡住了天线", "The pouch's foil blocks the antenna"), V(s.batt.x, s.batt.y - BATT.ly / 2 - 4, TUB_H), battOk(s.batt) ? good : bad))
      n.add(
        s.antSupport === "rib"
          ? label(t("塑料筋托住这一端", "A plastic rib holds this end"), V(-33, -IN.y - 4, TUB_H), plain)
          : label(t("金属螺钉也在净空区里", "Metal screws in the keep-out too"), V(-33, -IN.y - 4, TUB_H), bad),
      )
    }
    if (s.step === 2) {
      const y = -IN.y
      n.add(linearDim(kit, V(s.batt.x + BATT.lx / 2, y, FLOOR), V(s.batt.x + BATT.lx / 2, y, PCB.z + lift), V(1, 0, 0), 8, t(`电池仓 ${BAY.toFixed(1)}`, `Bay ${BAY.toFixed(1)}`)))
      n.add(linearDim(kit, V(s.batt.x - BATT.lx / 2, y, FLOOR), V(s.batt.x - BATT.lx / 2, y, FLOOR + Math.min(swollen(s), BAY) + lift), V(-1, 0, 0), 8, t(`电池 ${swollen(s).toFixed(2)}`, `Cell ${swollen(s).toFixed(2)}`)))
      if (lift > 0.01) {
        n.add(label(t("鼓包顶起电路板，盖子被撑开", "The swollen cell lifts the board and pushes the lid open"), V(s.batt.x, y, TUB_H + 8), bad))
        n.add(label(t(`顶起量放大 ${LIFT_EXAG} 倍显示`, `Lift drawn ${LIFT_EXAG}× larger`), V(s.batt.x, y, TUB_H + 4), plain))
      } else if (s.aged > 0.99) n.add(label(t("鼓了 10% 也还放得下", "Still fits after swelling 10%"), V(s.batt.x, y, TUB_H + 6), good))
    }
    if (s.step >= 3) {
      n.add(label(t("开孔", "Opening"), V(OUT.x, -s.open.w / 2 - 4, REC_Z), plain))
      if (s.tried === "stuck") {
        const text = !shellFits(s.open, s.off)
          ? t("开孔比金属头还小，插头进不去", "The opening is smaller than the shell: the plug won't go in")
          : t("插头外壳顶在墙上，插不到底", "The overmold hits the wall: the plug can't seat")
        n.add(label(text, V(OUT.x + 8, 0, REC_Z - 10), bad))
      }
      // Under the plug: the opening's panel takes the top left of a small view.
      if (s.tried === "fit") n.add(label(t("插到底了", "Fully seated"), V(OUT.x + 8, 0, REC_Z - 10), good))
    }
  }

  private makeHandle(title: string, onMove: (p: THREE.Vector3) => void, height: () => number) {
    const el = document.createElement("div")
    el.className = "interactive size-4 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = title
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      const plane = new THREE.Plane(V(0, 0, 1), -height())
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (hit) onMove(hit)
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
    return new CSS2DObject(el)
  }
}
