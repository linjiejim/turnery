import * as THREE from "three"
import { LineSegments2 } from "three/addons/lines/LineSegments2.js"
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js"
import { t } from "@/lib/i18n"
import { faces, label, line, paint, tag } from "@/three/build"
import { VIEW_DIRS, type Viewer } from "@/three/viewer"
import { L, lBlock, type Cylinder } from "./coordinates.solid"
import { LessonScene } from "./scene"

/**
 * 0.2.1 · 0.2.2 「正投影」: the L-block inside a glass box. Its edges are
 * flattened onto three box faces (visible edges solid, hidden ones dashed,
 * found by casting rays towards the observer), then the box unfolds into
 * the flat three-view layout. First angle (GB) projects onto the far faces
 * — front view on the back wall, top view on the floor, left view on the
 * right wall — so the top view lands below and the left view to the right.
 * Third angle projects onto the near faces: top above, right view right.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, so the lesson can jump back as well as on; the played actions (`project`, `unfoldTo`,
 * `showRules`, `moveHoleTo`, `turnTo`…) act the step out, and what goes wrong when a number is pushed
 * too far is drawn: dashed lines left out, the top view out of line, a symbol that doesn't match.
 */
export type Angle = "first" | "third"
export type ViewKey = "front" | "top" | "side"
/** The projection symbol on the sheet: one of the two, or none drawn. */
export type SymbolKind = Angle | "none"

export type ProjState = {
  step: number
  /** How the views are laid out. */
  angle: Angle
  /** The symbol drawn on the sheet (follows `angle` unless the learner picks another). */
  symbol: SymbolKind
  /** The symbol is on the sheet (「第一角与第三角」 puts it there as it is named). */
  symbolShown: boolean
  /** The last step points at the symbol: read it first. */
  symbolFocus: boolean
  /** 0–1: how far the edges have slid from the part onto the box faces. */
  flat: number
  unfold: number
  xray: boolean
  /** Hidden outlines drawn as thin dashed lines (「看不见的线画虚线」 can leave them out, to show what is lost). */
  hidden: boolean
  holeX: number
  /** The top view slid sideways out of line with the front view, mm (the failure in 「长对正、高平齐、宽相等」). */
  topShift: number
  /** How many of 长对正、高平齐、宽相等 are drawn in (0–3). */
  rules: number
  /** The last step points out the top view. */
  reveal: boolean
  clicked: ViewKey | null
  foundTop: boolean
  // What the learner did themselves (kept across steps).
  flatTried: boolean
  holeMoved: boolean
  angleTried: boolean
}

type Seg = [THREE.Vector3, THREE.Vector3]

type ViewDef = {
  key: ViewKey
  name: string
  /** Viewing direction: from the observer into the scene. */
  dir: THREE.Vector3
  /** The panel is the plane where coordinate `axis` equals `at`. */
  axis: 0 | 1 | 2
  at: number
  pivot: THREE.Vector3
  hingeAxis: THREE.Vector3
  hingeAngle: number
  corners: THREE.Vector3[]
}

// The glass box around the part (mm).
const BX = 46
const BY = 36
const Z0 = -16
const Z1 = 60
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const AX = v3(1, 0, 0)
const AZ = v3(0, 0, 1)
const TARGET = v3(0, 0, 22)
const OVERVIEW = TARGET.clone().addScaledVector(v3(1, -1.25, 0.8).normalize(), 470)

const front = (y: number) => [v3(-BX, y, Z0), v3(BX, y, Z0), v3(BX, y, Z1), v3(-BX, y, Z1)]
const floor = (z: number) => [v3(-BX, -BY, z), v3(BX, -BY, z), v3(BX, BY, z), v3(-BX, BY, z)]
const wall = (x: number) => [v3(x, -BY, Z0), v3(x, BY, Z0), v3(x, BY, Z1), v3(x, -BY, Z1)]

export const VIEWS: Record<Angle, ViewDef[]> = {
  first: [
    { key: "front", name: t("主视图", "Front view"), dir: v3(0, 1, 0), axis: 1, at: BY, pivot: v3(0, 0, 0), hingeAxis: AX, hingeAngle: 0, corners: front(BY) },
    { key: "top", name: t("俯视图", "Top view"), dir: v3(0, 0, -1), axis: 2, at: Z0, pivot: v3(0, BY, Z0), hingeAxis: AX, hingeAngle: Math.PI / 2, corners: floor(Z0) },
    { key: "side", name: t("左视图", "Left view"), dir: v3(1, 0, 0), axis: 0, at: BX, pivot: v3(BX, BY, 0), hingeAxis: AZ, hingeAngle: Math.PI / 2, corners: wall(BX) },
  ],
  third: [
    { key: "front", name: t("主视图", "Front view"), dir: v3(0, 1, 0), axis: 1, at: -BY, pivot: v3(0, 0, 0), hingeAxis: AX, hingeAngle: 0, corners: front(-BY) },
    { key: "top", name: t("俯视图", "Top view"), dir: v3(0, 0, -1), axis: 2, at: Z1, pivot: v3(0, -BY, Z1), hingeAxis: AX, hingeAngle: Math.PI / 2, corners: floor(Z1) },
    { key: "side", name: t("右视图", "Right view"), dir: v3(-1, 0, 0), axis: 0, at: BX, pivot: v3(BX, -BY, 0), hingeAxis: AZ, hingeAngle: -Math.PI / 2, corners: wall(BX) },
  ],
}

export const viewName = (angle: Angle, key: ViewKey) => VIEWS[angle].find((v) => v.key === key)!.name

const HOLE_X = 10

/** The top view out of line with the front view: 长对正 no longer holds, and positions can't be carried across. */
export const misaligned = (s: ProjState) => Math.abs(s.topShift) >= 1

/**
 * How a reader takes the sheet when its symbol doesn't match the layout, or null when it reads right.
 * A sheet without a symbol is read as first angle (GB: third angle must carry the symbol); otherwise the
 * symbol is believed.
 */
export function misread(s: ProjState): Angle | null {
  const read: Angle = s.symbol === "none" ? "first" : s.symbol
  return read === s.angle ? null : read
}

const initial = (): ProjState => ({
  step: 0,
  angle: "first",
  symbol: "first",
  symbolShown: false,
  symbolFocus: false,
  flat: 0,
  unfold: 0,
  xray: false,
  hidden: true,
  holeX: HOLE_X,
  topShift: 0,
  rules: 0,
  reveal: false,
  clicked: null,
  foundTop: false,
  flatTried: false,
  holeMoved: false,
  angleTried: false,
})

/**
 * A failure drawn in the scene: the whole class list (label()'s own would keep it on one line), wrapping
 * sooner on a narrow screen, where the views are small.
 */
const FAIL = "rounded-xs border border-destructive bg-popover px-1.5 py-px font-sans text-caption text-destructive w-max max-w-40 lg:max-w-56"

type Drawing = { vis: Seg[]; hid: Seg[] }
type Panel = { def: ViewDef; hinge: THREE.Group; fill: THREE.Mesh; name: THREE.Object3D; vis: LineSegments2; hid: LineSegments2; drawing: Drawing }

export class ProjectionScene extends LessonScene<ProjState> {
  private part = new THREE.Group()
  private box = new THREE.Group()
  private views = new THREE.Group()
  private guides = new THREE.Group()
  private notes = new THREE.Group()
  private panels: Panel[] = []
  private builtFor = ""
  private proxyMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  private down: { x: number; y: number } | null = null
  /** Bumped on every enter(): a tween or fold sequence of the step before must not write into this one. */
  private gen = 0
  /** The latest change of method: one still folding from before gives way. */
  private angleToken = 0

  constructor(v: Viewer, emit: (s: ProjState) => void) {
    super(v, emit, initial())
    v.showGrid(false)
    this.own(() => v.showGrid(true))
    this.root.add(this.part, this.box, this.views, this.guides, this.notes)

    const el = v.renderer.domElement
    const onDown = (e: PointerEvent) => {
      this.down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null
    }
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 4) this.onClick(e)
    }
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    this.own(() => el.removeEventListener("pointerdown", onDown))
    this.own(() => el.removeEventListener("pointerup", onUp))
  }

  dispose() {
    super.dispose()
    this.proxyMat.dispose()
  }

  /**
   * The step's starting point, rebuilt from scratch (steps are 0-based here): 0–4 in first angle, the last (5)
   * in third, a sheet to read; projected from 1 on, unfolded from 3 on. What the learner did themselves stays done.
   */
  enter(step: number) {
    this.gen++
    for (const tag of ["flat", "unfold", "hole"]) this.v.tweens.cancel(tag)
    const s = this.state
    const angle: Angle = step >= 5 ? "third" : "first"
    this.state = {
      ...initial(),
      step,
      angle,
      symbol: angle,
      symbolShown: step >= 5,
      flat: step >= 1 ? 1 : 0,
      unfold: step >= 3 ? 1 : 0,
      flatTried: s.flatTried,
      holeMoved: s.holeMoved,
      angleTried: s.angleTried,
    }
    this.set({})
    if (step <= 2) this.overview()
    else this.fitLayout()
  }

  // ------------------------------------------------------------ played (show) and the learner's actions

  /** Played: the edges slide from the part onto the three faces. */
  project(ms = 1300) {
    const g = this.gen
    const from = this.state.flat
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ flat: from + (1 - from) * k }), { tag: "flat" })
  }

  /** The learner's 投影 slider: a demo still flattening stops. */
  setFlat(k: number) {
    this.v.tweens.cancel("flat")
    this.set({ flat: clamp(k, 0, 1), flatTried: true })
  }

  /** Show the part as a ghost and face the front view (the hidden-line reveal). */
  xray() {
    this.set({ xray: true })
    this.v.setView("front", { target: TARGET.clone(), distance: 280 })
  }

  /** Hidden outlines drawn dashed, or left out (and the front view loses the hole). */
  setHidden(on: boolean) {
    this.set({ hidden: on })
  }

  /** The learner's 展开 slider: a demo still unfolding stops. */
  setUnfold(u: number) {
    this.v.tweens.cancel("unfold")
    const was = this.state.unfold
    this.set({ unfold: clamp(u, 0, 1) })
    if (was < 1 && this.state.unfold >= 1) this.fitLayout()
  }

  /** Played (and the predict's reveal): open or close the box, framed flat once fully open. Resolves true if it got there. */
  unfoldTo(to: number, ms = 1300) {
    const g = this.gen
    const from = this.state.unfold
    let arrived = false
    return this.v.tweens
      .run(
        ms,
        (k) => {
          if (g !== this.gen) return
          this.set({ unfold: from + (to - from) * k })
          if (k >= 1) arrived = true
        },
        { tag: "unfold" },
      )
      .then(() => {
        // Cancelled (the learner took the slider, the step changed): leave the camera where it is.
        if (!arrived || g !== this.gen) return false
        if (to === 1) this.fitLayout()
        return true
      })
  }

  /** Played: draw in the first `n` of 长对正、高平齐、宽相等. */
  showRules(n: number) {
    this.set({ rules: Math.max(this.state.rules, n) })
  }

  /** Played: the hole slides along X; the front and top views follow it, the left view doesn't. */
  moveHoleTo(x: number, ms = 1400) {
    const g = this.gen
    const from = this.state.holeX
    this.v.tweens.run(
      ms,
      (k) => {
        const holeX = Math.round(from + (x - from) * k)
        if (g === this.gen && holeX !== this.state.holeX) this.set({ holeX })
      },
      { tag: "hole" },
    )
  }

  /** The learner's hole: a demo still moving it stops, and all three rules are drawn to follow it. */
  setHoleX(x: number) {
    this.v.tweens.cancel("hole")
    const holeX = clamp(Math.round(x), -10, 22)
    this.set({ holeX, holeMoved: this.state.holeMoved || holeX !== HOLE_X, rules: 3 })
  }

  /** The learner slides the top view sideways, out of line with the front view: 长对正 breaks. */
  setTopShift(d: number) {
    this.set({ topShift: clamp(Math.round(d), -20, 20), rules: 3 })
  }

  /** Played: fold the box, switch the method, open it again: the views visibly change places. */
  turnTo(angle: Angle) {
    void this.switchAngle(angle)
  }

  /** The learner's method. In the last step the names hide again, to find the top view in the new layout. */
  setAngle(angle: Angle) {
    if (angle === this.state.angle) return
    const s = this.state
    this.set({
      angleTried: true,
      symbolShown: s.symbolShown || s.step === 4,
      clicked: null,
      ...(s.step === 5 ? { reveal: false, foundTop: false, rules: 0, symbolFocus: false } : {}),
    })
    void this.switchAngle(angle)
  }

  /** The learner's symbol: one of the two, or none at all. */
  setSymbol(symbol: SymbolKind) {
    this.set({ symbol, symbolShown: true })
  }

  /** Played: the projection symbol goes on the sheet. */
  showSymbol() {
    this.set({ symbolShown: true })
  }

  /** Played: point at the symbol: a drawing is read from it. */
  focusSymbol() {
    this.set({ symbolFocus: true })
  }

  /** Played: point out the top view. */
  revealTop() {
    this.set({ reveal: true, symbolFocus: false })
  }

  private async switchAngle(angle: Angle) {
    if (angle === this.state.angle) return
    const g = this.gen
    const token = ++this.angleToken
    const live = () => g === this.gen && token === this.angleToken
    // Seen from the side the box visibly closes and opens; straight on, its side faces would be edge-on.
    this.overview()
    if (this.state.unfold > 0) await this.unfoldTo(0, 800)
    if (!live()) return
    this.set({ angle, symbol: angle, clicked: null })
    // A beat with the box closed: the views now sit on the other faces.
    await this.v.tweens.run(500, () => {}, { tag: "unfold" })
    if (!live()) return
    await this.unfoldTo(1, 1300)
  }

  // ------------------------------------------------------------ input

  private onClick(e: PointerEvent) {
    const s = this.state
    if (s.step !== 5 || s.foundTop || s.unfold < 1) return
    const hit = this.v.pick(e, this.panels.map((p) => p.fill), false)
    const key = hit?.object.userData.view as ViewKey | undefined
    if (!key) return
    this.set({ clicked: key, foundTop: key === "top" })
  }

  private overview() {
    return this.v.flyTo(OVERVIEW.clone(), TARGET.clone(), 800)
  }

  private fitLayout() {
    const box = new THREE.Box3()
    const yf = this.state.angle === "first" ? BY : -BY
    if (this.state.angle === "first") box.set(v3(-BX, yf, Z0 - 2 * BY), v3(BX + 2 * BY, yf, Z1))
    else box.set(v3(-BX, yf, Z0), v3(BX + 2 * BY, yf, Z1 + 2 * BY))
    this.v.fit(box, { dir: VIEW_DIRS.front, padding: 1.12 })
  }

  // ------------------------------------------------------------ build

  /** The part, its ray proxies, and the projected drawings for the current convention. */
  private rebuild() {
    const s = this.state
    const kit = this.v.kit
    this.clear(this.part)
    const { group, cylinder } = lBlock(kit, { kind: "base-through", x: s.holeX })
    this.part.add(group)
    this.part.updateMatrixWorld(true)

    const meshes = faces(this.part)
    const proxies = meshes.map((m) => {
      const p = new THREE.Mesh(m.geometry, this.proxyMat)
      p.matrixAutoUpdate = false
      p.matrixWorld.copy(m.matrixWorld)
      return p
    })
    const edges = sharpEdges(meshes)

    this.clear(this.views)
    this.panels = []
    for (const def of VIEWS[s.angle]) {
      const segs = [...edges, ...limbs(cylinder, def.dir)]
      const drawing = classify(segs, proxies, def.dir)
      const hinge = new THREE.Group()
      hinge.position.copy(def.pivot)
      const local = (p: THREE.Vector3) => p.clone().sub(def.pivot)
      const fill = new THREE.Mesh(quad(def.corners.map(local)), kit.plane)
      fill.userData = { view: def.key }
      const border = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(def.corners.map(local)), kit.planeEdge)
      border.raycast = () => {}
      // The name sits at the top-left corner of the panel as it lies after unfolding.
      const q = new THREE.Quaternion().setFromAxisAngle(def.hingeAxis, def.hingeAngle)
      const flat = def.corners.map((c) => c.clone().sub(def.pivot).applyQuaternion(q).add(def.pivot))
      const minX = Math.min(...flat.map((p) => p.x))
      const maxZ = Math.max(...flat.map((p) => p.z))
      const yf = flat[0].y - 0.3
      const at = v3(minX + 3, yf, maxZ - 3).sub(def.pivot).applyQuaternion(q.clone().invert())
      const name = label(def.name, at, "font-sans text-small")
      name.center.set(0, 0)
      const vis = new LineSegments2(new LineSegmentsGeometry(), kit.sketchDefined)
      const hid = new LineSegments2(new LineSegmentsGeometry(), kit.construction)
      hinge.add(fill, border, name, hid, vis)
      this.views.add(hinge)
      this.panels.push({ def, hinge, fill, name, vis, hid, drawing })
    }

    // Glass faces that carry no view.
    this.clear(this.box)
    const used = new Set(VIEWS[s.angle].map((d) => `${d.axis}:${d.at}`))
    const all: [string, THREE.Vector3[]][] = [
      [`1:${BY}`, front(BY)],
      [`1:${-BY}`, front(-BY)],
      [`2:${Z0}`, floor(Z0)],
      [`2:${Z1}`, floor(Z1)],
      [`0:${BX}`, wall(BX)],
      [`0:${-BX}`, wall(-BX)],
    ]
    for (const [k, c] of all) {
      if (used.has(k)) continue
      this.box.add(new THREE.Mesh(quad(c), kit.glass))
      const b = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(c), kit.planeEdge)
      b.raycast = () => {}
      this.box.add(b)
    }
    this.updateLines()
  }

  /** Lines slide from the part's edges onto the panel as `flat` goes 0 → 1; hidden ones only while drawn. */
  private updateLines() {
    const s = this.state
    for (const p of this.panels) {
      const { def } = p
      const flatten = (pt: THREE.Vector3, lift: number) => {
        const q = pt.clone()
        const target = def.at - def.dir.getComponent(def.axis) * lift
        q.setComponent(def.axis, pt.getComponent(def.axis) + (target - pt.getComponent(def.axis)) * s.flat)
        return q.sub(def.pivot)
      }
      const set = (obj: LineSegments2, segs: Seg[], lift: number, show: boolean) => {
        const arr: number[] = []
        for (const [a, b] of segs) {
          const A = flatten(a, lift)
          const B = flatten(b, lift)
          arr.push(A.x, A.y, A.z, B.x, B.y, B.z)
        }
        obj.geometry.setPositions(arr.length ? arr : [0, 0, 0, 0, 0, 0])
        obj.computeLineDistances()
        obj.visible = show && arr.length > 0 && s.flat > 0
      }
      set(p.vis, p.drawing.vis, 0.25, true)
      set(p.hid, p.drawing.hid, 0.12, s.hidden)
    }
    this.v.invalidate()
  }

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const key = `${s.angle}|${s.holeX}`
    if (key !== this.builtFor) {
      this.builtFor = key
      this.rebuild()
    }
    this.updateLines()

    // Ghost while the box opens; gone once the views lie flat (it would sit in front of them).
    const ghost = s.xray || s.unfold > 0
    paint(this.part, kit, () => (ghost ? "ghost" : "rest"))
    this.part.visible = s.unfold < 0.999
    this.box.visible = s.unfold < 0.02 && !s.xray
    for (const p of this.panels) {
      const k = p.def.key
      p.hinge.position.copy(p.def.pivot)
      if (k === "top") p.hinge.position.x += s.topShift
      p.hinge.quaternion.setFromAxisAngle(p.def.hingeAxis, p.def.hingeAngle * s.unfold)
      // In the last step the names are hidden: the one pointed out (or clicked) shows, all once found.
      const pointed = s.clicked === k || (k === "top" && s.reveal)
      p.name.visible = s.flat > 0 && (s.step !== 5 || s.foundTop || pointed)
      p.fill.material = s.step !== 5 || pointed ? kit.planeHover : kit.plane
    }
    this.renderGuides()
    this.renderNotes()
    this.v.invalidate()
  }

  /**
   * 长对正、高平齐、宽相等: thin construction lines across the unfolded views, drawn in one rule at a time
   * (step 3, 0-based); the last step draws only 长对正, between the front and top views.
   */
  private renderGuides() {
    const s = this.state
    this.clear(this.guides)
    const rules = s.step === 3 ? s.rules : s.step === 5 ? Math.min(1, s.rules) : 0
    if (!rules || s.unfold < 1) return
    const kit = this.v.kit
    const first = s.angle === "first"
    const yf = (first ? BY : -BY) - 0.4
    const P = (x: number, z: number) => v3(x, yf, z)
    const sgn = first ? -1 : 1
    const cz = first ? Z0 : Z1
    // Guides run only through the gaps between views, so they never cross a drawing.
    const frontEdge = first ? 0 : L.top
    const topNear = cz + sgn * (first ? BY - L.y1 : L.y0 + BY)
    const sideNear = BX + (first ? BY - L.y1 : L.y0 + BY)
    // Length: front ↔ top share x.
    for (const x of [L.x0, L.upX, s.holeX, L.x1]) this.guides.add(line([P(x, frontEdge), P(x, topNear)], kit.sketchThin))
    this.guides.add(tag(t("长对正", "Lengths aligned"), P(L.x1 + 8, (frontEdge + topNear) / 2)))
    if (rules < 2) return
    // Height: front ↔ side share z.
    for (const z of [0, L.base, L.top]) this.guides.add(line([P(z === L.top ? L.upX : L.x1, z), P(sideNear, z)], kit.sketchThin))
    this.guides.add(tag(t("高平齐", "Heights level"), P(BX, (L.base + L.top) / 2)))
    if (rules < 3) return
    // Width: top ↔ side through the 45° mitre line (from wherever the top view now sits).
    this.guides.add(line([P(BX, cz), P(BX + 64, cz + sgn * 64)], kit.path))
    for (const y of [L.y0, L.y1]) {
      const d = first ? BY - y : y + BY
      const zTop = cz + sgn * d
      const xSide = BX + d
      this.guides.add(line([P(L.x1 + s.topShift, zTop), P(xSide, zTop), P(xSide, frontEdge)], kit.sketchThin))
    }
    this.guides.add(tag(t("宽相等", "Widths equal"), P(BX + BY, cz + sgn * 24)))
  }

  /** Failures drawn where they happen. */
  private renderNotes() {
    const s = this.state
    this.clear(this.notes)
    const first = s.angle === "first"
    const yf = (first ? BY : -BY) - 1
    const fail = (text: string, at: THREE.Vector3, left = false) => {
      const l = label(text, at)
      l.element.className = FAIL
      if (left) l.center.set(0, 0.5)
      this.notes.add(l)
    }
    // Leaving out the dashed lines: in the front view, in the empty corner above the base.
    if (s.flat > 0 && !s.hidden) fail(t("不画虚线：主视图看不出孔", "No dashed lines: the front view loses the hole"), v3(8, yf, 30))
    // Under the top view, in its panel's margin (it moves with the view).
    if (s.unfold >= 1 && misaligned(s)) fail(t("俯视图错开：长对正被破坏", "Top view out of line: lengths not aligned"), v3(s.topShift, yf, Z0 - 2 * BY + 7))
    if (s.unfold >= 1 && s.symbolShown && misread(s)) {
      // From the left edge of the corner the unfolded views leave empty, out over it.
      fail(
        s.symbol === "none" ? t("没画符号：会被当成第一角来读", "No symbol: it will be read as first angle") : t("符号和摆放对不上：会被读错", "Symbol and layout disagree: it gets misread"),
        v3(BX + 4, yf, first ? Z0 - BY : Z1 + BY),
        true,
      )
    }
  }
}

// ------------------------------------------------------------------ projection helpers

/** Sharp edges of every face, in world space, without duplicates. */
function sharpEdges(meshes: THREE.Mesh[]): Seg[] {
  const out: Seg[] = []
  const seen = new Set<string>()
  const key = (p: THREE.Vector3) => `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`
  for (const m of meshes) {
    const e = m.children.find((c) => c.userData.kind === "edge") as THREE.LineSegments | undefined
    if (!e) continue
    const pos = e.geometry.getAttribute("position")
    for (let i = 0; i < pos.count; i += 2) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(e.matrixWorld)
      const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1).applyMatrix4(e.matrixWorld)
      const ka = key(a)
      const kb = key(b)
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`
      if (seen.has(k)) continue
      seen.add(k)
      out.push([a, b])
    }
  }
  return out
}

/** Silhouette lines of a cylinder seen side-on (a hole's walls in a drawing). */
function limbs(c: Cylinder, dir: THREE.Vector3): Seg[] {
  if (Math.abs(c.axis.dot(dir)) > 0.01) return []
  const side = c.axis.clone().cross(dir).normalize().multiplyScalar(c.r)
  const half = c.axis.clone().multiplyScalar(c.length / 2)
  return [1, -1].map((k) => {
    const p = c.center.clone().addScaledVector(side, k)
    return [p.clone().sub(half), p.clone().add(half)] as Seg
  })
}

const rc = new THREE.Raycaster()

/**
 * Split each edge into short pieces and cast a ray from each piece towards
 * the observer: anything in the way makes that piece a hidden line.
 */
function classify(segs: Seg[], proxies: THREE.Mesh[], dir: THREE.Vector3): Drawing {
  const vis: Seg[] = []
  const hid: Seg[] = []
  const back = dir.clone().negate()
  rc.near = 0.02
  rc.far = 1000
  const o = new THREE.Vector3()
  for (const [a, b] of segs) {
    const n = Math.max(1, Math.ceil(a.distanceTo(b) / 1.5))
    let start = a.clone()
    let prev = a.clone()
    let hiddenRun: boolean | null = null
    for (let i = 1; i <= n; i++) {
      const p = a.clone().lerp(b, i / n)
      o.copy(prev).add(p).multiplyScalar(0.5).addScaledVector(back, 0.05)
      rc.set(o, back)
      const hidden = rc.intersectObjects(proxies, false).length > 0
      if (hiddenRun === null) hiddenRun = hidden
      else if (hidden !== hiddenRun) {
        ;(hiddenRun ? hid : vis).push([start, prev.clone()])
        start = prev.clone()
        hiddenRun = hidden
      }
      prev = p
    }
    ;(hiddenRun ? hid : vis).push([start, b.clone()])
  }
  return { vis, hid }
}

function quad(c: THREE.Vector3[]) {
  const g = new THREE.BufferGeometry().setFromPoints([c[0], c[1], c[2], c[0], c[2], c[3]])
  g.computeVertexNormals()
  return g
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
