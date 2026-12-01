import * as THREE from "three"
import { label, line, tag } from "@/three/build"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import { CMF, SOFTBOXES, Studio, contactShadow, grainTexture, greyTexture, hash2, valueNoise } from "./materials-finishes.studio"

/**
 * 6.3.3 「咬花与拔模」: a moulded cover whose outer walls carry an etched texture. The cavity steel
 * carries the same texture as tiny pits and bumps; to let go of the part it has to move away from
 * every bump flank it touches, so the deeper the texture, the more draft. The draft check colours
 * each wall against Mold-Tech's rule of thumb (1° per 12.5–15 µm of depth, shrink-away walls;
 * 2–3 times that where the plastic shrinks onto steel). A magnified section shows the micro
 * undercuts with the texture simplified to a sine; opening the mould with too little draft drags
 * the steel over the grain and polishes shiny streaks into it.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): each step enters at its own starting point, rebuilt
 * from the initial cover, and the demo methods (`showTexture`, `pullSteel`, `draftTo`, `eject`…) act it
 * out without counting as what the learner tried. The learner's own numbers land at once: the section
 * is shown pulled, the mould shown opened. What goes wrong is drawn: a call-out when the draft is short
 * of the guideline, the grain the steel ploughs through in red, drag marks on the walls.
 */
export type Status = "good" | "warn" | "bad"

export type TexState = {
  step: number
  textured: boolean
  /** Texture depth, µm. */
  depth: number
  /** Draft of every side wall, degrees. */
  draft: number
  /** The texture sits on the inner (core) walls instead of the outer ones. */
  inside: boolean
  analysis: boolean
  /** First step: the call-out on the front wall says whether the draft is enough for the texture. */
  callout: boolean
  /** Mould opening, 0 … 1. */
  lift: number
  /** How scuffed the textured walls are, 0 … 1. */
  scuff: number
  /** Magnified section: how far the steel has moved, 0 … 1. */
  pull: number
  // What the learner did themselves (kept across steps; the played demos don't count):
  /** Switched the walls to the texture. */
  toggled: boolean
  /** Pulled the section with too little draft, and with enough. */
  sawRub: boolean
  cleanPull: boolean
  /** Opened the mould with too little draft, then with enough. */
  ejectedBad: boolean
  ejectedClean: boolean
}

/**
 * The draft a texture needs, degrees: Mold-Tech's guideline of 1° per 0.0005–0.0006″ (12.5–15 µm) of
 * depth on walls that shrink away from the steel, 2–3 times that where the part shrinks onto it.
 * Smooth walls: at least 0.5°, 1° or more preferred.
 */
export function needed(depth: number, shrinkOn = false) {
  if (depth <= 0) return { lo: 0.5, hi: 1 }
  return shrinkOn ? { lo: Math.max(0.5, (2 * depth) / 15), hi: Math.max(1, (3 * depth) / 12.5) } : { lo: Math.max(0.5, depth / 15), hi: Math.max(1, depth / 12.5) }
}

export function status(draft: number, depth: number, shrinkOn = false): Status {
  const n = needed(depth, shrinkOn)
  return draft + 1e-6 >= n.hi ? "good" : draft + 1e-6 >= n.lo ? "warn" : "bad"
}

/** The walls that carry the texture and how they're judged. */
export function verdict(s: Pick<TexState, "draft" | "depth" | "inside" | "textured">) {
  const depth = s.textured ? s.depth : 0
  const outer = status(s.draft, s.inside ? 0 : depth)
  const inner = status(s.draft, s.inside ? depth : 0, s.inside)
  const worst: Status = [outer, inner].includes("bad") ? "bad" : [outer, inner].includes("warn") ? "warn" : "good"
  return { outer, inner, worst }
}

/** Period of the sine the magnified section uses, mm: chosen so its flank slope gives the same draft as the rule above. */
const LAMBDA = 2.475
/** Release angle of the sine texture: the steepest flank, degrees. */
export function sineRelease(depth: number) {
  return THREE.MathUtils.radToDeg(Math.atan((Math.PI * depth) / 1000 / LAMBDA))
}

/** The magnified section: the draft is less than the steepest flank, so the steel ploughs over the bumps. */
export const ploughs = (s: Pick<TexState, "draft" | "depth">) => s.draft < sineRelease(s.depth) - 1e-6

/** How scuffed the textured walls come out of the mould: badly below the guideline, a little inside it. */
const scuffOf = (s: Pick<TexState, "draft" | "depth" | "inside" | "textured">) => {
  const w = verdict(s).worst
  return w === "bad" ? 1 : w === "warn" ? 0.45 : 0
}

const PART = { w: 72, d: 46, h: 26, t: 2.2 }
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
/** Where the magnified section is drawn, in the XZ plane. */
const MICRO = V(170, 0, 0)
/** The cover seen from above (the outer walls) and from below (the inner ones). */
const ABOVE = [V(165, -215, 150), V(0, 0, 11)] as const
const BELOW = [V(150, -170, -120), V(0, 0, 10)] as const
/** The demos' tweens: entering a step or the learner reaching in stops them. */
const DEMO = ["pull", "eject", "draft", "depth", "close"]

const initial = (): TexState => ({
  step: 0,
  textured: false,
  depth: 50,
  draft: 1,
  inside: false,
  analysis: false,
  callout: false,
  lift: 0,
  scuff: 0,
  pull: 0,
  toggled: false,
  sawRub: false,
  cleanPull: false,
  ejectedBad: false,
  ejectedClean: false,
})

/**
 * Each step's starting point, from the initial cover (smooth, 50 µm, 1°): the texture comes on as it is
 * named; the section starts at 1.5°, too little for 50 µm; the draft check too; the drag marks at 75 µm
 * and 2°; the core side at 4°, enough on the outside.
 */
const START: Partial<TexState>[] = [
  {},
  { textured: true, draft: 1.5 },
  { textured: true, draft: 1.5, analysis: true },
  { textured: true, depth: 75, draft: 2 },
  { textured: true, draft: 4, analysis: true },
]

/** Draft on the slider's quarter-degree steps, depth on its 5 µm steps (so the chips read clean numbers while a demo turns them). */
const quarter = (x: number) => Math.round(x * 4) / 4
const five = (x: number) => Math.round(x / 5) * 5

function quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, uv: [number, number][]) {
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap((p) => [p.x, p.y, p.z]), 3))
  const [ua, ub, uc, ud] = uv
  g.setAttribute("uv", new THREE.Float32BufferAttribute([...ua, ...ub, ...uc, ...ua, ...uc, ...ud], 2))
  g.computeVertexNormals()
  return g
}

/** Outer and inner side walls (front, right, back, left), the top, rim and ceiling of the open box. */
function boxFaces(draft: number) {
  const { w, d, h, t: th } = PART
  const k = Math.tan(THREE.MathUtils.degToRad(draft))
  const slant = 1 / Math.cos(THREE.MathUtils.degToRad(draft))
  const ceil = h - th
  const o = (z: number) => [w / 2 - z * k, d / 2 - z * k]
  const i = (z: number) => [w / 2 - th - z * k, d / 2 - th - z * k]
  // Corners counter-clockwise from (+x, −y) at height z, for a half-size function.
  const ring = (f: (z: number) => number[], z: number) => {
    const [x, y] = f(z)
    return [V(x, -y, z), V(x, y, z), V(-x, y, z), V(-x, -y, z)]
  }
  const outer: THREE.BufferGeometry[] = []
  const inner: THREE.BufferGeometry[] = []
  const ob = ring(o, 0)
  const ot = ring(o, h)
  const ib = ring(i, 0)
  const it = ring(i, ceil)
  // Walls in order front (−Y), right (+X), back (+Y), left (−X): from corner 3→0, 0→1, 1→2, 2→3.
  const pairs = [
    [3, 0],
    [0, 1],
    [1, 2],
    [2, 3],
  ]
  for (const [a, b] of pairs) {
    const lb = ob[a].distanceTo(ob[b])
    const lt = ot[a].distanceTo(ot[b])
    const off = (lb - lt) / 2
    outer.push(quad(ob[a], ob[b], ot[b], ot[a], [[0, 0], [lb, 0], [lb - off, h * slant], [off, h * slant]]))
    const lbi = ib[a].distanceTo(ib[b])
    const lti = it[a].distanceTo(it[b])
    const offi = (lbi - lti) / 2
    // Inner walls face inward: reverse the order.
    inner.push(quad(ib[b], ib[a], it[a], it[b], [[0, 0], [lbi, 0], [lbi - offi, ceil * slant], [offi, ceil * slant]]))
  }
  const top = quad(ot[0], ot[1], ot[2], ot[3], ot.map((p) => [p.x, p.y]) as [number, number][])
  const ceiling = quad(it[3], it[2], it[1], it[0], [[0, 0], [1, 0], [1, 1], [0, 1]])
  const rim: THREE.BufferGeometry[] = pairs.map(([a, b]) => quad(ob[b], ob[a], ib[a], ib[b], [[0, 0], [1, 0], [1, 1], [0, 1]]))
  return { outer, inner, top, ceiling, rim }
}

/** Vertical drag streaks, R channel, tiling: a few dozen across a tile, of different strength and length. */
function scuffMap() {
  const w = 256
  const h = 64
  const a = new Float32Array(w * h)
  for (let x = 0; x < w; x++) {
    const col = hash2(Math.floor(x / 3), 0, 41)
    if (col < 0.78) continue
    const strength = 0.45 + 0.55 * hash2(Math.floor(x / 3), 1, 47)
    for (let y = 0; y < h; y++) a[y * w + x] = Math.min(1, strength * THREE.MathUtils.smoothstep(valueNoise(x / w, y / h, 4, 43), 0.2, 0.55))
  }
  const tex = greyTexture(a, w, h)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  return tex
}

export class TextureDraftScene extends LessonScene<TexState> {
  private part = new THREE.Group()
  private mould = new THREE.Group()
  private micro = new THREE.Group()
  private studio: Studio
  private grain = grainTexture("leather", 6)
  private scuffTex = scuffMap()
  private skin = new THREE.MeshPhysicalMaterial({ roughness: 0.55 })
  /** The top: textured like the walls, but square to the pull, so nothing drags over it. */
  private top = new THREE.MeshPhysicalMaterial({ roughness: 0.55 })
  private smooth = new THREE.MeshStandardMaterial({ roughness: 0.4 })
  private flags: Record<Status, THREE.MeshStandardMaterial> = {
    good: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
    warn: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
    bad: new THREE.MeshStandardMaterial({ roughness: 0.6 }),
  }
  private flat = {
    part: new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }),
    steel: new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide, transparent: true, opacity: 0.85 }),
    rub: new THREE.MeshBasicMaterial({ toneMapped: false, side: THREE.DoubleSide }),
  }
  private uniforms = { uScuff: { value: 0 }, uScuffMap: { value: this.scuffTex }, uScuffTile: { value: new THREE.Vector2(40, 30) } }
  private shadow: ReturnType<typeof contactShadow>

  constructor(v: Viewer, emit: (s: TexState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    v.showGrid(false)
    this.studio = new Studio(v, SOFTBOXES, { intensity: 0.9, headlights: 0.9, room: [0.22, 0.2, 0.26] })
    this.shadow = contactShadow(PART.w, PART.d, 2, 5, v.tokens.bg, 0.45)
    this.root.add(this.part, this.mould, this.micro, this.shadow.mesh)
    this.skin.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vWallUv;")
        .replace("#include <uv_vertex>", "#include <uv_vertex>\nvWallUv = uv;")
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vWallUv;\nuniform sampler2D uScuffMap;\nuniform float uScuff;\nuniform vec2 uScuffTile;")
        .replace(
          "#include <color_fragment>",
          /* glsl */ `#include <color_fragment>
float scuff = uScuff * texture2D( uScuffMap, vWallUv / uScuffTile ).r;
diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.4 ), scuff * 0.5 );`,
        )
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix( roughness, 0.18, scuff );")
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize( mix( normal, nonPerturbedNormal, scuff ) );")
    }
    this.skin.customProgramCacheKey = () => "texture-scuff"
  }

  /** Bumped on every enter() and whenever the learner reaches in: a demo started before must not write any more. */
  private gen = 0

  enter(step: number) {
    // The step's starting point, rebuilt from the initial cover (the lesson is played: it can jump back as well as on).
    this.stop()
    const s = this.state
    this.state = {
      ...initial(),
      ...START[step],
      step,
      // What the learner did themselves stays done.
      toggled: s.toggled,
      sawRub: s.sawRub,
      cleanPull: s.cleanPull,
      ejectedBad: s.ejectedBad,
      ejectedClean: s.ejectedClean,
    }
    this.set({})
    // The section from the front; a narrow view backs off so its labels clear the chips.
    if (step === 1) this.v.setView("front", { target: MICRO.clone().add(V(0, 0, 30)), distance: window.matchMedia("(min-width: 1024px)").matches ? 175 : 230 })
    else this.look(false)
  }

  private look(below: boolean, ms = 900) {
    const [pos, target] = below ? BELOW : ABOVE
    this.v.flyTo(pos.clone(), target.clone(), ms)
  }

  /** Stop every demo where it is. */
  private stop() {
    this.gen++
    for (const tag of DEMO) this.v.tweens.cancel(tag)
  }

  /** A demo tween that stops writing once the step changes or the learner takes over; resolves true if it ran to the end. */
  private run(ms: number, tag: string, fn: (k: number) => void) {
    const g = this.gen
    let end = false
    return this.v.tweens
      .run(ms, (k) => {
        if (g !== this.gen) return
        fn(k)
        if (k >= 1) end = true
      }, { tag })
      .then(() => end && g === this.gen)
  }

  // ------------------------------------------------------------ played (not counted as the learner's)

  /** Played: the outer walls get their texture. */
  showTexture() {
    this.set({ textured: true })
  }

  /** Played: the call-out says whether the draft is enough for it. */
  showCallout() {
    this.set({ callout: true })
  }

  /** Played: the draft turns from where it is to `deg`. */
  async draftTo(deg: number, ms = 900) {
    const from = this.state.draft
    const ok = await this.run(ms, "draft", (k) => this.set({ draft: quarter(from + (deg - from) * k) }))
    if (ok) this.set({ draft: deg })
    return ok
  }

  /** Played: the texture deepens from where it is to `depth` µm. */
  async depthTo(depth: number, ms = 900) {
    const from = this.state.depth
    const ok = await this.run(ms, "depth", (k) => this.set({ depth: five(from + (depth - from) * k) }))
    if (ok) this.set({ depth })
    return ok
  }

  /** Played, magnified section: pull the steel off along the mould's opening direction. */
  async pullSteel(ms = 1400) {
    this.set({ pull: 0 })
    const ok = await this.run(ms, "pull", (k) => {
      this.state.pull = k
      this.render()
    })
    if (ok) this.set({ pull: 1 })
    return ok
  }

  /** Played, magnified section: the steel back in, the draft turned to `deg`, and pulled again. */
  async repull(deg: number) {
    this.set({ pull: 0 })
    if (await this.draftTo(deg, 600)) await this.pullSteel()
  }

  /** Played: open the mould and eject; with too little draft the steel drags over the grain. */
  async eject(ms = 1600) {
    const target = scuffOf(this.state)
    this.set({ lift: 0, scuff: 0, analysis: false })
    const ok = await this.run(ms, "eject", (k) => {
      this.state.lift = k
      this.state.scuff = target * THREE.MathUtils.smoothstep(k, 0, 0.35)
      this.render()
    })
    if (ok) this.set({ lift: 1, scuff: target })
    return ok
  }

  /** Played: close the mould on a new shot, turn the draft to `deg`, and open it again. */
  async reshoot(deg: number) {
    const from = this.state.lift
    this.set({ scuff: 0 })
    const closed = await this.run(400, "close", (k) => {
      this.state.lift = from * (1 - k)
      this.render()
    })
    if (!closed) return
    this.set({ lift: 0 })
    if (await this.draftTo(deg, 700)) await this.eject()
  }

  /** Played: the texture moves to the inner walls (or back), seen from that side. */
  showInside(inside: boolean) {
    this.set({ inside })
    this.look(inside)
  }

  // ------------------------------------------------------------ the learner's (panel controls)

  setTextured(textured: boolean) {
    this.stop()
    this.set({ textured, callout: true, toggled: this.state.toggled || textured })
  }

  setDepth(depth: number) {
    this.stop()
    this.set(this.outcome({ ...this.state, depth }))
  }

  setDraft(draft: number) {
    this.stop()
    this.set(this.outcome({ ...this.state, draft }))
  }

  setInside(inside: boolean) {
    this.stop()
    this.set({ inside })
    this.look(inside, 800)
  }

  /**
   * The learner's numbers land at once, with what they lead to: on the cover the call-out, in the section
   * the steel pulled off, in the mould the part ejected (what they have seen so far is noted).
   */
  private outcome(s: TexState): Partial<TexState> {
    const p: Partial<TexState> = { depth: s.depth, draft: s.draft }
    if (s.step === 0) p.callout = true
    if (s.step === 1) {
      const rubs = ploughs(s)
      Object.assign(p, { pull: 1, sawRub: s.sawRub || rubs, cleanPull: s.cleanPull || (!rubs && s.depth >= 30) })
    }
    if (s.step === 3) {
      const target = scuffOf(s)
      Object.assign(p, { lift: 1, scuff: target, ejectedBad: s.ejectedBad || target > 0, ejectedClean: s.ejectedClean || (target === 0 && s.ejectedBad) })
    }
    return p
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const tk = this.v.tokens
    this.clear(this.part)
    this.clear(this.mould)
    this.clear(this.micro)
    this.flags.good.color.copy(tk.good)
    this.flags.warn.color.copy(tk.warn)
    this.flags.bad.color.copy(tk.bad)
    this.smooth.color.copy(CMF.grey)
    this.shadow.recolor(tk.bg)
    this.shadow.mesh.visible = s.step !== 1

    if (s.step === 1) this.renderMicro(s)
    else this.renderPart(s)
    this.v.invalidate()
  }

  private renderPart(s: TexState) {
    const tex = s.textured
    const nScale = THREE.MathUtils.clamp(s.depth / 45, 0.25, 2.6)
    const m = this.skin
    m.color.copy(CMF.grey)
    m.roughness = tex ? 0.6 : 0.15
    const nm = tex ? this.grain : null
    if (m.normalMap !== nm) {
      m.normalMap = nm
      m.needsUpdate = true
    }
    m.normalScale.setScalar(nScale)
    for (const f of [this.top, ...Object.values(this.flags)]) {
      if (f.normalMap !== this.grain) {
        f.normalMap = this.grain
        f.needsUpdate = true
      }
      f.normalScale.setScalar(nScale)
    }
    this.uniforms.uScuff.value = s.scuff

    const faces = boxFaces(s.draft)
    const v = verdict(s)
    const outerTex = tex && !s.inside
    const innerTex = tex && s.inside
    const wallMat = (textured: boolean, st: Status) => (s.analysis ? this.flags[st] : textured ? this.skin : this.smooth)
    for (const g of faces.outer) this.part.add(new THREE.Mesh(g, wallMat(outerTex, v.outer)))
    for (const g of faces.inner) this.part.add(new THREE.Mesh(g, wallMat(innerTex, v.inner)))
    this.top.color.copy(m.color)
    this.top.roughness = m.roughness
    this.part.add(new THREE.Mesh(faces.top, outerTex ? this.top : this.smooth), new THREE.Mesh(faces.ceiling, innerTex ? this.top : this.smooth))
    for (const g of faces.rim) this.part.add(new THREE.Mesh(g, this.smooth))
    // Outline.
    const { w, d, h } = PART
    const k = Math.tan(THREE.MathUtils.degToRad(s.draft))
    const c = (z: number) => {
      const x = w / 2 - z * k
      const y = d / 2 - z * k
      return [V(x, -y, z), V(x, y, z), V(-x, y, z), V(-x, -y, z), V(x, -y, z)]
    }
    const kit = this.v.kit
    const edge = new THREE.Group()
    edge.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(c(0)), kit.edgeSoft), new THREE.Line(new THREE.BufferGeometry().setFromPoints(c(h)), kit.edgeSoft))
    for (let i = 0; i < 4; i++) edge.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([c(0)[i], c(h)[i]]), kit.edgeSoft))
    edge.traverse((o) => (o.raycast = () => {}))
    this.part.add(edge)

    // Draft call-out on the front wall: with the draft check on, and on the first step once the texture is.
    if (s.analysis || (s.step === 0 && s.callout && s.textured)) {
      const n = needed(s.textured ? s.depth : 0, s.inside)
      const st = s.inside ? v.inner : v.outer
      const msg =
        st === "good"
          ? t(`拔模 ${s.draft}° · 够了`, `Draft ${s.draft}° · enough`)
          : t(`拔模 ${s.draft}° · 要 ${n.lo.toFixed(1)}–${n.hi.toFixed(1)}°`, `Draft ${s.draft}° · needs ${n.lo.toFixed(1)}–${n.hi.toFixed(1)}°`)
      const tone = st === "good" ? "border-success text-success" : st === "warn" ? "border-warning text-warning" : "border-destructive text-destructive"
      this.part.add(label(msg, s.inside ? V(0, -d / 2 + 3, 6) : V(0, -d / 2 - 1, h * 0.55), `font-sans ${tone}`))
    }

    // The cavity half (fixed) lifting off upward during ejection.
    if (s.step === 3) {
      const pad = 8
      const lift = s.lift * 46
      const g = new THREE.BoxGeometry(w + pad * 2, d + pad * 2, h + pad)
      g.translate(0, 0, (h + pad) / 2 + lift)
      const box = new THREE.Mesh(g, kit.ghost)
      box.raycast = () => {}
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(g), kit.edgeGhost)
      e.raycast = () => {}
      this.mould.add(box, e, tag(t("型腔 · 带纹理的钢", "Cavity · textured steel"), V(0, -d / 2 - pad, h + pad + lift)))
      // What came out of the mould (the same verdict the scuff was set from).
      if (s.lift > 0.5 && s.textured) {
        const st = v.outer
        const [msg, tone] =
          st === "bad"
            ? [t("拖花：纹理被刮亮了", "Drag marks: the grain got rubbed shiny"), "border-destructive text-destructive"]
            : st === "warn"
              ? [t("勉强：可能有轻微的拖花", "Marginal: maybe light drag marks"), "border-warning text-warning"]
              : [t("拔模够了：纹理完好", "Enough draft: the grain is intact"), "border-success text-success"]
        this.mould.add(label(msg, V(w / 4, -d / 2 - 2, h * 0.35), `${tone} font-sans`))
      }
    }
  }

  /** Magnified section of one textured wall and the cavity steel, the wall upright, across 10× exaggerated. */
  private renderMicro(s: TexState) {
    const tk = this.v.tokens
    const kit = this.v.kit
    this.flat.part.color.copy(tk.modelDark)
    this.flat.steel.color.copy(tk.metal)
    this.flat.rub.color.copy(tk.bad)
    const H = 6 // mm of wall shown
    const SV = 10 // units per mm, along the wall
    const SH = 0.1 // units per µm, across the wall (10× exaggerated)
    const a = THREE.MathUtils.degToRad(s.draft)
    const dMax = 1.6 // mm the steel travels
    const dist = s.pull * dMax
    const f = (u: number) => (s.depth / 2) * Math.sin((2 * Math.PI * u) / LAMBDA) // µm
    const n = 240
    const zs: number[] = []
    const wallX: number[] = []
    const steelX: number[] = []
    for (let i = 0; i <= n; i++) {
      const u = (H * i) / n
      zs.push(u * SV)
      wallX.push(f(u) * SH)
      steelX.push((f(u - dist * Math.cos(a)) + dist * Math.sin(a) * 1000) * SH)
    }
    const X0 = MICRO.x
    const strip = (left: number[], right: number[], mat: THREE.Material) => {
      const pos: number[] = []
      for (let i = 0; i < n; i++) {
        const quadPts = [
          [left[i], zs[i]],
          [right[i], zs[i]],
          [right[i + 1], zs[i + 1]],
          [left[i + 1], zs[i + 1]],
        ]
        for (const j of [0, 1, 2, 0, 2, 3]) pos.push(X0 + quadPts[j][0], 0, quadPts[j][1])
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
      const mesh = new THREE.Mesh(g, mat)
      mesh.raycast = () => {}
      return mesh
    }
    const W = 30
    const partL = wallX.map(() => -W)
    // The steel moves as one block: its back face goes with it.
    const steelR = steelX.map(() => W + dist * Math.sin(a) * 1000 * SH)
    this.micro.add(strip(partL, wallX, this.flat.part))
    const steel = strip(steelX, steelR, this.flat.steel)
    steel.position.y = -0.1
    this.micro.add(steel)
    // The plastic the steel passes through on its way out, all along the path so far: the grain it ploughs off.
    const rubL = wallX.map((wx, i) => {
      const u = (H * i) / n
      let lo = wx
      for (let j = 1; j <= 40; j++) {
        const dj = (dist * j) / 40
        lo = Math.min(lo, (f(u - dj * Math.cos(a)) + dj * Math.sin(a) * 1000) * SH)
      }
      return lo
    })
    const overlap = rubL.some((x, i) => x < wallX[i] - 0.05)
    const rubs = ploughs(s)
    if (overlap) {
      const r = strip(rubL, wallX, this.flat.rub)
      r.position.y = -0.2
      this.micro.add(r)
    }
    const pts = (xs: number[], y: number) => xs.map((x, i) => V(X0 + x, y, zs[i]))
    this.micro.add(line(pts(wallX, -0.3), kit.sketchDefined), line(pts(steelX, -0.3), kit.dimension))
    // Pull direction, drawn with the same exaggeration as the section, on the steel (beside it, a narrow view cuts it off).
    const dir = new THREE.Vector2(Math.sin(a) * 1000 * SH, Math.cos(a) * SV).normalize()
    const base = V(X0 + 13, -0.3, 8)
    const tip = base.clone().add(V(dir.x * 18, 0, dir.y * 18))
    const side = V(-dir.y, 0, dir.x)
    const back = tip.clone().add(V(-dir.x * 4, 0, -dir.y * 4))
    this.micro.add(line([base, tip], kit.sketch), line([back.clone().addScaledVector(side, 2), tip, back.clone().addScaledVector(side, -2)], kit.sketch))
    this.micro.add(label(t("开模方向", "Pull direction"), tip.clone().add(V(0, 0, 4)), "border-transparent font-sans text-muted-foreground"))
    // What is magnified, and how, is in the overlay chip (the bottom of the view is under the subtitles).
    const plain = "border-transparent bg-transparent font-sans text-muted-foreground"
    this.micro.add(label(t("塑料件", "Plastic part"), V(X0 - W / 2, -0.3, H * SV + 5), plain))
    this.micro.add(label(t("型腔钢", "Cavity steel"), V(X0 + W / 2, -0.3, H * SV + 5), plain))
    // Judged from the steepest flank (what the readout says), not from how much red happens to show.
    if (rubs && s.pull > 0) this.micro.add(label(t("钢要犁过凸起：纹理被刮掉", "The steel ploughs over the bumps: the grain is scraped off"), V(X0 - 6, -0.3, 30), "border-destructive text-destructive font-sans"))
    else if (s.pull >= 1) this.micro.add(label(t("一动就离开，干净脱模", "Clear from the first move: a clean release"), V(X0 - 6, -0.3, 30), "border-success text-success font-sans"))
  }

  dispose() {
    this.stop()
    this.v.showGrid(true)
    this.studio.dispose()
    super.dispose()
    this.shadow.dispose()
    this.grain.dispose()
    this.scuffTex.dispose()
    this.skin.dispose()
    this.top.dispose()
    this.smooth.dispose()
    for (const m of Object.values(this.flags)) m.dispose()
    for (const m of Object.values(this.flat)) m.dispose()
  }
}
