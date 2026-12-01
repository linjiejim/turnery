import * as THREE from "three"
import { LineMaterial } from "three/addons/lines/LineMaterial.js"
import { face, label, line, tag } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import {
  A_GRIDS,
  CHOP_XS,
  CHOP_YS,
  HALF_L,
  HALF_W,
  PATCHES,
  SEG_N,
  blendFn,
  chopU,
  dome,
  domeNormal,
  fitA,
  fitCheck,
  layerOf,
  outlineA,
  plan,
  radialGrid,
  roleOf,
  section,
  topBoundary,
  trimmedIsoLines,
  twinOf,
  wallFn,
  type AGrid,
  type MouseParams,
  type PatchId,
  type Role,
} from "./patch-layout.mouse"
import { gridGeometry, isoCurves, noPick, orient, paintZebra, params, sampleGrid, segmentsGeometry, zebraMaterial, type Grid } from "./patch-layout.surf"

/**
 * 5.4.1 「分面/布面」: a mouse-like shell built as one big trimmed surface (A) and as a hierarchy of
 * primary surfaces, transitions and corner patches (B). Isoparms and zebra stripes compare them; B's
 * patches are sorted into layers, built layer by layer, and its transitions widened and narrowed.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from the defaults (the learner's own labels and what they tried stay), and the demo methods below
 * act each step out. Each step's way of going wrong is drawn: A's sparse net that can't make the edge,
 * B chopped into small pieces, a top so low the transitions don't fit, transitions wider than the corners.
 */
export type Display = "shade" | "iso" | "zebra"
export type Split = "form" | "chop"

export type PatchState = {
  step: number
  display: Display
  h0: number
  ts: number
  /** A's control net (step 2). */
  aGrid: AGrid
  /** B cut along its form, or chopped into small pieces (step 3). */
  split: Split
  /** Step 3's demo: how many layers it has coloured (0–3). The learner's own labels win over it. */
  reveal: number
  labels: Partial<Record<PatchId, Role>>
  brush: Role
  last: PatchId | null
  layer: number
  steppedAll: boolean
  h0Changed: boolean
  tsChanged: boolean
  orbited: boolean
  zebraSeen: boolean
}

export const H0 = 38
export const TS = 11

const SIDE = 40
const KEY_DIR = new THREE.Vector3(0.32, -1, 0.85)

/** Transitions can't be built: wider than the plan corners, or the top too low for them. */
export function broken(s: Pick<PatchState, "h0" | "ts">) {
  const f = fitCheck({ h0: s.h0, ts: s.ts })
  return f.fold || f.low
}

/** A's sparse net can't follow the edge roll: drawn as a failure. */
export const aTooSparse = (s: PatchState) => s.step <= 1 && s.aGrid === "sparse"

const polyLength = (pl: THREE.Vector3[]) => pl.reduce((sum, p, i) => (i ? sum + p.distanceTo(pl[i - 1]) : 0), 0)

/** The seams between B's patches (not the edge on the ground), and the extra ones when it is chopped up. */
function seamLines(p: MouseParams, chop: boolean) {
  const out: THREE.Vector3[][] = []
  const top = topBoundary(p)
  out.push([...top, top[0]].map((q) => new THREE.Vector3(q[0], q[1], dome(p, q[0], q[1]))))
  const extra: THREE.Vector3[][] = []
  for (let k = 0; k < 8; k++) {
    const wall = wallFn(p, k)
    const blend = blendFn(p, k)
    out.push(...isoCurves(wall, [0], [], 12), ...isoCurves(blend, [0], [0], 24))
    if (chop) extra.push(...isoCurves(wall, chopU(k), [], 12), ...isoCurves(blend, chopU(k), [0.5], 24))
  }
  if (chop) extra.push(...trimmedIsoLines(top, CHOP_XS, CHOP_YS, (x, y) => dome(p, x, y), 0.12))
  return { form: out, chop: extra }
}

const seamCache = new Map<string, { form: number; chop: number }>()

/** Total seam length (mm) of B cut along its form, and chopped up. */
export function seamLength(s: Pick<PatchState, "h0" | "ts">) {
  const key = `${s.h0}|${s.ts}`
  let hit = seamCache.get(key)
  if (!hit) {
    const l = seamLines({ h0: s.h0, ts: s.ts }, true)
    const form = l.form.reduce((a, pl) => a + polyLength(pl), 0)
    hit = { form, chop: form + l.chop.reduce((a, pl) => a + polyLength(pl), 0) }
    if (seamCache.size > 200) seamCache.clear()
    seamCache.set(key, hit)
  }
  return hit
}

export class PatchScene extends LessonScene<PatchState> {
  private a = new THREE.Group()
  private b = new THREE.Group()
  private marks = new THREE.Group()
  private meshes = new Map<PatchId, THREE.Mesh>()
  private aMeshes: THREE.Mesh[] = []
  private zebra = zebraMaterial()
  /** Where a failed build breaks: a thick line in the theme's bad colour. */
  private bad = new LineMaterial({ linewidth: 3, worldUnits: false })
  private hover: PatchId | null = null
  private down: { x: number; y: number } | null = null
  private geoKey = ""
  private trackOrbit = false
  private keyDir = KEY_DIR.clone()
  /** Bumped on every enter(): a demo tween of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: PatchState) => void) {
    super(v, emit, {
      step: 0,
      display: "shade",
      h0: H0,
      ts: TS,
      aGrid: "base",
      split: "form",
      reveal: 0,
      labels: {},
      brush: "primary",
      last: null,
      layer: 3,
      steppedAll: false,
      h0Changed: false,
      tsChanged: false,
      orbited: false,
      zebraSeen: false,
    })
    v.setGrid(120, 10)
    this.root.add(this.a, this.b, this.marks)

    const el = v.renderer.domElement
    const onMove = (e: PointerEvent) => {
      if (e.buttons || this.state.step !== 2) return
      const id = this.pickId(e)
      if (id !== this.hover) {
        this.hover = id
        el.style.cursor = id ? "pointer" : ""
        this.paint()
      }
    }
    const onDown = (e: PointerEvent) => (this.down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null)
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || this.state.step !== 2) return
      const id = this.pickId(e)
      if (id) this.label(id)
    }
    el.addEventListener("pointermove", onMove)
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    this.own(() => {
      el.removeEventListener("pointermove", onMove)
      el.removeEventListener("pointerdown", onDown)
      el.removeEventListener("pointerup", onUp)
      el.style.cursor = ""
    })
    this.own(
      v.onCameraChange(() => {
        if (!this.trackOrbit || this.state.orbited) return
        const d = v.camera.position.clone().sub(v.controls.target).normalize()
        if (d.angleTo(this.keyDir) > THREE.MathUtils.degToRad(20)) this.set({ orbited: true })
      }),
    )
  }

  enter(step: number) {
    // The step's starting point, rebuilt from the defaults: the lesson is played, so it can jump back as well as on.
    this.gen++
    for (const tg of ["h0", "ts"]) this.v.tweens.cancel(tg)
    const display: Display[] = ["shade", "iso", "shade", "shade", "zebra"]
    this.hover = null
    this.set({
      step,
      display: display[step] ?? "shade",
      h0: H0,
      ts: TS,
      aGrid: "base",
      split: "form",
      reveal: 0,
      last: null,
      layer: step === 3 ? 1 : 3,
    })
    this.trackOrbit = false
    this.keyDir = (step === 4 ? new THREE.Vector3(0.75, -1, 0.55) : step >= 2 ? new THREE.Vector3(0.6, -1, 0.95) : KEY_DIR).clone().normalize()
    this.frame(true).then(() => (this.trackOrbit = this.state.step === 0))
  }

  /** Frame both mice (steps 1–2) or B alone, from this step's direction, to suit the viewport. */
  private frame(animate: boolean) {
    const both = this.state.step <= 1
    const box = new THREE.Box3(new THREE.Vector3(both ? -SIDE - HALF_W : -HALF_W, -HALF_L, 0), new THREE.Vector3(both ? SIDE + HALF_W : HALF_W, HALF_L, H0 + 6))
    return this.v.fit(box, { dir: this.keyDir, padding: both ? 1.02 : 1.08, animate })
  }

  // ------------------------------------------------------------ demo (played)

  /** Played: switch the display (doesn't count as the learner trying it). */
  showDisplay(display: Display) {
    this.set({ display })
  }

  /** Played: colour one more layer of B (primaries, then transitions, then corners and fillets). */
  revealTo(n: number) {
    this.set({ reveal: n })
  }

  /** Played: show the build up to this layer (doesn't count as the learner stepping through). */
  showLayer(layer: number) {
    this.set({ layer })
  }

  /** Played: the top height moves to `h0`. */
  h0To(h0: number, ms = 1000) {
    const g = this.gen
    const from = this.state.h0
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyH0(from + (h0 - from) * k), { tag: "h0" })
  }

  /** Played: the transition width moves to `ts`. */
  tsTo(ts: number, ms = 1000) {
    const g = this.gen
    const from = this.state.ts
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyTs(from + (ts - from) * k), { tag: "ts" })
  }

  // ------------------------------------------------------------ actions (called by the page)

  setDisplay(display: Display) {
    this.set({ display, zebraSeen: this.state.zebraSeen || (display === "zebra" && this.state.step === 1) })
  }

  setAGrid(aGrid: AGrid) {
    this.set({ aGrid })
  }

  setSplit(split: Split) {
    this.set({ split })
  }

  setBrush(brush: Role) {
    this.set({ brush })
  }

  label(id: PatchId) {
    const s = this.state
    const labels = { ...s.labels, [id]: s.brush, [twinOf(id)]: s.brush }
    this.set({ labels, last: id })
  }

  /** Clear the learner's labels and the demo's colours, to label them all yourself. */
  clearLabels() {
    this.set({ labels: {}, last: null, reveal: 0 })
  }

  setLayer(layer: number) {
    this.set({ layer, steppedAll: this.state.steppedAll || layer === 3 })
  }

  /** The learner's top height: a demo still moving it stops. */
  setH0(h0: number) {
    this.v.tweens.cancel("h0")
    this.applyH0(h0)
    if (this.state.step === 3 && !this.state.h0Changed) this.set({ h0Changed: true })
  }

  private applyH0(h0: number) {
    this.set({ h0: Math.round(h0 * 2) / 2 })
  }

  /** The learner's transition width: a demo still moving it stops. */
  setTs(ts: number) {
    this.v.tweens.cancel("ts")
    this.applyTs(ts)
    if (this.state.step === 4 && !this.state.tsChanged) this.set({ tsChanged: true })
  }

  private applyTs(ts: number) {
    this.set({ ts: Math.round(ts * 2) / 2 })
  }

  resetView() {
    this.frame(true)
  }

  /** How many patches carry the right label. */
  static score(s: PatchState) {
    const right = PATCHES.filter((id) => s.labels[id] === roleOf(id)).length
    const done = PATCHES.filter((id) => s.labels[id]).length
    return { right, done, total: PATCHES.length }
  }

  private pickId(e: PointerEvent): PatchId | null {
    const hit = this.v.pick(e, [...this.meshes.values()], false)
    return (hit?.object.userData.feature as PatchId | undefined) ?? null
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const both = s.step <= 1
    const layer = s.step === 3 ? s.layer : 3
    const key = [s.h0, s.ts, both, layer, s.display === "iso", both ? s.aGrid : "", s.step === 2 ? s.split : "", this.v.tokens.dark].join("|")
    if (key !== this.geoKey) {
      this.geoKey = key
      this.build()
    }
    this.paint()
  }

  private build() {
    const s = this.state
    const kit = this.v.kit
    const p: MouseParams = { h0: s.h0, ts: s.ts }
    const both = s.step <= 1
    const iso = s.display === "iso"
    this.clear(this.a)
    this.clear(this.b)
    this.clear(this.marks)
    this.meshes.clear()
    this.aMeshes = []
    this.bad.color.copy(this.v.tokens.bad)
    this.bad.resolution.set(this.v.size.w, this.v.size.h)
    this.a.visible = both
    this.a.position.x = -SIDE
    this.b.position.x = both ? SIDE : 0
    const check = fitCheck(p)
    const fails = check.fold || check.low
    // Transitions that can't be built leave the primaries only, as layer 1 draws them.
    const layer = fails ? 1 : s.step === 3 ? s.layer : 3

    // ---- B: primaries, transitions, corner patches
    const add = (id: PatchId, g: Grid) => {
      const m = face(gridGeometry(g), kit, { feature: id, edges: false })
      this.meshes.set(id, m)
      this.b.add(m)
    }
    const boundaryTop = topBoundary(p, layer === 1)
    add("top", radialGrid(boundaryTop, (x, y) => dome(p, x, y), domeNormal, 14))
    const lines: THREE.Vector3[][] = []
    const isos: THREE.Vector3[][] = []
    for (let k = 0; k < 8; k++) {
      const m = plan(k, 0.5).m
      const ref = new THREE.Vector3(m[0], m[1], 1)
      const extended = layer === 1 && k % 2 === 0
      const wall = wallFn(p, k, extended)
      if (layer > 1 || k % 2 === 0) {
        add(`w${k}`, orient(sampleGrid(wall, SEG_N[k], 4), ref))
        lines.push(...isoCurves(wall, [0, 1], [0, 1], 24))
        if (iso) isos.push(...isoCurves(wall, params(k % 2 ? 2 : k % 4 === 0 ? 4 : 2), [0.5], 16))
      }
      if (fails) continue
      const blend = blendFn(p, k)
      add(`b${k}`, orient(sampleGrid(blend, SEG_N[k], 10), ref))
      if (layer >= layerOf(`b${k}`)) {
        lines.push(...isoCurves(blend, [0, 1], [0, 1], 24))
        if (iso) isos.push(...isoCurves(blend, params(k % 2 ? 2 : k % 4 === 0 ? 4 : 2), [1 / 3, 2 / 3], 24))
      }
      if (layer === 1 && k % 2 === 1) add(`w${k}`, orient(sampleGrid(wallFn(p, k), SEG_N[k], 4), ref))
    }
    const loop = [...boundaryTop, boundaryTop[0]].map((q) => new THREE.Vector3(q[0], q[1], dome(p, q[0], q[1])))
    lines.push(loop)
    if (iso) isos.push(...trimmedIsoLines(boundaryTop, [-20, -10, 0, 10, 20], [-42, -28, -14, 0, 14, 28, 42], (x, y) => dome(p, x, y)))
    this.b.add(noPick(new THREE.LineSegments(segmentsGeometry(lines), kit.edge)))
    if (isos.length) this.b.add(noPick(new THREE.LineSegments(segmentsGeometry(isos), kit.edgeSoft)))

    // Chopped into small pieces: the same shape, with seams cut regardless of the form.
    if (s.step === 2 && s.split === "chop") {
      this.b.add(noPick(new THREE.LineSegments(segmentsGeometry(seamLines(p, true).chop), kit.edge)))
      this.marks.add(
        label(
          t("切得太碎：接缝多了一倍多，有几条正压在高光上", "Chopped too fine: more than twice the seams, some right on the highlights"),
          new THREE.Vector3(0, 0, s.h0 + 14),
          "border-destructive text-destructive font-sans",
        ),
      )
    }

    // ---- B can't be built: show where it breaks.
    if (fails) {
      if (check.fold) {
        // Where the transitions would land on the top: offset in by more than the corner's radius, it loops over itself.
        const pts: THREE.Vector3[] = []
        for (let k = 0; k < 8; k++)
          for (let i = 0; i < (k % 2 ? 60 : 12); i++) {
            const sec = section(p, k, i / (k % 2 ? 60 : 12))
            const x = sec.c[0] - sec.end[0] * sec.m[0]
            const y = sec.c[1] - sec.end[0] * sec.m[1]
            pts.push(new THREE.Vector3(x, y, dome(p, x, y) + 0.3))
          }
        pts.push(pts[0].clone())
        this.b.add(noPick(line(pts, this.bad)))
      } else {
        // Where the transitions would start on the side walls: at the lowest corner it runs into the ground.
        const pts: THREE.Vector3[] = []
        for (let k = 0; k < 8; k++)
          for (let i = 0; i < SEG_N[k] * 2; i++) {
            const sec = section(p, k, i / (SEG_N[k] * 2))
            pts.push(new THREE.Vector3(sec.c[0] - sec.wallTop[0] * sec.m[0], sec.c[1] - sec.wallTop[0] * sec.m[1], sec.wallTop[1]))
          }
        pts.push(pts[0].clone())
        this.b.add(noPick(line(pts, this.bad)))
      }
      this.marks.add(
        label(
          check.fold
            ? t("过渡太宽：宽过转角的半径，角上的过渡面自己折叠，建不出来", "Transitions too wide: wider than the corner radius, they fold over at the corners and fail")
            : t("顶面太低：最矮的角上放不下过渡带，过渡和角片建不出来", "Top too low: the lowest corner has no room for the transition, so transitions and corners fail"),
          new THREE.Vector3(0, 0, s.h0 + 14),
          "border-destructive text-destructive font-sans",
        ),
      )
    }

    // ---- A: one spline surface for top and edge roll, trimmed hard by the wall
    if (both) {
      const [nx, ny] = A_GRIDS[s.aGrid]
      const fit = fitA(p, nx, ny)
      const outline = outlineA()
      const top = face(gridGeometry(radialGrid(outline, fit.h, fit.n, 18)), kit, { feature: "a-top", edges: false })
      const wallG: Grid = { pos: [[], []], nor: [[], []] }
      const ring = [...outline, outline[0]]
      ring.forEach((q, i) => {
        const prev = ring[(i - 1 + ring.length - 1) % (ring.length - 1)]
        const next = ring[(i + 1) % (ring.length - 1)]
        const tx = next[0] - prev[0]
        const ty = next[1] - prev[1]
        const n = new THREE.Vector3(ty, -tx, 0).normalize()
        wallG.pos[0].push(new THREE.Vector3(q[0], q[1], 0))
        wallG.pos[1].push(new THREE.Vector3(q[0], q[1], fit.h(q[0], q[1])))
        wallG.nor[0].push(n)
        wallG.nor[1].push(n.clone())
      })
      const wall = face(gridGeometry(wallG), kit, { feature: "a-wall", edges: false })
      this.aMeshes = [top, wall]
      this.a.add(top, wall)
      const aLines = [wallG.pos[0], wallG.pos[1]]
      this.a.add(noPick(new THREE.LineSegments(segmentsGeometry(aLines), kit.edge)))
      if (iso) this.a.add(noPick(new THREE.LineSegments(segmentsGeometry(trimmedIsoLines(outline, fit.xs.slice(1, -1), fit.ys.slice(1, -1), fit.h)), kit.edgeSoft)))
      this.marks.add(tag(t("A · 一张大面，硬剪裁", "A · one big surface, trimmed hard"), new THREE.Vector3(-SIDE, -30, s.h0 + 12)))
      this.marks.add(tag(t("B · 主面、过渡面、角片", "B · primaries, transitions, corners"), new THREE.Vector3(SIDE, -30, s.h0 + 12)))
      if (aTooSparse(s))
        this.marks.add(
          label(t("A 的控制点太少：边缘的急弯做不出来", "Too few control points in A: it can't make the sharp turn at the edge"), new THREE.Vector3(-SIDE, 0, s.h0 + 22), "border-destructive text-destructive font-sans"),
        )
    }
    this.v.invalidate()
  }

  /** Materials only: labels, the demo's layers, hover, build layers, zebra. */
  private paint() {
    const s = this.state
    const kit = this.v.kit
    paintZebra(this.zebra, this.v.tokens, 9)
    this.bad.resolution.set(this.v.size.w, this.v.size.h)
    const roleMat = (r: Role) => (r === "primary" ? kit.highlight : r === "transition" ? kit.added : kit.modified)
    const fails = broken(s)
    for (const [id, m] of this.meshes) {
      // A failed build: the primaries that are left, plainly (stripes would hide the red line).
      if (fails) m.material = s.step === 3 ? kit.highlight : kit.model
      else if (s.display === "zebra") m.material = this.zebra
      else if (s.step === 2) {
        const mine = s.labels[id]
        if (id === this.hover || (this.hover && twinOf(this.hover) === id)) m.material = kit.hovered
        else if (mine) m.material = roleMat(mine)
        else m.material = layerOf(id) <= s.reveal ? roleMat(roleOf(id)) : kit.model
      } else if (s.step === 3) m.material = layerOf(id) <= s.layer ? roleMat(roleOf(id)) : kit.ghost
      else m.material = kit.model
    }
    for (const m of this.aMeshes) m.material = s.display === "zebra" ? this.zebra : kit.model
    this.v.invalidate()
  }

  dispose() {
    super.dispose()
    this.zebra.dispose()
    this.bad.dispose()
  }
}
