import * as THREE from "three"
import { face, label, line, tag } from "@/three/build"
import { t as tr } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { deflection, deflectionAt, GEO, junctionDiameter, RIB_END, ribChecks, ribGap, ribSection, ribXs, ribYs, RULE, type Panel } from "./stiffness-ribs.beam"
import { LessonScene } from "./scene"

/**
 * 6.5.2 「刚度直觉：壁厚与筋」: an ABS panel on two supports with a load at mid-span. The bent
 * shape is drawn from the beam formula (exaggerated EXAG times); thickness, ribs (count, height,
 * thickness, draft, direction) rebuild it. The last three steps cut it at mid-span: the thick spot where
 * a rib meets the wall and the sink mark over it, the tip a drafted rib narrows to, and the steel the
 * mould keeps between two ribs.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, the demo moves (thickenTo, ribsTo, turn) are tweens that check `gen` so a step left
 * behind never writes into this one, and the learner's setters cancel the demo of the same value.
 * Turned past the rules of thumb (rib over 60 % or under 40 % of the wall, taller than 3 walls, closer
 * than 2 walls, drafted to a point) or laid across the span, the scene labels what goes wrong.
 */
export type RibState = Panel & {
  step: number
  section: boolean
  // What the learner did themselves (the optional 「试一试」), kept across steps.
  tChanged: boolean
  reached: boolean
  backAlong: boolean
  triedThin: boolean
  tipGone: boolean
}

/** Bent shape drawn this many times its computed size. */
export const EXAG = 3
const Z0 = 60
const SEG = 64
const WARN = "border-destructive text-destructive font-sans"

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
/** Looking at the cut face from the kept side's outside, a little from the front and above. */
const CUT_DIR = V(1, -0.23, 0.25)
/** Straight at the cut, a little from above: a rib's section shows as it is. */
const CLOSE_DIR = V(1, 0, 0.22)
/** The rib the close-ups (thickness, draft) look at: the outer one of three, clear of the load arrow. */
const FOCUS_Y = 36

const initial = (): RibState => ({
  step: 0,
  t: 2,
  n: 0,
  h: 6,
  r: 1.2,
  d: 0,
  across: false,
  section: false,
  tChanged: false,
  reached: false,
  backAlong: false,
  triedThin: false,
  tipGone: false,
})

/** Each step's starting point, on top of `initial()` (step 2 starts plain: its demo grows the ribs). */
const PRESETS: Partial<RibState>[] = [{}, {}, {}, { n: 3 }, { n: 3, h: 3 }, { n: 3, r: 2 }, { n: 3, r: 1 }, { n: 3, r: 1, d: 1 }]

type RibKey = "n" | "h" | "r" | "d"
/** Slider steps: a demo lands on values the sliders can show. */
const GRAIN: Record<RibKey | "t", number> = { n: 1, h: 0.5, r: 0.1, d: 0.1, t: 0.1 }
const snap = (k: RibKey | "t", x: number) => Number((Math.round(x / GRAIN[k]) * GRAIN[k]).toFixed(1))

/** The demo tweens; entering a step or the learner's own change of the same value cancels them. */
const TAGS = ["t", "n", "h", "r", "d"]

/** One decimal, without a trailing .0. */
const mm = (x: number) => String(Math.round(x * 10) / 10)

/** What breaks: laid across, or past a moulding rule of thumb. */
export type Fault = "across" | "pointed" | "tall" | "thick" | "thin" | "crowded"

/** The faults of the ribs as they stand, the step's own subject first (none before there are ribs). */
export function faults(s: RibState): Fault[] {
  if (s.step < 2 || s.n === 0 || s.h <= 0) return []
  if (s.across) return ["across"]
  const k = ribChecks(s)
  const rules = ["pointed", "tall", "thick", "thin", "crowded"] as const
  const all: Fault[] = rules.filter((f) => k[f])
  // The step's own subject first.
  const first: Fault[] = s.step === 5 ? ["thick", "thin"] : s.step === 6 ? ["pointed", "tall"] : s.step === 7 ? ["crowded"] : []
  return [...all.filter((f) => first.includes(f)), ...all.filter((f) => !first.includes(f))]
}

export function faultText(f: Fault, s: RibState) {
  switch (f) {
    case "across":
      return tr("横着放：沿跨度是断开的，不加刚度，只加重量", "Laid across: broken up along the span, no stiffer, only heavier")
    case "pointed":
      return tr(
        `拔模后两侧在 ${mm(ribSection(s).he)} mm 处合拢，筋长不到 ${mm(s.h)} mm`,
        `With the draft, the faces meet at ${mm(ribSection(s).he)} mm: the rib can't reach ${mm(s.h)} mm`,
      )
    case "tall":
      return tr(`筋高超过壁厚的 ${RULE.height} 倍：难充满、难排气，易粘模`, `Taller than ${RULE.height} walls: hard to fill and vent, apt to stick`)
    case "thick":
      return tr(`筋厚超过壁厚的 ${RULE.ribMax * 100}%：正面会出缩痕`, `Over ${RULE.ribMax * 100}% of the wall: a sink mark shows on the front`)
    case "thin":
      return tr(`筋厚不到壁厚的 ${RULE.ribMin * 100}%：难充满，也太软`, `Under ${RULE.ribMin * 100}% of the wall: hard to fill, and too flexible`)
    case "crowded":
      return tr(
        `筋间空隙 ${mm(ribGap(s))} mm，不到壁厚的 ${RULE.spacing} 倍：模具里的钢片太薄`,
        `Only ${mm(ribGap(s))} mm between ribs, under ${RULE.spacing} walls: the steel between them in the mold is too thin`,
      )
  }
}

export class StiffnessScene extends LessonScene<RibState> {
  private rig = new THREE.Group()
  private body = new THREE.Group()
  private marks = new THREE.Group()
  private plateMat: THREE.MeshStandardMaterial
  private ribMat: THREE.MeshStandardMaterial
  private badMat: THREE.MeshStandardMaterial
  private sinkMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  private steelMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide })
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: RibState) => void) {
    super(v, emit, initial())
    v.showGrid(false)
    this.plateMat = cutMaterial(v.kit.clipping)
    this.ribMat = cutMaterial(v.kit.clipping)
    this.badMat = cutMaterial(v.kit.clipping)
    this.root.add(this.rig, this.body, this.marks)
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of TAGS) this.v.tweens.cancel(tag)
    const s = this.state
    this.set({
      ...initial(),
      ...PRESETS[step],
      step,
      section: step >= 5,
      tChanged: s.tChanged,
      reached: s.reached,
      backAlong: s.backAlong,
      triedThin: s.triedThin,
      tipGone: s.tipGone,
    })
    const v = this.v
    const all = new THREE.Box3(V(-GEO.len / 2, -GEO.b / 2, 0), V(GEO.len / 2, GEO.b / 2, Z0 + 20))
    if (step <= 1) v.fit(all, { dir: V(0.3, -1, 0.3), padding: 1.02 })
    else if (step <= 4) v.fit(all, { dir: V(0.55, -1, -0.12), padding: 1.0 })
    // The cut at mid-span, from the +X side: the whole width for the mould's steel, close on one rib for its
    // root circle and drafted tip (with room above, where the readouts float on a phone).
    else if (step === 5) v.fit(new THREE.Box3(V(-2, FOCUS_Y - 10, Z0 - 22), V(0, FOCUS_Y + 10, Z0 + 10)), { dir: CLOSE_DIR, padding: 1.0 })
    else if (step === 6) v.fit(new THREE.Box3(V(-2, FOCUS_Y - 10, Z0 - 30), V(0, FOCUS_Y + 10, Z0 + 10)), { dir: CLOSE_DIR, padding: 1.0 })
    else v.fit(new THREE.Box3(V(-2, -42, Z0 - 30), V(0, 42, Z0 + 4)), { dir: CUT_DIR, padding: 1.0 })
  }

  // ------------------------------------------------------------ played (the step's demo)

  /** Thicken (or thin) the plate to `t`, slowly enough to watch the sag go. */
  thickenTo(t: number, ms = 1300) {
    const g = this.gen
    const from = this.state.t
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ t: snap("t", from + (t - from) * k) }), { tag: "t" })
  }

  /** Move rib count, height, thickness or draft to the given values. */
  ribsTo(patch: Partial<Pick<RibState, RibKey>>, ms = 1100) {
    const g = this.gen
    for (const key of Object.keys(patch) as RibKey[]) {
      const to = patch[key]!
      const from = this.state[key]
      this.v.tweens.run(ms, (k) => g === this.gen && this.set({ [key]: snap(key, from + (to - from) * k) }), { tag: key })
    }
  }

  /** Put `n` ribs on the back and grow them from nothing to `h`. */
  grow(n: number, h: number) {
    this.v.tweens.cancel("h")
    this.set({ n, h: 0 })
    this.ribsTo({ h })
  }

  /** Lay the ribs across the span, or back along it. */
  turn(across: boolean) {
    this.set({ across })
  }

  // ------------------------------------------------------------ actions (the learner's)

  setT(t: number) {
    this.v.tweens.cancel("t")
    const s = this.state
    const reached = s.reached || (s.step === 1 && s.n === 0 && deflection({ ...s, t }) <= 1)
    this.set({ t, tChanged: true, reached })
  }

  setRib(patch: Partial<Pick<RibState, RibKey>>) {
    for (const key of Object.keys(patch)) this.v.tweens.cancel(key)
    const p = { ...this.state, ...patch }
    const k = ribChecks(p)
    this.set({ ...patch, triedThin: this.state.triedThin || k.thin, tipGone: this.state.tipGone || k.pointed })
  }

  setAcross(across: boolean) {
    const s = this.state
    this.set({ across, backAlong: s.backAlong || (s.across && !across) })
  }

  // ------------------------------------------------------------ build

  protected render() {
    const s = this.state
    const v = this.v
    const kit = v.kit
    const tk = v.tokens
    kit.setSection(s.section ? new THREE.Plane(V(-1, 0, 0), 0) : null)
    this.plateMat.color.copy(tk.model)
    ;(this.plateMat.userData.uCut as { value: THREE.Color }).value.copy(tk.cut)
    this.ribMat.color.copy(tk.model).lerp(tk.highlight, s.step >= 2 ? 0.35 : 0)
    ;(this.ribMat.userData.uCut as { value: THREE.Color }).value.copy(tk.cut).lerp(tk.highlight, 0.35)
    this.badMat.color.copy(tk.warn)
    ;(this.badMat.userData.uCut as { value: THREE.Color }).value.copy(tk.warn)
    this.sinkMat.color.copy(tk.bad)

    const w = (x: number) => EXAG * deflectionAt(s, x)
    const chk = ribChecks(s)
    const bad = faults(s)
    const sec = ribSection(s)
    const hasRibs = s.n > 0 && s.h > 0

    // ---- supports (fixed)
    this.clear(this.rig)
    // The close-ups of one rib's section don't need the supports in the way.
    this.rig.visible = s.step !== 5 && s.step !== 6
    for (const x of [-GEO.L / 2, GEO.L / 2]) {
      // A round rail along the width (the cylinder's own axis is Y), its top touching the panel.
      const rail = new THREE.CylinderGeometry(3, 3, GEO.b + 10, 24)
      rail.translate(x, 0, Z0 - s.t - 3)
      this.rig.add(face(rail, kit, { role: "modelDark", edges: false }))
      // Two slim posts at the rail's ends, outside the panel, so the view underneath stays clear.
      for (const y of [-(GEO.b / 2 + 3), GEO.b / 2 + 3]) {
        const post = new THREE.BoxGeometry(5, 5, Z0 - s.t - 3)
        post.translate(x, y, (Z0 - s.t - 3) / 2)
        this.rig.add(face(post, kit, { role: "modelDark", edges: 30 }))
      }
    }

    // ---- the panel, bent
    this.clear(this.body)
    const plate = new THREE.BoxGeometry(GEO.len, GEO.b, s.t, SEG, 1, 1)
    plate.translate(0, 0, Z0 - s.t / 2)
    bend(plate, w)
    const pm = face(plate, kit, { feature: "plate", edges: 30 })
    pm.material = this.plateMat
    this.body.add(pm)
    if (hasRibs) {
      const mat = bad.length ? this.badMat : this.ribMat
      for (const at of s.across ? ribXs(s.n) : ribYs(s.n)) {
        const g = ribGeometry(s, at, !s.across)
        bend(g, w)
        const m = face(g, kit, { feature: "rib", edges: 30 })
        m.material = mat
        this.body.add(m)
      }
    }

    // ---- load, reference line, readouts
    this.clear(this.marks)
    const top = Z0 - w(0)
    const root = top - s.t
    const bottom = root - (hasRibs ? sec.he : 0)
    const arrow = new THREE.Group()
    const shaft = new THREE.CylinderGeometry(1, 1, 22, 12)
    shaft.rotateX(Math.PI / 2)
    shaft.translate(0, 0, 18)
    const head = new THREE.ConeGeometry(3.2, 7, 20)
    head.rotateX(-Math.PI / 2)
    head.translate(0, 0, 3.5)
    arrow.add(face(shaft, kit, { role: "highlight", edges: false }), face(head, kit, { role: "highlight", edges: false }))
    arrow.position.set(0, 0, top + 0.3)
    this.marks.add(arrow)
    this.marks.add(label(tr(`${GEO.F} N`, `${GEO.F} N`), V(0, 0, top + 33), "font-sans"))
    if (!s.section) {
      const y = -GEO.b / 2 - 0.5
      this.marks.add(line([V(-GEO.len / 2, y, Z0), V(GEO.len / 2, y, Z0)], kit.construction))
      const d = deflection(s)
      this.marks.add(label(tr(`变形 ${fmt(d)} mm`, `Deflection ${fmt(d)} mm`), V(0, y, bottom - 6), d <= 1 ? "border-success text-success font-sans" : "font-sans"))
      bad.slice(0, 2).forEach((f, i) => this.marks.add(label(faultText(f, s), V(0, y, bottom - 15 - 9 * i), WARN)))
    }

    // ---- cut at mid-span (the last three steps): thick spots and sink marks, the drafted tip, the mould's steel
    if (s.section && hasRibs && !s.across) {
      const ys = ribYs(s.n)
      // The rib the close-ups look at (the nearest to FOCUS_Y).
      const near = ys.reduce((a, y) => (Math.abs(y - FOCUS_Y) < Math.abs(a - FOCUS_Y) ? y : a), ys[0])
      const thick = chk.thick
      if (s.step === 5) {
        const D = junctionDiameter(s.t, s.r)
        for (const y of ys) {
          const R = D / 2
          const ring: THREE.Vector3[] = []
          for (let i = 0; i <= 48; i++) {
            const a = (i / 48) * Math.PI * 2
            ring.push(V(0.08, y + Math.cos(a) * R, top - R + Math.sin(a) * R))
          }
          this.marks.add(line(ring, kit.sketch))
        }
        const ratio = D / s.t
        this.marks.add(
          label(
            tr(`最厚处 Ø${D.toFixed(2)}，比壁厚大 ${Math.round((ratio - 1) * 100)}%`, `Thickest spot Ø${D.toFixed(2)}, ${Math.round((ratio - 1) * 100)}% over the wall`),
            V(0, near, bottom - 2.5),
            thick ? "border-warning text-warning font-sans" : "font-sans",
          ),
        )
      }
      if (thick) {
        for (const y of ys) {
          // A sink mark runs along the face above the rib: drawn as a band on the top, for x ≤ 0 (the half that is kept).
          const band = new THREE.PlaneGeometry(GEO.L / 2 - RIB_END, s.r * 1.8, 24, 1)
          band.translate(-(GEO.L / 2 - RIB_END) / 2, y, Z0 + 0.04)
          bend(band, w)
          this.marks.add(new THREE.Mesh(band, this.sinkMat))
        }
        this.marks.add(label(tr("缩痕：筋太厚，正面被拉凹", "Sink mark: the rib is too thick and pulls the face in"), V(0, near - 7, top + 2), WARN))
      }
      if (s.step === 6) {
        const tipText = sec.tip > 0 ? tr(`筋顶 ${sec.tip.toFixed(2)} mm，根部 ${mm(s.r)} mm`, `Tip ${sec.tip.toFixed(2)} mm, root ${mm(s.r)} mm`) : tr("筋顶收成了尖", "The tip comes to a point")
        this.marks.add(tag(tipText, V(0, near, bottom - 2)))
      }
      if (s.step === 7 && ys.length > 1) {
        // The mould's steel between two ribs, in the cut: as wide as the gap, as deep as the ribs.
        this.steelMat.color.copy(chk.crowded ? tk.bad : tk.metal)
        const c = Math.max(0, sec.tip) / 2
        const pos: number[] = []
        for (let i = 0; i < ys.length - 1; i++) {
          const a0 = ys[i] + s.r / 2
          const a1 = ys[i + 1] - s.r / 2
          const b0 = ys[i] + c
          const b1 = ys[i + 1] - c
          const p = [V(0.2, a0, root), V(0.2, a1, root), V(0.2, b1, bottom), V(0.2, b0, bottom)]
          for (const q of [p[0], p[1], p[2], p[0], p[2], p[3]]) pos.push(q.x, q.y, q.z)
        }
        const g = new THREE.BufferGeometry()
        g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
        this.marks.add(new THREE.Mesh(g, this.steelMat))
        this.marks.add(tag(tr(`模具钢 ${mm(ribGap(s))} mm`, `Mold steel ${mm(ribGap(s))} mm`), V(0, (ys[0] + ys[1]) / 2, bottom - 4)))
      }
      bad
        .filter((f) => f !== "thick")
        .slice(0, 2)
        .forEach((f, i) => this.marks.add(label(faultText(f, s), V(0, s.step === 7 ? 0 : near, bottom - (s.step === 7 ? 12 : 6) - 4 * i), WARN)))
    }
    v.invalidate()
  }

  dispose() {
    const v = this.v
    v.kit.setSection(null)
    v.showGrid(true)
    super.dispose()
    this.plateMat.dispose()
    this.ribMat.dispose()
    this.badMat.dispose()
    this.sinkMat.dispose()
    this.steelMat.dispose()
  }
}

/** Two decimals under 10 mm, one above. */
export const fmt = (d: number) => (d >= 10 ? d.toFixed(1) : d.toFixed(2))

/**
 * One rib hanging under the plate, `along` the span (its thickness across y, centred on y = at) or
 * across it (thickness along x, centred on x = at); both faces drafted so the tip is narrower.
 */
function ribGeometry(s: RibState, at: number, along: boolean) {
  const sec = ribSection(s)
  const len = along ? GEO.L - 2 * RIB_END : GEO.b - 8
  const g = along ? new THREE.BoxGeometry(len, s.r, sec.he, SEG, 1, 1) : new THREE.BoxGeometry(s.r, len, sec.he, 1, 1, 1)
  const root = Z0 - s.t + 0.01
  g.translate(along ? 0 : at, along ? at : 0, root - sec.he / 2)
  // No face on top: it would lie inside the plate and show through the cut as a light strip.
  const idx = g.getIndex()!
  const keep: number[] = []
  for (const gr of g.groups) if (gr.materialIndex !== 4) for (let i = gr.start; i < gr.start + gr.count; i++) keep.push(idx.getX(i))
  g.setIndex(keep)
  g.clearGroups()
  const k = s.r > 0 ? Math.max(0, sec.tip) / s.r : 1
  const p = g.getAttribute("position")
  for (let i = 0; i < p.count; i++) {
    if (p.getZ(i) > root - sec.he / 2) continue
    if (along) p.setY(i, at + (p.getY(i) - at) * k)
    else p.setX(i, at + (p.getX(i) - at) * k)
  }
  return g
}

/** Move every vertex down by the bent shape at its x. */
function bend(g: THREE.BufferGeometry, w: (x: number) => number) {
  const p = g.getAttribute("position")
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - w(p.getX(i)))
  p.needsUpdate = true
  g.computeVertexNormals()
}

/** A part material that paints the inside of a cut solid flat (as the kit's do), in a colour of its own. */
function cutMaterial(clipping: THREE.Plane[]) {
  const uCut = { value: new THREE.Color() }
  const m = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, side: THREE.DoubleSide, clippingPlanes: clipping, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
  m.userData.uCut = uCut
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uCutColor = uCut
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uCutColor;")
      .replace("#include <opaque_fragment>", "#include <opaque_fragment>\nif (!gl_FrontFacing) gl_FragColor = vec4(uCutColor, 1.0);")
  }
  m.customProgramCacheKey = () => "stiffness-cut"
  return m
}
