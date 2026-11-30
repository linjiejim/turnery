import * as THREE from "three"
import { face, faces, label, line, tag } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import type { OpId } from "@/content/ops"
import { t } from "@/lib/i18n"
import { buildPart, chainAt, HOLE, L, W, type ChamferEnd, type FeatureId } from "./feature-tree.model"
import { LessonScene } from "./scene"

/**
 * 1.3.1–1.3.3 「特征树、父子关系与拓扑命名」: a block → hole → fillet →
 * chamfer part. The learner selects features to see their faces, rolls the
 * tree back, suppresses the fillet (the chamfer loses its edge and fails),
 * changes the extrude depth so edges are renumbered (the chamfer silently
 * jumps to the wrong edge), and fixes it with a reference that survives.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from the healthy tree, so the lesson can jump back as well as on; the demo methods (`point`, `replay`,
 * `rollDemo`, `suppressDemo`, `depthTo`, `refTo`, `light`) act a step out without counting as the learner's
 * own tries, tweens stop writing once another step has been entered (`gen`), and the learner's own
 * setters cancel the demo of the same quantity.
 */
export type RefMode = "index" | "intent"

/** A row of the feature tree overlay: the datum plane, the sketch, and the four solid features. */
export type RowKey = "plane" | "sketch1" | FeatureId

export type FtState = {
  step: number
  /** Feature picked in the tree or in the viewport (step 1), or pointed at by the demo. */
  selected: FeatureId | null
  /** Rows of the tree the narration is talking about (steps 3–5). */
  lit: RowKey[]
  /** Rollback bar: number of solid features still computed (1 = 拉伸1 … 4 = 倒角1). */
  upTo: number
  filletSuppressed: boolean
  depth: number
  refMode: RefMode
  // What the learner did themselves (kept across steps).
  seen: FeatureId[]
  triedRollback: boolean
  triedSuppress: boolean
  triedDepth: boolean
  triedIndex: boolean
}

export type FeatureInfo = { id: FeatureId; name: string; op: OpId }

export const FEATURES: FeatureInfo[] = [
  { id: "extrude1", name: t("拉伸1", "Extrude1"), op: "extrude" },
  { id: "hole1", name: t("孔1", "Hole1"), op: "hole" },
  { id: "fillet1", name: t("圆角1", "Fillet1"), op: "fillet" },
  { id: "chamfer1", name: t("倒角1", "Chamfer1"), op: "chamfer" },
]

export const DEFAULT_DEPTH = 30
/** Where step 4's demo thins the extrude: the blind hole breaks through and the edges are renumbered. */
export const THIN_DEPTH = 16
/** Step 5's demo turns the depth up to here and back, to show the intent reference holds. */
export const THICK_DEPTH = 36
/** What the chamfer's edge is called while it is remembered by number. */
export const EDGE7 = t("7 号边", "Edge7")

/** What the model computes from a state: shared by the scene and the tree overlay. */
export function derive(s: FtState) {
  const fillet = s.upTo >= 3 && !s.filletSuppressed
  const through = s.depth <= HOLE.depth
  const wantsChamfer = s.upTo >= 4
  const chamferError = wantsChamfer && !fillet
  const chamferEnd: ChamferEnd | null = !wantsChamfer || !fillet ? null : s.refMode === "index" && through ? "left" : "right"
  return { fillet, through, chamferError, chamferEnd, wrongEdge: chamferEnd === "left" }
}

/** Key views: from the front right and above (steps 1–3), and from the front, looking down on both ends (steps 4–5). */
const DIR_OVERVIEW = new THREE.Vector3(150, -175, 123).normalize()
const DIR_ENDS = new THREE.Vector3(8, -215, 211).normalize()
/** What the framing keeps in view: the part (80 × 50 × 30) and its notes. */
const PART = new THREE.Sphere(new THREE.Vector3(0, 0, 15), 52)
/** The tree overlay's width with its margin (`w-64` / `max-lg:w-40` in feature-tree.tsx), and the subtitles and play bar at the bottom. */
const TREE_W = { wide: 276, narrow: 180 }
const BAR_H = { wide: 130, narrow: 96 }
/** A narrow view has the view cube right above the free column: start below it. */
const CUBE_H = { wide: 8, narrow: 84 }

const TAGS = ["depth", "replay"]

const initial = (): FtState => ({
  step: 0,
  selected: null,
  lit: [],
  upTo: 4,
  filletSuppressed: false,
  depth: DEFAULT_DEPTH,
  refMode: "index",
  seen: [],
  triedRollback: false,
  triedSuppress: false,
  triedDepth: false,
  triedIndex: false,
})

export class FeatureTreeScene extends LessonScene<FtState> {
  private body = new THREE.Group()
  private notes = new THREE.Group()
  private down: { x: number; y: number } | null = null
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0
  /** Step 1's replay is running: the feature just computed lights up. */
  private replaying = false

  constructor(v: Viewer, emit: (s: FtState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.root.add(this.body, this.notes)

    // Click a face (without dragging the view) to select the feature that made it.
    const el = v.renderer.domElement
    const onDown = (e: PointerEvent) => (this.down = { x: e.clientX, y: e.clientY })
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4 || this.state.step !== 0) return
      const hit = this.v.pick(e, faces(this.body), false)
      const id = hit?.object.userData.feature as FeatureId | undefined
      this.select(id ?? null)
    }
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    this.own(() => {
      el.removeEventListener("pointerdown", onDown)
      el.removeEventListener("pointerup", onUp)
    })
  }

  enter(step: number) {
    // The step's starting point, rebuilt from the healthy tree (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    this.replaying = false
    const s = this.state
    const next: FtState = {
      ...initial(),
      step,
      seen: s.seen,
      triedRollback: s.triedRollback,
      triedSuppress: s.triedSuppress,
      triedDepth: s.triedDepth,
      triedIndex: s.triedIndex,
    }
    // Step 5 starts where step 4 left the part: thinned, the hole through, the chamfer on the wrong edge.
    if (step === 4) next.depth = THIN_DEPTH
    this.set(next)
    this.frame(step === 3 || step === 4 ? DIR_ENDS : DIR_OVERVIEW)
  }

  /**
   * Look along `dir` with the part in the free part of the view: right of the tree overlay and above the
   * subtitles and the play bar, at whatever size the view has (the course sits beside the contents, a phone is narrow).
   */
  private frame(dir: THREE.Vector3, ms = 800) {
    const el = this.v.renderer.domElement
    const w = el.clientWidth || 800
    const h = el.clientHeight || 600
    const narrow = window.innerWidth < 1024
    const left = narrow ? TREE_W.narrow : TREE_W.wide
    const bottom = narrow ? BAR_H.narrow : BAR_H.wide
    const free = { x0: left, x1: w - 8, y0: narrow ? CUBE_H.narrow : CUBE_H.wide, y1: h - bottom }
    // The free area's half size and centre, in normalized device coordinates.
    const uw = Math.max(0.2, (free.x1 - free.x0) / w)
    const uh = Math.max(0.2, (free.y1 - free.y0) / h)
    const cx = ((free.x0 + free.x1) / 2 / w) * 2 - 1
    const cy = 1 - ((free.y0 + free.y1) / 2 / h) * 2
    const cam = this.v.camera
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
    const tanH = tanV * (w / h)
    const d = Math.max(PART.radius / (tanH * uw), PART.radius / (tanV * uh)) * 1.15
    // Shift the target so the part's centre lands in the middle of the free area.
    const forward = dir.clone().negate()
    const right = new THREE.Vector3().crossVectors(forward, cam.up).normalize()
    const up = new THREE.Vector3().crossVectors(right, forward)
    const target = PART.center.clone().addScaledVector(right, -cx * d * tanH).addScaledVector(up, -cy * d * tanV)
    this.v.flyTo(target.clone().addScaledVector(dir, d), target, ms)
  }

  // ------------------------------------------------------------ played (show)

  /** Point at a feature: its faces light up, as if picked in the tree (not counted as the learner's). */
  point(id: FeatureId | null) {
    this.set({ selected: id })
  }

  /** Step 1: the tree is rerun from the top, one feature after another, each lit as it is computed. */
  replay(ms = 1800) {
    const g = this.gen
    this.replaying = true
    this.set({ selected: null, upTo: 1 })
    this.v.tweens
      .run(
        ms,
        (k) => {
          if (g !== this.gen) return
          const n = Math.min(4, 1 + Math.floor(k * 4))
          if (n !== this.state.upTo) this.set({ upTo: n })
        },
        { tag: "replay", ease: (k) => k },
      )
      .then(() => {
        if (g !== this.gen) return
        this.replaying = false
        this.set({ upTo: 4 })
      })
  }

  /** Step 2: the rollback bar moves (not counted as the learner's). */
  rollDemo(upTo: number) {
    this.set({ upTo: clamp(Math.round(upTo), 1, 4) })
  }

  /** Step 3: Fillet1 is suppressed (not counted as the learner's). */
  suppressDemo() {
    this.set({ filletSuppressed: true })
  }

  /** Steps 4–5: the extrude's depth goes from where it is to `d`. */
  depthTo(d: number, ms = 1400) {
    const g = this.gen
    const from = this.state.depth
    this.v.tweens.run(ms, (k) => g === this.gen && this.applyDepth(from + (d - from) * k), { tag: "depth" })
  }

  /** Step 5: Chamfer1's reference changes (not counted as the learner's). */
  refTo(refMode: RefMode) {
    this.set({ refMode })
  }

  /** Steps 3–5: light up the tree rows being talked about. */
  light(rows: RowKey[]) {
    this.set({ lit: rows })
  }

  // ------------------------------------------------------------ actions (the learner)

  select(id: FeatureId | null) {
    if (this.replaying) {
      this.v.tweens.cancel("replay")
      this.replaying = false
    }
    const seen = id && !this.state.seen.includes(id) ? [...this.state.seen, id] : this.state.seen
    this.set({ selected: id === this.state.selected ? null : id, seen, upTo: 4 })
  }

  rollTo(upTo: number) {
    const n = clamp(Math.round(upTo), 1, 4)
    this.set({ upTo: n, triedRollback: this.state.triedRollback || n === 1 })
  }

  suppressFillet(on: boolean) {
    this.set({ filletSuppressed: on, triedSuppress: this.state.triedSuppress || on })
  }

  /** The learner's depth: a demo still changing it stops. */
  setDepth(d: number) {
    this.v.tweens.cancel("depth")
    this.applyDepth(d)
    if (this.state.step === 3 && this.state.depth > HOLE.depth && !this.state.triedDepth) this.set({ triedDepth: true })
  }

  setRefMode(refMode: RefMode) {
    this.set({ refMode, triedIndex: this.state.triedIndex || (this.state.step === 4 && refMode === "index") })
  }

  private applyDepth(d: number) {
    const depth = clamp(Math.round(d), 12, 40)
    if (depth !== this.state.depth) this.set({ depth })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const d = derive(s)
    const H = s.depth

    this.clear(this.body)
    for (const f of buildPart({ depth: H, hole: s.upTo >= 2, fillet: d.fillet, chamfer: d.chamferEnd })) {
      const m = face(f.geo, kit, { feature: f.feature })
      m.userData.modifiedBy = f.modifiedBy
      this.body.add(m)
    }

    // Which feature's faces to light up: the selected one, the one just rerun, or the one at the rollback bar.
    const focus: FeatureId | null =
      s.step === 0 ? (s.selected ?? (this.replaying ? FEATURES[s.upTo - 1].id : null)) : s.step === 1 ? FEATURES[s.upTo - 1].id : null
    for (const m of faces(this.body)) {
      const id = m.userData.feature as FeatureId
      const mod = (m.userData.modifiedBy as FeatureId[]).includes(focus as FeatureId)
      let mat: THREE.Material = kit.model
      if (focus) mat = id === focus ? kit.highlight : mod ? kit.modified : kit.model
      else if (id === "chamfer1" && s.step >= 3) mat = d.wrongEdge ? kit.modified : kit.highlight
      m.material = mat
    }

    this.clear(this.notes)
    const destructive = "border-destructive text-destructive font-sans"
    const quiet = "border-transparent bg-popover font-sans text-muted-foreground max-lg:hidden"
    const midOf = (pts: THREE.Vector3[]) => pts[Math.floor(pts.length / 2)].clone()
    // Over the right end, behind its top corner: clear of the view's right edge and of the end face.
    const overRight = new THREE.Vector3(L / 2 - 12, W / 2 + 6, H + 6)
    if (d.chamferError && s.step >= 2) {
      // The edge the chamfer was attached to no longer exists: show where it used to be.
      const lost = chainAt("right", H)
      this.notes.add(line(lost, kit.path))
      const text =
        s.refMode === "intent"
          ? words(t("倒角1：找不到圆角面，重建失败", "Chamfer1: can't find the fillet face, rebuild failed"), t("倒角1：找不到圆角面", "Chamfer1: no fillet face"))
          : words(t("倒角1：找不到 7 号边，重建失败", "Chamfer1: can't find Edge7, rebuild failed"), t("倒角1：找不到 7 号边", "Chamfer1: no Edge7"))
      // A narrow view ends just right of this end: the note leans left there.
      this.notes.add(label(text, midOf(lost).add(new THREE.Vector3(8, -10, 16)), `${destructive} max-lg:-translate-x-1/3`))
    }
    if (d.wrongEdge) {
      this.notes.add(line(chainAt("right", H), kit.path))
      this.notes.add(label(t("想要的边：现在是 9 号边", "The edge you meant: now Edge9"), overRight, quiet))
      const now = chainAt("left", H)
      this.notes.add(
        label(
          words(t("倒角1 跳到了这里：新的 7 号边，没报错", "Chamfer1 jumped here: the new Edge7, no error"), t("倒角1 跳到了这里", "Chamfer1 jumped here")),
          midOf(now).add(new THREE.Vector3(0, -8, -20)),
          // A narrow view has the tree just left of this end: the note hangs to the right of it.
          `${destructive} max-lg:translate-x-1/2`,
        ),
      )
    }
    if (s.step >= 3 && d.chamferEnd === "right" && s.refMode === "intent") {
      // The full name on a wide view, the short one on a narrow view.
      this.notes.add(tag(t("倒角1 · 右端面 ∩ 圆角面", "Chamfer1 · right end face ∩ fillet face"), overRight, "max-lg:hidden"))
      this.notes.add(tag(t("右端面 ∩ 圆角面", "End face ∩ fillet face"), overRight, "-translate-x-1/4 lg:hidden"))
    }
    if (s.step >= 3 && d.through && s.upTo >= 2) {
      this.notes.add(label(t("孔1 打穿了底面：多出一圈边", "Hole1 broke through the bottom: an extra loop of edges"), new THREE.Vector3(HOLE.x, -W / 2, 0), quiet))
    }
    this.v.invalidate()
  }
}

/** A note's words, shorter on a narrow screen (the view is small there, beside the tree). */
function words(full: string, short: string) {
  const el = document.createElement("div")
  const a = document.createElement("span")
  a.textContent = full
  a.className = "max-lg:hidden"
  const b = document.createElement("span")
  b.textContent = short
  b.className = "lg:hidden"
  el.append(a, b)
  return el
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
