import * as THREE from "three"
import { label, line, linearDim, tag } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { tool } from "./cnc-tool"
import { bendRatio, BLOCK, BORE, DEPTH, leftover, partSpec, pocketRing, POCKET, RADIUS, REACH, ruleRadius, setupsFor, SIDE, type Relief, type Setup } from "./cnc-tool-access.part"
import { boxOf, circle, prism, rect, solid } from "./solids"
import { LessonScene } from "./scene"

/**
 * 4.2.1 · 4.2.2 「刀具够不够得着」: a block cut by an end mill. The pocket is cut layer by layer; every
 * feature is tried from three directions; the part is turned in a vise once per direction; the round tool leaves
 * a round corner; a thin tool in a deep pocket bends (tip deflection of a cantilever, L³/D⁴); and a
 * square-cornered insert goes in once the corners are relieved.
 *
 * Played (docs/dev/lesson-authoring.md): `enter(step)` rebuilds the step from scratch, demos stop with `gen`.
 */
export type AccessState = {
  step: number
  /** Cutting the pocket, 0–1. */
  cut: number
  from: Setup
  /** Which setup is on the machine, and the part turning from the one before (0–1). */
  at: number
  turn: number
  sideOnTop: boolean
  boreOnTop: boolean
  /** The corner step: tool diameter; the tool's own way into the corner and up again, 0–1. */
  d: number
  visit: number
  r: number
  depth: number
  relief: Relief
  /** The insert going down, 0–1. */
  fit: number
  // What the learner did themselves.
  triedFrom: Setup[]
  oneSetup: boolean
  triedDeep: boolean
  triedRelief: boolean
}

const initial = (): AccessState => ({
  step: 0,
  cut: 0,
  from: "top",
  at: 0,
  turn: 1,
  sideOnTop: false,
  boreOnTop: false,
  d: 12,
  visit: 1,
  r: RADIUS,
  depth: DEPTH,
  relief: "round",
  fit: 0,
  triedFrom: [],
  oneSetup: false,
  triedDeep: false,
  triedRelief: false,
})

export const setupsOf = (s: AccessState) => setupsFor(s.sideOnTop, s.boreOnTop)
/** Below the one-third rule: the tool has to be too thin for its length. */
export const tooThin = (s: AccessState) => s.r < ruleRadius(s.depth) - 1e-6
export const fits = (r: Relief) => r !== "round"

const FAIL = "border-destructive text-destructive font-sans"
const NOTE = "font-sans"
const TAGS = ["cut", "from", "turn", "visit", "r", "depth", "fit"]
/** The insert stands this much clear of the pocket all round. */
const CLEAR = 0.3
const TURN: Record<Setup, number> = { top: 0, front: -Math.PI / 2, under: -Math.PI }
const PASSES = 3

export class AccessScene extends LessonScene<AccessState> {
  private part = new THREE.Group()
  private extras = new THREE.Group()
  private badMat = new THREE.MeshBasicMaterial({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })
  private gen = 0

  constructor(v: Viewer, emit: (s: AccessState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.own(() => {
      this.badMat.dispose()
      this.v.kit.setSection(null)
    })
    this.root.add(this.part, this.extras)
  }

  enter(step: number) {
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const { triedFrom, oneSetup, triedDeep, triedRelief } = this.state
    // The deep-pocket step is cut open to see how far the tool reaches down.
    this.v.kit.setSection(step === 4 ? new THREE.Plane(new THREE.Vector3(0, 1, 0), 0) : null)
    this.set({ ...initial(), step, cut: step === 0 ? 0.02 : 1, triedFrom, oneSetup, triedDeep, triedRelief })
    const v = this.v
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1))
    if (step === 0) v.fit(box(-50, 50, -30, 30, 0, 78), { dir: new THREE.Vector3(0.55, -1.15, 0.95) })
    else if (step === 1) v.fit(box(-52, 52, -62, 34, -34, 72), { dir: new THREE.Vector3(0.75, -1.2, 0.35) })
    else if (step === 2) v.fit(box(-58, 58, -42, 42, -14, 100), { dir: new THREE.Vector3(0.6, -1.2, 0.6) })
    else if (step === 3) v.fit(box(-14, 17, -6, 26, 10, 32), { dir: new THREE.Vector3(-0.35, -0.75, 1.5) })
    else if (step === 4) v.fit(box(-52, 50, 0, 30, 0, 74), { dir: new THREE.Vector3(-0.3, -1.4, 0.42) })
    else v.fit(box(-52, 44, -30, 30, 0, 68), { dir: new THREE.Vector3(-0.5, -1.1, 1.15) })
  }

  // ------------------------------------------------------------ played (the demo of each step)

  cutTo(k: number, ms: number) {
    this.tween("cut", this.state.cut, k, ms, (cut) => ({ cut }), (x) => x)
  }

  look(from: Setup) {
    this.set({ from })
  }

  /** The next setup: the part comes out of the vise, turns and goes back in. */
  nextSetup(at: number, ms = 1200) {
    this.set({ at, turn: 0 })
    this.tween("turn", 0, 1, ms, (turn) => ({ turn }))
  }

  /** Both holes moved to the top face: one setup does it all. */
  allOnTop(ms = 1200) {
    this.set({ sideOnTop: true, boreOnTop: true, at: 0, turn: 0 })
    this.tween("turn", 0, 1, ms, (turn) => ({ turn }))
  }

  visitCorner(ms = 3400) {
    this.set({ visit: 0 })
    this.tween("visit", 0, 1, ms, (visit) => ({ visit }), (x) => x)
  }

  radiusTo(r: number, ms = 1200) {
    this.tween("r", this.state.r, r, ms, (v) => ({ r: Math.round(v * 2) / 2 }))
  }

  /** Try the insert with these corners: down until it seats or jams. */
  tryFit(relief: Relief, ms = 1300) {
    this.set({ relief, fit: 0 })
    this.tween("fit", 0, 1, ms, (fit) => ({ fit }))
  }

  private tween(tg: string, from: number, to: number, ms: number, patch: (v: number) => Partial<AccessState>, ease?: (t: number) => number) {
    const g = this.gen
    this.v.tweens.run(ms, (k) => g === this.gen && this.set(patch(from + (to - from) * k)), { tag: tg, ease })
  }

  // ------------------------------------------------------------ the learner's controls

  setCut(cut: number) {
    this.v.tweens.cancel("cut")
    this.set({ cut })
  }

  setFrom(from: Setup) {
    this.set({ from, triedFrom: [...new Set([...this.state.triedFrom, from])] })
  }

  setPlaces(patch: { sideOnTop?: boolean; boreOnTop?: boolean }) {
    this.v.tweens.cancel("turn")
    const next = { ...this.state, ...patch }
    const one = setupsOf(next).length === 1
    this.set({ ...patch, at: setupsOf(next).length - 1, turn: 1, oneSetup: this.state.oneSetup || one })
  }

  showSetup(at: number) {
    if (at !== this.state.at) this.nextSetup(at, 900)
  }

  setTool(d: number) {
    this.v.tweens.cancel("visit")
    this.set({ d, visit: 1 })
  }

  setRadius(r: number) {
    this.v.tweens.cancel("r")
    this.set({ r })
    this.noteDeep()
  }

  setDepth(depth: number) {
    this.v.tweens.cancel("depth")
    this.set({ depth })
    this.noteDeep()
  }

  private noteDeep() {
    if (tooThin(this.state) && !this.state.triedDeep) this.set({ triedDeep: true })
  }

  pickRelief(relief: Relief) {
    this.set({ triedRelief: this.state.triedRelief || relief !== "round" })
    this.tryFit(relief, 1000)
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    this.badMat.color.copy(this.v.tokens.bad)
    this.clear(this.part)
    this.clear(this.extras)
    this.part.position.set(0, 0, 0)
    this.part.rotation.set(0, 0, 0)
    const s = this.state
    ;[this.cutting, this.reaching, this.setups, this.insideCorner, this.deepPocket, this.insert][s.step]?.call(this)
    this.v.invalidate()
  }

  /** Step 1: the pocket so far. Each pass grows from the tool's own circle to the full outline, one layer deeper. */
  private cutting() {
    const { cut } = this.state
    const kit = this.v.kit
    const { x0, x1, y0, y1 } = POCKET
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2]
    const [hw, hh] = [(x1 - x0) / 2, (y1 - y0) / 2]
    const u = Math.min(cut, 0.9999) * PASSES
    const pass = Math.floor(u)
    const f = Math.max(0, (u - pass - 0.08) / 0.92)
    const plunge = Math.min(1, (u - pass) / 0.08)
    const layer = DEPTH / PASSES
    const zPrev = BLOCK.z - pass * layer
    const zNow = zPrev - layer * plunge
    const [w, h] = [RADIUS + 0.05 + (hw - RADIUS - 0.05) * f, RADIUS + 0.05 + (hh - RADIUS - 0.05) * f]
    const now = rect(cx - w, cx + w, cy - h, cy + h, RADIUS)
    const done = cut >= 1
    const inner = { id: "now", ring: now, z: zNow }
    const pocket = done
      ? { id: "pocket", ring: pocketRing(RADIUS), z: BLOCK.z - DEPTH }
      : pass === 0
        ? { ...inner, id: "now" }
        : { id: "pocket", ring: pocketRing(RADIUS), z: zPrev, in: f > 0.995 ? [] : [inner] }
    this.part.add(solid(partSpec({ bare: true, pocket }), kit, (id) => (id === "now" || (done && id === "pocket") ? "highlight" : "model")))
    // The tool runs round the edge of what is cut, several times a pass.
    const cutter = tool(kit, { d: RADIUS * 2, out: 30 })
    const [a, b] = [w - RADIUS, h - RADIUS]
    const q = ((f * 4) % 1) * 4
    const side = Math.floor(q) % 4
    const m = q - Math.floor(q)
    const path = [[-a + 2 * a * m, -b], [a, -b + 2 * b * m], [a - 2 * a * m, b], [-a, b - 2 * b * m]][side]
    cutter.position.set(cx + (done ? 0 : path[0]), cy + (done ? 0 : path[1]), done ? BLOCK.z + 14 : zNow)
    this.extras.add(cutter)
  }

  /** Step 2: from one direction, what the tool can get at (blue) and what it can't (orange). */
  private reaching() {
    const { from } = this.state
    const kit = this.v.kit
    const ok = REACH[from]
    this.part.add(solid(partSpec({}), kit, (id) => (["pocket", "hole", "side", "bore"].includes(id) ? (ok.includes(id) ? "highlight" : "modified") : "model")))
    const cutter = tool(kit, { d: from === "top" ? 12 : from === "front" ? SIDE.r * 2 : 10, out: 34 })
    if (from === "top") cutter.position.set(-15, 0, BLOCK.z - DEPTH)
    else if (from === "front") {
      cutter.rotation.x = Math.PI / 2
      cutter.position.set(SIDE.x, -BLOCK.y + SIDE.depth, SIDE.z)
    } else {
      cutter.rotation.x = Math.PI
      cutter.position.set(BORE.x, BORE.y, BORE.depth)
    }
    this.extras.add(cutter)
    const say = (id: string, name: string, p: THREE.Vector3) => this.extras.add(ok.includes(id) ? tag(name, p) : label(name, p, FAIL))
    say("pocket", ok.includes("pocket") ? t("型腔", "Pocket") : t("型腔：够不着", "Pocket: out of reach"), new THREE.Vector3(-34, -24, BLOCK.z + 4))
    say("side", ok.includes("side") ? t("侧孔", "Side hole") : t("侧孔：够不着", "Side hole: out of reach"), new THREE.Vector3(SIDE.x - 4, -BLOCK.y, SIDE.z + 10))
    say("bore", ok.includes("bore") ? t("底面沉孔", "Counterbore below") : t("底面沉孔：够不着", "Counterbore below: out of reach"), new THREE.Vector3(BORE.x + 4, BORE.y, -14))
  }

  /** Step 3: the part in the vise, turned so that this setup's side faces the tool. */
  private setups() {
    const s = this.state
    const kit = this.v.kit
    const list = setupsOf(s)
    const now = list[Math.min(s.at, list.length - 1)]
    // On the way back to one setup the part comes from wherever it was: from upside down.
    const before = s.at > 0 ? list[s.at - 1] : s.turn < 1 ? "under" : "top"
    const angle = TURN[before] + (TURN[now] - TURN[before]) * s.turn
    const active = [...(now === "top" ? ["pocket", "hole", ...(s.sideOnTop ? ["side"] : []), ...(s.boreOnTop ? ["bore"] : [])] : now === "front" ? ["side"] : ["bore"])]
    const seated = s.turn >= 1
    this.part.add(solid(partSpec({ sideOnTop: s.sideOnTop, boreOnTop: s.boreOnTop }), kit, (id) => (seated && active.includes(id) ? "highlight" : "model")))
    const rot = new THREE.Matrix4().makeRotationX(angle)
    const corners = [-BLOCK.y, BLOCK.y].flatMap((y) => [0, BLOCK.z].map((z) => new THREE.Vector3(0, y, z).applyMatrix4(rot)))
    const [lo, y0, y1] = [Math.min(...corners.map((c) => c.z)), Math.min(...corners.map((c) => c.y)), Math.max(...corners.map((c) => c.y))]
    const lift = 16 * Math.sin(Math.PI * s.turn)
    this.part.rotation.x = angle
    this.part.position.set(0, -(y0 + y1) / 2, -lo + lift)
    this.part.updateMatrixWorld()
    // The jaws hold the lowest 8 mm of whatever faces front and back.
    const half = (y1 - y0) / 2 + 10 * Math.sin(Math.PI * s.turn)
    for (const side of [-1, 1]) {
      const [a, b] = side < 0 ? [-half - 9, -half] : [half, half + 9]
      this.extras.add(boxOf(-56, 56, a, b, -10, 8, kit, "modelDark"))
    }
    this.extras.add(boxOf(-56, 56, -42, 42, -14, -10, kit, "modelDark"))
    if (seated) {
      const cutter = tool(kit, { d: now === "top" ? 12 : 10, out: 34 })
      const p = now === "top" ? new THREE.Vector3(-15, 0, BLOCK.z) : now === "front" ? new THREE.Vector3(SIDE.x, -BLOCK.y, SIDE.z) : new THREE.Vector3(BORE.x, BORE.y, 0)
      cutter.position.copy(p.applyMatrix4(this.part.matrixWorld)).add(new THREE.Vector3(0, 0, 3))
      this.extras.add(cutter)
    }
    const n = list.length
    this.extras.add(label(n === 1 ? t("一次装夹，全部加工完", "One setup does it all") : t(`第 ${s.at + 1} 次装夹，共 ${n} 次`, `Setup ${s.at + 1} of ${n}`), new THREE.Vector3(-14, -52, -12), NOTE))
  }

  /** Step 4: the square corner drawn (dashed), the round tool in it, and what it leaves (orange). */
  private insideCorner() {
    const { d, visit } = this.state
    const kit = this.v.kit
    const r = d / 2
    const z = BLOCK.z - DEPTH
    const cut = visit > 0.62
    // Until the tool has turned the corner, the corner's stock is still whole; then only the leftover is.
    this.part.add(solid(partSpec({ bare: true, ring: pocketRing(r) }), kit))
    if (cut) {
      const left = prism(leftover(r, undefined, undefined, 0.08), z, BLOCK.z + 0.05, kit, "modified")
      this.extras.add(left)
    }
    const [cx, cy] = [POCKET.x1 - r, POCKET.y1 - r]
    if (visit < 1) {
      const cutter = tool(kit, { d, out: 24, holder: 0 })
      const u = visit / 0.62
      const [x, y] = u < 0.5 ? [cx - 26 * (1 - u * 2), cy] : [cx, cy - 26 * Math.min(1, (u - 0.5) * 2)]
      const up = visit > 0.62 ? ((visit - 0.62) / 0.38) * 60 : 0
      cutter.position.set(x, y, z + up)
      this.extras.add(cutter)
    }
    const zt = BLOCK.z + 0.15
    if (cut) {
      this.extras.add(line([...circle(cx, cy, r), circle(cx, cy, r)[0]].map(([x, y]) => new THREE.Vector3(x, y, zt)), kit.sketch))
      this.extras.add(line([new THREE.Vector3(cx, cy, zt), new THREE.Vector3(cx - r, cy, zt)], kit.sketch))
      this.extras.add(label(`R${r}`, new THREE.Vector3(cx - r / 2, cy, zt)))
      this.extras.add(label(t("切不到，留在角上", "Out of reach: left behind"), new THREE.Vector3(POCKET.x1 + 1, POCKET.y1 + 2.5, zt), "border-warning text-warning font-sans"))
    }
    const { x1, y1 } = POCKET
    this.extras.add(line([new THREE.Vector3(x1 - 20, y1, zt), new THREE.Vector3(x1, y1, zt), new THREE.Vector3(x1, y1 - 20, zt)], kit.construction))
  }

  /** Step 5: cut open along the middle. A tool of the corner's radius, as long as the pocket is deep, bends under load. */
  private deepPocket() {
    const s = this.state
    const kit = this.v.kit
    const z = BLOCK.z - s.depth
    const bad = tooThin(s)
    this.part.add(solid(partSpec({ bare: true, ring: pocketRing(s.r), depth: s.depth }), kit, (id) => (id === "pocket" ? "highlight" : "model")))
    const rel = bendRatio(s.r, s.depth)
    // Drawn, not to scale: the ratio is computed, the picture only has to show more and less.
    const push = Math.min(5, 0.35 * rel ** 0.62)
    const cutter = tool(kit, { d: s.r * 2, out: s.depth + 4, bend: new THREE.Vector2(-push, 0), holder: 9 })
    cutter.position.set(POCKET.x1 - s.r, POCKET.y1 - s.r, z)
    this.extras.add(cutter)
    const front = 0
    this.extras.add(linearDim(kit, new THREE.Vector3(POCKET.x0, front, z), new THREE.Vector3(POCKET.x0, front, BLOCK.z), new THREE.Vector3(1, 0, 0), 12, String(s.depth)))
    this.extras.add(label(`R${s.r}`, new THREE.Vector3(POCKET.x1 + 6, POCKET.y1, BLOCK.z + 3)))
    if (bad) {
      // Chatter: the wall by the corner comes out in ripples.
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 40; i++) pts.push(new THREE.Vector3(POCKET.x1 - s.r + (i % 2 ? 0.9 : -0.9) - 0.5, POCKET.y1 - 0.4, z + (s.depth * i) / 40))
      const ripple = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.28, 5, false), this.badMat)
      ripple.raycast = () => {}
      this.extras.add(ripple)
      this.extras.add(label(t(`刀粗 ${s.r * 2}、伸出 ${s.depth}：弯、震、留刀纹`, `Ø${s.r * 2} tool, ${s.depth} deep: it bends and chatters`), new THREE.Vector3(POCKET.x0 + 14, 0, BLOCK.z + 12), FAIL))
    }
  }

  /** Step 6: a square-cornered insert goes into the pocket, or jams on its round corners. */
  private insert() {
    const s = this.state
    const kit = this.v.kit
    const how = s.relief === "tab" ? "round" : s.relief
    const r = 5
    const floor = BLOCK.z - DEPTH
    this.part.add(solid(partSpec({ bare: true, ring: pocketRing(r, how) }), kit, (id) => (id === "pocket" ? "highlight" : "model")))
    const box = { x0: POCKET.x0 + CLEAR, x1: POCKET.x1 - CLEAR, y0: POCKET.y0 + CLEAR, y1: POCKET.y1 - CLEAR }
    const ring = s.relief === "tab" ? pocketRing(r + 1, "round", box) : rect(box.x0, box.x1, box.y0, box.y1)
    const start = BLOCK.z + 24
    const end = fits(s.relief) ? floor : BLOCK.z
    const z = start + (end - start) * s.fit
    this.extras.add(prism(ring, z, z + 12, kit, "modelDark"))
    if (!fits(s.relief) && s.fit > 0.95) {
      for (const [x, y, sx, sy] of [[box.x1, box.y0, 1, -1], [box.x1, box.y1, 1, 1], [box.x0, box.y1, -1, 1], [box.x0, box.y0, -1, -1]]) {
        const c = prism(leftover(r, [x, y], [sx, sy]), BLOCK.z - 0.05, BLOCK.z + 12.1, kit, "modified")
        c.traverse((o) => o instanceof THREE.Mesh && (o.material = this.badMat))
        this.extras.add(c)
      }
      this.extras.add(label(t("四个角顶住了，放不下去", "All four corners jam: it won't go in"), new THREE.Vector3(POCKET.x0 + 10, POCKET.y0, BLOCK.z + 18), FAIL))
    } else if (fits(s.relief) && s.fit > 0.95) this.extras.add(tag(t("放到底了", "Seated"), new THREE.Vector3((POCKET.x0 + POCKET.x1) / 2, 0, floor + 13)))
  }
}
