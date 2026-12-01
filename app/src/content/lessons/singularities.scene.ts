import * as THREE from "three"
import { LineMaterial } from "three/addons/lines/LineMaterial.js"
import { face, label, line, tag } from "@/three/build"
import type { V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import { gridGeometry, isoCurves, noPick, orient, paintZebra, params, sampleGrid, segmentsGeometry, zebraMaterial, type Grid, type SurfFn } from "./patch-layout.surf"
import {
  CORNER_TOP,
  SPLIT_QUADS,
  TRI_SAG,
  apexOf,
  bigCornerPatch,
  cornerContext,
  domeH,
  domeN,
  limitNormals,
  meridian,
  offsetGrid,
  poleDome,
  quadOnCorner,
  ringPoly,
  spreadDeg,
  triCorner,
  trimmedCornerIsos,
  trimmedTop,
  untrimmedTop,
  wallGrid,
  type Shape,
} from "./singularities.geom"

/**
 * 5.4.2 「四边面、奇点与收敛点的处理」: a dome top collapsed to a pole versus a four-sided patch
 * trimmed by the outline; round (an axis of revolution) versus a rounded square; the row of control
 * points next to the pole; then a box corner as a three-sided patch with a collapsed edge, what an
 * offset does to it, and the corner as three four-sided patches or one larger four-sided patch trimmed.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, so the lesson can jump back as well as on. The demos (`collapse`, `epsTo`, `offsetTo` and the
 * switches ending in `To`) record nothing; the learner's own controls stop a demo still moving the same
 * number and tick the 试一试. At a pole whose meridians come in with different normals the normals are
 * drawn and labelled; an offset of the three-sided patch shows its collapsed point opening into a curve.
 */
export type Display = "shade" | "iso" | "zebra"
export type Topo = "pole" | "quad"
export type CornerTopo = "tri" | "split" | "trim"

export type SingState = {
  step: number
  display: Display
  topo: Topo
  shape: Shape
  /** How much lower the ring of control points next to the pole sits along the diagonals (mm). */
  eps: number
  /** How far up the pole dome reaches in v (1: its whole top edge has shrunk into the pole). */
  reach: number
  corner: CornerTopo
  /** The corner patch offset inward by this much (mm); 0 draws no offset. */
  offset: number
  /** Played: the degenerate point of the corner is named in the scene. */
  named: boolean
  // What the learner did themselves (the 试一试 ticks); demos record nothing.
  clickedPole: boolean
  zebraPole: boolean
  zebraQuad: boolean
  roundPole: boolean
  flattened: boolean
  foundPoint: boolean
  seenSplit: boolean
  seenTrim: boolean
  offsetClosed: boolean
}

/** Normals further apart than this (degrees) count as no single tangent plane. */
export const SPREAD_OK = 1
const FAIL = "border-destructive text-destructive font-sans"
const MUTED = "font-sans text-muted-foreground"
const FAN = 12
const UP = new THREE.Vector3(0, 0, 1)
const OUT = new THREE.Vector3(1, 1, 1).normalize()

const initial = (): SingState => ({
  step: 0,
  display: "iso",
  topo: "pole",
  shape: "square",
  eps: 1.5,
  reach: 1,
  corner: "tri",
  offset: 0,
  named: false,
  clickedPole: false,
  zebraPole: false,
  zebraQuad: false,
  roundPole: false,
  flattened: false,
  foundPoint: false,
  seenSplit: false,
  seenTrim: false,
  offsetClosed: false,
})

/** Each step's start, on top of `initial()`: the first starts with the top edge still open, and its demo shrinks it. */
const START: Partial<SingState>[] = [{ reach: 0.75 }, {}, { display: "zebra" }, { display: "zebra" }, {}, { display: "shade" }, {}]

type Num = "reach" | "eps" | "offset"

export class SingScene extends LessonScene<SingState> {
  private body = new THREE.Group()
  private marks = new THREE.Group()
  private pickables: THREE.Mesh[] = []
  private zebra = zebraMaterial(new THREE.Vector3(0.35, 1, 0.2))
  private dotMat = new THREE.MeshBasicMaterial()
  private badDotMat = new THREE.MeshBasicMaterial()
  private badMat = new LineMaterial({ linewidth: 3, worldUnits: false })
  private badThin = new THREE.LineBasicMaterial()
  private down: { x: number; y: number } | null = null
  /** Bumped on every enter(): a demo of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: SingState) => void) {
    super(v, emit, initial())
    v.setGrid(80, 10)
    this.root.add(this.body, this.marks)
    const el = v.renderer.domElement
    const onDown = (e: PointerEvent) => (this.down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null)
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return
      this.onClick(e)
    }
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    this.own(() => {
      el.removeEventListener("pointerdown", onDown)
      el.removeEventListener("pointerup", onUp)
    })
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played: it can jump back as well as on).
    this.gen++
    for (const k of ["reach", "eps", "offset"] as const) this.v.tweens.cancel(k)
    const s = this.state
    this.set({
      ...initial(),
      ...START[step],
      step,
      clickedPole: s.clickedPole,
      zebraPole: s.zebraPole,
      zebraQuad: s.zebraQuad,
      roundPole: s.roundPole,
      flattened: s.flattened,
      foundPoint: s.foundPoint,
      seenSplit: s.seenSplit,
      seenTrim: s.seenTrim,
      offsetClosed: s.offsetClosed,
    })
    this.view(step)
  }

  private view(step: number) {
    const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1))
    // The whole dome; with the normals above it; its top close up; the corner with the box around it; the corner's top close up.
    if (step === 0) this.frame(box(-34, -34, 0, 34, 34, 32), new THREE.Vector3(0.45, -1, 0.95))
    else if (step <= 2) this.frame(box(-32, -32, 6, 32, 32, 30 + FAN), new THREE.Vector3(0.45, -1, 1.1))
    else if (step === 3) this.frame(box(-22, -22, 14, 22, 22, 30 + FAN), new THREE.Vector3(0.45, -1, 1.2))
    else if (step === 5) this.frame(box(-2, -2, 4, 21, 15, 17), new THREE.Vector3(1, 0.75, 0.95))
    else this.frame(box(-10, -10, -10, 27, 19, 14), new THREE.Vector3(1, 0.75, 0.95))
  }

  /**
   * Look along `dir` with the box in view, fitted to the view's shape (the course list open, a phone), with
   * the bottom quarter kept clear for the subtitles and the play bar.
   */
  private frame(box: THREE.Box3, dir: THREE.Vector3) {
    const cam = this.v.camera
    const d = dir.clone().normalize()
    const right = UP.clone().cross(d).normalize()
    const up = d.clone().cross(right).normalize()
    const c = box.getCenter(new THREE.Vector3())
    let [u0, u1, v0, v1, near] = [Infinity, -Infinity, Infinity, -Infinity, 0]
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const p = new THREE.Vector3(x, y, z).sub(c)
          u0 = Math.min(u0, p.dot(right))
          u1 = Math.max(u1, p.dot(right))
          v0 = Math.min(v0, p.dot(up))
          v1 = Math.max(v1, p.dot(up))
          near = Math.max(near, p.dot(d))
        }
    const w = u1 - u0
    const h = v1 - v0
    // A twentieth of the height free at the top (the chips), a quarter at the bottom.
    const H = h / 0.7
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
    const tanH = tanV * cam.aspect
    const dist = Math.max(H / 2 / tanV, (w * 1.08) / 2 / tanH) + near
    const mid = c.clone().addScaledVector(right, (u0 + u1) / 2).addScaledVector(up, (v0 + v1) / 2)
    const target = mid.addScaledVector(up, h / 2 + 0.05 * H - H / 2)
    this.v.flyTo(target.clone().addScaledVector(d, dist), target, 850)
  }

  // ------------------------------------------------------------ played (demos record nothing)

  /** Played: the dome's top edge shrinks into the pole. */
  collapse(ms = 1600) {
    this.tweenTo("reach", 1, ms)
  }

  /** Played: the ring of control points next to the pole rises or sinks to `eps`. */
  epsTo(eps: number, ms = 1400) {
    this.tweenTo("eps", eps, ms)
  }

  /** Played: the corner patch is offset inward by `d`. */
  offsetTo(d: number, ms = 1300) {
    this.tweenTo("offset", d, ms)
  }

  displayTo(display: Display) {
    this.set({ display })
  }

  topoTo(topo: Topo) {
    this.set({ topo })
  }

  shapeTo(shape: Shape) {
    this.set({ shape })
  }

  cornerTo(corner: CornerTopo) {
    this.set({ corner })
  }

  /** Played: name the corner's degenerate point. */
  namePoint() {
    this.set({ named: true })
  }

  private tweenTo(key: Num, to: number, ms: number) {
    const g = this.gen
    const from = this.state[key]
    if (from === to) return
    this.v.tweens.run(
      ms,
      (k) => {
        if (g !== this.gen) return
        this.set({ [key]: Math.round((from + (to - from) * k) * 100) / 100 } as Partial<SingState>)
      },
      { tag: key },
    )
  }

  // ------------------------------------------------------------ the learner's controls

  setDisplay(display: Display) {
    this.learn({ display })
  }

  setTopo(topo: Topo) {
    this.learn({ topo })
  }

  setShape(shape: Shape) {
    this.learn({ shape })
  }

  setCorner(corner: CornerTopo) {
    this.learn({ corner })
  }

  setReach(reach: number) {
    this.v.tweens.cancel("reach")
    this.learn({ reach })
  }

  setEps(eps: number) {
    this.v.tweens.cancel("eps")
    this.learn({ eps })
  }

  setOffset(offset: number) {
    this.v.tweens.cancel("offset")
    this.learn({ offset })
  }

  /** 先猜再看: the rounded-square pole under zebra stripes. */
  revealPole() {
    this.learn({ topo: "pole", display: "zebra" })
  }

  /** The learner's change: ticked off where it does what the step's 试一试 asks. */
  private learn(patch: Partial<SingState>) {
    const n = { ...this.state, ...patch }
    const tick: Partial<SingState> = {}
    if (n.step === 1 && n.display === "zebra") tick[n.topo === "pole" ? "zebraPole" : "zebraQuad"] = true
    if (n.step === 2 && n.display === "zebra" && n.topo === "pole" && n.shape === "round") tick.roundPole = true
    if (n.step === 3 && patch.eps !== undefined && n.eps <= 0.15) tick.flattened = true
    if (n.step >= 4 && n.corner === "split") tick.seenSplit = true
    if (n.step >= 4 && n.corner === "trim") tick.seenTrim = true
    if (n.step >= 5 && n.corner !== "tri" && n.offset >= 0.5) tick.offsetClosed = true
    this.set({ ...patch, ...tick })
  }

  private onClick(e: PointerEvent) {
    const s = this.state
    const hit = this.v.pick(e, this.pickables, false)
    if (!hit) return
    if (s.step === 0 && s.topo === "pole" && s.reach > 0.999 && hit.point.distanceTo(apexOf(s.shape)) < 5) this.set({ clickedPole: true })
    if (s.step === 4 && s.corner === "tri" && hit.point.distanceTo(CORNER_TOP) < 4) this.set({ foundPoint: true })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const tk = this.v.tokens
    this.clear(this.body)
    this.clear(this.marks)
    this.pickables = []
    paintZebra(this.zebra, tk, 10)
    this.dotMat.color.copy(tk.highlight)
    this.badDotMat.color.copy(tk.bad)
    this.badMat.color.copy(tk.bad)
    this.badThin.color.copy(tk.bad)
    this.badMat.resolution.set(this.v.size.w, this.v.size.h)
    if (this.state.step < 4) this.renderDome()
    else this.renderCorner()
    this.v.invalidate()
  }

  private mat(m: THREE.Mesh, pick = true) {
    if (this.state.display === "zebra") m.material = this.zebra
    if (pick) this.pickables.push(m)
    return m
  }

  private lines(isos: THREE.Vector3[][], edges: THREE.Vector3[][]) {
    const kit = this.v.kit
    if (edges.length) this.body.add(noPick(new THREE.LineSegments(segmentsGeometry(edges), kit.edge)))
    if (isos.length) this.body.add(noPick(new THREE.LineSegments(segmentsGeometry(isos), kit.edgeSoft)))
  }

  private renderDome() {
    const s = this.state
    const kit = this.v.kit
    const iso = s.display === "iso"
    const isos: THREE.Vector3[][] = []
    const edges: THREE.Vector3[][] = []
    const shape = s.shape
    const wall = wallGrid(shape)
    this.body.add(this.mat(face(gridGeometry(wall), kit, { feature: "wall", edges: false })))
    edges.push(wall.pos[0], wall.pos[1])
    const apex = apexOf(shape)
    if (s.topo === "pole") {
      const P = poleDome(shape, s.eps)
      // Short of the pole while the top edge is still open (the first step's demo closes it).
      const reach = Math.min(1, s.reach)
      const Pr: SurfFn = (u, v) => P(u, v * reach)
      this.body.add(this.mat(face(gridGeometry(orient(sampleGrid(Pr, 96, 28), UP)), kit, { feature: "top", edges: false })))
      if (iso) isos.push(...isoCurves(Pr, params(16, false), params(6), 48))
      if (s.step === 0) {
        if (reach < 0.999) {
          const top = Array.from({ length: 97 }, (_, i) => Pr(i / 96, 1).add(new THREE.Vector3(0, 0, 0.3)))
          this.marks.add(line(top, kit.sketch))
          this.marks.add(label(t("顶边", "Top edge"), Pr(0.12, 1).add(new THREE.Vector3(0, 0, 4)), "font-sans"))
        } else if (s.clickedPole) this.marks.add(tag(t("所有等参线收敛到这一点：极点", "Every isoparm converges here: the pole"), apex.clone().add(new THREE.Vector3(0, 0, 6))))
        else this.marks.add(label(t("极点：顶边缩成的一点", "The pole: the top edge shrunk to a point"), apex.clone().add(new THREE.Vector3(0, 0, 5)), "font-sans"))
      }
      if (s.step >= 1) this.addFan(apex, limitNormals(P, UP))
      if (s.step === 3) this.addNet(shape, s.eps)
    } else {
      const g = trimmedTop(shape)
      this.body.add(this.mat(face(gridGeometry(g), kit, { feature: "top", edges: false })))
      if (iso) {
        isos.push(...trimmedLines(ringPoly(shape), (x, y) => domeH(shape, x, y)))
        const big = untrimmedTop(shape)
        const ghost = new THREE.Mesh(gridGeometry(orient(sampleGrid(big, 24, 24), UP)), kit.ghost)
        ghost.position.z = -0.15
        this.body.add(noPick(ghost))
        this.marks.add(label(t("剪掉的部分", "Trimmed away"), big(0.94, 0.06).add(new THREE.Vector3(0, 0, 2)), MUTED))
      }
      if (s.step >= 1) this.addFan(apex, [domeN(shape, 0, 0)])
    }
    this.lines(isos, edges)
  }

  /**
   * The normals the meridians bring into the pole, drawn up from it: one line where they agree, a fan in
   * the failure colour where they don't (no single tangent plane there).
   */
  private addFan(at: THREE.Vector3, ns: THREE.Vector3[]) {
    const spread = spreadDeg(ns)
    const tip = at.clone().addScaledVector(UP, FAN + 3)
    if (spread <= SPREAD_OK) {
      this.marks.add(line([at, at.clone().addScaledVector(ns[0], FAN)], this.v.kit.sketchDefined))
      this.marks.add(label(t("法向只有一个", "One normal"), tip, MUTED))
      return
    }
    this.marks.add(noPick(new THREE.LineSegments(segmentsGeometry(ns.map((n) => [at, at.clone().addScaledVector(n, FAN)])), this.badThin)))
    this.marks.add(line(ns.map((n) => at.clone().addScaledVector(n, FAN)), this.badMat))
    this.marks.add(label(t(`法向不唯一：相差 ${Math.round(spread)}°`, `No single normal: ${Math.round(spread)}° apart`), tip, FAIL))
  }

  /** The ring of control points next to the pole, with the spokes from it into the pole (the tangent directions there). */
  private addNet(shape: Shape, eps: number) {
    const kit = this.v.kit
    const n = 16
    const polys: THREE.Vector3[][] = []
    const ringNext: THREE.Vector3[] = []
    for (let i = 0; i < n; i++) {
      const m = meridian(shape, i / n, eps)
      polys.push([m[2], m[3]].map((p) => p.clone().add(new THREE.Vector3(0, 0, 0.6))))
      ringNext.push(m[2].clone().add(new THREE.Vector3(0, 0, 0.6)))
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), this.dotMat)
      dot.position.copy(m[2]).add(new THREE.Vector3(0, 0, 0.6))
      this.marks.add(noPick(dot))
    }
    this.marks.add(noPick(new THREE.LineSegments(segmentsGeometry(polys), kit.edgeSoft)))
    this.marks.add(line([...ringNext, ringNext[0]], kit.sketch))
    this.marks.add(tag(t("极点旁的一圈控制点", "The ring of control points next to the pole"), ringNext[2].clone().add(new THREE.Vector3(4, 0, 4))))
  }

  private renderCorner() {
    const s = this.state
    const kit = this.v.kit
    const zebra = s.display === "zebra"
    const iso = s.display === "iso"
    const off = s.offset >= 0.05
    const isos: THREE.Vector3[][] = []
    const edges: THREE.Vector3[][] = []
    for (const c of cornerContext()) this.body.add(this.mat(face(gridGeometry(c.grid), kit, { feature: "context", edges: false }), false))
    const tri = s.corner === "tri"
    const patches: SurfFn[] = tri ? [triCorner(TRI_SAG)] : SPLIT_QUADS.map(quadOnCorner)
    const grids: Grid[] = []
    for (const P of patches) {
      const grid = orient(sampleGrid(P, 24, 24), OUT)
      grids.push(grid)
      // With an offset the patch turns see-through, so the offset under it shows.
      const m = face(gridGeometry(grid), kit, { feature: "corner", role: off ? "ghost" : zebra ? "model" : "highlight", edges: false })
      this.body.add(off ? m : this.mat(m))
      if (off) this.pickables.push(m)
      if (s.corner !== "trim") {
        edges.push(...isoCurves(P, [0, 1], [0, 1], 32))
        if (iso) isos.push(...isoCurves(P, params(tri ? 8 : 4), params(tri ? 5 : 4), 40))
      }
    }
    if (s.corner === "trim") {
      if (iso) isos.push(...trimmedCornerIsos(8))
      const ghost = new THREE.Mesh(gridGeometry(orient(sampleGrid(bigCornerPatch(), 24, 24), OUT)), kit.ghost)
      this.body.add(noPick(ghost))
      for (const q of SPLIT_QUADS) edges.push(...isoCurves(quadOnCorner(q), [0], [0], 32))
    }
    if (off) this.addOffset(grids, s.offset, s.corner)
    if (tri && (s.foundPoint || s.named) && !off) {
      const at = CORNER_TOP.clone().add(new THREE.Vector3(0, 0, 5))
      this.marks.add(s.foundPoint ? tag(t("退化点：一整条边缩成了一点", "Degenerate point: a whole edge shrunk to a point"), at) : label(t("退化点", "Degenerate point"), at, "font-sans"))
    }
    if (s.corner === "split" && !off) this.marks.add(label(t("三块四边面在这里相交", "Three four-sided patches meet here"), quadOnCorner(SPLIT_QUADS[0])(1, 1).add(new THREE.Vector3(0, 0, 5)), "font-sans"))
    this.lines(isos, edges)
  }

  /**
   * The corner patches offset inward by `d`. The three-sided patch's collapsed point is pushed along every
   * normal its meridians bring in, so it opens into a short curve (drawn in the failure colour, with the
   * normals that push it there); four-sided patches have one normal at every point and close up.
   */
  private addOffset(grids: Grid[], d: number, corner: CornerTopo) {
    const kit = this.v.kit
    const tri = corner === "tri"
    const rims: THREE.Vector3[][] = []
    const offs = grids.map((g) => offsetGrid(g, d))
    for (const o of offs) {
      this.body.add(noPick(face(gridGeometry(o), kit, { feature: "offset", role: "highlight", edges: false })))
      // Each patch's first row and column lie on the box's faces. The three-sided patch's last column is a
      // side too (its last row is where the point went); the split patches' are their seams, which a
      // trimmed patch doesn't have.
      rims.push(o.pos[0], o.pos.map((r) => r[0]))
      if (tri) rims.push(o.pos.map((r) => r[r.length - 1]))
      if (corner === "split") rims.push(o.pos.map((r) => r[r.length - 1]), o.pos[o.pos.length - 1])
    }
    this.body.add(noPick(new THREE.LineSegments(segmentsGeometry(rims), kit.edge)))
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), tri ? this.badDotMat : this.dotMat)
    dot.position.copy(CORNER_TOP)
    this.marks.add(noPick(dot))
    if (tri) {
      // The top row is where the collapsed point went.
      const gap = offs[0].pos[offs[0].pos.length - 1]
      this.marks.add(noPick(new THREE.LineSegments(segmentsGeometry(gap.filter((_, i) => i % 3 === 0).map((p) => [CORNER_TOP, p])), this.badThin)))
      this.marks.add(line(gap, this.badMat))
      this.marks.add(label(t("退化点偏移成了一段曲线：合不上", "The point offsets into a curve: it won't close"), CORNER_TOP.clone().add(new THREE.Vector3(0, 0, -5)), FAIL))
    } else {
      this.marks.add(line([CORNER_TOP, CORNER_TOP.clone().addScaledVector(UP, -d)], kit.sketchDefined))
      this.marks.add(label(t("只有一个法向：合得上", "One normal: the offset closes"), CORNER_TOP.clone().add(new THREE.Vector3(0, 0, 3)), MUTED))
    }
  }

  dispose() {
    super.dispose()
    this.zebra.dispose()
    for (const m of [this.dotMat, this.badDotMat, this.badMat, this.badThin]) m.dispose()
  }
}

/** x = const and y = const lines over z = h(x, y) inside a closed plan polygon. */
function trimmedLines(poly: V2[], h: (x: number, y: number) => number) {
  const out: THREE.Vector3[][] = []
  const inside = (x: number, y: number) => {
    let c = false
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i]
      const b = poly[j]
      if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c
    }
    return c
  }
  const run = (pts: V2[]) => {
    let cur: THREE.Vector3[] = []
    for (const [x, y] of pts) {
      if (inside(x, y)) cur.push(new THREE.Vector3(x, y, h(x, y) + 0.06))
      else if (cur.length) {
        if (cur.length > 1) out.push(cur)
        cur = []
      }
    }
    if (cur.length > 1) out.push(cur)
  }
  for (let k = -4; k <= 4; k++) {
    const c = k * 7.5
    run(Array.from({ length: 101 }, (_, i) => [c, -40 + (80 * i) / 100] as V2))
    run(Array.from({ length: 101 }, (_, i) => [-40 + (80 * i) / 100, c] as V2))
  }
  return out
}
