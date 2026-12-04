// Where a drawing's dimensions go (studio/drawing-layout.ts): none crosses another, no words on words
// or on a line, what doesn't fit is left out and counted, and the sheet's views stay clear of each
// other and of the title block.
import { describe, expect, it } from "vitest"
import { layoutSheet, MAX_CALLOUTS, MAX_ROWS, placeDims, rectsOverlap, segmentHitsRect, segmentsClash, textWidth, TITLE, MARGIN, type PlacedDim, type SheetLayout, type V2 } from "@/studio/drawing-layout"
import type { SheetDim, SheetView, ViewName } from "@/studio/kernel/drawing"

/** A view whose outline is a w × h rectangle from (0, 0), with these dimensions. */
function view(name: ViewName, w: number, h: number, dims: SheetDim[] = []): SheetView {
  return { name, visible: [0, 0, w, 0, w, 0, w, h, w, h, 0, h, 0, h, 0, 0], hidden: [], centre: [], bbox: [[0, 0], [w, h]], dims }
}
const length = (a: V2, b: V2, offset: V2, text: string, extra: Partial<SheetDim> = {}): SheetDim => ({ text, plain: text, geom: { type: "line", a, b, offset }, priority: 1, ...extra })
const callout = (at: V2, dir: V2, text: string): SheetDim => ({ text, plain: text, geom: { type: "leader", at, dir }, priority: 2 })

/** Every way two placed dimensions get in each other's way, as words (empty: none). */
function clashes(dims: PlacedDim[]): string[] {
  const out: string[] = []
  dims.forEach((p, i) =>
    dims.slice(i + 1).forEach((q) => {
      const pair = `${p.text} / ${q.text}`
      if (rectsOverlap(p.box, q.box)) out.push(`words on words: ${pair}`)
      for (const [x, y] of [
        [p, q],
        [q, p],
      ]) {
        for (const l of [...x.lines, ...x.ext]) if (segmentHitsRect(l, y.box)) out.push(`line on words: ${x.text} over ${y.text}`)
        for (const a of x.lines) for (const b of y.lines) if (segmentsClash(a, b)) out.push(`lines cross: ${pair}`)
        for (const a of x.ext) for (const b of y.lines) if (segmentsClash(a, b)) out.push(`extension line crosses: ${x.text} through ${y.text}`)
      }
    }),
  )
  return out
}
const all = (l: SheetLayout) => l.views.flatMap((v) => v.dims)
const OPTS = { names: false, iso: false, omittedNote: (n: number) => `${n} left out` }

describe("text widths", () => {
  it("sets Chinese characters square and digits about half as wide", () => {
    expect(textWidth("偏移", 3)).toBeCloseTo(6)
    expect(textWidth("80", 3)).toBeGreaterThan(3)
    expect(textWidth("80", 3)).toBeLessThan(3.6)
    expect(textWidth("⌀8")).toBeGreaterThan(textWidth("8"))
  })
})

describe("segments", () => {
  it("tells a crossing from two dimensions sharing an end", () => {
    expect(segmentsClash([[0, 0], [10, 0]], [[5, -5], [5, 5]])).toBe(true)
    expect(segmentsClash([[0, 0], [10, 0]], [[10, -5], [10, 5]])).toBe(false)
    // Parallel and on the same line, overlapping: a clash; a row apart: none.
    expect(segmentsClash([[0, 0], [10, 0]], [[5, 0], [20, 0]])).toBe(true)
    expect(segmentsClash([[0, 0], [10, 0]], [[0, 7], [10, 7]], 1.5)).toBe(false)
  })
  it("finds a segment through a box, and one that misses it", () => {
    expect(segmentHitsRect([[-5, 5], [15, 5]], [0, 0, 10, 10])).toBe(true)
    expect(segmentHitsRect([[-5, 15], [15, 15]], [0, 0, 10, 10])).toBe(false)
    expect(segmentHitsRect([[-5, -5], [-1, 20]], [0, 0, 10, 10])).toBe(false)
  })
})

describe("one view's lengths", () => {
  it("stacks nested lengths in rows, shortest nearest the outline, without crossing", () => {
    // Under a 100 × 40 outline, measured from the left end: 20, 50, 100, plus a 30 from 60 to 90.
    const dims = [length([0, 0], [100, 0], [0, -5], "100"), length([0, 0], [20, 0], [0, -5], "20"), length([0, 0], [50, 0], [0, -5], "50"), length([60, 0], [90, 0], [0, -5], "30")]
    const { placers, omitted } = placeDims([view("front", 100, 40, dims)], 1, false)
    expect(omitted).toBe(0)
    const placed = placers.get("front")!.placed
    expect(clashes(placed)).toEqual([])
    // All below the outline (paper y runs down from its top edge at 0 to 40), the longer further out.
    const row = (text: string) => placed.find((d) => d.text === text)!.lines[0][0][1]
    for (const d of placed) expect(d.box[1]).toBeGreaterThan(40)
    expect(row("20")).toBeLessThan(row("50"))
    expect(row("50")).toBeLessThan(row("100"))
    expect(row("30")).toBe(row("20"))
  })

  it("moves a length that would cross another to the far side rather than cross it", () => {
    // 10..30 sits in the first row; 20..60 would have to send an extension line through it.
    const dims = [length([10, 0], [30, 0], [0, -5], "20"), length([20, 0], [60, 0], [0, -5], "40")]
    const { placers, omitted } = placeDims([view("front", 100, 40, dims)], 1, false)
    expect(omitted).toBe(0)
    const placed = placers.get("front")!.placed
    expect(clashes(placed)).toEqual([])
    expect(placed.find((d) => d.text === "40")!.box[3]).toBeLessThan(0)
  })

  it("leaves out what has no room, counts it, and overlaps nothing (the 5.6 m car body's 200 offsets)", () => {
    // Two hundred vertical offsets on one side of one view, each a little longer than the last.
    const dims = Array.from({ length: 200 }, (_, i) => length([0, 0], [0, 10 + i * 0.5], [-5, 0], `偏移 ${10 + i * 0.5}`))
    const { placers, omitted } = placeDims([view("left", 100, 120, dims)], 1, false)
    const placed = placers.get("left")!.placed
    expect(placed.length + omitted).toBe(200)
    expect(placed.length).toBeLessThanOrEqual(2 * MAX_ROWS)
    expect(clashes(placed)).toEqual([])
  })

  it("puts the overall size outermost, past the other rows", () => {
    const dims = [length([0, 0], [30, 0], [0, -5], "30"), length([0, 0], [60, 0], [0, -5], "60"), length([0, 0], [100, 0], [0, -5], "100", { overall: true, priority: 4 })]
    const placed = placeDims([view("front", 100, 40, dims)], 1, false).placers.get("front")!.placed
    const y = (text: string) => placed.find((d) => d.text === text)!.lines[0][0][1]
    expect(y("100")).toBeGreaterThan(y("60"))
    expect(y("60")).toBeGreaterThan(y("30"))
  })

  it("puts a short length's words past its end when they don't fit between the arrows", () => {
    const placed = placeDims([view("front", 100, 40, [length([40, 0], [42, 0], [0, -5], "2")])], 1, false).placers.get("front")!.placed
    expect(placed).toHaveLength(1)
    const [d] = placed
    // Arrows outside, words beyond the right one.
    expect(d.label.anchor).not.toBe("middle")
    expect(d.box[0] > 42 || d.box[2] < 40).toBe(true)
  })

  it("turns the words of an upright length to read upwards, left of its line", () => {
    const placed = placeDims([view("front", 100, 40, [length([100, 0], [100, 40], [5, 0], "40")])], 1, false).placers.get("front")!.placed
    expect(placed).toHaveLength(1)
    expect(placed[0].label.angle).toBe(-90)
    expect(placed[0].box[2]).toBeLessThanOrEqual(placed[0].lines[0][0][0])
    expect(placed[0].box[0]).toBeGreaterThan(100)
  })

  it("sends a length its own view has no room for to another view it reads true in", () => {
    // The front view's side is full; the top view takes the rest.
    const crowd = Array.from({ length: 12 }, (_, i) => length([0, 0], [10 + i * 7, 0], [0, -5], String(10 + i * 7)))
    const spare = length([0, 0], [95, 0], [0, -5], "95", { alt: [{ view: "top", geom: { type: "line", a: [0, 0], b: [95, 0], offset: [0, -5] } }] })
    const { placers } = placeDims([view("front", 100, 40, [...crowd, spare]), view("top", 100, 30)], 1, false)
    const inTop = placers.get("top")!.placed.map((d) => d.text)
    const inFront = placers.get("front")!.placed.map((d) => d.text)
    expect(inFront.includes("95") || inTop.includes("95")).toBe(true)
    expect(clashes(placers.get("front")!.placed)).toEqual([])
  })
})

describe("one view's callouts", () => {
  it("puts each callout's words off the part's lines and off each other", () => {
    // Holes along the top edge of a plate, each called out.
    const dims = Array.from({ length: 6 }, (_, i) => callout([10 + i * 15, 40], [1, 1], `⌀${4 + i}`))
    const p = placeDims([view("top", 100, 40, dims)], 1, false).placers.get("top")!
    expect(p.placed).toHaveLength(6)
    expect(clashes(p.placed)).toEqual([])
    // The outline's edges are at y = 0 and 40, x = 0 and 100 on paper: no words across them.
    for (const d of p.placed) {
      for (const edge of [[[0, 0], [100, 0]], [[100, 0], [100, 40]], [[0, 40], [100, 40]], [[0, 0], [0, 40]]] as [V2, V2][]) expect(segmentHitsRect(edge, d.box)).toBe(false)
    }
  })

  it("calls out at most so many in one view", () => {
    const dims = Array.from({ length: MAX_CALLOUTS + 5 }, (_, i) => callout([5 + i * 5, 20], [1, 1], `R${i + 1}`))
    const { placers, omitted } = placeDims([view("top", 120, 40, dims)], 1, false)
    expect(placers.get("top")!.placed.length).toBeLessThanOrEqual(MAX_CALLOUTS)
    expect(placers.get("top")!.placed.length + omitted).toBe(MAX_CALLOUTS + 5)
  })
})

describe("the sheet", () => {
  const block = (L: number, W: number, H: number, dims: Partial<Record<ViewName, SheetDim[]>> = {}): SheetView[] => [view("front", L, H, dims.front), view("top", L, W, dims.top), view("left", W, H, dims.left)]

  /** Paper rectangle a placed view and its dimensions cover. */
  const cover = (l: SheetLayout) =>
    l.views.map((v) => {
      let r: [number, number, number, number] = [v.origin[0], v.origin[1], v.origin[0] + (v.view.bbox[1][0] - v.view.bbox[0][0]) * v.k, v.origin[1] + (v.view.bbox[1][1] - v.view.bbox[0][1]) * v.k]
      for (const d of v.dims) r = [Math.min(r[0], d.box[0]), Math.min(r[1], d.box[1]), Math.max(r[2], d.box[2]), Math.max(r[3], d.box[3])]
      return r
    })

  it("draws a 5.6 m car body at a scale that fits, clear of the title block", () => {
    const l = layoutSheet(block(5600, 2000, 1500), OPTS)
    expect(l.s).toBeLessThanOrEqual(1 / 20)
    const title: [number, number, number, number] = [l.sheet.w - MARGIN - TITLE.w, l.sheet.h - MARGIN - TITLE.h, l.sheet.w - MARGIN, l.sheet.h - MARGIN]
    const rects = cover(l)
    for (const r of rects) {
      expect(r[0]).toBeGreaterThanOrEqual(MARGIN - 1e-6)
      expect(r[2]).toBeLessThanOrEqual(l.sheet.w - MARGIN + 1e-6)
      expect(rectsOverlap(r, title)).toBe(false)
    }
    // The views stay apart.
    rects.forEach((a, i) => rects.slice(i + 1).forEach((b) => expect(rectsOverlap(a, b)).toBe(false)))
  })

  it("keeps the first-angle arrangement: top view under the front view, left view to its right, lined up", () => {
    const l = layoutSheet(block(80, 50, 30), OPTS)
    const at = (n: ViewName) => l.views.find((v) => v.view.name === n)!.origin
    expect(at("top")[0]).toBeCloseTo(at("front")[0])
    expect(at("top")[1]).toBeGreaterThan(at("front")[1])
    expect(at("left")[1]).toBeCloseTo(at("front")[1])
    expect(at("left")[0]).toBeGreaterThan(at("front")[0])
  })

  it("says on the sheet how many dimensions were left out", () => {
    const many = Array.from({ length: 60 }, (_, i) => length([0, 0], [0, 5 + i], [-5, 0], `偏移 ${5 + i}`))
    const l = layoutSheet(block(200, 100, 80, { left: many }), OPTS)
    expect(l.omitted).toBeGreaterThan(0)
    expect(l.notes).toContain(`${l.omitted} left out`)
    expect(clashes(all(l))).toEqual([])
  })

  it("finds room for the isometric view, or says it has none", () => {
    const views = [...block(80, 50, 30), { ...view("iso", 90, 70), name: "iso" as const }]
    const l = layoutSheet(views, { ...OPTS, iso: true })
    const iso = l.views.find((v) => v.view.name === "iso")
    expect(!!iso || l.isoLeftOut).toBe(true)
    if (iso) for (const r of cover({ ...l, views: l.views.filter((v) => v.view.name !== "iso") })) expect(rectsOverlap(r, [iso.origin[0], iso.origin[1], iso.origin[0] + 90 * iso.k, iso.origin[1] + 70 * iso.k])).toBe(false)
  })
})

describe("lengths off the part", () => {
  it("leaves out a length measured from a datum far off the part, and keeps one just past its edge", () => {
    // A 100 × 20 front view; one offset reaches 250 under it, one 3 past its edge.
    const dims = [length([0, -250], [0, 0], [-5, 0], "偏移 250"), length([50, -3], [50, 20], [5, 0], "23")]
    const { placers, omitted } = placeDims([view("front", 100, 20, dims)], 1, false)
    expect(placers.get("front")!.placed.map((d) => d.text)).toEqual(["23"])
    expect(omitted).toBe(1)
  })

  it("chains lengths end to end in one row", () => {
    // Two holes 40 either side of the middle of a 100 long plate, measured from the middle.
    const dims = [length([50, 0], [10, 0], [0, -5], "-40"), length([50, 0], [90, 0], [0, -5], "40")]
    const placed = placeDims([view("front", 100, 20, dims)], 1, false).placers.get("front")!.placed
    expect(placed).toHaveLength(2)
    expect(placed[0].lines[0][0][1]).toBeCloseTo(placed[1].lines[0][0][1])
    expect(clashes(placed)).toEqual([])
  })
})

describe("views next to each other", () => {
  it("keeps the top view's right-hand dimensions off the left view's bottom rows", () => {
    const front = view("front", 100, 40)
    const top = view("top", 100, 60, [
      length([100, 0], [100, 30], [5, 0], "30"),
      length([100, 0], [100, 45], [5, 0], "45"),
      length([100, 0], [100, 60], [5, 0], "60"),
    ])
    const left = view("left", 60, 40, [
      length([0, 0], [52, 0], [0, -5], "52"),
      length([5, 0], [45, 0], [0, -5], "40"),
      length([10, 0], [60, 0], [0, -5], "50"),
    ])
    const l = layoutSheet([front, top, left], OPTS)
    expect(clashes(all(l))).toEqual([])
  })
})

describe("pitch circles", () => {
  it("draws the pitch circle first: a hole on it, called out with a longer name, doesn't push it off the sheet", () => {
    const pitch: SheetDim = { text: "⌀90（pcd）", plain: "⌀90", geom: { type: "circle", c: [60, 60], r: 45 }, priority: 1 }
    const hole = (at: V2, dir: V2): SheetDim => ({ text: "⌀8（bolt）", plain: "⌀8", geom: { type: "leader", at, dir }, priority: 2 })
    const plan = view("top", 120, 120, [hole([109, 60], [1, -1]), hole([60, 109], [1, 1]), pitch])
    const { omitted } = placeDims([plan], 1, true)
    expect(omitted).toBe(0)
  })
})
