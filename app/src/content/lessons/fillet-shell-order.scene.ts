import * as THREE from "three"
import type { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { label, line, paint, tag } from "@/three/build"
import { displayStep, loadGlb, loadManifest, stepsOf, variantKey, type FaceInfo, type PartManifest } from "@/three/baked"
import type { Viewer } from "@/three/viewer"
import { byLocale, isEn, t } from "@/lib/i18n"
import { LessonScene } from "./scene"

/**
 * 1.3.4 「圆角与抽壳的先后」: the same box built two ways, side by side,
 * from the baked build123d models box_fillet_first (A) and box_shell_first
 * (B). Geometry, face tags and failures are the real kernel's.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch (both feature trees, the section, the corner details, the default R4 / 2.5), so the lesson
 * can jump back as well as on; tweens stop writing once another step has been entered (`gen`). The cut
 * corners are magnified 4× beside the boxes (drawn from the lesson's own relations: A's inside fillet is
 * R − wall, B's inside corner is sharp), and the kernel's failures are drawn: A stays a solid block when
 * R = wall, B stays a sharp shell when its fillet cuts through the corner (and the detail shows the hole).
 */
export type OrderState = {
  step: number
  ready: boolean
  error: string | null
  r: number
  t: number
  /** Feature tree position shown for A and B (index into their features). */
  ua: number
  ub: number
  section: boolean
  failA: string | null
  failB: string | null
  /** The learner walked a tree themselves (the demo's walking doesn't count). */
  steppedA: boolean
  steppedB: boolean
  /** The learner picked a combination that fails. */
  triedFail: boolean
}

export const R_VALUES = [2, 4, 6, 8]
export const T_VALUES = [1.5, 2.5, 4]
const R0 = 4
const T0 = 2.5

const IDS = ["box_fillet_first", "box_shell_first"] as const
const GAP = 46
/** The box: 60 × 40 × 30, its back-left corner magnified (the one steps 1 and 2 point at). */
const HALF_L = 30
const HALF_W = 20
const HEIGHT = 30
/** The section: a horizontal cut at half height. */
const CUT = 15
/** Corner details: how much of the corner (mm along each wall) and how much bigger. */
const D = 11
const K = 4
const DETAIL_Y = HALF_W + 6 + D * K

const FAIL = "border-destructive text-destructive font-sans"
const WARN = "border-warning text-warning font-sans"
const GOOD = "border-success text-success font-sans"
const MUTED = "border-transparent bg-transparent font-sans text-muted-foreground"

/** English pages: the baked models' feature names and failure messages (the manifests have them in Chinese). */
const NAMES_EN: Record<string, string> = { 草图1: "Sketch1", 拉伸1: "Extrude1", 圆角1: "Fillet1", 抽壳1: "Shell1" }
const FAILURES_EN: Record<string, string> = {
  "box_fillet_first/shell1":
    "The outside fillet equals the wall thickness. The shell has to offset the R fillet inward into an inside fillet of radius “fillet − wall”, and when that radius is exactly zero the kernel can't compute it. Make the fillet clearly larger than the wall and the inside corner is a concentric fillet; make it clearly smaller and the inside corner is sharp.",
  "box_shell_first/fil1":
    "The outside fillet cut right through the wall at the corner. When the wall is very thin, the kernel refuses outright. When it only just cuts through, the kernel returns a solid that looks normal but whose inside and outside surfaces pass through each other, and only a self-intersection check finds it. Use a smaller fillet or a thicker wall, or switch to approach A: fillet first, then shell.",
}

/** 1.88 → "1.88", 1.50 → "1.5", 4 → "4". */
export const mm = (n: number) => String(Number(n.toFixed(2)))

/**
 * Wall thickness at a vertical corner, in the cut at half height. A (fillet first) with R > wall: the
 * inside fillet is concentric, so the wall is the same everywhere. Otherwise the inside corner is sharp
 * and the outside arc cuts into it: R − (R − wall) × √2 (≤ 0: cut through); with R < wall the arc is
 * outside the sharp corner and the wall there is thicker. A with R = wall fails (`null`).
 */
export function cornerWall(order: 0 | 1, r: number, t: number) {
  if (order === 0 && Math.abs(r - t) < 1e-6) return null
  if (order === 0 && r > t) return t
  return r > t ? r - (r - t) * Math.SQRT2 : r + (t - r) * Math.SQRT2
}

/** Where three edges meet at the bottom, B's thinnest place: R − (R − wall) × √3. */
export const bottomCornerWall = (r: number, t: number) => (r > t ? r - (r - t) * Math.sqrt(3) : r + (t - r) * Math.sqrt(3))

type StepView = { ua: number; ub: number; section: boolean; zoom: number }

/** Each step's starting point. */
const START: StepView[] = [
  // 0: both are the same solid block; the demo walks the two trees side by side.
  { ua: 1, ub: 1, section: false, zoom: 0 },
  // 1: A walks its tree, B waits as a block.
  { ua: 1, ub: 1, section: false, zoom: 0 },
  // 2: A is done, B walks its tree.
  { ua: 3, ub: 1, section: false, zoom: 0 },
  // 3: both done; the demo cuts them open and magnifies a corner.
  { ua: 3, ub: 3, section: false, zoom: 0 },
  // 4, 5: cut open, corners magnified; the demo changes the numbers.
  { ua: 3, ub: 3, section: true, zoom: 1 },
  { ua: 3, ub: 3, section: true, zoom: 1 },
]

export class FilletShellOrderScene extends LessonScene<OrderState> {
  private manifests: PartManifest[] = []
  private steps: THREE.Object3D[][] = [[], []]
  private groups = [new THREE.Group(), new THREE.Group()]
  /** The magnified corners (one per box) and the marks on the boxes' corners. */
  private details = [new THREE.Group(), new THREE.Group()]
  private marks = new THREE.Group()
  private detailLabels: CSS2DObject[] = []
  /** 0 → 1 while the corners grow out of the boxes into their details. */
  private zoom = 0
  /** Height of the section plane (it comes down from the top as the demo cuts). */
  private cutZ = CUT
  private cutMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  private badMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
  private token = 0
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: OrderState) => void) {
    super(v, emit, {
      step: 0,
      ready: false,
      error: null,
      r: R0,
      t: T0,
      ua: 1,
      ub: 1,
      section: false,
      failA: null,
      failB: null,
      steppedA: false,
      steppedB: false,
      triedFail: false,
    })
    v.setGrid(120, 10)
    this.groups[0].position.x = -GAP
    this.groups[1].position.x = GAP
    this.root.add(...this.groups, ...this.details, this.marks)
    this.own(() => {
      this.cutMat.dispose()
      this.badMat.dispose()
    })
    Promise.all(IDS.map((id) => loadManifest(id) as Promise<PartManifest>)).then(
      (ms) => {
        this.manifests = ms
        this.load()
      },
      (e) => this.set({ error: String(e) }),
    )
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of ["cut", "zoom"]) this.v.tweens.cancel(tg)
    const at = START[Math.min(step, START.length - 1)]
    const reload = this.state.r !== R0 || this.state.t !== T0
    this.zoom = at.zoom
    this.cutZ = CUT
    // What the learner did themselves (walked a tree, found a failure) stays done.
    this.set({ step, ua: at.ua, ub: at.ub, section: at.section, r: R0, t: T0 })
    this.applySection()
    if (reload) this.load()
    if (step === 0 || step === 3) this.overview()
    else if (step === 1 || step === 2) this.focus(step === 1 ? 0 : 1)
    else this.topView()
  }

  // ------------------------------------------------------------ views

  private overview() {
    const both = new THREE.Box3(new THREE.Vector3(-GAP - 32, -22, 0), new THREE.Vector3(GAP + 32, 22, HEIGHT))
    this.v.fit(both, { dir: new THREE.Vector3(0.35, -1, 0.8), padding: 1.1 })
  }

  /** One box, from above the front-right: the inside of the cavity shows. */
  private focus(which: 0 | 1) {
    const x = which === 0 ? -GAP : GAP
    const box = new THREE.Box3(new THREE.Vector3(x - 32, -22, 0), new THREE.Vector3(x + 32, 22, HEIGHT))
    this.v.fit(box, { dir: new THREE.Vector3(0.8, -1, 1.6), padding: 1.4 })
  }

  /** From the top: both cut boxes and the magnified corners above them (and room for the subtitles below). */
  topView() {
    const v = this.v
    if (v.camera.aspect < 1) {
      // A narrow view (a phone): its width decides; the drawing sits low enough to clear the view cube
      // and high enough to clear the play bar.
      const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(v.camera.fov) / 2) * v.camera.aspect)
      v.setView("top", { target: new THREE.Vector3(0, 32, CUT), distance: 92 / Math.tan(hfov / 2) })
      return
    }
    // Lower than the drawing: the subtitles and the play bar take the bottom of the view.
    const all = new THREE.Box3(new THREE.Vector3(-GAP - 34, -44, 0), new THREE.Vector3(GAP + 34, DETAIL_Y + 14, HEIGHT))
    this.v.fit(all, { view: "top", padding: 0.78 })
  }

  // ------------------------------------------------------------ played (show)

  /** A tween of this step only: once another step is entered it stops writing. */
  private tween(tg: string, ms: number, fn: (k: number) => void) {
    const g = this.gen
    return this.v.tweens.run(ms, (k) => g === this.gen && fn(k), { tag: tg })
  }

  /** Walk a feature tree as the demo (not counted as the learner's). */
  walk(which: 0 | 1, i: number) {
    const n = Math.max(1, Math.min(3, i))
    this.set(which === 0 ? { ua: n } : { ub: n })
  }

  /** Cut both boxes at half height: the plane comes down from the top. */
  cutOpen(ms = 900) {
    this.set({ section: true })
    this.cutZ = HEIGHT
    this.applySection()
    this.tween("cut", ms, (k) => {
      this.cutZ = HEIGHT + (CUT - HEIGHT) * k
      this.applySection()
    })
  }

  /** The corners grow out of the boxes into 4× details above them. */
  magnify(ms = 1100) {
    this.zoom = 0
    this.render()
    this.tween("zoom", ms, (k) => {
      this.zoom = k
      this.placeDetails()
    })
  }

  /** Numbers set by the demo (the learner's own picks are `setParams`). */
  demo(r: number, t: number) {
    this.set({ r, t })
    this.load()
  }

  // ------------------------------------------------------------ actions (called by the UI)

  /** Walk one of the two feature trees to a position. */
  stepTo(which: 0 | 1, i: number) {
    const n = Math.max(1, Math.min(3, i))
    this.set(which === 0 ? { ua: n, steppedA: true } : { ub: n, steppedB: true })
  }

  setParams(r: number, t: number) {
    this.set({ r, t })
    this.load(true)
  }

  failureText(which: 0 | 1) {
    const m = this.manifests[which]
    const f = which === 0 ? this.state.failA : this.state.failB
    if (!f || !m) return null
    const text = isEn ? (FAILURES_EN[`${m.id}/${f}`] ?? m.failures[f]) : m.failures[f]
    return text ?? t("内核没能完成这一步。", "The kernel couldn't complete this step.")
  }

  private applySection() {
    // A horizontal cut, seen from the top, shows the corners in plan.
    this.v.kit.setSection(this.state.section ? new THREE.Plane(new THREE.Vector3(0, 0, -1), this.cutZ) : null)
    // The grid would show through a solid cut at its floor (A when its shell fails), and the plan reads cleaner without it.
    this.v.showGrid(!this.state.section)
    this.v.invalidate()
  }

  private async load(mine = false) {
    if (this.manifests.length < 2) return
    const token = ++this.token
    const values = { r: this.state.r, t: this.state.t }
    try {
      const out = await Promise.all(
        this.manifests.map(async (m) => {
          const grid = m.params.filter((p) => p.values.length)
          const v = m.variants[variantKey(grid, { ...Object.fromEntries(m.params.map((p) => [p.id, p.default])), ...values })]
          if (!v?.file) return { steps: [] as THREE.Object3D[], fail: v?.failedAt ?? "missing" }
          const scene = await loadGlb(m.id, v.file)
          return { steps: stepsOf(scene), fail: v.ok ? null : (v.failedAt ?? null) }
        }),
      )
      if (token !== this.token) return
      this.steps = [out[0].steps, out[1].steps]
      const failed = !!out[0].fail || !!out[1].fail
      this.set({ ready: true, failA: out[0].fail, failB: out[1].fail, triedFail: this.state.triedFail || (mine && failed) })
    } catch (e) {
      this.set({ error: String(e) })
    }
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    this.cutMat.color.copy(this.v.tokens.cut)
    this.badMat.color.copy(this.v.tokens.bad)
    // The order is spelled out where there's room (a phone shows only the letter, the feature, and the red label).
    const orders = byLocale([" 先圆角，再抽壳", " 先抽壳，再圆角"], [": fillet, then shell", ": shell, then fillet"])
    for (const which of [0, 1] as const) {
      const g = this.groups[which]
      this.clear(g)
      const steps = this.steps[which]
      if (!steps.length) continue
      const want = which === 0 ? s.ua : s.ub
      const idx = Math.min(want, steps.length - 1)
      const shown = displayStep(steps[idx], kit)
      // What each feature made or changed, on the tree being walked (both in step 0); plain once the two are compared.
      const lit = s.step === 0 || s.step === which + 1
      paint(shown, kit, (d) => {
        const f = d as unknown as FaceInfo
        if (!lit) return "rest"
        return f.status === "new" ? "highlight" : f.status === "modified" ? "modified" : "rest"
      })
      g.add(shown)
      const fail = which === 0 ? s.failA : s.failB
      const failed = !!fail && idx < want
      const m = this.manifests[which]
      const baked = m?.features[idx]?.name ?? ""
      const name = isEn ? (NAMES_EN[baked] ?? baked) : baked
      const caption = tag("", new THREE.Vector3(0, -HALF_W - 6, HEIGHT + 1))
      caption.element.replaceChildren(
        ...words(
          [which === 0 ? "A" : "B"],
          [orders[which], true],
          [failed ? t(` · 停在${name}`, ` · stopped at ${name}`) : ` · ${name}`],
          [failed ? t("（下一步失败）", " (the next step fails)") : "", true],
        ),
      )
      g.add(caption)
      if (failed) {
        const why =
          which === 0 ? t("抽壳失败：内圆角半径为 0", "Shell failed: inside radius 0") : t("圆角失败：转角被吃穿", "Fillet failed: corner cut through")
        g.add(label(why, new THREE.Vector3(0, 0, HEIGHT + 6), FAIL))
      }
      // Steps 1 and 2: what the inside corner became (the back-left one faces the camera).
      const inner = new THREE.Vector3(-HALF_L + s.t, HALF_W - s.t, HEIGHT)
      if (s.step === 1 && which === 0 && idx === 3 && !failed) {
        const text = s.r > s.t ? words([t(`内圆角 R${mm(s.r - s.t)}`, `Inside fillet R${mm(s.r - s.t)}`)], [` = ${mm(s.r)} − ${mm(s.t)}`, true]) : words([t("内角是尖的", "Sharp inside corner")])
        g.add(pin(text, inner, s.r > s.t ? GOOD : WARN))
      }
      if (s.step === 2 && which === 1 && idx >= 2 && !failed) g.add(pin(words([t("内角是尖的", "Sharp inside corner")]), inner, WARN))
    }
    this.renderDetails()
    this.v.invalidate()
  }

  /** The cut corners, 4× (built in corner coordinates: the outside corner at 0, the box toward −u and −v). */
  private renderDetails() {
    const s = this.state
    const kit = this.v.kit
    this.clear(this.marks)
    for (const g of this.details) this.clear(g)
    this.detailLabels = []
    if (!s.section || s.step < 3) return
    const titles = byLocale(["A 的转角 · 放大 4 倍", "B 的转角 · 放大 4 倍"], ["A's corner · 4× detail", "B's corner · 4× detail"])
    for (const which of [0, 1] as const) {
      const g = this.details[which]
      const { r, t: wall } = s
      const sharp = which === 1 || r <= wall
      const c = new THREE.Vector2(-r, -r)
      // Arcs run from angle 0 (on the right wall) to 90 (on the back wall) and carry their own ends.
      const outer = [v2(0, -D), ...arc(c, r, 0, 90), v2(-D, 0)]
      const inner = sharp ? [v2(-wall, -D), v2(-wall, -wall), v2(-D, -wall)] : [v2(-wall, -D), ...arc(c, r - wall, 0, 90), v2(-D, -wall)]
      // B's inside corner sticks out through the outside arc: the wall there is gone.
      const through = sharp && Math.SQRT2 * (r - wall) > r
      if (!through) g.add(fill([...outer, ...[...inner].reverse()], this.cutMat))
      else {
        const a1 = THREE.MathUtils.radToDeg(Math.acos((r - wall) / r))
        // The two walls end where the inside faces come out through the arc (angle a1 on the arc); between them, the hole.
        const right = [v2(0, -D), ...arc(c, r, 0, a1), v2(-wall, -D)]
        g.add(fill(right, this.cutMat), fill(right.map((p) => v2(p.y, p.x)), this.cutMat))
        g.add(fill([v2(-wall, -wall), ...arc(c, r, 90 - a1, a1)], this.badMat))
      }
      g.add(line(outer.map(v3), kit.dimension), line(inner.map(v3), kit.dimension))

      // The thinnest wall (on the diagonal, just outside the arc), and what the inside corner is.
      const w = cornerWall(which, r, wall)
      const diag = new THREE.Vector2(Math.SQRT1_2, Math.SQRT1_2)
      const valueAt = v3(c.clone().addScaledVector(diag, r + 2))
      const innerAt = v3(v2(-wall - 2.6, -wall - 2.6))
      // The title only where there's room: on a phone it would sit on the values.
      const tags: CSS2DObject[] = [label(titles[which], new THREE.Vector3(-D / 2, 1.4, 0), `${MUTED} max-sm:hidden`)]
      if (w === null) tags.push(label(t("内圆角 R0：抽壳失败", "Inside R0: the shell fails"), innerAt, FAIL))
      else if (!sharp) {
        tags.push(label(t(`壁厚 ${mm(wall)}`, `wall ${mm(wall)}`), valueAt, GOOD))
        tags.push(label(t(`内圆角 R${mm(r - wall)}`, `inside R${mm(r - wall)}`), innerAt, GOOD))
      } else if (w <= 0) tags.push(label(t("吃穿了", "cut through"), valueAt, FAIL))
      else {
        tags.push(label(t(`壁厚 ${mm(w)}`, `wall ${mm(w)}`), valueAt, w < wall - 0.01 ? WARN : ""))
        tags.push(label(t("内角尖", "sharp inside"), innerAt, WARN))
      }
      g.add(...tags)
      this.detailLabels.push(...tags)

      // Which corner it is: a dashed ring on the box.
      const corner = this.cornerAt(which)
      const ring = Array.from({ length: 49 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2
        return new THREE.Vector3(corner.x + 5 + 8.5 * Math.cos(a), corner.y - 5 + 8.5 * Math.sin(a), CUT + 0.4)
      })
      this.marks.add(line(ring, kit.construction))
    }
    this.placeDetails()
  }

  /** The back-left corner of a box, where its detail grows from. */
  private cornerAt(which: 0 | 1) {
    return new THREE.Vector2((which === 0 ? -GAP : GAP) - HALF_L, HALF_W)
  }

  private placeDetails() {
    const k = this.zoom
    for (const which of [0, 1] as const) {
      const g = this.details[which]
      const corner = this.cornerAt(which)
      g.visible = k > 0
      g.position.set(corner.x, corner.y + (DETAIL_Y - corner.y) * k, CUT + 0.6)
      const scale = 1 + (K - 1) * k
      // Mirrored in X: the detail is drawn for a corner whose box lies toward −u, and this box lies toward +x.
      g.scale.set(-scale, scale, 1)
    }
    // The words only once the detail is big enough to carry them.
    for (const l of this.detailLabels) l.visible = k > 0.9
    this.marks.visible = k > 0
    this.v.invalidate()
  }

  dispose() {
    this.v.kit.setSection(null)
    this.v.showGrid(true)
    super.dispose()
  }
}

const v2 = (x: number, y: number) => new THREE.Vector2(x, y)
const v3 = (p: THREE.Vector2) => new THREE.Vector3(p.x, p.y, 0)

/** Points of an arc around `c` from a0 to a1 degrees (either way round). */
function arc(c: THREE.Vector2, r: number, a0: number, a1: number, n = 24) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = THREE.MathUtils.degToRad(a0 + ((a1 - a0) * i) / n)
    return v2(c.x + r * Math.cos(a), c.y + r * Math.sin(a))
  })
}

function fill(pts: THREE.Vector2[], mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)), mat)
  m.raycast = () => {}
  return m
}

/** Words for a label, some of them only where there's room (hidden on a phone). */
function words(...parts: ([string] | [string, boolean])[]) {
  return parts.map(([text, wide]) => {
    const span = document.createElement("span")
    span.textContent = text
    if (wide) span.className = "max-sm:hidden"
    return span
  })
}

/** A note pinned to a point: it reads up and to the right of it, off the corner it names. */
function pin(content: HTMLElement[], at: THREE.Vector3, className: string) {
  const el = document.createElement("div")
  el.append(...content)
  const l = label(el, at, className)
  l.center.set(-0.08, 1.3)
  return l
}
