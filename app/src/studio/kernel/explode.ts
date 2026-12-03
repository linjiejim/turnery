// Where each part goes in the exploded view (all of it: the window's explode, `look`, `export`).
//
// An assembly's parts come apart the way they were put together: along the axis of a coaxial mate,
// away from the face a contact or flush mate put them on. A part mated to a part that moves goes with
// it, then on by its own distance (a pot in a lid rises further than the lid). Parts with no mates
// (and the parts a single file adds under new names) leave through the nearest side of the biggest of
// them, which stays put; so do the pieces of one placed copy (a split part file, a subassembly, a STEP
// model) among themselves, after the copy has moved as one. Each moves far enough to clear what it
// sits in, plus a gap.
//
// Pure math on boxes, so it runs on every display without touching the kernel.

export type V3 = [number, number, number]
export type Box = [V3, V3]

/** How a component was put in place, for its exploded view: from its mates, or written as `explode`. */
export type ExplodeHint = {
  /** The part it was mated to: it moves with that part, and clears it. */
  parent?: string
  /** Which way it moves, signed (a face's normal, a coaxial axis with a face across it, or written). */
  dir?: V3
  /** A coaxial axis with nothing to say which way: out of the end that sticks out further. */
  axis?: V3
  /** Parts placed together (one copy of a component) move as one, then come apart among themselves. */
  group?: string
}

export type ExplodePart = {
  name: string
  box: Box
  /** Its own explode from a split (the normal side moves off along the cut). */
  base: V3
  /** Moves by these rules: a component, or material added under a new part name. */
  moves: boolean
  hint?: ExplodeHint
  /** Asked only of parts that might stay put (the biggest of them, or of their copy, does). */
  volume: () => number
}

/** The gap between a part and what it came out of, as a share of the whole's size along the way it moves… */
export const GAP = 0.35
/** …and at least this (mm). */
export const MIN_GAP = 15

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1))
const centre = (b: Box): V3 => mul(add(b[0], b[1]), 0.5)
const union = (boxes: Box[]): Box => [
  [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b[0][k]))) as V3,
  [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b[1][k]))) as V3,
]

/** How far a box reaches along `d` (each end): its corners projected. Exact along an axis. */
function reach(b: Box, d: V3): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < 8; i++) {
    const s = dot([b[i & 1][0], b[(i >> 1) & 1][1], b[(i >> 2) & 1][2]], d)
    lo = Math.min(lo, s)
    hi = Math.max(hi, s)
  }
  return [lo, hi]
}

/** How far `part` must move along `d` to be clear of `from`: past its far end. */
function clearance(part: Box, from: Box, d: V3) {
  return Math.max(0, reach(from, d)[1] - reach(part, d)[0])
}

/**
 * A coaxial axis's sign: the end where the part sticks out further beyond what it sits in (a pin out of
 * its hole, not down through the box), else the side its middle is on, else the way the axis points most.
 */
function outOf(part: Box, around: Box, a: V3): V3 {
  const [p0, p1] = reach(part, a)
  const [q0, q1] = reach(around, a)
  const more = p1 - q1 - (q0 - p0)
  if (Math.abs(more) > 1e-6) return more > 0 ? a : mul(a, -1)
  const side = dot(sub(centre(part), centre(around)), a)
  if (Math.abs(side) > 1e-6) return side > 0 ? a : mul(a, -1)
  const k = [2, 1, 0].reduce((best, i) => (Math.abs(a[i]) > Math.abs(a[best]) + 1e-9 ? i : best), 2)
  return a[k] >= 0 ? a : mul(a, -1)
}

/** Out through the side of `of` that the middle of `part` is nearest to (or furthest beyond): +Z first on a tie. */
function nearestSide(part: Box, of: Box): V3 {
  const c = centre(part)
  let best: V3 = [0, 0, 1]
  let near = Infinity
  for (const k of [2, 1, 0]) {
    for (const s of [1, -1]) {
      const left = s > 0 ? of[1][k] - c[k] : c[k] - of[0][k]
      if (left < near - 1e-6) {
        near = left
        best = [0, 0, 0]
        best[k] = s
      }
    }
  }
  return best
}

/** Where each part is at full explode (added to where it is): see the top of this file. */
export function explodeVectors(parts: ExplodePart[]): V3[] {
  if (!parts.length) return []
  const whole = union(parts.map((p) => p.box))
  const byName = new Map(parts.map((p, k) => [p.name, k]))
  const groupOf = (k: number) => parts[k].hint?.group ?? `part:${parts[k].name}`
  // A parent that isn't there (or comes later) isn't one.
  const parentOf = (k: number) => {
    const name = parts[k].hint?.parent
    const j = name === undefined ? undefined : byName.get(name)
    return j !== undefined && j < k ? j : undefined
  }

  // Parts placed together, in order of their first part.
  const groups = new Map<string, number[]>()
  parts.forEach((p, k) => {
    if (!p.moves) return
    const g = groupOf(k)
    groups.set(g, [...(groups.get(g) ?? []), k])
  })
  const boxOf = (members: number[]) => union(members.map((k) => parts[k].box))

  // The biggest group with no mates and no written direction stays put; the others with no mates leave it.
  let anchor: string | null = null
  let most = -Infinity
  for (const [g, members] of groups) {
    const lead = members[0]
    if (parentOf(lead) !== undefined || parts[lead].hint?.dir) continue
    const v = members.reduce((s, k) => s + parts[k].volume(), 0)
    if (v > most) {
      most = v
      anchor = g
    }
  }

  const total = parts.map((p) => p.base)
  for (const [g, members] of groups) {
    const lead = members[0]
    const hint = parts[lead].hint
    const box = boxOf(members)
    const parent = parentOf(lead)
    let move: V3 = [0, 0, 0]
    if (g !== anchor) {
      let from: Box
      let d: V3
      if (parent !== undefined) {
        from = parts[parent].box
        if (hint?.dir) d = unit(hint.dir)
        else {
          // Out of the end that sticks out of everything it hangs from (a pin out of a lid on a box).
          const chain: Box[] = []
          for (let j: number | undefined = parent; j !== undefined; j = parentOf(j)) chain.push(parts[j].box)
          d = hint?.axis ? outOf(box, union(chain), unit(hint.axis)) : nearestSide(box, from)
        }
      } else {
        from = anchor ? boxOf(groups.get(anchor)!) : whole
        d = hint?.dir ? unit(hint.dir) : nearestSide(box, from)
      }
      // With what it is mated to (as far as that one went), then on by its own distance.
      move = add(parent !== undefined ? total[parent] : [0, 0, 0], mul(d, clearance(box, from, d) + gapAlong(whole, d)))
    }
    // The pieces of one copy (a split part file, a subassembly, a STEP model) come apart among themselves.
    const inside = spread(members.map((k) => parts[k]), box)
    members.forEach((k, i) => (total[k] = add(parts[k].base, add(move, inside[i]))))
  }
  return total
}

/** The gap left between a part and what it came off, for a whole this big along `d`. */
function gapAlong(whole: Box, d: V3) {
  const [lo, hi] = reach(whole, d)
  return Math.max(MIN_GAP, GAP * (hi - lo))
}

/** Pieces with nothing to say how they fit: the biggest stays, the others leave through its nearest side. */
function spread(pieces: ExplodePart[], whole: Box): V3[] {
  if (pieces.length < 2) return pieces.map(() => [0, 0, 0])
  const sizes = pieces.map((p) => p.volume())
  const big = pieces[sizes.indexOf(Math.max(...sizes))]
  return pieces.map((p) => {
    if (p === big) return [0, 0, 0]
    const d = nearestSide(p.box, big.box)
    return mul(d, clearance(p.box, big.box, d) + gapAlong(whole, d))
  })
}
