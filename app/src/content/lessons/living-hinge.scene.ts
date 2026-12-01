import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { edges, label, line } from "@/three/build"
import { extrude, roundedRect } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"

/**
 * 6.5.4 「活动铰链」: a one-piece box, moulded open: the base and the lid lie
 * side by side, rims up, joined at their rims by a thin web. Closing folds
 * the web through 180°. The web keeps its length L and bends into an arc of
 * radius r = L / φ (a semicircle of R = L / π when closed); the outer fibre
 * stretches by ε = t / (2r) = t·φ / (2L). Simplified on purpose: real webs
 * bend unevenly and PP goes far past yield, which is the point of PP.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, the demo moves (foldTo, runCycles, playFill, flexWarm, thickTo) are tweens that check
 * `gen` so a step left behind never writes into this one, and the learner's setters cancel the demo of
 * the same value. Turned past the rules of thumb (a rigid plastic, a gate that sends the melt along the
 * hinge or meets on it, no warm flex, a web thinner or thicker than every guide) the scene says what goes wrong.
 */

export type Material = "PP" | "PE" | "ABS" | "PC" | "PS"
export const MATERIALS: Material[] = ["PP", "PE", "ABS", "PC", "PS"]
/** PP and PE cold-draw on the first flexes and then take repeated folding; the others don't. */
export const FLEXES = (m: Material) => m === "PP" || m === "PE"
/**
 * Covestro (Bayer) "Snap-Fit Joints for Plastics", Table 2: about 4 % short-term strain for PC in a
 * one-time snap; about 60 % of that (2.4 %) for repeated use. Used here as the yardstick for the
 * stiff amorphous plastics (ABS and PS are of the same order or lower; check the resin maker's data).
 */
export const PC_ONCE = 4
export const PC_REPEAT = 2.4
/** Hinge thickness from the design guides (they differ): start 0.20–0.25, up to 0.38 mm; some go to 0.5. */
export const T_GUIDE: [number, number] = [0.2, 0.38]
export const T_SOFT_MAX = 0.5
/** Hinge (land) length: about 1.5 mm is typical; the band drawn green here is illustrative. */
export const L_GUIDE: [number, number] = [1, 3]

/** The hinge as moulded in this lesson: 0.3 mm thick, 1.5 mm long (Protolabs' suggestion). */
export const T0 = 0.3
export const L0 = 1.5

export type Gate = "base" | "side" | "two"

export type HingeState = {
  step: number
  /** Fold angle, radians: 0 open (as moulded) … π closed. */
  phi: number
  t: number
  L: number
  material: Material
  /** Completed open–close cycles in the endurance run, and whether it cracked. */
  cycles: number
  cracked: boolean
  gate: Gate
  /** Melt flow progress 0 … 1.2. */
  fill: number
  /** Folded a few times straight out of the mould, while warm. */
  flexed: boolean
  /** Step 4: the learner chose not to flex it out of the mould. */
  flexSkipped: boolean
  // What the learner tried themselves (kept across steps).
  closedOnce: boolean
  triedLong: boolean
  materialsRun: Material[]
  gatesRun: Gate[]
  triedSkip: boolean
  triedThin: boolean
  triedThick: boolean
}

/** Strain of the outer fibre at fold angle phi, %. */
export const strainAt = (t: number, L: number, phi: number) => ((t * phi) / (2 * L)) * 100
/** At the full 180° fold. */
export const strain180 = (t: number, L: number) => strainAt(t, L, Math.PI)
/** The hinge length a stiff plastic would need to stay under its repeated-use strain at 180°. */
export const lengthFor = (t: number, limitPct: number) => (Math.PI * t) / (2 * (limitPct / 100))
/** Long enough to keep a rigid plastic under its repeated-use strain: by then it's a spring strip, not a hinge. */
export const springStrip = (s: Pick<HingeState, "t" | "L">) => strain180(s.t, s.L) <= PC_REPEAT

export type Check = "good" | "warn" | "bad"
export const thicknessCheck = (t: number): Check => (t >= T_GUIDE[0] - 1e-9 && t <= T_GUIDE[1] + 1e-9 ? "good" : t > T_GUIDE[1] && t <= T_SOFT_MAX + 1e-9 ? "warn" : "bad")
export const lengthCheck = (L: number): Check => (L >= L_GUIDE[0] - 1e-9 && L <= L_GUIDE[1] + 1e-9 ? "good" : "warn")

// ------------------------------------------------------------------ geometry (mm)

const W = 40
const D = 28
const H = 10
const WALL = 1.4
const CORNER = 3
/** Width of the web along the hinge line. */
const WX = 32

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** An open box, rim up, footprint centred on (0, cy). */
function openBox(cy: number) {
  const ring = roundedRect(new THREE.Shape(), W, D, CORNER, 0, cy)
  ring.holes.push(roundedRect(new THREE.Path(), W - 2 * WALL, D - 2 * WALL, CORNER - WALL, 0, cy))
  const walls = extrude(ring, H - WALL, { z0: WALL })
  const floor = extrude(roundedRect(new THREE.Shape(), W, D, CORNER, 0, cy), WALL)
  return [walls, floor]
}

/** The web: thickness t, length L, bent to angle phi (arc radius L / phi), starting at (y 0, z zh) heading +Y. */
function webGeo(L: number, t: number, phi: number, zh: number, n = 28) {
  const pos: number[] = []
  const at = (s: number, off: number): [number, number] => {
    if (phi < 1e-4) return [s, zh - off]
    const r = L / phi
    const a = s / r
    // Centre of curvature is towards +Z (the fold closes upwards); `off` > 0 is the outer, stretched side.
    return [r * Math.sin(a) + off * Math.sin(a), zh + r * (1 - Math.cos(a)) - off * Math.cos(a)]
  }
  const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d)
  for (let i = 0; i < n; i++) {
    const s0 = (L * i) / n
    const s1 = (L * (i + 1)) / n
    const [o0y, o0z] = at(s0, t / 2)
    const [o1y, o1z] = at(s1, t / 2)
    const [i0y, i0z] = at(s0, -t / 2)
    const [i1y, i1z] = at(s1, -t / 2)
    const x0 = -WX / 2
    const x1 = WX / 2
    quad([x0, o0y, o0z], [x1, o0y, o0z], [x1, o1y, o1z], [x0, o1y, o1z]) // outer
    quad([x0, i0y, i0z], [x0, i1y, i1z], [x1, i1y, i1z], [x1, i0y, i0z]) // inner
    quad([x1, o0y, o0z], [x1, i0y, i0z], [x1, i1y, i1z], [x1, o1y, o1z]) // end +X
    quad([x0, o0y, o0z], [x0, o1y, o1z], [x0, i1y, i1z], [x0, i0y, i0z]) // end −X
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return { geo: g, at }
}

const initial = (): HingeState => ({
  step: 0,
  phi: 0,
  t: T0,
  L: L0,
  material: "PP",
  cycles: 0,
  cracked: false,
  gate: "side",
  fill: 0,
  flexed: false,
  flexSkipped: false,
  closedOnce: false,
  triedLong: false,
  materialsRun: [],
  gatesRun: [],
  triedSkip: false,
  triedThin: false,
  triedThick: false,
})

/** The demo tweens; entering a step cancels them, and the learner's own change cancels its own. */
const TAGS = ["fold", "cycles", "melt", "flex", "thick"]
const WARN = "border-destructive text-destructive font-sans"
const CAUTION = "border-warning text-warning font-sans"
const GOOD = "border-success text-success font-sans"

export class LivingHingeScene extends LessonScene<HingeState> {
  private base = new THREE.Group()
  private lid = new THREE.Group()
  private web = new THREE.Group()
  private notes = new THREE.Group()
  private flow = new THREE.Group()
  private handle: CSS2DObject
  private boxMat = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  private webMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, side: THREE.DoubleSide })
  private meltMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide })
  private gateMat = new THREE.MeshBasicMaterial()
  private builtL = NaN
  private meltTimes: number[] = []
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0
  /** Bumped by every flex run or skip: only the latest one may mark the hinge flexed. */
  private flexToken = 0

  constructor(v: Viewer, emit: (s: HingeState) => void) {
    super(v, emit, initial())
    v.setGrid(80, 10)
    for (const m of [this.boxMat, this.webMat, this.meltMat, this.gateMat]) this.own(() => m.dispose())
    this.handle = this.makeHandle()
    this.lid.add(this.handle)
    this.root.add(this.base, this.lid, this.web, this.notes, this.flow)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of TAGS) this.v.tweens.cancel(tag)
    const s = this.state
    const next: HingeState = {
      ...initial(),
      step,
      closedOnce: s.closedOnce,
      triedLong: s.triedLong,
      materialsRun: s.materialsRun,
      gatesRun: s.gatesRun,
      triedSkip: s.triedSkip,
      triedThin: s.triedThin,
      triedThick: s.triedThick,
    }
    // Step 3 ends on the gate that sends the melt across the hinge; step 4 flexes it warm.
    if (step >= 4) next.gate = "base"
    if (step >= 5) next.flexed = true
    this.set(next)
    const v = this.v
    const zh = H - L0 / Math.PI
    if (step === 0) v.flyTo(V(70, -95, 92), V(-8, 14, 4), 900)
    else if (step === 1) this.hingeView(60, 900)
    else if (step === 2) v.flyTo(V(85, -40, 70), V(-4, 6, 8), 900)
    else if (step === 3) v.fit(new THREE.Box3(V(-W / 2 - 8, -D - 4, 0), V(W / 2 + 8, L0 + D + 4, H)), { view: "top", padding: 0.95 })
    else if (step === 4) v.flyTo(V(58, 40, 42), V(-6, 2, zh - 2), 900)
    else this.closeUp(900)
  }

  /** Step 1: look along the hinge line at the web's end face, from `dist` away. */
  private hingeView(dist: number, ms: number) {
    const target = V(WX / 2, this.state.L / Math.PI / 2, H)
    this.v.flyTo(target.clone().add(V(dist, 0, 0)), target, ms)
  }

  /** Step 5: look along the hinge line at the web's end face, where its thickness and length show (further back for a longer one). */
  private closeUp(ms: number) {
    const L = this.state.L
    const target = V(WX / 2, L / 2, H - L / Math.PI)
    this.v.flyTo(target.clone().addScaledVector(V(1, 0, 0.12).normalize(), Math.max(13, L * 2.6 + 6)), target, ms)
  }

  // ------------------------------------------------------------ played (the step's demo)

  /** Step 1: frame the bent web (further back for a longer hinge), keeping the direction it's seen from. */
  zoomHinge(ms = 800) {
    const R = this.state.L / Math.PI
    const target = V(WX / 2, R / 2, H)
    const dir = this.v.camera.position.clone().sub(this.v.controls.target).normalize()
    this.v.flyTo(target.clone().addScaledVector(dir, Math.max(15, R * 9)), target, ms)
  }

  /** Fold the lid to `to` (radians). */
  foldTo(to: number, ms = 1300) {
    const g = this.gen
    const from = this.state.phi
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ phi: from + (to - from) * k }), { tag: "fold" })
  }

  /** Thin or thicken the web to `to` mm. */
  thickTo(to: number, ms = 700) {
    const g = this.gen
    const from = this.state.t
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ t: Math.round((from + (to - from) * k) * 100) / 100 }), { tag: "thick" })
  }

  /**
   * Switch to `m`, then open and close ten times. PP and PE come through; the stiff plastics whiten on the
   * first fold (past their strain limit) and crack a few cycles in (illustrative: the count depends on grade and design).
   * `record`: the learner ran it (the 「试一试」 counts it).
   */
  runCycles(m: Material = this.state.material, record = false) {
    const g = this.gen
    this.v.tweens.cancel("cycles")
    this.set({ material: m, cycles: 0, cracked: false, phi: 0 })
    const flexes = FLEXES(m)
    const total = 10
    const crackAt = 3
    const seen = () => (!record || this.state.materialsRun.includes(m) ? this.state.materialsRun : [...this.state.materialsRun, m])
    this.v.tweens
      .run(
        total * 520,
        (k) => {
          if (g !== this.gen || this.state.cracked) return
          const c = k * total
          if (!flexes && c >= crackAt - 0.5) {
            this.set({ cracked: true, cycles: crackAt, phi: Math.PI * 0.62, materialsRun: seen() })
            return
          }
          const done = Math.floor(c)
          const phase = c - done
          this.set({ cycles: Math.min(total, done), phi: Math.PI * (phase < 0.5 ? phase * 2 : 2 - phase * 2) })
        },
        { tag: "cycles", ease: (x) => x },
      )
      .then(() => {
        if (g === this.gen && flexes && this.state.material === m && this.state.cycles >= total - 1) this.set({ cycles: total, phi: 0, materialsRun: seen() })
      })
  }

  /** Fill the open cavity from `gate`. `record`: the learner ran it. */
  playFill(gate: Gate = this.state.gate, record = false) {
    const g = this.gen
    this.set({ gate, fill: 0 })
    this.v.tweens.run(1800, (k) => g === this.gen && this.set({ fill: k * 1.2 }), { tag: "melt", ease: (x) => x }).then(() => {
      const s = this.state
      if (g !== this.gen || !record || s.gate !== gate || s.fill < 1.2 || s.gatesRun.includes(gate)) return
      this.set({ gatesRun: [...s.gatesRun, gate] })
    })
  }

  /** Fold it a few times straight out of the mould, while it's warm. */
  flexWarm() {
    const g = this.gen
    const token = ++this.flexToken
    this.set({ flexed: false, flexSkipped: false, phi: 0 })
    this.v.tweens
      .run(
        2400,
        (k) => {
          if (g !== this.gen) return
          const c = k * 3
          const phase = c - Math.floor(c)
          this.set({ phi: k >= 1 ? 0 : Math.PI * 0.95 * (phase < 0.5 ? phase * 2 : 2 - phase * 2) })
        },
        { tag: "flex", ease: (x) => x },
      )
      .then(() => {
        if (g === this.gen && token === this.flexToken) this.set({ phi: 0, flexed: true })
      })
  }

  // ------------------------------------------------------------ actions (the learner's)

  /** The fold angle (the slider, or the dot on the lid): a demo still folding it stops. */
  setPhi(phi: number) {
    this.v.tweens.cancel("fold")
    const p = Math.max(0, Math.min(Math.PI, phi))
    this.set({ phi: p, closedOnce: this.state.closedOnce || p > Math.PI * 0.97 })
  }

  setT(t: number) {
    this.v.tweens.cancel("thick")
    const s = this.state
    this.set({ t, triedThin: s.triedThin || (s.step === 5 && t < T_GUIDE[0]), triedThick: s.triedThick || (s.step === 5 && t > T_SOFT_MAX) })
  }

  setL(L: number) {
    const s = this.state
    this.set({ L, triedLong: s.triedLong || (s.step === 1 && springStrip({ t: s.t, L })) })
    if (s.step === 1) this.zoomHinge(300)
    if (s.step === 5) this.closeUp(300)
  }

  /** Pick a material and run it through ten cycles. */
  tryMaterial(m: Material) {
    this.runCycles(m, true)
  }

  /** Pick a gate and fill the cavity from it. */
  tryGate(gate: Gate) {
    this.playFill(gate, true)
  }

  /** Flex it warm out of the mould, or leave it unflexed. */
  setFlex(warm: boolean) {
    if (warm) return this.flexWarm()
    this.flexToken++
    this.v.tweens.cancel("flex")
    this.set({ flexed: false, flexSkipped: true, phi: 0, triedSkip: true })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.boxMat.color.copy(tk.model)
    this.gateMat.color.copy(tk.sketch)
    const R = s.L / Math.PI
    const zh = H - R

    // The two halves (rebuilt only when the hinge length moves the lid).
    if (s.L !== this.builtL) {
      this.builtL = s.L
      this.clear(this.base)
      for (const c of [...this.lid.children]) if (c !== this.handle) {
        this.lid.remove(c)
        c.traverse((o) => (o as THREE.Mesh).geometry?.dispose())
      }
      for (const g of openBox(-D / 2)) this.base.add(this.mesh(g))
      for (const g of openBox(s.L + D / 2)) this.lid.add(this.mesh(g))
      this.handle.position.set(0, s.L + D, H)
    }
    // Lid: rotate by phi about its hinge edge, then carry that edge to the end of the bent web.
    const { geo, at } = webGeo(s.L, s.t, s.phi, zh)
    const [ey, ez] = at(s.L, 0)
    const rot = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), s.phi)
    const pivot = V(0, s.L, zh).applyQuaternion(rot)
    this.lid.quaternion.copy(rot)
    this.lid.position.set(0, ey - pivot.y, ez - pivot.z)
    this.handle.visible = s.step === 0

    // Web colour: how this web fares in this step.
    const eps = strainAt(s.t, s.L, s.phi)
    let tone: THREE.Color = tk.highlight
    if (s.step === 2 || s.step === 3) {
      if (FLEXES(s.material)) tone = tk.good
      else tone = s.cracked ? tk.bad : eps > PC_REPEAT ? tk.paper.clone().lerp(tk.warn, 0.55) : tk.good
    } else if (s.step === 4) tone = s.flexSkipped ? tk.warn : s.flexed ? tk.good : tk.highlight
    else if (s.step === 5) {
      const c = thicknessCheck(s.t)
      tone = c === "bad" ? tk.bad : c === "warn" || lengthCheck(s.L) !== "good" ? tk.warn : tk.good
    }
    this.webMat.color.copy(tone)
    this.clear(this.web)
    const webMesh = new THREE.Mesh(geo, this.webMat)
    webMesh.add(edges(geo, kit, 35))
    this.web.add(webMesh)

    this.clear(this.notes)
    this.annotate(s, { zh, at, eps })
    this.renderFlow(s)
    this.v.invalidate()
  }

  private mesh(g: THREE.BufferGeometry) {
    const m = new THREE.Mesh(g, this.boxMat)
    m.add(edges(g, this.v.kit, 30))
    return m
  }

  private annotate(s: HingeState, g: { zh: number; at: (s: number, off: number) => [number, number]; eps: number }) {
    const kit = this.v.kit
    const n = this.notes
    const plain = "border-transparent bg-transparent font-sans text-muted-foreground"
    const x = WX / 2 + 0.05
    if (s.step === 0) {
      n.add(label(t("底座", "Base"), V(-W / 2 - 4, -D / 2, H), plain))
      if (s.phi < 0.3) n.add(label(t("盖子", "Lid"), V(-W / 2 - 4, s.L + D / 2, H), plain))
      n.add(label(t("活动铰链：一层薄膜", "Living hinge: a thin web"), V(-WX / 2 - 1, 0, H + 3), "font-sans"))
    }
    if (s.step === 1 && s.phi > 0.5) {
      // The outer fibre (stretched) and the inner one (squashed), drawn on the web's end face.
      const outer: THREE.Vector3[] = []
      for (let i = 0; i <= 24; i++) {
        const [oy, oz] = g.at((s.L * i) / 24, s.t / 2)
        outer.push(V(x, oy, oz))
      }
      n.add(line(outer, kit.sketch))
      const [my, mz] = g.at(s.L / 2, s.t / 2)
      const [ny, nz] = g.at(s.L / 2, -s.t / 2)
      n.add(label(t(`外侧被拉长 ${g.eps.toFixed(0)}%`, `Outside stretched ${g.eps.toFixed(0)}%`), V(x, my + 1.4, mz), "border-primary text-primary font-sans"))
      n.add(label(t("内侧被压短", "Inside squashed"), V(x, ny - 1.3, nz + 0.9), "font-sans"))
      const r = s.L / s.phi
      n.add(label(t(`弯曲半径 R ≈ ${r.toFixed(2)} mm`, `Bend radius R ≈ ${r.toFixed(2)} mm`), V(x, my + 1.4, g.zh + 2.2), "font-sans"))
      if (springStrip(s))
        n.add(
          label(
            t(`长 ${s.L.toFixed(1)} mm 才压到 ${PC_REPEAT}%：成了弹簧片，盖子会晃`, `${s.L.toFixed(1)} mm long to get under ${PC_REPEAT}%: a spring strip, and the lid flops`),
            V(x, my + 1.4, H + s.L / Math.PI + 2.5),
            WARN,
          ),
        )
    }
    if (s.step === 2 && !FLEXES(s.material)) {
      if (s.cracked) n.add(label(t("发白，几次后开裂（示意）", "Whitened, then cracked after a few folds (illustrative)"), V(0, 0, H + 6), WARN))
      else if (g.eps > PC_REPEAT) n.add(label(t("超过允许应变：发白", "Past the allowable strain: whitening"), V(0, 0, H + 6), CAUTION))
    }
    if (s.step === 2 && FLEXES(s.material) && s.cycles > 0) n.add(label(t(`开合 ${s.cycles} 次：完好`, `${s.cycles} cycles: intact`), V(0, 0, H + 6), GOOD))
    if (s.step === 4) {
      if (s.flexed) n.add(label(t("出模后折过：分子沿弯折方向拉开", "Flexed out of the mould: molecules drawn out across the fold"), V(-WX / 2 + 6, s.L / 2, H + 1.5), GOOD))
      if (s.flexSkipped) n.add(label(t("没趁热折：取向没定型，寿命短得多", "Not flexed warm: the orientation never set, and it dies far sooner"), V(-WX / 2 + 6, s.L / 2, H + 1.5), WARN))
    }
    if (s.step === 5) {
      const e = strain180(s.t, s.L).toFixed(0)
      // Seen end-on from close by: the size under the web, what goes wrong over it.
      const x = WX / 2 + 0.05
      n.add(label(t(`厚 ${s.t.toFixed(2)} · 长 ${s.L.toFixed(1)} mm`, `${s.t.toFixed(2)} thick · ${s.L.toFixed(1)} mm long`), V(x, s.L / 2, g.zh - 1.3)))
      const tc = thicknessCheck(s.t)
      const at = (row: number) => V(x, s.L / 2, g.zh + 1.3 + row * 0.75)
      if (tc === "bad" && s.t < T_GUIDE[0]) n.add(label(t("太薄：料挤不过去，会缺料、会撕", "Too thin: the melt can't get through; short shots and tearing"), at(0), WARN))
      if (tc === "bad" && s.t > T_SOFT_MAX) n.add(label(t(`太厚：外侧拉长 ${e}%，取向差，寿命短`, `Too thick: the outside stretches ${e}%, orients badly, dies early`), at(0), WARN))
      if (tc === "warn") n.add(label(t("偏厚：取向不够，寿命下降", "On the thick side: less orientation, shorter life"), at(0), CAUTION))
      const row = tc === "good" ? 0 : 1
      if (s.L < L_GUIDE[0]) n.add(label(t(`太短：弯曲集中，外侧拉长 ${e}%`, `Too short: the bend concentrates, the outside stretches ${e}%`), at(row), CAUTION))
      if (s.L > L_GUIDE[1]) n.add(label(t("偏长：盖子容易晃、对不齐", "On the long side: the lid wobbles and misaligns"), at(row), CAUTION))
    }
  }

  /** Step 3: the melt front over the open part, seen from above, and what it leaves at the hinge. */
  private renderFlow(s: HingeState) {
    this.clear(this.flow)
    if (s.step !== 3) return
    const kit = this.v.kit
    const tk = this.v.tokens
    const z = H + 0.4
    const ys: number[] = []
    for (let y = -D; y < 0 - 1e-6; y += 1) ys.push(y)
    for (let i = 0; i < 3; i++) ys.push((s.L * i) / 3)
    for (let y = s.L; y < s.L + D - 1e-6; y += 1) ys.push(y)
    ys.push(s.L + D)
    const pos: number[] = []
    this.meltTimes = []
    const total = 2 * D + s.L
    const time = (x: number, y: number) => {
      if (s.gate === "base") return (y + D) / total + (y > 0 ? 0.08 : 0)
      if (s.gate === "two") return Math.min(y + D, s.L + D - y) / (total / 2)
      return Math.hypot(x + W / 2, y - s.L / 2) / Math.hypot(W, D + s.L / 2)
    }
    for (let j = 0; j < ys.length - 1; j++) {
      const y0 = ys[j]
      const y1 = ys[j + 1]
      const inHinge = y0 >= -1e-6 && y1 <= s.L + 1e-6
      for (let x0 = -W / 2; x0 < W / 2 - 1e-6; x0 += 1) {
        const x1 = x0 + 1
        if (inHinge && (x0 < -WX / 2 || x1 > WX / 2)) continue
        pos.push(x0, y0, z, x1, y0, z, x1, y1, z, x0, y0, z, x1, y1, z, x0, y1, z)
        this.meltTimes.push(time((x0 + x1) / 2, (y0 + y1) / 2))
      }
    }
    // Only the cells the melt has reached are drawn.
    const keep: number[] = []
    for (let c = 0; c < this.meltTimes.length; c++) if (this.meltTimes[c] <= s.fill) keep.push(...pos.slice(c * 18, c * 18 + 18))
    if (keep.length) {
      const g = new THREE.BufferGeometry()
      g.setAttribute("position", new THREE.Float32BufferAttribute(keep, 3))
      const col = new Float32Array(keep.length)
      for (let k = 0; k < keep.length / 3; k++) col.set([tk.highlight.r, tk.highlight.g, tk.highlight.b], k * 3)
      g.setAttribute("color", new THREE.BufferAttribute(col, 3))
      this.flow.add(new THREE.Mesh(g, this.meltMat))
    }

    // Gates.
    const plain = "border-transparent bg-transparent font-sans text-muted-foreground"
    const gateLine = (y: number) => {
      this.flow.add(line([V(-W / 2 + 4, y, z + 0.2), V(W / 2 - 4, y, z + 0.2)], kit.sketch))
      this.flow.add(label(t("浇口", "Gate"), V(W / 2 + 2, y, z), plain))
    }
    if (s.gate === "base" || s.gate === "two") gateLine(-D)
    if (s.gate === "two") gateLine(s.L + D)
    if (s.gate === "side") {
      const cone = new THREE.ConeGeometry(1.6, 4, 16)
      cone.rotateX(-Math.PI / 2)
      cone.translate(-W / 2 - 1.5, s.L / 2, z + 2)
      this.flow.add(new THREE.Mesh(cone, this.gateMat))
      this.flow.add(label(t("浇口", "Gate"), V(-W / 2 - 3, s.L / 2 - 4, z), plain))
    }

    // What the hinge ends up with, once the cavity is full.
    if (s.fill < 1.05) return
    const zz = z + 0.3
    if (s.gate === "base") {
      for (let x = -WX / 2 + 3; x <= WX / 2 - 3; x += 4) this.flow.add(line([V(x, -2.2, zz), V(x, s.L + 2.2, zz)], kit.sketchDefined))
      this.flow.add(label(t("料横穿铰链：取向跨过折痕", "Melt crosses the hinge: orientation runs across the fold"), V(0, s.L + D / 2, zz), GOOD))
    } else if (s.gate === "side") {
      for (let k = 0; k < 3; k++) this.flow.add(line([V(-WX / 2 + 1, -1.2 + k * (s.L / 2 + 1.2), zz), V(WX / 2 - 1, -1.2 + k * (s.L / 2 + 1.2), zz)], kit.sketchDefined))
      this.flow.add(label(t("料顺着铰链走：取向和折痕平行，容易沿折痕撕开", "Melt runs along the hinge: orientation parallel to the fold, so it splits along it"), V(0, s.L + D / 2, zz), WARN))
    } else {
      // The weld line: a zigzag along the middle of the hinge, where the two fronts met.
      const zig: THREE.Vector3[] = []
      for (let i = 0; i <= 32; i++) zig.push(V(-WX / 2 + (i * WX) / 32, s.L / 2 + (i % 2 ? 1 : -1), zz))
      this.flow.add(line(zig, kit.sketchDefined))
      this.flow.add(label(t("两股料在铰链上相遇：熔接线，一折就裂", "Two fronts meet on the hinge: a weld line that cracks on the first fold"), V(0, s.L + D / 2, zz), WARN))
    }
  }

  private makeHandle() {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = t("拖动盖子合上", "Drag the lid closed")
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      const plane = new THREE.Plane(V(1, 0, 0), -W / 2)
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (!hit) return
        const zh = H - this.state.L / Math.PI
        const a = Math.atan2(hit.z - zh, hit.y - this.state.L / 2)
        // Below the hinge on the closed side reads as fully closed, not open.
        this.setPhi(a < -Math.PI / 2 ? Math.PI : a)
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

  dispose() {
    // Nothing still running may write back once the lesson is gone.
    this.gen++
    for (const tag of TAGS) this.v.tweens.cancel(tag)
    super.dispose()
  }
}
