import type { V2 } from "@/three/geom"
import { circle, rect, type Pocket, type Ring, type SolidSpec } from "./solids"

/**
 * The part of 「刀具够不够得着」: a 100 × 60 × 30 block with a pocket, a small through hole, a blind hole in the
 * front face and a counterbore underneath; and the ways a pocket's corners can be cut.
 */
export const BLOCK = { x: 50, y: 30, z: 30 }
export const POCKET = { x0: -42, x1: 12, y0: -21, y1: 21 }
/** Pocket depth and corner radius of the drawing: exactly the one-third rule. */
export const DEPTH = 18
export const RADIUS = 6
export const SIDE = { x: 31, z: 14, r: 5, depth: 18 }
export const BORE = { x: 31, y: 12, r: 8, depth: 8, hole: 3 }

export type Relief = "round" | "dogbone" | "tbone" | "tab"

/**
 * A square corner cut with a round tool of radius r: rounded (what the tool leaves), a dog-bone (the circle moved
 * out along the diagonal until it passes through the corner: centre r from it) or a T-bone (moved along the wall in X:
 * centre on that wall, r from the corner). `d1` and `d2` are the directions into and out of the corner.
 */
export function corner(p: V2, d1: V2, d2: V2, r: number, how: "round" | "dogbone" | "tbone", seg = 14): Ring {
  const along = (k1: number, k2: number): V2 => [p[0] + d1[0] * k1 + d2[0] * k2, p[1] + d1[1] * k1 + d2[1] * k2]
  let c: V2
  let start: V2
  let sweep = Math.PI
  if (how === "round") {
    c = along(-r, r)
    start = along(-r, 0)
    sweep = Math.PI / 2
  } else if (how === "dogbone") {
    c = along(-r * Math.SQRT1_2, r * Math.SQRT1_2)
    start = along(-r * Math.SQRT2, 0)
  } else if (Math.abs(d1[0]) > 0.5) {
    c = along(-r, 0)
    start = along(-2 * r, 0)
  } else {
    c = along(0, r)
    start = p
  }
  const a0 = Math.atan2(start[1] - c[1], start[0] - c[0])
  return Array.from({ length: seg + 1 }, (_, i) => {
    const a = a0 + (sweep * i) / seg
    return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)] as V2
  })
}

/** A pocket outline with its four corners cut that way. */
export function pocketRing(r: number, how: "round" | "dogbone" | "tbone" = "round", box = POCKET): Ring {
  const { x0, x1, y0, y1 } = box
  const [e, n, w, s]: V2[] = [[1, 0], [0, 1], [-1, 0], [0, -1]]
  return [...corner([x1, y0], e, n, r, how), ...corner([x1, y1], n, w, r, how), ...corner([x0, y1], w, s, r, how), ...corner([x0, y0], s, e, r, how)]
}

/** What the round tool leaves in the far right corner of the drawn square pocket. `skin`: drawn this much proud of the arc, so it doesn't flicker against the pocket's own wall. */
export function leftover(r: number, [px, py]: V2 = [POCKET.x1, POCKET.y1], [sx, sy]: V2 = [1, 1], skin = 0, seg = 14): Ring {
  const arc = Array.from({ length: seg + 1 }, (_, i) => {
    const a = (Math.PI / 2) * (i / seg)
    return [px - sx * (r - (r - skin) * Math.cos(a)), py - sy * (r - (r - skin) * Math.sin(a))] as V2
  })
  const out: Ring = [[px, py], ...arc.reverse()]
  return sx * sy > 0 ? out : out.reverse()
}

/** Area left in one corner: a square of side r less a quarter circle. */
export const leftoverArea = (r: number) => (1 - Math.PI / 4) * r * r

/** The rule of thumb: an inside corner radius of at least a third of the depth (Protolabs Network's CNC guide). */
export const ruleRadius = (depth: number) => depth / 3
/** How far the tool bends compared with one of the rule's radius, same depth and load: a cantilever's tip moves with L³/D⁴. */
export const bendRatio = (r: number, depth: number) => (ruleRadius(depth) / r) ** 4

export type Setup = "top" | "front" | "under"

/** The directions the part has to be cut from. The small through hole goes with whichever side is up first. */
export const setupsFor = (sideOnTop: boolean, boreOnTop: boolean): Setup[] => ["top", ...(sideOnTop ? [] : ["front" as const]), ...(boreOnTop ? [] : ["under" as const])]

/** Which way each feature can be reached from. */
export const REACH: Record<Setup, string[]> = { top: ["pocket", "hole"], front: ["side"], under: ["bore", "hole"] }

export function partSpec(o: { ring?: Ring; depth?: number; sideOnTop?: boolean; boreOnTop?: boolean; bare?: boolean; pocket?: Pocket }): SolidSpec {
  const z1 = BLOCK.z
  const pocket: Pocket = o.pocket ?? { id: "pocket", ring: o.ring ?? pocketRing(RADIUS), z: z1 - (o.depth ?? DEPTH) }
  const spec: SolidSpec = { ring: rect(-BLOCK.x, BLOCK.x, -BLOCK.y, BLOCK.y), z0: 0, z1, top: [pocket] }
  if (o.bare) return spec
  const hole: Pocket = { id: "hole", ring: circle(BORE.x, BORE.y, BORE.hole, 32), z: o.boreOnTop ? 0 : BORE.depth, open: true }
  if (o.boreOnTop) spec.top!.push({ id: "bore", ring: circle(BORE.x, BORE.y, BORE.r), z: z1 - BORE.depth, in: [hole] })
  else {
    spec.top!.push({ ...hole, open: true })
    // The hole comes out in the counterbore's ceiling, so the bottom face itself has only the counterbore in it.
    spec.under = [{ id: "bore", ring: circle(BORE.x, BORE.y, BORE.r), z: BORE.depth, in: [hole] }]
  }
  if (o.sideOnTop) spec.top!.push({ id: "side", ring: circle(SIDE.x, -13, SIDE.r), z: z1 - SIDE.depth })
  else spec.side = [{ id: "side", ...SIDE }]
  return spec
}
