import * as THREE from "three"
import type { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { label } from "@/three/build"
import type { V2 } from "@/three/geom"
import { ease } from "@/three/tween"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"
import { comb, dotMesh, fixedDot, onTop, poly, thin } from "./nurbs-curves.draw"
import type { CurveSample } from "./nurbs-curves.nurbs"
import { DIGITIZED, ORIGINAL, ORIGINAL_INFLECTIONS, ORIGINAL_SAMPLES, POINTS, TOL, fewest, fitToTolerance, ok, rebuild } from "./curve-rebuild.data"

/**
 * 5.1.2 「曲线质量与重建」: a hand-digitized profile (46 points, a few tenths of a millimetre of
 * error each) and the wobbly curve through them. Rebuild it with a point count and a degree; a
 * deviation plot under the curve (exaggerated) shows how far the rebuild strays, against the
 * tolerance band; the comb shows whether the noise came back. Last, fitting to a tolerance.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, so the lesson can jump back as well as on. The demos (`countTo`, `degreeTo`, `tolTo`) step
 * the point count with the step's `gen` and record nothing; the learner's own controls stop a demo
 * still counting. Failures are drawn once the count lands: too few points (out of tolerance), and
 * inflections (too many points, or a tolerance tighter than the data).
 */
export type RebuildDegree = 3 | 5

export type RebuildState = {
  step: number
  count: number
  degree: RebuildDegree
  /** Tolerance in the fit-to-tolerance step (mm). */
  tol: number
  showComb: boolean
  combScale: number
  dev: number
  inflections: number
  /** A demo is still stepping the point count: failures are judged once it lands. */
  counting: boolean
  // What the learner did themselves (the 试一试 ticks); demos record nothing.
  scaledComb: boolean
  under: boolean
  sawWiggle: boolean
  best: boolean
  triedTight: boolean
}

export const MAX_POINTS = 40
/** The deviation plot is drawn this many times larger than life. */
export const EXAGGERATE = 30
/** Where 「点多了会怎样」 goes, and 「最少的点」 starts: within tolerance, with a string of inflections. */
export const WIGGLY = 30
/** The comb's length at 100 %. */
export const COMB = 520
const BASE_Y = -28
const CLIP = 26
const FAIL = "border-destructive text-destructive font-sans"
/** Failure labels sit inside the arch, clear of the comb (outside) and the deviation plot (below). */
const FAIL_AT: V2 = [6, 18]

const initial = (): RebuildState => {
  const r = rebuild(4, 3)
  return {
    step: 0,
    count: 4,
    degree: 3,
    tol: TOL,
    showComb: false,
    combScale: COMB,
    dev: r.dev,
    inflections: r.inflections,
    counting: false,
    scaledComb: false,
    under: false,
    sawWiggle: false,
    best: false,
    triedTight: false,
  }
}

export class RebuildScene extends LessonScene<RebuildState> {
  private back = new THREE.Group()
  private curves = new THREE.Group()
  private marks = new THREE.Group()
  private dots: CSS2DObject[] = []
  /** Bumped on every enter(): a demo of the step before must not write into this one. */
  private gen = 0
  /** Bumped by every count demo and by the learner's controls: only the latest demo lands. */
  private countToken = 0

  constructor(v: Viewer, emit: (s: RebuildState) => void) {
    super(v, emit, initial())
    v.setGrid(150, 10)
    this.root.add(this.back, this.curves, this.marks)
    for (let i = 0; i < DIGITIZED; i++) {
      // Control points of the rebuild, shown but not dragged: the point count is the lever here.
      const h = fixedDot()
      this.dots.push(h)
      this.root.add(h)
    }
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (played: it can jump back as well as on).
    this.gen++
    this.countToken++
    this.v.tweens.cancel("count")
    const s = this.state
    const count = step === 2 ? fewest(3) : step === 3 ? WIGGLY : step === 4 ? fitToTolerance(3, TOL) : 4
    this.apply({
      ...initial(),
      step,
      count,
      showComb: step >= 1,
      // The learner's comb length is a way of looking, and what they did stays done.
      combScale: s.combScale,
      scaledComb: s.scaledComb,
      under: s.under,
      sawWiggle: s.sawWiggle,
      best: s.best,
      triedTight: s.triedTight,
    })
    this.frame()
  }

  /**
   * Face the sketch plane with the whole drawing in view: the arch with its comb, the deviation plot and
   * its captions, and room under them for the subtitles and the play bar. Fitted to the view's shape, so
   * a narrow view (the course list open, a phone) doesn't cut off the ends of the comb.
   */
  private frame() {
    const cam = this.v.camera
    const tanV = Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)
    const tanH = tanV * cam.aspect
    const [x0, x1, y0, y1] = [-132, 142, -64, 78]
    // A quarter of the height kept clear at the bottom.
    const h = (y1 - y0) / 0.75
    const w = x1 - x0
    const distance = Math.max(h / 2 / tanV, w / 2 / tanH) * 1.05
    this.v.setView("top", { target: new THREE.Vector3((x0 + x1) / 2, y1 - h / 2, 0), distance })
  }

  // ------------------------------------------------------------ played (demos record nothing)

  revealComb() {
    this.set({ showComb: true })
  }

  /** Step the point count one at a time to `n`, the way adding (or removing) points goes. */
  countTo(n: number, ms = 1200) {
    const g = this.gen
    const token = ++this.countToken
    const from = this.state.count
    if (from === n) {
      // Already there: a demo still counting elsewhere stops (its token is stale now).
      this.v.tweens.cancel("count")
      if (this.state.counting) this.apply({ counting: false })
      return
    }
    this.apply({ counting: true })
    this.v.tweens
      .run(
        ms,
        (k) => {
          if (g !== this.gen || token !== this.countToken) return
          const c = Math.round(from + (n - from) * k)
          if (c !== this.state.count) this.apply({ count: c })
        },
        { tag: "count", ease: ease.linear },
      )
      .then(() => {
        if (g !== this.gen || token !== this.countToken) return
        this.apply({ count: n, counting: false })
      })
  }

  /** Same points, another degree. */
  degreeTo(degree: RebuildDegree) {
    this.countToken++
    this.v.tweens.cancel("count")
    this.apply({ degree, count: Math.max(degree + 1, this.state.count), counting: false })
  }

  /** Fitting to a tolerance: the software adds points until the deviation is inside it. */
  tolTo(tol: number) {
    this.apply({ tol })
    this.countTo(fitToTolerance(this.state.degree, tol), 1800)
  }

  // ------------------------------------------------------------ the learner's controls

  setComb(on: boolean) {
    this.set({ showComb: on })
  }

  setCombScale(combScale: number) {
    this.set({ combScale, scaledComb: true })
  }

  setCount(count: number) {
    this.stopDemo()
    this.learn({ count: Math.max(this.state.degree + 1, Math.min(MAX_POINTS, Math.round(count))) })
  }

  setDegree(degree: RebuildDegree) {
    this.stopDemo()
    const s = this.state
    // Fitting to a tolerance: the software picks the count again for the new degree.
    const count = s.step === 4 ? fitToTolerance(degree, s.tol) : Math.max(degree + 1, s.count)
    this.learn({ degree, count })
  }

  setTol(tol: number) {
    this.stopDemo()
    this.learn({ tol, count: fitToTolerance(this.state.degree, tol) })
  }

  /** True when one point fewer would still pass (so the learner knows to keep going). */
  canDropOne() {
    const s = this.state
    return s.count - 1 >= s.degree + 1 && ok(rebuild(s.count - 1, s.degree))
  }

  minimum() {
    return fewest(this.state.degree)
  }

  private stopDemo() {
    this.countToken++
    this.v.tweens.cancel("count")
  }

  /** A demo's change: the measurements follow, the learner's ticks don't. */
  private apply(patch: Partial<RebuildState>) {
    const next = { ...this.state, ...patch }
    const r = rebuild(next.count, next.degree)
    this.set({ ...patch, dev: r.dev, inflections: r.inflections })
  }

  /** The learner's change: measured, and ticked off where it does what the step's 试一试 asks. */
  private learn(patch: Partial<RebuildState>) {
    const s = this.state
    const next = { ...s, ...patch }
    const r = rebuild(next.count, next.degree)
    // 刚好进公差: this count is inside, one fewer is not.
    const justIn = r.dev < TOL && (next.count - 1 < next.degree + 1 || rebuild(next.count - 1, next.degree).dev >= TOL)
    this.apply({
      ...patch,
      counting: false,
      under: s.under || (next.step === 1 && justIn),
      sawWiggle: s.sawWiggle || (next.step === 2 && r.inflections >= 2),
      best: s.best || (next.step === 3 && ok(r) && next.count === fewest(next.degree)),
      triedTight: s.triedTight || (next.step === 4 && next.tol <= 0.1),
    })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    this.clear(this.back)
    this.clear(this.curves)
    this.clear(this.marks)
    const muted = "border-transparent bg-transparent font-sans text-muted-foreground"

    for (const p of POINTS) this.back.add(dotMesh(onTop(0.3)(p), 0.75, kit.modelDark))

    if (s.step === 0) {
      this.curves.add(poly(ORIGINAL.pts, kit.construction, onTop(0.2)))
      this.curves.add(poly(ORIGINAL_SAMPLES.map((q) => q.p), kit.sketchDefined, onTop(0.4)))
      this.marks.add(label(t(`描出来的 ${DIGITIZED} 个点`, `${DIGITIZED} digitized points`), onTop(1)([0, -6]), muted))
      if (s.showComb) {
        this.curves.add(comb(ORIGINAL_SAMPLES, s.combScale, kit, { maxTooth: 28 }))
        // The traced curve fails as it is: every point's error became a turn the design never had.
        for (const p of flips(ORIGINAL_SAMPLES)) this.marks.add(dotMesh(onTop(0.9)(p), 1.3, kit.modified))
        this.marks.add(label(t(`${ORIGINAL_INFLECTIONS} 个拐点：曲线穿过了每个描点的误差`, `${ORIGINAL_INFLECTIONS} inflections: the curve passes through every point's error`), onTop(1)(FAIL_AT), FAIL))
      }
      for (const d of this.dots) d.visible = false
      this.v.invalidate()
      return
    }

    const r = rebuild(s.count, s.degree)
    const tol = s.step === 4 ? s.tol : TOL
    // The original, thin, for reference; the rebuild on top.
    this.back.add(thin(ORIGINAL_SAMPLES.map((q) => q.p), kit.edgeSoft, onTop(0.1)))
    this.curves.add(poly(r.curve.pts, kit.construction, onTop(0.2)))
    this.curves.add(poly(r.samples.map((q) => q.p), kit.sketchDefined, onTop(0.4)))
    if (s.showComb) this.curves.add(comb(r.samples, s.combScale, kit, { maxTooth: 28 }))
    this.dots.forEach((d, i) => {
      d.visible = i < r.curve.pts.length
      if (!d.visible) return
      const p = r.curve.pts[i]
      d.position.set(p[0], p[1], 1)
    })

    this.renderDeviation(r.devs, r.dev, r.worst, tol)
    for (const p of flips(r.samples)) this.marks.add(dotMesh(onTop(0.9)(p), 1.3, kit.modified))

    // What went wrong, once a demo still counting has landed.
    if (!s.counting) {
      const fails: string[] = []
      if (r.dev >= tol) fails.push(t("点太少：偏差超出公差，跟不上原曲线", "Too few points: out of tolerance, it can't follow the original"))
      if (r.inflections > 0)
        fails.push(
          s.step === 4
            ? t(`${r.inflections} 个拐点：公差比数据误差还紧，在描噪声`, `${r.inflections} inflections: a tolerance tighter than the data traces the noise`)
            : t(`${r.inflections} 个拐点：点太多，曲线在贴描点的误差`, `${r.inflections} inflections: too many points, it follows the errors`),
        )
      fails.forEach((msg, i) => this.marks.add(label(msg, onTop(1)([FAIL_AT[0], FAIL_AT[1] - i * 9]), FAIL)))
    }
    this.v.invalidate()
  }

  /** The deviation along the curve, plotted under it at EXAGGERATE ×, with the tolerance band. */
  private renderDeviation(devs: { p: V2; d: number }[], dev: number, worst: V2, tol: number) {
    const kit = this.v.kit
    const x0 = devs[0].p[0]
    const x1 = devs[devs.length - 1].p[0]
    const band = tol * EXAGGERATE
    this.back.add(thin([[x0, BASE_Y], [x1, BASE_Y]], kit.edgeSoft, onTop(0.1)))
    for (const y of [BASE_Y + band, BASE_Y - band])
      this.back.add(
        poly(
          [
            [x0, y],
            [x1, y],
          ],
          kit.construction,
          onTop(0.2),
        ),
      )
    const clip = (d: number) => Math.max(-CLIP, Math.min(CLIP, d * EXAGGERATE))
    this.curves.add(poly(devs.map((q) => [q.p[0], BASE_Y + clip(q.d)] as V2), kit.dimension, onTop(0.5)))
    const muted = "border-transparent bg-transparent font-sans text-muted-foreground"
    const caption = label(t(`偏差图（放大 ${EXAGGERATE} 倍）`, `Deviation (× ${EXAGGERATE})`), onTop(1)([x0, BASE_Y - CLIP - 3]), muted)
    caption.center.set(0, 0)
    this.marks.add(caption)
    const bandLabel = label(t(`公差带 ± ${tol} mm`, `Tolerance ± ${tol} mm`), onTop(1)([x1, BASE_Y - CLIP - 3]), muted)
    bandLabel.center.set(1, 0)
    this.marks.add(bandLabel)
    // The worst place: on the curve and on the plot.
    const w = devs.find((q) => q.p === worst) ?? devs[0]
    const tone = dev < tol ? "border-success text-success" : "border-warning text-warning"
    this.marks.add(dotMesh(onTop(0.9)([worst[0], BASE_Y + clip(w.d)]), 1.4, kit.modelDark))
    this.marks.add(dotMesh(onTop(0.9)(worst), 1.4, kit.modelDark))
    const tag = label(t(`最大 ${dev.toFixed(2)} mm`, `Max ${dev.toFixed(2)} mm`), onTop(1)([worst[0], worst[1] - 9]), tone)
    this.marks.add(tag)
  }
}

/** Where the comb switches sides: the same sign changes `countInflections` counts, one dot each. */
function flips(smp: CurveSample[], eps = 2e-4): V2[] {
  let sign = 0
  const out: V2[] = []
  for (const q of smp) {
    const s = q.k > eps ? 1 : q.k < -eps ? -1 : 0
    if (!s) continue
    if (sign && s !== sign) out.push(q.p)
    sign = s
  }
  return out
}
