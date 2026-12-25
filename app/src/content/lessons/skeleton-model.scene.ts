import * as THREE from "three"
import { label, line, linearDim, tag } from "@/three/build"
import type { V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import type { SurfaceRole } from "@/three/materials"
import { t } from "@/lib/i18n"
import { circle, prism, rect, solid, type Ring } from "./solids"
import { LessonScene } from "./scene"

/**
 * 2.3.2 「骨架模型与主模型」: a case, a board and a cover on the same four screws. Drawn each on its own they drift
 * apart; drawn from one layout sketch they follow it together; a body split in two shares its edge; and references
 * that run part to part break where one is taken out.
 *
 * Played (docs/dev/lesson-authoring.md): `enter(step)` rebuilds the step from scratch, demos stop with `gen`.
 */
export type SkeletonState = {
  step: number
  /** Step 1: the case's own hole spacing along X, changed by this much; the others don't know. */
  drift: number
  /** The layout: length, and each screw's distance from the ends and sides. */
  length: number
  inset: number
  /** How many parts are built from it so far. */
  built: number
  /** Master model: corner radius, where it is split, how far the halves are pulled apart. */
  corner: number
  split: number
  apart: number
  /** References part to part instead of all to the skeleton, and the board taken out. */
  chain: boolean
  removed: boolean
  // What the learner did themselves.
  drifted: boolean
  crowded: boolean
  cutChain: boolean
}

export const WIDTH = 56
export const WALL = 2
export const POST = 3.5
const HOLE = 1.6
const initial = (): SkeletonState => ({
  step: 0, drift: 0, length: 90, inset: 9, built: 3, corner: 10, split: 14, apart: 0, chain: false, removed: false, drifted: false, crowded: false, cutChain: false,
})

/** The four screws, from the layout. */
export const screws = (length: number, inset: number, drift = 0): V2[] => {
  const [x, y] = [length / 2 - inset + drift / 2, WIDTH / 2 - inset]
  return [[-x, -y], [x, -y], [x, y], [-x, y]]
}
/** What is left between a screw post and the inside of the wall (−: it grows into the wall). */
export const room = (inset: number) => inset - POST - WALL

const LEVEL = { sketch: 0.3, case: 16, board: 48, cover: 70 }
const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["drift", "num", "apart"]
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export class SkeletonScene extends LessonScene<SkeletonState> {
  private g = new THREE.Group()
  private badMat = new THREE.MeshBasicMaterial()
  private gen = 0

  constructor(v: Viewer, emit: (s: SkeletonState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.root.add(this.g)
    this.own(() => this.badMat.dispose())
  }

  enter(step: number) {
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const { drifted, crowded, cutChain } = this.state
    this.set({ ...initial(), step, built: step === 1 || step === 2 ? 0 : 3, drifted, crowded, cutChain })
    const box = (x: number, z0: number, z1: number) => new THREE.Box3(at(-x, -30, z0), at(x, 30, z1))
    if (step === 1) this.v.fit(box(50, 0, 24), { dir: new THREE.Vector3(0.45, -1, 1.15) })
    else if (step === 4) this.v.fit(box(48, 0, 52), { dir: new THREE.Vector3(0.7, -1.2, 0.6) })
    else this.v.fit(box(56, 0, 84), { dir: new THREE.Vector3(0.65, -1.2, 0.72) })
  }

  // ------------------------------------------------------------ played

  to(key: "drift" | "length" | "inset" | "corner" | "split" | "apart", value: number, ms = 1300) {
    const g = this.gen
    const from = this.state[key]
    const tg = key === "drift" ? "drift" : key === "apart" ? "apart" : "num"
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ [key]: Math.round((from + (value - from) * k) * 2) / 2 } as Partial<SkeletonState>), { tag: tg })
  }
  change(patch: Partial<SkeletonState>) {
    this.set(patch)
  }

  /** The learner's own change. */
  pick(patch: Partial<SkeletonState>) {
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = { ...this.state, ...patch }
    this.set({ ...patch, drifted: s.drifted || (s.step === 0 && s.drift !== 0), crowded: s.crowded || (s.step === 3 && room(s.inset) < 0), cutChain: s.cutChain || (s.chain && s.removed) })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    this.badMat.color.copy(this.v.tokens.bad)
    this.clear(this.g)
    const s = this.state
    if (s.step === 0) this.alone()
    else if (s.step === 4) this.master()
    else {
      this.sketch(s.step === 1)
      this.parts()
      if (s.step === 5) this.references()
    }
    this.v.invalidate()
  }

  private wall(r: number, role: SurfaceRole, z: number, holes: V2[], length: number) {
    const kit = this.v.kit
    const hx = length / 2
    const ring = rect(-hx, hx, -WIDTH / 2, WIDTH / 2, r)
    // A shell, open at the top, with a post at every screw.
    this.g.add(solid({ ring, z0: z, z1: z + 14, top: [{ id: "in", ring: rect(-hx + WALL, hx - WALL, -WIDTH / 2 + WALL, WIDTH / 2 - WALL, Math.max(1, r - WALL)), z: z + WALL }] }, kit, () => role))
    for (const [x, y] of holes) this.g.add(prism(circle(x, y, POST, 32), z + WALL, z + 11, kit, role, [{ id: "h", ring: circle(x, y, HOLE, 20), z: z + 4 }]))
  }

  private sheet(role: SurfaceRole, z: number, h: number, holes: V2[], length: number, gap: number) {
    const hx = length / 2 - gap
    const hy = WIDTH / 2 - gap
    this.g.add(prism(rect(-hx, hx, -hy, hy, Math.max(1, 8 - gap)), z, z + h, this.v.kit, role, holes.map(([x, y], i) => ({ id: `h${i}`, ring: circle(x, y, HOLE, 20), z, open: true }))))
  }

  private rod(a: THREE.Vector3, b: THREE.Vector3) {
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.5, 6, false), this.badMat)
    m.raycast = () => {}
    this.g.add(m)
  }

  /** Step 1: three parts, three sets of numbers. The case's spacing changes, the others stay. */
  private alone() {
    const { drift, length, inset } = this.state
    const kit = this.v.kit
    const [own, others] = [screws(length, inset, drift), screws(length, inset)]
    const off = Math.abs(drift) > 0.2
    this.wall(8, "model", LEVEL.case, own, length)
    this.sheet("model", LEVEL.board, 1.6, others, length, 3)
    this.sheet("model", LEVEL.cover, 4, others, length, 0)
    own.forEach((p, i) => {
      const q = others[i]
      const [low, mid] = [at(p[0], p[1], LEVEL.case + 11), at(p[0], p[1], LEVEL.board)]
      if (off) {
        this.rod(low, mid)
        this.rod(mid, at(q[0], q[1], LEVEL.board))
      } else this.g.add(line([low, mid], kit.construction))
      this.g.add(line([at(q[0], q[1], LEVEL.board + 1.6), at(q[0], q[1], LEVEL.cover)], kit.construction))
    })
    this.names(["case", "board", "cover"], length)
    if (off) this.g.add(label(t(`底壳的孔往外挪了 ${Math.abs(drift) / 2} mm，别人没跟上`, `The case's holes moved ${Math.abs(drift) / 2} mm; nobody followed`), at(0, -WIDTH / 2, 41), FAIL))
  }

  private names(list: ("case" | "board" | "cover")[], length: number) {
    const text = { case: t("底壳", "Case"), board: t("电路板", "Board"), cover: t("盖子", "Cover") }
    for (const k of list) this.g.add(tag(text[k], at(-length / 2 - 4, -WIDTH / 2, LEVEL[k] + 6)))
  }

  /** The layout: outline, screw centres and centre lines, on the ground. */
  private sketch(alone: boolean) {
    const { length, inset } = this.state
    const kit = this.v.kit
    const z = LEVEL.sketch
    const loop = (r: Ring) => this.g.add(line([...r, r[0]].map(([x, y]) => at(x, y, z)), kit.sketch))
    loop(rect(-length / 2, length / 2, -WIDTH / 2, WIDTH / 2, 8))
    for (const [x, y] of screws(length, inset)) {
      loop(circle(x, y, HOLE + 0.6, 28))
      this.g.add(line([at(x - 4, y, z), at(x + 4, y, z)], kit.sketchThin), line([at(x, y - 4, z), at(x, y + 4, z)], kit.sketchThin))
    }
    this.g.add(line([at(-length / 2 - 6, 0, z), at(length / 2 + 6, 0, z)], kit.construction), line([at(0, -WIDTH / 2 - 6, z), at(0, WIDTH / 2 + 6, z)], kit.construction))
    if (alone) {
      this.g.add(linearDim(kit, at(-length / 2, -WIDTH / 2, z), at(length / 2, -WIDTH / 2, z), at(0, -1, 0), 14, t(`长 ${length}`, `Length ${length}`)))
      this.g.add(linearDim(kit, at(length / 2 - inset, WIDTH / 2 - inset, z), at(length / 2, WIDTH / 2 - inset, z), at(0, 1, 0), 18, t(`孔离边 ${inset}`, `Inset ${inset}`)))
      // The levels: where each part starts, as planes.
      for (const [h, name] of [[8, t("电路板高度", "Board level")], [16, t("分界高度", "Split level")]] as const) {
        const r = rect(-length / 2, length / 2, -WIDTH / 2, WIDTH / 2, 8)
        this.g.add(line([...r, r[0]].map(([x, y]) => at(x, y, h)), kit.construction), label(name, h === 8 ? at(length / 2, -6, h) : at(-length / 5, WIDTH / 2, h), "font-sans"))
      }
    } else this.g.add(label(t("骨架", "Skeleton"), at(-length / 2 - 4, -WIDTH / 2, z + 2), "border-primary text-primary font-sans"))
  }

  /** The parts drawn from the layout, as many as are built. */
  private parts() {
    const { built, length, inset, step, chain, removed } = this.state
    const kit = this.v.kit
    const holes = screws(length, inset)
    const lit = (n: number): SurfaceRole => (step === 2 && built === n ? "highlight" : "model")
    const noBoard = step === 5 && removed
    const lost = noBoard && chain
    if (built >= 1) this.wall(8, step === 3 && room(inset) < 0 ? "modified" : lit(1), LEVEL.case, holes, length)
    if (built >= 2) this.sheet(noBoard ? "ghost" : lit(2), LEVEL.board, 1.6, holes, length, 3)
    if (built >= 3) this.sheet(lost ? "modified" : lit(3), LEVEL.cover, 4, holes, length, 0)
    const top = [LEVEL.sketch, LEVEL.case, LEVEL.board, LEVEL.cover][built]
    if (built) for (const [x, y] of holes) this.g.add(line([at(x, y, LEVEL.sketch), at(x, y, top)], kit.construction))
    this.names((["case", "board", "cover"] as const).slice(0, built), length)
    if (step === 3 && room(inset) < 0) this.g.add(label(t("孔离边太近：螺丝柱长进壁里了", "Too near the edge: the posts grow into the wall"), at(0, -WIDTH / 2, 41), FAIL))
  }

  /** Who refers to whom, drawn beside the stack. */
  private references() {
    const { chain, removed, length } = this.state
    const kit = this.v.kit
    const x = length / 2
    const y = -WIDTH / 2
    const arrow = (from: number, to: number, out: number, broken: boolean) => {
      const pts = [at(x + 2, y, from), at(x + 6 + out, y, from), at(x + 6 + out, y, to), at(x + 2, y, to)]
      if (broken) for (let i = 0; i < 3; i++) this.rod(pts[i], pts[i + 1])
      else this.g.add(line(pts, kit.sketch))
      const tip = at(x + 2, y, to)
      const head = [at(x + 5, y, to + 1.6), tip, at(x + 5, y, to - 1.6)]
      if (broken) for (let i = 0; i < 2; i++) this.rod(head[i], head[i + 1])
      else this.g.add(line(head, kit.sketch))
    }
    const [s, a, b, c] = [LEVEL.sketch, LEVEL.case + 7, LEVEL.board + 0.8, LEVEL.cover + 2]
    if (chain) {
      arrow(s, a - 3, 0, false)
      arrow(a + 3, b - 0.6, 0, removed)
      arrow(b + 0.6, c, 0, removed)
      if (removed) this.g.add(label(t("电路板没了，盖子的孔找不到参考", "The board is gone, and the cover's holes have lost theirs"), at(0, y, LEVEL.cover + 14), FAIL))
    } else {
      arrow(s, a, 0, false)
      if (!removed) arrow(s, b, 5, false)
      arrow(s, c, 10, false)
      if (removed) this.g.add(tag(t("电路板没了，盖子照样好好的", "The board is gone; the cover doesn't mind"), at(14, y, LEVEL.cover + 18)))
    }
  }

  /** One outer body, split: both halves keep the same edge. */
  private master() {
    const { corner, split, apart, length } = this.state
    const kit = this.v.kit
    const hx = length / 2 - 4
    const [H, hy] = [28, 25]
    const ring = rect(-hx, hx, -hy, hy, corner, 16)
    const inner = rect(-hx + WALL, hx - WALL, -hy + WALL, hy - WALL, Math.max(0.5, corner - WALL), 16)
    if (apart < 0.5) {
      this.g.add(prism(ring, 0, H, kit, "highlight"))
      // Where the cut goes.
      this.g.add(line([...ring, ring[0]].map(([x, y]) => at(x, y, split)), kit.path))
      this.g.add(tag(t("一个完整的外形", "One whole outer body"), at(0, -hy, H + 6)))
      return
    }
    this.g.add(solid({ ring, z0: 0, z1: split, top: [{ id: "in", ring: inner, z: WALL }] }, kit, (id) => (id === "top" ? "highlight" : "model")))
    const z = split + apart
    this.g.add(solid({ ring, z0: z, z1: z + H - split, under: [{ id: "in", ring: inner, z: z + H - split - WALL }] }, kit, (id) => (id === "bottom" ? "highlight" : "model")))
    this.g.add(tag(t("上半", "Upper half"), at(-hx, -hy, z + 6)), tag(t("下半", "Lower half"), at(-hx, -hy, split / 2)))
  }
}
