import * as THREE from "three"
import { edgeLine, face, label, linearDim, line } from "@/three/build"
import { extrude, lathe, roundedRect, sweepEllipse, type V2 } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import { DARK, DESIGN, HAND_BREADTH, layout, LEVEL, measure, type Kettle, type Measure, type Part } from "./proportion-scale.model"

/**
 * 6.1.4 「比例、体块与尺度」: an electric kettle made of a primary mass (the
 * body), secondary masses (base, lid, handle, spout) and tertiary details
 * (knob, switch). Sliders change the proportions; the front silhouette's
 * centroid (dark parts weighted) is drawn as the visual centre of mass,
 * with a plumb line and the tipping angles. A real-size hand can stand
 * beside it, and the whole product can be scaled from 5 cm to 50 cm, with
 * the handle either scaling too or keeping the size the hand needs.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from the design, `tweenTo` / `heightTo` act a change out (a tween from an earlier step, an older
 * `gen`, never writes into this one), and the learner's setters take over from the demo of the same
 * value. Turned too far, things fail in the scene: a knob bigger than the lid it sits on, secondary
 * masses crowding the body, a handle too small for four fingers, a tall kettle wider at the top than
 * its base, and a hand-sized handle on a kettle too small for it.
 */
export type PropState = Kettle & {
  step: number
  levels: boolean
  silhouette: boolean
  showHand: boolean
  /** What the learner did themselves (the optional 「试一试」); the demo doesn't count. */
  seenSil: boolean
  /** Sliders the learner moved in this step (a bit per slider). */
  touched: number
  seenSmall: boolean
  seenLarge: boolean
  m: Measure
}

/** The proportions a demo can move. */
export type NumKey = "bodyH" | "bodyD" | "taper" | "baseH" | "lidH" | "handle" | "spout" | "knob"

export const START: Record<number, Partial<Kettle & { levels: boolean; silhouette: boolean; showHand: boolean }>> = {
  0: { ...DESIGN, levels: true, silhouette: false, showHand: false },
  1: { ...DESIGN, baseH: 50, lidH: 50, bodyH: 120, handle: 1.4, levels: true, silhouette: false, showHand: false },
  2: { ...DESIGN, levels: false, silhouette: false, showHand: false },
  3: { ...DESIGN, taper: 1, levels: false, silhouette: false, showHand: false },
  4: { ...DESIGN, levels: false, silhouette: false, showHand: true },
  5: { ...DESIGN, scale: 1.5, levels: false, silhouette: false, showHand: true },
}

export const BIT: Record<NumKey | "height", number> = { bodyH: 1, bodyD: 2, taper: 4, baseH: 8, lidH: 16, handle: 32, spout: 64, knob: 128, height: 256 }

export const designHeight = (p: Kettle) => layout({ ...p, scale: 1 }).height

/** Below this share of the front outline the body no longer reads as the primary mass (this lesson's rule of thumb). */
export const PRIMARY_MIN = 0.6

/** The knob, a detail, takes more of the outline than the lid it sits on: it has become a secondary mass. */
export function knobTooBig(p: Kettle) {
  const L = layout(p)
  return 2 * L.knob.r * (L.knob.z1 - L.knob.z0) > (Math.PI / 2) * L.r1 * L.lidH
}

/** Tall (at least 1.6 times the base's width) and wider at the top than the base it stands on: top-heavy. */
export function topHeavy(p: Kettle) {
  const L = layout(p)
  return L.height >= 1.6 * 2 * L.rb && L.r1 > L.rb
}

/** Tweened values, kept to the sliders' resolution so the numbers read cleanly. */
const tidy = (key: NumKey, v: number) => (key === "taper" || key === "handle" || key === "spout" || key === "knob" ? Math.round(v * 100) / 100 : Math.round(v))

export class PropScene extends LessonScene<PropState> {
  private kettle = new THREE.Group()
  private marks = new THREE.Group()
  private hand = new THREE.Group()
  private flatMat = new THREE.MeshBasicMaterial()
  private skinMat = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0 })
  private handBox = new THREE.Box3()
  private fitTimer = 0
  /** Bumped on every enter(): a demo of the step before must not write into this one. */
  private gen = 0
  /** Where the running demo is taking the proportions: a learner who takes over lands the rest at once. */
  private demo: Partial<Record<NumKey, number>> | null = null

  constructor(v: Viewer, emit: (s: PropState) => void) {
    super(v, emit, { ...DESIGN, step: 0, levels: true, silhouette: false, showHand: false, seenSil: false, touched: 0, seenSmall: false, seenLarge: false, m: measure(DESIGN) })
    v.setGrid(400, 10)
    this.buildHand()
    this.root.add(this.kettle, this.marks, this.hand)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from the design (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of ["kettle", "height"]) this.v.tweens.cancel(tag)
    this.demo = null
    window.clearTimeout(this.fitTimer)
    this.update({ step, ...START[step], touched: 0 })
    this.frame(900)
  }

  // ------------------------------------------------------------ played

  /** Played: proportions move from where they are to `to`, the camera following to where they end. */
  tweenTo(to: Partial<Record<NumKey, number>>, ms = 1200) {
    this.landDemo()
    const g = this.gen
    const keys = Object.keys(to) as NumKey[]
    const from = Object.fromEntries(keys.map((k) => [k, this.state[k]])) as Record<NumKey, number>
    this.demo = to
    this.frame(ms, { ...this.state, ...to })
    this.v.tweens
      .run(
        ms,
        (k) => {
          if (g !== this.gen) return
          const patch: Partial<PropState> = {}
          for (const key of keys) patch[key] = tidy(key, from[key] + ((to[key] as number) - from[key]) * k)
          this.update(patch)
        },
        { tag: "kettle" },
      )
      .then(() => {
        if (this.demo === to) this.demo = null
      })
  }

  /** Played: the whole product grows or shrinks to `h` mm tall, the camera following to where it ends. */
  heightTo(h: number, ms = 1000) {
    const g = this.gen
    const from = this.state.scale
    const to = h / designHeight(this.state)
    window.clearTimeout(this.fitTimer)
    this.frame(ms, { ...this.state, scale: to })
    this.v.tweens.run(ms, (k) => g === this.gen && this.update({ scale: from + (to - from) * k }), { tag: "height" })
  }

  /** Played and learner: how the masses are drawn. Only the learner's own squint counts for the 「试一试」. */
  setDisplay(mode: "levels" | "real" | "sil", learner = true) {
    const patch: Partial<PropState> = { levels: mode === "levels", silhouette: mode === "sil" }
    if (learner && mode === "sil") patch.seenSil = true
    this.update(patch)
  }

  /** A learner taking over from a demo: the demo's other values land at once, this one is theirs. */
  private landDemo(except?: NumKey) {
    const d = this.demo
    if (!d) return
    this.demo = null
    this.v.tweens.cancel("kettle")
    const patch: Partial<PropState> = { ...d }
    if (except) delete patch[except]
    this.update(patch)
  }

  // ------------------------------------------------------------ actions (the learner)

  setParam(key: NumKey, value: number) {
    this.landDemo(key)
    this.update({ [key]: value, touched: this.state.touched | BIT[key] })
  }

  /** Overall size, as the product's height in mm: a demo still scaling it stops. */
  setHeight(h: number) {
    this.v.tweens.cancel("height")
    const scale = h / designHeight(this.state)
    this.update({ scale, touched: this.state.touched | BIT.height, seenSmall: this.state.seenSmall || h <= 70, seenLarge: this.state.seenLarge || h >= 400 })
    window.clearTimeout(this.fitTimer)
    this.fitTimer = window.setTimeout(() => this.frame(500), 220)
  }

  setFlag(key: "showHand" | "humanHandle" | "darkHeavy", on: boolean) {
    this.update({ [key]: on })
    if (key === "showHand" || key === "humanHandle") this.frame(500)
  }

  private update(patch: Partial<PropState>) {
    const next = { ...this.state, ...patch }
    this.set({ ...patch, m: measure(next) })
  }

  /** Frame the kettle (and the hand) as it is, or as it will be when a demo ends. */
  private frame(ms: number, s: PropState = this.state) {
    const L = layout(s)
    const box = new THREE.Box3(new THREE.Vector3(L.xMin - 20, -L.r0, 0), new THREE.Vector3(L.xMax + 20, L.r0, L.top))
    if (s.showHand) box.union(this.handBox.clone().translate(new THREE.Vector3(this.handX(L), 0, 0)))
    // The centroid is measured on the front outline: draw that view without perspective so the marks sit on it.
    this.v.setProjection(s.step === 2 || s.step === 3 ? "orthographic" : "perspective")
    const dir = s.step === 2 || s.step === 3 ? new THREE.Vector3(0, -1, 0.0001) : s.step >= 4 ? new THREE.Vector3(0.22, -1, 0.2) : new THREE.Vector3(0.6, -1, 0.42)
    this.v.fit(box, { dir, padding: s.step === 2 || s.step === 3 ? 1.05 : 1.12, animate: ms > 0 })
  }

  // ------------------------------------------------------------ rendering

  private materialFor(part: Part): THREE.Material {
    const s = this.state
    const kit = this.v.kit
    if (s.silhouette) return this.flatMat
    if (s.levels) return LEVEL[part] === 1 ? kit.model : LEVEL[part] === 2 ? kit.highlight : kit.modified
    if (part === "switch") return kit.metal
    return DARK[part] ? kit.modelDark : kit.model
  }

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.flatMat.color.copy(tk.ink)
    this.skinMat.color.copy(tk.modified).lerp(tk.model, 0.55)
    const L = layout(s)
    const k = L.k

    this.clear(this.kettle)
    const add = (geo: THREE.BufferGeometry, part: Part) => {
      const m = face(geo, kit, { feature: part, edges: s.silhouette ? false : 30 })
      m.material = this.materialFor(part)
      this.kettle.add(m)
      return m
    }
    const bevel = Math.min(2 * k, L.zb / 3)
    add(lathe([[0, 0], [L.rb, 0], [L.rb, Math.max(0.01, L.zb - bevel)], [L.rb - bevel, L.zb], [0, L.zb]] as V2[]), "base")
    add(lathe([[0, L.zb], [L.r0, L.zb], [L.r1, L.zt], [0, L.zt]] as V2[]), "body")
    const dome: V2[] = []
    for (let i = 0; i <= 16; i++) {
      const a = (Math.PI / 2) * (i / 16)
      dome.push([L.r1 * Math.cos(a), L.zt + L.lidH * Math.sin(a)])
    }
    add(lathe([[0, L.zt], ...dome]), "lid")
    add(lathe([[0, L.knob.z0], [L.knob.r, L.knob.z0], [L.knob.r, L.knob.z1 - 2 * k], [L.knob.r - 2 * k, L.knob.z1], [0, L.knob.z1]] as V2[]), "knob")
    const curve = new THREE.CatmullRomCurve3(L.handle.map(([x, z]) => new THREE.Vector3(x, 0, z)))
    add(sweepEllipse(curve, { a: L.grip, b: L.grip * 1.4, binormal: new THREE.Vector3(0, 1, 0), tubular: 64, radial: 20 }), "handle")
    if (L.spoutAxis) {
      const { from, to, r0, r1 } = L.spoutAxis
      const len = Math.hypot(to[0] - from[0], to[1] - from[1])
      const g = lathe([[0, 0], [r0, 0], [r1, len], [0, len]] as V2[], Math.PI * 2, 32)
      g.rotateY(Math.atan2(to[0] - from[0], to[1] - from[1]))
      g.translate(from[0], 0, from[1])
      add(g, "spout")
    }
    if (L.zb > 4 * k) {
      const sw = new THREE.BoxGeometry(16 * k, 3 * k, Math.min(6 * k, L.zb * 0.5))
      sw.translate(0, -L.rb, L.zb / 2)
      add(sw, "switch")
    }

    this.hand.position.set(this.handX(L), 0, 0)
    this.hand.visible = s.showHand

    this.clear(this.marks)
    if (s.step === 2 || s.step === 3) this.drawCentroid(L)
    if (s.step >= 4) this.drawScale(L)
    this.drawFailures(L)
    this.v.invalidate()
  }

  private handX(L: ReturnType<typeof layout>) {
    return L.xMax + 60 + HAND_BREADTH / 2
  }

  /** What turned too far looks like: said in the scene, in the destructive tone. */
  private drawFailures(L: ReturnType<typeof layout>) {
    const s = this.state
    const fail = (text: string, pos: THREE.Vector3, center: [number, number] = [0.5, 1]) => {
      const lb = label(text, pos, "border-destructive text-destructive font-sans")
      lb.center.set(...center)
      this.marks.add(lb)
    }
    // In front of the kettle in the front views, so the words sit over the outline.
    const y = s.step === 2 || s.step === 3 ? -L.width : 0
    if (knobTooBig(s)) fail(t("旋钮比壶盖还大：细节成了次级体块，层级乱了", "The knob is bigger than the lid: a detail has become a secondary mass"), new THREE.Vector3(0, y, L.knob.z1 + 8 * L.k))
    if (s.step === 1 && s.m.share[1] < PRIMARY_MIN)
      fail(
        t(`主体只占轮廓 ${Math.round(s.m.share[1] * 100)}%：次级体块抢了主体，显得笨重`, `The body is only ${Math.round(s.m.share[1] * 100)}% of the outline: the secondary masses crowd it`),
        new THREE.Vector3(0, y, L.top + 10 * L.k),
      )
    if (s.step < 4 && L.opening < HAND_BREADTH) {
      const zMax = Math.max(...L.handle.map((q) => q[1]))
      const xh = Math.max(...L.handle.map((q) => q[0]))
      fail(
        t(`把手内空 ${Math.round(L.opening)} mm：四指放不进`, `Handle opening ${Math.round(L.opening)} mm: four fingers don't fit`),
        new THREE.Vector3(xh, y, zMax + L.grip * 2),
        [0.3, 1],
      )
    }
    // Under the base: the front view is framed tight on the kettle's top.
    if (s.step === 3 && topHeavy(s)) fail(t("又高又上大下小：看起来头重脚轻", "Tall and wider at the top: it looks top-heavy"), new THREE.Vector3(0, y, -6 * L.k), [0.5, 0])
  }

  /** The visual centre of mass, a plumb line to the table, and how far the silhouette can lean either way. */
  private drawCentroid(L: ReturnType<typeof layout>) {
    const s = this.state
    const kit = this.v.kit
    const y = -L.width
    const c = new THREE.Vector3(s.m.cx, y, s.m.cz)
    const r = 5 * L.k
    const ring: THREE.Vector3[] = []
    for (let i = 0; i <= 32; i++) ring.push(new THREE.Vector3(c.x + r * Math.cos((i / 32) * Math.PI * 2), y, c.z + r * Math.sin((i / 32) * Math.PI * 2)))
    this.marks.add(line(ring, kit.sketch))
    this.marks.add(line([c.clone().add(new THREE.Vector3(-r * 1.8, 0, 0)), c.clone().add(new THREE.Vector3(r * 1.8, 0, 0))], kit.sketch))
    this.marks.add(line([c.clone().add(new THREE.Vector3(0, 0, -r * 1.8)), c.clone().add(new THREE.Vector3(0, 0, r * 1.8))], kit.sketch))
    const lb = label(t("视觉重心", "Visual centre of mass"), c.clone().add(new THREE.Vector3(r * 2.4, 0, r * 1.2)), "border-primary text-primary font-sans")
    lb.center.set(0, 1)
    this.marks.add(lb)
    // Plumb line and the base edges.
    const foot = new THREE.Vector3(c.x, y, 0)
    this.marks.add(line([c, foot], kit.construction))
    for (const sx of [-1, 1]) {
      const e = new THREE.Vector3(sx * L.rb, y, 0)
      this.marks.add(line([c, e], kit.dimension))
      const ang = sx > 0 ? s.m.tipHandle : s.m.tipSpout
      const tl = label(`${ang.toFixed(0)}°`, e.clone().lerp(c, 0.22).add(new THREE.Vector3(sx * 6 * L.k, 0, 0)), ang < 0 ? "border-destructive text-destructive" : "")
      tl.center.set(sx > 0 ? 0 : 1, 0.5)
      this.marks.add(tl)
    }
    this.marks.add(edgeLine([new THREE.Vector3(-L.rb, y, 0), new THREE.Vector3(L.rb, y, 0)], kit))
  }

  /** Height dimension and the handle's opening. */
  private drawScale(L: ReturnType<typeof layout>) {
    const kit = this.v.kit
    const y = -L.r0 - 4
    const xAt = L.xMin - 4
    this.marks.add(linearDim(kit, new THREE.Vector3(xAt, y, 0), new THREE.Vector3(xAt, y, L.height), new THREE.Vector3(-1, 0, 0), Math.max(12, L.width * 0.12), `${Math.round(L.height)} mm`))
    const zMax = Math.max(...L.handle.map((q) => q[1]))
    const xh = Math.max(...L.handle.map((q) => q[0])) - L.grip
    const opening = L.opening
    const fits = opening >= HAND_BREADTH
    // A hand-sized handle on a kettle too small for it fits the fingers, but not the kettle.
    const text = L.handleTooBig
      ? t("把手还是手的大小，壶身却放不下它：比例全变了", "Still hand-sized, but the body has no room for it: the proportions have changed")
      : fits
        ? t(`把手内空 ${Math.round(opening)} mm：四指放得进`, `Handle opening ${Math.round(opening)} mm: four fingers fit`)
        : t(`把手内空 ${Math.round(opening)} mm：四指放不进`, `Handle opening ${Math.round(opening)} mm: four fingers don't fit`)
    const lb = label(text, new THREE.Vector3(xh, -L.grip * 2, zMax + L.grip * 2), fits && !L.handleTooBig ? "font-sans text-success" : "font-sans border-destructive text-destructive")
    lb.center.set(0.5, 1)
    this.marks.add(lb)
  }

  /** A real-size hand (about 85 mm across four fingers, 180 mm long), standing with the palm to the viewer. */
  private buildHand() {
    const add = (g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g, this.skinMat)
      this.hand.add(m)
    }
    const palm = extrude(roundedRect(new THREE.Shape(), HAND_BREADTH, 26, 11), 100, { round: 8 })
    add(palm)
    const fingers: [number, number][] = [
      [-31, 64],
      [-10.5, 76],
      [10.5, 72],
      [31, 58],
    ]
    for (const [x, len] of fingers) {
      const g = new THREE.CapsuleGeometry(9, len - 18, 6, 12)
      g.rotateX(Math.PI / 2)
      g.translate(x, 0, 100 + (len - 18) / 2 - 2)
      add(g)
    }
    const thumb = new THREE.CapsuleGeometry(11, 42, 6, 12)
    thumb.rotateX(Math.PI / 2)
    thumb.rotateY(0.75)
    thumb.translate(-HAND_BREADTH / 2 - 12, -6, 62)
    add(thumb)
    const tag = label(t("真实大小的手", "A real-size hand"), new THREE.Vector3(0, -20, -6), "border-transparent bg-transparent font-sans text-muted-foreground")
    tag.center.set(0.5, 0)
    this.hand.add(tag)
    this.hand.updateMatrixWorld(true)
    this.handBox = new THREE.Box3().setFromObject(this.hand, true)
    this.hand.visible = false
  }

  dispose() {
    window.clearTimeout(this.fitTimer)
    this.v.setProjection("perspective")
    super.dispose()
    this.flatMat.dispose()
    this.skinMat.dispose()
  }
}
