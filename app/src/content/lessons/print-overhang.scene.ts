import * as THREE from "three"
import { edges, label, line, tag } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { ARM_Z, BRIDGE, LIMIT, REACH, UPRIGHT_AREA, bridged, needsSupport, place, slopeFoot, supportArea, type Orientation, type Placed } from "./print-overhang.part"
import { LessonScene } from "./scene"

/**
 * 4.1.1–4.1.2 「3D 打印：悬垂与摆放方向」: a T bracket on the build plate.
 * Faces are coloured by overhang angle against the build direction (45° for
 * FDM, a rule of thumb); the layers are printed up to where the left arm
 * hangs in the air; a slope steeper or flatter than 45°, a bridge too long, an
 * orientation that needs a lot of support, a pull across the layers and a
 * chamfer too flat are each drawn failing.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's starting point
 * from scratch, so the lesson can jump back as well as on; demo tweens stop writing once another step
 * has been entered (`gen`), and the learner's own controls cancel the demo of the same quantity.
 */
export type PrintState = {
  step: number
  rotX: number
  rotY: number
  /** Overhang angle of each arm's underside, degrees: 90 is flat (the left arm), 45 the right arm's chamfer. */
  slopeL: number
  slopeR: number
  /** The bridge step: a post under the left arm, leaving this span (mm); null = no post. */
  span: number | null
  threshold: number
  showOverhang: boolean
  /** Printed height shown in the layer preview, mm (≥ part height = finished). */
  progress: number
  /** Strength step: the upright is being pulled (a crack shows when the pull runs across the layers). */
  pulled: boolean
  /** What the learner did themselves (the demo doesn't count). */
  reachedLedge: boolean
  triedThreshold: boolean
  turned: boolean
}

/** Drawn layer spacing: 2 mm so the lines read on screen (real FDM layers are about 0.1–0.3 mm). */
export const LAYER = 2
export const FULL = 50
/** Height of the left arm's underside in the upright part. */
export const LEDGE_Z = ARM_Z

export const orientationOf = (s: PrintState): Orientation => ({ rotX: s.rotX, rotY: s.rotY, slopeL: s.slopeL, slopeR: s.slopeR, span: s.span })
export const areaOf = (s: PrintState) => supportArea(orientationOf(s), s.threshold)
export const loadAcrossOf = (s: PrintState) => place(orientationOf(s)).loadAcross

export const PRESETS = {
  upright: { rotX: 0, rotY: 0 },
  flipped: { rotX: 0, rotY: 180 },
  side: { rotX: 90, rotY: 180 },
} as const
export type PresetId = keyof typeof PRESETS

export const presetOf = (s: PrintState): PresetId | null =>
  (Object.keys(PRESETS) as PresetId[]).find((k) => PRESETS[k].rotX === s.rotX && PRESETS[k].rotY === s.rotY) ?? null

// ------------------------------------------------------------ failures (the panel and the scene agree)

/** A slope steeper than the rule of thumb (and, when the threshold was raised past it, one the check lets through). */
export const slopeTooFlat = (deg: number) => deg > LIMIT + 0.5
/** A bridge longer than the rule of thumb sags in the middle. */
export const bridgeTooLong = (s: PrintState) => s.span !== null && s.span > BRIDGE
/** An orientation that needs a lot of support: more than twice what upright needs. */
export const tooMuchSupport = (s: PrintState) => areaOf(s) > 2 * UPRIGHT_AREA
/** The pull runs across the layers. */
export const pullAcross = (s: PrintState) => loadAcrossOf(s) > 0.7

const initial = (): PrintState => ({
  step: 0,
  rotX: 0,
  rotY: 0,
  slopeL: 90,
  slopeR: 45,
  span: null,
  threshold: 45,
  showOverhang: false,
  progress: 6,
  pulled: false,
  reachedLedge: false,
  triedThreshold: false,
  turned: false,
})

const FAIL = "border-destructive text-destructive font-sans"
const TAGS = ["progress", "slopeL", "slopeR", "span", "turn"]

export class PrintScene extends LessonScene<PrintState> {
  private part = new THREE.Group()
  private extras = new THREE.Group()
  private mat: THREE.MeshStandardMaterial
  private badMat = new THREE.MeshBasicMaterial()
  private uCut = { value: new THREE.Color() }
  private clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), FULL)
  private ray = new THREE.Raycaster()
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: PrintState) => void) {
    super(v, emit, initial())
    v.setGrid(80, 5)
    // Per-face colours come from the theme tokens (see render); the material only multiplies them.
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    // Inside faces seen through the layer-preview cut are painted flat, like the kit's section view.
    this.mat.onBeforeCompile = (shader) => {
      shader.uniforms.uCutColor = this.uCut
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform vec3 uCutColor;")
        .replace("#include <opaque_fragment>", "#include <opaque_fragment>\nif (!gl_FrontFacing) gl_FragColor = vec4(uCutColor, 1.0);")
    }
    this.mat.customProgramCacheKey = () => "ft-print-cut"
    this.own(() => {
      this.mat.dispose()
      this.badMat.dispose()
    })
    this.root.add(this.part, this.extras)
    this.root.add(label(t("打印平台", "Build plate"), new THREE.Vector3(42, -26, 0), "border-transparent bg-transparent font-sans text-faint-foreground"))
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played lessons jump back as well as on).
    this.gen++
    for (const tg of TAGS) this.v.tweens.cancel(tg)
    const s = this.state
    const next: PrintState = { ...initial(), step, reachedLedge: s.reachedLedge, triedThreshold: s.triedThreshold, turned: s.turned }
    if (step >= 1) next.progress = FULL + 100
    // The overhang step colours the faces as it speaks; the steps after it start coloured.
    if (step >= 2) next.showOverhang = true
    if (step === 4) Object.assign(next, PRESETS.flipped)
    this.set(next)
    // Layers are seen from above; overhangs from just below the arms, so faces that point down show.
    if (step === 0) this.v.flyTo(new THREE.Vector3(98, -172, 92), new THREE.Vector3(-4, 0, 24), 800)
    else if (step === 4) this.v.flyTo(new THREE.Vector3(120, -215, 135), new THREE.Vector3(-6, 0, 22), 800)
    else this.v.flyTo(new THREE.Vector3(35, -245, 6), new THREE.Vector3(-4, 0, 28), 800)
  }

  // ------------------------------------------------------------ played (the demo of each step)

  /** Played: print up to `h`. */
  printTo(h: number, ms: number) {
    this.tween("progress", this.state.progress, h, ms, (v) => ({ progress: v }))
  }

  /** Played: colour the faces by their overhang angle. */
  reveal() {
    this.set({ showOverhang: true })
  }

  /** Played: tilt the right slope past the rule of thumb and back. */
  tiltRight(peak = 62, ms = 2200) {
    const g = this.gen
    const from = this.state.slopeR
    this.v.tweens.run(ms, (k) => {
      if (g !== this.gen) return
      this.set({ slopeR: Math.round(from + (peak - from) * Math.sin(Math.PI * k)) })
    }, { tag: "slopeR" })
  }

  /** Played: a post goes under the left arm's end. */
  addPost(span: number) {
    this.set({ span })
  }

  /** Played: the post moves, the span with it. */
  spanTo(span: number, ms = 1100) {
    this.tween("span", this.state.span ?? span, span, ms, (v) => ({ span: v }))
  }

  /** Played: turn the part to an orientation. */
  turnTo(o: { rotX: number; rotY: number }, ms = 1100) {
    const g = this.gen
    const from = { rotX: this.state.rotX, rotY: this.state.rotY }
    this.v.tweens.run(ms, (k) => {
      if (g !== this.gen) return
      this.set({ rotX: Math.round(from.rotX + (o.rotX - from.rotX) * k), rotY: Math.round(from.rotY + (o.rotY - from.rotY) * k) })
    }, { tag: "turn" })
  }

  /** Played: the upright is pulled. */
  pull() {
    this.set({ pulled: true })
  }

  /** Played: the left arm's flat underside turns into a slope. */
  chamferTo(deg: number, ms = 1300) {
    this.tween("slopeL", this.state.slopeL, deg, ms, (v) => ({ slopeL: v }))
  }

  private tween(tg: string, from: number, to: number, ms: number, patch: (v: number) => Partial<PrintState>) {
    const g = this.gen
    this.v.tweens.run(ms, (k) => {
      if (g !== this.gen) return
      this.set(patch(Math.round(from + (to - from) * k)))
    }, { tag: tg })
  }

  // ------------------------------------------------------------ the learner's controls (each stops the demo of the same quantity)

  setProgress(h: number) {
    this.v.tweens.cancel("progress")
    this.set({ progress: h, reachedLedge: this.state.reachedLedge || (h > LEDGE_Z && h < FULL) })
  }

  setThreshold(v: number) {
    this.set({ threshold: v, triedThreshold: this.state.triedThreshold || v !== 45 })
  }

  setSlopeR(deg: number) {
    this.v.tweens.cancel("slopeR")
    this.set({ slopeR: deg })
  }

  setSlopeL(deg: number) {
    this.v.tweens.cancel("slopeL")
    this.set({ slopeL: deg })
  }

  setSpan(mm: number) {
    this.v.tweens.cancel("span")
    this.set({ span: mm })
  }

  setRotation(patch: { rotX?: number; rotY?: number }) {
    this.v.tweens.cancel("turn")
    this.set({ ...patch, turned: true })
  }

  preset(id: PresetId) {
    this.v.tweens.cancel("turn")
    this.set({ ...PRESETS[id], pulled: true })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const tk = this.v.tokens
    const p = place(orientationOf(s))
    this.uCut.value.copy(tk.cut)
    this.badMat.color.copy(tk.bad)

    // Colour every triangle: resting grey, warming towards the warning tone near the limit, full warning past it.
    // A bridge is the exception: short, it is spanned; too long, it sags.
    const n = p.alpha.length
    const prev = p.geo.getAttribute("color") as THREE.BufferAttribute | undefined
    const colors = prev ? (prev.array as Float32Array) : new Float32Array(n * 9)
    const c = new THREE.Color()
    for (let i = 0; i < n; i++) {
      let k = 0
      if (s.showOverhang && !p.onPlate[i] && !bridged(p, i)) {
        if (needsSupport(p, i, s.threshold)) k = 1
        else if (p.alpha[i] > s.threshold - 15) k = 0.35 * ((p.alpha[i] - (s.threshold - 15)) / 15)
      }
      c.copy(tk.model).lerp(tk.modified, k)
      for (let j = 0; j < 3; j++) colors.set([c.r, c.g, c.b], i * 9 + j * 3)
    }
    if (prev) prev.needsUpdate = true
    else p.geo.setAttribute("color", new THREE.BufferAttribute(colors, 3))

    const top = Math.min(s.progress, p.height + 0.01)
    const cutting = s.progress < p.height
    this.clip.constant = top
    if (cutting !== !!this.mat.clippingPlanes) {
      this.mat.clippingPlanes = cutting ? [this.clip] : null
      this.mat.side = cutting ? THREE.DoubleSide : THREE.FrontSide
      this.mat.needsUpdate = true
    }

    this.clear(this.part)
    const mesh = new THREE.Mesh(p.geo, this.mat)
    if (!cutting) mesh.add(edges(p.geo, kit, 20))
    this.part.add(mesh)

    this.clear(this.extras)
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(p.matrix)
    if (s.step === 0 || s.step === 4) this.extras.add(this.layers(p, top, cutting))
    if (s.step === 0) {
      if (cutting) {
        const contour = this.slice(p, top - 0.01)
        for (let i = 0; i < contour.length; i += 2) this.extras.add(line([contour[i], contour[i + 1]], kit.sketch))
      }
      // Past the left arm's underside: its first layer went down into the air.
      if (top > LEDGE_Z) {
        this.extras.add(this.droop(p))
        const msg = t("左边下面是空的：挤出的线垂下去了", "Nothing under the left side: the lines sag")
        this.extras.add(label(msg, new THREE.Vector3(-12, -14, 15), FAIL))
      }
    }
    if (s.showOverhang && !cutting && s.step !== 4) this.extras.add(this.supports(p, s.threshold, mesh))

    // The overhang step: the angles named, and a slope past the rule of thumb.
    if (s.step === 1 && s.showOverhang) {
      const zr = slopeFoot(s.slopeR)
      this.extras.add(
        tag("0°", at(-8, -12, 12)),
        tag("90°", at(-19, -12, ARM_Z)),
        tag(`${s.slopeR}°`, at(8 + REACH / 2, -12, (zr + ARM_Z) / 2)),
      )
      if (slopeTooFlat(s.slopeR)) {
        const msg =
          s.slopeR > s.threshold + 0.5
            ? t(`${s.slopeR}°：超过约 ${LIMIT}°，不加支撑会垂下去`, `${s.slopeR}°: past about ${LIMIT}°, it sags without support`)
            : t(`检查放过了 ${s.slopeR}°，可超过约 ${LIMIT}° 照样会垂`, `The check lets ${s.slopeR}° through, but past about ${LIMIT}° it still sags`)
        this.extras.add(label(msg, at(20, -12, 6), FAIL))
      }
    }

    // The bridge step: the span named; too long, the strands sag in the middle.
    if (s.step === 2 && s.span !== null) {
      const x = -8 - s.span / 2
      if (bridgeTooLong(s)) {
        this.extras.add(this.sag(p, s.span))
        this.extras.add(label(t(`跨度 ${s.span} mm：超过约 ${BRIDGE} mm，中间垂下去了`, `${s.span} mm span: past about ${BRIDGE} mm, it sags in the middle`), at(x, -12, 24), FAIL))
      } else this.extras.add(tag(t(`桥接 ${s.span} mm`, `Bridge ${s.span} mm`), at(x, -12, ARM_Z - 3)))
    }

    // The orientation step: an orientation that needs far more support than upright.
    if (s.step === 3 && tooMuchSupport(s)) {
      const a = areaOf(s)
      const msg = t(`要撑 ${a} mm²，是立放的 ${(a / UPRIGHT_AREA).toFixed(1)} 倍`, `${a} mm² of support, ${(a / UPRIGHT_AREA).toFixed(1)}× upright`)
      this.extras.add(label(msg, new THREE.Vector3(0, -30, p.height + 8), FAIL))
    }

    // The strength step: the pull, and the crack when it runs across the layers.
    if (s.step === 4) {
      this.extras.add(...this.load(p))
      if (s.pulled && pullAcross(s)) {
        this.extras.add(this.crack(p))
        this.extras.add(label(t("拉力跨过层线：沿层缝裂开", "Pulled across the layers: it splits along one"), at(-8, -12, 10).add(new THREE.Vector3(-30, 0, 0)), FAIL))
      }
    }

    // The design step: the left slope, still too flat while past the rule of thumb.
    if (s.step === 5) {
      const zl = slopeFoot(s.slopeL)
      this.extras.add(tag(`${s.slopeL}°`, at(-8 - REACH / 2, -12, (zl + ARM_Z) / 2)))
      // Flat (90°) is where the step starts; a slope that is there but still too flat fails.
      if (slopeTooFlat(s.slopeL) && s.slopeL < 90) {
        this.extras.add(label(t(`${s.slopeL}°：还是超过约 ${LIMIT}°，要加支撑`, `${s.slopeL}°: still past about ${LIMIT}°, needs support`), at(-20, -12, 6), FAIL))
      }
    }
    this.v.invalidate()
  }

  /** Layer lines: the part sliced every LAYER mm up to `top`. */
  private layers(p: Placed, top: number, cutting: boolean) {
    const pts: THREE.Vector3[] = []
    for (let z = LAYER; z < (cutting ? top : p.height); z += LAYER) pts.push(...this.slice(p, z))
    const g = new THREE.BufferGeometry().setFromPoints(pts)
    const l = new THREE.LineSegments(g, this.v.kit.edgeSoft)
    l.raycast = () => {}
    return l
  }

  /** Segments where the plane at height z cuts the mesh (pairs of points). */
  private slice(p: Placed, z: number) {
    const pos = p.geo.getAttribute("position")
    const out: THREE.Vector3[] = []
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
    for (let i = 0; i < pos.count; i += 3) {
      for (let j = 0; j < 3; j++) v[j].fromBufferAttribute(pos, i + j)
      const hits: THREE.Vector3[] = []
      for (let j = 0; j < 3; j++) {
        const a = v[j]
        const b = v[(j + 1) % 3]
        if ((a.z - z) * (b.z - z) < 0) hits.push(a.clone().lerp(b, (z - a.z) / (b.z - a.z)))
      }
      if (hits.length === 2) out.push(...hits)
    }
    return out
  }

  /** Support sketch: vertical lines from each overhanging face down to the plate or the part below (a bridge has none). */
  private supports(p: Placed, threshold: number, mesh: THREE.Mesh) {
    const pos = p.geo.getAttribute("position")
    const out: THREE.Vector3[] = []
    const a = new THREE.Vector3()
    const b = new THREE.Vector3()
    const c = new THREE.Vector3()
    const down = new THREE.Vector3(0, 0, -1)
    mesh.updateMatrixWorld()
    for (let i = 0; i < p.alpha.length; i++) {
      if (!needsSupport(p, i, threshold) || p.bridge[i]) continue
      a.fromBufferAttribute(pos, i * 3)
      b.fromBufferAttribute(pos, i * 3 + 1)
      c.fromBufferAttribute(pos, i * 3 + 2)
      const m = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 4))
      for (let u = 0; u <= m; u++) {
        for (let w = 0; w + u <= m; w++) {
          const q = a.clone().multiplyScalar(1 - (u + w) / m).addScaledVector(b, u / m).addScaledVector(c, w / m)
          this.ray.set(q.clone().addScaledVector(down, 0.05), down)
          const hit = this.ray.intersectObject(mesh, false)[0]
          out.push(q, hit ? hit.point : q.clone().setZ(0))
        }
      }
    }
    const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(out), this.v.kit.edgeSoft)
    l.raycast = () => {}
    const g = new THREE.Group()
    g.add(l)
    return g
  }

  /** Strands of the left arm's first layer, hanging from the stem into the air (upright, the layer step). */
  private droop(p: Placed) {
    const g = new THREE.Group()
    for (const y of [-11, -6, -1, 4, 9]) {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 12; i++) {
        const u = i / 12
        pts.push(new THREE.Vector3(-8.2 - 18 * u, y, ARM_Z - 0.9 - 17 * u * u).applyMatrix4(p.matrix))
      }
      g.add(this.strand(pts))
    }
    return g
  }

  /** Strands across a bridge too long, sagging in the middle (deeper the longer the span). */
  private sag(p: Placed, span: number) {
    const g = new THREE.Group()
    const depth = Math.min(9, 1.5 + 0.6 * (span - BRIDGE))
    for (const y of [-10, -5, 0, 5, 10]) {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i <= 12; i++) {
        const u = i / 12
        pts.push(new THREE.Vector3(-8 - span * u, y, ARM_Z - 0.9 - depth * 4 * u * (1 - u)).applyMatrix4(p.matrix))
      }
      g.add(this.strand(pts))
    }
    return g
  }

  /** A crack around the stem along a layer line (part frame z = 10: a layer line upright and upside down). */
  private crack(p: Placed) {
    const z = 10
    const ring: [number, number][] = [
      [-8.4, -12.4],
      [8.4, -12.4],
      [8.4, 12.4],
      [-8.4, 12.4],
    ]
    const pts: THREE.Vector3[] = []
    for (let e = 0; e < 4; e++) {
      const [x0, y0] = ring[e]
      const [x1, y1] = ring[(e + 1) % 4]
      for (let i = 0; i < 6; i++) {
        const u = i / 6
        pts.push(new THREE.Vector3(x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, z + (i % 2 ? 0.6 : -0.6)).applyMatrix4(p.matrix))
      }
    }
    pts.push(pts[0].clone())
    return this.strand(pts, 0.5, false)
  }

  private strand(pts: THREE.Vector3[], r = 0.5, smooth = true) {
    const curve = smooth ? new THREE.CatmullRomCurve3(pts) : new THREE.CatmullRomCurve3(pts, false, "catmullrom", 0)
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * 4, r, 6, false), this.badMat)
    m.raycast = () => {}
    return m
  }

  /** The service load: the stem is pulled along its own axis. */
  private load(p: Placed) {
    const kit = this.v.kit
    const from = new THREE.Vector3(0, 0, 0).applyMatrix4(p.matrix)
    const to = new THREE.Vector3(0, 0, -26).applyMatrix4(p.matrix)
    const dir = to.clone().sub(from).normalize()
    const side = Math.abs(dir.z) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)
    const wing = side.clone().cross(dir).normalize().multiplyScalar(3)
    const back = to.clone().addScaledVector(dir, -5)
    return [
      line([from, to], kit.sketch),
      line([back.clone().add(wing), to, back.clone().sub(wing)], kit.sketch),
      label(t("拉力", "Pull"), to.clone().addScaledVector(dir, 6), "border-primary text-primary font-sans"),
    ]
  }
}
