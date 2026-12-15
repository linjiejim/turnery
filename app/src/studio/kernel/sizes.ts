// How big the selected parts are, for the status bar: each in the frame of the file it comes from and in
// the model's frame, and the box round all of them. The numbers come from the same box `check size` reads
// (body.ts), so what the bar shows is what the check would say about that part opened alone.
import { boundsOf, sizeOf } from "./body"
import { unplace } from "./assembly"
import type { Part, Step } from "./types"
import { r2, type V3 } from "./vec"

export type PartSize = {
  name: string
  /** In the part's own file: how it is drawn there, however the assembly turned it. */
  own: V3
  /** Where it sits in the model now. */
  now: V3
}

export type SizesResult = {
  /** The parts asked for that exist, in the model's order. */
  parts: PartSize[]
  /** The box round them all in the model's frame (the whole body when no part was named). */
  total: V3
  /** Where that box is: its lowest and highest corner. */
  box: [V3, V3]
  /** How many parts the model has (1 for a body that isn't split). */
  count: number
}

const sizeOfBox = (b: [V3, V3]): V3 => [r2(b[1][0] - b[0][0]), r2(b[1][1] - b[0][1]), r2(b[1][2] - b[0][2])]

/** A part's box in its own file's frame: the one it was compiled with, else the placed shape moved back. */
export function ownBox(p: Part): [V3, V3] {
  if (p.own) return p.own
  const pl = p.placement
  if (!pl || (!pl.rotate.length && pl.at.every((x) => x === 0))) return boundsOf(p.body)
  // Moving a shape consumes it, and p.body is still the assembly's: only a copy is turned back.
  const home = unplace(p.body.clone(), pl)
  try {
    return boundsOf(home)
  } finally {
    home.delete()
  }
}

/**
 * `names`: the parts to size (none: the whole model). A name that isn't a part is skipped; null when
 * nothing is left to measure.
 */
export function sizesOn(step: Step | null, names: string[]): SizesResult | null {
  if (!step?.body) return null
  const all = step.parts ?? []
  const count = Math.max(all.length, 1)
  if (!names.length) return { parts: [], total: sizeOf(step.body), box: boundsOf(step.body), count }
  // A body that isn't split is one part whose own frame is the model's.
  if (!all.length) {
    const size = sizeOf(step.body)
    return { parts: [{ name: step.mainName ?? "主体", own: size, now: size }], total: size, box: boundsOf(step.body), count }
  }
  const wanted = new Set(names)
  const chosen = all.filter((p) => wanted.has(p.name))
  if (!chosen.length) return null
  const boxes = chosen.map((p) => boundsOf(p.body))
  const lo = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b[0][k]))) as V3
  const hi = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b[1][k]))) as V3
  return {
    parts: chosen.map((p, i) => ({ name: p.name, own: p.placement ? sizeOfBox(ownBox(p)) : sizeOfBox(boxes[i]), now: sizeOfBox(boxes[i]) })),
    total: sizeOfBox([lo, hi]),
    box: [lo, hi],
    count,
  }
}
