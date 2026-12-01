import * as THREE from "three"
import { edges, face, label, line, tag } from "@/three/build"
import { draftedPrism } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"

/**
 * 4.4.1–4.4.3 「注塑：拔模与分型线」: a small moulded cover (an open box,
 * opening down, with a screw boss and a rib inside). Pull direction +Z: the
 * cavity forms the outside and lifts off upwards, the core forms the inside
 * and drops away downwards. A draft-analysis colouring is computed from the
 * real face normals of the rebuilt geometry, so whatever the slider does to
 * the walls is exactly what the colours report.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, so a learner can jump back as well as on; the demo methods (`openTo`, `draftTo`,
 * `textureTo`, `addSlide`, `bossTo`…) act a step out with tweens that stop writing once another step
 * has been entered (`gen`), and the learner's own setters cancel the demo of the same quantity. The
 * failures are drawn: draft the wrong way, a parting line placed too high, an untreated side window,
 * a boss too thick.
 */
export type DraftClass = "pos" | "neg" | "low" | "under"
type Half = "cavity" | "core" | "trapped"
/** Where the parting line runs round the outer wall: the rim's outer edge (right), half way up, or the top edge. */
export type Parting = "rim" | "mid" | "top"

export type DraftState = {
  step: number
  draft: number
  texture: boolean
  analysis: boolean
  showMould: boolean
  showParting: boolean
  parting: Parting
  window: boolean
  slider: boolean
  solidBoss: boolean
  /** Wall of the hollow boss, mm. */
  bossWall: number
  section: boolean
  /** 0 closed … 1 open. */
  open: number
  /** The mould was asked to open but can't: an undercut holds it. */
  stuck: boolean
  hasLow: boolean
  hasUnder: boolean
  // The learner's own tries (kept across steps; the demo doesn't count).
  opened: boolean
  sawInside: boolean
  triedReverse: boolean
  sawTextureLow: boolean
  triedParting: boolean
  openedSlider: boolean
  triedSolid: boolean
  triedHollow: boolean
}

/** Part dimensions, mm. 25 deep: the 「每 25 mm 深约 1°」 rule of thumb lands on the analysis threshold. */
export const PART = { w: 80, d: 56, h: 25, t: 2.5 }
export const BOSS = { x: -18, y: 0, zTip: 9, r: 3, hole: 1.5, solidR: 6.5 }
export const RIB = { h: 8.5, root: 1.5 }
const WIN = { y: 8, z0: 8, z1: 16 }
/** Analysis thresholds, degrees (rules of thumb, see the lesson). */
export const MIN_SMOOTH = 1
export const MIN_TEXTURE = 3
/** Boss and rib walls: at most 60% of the main wall (the top of the 40–60% rule of thumb). */
export const BOSS_WALL_MAX = Math.round(PART.t * 0.6 * 100) / 100
export const PARTING_Z: Record<Parting, number> = { rim: 0, mid: PART.h / 2, top: PART.h }
/** How far a held mould gets before it stops (a fraction of the full opening). */
const JAM = 0.04
const TAGS = ["mould", "draft"]

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Collects flat polygons with their draft class; normals are per face, so the colouring is exact. */
class Mesher {
  pos: number[] = []
  nor: number[] = []
  cls: DraftClass[] = []
  private thr: (textured: boolean) => number
  constructor(thr: (textured: boolean) => number) {
    this.thr = thr
  }

  poly(pts: THREE.Vector3[], hint: THREE.Vector3, half: Half, textured = false) {
    const n = new THREE.Vector3()
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      n.x += (a.y - b.y) * (a.z + b.z)
      n.y += (a.z - b.z) * (a.x + b.x)
      n.z += (a.x - b.x) * (a.y + b.y)
    }
    if (n.lengthSq() < 1e-12) return
    n.normalize()
    if (n.dot(hint) < 0) {
      pts = [...pts].reverse()
      n.negate()
    }
    const c = classify(n, half, this.thr(textured))
    for (let i = 1; i < pts.length - 1; i++) {
      for (const p of [pts[0], pts[i], pts[i + 1]]) {
        this.pos.push(p.x, p.y, p.z)
        this.nor.push(n.x, n.y, n.z)
        this.cls.push(c)
      }
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3))
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.nor, 3))
    return g
  }
}

/**
 * Draft of a face = angle between the face and the pull direction of the
 * mould half that releases it (90° − angle between normal and pull).
 * Cavity faces pull +Z; core faces −Z. Seen from the single +Z arrow of a
 * CAD draft analysis, cavity faces read as positive draft and core faces
 * as negative draft; both are fine. Only faces below the threshold, or
 * leaning against their own half, are problems.
 */
export function classify(n: THREE.Vector3, half: Half, thr: number): DraftClass {
  if (half === "trapped") return "under"
  const along = half === "cavity" ? n.z : -n.z
  const d = THREE.MathUtils.radToDeg(Math.asin(Math.max(-1, Math.min(1, along))))
  if (d >= thr - 1e-6) return half === "cavity" ? "pos" : "neg"
  if (d > -thr) return "low"
  return "under"
}

type PartOptions = Pick<DraftState, "draft" | "texture" | "window" | "solidBoss" | "parting" | "bossWall">

export function buildPart(o: PartOptions) {
  const { w, d, h, t } = PART
  const k = Math.tan(THREE.MathUtils.degToRad(o.draft))
  const m = new Mesher((textured) => (textured && o.texture ? MIN_TEXTURE : MIN_SMOOTH))
  const ceil = h - t
  const ox = (z: number) => w / 2 - z * k
  const oy = (z: number) => d / 2 - z * k
  const ix = (z: number) => w / 2 - t - z * k
  const iy = (z: number) => d / 2 - t - z * k

  // Top and ceiling.
  m.poly([V(-ox(h), -oy(h), h), V(ox(h), -oy(h), h), V(ox(h), oy(h), h), V(-ox(h), oy(h), h)], V(0, 0, 1), "cavity", true)
  m.poly([V(-ix(ceil), -iy(ceil), ceil), V(ix(ceil), -iy(ceil), ceil), V(ix(ceil), iy(ceil), ceil), V(-ix(ceil), iy(ceil), ceil)], V(0, 0, -1), "core")
  // Rim on the parting plane (z = 0): the shut-off between the halves.
  const O = [V(-w / 2, -d / 2, 0), V(w / 2, -d / 2, 0), V(w / 2, d / 2, 0), V(-w / 2, d / 2, 0)]
  const I = [V(-ix(0), -iy(0), 0), V(ix(0), -iy(0), 0), V(ix(0), iy(0), 0), V(-ix(0), iy(0), 0)]
  for (let i = 0; i < 4; i++) m.poly([O[i], O[(i + 1) % 4], I[(i + 1) % 4], I[i]], V(0, 0, -1), "core")

  // Walls: outer (cavity, cosmetic) and inner (core). Each wall as a function wall(u, z) in its own plane.
  type Wall = { pt: (u: number, z: number) => THREE.Vector3; half: (z: number) => number; out: THREE.Vector3 }
  const walls = (outer: boolean): Wall[] => {
    const fx = outer ? ox : ix
    const fy = outer ? oy : iy
    const s = outer ? 1 : -1
    return [
      { pt: (u, z) => V(fx(z), u, z), half: fy, out: V(s, 0, 0) },
      { pt: (u, z) => V(-fx(z), u, z), half: fy, out: V(-s, 0, 0) },
      { pt: (u, z) => V(u, fy(z), z), half: fx, out: V(0, s, 0) },
      { pt: (u, z) => V(u, -fy(z), z), half: fx, out: V(0, -s, 0) },
    ]
  }
  const wallFace = (wl: Wall, z0: number, z1: number, half: Half, textured: boolean) => {
    m.poly([wl.pt(-wl.half(z0), z0), wl.pt(wl.half(z0), z0), wl.pt(wl.half(z1), z1), wl.pt(-wl.half(z1), z1)], wl.out, half, textured)
  }
  const wallWithWindow = (wl: Wall, zTop: number, half: Half, textured: boolean) => {
    // A 3 × 3 grid minus the window cell, so neighbouring pieces share exact edges (no T-junctions in the edge lines).
    const us = (z: number) => [-wl.half(z), -WIN.y, WIN.y, wl.half(z)]
    const zs = [0, WIN.z0, WIN.z1, zTop]
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        if (i === 1 && j === 1) continue
        const [za, zb] = [zs[j], zs[j + 1]]
        m.poly([wl.pt(us(za)[i], za), wl.pt(us(za)[i + 1], za), wl.pt(us(zb)[i + 1], zb), wl.pt(us(zb)[i], zb)], wl.out, half, textured)
      }
  }
  // The outer wall below the parting line is formed by the core half, which drops away −Z: tapered for the cavity, it hooks.
  const pz = PARTING_Z[o.parting]
  walls(true).forEach((wl, i) => {
    if (i === 0 && o.window) return wallWithWindow(wl, h, "cavity", true)
    if (pz > 0) wallFace(wl, 0, pz, "core", true)
    if (pz < h) wallFace(wl, pz, h, "cavity", true)
  })
  walls(false).forEach((wl, i) => (i === 0 && o.window ? wallWithWindow(wl, ceil, "core", false) : wallFace(wl, 0, ceil, "core", false)))

  // The side window: neither half can pull out the steel that fills it.
  if (o.window) {
    const [z0, z1, y] = [WIN.z0, WIN.z1, WIN.y]
    m.poly([V(ix(z1), -y, z1), V(ox(z1), -y, z1), V(ox(z1), y, z1), V(ix(z1), y, z1)], V(0, 0, -1), "trapped")
    m.poly([V(ix(z0), -y, z0), V(ox(z0), -y, z0), V(ox(z0), y, z0), V(ix(z0), y, z0)], V(0, 0, 1), "trapped")
    for (const s of [-1, 1]) m.poly([V(ix(z0), s * y, z0), V(ox(z0), s * y, z0), V(ox(z1), s * y, z1), V(ix(z1), s * y, z1)], V(0, -s, 0), "trapped")
  }

  // Screw boss hanging from the ceiling: thicker at the root so the core can let go; the hole opens at the tip.
  const seg = 32
  const zt = BOSS.zTip
  const r0 = o.solidBoss ? BOSS.solidR : BOSS.hole + o.bossWall
  const rOut = (z: number) => r0 + (z - zt) * k
  // Drafted the wrong way the hole widens towards the root: keep a sliver of wall rather than turn inside out.
  const rHole = (z: number) => Math.min(rOut(z) - 0.1, Math.max(0.2, BOSS.hole - (z - zt) * k))
  const ring = (r: number, z: number, i: number) => V(BOSS.x + Math.cos((i / seg) * Math.PI * 2) * r, BOSS.y + Math.sin((i / seg) * Math.PI * 2) * r, z)
  for (let i = 0; i < seg; i++) {
    const mid = ((i + 0.5) / seg) * Math.PI * 2
    const radial = V(Math.cos(mid), Math.sin(mid), 0)
    m.poly([ring(rOut(zt), zt, i), ring(rOut(zt), zt, i + 1), ring(rOut(ceil), ceil, i + 1), ring(rOut(ceil), ceil, i)], radial, "core")
    if (o.solidBoss) m.poly([V(BOSS.x, BOSS.y, zt), ring(rOut(zt), zt, i), ring(rOut(zt), zt, i + 1)], V(0, 0, -1), "core")
    else {
      m.poly([ring(rHole(zt), zt, i), ring(rHole(zt), zt, i + 1), ring(rHole(ceil), ceil, i + 1), ring(rHole(ceil), ceil, i)], radial.clone().negate(), "core")
      m.poly([ring(rHole(zt), zt, i), ring(rOut(zt), zt, i), ring(rOut(zt), zt, i + 1), ring(rHole(zt), zt, i + 1)], V(0, 0, -1), "core")
    }
  }

  // Rib from the −X wall to the boss: thinner at the tip, both sides drafted.
  const zr = ceil - RIB.h
  const tip = Math.max(0.3, RIB.root - 2 * RIB.h * k)
  const xa = -(w / 2 - t)
  const xb = BOSS.x
  for (const s of [-1, 1]) m.poly([V(xa, (s * tip) / 2, zr), V(xb, (s * tip) / 2, zr), V(xb, (s * RIB.root) / 2, ceil), V(xa, (s * RIB.root) / 2, ceil)], V(0, s, -0.01), "core")
  m.poly([V(xa, -tip / 2, zr), V(xb, -tip / 2, zr), V(xb, tip / 2, zr), V(xa, tip / 2, zr)], V(0, 0, -1), "core")

  return { geo: m.geometry(), cls: m.cls, hasLow: m.cls.includes("low"), hasUnder: m.cls.includes("under") }
}

/** An undercut holds the mould shut: an untreated side window, or a parting line above the rim. */
export function held(s: Pick<DraftState, "window" | "slider" | "parting">) {
  return (s.window && !s.slider) || s.parting !== "rim"
}

/** A boss thick enough to pull a sink mark into the top face (solid, or a wall over 60% of the main wall). */
export function sinks(s: Pick<DraftState, "solidBoss" | "bossWall">) {
  return s.solidBoss || s.bossWall > BOSS_WALL_MAX + 1e-6
}

const initial = (): DraftState => ({
  step: 0,
  draft: 0,
  texture: false,
  analysis: false,
  showMould: true,
  showParting: false,
  parting: "rim",
  window: false,
  slider: false,
  solidBoss: false,
  bossWall: BOSS.r - BOSS.hole,
  section: false,
  open: 0,
  stuck: false,
  hasLow: true,
  hasUnder: false,
  opened: false,
  sawInside: false,
  triedReverse: false,
  sawTextureLow: false,
  triedParting: false,
  openedSlider: false,
  triedSolid: false,
  triedHollow: false,
})

export class DraftScene extends LessonScene<DraftState> {
  private part = new THREE.Group()
  private mould = new THREE.Group()
  private marks = new THREE.Group()
  private analysisMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  private steelMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, transparent: true, opacity: 0.5, depthWrite: false })
  private gridHidden = false
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0
  /** Bumped on every new opening or closing: only the latest one lands. */
  private openToken = 0
  /** The learner is orbiting the view (the demo's camera moves don't count as looking for themselves). */
  private orbiting = false

  constructor(v: Viewer, emit: (s: DraftState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    this.root.add(this.part, this.mould, this.marks)
    const start = () => (this.orbiting = true)
    const end = () => (this.orbiting = false)
    v.controls.addEventListener("start", start)
    v.controls.addEventListener("end", end)
    this.own(() => {
      v.controls.removeEventListener("start", start)
      v.controls.removeEventListener("end", end)
    })
    this.own(
      v.onCameraChange(() => {
        const dir = v.camera.position.clone().sub(v.controls.target).normalize()
        // The ground grid would sit between the camera and the part when looking from below.
        const below = dir.z < 0
        if (below !== this.gridHidden) {
          this.gridHidden = below
          v.showGrid(!below)
        }
        if (this.state.step === 1 && this.orbiting && !this.state.sawInside && dir.z < -0.2) this.set({ sawInside: true })
      }),
    )
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    this.openToken++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = this.state
    this.update({
      ...initial(),
      step,
      // Step 2 starts from vertical walls and adds the draft; from then on it's there.
      draft: step >= 3 ? 2 : 0,
      // Step 1 switches the analysis on as it's named.
      analysis: step >= 2 && step <= 5,
      showMould: step === 0 || step === 4 || step === 5,
      // Step 4 draws the parting line as it's named.
      showParting: step === 5,
      window: step === 5,
      section: step === 6,
      // What the learner did themselves stays done.
      opened: s.opened,
      sawInside: s.sawInside,
      triedReverse: s.triedReverse,
      sawTextureLow: s.sawTextureLow,
      triedParting: s.triedParting,
      openedSlider: s.openedSlider,
      triedSolid: s.triedSolid,
      triedHollow: s.triedHollow,
    })
    const v = this.v
    // A phone's view is narrow, and the labels keep their size in pixels: stand back a little.
    const back = v.renderer.domElement.clientWidth < 600 ? 1.25 : 1
    const fly = (pos: THREE.Vector3, target: THREE.Vector3) => v.flyTo(pos.sub(target).multiplyScalar(back).add(target), target, 900)
    if (step === 0) fly(V(210, -280, 190), V(0, 0, 10))
    else if (step === 4) fly(V(220, -250, -45), V(0, 0, 6))
    else if (step === 5) fly(V(230, -150, 121), V(8, 0, 14))
    else if (step === 6) v.setView("front", { target: V(0, 0, 12), distance: 165 * back })
    else fly(V(180, -215, 150), V(0, 0, 10))
  }

  // ------------------------------------------------------------ played (show)

  /** A tween of this step only: once another step is entered it stops writing. */
  private tween(tag: string, ms: number, fn: (k: number) => void) {
    const g = this.gen
    return this.v.tweens.run(ms, (k) => g === this.gen && fn(k), { tag })
  }

  /** Played: the draft analysis colours the faces. */
  showAnalysis() {
    this.set({ analysis: true })
  }

  /** Played: turn the camera underneath, into the box. */
  lookBelow() {
    const back = this.v.renderer.domElement.clientWidth < 600 ? 1.25 : 1
    const target = V(0, 0, 8)
    this.v.flyTo(V(140, -180, -150).sub(target).multiplyScalar(back).add(target), target, 1000)
  }

  /** Played: the draft angle turns from where it is to `deg`. */
  draftTo(deg: number, ms = 1000) {
    const from = this.state.draft
    this.tween("draft", ms, (k) => this.update({ draft: Math.round((from + (deg - from) * k) * 4) / 4 }))
  }

  /** Played: the cosmetic faces get a texture (or lose it). */
  textureTo(texture: boolean) {
    this.update({ texture })
  }

  /** Played: the parting line is drawn round the part. */
  showPartingLine() {
    this.set({ showParting: true })
  }

  /** Played: open (or close) the mould. Held by an undercut it gets a millimetre or two and stops. */
  openTo(to: number) {
    const g = this.gen
    const token = ++this.openToken
    const from = this.state.open
    const stops = to > from && held(this.state)
    const end = stops ? Math.min(to, JAM) : to
    this.set({ stuck: false })
    this.v.tweens
      .run(stops ? 500 : 1300, (k) => {
        if (g === this.gen && token === this.openToken) this.set({ open: from + (end - from) * k })
      }, { tag: "mould" })
      .then(() => {
        if (g === this.gen && token === this.openToken) this.set({ open: end, stuck: stops })
      })
  }

  /** Played: a slide is added for the window (the mould closes first). */
  addSlide() {
    this.stopMould()
    this.set({ slider: true, open: 0, stuck: false })
  }

  /** Played: the boss turns solid (or hollow again). */
  bossTo(solid: boolean) {
    this.update({ solidBoss: solid })
  }

  // ------------------------------------------------------------ actions (the learner's)

  /** The learner's draft: a demo still turning it stops. */
  setDraft(draft: number) {
    this.v.tweens.cancel("draft")
    this.update({ draft })
    const s = this.state
    this.set({ triedReverse: s.triedReverse || draft < 0, sawTextureLow: s.sawTextureLow || (s.texture && s.hasLow && draft >= MIN_SMOOTH) })
  }

  setTexture(texture: boolean) {
    this.update({ texture })
    const s = this.state
    this.set({ sawTextureLow: s.sawTextureLow || (texture && s.hasLow && s.draft >= MIN_SMOOTH) })
  }

  /** The learner's mould opening, 0–100 %: a demo still opening it stops; an undercut holds it at a crack. */
  setOpen(pct: number) {
    this.stopMould()
    const s = this.state
    const want = clamp(pct / 100, 0, 1)
    const open = held(s) ? Math.min(want, JAM) : want
    this.set({
      open,
      stuck: held(s) && want > JAM,
      opened: s.opened || (s.step === 0 && open > 0.9),
      openedSlider: s.openedSlider || (s.step === 5 && s.slider && open > 0.9),
    })
  }

  /** Move the parting line: the mould closes, and the halves are split there. */
  setParting(parting: Parting) {
    this.stopMould()
    this.update({ parting, open: 0, stuck: false, triedParting: this.state.triedParting || parting !== "rim" })
  }

  setSlider(slider: boolean) {
    this.stopMould()
    this.set({ slider, open: 0, stuck: false })
  }

  setSolidBoss(solidBoss: boolean) {
    const s = this.state
    this.update({ solidBoss, triedSolid: s.triedSolid || solidBoss, triedHollow: s.triedHollow || (s.triedSolid && !solidBoss) })
  }

  setBossWall(bossWall: number) {
    this.update({ bossWall: clamp(bossWall, 1, 3) })
  }

  private stopMould() {
    this.openToken++
    this.v.tweens.cancel("mould")
  }

  private update(patch: Partial<DraftState>) {
    const n = { ...this.state, ...patch }
    const r = buildPart(n)
    r.geo.dispose()
    this.set({ ...patch, hasLow: r.hasLow, hasUnder: r.hasUnder })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.clear(this.part)
    this.clear(this.mould)
    this.clear(this.marks)
    kit.setSection(s.section ? new THREE.Plane(V(0, 1, 0), 0) : null)

    const { geo, cls } = buildPart(s)
    const colours: Record<DraftClass, THREE.Color> = { pos: tk.good, neg: tk.highlight, low: tk.warn, under: tk.bad }
    const col: number[] = []
    for (const c of cls) col.push(colours[c].r, colours[c].g, colours[c].b)
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3))
    const mesh = face(geo, kit, { feature: "part", edges: false })
    if (s.analysis) mesh.material = this.analysisMat
    mesh.add(edges(geo, kit, 25))
    this.part.add(mesh)

    const { w, d, h } = PART
    const k = Math.tan(THREE.MathUtils.degToRad(s.draft))
    const pz = PARTING_Z[s.parting]
    // Mould halves: ghost blocks that split at the parting line, along the pull direction.
    if (s.showMould) {
      const lift = s.open * 42
      const drop = s.open * 34
      const pad = 9
      const block = (z0: number, z1: number) => {
        const g = new THREE.BoxGeometry(w + pad * 2, d + pad * 2, z1 - z0)
        g.translate(0, 0, (z0 + z1) / 2)
        const m = face(g, kit, { feature: "mould", role: "ghost", edges: false })
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), kit.edgeGhost)
        e.raycast = () => {}
        m.add(e)
        return m
      }
      const cavity = block(pz, h + pad)
      cavity.position.z = lift
      const core = block(-pad, pz)
      // The core's plug: the hollow of the part, tapered by the same draft.
      const plugGeo = draftedPrism(w - 2 * PART.t, d - 2 * PART.t, h - PART.t, s.draft)
      const plug = face(plugGeo, kit, { feature: "mould", role: "ghost", edges: false })
      const plugEdges = new THREE.LineSegments(new THREE.EdgesGeometry(plugGeo), kit.edgeGhost)
      plugEdges.raycast = () => {}
      plug.add(plugEdges)
      core.add(plug)
      core.position.z = -drop
      this.mould.add(cavity, core)
      this.mould.add(
        tag(t("型腔 · 定模", "Cavity · fixed half"), V(-w / 2 - pad, -d / 2 - pad, h + pad + lift)),
        tag(t("型芯 · 动模", "Core · moving half"), V(-w / 2 - pad, -d / 2 - pad, -pad - drop)),
      )
      if (s.window) {
        // The steel that fills the window: part of the cavity, or a slider that backs out along +X first.
        const g = new THREE.BoxGeometry(pad + PART.t + 1, WIN.y * 2, WIN.z1 - WIN.z0)
        g.translate(w / 2 + (pad - PART.t - 1) / 2, 0, (WIN.z0 + WIN.z1) / 2)
        this.steelMat.color.copy(s.slider ? tk.highlight : tk.bad)
        const pin = new THREE.Mesh(g, this.steelMat)
        const slide = s.slider ? Math.min(1, s.open / 0.35) * 24 : 0
        pin.position.set(slide, 0, s.slider ? 0 : lift)
        this.mould.add(pin)
        if (s.slider) this.mould.add(tag(t("滑块 · 沿 +X 抽出", "Slide · pulls out along +X"), V(w / 2 + pad + slide, 0, WIN.z1 + 6)))
      }
      if (s.slider && s.window) {
        // Halves wait until the slider is out.
        const kk = Math.max(0, (s.open - 0.35) / 0.65)
        cavity.position.z = kk * 42
        core.position.z = -kk * 34
      }
      this.mould.add(...pullArrows(kit, -w / 2 - pad - 14, h))
    }

    if (s.showParting) {
      const ex = w / 2 - pz * k
      const ey = d / 2 - pz * k
      const pl = [V(-ex, -ey, pz), V(ex, -ey, pz), V(ex, ey, pz), V(-ex, ey, pz), V(-ex, -ey, pz)]
      this.marks.add(line(pl, kit.sketchDefined))
      // Along the front edge: the corner is where the pull arrows' words are.
      this.marks.add(label(t("分型线", "Parting line"), V(ex * 0.35, -ey, pz), "font-sans"))
    }

    // What fails, said where it shows.
    const fail = this.failure()
    if (fail) this.marks.add(label(fail.text, fail.at, "border-destructive text-destructive font-sans"))
    if (s.step === 6 && sinks(s)) {
      const r = (s.solidBoss ? BOSS.solidR : BOSS.hole + s.bossWall) + 0.5
      const ring: THREE.Vector3[] = []
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2
        ring.push(V(BOSS.x + Math.cos(a) * r, BOSS.y + Math.sin(a) * r, h + 0.1))
      }
      this.marks.add(line(ring, kit.construction))
    }
    this.v.invalidate()
  }

  /** The failure on screen, if any, and where its words go. */
  private failure(): { text: string; at: THREE.Vector3 } | null {
    const s = this.state
    const { w, d, h } = PART
    const above = V(0, -d / 2, h + 16)
    if (s.stuck && s.window) return { text: t("开不了模：型腔被窗口上沿勾住", "Won't open: the cavity catches on the window's top edge"), at: V(w / 2, 0, h + 14) }
    if (s.stuck) return { text: t("开不了模：型芯被下段外壁勾住", "Won't open: the core is hooked by the lower strip of outer wall"), at: V(0, -d / 2, -16) }
    if (s.step === 4 && s.parting !== "rim")
      return { text: t("分型线放高了：下段外壁归了型芯，成了倒扣", "Parting line too high: the lower strip of outer wall is on the core, an undercut"), at: V(0, -d / 2, -16) }
    if (s.step === 6 && sinks(s))
      return {
        text: s.solidBoss
          ? t("缩痕：实心柱最后冷却，把顶面拉凹", "Sink mark: the solid boss cools last and pulls the top face in")
          : t("凸台壁超过主壁的 60%：顶面容易缩痕", "Boss wall over 60% of the main wall: the top face is likely to sink"),
        at: V(BOSS.x, 0, h + 8),
      }
    if (!s.analysis || s.step < 1 || s.step > 3) return null
    if (s.draft < 0 && s.hasUnder) return { text: t("拔模方向反了：外壁上宽下窄，脱不了模", "Draft the wrong way: the walls widen upward, and the part won't release"), at: above }
    if (s.hasLow && s.draft < MIN_SMOOTH) return { text: t(`拔模不足：侧壁不到 ${MIN_SMOOTH}°，开模时一路摩擦`, `Too little draft: walls under ${MIN_SMOOTH}° rub all the way out`), at: above }
    if (s.hasLow && s.texture) return { text: t(`拔模不足：纹理面要 ${MIN_TEXTURE}° 以上`, `Too little draft: a textured face needs ${MIN_TEXTURE}° or more`), at: above }
    return null
  }

  dispose() {
    this.v.kit.setSection(null)
    this.v.showGrid(true)
    super.dispose()
    this.analysisMat.dispose()
    this.steelMat.dispose()
  }
}

function pullArrows(kit: Viewer["kit"], x: number, h: number) {
  const out: THREE.Object3D[] = []
  for (const dir of [1, -1]) {
    const g = new THREE.Group()
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 18, 12), kit.modelDark)
    shaft.rotation.x = Math.PI / 2
    shaft.position.z = 9
    const head = new THREE.Mesh(new THREE.ConeGeometry(2.4, 6, 20), kit.modelDark)
    head.rotation.x = Math.PI / 2
    head.position.z = 21
    g.add(shaft, head)
    g.position.set(x, 0, dir > 0 ? h / 2 + 3 : h / 2 - 3)
    if (dir < 0) g.rotation.x = Math.PI
    out.push(g)
  }
  out.push(label(t("开模方向", "Pull direction"), V(x - 4, 0, h / 2), "border-transparent bg-transparent font-sans text-muted-foreground"))
  return out
}
