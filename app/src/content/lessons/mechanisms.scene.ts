import * as THREE from "three"
import { label, line, linearDim, tag } from "@/three/build"
import type { V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import type { SurfaceRole } from "@/three/materials"
import { t } from "@/lib/i18n"
import { centreDistance, FOUR, fourBar, gear, gearRing, jamAngle, MODULE, rackRing, rackTravel, sliderAt, spacing, stopAngle, stroke, turnsFully, type Bars } from "./mechanisms.part"
import { boxOf, circle, prism, rect, type Pocket, type Ring } from "./solids"
import { LessonScene } from "./scene"

/**
 * 2.2.2 「典型机构」: a hinge and a slide, each with one freedom left and a stop it needs; a slider-crank, a four-bar, a
 * gear pair and a rack, all moving by their own geometry (mechanisms.part.ts); and linkages with no, one and two
 * degrees of freedom. Everything lies flat and is seen from above at an angle.
 *
 * Played (docs/dev/lesson-authoring.md): `enter(step)` rebuilds the step from scratch, demos stop with `gen`.
 */
export type MechState = {
  step: number
  /** What drives the step: the crank's or pinion's angle, degrees (it may go past 360). */
  turn: number
  /** The hinge's and the slide's stop. */
  limited: boolean
  slide: number
  r: number
  rod: number
  crank: number
  z1: number
  z2: number
  /** Centre distance off its right value, mm. */
  off: number
  bars: 3 | 4 | 5
  /** The five-bar's second, undriven angle. */
  loose: number
  // What the learner did themselves.
  ranThrough: boolean
  jammed: boolean
  rocked: boolean
  misplaced: boolean
}

const initial = (): MechState => ({
  step: 0, turn: 20, limited: true, slide: 0, r: 18, rod: 56, crank: 18, z1: 18, z2: 36, off: 0, bars: 4, loose: 0,
  ranThrough: false, jammed: false, rocked: false, misplaced: false,
})

export const HINGE_MAX = 120
export const TRAVEL = 44
export const barsOf = (s: MechState): Bars => ({ ...FOUR, crank: s.crank })

const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["turn", "num", "off", "slide"]
const T = 5
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const rad = THREE.MathUtils.degToRad

/** A bar's outline: rounded ends around p and q. */
function barRing(p: V2, q: V2, w = 5.5): Ring {
  const a = Math.atan2(q[1] - p[1], q[0] - p[0])
  const end = (c: V2, from: number) => Array.from({ length: 13 }, (_, i) => [c[0] + w * Math.cos(from + (Math.PI * i) / 12), c[1] + w * Math.sin(from + (Math.PI * i) / 12)] as V2)
  return [...end(q, a - Math.PI / 2), ...end(p, a + Math.PI / 2)]
}

export class MechScene extends LessonScene<MechState> {
  private g = new THREE.Group()
  private badMat = new THREE.MeshBasicMaterial()
  private gen = 0

  constructor(v: Viewer, emit: (s: MechState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.root.add(this.g)
    this.own(() => this.badMat.dispose())
  }

  enter(step: number) {
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const { ranThrough, jammed, rocked, misplaced } = this.state
    this.set({ ...initial(), step, turn: [20, 0, 40, 60, 0, 0, 70][step], ranThrough, jammed, rocked, misplaced })
    const fit = (x0: number, x1: number, y0: number, y1: number, z = 20) => this.v.fit(new THREE.Box3(at(x0, y0, 0), at(x1, y1, z)), { dir: new THREE.Vector3(0.25, -0.9, 1.25) })
    if (step === 0) fit(-60, 60, -26, 62, 24)
    else if (step === 1) fit(-62, 84, -28, 28, 30)
    else if (step === 2) fit(-34, 96, -30, 30, 20)
    else if (step === 4) fit(-22, 94, -46, 42, 14)
    else if (step === 5) fit(-86, 86, -26, 42, 16)
    else fit(-34, 78, -30, 52, 20)
  }

  // ------------------------------------------------------------ played

  turnTo(turn: number, ms: number) {
    this.tween("turn", this.state.turn, turn, ms, (v) => ({ turn: v }))
  }
  slideTo(slide: number, ms = 1200) {
    this.tween("slide", this.state.slide, slide, ms, (v) => ({ slide: v }))
  }
  free(limited: boolean) {
    this.set({ limited })
  }
  change(patch: Partial<MechState>) {
    this.set(patch)
  }
  to(key: "rod" | "crank" | "off" | "loose", value: number, ms = 1000) {
    this.tween(key === "off" ? "off" : "num", this.state[key], value, ms, (v) => ({ [key]: Math.round(v * 10) / 10 }) as Partial<MechState>)
  }

  private tween(tg: string, from: number, to: number, ms: number, patch: (v: number) => Partial<MechState>) {
    const g = this.gen
    this.v.tweens.run(ms, (k) => g === this.gen && this.set(patch(from + (to - from) * k)), { tag: tg })
  }

  /** The learner's own change: demos stop, and what went wrong is noted. */
  pick(patch: Partial<MechState>) {
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = { ...this.state, ...patch }
    this.set({
      ...patch,
      ranThrough: s.ranThrough || (s.step === 0 && !s.limited && s.turn > HINGE_MAX) || (s.step === 1 && !s.limited && s.slide > TRAVEL),
      jammed: s.jammed || (s.step === 2 && s.rod < s.r),
      rocked: s.rocked || (s.step === 3 && !turnsFully(barsOf(s))),
      misplaced: s.misplaced || (s.step === 4 && spacing(s.z1, s.z2, s.off) !== "ok"),
    })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    this.badMat.color.copy(this.v.tokens.bad)
    this.clear(this.g)
    ;[this.hinge, this.slideway, this.sliderCrank, this.linkage, this.gears, this.rack, this.counting][this.state.step]?.call(this)
    this.v.invalidate()
  }

  private bar(p: V2, q: V2, z: number, role: SurfaceRole, w?: number) {
    const holes: Pocket[] = [p, q].map((c, i) => ({ id: `h${i}`, ring: circle(c[0], c[1], 2, 20), z, open: true }))
    this.g.add(prism(barRing(p, q, w), z, z + T, this.v.kit, role, holes))
  }
  private pin([x, y]: V2, z0: number, z1: number, r = 2) {
    this.g.add(prism(circle(x, y, r, 20), z0, z1, this.v.kit, "metal"))
  }
  /** A fixed pivot: a post with a wide foot. */
  private post([x, y]: V2, top: number) {
    this.g.add(prism(circle(x, y, 8, 32), 0, top, this.v.kit, "modelDark"))
  }
  private red(ring: Ring, z0: number, z1: number) {
    const g = prism(ring, z0, z1, this.v.kit)
    g.traverse((o) => o instanceof THREE.Mesh && (o.material = this.badMat))
    this.g.add(g)
  }

  /** One turn left; the wall it must not go through. */
  private hinge() {
    const { turn, limited } = this.state
    const kit = this.v.kit
    const a = limited ? Math.min(turn, HINGE_MAX) : turn
    this.g.add(prism(rect(-58, 58, -24, 62, 4), 0, 5, kit))
    this.post([0, 0], 10)
    const tip: V2 = [50 * Math.cos(rad(a)), 50 * Math.sin(rad(a))]
    const through = a > HINGE_MAX + 1
    this.bar([0, 0], tip, 10, through ? "modified" : "highlight", 7)
    this.pin([0, 0], 8, 20, 3)
    // The wall stands just past the last safe angle.
    const w0 = rad(HINGE_MAX + 9)
    const p = (r: number, s: number): V2 => [r * Math.cos(w0) - s * Math.sin(w0), r * Math.sin(w0) + s * Math.cos(w0)]
    const wall = [p(20, 0), p(62, 0), p(62, 7), p(20, 7)]
    if (through) this.red(wall, 5, 20)
    else this.g.add(prism(wall, 5, 20, kit, "modelDark"))
    const arc = Array.from({ length: 41 }, (_, i) => at(34 * Math.cos(rad((a * i) / 40)), 34 * Math.sin(rad((a * i) / 40)), 16))
    if (a > 2) this.g.add(line(arc, kit.sketch))
    this.g.add(through ? label(t("没设限位：转进了挡板里", "No stop set: it turns into the wall"), at(-34, 52, 24), FAIL) : tag(`${Math.round(a)}°`, at(38 * Math.cos(rad(a / 2)), 38 * Math.sin(rad(a / 2)), 18)))
  }

  /** One slide left; the rail it must not leave. */
  private slideway() {
    const { slide, limited } = this.state
    const kit = this.v.kit
    const x = -36 + (limited ? Math.min(slide, TRAVEL + 0) : slide)
    this.g.add(boxOf(-60, 34, -16, 16, 0, 6, kit), boxOf(-60, 34, -16, -11, 6, 14, kit), boxOf(-60, 34, 11, 16, 6, 14, kit), boxOf(-60, 34, -16, -7, 14, 18, kit), boxOf(-60, 34, 7, 16, 14, 18, kit))
    const off = x + 18 > 36
    this.g.add(boxOf(x - 18, x + 18, -10.6, 10.6, 6.2, 13.7, kit, off ? "modified" : "highlight"), boxOf(x - 18, x + 18, -6.6, 6.6, 13.7, 26, kit, off ? "modified" : "highlight"))
    this.g.add(line([at(-54, -22, 0.3), at(26, -22, 0.3)], kit.path))
    this.g.add(off ? label(t("没设行程：滑出导轨，还停在半空", "No travel set: off the rail, hanging in the air"), at(x - 24, 0, 36), FAIL) : tag(t(`走了 ${Math.round(slide)} mm`, `${Math.round(slide)} mm along`), at(x, 0, 32)))
  }

  private sliderCrank() {
    const { turn, r, rod } = this.state
    const kit = this.v.kit
    const jam = jamAngle(r, rod)
    // A rod too short stops the crank where it gives out.
    const m = ((turn % 360) + 360) % 360
    const stuck = jam !== null && m > jam && m < 180 - jam
    const a = jam !== null && m > jam ? jam : turn
    const x = sliderAt(a, r, rod) ?? 0
    const A: V2 = [r * Math.cos(rad(a)), r * Math.sin(rad(a))]
    this.post([0, 0], 5)
    this.g.add(prism(circle(0, 0, r + 6, 64), 5, 9, kit, "highlight"))
    this.g.add(boxOf(r + 9, 104, -13, -10, 0, 7, kit, "modelDark"), boxOf(r + 9, 104, 10, 13, 0, 7, kit, "modelDark"))
    this.g.add(boxOf(x - 9, x + 9, -9.6, 9.6, 0.4, 4.8, kit, "model"))
    this.bar(A, [x, 0], 9.4, stuck || jam !== null ? "modified" : "model")
    this.pin(A, 9, 17)
    this.pin([x, 0], 4.8, 17)
    this.pin([0, 0], 9, 13, 3)
    const [x0, x1] = [rod - r, rod + r]
    if (jam === null) this.g.add(linearDim(kit, at(x0, -13, 0.2), at(x1, -13, 0.2), at(0, -1, 0), 10, t(`行程 ${stroke(r)}`, `Stroke ${stroke(r)}`)))
    else this.g.add(label(t(`连杆比曲柄短：转到 ${Math.round(jam)}° 就卡住`, `Rod shorter than the crank: it jams at ${Math.round(jam)}°`), at(20, 26, 20), FAIL))
  }

  /** The four-bar at the crank's angle, or as far as it gets. */
  private linkage() {
    const s = this.state
    const kit = this.v.kit
    const b = barsOf(s)
    const full = turnsFully(b)
    const stop = full ? null : stopAngle(b)
    const m = s.turn % 360
    const a = stop !== null && m > stop ? stop - 0.6 : s.turn
    const p = fourBar(a, b)
    if (!p) return
    this.frame(b.ground)
    this.bar([0, 0], p.a, 10, "highlight")
    this.bar(p.a, p.b, 15.4, "model")
    this.bar([b.ground, 0], p.b, 10, full ? "model" : "modified")
    for (const j of [p.a, p.b]) this.pin(j, 10, 22)
    this.pin([0, 0], 5, 17)
    this.pin([b.ground, 0], 5, 17)
    // The path of the rocker's end, over the crank's whole range.
    const path: THREE.Vector3[] = []
    for (let q = 0; q <= 360; q += 4) {
      const f = fourBar(q + 90, b)
      if (f) path.push(at(f.b[0], f.b[1], 22.5))
      else break
    }
    if (path.length > 2) this.g.add(line(path, kit.path))
    this.g.add(tag(t(`曲柄 ${s.crank}`, `Crank ${s.crank}`), at(p.a[0] / 2, p.a[1] / 2, 18)))
    if (stop !== null) this.g.add(label(t("转不满一圈，只能来回摆", "It can't go all the way round, only rock"), at(24, 58, 20), FAIL))
  }

  private frame(ground: number) {
    this.g.add(prism(rect(-10, ground + 10, -10, 10, 9), 0, 3, this.v.kit, "modelDark"))
    this.post([0, 0], 10)
    this.post([ground, 0], 10)
  }

  private gears() {
    const { turn, z1, z2, off } = this.state
    const kit = this.v.kit
    const right = centreDistance(z1, z2)
    const d = right + off
    const how = spacing(z1, z2, off)
    const near = how === "near"
    const far = how === "far"
    const one = prism(gearRing(z1), 0, 8, kit, "highlight", [{ id: "bore", ring: circle(0, 0, 4, 28), z: 0, open: true }])
    one.rotation.z = rad(turn)
    const two = prism(gearRing(z2), 0, 8, kit, near || far ? "modified" : "model", [{ id: "bore", ring: circle(0, 0, 5, 28), z: 0, open: true }])
    // Its gap faces the first gear's tooth at turn 0; once out of reach it stays where it was.
    two.rotation.z = Math.PI + Math.PI / z2 - (far ? 0 : rad((turn * z1) / z2))
    two.position.x = d
    this.g.add(one, two)
    this.pin([0, 0], 0, 14, 3.6)
    this.pin([d, 0], 0, 14, 4.6)
    // Pitch circles: they roll on each other.
    for (const [x, z] of [[0, z1], [d, z2]] as const) {
      const c = circle(x, 0, gear(z).rp, 72)
      this.g.add(line([...c, c[0]].map(([u, v]) => at(u, v, 8.3)), kit.construction))
    }
    // A mark on each, to count turns by.
    const mark = (x: number, r: number, a: number) => this.g.add(prism(circle(x + r * Math.cos(a), r * Math.sin(a), 1.6, 16), 8, 9, kit, "modelDark"))
    mark(0, gear(z1).rf - 3, rad(turn) + 0.001)
    mark(d, gear(z2).rf - 4, two.rotation.z - Math.PI / z2)
    this.g.add(linearDim(kit, at(0, 0, 14), at(d, 0, 14), at(0, -1, 0), gear(z2).ra + 6, t(`中心距 ${(Math.round(d * 10) / 10).toString()}`, `Centers ${(Math.round(d * 10) / 10).toString()}`)))
    if (near) this.g.add(label(t("太近：齿顶进了齿里", "Too close: teeth run into teeth"), at(gear(z1).rp, 18, 22), FAIL))
    if (far) this.g.add(label(t("太远：带不动，还会打滑", "Too far: it slips and won't drive"), at(gear(z1).rp, 18, 22), FAIL))
  }

  private rack() {
    const { turn, z1 } = this.state
    const kit = this.v.kit
    const g = gear(z1)
    // Pinion above, rack below; a pinion turning by +a drives the rack by +rp·a.
    const pinion = prism(gearRing(z1), 0, 8, kit, "highlight", [{ id: "bore", ring: circle(0, 0, 4, 28), z: 0, open: true }])
    pinion.rotation.z = rad(turn) - Math.PI / 2
    pinion.position.y = g.rp
    this.g.add(pinion)
    this.pin([0, g.rp], 0, 14, 3.6)
    const move = rad(turn) * g.rp
    const p = Math.PI * MODULE
    const rack = prism(rackRing(-11 * p, 11 * p, 10), 0, 8, kit)
    rack.position.x = move - rackTravel(z1) / 2
    // Teeth line up with the pinion whatever its tooth count.
    rack.position.x += (((rackTravel(z1) / 2) % p) + p) % p
    this.g.add(rack)
    const from = -rackTravel(z1) / 2
    this.g.add(linearDim(kit, at(from, -14, 0.2), at(from + rackTravel(z1), -14, 0.2), at(0, -1, 0), 8, t(`一圈走 ${rackTravel(z1).toFixed(1)}`, `One turn: ${rackTravel(z1).toFixed(1)}`)))
    this.g.add(tag(`${Math.round(turn)}°`, at(0, g.rp, 18)))
  }

  /** Three bars hold still, four move one way, five need two drives. */
  private counting() {
    const { bars, turn, loose } = this.state
    if (bars === 3) {
      const top: V2 = [22, 40]
      this.frame(60)
      this.bar([0, 0], top, 10, "model")
      this.bar([60, 0], top, 15.4, "model")
      this.pin(top, 10, 22)
    } else if (bars === 4) {
      const p = fourBar(turn, { ...FOUR, crank: 18 })
      if (!p) return
      this.frame(FOUR.ground)
      this.bar([0, 0], p.a, 10, "highlight")
      this.bar(p.a, p.b, 15.4, "model")
      this.bar([FOUR.ground, 0], p.b, 10, "model")
      for (const j of [p.a, p.b]) this.pin(j, 10, 22)
    } else {
      this.frame(60)
      const A: V2 = [28 * Math.cos(rad(110)), 28 * Math.sin(rad(110))]
      const pose = (free: number, role: SurfaceRole, solid = true) => {
        const C: V2 = [60 + 28 * Math.cos(rad(70 + free)), 28 * Math.sin(rad(70 + free))]
        // The top joint: two bars of 48 from A and C.
        const [dx, dy] = [C[0] - A[0], C[1] - A[1]]
        const d = Math.hypot(dx, dy)
        const h = Math.sqrt(Math.max(0, 48 * 48 - (d * d) / 4))
        const B: V2 = [(A[0] + C[0]) / 2 - (dy * h) / d, (A[1] + C[1]) / 2 + (dx * h) / d]
        this.bar(A, B, 15.4, role)
        this.bar(C, B, 10, role)
        this.bar([60, 0], C, 15.4, role)
        if (solid) for (const j of [A, B, C]) this.pin(j, 10, 22)
      }
      this.bar([0, 0], A, 10, "highlight")
      for (const f of [-38, 30]) pose(f, "ghost", false)
      pose(loose, "modified")
    }
    this.pin([0, 0], 5, 17)
    this.pin([60, 0], 5, 21)
    if (bars === 3) this.g.add(label(t("剩 0 个：搭死了，动不了", "0 left: a rigid frame"), at(26, 54, 20), FAIL))
    else if (bars === 4) this.g.add(tag(t("剩 1 个：转一根，全跟着动", "1 left: turn one, all follow"), at(26, 56, 20)))
    else this.g.add(label(t("剩 2 个：左边不动，右边还会晃", "2 left: hold the left, the right still flops"), at(8, 80, 20), FAIL))
  }
}
