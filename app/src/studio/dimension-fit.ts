// Which of the dimensions that could be drawn are drawn, for what the screen can hold. Pure functions on
// numbers (no DOM, no three.js): the layer measures the labels once, projects with the camera's matrices, and
// asks here. A dimension too short on screen isn't worth a label; of those that remain only so many fit, the
// ones that matter most; and a label that would sit on a better one is left out, never nudged aside (a
// label away from its line reads as another number's).

/** Why a dimension is wanted, most important first: what the person asked for beats what we offer. */
export const TIER = {
  /** The model's overall length, width and height (「显示尺寸」 on, nothing else pointed at). */
  overall: 1,
  /** A part file's parameter-driven dimensions (「显示尺寸」 on): the few that matter most, the screen decides which fit. */
  design: 2,
  /** What the pointer rests on. */
  hover: 3,
  /** The selected parts' dimensions, kept on. */
  selected: 4,
  /** A parameter row, a step row or a dimension the person pointed at in a panel, or one being edited. */
  asked: 5,
} as const

/** A dimension on screen: where its label sits (centre, px), how big it is, and how long its line is. */
export type Candidate = {
  id: string
  tier: number
  /** The parameter-driven kind first (Dim.priority: 3 parameter, 2 factor, 1 number). */
  priority: number
  /** The dimension line's length on screen, px. */
  length: number
  x: number
  y: number
  w: number
  h: number
  /** Asked for by the person: kept however short it is on screen. */
  asked?: boolean
}

export const MIN_LENGTH_PX = 30
export const MAX_LABELS = 20
/** Room kept between two labels, px. */
const GAP = 2

export type FitOptions = {
  minLength?: number
  max?: number
  /** The viewport, px: a label whose box is wholly outside it can't be seen, and must not use up a place of the cap. */
  view?: { w: number; h: number }
}

const overlaps = (a: Candidate, b: Candidate) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + GAP && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + GAP

/**
 * The ids to draw. Order of importance: selected, then pointed at, then driven by a parameter, then the larger
 * on screen. A candidate that overlaps one already kept, or comes after the cap, is dropped.
 */
export function chooseLabels(all: Candidate[], { minLength = MIN_LENGTH_PX, max = MAX_LABELS, view }: FitOptions = {}): Set<string> {
  const inView = (c: Candidate) => !view || (c.x + c.w / 2 > 0 && c.x - c.w / 2 < view.w && c.y + c.h / 2 > 0 && c.y - c.h / 2 < view.h)
  const worth = all.filter((c) => inView(c) && (c.asked || c.length >= minLength))
  worth.sort((a, b) => b.tier - a.tier || b.priority - a.priority || b.length - a.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const kept: Candidate[] = []
  for (const c of worth) {
    if (kept.length >= max) break
    if (kept.some((k) => overlaps(k, c))) continue
    kept.push(c)
  }
  return new Set(kept.map((c) => c.id))
}
