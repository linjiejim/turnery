import * as THREE from "three"
import { edgeLine, face, label } from "@/three/build"
import type { V2 } from "@/three/geom"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import { g2CornerBlend, sampleBezier } from "./curvature-continuity.bezier"

/**
 * 5.3.1 · 5.3.3 「斑马纹：用反光看曲面质量」: two surfaces (a top and a
 * side, like the shoulder of a product shell) meet along an edge that is
 * left sharp (G0), rolled with a circular fillet (G1) or blended with a
 * curvature-continuous blend (G2). The whole section is swept around a far
 * axis so both surfaces curve gently and the reflections have somewhere
 * to flow. Zebra stripes are reflections of parallel light tubes: a shader
 * maps the reflected view direction to black-and-white bands.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch (the lesson jumps back as well as on), and the demo methods (`zebraOn`, `blendTo`,
 * `showSample`, `revealSample`, `radiusTo`, `orbit`) act a step out; tweens stop writing once another
 * step has been entered (`gen`), and the learner's own setters cancel the demo of the same quantity.
 * Turned too far, a G2 blend longer than the side face can't be built, and the scene says so.
 */
export type Blend = "G0" | "G1" | "G2"
export type ZebraState = {
  step: number
  blend: Blend
  zebra: boolean
  radius: number
  freq: number
  /** The learner switched the display themselves. */
  toggled: boolean
  /** The learner switched to each joint themselves. */
  seenG0: boolean
  seenG1: boolean
  seenG2: boolean
  /** Blind test: which blend each sample shows. */
  order: Blend[]
  sample: number
  guess: number | null
  guessedRight: boolean
  /** Blind test: the demo names the sample on screen. */
  reveal: boolean
  radiusChanged: boolean
  orbited: boolean
}

const TOP = 55
/** The side face's height: a transition reaching this far leaves no side face to meet. */
export const SIDE = 45
const HALF_Y = 55
/** Sweep: rotate the section about an axis along the corner's diagonal, far inside the body. */
const RHO = 240
const AXIS = new THREE.Vector3(1, 0, -1).normalize()
const CENTRE = new THREE.Vector3(-1, 0, -1).normalize().multiplyScalar(RHO)
const KEY_POS = new THREE.Vector3(180, -180, 145)
// Framed a little low (the body sits higher): the subtitles and the play bar cover the bottom of the view.
const KEY_TARGET = new THREE.Vector3(-14, 0, -20)
/** The fillet size every step starts from. */
export const R0 = 14
export const RADIUS = { min: 6, max: 36 }
const TAGS = ["radius"]

/** How far from the sharp edge the transition starts bending, along each face. */
export const reachOf = (blend: Blend, r: number) => (blend === "G0" ? 0 : blend === "G1" ? r : 1.5 * r)
/** A transition as long as the side face leaves it nothing to meet: it can't be built. */
export const blendFits = (blend: Blend, r: number) => reachOf(blend, r) < SIDE

type SectionSample = { p: V2; n: V2 }

/** The section in the XZ plane (x right, z up): top line, corner, side line. Each piece keeps its own normals. */
export function section(blend: Blend, r: number): SectionSample[][] {
  const reach = reachOf(blend, r)
  const lineSeg = (a: V2, b: V2, n: V2, steps: number) => Array.from({ length: steps + 1 }, (_, i) => ({ p: [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps] as V2, n }))
  const top = lineSeg([-TOP, 0], [-reach, 0], [0, 1], 24)
  const side = lineSeg([0, -reach], [0, -SIDE], [1, 0], 24)
  if (blend === "G0") return [top, side]
  let corner: SectionSample[]
  if (blend === "G1") {
    corner = Array.from({ length: 41 }, (_, i) => {
      const a = Math.PI / 2 - ((Math.PI / 2) * i) / 40
      return { p: [-r + Math.cos(a) * r, -r + Math.sin(a) * r] as V2, n: [Math.cos(a), Math.sin(a)] as V2 }
    })
  } else corner = sampleBezier(g2CornerBlend([0, 0], [1, 0], [0, -1], r), 48).map((q) => ({ p: q.p, n: q.normal }))
  return [top, corner, side]
}

/** A section point carried along the sweep to `y`. */
function place(p: V2, y: number) {
  const q = new THREE.Quaternion().setFromAxisAngle(AXIS, y / RHO)
  return new THREE.Vector3(p[0], 0, p[1]).sub(CENTRE).applyQuaternion(q).add(CENTRE)
}

function sweptPatch(samples: SectionSample[], ny = 72) {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const q = new THREE.Quaternion()
  const p = new THREE.Vector3()
  const n = new THREE.Vector3()
  for (let j = 0; j <= ny; j++) {
    const y = -HALF_Y + (2 * HALF_Y * j) / ny
    q.setFromAxisAngle(AXIS, y / RHO)
    for (const s of samples) {
      p.set(s.p[0], 0, s.p[1]).sub(CENTRE).applyQuaternion(q).add(CENTRE)
      n.set(s.n[0], 0, s.n[1]).applyQuaternion(q)
      pos.push(p.x, p.y, p.z)
      nor.push(n.x, n.y, n.z)
    }
  }
  const row = samples.length
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < row - 1; i++) {
      const a = j * row + i
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(idx)
  // Make the winding agree with the outward normals so front faces are the outside.
  const pa = new THREE.Vector3().fromArray(pos, 0)
  const pb = new THREE.Vector3().fromArray(pos, 3)
  const pc = new THREE.Vector3().fromArray(pos, row * 3)
  const geoN = pb.sub(pa).cross(pc.sub(pa))
  if (geoN.dot(new THREE.Vector3().fromArray(nor, 0)) < 0) {
    for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]
    g.setIndex(idx)
  }
  return g
}

/** A boundary curve of the swept surface at one section point. */
function sweepLine(s: V2, ny = 72) {
  return Array.from({ length: ny + 1 }, (_, j) => place(s, -HALF_Y + (2 * HALF_Y * j) / ny))
}

const VERT = /* glsl */ `
varying vec3 vN;
varying vec3 vP;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vP = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

/** Stripes from the reflected view direction: a row of parallel light tubes, like Zebra / Light tunnel in CAD. */
const FRAG = /* glsl */ `
uniform vec3 uA;
uniform vec3 uB;
uniform vec3 uDir;
uniform float uFreq;
varying vec3 vN;
varying vec3 vP;
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
  vec3 r = reflect(normalize(vP - cameraPosition), n);
  float s = asin(clamp(dot(r, uDir), -1.0, 1.0)) * uFreq;
  float t = abs(fract(s) - 0.5) * 2.0;
  float w = clamp(fwidth(s) * 1.5, 0.001, 0.5);
  float m = smoothstep(0.5 - w, 0.5 + w, t);
  gl_FragColor = vec4(mix(uA, uB, m), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`

const shuffle = (): Blend[] => {
  const a: Blend[] = ["G0", "G1", "G2"]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const initial = (): ZebraState => ({
  step: 0,
  blend: "G1",
  zebra: false,
  radius: R0,
  freq: 9,
  toggled: false,
  seenG0: false,
  seenG1: false,
  seenG2: false,
  order: shuffle(),
  sample: 0,
  guess: null,
  guessedRight: false,
  reveal: false,
  radiusChanged: false,
  orbited: false,
})

export class ZebraScene extends LessonScene<ZebraState> {
  private body = new THREE.Group()
  private marks = new THREE.Group()
  private zebraMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    uniforms: {
      uA: { value: new THREE.Color() },
      uB: { value: new THREE.Color() },
      uDir: { value: new THREE.Vector3(0.3, 1, 0.25).normalize() },
      uFreq: { value: 9 },
    },
  })
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0
  /** Where the camera looked when the learner started orbiting (the demo's own flights don't count). */
  private orbitFrom: THREE.Vector3 | null = null

  constructor(v: Viewer, emit: (s: ZebraState) => void) {
    super(v, emit, initial())
    v.setGrid(120, 10)
    v.showGrid(false)
    this.root.add(this.body, this.marks)
    const onStart = () => (this.orbitFrom = this.viewDir())
    v.controls.addEventListener("start", onStart)
    this.own(() => v.controls.removeEventListener("start", onStart))
    this.own(
      v.onCameraChange(() => {
        if (this.state.step !== 6 || this.state.orbited || !this.orbitFrom) return
        if (this.viewDir().angleTo(this.orbitFrom) > THREE.MathUtils.degToRad(20)) this.set({ orbited: true })
      }),
    )
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    this.orbitFrom = null
    const s = this.state
    this.set({
      ...initial(),
      step,
      zebra: step >= 1,
      // G0 is acted out from the fillet, G1 from the sharp edge, G2 from the fillet; the rest start at the fillet.
      blend: step === 2 ? "G0" : "G1",
      // The shuffle and what the learner did themselves stay.
      order: s.order,
      toggled: s.toggled,
      seenG0: s.seenG0,
      seenG1: s.seenG1,
      seenG2: s.seenG2,
      guessedRight: s.guessedRight,
      radiusChanged: s.radiusChanged,
      orbited: s.orbited,
    })
    this.v.flyTo(this.around(0), KEY_TARGET.clone(), 900)
  }

  // ------------------------------------------------------------ played (show)

  /** Played: the shaded view turns into stripes. */
  zebraOn() {
    this.set({ zebra: true })
  }

  /** Played: the seam changes kind. */
  blendTo(blend: Blend) {
    this.set({ blend })
  }

  /** Played: the blind test turns to a sample, and with `reveal` says which joint it is. */
  showSample(sample: number, reveal = false) {
    this.set({ sample, guess: null, reveal })
  }

  /** Played: the blind test turns to the sample that has `blend` and names it. */
  revealSample(blend: Blend) {
    this.showSample(this.state.order.indexOf(blend), true)
  }

  /** Played: the fillet grows or shrinks to `r`. */
  radiusTo(r: number, ms = 900) {
    const g = this.gen
    const from = this.state.radius
    this.v.tweens.run(ms, (k) => g === this.gen && this.set({ radius: Math.round(from + (r - from) * k) }), { tag: "radius" })
  }

  /** Played: the camera swings `deg` about the vertical from the key view (and rises by `lift`), and the stripes flow. */
  orbit(deg: number, lift = 0, ms = 1300) {
    this.v.flyTo(this.around(deg, lift), KEY_TARGET.clone(), ms)
  }

  // ------------------------------------------------------------ actions (the learner's)

  setZebra(zebra: boolean) {
    this.set({ zebra, toggled: true })
  }

  setBlend(blend: Blend) {
    const patch: Partial<ZebraState> = { blend }
    patch[`seen${blend}`] = true
    this.set(patch)
  }

  /** The learner turns to a sample: the test is blind again. */
  setSample(sample: number) {
    this.showSample(sample)
  }

  /** Blind test: claim the sample on screen is G2. */
  guess() {
    const s = this.state
    this.set({ guess: s.sample, guessedRight: s.guessedRight || s.order[s.sample] === "G2" })
  }

  /** The learner's fillet size: a demo still changing it stops. */
  setRadius(radius: number) {
    this.v.tweens.cancel("radius")
    this.set({ radius: Math.round(THREE.MathUtils.clamp(radius, RADIUS.min, RADIUS.max)), radiusChanged: true })
  }

  setFreq(freq: number) {
    this.set({ freq })
  }

  resetView() {
    this.v.flyTo(this.around(0), KEY_TARGET.clone(), 700)
  }

  shownBlend(): Blend {
    const s = this.state
    return s.step === 4 ? s.order[s.sample] : s.blend
  }

  /** The key view turned `deg` about the vertical through the target and raised by `lift`; a phone's narrow view stands back. */
  private around(deg: number, lift = 0) {
    const back = this.v.renderer.domElement.clientWidth < 600 ? 1.3 : 1
    const off = KEY_POS.clone().sub(KEY_TARGET).applyAxisAngle(new THREE.Vector3(0, 0, 1), THREE.MathUtils.degToRad(deg))
    off.z += lift
    return KEY_TARGET.clone().add(off.multiplyScalar(back))
  }

  private viewDir() {
    return this.v.camera.position.clone().sub(this.v.controls.target).normalize()
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    this.clear(this.body)
    this.clear(this.marks)
    const u = this.zebraMat.uniforms
    ;(u.uA.value as THREE.Color).copy(tk.defined)
    ;(u.uB.value as THREE.Color).copy(tk.bg)
    u.uFreq.value = s.freq

    const blend = this.shownBlend()
    if (!blendFits(blend, s.radius)) {
      // Too long for the side face: no surface to show, only the sharp shoulder it was meant to blend.
      for (const pc of section("G0", s.radius)) {
        const m = face(sweptPatch(pc), kit, { feature: "surface", edges: false })
        m.material = kit.ghost
        this.body.add(m)
      }
      for (const p of [[-TOP, 0], [0, 0], [0, -SIDE]] as V2[]) this.body.add(edgeLine(sweepLine(p), kit, true))
      this.marks.add(
        label(
          t("过渡太长：G2 混接超出了侧面，做不出来", "Too long: the G2 blend runs off the side face, so it can't be built"),
          place([-10, -10], -HALF_Y * 0.2),
          "border-destructive text-destructive font-sans",
        ),
      )
      this.v.invalidate()
      return
    }

    const pieces = section(blend, s.radius)
    pieces.forEach((pc, i) => {
      const g = sweptPatch(pc)
      const m = face(g, kit, { feature: "surface", role: pieces.length === 3 && i === 1 ? "highlight" : "model", edges: false })
      if (s.zebra) m.material = this.zebraMat
      this.body.add(m)
    })
    // Boundaries: outer edges, and the seams between pieces (tangent edges are drawn soft).
    const first = pieces[0][0].p
    const last = pieces[pieces.length - 1][pieces[pieces.length - 1].length - 1].p
    this.body.add(edgeLine(sweepLine(first), kit), edgeLine(sweepLine(last), kit))
    for (let i = 0; i < pieces.length - 1; i++) {
      const seam = pieces[i][pieces[i].length - 1].p
      this.body.add(edgeLine(sweepLine(seam), kit, blend !== "G0"))
    }
    for (const yEnd of [0, 1]) {
      const all = pieces.flat()
      const q = new THREE.Quaternion().setFromAxisAngle(AXIS, (yEnd ? HALF_Y : -HALF_Y) / RHO)
      const pts = all.map((x) => new THREE.Vector3(x.p[0], 0, x.p[1]).sub(CENTRE).applyQuaternion(q).add(CENTRE))
      this.body.add(edgeLine(pts, kit))
    }

    this.v.invalidate()
  }

  dispose() {
    this.v.showGrid(true)
    super.dispose()
    this.zebraMat.dispose()
  }
}
