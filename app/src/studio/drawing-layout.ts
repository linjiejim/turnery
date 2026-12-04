// The drawing sheet's layout, in paper millimetres (y down): which paper and scale, where each view
// sits, and where each of its dimensions goes. Pure functions, no DOM: ui/drawing-sheet.tsx draws
// what comes out.
//
// Dimensions are placed as a draughtsman would: lengths in rows along each side of a view, the
// shortest nearest the outline and a fixed pitch between rows, so that extension lines never cross
// another dimension; callouts (⌀, R, chamfers, counts) on a short leader into free paper. Every
// candidate position is checked against everything placed before it: no words on words, no words
// on a line, no dimension line across another, no callout's words over the part's lines. What finds
// no place (after its view's other sides and the other views it reads true in) is left out and
// counted; the sheet says how many.
import type { DimGeom2, SheetDim, SheetView, ViewName } from "./kernel/drawing"

export type V2 = [number, number]
/** x0, y0, x1, y1. */
export type Rect = [number, number, number, number]
export type Sheet = { name: "A4" | "A3"; w: number; h: number }

export const SHEETS: Sheet[] = [
  { name: "A4", w: 297, h: 210 },
  { name: "A3", w: 420, h: 297 },
]
/** Preferred scales (GB/T 14690), largest first: enlargements for small parts, down to 1:1000 for a building's worth. */
export const SCALES = [10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500, 1 / 1000]
export const MARGIN = 10
export const TITLE = { w: 180, h: 28 }
/** Height of the dimension words. */
export const FONT = 3
/** A note's line above the title block. */
export const NOTE_LINE = 4.5

/** Between a dimension line and its words. */
const TEXT_GAP = 1
/** From the outline to the first row of dimensions, and between rows. */
export const ROW0 = 8
export const PITCH = 7
/** An extension line starts this far off the part and runs this far past its dimension line. */
const EXT_GAP = 1
const EXT_OVER = 1.5
export const ARROW = 2.5
/** The least room between words and anything else. */
const CLEAR = 0.6
/** Rows of dimensions on one side of a view; the overall size goes past them. */
export const MAX_ROWS = 3
/** How far off the outline (paper mm, or 30 % of the view) a length may start: further, and it's left out. */
const OFF_PART = 12
/** Callouts on one view. */
export const MAX_CALLOUTS = 12
/** Between one view's dimensions and the next view's. */
const VIEW_GAP = 8
/** Leader lengths tried, shortest first, and their directions (degrees, paper: 45 is down and right); never level or plumb. */
const LEADER_LENGTHS = [6, 9, 13, 18, 25, 34]
const LEADER_ANGLES = [-45, -135, 45, 135, -30, -60, -120, -150, 30, 60, 120, 150]

/**
 * How wide `s` is set at `size` mm: CJK characters are square, digits and Latin about half that.
 * Measured on Noto Sans SC / PingFang (what the sheet asks for) and rounded up, so a box is never
 * narrower than its words.
 */
export function textWidth(s: string, size = FONT): number {
  let em = 0
  for (const ch of s) {
    const c = ch.codePointAt(0)!
    if ((c >= 0x2e80 && c <= 0x9fff) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xffef) || (c >= 0x3000 && c <= 0x303f)) em += 1
    else if (ch === " ") em += 0.28
    else if (ch === "." || ch === "," || ch === ":" || ch === "'" || ch === "|") em += 0.28
    else if (ch === "-" || ch === "(" || ch === ")" || ch === "/") em += 0.36
    else if (/[0-9]/.test(ch)) em += 0.56
    else if (/[A-Z]/.test(ch)) em += 0.66
    else if (/[a-z]/.test(ch)) em += 0.53
    else if (ch === "⌀" || ch === "×" || ch === "±" || ch === "↧" || ch === "°" || ch === "=") em += 0.62
    else em += 0.7
  }
  return em * size
}

/** One dimension as drawn: strokes, arrow heads, the words. */
export type PlacedDim = {
  dim: SheetDim
  text: string
  /** Dimension and leader lines. */
  lines: [V2, V2][]
  /** Extension lines (thin, may cross each other). */
  ext: [V2, V2][]
  /** Arrow heads: the tip, and the way the head's body runs from it (unit). */
  arrows: { tip: V2; dir: V2 }[]
  /** A leader's dot on the part. */
  dot?: V2
  /** A pitch circle. */
  circle?: { c: V2; r: number }
  /** Where the words' baseline starts (`anchor`), turned `angle` degrees. */
  label: { at: V2; angle: number; anchor: "start" | "middle" | "end" }
  /** The words' box, for checking. */
  box: Rect
}

export type ViewLayout = {
  view: SheetView
  /** Paper position of the outline's top-left corner (the view's min u, max v), and paper mm per model mm. */
  origin: V2
  k: number
  dims: PlacedDim[]
}

export type SheetLayout = {
  sheet: Sheet
  /** The scale of the three views. */
  s: number
  views: ViewLayout[]
  /** Dimensions that found no room (counted, not drawn). */
  omitted: number
  /** The notes above the title block, bottom one last. */
  notes: string[]
  /** The isometric view asked for but no room left for it. */
  isoLeftOut: boolean
}

// ---------------------------------------------------------------- geometry

const sub = (a: V2, b: V2): V2 => [a[0] - b[0], a[1] - b[1]]
const add = (a: V2, b: V2): V2 => [a[0] + b[0], a[1] + b[1]]
const mul = (a: V2, k: number): V2 => [a[0] * k, a[1] * k]
const dot = (a: V2, b: V2) => a[0] * b[0] + a[1] * b[1]
const len = (a: V2) => Math.hypot(a[0], a[1])
const norm = (a: V2): V2 => mul(a, 1 / (len(a) || 1))

export const rectsOverlap = (a: Rect, b: Rect, pad = 0) => a[0] < b[2] + pad && b[0] < a[2] + pad && a[1] < b[3] + pad && b[1] < a[3] + pad
const grow = (r: Rect, d: number): Rect => [r[0] - d, r[1] - d, r[2] + d, r[3] + d]
const union = (a: Rect, b: Rect): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
const segBox = ([a, b]: [V2, V2]): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]

/** Does the segment pass through the rectangle (touching counts)? */
export function segmentHitsRect([a, b]: [V2, V2], r: Rect): boolean {
  // Liang–Barsky: clip the segment's parameter range to the box.
  let t0 = 0
  let t1 = 1
  const d = sub(b, a)
  const clip = (p: number, q: number) => {
    if (Math.abs(p) < 1e-12) return q >= 0
    const t = q / p
    if (p < 0) {
      if (t > t1) return false
      if (t > t0) t0 = t
    } else {
      if (t < t0) return false
      if (t < t1) t1 = t
    }
    return true
  }
  return clip(-d[0], a[0] - r[0]) && clip(d[0], r[2] - a[0]) && clip(-d[1], a[1] - r[1]) && clip(d[1], r[3] - a[1]) && t0 <= t1
}

/**
 * Do two segments cross, or run along each other (or end a sliver short of each other: closer than
 * `gap`)? Meeting end to end (within `tol`), as two dimensions sharing an extension line do, or a
 * chain of lengths in one row, isn't a clash.
 */
export function segmentsClash(p: [V2, V2], q: [V2, V2], gap = 0, tol = 0.05): boolean {
  const r = sub(p[1], p[0])
  const s = sub(q[1], q[0])
  const rr = len(r)
  const ss = len(s)
  if (rr < 1e-9 || ss < 1e-9) return false
  const cross = r[0] * s[1] - r[1] * s[0]
  const qp = sub(q[0], p[0])
  if (Math.abs(cross) < 1e-9 * rr * ss) {
    // Parallel: a clash when on (or within `gap` of) the same line and overlapping along it.
    const off = Math.abs(qp[0] * r[1] - qp[1] * r[0]) / rr
    if (off > Math.max(gap, tol)) return false
    const u = norm(r)
    const a0 = 0
    const a1 = rr
    const b0 = dot(qp, u)
    const b1 = dot(sub(q[1], p[0]), u)
    const overlap = Math.min(a1, Math.max(b0, b1)) - Math.max(a0, Math.min(b0, b1))
    if (overlap > tol) return true
    if (overlap >= -tol) return false
    return overlap > -gap
  }
  const t = (qp[0] * s[1] - qp[1] * s[0]) / cross
  const u = (qp[0] * r[1] - qp[1] * r[0]) / cross
  const et = tol / rr
  const eu = tol / ss
  return t > et && t < 1 - et && u > eu && u < 1 - eu
}

/** The box of words set from `at` along `angle` (degrees, paper), anchored `anchor`, `w` long. */
function wordsBox(at: V2, angle: number, anchor: "start" | "middle" | "end", w: number): Rect {
  const a = (angle * Math.PI) / 180
  const along: V2 = [Math.cos(a), Math.sin(a)]
  const up: V2 = [Math.sin(a), -Math.cos(a)]
  const s0 = anchor === "start" ? 0 : anchor === "middle" ? -w / 2 : -w
  const corners = [s0, s0 + w].flatMap((s) => [-0.22 * FONT, 0.9 * FONT].map((h) => add(at, add(mul(along, s), mul(up, h)))))
  return [Math.min(...corners.map((c) => c[0])), Math.min(...corners.map((c) => c[1])), Math.max(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[1]))]
}

// ---------------------------------------------------------------- one view's dimensions

/** A view's lines on paper, by cells: what a callout's words mustn't land on. */
class LineGrid {
  private cells = new Map<number, number[]>()
  private static readonly CELL = 4
  private readonly segs: number[]
  constructor(segs: number[]) {
    this.segs = segs
    const C = LineGrid.CELL
    for (let i = 0; i < segs.length; i += 4) {
      const x0 = Math.floor(Math.min(segs[i], segs[i + 2]) / C)
      const x1 = Math.floor(Math.max(segs[i], segs[i + 2]) / C)
      const y0 = Math.floor(Math.min(segs[i + 1], segs[i + 3]) / C)
      const y1 = Math.floor(Math.max(segs[i + 1], segs[i + 3]) / C)
      // Long diagonal lines are few; their boxes' cells are fine.
      for (let x = x0; x <= x1; x++)
        for (let y = y0; y <= y1; y++) {
          const k = x * 65536 + y
          const list = this.cells.get(k)
          if (list) list.push(i)
          else this.cells.set(k, [i])
        }
    }
  }
  hits(r: Rect): boolean {
    const C = LineGrid.CELL
    const seen = new Set<number>()
    for (let x = Math.floor(r[0] / C); x <= Math.floor(r[2] / C); x++)
      for (let y = Math.floor(r[1] / C); y <= Math.floor(r[3] / C); y++)
        for (const i of this.cells.get(x * 65536 + y) ?? []) {
          if (seen.has(i)) continue
          seen.add(i)
          const s = this.segs
          if (segmentHitsRect([[s[i], s[i + 1]], [s[i + 2], s[i + 3]]], r)) return true
        }
    return false
  }
}

/**
 * Places dimensions around one view, in coordinates local to it: its outline from (0, 0) to (w, h).
 * Keeps everything placed so far, and checks each new one against it.
 */
export class ViewPlacer {
  readonly w: number
  readonly h: number
  readonly view: SheetView
  readonly k: number
  readonly placed: PlacedDim[] = []
  callouts = 0
  private readonly names: boolean
  private grid: LineGrid | null = null
  constructor(view: SheetView, k: number, names: boolean) {
    this.view = view
    this.k = k
    this.names = names
    this.w = (view.bbox[1][0] - view.bbox[0][0]) * k
    this.h = (view.bbox[1][1] - view.bbox[0][1]) * k
  }

  /** View coordinates → this view's paper coordinates. */
  P = (p: V2): V2 => [(p[0] - this.view.bbox[0][0]) * this.k, (this.view.bbox[1][1] - p[1]) * this.k]
  /** A direction in view coordinates → on paper. */
  private D = (d: V2): V2 => [d[0], -d[1]]

  /** The view's own lines on paper (callouts' words keep off them). */
  private lines(): LineGrid {
    if (this.grid) return this.grid
    const all = [...this.view.visible, ...this.view.hidden, ...this.view.centre]
    const out = new Array<number>(all.length)
    for (let i = 0; i < all.length; i += 2) {
      const [x, y] = this.P([all[i], all[i + 1]])
      out[i] = x
      out[i + 1] = y
    }
    return (this.grid = new LineGrid(out))
  }

  /** How far the dimensions reach past the outline on each side. */
  reach(): { l: number; t: number; r: number; b: number } {
    let box: Rect = [0, 0, this.w, this.h]
    for (const d of this.placed) {
      box = union(box, d.box)
      for (const l of [...d.lines, ...d.ext]) box = union(box, segBox(l))
      if (d.circle) box = union(box, [d.circle.c[0] - d.circle.r, d.circle.c[1] - d.circle.r, d.circle.c[0] + d.circle.r, d.circle.c[1] + d.circle.r])
    }
    return { l: -box[0], t: -box[1], r: box[2] - this.w, b: box[3] - this.h }
  }

  /** Is `c` clear of everything placed? Callouts also keep their words off the view's lines. */
  private fits(c: PlacedDim, callout: boolean): boolean {
    if (callout ? this.lines().hits(grow(c.box, 0.2)) : rectsOverlap(c.box, [0, 0, this.w, this.h], CLEAR)) return false
    for (const p of this.placed) {
      if (rectsOverlap(c.box, p.box, CLEAR)) return false
      for (const l of [...p.lines, ...p.ext]) if (segmentHitsRect(l, grow(c.box, 0.3))) return false
      for (const l of [...c.lines, ...c.ext]) if (segmentHitsRect(l, grow(p.box, 0.3))) return false
      for (const a of c.lines) for (const b of p.lines) if (segmentsClash(a, b, 1.5)) return false
      // An extension line may cross a callout's leader, never a dimension line.
      if (!p.dot) for (const a of c.ext) for (const b of p.lines) if (segmentsClash(a, b)) return false
      if (!c.dot) for (const a of c.lines) for (const b of p.ext) if (segmentsClash(a, b)) return false
      if (p.circle && rectHitsCircle(c.box, p.circle)) return false
      if (c.circle && rectHitsCircle(p.box, c.circle)) return false
    }
    return true
  }

  private commit(c: PlacedDim, callout: boolean) {
    this.placed.push(c)
    if (callout) this.callouts++
  }

  /**
   * Where a length goes on paper: its ends, which way it runs (level, plumb or sloping), and the side
   * it'd rather be on (`n`, outwards): the edge of the outline nearer what it measures (short extension
   * lines), else where its offset points. The overall size goes where it says.
   */
  side(g: Extract<DimGeom2, { type: "line" }>, overall = false) {
    const a = this.P(g.a)
    const b = this.P(g.b)
    const tu = norm(sub(b, a))
    const axis = Math.abs(tu[1]) < 1e-6 ? "h" : Math.abs(tu[0]) < 1e-6 ? "v" : null
    const off = this.D(g.offset)
    /** +1 / −1: which edge across `k` (0: x, 1: y) the measured line is clearly nearer; 0 when it's in the middle fifth. */
    const nearer = (k: 0 | 1, size: number) => {
      const at = (a[k] + b[k]) / 2 - size / 2
      return Math.abs(at) > 0.1 * size ? Math.sign(at) : 0
    }
    let n: V2
    if (axis === "h") n = [0, (overall ? 0 : nearer(1, this.h)) || Math.sign(off[1]) || ((a[1] + b[1]) / 2 > this.h / 2 ? 1 : -1)]
    else if (axis === "v") n = [(overall ? 0 : nearer(0, this.w)) || Math.sign(off[0]) || ((a[0] + b[0]) / 2 > this.w / 2 ? 1 : -1), 0]
    else {
      n = [-tu[1], tu[0]]
      if (dot(n, off) < 0 || (len(off) < 1e-9 && dot(n, sub([this.w / 2, this.h / 2], a)) > 0)) n = mul(n, -1)
    }
    return { a, b, tu, axis, n, L: len(sub(b, a)) }
  }

  /**
   * A length: in the first free row on its side (`flip`: the other side), words between the arrows
   * or, when they don't fit there, just past one end. False when no row has room.
   */
  linear(dim: SheetDim, g: Extract<DimGeom2, { type: "line" }>, flip: boolean): boolean {
    const text = this.names ? dim.text : dim.plain
    const { a, b, tu, axis, L, n: side } = this.side(g, dim.overall)
    if (L < 0.5) return false
    // Measured from a datum well off the part (a sketch plane 250 mm under a part drawn where it sits in
    // its assembly): no room for that on a sheet of the part.
    const off = (p: V2) => Math.hypot(Math.max(0, -p[0], p[0] - this.w), Math.max(0, -p[1], p[1] - this.h))
    if (Math.max(off(a), off(b)) > Math.max(OFF_PART, 0.3 * Math.max(this.w, this.h))) return false
    const n = flip ? mul(side, -1) : side
    // The overall size goes past whatever is on its side already (it was placed last).
    const rows = dim.overall ? MAX_ROWS + 4 : MAX_ROWS
    const w = textWidth(text)
    // The words read left to right, or upwards (paper y runs down: −90° is up).
    let angle = (Math.atan2(tu[1], tu[0]) * 180) / Math.PI
    if (angle >= 90 - 1e-6) angle -= 180
    else if (angle < -90 - 1e-6) angle += 180
    const ra = (angle * Math.PI) / 180
    const r: V2 = [Math.cos(ra), Math.sin(ra)]
    const up: V2 = [Math.sin(ra), -Math.cos(ra)]
    // Rows run along n at a fixed pitch from the outline's edge on that side; a length measured from
    // further out (a datum off the part) starts at the first row clear of it. A sloping one: rows off the measured line itself.
    const pa = dot(a, n)
    const pb = dot(b, n)
    const edge = axis === "h" ? (n[1] > 0 ? this.h : 0) : axis === "v" ? (n[0] > 0 ? this.w : 0) : pa
    const first = axis ? Math.max(0, Math.ceil((Math.max(pa, pb) - edge - 0.5) / PITCH)) : 0
    for (let row = first; row < first + rows; row++) {
      const T = edge + (axis ? ROW0 : 0.75 * ROW0) + row * PITCH
      const at = (p: V2): V2 => add(p, mul(n, T - dot(p, n)))
      const a2 = at(a)
      const b2 = at(b)
      const ext: [V2, V2][] = []
      for (const [p, q] of [[a, a2], [b, b2]] as [V2, V2][]) {
        const d = sub(q, p)
        const dl = len(d)
        if (dl < EXT_GAP + 0.2) continue
        const du = mul(d, 1 / dl)
        ext.push([add(p, mul(du, EXT_GAP)), add(q, mul(du, EXT_OVER))])
      }
      const sa = dot(a2, r)
      const sb = dot(b2, r)
      const lo = Math.min(sa, sb)
      const hi = Math.max(sa, sb)
      const base = sa <= sb ? a2 : b2
      const q = (s: number) => add(base, mul(r, s - lo))
      const inside = hi - lo >= w + 2 * ARROW + 1
      const options: ("mid" | "after" | "before")[] = inside ? ["mid"] : ["after", "before"]
      for (const where of options) {
        const pad = ARROW + 1
        const s0 = where === "mid" ? (lo + hi) / 2 : where === "after" ? hi + pad : lo - pad
        const anchor = where === "mid" ? "middle" : where === "after" ? "start" : "end"
        const labelAt = add(q(s0), mul(up, TEXT_GAP))
        const box = wordsBox(labelAt, angle, anchor, w)
        const line: [V2, V2] = where === "mid" ? [q(lo), q(hi)] : where === "after" ? [q(lo - pad), q(hi + pad + w)] : [q(lo - pad - w), q(hi + pad)]
        const out = where === "mid" ? 1 : -1
        const c: PlacedDim = {
          dim,
          text,
          lines: [line],
          ext,
          arrows: [
            { tip: q(lo), dir: mul(r, out) },
            { tip: q(hi), dir: mul(r, -out) },
          ],
          label: { at: labelAt, angle, anchor },
          box,
        }
        if (this.fits(c, false)) {
          this.commit(c, false)
          return true
        }
      }
    }
    return false
  }

  /**
   * A callout (⌀8, R4, 6× 均布…): a leader from the point on the part out to free paper, the words on
   * a short shoulder. Tries directions nearest its own first, short leaders before long.
   */
  leader(dim: SheetDim, at: V2, dir: V2, circle?: { c: V2; r: number }): boolean {
    if (this.callouts >= MAX_CALLOUTS) return false
    const text = this.names ? dim.text : dim.plain
    const w = textWidth(text)
    const A = this.P(at)
    const d0 = len(dir) > 1e-9 ? norm(this.D(dir)) : ([Math.SQRT1_2, -Math.SQRT1_2] as V2)
    const want = (Math.atan2(d0[1], d0[0]) * 180) / Math.PI
    const gap = (x: number) => Math.abs(((x - want + 540) % 360) - 180)
    const angles = [...LEADER_ANGLES].sort((p, q) => gap(p) - gap(q))
    for (const L of LEADER_LENGTHS)
      for (const ang of angles) {
        const ra = (ang * Math.PI) / 180
        const E = add(A, mul([Math.cos(ra), Math.sin(ra)], L))
        const right = Math.cos(ra) > 0
        const S = add(E, [right ? w + 1 : -(w + 1), 0])
        const labelAt: V2 = [E[0] + (right ? 0.5 : -0.5), E[1] - TEXT_GAP]
        const box = wordsBox(labelAt, 0, right ? "start" : "end", w)
        const c: PlacedDim = { dim, text, lines: [[A, E], [E, S]], ext: [], arrows: [], dot: A, label: { at: labelAt, angle: 0, anchor: right ? "start" : "end" }, box, ...(circle ? { circle } : {}) }
        if (this.fits(c, true)) {
          this.commit(c, true)
          return true
        }
      }
    return false
  }

  /** A pitch circle: drawn round its centre, its size on a leader from a point on it. */
  circle(dim: SheetDim, g: Extract<DimGeom2, { type: "circle" }>): boolean {
    const r = g.r
    for (const deg of [45, 135, -45, -135, 90, -90]) {
      const ra = (deg * Math.PI) / 180
      const dir: V2 = [Math.cos(ra), Math.sin(ra)]
      if (this.leader(dim, add(g.c, mul(dir, r)), dir, { c: this.P(g.c), r: r * this.k })) return true
    }
    return false
  }
}

/** Does a circle's line run through the box? */
function rectHitsCircle(r: Rect, c: { c: V2; r: number }): boolean {
  const nx = Math.max(r[0], Math.min(c.c[0], r[2]))
  const ny = Math.max(r[1], Math.min(c.c[1], r[3]))
  const near = Math.hypot(nx - c.c[0], ny - c.c[1])
  const far = Math.max(...[r[0], r[2]].flatMap((x) => [r[1], r[3]].map((y) => Math.hypot(x - c.c[0], y - c.c[1]))))
  return near <= c.r + 0.3 && far >= c.r - 0.3
}

type Entry = { dim: SheetDim; options: { view: ViewName; geom: DimGeom2 }[] }

/**
 * Every view's dimensions placed at scale `k`: lengths shortest first (the overall size last, so it
 * lands outermost), each on its own side of its own view, else in another view it reads true in,
 * else on the far side; then callouts, the more important first. Returns the placers and how many
 * found no room.
 */
export function placeDims(views: SheetView[], k: number, names: boolean): { placers: Map<ViewName, ViewPlacer>; omitted: number } {
  const placers = new Map(views.filter((v) => v.name !== "iso").map((v) => [v.name, new ViewPlacer(v, k, names)]))
  const entries: Entry[] = views.filter((v) => v.name !== "iso").flatMap((v) => v.dims.map((dim) => ({ dim, options: [{ view: v.name, geom: dim.geom }, ...(dim.alt ?? []).filter((o) => placers.has(o.view))] })))
  const paperLength = (e: Entry) => {
    const g = e.options[0].geom
    return g.type === "line" ? Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) * k : 0
  }
  const byLength = (a: Entry, b: Entry) => Number(!!a.dim.overall) - Number(!!b.dim.overall) || paperLength(a) - paperLength(b) || (b.dim.priority ?? 0) - (a.dim.priority ?? 0)
  const lines = entries.filter((e) => e.options[0].geom.type === "line")
  const first = chosen(lines, placers, names)
  // The chosen ones first, shortest nearest the outline; the rest after, where room is left (another view, the far side).
  const lengths = [...lines.filter((e) => first.has(e)).sort(byLength), ...lines.filter((e) => !first.has(e)).sort(byLength)]
  // Pitch circles before the other callouts: the circle itself is drawn where it is, and the words of a hole
  // on it (「⌀8（bolt）」 with the names on) would otherwise sit across its line and leave it no room at all.
  const isCircle = (e: Entry) => Number(e.options[0].geom.type === "circle")
  const callouts = entries.filter((e) => e.options[0].geom.type !== "line").sort((a, b) => isCircle(b) - isCircle(a) || (b.dim.priority ?? 0) - (a.dim.priority ?? 0))
  let omitted = 0
  for (const e of lengths) {
    const tries = [false, true].flatMap((flip) => e.options.map((o) => ({ ...o, flip })))
    if (!tries.some((o) => placers.get(o.view)!.linear(e.dim, o.geom as Extract<DimGeom2, { type: "line" }>, o.flip))) omitted++
  }
  for (const e of callouts) {
    const { view, geom } = e.options[0]
    const p = placers.get(view)!
    const ok = geom.type === "circle" ? p.circle(e.dim, geom) : geom.type === "leader" ? p.leader(e.dim, geom.at, geom.dir) : false
    if (!ok) omitted++
  }
  return { placers, omitted }
}

/**
 * Which lengths get the rows on their side when not all fit: each side has room for MAX_ROWS lengths
 * over any one spot (lengths that overlap can't share a row), and goes to the more important first: a
 * parameter's before a plain number, then the longer (a hole's place on the part before the pitch of
 * the ribs around it). The overall size has a row of its own.
 */
function chosen(lines: Entry[], placers: Map<ViewName, ViewPlacer>, names: boolean): Set<Entry> {
  const sides = new Map<string, { e: Entry; lo: number; hi: number; length: number }[]>()
  const out = new Set<Entry>()
  for (const e of lines) {
    const { view, geom } = e.options[0]
    const p = placers.get(view)!
    const s = p.side(geom as Extract<DimGeom2, { type: "line" }>, e.dim.overall)
    if (e.dim.overall || !s.axis) {
      out.add(e)
      continue
    }
    const k = s.axis === "h" ? 0 : 1
    const lo = Math.min(s.a[k], s.b[k])
    let hi = Math.max(s.a[k], s.b[k])
    const w = textWidth(names ? e.dim.text : e.dim.plain)
    // Words that don't fit between the arrows go past the end.
    if (hi - lo < w + 2 * ARROW + 1) hi += ARROW + 1 + w
    const key = `${view} ${s.axis} ${s.n[0]} ${s.n[1]}`
    sides.set(key, [...(sides.get(key) ?? []), { e, lo, hi, length: s.L }])
  }
  for (const list of sides.values()) {
    const kept: { lo: number; hi: number }[] = []
    list.sort((a, b) => (b.e.dim.priority ?? 0) - (a.e.dim.priority ?? 0) || b.length - a.length)
    for (const x of list) {
      // How many kept ones run over the busiest stretch of this one (end to end is a chain, one row).
      const ends = [x.lo, x.hi, ...kept.flatMap((y) => [y.lo, y.hi])].filter((at) => at >= x.lo && at <= x.hi).sort((p, q) => p - q)
      const mids = ends.slice(1).map((at, i) => (at + ends[i]) / 2)
      const depth = Math.max(0, ...mids.map((m) => kept.filter((y) => y.lo < m && m < y.hi).length))
      if (depth >= MAX_ROWS) continue
      kept.push(x)
      out.add(x.e)
    }
  }
  return out
}

// ---------------------------------------------------------------- the sheet

export type LayoutOptions = {
  names: boolean
  iso: boolean
  /** Notes for above the title block (the drawing's own). */
  notes?: string[]
  /** The note saying how many dimensions were left out. */
  omittedNote: (n: number) => string
}

/**
 * The sheet: the biggest preferred scale at which the views and their dimensions fit on A4 (else A3),
 * first-angle (top view under the front view, left view to its right), clear of the title block; the
 * isometric view in the room left at the bottom right.
 */
export function layoutSheet(views: SheetView[], opts: LayoutOptions): SheetLayout {
  const by = (n: ViewName) => views.find((v) => v.name === n)
  const front = by("front")
  const top = by("top")
  const left = by("left")
  const iso = opts.iso ? by("iso") : undefined
  const size = (v?: SheetView): V2 => (v ? [v.bbox[1][0] - v.bbox[0][0], v.bbox[1][1] - v.bbox[0][1]] : [0, 0])
  let fallback: SheetLayout | null = null
  for (const sheet of SHEETS)
    for (const s of SCALES) {
      // Not even the bare views fit: no need to place anything.
      const [fw, fh] = size(front)
      const [lw] = size(left)
      const [, th] = size(top)
      if ((fw + lw) * s > sheet.w - 2 * MARGIN || (fh + th) * s > sheet.h - 2 * MARGIN) continue
      const got = trySheet(sheet, s, views, front, top, left, iso, opts)
      if (got) return got
    }
  // Nothing fits (views too long and thin for any paper): the smallest scale on A3, whatever spills.
  fallback = trySheet(SHEETS[1], SCALES[SCALES.length - 1], views, front, top, left, iso, opts, true)
  return fallback!
}

function trySheet(sheet: Sheet, s: number, views: SheetView[], front: SheetView | undefined, top: SheetView | undefined, left: SheetView | undefined, iso: SheetView | undefined, opts: LayoutOptions, force = false): SheetLayout | null {
  const { placers, omitted } = placeDims(views, s, opts.names)
  const notes = [...(opts.notes ?? []), ...(omitted ? [opts.omittedNote(omitted)] : [])]
  const title: Rect = [sheet.w - MARGIN - TITLE.w, sheet.h - MARGIN - TITLE.h - notes.length * NOTE_LINE - (notes.length ? 2 : 0), sheet.w - MARGIN, sheet.h - MARGIN]
  const box = (v: SheetView | undefined) => {
    const p = v && placers.get(v.name)
    if (!p) return { w: 0, h: 0, l: 0, t: 0, r: 0, b: 0 }
    return { w: p.w, h: p.h, ...p.reach() }
  }
  const F = box(front)
  const T = box(top)
  const Lv = box(left)
  /** The three views' width and height with their dimensions, for these gaps between them. */
  function groupSize(gx: number, gy: number): V2 {
    const fx = Math.max(F.l, T.l)
    const fy = Math.max(F.t, Lv.t)
    const w = Math.max(fx + F.w + F.r, left ? fx + F.w + gx + Lv.w + Lv.r : 0, top ? fx + T.w + T.r : 0)
    const h = Math.max(fy + F.h + F.b, top ? fy + F.h + gy + T.h + T.b : 0, left ? fy + Lv.h + Lv.b : 0)
    return [w, h]
  }
  let gapX = left ? Math.max(F.r + Lv.l + VIEW_GAP, 12) : 0
  let gapY = top ? Math.max(F.b + T.t + VIEW_GAP, 12) : 0
  // The top view (under the front) and the left view (beside it) only meet at a corner, but their
  // dimensions can: the top view's on its right against the left view's below it. Then move one of them
  // clear, whichever takes less paper: the top view down, or the left view across.
  if (top && left) {
    const topRight = T.w + T.r
    const leftStart = F.w + gapX - Lv.l
    const leftBottom = Lv.h + Lv.b
    const topStart = F.h + gapY - T.t
    if (topRight + VIEW_GAP > leftStart && leftBottom + VIEW_GAP > topStart) {
      const down = leftBottom + VIEW_GAP - topStart
      const across = topRight + VIEW_GAP - leftStart
      // The one that still fits the paper; both or neither, the smaller move.
      const fitsDown = groupSize(gapX, gapY + down)[1] <= sheet.h - 2 * MARGIN
      const fitsAcross = groupSize(gapX + across, gapY)[0] <= sheet.w - 2 * MARGIN
      if (fitsDown !== fitsAcross ? fitsDown : down <= across) gapY += down
      else gapX += across
    }
  }
  // Relative to the group's top-left: the front view's outline.
  const fx = Math.max(F.l, T.l)
  const fy = Math.max(F.t, Lv.t)
  const at = { front: [fx, fy] as V2, left: [fx + F.w + gapX, fy] as V2, top: [fx, fy + F.h + gapY] as V2 }
  const [gw, gh] = groupSize(gapX, gapY)
  const roomW = sheet.w - 2 * MARGIN
  const roomH = sheet.h - 2 * MARGIN
  if (!force && (gw > roomW || gh > roomH)) return null
  /** Each view's outline and dimensions on paper, the group's top-left at (ox, oy). */
  const rects = (ox: number, oy: number) => {
    const r = (p: V2, b: typeof F): Rect => [ox + p[0] - b.l, oy + p[1] - b.t, ox + p[0] + b.w + b.r, oy + p[1] + b.h + b.b]
    return { front: front && r(at.front, F), top: top && r(at.top, T), left: left && r(at.left, Lv) }
  }
  const clear = (ox: number, oy: number) => Object.values(rects(ox, oy)).every((r) => !r || !rectsOverlap(r, title, 1))
  // Centred when that keeps clear of the title block (and no isometric view wants the corner).
  // Else centred in the paper left of the title block (a tall, narrow model), else top left.
  const besideTitle = MARGIN + Math.max(0, (title[0] - VIEW_GAP - MARGIN - gw) / 2)
  const offsets: V2[] = [
    ...(iso
      ? []
      : [[MARGIN + (roomW - gw) / 2, MARGIN + (roomH - gh) / 2] as V2, [MARGIN + (roomW - gw) / 2, MARGIN] as V2, [besideTitle, MARGIN + (roomH - gh) / 2] as V2, [besideTitle, MARGIN] as V2]),
    [MARGIN, MARGIN],
  ]
  const offset = offsets.find(([ox, oy]) => clear(ox, oy))
  if (!offset && !force) return null
  const [ox, oy] = offset ?? [MARGIN, MARGIN]
  const out: ViewLayout[] = []
  for (const v of [front, top, left]) {
    if (!v) continue
    const p = placers.get(v.name)!
    const o = at[v.name as "front" | "top" | "left"]
    const origin: V2 = [ox + o[0], oy + o[1]]
    out.push({ view: v, origin, k: s, dims: p.placed.map((d) => moved(d, origin)) })
  }
  let isoLeftOut = false
  if (iso) {
    const taken = rects(ox, oy)
    const right = Math.max(taken.front?.[2] ?? 0, taken.top?.[2] ?? 0)
    const below = Math.max(taken.front?.[3] ?? 0, taken.left?.[3] ?? 0)
    // Free paper for it, best first: under the left view (over the title block), right of the left view, under the top view.
    const regions: Rect[] = [
      [right + VIEW_GAP, below + VIEW_GAP, sheet.w - MARGIN, title[1] - VIEW_GAP],
      [(taken.left?.[2] ?? right) + VIEW_GAP, MARGIN, sheet.w - MARGIN, title[1] - VIEW_GAP],
      [MARGIN, Math.max(taken.top?.[3] ?? below, below) + VIEW_GAP, title[0] - VIEW_GAP, sheet.h - MARGIN],
    ]
    const [iw, ih] = [iso.bbox[1][0] - iso.bbox[0][0], iso.bbox[1][1] - iso.bbox[0][1]]
    const fit = regions
      .map((r) => ({ r, k: Math.min(s, (0.9 * (r[2] - r[0])) / Math.max(1e-9, iw), (0.9 * (r[3] - r[1] - 6)) / Math.max(1e-9, ih)) }))
      .reduce((a, b) => (b.k > a.k ? b : a))
    // Under 25 mm across it's no use: left out (the toolbar says so).
    if (fit.k <= 0 || fit.k * Math.max(iw, ih) < 25) isoLeftOut = true
    else {
      const [x0, y0, x1, y1] = fit.r
      out.push({ view: iso, origin: [x0 + (x1 - x0 - iw * fit.k) / 2, y0 + (y1 - y0 - 6 - ih * fit.k) / 2], k: fit.k, dims: [] })
    }
  }
  return { sheet, s, views: out, omitted, notes, isoLeftOut }
}

function moved(d: PlacedDim, o: V2): PlacedDim {
  const m = (p: V2): V2 => [p[0] + o[0], p[1] + o[1]]
  return {
    ...d,
    lines: d.lines.map(([a, b]) => [m(a), m(b)]),
    ext: d.ext.map(([a, b]) => [m(a), m(b)]),
    arrows: d.arrows.map((x) => ({ tip: m(x.tip), dir: x.dir })),
    ...(d.dot ? { dot: m(d.dot) } : {}),
    ...(d.circle ? { circle: { c: m(d.circle.c), r: d.circle.r } } : {}),
    label: { ...d.label, at: m(d.label.at) },
    box: [d.box[0] + o[0], d.box[1] + o[1], d.box[2] + o[0], d.box[3] + o[1]],
  }
}

/** Paper position of a view's point, for drawing its lines. */
export const toPaper = (v: ViewLayout) => (u: number, w: number): V2 => [v.origin[0] + (u - v.view.bbox[0][0]) * v.k, v.origin[1] + (v.view.bbox[1][1] - w) * v.k]
