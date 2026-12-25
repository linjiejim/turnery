import * as THREE from "three"
import { edgeLine, face, label, line, linearDim, tag } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import type { SurfaceRole } from "@/three/materials"
import { t } from "@/lib/i18n"
import { APEX, BOSS, HOLE, PLATE, plateRing, topHalf, web } from "./direct-modeling.part"
import { circle, plate, rect, walls, type Ring } from "./solids"
import { LessonScene } from "./scene"

/**
 * 1.4.1 「直接建模」: an imported part with no history. A side is pushed, a hole moved, faces deleted and healed (or
 * not), a leaning boss pulled until its top is gone; then the same edit made on a part that does have a sketch, where
 * the sketch and the part stop agreeing; and a family of sizes, which is history's job.
 *
 * Played (docs/dev/lesson-authoring.md): `enter(step)` rebuilds the step from scratch, demos stop with `gen`.
 */
export type Gone = "none" | "hole" | "fillet" | "side"
export type DirectState = {
  step: number
  /** The right side, moved by this much. */
  push: number
  hole: number
  gone: Gone
  /** The boss's height. */
  h: number
  /** Step 6: what the sketch says, and the move on top of it. */
  length: number
  moved: number
  /** Step 7: distance from each hole to its plate's right side. */
  inset: number
  // What the learner did themselves.
  broke: boolean
  failed: boolean
  vanished: boolean
}

const initial = (): DirectState => ({ step: 0, push: 0, hole: HOLE.x, gone: "none", h: BOSS.h, length: 80, moved: 0, inset: 18, broke: false, failed: false, vanished: false })

/** What the sketch says and what the part measures. */
export const actual = (s: DirectState) => s.length + s.moved
export const SIZES = [60, 80, 100]

const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["push", "hole", "h", "num"]
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export class DirectScene extends LessonScene<DirectState> {
  private g = new THREE.Group()
  private badMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  private gen = 0

  constructor(v: Viewer, emit: (s: DirectState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.root.add(this.g)
    this.own(() => this.badMat.dispose())
  }

  enter(step: number) {
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const { broke, failed, vanished } = this.state
    this.set({ ...initial(), step, broke, failed, vanished })
    const box = (x0: number, x1: number, y: number, z: number) => new THREE.Box3(at(x0, -y, 0), at(x1, y, z))
    const dir = new THREE.Vector3(0.7, -1.1, 0.95)
    if (step === 4) this.v.fit(box(-46, 42, 25, 52), { dir: new THREE.Vector3(0.5, -1.2, 0.55) })
    else if (step === 6) this.v.fit(new THREE.Box3(at(-50, -66, 0), at(54, 66, 20)), { dir: new THREE.Vector3(0.3, -0.9, 1.3) })
    else this.v.fit(box(-42, 62, 32, 30), { dir })
  }

  // ------------------------------------------------------------ played

  to(key: "push" | "hole" | "h" | "length" | "moved" | "inset", value: number, ms = 1300) {
    const g = this.gen
    const from = this.state[key]
    const tg = key === "push" || key === "hole" || key === "h" ? key : "num"
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ [key]: Math.round((from + (value - from) * k) * 2) / 2 } as Partial<DirectState>), { tag: tg })
  }
  remove(gone: Gone) {
    this.set({ gone })
  }

  /** The learner's own change. */
  pick(patch: Partial<DirectState>) {
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = { ...this.state, ...patch }
    this.set({
      ...patch,
      broke: s.broke || ((s.step === 1 || s.step === 2) && web(PLATE.x1 + s.push, s.hole) < 0),
      failed: s.failed || s.gone === "side",
      vanished: s.vanished || (s.step === 4 && s.h >= APEX),
    })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    this.badMat.color.copy(this.v.tokens.bad)
    this.clear(this.g)
    const s = this.state
    const kit = this.v.kit
    if (s.step === 0) {
      this.part({})
      this.g.add(label(t("输入1：只有一整块形状", "Imported1: just one shape"), at(26, PLATE.y, 26), "font-sans"))
    } else if (s.step === 1) {
      const right = PLATE.x1 + s.push
      this.part({ right, sideRole: "highlight" })
      if (s.push) this.g.add(line([at(PLATE.x1, -PLATE.y, 0.2), at(PLATE.x1, PLATE.y, 0.2)], kit.construction))
      if (Math.abs(s.push) > 1) this.g.add(linearDim(kit, at(PLATE.x1, -PLATE.y, 0.2), at(right, -PLATE.y, 0.2), at(0, -1, 0), 8, `${s.push > 0 ? "+" : "−"}${Math.abs(s.push)}`))
      if (web(right, HOLE.x) < 0) this.g.add(label(t("推过头，孔破了边", "Pushed too far: the hole breaks out"), at(right, 0, 22), FAIL))
    } else if (s.step === 2) {
      this.part({ hole: s.hole, holeRole: "highlight" })
      if (Math.abs(s.hole - HOLE.x) > 0.5) {
        const c = circle(HOLE.x, 0, HOLE.r, 40)
        this.g.add(line([...c, c[0]].map(([x, y]) => at(x, y, PLATE.h + 0.15)), kit.construction))
      }
      const left = web(PLATE.x1, s.hole)
      if (left < 0) this.g.add(label(t("软件不拦你：孔挪出了边", "Nothing stops you: the hole runs off the edge"), at(PLATE.x1, 0, 22), FAIL))
    } else if (s.step === 3) this.deleting()
    else if (s.step === 4) {
      const gone = s.h >= APEX
      this.part({ h: Math.min(s.h, APEX), topRole: gone ? "modified" : "highlight" })
      this.g.add(linearDim(kit, at(BOSS.x - BOSS.half, -BOSS.half, PLATE.h), at(BOSS.x - BOSS.half, -BOSS.half, PLATE.h + Math.min(s.h, APEX)), at(-1, 0, 0), 12, String(Math.round(Math.min(s.h, APEX)))))
      this.g.add(gone ? label(t("四个斜面碰头，顶面没有了", "The four sides meet: the top is gone"), at(BOSS.x, 0, PLATE.h + APEX + 7), FAIL) : tag(t(`顶面边长 ${(2 * topHalf(s.h)).toFixed(1)}`, `Top ${(2 * topHalf(s.h)).toFixed(1)} wide`), at(BOSS.x, 0, PLATE.h + s.h + 6)))
    } else if (s.step === 5) {
      const right = PLATE.x0 + actual(s)
      this.part({ right, sideRole: s.moved ? "modified" : "model" })
      const z = 0.2
      this.g.add(linearDim(kit, at(PLATE.x0, -PLATE.y, z), at(right, -PLATE.y, z), at(0, -1, 0), 20, t(`实际 ${actual(s)}`, `Measured ${actual(s)}`)))
      const sketch = PLATE.x0 + s.length
      this.g.add(line([at(PLATE.x0, -PLATE.y - 8, z), at(sketch, -PLATE.y - 8, z)], kit.sketch), label(t(`草图 ${s.length}`, `Sketch ${s.length}`), at((PLATE.x0 + sketch) / 2, -PLATE.y - 8, z), "border-primary text-primary font-sans"))
      if (s.moved) this.g.add(label(t(`两个数差 ${s.moved}`, `${s.moved} apart`), at(right, 0, 22), FAIL))
    } else this.family()
    this.v.invalidate()
  }

  private add(geo: THREE.BufferGeometry, role: SurfaceRole, dx = 0, dy = 0) {
    const f = face(geo, this.v.kit, { role })
    f.position.set(dx, dy, 0)
    this.g.add(f)
  }

  /** The imported part: plate, hole and boss, with the faces being worked on in colour. */
  private part(o: { right?: number; hole?: number | null; r?: number; h?: number; sideRole?: SurfaceRole; holeRole?: SurfaceRole; topRole?: SurfaceRole; cornerRole?: SurfaceRole; open?: boolean }) {
    const right = o.right ?? PLATE.x1
    const r = o.r ?? PLATE.r
    const hx = o.hole === undefined ? HOLE.x : o.hole
    const p = hx === null ? { ring: rect(PLATE.x0, right, -PLATE.y, PLATE.y, r), hole: null } : plateRing(right, hx, r)
    const H = PLATE.h
    // Sort the outline's edges: the right-hand side, the corners, the hole's notch and the rest.
    const kinds = p.ring.map((a, i) => {
      const b = p.ring[(i + 1) % p.ring.length]
      const flat = Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6
      if (hx !== null && Math.hypot(a[0] - hx, a[1]) < HOLE.r + 1e-3 && Math.hypot(b[0] - hx, b[1]) < HOLE.r + 1e-3) return "hole"
      if (flat && Math.abs(a[0] - right) < 1e-6) return "side"
      return flat ? "rest" : "corner"
    })
    const only = (k: string) => kinds.flatMap((q, i) => (q === k ? [] : [i]))
    const roles = { rest: "model", corner: o.cornerRole ?? "model", side: o.sideRole ?? "model", hole: o.holeRole ?? o.sideRole ?? "model" } as const
    for (const k of ["rest", "corner", "side", "hole"] as const) if (kinds.includes(k)) this.add(walls(p.ring, 0, H, false, only(k)), roles[k])
    const holes: Ring[] = p.hole ? [p.hole] : []
    this.add(plate(p.ring, holes, H), "model")
    this.add(plate(p.ring, holes, 0, false), "model")
    if (p.hole) this.add(walls(p.hole, 0, H, true), o.holeRole ?? "model")
    this.boss(o.h ?? BOSS.h, o.topRole ?? "model", !!o.open)
  }

  /** The boss; `open`: its front side taken away. */
  private boss(h: number, topRole: SurfaceRole, open: boolean) {
    const [a, b] = [BOSS.half, topHalf(h)]
    const [z0, z1] = [PLATE.h, PLATE.h + h]
    const lo = [[-a, -a], [a, -a], [a, a], [-a, a]].map(([x, y]) => at(BOSS.x + x, y, z0))
    const hi = [[-b, -b], [b, -b], [b, b], [-b, b]].map(([x, y]) => at(BOSS.x + x, y, z1))
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      const pts = b > 1e-3 ? [lo[i], lo[j], hi[j], lo[i], hi[j], hi[i]] : [lo[i], lo[j], hi[i]]
      const geo = new THREE.BufferGeometry().setFromPoints(pts)
      geo.computeVertexNormals()
      if (open && i === 0) {
        // The face that was deleted: only its rim is left, in red.
        const rim = [lo[0], lo[1], hi[1], hi[0], lo[0]]
        for (let k = 0; k < 4; k++) {
          const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(rim[k], rim[k + 1]), 1, 0.45, 6, false), this.badMat)
          m.raycast = () => {}
          this.g.add(m)
        }
        geo.dispose()
      } else this.add(geo, "model")
    }
    if (b > 1e-3) this.add(plate(rect(BOSS.x - b, BOSS.x + b, -b, b), [], z1), topRole)
  }

  private deleting() {
    const { gone } = this.state
    if (gone === "none") {
      this.part({ holeRole: "highlight", cornerRole: "highlight" })
      return
    }
    if (gone === "hole") {
      this.part({ hole: null })
      const c = circle(HOLE.x, 0, HOLE.r, 40)
      this.g.add(edgeLine([...c, c[0]].map(([x, y]) => at(x, y, PLATE.h + 0.1)), this.v.kit, true))
      this.g.add(tag(t("孔补平了", "Hole healed"), at(HOLE.x, 0, PLATE.h + 6)))
    } else if (gone === "fillet") {
      this.part({ r: 0 })
      this.g.add(tag(t("侧面延伸，角变尖", "Sides extend: a sharp corner"), at(PLATE.x1, -PLATE.y, PLATE.h + 8)))
    } else {
      this.part({ open: true })
      this.g.add(label(t("旁边的面合不拢，补不上", "The faces beside it can't close the gap"), at(BOSS.x, -BOSS.half, PLATE.h + BOSS.h + 12), FAIL))
    }
  }

  /** Three lengths from one tree: the hole keeps its distance from the right side in each. */
  private family() {
    const { inset } = this.state
    SIZES.forEach((L, i) => {
      const y = (i - 1) * 44
      const right = PLATE.x0 + L
      const hole = right - inset
      const ring = rect(PLATE.x0, right, -17, 17, 6)
      const h = circle(hole, 0, HOLE.r, 48)
      this.add(walls(ring, 0, 8), "model", 0, y)
      this.add(plate(ring, [h], 8), "model", 0, y)
      this.add(plate(ring, [h], 0, false), "model", 0, y)
      this.add(walls(h, 0, 8, true), "highlight", 0, y)
      this.g.add(tag(`${L}`, at(PLATE.x0 + 8, y, 9)))
      this.g.add(linearDim(this.v.kit, at(hole, y - 17, 8.2), at(right, y - 17, 8.2), at(0, -1, 0), 5, String(inset)))
    })
  }
}
