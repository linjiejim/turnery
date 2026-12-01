import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { LineSegments2 } from "three/addons/lines/LineSegments2.js"
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js"
import { label, line } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import { noPick, paintZebra, zebraMaterial } from "./patch-layout.surf"
import {
  ARCH,
  HANDLE_PULLS,
  archThickness,
  edgesOf,
  exampleCage,
  extrude,
  faceCentre,
  faceNormal,
  findFace,
  handleAfter,
  meshGeometry,
  moveFace,
  patchBoundaries,
  starPoints,
  startBlock,
  subdivideN,
  valences,
  type Feet,
  type Mesh,
  type Top,
} from "./subd-modeling.cc"

export type { Feet, Top }

/**
 * 5.5.1 · 5.5.2 「SubD 推拉造型；SubD 转 NURBS」: a control cage and its Catmull–Clark limit surface, live;
 * the example handle pushed and pulled out of a block; hard edges on its feet (support loops or creases);
 * the star points (valence ≠ 4, and the centres of triangles and n-gons); the conversion to NURBS (one
 * patch per cage quad, the ones touching a star point picked out).
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point from
 * scratch, so the lesson can jump back as well as on; the learner's own marks (extrusions, creases they
 * clicked, the star point they found) stay. Each step's way of going wrong is drawn: the arch pressed
 * through its own underside, feet left soft, a triangle or n-gon on the arch's top.
 */
export type SubdState = {
  step: number
  level: number
  zebra: boolean
  selected: number | null
  /** The cage is the example handle: `press`, `top` and `feet` shape it. Otherwise it's the block, or what the learner pulled out of it. */
  example: boolean
  /** How far the arch's two middle top faces are moved down (mm). */
  press: number
  feet: Feet
  /** How far the feet's support loops are from the edge (mm). */
  support: number
  top: Top
  /** Star points shown on the surface. */
  stars: boolean
  converted: boolean
  // The learner's own (kept across steps).
  extrusions: number
  moved: boolean
  /** Took the level down to 0 and back up to 3. */
  swept: boolean
  userCreases: number
  foundStar: boolean
  /** Bumped whenever the cage changes, so the panel re-reads the counts. */
  rev: number
}

export type CageStats = {
  faces: number
  /** Face corners: the faces after one subdivision (every one a quad from then on, four more per level). */
  corners: number
  stars: { valence: number; count: number }[]
  starTotal: number
  /** NURBS patches: one per quad, one per corner of a triangle or n-gon. */
  patches: number
  starPatches: number
  creases: number
}

/** The arch's top can go down this far before the surface goes through its underside (the thickness is linear in it). */
let pressLimit: number | null = null
export function pressFails(press: number) {
  if (pressLimit === null) {
    const t0 = archThickness(0)
    pressLimit = t0 / (t0 - archThickness(1))
  }
  return press >= pressLimit - 0.01
}

let baseline: CageStats | null = null
const KEY = [new THREE.Vector3(0.55, -1, 0.75), new THREE.Vector3(0.55, -1, 0.75), new THREE.Vector3(0.3, -1, 0.2), new THREE.Vector3(0.35, -0.8, 1), new THREE.Vector3(0.55, -1, 0.75)]
const SUPPORT = 6

/** Faces, star points by valence (a triangle's or n-gon's centre counts), NURBS patches and the ones touching a star point. */
function cageStats(cage: Mesh): CageStats {
  const val = valences(cage)
  const by = new Map<number, number>()
  const add = (n: number) => by.set(n, (by.get(n) ?? 0) + 1)
  val.forEach((n) => n !== 4 && add(n))
  cage.f.forEach((f) => f.length !== 4 && add(f.length))
  let patches = 0
  let starPatches = 0
  for (const f of cage.f) {
    const n = f.length === 4 ? 1 : f.length
    patches += n
    if (f.length !== 4 || f.some((i) => val[i] !== 4)) starPatches += n
  }
  return {
    faces: cage.f.length,
    corners: cage.f.reduce((a, f) => a + f.length, 0),
    stars: [...by.entries()].sort((a, b) => a[0] - b[0]).map(([valence, count]) => ({ valence, count })),
    starTotal: [...by.values()].reduce((a, b) => a + b, 0),
    patches,
    starPatches,
    creases: [...edgesOf(cage).keys()].filter((k) => cage.crease.has(k)).length,
  }
}

export class SubdScene extends LessonScene<SubdState> {
  /** The cage when it isn't the example handle: the block, mid-pull, or the learner's own. */
  private base: Mesh = startBlock()
  private shownKey = ""
  private shownCage: Mesh = startBlock()
  private userCrease = new Set<string>()
  private surface = new THREE.Group()
  private overlay = new THREE.Group()
  private surfMesh: THREE.Mesh | null = null
  private triFace: number[] = []
  private starsAt: THREE.Vector3[] = []
  private size = { cage: new THREE.Vector3(), surface: new THREE.Vector3() }
  private zebra = zebraMaterial(new THREE.Vector3(0.25, 1, 0.35))
  private patchMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  private starMat = new THREE.MeshBasicMaterial()
  private handle: CSS2DObject
  private down: { x: number; y: number } | null = null
  private dragStart: { cage: Mesh; t0: number } | null = null
  /** Bumped on every enter(): a demo tween of the step before must not write into this one. */
  private gen = 0
  /** The learner took the level to 0 (half of 「swept」). */
  private wentLow = false

  constructor(v: Viewer, emit: (s: SubdState) => void) {
    super(v, emit, {
      step: 0,
      level: 0,
      zebra: false,
      selected: null,
      example: false,
      press: 0,
      feet: "none",
      support: SUPPORT,
      top: "quad",
      stars: false,
      converted: false,
      extrusions: 0,
      moved: false,
      swept: false,
      userCreases: 0,
      foundStar: false,
      rev: 0,
    })
    v.setGrid(80, 10)
    this.handle = this.makeHandle()
    this.root.add(this.surface, this.overlay, this.handle)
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
    // The step's starting point, rebuilt from the defaults: the lesson is played, so it can jump back as well as on.
    this.gen++
    for (const tg of ["pull", "press", "support"]) this.v.tweens.cancel(tg)
    this.base = startBlock()
    this.set({
      step,
      level: step === 0 ? 0 : 3,
      zebra: step === 3,
      selected: null,
      example: step >= 2,
      press: 0,
      feet: step >= 3 ? "crease" : "none",
      support: SUPPORT,
      top: "quad",
      stars: step === 4,
      converted: false,
      rev: this.state.rev + 1,
    })
    this.frame(step)
  }

  private frame(step: number) {
    const box = new THREE.Box3().setFromPoints(step === 1 ? handleAfter(HANDLE_PULLS.length).v : this.shown().v)
    this.v.fit(box, { dir: KEY[step] ?? KEY[0], padding: step === 0 ? 1.7 : step === 2 ? 1.25 : 1.3 })
  }

  // ------------------------------------------------------------ demo (played)

  /** Played: one more level of subdivision (doesn't count as the learner trying it). */
  showLevel(level: number) {
    this.set({ level })
  }

  /** Played: pull the example handle's face `i` out of what the pulls before it made, the face selected while it moves. */
  pull(i: number, ms = 520) {
    const g = this.gen
    const p = HANDLE_PULLS[i]
    const from = handleAfter(i)
    const fi = findFace(from, p.near, p.dir)
    const last = i === HANDLE_PULLS.length - 1
    this.v.tweens.run(ms, (k) => {
      if (g !== this.gen) return
      // The last pull done: from here on it is the example handle.
      if (last && k >= 1) return this.set({ example: true, selected: null, rev: this.state.rev + 1 })
      this.base = extrude(from, fi, Math.max(0.2, p.d * k))
      this.set({ example: false, selected: fi, rev: this.state.rev + 1 })
    }, { tag: "pull" })
  }

  /** Played: the arch's top moves down to `press`. */
  pressTo(press: number, ms = 800) {
    const g = this.gen
    const from = this.state.press
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyPress(from + (press - from) * k), { tag: "press" })
  }

  /** Played: the support loops move to `s` from the edge. */
  supportTo(s: number, ms = 900) {
    const g = this.gen
    const from = this.state.support
    this.set({ feet: "support" })
    this.v.tweens.run(ms, (k) => g === this.gen && this.applySupport(from + (s - from) * k), { tag: "support" })
  }

  /** Played: show the feet held another way. */
  showFeet(feet: Feet) {
    this.v.tweens.cancel("support")
    this.set({ feet })
  }

  /** Played: re-cut the arch's top. */
  showTop(top: Top) {
    this.set({ top, rev: this.state.rev + 1 })
  }

  showStars() {
    this.set({ stars: true })
  }

  convert() {
    this.set({ converted: true })
  }

  // ------------------------------------------------------------ actions (called by the page)

  setLevel(level: number) {
    if (level === 0) this.wentLow = true
    this.set({ level, swept: this.state.swept || (this.wentLow && level === 3) })
  }

  setZebra(zebra: boolean) {
    this.set({ zebra })
  }

  /** The learner's dip: a demo still pulling or pressing stops, and the cage becomes the finished example handle. */
  setPress(press: number) {
    this.v.tweens.cancel("pull")
    this.v.tweens.cancel("press")
    if (!this.state.example) this.set({ example: true, selected: null })
    this.applyPress(press)
  }

  private applyPress(press: number) {
    this.set({ press: Math.round(press * 2) / 2, rev: this.state.rev + 1 })
  }

  setFeet(feet: Feet) {
    this.v.tweens.cancel("support")
    this.set({ feet, rev: this.state.rev + 1 })
  }

  /** The learner's support loops: a demo still moving them stops. */
  setSupport(s: number) {
    this.v.tweens.cancel("support")
    this.set({ feet: "support" })
    this.applySupport(s)
  }

  private applySupport(s: number) {
    this.set({ support: Math.round(s * 2) / 2, rev: this.state.rev + 1 })
  }

  setTop(top: Top) {
    this.set({ top, rev: this.state.rev + 1 })
  }

  extrudeSelected(d = 10) {
    const fi = this.state.selected
    if (fi === null) return
    this.v.tweens.cancel("pull")
    this.base = extrude(this.shown(), fi, d)
    this.set({ example: false, extrusions: this.state.extrusions + 1, rev: this.state.rev + 1 })
  }

  resetCage() {
    this.v.tweens.cancel("pull")
    this.v.tweens.cancel("press")
    this.base = startBlock()
    this.set({ example: false, selected: null, extrusions: 0, moved: false, rev: this.state.rev + 1 })
    this.frame(0)
  }

  /** Take off every crease: the ones clicked, and the feet's. */
  clearCreases() {
    this.userCrease.clear()
    this.set({ userCreases: 0, feet: this.state.feet === "crease" ? "none" : this.state.feet, rev: this.state.rev + 1 })
  }

  // ------------------------------------------------------------ the cage

  /** The cage on screen: the example handle as `press`, `top` and `feet` shape it (and the creases clicked), or `base`. */
  private shown(): Mesh {
    const s = this.state
    if (!s.example) return this.base
    const key = `${s.press}|${s.top}|${s.feet}|${s.support}|${[...this.userCrease].join(",")}`
    if (key !== this.shownKey) {
      const m = exampleCage(s)
      // A click toggles: it takes a crease off the feet as well as putting one on.
      for (const k of this.userCrease) {
        if (m.crease.has(k)) m.crease.delete(k)
        else m.crease.add(k)
      }
      this.shownCage = m
      this.shownKey = key
    }
    return this.shownCage
  }

  /** Counts for the panel: faces, star points by valence, NURBS patches and the ones touching a star point. */
  stats(): CageStats {
    return cageStats(this.shown())
  }

  /** The example handle as built (all quads, creased feet): what a re-cut top is compared with. */
  static baseline(): CageStats {
    return (baseline ??= cageStats(exampleCage({ press: 0, top: "quad", feet: "crease", support: SUPPORT })))
  }

  /** The bounding sizes of the cage and of the surface on screen (mm). */
  sizes() {
    return this.size
  }

  // ------------------------------------------------------------ picking

  private onClick(e: PointerEvent) {
    const s = this.state
    if (s.step === 2) {
      const k = this.edgeAt(e)
      if (k) {
        if (this.userCrease.has(k)) this.userCrease.delete(k)
        else this.userCrease.add(k)
        this.set({ userCreases: this.userCrease.size, rev: s.rev + 1 })
      }
      return
    }
    if (!this.surfMesh) return
    const hit = this.v.pick(e, [this.surfMesh], false)
    if (s.step === 1) {
      const fi = hit && hit.faceIndex != null ? this.triFace[hit.faceIndex] : null
      this.set({ selected: fi === this.state.selected ? null : fi })
    }
    if (s.step === 3 && hit && s.stars) {
      if (this.starsAt.some((p) => p.distanceTo(hit.point) < 4.5)) this.set({ foundStar: true })
    }
  }

  /** The cage edge nearest the pointer on screen (within 9 px), skipping edges hidden behind the surface. */
  private edgeAt(e: PointerEvent): string | null {
    const cage = this.shown()
    const r = this.v.renderer.domElement.getBoundingClientRect()
    const px = e.clientX - r.left
    const py = e.clientY - r.top
    let best: string | null = null
    let bd = 9
    const caster = new THREE.Raycaster()
    const hidden = (p: THREE.Vector3) => {
      if (!this.surfMesh) return false
      const q = this.v.project(p)
      const ray = this.v.ray({ clientX: r.left + q.x, clientY: r.top + q.y })
      caster.set(ray.origin, ray.direction)
      const hit = caster.intersectObject(this.surfMesh, false)[0]
      return !!hit && hit.distance < p.clone().sub(ray.origin).dot(ray.direction) - 0.5
    }
    for (const [k, ed] of edgesOf(cage)) {
      if (hidden(cage.v[ed.a].clone().add(cage.v[ed.b]).multiplyScalar(0.5))) continue
      const a = this.v.project(cage.v[ed.a])
      const b = this.v.project(cage.v[ed.b])
      const dx = b.x - a.x
      const dy = b.y - a.y
      const l2 = dx * dx + dy * dy || 1
      const tt = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / l2))
      const d = Math.hypot(px - a.x - dx * tt, py - a.y - dy * tt)
      if (d < bd) {
        bd = d
        best = k
      }
    }
    return best
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.clear(this.surface)
    this.clear(this.overlay)
    paintZebra(this.zebra, tk, 3)
    this.starMat.color.copy(tk.warn)

    const cage = this.shown()
    const { mesh, origin, patch } = subdivideN(cage, s.level)
    this.size.cage = new THREE.Box3().setFromPoints(cage.v).getSize(new THREE.Vector3())
    this.size.surface = new THREE.Box3().setFromPoints(mesh.v).getSize(new THREE.Vector3())
    const val = valences(cage)
    const starFace = (fi: number) => cage.f[fi].length !== 4 || cage.f[fi].some((i) => val[i] !== 4)
    const warm = tk.model.clone().lerp(tk.warn, 0.55)
    const sel = s.step === 1 ? s.selected : null
    const color = s.converted ? (fi: number) => (starFace(fi) ? warm : tk.model) : sel !== null ? (fi: number) => (fi === sel ? tk.highlight : tk.model) : undefined
    const { geometry, triFace } = meshGeometry(mesh, origin, { allSharp: s.level === 0, color })
    this.triFace = triFace
    const surf = new THREE.Mesh(geometry, s.zebra ? this.zebra : color ? this.patchMat : kit.model)
    this.surfMesh = surf
    this.surface.add(surf)

    // The control cage: thin accent lines, creased edges heavy.
    const seg: number[] = []
    const creased: THREE.Vector3[][] = []
    for (const [k, e] of edgesOf(cage)) {
      const a = cage.v[e.a]
      const b = cage.v[e.b]
      if (cage.crease.has(k)) creased.push([a, b])
      else seg.push(a.x, a.y, a.z, b.x, b.y, b.z)
    }
    if (!s.converted) {
      const lg = new LineSegmentsGeometry().setPositions(seg)
      this.overlay.add(noPick(new LineSegments2(lg, kit.sketchThin)))
    }
    for (const c of creased) this.overlay.add(noPick(line(c, kit.sketchDefined)))

    // NURBS patch boundaries after conversion.
    if (s.converted) {
      const g = new THREE.BufferGeometry()
      g.setAttribute("position", new THREE.Float32BufferAttribute(patchBoundaries(mesh, patch), 3))
      this.overlay.add(noPick(new THREE.LineSegments(g, kit.edge)))
    }

    // Star points on the surface: cage vertices that aren't valence 4, and the centres of triangles and n-gons.
    const stars = starPoints(cage, mesh, s.level)
    this.starsAt = stars.map((x) => x.p)
    if (s.stars) {
      for (const { p, valence } of stars) {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(1.1, 12, 8), this.starMat)
        dot.position.copy(p)
        this.overlay.add(noPick(dot))
        this.overlay.add(label(String(valence), p.clone().add(new THREE.Vector3(0, 0, 3)), "text-foreground"))
      }
    }

    // What goes wrong, drawn where it happens.
    const fail = "border-destructive text-destructive font-sans"
    if (s.example && pressFails(s.press)) {
      this.overlay.add(label(t("压过头：拱顶穿过了底下，曲面自相交", "Pressed too far: the top went through the underside, and the surface crosses itself"), new THREE.Vector3(0, 0, ARCH.top + 8), fail))
    }
    if (s.example && s.step === 2 && s.feet === "none") {
      this.overlay.add(label(t("脚底被磨圆：放不平", "Feet rounded off: it won't sit flat"), new THREE.Vector3(0, -8, -4), fail))
    }
    if (s.example && s.top !== "quad") {
      const more = stars.length - SubdScene.baseline().starTotal
      this.overlay.add(
        label(
          s.top === "tri"
            ? t(`拱顶有三角面：多出 ${more} 个星形点，压在高光上`, `Triangles on the top: ${more} more star points, right in the highlight`)
            : t(`拱顶有六边面：多出 ${more} 个星形点，压在高光上`, `A hexagon on the top: ${more} more star points, right in the highlight`),
          new THREE.Vector3(0, 0, ARCH.top + 11),
          fail,
        ),
      )
    }

    // Push-pull handle on the selected face.
    this.handle.visible = sel !== null
    if (sel !== null && sel < cage.f.length) this.handle.position.copy(faceCentre(cage, sel).addScaledVector(faceNormal(cage, sel), 4))
    this.v.invalidate()
  }

  private makeHandle() {
    const el = document.createElement("div")
    el.className = "interactive size-4 rounded-full border-2 border-primary bg-background cursor-grab transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = t("沿法向拖动这个面", "Drag the face along its normal")
    const o = new CSS2DObject(el)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      const fi = this.state.selected
      if (fi === null) return
      this.v.tweens.cancel("pull")
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      const start = this.shown()
      const c0 = faceCentre(start, fi)
      const n = faceNormal(start, fi)
      const t0 = closestOnLine(this.v.ray(e), c0, n) ?? 0
      this.dragStart = { cage: start, t0 }
      const move = (ev: PointerEvent) => {
        const st = this.dragStart
        if (!st) return
        const tt = closestOnLine(this.v.ray(ev), c0, n)
        if (tt === null) return
        const d = Math.max(-6, Math.min(30, Math.round(tt - st.t0)))
        this.base = moveFace(st.cage, fi, d)
        this.set({ example: false, moved: this.state.moved || d !== 0, rev: this.state.rev + 1 })
      }
      const up = () => {
        this.dragStart = null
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
    this.zebra.dispose()
    this.patchMat.dispose()
    this.starMat.dispose()
  }
}

/** Parameter along the line o + t·d closest to the ray. */
function closestOnLine(ray: THREE.Ray, o: THREE.Vector3, d: THREE.Vector3): number | null {
  const w0 = o.clone().sub(ray.origin)
  const a = d.dot(d)
  const b = d.dot(ray.direction)
  const c = ray.direction.dot(ray.direction)
  const dd = d.dot(w0)
  const e = ray.direction.dot(w0)
  const den = a * c - b * b
  if (Math.abs(den) < 1e-9) return null
  return (b * e - c * dd) / den
}
