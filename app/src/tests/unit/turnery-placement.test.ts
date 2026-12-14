// Where a component added to an assembly goes (#172): the window's 「+ 零件」 (an existing file or a new part),
// a library component and a standard part all go beside the parts already there, along +X past the box
// round the last build, a gap apart, not on top of them at the origin; an `at` the agent gives wins.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { Tree } from "@/studio/dsl"
import { initNodeKernel } from "@/studio/kernel/node"
import type { SizesResult } from "@/studio/kernel/sizes"
import { fakeLibrary } from "./library-fixtures"
import { memFiles } from "./mem-files"

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/proj" }
const USER: CallContext = { actor: "user" }
const ASM = "/proj/proj.turnery-asm.json"
type Box = SizesResult["box"]

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
/** A part of one sketched shape pushed up `height` from XY. */
const solid = (shape: Record<string, unknown>, height: number) =>
  Tree.parse({ params: {}, features: [{ id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [shape] }, { id: "body", op: "extrude", sketch: "sk", distance: height }] })

async function setup(features: unknown[] = [{ id: "c1", op: "component", file: "parts/base.turnery.json", name: "base" }]) {
  const mem = memFiles()
  const library = fakeLibrary()
  const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, library: library.port })
  const put = (p: string, v: unknown) => mem.files.write(p, json(v))
  // base: 40 × 20 × 10 round its origin, so the assembly's box is [-20, -10, 0] to [20, 10, 10]: a gap of 5 mm (a tenth of 40, at least 5) and its +X side at 20.
  await put("/proj/parts/base.turnery.json", solid({ type: "rect", w: 40, h: 20 }, 10))
  // pin: drawn round its origin (x from -3 to 3), as most parts are.
  await put("/proj/parts/pin.turnery.json", solid({ type: "circle", d: 6 }, 20))
  // bar: drawn away from its origin (x from 10 to 20).
  await put("/proj/parts/bar.turnery.json", solid({ type: "rect", w: 10, h: 10, center: [15, 0] }, 5))
  await put(ASM, Tree.parse({ params: {}, features }))
  await engine.run("open_project", { path: "/proj" }, USER)
  const read = () => Tree.parse(JSON.parse(mem.disk.get(ASM) as string))
  const last = () => read().features.at(-1) as { name: string; at?: unknown[] }
  /** Where the named parts are in the assembly, as built now. */
  const box = async (...names: string[]) => ((await engine.kernelCall(ASM, { op: "sizes", parts: names }, false)) as SizesResult).box
  return { ...mem, ...library, engine, read, last, box }
}

/** `after` starts past the +X side of `before`, at least `gap` apart and less than a millimetre more (the rounding). */
function beside(after: Box, before: Box, gap: number) {
  const apart = after[0][0] - before[1][0]
  expect(apart).toBeGreaterThanOrEqual(gap - 0.01)
  expect(apart).toBeLessThan(gap + 1)
}

describe("the window's 「+ 零件」", () => {
  it("sets an existing part down beside the others, its own height and depth kept", async () => {
    const t = await setup()
    const r = await t.engine.run("add_part", { file: "/proj/parts/pin.turnery.json" }, USER)
    expect(r.ok, r.text).toBe(true)
    // pin's box starts at 20 + 5: its origin, 3 mm further.
    expect(t.last()).toMatchObject({ name: "pin", at: [28, 0, 0] })
    const pin = await t.box("pin")
    expect(pin[0][0]).toBeCloseTo(25, 2)
    expect(pin[0][2]).toBeCloseTo(0, 2)
  })

  it("brings a part drawn away from its origin up to the same gap", async () => {
    const t = await setup()
    expect((await t.engine.run("add_part", { file: "/proj/parts/bar.turnery.json" }, USER)).ok).toBe(true)
    expect(t.last()).toMatchObject({ name: "bar", at: [15, 0, 0] })
    expect((await t.box("bar"))[0][0]).toBeCloseTo(25, 2)
  })

  it("lines each next one up past the last", async () => {
    const t = await setup()
    await t.engine.run("add_part", { file: "/proj/parts/pin.turnery.json" }, USER)
    const before = await t.box("base", "pin")
    await t.engine.run("add_part", { file: "/proj/parts/pin.turnery.json" }, USER)
    expect(t.last().name).toBe("pin-2")
    // The box is now 51 long (from -20 to 31): a gap of 5.1, rounded up to 6.
    beside(await t.box("pin-2"), before, 6)
    expect(t.last().at).toEqual([40, 0, 0])
  })

  it("is one step: undo takes the part out, the activity has one line", async () => {
    const t = await setup()
    const lines = t.engine.docState(ASM)!.changes.length
    await t.engine.run("add_part", { file: "/proj/parts/pin.turnery.json" }, USER)
    expect(t.engine.docState(ASM)!.changes.length).toBe(lines + 1)
    expect((await t.engine.run("undo", {}, { ...USER, part: ASM })).ok).toBe(true)
    expect(t.read().features.map((f) => f.id)).toEqual(["c1"])
  })

  it("gives a new part, which has no shape yet, its origin two gaps past", async () => {
    const t = await setup()
    const r = await t.engine.run("add_part", { name: "lid" }, USER)
    expect(r.ok, r.text).toBe(true)
    expect(t.last()).toMatchObject({ name: "lid", file: "parts/lid.turnery.json", at: [30, 0, 0] })
    // Edited in place, as before.
    expect(t.engine.docState()?.context?.assembly).toBe(ASM)
  })

  it("leaves the first part of an empty assembly at the origin", async () => {
    const t = await setup([])
    expect((await t.engine.run("add_part", { file: "/proj/parts/pin.turnery.json" }, USER)).ok).toBe(true)
    expect(t.last().at).toBeUndefined()
  })
})

describe("the library", () => {
  async function stored() {
    const t = await setup()
    expect((await t.engine.run("library_save", { path: "parts/pin.turnery.json", title: "定位销" }, AGENT)).ok).toBe(true)
    await t.engine.run("open_part", { path: ASM }, AGENT)
    return t
  }

  it("sets a library component down beside the others", async () => {
    const t = await stored()
    const r = await t.engine.run("library_insert", { id: "local:定位销" }, AGENT)
    expect(r.ok, r.text).toBe(true)
    expect(t.last()).toMatchObject({ name: "定位销", at: [28, 0, 0] })
    expect((await t.box("定位销"))[0][0]).toBeCloseTo(25, 2)
  })

  it("sets a standard part down beside the others", async () => {
    const t = await stored()
    const before = await t.box("base")
    const r = await t.engine.run("library_insert", { id: "std:screw", standard: { size: "M3", length: 8 } }, AGENT)
    expect(r.ok, r.text).toBe(true)
    const screw = t.last()
    expect(screw.at?.slice(1)).toEqual([0, 0])
    beside(await t.box(screw.name), before, 5)
  })

  it("puts it where the agent says, when it says", async () => {
    const t = await stored()
    expect((await t.engine.run("library_insert", { id: "std:nut", standard: { size: "M3" }, at: [1, 2, "3"] }, AGENT)).ok).toBe(true)
    expect(t.last().at).toEqual([1, 2, "3"])
    expect((await t.engine.run("library_insert", { id: "local:定位销", at: [0, 0, 10] }, AGENT)).ok).toBe(true)
    expect(t.last().at).toEqual([0, 0, 10])
  })
})
