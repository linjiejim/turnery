// A part whose faces close no solid (an open shell: a surface model, a mesh turned into STEP). It has no
// inside, so a boolean against it finds no shared volume, and every interference check used to pass, even
// with a block driven through its wall. What can't be told has to be said, in each place that looks for overlaps.
import { beforeAll, describe, expect, it } from "vitest"
import { exportSTEP, makeBaseBox, makeCompound, type AnyShape, type Shape3D } from "replicad"
import { checkText } from "@/studio/apply"
import type { Tree } from "@/studio/dsl"
import { Kernel } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"
import { analyzeSeams, formatSeamsReport } from "@/studio/kernel/seams"
import { compoundOf, facesOf } from "@/studio/kernel/topo"
import { setAgentLang } from "@/lib/agent-lang"

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

type V3 = [number, number, number]
const block = (w: number, d: number, h: number, at: V3) => makeBaseBox(w, d, h).translate(at) as Shape3D

async function stepOf(shape: Shape3D) {
  return new Uint8Array(await exportSTEP([{ shape, name: "part" }]).arrayBuffer())
}

/** A box 40 × 40 × 30 standing on z = 0 without its top: five faces, no solid. */
function openBox(): Shape3D {
  const box = makeBaseBox(40, 40, 30)
  return compoundOf(facesOf(box).filter((f) => f.center.z < 29))
}

const FREE = { id: "free", said: "块不碰壳", kind: "interference" as const, ref: "块" }
const ROOM = { id: "room", said: "块离壳至少 1", kind: "clearance" as const, ref: "块", min: 1 }
const gap = (id: string, lim: { min?: number; max?: number }) => ({ id, said: "块和壳之间", kind: "gap" as const, a: { part: "块" }, b: { part: "壳" }, ...lim })

async function against(shell: Shape3D, other: Shape3D, checks: Tree["checks"]) {
  const k = new Kernel()
  k.setComponents([
    { file: "shell.step", bytes: await stepOf(shell) },
    { file: "block.step", bytes: await stepOf(other) },
  ])
  const rep = k.rebuild({
    params: {},
    features: [
      { id: "shell", op: "component", name: "壳", file: "shell.step" },
      { id: "block", op: "component", name: "块", file: "block.step" },
    ],
    checks,
  })
  return { k, rep, row: (id: string) => rep.checks!.find((c) => c.id === id)! }
}

const UNSAID = /「壳」没有封闭的实体，分不清有没有相交/

describe("a part with no closed solid", () => {
  it("doesn't pass a block driven through its wall", async () => {
    const { k, rep, row } = await against(openBox(), block(10, 10, 10, [20, 0, 10]), [FREE, ROOM, gap("apart", { min: 0 }), gap("touch", { max: 0 })])
    expect(rep.features.map((f) => f.state)).toEqual(["ok", "ok"])
    expect(row("free")).toMatchObject({ pass: false, invalid: true, openShell: true, actual: expect.stringMatching(UNSAID) })
    // Too near is too near, inside or not.
    expect(row("room")).toMatchObject({ pass: false, actual: "碰到或穿过了" })
    expect(row("room").invalid).toBeUndefined()
    expect(row("apart")).toMatchObject({ pass: false, invalid: true, openShell: true, actual: expect.stringMatching(UNSAID) })
    // They do meet, which is all `max: 0` asks.
    expect(row("touch")).toMatchObject({ pass: true, actual: expect.stringMatching(/接触.*「壳」没有封闭的实体/) })
    expect(rep.features[1].warnings).toEqual(["没有查「块」和「壳」有没有重叠：「壳」没有封闭的实体"])
    // Nothing to reuse next time as "no overlap".
    expect(rep.interferences).toEqual([])
    const text = checkText(rep)
    expect(text).toMatch(/没有封闭的实体.*不是没满足/)
    expect(text).not.toMatch(/选择器写得不对|全部满足/)
    expect(k.measure([{ kind: "part", name: "块" }, { kind: "part", name: "壳" }])?.between).toEqual([
      { name: "最短距离", value: "0（接触）" },
      { name: "重叠体积", value: "量不了：「壳」没有封闭的实体" },
    ])
    k.dispose()
  })

  it("doesn't pass a block wholly within its extent: a cavity or buried, the faces don't tell", async () => {
    const { k, row } = await against(openBox(), block(10, 10, 10, [0, 0, 10]), [FREE, ROOM, gap("apart", { min: 1 }), gap("near", { min: 20 })])
    for (const id of ["free", "room", "apart"]) expect(row(id)).toMatchObject({ pass: false, invalid: true, openShell: true, actual: expect.stringMatching(/「壳」没有封闭的实体，分不清有没有相交（表面最近 10 mm）/) })
    // A distance that falls short does so either way.
    expect(row("near")).toMatchObject({ pass: false, actual: expect.stringMatching(/^10 mm/) })
    expect(row("near").invalid).toBeUndefined()
    k.dispose()
  })

  it("still passes what is clear of it: beside it, and reaching in through the opening", async () => {
    for (const at of [[27, 0, 10], [0, 0, 25]] as V3[]) {
      const { k, rep, row } = await against(openBox(), block(10, 10, 10, at), [FREE, ROOM, gap("apart", { min: 1 })])
      expect(rep.checks!.map((c) => [c.id, c.pass])).toEqual([["free", true], ["room", true], ["apart", true]])
      expect(row("free").actual).toMatch(/^最小间隙 \d+ mm$/)
      expect(rep.features[1].warnings).toBeUndefined()
      expect(checkText(rep)).toMatch(/全部满足/)
      k.dispose()
    }
  })

  it("says it once for several such parts, and again when an earlier version kept their overlap as 0", async () => {
    const k = new Kernel()
    k.setComponents([
      { file: "shell.step", bytes: await stepOf(openBox()) },
      { file: "block.step", bytes: await stepOf(block(60, 10, 10, [20, 0, 10])) },
    ])
    const tree: Tree = {
      params: {},
      features: [
        { id: "left", op: "component", name: "左壳", file: "shell.step" },
        { id: "right", op: "component", name: "右壳", file: "shell.step", at: [50, 0, 0] },
        { id: "block", op: "component", name: "块", file: "block.step" },
      ],
    }
    const kept = ["左壳", "右壳"].map((b) => ({ feature: "block", a: "块", b, volume: 0 }))
    const rep = k.rebuild(tree, { interferences: kept })
    expect(rep.features.map((f) => f.warnings)).toEqual([undefined, undefined, ["没有查「块」和「左壳」「右壳」有没有重叠：后面这些都没有封闭的实体"]])
    expect(rep.interferences).toEqual([])
    // The steps are kept as they are: not said twice.
    expect(k.rebuild(tree).features[2].warnings).toHaveLength(1)
    k.dispose()
  })

  it("says so for a surface buried in a solid too", async () => {
    const { k, row } = await against(openBox(), block(80, 80, 80, [0, 0, -20]), [FREE])
    expect(row("free")).toMatchObject({ pass: false, invalid: true, openShell: true })
    k.dispose()
  })

  it("keeps exact answers for the solids of a part that has open faces beside them", async () => {
    // A loose sheet above a post; the block runs into the post, or only near it.
    const post = block(10, 10, 30, [0, 0, 0])
    const sheet = facesOf(makeBaseBox(10, 10, 1).translate([0, 0, 40]) as Shape3D).filter((f) => f.center.z < 40.1)
    const vendor = () => makeCompound([post.clone(), ...sheet.map((f) => f.clone())] as unknown as AnyShape[]) as unknown as Shape3D
    const hit = await against(vendor(), block(10, 10, 10, [5, 0, 10]), [FREE])
    expect(hit.row("free")).toMatchObject({ pass: false, actual: "相交 500 mm³" })
    expect(hit.rep.features[1].warnings).toEqual(["「块」和「壳」重叠 500 mm³"])
    hit.k.dispose()
    const touching = await against(vendor(), block(10, 10, 10, [10, 0, 10]), [FREE])
    expect(touching.row("free")).toMatchObject({ pass: true, actual: "贴在一起" })
    expect(touching.rep.features[1].warnings).toBeUndefined()
    touching.k.dispose()
    // Through the sheet, clear of the post.
    const cut = await against(vendor(), block(4, 4, 4, [0, 0, 38]), [FREE])
    expect(cut.row("free")).toMatchObject({ pass: false, invalid: true, openShell: true })
    cut.k.dispose()
  })

  it("doesn't pass the seams of such a part, nor call them free of interference", async () => {
    const seam = { id: "seam", said: "接缝", kind: "seam" as const }
    for (const at of [[20, 0, 10], [25, 0, 10]] as V3[]) {
      const { k, row } = await against(openBox(), block(10, 10, 10, at), [seam])
      expect(row("seam")).toMatchObject({ pass: false, invalid: true, openShell: true, actual: expect.stringMatching(/「壳」没有封闭的实体/) })
      k.dispose()
    }
    const parts = [{ name: "壳", body: openBox() }, { name: "块", body: block(10, 10, 10, [20, 0, 10]) }]
    const text = formatSeamsReport(analyzeSeams(parts), 2)
    expect(text).toMatch(/⚠ 壳 ↔ 块/)
    expect(text).toMatch(/「壳」没有封闭的实体/)
    expect(text).not.toMatch(/没有干涉/)
  })

  it("says it in English", async () => {
    setAgentLang("en")
    const { rep, k } = await against(openBox(), block(10, 10, 10, [20, 0, 10]), [FREE]).finally(() => setAgentLang("zh"))
    expect(rep.checks![0].actual).toBe("“壳” has no closed solid, so whether they intersect can't be told")
    expect(rep.features[1].warnings).toEqual(["Overlap between “块” and “壳” not checked: “壳” has no closed solid"])
    k.dispose()
  })
})
