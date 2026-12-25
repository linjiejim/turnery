import type { V2 } from "@/three/geom"
import type { Ring } from "./solids"

/** 1.2.3 「布尔与多实体」: the slab, the cylinder across its right side, and what each Boolean leaves of them, exactly. */
export const A = { x0: -44, x1: 22, y0: -24, y1: 24, z0: 12, z1: 34 }
export const R = 14
export const B = { z0: 0, z1: 52 }

export type Relation = "overlap" | "line" | "apart"
export const relation = (off: number): Relation => (off < R - 1e-6 ? "overlap" : off < R + 1e-6 ? "line" : "apart")

const N = 40
/** The outlines where rectangle and circle cross, with which edges are the circle's (by index). */
export function outlines(off: number) {
  const { x0, x1, y0, y1 } = A
  const cx = x1 + off
  const at = (a: number): V2 => [cx + R * Math.cos(a), R * Math.sin(a)]
  if (relation(off) !== "overlap") return null
  const phi = Math.acos(-off / R)
  const arc = (a: number, b: number) => Array.from({ length: N + 1 }, (_, i) => at(a + ((b - a) * i) / N))
  const out = arc(-phi, phi)
  const inn = arc(phi, 2 * Math.PI - phi)
  const range = (from: number) => Array.from({ length: N }, (_, i) => from + i)
  return {
    /** The whole circle, in the same points as its two arcs. */
    full: [...out.slice(0, -1), ...inn.slice(0, -1)] as Ring,
    union: { ring: [[x0, y0], [x1, y0], ...out, [x1, y1], [x0, y1]] as Ring, round: range(2) },
    aMinusB: { ring: [[x0, y0], [x1, y0], ...inn.toReversed(), [x1, y1], [x0, y1]] as Ring, round: range(2) },
    bMinusA: { ring: out as Ring, round: range(0) },
    both: { ring: inn as Ring, round: range(0) },
  }
}

const slabArea = (A.x1 - A.x0) * (A.y1 - A.y0)
/** Exact volumes: V(A∪B) = V(A) + V(B) − V(A∩B). */
export function volumes(off: number) {
  const h = A.z1 - A.z0
  const a = slabArea * h
  const b = Math.PI * R * R * (B.z1 - B.z0)
  const phi = off >= R ? Math.PI : Math.acos(-off / R)
  // The circle's segment left of the slab's side.
  const seg = off >= R ? 0 : (Math.PI - phi) * R * R + R * R * Math.sin(phi) * Math.cos(phi)
  const both = seg * h
  return { a, b, both, join: a + b - both, cut: a - both, cutBA: b - both, meet: both }
}
