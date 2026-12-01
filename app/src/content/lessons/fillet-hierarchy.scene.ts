import * as THREE from "three"
import { edgeLine, label, tag } from "@/three/build"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import { BOX, buildBox, cornerKind, GROUPS, ZEBRA_FRAG, ZEBRA_VERT, type CornerKind, type CornerMode, type EdgeGroup, type Radii } from "./fillet-hierarchy.geom"

/**
 * 6.1.2 「圆角的层级与角落」: a box-like product with three edge groups
 * (vertical edges, top loop, bottom loop), each with its own radius. The
 * learner ranks the radii, sees what forms where three filleted edges meet
 * (sphere, torus, crease, blend patch) and checks the corner in zebra
 * stripes. Build order is fixed as in practice: vertical edges first, then
 * the top and bottom loops rolling round them.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, so the lesson can jump back as well as on; the played methods (`radiusTo`, `radiiTo`,
 * `focusOn`, `showMode`, `showZebra`) act a step out without counting as the learner's own tries, and the
 * learner's methods stop a demo still turning the same radius.
 */
export type HierState = Radii & {
  step: number
  mode: CornerMode
  zebra: boolean
  patches: boolean
  /** The group being filleted on the first step: its fillet faces are highlighted. */
  focus: EdgeGroup | null
  top: CornerKind
  bottom: CornerKind
  // The learner's own tries (kept across steps).
  /** Sliders moved: 1 vertical, 2 top, 4 bottom. */
  touched: number
  /** Step 2: 1 a torus, 2 a crease made by hand. */
  bent: number
  /** Step 3: a clear ranking set by hand. */
  rankedByHand: boolean
  /** Step 4: a crease turned smooth again by hand. */
  fixedCrease: boolean
  /** Step 5: switched from rolling round to a corner blend by hand, with the top bigger. */
  blendByHand: boolean
  /** Step 6, under zebra stripes and by hand: 1 a crease seen, 2 a smooth corner seen. */
  zebraSeen: number
}

const KEY_POS = new THREE.Vector3(205, -250, 190)
const KEY_TARGET = new THREE.Vector3(0, 0, 28)
const CORNER = new THREE.Vector3(BOX.w / 2, -BOX.d / 2, BOX.h)
const CLOSE_POS = new THREE.Vector3(186, -196, 186)
const CLOSE_TARGET = new THREE.Vector3(34, -24, 42)

/** Each step's starting point. Each is where the step before ends, except the last (it starts shaded, rolling round). */
export const START: Record<number, Pick<HierState, "rv" | "rt" | "rb" | "mode" | "zebra" | "patches">> = {
  0: { rv: 1, rt: 1, rb: 1, mode: "roll", zebra: false, patches: false },
  1: { rv: 10, rt: 4, rb: 2, mode: "roll", zebra: false, patches: true },
  2: { rv: 12, rt: 12, rb: 12, mode: "roll", zebra: false, patches: true },
  3: { rv: 24, rt: 8, rb: 3, mode: "roll", zebra: false, patches: true },
  4: { rv: 10, rt: 20, rb: 3, mode: "roll", zebra: false, patches: true },
  5: { rv: 10, rt: 20, rb: 3, mode: "roll", zebra: false, patches: false },
}

const initial = (): HierState => ({
  step: 0,
  ...START[0],
  focus: null,
  top: "sharp",
  bottom: "sharp",
  touched: 0,
  bent: 0,
  rankedByHand: false,
  fixedCrease: false,
  blendByHand: false,
  zebraSeen: 0,
})

export const GROUP_NAMES: Record<EdgeGroup, string> = { rv: t("竖边", "Vertical"), rt: t("顶边", "Top"), rb: t("底边", "Bottom") }

/** The lesson's practice rule for a clear step between levels (there's no standard; see the hierarchy step). */
export const STEP_RATIO = 1.5
const same = (a: number, b: number) => Math.abs(a - b) < 0.3

/** Hierarchy check: vertical biggest, then top, then bottom, each step at least 1.5×. */
export const ranked = (r: Radii) => r.rv >= STEP_RATIO * r.rt && r.rt >= STEP_RATIO * r.rb

/**
 * How the three radii rank, worst first: the smaller group bigger than the one above it (`inverted`), two
 * groups only a little apart (`close`, looks like a slip), all three alike (`flat`, nothing leads), two alike
 * (`same`), or a clear ranking.
 */
export type Rank = { kind: "ranked" | "flat" | "same" | "close" | "inverted"; big: EdgeGroup; small: EdgeGroup }

export function rank(r: Radii): Rank {
  if (same(r.rv, r.rt) && same(r.rt, r.rb)) return { kind: "flat", big: "rv", small: "rb" }
  const pairs: [EdgeGroup, EdgeGroup][] = [
    ["rv", "rt"],
    ["rt", "rb"],
  ]
  const kindOf = ([a, b]: [EdgeGroup, EdgeGroup]) => (same(r[a], r[b]) ? "same" : r[a] < r[b] ? "inverted" : r[a] < STEP_RATIO * r[b] ? "close" : "ranked")
  for (const kind of ["inverted", "close", "same"] as const) {
    const p = pairs.find((x) => kindOf(x) === kind)
    if (p) return { kind, big: p[0], small: p[1] }
  }
  return { kind: "ranked", big: "rv", small: "rb" }
}

const withKinds = (s: HierState): HierState => ({ ...s, top: cornerKind(s.rt, s.rv, s.mode), bottom: cornerKind(s.rb, s.rv, s.mode) })
const creased = (s: HierState) => s.top === "crease" || s.bottom === "crease"

export class HierScene extends LessonScene<HierState> {
  private body = new THREE.Group()
  private zebraMat = new THREE.ShaderMaterial({
    vertexShader: ZEBRA_VERT,
    fragmentShader: ZEBRA_FRAG,
    uniforms: {
      uA: { value: new THREE.Color() },
      uB: { value: new THREE.Color() },
      uDir: { value: new THREE.Vector3(0.35, -0.3, 1).normalize() },
      uFreq: { value: 8 },
    },
  })
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0
  /** Radius tweens still running: the ranking's verdict waits for them (it would flicker through every value in between). */
  private moving = new Set<number>()
  private tween = 0

  constructor(v: Viewer, emit: (s: HierState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    this.root.add(this.body)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const g of GROUPS) this.v.tweens.cancel(g)
    this.moving.clear()
    const s = this.state
    this.state = {
      ...initial(),
      ...START[step],
      step,
      // What the learner did themselves stays done.
      touched: s.touched,
      bent: s.bent,
      rankedByHand: s.rankedByHand,
      fixedCrease: s.fixedCrease,
      blendByHand: s.blendByHand,
      zebraSeen: s.zebraSeen,
    }
    this.update({})
    if (step === 0 || step === 2) this.overview()
    else this.closeUp()
  }

  // ------------------------------------------------------------ played (the demo)

  /** Played: one group's radius runs from where it is to `r`. */
  radiusTo(which: EdgeGroup, r: number, ms = 900) {
    const g = this.gen
    const from = this.state[which]
    const id = ++this.tween
    this.moving.add(id)
    this.v.tweens.run(ms, (k) => g === this.gen && this.update({ [which]: from + (r - from) * k }), { tag: which }).then(() => {
      this.moving.delete(id)
      if (g === this.gen) this.render()
    })
  }

  /** Played: several groups at once. */
  radiiTo(r: Partial<Radii>, ms = 1000) {
    for (const g of GROUPS) if (r[g] !== undefined) this.radiusTo(g, r[g], ms)
  }

  /** Played: highlight the fillet faces of one group (or none). */
  focusOn(focus: EdgeGroup | null) {
    this.update({ focus })
  }

  /** Played: roll round in order, or a corner blend (not counted as the learner's switch). */
  showMode(mode: CornerMode) {
    this.update({ mode })
  }

  /** Played: zebra stripes on or off (not counted as the learner's switch). */
  showZebra(zebra: boolean) {
    this.update({ zebra })
  }

  // ------------------------------------------------------------ actions (the learner)

  /** The learner's radius: a demo still turning it stops. On the first step the group's faces light up. */
  setRadius(which: EdgeGroup, value: number) {
    this.v.tweens.cancel(which)
    const bit = which === "rv" ? 1 : which === "rt" ? 2 : 4
    this.learn({ [which]: value, touched: this.state.touched | bit, ...(this.state.step === 0 ? { focus: which } : {}) })
  }

  /** All three groups at once (a prediction's reveal). */
  setAll(r: number) {
    for (const g of GROUPS) this.v.tweens.cancel(g)
    this.learn({ rv: r, rt: r, rb: r })
    this.closeUp()
  }

  /** Some groups at once (a prediction's reveal). */
  setRadii(r: Partial<Radii>) {
    for (const g of GROUPS) if (r[g] !== undefined) this.v.tweens.cancel(g)
    this.learn(r)
  }

  setMode(mode: CornerMode) {
    this.learn({ mode })
  }

  setZebra(zebra: boolean) {
    this.learn({ zebra })
  }

  closeUp() {
    this.v.flyTo(CLOSE_POS.clone(), CLOSE_TARGET.clone(), 900)
  }

  overview() {
    this.v.flyTo(KEY_POS.clone(), KEY_TARGET.clone(), 800)
  }

  /** A change by the learner: notes what they've tried on this step. */
  private learn(patch: Partial<HierState>) {
    const prev = this.state
    const n = withKinds({ ...prev, ...patch })
    const tried: Partial<HierState> = {}
    if (n.step === 1) tried.bent = prev.bent | (n.top === "torus" ? 1 : 0) | (n.top === "crease" ? 2 : 0)
    if (n.step === 2 && ranked(n)) tried.rankedByHand = true
    if (n.step === 3 && creased(prev) && !creased(n)) tried.fixedCrease = true
    if (n.step === 4 && prev.mode === "roll" && n.mode === "blend" && n.rt > n.rv) tried.blendByHand = true
    if (n.step === 5 && n.zebra) tried.zebraSeen = prev.zebraSeen | (creased(n) ? 1 : n.top !== "sharp" ? 2 : 0)
    this.update({ ...patch, ...tried })
  }

  private update(patch: Partial<HierState>) {
    const n = withKinds({ ...this.state, ...patch })
    this.set({ ...patch, top: n.top, bottom: n.bottom })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    const u = this.zebraMat.uniforms
    ;(u.uA.value as THREE.Color).copy(tk.defined)
    ;(u.uB.value as THREE.Color).copy(tk.bg)

    this.clear(this.body)
    const box = buildBox(s, s.mode)
    // Geometry groups: flat faces, the top and bottom corner patches, then the vertical, top and bottom fillet
    // strips. A loop in focus lights up with its corners (that's where it turns round the vertical edges).
    const lit = (on: boolean) => (on ? kit.highlight : kit.model)
    const mats: THREE.Material[] = s.zebra
      ? Array.from({ length: 6 }, () => this.zebraMat)
      : [kit.model, lit(s.patches || s.focus === "rt"), lit(s.patches || s.focus === "rb"), ...GROUPS.map((g) => lit(s.focus === g))]
    const mesh = new THREE.Mesh(box.geometry, mats)
    mesh.userData = { kind: "face", feature: "fillet", role: "model" }
    this.body.add(mesh)
    for (const l of box.soft) this.body.add(edgeLine(l, kit, true))
    for (const l of box.sharp) this.body.add(edgeLine(l, kit))
    if (s.patches || s.zebra) for (const l of box.patch) this.body.add(edgeLine(l, kit))

    if (s.step === 0) {
      this.body.add(tag(t("竖边", "Vertical edges"), new THREE.Vector3(BOX.w / 2 + 4, -BOX.d / 2 - 4, BOX.h * 0.45)))
      this.body.add(tag(t("顶边", "Top edges"), new THREE.Vector3(15, -BOX.d / 2 - 2, BOX.h + 4)))
      this.body.add(tag(t("底边", "Bottom edges"), new THREE.Vector3(-10, -BOX.d / 2 - 4, -4)))
    } else if (s.step === 2 && s.top !== "crease") {
      if (!this.moving.size) this.addRank(s)
    } else if (s.top !== "sharp") {
      const kind = s.top
      const text =
        kind === "sphere"
          ? t(`球面 R${fmt(s.rt)}`, `Sphere R${fmt(s.rt)}`)
          : kind === "torus"
            ? t("圆环面", "Torus")
            : kind === "crease"
              ? t("折痕：顶边圆角转不过去", "Crease: the top fillet can't turn the corner")
              : t("角落过渡面", "Corner blend patch")
      const lb = label(text, CORNER.clone().add(new THREE.Vector3(8, -8, 10)), kind === "crease" ? "border-destructive text-destructive font-sans" : "font-sans")
      lb.center.set(0, 1)
      this.body.add(lb)
    }
    this.v.invalidate()
  }

  /** The hierarchy step: what the three radii say, on the front face (clear of the corners, and of the order chips on a phone). */
  private addRank(s: HierState) {
    const r = rank(s)
    const a = `${GROUP_NAMES[r.big]} R${fmt(s[r.big])}`
    const b = `${GROUP_NAMES[r.small]} R${fmt(s[r.small])}`
    const text = {
      flat: t(`三组都是 R${fmt(s.rv)}：分不出主次`, `All three R${fmt(s.rv)}: nothing leads`),
      same: t(`${a}、${b}：一样大，分不出主次`, `${a}, ${b}: the same, neither leads`),
      close: t(`${a}、${b}：只差一点，像没做准`, `${a}, ${b}: only a little apart, it looks like a slip`),
      inverted:
        r.small === "rb"
          ? t(`${b} 比${a} 大：底面缩小`, `${b} is bigger than ${a}: a smaller footprint`)
          : t(`${b} 比${a} 大：主次颠倒`, `${b} is bigger than ${a}: the ranking is upside down`),
      ranked: t("主次分明：竖边 > 顶边 > 底边", "A clear ranking: vertical > top > bottom"),
    }[r.kind]
    const bad = r.kind === "flat" || r.kind === "close" || r.kind === "inverted"
    const lb = label(text, new THREE.Vector3(10, -BOX.d / 2, BOX.h * 0.55), bad ? "border-destructive text-destructive font-sans" : "font-sans")
    this.body.add(lb)
  }

  dispose() {
    super.dispose()
    this.zebraMat.dispose()
  }
}

export const fmt = (v: number) => String(Math.round(v * 10) / 10)
