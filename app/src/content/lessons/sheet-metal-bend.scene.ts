import * as THREE from "three"
import { LineMaterial } from "three/addons/lines/LineMaterial.js"
import { edgeLine, edges, face, label, line, linearDim } from "@/three/build"
import type { Viewer } from "@/three/viewer"
import { t } from "@/lib/i18n"
import { LessonScene } from "./scene"

/**
 * 4.3.1–4.3.3 「钣金：折弯、K 因子与展开」: an L bracket bent up from a
 * flat blank. The base flange lies on the top plane; the bend has inside
 * radius R and the sheet thickness T; the neutral layer sits K·T from the
 * inside surface. Folding conserves the neutral length: the press brake
 * draws material from the flange into the bend, so the flat pattern is
 * a + BA + b at every moment of the animation.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): `enter(step)` rebuilds the step's start from
 * scratch, so the lesson can jump back as well as on; the played methods (`foldTo`, `kSweep`, `rTo`,
 * `showArc`, `showRelief`, `bTo`, `holeTo`) act a step out without counting as the learner's own tries,
 * and the learner's methods stop a demo still moving the same number. Each step has a natural way to go
 * wrong, drawn in the view: R under T cracks the outside, the flat length worked out on the wrong arc,
 * a partial flange without reliefs tears, a flange under 4T can't be bent, a hole too near the bend
 * is pulled oval. The limits are rules of thumb (the lesson says so) from the suppliers it already cites.
 */
export type Arc = "inner" | "neutral" | "outer"

export type SheetState = {
  step: number
  T: number
  R: number
  K: number
  /** Design bend angle, degrees. */
  theta: number
  /** 0 flat … 1 bent to theta. */
  fold: number
  /** Straight lengths of the base flange and the upright flange (tangent line to edge), mm. */
  a: number
  b: number
  /** The flange covers only part of the edge: the bend ends run into unbent material. */
  partial: boolean
  relief: boolean
  /** The bend allowance step: the arc the flat length is worked out along (only the neutral axis is right). */
  arc: Arc
  /** The hole step: the hole's edge this far from the bend's start (its tangent line on the base), mm. */
  hole: number
  // What the learner tried themselves (kept across steps).
  triedFold: boolean
  triedK: boolean
  kHigh: boolean
  triedThin: boolean
  triedArc: boolean
  triedFlat: boolean
  triedRelief: boolean
  triedShort: boolean
  triedHole: boolean
}

/** The steps, by what they're about. */
export const STEP = { sheet: 0, neutral: 1, radius: 2, allowance: 3, flat: 4, relief: 5, flange: 6, hole: 7 } as const

export const WIDTH = { flange: 40, plate: 70 }
/** The hole in the base flange: Ø6. */
export const HOLE_R = 3

/** Bend allowance: neutral-layer length through the bend, BA = π · (R + K·T) · θ / 180. */
export const bendAllowance = (s: Pick<SheetState, "R" | "K" | "T" | "theta">) => (Math.PI * (s.R + s.K * s.T) * s.theta) / 180
export const flatLength = (s: SheetState) => s.a + bendAllowance(s) + s.b

/** The arc length through the bend along the inside surface, the neutral axis or the outside surface. */
export function arcLength(s: Pick<SheetState, "R" | "K" | "T" | "theta">, arc: Arc) {
  const r = arc === "inner" ? s.R : arc === "outer" ? s.R + s.T : s.R + s.K * s.T
  return (Math.PI * r * s.theta) / 180
}

/** Rule of thumb (as the lesson says): an inside radius under one thickness cracks the outside. */
export const cracks = (s: Pick<SheetState, "R" | "T">) => s.R < s.T - 1e-6
/** Rule of thumb from Protolabs (as the lesson says): the straight flange at least 4T. */
export const tooShort = (s: Pick<SheetState, "b" | "T">) => s.b < 4 * s.T - 1e-6

/**
 * How far a hole has to stay from a bend, by two suppliers' rules of thumb (as the lesson cites them):
 * Protolabs 4T, Fictiv 2.5T + R. Measured here from the hole's edge to the bend's start (its tangent
 * line), straight length only, which is the stricter reading. Under both: pulled out of shape.
 */
export function holeRules(s: Pick<SheetState, "T" | "R">) {
  const four = 4 * s.T
  const fictiv = 2.5 * s.T + s.R
  return { four, fictiv, lo: Math.min(four, fictiv), hi: Math.max(four, fictiv) }
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const FAIL = "border-destructive text-destructive font-sans"
const WARN = "border-warning text-warning font-sans"
/** A label hung to the right of the bend: on a narrow screen it would run off the edge, so it moves left and down there. */
const NARROW = "max-lg:-translate-x-1/2 max-lg:translate-y-3"
/** Tween tags: one per number a demo moves. */
const TAGS = ["fold", "k", "r", "b", "hole"]
const TAG: Partial<Record<"T" | "R" | "K" | "b", string>> = { K: "k", R: "r", b: "b" }

const initial = (): SheetState => ({
  step: 0,
  T: 1.5,
  R: 2,
  K: 0.4,
  theta: 90,
  fold: 0,
  a: 40,
  b: 25,
  partial: false,
  relief: false,
  arc: "neutral",
  hole: 10,
  triedFold: false,
  triedK: false,
  kHigh: false,
  triedThin: false,
  triedArc: false,
  triedFlat: false,
  triedRelief: false,
  triedShort: false,
  triedHole: false,
})

export class SheetScene extends LessonScene<SheetState> {
  private body = new THREE.Group()
  private notes = new THREE.Group()
  /** Failure lines (cracks, tears, a stretched hole), in the theme's failure colour. */
  private bad = new LineMaterial({ linewidth: 2.2, worldUnits: false })
  /** Bumped on every enter(): an animation of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: SheetState) => void) {
    super(v, emit, initial())
    v.setGrid(100, 10)
    this.root.add(this.body, this.notes)
    this.own(() => this.bad.dispose())
  }

  enter(step: number) {
    // The step's starting point, rebuilt from scratch (the lesson is played: it can jump back as well as on).
    this.gen++
    for (const tag of TAGS) this.v.tweens.cancel(tag)
    const s = this.state
    const next: SheetState = {
      ...initial(),
      step,
      // What the learner did themselves stays done.
      triedFold: s.triedFold,
      triedK: s.triedK,
      kHigh: s.kHigh,
      triedThin: s.triedThin,
      triedArc: s.triedArc,
      triedFlat: s.triedFlat,
      triedRelief: s.triedRelief,
      triedShort: s.triedShort,
      triedHole: s.triedHole,
    }
    // Step 0 starts flat and is bent by its demo; the flat pattern step starts bent and is unfolded by its demo.
    if (step >= STEP.neutral) next.fold = 1
    if (step >= STEP.relief) next.partial = true
    if (step > STEP.relief) next.relief = true
    this.state = next
    this.set({})

    const v = this.v
    const bend = V(next.a + next.R / 2, -WIDTH.flange / 2, next.T + next.R / 2)
    if (step >= STEP.neutral && step <= STEP.allowance) v.setView("front", { target: bend, distance: 38 })
    else if (step === STEP.flat) v.flyTo(V(70, -110, 150), V(38, 0, 0), 900)
    else if (step === STEP.relief) v.flyTo(V(120, -125, 90), V(38, -10, 6), 900)
    else if (step === STEP.hole) v.flyTo(V(-5, -70, 95), V(36, 0, 6), 900)
    else v.flyTo(V(110, -130, 90), V(32, 0, 10), 900)
  }

  // ------------------------------------------------------------ played (the demo)

  private tween(tag: string, ms: number, fn: (k: number) => void) {
    const g = this.gen
    return this.v.tweens.run(ms, (k) => g === this.gen && fn(k), { tag })
  }

  /** Played: bend (1) or unfold (0) from where it is. */
  foldTo(to: number, ms = 1300) {
    const from = this.state.fold
    this.tween("fold", ms, (k) => this.set({ fold: from + (to - from) * k }))
  }

  /** Played: K swings up to 0.5, down to 0.3 and back, so the neutral axis moves through the thickness. */
  kSweep(ms = 2400) {
    const base = this.state.K
    this.tween("k", ms, (k) => this.set({ K: round(clamp(base + 0.1 * Math.sin(2 * Math.PI * k), 0.25, 0.5), 0.01) }))
  }

  /** Played: the inside radius runs to `r`. */
  rTo(r: number, ms = 1100) {
    const from = this.state.R
    this.tween("r", ms, (k) => this.set({ R: round(from + (r - from) * k, 0.05) }))
  }

  /** Played: work the flat length out along another arc (not counted as the learner's try). */
  showArc(arc: Arc) {
    this.set({ arc })
  }

  /** Played: cut the reliefs (or not). */
  showRelief(relief: boolean) {
    this.set({ relief })
  }

  /** Played: the upright flange's straight length runs to `b`. */
  bTo(b: number, ms = 1100) {
    const from = this.state.b
    this.tween("b", ms, (k) => this.set({ b: Math.round(from + (b - from) * k) }))
  }

  /** Played: the hole slides to `d` from the bend. */
  holeTo(d: number, ms = 1100) {
    const from = this.state.hole
    this.tween("hole", ms, (k) => this.set({ hole: round(from + (d - from) * k, 0.5) }))
  }

  // ------------------------------------------------------------ actions (the learner)

  setFold(fold: number) {
    this.v.tweens.cancel("fold")
    const s = this.state
    this.set({ fold, triedFold: s.triedFold || s.step === STEP.sheet, triedFlat: s.triedFlat || s.step === STEP.flat })
  }

  /** The learner's T, R, K or b: a demo still moving the same number stops. */
  setParam(key: "T" | "R" | "K" | "b", value: number) {
    const tag = TAG[key]
    if (tag) this.v.tweens.cancel(tag)
    this.applyParam(key, value)
  }

  private applyParam(key: "T" | "R" | "K" | "b", value: number) {
    const s = this.state
    const next = { ...s, [key]: value }
    const patch: Partial<SheetState> = { [key]: value }
    if (key === "K") Object.assign(patch, { triedK: true, kHigh: s.kHigh || value >= 0.48 })
    if (key === "b" && tooShort(next)) patch.triedShort = true
    if ((key === "R" || key === "T") && cracks(next)) patch.triedThin = true
    if (key === "T" && next.hole < holeRules(next).lo) patch.triedHole = true
    this.set(patch)
  }

  /** Predict reveal: sweep K up to 0.5 so the flat length visibly grows. */
  raiseK() {
    const from = this.state.K
    this.tween("k", 900, (k) => this.applyParam("K", round(from + (0.5 - from) * k, 0.01)))
  }

  setArc(arc: Arc) {
    this.set({ arc, triedArc: this.state.triedArc || arc !== "neutral" })
  }

  setRelief(relief: boolean) {
    this.set({ relief, triedRelief: this.state.triedRelief || !relief })
  }

  setHole(d: number) {
    this.v.tweens.cancel("hole")
    this.set({ hole: d, triedHole: this.state.triedHole || d < holeRules(this.state).lo })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    this.bad.color.copy(this.v.tokens.bad)
    this.bad.resolution.set(this.v.size.w, this.v.size.h)
    this.clear(this.body)
    this.clear(this.notes)
    const { T, R, K, a, b } = s
    const wf = WIDTH.flange
    const W = s.partial ? WIDTH.plate : wf
    const theta = THREE.MathUtils.degToRad(s.theta)
    const phi = theta * s.fold
    const rn = R + K * T
    // Material not yet drawn into the bend stays on the flange.
    const bStraight = b + rn * (theta - phi)
    const e = R + T
    const short = tooShort(s)
    const hole = s.step === STEP.hole ? holeShape(s) : null

    // Base flange: a plate in XY, thickness along Z; with a partial flange the side lands run on past the bend.
    const base = new THREE.Shape()
    const pts: [number, number][] = []
    const hw = W / 2
    const hf = wf / 2
    if (!s.partial) pts.push([0, -hw], [a, -hw], [a, hw], [0, hw])
    else if (!s.relief) pts.push([0, -hw], [a + e, -hw], [a + e, -hf], [a, -hf], [a, hf], [a + e, hf], [a + e, hw], [0, hw])
    else {
      const wr = T
      const d = 1.5 * T
      pts.push([0, -hw], [a + e, -hw], [a + e, -hf - wr], [a - d, -hf - wr], [a - d, -hf], [a, -hf], [a, hf], [a - d, hf], [a - d, hf + wr], [a + e, hf + wr], [a + e, hw], [0, hw])
    }
    base.moveTo(...pts[0])
    for (const p of pts.slice(1)) base.lineTo(...p)
    base.closePath()
    if (hole) {
      const h = new THREE.Path()
      h.absellipse(hole.cx, 0, hole.rx, hole.ry, 0, Math.PI * 2, true, 0)
      base.holes.push(h)
    }
    const baseGeo = new THREE.ExtrudeGeometry(base, { depth: T, bevelEnabled: false, curveSegments: 24 })
    this.addSolid(baseGeo, "model")

    // Bend + upright flange: one profile in XZ, extruded across the flange width. Too short to bend: a ghost.
    const prof = bendProfile(a, T, R, phi, bStraight)
    const shape = new THREE.Shape(prof.map(([x, z]) => new THREE.Vector2(x, z)))
    const g = new THREE.ExtrudeGeometry(shape, { depth: wf, bevelEnabled: false, curveSegments: 4 })
    g.rotateX(Math.PI / 2)
    g.translate(0, hf, 0)
    this.addSolid(g, short ? "ghost" : s.step === STEP.sheet || s.step === STEP.flat ? "highlight" : "model")

    // Bend lines: the tangent edges of the bend zone, and its centre line on the flat pattern.
    const yEdge = (x: number, z: number) => [V(x, -hf, z), V(x, hf, z)]
    if (phi > 1e-3) {
      const endIn = onArc(a, T, R, phi, R)
      this.notes.add(edgeLine(yEdge(a, T), kit, true), edgeLine(yEdge(endIn[0], endIn[1]), kit, true))
    } else {
      const BA = rn * theta
      const top = T + 0.05
      this.notes.add(line(yEdge(a, top), kit.construction), line(yEdge(a + BA, top), kit.construction))
      this.notes.add(line(yEdge(a + BA / 2, top), kit.path))
      if (s.step >= STEP.flat) {
        this.notes.add(label(t("折弯线", "Bend line"), V(a + BA / 2, hf + 4, top), "font-sans"))
        const L = flatLength(s)
        this.notes.add(linearDim(kit, V(0, -hw, top), V(L, -hw, top), V(0, -1, 0), 10, t(`展开长 ${L.toFixed(2)}`, `Flat length ${L.toFixed(2)}`)))
      }
    }

    // Neutral layer, drawn on the front side face: through the base, the bend and the flange.
    const y = -hf - 0.06
    const cracked = cracks(s) && phi > 0.2
    if (s.step >= STEP.neutral && s.step <= STEP.allowance) {
      const nl: THREE.Vector3[] = [V(0, y, T - K * T), V(a, y, T - K * T)]
      const n = 24
      for (let i = 1; i <= n; i++) {
        const p = onArc(a, T, R, (phi * i) / n, rn)
        nl.push(V(p[0], y, p[1]))
      }
      const end = onArc(a, T, R, phi, rn)
      nl.push(V(end[0] + Math.cos(phi) * bStraight, y, end[1] + Math.sin(phi) * bStraight))
      this.notes.add(line(nl, kit.path))
      const mid = phi / 2
      const lab = (r: number, text: string, cls: string) => {
        const p = onArc(a, T, R, mid, r)
        return label(text, V(p[0], y - 0.5, p[1]), `border-transparent bg-transparent font-sans ${cls}`)
      }
      if ((s.step === STEP.neutral || s.step === STEP.radius) && s.fold > 0.5) {
        const inside = lab(R - 0.3, t("内侧受压", "Inside in compression"), "text-muted-foreground")
        inside.center.set(1, 1)
        this.notes.add(inside)
        if (!cracked) {
          const outside = lab(R + T + 0.3, t("外侧受拉", "Outside in tension"), "text-muted-foreground")
          outside.center.set(0, 0)
          this.notes.add(outside)
        }
      }
      if (s.step === STEP.neutral && s.fold > 0.5) {
        const neutral = label(
          t(`虚线：中性层，距内侧 K·T = ${(K * T).toFixed(2)} mm`, `Dashed: neutral axis, K·T = ${(K * T).toFixed(2)} mm from the inside`),
          V(a - 1, y - 0.5, -1.2),
          "border-transparent bg-transparent font-sans text-primary",
        )
        neutral.center.set(0.5, 0)
        this.notes.add(neutral)
      }
      // The bend allowance: the arc the flat length is worked out along; on the wrong one, by how much it's off.
      if (s.step === STEP.allowance && phi > 0.2) {
        const r = s.arc === "inner" ? R : s.arc === "outer" ? R + T : rn
        const arc: THREE.Vector3[] = []
        for (let i = 0; i <= n; i++) {
          const p = onArc(a, T, R, (phi * i) / n, r)
          arc.push(V(p[0], y - 0.04, p[1]))
        }
        const right = s.arc === "neutral"
        this.notes.add(line(arc, right ? kit.sketch : this.bad))
        const len = arcLength(s, s.arc)
        const off = len - bendAllowance(s)
        const text = right
          ? t(`中性层弧长 = BA = ${len.toFixed(2)} mm`, `Neutral arc = BA = ${len.toFixed(2)} mm`)
          : s.arc === "inner"
            ? t(`按内侧算 ${len.toFixed(2)}：展开短了 ${(-off).toFixed(2)} mm`, `On the inside ${len.toFixed(2)}: the flat is ${(-off).toFixed(2)} mm short`)
            : t(`按外侧算 ${len.toFixed(2)}：展开长了 ${off.toFixed(2)} mm`, `On the outside ${len.toFixed(2)}: the flat is ${off.toFixed(2)} mm long`)
        // Beside its arc: the inside one's name inside the bend, the others outside it.
        const inner = s.arc === "inner"
        const p = onArc(a, T, R, mid, inner ? R - 0.4 : R + T + 0.4)
        const at = label(text, V(p[0], y - 0.5, p[1]), `${right ? "border-primary text-primary font-sans" : FAIL} ${inner ? "" : NARROW}`)
        at.center.set(inner ? 1 : 0, inner ? 1 : 0)
        this.notes.add(at)
      }
    }

    // Too small a radius for the thickness: the outside surface cracks along the bend.
    if (cracked) {
      const outer: THREE.Vector3[] = []
      for (let i = 0; i <= 24; i++) {
        const p = onArc(a, T, R, (phi * i) / 24, R + T)
        outer.push(V(p[0], y - 0.04, p[1]))
      }
      this.notes.add(line(outer, this.bad))
      for (const f of [0.3, 0.5, 0.7]) {
        const p = phi * f
        // A notch into the thickness on the side face, and a ragged line across the width on the outside surface.
        const o = onArc(a, T, R, p, R + T)
        const i = onArc(a, T, R, p, R + T - 0.45 * T)
        this.notes.add(line([V(o[0], y - 0.04, o[1]), V(i[0], y - 0.04, i[1])], this.bad))
        const zig: THREE.Vector3[] = []
        for (let k = 0, yy = -hf; yy <= hf + 1e-6; k++, yy += 2.5) {
          const q = onArc(a, T, R, p + (k % 2 ? 0.035 : -0.035), R + T + 0.04)
          zig.push(V(q[0], yy, q[1]))
        }
        this.notes.add(line(zig, this.bad))
      }
      const p = onArc(a, T, R, phi / 2, R + T + 0.4)
      const crack = label(
        t(`R ${fmt(R)} 小于 T ${fmt(T)}：外侧拉得太狠，开裂`, `R ${fmt(R)} under T ${fmt(T)}: the outside stretches too far and cracks`),
        V(p[0], y - 0.5, p[1]),
        `${FAIL} ${NARROW}`,
      )
      crack.center.set(0, 0)
      this.notes.add(crack)
    }

    // A partial flange without reliefs: the bend's ends tear away from the sheet beside them.
    if (s.partial && !s.relief) {
      for (const sy of [-1, 1]) {
        if (phi > 0.2) {
          const zig: THREE.Vector3[] = []
          const n = 10
          for (let i = 0; i <= n; i++) {
            const p = onArc(a, T, R, (phi * i) / n, R + T / 2)
            zig.push(V(p[0], sy * (hf + (i % 2 ? 0.6 : -0.6)), p[1]))
          }
          this.notes.add(line(zig, this.bad))
        }
        // Above the bend's end, clear of the red line it names.
        this.notes.add(label(t("撕裂 · 鼓包", "Tearing · bulging"), V(a + e, sy * hf, T + R + 5), FAIL))
      }
    }

    // A flange shorter than 4T: it can't span the die, so the bend can't be made.
    if (short) {
      const tipBase = onArc(a, T, R, phi, R + T)
      const msg = t(`法兰 ${b} < 4T = ${fmt(4 * T)}：搭不住下模，折不了`, `Flange ${b} < 4T = ${fmt(4 * T)}: it can't span the die`)
      this.notes.add(label(msg, V(tipBase[0] + 6, -hf, tipBase[1] + b / 2), FAIL))
    }

    // The hole: how far it is from the bend, and pulled oval when it's under both rules.
    if (hole) {
      const top = T + 0.05
      const near = hole.cx + hole.rx
      this.notes.add(linearDim(kit, V(near, 0, top), V(a, 0, top), V(0, 1, 0), HOLE_R + 6, fmt(s.hole)))
      const rules = holeRules(s)
      if (s.hole < rules.lo) {
        const rim: THREE.Vector3[] = []
        for (let i = 0; i <= 48; i++) {
          const u = (i / 48) * Math.PI * 2
          rim.push(V(hole.cx + Math.cos(u) * hole.rx, Math.sin(u) * hole.ry, top))
        }
        this.notes.add(line(rim, this.bad))
        this.notes.add(label(t(`孔离折弯 ${fmt(s.hole)} < ${fmt(rules.lo)}：被拉变形`, `Hole ${fmt(s.hole)} from the bend < ${fmt(rules.lo)}: pulled out of shape`), V(hole.cx, -HOLE_R - 7, top), FAIL))
      } else if (s.hole < rules.hi) {
        this.notes.add(label(t("只满足一家的经验值", "Meets only one supplier's rule"), V(hole.cx, -HOLE_R - 7, top), WARN))
      }
    }
    this.v.invalidate()
  }

  private addSolid(geo: THREE.BufferGeometry, role: "model" | "highlight" | "ghost") {
    const m = face(geo, this.v.kit, { feature: "sheet", role, edges: false })
    const l = edges(geo, this.v.kit, 20)
    if (role === "ghost") l.material = this.v.kit.edgeGhost
    m.add(l)
    this.body.add(m)
  }
}

/**
 * The hole in the base flange, on its centre line: round when it's far enough from the bend, pulled
 * longer toward the bend the closer it gets under both rules (a picture of the distortion, not a
 * forming simulation). Its centre stays put; the stretch never reaches the bend.
 */
export function holeShape(s: SheetState) {
  const { lo } = holeRules(s)
  const def = clamp((lo - s.hole) / lo, 0, 1)
  const cx = s.a - s.hole - HOLE_R
  const rx = HOLE_R + Math.min(0.45 * s.hole, HOLE_R * 0.5 * def)
  return { cx, rx, ry: HOLE_R * (1 - 0.15 * def) }
}

/** Point at bend angle φ on a circle of radius r around the bend centre (a, T + R). */
function onArc(a: number, T: number, R: number, phi: number, r: number): [number, number] {
  return [a + Math.sin(phi) * r, T + R - Math.cos(phi) * r]
}

/** Closed XZ profile of bend + flange: inside surface out to the flange tip, outside surface back. */
function bendProfile(a: number, T: number, R: number, phi: number, bStraight: number): [number, number][] {
  const n = Math.max(1, Math.ceil((phi / (Math.PI / 2)) * 18))
  const inner: [number, number][] = []
  const outer: [number, number][] = []
  for (let i = 0; i <= n; i++) {
    const p = (phi * i) / n
    inner.push(onArc(a, T, R, p, R))
    outer.push(onArc(a, T, R, p, R + T))
  }
  const d: [number, number] = [Math.cos(phi), Math.sin(phi)]
  const ie = inner[inner.length - 1]
  const oe = outer[outer.length - 1]
  inner.push([ie[0] + d[0] * bStraight, ie[1] + d[1] * bStraight])
  outer.push([oe[0] + d[0] * bStraight, oe[1] + d[1] * bStraight])
  if (phi < 1e-6) return [inner[0], inner[inner.length - 1], outer[outer.length - 1], outer[0]]
  return [...inner, ...outer.reverse()]
}

/** A length as the panel shows it: 1.5, 2, 5.75. */
export const fmt = (v: number) => String(Math.round(v * 100) / 100)
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
/** To the nearest `step`, without float tails (a slider shows the number as it is). */
const round = (v: number, step: number) => Number((Math.round(v / step) * step).toFixed(2))
