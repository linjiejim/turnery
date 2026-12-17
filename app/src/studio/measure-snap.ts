// Where measuring snaps to: the ends of the model's edges (its vertices), the middles of long ones, and the
// centres of circles and arcs. Worked out from the edges the view already draws, so the pointer can snap as it
// moves without asking the kernel; a click sends the edge and what it snapped to, and the kernel puts the
// point exactly where it belongs (kernel/measure.ts).
import * as THREE from "three"
import type { DisplayData } from "./kernel/types"
import type { MeasureTarget, PointTarget, SnapKind } from "./kernel/measure"
import { partVisible, type PartsView } from "./scene"
import type { Viewer } from "@/three/viewer"

type V3 = [number, number, number]

export type Snap = {
  to: SnapKind
  /** Hash of the edge it belongs to. */
  edge: number
  point: V3
  part?: number
  /** A midpoint's edge, end to end: it snaps only when the edge is long enough on screen. */
  span?: [V3, V3]
}

/** Pixels from a vertex or centre within which the pointer snaps to it (a midpoint: a little less). */
const REACH = 9
const REACH_TOUCH = 16
/** An edge shorter than this on screen has no midpoint to snap to: the pointer anywhere on it picks the edge. */
const MID_EDGE_PX = 48

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const key = (p: V3) => p.map((x) => Math.round(x * 1000)).join(",")

/** Every point measuring can snap to on this model. */
export function snapPoints(d: DisplayData): Snap[] {
  const pts = d.edges
  if (!pts) return []
  const at = (i: number): V3 => [pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]]
  const out: Snap[] = []
  const seen = new Set<string>()
  const once = (s: Snap) => {
    const k = `${s.to === "centre" ? "c" : "v"}${key(s.point)}`
    if (seen.has(k)) return
    seen.add(k)
    out.push(s)
  }
  // A run of segments, as pairs of points: the polyline is its first point, then every pair's second.
  const lines = d.edgeGroups.flatMap((g) => {
    if (g.count < 2) return []
    const line = [at(g.start)]
    for (let i = g.start + 1; i < g.start + g.count; i += 2) line.push(at(i))
    return [{ g, line, closed: dist(line[0], line[line.length - 1]) <= 1e-4 }]
  })
  // A whole circle's one vertex is only where it was closed: no corner, and the line joining two such (a
  // cylinder's seam) no edge anyone drew. The circle's centre is what counts.
  const seams = new Set(lines.filter((x) => x.closed).map((x) => key(x.line[0])))
  for (const { g, line, closed } of lines) {
    const ends = [line[0], line[line.length - 1]]
    if (!closed && !ends.every((p) => seams.has(key(p)))) {
      for (const p of ends) if (!seams.has(key(p))) once({ to: "end", edge: g.hash, point: p, part: g.part })
      once({ to: "mid", edge: g.hash, point: halfway(line), part: g.part, span: [ends[0], ends[1]] })
    }
    const c = circleCentre(line)
    if (c) once({ to: "centre", edge: g.hash, point: c, part: g.part })
  }
  return out
}

/** The point half the way along a polyline. */
function halfway(line: V3[]): V3 {
  const lengths = line.slice(1).map((p, i) => dist(line[i], p))
  let left = lengths.reduce((s, x) => s + x, 0) / 2
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i]) {
      const t = lengths[i] ? left / lengths[i] : 0
      return [0, 1, 2].map((k) => line[i][k] + (line[i + 1][k] - line[i][k]) * t) as V3
    }
    left -= lengths[i]
  }
  return line[line.length - 1]
}

/**
 * The centre of a polyline that lies on a circle, else null. Four points at least: through three, any curve
 * would seem to be one. The kernel checks again from the edge itself.
 */
function circleCentre(line: V3[]): V3 | null {
  const ps = line.filter((p, i) => i === 0 || dist(p, line[i - 1]) > 1e-6)
  if (ps.length < 4) return null
  const [p0, p1, p2] = [ps[0], ps[Math.floor(ps.length / 3)], ps[Math.floor((2 * ps.length) / 3)]].map((p) => new THREE.Vector3(...p))
  const a = p0.clone().sub(p2)
  const b = p1.clone().sub(p2)
  const n = a.clone().cross(b)
  const n2 = n.lengthSq()
  if (n2 < 1e-12) return null
  const c = b
    .clone()
    .multiplyScalar(a.lengthSq())
    .sub(a.clone().multiplyScalar(b.lengthSq()))
    .cross(n)
    .divideScalar(2 * n2)
    .add(p2)
  const r = c.distanceTo(p0)
  const tol = Math.max(2e-3, r * 1e-3)
  const unitN = n.normalize()
  const v = new THREE.Vector3()
  for (const p of ps) {
    v.set(...p)
    if (Math.abs(v.distanceTo(c) - r) > tol || Math.abs(v.sub(c).dot(unitN)) > tol) return null
  }
  return c.toArray() as V3
}

/**
 * The snap point under the pointer: the nearest vertex or centre (a midpoint only on a long enough edge, and
 * only nearer) within a few pixels, that nothing hides. `hiddenAt`: whether the model hides a point drawn
 * at these pixels.
 */
export function nearestSnap(
  viewer: Viewer,
  snaps: Snap[],
  d: DisplayData,
  e: { clientX: number; clientY: number; pointerType?: string },
  view: PartsView,
  kept: (p: THREE.Vector3) => boolean,
  hiddenAt: (p: THREE.Vector3, x: number, y: number) => boolean,
): Snap | null {
  const rect = viewer.renderer.domElement.getBoundingClientRect()
  const mx = e.clientX - rect.left
  const my = e.clientY - rect.top
  const reach = e.pointerType === "touch" ? REACH_TOUCH : REACH
  const v = new THREE.Vector3()
  const near: { s: Snap; px: number; x: number; y: number }[] = []
  for (const s of snaps) {
    if (s.part !== undefined && !partVisible(d, view, s.part)) continue
    const p = viewer.project(v.set(...s.point))
    if (p.behind) continue
    const px = Math.hypot(p.x - mx, p.y - my)
    if (px > (s.to === "mid" ? reach * 0.7 : reach)) continue
    if (s.span) {
      const a = viewer.project(v.set(...s.span[0]))
      const b = viewer.project(v.set(...s.span[1]))
      if (Math.hypot(a.x - b.x, a.y - b.y) < MID_EDGE_PX) continue
    }
    // A vertex or centre wins over a midpoint about as near.
    near.push({ s, px: px + (s.to === "mid" ? 3 : 0), x: p.x, y: p.y })
  }
  near.sort((a, b) => a.px - b.px)
  for (const n of near.slice(0, 6)) {
    const p = new THREE.Vector3(...n.s.point)
    if (!kept(p) || hiddenAt(p, rect.left + n.x, rect.top + n.y)) continue
    return n.s
  }
  return null
}

/** What a click on a snap point measures. */
export const snapTarget = (s: Snap): PointTarget => ({ kind: "point", at: s.point, snap: { edge: s.edge, to: s.to } })

/** The same face, edge or point. */
export function sameTarget(a: MeasureTarget, b: MeasureTarget) {
  if (a.kind === "point" || b.kind === "point") return a.kind === "point" && b.kind === "point" && dist(a.at, b.at) < 1e-6
  return a.kind === b.kind && a.hash === b.hash
}

export const sameSnap = (a: Snap | null, b: Snap | null) => a === b || (!!a && !!b && a.to === b.to && a.edge === b.edge && dist(a.point, b.point) < 1e-9)

/** Which part (index into `display.parts`) a measured target is on. */
export function partOf(d: DisplayData, t: MeasureTarget): number | undefined {
  if (t.kind === "face") return d.groups.find((g) => g.hash === t.hash)?.part
  const edge = t.kind === "point" ? t.snap?.edge : t.hash
  return edge === undefined ? undefined : d.edgeGroups.find((g) => g.hash === edge)?.part
}
