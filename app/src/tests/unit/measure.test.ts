import { beforeAll, describe, expect, it } from "vitest"
import { setAgentLang } from "@/lib/agent-lang"
import { Kernel } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"
import type { MeasureTarget } from "@/studio/kernel/measure"
import type { Tree } from "@/studio/dsl"
import { snapPoints } from "@/studio/measure-snap"

// A 120 × 80 × 20 block with R10 vertical corners, a ⌀12 hole at (30, 0) and a tilted cut on one end.
const block: Tree = {
  params: {},
  features: [
    { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 120, h: 80 }] },
    { id: "b", op: "extrude", sketch: "sk", distance: 20 },
    { id: "f", op: "fillet", edges: { parallel: "Z" }, r: 10 },
    { id: "h", op: "hole", on: { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }, at: [[30, 0]], d: 12 },
  ],
}

describe("measure: extents, points and offsets along X / Y / Z", () => {
  let k: Kernel
  beforeAll(async () => {
    await initNodeKernel()
    setAgentLang("zh")
    k = new Kernel()
    const rep = k.rebuild(block)
    expect(rep.features.map((f) => f.state)).toEqual(["ok", "ok", "ok", "ok"])
  }, 60_000)

  const faces = () => k.display().groups.map((g) => ({ hash: g.hash, info: k.pick({ kind: "face", hash: g.hash, point: [0, 0, 0] })! }))
  /** Every edge, measured on its own: what it is and its facts. */
  const edges = () => k.display().edgeGroups.map((g) => ({ hash: g.hash, item: k.measure([{ kind: "edge", hash: g.hash, point: [0, 0, 0] }])!.items[0] }))
  const rimAt = (centre: string) => edges().find((e) => e.item.what === "整圆边" && e.item.facts.some((f) => f.startsWith(`圆心 ${centre}`)))!
  const face = (pred: (what: string) => boolean): MeasureTarget => {
    const f = faces().find((x) => pred(x.info.what))!
    return { kind: "face", hash: f.hash, point: [0, 0, 0] }
  }

  it("gives a plane its full outline, rounded corners included, and lines to draw it", () => {
    const bottom = face((w) => w.includes("朝下"))
    const res = k.measure([bottom])!
    expect(res.items[0].facts[0]).toBe("外廓 120 × 80 mm（X × Y）")
    expect(res.extent).toHaveLength(2)
    const [along, across] = res.extent!
    expect(along.value).toBe("120 mm")
    expect(across.value).toBe("80 mm")
    // On the bottom face, from one corner of the rectangle round it.
    for (const p of [along.a, along.b, across.b]) expect(p[2]).toBeCloseTo(0, 6)
    expect(along.a).toEqual(across.a)
    expect(Math.abs(along.b[0] - along.a[0])).toBeCloseTo(120, 6)
    expect(Math.abs(across.b[1] - across.a[1])).toBeCloseTo(80, 6)
  })

  it("gives a cylinder its length along the axis", () => {
    const hole = face((w) => w.includes("R6"))
    const res = k.measure([hole])!
    expect(res.items[0].facts.slice(0, 2)).toEqual(["直径 ⌀12（R6）", "沿轴线长 20 mm"])
    expect(res.extent).toHaveLength(1)
    expect(res.extent![0].value).toBe("20 mm")
  })

  it("snaps to a vertex, an edge's midpoint and a circle's centre exactly", () => {
    // Off by a little, the way the mesh puts it: the kernel puts it right.
    const centre = k.measure([{ kind: "point", at: [30.3, 0.2, 19.9], snap: { edge: rimAt("(30, 0, 20)").hash, to: "centre" } }])!
    expect(centre.items[0]).toMatchObject({ kind: "point", what: "圆心" })
    expect(centre.items[0].facts).toEqual(["(30, 0, 20)", "圆 ⌀12"])

    // The straight part of the bottom front edge: 120 less two R10 corners.
    const straight = edges().find((e) => e.item.what === "直线边" && e.item.facts[0] === "长 100 mm" && e.item.facts[1] === "从 (-50, -40, 0) 到 (50, -40, 0)")!
    const mid = k.measure([{ kind: "point", at: [1, -39, 1], snap: { edge: straight.hash, to: "mid" } }])!
    expect(mid.items[0]).toMatchObject({ what: "边的中点", facts: ["(0, -40, 0)", "边长 100 mm"] })
    const end = k.measure([{ kind: "point", at: [49.9, -40.1, 0.1], snap: { edge: straight.hash, to: "end" } }])!
    expect(end.items[0]).toMatchObject({ what: "顶点", facts: ["(50, -40, 0)"] })
  })

  it("finds where to snap on the drawn edges: vertices, the middles of open edges, the centres of circles and arcs", () => {
    const snaps = snapPoints(k.display())
    const has = (to: string, p: number[]) => snaps.some((s) => s.to === to && s.point.every((x, i) => Math.abs(x - p[i]) < 1e-3))
    expect(has("end", [-50, -40, 0])).toBe(true)
    expect(has("end", [60, 30, 20])).toBe(true)
    expect(has("mid", [0, -40, 0])).toBe(true)
    // The hole's rims, and every rounded corner's arc.
    expect(has("centre", [30, 0, 20])).toBe(true)
    expect(has("centre", [30, 0, 0])).toBe(true)
    for (const [x, y] of [[50, 30], [-50, 30], [50, -30], [-50, -30]]) expect(has("centre", [x, y, 20])).toBe(true)
    // A whole circle has no ends to snap to (only its seam), and each vertex is there once.
    expect(has("end", [36, 0, 20])).toBe(false)
    const ends = snaps.filter((s) => s.to === "end").map((s) => s.point.map((x) => x.toFixed(3)).join())
    expect(new Set(ends).size).toBe(ends.length)
    // Straight edges have no centre.
    expect(snaps.filter((s) => s.to === "centre")).toHaveLength(10)
  })

  it("measures between two points: the distance, and X / Y / Z apart", () => {
    const res = k.measure([
      { kind: "point", at: [-50, -40, 20] },
      { kind: "point", at: [30, 0, 20] },
    ])!
    expect(res.between).toEqual([
      { name: "距离", value: "89.44 mm" },
      { name: "ΔX / ΔY / ΔZ", value: "80 / 40 / 0 mm" },
    ])
    expect(res.segment).toEqual([
      [-50, -40, 20],
      [30, 0, 20],
    ])
  })

  it("measures from a point to a face, and to a circle's centre", () => {
    const top = face((w) => w.includes("朝上"))
    const toTop = k.measure([{ kind: "point", at: [0, 0, 0] }, top])!
    expect(toTop.between[0]).toEqual({ name: "最短距离", value: "20 mm" })
    // Straight up: one axis only, nothing more to say.
    expect(toTop.between.find((b) => b.name === "ΔX / ΔY / ΔZ")).toBeUndefined()

    const toHole = k.measure([{ kind: "point", at: [-50, -40, 20] }, { kind: "edge", hash: rimAt("(30, 0, 20)").hash, point: [0, 0, 0] }])!
    expect(toHole.between).toEqual([
      { name: "到圆心", value: "89.44 mm" },
      { name: "ΔX / ΔY / ΔZ", value: "80 / 40 / 0 mm" },
    ])
    expect(toHole.segment).toEqual([
      [-50, -40, 20],
      [30, 0, 20],
    ])
  })

  it("adds X / Y / Z apart to two circles' centre distance", () => {
    const twoHoles: Tree = {
      params: {},
      features: [
        { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 100, h: 60 }] },
        { id: "b", op: "extrude", sketch: "sk", distance: 10 },
        { id: "h", op: "hole", on: { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }, at: [[-30, -10], [20, 15]], d: 8 },
      ],
    }
    k.rebuild(twoHoles)
    const [a, b] = [rimAt("(-30, -10, 10)"), rimAt("(20, 15, 10)")]
    const res = k.measure([
      { kind: "edge", hash: a.hash, point: [0, 0, 0] },
      { kind: "edge", hash: b.hash, point: [0, 0, 0] },
    ])!
    const at = res.between.findIndex((r) => r.name === "圆心距")
    expect(res.between[at]).toEqual({ name: "圆心距", value: "55.9 mm" })
    expect(res.between[at + 1]).toEqual({ name: "ΔX / ΔY / ΔZ", value: "50 / 25 / 0 mm" })
    // The line drawn is the one between the centres.
    expect(res.segment).toEqual([
      [-30, -10, 10],
      [20, 15, 10],
    ])
    k.rebuild(block)
  })

  it("lets the agent measure from a point to a feature", () => {
    const res = k.measure([{ kind: "point", at: [0, 0, 50] }, { kind: "feature", id: "b" }])!
    expect(res.items[0].kind).toBe("point")
    expect(res.between).toEqual([{ name: "最短距离", value: "30 mm" }])
  })
})

describe("measure: a tilted plane", () => {
  it("measures a chamfer along its edge and across its slope, with the lines lying on it", async () => {
    await initNodeKernel()
    setAgentLang("zh")
    const k = new Kernel()
    const rep = k.rebuild({
      params: {},
      features: [
        { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 120, h: 80 }] },
        { id: "b", op: "extrude", sketch: "sk", distance: 20 },
        { id: "c", op: "chamfer", edges: { parallel: "X", extreme: "-Y" }, d: 6 },
      ],
    } as Tree)
    expect(rep.features.map((f) => f.state)).toEqual(["ok", "ok", "ok"])
    const d = k.display()
    const tilted = d.groups
      .map((g) => ({ g, m: k.measure([{ kind: "face", hash: g.hash, point: [0, 0, 0] }])! }))
      .filter((x) => x.m.items[0].what === "平面" && !x.m.items[0].facts[0].includes("（"))
    expect(tilted.length).toBeGreaterThan(0)
    for (const { m } of tilted) {
      // 120 along X, and 6√2 across the 45° slope.
      expect(m.items[0].facts[0]).toBe("外廓 120 × 8.49 mm")
      const n = m.items[0].facts.find((f) => f.startsWith("法向"))!.match(/-?[\d.]+/g)!.map(Number)
      const c = m.items[0].facts.find((f) => f.startsWith("中心"))!.match(/-?[\d.]+/g)!.map(Number)
      for (const line of m.extent!) for (const p of [line.a, line.b]) expect(Math.abs((p[0] - c[0]) * n[0] + (p[1] - c[1]) * n[1] + (p[2] - c[2]) * n[2])).toBeLessThan(0.02)
    }
  }, 60_000)
})
