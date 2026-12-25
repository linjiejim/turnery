import type { V2 } from "@/three/geom"
import { circle, type Ring } from "./solids"

/**
 * 2.1.5 「干涉与碰撞检查」: a small box with a battery, four screw posts, a hinged lid and a board under two ledges; the
 * overlaps, gaps and paths between them, worked out exactly. Millimetres, Z up, the box's middle at the origin.
 */
export const BOX = { x: 50, y: 32, z: 30, wall: 2.5 }
export const LID = 4
export const POSTS: V2[] = [[30, -20], [30, 20], [-38, 20], [-38, -20]]
export const POST_R = 4
export const POST_TOP = 26
export const BATTERY = { w: 40, y0: -25, y1: 1, z0: 2.5, h: 12 }
/** The battery's middle as first placed: 4 mm into the post on its right. */
export const PLACED = 10

/** How far the battery reaches into the post (−: the gap between them). */
export const reach = (bx: number) => bx + BATTERY.w / 2 - (POSTS[0][0] - POST_R)

/** The part of the post's circle inside the battery, or null. */
export function overlap(bx: number, seg = 48): Ring | null {
  const d = reach(bx)
  if (d <= 1e-6) return null
  const [cx, cy] = POSTS[0]
  if (d >= 2 * POST_R) return circle(cx, cy, POST_R, seg)
  // Right side of the battery, measured from the post's axis.
  const u = d - POST_R
  const phi = Math.acos(u / POST_R)
  return Array.from({ length: seg + 1 }, (_, i) => {
    const a = phi + ((2 * Math.PI - 2 * phi) * i) / seg
    return [cx + POST_R * Math.cos(a), cy + POST_R * Math.sin(a)] as V2
  })
}

/** Volume the battery and the post both claim, mm³. */
export function overlapVolume(bx: number) {
  const d = Math.min(reach(bx), 2 * POST_R)
  if (d <= 0) return 0
  const u = d - POST_R
  const phi = Math.acos(u / POST_R)
  return ((Math.PI - phi) * POST_R ** 2 + u * POST_R * Math.sin(phi)) * BATTERY.h
}

/** M3 screws in 2.5 mm pilot holes: the thread and the post's plastic overlap on purpose. */
export const SCREW = { r: 1.5, pilot: 1.25, length: 14 }
export const threadVolume = Math.PI * (SCREW.r ** 2 - SCREW.pilot ** 2) * SCREW.length

/** What the battery's size and the post's position may be off by; both at their worst close the gap. */
export const SPREAD = { battery: 0.3, post: 0.2 }
export const worstGap = (gap: number) => gap - SPREAD.battery - SPREAD.post

// ---------------------------------------------------------------- the lid and the pipe behind it (in Y, Z)

export const HINGE: V2 = [BOX.y, BOX.z]
export const PIPE = { y: 62, z: 62, r: 6 }

/** Distance from the pipe's middle to the lid, opened by `deg` about its back edge. */
export function lidClear(deg: number) {
  const a = (deg * Math.PI) / 180
  // Into the lid's own frame: u from the hinge along the lid, v up through its thickness.
  const [y, z] = [PIPE.y - HINGE[0], PIPE.z - HINGE[1]]
  const u = -y * Math.cos(a) + z * Math.sin(a)
  const v = y * Math.sin(a) + z * Math.cos(a)
  const du = Math.max(-u, 0, u - 2 * BOX.y)
  const dv = Math.max(-v, 0, v - LID)
  return Math.hypot(du, dv) - PIPE.r
}
/** The first whole-tenth angle at which the lid touches the pipe. */
export const LID_STOP = (() => {
  for (let d = 0; d < 1800; d++) if (lidClear(d / 10) <= 0) return d / 10
  return 180
})()

// ---------------------------------------------------------------- the board going in (in X, Z)

export const BOARD = { w: 90, t: 1.6, y: 25, seat: 18 }
/** Two ledges hold the seated board down: [x0, x1], both from z 22 to 24. */
export const LEDGES = { left: [-47.5, -42] as V2, right: [44.5, 47.5] as V2, z0: 22, z1: 24 }
/** Where the board's lower left corner is, and its tilt in degrees (right end up). */
export type Pose = { x: number; z: number; tilt: number }
export const SEATED: Pose = { x: -44.5, z: BOARD.seat, tilt: 0 }

/** Tilted in: down, left under one ledge, flat, then back to the middle. */
const PATH: (Pose & { at: number })[] = [
  { at: 0, x: -36, z: 44, tilt: 14 },
  { at: 0.4, x: -41, z: 17, tilt: 14 },
  { at: 0.55, x: -47, z: 17, tilt: 14 },
  { at: 0.85, x: -47, z: BOARD.seat, tilt: 0 },
  { at: 1, ...SEATED },
]
/** The way in at `u` (0–1). Straight down, the board stops on the ledges. */
export function boardPose(u: number, tilted: boolean): Pose {
  if (!tilted) return { ...SEATED, z: Math.max(LEDGES.z1, 50 - 40 * u) }
  const i = Math.max(1, PATH.findIndex((p) => p.at >= u))
  const [a, b] = [PATH[i - 1], PATH[i]]
  const k = (u - a.at) / (b.at - a.at)
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, tilt: a.tilt + (b.tilt - a.tilt) * k }
}

export function boardCorners(p: Pose): V2[] {
  const a = (p.tilt * Math.PI) / 180
  const [c, s] = [Math.cos(a), Math.sin(a)]
  return ([[0, 0], [BOARD.w, 0], [BOARD.w, BOARD.t], [0, BOARD.t]] as V2[]).map(([u, v]) => [p.x + u * c - v * s, p.z + u * s + v * c])
}

/** Do two convex outlines overlap (separating axes)? Touching doesn't count. */
export function clash(a: V2[], b: V2[]) {
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const [p, q] = [poly[i], poly[(i + 1) % poly.length]]
      const n: V2 = [q[1] - p[1], p[0] - q[0]]
      const span = (r: V2[]) => r.map((t) => t[0] * n[0] + t[1] * n[1])
      const [sa, sb] = [span(a), span(b)]
      if (Math.max(...sa) <= Math.min(...sb) + 1e-6 || Math.max(...sb) <= Math.min(...sa) + 1e-6) return false
    }
  return true
}
/** What the board can run into on its way: the ledges, the walls and the floor. */
export const OBSTACLES: V2[][] = [
  [[LEDGES.left[0], 22], [LEDGES.left[1], 22], [LEDGES.left[1], 24], [LEDGES.left[0], 24]],
  [[LEDGES.right[0], 22], [LEDGES.right[1], 22], [LEDGES.right[1], 24], [LEDGES.right[0], 24]],
  [[-BOX.x, 0], [-47.5, 0], [-47.5, BOX.z], [-BOX.x, BOX.z]],
  [[47.5, 0], [BOX.x, 0], [BOX.x, BOX.z], [47.5, BOX.z]],
]
