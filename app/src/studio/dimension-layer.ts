// Dimensions drawn on the model (kernel/dims.ts says what and where). Each line is drawn twice: once
// depth-tested, once faint and on top, so the part of a dimension behind the model shows as fainter but never
// disappears.
//
// The layer keeps one node per dimension id: its lines, its label and what it needs to be placed. Pointing
// somewhere else adds and removes only the nodes that changed (a removed one fades first). Turning the view
// costs the page no layout: labels follow the camera on their own (the CSS2D renderer), and once it has been
// still for a moment `settle` projects every wanted dimension with the camera's matrices and decides which
// ones fit (dimension-fit.ts) using each label's size, measured once per text.
import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { LineSegments2 } from "three/addons/lines/LineSegments2.js"
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js"
import type { LineMaterial } from "three/addons/lines/LineMaterial.js"
import type { Viewer } from "@/three/viewer"
import { chooseLabels, type Candidate } from "./dimension-fit"
import type { Dim } from "./kernel/dims"

type V3 = [number, number, number]
const v = (p: V3) => new THREE.Vector3(...p)

/** Param name a dimension edits, if any (for the connector line from the parameters panel). */
export const dimParam = (d: Dim) => (d.source.type === "param" || d.source.type === "factor" ? d.source.name : null)

/** One dimension the host wants drawn: why (`tier`, see dimension-fit.ts), in the accent colour or not, and where its part is shown (explode, moved aside). */
export type DimWant = { dim: Dim; tier: number; accent: boolean; asked?: boolean; offset?: V3 }

/** The camera is still this long before labels are sorted out again. */
const SETTLE_MS = 100
/** A label that appears or goes fades over this long (the interface's fast duration). */
const FADE_MS = 150

type Node = {
  id: string
  dim: Dim
  accent: boolean
  tier: number
  asked: boolean
  group: THREE.Group
  label: CSS2DObject
  chip: HTMLElement
  /** All the dimension's lines in one piece (a draw call each), drawn solid and faint. */
  lines: { solid: LineSegments2; ghost: LineSegments2 }
  /** The line's two ends and what to multiply their screen distance by (a circle is measured by its radius). */
  ends: [THREE.Vector3, THREE.Vector3]
  reach: number
  anchor: THREE.Vector3
  offset: V3
  wanted: boolean
  shown: boolean
  leaving: ReturnType<typeof setTimeout> | undefined
}

/** Label sizes by text: the first time a text is seen it is measured, once; the font never changes inside a page. */
const SIZES = new Map<string, { w: number; h: number }>()

const chipClass = (accent: boolean, live: boolean) =>
  [
    "block rounded-xs border px-1.5 py-px font-mono text-caption tabular whitespace-nowrap transition-opacity duration-(--duration-fast)",
    accent ? "border-primary bg-primary text-primary-foreground" : "border-border bg-popover text-foreground",
    live ? "interactive cursor-pointer hover:border-primary focus-visible:outline-2 focus-visible:outline-ring" : "",
  ].join(" ")

export class DimensionLayer {
  readonly group = new THREE.Group()
  private readonly nodes = new Map<string, Node>()
  private readonly materials: LineMaterial[] = []
  private readonly plain: readonly [LineMaterial, LineMaterial]
  private readonly strong: readonly [LineMaterial, LineMaterial]
  private timer: ReturnType<typeof setTimeout> | undefined
  private readonly pt = new THREE.Vector3()
  private readonly stopTheme: () => void

  /**
   * `scale`: arrowhead and leader size in mm (a few % of the part). A label is a button when `onClick` is given
   * and the dimension is one to click (an editable one, or any in an assembly, where the click says where to edit).
   */
  private readonly viewer: Viewer
  private readonly opts: { scale: number; onClick?: (d: Dim, el: HTMLElement) => void; onPointLabel?: (on: boolean) => void }

  constructor(viewer: Viewer, opts: { scale: number; onClick?: (d: Dim, el: HTMLElement) => void; onPointLabel?: (on: boolean) => void }) {
    this.viewer = viewer
    this.opts = opts
    this.group.userData = { kind: "dimensions" }
    this.plain = this.mats(false)
    this.strong = this.mats(true)
    // The layer outlives a switch between light and dark: its lines take the new colours with the rest of the scene.
    this.stopTheme = viewer.onTheme(() => {
      for (const m of this.plain) m.color.copy(viewer.kit.dimension.color)
      for (const m of this.strong) m.color.copy(viewer.kit.edgeHighlight.color)
    })
  }

  private mats(accent: boolean) {
    const { kit } = this.viewer
    const solid = kit.dimension.clone()
    solid.resolution.copy(kit.dimension.resolution)
    if (accent) {
      solid.color.copy(kit.edgeHighlight.color)
      solid.linewidth = 1.6
    }
    const ghost = solid.clone()
    ghost.resolution.copy(kit.dimension.resolution)
    ghost.depthTest = false
    ghost.transparent = true
    ghost.opacity = 0.35
    this.materials.push(solid, ghost)
    return [solid, ghost] as const
  }

  /** The dimensions to draw now: nodes are added for new ids, dropped (after a fade) for gone ones, restyled when their colour changes. */
  set(wants: DimWant[]) {
    const seen = new Set<string>()
    let added = false
    for (const w of wants) {
      seen.add(w.dim.id)
      let n = this.nodes.get(w.dim.id)
      if (!n) {
        n = this.make(w.dim, w.accent)
        this.nodes.set(n.id, n)
        this.group.add(n.group)
        added = true
      }
      clearTimeout(n.leaving)
      n.leaving = undefined
      n.wanted = true
      n.tier = w.tier
      n.asked = Boolean(w.asked)
      n.dim = w.dim
      if (n.accent !== w.accent) this.restyle(n, w.accent)
      const off = w.offset ?? [0, 0, 0]
      n.offset = off
      n.group.position.set(off[0], off[1], off[2])
    }
    for (const n of this.nodes.values()) if (!seen.has(n.id) && n.wanted) this.leave(n)
    if (added) this.measure()
    this.settle()
  }

  /** The camera moved: labels follow it on their own; what fits is sorted out once it has been still a moment. */
  cameraMoved() {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.settle(), SETTLE_MS)
  }

  /** Work out which wanted dimensions to draw: long enough on screen, within the cap, not on top of a better label. */
  settle() {
    const { w, h } = this.viewer.size
    const cam = this.viewer.eye
    const cands: Candidate[] = []
    const behind = new Set<string>()
    for (const n of this.nodes.values()) {
      if (!n.wanted) continue
      const a = this.screen(n.anchor, n.offset, cam, w, h)
      const e0 = this.screen(n.ends[0], n.offset, cam, w, h)
      const e1 = this.screen(n.ends[1], n.offset, cam, w, h)
      if (!a || !e0 || !e1) {
        behind.add(n.id)
        continue
      }
      const size = SIZES.get(n.dim.text) ?? { w: 0, h: 0 }
      cands.push({ id: n.id, tier: n.tier, priority: n.dim.priority, length: Math.hypot(e1.x - e0.x, e1.y - e0.y) * n.reach, x: a.x, y: a.y, w: size.w, h: size.h, asked: n.asked })
    }
    const keep = chooseLabels(cands, { view: { w, h } })
    // A redraw only when something came or went: the frame it makes asks for another settle.
    let changed = false
    for (const n of this.nodes.values()) if (n.wanted && this.show(n, keep.has(n.id))) changed = true
    if (changed) this.viewer.invalidate()
  }

  dispose() {
    this.stopTheme()
    clearTimeout(this.timer)
    for (const n of this.nodes.values()) {
      clearTimeout(n.leaving)
      n.label.element.remove()
    }
    this.group.traverse((o) => (o as LineSegments2).geometry?.dispose?.())
    for (const m of this.materials) m.dispose()
    this.nodes.clear()
  }

  // ---------------------------------------------------------------- one node

  private screen(p: THREE.Vector3, off: V3, cam: THREE.Camera, w: number, h: number) {
    this.pt.set(p.x + off[0], p.y + off[1], p.z + off[2]).project(cam)
    if (this.pt.z > 1 || this.pt.z < -1) return null
    return { x: ((this.pt.x + 1) / 2) * w, y: ((1 - this.pt.y) / 2) * h }
  }

  private show(n: Node, on: boolean) {
    if (on === n.shown) return false
    n.shown = on
    n.group.visible = on
    n.label.visible = on
    if (!on) return true
    // Fades in: from clear to solid over the next frame.
    n.chip.style.opacity = "0"
    requestAnimationFrame(() => requestAnimationFrame(() => n.wanted && (n.chip.style.opacity = "1")))
    return true
  }

  private leave(n: Node) {
    n.wanted = false
    n.chip.style.opacity = "0"
    n.leaving = setTimeout(() => {
      this.nodes.delete(n.id)
      this.group.remove(n.group)
      n.label.element.remove()
      n.group.traverse((o) => (o as LineSegments2).geometry?.dispose?.())
      this.viewer.invalidate()
    }, n.shown ? FADE_MS : 0)
  }

  private restyle(n: Node, accent: boolean) {
    n.accent = accent
    const [solid, ghost] = accent ? this.strong : this.plain
    n.lines.solid.material = solid
    n.lines.ghost.material = ghost
    n.chip.className = chipClass(accent, this.live(n.dim))
  }

  /** Measure, in one layout, every label text not seen before: a hidden copy of the chip in the labels' layer. */
  private measure() {
    const fresh = new Map<string, HTMLElement>()
    for (const n of this.nodes.values()) if (!SIZES.has(n.dim.text) && !fresh.has(n.dim.text)) fresh.set(n.dim.text, document.createElement("div"))
    if (!fresh.size) return
    const host = this.viewer.labels.domElement
    const ruler = document.createElement("div")
    ruler.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none"
    for (const [text, box] of fresh) {
      const chip = document.createElement("div")
      chip.className = chipClass(false, false)
      chip.textContent = text
      box.append(chip)
      ruler.append(box)
    }
    host.append(ruler)
    for (const [text, box] of fresh) {
      const r = box.firstElementChild!.getBoundingClientRect()
      SIZES.set(text, { w: r.width, h: r.height })
    }
    ruler.remove()
  }

  private live(d: Dim) {
    return Boolean(this.opts.onClick) && (d.editable || d.part !== undefined)
  }

  private make(d: Dim, accent: boolean): Node {
    const group = new THREE.Group()
    const [solid, ghost] = accent ? this.strong : this.plain
    // Every polyline as pairs of points: one piece and one draw call per material, not one per line and arrowhead.
    const segments: number[] = []
    const poly = (pts: THREE.Vector3[]) => {
      for (let i = 0; i + 1 < pts.length; i++) segments.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z)
    }
    const s = this.opts.scale
    let at: THREE.Vector3
    let ends: [THREE.Vector3, THREE.Vector3]
    let reach = 1
    const g = d.geom
    if (g.type === "line") {
      const a = v(g.a)
      const b = v(g.b)
      const o = v(g.offset)
      const a2 = a.clone().add(o)
      const b2 = b.clone().add(o)
      const over = o.lengthSq() > 1e-12 ? o.clone().normalize().multiplyScalar(s * 0.4) : new THREE.Vector3()
      if (o.lengthSq() > 1e-12) {
        poly([a, a2.clone().add(over)])
        poly([b, b2.clone().add(over)])
      }
      poly([a2, b2])
      // Open arrowheads at both ends.
      const len = a2.distanceTo(b2)
      if (len > 1e-6) {
        const along = b2.clone().sub(a2).normalize()
        const side = o.lengthSq() > 1e-12 ? o.clone().normalize() : new THREE.Vector3(0, 0, 1).cross(along).normalize()
        const tick = Math.min(s * 0.6, len / 4)
        for (const [p, k] of [
          [a2, 1],
          [b2, -1],
        ] as const) {
          const back = p.clone().addScaledVector(along, k * tick)
          poly([back.clone().addScaledVector(side, tick * 0.45), p, back.clone().addScaledVector(side, -tick * 0.45)])
        }
      }
      ends = [a2.clone(), b2.clone()]
      at = a2.add(b2).multiplyScalar(0.5)
    } else if (g.type === "leader") {
      const p = v(g.at)
      at = p.clone().addScaledVector(v(g.dir), s * 2)
      poly([p, at])
      ends = [p, at.clone()]
    } else {
      const c = v(g.center)
      const n = v(g.normal).normalize()
      const u = new THREE.Vector3(1, 0, 0).cross(n).lengthSq() > 1e-6 ? new THREE.Vector3(1, 0, 0).cross(n).normalize() : new THREE.Vector3(0, 1, 0).cross(n).normalize()
      const w = n.clone().cross(u)
      const pts = Array.from({ length: 73 }, (_, i) => {
        const t = (i / 72) * Math.PI * 2
        return c.clone().addScaledVector(u, Math.cos(t) * g.r).addScaledVector(w, Math.sin(t) * g.r)
      })
      poly(pts)
      at = c.clone().addScaledVector(u, Math.SQRT1_2 * g.r).addScaledVector(w, Math.SQRT1_2 * g.r)
      // A circle is as long as its diameter: the centre to the rim, twice.
      ends = [c, c.clone().addScaledVector(u, g.r)]
      reach = 2
    }
    const pieces = {} as Node["lines"]
    for (const [key, m, order] of [
      ["solid", solid, 5],
      ["ghost", ghost, 6],
    ] as const) {
      const geometry = new LineSegmentsGeometry()
      geometry.setPositions(segments)
      const l = new LineSegments2(geometry, m)
      l.renderOrder = order
      l.raycast = () => {}
      group.add(l)
      pieces[key] = l
    }
    const { box, chip } = this.labelFor(d, accent)
    const label = new CSS2DObject(box)
    label.position.copy(at)
    label.renderOrder = 7
    label.visible = false
    group.visible = false
    group.add(label)
    return { id: d.id, dim: d, accent, tier: 0, asked: false, group, label, chip, lines: pieces, ends, reach, anchor: at, offset: [0, 0, 0], wanted: true, shown: false, leaving: undefined }
  }

  private labelFor(d: Dim, accent: boolean) {
    // The renderer moves the outer box; the chip inside fades.
    const box = document.createElement("div")
    const live = this.live(d)
    const el = document.createElement(live ? "button" : "div")
    box.append(el)
    el.textContent = d.text
    el.dataset.dimId = d.id
    const param = dimParam(d)
    if (param && d.part === undefined) el.dataset.dimParam = param
    el.setAttribute("aria-label", `${d.label}：${d.text}${live ? (d.editable ? "，单击修改" : "") : ""}`)
    el.className = chipClass(accent, live)
    el.style.opacity = "0"
    if (live) {
      ;(el as HTMLButtonElement).type = "button"
      el.addEventListener("pointerdown", (e) => e.stopPropagation())
      el.addEventListener("click", (e) => {
        e.stopPropagation()
        this.opts.onClick?.(this.nodes.get(d.id)?.dim ?? d, el)
      })
    }
    if (this.opts.onPointLabel) {
      el.addEventListener("pointerenter", () => this.opts.onPointLabel!(true))
      el.addEventListener("pointerleave", () => this.opts.onPointLabel!(false))
    }
    return { box, chip: el }
  }
}
