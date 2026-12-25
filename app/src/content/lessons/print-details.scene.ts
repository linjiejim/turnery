import * as THREE from "three"
import { label, line, linearDim, tag } from "@/three/build"
import type { V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import type { SurfaceRole } from "@/three/materials"
import { t } from "@/lib/i18n"
import { COUPON, FOOT, fitOf, LINE, linePositions, MOVES, PIN_SOLID, printed, SCREW, wallLines } from "./print-details.part"
import { boxOf, circle, prism, rect, solid, type Ring } from "./solids"
import { LessonScene } from "./scene"

/**
 * 4.1.3 · 4.1.4 「打印：壁厚、细节和配合间隙」: a wall as whole printed lines, a thin pin, a hole that comes out small, a
 * counterbore facing down, a peg and its gap, a hinge printed in one piece, the squashed first layer, and a test
 * piece. Everything is drawn enlarged by `K`, with real numbers on it.
 *
 * Played (docs/dev/lesson-authoring.md): `enter(step)` rebuilds the step from scratch, demos stop with `gen`.
 */
export type DetailState = {
  step: number
  wall: number
  pin: number
  /** The pin pushed sideways, 0–1. */
  shove: number
  hole: number
  /** Something going in: the screw, or the peg (0–1). */
  go: number
  membrane: boolean
  gap: number
  hingeGap: number
  angle: number
  chamfer: boolean
  eats: number
  // What the learner did themselves.
  thinned: boolean
  fused: boolean
}

const initial = (): DetailState => ({
  step: 0, wall: 1.8, pin: 6, shove: 0, hole: 3, go: 0, membrane: false, gap: 0.1, hingeGap: 0.4, angle: 0, chamfer: false, eats: 0.25, thinned: false, fused: false,
})
/** How many times enlarged each step is drawn. */
export const K = [16, 5, 6, 4, 4, 8, 14, 1]

const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["num", "go", "angle", "shove"]
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export class DetailScene extends LessonScene<DetailState> {
  private g = new THREE.Group()
  private badMat = new THREE.MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  private gen = 0

  constructor(v: Viewer, emit: (s: DetailState) => void) {
    super(v, emit, initial())
    v.setGrid(80, 10)
    this.root.add(this.g)
    this.own(() => {
      this.badMat.dispose()
      this.v.kit.setSection(null)
    })
  }

  enter(step: number) {
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const { thinned, fused } = this.state
    this.v.kit.setSection(step === 3 || step === 4 ? new THREE.Plane(new THREE.Vector3(0, 1, 0), 0) : null)
    this.set({ ...initial(), step, thinned, fused })
    const fit = (x: number, y0: number, y1: number, z0: number, z1: number, dir: THREE.Vector3) => this.v.fit(new THREE.Box3(at(-x, y0, z0), at(x, y1, z1)), { dir })
    const cut = new THREE.Vector3(-0.25, -1.4, 0.45)
    if (step === 0) fit(32, -22, 22, 0, 26, new THREE.Vector3(0.55, -0.9, 1.25))
    else if (step === 1) fit(34, -24, 24, 0, 62, new THREE.Vector3(0.6, -1.2, 0.75))
    else if (step === 2) fit(32, -26, 26, 0, 50, new THREE.Vector3(0.5, -1, 1))
    else if (step === 3) fit(34, 0, 24, 0, 46, new THREE.Vector3(-0.2, -1.4, -0.1))
    else if (step === 4) fit(34, 0, 26, 0, 76, cut)
    else if (step === 5) fit(76, -14, 14, 0, 74, new THREE.Vector3(0.18, -1.4, 0.25))
    else if (step === 6) fit(38, -10, 10, 0, 34, new THREE.Vector3(0.2, -1.4, 0.4))
    else fit(48, -16, 16, 0, 22, new THREE.Vector3(0.3, -1, 1.15))
  }

  // ------------------------------------------------------------ played

  to(key: "wall" | "pin" | "hole" | "gap" | "hingeGap" | "eats", value: number, ms = 1200, step = 0.05) {
    this.tween("num", this.state[key], value, ms, (v) => ({ [key]: Math.round(v / step) * step }) as Partial<DetailState>)
  }
  change(patch: Partial<DetailState>) {
    this.set(patch)
  }
  insert(ms = 1300) {
    this.set({ go: 0 })
    this.tween("go", 0, 1, ms, (go) => ({ go }))
  }
  shoveIt(ms = 1200) {
    this.set({ shove: 0 })
    this.tween("shove", 0, 1, ms, (shove) => ({ shove }))
  }
  swing(angle: number, ms = 1500) {
    this.tween("angle", this.state.angle, angle, ms, (v) => ({ angle: v }))
  }

  private tween(tg: string, from: number, to: number, ms: number, patch: (v: number) => Partial<DetailState>) {
    const g = this.gen
    this.v.tweens.run(ms, (k) => g === this.gen && this.set(patch(from + (to - from) * k)), { tag: tg })
  }

  /** The learner's own change. */
  pick(patch: Partial<DetailState>) {
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = { ...this.state, ...patch }
    this.set({ ...patch, thinned: s.thinned || (s.step === 0 && s.wall < LINE), fused: s.fused || (s.step === 5 && s.hingeGap < MOVES) })
    if (this.state.step === 2 || this.state.step === 4) this.insert(900)
    else if (this.state.step === 1) this.shoveIt(700)
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    this.badMat.color.copy(this.v.tokens.bad)
    this.clear(this.g)
    ;[this.walls, this.pin, this.hole, this.counterbore, this.peg, this.hinge, this.foot, this.coupon][this.state.step]?.call(this)
    this.v.invalidate()
  }

  private bad(g: THREE.Object3D) {
    g.traverse((o) => o instanceof THREE.Mesh && (o.material = this.badMat))
    this.g.add(g)
  }
  private outline(ring: Ring, z: number, mat = this.v.kit.construction) {
    this.g.add(line([...ring, ring[0]].map(([x, y]) => at(x, y, z)), mat))
  }
  /** Something drawn in XY and extruded along Z, stood up to be seen from the front: XY becomes XZ. */
  private upright(o: THREE.Object3D) {
    o.rotation.x = Math.PI / 2
    return o
  }

  /** A stretch of wall, layer on layer, made of whole lines. */
  private walls() {
    const { wall } = this.state
    const k = K[0]
    const kit = this.v.kit
    const { n, slit } = wallLines(wall)
    const half = (wall * k) / 2
    const w = (LINE * k) / 2 - 0.12
    const layer = 0.2 * k
    for (let q = 0; q < 5; q++)
      for (const y of linePositions(wall)) {
        const bead = rect(-28, 28, y * k - w, y * k + w, w - 0.05, 6)
        this.g.add(prism(bead, q * layer + 0.1, (q + 1) * layer, kit, q === 4 ? "highlight" : "model"))
      }
    this.outline(rect(-28.5, 28.5, -half, half), 5 * layer + 0.3)
    this.g.add(linearDim(kit, at(28.5, -half, 5 * layer + 0.3), at(28.5, half, 5 * layer + 0.3), at(1, 0, 0), 6, String(Math.round(wall * 100) / 100)))
    if (!n) this.g.add(label(t("比一条线还窄：切片软件直接跳过", "Narrower than one line: the slicer skips it"), at(0, 0, 8), FAIL))
    else if (slit > 0.12) this.g.add(label(t(`中间空着 ${slit.toFixed(2)} mm`, `${slit.toFixed(2)} mm left empty`), at(0, 0, 5 * layer + 4), "border-warning text-warning font-sans"))
    else this.g.add(tag(t(`正好 ${n} 条线`, `Exactly ${n} ${n === 1 ? "line" : "lines"}`), at(0, 0, 5 * layer + 4)))
  }

  /** A pin on a plate, pushed sideways: a thin one snaps at a layer near its foot. */
  private pin() {
    const { pin, shove } = this.state
    const k = K[1]
    const kit = this.v.kit
    const r = (pin * k) / 2
    this.g.add(prism(rect(-32, 32, -22, 22, 3), 0, 6, kit))
    const weak = pin < PIN_SOLID
    const snapped = weak && shove > 0.55
    const top = new THREE.Group()
    const h = 44
    const cutAt = 9
    if (snapped) this.g.add(prism(circle(0, 0, r, 40), 6, cutAt, kit, "modified"))
    const base = snapped ? cutAt : 6
    top.add(prism(circle(0, 0, r, 40), 0, 6 + h - base, kit, weak ? "modified" : "highlight"))
    // Its perimeters, seen on top; thicker ones have infill in the middle.
    const z = 6 + h - base + 0.1
    for (let i = 0; i < 2; i++) {
      const q = r - (i + 0.9) * LINE * k
      if (q > 0.8) top.add(line([...circle(0, 0, q, 40), circle(0, 0, q, 40)[0]].map(([x, y]) => at(x, y, z)), kit.construction))
    }
    if (!weak) for (let x = -r; x <= r; x += 2.6) {
      const q = r - 1.9 * LINE * k
      if (Math.abs(x) < q) top.add(line([at(x, -Math.sqrt(q * q - x * x), z), at(x, Math.sqrt(q * q - x * x), z)], kit.construction))
    }
    top.position.z = base
    const lean = snapped ? 0.2 + (shove - 0.55) * 1.9 : shove * (weak ? 0.16 : 0.03)
    top.rotation.y = lean
    if (snapped) top.position.x = r * Math.min(1, (shove - 0.55) * 3)
    this.g.add(top)
    this.g.add(line([at(-r - 20, 0, 46), at(-r - 4, 0, 46)], kit.sketch), line([at(-r - 8, 0, 48), at(-r - 4, 0, 46), at(-r - 8, 0, 44)], kit.sketch))
    this.g.add(label(`Ø${pin}`, at(0, -r - 2, 8)))
    if (snapped) this.g.add(label(t("沿着一层断开了", "Snapped along a layer"), at(10, -r, 16), FAIL))
  }

  /** The hole as drawn (dashed) and as printed, and an M3 screw that has to go through. */
  private hole() {
    const { hole, go } = this.state
    const k = K[2]
    const kit = this.v.kit
    const real = printed(hole)
    const passes = real >= SCREW
    const T = 14
    this.g.add(prism(rect(-30, 30, -24, 24, 3), 0, T, kit, "model", [{ id: "h", ring: circle(0, 0, (real * k) / 2, 48), z: 0, open: true }]))
    this.outline(circle(0, 0, (hole * k) / 2, 48), T + 0.2, kit.sketch)
    const stop = passes ? 0 : T
    const z = 40 + (stop - 40) * go
    const screw = prism(circle(0, 0, (SCREW * k) / 2 - 0.05, 40), z, z + 26, kit, !passes && go > 0.95 ? "modified" : "metal")
    const head = prism(circle(0, 0, 2.75 * k, 48), z + 26, z + 26 + 10, kit, "metal")
    this.g.add(screw, head)
    this.g.add(label(t(`画的 Ø${hole.toFixed(1)}`, `Drawn Ø${hole.toFixed(1)}`), at(-22, -18, T + 1), "border-primary text-primary"), label(t(`打出来 Ø${real.toFixed(1)}`, `Printed Ø${real.toFixed(1)}`), at(20, -18, T + 1)))
    if (go > 0.95) this.g.add(passes ? tag(t("穿过去了", "It goes through"), at(26, 0, 32)) : label(t("M3 螺钉进不去", "An M3 screw won't go in"), at(26, 0, 34), FAIL))
  }

  /** A counterbore facing the plate, cut open: its ceiling has nothing under it round the small hole. */
  private counterbore() {
    const { membrane } = this.state
    const k = K[3]
    const kit = this.v.kit
    const [R, r, c, H] = [3.4 * k, 1.7 * k, 3.5 * k, 9 * k]
    this.g.add(
      solid(
        {
          ring: rect(-30, 30, -22, 22, 2),
          z0: 0,
          z1: H,
          top: membrane ? [{ id: "hole", ring: circle(0, 0, r, 48), z: c + 1.7 }] : [{ id: "hole", ring: circle(0, 0, r, 48), z: c, open: true }],
          under: [{ id: "bore", ring: circle(0, 0, R, 64), z: c, in: membrane ? [] : [{ id: "hole", ring: circle(0, 0, r, 48), z: c }] }],
        },
        kit,
      ),
    )
    if (membrane) {
      // Only its half behind the cut, so the cut shows it in its own colour.
      const half = Array.from({ length: 33 }, (_, i) => [(R - 0.1) * Math.cos((Math.PI * i) / 32), 0.05 + (R - 0.2) * Math.sin((Math.PI * i) / 32)] as V2)
      this.g.add(prism(half, c - 0.2, c + 1.6, kit, "highlight"))
      this.g.add(tag(t("一层薄膜，搭着两边过去", "One thin skin, bridged from side to side"), at(0, 0, c - 6)))
    } else {
      // Strands round the small hole with nothing to land on.
      for (const y of [2, 7, 12]) {
        for (const s of [-1, 1]) {
          const x0 = s * Math.sqrt(Math.max(0, R * R - y * y))
          const x1 = s * Math.sqrt(Math.max(0, r * r - Math.min(y, r - 0.5) ** 2)) * (y < r ? 1 : 0.05)
          const pts = Array.from({ length: 9 }, (_, i) => at(x0 + ((x1 - x0) * i) / 8, y, c - 0.4 - 6 * (i / 8) ** 2))
          const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.45, 6, false), this.badMat)
          m.raycast = () => {}
          this.g.add(m)
        }
      }
      this.g.add(label(t("小孔这一圈悬在空中，线垂下来", "The rim of the small hole hangs in the air and droops"), at(0, 0, c - 10), FAIL))
    }
  }

  /** A peg going into its hole, cut open; the gap is on each side. */
  private peg() {
    const { gap, go } = this.state
    const k = K[4]
    const kit = this.v.kit
    const R = 5 * k
    const how = fitOf(gap)
    const H = 30
    this.g.add(solid({ ring: rect(-32, 32, -26, 26, 3), z0: 0, z1: H, top: [{ id: "h", ring: circle(0, 0, R, 64), z: 6 }] }, kit))
    const r = R - gap * k
    const down = how === "stuck" ? H - 3 : how === "tight" ? 16 : 6.2
    const z = 44 + (down - 44) * go
    // Loose: it doesn't stand straight.
    const peg = prism(circle(0, 0, r, 64), 0, 30, kit, how === "stuck" && go > 0.9 ? "modified" : "highlight")
    peg.position.z = z
    if (how === "loose") peg.rotation.y = 0.05 * go
    this.g.add(peg)
    this.g.add(label(t(`每边 ${gap.toFixed(2)}`, `${gap.toFixed(2)} per side`), at(R + 6, 0, H + 2)))
    if (go > 0.95) {
      const text = { stuck: t("放不进去", "Won't go in"), tight: t("要用力压，压进去就不动了", "Has to be pressed, and then stays put"), free: t("能进能出，滑得动", "Goes in and out, slides"), loose: t("松，会晃", "Loose: it wobbles") }[how]
      this.g.add(how === "free" ? tag(text, at(0, 0, z + 34)) : label(text, at(0, 0, z + 34), how === "stuck" ? FAIL : "border-warning text-warning font-sans"))
    }
  }

  /** The hinge printed in one go, seen end on: pin, gap and knuckle; it turns only if the gap stayed open. */
  private hinge() {
    const { hingeGap, angle } = this.state
    const k = K[5]
    const kit = this.v.kit
    const stuck = hingeGap < MOVES - 1e-6
    const [rp, ro] = [1.4 * k, 4 * k]
    const rb = rp + hingeGap * k
    const c = ro + 0.4
    const hold = (o: THREE.Object3D, z: number) => {
      this.upright(o)
      o.position.set(0, z, c)
      return o
    }
    // The fixed leaf behind carries the pin; the knuckle in front turns on it.
    const leaf = (side: 1 | -1, y: number): Ring => (side > 0 ? [[ro * 0.6, -ro], [70, -ro], [70, -ro + y], [ro * 0.6, -ro + y]] : [[-70, -ro], [-ro * 0.6, -ro], [-ro * 0.6, -ro + y], [-70, -ro + y]])
    const back = new THREE.Group()
    back.add(prism(circle(0, 0, ro, 64), -8, -1, kit), prism(leaf(1, 14), -8, -1, kit), prism(circle(0, 0, rp, 48), -1, 9, kit, "metal"))
    this.g.add(hold(back, 0))
    const front = new THREE.Group()
    const turn = stuck ? 0 : angle
    front.add(prism(circle(0, 0, ro, 64), 0, 8, kit, stuck ? "modified" : "highlight", [{ id: "b", ring: circle(0, 0, rb, 64), z: 0, open: true }]), prism(leaf(-1, 14), 0, 8, kit, stuck ? "modified" : "highlight"))
    const spin = new THREE.Group()
    spin.add(front)
    front.rotation.z = (-turn * Math.PI) / 180
    this.g.add(hold(spin, 0))
    if (stuck) {
      // Where the walls of the gap have run together.
      for (const a of [-100, -75, -20, 60, 100, 170]) {
        const p: V2 = [((rp + rb) / 2) * Math.cos((a * Math.PI) / 180), ((rp + rb) / 2) * Math.sin((a * Math.PI) / 180)]
        const blob = prism(circle(p[0], p[1], Math.max(1.1, (hingeGap * k) / 2 + 0.7), 16), 7.6, 8.6, kit)
        const h = hold(blob, 0)
        this.bad(h)
      }
    }
    this.g.add(stuck ? label(t("缝里粘住了，一掰就断", "Fused in the gap: force it and it breaks"), at(0, -9, 2 * ro + 10), FAIL) : tag(t(`缝 ${hingeGap.toFixed(2)}，转得动`, `${hingeGap.toFixed(2)} gap: it turns`), at(0, -9, 2 * ro + 10)))
  }

  /** Two neighbours on the plate: the first layer spreads and closes the gap at the bottom. */
  private foot() {
    const { chamfer } = this.state
    const k = K[6]
    const kit = this.v.kit
    const gap = (0.4 * k) / 2
    const f = FOOT * k
    const lay = 0.2 * k
    const H = 28
    const side = (s: 1 | -1): Ring => {
      // From the plate up, on the gap's side.
      const edge: V2[] = chamfer ? [[gap + 0.4 * k, 0], [gap + 0.4 * k - f * 0.6, lay], [gap, 0.5 * k + lay], [gap, H]] : [[gap - f, 0.2], [gap - f, lay], [gap, lay + 1.2], [gap, H]]
      const ring: V2[] = [...edge, [32, H], [32, 0]]
      return s > 0 ? ring.reverse() : ring.map(([x, y]) => [-x, y] as V2)
    }
    for (const s of [1, -1] as const) this.g.add(this.upright(prism(side(s), -9, 9, kit, chamfer ? "highlight" : "model")))
    this.g.add(line([at(-36, -9.2, 0.1), at(36, -9.2, 0.1)], kit.sketchDefined))
    if (!chamfer) {
      this.bad(boxOf(-1.4, 1.4, -9.3, 9.3, 0.2, lay, kit))
      this.g.add(label(t("第一层被压扁，两边粘到一起", "The first layer is squashed and the two meet"), at(0, -9, lay + 8), FAIL))
    } else this.g.add(tag(t("底边倒角，摊开也碰不到", "Chamfered at the bottom: it spreads without touching"), at(0, -9, H + 5)))
    this.g.add(linearDim(kit, at(-gap, -9.2, H), at(gap, -9.2, H), at(0, 0, 1), chamfer ? 12 : 5, "0.4"))
  }

  /** Six pegs, six gaps: which come loose on this printer. */
  private coupon() {
    const { eats } = this.state
    const kit = this.v.kit
    const x = (i: number) => (i - 2.5) * 14
    this.g.add(solid({ ring: rect(-46, 46, -12, 12, 3), z0: 0, z1: 6, top: COUPON.map((_, i) => ({ id: "h", ring: circle(x(i), 0, 5, 40), z: 0, open: true })) }, kit))
    COUPON.forEach((g, i) => {
      const free = g > eats + 1e-9
      const role: SurfaceRole = free ? "highlight" : "modified"
      const lift = free ? 7 : 0
      this.g.add(prism(circle(x(i), 0, 5 - Math.max(0.12, g), 40), lift, 8 + lift, kit, role))
      this.g.add(label(g.toFixed(1), at(x(i), -12, 6.5), free ? "border-primary text-primary" : "border-warning text-warning"))
    })
  }
}
