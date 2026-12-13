// An assembly's dimensions: each part's design dimensions from its own file, turned and moved to where the
// part sits; a part without any gets the three sides of its box.
import { beforeAll, describe, expect, it } from "vitest"
import type { Tree } from "@/studio/dsl"
import { Kernel, compileComponent } from "@/studio/kernel/build"
import { cardDims, type Dim } from "@/studio/kernel/dims"
import { initNodeKernel } from "@/studio/kernel/node"

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const block: Tree = {
  params: { W: 30 },
  features: [
    { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: "W", h: 20 }] },
    { id: "box", op: "extrude", sketch: "sk", distance: 10 },
  ],
}
const assembly: Tree = {
  params: {},
  features: [
    { op: "component", id: "flat", name: "平放", file: "block.turnery.json" },
    { op: "component", id: "turned", name: "转过", file: "block.turnery.json", rotate: [{ axis: "Z", angle: 90 }], at: [100, 0, 0] },
  ],
}
const len = (d: Dim) => (d.geom.type === "line" ? Math.hypot(d.geom.b[0] - d.geom.a[0], d.geom.b[1] - d.geom.a[1], d.geom.b[2] - d.geom.a[2]) : NaN)

describe("assembly dimensions", () => {
  for (const compiled of [true, false]) {
    it(`places a part file's dimensions where the part sits (${compiled ? "compiled" : "built here"})`, () => {
      const k = new Kernel()
      k.setComponents([{ file: "block.turnery.json", tree: block, ...(compiled ? { compiled: compileComponent({ file: "block.turnery.json", tree: block }) } : {}) }])
      k.rebuild(assembly)
      const dims = k.dimensions()
      const w = dims.filter((d) => d.text.startsWith("W"))
      expect(w.map((d) => d.part).sort()).toEqual(["平放", "转过"])
      expect(w.every((d) => d.placed && !d.editable && d.source.type === "literal")).toBe(true)
      expect(new Set(dims.map((d) => d.id)).size).toBe(dims.length)
      // The width runs along X in the part's own file; turned a quarter about Z it runs along Y.
      const along = (d: Dim) => (d.geom.type === "line" ? d.geom.b.map((v, i) => v - d.geom.a[i]).map((v) => Math.round(Math.abs(v))) : [])
      expect(along(w.find((d) => d.part === "平放")!)).toEqual([30, 0, 0])
      expect(along(w.find((d) => d.part === "转过")!)).toEqual([0, 30, 0])
      expect(len(w[0])).toBeCloseTo(30)
      // It stands at the turned part, which spans x 90..110 (20 wide once turned).
      const g = w.find((d) => d.part === "转过")!.geom
      expect(g.type === "line" && g.a[0] > 85 && g.a[0] < 115).toBe(true)
      k.dispose()
    })
  }

  it("keeps the placed sizes out of a component step's card and refuses to edit them", () => {
    const k = new Kernel()
    k.setComponents([{ file: "block.turnery.json", tree: block }])
    k.rebuild(assembly)
    const dims = k.dimensions()
    expect(dims.length).toBeGreaterThan(0)
    expect(dims.every((d) => d.placed)).toBe(true)
    expect(cardDims(dims, "flat")).toEqual([])
    k.dispose()
  })

  it("keeps an assembly's built steps when a component's file only moves to another folder", () => {
    const k = new Kernel()
    const at = (dir: string): Tree => ({ params: {}, features: [{ op: "component", id: "flat", name: "平放", file: `${dir}block.turnery.json` }, { op: "component", id: "turned", name: "转过", file: `${dir}block.turnery.json`, at: [100, 0, 0] }] })
    k.setComponents([{ file: "block.turnery.json", tree: block }])
    k.rebuild(at(""))
    // The reference is rewritten and the same content is now found under the new path: nothing to build again.
    k.setComponents([{ file: "lib/block.turnery.json", tree: block }])
    expect(k.restyle(at("lib/"))).toBe(true)
    // A part file with other content under a new name is a real change.
    k.setComponents([{ file: "lib/other.turnery.json", tree: block }])
    expect(k.restyle(at("lib/other-"))).toBe(false)
    k.dispose()
  })

  it("keeps the folder out of the error of a component that cannot build, since a move keeps that step", () => {
    const broken: Tree = { params: {}, features: [{ id: "e", op: "extrude", sketch: "nope", distance: 5 }] }
    const at = (dir: string): Tree => ({ params: {}, features: [{ op: "component", id: "c", name: "坏", file: `${dir}broken.turnery.json` }] })
    const k = new Kernel()
    k.setComponents([{ file: "old/broken.turnery.json", tree: broken }])
    const report = k.rebuild(at("old/"))
    expect(report.features[0].state).toBe("error")
    expect(report.features[0].message).toContain("broken.turnery.json")
    expect(report.features[0].message).not.toContain("old/")
    k.dispose()
  })

  it("draws the three sides of the box for a part with nothing designed in it", () => {
    const bare: Tree = { params: {}, features: [{ id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 10, h: 10 }] }] }
    const solid: Tree = { params: {}, features: [...bare.features, { id: "e", op: "extrude", sketch: "sk", distance: 5 }] }
    // Dimensions stripped, as a file that carries none (a STEP file's parts are alike).
    const k = new Kernel()
    const compiled = compileComponent({ file: "x.turnery.json", tree: solid })
    delete compiled.dims
    k.setComponents([{ file: "x.turnery.json", tree: solid, compiled }])
    k.rebuild({ params: {}, features: [{ op: "component", id: "x", name: "件", file: "x.turnery.json", at: [50, 0, 0] }] })
    const dims = k.dimensions()
    expect(dims).toHaveLength(3)
    expect(dims.map((d) => d.part)).toEqual(["件", "件", "件"])
    expect(dims.map((d) => Math.round(len(d))).sort((a, b) => a - b)).toEqual([5, 10, 10])
    k.dispose()
  })
})
