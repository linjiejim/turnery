import * as THREE from "three"
import { label, linearDim, tag } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import type { SurfaceRole } from "@/three/materials"
import { t } from "@/lib/i18n"
import { BATTERY, BOARD, boardPose, BOX, LEDGES, LID, LID_STOP, overlap, PIPE, PLACED, POST_R, POST_TOP, POSTS, reach, SCREW, worstGap } from "./interference.part"
import { boxOf, circle, prism, rect, solid } from "./solids"
import { LessonScene } from "./scene"

/**
 * 2.1.5 「干涉与碰撞检查」: a closed box hiding a battery that runs into a screw post; the check that finds it, the
 * overlap measured, the overlaps that are meant to be there, a gap too small to build, a lid that hits a pipe
 * once it swings, and a board that fits but can't get in the straight way.
 *
 * Played (docs/dev/lesson-authoring.md): `enter(step)` rebuilds the step from scratch, demos stop with `gen`.
 */
export type ClashState = {
  step: number
  /** Everything else see-through, the overlaps in red. */
  checked: boolean
  bx: number
  /** The overlaps that are meant to be there are crossed off. */
  sorted: boolean
  angle: number
  tilted: boolean
  /** The board's way in, 0–1. */
  way: number
  // What the learner did themselves.
  cleared: boolean
  swung: boolean
  triedWay: boolean
}

const initial = (): ClashState => ({ step: 0, checked: false, bx: PLACED, sorted: false, angle: 0, tilted: false, way: 0, cleared: false, swung: false, triedWay: false })

const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["bx", "angle", "way"]
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

export class ClashScene extends LessonScene<ClashState> {
  private g = new THREE.Group()
  private badMat = new THREE.MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  private gen = 0

  constructor(v: Viewer, emit: (s: ClashState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.root.add(this.g)
    this.own(() => {
      this.badMat.dispose()
      this.v.kit.setSection(null)
    })
  }

  enter(step: number) {
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const { cleared, swung, triedWay } = this.state
    // The last step is cut open across the board, to watch it pass the ledges.
    this.v.kit.setSection(step === 6 ? new THREE.Plane(new THREE.Vector3(0, 1, 0), 6) : null)
    this.set({ ...initial(), step, checked: step >= 2 && step <= 4, bx: step === 4 ? PLACED - 4.1 : PLACED, cleared, swung, triedWay })
    const box = (a: THREE.Vector3, b: THREE.Vector3, dir: THREE.Vector3) => this.v.fit(new THREE.Box3(a, b), { dir })
    if (step === 2) box(at(-14, -32, 0), at(48, 10, 34), at(0.35, -1.1, 1.2))
    else if (step === 4) box(at(4, -30, 0), at(44, -6, 30), at(0.2, -1.1, 1.25))
    else if (step === 5) box(at(-50, -34, 0), at(50, 70, 100), at(1.3, -0.75, 0.42))
    else if (step === 6) box(at(-54, -6, 0), at(54, 32, 62), at(0.12, -1.4, 0.38))
    else box(at(-50, -32, 0), at(50, 32, 38), at(0.6, -1.15, 0.95))
  }

  // ------------------------------------------------------------ played

  check() {
    this.set({ checked: true })
  }
  sort() {
    this.set({ sorted: true })
  }
  moveTo(bx: number, ms = 1200) {
    this.tween("bx", this.state.bx, bx, ms, (v) => ({ bx: Math.round(v * 10) / 10 }))
  }
  swingTo(angle: number, ms = 2200) {
    this.tween("angle", this.state.angle, angle, ms, (v) => ({ angle: Math.round(v) }))
  }
  insert(tilted: boolean, ms = 2600) {
    this.set({ tilted, way: 0 })
    this.tween("way", 0, 1, ms, (way) => ({ way }), (x) => x)
  }

  private tween(tg: string, from: number, to: number, ms: number, patch: (v: number) => Partial<ClashState>, ease?: (t: number) => number) {
    const g = this.gen
    this.v.tweens.run(ms, (k) => g === this.gen && this.set(patch(from + (to - from) * k)), { tag: tg, ease })
  }

  // ------------------------------------------------------------ the learner's controls

  pickX(bx: number) {
    this.v.tweens.cancel("bx")
    this.set({ bx, cleared: this.state.cleared || reach(bx) <= 0 })
  }
  pickChecked(checked: boolean) {
    this.set({ checked })
  }
  pickSorted(sorted: boolean) {
    this.set({ sorted })
  }
  pickAngle(angle: number) {
    this.v.tweens.cancel("angle")
    this.set({ angle, swung: this.state.swung || angle >= LID_STOP })
  }
  pickWay(patch: { tilted?: boolean; way?: number }) {
    this.v.tweens.cancel("way")
    const tilted = patch.tilted ?? this.state.tilted
    this.set({ ...patch, triedWay: this.state.triedWay || (tilted && (patch.way ?? 0) >= 1) })
    if (patch.tilted !== undefined) this.insert(patch.tilted, 2200)
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    this.badMat.color.copy(this.v.tokens.bad)
    this.clear(this.g)
    const { step } = this.state
    if (step === 5) this.swinging()
    else if (step === 6) this.goingIn()
    else this.packed()
    this.v.invalidate()
  }

  private bad(g: THREE.Object3D) {
    g.traverse((o) => o instanceof THREE.Mesh && (o.material = this.badMat))
    this.g.add(g)
  }

  private shell(role: SurfaceRole, posts = true) {
    const { x, y, z, wall } = BOX
    this.g.add(solid({ ring: rect(-x, x, -y, y, 5), z0: 0, z1: z, top: [{ id: "in", ring: rect(-x + wall, x - wall, -y + wall, y - wall, 2.5), z: wall }] }, this.v.kit, () => role))
    if (posts) for (const [px, py] of POSTS) this.g.add(prism(circle(px, py, POST_R, 36), wall, POST_TOP, this.v.kit, role, [{ id: "pilot", ring: circle(px, py, SCREW.pilot, 24), z: 8 }]))
  }

  private lid(role: SurfaceRole) {
    return prism(rect(-BOX.x, BOX.x, -BOX.y, BOX.y, 5), 0, LID, this.v.kit, role)
  }

  /** Steps 1–5: the box, its battery and its screws. */
  private packed() {
    const { step, checked, bx, sorted } = this.state
    const kit = this.v.kit
    const { w, y0, y1, z0, h } = BATTERY
    const open = step === 2 || step === 4
    this.shell(checked ? "ghost" : "model")
    this.g.add(prism(rect(bx - w / 2, bx + w / 2, y0, y1, 1.5), z0, z0 + h, kit, checked ? (open ? "modelDark" : "ghost") : "modelDark"))
    if (!open) {
      const lid = this.lid(checked ? "ghost" : "model")
      lid.position.z = BOX.z
      this.g.add(lid)
      for (const [px, py] of POSTS) {
        this.g.add(prism(circle(px, py, 2.8, 28), BOX.z + LID, BOX.z + LID + 1.6, kit, checked ? "ghost" : "metal"))
        if (step === 3) this.g.add(prism(circle(px, py, SCREW.pilot, 20), POST_TOP - SCREW.length, BOX.z + LID, kit, "ghost"))
      }
    }
    const hit = overlap(bx)
    if (checked && hit) this.bad(prism(hit, z0, z0 + h, kit))
    if (step === 3) {
      // The threads: on purpose, crossed off or not.
      for (const [px, py] of POSTS) {
        const ring = prism(circle(px, py, SCREW.r, 28), POST_TOP - SCREW.length, POST_TOP, kit, sorted ? "ghost" : "modified", [{ id: "in", ring: circle(px, py, SCREW.pilot, 24), z: POST_TOP - SCREW.length, open: true }])
        this.g.add(ring)
        if (!sorted) this.g.add(label(t("螺纹", "Thread"), at(px, py, POST_TOP + 14), "border-warning text-warning font-sans"))
      }
      this.g.add(label(t("电池撞上螺丝柱", "Battery runs into the post"), at(POSTS[0][0] - 2, -BOX.y, 6), FAIL))
    }
    if (checked && step === 1 && hit) this.g.add(label(t("找到 1 处：电池和螺丝柱", "1 found: battery and screw post"), at(24, -BOX.y, 6), FAIL))
    if (step === 2) {
      const d = reach(bx)
      const [cx, cy] = POSTS[0]
      const z = z0 + h + 0.4
      if (d > 0) this.g.add(linearDim(kit, at(cx - POST_R, cy - POST_R, z), at(bx + w / 2, cy - POST_R, z), at(0, -1, 0), 7, d.toFixed(1)))
      else this.g.add(tag(t("分开了", "Clear"), at(cx - 4, cy - 10, z)))
      this.g.add(tag(t("电池", "Battery"), at(bx - 8, -12, z)), tag(t("螺丝柱", "Post"), at(cx + 4, cy + 4, POST_TOP)))
    }
    if (step === 4) {
      const gap = -reach(bx)
      const [cx, cy] = POSTS[0]
      const z = z0 + h + 0.4
      if (gap > 0) this.g.add(linearDim(kit, at(bx + w / 2, cy, z), at(cx - POST_R, cy, z), at(0, -1, 0), 9, gap.toFixed(1)))
      if (worstGap(gap) < 0) this.g.add(label(t("误差凑到一起，还是会顶上", "Add up the errors and they still touch"), at(cx - 8, cy + 12, POST_TOP + 4), FAIL))
    }
  }

  /** Step 6: the lid turning about its back edge towards the pipe. */
  private swinging() {
    const { angle } = this.state
    const kit = this.v.kit
    this.shell("model", false)
    const pose = (deg: number, role: SurfaceRole) => {
      const g = new THREE.Group()
      const lid = this.lid(role)
      lid.position.y = -BOX.y
      g.add(lid)
      g.position.set(0, BOX.y, BOX.z)
      g.rotation.x = (-deg * Math.PI) / 180
      return g
    }
    // Where it has been: the space it sweeps.
    for (let a = 0; a < angle - 6; a += 24) this.g.add(pose(a, "ghost"))
    const hit = angle >= LID_STOP
    this.g.add(pose(Math.min(angle, LID_STOP), hit ? "modified" : "highlight"))
    const pipe = prism(circle(0, 0, PIPE.r, 36), -58, 58, kit, "metal")
    pipe.rotation.y = Math.PI / 2
    pipe.position.set(0, PIPE.y, PIPE.z)
    if (hit) this.bad(pipe)
    else this.g.add(pipe)
    this.g.add(boxOf(-58, -54, PIPE.y - 4, PIPE.y + 4, 0, PIPE.z, kit, "modelDark"), boxOf(54, 58, PIPE.y - 4, PIPE.y + 4, 0, PIPE.z, kit, "modelDark"))
    this.g.add(hit ? label(t(`开到 ${LID_STOP}° 就撞上了`, `It hits at ${LID_STOP}°`), at(50, PIPE.y, PIPE.z + 16), FAIL) : tag(`${angle}°`, at(50, BOX.y, BOX.z + 10)))
  }

  /** Step 7: the board going in, cut open: straight down it lands on the ledges, tilted it gets under them. */
  private goingIn() {
    const { tilted, way } = this.state
    const kit = this.v.kit
    this.shell("model", false)
    for (const [a, b] of [LEDGES.left, LEDGES.right]) this.g.add(boxOf(a, b, -24, 24, LEDGES.z0, LEDGES.z1, kit, "modelDark"))
    for (const x of [-40, 38]) this.g.add(boxOf(x - 2, x + 2, -20, 20, BOX.wall, BOARD.seat, kit))
    const p = boardPose(way, tilted)
    const jam = !tilted && way > 0.66
    const board = boxOf(0, BOARD.w, -BOARD.y, BOARD.y, 0, BOARD.t, kit, jam ? "modified" : "highlight")
    board.position.set(p.x, 0, p.z)
    board.rotation.y = (-p.tilt * Math.PI) / 180
    this.g.add(board)
    if (jam) {
      this.bad(boxOf(SEAT_LEFT, LEDGES.left[1], -24.2, 24.2, LEDGES.z1 - 0.3, LEDGES.z1 + 1.9, kit))
      this.bad(boxOf(LEDGES.right[0], SEAT_LEFT + BOARD.w, -24.2, 24.2, LEDGES.z1 - 0.3, LEDGES.z1 + 1.9, kit))
      this.g.add(label(t("两边的卡边挡住了", "Both ledges are in the way"), at(0, -6, 40), FAIL))
    } else if (tilted && way >= 1) this.g.add(tag(t("到位了", "Seated"), at(0, -6, 27)))
  }
}
const SEAT_LEFT = -44.5
