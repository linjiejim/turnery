import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { face, label, line, linearDim } from "@/three/build"
import { extrude } from "@/three/geom"
import { t } from "@/lib/i18n"
import type { Viewer } from "@/three/viewer"
import { LessonScene } from "./scene"
import { DEFAULT_DIMS, HOLE, L0, PITCH0, THICK, WIDTH, X0, fmt, measure, type Bolt, type DimId, type Dims, type Scheme } from "./design-intent.layout"

/**
 * 1.1.5 「设计意图入门」: one cover plate with two bolt holes, dimensioned
 * three ways. The learner changes the length, mounts the plate on a base
 * (the holes must meet its tapped holes and the plate must sit centered),
 * swaps the base for one with a wider pitch, swaps the bolts for M6, and
 * finally pushes the length to its limits to see where each scheme breaks.
 */
export type IntentState = Dims & {
  step: number
  basePitch: number
  bolt: Bolt
  /** Step 5: hole 2's diameter is tied to hole 1's by an "equal" constraint. */
  equal: boolean
  dia1: number
  dia2: number
  seen: Scheme[]
  /** Step 2: schemes the length has been changed in. */
  tried: Scheme[]
  /** Step 4: dimensions changed since the base was swapped. */
  edited: DimId[]
  /** Step 5: switched to M6 with the holes tied together. */
  swapped: boolean
  flexMin: boolean
  flexMax: boolean
}

/** Steps where the plate is bolted onto the base (positioned by its holes, not by the sketch origin). */
export const withBase = (step: number) => step >= 2 && step <= 4
/** The length slider's range: wide enough on the last step for every scheme to break. */
export const lengthRange = (step: number): [number, number] => (step === 5 ? [40, 160] : [70, 140])
/** The length the base steps start from. */
export const MOUNTED_LENGTH = 120
export const NEW_PITCH = 50
/** Height of the base the plate is bolted to. */
const BASE_H = 24

export const measureOf = (s: IntentState) => measure({ ...s, basePitch: withBase(s.step) ? s.basePitch : undefined })

const addOnce = <T,>(list: T[], x: T) => (list.includes(x) ? list : [...list, x])

const BAD = "border-destructive text-destructive font-sans"
const FAINT = "border-transparent bg-transparent font-sans text-faint-foreground"

export class DesignIntentScene extends LessonScene<IntentState> {
  private part = new THREE.Group()
  private marks = new THREE.Group()
  private handle: CSS2DObject

  constructor(v: Viewer, emit: (s: IntentState) => void) {
    super(v, emit, {
      step: 0,
      scheme: "ends",
      length: L0,
      ...DEFAULT_DIMS,
      basePitch: PITCH0,
      bolt: 5,
      equal: true,
      dia1: HOLE[5],
      dia2: HOLE[5],
      seen: ["ends"],
      tried: [],
      edited: [],
      swapped: false,
      flexMin: false,
      flexMax: false,
    })
    v.setGrid(100, 10)
    this.handle = this.makeHandle()
    this.root.add(this.part, this.marks, this.handle)
  }

  enter(step: number) {
    this.v.tweens.cancel("length")
    const patch: Partial<IntentState> = { step, ...DEFAULT_DIMS, bolt: 5, dia1: HOLE[5], dia2: HOLE[5], equal: true, basePitch: PITCH0, length: L0 }
    if (step === 2) Object.assign(patch, { scheme: "ends", length: MOUNTED_LENGTH })
    if (step === 3) Object.assign(patch, { scheme: "left", length: MOUNTED_LENGTH, basePitch: NEW_PITCH, edited: [] })
    if (step === 4) Object.assign(patch, { scheme: "sym", length: MOUNTED_LENGTH, basePitch: NEW_PITCH, pitch: NEW_PITCH, equal: false })
    this.set(patch)
    // Frame the room the plate can grow into on this step, not just the plate as it is.
    if (withBase(step)) this.v.fit(new THREE.Box3(new THREE.Vector3(-75, -35, 0), new THREE.Vector3(105, 35, BASE_H + 28)), { dir: new THREE.Vector3(0.45, -1, 0.5), padding: 1 })
    else if (step === 5) this.v.fit(new THREE.Box3(new THREE.Vector3(-84, -44, 0), new THREE.Vector3(136, 52, 5)), { view: "top", padding: 1 })
    else this.v.fit(new THREE.Box3(new THREE.Vector3(-74, -44, 0), new THREE.Vector3(104, 52, 5)), { view: "top", padding: 1 })
  }

  // ------------------------------------------------------------ actions

  setScheme(scheme: Scheme) {
    const s = this.state
    if (scheme === s.scheme) return
    this.v.tweens.cancel("length")
    // Switching at a changed length shows that scheme's answer at once: it counts as trying it.
    const tried = s.step === 1 && s.length !== L0 ? addOnce(s.tried, scheme) : s.tried
    this.set({ scheme, ...DEFAULT_DIMS, seen: addOnce(s.seen, scheme), tried, edited: [] })
  }

  setLength(value: number) {
    const s = this.state
    const [lo, hi] = lengthRange(s.step)
    const length = Math.round(Math.max(lo, Math.min(hi, value)))
    const patch: Partial<IntentState> = { length }
    if (s.step === 1 && length !== L0) patch.tried = addOnce(s.tried, s.scheme)
    if (s.step === 3 && length !== MOUNTED_LENGTH) patch.edited = addOnce(s.edited, "length")
    if (s.step === 5) {
      if (length <= lo + 2) patch.flexMin = true
      if (length >= hi - 2) patch.flexMax = true
    }
    this.set(patch)
  }

  setDim(id: DimId, value: number) {
    if (id === "length") return this.setLength(value)
    const s = this.state
    const v = Math.round(value)
    const patch: Partial<IntentState> = { [id]: v }
    if (s.step === 3 && v !== DEFAULT_DIMS[id]) patch.edited = addOnce(s.edited, id)
    this.set(patch)
  }

  /** The reveal of a prediction: switch to the scheme in question, then animate the length. */
  reveal(scheme: Scheme, to: number) {
    this.setScheme(scheme)
    const from = this.state.length
    this.v.tweens.run(1000, (k) => this.setLength(from + (to - from) * k), { tag: "length" })
  }

  setEqual(equal: boolean) {
    this.set({ equal, bolt: 5, dia1: HOLE[5], dia2: HOLE[5] })
  }

  /** M5 ⇄ M6: the edit is made on hole 1 only; hole 2 follows only if it's tied to it. */
  swapBolt() {
    const s = this.state
    const bolt: Bolt = s.bolt === 5 ? 6 : 5
    const dia1 = HOLE[bolt]
    this.set({ bolt, dia1, dia2: s.equal ? dia1 : s.dia2, swapped: s.swapped || (s.equal && bolt === 6) })
  }

  // ------------------------------------------------------------ rendering

  protected render() {
    const s = this.state
    const kit = this.v.kit
    const m = measureOf(s)
    const mounted = withBase(s.step)
    // Bolted on, the base stands on the floor grid; on its own, the plate sits on the top plane.
    this.root.position.z = mounted ? BASE_H : 0
    // Bolted on, the plate is placed by its holes: their midpoint sits over the base's center.
    const sx = mounted ? -m.mid : 0
    const top = THICK + 0.05
    const P = (x: number, y: number, z = top) => new THREE.Vector3(x + sx, y, z)
    const holes: [number, number][] = [
      [m.h1, s.dia1],
      [m.h2, s.dia2],
    ]
    this.clear(this.part)
    this.clear(this.marks)

    // The plate. A hole that breaks out or clashes isn't cut: it's drawn as an outline over the stock.
    const shape = new THREE.Shape()
    shape.moveTo(m.x0 + sx, -WIDTH / 2)
    shape.lineTo(m.x1 + sx, -WIDTH / 2)
    shape.lineTo(m.x1 + sx, WIDTH / 2)
    shape.lineTo(m.x0 + sx, WIDTH / 2)
    shape.closePath()
    const cut = !m.breakout && !m.clash
    const broken = [m.clash || m.h1 - m.x0 < s.dia1 / 2, m.clash || m.x1 - m.h2 < s.dia2 / 2]
    holes.forEach(([h, d], i) => {
      if (broken[i]) return void this.marks.add(line(circle(P(h, 0), d / 2), kit.sketch))
      const p = new THREE.Path()
      p.absarc(h + sx, 0, d / 2, 0, Math.PI * 2, true)
      shape.holes.push(p)
    })
    this.part.add(face(extrude(shape, THICK, { curveSegments: 28 }), kit, { feature: "plate" }))

    // The plate as it was (80 long, holes at ±20), dashed, once anything has moved.
    const moved = [m.x0 + sx + L0 / 2, m.x1 + sx - L0 / 2, m.h1 + sx + PITCH0 / 2, m.h2 + sx - PITCH0 / 2].some((d) => Math.abs(d) > 1e-6)
    if (moved && s.step !== 0 && s.step !== 4) {
      const z = THICK + 0.03
      // Drawn where it was: bolted on, the original plate was centered on the base too.
      const [a, b, w] = [X0, X0 + L0, WIDTH / 2]
      this.marks.add(line([[a, -w], [b, -w], [b, w], [a, w], [a, -w]].map(([x, y]) => new THREE.Vector3(x, y, z)), kit.construction))
      for (const h of [-PITCH0 / 2, PITCH0 / 2]) this.marks.add(line(circle(new THREE.Vector3(h, 0, z), HOLE[5] / 2), kit.construction))
    }

    // Center marks on each hole; the symmetric scheme adds the plate's center line.
    for (const [h, d] of holes) {
      this.marks.add(line([P(h, -WIDTH / 2 - 3), P(h, WIDTH / 2 + 3)], kit.construction))
      this.marks.add(line([P(h - d / 2 - 3, 0), P(h + d / 2 + 3, 0)], kit.construction))
    }
    if (s.scheme === "sym") {
      const c = (m.x0 + m.x1) / 2
      // Seen from above the tag sits past the far edge; in the angled view of the base steps that spot is where the bolt callouts go, so it moves onto the plate's middle (the hole callouts sit off to the sides).
      this.marks.add(line([P(c, -WIDTH / 2 - 6), P(c, WIDTH / 2 + (mounted ? 6 : 28))], kit.construction))
      this.marks.add(glyph(t("对称", "Symmetric"), mounted ? P(c, 0) : P(c, WIDTH / 2 + 32)))
    }

    // The dimensions this scheme writes down.
    const hot = (id: DimId) => s.step === 3 && s.edited.includes(id)
    const dim = (a: THREE.Vector3, b: THREE.Vector3, dir: [number, number], off: number, text: string, id?: DimId) => {
      const g = linearDim(kit, a, b, new THREE.Vector3(dir[0], dir[1], 0), off, text)
      if (id && hot(id)) (g.userData.label as CSS2DObject).element.classList.add("border-primary", "text-primary")
      this.marks.add(g)
    }
    const y = WIDTH / 2
    dim(P(m.x0, -y), P(m.x1, -y), [0, -1], 12, fmt(s.length), "length")
    dim(P(m.x1, -y), P(m.x1, y), [1, 0], 10, `${WIDTH}`)
    if (s.scheme === "ends") {
      dim(P(m.x0, y), P(m.h1, y), [0, 1], 9, fmt(s.left), "left")
      dim(P(m.h2, y), P(m.x1, y), [0, 1], 9, fmt(s.right), "right")
      // The pitch isn't one of this scheme's dimensions: shown as a reference value in brackets, as CAD shows driven dimensions.
      dim(P(m.h1, y), P(m.h2, y), [0, 1], 19, `(${fmt(m.pitch)})`)
    } else if (s.scheme === "left") {
      dim(P(m.x0, y), P(m.h1, y), [0, 1], 9, fmt(s.left), "left")
      dim(P(m.h1, y), P(m.h2, y), [0, 1], 9, fmt(s.pitch), "pitch")
    } else dim(P(m.h1, y), P(m.h2, y), [0, 1], 9, fmt(s.pitch), "pitch")

    // Hole sizes: one callout for both, unless step 5 lets them be dimensioned apart.
    // Hole 1's callout sits up and to the left (clear of the plate's middle, where the symmetric tag goes), hole 2's down and to the right.
    const dl = (h: number, d: number, text: string, side: 1 | -1) => {
      const o = label(text, P(h + side * (d / 2 + 1), -side * (d / 2 + 1)))
      o.center.set(side > 0 ? 0 : 1, side > 0 ? 0 : 1)
      this.marks.add(o)
    }
    if (s.step !== 4) dl(m.h1, s.dia1, `2× Ø${fmt(s.dia1)}`, -1)
    else {
      dl(m.h1, s.dia1, `Ø${fmt(s.dia1)}`, -1)
      if (s.equal) this.marks.add(glyph("=", P(m.h2 + s.dia2 / 2 + 3, -s.dia2 / 2 - 3)))
      else dl(m.h2, s.dia2, `Ø${fmt(s.dia2)}`, 1)
    }

    // Where the sketch is anchored: the left end for the first two schemes, the center for the third.
    if (!mounted) {
      const ax = s.scheme === "sym" ? 0 : X0
      const dot = new THREE.Mesh(new THREE.SphereGeometry(1.2, 16, 12), kit.modelDark)
      dot.position.copy(P(ax, 0, THICK + 0.3))
      this.marks.add(dot)
      const o = label(t("原点", "Origin"), P(ax, 0), "font-sans -translate-x-2")
      o.center.set(1, 1.2)
      this.marks.add(o)
    }

    if (mounted) this.drawBase(s, m.boltFit, cut)

    // What broke, just above the hole in question (the right end carries the drag handle).
    if (m.clash) this.marks.add(bad(t("两孔相交", "Holes overlap"), P(m.mid, Math.max(s.dia1, s.dia2) / 2 + 3), [0.5, 1]))
    else
      holes.forEach(([h, d], i) => {
        if (broken[i]) this.marks.add(bad(t("孔破边", "Hole breaks out"), P(h, d / 2 + 3), [0.5, 1]))
      })

    this.handle.visible = s.step === 1 || s.step === 5
    this.handle.position.copy(P(m.x1, 0, THICK + 0.2))
    this.v.invalidate()
  }

  /** The base with its two tapped holes, and a bolt over each: in place if it goes through, floating if not. */
  private drawBase(s: IntentState, fit: [boolean, boolean], cut: boolean) {
    const kit = this.v.kit
    const len = s.basePitch + 34
    const box = new THREE.BoxGeometry(len, 28, BASE_H)
    box.translate(0, 0, -BASE_H / 2)
    this.part.add(face(box, kit, { feature: "base", role: "modelDark" }))
    const name = label(t(`底座 · 螺孔相距 ${s.basePitch}`, `Base · tapped holes ${s.basePitch} apart`), new THREE.Vector3(0, -14, -26), FAINT)
    name.center.set(0.5, 0)
    this.part.add(name)

    const db = s.bolt
    const head = s.bolt === 5 ? { d: 8.5, k: 5 } : { d: 10, k: 6 }
    for (const i of [0, 1] as const) {
      const bx = (i === 0 ? -1 : 1) * (s.basePitch / 2)
      const ok = cut && fit[i]
      const lift = ok ? 0 : 16
      const shank = new THREE.CylinderGeometry(db / 2, db / 2, 14, 20)
      shank.rotateX(Math.PI / 2)
      shank.translate(bx, 0, THICK - 7 + lift)
      const cap = new THREE.CylinderGeometry(head.d / 2, head.d / 2, head.k, 28)
      cap.rotateX(Math.PI / 2)
      cap.translate(bx, 0, THICK + head.k / 2 + lift)
      for (const g of [shank, cap]) this.part.add(face(g, kit, { feature: "bolt", role: ok ? "metal" : "ghost" }))
      if (!ok) {
        const small = (i === 0 ? s.dia1 : s.dia2) < db
        this.marks.add(bad(small ? t("孔太小", "Hole too small") : t("对不上孔", "Misses the hole"), new THREE.Vector3(bx, 0, THICK + head.k + lift + 3), [0.5, 1]))
      }
    }
  }

  private makeHandle() {
    const el = document.createElement("div")
    el.className = "interactive size-3.5 rounded-full border-2 border-primary bg-background cursor-ew-resize transition-shadow hover:ring-4 hover:ring-primary/25"
    el.title = t("拖动右端改板长", "Drag the right end to change the length")
    const o = new CSS2DObject(el)
    el.addEventListener("pointerdown", (e) => {
      e.preventDefault()
      e.stopPropagation()
      el.setPointerCapture(e.pointerId)
      this.v.controls.enabled = false
      this.v.tweens.cancel("length")
      const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -THICK)
      const move = (ev: PointerEvent) => {
        const hit = this.v.rayOnPlane(ev, plane)
        if (!hit) return
        // The symmetric plate grows from its center, the others from the anchored left end.
        this.setLength(this.state.scheme === "sym" ? hit.x * 2 : hit.x - X0)
      }
      const up = () => {
        el.removeEventListener("pointermove", move)
        el.removeEventListener("pointerup", up)
        this.v.controls.enabled = true
      }
      el.addEventListener("pointermove", move)
      el.addEventListener("pointerup", up)
    })
    return o
  }
}

function circle(c: THREE.Vector3, r: number, n = 48) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return new THREE.Vector3(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, c.z)
  })
}

/** A constraint glyph ("对称", "="), as the sketch lessons draw them. */
function glyph(text: string, pos: THREE.Vector3) {
  const el = document.createElement("div")
  el.textContent = text
  el.className = "rounded-sm bg-inverse px-1.5 py-px font-sans text-caption text-inverse-foreground whitespace-nowrap"
  const o = new CSS2DObject(el)
  o.position.copy(pos)
  return o
}

function bad(text: string, pos: THREE.Vector3, center: [number, number] = [0.5, 0.5]) {
  const o = label(text, pos, BAD)
  o.center.set(center[0], center[1])
  return o
}
