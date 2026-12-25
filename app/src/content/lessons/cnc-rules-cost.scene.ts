import * as THREE from "three"
import { face, label, line, linearDim, tag } from "@/three/build"
import { lathe, type V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { drillPoint, tintTool, tool, toolMats } from "./cnc-tool"
import { partSpec, pocketRing } from "./cnc-tool-access.part"
import { circle, prism, rect, solid, walls, type SolidSpec } from "./solids"
import { LessonScene } from "./scene"

/**
 * 4.2.3 · 4.2.4 「CNC 的比例、公差与成本」: a slot, a hole, a wall and a thread, each cut open and pushed past its
 * proportion; a bearing plate with every size held tight, or only the one that matters; the ridges a
 * ball-end cutter leaves (real geometry: R − √(R² − (s/2)²)); and the part of 「刀具够不够得着」 before and after.
 *
 * Played (docs/dev/lesson-authoring.md): `enter(step)` rebuilds the step from scratch, demos stop with `gen`.
 */
export type Tight = "none" | "fit" | "all"
export type RulesState = {
  step: number
  /** Slot width and depth. */
  w: number
  depth: number
  /** Hole diameter and depth. */
  d: number
  hole: number
  /** Wall thickness, and what it is made of. */
  wall: number
  plastic: boolean
  /** Thread length on an M6, and whether the plain end below it is left. */
  thread: number
  relief: boolean
  tight: Tight
  /** Distance between the ball-end cutter's passes. */
  pitch: number
  after: boolean
  // What the learner pushed too far themselves.
  brokeSlot: boolean
  brokeHole: boolean
  brokeWall: boolean
}

/** Limits, all from Protolabs Network's (Hubs) CNC guide: see cnc-rules-cost.tsx. */
export const SLOT_RATIO = 4
export const HOLE_EASY = 4
export const HOLE_TYPICAL = 10
export const WALL = { metal: { good: 0.8, min: 0.5 }, plastic: { good: 1.5, min: 1 } }
export const M = 6
export const THREAD_MAX = 3 * M
export const THREAD_MIN = 1.5 * M
export const PLAIN = 1.5 * M

export const wallLimits = (s: RulesState) => (s.plastic ? WALL.plastic : WALL.metal)
/** Ridge between two passes of a ball of radius r, `s` apart. */
export const BALL_R = 5
export const ridge = (s: number, r = BALL_R) => r - Math.sqrt(r * r - (s / 2) ** 2)
/** The milled face is this wide: how many passes it takes. */
export const FACE = 48
export const passes = (s: number) => Math.ceil(FACE / s)

/** The bearing plate's sizes: where each label sits; only the bore's holds the bearing. */
export const DIMS: { id: string; text: () => string; at: [number, number, number] }[] = [
  { id: "bore", text: () => "Ø26", at: [0, -14, 16] },
  { id: "length", text: () => "90", at: [0, -34, 0] },
  { id: "width", text: () => "60", at: [54, 0, 0] },
  { id: "height", text: () => "16", at: [48, -32, 8] },
  { id: "pitch", text: () => t("孔距 70", "Pitch 70"), at: [30, 27, 16] },
  { id: "hole", text: () => "Ø5.5", at: [-35, 21, 17] },
  { id: "depth", text: () => t("沉深 7", "7 deep"), at: [22, -4, 17] },
  { id: "corner", text: () => "R6", at: [-45, -30, 17] },
]
export const tightCount = (m: Tight) => (m === "none" ? 0 : m === "fit" ? 1 : DIMS.length)

const initial = (): RulesState => ({
  step: 0, w: 10, depth: 20, d: 5, hole: 20, wall: 2, plastic: false, thread: 12, relief: true, tight: "none", pitch: 6, after: false,
  brokeSlot: false, brokeHole: false, brokeWall: false,
})

const H = 60
const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["demo", "demo2"]

export class RulesScene extends LessonScene<RulesState> {
  private g = new THREE.Group()
  private badMat = new THREE.MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  /** The cutter stays whole where the part is cut open. */
  private mats = toolMats()
  private gen = 0

  constructor(v: Viewer, emit: (s: RulesState) => void) {
    super(v, emit, initial())
    v.setGrid(80, 10)
    this.root.add(this.g)
    this.own(() => {
      this.badMat.dispose()
      for (const m of Object.values(this.mats)) m.dispose()
      this.v.kit.setSection(null)
    })
  }

  enter(step: number) {
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const { brokeSlot, brokeHole, brokeWall } = this.state
    this.v.kit.setSection(step <= 3 ? new THREE.Plane(new THREE.Vector3(0, 1, 0), 0) : null)
    this.set({ ...initial(), step, brokeSlot, brokeHole, brokeWall })
    const box = (x: number, y0: number, y1: number, z0: number, z1: number) => new THREE.Box3(new THREE.Vector3(-x, y0, z0), new THREE.Vector3(x, y1, z1))
    const cut = new THREE.Vector3(-0.35, -1.4, 0.42)
    if (step === 0) this.v.fit(box(40, 0, 20, 0, 100), { dir: cut })
    else if (step === 1) this.v.fit(box(40, 0, 20, 0, 100), { dir: cut })
    else if (step === 2) this.v.fit(box(26, 0, 16, 0, 34), { dir: new THREE.Vector3(-0.3, -1.4, 0.6) })
    else if (step === 3) this.v.fit(box(24, 0, 14, 4, 60), { dir: cut })
    else if (step === 4) this.v.fit(box(48, -34, 30, 0, 42), { dir: new THREE.Vector3(0.35, -1, 1.05) })
    else if (step === 5) this.v.fit(box(26, -14, 14, 6, 42), { dir: new THREE.Vector3(0.25, -1.4, 0.5) })
    else this.v.fit(box(52, -32, 32, -6, 40), { dir: new THREE.Vector3(0.7, -1.15, 0.85) })
  }

  /** Played: move one number to a value. */
  to<K extends "depth" | "w" | "d" | "hole" | "wall" | "thread" | "pitch">(key: K, value: number, ms = 1300, step = 0.5) {
    const g = this.gen
    const from = this.state[key]
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ [key]: Math.round((from + (value - from) * k) / step) * step } as Partial<RulesState>), { tag: "demo" })
  }

  /** Played: switch something without recording it. */
  show(patch: Partial<RulesState>) {
    this.set(patch)
  }

  /** The learner's own change: it stops the demo, and notes what was pushed too far. */
  pick(patch: Partial<RulesState>) {
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = { ...this.state, ...patch }
    this.set({
      ...patch,
      brokeSlot: s.brokeSlot || (s.step === 0 && s.depth > SLOT_RATIO * s.w),
      brokeHole: s.brokeHole || (s.step === 1 && s.hole > HOLE_TYPICAL * s.d),
      brokeWall: s.brokeWall || (s.step === 2 && s.wall < wallLimits(s).min),
    })
  }

  protected render() {
    this.badMat.color.copy(this.v.tokens.bad)
    tintTool(this.mats, this.v.kit)
    this.clear(this.g)
    ;[this.slot, this.drilled, this.thinWall, this.threaded, this.tolerance, this.finish, this.beforeAfter][this.state.step]?.call(this)
    this.v.invalidate()
  }

  private block(spec: Partial<SolidSpec> & { hx: number; hy: number; z1: number }, lit: string[]) {
    const { hx, hy, ...rest } = spec
    this.g.add(solid({ ring: rect(-hx, hx, -hy, hy), z0: 0, ...rest }, this.v.kit, (id) => (lit.includes(id) ? "highlight" : "model")))
  }

  /** A dimension standing on the cut face. */
  private upright(x: number, z0: number, z1: number, off: number, text: string) {
    this.g.add(linearDim(this.v.kit, new THREE.Vector3(x, -0.1, z0), new THREE.Vector3(x, -0.1, z1), new THREE.Vector3(1, 0, 0), off, text))
  }

  private slot() {
    const { w, depth } = this.state
    const kit = this.v.kit
    const z = H - depth
    this.block({ hx: 40, hy: 20, z1: H, top: [{ id: "cut", ring: rect(-w / 2, w / 2, -14, 14, w / 2 - 0.05), z }] }, ["cut"])
    const deep = depth > SLOT_RATIO * w
    const d = w - 1
    const cutter = tool(kit, { d, out: depth + 5, holder: 11, mats: this.mats, bend: deep ? new THREE.Vector2(-Math.min(3.5, (0.06 * depth) / w + 0.4), 0) : undefined })
    cutter.position.set(deep ? 0.5 : 0, 14 - w / 2, z)
    this.g.add(cutter)
    this.upright(-w / 2, z, H, -12, String(depth))
    this.g.add(linearDim(kit, new THREE.Vector3(-w / 2, -0.1, z), new THREE.Vector3(w / 2, -0.1, z), new THREE.Vector3(0, 0, 1), -5, String(w)))
    if (deep) this.g.add(label(t(`深是宽的 ${(depth / w).toFixed(1)} 倍：刀够不稳，切屑也排不出来`, `${(depth / w).toFixed(1)}× as deep as wide: the tool wavers and chips can't get out`), new THREE.Vector3(8, 0, H + 34), FAIL))
  }

  private drilled() {
    const { d, hole } = this.state
    const kit = this.v.kit
    const z = H - hole
    const r = d / 2
    this.block({ hx: 40, hy: 20, z1: H, top: [{ id: "cut", ring: circle(0, 0, r), z, open: true }] }, ["cut"])
    // The drill's point leaves a cone at the bottom.
    this.g.add(face(lathe([[r, z], [0, z - drillPoint(d)]], Math.PI * 2, 48), kit, { role: "highlight" }))
    const k = hole / d
    const far = k > HOLE_TYPICAL
    // Drawn part of the way out, so the hole and its cone show; one that is too long is drawn at the bottom, wandering.
    const lift = far ? 0.2 : hole * 0.45
    const drill = tool(kit, { kind: "drill", d: d - 0.3, out: hole + drillPoint(d) + 6, holder: 9, mats: this.mats, bend: far ? new THREE.Vector2(-1.2, 0) : undefined })
    drill.position.set(far ? 0.3 : 0, 0.05, z - drillPoint(d) + lift)
    this.g.add(drill)
    this.upright(-r, z, H, -12, String(hole))
    this.g.add(label(`Ø${d}`, new THREE.Vector3(r + 8, 0, H + 3)))
    // Marks down the hole at 4 and 10 diameters.
    for (const [m, text] of [[HOLE_EASY, t("4 倍直径", "4 × diameter")], [HOLE_TYPICAL, t("10 倍直径", "10 × diameter")]] as const) {
      const zm = H - m * d
      if (zm < 1) continue
      this.g.add(line([new THREE.Vector3(r, -0.1, zm), new THREE.Vector3(24, -0.1, zm)], kit.construction))
      this.g.add(label(text, new THREE.Vector3(31, 0, zm), "font-sans"))
    }
    if (far) this.g.add(label(t(`深是直径的 ${k.toFixed(1)} 倍：要专门的深孔钻`, `${k.toFixed(1)} diameters deep: needs a special deep-hole drill`), new THREE.Vector3(6, 0, H + 34), FAIL))
  }

  /** The rib between two pockets, bowed away from the cutter once it is too thin. */
  private thinWall() {
    const s = this.state
    const kit = this.v.kit
    const lim = wallLimits(s)
    const [z0, z1] = [6, 28]
    const spec = { hx: 26, hy: 16, z1, top: [{ id: "floor", ring: rect(-22, 22, -13, 13, 3), z: z0 }] }
    this.block(spec, [])
    const bow = s.wall >= lim.good ? 0 : s.wall >= lim.min ? 0.5 : 2.2
    const steps = 14
    const ribs = 26
    // The rib as a skin over (y, z), both sides and the top, displaced along x.
    const off = (y: number, z: number) => {
      const u = (z - z0) / (z1 - z0)
      return bow * u * u * (0.75 + 0.25 * Math.sin(y * 1.1))
    }
    const pos: number[] = []
    const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d)
    const P = (side: number, i: number, j: number) => {
      const y = -13 + (26 * i) / ribs
      const z = z0 + ((z1 - z0) * j) / steps
      return [(side * s.wall) / 2 + off(y, z), y, z]
    }
    for (let i = 0; i < ribs; i++) {
      for (let j = 0; j < steps; j++) {
        quad(P(1, i, j), P(1, i + 1, j), P(1, i + 1, j + 1), P(1, i, j + 1))
        quad(P(-1, i + 1, j), P(-1, i, j), P(-1, i, j + 1), P(-1, i + 1, j + 1))
      }
      quad(P(-1, i, steps), P(1, i, steps), P(1, i + 1, steps), P(-1, i + 1, steps))
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
    geo.computeVertexNormals()
    this.g.add(face(geo, kit, { role: bow > 1 ? "modified" : "highlight", edges: 40 }))
    const cutter = tool(kit, { d: 8, out: 26, holder: 0, mats: this.mats })
    cutter.position.set(-s.wall / 2 - 4 - 0.1, 6, z0 + 6)
    this.g.add(cutter)
    this.g.add(linearDim(kit, new THREE.Vector3(-s.wall / 2 + off(0, z1), -0.1, z1), new THREE.Vector3(s.wall / 2 + off(0, z1), -0.1, z1), new THREE.Vector3(0, 0, 1), 5, String(s.wall)))
    if (s.wall < lim.min) this.g.add(label(t("太薄：刀一推，壁就让开了", "Too thin: the cutter pushes the wall aside"), new THREE.Vector3(9, 0, z1 + 9), FAIL))
  }

  /** An M6 hole cut open: the threaded part, the plain end below it, the drill's cone. */
  private threaded() {
    const { thread, relief } = this.state
    const kit = this.v.kit
    const r = 2.5
    const depth = thread + (relief ? PLAIN : 1)
    const z = H - depth
    this.block({ hx: 24, hy: 14, z1: H, top: [{ id: "cut", ring: circle(0, 0, M / 2), z: H - thread, open: true }] }, [])
    this.g.children.at(-1)?.traverse((o) => {
      // The threaded length is drawn as ridges below; the plain cylinder standing in for it goes.
      if (o instanceof THREE.Mesh && o.userData.feature === "cut") o.visible = false
    })
    const ridges = (z0: number, z1: number): V2[] => {
      const out: V2[] = []
      for (let q = z1; q > z0 + 1e-6; q -= 1) out.push([M / 2, q], [r, q - 0.5])
      out.push([M / 2, z0])
      return out
    }
    const good = H - Math.min(thread, relief ? thread : thread - 4)
    const lit = Math.min(thread, THREAD_MAX)
    this.g.add(face(lathe(ridges(Math.max(good, H - lit), H), Math.PI * 2, 48), kit, { role: "highlight", edges: false }))
    if (thread > THREAD_MAX) this.g.add(face(lathe(ridges(good, H - lit), Math.PI * 2, 48), kit, { role: "modified", edges: false }))
    if (!relief) this.g.add(face(lathe(ridges(H - thread, good), Math.PI * 2, 48), kit, { role: "modified", edges: false }))
    // The step from thread to plain hole, the plain hole and the cone.
    this.g.add(face(lathe([[M / 2, H - thread], [r, H - thread]], Math.PI * 2, 48), kit, { role: "model", edges: false }))
    this.g.add(face(walls(circle(0, 0, r), z, H - thread, true), kit))
    this.g.add(face(lathe([[r, z], [0, z - drillPoint(5)]], Math.PI * 2, 48), kit))
    this.upright(-M / 2, H - thread, H, -9, t(`螺纹 ${thread}`, `Thread ${thread}`))
    if (relief) this.upright(-M / 2, z, H - thread, -9, t(`光孔 ${PLAIN}`, `Plain ${PLAIN}`))
    this.g.add(line([new THREE.Vector3(M / 2, -0.1, H - THREAD_MAX), new THREE.Vector3(14, -0.1, H - THREAD_MAX)], kit.construction))
    this.g.add(label(t("3 倍直径", "3 × diameter"), new THREE.Vector3(17, 0, H - THREAD_MAX), "font-sans"))
    if (thread > THREAD_MAX) this.g.add(label(t("再往下的螺纹几乎不出力", "Threads below this carry almost nothing"), new THREE.Vector3(12, 0, H - thread + 1), FAIL))
    if (!relief) this.g.add(label(t("丝锥顶到底，最后几圈攻不满", "The tap bottoms out: the last turns aren't full"), new THREE.Vector3(12, 0, H - thread - 5), FAIL))
  }

  /** The bearing plate: which sizes carry a tight tolerance. */
  private tolerance() {
    const { tight } = this.state
    const kit = this.v.kit
    const bolts = [[-35, -21], [35, -21], [35, 21], [-35, 21]]
    this.g.add(
      solid(
        {
          ring: rect(-45, 45, -30, 30, 6),
          z0: 0,
          z1: 16,
          top: [
            { id: "bore", ring: circle(0, 0, 13, 72), z: 9, in: [{ id: "through", ring: circle(0, 0, 9, 72), z: 0, open: true }] },
            ...bolts.map(([x, y]) => ({ id: "bolt", ring: circle(x, y, 2.75, 28), z: 0, open: true })),
          ],
        },
        kit,
        (id) => (tight === "all" || (tight === "fit" && id === "bore") ? (id === "bore" ? "highlight" : "modified") : "model"),
      ),
    )
    // The bearing, waiting above its bore.
    const ring = prism(circle(0, 0, 13, 72), 34, 41, kit, "metal", [{ id: "in", ring: circle(0, 0, 5, 48), z: 34, open: true }])
    this.g.add(ring)
    for (const dim of DIMS) {
      const hold = tight === "all" || (tight === "fit" && dim.id === "bore")
      const p = new THREE.Vector3(...dim.at)
      this.g.add(hold ? label(`${dim.text()} ±0.02`, p, dim.id === "bore" ? "border-primary text-primary" : "border-warning text-warning") : label(dim.text(), p))
    }
    if (tight === "none") this.g.add(label(t("轴承孔也没标：装上去可能松，可能压不进", "The bore isn't held either: the bearing may rattle, or not go in"), new THREE.Vector3(0, 0, 50), FAIL))
  }

  /** The ridges between passes of a ball-end cutter, true to scale, the cutter in one of its grooves. */
  private finish() {
    const { pitch } = this.state
    const kit = this.v.kit
    const n = passes(pitch)
    const top = 14
    const outline: V2[] = [[-FACE / 2, 6], [FACE / 2, 6]]
    const seg = Math.max(4, Math.round(24 / Math.sqrt(n)))
    for (let i = n - 1; i >= 0; i--) {
      const c = -((n - 1) * pitch) / 2 + i * pitch
      for (let j = seg; j >= 0; j--) {
        const dx = -pitch / 2 + (pitch * j) / seg
        const x = c + dx
        if (x > FACE / 2 || x < -FACE / 2) continue
        outline.push([x, top + BALL_R - Math.sqrt(BALL_R ** 2 - dx * dx)])
      }
    }
    // Drawn in XZ, extruded along Y.
    const g = prism(outline, -14, 14, kit)
    g.rotation.x = Math.PI / 2
    this.g.add(g)
    const at = Math.floor(n / 2)
    const cutter = tool(kit, { kind: "ball", d: BALL_R * 2, out: 24, holder: 0 })
    cutter.position.set(-((n - 1) * pitch) / 2 + at * pitch, -6, top)
    this.g.add(cutter)
    const x0 = -((n - 1) * pitch) / 2
    this.g.add(linearDim(kit, new THREE.Vector3(x0, -14.1, top), new THREE.Vector3(x0 + pitch, -14.1, top), new THREE.Vector3(0, 0, 1), 7, t(`行距 ${pitch}`, `Step ${pitch}`)))
  }

  /** The part of 「刀具够不够得着」, as first drawn and as redrawn. */
  private beforeAfter() {
    const { after } = this.state
    const ring = pocketRing(after ? 7 : 2)
    this.g.add(solid(partSpec({ ring, sideOnTop: after, boreOnTop: after }), this.v.kit, (id) => (["pocket", "side", "bore"].includes(id) ? (after ? "highlight" : "modified") : "model")))
    const say = (text: string, x: number, y: number, z: number) => this.g.add(after ? tag(text, new THREE.Vector3(x, y, z)) : label(text, new THREE.Vector3(x, y, z), "border-warning text-warning font-sans"))
    say(after ? "R7" : t("内角 R2", "R2 corners"), -38, -18, 33)
    say(after ? t("孔都在顶面", "Every hole on top") : t("侧面有孔", "A hole in the side"), 31, -30, after ? 34 : 24)
    if (!after) say(t("底面有沉孔", "A counterbore below"), 40, -30, -8)
  }
}
