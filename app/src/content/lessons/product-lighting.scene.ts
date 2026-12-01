import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { label, line } from "@/three/build"
import { lathe, type V2 } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import { CMF, Studio, type Softbox } from "./materials-finishes.studio"

/**
 * 6.4.2 「产品摄影的灯光」: a small speaker on a paper sweep. Three spot lights (key, fill, rim)
 * sit on a sphere around the product and are dragged by their handles; the viewer's own
 * headlights are switched off so these are the only lights, with a dim studio environment for
 * the reflections in the glossy cap and the metal ring. The camera is a real lens: changing the
 * focal length moves the camera too (a dolly zoom), so the product stays the same size and only
 * the perspective changes.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, the demo moves (`lampTo`, `envTo`, `focalTo`) are tweens tagged by what they turn, and one
 * from an earlier step (an older `gen`) never writes into this one; the learner's own setters and
 * drags stop the demo of the same quantity. Turned too far, the scene says so: a key beside the
 * camera (flat), a fill as bright as the key (flat again), a dark product on a dark background with
 * no rim (a weak outline), a rim so strong the edge blows out, the studio turned until the cap
 * reflects no softbox, a wide lens close up (the proportions distort).
 */
export type LightName = "key" | "fill" | "rim"
/** Azimuth (world, degrees from +X), elevation (degrees) and intensity (0 … 100). */
export type Lamp = { az: number; el: number; i: number }
/** The paper sweep behind the product. */
export type Backdrop = "dark" | "light"

export type LightingState = {
  step: number
  key: Lamp
  fill: Lamp
  rim: Lamp
  /** Studio environment rotation, degrees. */
  envRot: number
  /** How far the learner has turned the studio themselves, degrees. */
  envTurned: number
  /** Full-frame equivalent focal length, mm. */
  focal: number
  triedWide: boolean
  triedLong: boolean
  dragged: LightName | null
  /** Frame height at the product, mm: taller in a narrow view so the lights stay in it. */
  frame: number
  bg: Backdrop
  /** The lights the learner has moved or turned themselves (a demo doesn't count). */
  own: Record<LightName, boolean>
  /** Last step: the learner put the lights back to the start to light it themselves. */
  restarted: boolean
}

/** Where the camera stands: in front (−Y), a little above. */
export const CAM_AZ = -90
const CAM_EL = 13
/** Step 4 looks down at the cap from higher up, to see what it reflects. */
const CAP_EL = 30
const C = new THREE.Vector3(0, 0, 46)
const R_LAMP = 110
/** Height of the frame at the product, mm: the product (92 mm) fills under half of it, leaving the lights in view. */
const FRAME = 230
/** Where the camera looks: a little above the product's middle, for headroom. */
const LOOK = C.clone().add(new THREE.Vector3(0, 0, 14))
/** Each lamp at 100 %. The rim is a stronger head that rises steeply at the top of its range, so turned all the way up its edge blows out. */
const MAX_INTENSITY: Record<LightName, number> = { key: 11, fill: 11, rim: 100 }
const power = (name: LightName, i: number) => (name === "rim" ? (i / 100) ** 2 : i / 100) * MAX_INTENSITY[name]
/** The studio around the set, seen only in reflections: a wide box behind (it shows in the cap from the camera), two strips. */
const BOXES: Softbox[] = [
  { az: 90, el: 30, w: 6, h: 2.4, i: 6 },
  { az: 205, el: 18, w: 1.2, h: 7, i: 4 },
  { az: 335, el: 24, w: 1.2, h: 7, i: 3 },
]
/** Paper greys: the dark sweep of the lesson, and a light one. */
const PAPER: Record<Backdrop, number> = { dark: 0.07, light: 0.55 }

const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
/** Azimuth seen from the camera: 0 is the camera's side, ±180 behind the product; positive is to the camera's right. */
export const rel = (l: Lamp) => wrap(l.az - CAM_AZ)
/** A world azimuth from one seen from the camera. */
export const fromRel = (r: number) => wrap(r + CAM_AZ)

export function keyOk(s: LightingState) {
  const r = Math.abs(rel(s.key))
  return r >= 25 && r <= 80 && s.key.el >= 20 && s.key.el <= 60 && s.key.i >= 40
}
export function fillRatio(s: LightingState) {
  return s.fill.i > 0 ? s.key.i / s.fill.i : Infinity
}
export function fillOk(s: LightingState) {
  const r = rel(s.fill)
  const k = rel(s.key)
  const ratio = fillRatio(s)
  return Math.sign(r) !== Math.sign(k) && Math.abs(r) >= 10 && Math.abs(r) <= 100 && s.fill.el <= 50 && ratio >= 2 && ratio <= 4.01
}
/** The fill is on the key's side: it brightens the lit side, and the shadow side stays dark. */
export function fillSameSide(s: LightingState) {
  return s.fill.i > 0 && Math.sign(rel(s.fill)) === Math.sign(rel(s.key)) && Math.abs(rel(s.fill)) >= 10
}
/** The rim is behind the product and high enough to catch the edge, not the front. */
export function rimBehind(s: LightingState) {
  return Math.abs(rel(s.rim)) >= 120 && s.rim.el >= 10 && s.rim.el <= 65
}
/** At this much or more, the rim blows the edge out to white. */
export const RIM_HOT = 75
/** Bright enough to draw a line round the edge (the rim rises steeply: under this it barely shows). */
export const RIM_MIN = 30
/** Behind the product and bright enough: the edge has its line of light. */
export function rimLit(s: LightingState) {
  return rimBehind(s) && s.rim.i >= RIM_MIN
}
export function rimOk(s: LightingState) {
  return rimLit(s) && s.rim.i < RIM_HOT
}

// ------------------------------------------------------------ turned too far

/**
 * The key comes from (nearly) the camera's side, at any height short of overhead: both sides of the
 * cylinder are lit alike, so there is no shadow side and no form.
 */
export function frontal(s: LightingState) {
  return s.key.i > 0 && Math.abs(rel(s.key)) < 20 && s.key.el < 65
}
/** The fill about as bright as the key: both sides lit alike, flat again. */
export function fillTooStrong(s: LightingState) {
  return s.fill.i > 0 && s.fill.i >= 0.8 * s.key.i && Math.sign(rel(s.fill)) !== Math.sign(rel(s.key))
}
/** Either way the picture is flat. */
export function flat(s: LightingState) {
  return frontal(s) || fillTooStrong(s)
}
/** A dark product on a dark sweep with no rim behind it: the shadow-side edge is barely set apart from the background. */
export function outlineLost(s: LightingState) {
  return s.bg === "dark" && !rimLit(s)
}
/** The rim so strong the edge burns out to white. */
export function rimHot(s: LightingState) {
  return rimBehind(s) && s.rim.i >= RIM_HOT
}
/**
 * No softbox reflected in the middle of the glossy cap (seen from the step 4 view, 30° up): the cap
 * mirrors what is behind and above it at the camera's angle, and the studio has been turned until
 * nothing bright is there. The cap's slight dome spreads what it mirrors over about ±14°.
 */
export function capDark(s: LightingState) {
  return !BOXES.some((b) => {
    const halfW = THREE.MathUtils.radToDeg(Math.atan(b.w / 2 / 11)) / Math.cos(THREE.MathUtils.degToRad(b.el))
    const halfH = THREE.MathUtils.radToDeg(Math.atan(b.h / 2 / 11))
    return Math.abs(wrap(b.az + s.envRot - 90)) <= halfW + 12 && Math.abs(b.el - CAP_EL) <= halfH + 12
  })
}
/** A wide lens has to come this close: near parts swell, the top opens up. */
export const WIDE = 28
export function tooWide(s: LightingState) {
  return s.focal <= WIDE
}

function dirOf(l: Lamp) {
  const az = THREE.MathUtils.degToRad(l.az)
  const el = THREE.MathUtils.degToRad(l.el)
  return new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el))
}

/** Vertical field of view for a full-frame (36 × 24 mm) lens. */
export function vfov(focal: number) {
  return THREE.MathUtils.radToDeg(2 * Math.atan(12 / focal))
}

/** Camera distance that keeps the frame height at the product constant. */
export function shotDistance(focal: number, frame = FRAME) {
  return frame / 2 / Math.tan(THREE.MathUtils.degToRad(vfov(focal) / 2))
}

export const START: Pick<LightingState, LightName> = {
  key: { az: CAM_AZ + 4, el: 7, i: 70 },
  fill: { az: CAM_AZ - 50, el: 12, i: 0 },
  rim: { az: CAM_AZ - 140, el: 30, i: 0 },
}
export const GOOD_KEY: Lamp = { az: CAM_AZ + 50, el: 38, i: 80 }
/** About a third of the key: a 3:1 ratio. */
export const GOOD_FILL: Lamp = { az: CAM_AZ - 50, el: 15, i: 27 }
export const GOOD_RIM: Lamp = { az: CAM_AZ - 125, el: 20, i: 45 }
export const LONG = 85

const initial = (): LightingState => ({
  step: 0,
  ...structuredClone(START),
  envRot: 0,
  envTurned: 0,
  focal: 50,
  triedWide: false,
  triedLong: false,
  dragged: null,
  frame: FRAME,
  bg: "dark",
  own: { key: false, fill: false, rim: false },
  restarted: false,
})

/** The speaker: a rounded body, a thin metal ring and a glossy cap, revolved about Z. */
function speakerProfiles() {
  const body: V2[] = [[0, 0], [32, 0]]
  for (let i = 0; i <= 6; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / 6)
    body.push([33 + Math.cos(a) * 3, 3 + Math.sin(a) * 3])
  }
  body.push([36, 72])
  for (let i = 1; i <= 14; i++) {
    const a = (Math.PI / 2) * (i / 14)
    body.push([24 + Math.cos(a) * 12, 72 + Math.sin(a) * 16])
  }
  const ring: V2[] = [[24, 87.6], [24.4, 88.4], [24.4, 89.4], [23.6, 89.8], [22.2, 89.8], [22.2, 88.6]]
  const cap: V2[] = [[22.2, 88.4], [22.2, 89.3]]
  for (let i = 1; i <= 10; i++) {
    const r = 22.2 * (1 - i / 10)
    cap.push([r, 89.3 + 1.4 * (1 - (r / 22.2) ** 2)])
  }
  return { body, ring, cap }
}

/** The sweep: a floor that curves up into a back wall, along X. */
function sweep() {
  const prof: [number, number][] = [[-1200, 0], [260, 0]]
  const R = 260
  for (let i = 1; i <= 20; i++) {
    const a = -Math.PI / 2 + (Math.PI / 2) * (i / 20)
    prof.push([260 + Math.cos(a) * R + 0, R + Math.sin(a) * R])
  }
  prof.push([520, 1300])
  const xs = [-1600, 1600]
  const pos: number[] = []
  const idx: number[] = []
  for (const [y, z] of prof) for (const x of xs) pos.push(x, y, z)
  for (let i = 0; i < prof.length - 1; i++) {
    const a = i * 2
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

const NAMES: Record<LightName, () => string> = {
  key: () => t("主光", "Key"),
  fill: () => t("辅光", "Fill"),
  rim: () => t("轮廓光", "Rim"),
}

const TWEENS = ["key", "fill", "rim", "env", "focal"]

export class LightingScene extends LessonScene<LightingState> {
  private studio: Studio
  private stage = new THREE.Group()
  private guides = new THREE.Group()
  private lamps: Record<LightName, THREE.SpotLight>
  private handles: Record<LightName, CSS2DObject>
  private mats = {
    // Knit fabric over the body, like many small speakers: sheen makes back-lit edges glow.
    body: new THREE.MeshPhysicalMaterial({ roughness: 0.75, metalness: 0, sheen: 1, sheenRoughness: 0.45 }),
    cap: new THREE.MeshPhysicalMaterial({ roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 }),
    ring: new THREE.MeshPhysicalMaterial({ roughness: 0.22, metalness: 1 }),
    paper: new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }),
  }
  private saved: { fov: number; shadows: boolean; type: THREE.ShadowMapType }
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: LightingState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    v.showGrid(false)
    this.saved = { fov: v.camera.fov, shadows: v.renderer.shadowMap.enabled, type: v.renderer.shadowMap.type }
    v.renderer.shadowMap.enabled = true
    v.renderer.shadowMap.type = THREE.PCFShadowMap
    this.studio = new Studio(v, BOXES, { intensity: 0.35, headlights: 0, room: [0.05, 0.06, 0.08] })

    this.mats.body.color.copy(CMF.graphite)
    this.mats.body.sheenColor.copy(CMF.graphite).multiplyScalar(1.6)
    this.mats.cap.color.copy(CMF.plastic)
    this.mats.ring.color.copy(CMF.alu)
    this.mats.paper.color.setScalar(PAPER.dark)
    const { body, ring, cap } = speakerProfiles()
    for (const [prof, mat] of [
      [body, this.mats.body],
      [ring, this.mats.ring],
      [cap, this.mats.cap],
    ] as const) {
      const m = new THREE.Mesh(lathe(prof, Math.PI * 2, 96), mat)
      m.castShadow = true
      m.receiveShadow = true
      this.stage.add(m)
    }
    const paper = new THREE.Mesh(sweep(), this.mats.paper)
    paper.receiveShadow = true
    paper.raycast = () => {}
    this.stage.add(paper)

    const mk = () => {
      const s = new THREE.SpotLight(undefined, 0, 0, THREE.MathUtils.degToRad(40), 0.8, 0)
      s.castShadow = true
      s.shadow.mapSize.set(512, 512)
      s.shadow.bias = -0.0004
      s.shadow.normalBias = 0.4
      s.shadow.radius = 4
      s.shadow.camera.near = 20
      s.shadow.camera.far = 1200
      s.target.position.copy(C)
      this.stage.add(s, s.target)
      return s
    }
    this.lamps = { key: mk(), fill: mk(), rim: mk() }
    // The fill's shadow would fall where the key's light is; a real fill is soft enough not to show one.
    this.lamps.fill.castShadow = false
    // The rim is flagged off the floor in front, as on a real set: its light fades out past the product.
    // Nor does it cast a shadow: the edge it lights sits close to where its rays graze the body, and a
    // shadow map there darkens the very line the rim is for.
    this.lamps.rim.distance = R_LAMP + 30
    this.lamps.rim.castShadow = false
    this.handles = { key: this.handle("key"), fill: this.handle("fill"), rim: this.handle("rim") }
    this.root.add(this.stage, this.guides, ...Object.values(this.handles))
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of TWEENS) this.v.tweens.cancel(tag)
    const s = this.state
    const next: LightingState = {
      ...initial(),
      step,
      frame: s.frame,
      // What the learner did themselves stays done.
      envTurned: s.envTurned,
      triedWide: s.triedWide,
      triedLong: s.triedLong,
      own: { ...s.own },
    }
    // Steps 2–5 build on the key placed in step 1; the fill joins from step 3, the rim from step 4. The last step starts over.
    if (step >= 1 && step <= 4) next.key = { ...GOOD_KEY }
    if (step >= 2 && step <= 4) next.fill = { ...GOOD_FILL }
    if (step >= 3 && step <= 4) next.rim = { ...GOOD_RIM }
    this.set(next)
    this.shot(true)
  }

  // ------------------------------------------------------------ played (the step's demo)

  /** A demo tween: tagged by what it turns, and silent once the step has changed. */
  private tween(tag: string, ms: number, fn: (k: number) => void) {
    const g = this.gen
    return this.v.tweens.run(ms, (k) => g === this.gen && fn(k), { tag })
  }

  /** Played: a light slides over its sphere (the short way round) and fades to `to`. */
  lampTo(name: LightName, to: Lamp, ms = 1300) {
    const from = { ...this.state[name] }
    const daz = wrap(to.az - from.az)
    this.tween(name, ms, (k) =>
      this.set({
        [name]: k >= 1 ? { ...to } : { az: Math.round(from.az + daz * k), el: Math.round(lerp(from.el, to.el, k)), i: Math.round(lerp(from.i, to.i, k)) },
      } as Partial<LightingState>),
    )
  }

  /** Played: the studio turns to `deg`. */
  envTo(deg: number, ms = 1600) {
    const from = this.state.envRot
    this.tween("env", ms, (k) => this.set({ envRot: Math.round(lerp(from, deg, k)) }))
  }

  /** Played: the focal length changes and the camera moves with it (a dolly zoom), the product staying the same size. */
  focalTo(to: number, ms = 1600) {
    const from = this.state.focal
    this.tween("focal", ms, (k) => {
      this.set({ focal: Math.round(from * Math.pow(to / from, k)) })
      this.shot(false)
    })
  }

  // ------------------------------------------------------------ actions (the learner's)

  setIntensity(name: LightName, i: number) {
    this.v.tweens.cancel(name)
    this.set({ [name]: { ...this.state[name], i }, own: { ...this.state.own, [name]: true } } as Partial<LightingState>)
  }

  /** A light's direction from the panel: azimuth seen from the camera, and elevation. */
  setDirection(name: LightName, d: { rel?: number; el?: number }) {
    this.v.tweens.cancel(name)
    const l = this.state[name]
    const next = { ...l, az: d.rel === undefined ? l.az : fromRel(d.rel), el: d.el ?? l.el }
    this.set({ [name]: next, own: { ...this.state.own, [name]: true } } as Partial<LightingState>)
  }

  setEnvRot(envRot: number) {
    this.v.tweens.cancel("env")
    this.set({ envRot, envTurned: Math.max(this.state.envTurned, Math.abs(wrap(envRot))) })
  }

  setFocal(focal: number) {
    this.v.tweens.cancel("focal")
    this.set({ focal, triedWide: this.state.triedWide || focal <= WIDE, triedLong: this.state.triedLong || focal >= LONG })
    this.shot(false)
  }

  setBackdrop(bg: Backdrop) {
    this.set({ bg })
  }

  /** Predict-then-reveal: from a wide lens to a long one, keeping the product the same size. */
  dollyZoom(from = 24, to = 135) {
    // Shown, not done: the task still asks the learner to try both ends themselves.
    this.v.tweens.cancel("focal")
    this.set({ focal: from })
    this.shot(false)
    this.focalTo(to)
  }

  /** Make the fill as bright as the key, on the other side (the flat look, on purpose). */
  matchFill() {
    this.v.tweens.cancel("fill")
    const s = this.state
    this.set({ fill: { ...s.fill, i: s.key.i } })
  }

  /** Last step's 试一试: the lights back where the lesson started, to light it in order yourself. */
  restart() {
    for (const tag of TWEENS) this.v.tweens.cancel(tag)
    this.set({ ...structuredClone(START), focal: 50, envRot: 0, bg: "dark", restarted: true, own: { key: false, fill: false, rim: false } })
    this.shot(false)
  }

  /** Back to the camera position (the controls may have moved it). */
  shot(animate = false) {
    const v = this.v
    v.camera.fov = vfov(this.state.focal)
    v.camera.updateProjectionMatrix()
    const frame = Math.round(Math.max(FRAME, (2 * (R_LAMP + 25)) / Math.max(0.3, v.camera.aspect)))
    if (frame !== this.state.frame) this.set({ frame })
    const az = THREE.MathUtils.degToRad(CAM_AZ)
    const el = THREE.MathUtils.degToRad(this.state.step === 3 ? CAP_EL : CAM_EL)
    const pos = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el)).multiplyScalar(shotDistance(this.state.focal, frame)).add(LOOK)
    if (animate) {
      v.flyTo(pos, LOOK.clone(), 800)
      return
    }
    v.tweens.cancel("camera")
    v.camera.position.copy(pos)
    v.controls.target.copy(LOOK)
    v.camera.lookAt(LOOK)
    v.invalidate()
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    this.clear(this.guides)
    this.studio.setRotation(THREE.MathUtils.degToRad(s.envRot))
    this.mats.paper.color.setScalar(PAPER[s.bg])
    for (const name of ["key", "fill", "rim"] as LightName[]) {
      const l = s[name]
      const p = dirOf(l).multiplyScalar(R_LAMP).add(C)
      const lamp = this.lamps[name]
      lamp.position.copy(p)
      lamp.intensity = power(name, l.i)
      lamp.visible = l.i > 0
      const h = this.handles[name]
      h.position.copy(p)
      h.element.style.opacity = l.i > 0 ? "1" : "0.55"
      if (s.dragged === name) this.guides.add(line([p, C.clone()], kit.construction))
    }
    // Where each light should go, on the sphere (dashed outlines).
    const showKey = s.step === 0 || s.step === 5
    const showFill = s.step === 1
    const showRim = s.step === 2 || s.step === 5
    if (showKey) {
      this.zone(25, 80, 20, 60, t("主光区", "Key zone"))
      this.zone(-80, -25, 20, 60)
    }
    if (showFill) {
      const side = rel(s.key) > 0 ? -1 : 1
      this.zone(side > 0 ? 10 : -100, side > 0 ? 100 : -10, 0, 50, t("辅光区", "Fill zone"))
    }
    if (showRim) this.zone(120, 240, 10, 65, t("轮廓光区", "Rim zone"))
    this.failures()
    this.v.invalidate()
  }

  /** What is turned too far in this step, said above the product (stacked when there are several). */
  private failures() {
    const s = this.state
    const says: string[] = []
    if (frontal(s)) says.push(t("平光：灯在相机旁边，明暗没了，看不出它是圆的", "Flat: the light is by the camera, no light and shade, no roundness"))
    if (s.step >= 1 && fillTooStrong(s)) says.push(t("辅光和主光差不多亮：明暗差没了，又变平", "Fill as bright as the key: no difference left, flat again"))
    if (s.step === 2 && outlineLost(s)) says.push(t("暗面边缘和深色背景对比太弱：轮廓不清楚", "Shadow-side edge barely darker than the background: a weak outline"))
    if (s.step >= 2 && rimHot(s)) says.push(t("轮廓光太强：边缘过曝成一片白", "Rim too strong: the edge blows out to white"))
    if (s.step === 3 && capDark(s)) says.push(t("顶盖上没映到灯箱：亮面只剩一片黑", "No softbox in the cap: the glossy top is just black"))
    if (s.step >= 4 && tooWide(s)) says.push(t("广角贴得太近：近处被放大，比例失真", "Wide and close: the near parts swell, the proportions distort"))
    // A little left of centre: clear of the triad beside the view cube on a phone.
    says.forEach((text, i) => this.guides.add(label(text, new THREE.Vector3(-35, 0, 160 - 17 * i), "border-destructive text-destructive font-sans")))
  }

  /** A patch of the light sphere between two camera-relative azimuths and two elevations, outlined. */
  private zone(a0: number, a1: number, e0: number, e1: number, text?: string) {
    const kit = this.v.kit
    const P = (a: number, e: number) => dirOf({ az: a + CAM_AZ, el: e, i: 0 }).multiplyScalar(R_LAMP).add(C)
    const pts: THREE.Vector3[] = []
    const n = 24
    for (let i = 0; i <= n; i++) pts.push(P(a0 + ((a1 - a0) * i) / n, e0))
    for (let i = 0; i <= n; i++) pts.push(P(a1, e0 + ((e1 - e0) * i) / n))
    for (let i = 0; i <= n; i++) pts.push(P(a1 - ((a1 - a0) * i) / n, e1))
    for (let i = 0; i <= n; i++) pts.push(P(a0, e1 - ((e1 - e0) * i) / n))
    this.guides.add(line(pts, kit.construction))
    if (text) this.guides.add(label(text, P((a0 + a1) / 2, e1 - 6), "border-transparent bg-transparent font-sans text-muted-foreground"))
  }

  /** A draggable light handle: moving it slides the light over the sphere around the product. */
  private handle(name: LightName) {
    const el = document.createElement("div")
    el.className = "interactive flex cursor-grab items-center gap-1 rounded-full border border-primary bg-background py-0.5 pl-1 pr-2 text-caption text-foreground shadow-popover select-none"
    const dot = document.createElement("span")
    dot.className = "size-2.5 rounded-full bg-primary"
    const txt = document.createElement("span")
    txt.textContent = NAMES[name]()
    el.append(dot, txt)
    el.title = t("拖动这盏灯", "Drag this light")
    const o = new CSS2DObject(el)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      // The learner takes this light over: a demo still moving it stops.
      this.v.tweens.cancel(name)
      this.v.controls.enabled = false
      this.set({ dragged: name })
      const move = (ev: PointerEvent) => {
        const p = this.onSphere(ev, dirOf(this.state[name]).multiplyScalar(R_LAMP).add(C))
        const d = p.sub(C).normalize()
        const az = THREE.MathUtils.radToDeg(Math.atan2(d.y, d.x))
        const elv = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(d.z, -1, 1))), -4, 85)
        this.set({ [name]: { ...this.state[name], az: Math.round(az), el: Math.round(elv) }, own: { ...this.state.own, [name]: true } } as Partial<LightingState>)
      }
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        el.removeEventListener("pointercancel", up)
        this.v.controls.enabled = true
        this.set({ dragged: null })
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
      el.addEventListener("pointercancel", up)
    })
    return o
  }

  /** The point of the light sphere under the pointer nearest to where the light is (front or back side). */
  private onSphere(ev: PointerEvent, current: THREE.Vector3) {
    const ray = this.v.ray(ev)
    const o = ray.origin.clone().sub(C)
    const b = o.dot(ray.direction)
    const c = o.lengthSq() - R_LAMP * R_LAMP
    const disc = b * b - c
    if (disc < 0) {
      // Missed the sphere: the closest point on the ray, pushed out onto it.
      const p = ray.origin.clone().addScaledVector(ray.direction, -b).sub(C)
      return p.setLength(R_LAMP).add(C)
    }
    const hits = [-b - Math.sqrt(disc), -b + Math.sqrt(disc)].filter((x) => x > 0).map((x) => ray.origin.clone().addScaledVector(ray.direction, x))
    if (!hits.length) return current.clone()
    hits.sort((p, q) => p.distanceTo(current) - q.distanceTo(current))
    return hits[0]
  }

  dispose() {
    const v = this.v
    this.gen++
    for (const tag of TWEENS) v.tweens.cancel(tag)
    v.camera.fov = this.saved.fov
    v.camera.updateProjectionMatrix()
    v.renderer.shadowMap.enabled = this.saved.shadows
    v.renderer.shadowMap.type = this.saved.type
    v.showGrid(true)
    this.studio.dispose()
    for (const l of Object.values(this.lamps)) l.dispose()
    super.dispose()
    for (const m of Object.values(this.mats)) m.dispose()
  }
}
