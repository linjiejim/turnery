// Which dimensions are drawn for what the screen holds: short lines, the cap, overlaps and the order of importance.
import { describe, expect, it } from "vitest"
import { chooseLabels, MAX_LABELS, TIER, type Candidate } from "@/studio/dimension-fit"

const at = (id: string, over: Partial<Candidate> = {}): Candidate => ({ id, tier: TIER.hover, priority: 1, length: 100, x: 0, y: 0, w: 40, h: 16, ...over })
/** `n` candidates in a row, far enough apart not to overlap. */
const row = (n: number, over: Partial<Candidate> = {}) => Array.from({ length: n }, (_, i) => at(`d${i}`, { x: i * 100, ...over }))

describe("which dimensions fit", () => {
  it("leaves out a line shorter than 30 px, unless it was asked for", () => {
    const keep = chooseLabels([at("long", { length: 31 }), at("short", { x: 200, length: 29 }), at("asked", { x: 400, length: 5, asked: true, tier: TIER.asked })])
    expect([...keep].sort()).toEqual(["asked", "long"])
  })

  it("keeps at most 20 labels, the more important first", () => {
    const all = [...row(30, { tier: TIER.overall }), ...row(5, { tier: TIER.selected }).map((c, i) => ({ ...c, id: `sel${i}`, y: 100 }))]
    const keep = chooseLabels(all)
    expect(keep.size).toBe(MAX_LABELS)
    for (let i = 0; i < 5; i++) expect(keep.has(`sel${i}`)).toBe(true)
  })

  it("hides the lower of two labels that overlap, and never moves one", () => {
    const keep = chooseLabels([at("low", { tier: TIER.overall, x: 10 }), at("high", { tier: TIER.selected, x: 30 }), at("clear", { tier: TIER.overall, x: 300 })])
    expect([...keep].sort()).toEqual(["clear", "high"])
  })

  it("orders selected over pointed over parameter-driven over larger", () => {
    // All on the same spot: only the first of the order survives.
    const same = { x: 0, y: 0 }
    const order = [
      at("larger", { ...same, tier: TIER.hover, priority: 1, length: 900 }),
      at("param", { ...same, tier: TIER.hover, priority: 3, length: 100 }),
      at("pointed", { ...same, tier: TIER.hover, priority: 3, length: 100, id: "pointed" }),
      at("selected", { ...same, tier: TIER.selected, priority: 1, length: 50 }),
    ]
    expect([...chooseLabels(order)]).toEqual(["selected"])
    expect([...chooseLabels(order.filter((c) => c.id !== "selected"))]).toEqual(["param"])
    expect([...chooseLabels(order.filter((c) => c.priority === 1 && c.tier === TIER.hover))]).toEqual(["larger"])
    // Equal in everything: the id decides, so the same screen gives the same answer every time.
    expect([...chooseLabels(order.filter((c) => c.priority === 3))]).toEqual(["param"])
  })

  it("treats labels with a little space between them as clear", () => {
    expect(chooseLabels([at("a", { x: 0 }), at("b", { x: 43 })]).size).toBe(2)
    expect(chooseLabels([at("a", { x: 0 }), at("b", { x: 41 })]).size).toBe(1)
  })

  it("does not let labels outside the viewport use up the cap", () => {
    const off = row(25, { tier: TIER.selected, x: -500 }).map((c, i) => ({ ...c, id: `off${i}`, x: -500 - i * 100 }))
    const on = row(3, { tier: TIER.overall }).map((c) => ({ ...c, x: c.x + 100, y: 100 }))
    const keep = chooseLabels([...off, ...on], { view: { w: 800, h: 600 } })
    expect([...keep].sort()).toEqual(on.map((c) => c.id).sort())
    // A label half out of the viewport still shows.
    expect(chooseLabels([at("edge", { x: 0, y: 0 })], { view: { w: 800, h: 600 } }).has("edge")).toBe(true)
  })
})
