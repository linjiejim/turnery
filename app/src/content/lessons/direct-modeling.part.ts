import type { V2 } from "@/three/geom"
import { circle, rect, type Ring } from "./solids"

/**
 * 1.4.1 「直接建模」: a plate with rounded corners, one hole and a boss whose sides lean in, and what moving or
 * deleting its faces does to the faces beside them. Millimetres, Z up.
 */
export const PLATE = { x0: -40, x1: 40, y: 25, h: 10, r: 8 }
export const HOLE = { x: 22, r: 6 }
/** The boss stands at x −22: 28 square at its foot, sides leaning in by 20°. */
export const BOSS = { x: -20, half: 14, h: 16, lean: 20 }
const TAN = Math.tan((BOSS.lean * Math.PI) / 180)

/** Half the boss's top at a height: its sides keep their slope, so it shrinks as it is pulled up. */
export const topHalf = (h: number) => Math.max(0, BOSS.half - h * TAN)
/** The height where the four sides meet and the top is gone. */
export const APEX = BOSS.half / TAN

/** How much plate is left between the hole and the right-hand side (−: the hole breaks through it). */
export const web = (right: number, hole: number) => right - hole - HOLE.r

/** The plate's outline; once the hole breaks through the right side, it is a notch in the outline. */
export function plateRing(right: number, hole: number, r: number): { ring: Ring; hole: Ring | null } {
  const outer = rect(PLATE.x0, right, -PLATE.y, PLATE.y, r)
  const u = right - hole
  if (u >= HOLE.r) return { ring: outer, hole: circle(hole, 0, HOLE.r, 48) }
  if (u <= -HOLE.r) return { ring: outer, hole: null }
  const phi = Math.acos(u / HOLE.r)
  const arc = Array.from({ length: 33 }, (_, i) => {
    const a = -phi - ((2 * Math.PI - 2 * phi) * i) / 32
    return [hole + HOLE.r * Math.cos(a), HOLE.r * Math.sin(a)] as V2
  })
  // The right side runs upwards after the lower right corner: the notch goes in there.
  const at = outer.findIndex((p, i) => Math.abs(p[0] - right) < 1e-6 && Math.abs(outer[(i + 1) % outer.length][0] - right) < 1e-6 && p[1] < 0)
  return { ring: [...outer.slice(0, at + 1), ...arc, ...outer.slice(at + 1)], hole: null }
}
