import * as THREE from "three"
import { LineMaterial } from "three/addons/lines/LineMaterial.js"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { edgeLine, label, line, tag } from "@/three/build"
import type { V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import {
  ARC_PIECES,
  FIXED_R,
  HALF_L,
  HANDLE_AT,
  SHOULDER_MID,
  distToPolyline,
  loops,
  minRadiusAt,
  minRadiusTowards,
  offsetSection,
  outerSection,
  separateInner,
  shoulderR,
  type Dir,
  type Sample,
} from "./offset-thicken.section"

/**
 * 5.2.4 「偏移与加厚」: the outer surface of a shell (a section of lines and arcs swept along Y, the
 * left shoulder tightening towards the front) offset by a wall thickness. The section at the front
 * shows the offset curve and its swallowtail loops; the surface shows where the offset folds.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, so the lesson can jump back as well as on. The demos (`thickenTo`, `r0To`, `cutTo`,
 * `dirTo`, `analysisTo`, `separateTo`) carry the step's `gen` and tick nothing; the learner's own
 * controls stop a demo still moving the same number and tick the 试一试. Wherever the section's
 * offset crosses itself, a label says the thicken fails and why.
 */
export type OffsetState = {
  step: number
  d: number
  dir: Dir
  r0: number
  cut: number
  separate: boolean
  analysis: boolean
  // What the learner did themselves (the 试一试 ticks); demos record nothing.
  dragged: boolean
  sawFold: boolean
  foundClean: boolean
  outFold: boolean
  checked: boolean
}

const NY = 30
const fmt = (x: number) => (Math.round(x * 10) / 10).toString()
const FAIL = "border-destructive text-destructive font-sans"
/** Where 「燕尾」 moves the section to: the shoulder there (R 2.7) is looser than the 2.5 wall. */
export const CLEAN_CUT = 15

const initial = (): OffsetState => ({
  step: 0,
  d: 1,
  dir: "in",
  r0: 1.5,
  cut: -HALF_L,
  separate: false,
  analysis: false,
  dragged: false,
  sawFold: false,
  foundClean: false,
  outFold: false,
  checked: false,
})

/** Each step's wall at its start: the first starts thin, and its demo thickens it to 1 mm. */
const START_D = [0.2, 1, 2.5, 3, 2.5, 2.5]

/** Is the offset folding anywhere on the body? */
export function folds(s: Pick<OffsetState, "d" | "dir" | "r0">) {
  return s.d > minRadiusTowards(s.r0, s.dir)
}

/** Does the thicken fail as it stands (an inside built on its own doesn't fold)? */
export function fails(s: Pick<OffsetState, "d" | "dir" | "r0" | "separate">) {
  return folds(s) && !(s.separate && s.dir === "in")
}

/** The wall at the left shoulder (thinnest point between the shoulder arc and the inside), at the section. */
export function shoulderWall(s: Pick<OffsetState, "d" | "r0" | "cut">) {
  const outer = outerSection(s.r0, s.cut)
  const inner = separateInner(s.r0, s.cut, s.d).map((q) => q.p)
  return distToPolyline(outer[SHOULDER_MID].p, inner)
}

type Num = "d" | "r0" | "cut"

export class OffsetScene extends LessonScene<OffsetState> {
  private body = new THREE.Group()
  private section = new THREE.Group()
  private handle: CSS2DObject
  private outerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  /** Pushed further back than the outer surface while it lies under it: a thin wall mustn't show through. */
  private innerMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0, side: THREE.DoubleSide, polygonOffset: true })
  private capMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.85, depthWrite: false })
  private loopMat = new LineMaterial({ linewidth: 4, worldUnits: false })
  private innerLineMat = new LineMaterial({ linewidth: 2, worldUnits: false })
  /** Bumped on every enter(): a demo of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: OffsetState) => void) {
    super(v, emit, initial())
    v.setGrid(80, 10)
    this.handle = this.makeHandle()
    this.root.add(this.body, this.section, this.handle)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played: it can jump back as well as on).
    this.gen++
    for (const k of ["d", "r0", "cut"] as const) this.v.tweens.cancel(k)
    const s = this.state
    this.set({
      ...initial(),
      step,
      d: START_D[step] ?? 1,
      // 「修法」 starts where 「抽壳」 left the check: on.
      analysis: step === 5,
      dragged: s.dragged,
      sawFold: s.sawFold,
      foundClean: s.foundClean,
      outFold: s.outFold,
      checked: s.checked,
    })
    this.view(step)
  }

  private view(step: number) {
    const y = this.state.cut
    const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => new THREE.Box3(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1))
    // The whole body; the front section with its labels (outward reaches 7 mm above it); the left shoulder close up.
    if (step === 0) this.frame(box(-44, -HALF_L, -2, 44, HALF_L, 30), new THREE.Vector3(-0.55, -1, 0.6))
    else if (step === 1) this.frame(box(-48, y, -2, 46, y, 41), new THREE.Vector3(-0.08, -1, 0.12))
    else if (step === 3) this.frame(box(-50, y, -2, 50, y, 46), new THREE.Vector3(-0.08, -1, 0.12))
    else if (step === 2) this.frame(box(-48, y, 14, -31, y, 30), new THREE.Vector3(-0.1, -1, 0.08))
    else this.frame(box(-44, -HALF_L, -2, 44, HALF_L, 30), new THREE.Vector3(-0.7, -1, 0.75))
  }

  /**
   * Look along `dir` with the box in view, fitted to the view's shape (the course list open, a phone), with
   * the bottom quarter kept clear for the subtitles and the play bar.
   */
  private frame(box: THREE.Box3, dir: THREE.Vector3) {
    const cam = this.v.camera
    const d = dir.clone().normalize()
    const right = new THREE.Vector3(0, 0, 1).cross(d).normalize()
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

  /** Played: the wall grows (or thins) to `d`. `learner` for the 先猜再看 reveal, which counts as the learner's. */
  thickenTo(d: number, ms = 900, learner = false) {
    this.tweenTo("d", d, ms, learner)
  }

  /** Played: the outside shoulder radius turns to `r`. */
  r0To(r: number, ms = 900) {
    this.tweenTo("r0", r, ms)
  }

  /** Played: the section slides back along the body (the camera with it). */
  cutTo(y: number, ms = 1400) {
    this.tweenTo("cut", y, ms)
  }

  dirTo(dir: Dir) {
    this.apply({ dir, separate: dir === "out" ? false : this.state.separate })
  }

  analysisTo(analysis: boolean) {
    this.apply({ analysis })
  }

  separateTo(separate: boolean) {
    this.apply({ separate })
  }

  private tweenTo(key: Num, to: number, ms: number, learner = false) {
    const g = this.gen
    const from = this.state[key]
    if (from === to) return
    this.v.tweens.run(
      ms,
      (k) => {
        if (g !== this.gen) return
        const patch = this.num(key, from + (to - from) * k)
        if (learner) this.learn(patch)
        else this.apply(patch)
      },
      { tag: key },
    )
  }

  /** A number as the state keeps it (the wall to 0.1 mm); moving the section moves the camera along with it. */
  private num(key: Num, x: number): Partial<OffsetState> {
    if (key === "d") return { d: Math.round(Math.min(8, Math.max(0.2, x)) * 10) / 10 }
    if (key === "r0") return { r0: Math.round(x * 10) / 10 }
    // Keep the section framed: the camera slides along Y with it.
    const dy = x - this.state.cut
    this.v.tweens.cancel("camera")
    this.v.camera.position.y += dy
    this.v.controls.target.y += dy
    return { cut: x }
  }

  // ------------------------------------------------------------ the learner's controls

  setD(d: number, fromDrag = false) {
    this.v.tweens.cancel("d")
    this.learn({ ...this.num("d", d), ...(fromDrag ? { dragged: true } : {}) })
  }

  setDir(dir: Dir) {
    this.learn({ dir, separate: dir === "out" ? false : this.state.separate })
  }

  setR0(r0: number) {
    this.v.tweens.cancel("r0")
    this.learn({ r0 })
  }

  setCut(cut: number) {
    this.v.tweens.cancel("cut")
    this.learn(this.num("cut", cut))
  }

  setSeparate(separate: boolean) {
    this.learn({ separate })
  }

  setAnalysis(analysis: boolean) {
    this.learn({ analysis })
  }

  /** A demo's change: drawn, nothing ticked. */
  private apply(patch: Partial<OffsetState>) {
    this.set(patch)
  }

  /** The learner's change: ticked off where it does what the step's 试一试 asks. */
  private learn(patch: Partial<OffsetState>) {
    const next = { ...this.state, ...patch }
    const f = folds(next)
    if (f) patch.sawFold = true
    // 燕尾: a wall of 3 mm or more, and a section back where the shoulder is looser than it.
    if (next.step === 2 && f && next.dir === "in" && next.d >= 2.95 && shoulderR(next.r0, next.cut) > next.d) patch.foundClean = true
    if (next.step === 3 && next.dir === "out" && f) patch.outFold = true
    if (next.step === 4 && next.analysis && !f && next.d >= minRadiusTowards(next.r0, "in") - 0.6) patch.checked = true
    this.set(patch)
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.clear(this.body)
    this.clear(this.section)
    this.capMat.color.copy(tk.cut)
    this.innerMat.polygonOffsetFactor = this.innerMat.polygonOffsetUnits = s.dir === "in" ? 3 : 0
    this.loopMat.color.copy(tk.bad)
    this.innerLineMat.color.copy(tk.sketch)
    this.loopMat.resolution.set(this.v.size.w, this.v.size.h)
    this.innerLineMat.resolution.set(this.v.size.w, this.v.size.h)

    const sep = s.separate && s.dir === "in"
    const rows: { y: number; outer: Sample[]; inner: { p: V2; stretch: number }[] }[] = []
    for (let j = 0; j <= NY; j++) {
      const y = s.cut + ((HALF_L - s.cut) * j) / NY
      const outer = outerSection(s.r0, y)
      const inner = sep ? separateInner(s.r0, y, s.d).map((q) => ({ p: q.p, stretch: 1 })) : offsetSection(outer, s.d, s.dir)
      rows.push({ y, outer, inner })
    }

    // Outer surface: model colour; red where the offset folds; with the check on, amber where R < 1.5 d.
    const sg = s.dir === "in" ? 1 : -1
    const colOuter = (q: Sample) => {
      const towards = sg * q.k
      if (towards <= 0) return tk.model
      const R = 1 / towards
      if (sep) return s.analysis && R < 1.5 * s.d ? tk.warn : tk.model
      if (R < s.d) return tk.bad
      if (s.analysis && R < 1.5 * s.d) return tk.warn
      return tk.model
    }
    const outerGeo = strip(
      rows.map((r) => r.outer.map((q) => new THREE.Vector3(q.p[0], r.y, q.p[1]))),
      rows.map((r) => r.outer.map((q) => new THREE.Vector3(q.n[0], 0, q.n[1]))),
      rows.map((r) => r.outer.map(colOuter)),
    )
    const outerMesh = new THREE.Mesh(outerGeo, this.outerMat)
    this.body.add(outerMesh)

    const innerGeo = strip(
      rows.map((r) => r.inner.map((q) => new THREE.Vector3(q.p[0], r.y, q.p[1]))),
      null,
      rows.map((r) => r.inner.map((q) => (q.stretch < 0 ? tk.bad : tk.modelDark))),
    )
    this.body.add(new THREE.Mesh(innerGeo, this.innerMat))

    // Boundary edges of the outer surface.
    const first = rows[0]
    const last = rows[rows.length - 1]
    this.body.add(edgeLine(last.outer.map((q) => new THREE.Vector3(q.p[0], last.y, q.p[1])), kit))
    for (const i of [0, first.outer.length - 1]) this.body.add(edgeLine(rows.map((r) => new THREE.Vector3(r.outer[i].p[0], r.y, r.outer[i].p[1])), kit))

    // ---- the section at the cut
    const y0 = s.cut - 0.06
    const P = (p: V2, dy = 0) => new THREE.Vector3(p[0], y0 - dy, p[1])
    this.section.add(line(first.outer.map((q) => P(q.p)), kit.sketchDefined))
    const innerPts = first.inner.map((q) => q.p)
    const lp = sep ? [] : loops(innerPts)
    this.section.add(line(innerPts.map((p) => P(p)), sep ? this.innerLineMat : kit.sketch))
    for (const l of lp) {
      const loopPts = [l.x, ...innerPts.slice(l.i + 1, l.j + 1), l.x]
      this.section.add(line(loopPts.map((p) => P(p, 0.05)), this.loopMat))
      this.section.add(tag(t("自交", "Self-intersects"), P(l.x, 0.1).add(new THREE.Vector3(0, 0, s.dir === "in" ? -2 : 2))))
    }
    // The wall's cut face, only where the offset is a valid closed section.
    if (!lp.length) {
      const shape = new THREE.Shape([...first.outer.map((q) => new THREE.Vector2(q.p[0], q.p[1])), ...[...innerPts].reverse().map((p) => new THREE.Vector2(p[0], p[1]))])
      const cap = new THREE.ShapeGeometry(shape)
      cap.rotateX(Math.PI / 2)
      cap.translate(0, s.cut - 0.03, 0)
      this.section.add(new THREE.Mesh(cap, this.capMat))
    }

    // What this section says: the offset crosses itself here (the thicken fails), or, looking for a clean
    // section in 「燕尾」, that this one is clean.
    const R = minRadiusAt(s.r0, s.cut, s.dir)
    if (lp.length) {
      // Clear of the radius labels: above the left shoulder close up (燕尾), else over the crowns, higher in the views from above.
      const at = s.step === 2 ? new THREE.Vector3(-36.5, y0 - 0.3, 25.6) : new THREE.Vector3(s.dir === "in" ? -8 : 0, y0 - 0.3, s.step === 1 ? 40 : s.step === 3 ? 43 : 50)
      this.section.add(
        label(t(`壁厚 ${fmt(s.d)} > 半径 ${fmt(R)}：偏移自交，加厚失败`, `Wall ${fmt(s.d)} > R ${fmt(R)}: the offset crosses itself, the thicken fails`), at, FAIL),
      )
    } else if (s.step === 2 && !sep && folds(s)) {
      this.section.add(
        label(t(`这里半径 ${fmt(R)} > 壁厚 ${fmt(s.d)}：不打结`, `Here R ${fmt(R)} > wall ${fmt(s.d)}: no knot`), new THREE.Vector3(-36.5, y0 - 0.3, 25.6), "border-success text-success font-sans"),
      )
    }

    // Normals as needles (the first step).
    if (s.step === 0) {
      const sgn = s.dir === "in" ? -1 : 1
      const seg: number[] = []
      first.outer.forEach((q, i) => {
        if (i % 2) return
        const e: V2 = [q.p[0] + q.n[0] * sgn * Math.max(s.d, 3), q.p[1] + q.n[1] * sgn * Math.max(s.d, 3)]
        seg.push(q.p[0], y0, q.p[1], e[0], y0, e[1])
      })
      const g = new THREE.BufferGeometry()
      g.setAttribute("position", new THREE.Float32BufferAttribute(seg, 3))
      const ls = new THREE.LineSegments(g, kit.edgeSoft)
      ls.raycast = () => {}
      this.section.add(ls)
    }

    // Radius labels at the arcs of the section.
    if (s.step >= 1) {
      const radii = [shoulderR(s.r0, s.cut), ...FIXED_R]
      ARC_PIECES.forEach((piece, i) => {
        const arc = first.outer.filter((q) => q.piece === piece)
        const mid = arc[Math.floor(arc.length / 2)]
        const concave = mid.k < 0
        const towards = (s.dir === "in" && !concave) || (s.dir === "out" && concave)
        const bad = towards && radii[i] < s.d && !sep
        const text = concave ? t(`R ${fmt(radii[i])} 凹`, `R ${fmt(radii[i])} concave`) : `R ${fmt(radii[i])}`
        const off = i === 0 ? 7 : 5
        const pos = new THREE.Vector3(mid.p[0] + mid.n[0] * off, y0 - 0.2, mid.p[1] + mid.n[1] * off)
        this.section.add(label(text, pos, bad ? "border-destructive text-destructive" : towards ? "text-foreground" : "text-muted-foreground"))
      })
    }

    // The thickness handle sits on the offset curve.
    const hp = first.inner[HANDLE_AT].p
    this.handle.position.set(hp[0], y0 - 0.3, hp[1])
    this.handle.visible = s.step !== 4
    this.v.invalidate()
  }

  private makeHandle() {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = t("拖动，改变壁厚", "Drag to change the wall thickness")
    const o = new CSS2DObject(el)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      const move = (ev: PointerEvent) => {
        const s = this.state
        const hit = this.v.rayOnPlane(ev, new THREE.Plane(new THREE.Vector3(0, 1, 0), -s.cut))
        if (!hit) return
        const q = outerSection(s.r0, s.cut)[HANDLE_AT]
        const along = (hit.x - q.p[0]) * q.n[0] + (hit.z - q.p[1]) * q.n[1]
        if (s.step === 3 && Math.abs(along) > 0.3) {
          const dir: Dir = along < 0 ? "in" : "out"
          if (dir !== s.dir) this.setDir(dir)
        }
        const signed = this.state.dir === "in" ? -along : along
        this.setD(signed, true)
      }
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        this.v.controls.enabled = true
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
    })
    return o
  }

  dispose() {
    super.dispose()
    for (const m of [this.outerMat, this.innerMat, this.capMat, this.loopMat, this.innerLineMat]) m.dispose()
  }
}

/** A surface from rows of points (row = section at one Y), with optional normals and colours. */
function strip(rows: THREE.Vector3[][], normals: THREE.Vector3[][] | null, colors: THREE.Color[][]) {
  const nu = rows[0].length
  const pos: number[] = []
  const col: number[] = []
  const nor: number[] = []
  rows.forEach((r, j) =>
    r.forEach((p, i) => {
      pos.push(p.x, p.y, p.z)
      const c = colors[j][i]
      col.push(c.r, c.g, c.b)
      if (normals) {
        const n = normals[j][i]
        nor.push(n.x, n.y, n.z)
      }
    }),
  )
  const idx: number[] = []
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i
      idx.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  if (normals) g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
  else g.computeVertexNormals()
  return g
}
