import * as THREE from "three"
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js"
import { edgeLine, face, label, line, tag } from "@/three/build"
import { lathe, ringPoints } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import type { SurfaceRole } from "@/three/materials"
import { t } from "@/lib/i18n"
import { chord, inside, KNOB, openEdges, outside, torn, triangles, type Tri } from "./solid-surface-mesh.part"
import { LessonScene } from "./scene"

/**
 * 0.3.1 「实体、曲面、网格」: one knob three ways. The solid is a closed skin that a cut shows filled; the surface is its
 * outer skin alone, hollow when cut; the mesh is real triangles, counted, whose error against the true circle is
 * computed. A bore resized in the solid and stuck in the mesh; a torn mesh with its open edges in red.
 *
 * Played (docs/dev/lesson-authoring.md): `enter(step)` rebuilds the step from scratch, demos stop with `gen`.
 */
export type RepState = {
  step: number
  /** Cut open: 0 whole … 1 half away. */
  cut: number
  /** Mesh: pieces round the circle. */
  n: number
  bore: number
  missing: number
  // What the learner did themselves.
  coarse: boolean
  tore: boolean
}

const initial = (): RepState => ({ step: 0, cut: 0, n: 24, bore: KNOB.bore, missing: 0, coarse: false, tore: false })
const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["cut", "n", "bore"]
const GAP = 58

export class RepScene extends LessonScene<RepState> {
  private g = new THREE.Group()
  /** The surface: seen from both sides and never filled by a cut. */
  private skin = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, side: THREE.DoubleSide })
  private facets = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, flatShading: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  private lit = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, flatShading: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  private badMat = new THREE.MeshBasicMaterial()
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 40)
  private gen = 0

  constructor(v: Viewer, emit: (s: RepState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.root.add(this.g)
    this.own(() => {
      for (const m of [this.skin, this.facets, this.lit, this.badMat]) m.dispose()
      this.v.kit.setSection(null)
    })
  }

  enter(step: number) {
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const { coarse, tore } = this.state
    // Only the steps that cut get a section, so the others' materials stay plain.
    const cutting = step === 1 || step === 2
    this.v.kit.setSection(cutting ? this.plane : null)
    this.skin.clippingPlanes = cutting ? [this.plane] : null
    this.skin.needsUpdate = true
    this.set({ ...initial(), step, n: step === 4 ? 12 : 24, coarse, tore })
    const box = (x: number, y: number, z1: number) => new THREE.Box3(new THREE.Vector3(-x, -y, 0), new THREE.Vector3(x, y, z1))
    const dir = new THREE.Vector3(0.35, -1.15, 0.8)
    if (step === 0) this.v.fit(box(GAP + 24, 22, 34), { dir })
    else if (step === 4) this.v.fit(new THREE.Box3(new THREE.Vector3(-24, -24, 20), new THREE.Vector3(24, 24, 27)), { dir: new THREE.Vector3(0.02, -0.25, 1.4) })
    else if (step === 5) this.v.fit(box(56, 22, 34), { dir: new THREE.Vector3(0.2, -1, 1.15) })
    else this.v.fit(box(30, 22, 34), { dir })
  }

  // ------------------------------------------------------------ played

  open(ms = 1600) {
    this.tween("cut", this.state.cut, 1, ms, (cut) => ({ cut }))
  }
  piecesTo(n: number, ms = 1600) {
    this.tween("n", this.state.n, n, ms, (v) => ({ n: Math.round(v) }))
  }
  boreTo(bore: number, ms = 1300) {
    this.tween("bore", this.state.bore, bore, ms, (v) => ({ bore: Math.round(v * 2) / 2 }))
  }
  tear(missing: number) {
    this.set({ missing })
  }

  private tween(tg: string, from: number, to: number, ms: number, patch: (v: number) => Partial<RepState>) {
    const g = this.gen
    this.v.tweens.run(ms, (k) => g === this.gen && this.set(patch(from + (to - from) * k)), { tag: tg })
  }

  /** The learner's own change. */
  pick(patch: Partial<RepState>) {
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = { ...this.state, ...patch }
    this.set({ ...patch, coarse: s.coarse || (s.step === 4 && s.n <= 10), tore: s.tore || (s.step === 6 && s.missing > 0) })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const tk = this.v.tokens
    this.skin.color.copy(tk.highlight)
    this.facets.color.copy(tk.model)
    this.lit.color.copy(tk.highlight)
    this.badMat.color.copy(tk.bad)
    this.plane.constant = 30 * (1 - this.state.cut)
    this.clear(this.g)
    const s = this.state
    const name = (text: string, x: number, z = KNOB.h + 9) => this.g.add(tag(text, new THREE.Vector3(x, 0, z)))
    if (s.step === 0) {
      this.g.add(this.solid(-GAP, s.bore), this.surface(0), this.mesh(GAP, triangles(24)))
      name(t("实体", "Solid"), -GAP)
      name(t("曲面", "Surface"), 0)
      name(t("网格", "Mesh"), GAP)
    } else if (s.step === 1) {
      this.g.add(this.solid(0, s.bore))
      if (s.cut > 0.9) name(t("中间是满的", "Filled inside"), -10, 9)
    } else if (s.step === 2) {
      this.g.add(this.surface(0))
      if (s.cut > 0.9) name(t("只有一层皮，中间是空的", "Only a skin, empty inside"), 0, 10)
    } else if (s.step === 3) this.g.add(this.mesh(0, triangles(s.n)))
    else if (s.step === 4) this.accuracy()
    else if (s.step === 5) {
      this.g.add(this.solid(-28, s.bore, "highlight"), this.mesh(28, triangles(24), true))
      name(t(`一个圆柱面，直径 ${s.bore * 2}`, `One cylinder, Ø${s.bore * 2}`), -28)
      name(t(`${triangles(24).filter((q) => q.bore).length} 个三角形`, `${triangles(24).filter((q) => q.bore).length} triangles`), 28)
    } else {
      const tris = torn(triangles(s.n), s.missing)
      this.g.add(this.mesh(0, tris))
      const holes = openEdges(tris)
      for (const [a, b] of holes) {
        const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b)), 1, 0.35, 6, false), this.badMat)
        m.raycast = () => {}
        this.g.add(m)
      }
      if (holes.length) this.g.add(label(t(`${holes.length} 条边只连着一个三角形：漏了`, `${holes.length} edges with only one triangle: it leaks`), new THREE.Vector3(0, -22, KNOB.h + 8), FAIL))
      else name(t("没有漏的边：水密", "No open edges: watertight"), 0)
    }
    this.v.invalidate()
  }

  /** The knob as a solid: exact faces of revolution, closed all round. */
  private solid(x: number, bore: number, boreRole: SurfaceRole = "model") {
    const kit = this.v.kit
    const g = new THREE.Group()
    const out = outside(bore)
    // Foot, side, fillet and top apart, so sharp rims stay sharp; the fillet runs smoothly into both.
    const parts = [out.slice(0, 2), out.slice(1, 3), out.slice(2, -1), out.slice(-2)].map((p) => lathe(p))
    g.add(face(mergeGeometries(parts), kit, { edges: false }))
    const ins = inside(bore)
    g.add(face(mergeGeometries([lathe(ins.slice(0, 2)), lathe(ins.slice(1))]), kit, { role: boreRole, edges: false }))
    g.add(edgeLine(ringPoints(KNOB.r, 0), kit), edgeLine(ringPoints(bore, KNOB.h), kit), edgeLine(ringPoints(bore, KNOB.floor), kit))
    g.add(edgeLine(ringPoints(KNOB.r, KNOB.h - KNOB.fillet), kit, true), edgeLine(ringPoints(KNOB.r - KNOB.fillet, KNOB.h), kit, true))
    g.position.x = x
    return g
  }

  /** The outer skin alone: no foot, no bore, no thickness. */
  private surface(x: number) {
    const kit = this.v.kit
    const g = new THREE.Group()
    const out = outside(0)
    const geo = mergeGeometries([out.slice(1, 3), out.slice(2, -1), out.slice(-2)].map((p) => lathe(p)))
    const m = new THREE.Mesh(geo, this.skin)
    m.raycast = () => {}
    g.add(m, edgeLine(ringPoints(KNOB.r, 0), kit))
    // Its isoparametric lines, as surface modellers show them.
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * i) / 6
      g.add(edgeLine(out.slice(1).map(([r, z]) => new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), z)), kit, true))
    }
    for (const z of [8, KNOB.h - KNOB.fillet]) g.add(edgeLine(ringPoints(KNOB.r, z), kit, true))
    g.add(edgeLine(ringPoints(KNOB.r - KNOB.fillet, KNOB.h), kit, true))
    g.position.x = x
    return g
  }

  private mesh(x: number, tris: Tri[], showBore = false) {
    const g = new THREE.Group()
    const make = (list: Tri[], mat: THREE.Material) => {
      if (!list.length) return
      const pos = list.flatMap((q) => q.p.flat())
      const geo = new THREE.BufferGeometry()
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
      geo.computeVertexNormals()
      const m = new THREE.Mesh(geo, mat)
      m.raycast = () => {}
      const wire = new THREE.LineSegments(new THREE.WireframeGeometry(geo), this.v.kit.edge)
      wire.raycast = () => {}
      g.add(m, wire)
    }
    make(tris.filter((q) => !(showBore && q.bore)), this.facets)
    if (showBore) make(tris.filter((q) => q.bore), this.lit)
    g.position.x = x
    return g
  }

  /** Seen from above: the mesh's straight pieces against the true circle. */
  private accuracy() {
    const { n } = this.state
    const kit = this.v.kit
    this.g.add(this.mesh(0, triangles(n)))
    // The rounded side seen from above is widest at the wall's radius: that circle, true.
    this.g.add(line(ringPoints(KNOB.r, KNOB.h - KNOB.fillet, Math.PI * 2, 256), kit.sketch))
    const mid = Math.PI / n
    const e = chord(n)
    const p = (r: number) => new THREE.Vector3(r * Math.cos(mid), r * Math.sin(mid), KNOB.h - KNOB.fillet + 0.2)
    this.g.add(line([p(KNOB.r - e), p(KNOB.r)], kit.dimension))
    this.g.add(label(t(`差 ${e.toFixed(2)} mm`, `${e.toFixed(2)} mm out`), p(KNOB.r + 3), e > 0.3 ? "border-warning text-warning font-sans" : "font-sans"))
  }
}
