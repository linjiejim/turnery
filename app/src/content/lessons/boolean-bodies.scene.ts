import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { face, label, line, tag } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import type { SurfaceRole } from "@/three/materials"
import { t } from "@/lib/i18n"
import { A, B, outlines, R, relation, type Relation } from "./boolean-bodies.part"
import { circle, plate, prism, rect, solid, walls, type Pocket, type Ring } from "./solids"
import { LessonScene } from "./scene"

/**
 * 1.2.3 「布尔与多实体」: a slab and an upright cylinder that crosses its right side, joined, cut (both ways round),
 * intersected and left apart. Both stand along Z, so each result is exact: outlines of rectangle and circle worked
 * out in the plane, stacked in three layers. Then a flange as three Booleans, a box and lid as one body or two, and
 * the two places a Boolean fails: touching along a line, and not touching.
 *
 * Played (docs/dev/lesson-authoring.md): `enter(step)` rebuilds the step from scratch, demos stop with `gen`.
 */
export type Op = "none" | "join" | "cut" | "cutBA" | "meet"
export type BoolState = {
  step: number
  op: Op
  /** How far the cylinder's axis stands outside the slab's right side; −: inside. At R they touch along a line. */
  off: number
  /** The flange: how many of its features are built, and the next one's tool body on its way in (0–1). */
  stage: number
  drop: number
  /** The lid: grown onto the box, or a body of its own; lifted by this much, mm. */
  merged: boolean
  lift: number
  // What the learner did themselves.
  triedOps: Op[]
  triedLid: boolean
  triedLine: boolean
}

const initial = (): BoolState => ({ step: 0, op: "none", off: 30, stage: 1, drop: 1, merged: false, lift: 0, triedOps: [], triedLid: false, triedLine: false })

const box = (x0: number, x1: number, y: number, z0: number, z1: number) => new THREE.Box3(new THREE.Vector3(x0, -y, z0), new THREE.Vector3(x1, y, z1))

const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["off", "drop", "lift"]

/** The flange's features. */
export const FEATURES: { name: string; op: string }[] = [
  { name: t("底板", "Plate"), op: t("新建实体", "New body") },
  { name: t("凸台", "Boss"), op: t("合并", "Join") },
  { name: t("通孔", "Bore"), op: t("切除", "Cut") },
  { name: t("安装孔", "Bolt holes"), op: t("切除", "Cut") },
]

export class BooleanScene extends LessonScene<BoolState> {
  private g = new THREE.Group()
  private badMat = new THREE.MeshBasicMaterial()
  private gen = 0

  constructor(v: Viewer, emit: (s: BoolState) => void) {
    super(v, emit, initial())
    v.setGrid(80, 10)
    this.root.add(this.g)
    this.own(() => this.badMat.dispose())
  }

  enter(step: number) {
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const { triedOps, triedLid, triedLine } = this.state
    this.set({ ...initial(), step, off: step === 0 ? 34 : 2, stage: step === 4 ? 1 : 4, merged: step === 5, triedOps, triedLid, triedLine })
    const dir = new THREE.Vector3(0.75, -1.15, 0.75)
    if (step === 4) this.v.fit(box(-46, 46, 30, 0, 52), { dir })
    else if (step === 5) this.v.fit(box(-40, 40, 28, 0, 66), { dir: new THREE.Vector3(0.7, -1.2, 0.6) })
    else if (step === 6) this.v.fit(box(-44, 60, 24, 0, 52), { dir: new THREE.Vector3(0.35, -1, 1.15) })
    else this.v.fit(box(-44, step === 0 ? 62 : 44, 24, 0, 54), { dir })
  }

  // ------------------------------------------------------------ played

  slide(off: number, ms = 1300) {
    this.tween("off", this.state.off, off, ms, (v) => ({ off: Math.round(v * 2) / 2 }))
  }

  apply(op: Op) {
    this.face(op)
    this.set({ op })
  }

  /** B − A leaves its bite on the slab's side: look from there, and back again for the others. */
  private face(op: Op) {
    if (this.state.step > 3 || (op === "cutBA") === (this.state.op === "cutBA")) return
    this.v.fit(box(-44, 44, 24, 0, 54), { dir: new THREE.Vector3(op === "cutBA" ? -0.95 : 0.75, -1.05, 0.75) })
  }

  /** The next feature's tool body comes in, then its Boolean happens. */
  nextFeature(stage: number, ms = 1100) {
    this.set({ stage, drop: 0 })
    this.tween("drop", 0, 1, ms, (drop) => ({ drop }))
  }

  setLid(merged: boolean) {
    this.set({ merged })
  }

  liftTo(lift: number, ms = 1200) {
    this.tween("lift", this.state.lift, lift, ms, (v) => ({ lift: v }))
  }

  private tween(tg: string, from: number, to: number, ms: number, patch: (v: number) => Partial<BoolState>) {
    const g = this.gen
    this.v.tweens.run(ms, (k) => g === this.gen && this.set(patch(from + (to - from) * k)), { tag: tg })
  }

  // ------------------------------------------------------------ the learner's controls

  pickOp(op: Op) {
    this.v.tweens.cancel("off")
    this.face(op)
    this.set({ op, triedOps: [...new Set([...this.state.triedOps, op])] })
  }

  pickOff(off: number) {
    this.v.tweens.cancel("off")
    this.set({ off, triedLine: this.state.triedLine || relation(off) === "line" })
  }

  pickStage(stage: number) {
    this.v.tweens.cancel("drop")
    this.set({ stage, drop: 1 })
  }

  pickLid(patch: { merged?: boolean; lift?: number }) {
    this.v.tweens.cancel("lift")
    this.set({ ...patch, triedLid: true })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    this.badMat.color.copy(this.v.tokens.bad)
    this.clear(this.g)
    const { step } = this.state
    if (step === 4) this.flange()
    else if (step === 5) this.boxAndLid()
    else this.pair()
    this.v.invalidate()
  }

  private add(geo: THREE.BufferGeometry, role: SurfaceRole) {
    this.g.add(face(geo, this.v.kit, { role }))
  }

  /** A prism whose edges come from two bodies: the circle's get their own colour. */
  private mixed(o: { ring: Ring; round: number[] }, z0: number, z1: number, flat: SurfaceRole, round: SurfaceRole, caps: SurfaceRole) {
    const straight = o.ring.map((_, i) => i).filter((i) => !o.round.includes(i))
    this.add(walls(o.ring, z0, z1, false, o.round), flat)
    this.add(walls(o.ring, z0, z1, false, straight), round)
    this.add(plate(o.ring, [], z1), caps)
    this.add(plate(o.ring, [], z0, false), caps)
  }

  /** The cylinder's own side, above, between and below the slab, as one face: no seam where nothing meets it. */
  private barSide(ring: Ring, mid: Ring, midRound: number[], role: SurfaceRole) {
    const skip = mid.map((_, i) => i).filter((i) => !midRound.includes(i))
    this.add(mergeGeometries([walls(ring, A.z1, B.z1), walls(mid, A.z0, A.z1, false, skip), walls(ring, B.z0, A.z0)]), role)
    this.add(plate(ring, [], B.z1), role)
    this.add(plate(ring, [], B.z0, false), role)
  }

  private slab(role: SurfaceRole) {
    this.g.add(prism(rect(A.x0, A.x1, A.y0, A.y1), A.z0, A.z1, this.v.kit, role))
  }

  private bar(role: SurfaceRole, dz = 0) {
    this.g.add(prism(circle(A.x1 + this.state.off, 0, R, 72), B.z0 + dz, B.z1 + dz, this.v.kit, role))
  }

  private pair() {
    const { op, off, step } = this.state
    const o = outlines(off)
    const rel = relation(off)
    if (op === "none") {
      this.slab("model")
      this.bar("highlight")
      this.g.add(tag("A", new THREE.Vector3(A.x0 + 10, A.y0, A.z1)), tag("B", new THREE.Vector3(A.x1 + off, 0, B.z1 + 4)))
    } else if (!o) {
      if (op === "meet") {
        this.slab("ghost")
        this.bar("ghost")
      } else {
        if (op !== "cutBA") this.slab("model")
        if (op === "join" || op === "cutBA") this.bar("highlight")
        else this.bar("ghost")
      }
    } else if (op === "join") {
      this.add(walls(o.union.ring, A.z0, A.z1, false, o.union.round), "model")
      this.barSide(o.full, o.union.ring, o.union.round, "highlight")
      this.add(plate(o.aMinusB.ring, [], A.z1), "model")
      this.add(plate(o.aMinusB.ring, [], A.z0, false), "model")
    } else if (op === "cut") {
      this.mixed(o.aMinusB, A.z0, A.z1, "model", "highlight", "model")
      this.bar("ghost")
    } else if (op === "cutBA") {
      this.add(walls(o.bMinusA.ring, A.z0, A.z1, false, o.bMinusA.round), "highlight")
      this.barSide(o.full, o.bMinusA.ring, o.bMinusA.round, "model")
      this.add(plate(o.both.ring, [], A.z1, false), "highlight")
      this.add(plate(o.both.ring, [], A.z0), "highlight")
      this.slab("ghost")
    } else {
      this.mixed(o.both, A.z0, A.z1, "highlight", "highlight", "highlight")
      this.slab("ghost")
      this.bar("ghost")
    }
    if (step === 6) this.verdict(rel, op)
  }

  /** The last step: what comes of a line contact, and of none. */
  private verdict(rel: Relation, op: Op) {
    const { x1 } = A
    if (rel === "line") {
      const pts = [new THREE.Vector3(x1, 0, A.z0 - 0.5), new THREE.Vector3(x1, 0, A.z1 + 0.5)]
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(pts[0], pts[1]), 2, 0.7, 8, false), this.badMat)
      m.raycast = () => {}
      this.g.add(m)
      this.g.add(line(pts, this.v.kit.sketch))
      this.g.add(label(t("只贴着一条线：没有厚度，合并失败", "Touching along a line: zero thickness, the join fails"), new THREE.Vector3(x1 - 14, 0, A.z1 + 18), FAIL))
    } else if (rel === "apart")
      this.g.add(
        label(
          op === "cut" ? t("没碰上：什么也没切到", "Not touching: nothing is cut") : t("没碰上：合并完还是两块", "Not touching: joined, and still two lumps"),
          new THREE.Vector3(x1 - 14, 0, A.z1 + 18),
          FAIL,
        ),
      )
    else this.g.add(tag(t("重叠：能算", "Overlapping: works"), new THREE.Vector3(x1 - 14, 0, A.z1 + 18)))
  }

  /** The flange so far, and the tool body of the feature coming in. */
  private flange() {
    const { stage, drop } = this.state
    const kit = this.v.kit
    const done = drop >= 1 ? stage : stage - 1
    const bolts = [[-32, -20], [32, -20], [32, 20], [-32, 20]]
    const ring = rect(-42, 42, -28, 28, 8)
    const boss = circle(0, 0, 18, 72)
    const bore = circle(0, 0, 10, 60)
    const [h, top] = [10, 34]
    const fresh = (n: number): SurfaceRole => (done === n ? "highlight" : "model")
    const holes: Pocket[] = done >= 4 ? bolts.map(([x, y]) => ({ id: "bolt", ring: circle(x, y, 3.2, 28), z: 0, open: true })) : []
    const middle: Pocket[] = done >= 2 ? [{ id: "seat", ring: boss, z: h, open: true }] : []
    // The plate, its top open under the boss once that is joined on.
    const plateGroup = solid({ ring, z0: 0, z1: h, top: [...middle, ...holes] }, kit, (id) => (id === "seat" || (id === "bottom" && done >= 3) ? null : id === "bolt" ? fresh(4) : done === 1 ? "highlight" : "model"))
    this.g.add(plateGroup)
    if (done >= 2) {
      this.add(walls(boss, h, top), fresh(2))
      this.add(plate(boss, done >= 3 ? [bore] : [], top), fresh(2))
    }
    if (done >= 3) {
      this.add(walls(bore, 0, top, true), fresh(3))
      this.add(plate(ring, [bore, ...holes.map((p) => p.ring)], 0, false), "model")
    }
    if (drop < 1) {
      const dz = 34 * (1 - drop)
      if (stage === 2) this.g.add(prism(boss, h - 3 + dz, top + dz, kit, "highlight"))
      if (stage === 3) this.g.add(prism(bore, -2 + dz, top + 4 + dz, kit, "modified"))
      if (stage === 4) for (const [x, y] of bolts) this.g.add(prism(circle(x, y, 3.2, 28), -2 + dz, h + 4 + dz, kit, "modified"))
    }
    const f = FEATURES[stage - 1]
    this.g.add(tag(`${f.name} · ${f.op}`, new THREE.Vector3(0, 0, top + 14)))
  }

  /** One part, a box and its lid: one body, or two. */
  private boxAndLid() {
    const { merged, lift } = this.state
    const kit = this.v.kit
    const outer = rect(-34, 34, -22, 22, 6)
    const inner = rect(-31, 31, -19, 19, 3)
    const role: SurfaceRole = merged ? "model" : "highlight"
    if (merged) this.g.add(prism(outer, 0, 34, kit, "model"))
    else {
      this.g.add(solid({ ring: outer, z0: 0, z1: 28, top: [{ id: "in", ring: inner, z: 3 }] }, kit))
      const z = 28 + lift
      this.g.add(solid({ ring: outer, z0: z, z1: z + 6 }, kit, () => role))
      if (lift > 1) this.g.add(prism(rect(-30.7, 30.7, -18.7, 18.7, 3), z - 3, z, kit, role))
      this.g.add(tag(t("实体 2：盖子", "Body 2: lid"), new THREE.Vector3(-24, -22, z + 6)))
    }
    this.g.add(merged ? label(t("合并成了一块，盖子打不开", "Joined into one: the lid won't open"), new THREE.Vector3(0, 0, 42), FAIL) : tag(t("实体 1：盒子", "Body 1: box"), new THREE.Vector3(-24, -22, 12)))
  }
}

