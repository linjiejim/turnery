// Part info (studio/info.ts): what it is, why editing it never rebuilds, set_info, and the BOM columns it adds.
import { beforeAll, describe, expect, it, vi } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { Tree } from "@/studio/dsl"
import { FORMAT, headerFor, treeFileText } from "@/studio/format"
import { applyInfo, geometryOnly, infoText, keepInfo, sameShape, withoutInfo } from "@/studio/info"
import { Kernel, componentKey, type ComponentSource } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"
import { assemblyKey } from "../../../../desktop/src/engine/assembly-cache"
import { sourceKey } from "../../../../desktop/src/engine/component-pool"
import { memFiles } from "./mem-files"

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/work" }
const USER: CallContext = { actor: "user", cwd: "/work" }

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const box = (w: number | string, h: number, d: number): Tree["features"] => [
  { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w, h }] },
  { id: "box", op: "extrude", sketch: "sk", distance: d },
]
const part = (info?: Tree["info"]): Tree => ({ params: {}, features: box(10, 10, 5), ...(info ? { info } : {}) })

describe("info values", () => {
  it("sets and removes fields, trims, and leaves nothing behind when all are gone", () => {
    const a = applyInfo(undefined, { partNumber: " A-1 ", material: "PLA", tags: ["电机", "电机", " "] })
    expect(a).toEqual({ partNumber: "A-1", material: "PLA", tags: ["电机"] })
    expect(applyInfo(a, { material: null, supplier: "ACME" })).toEqual({ partNumber: "A-1", tags: ["电机"], supplier: "ACME" })
    expect(applyInfo({ material: "PLA" }, { material: null })).toBeUndefined()
    expect(applyInfo({ title: "  " }, { description: "" })).toBeUndefined()
    expect(infoText(a)).toBe("料号 A-1、材料 PLA、标签 电机")
  })

  it("is a field of a part and of a component, and the tree schema refuses a wrong type", () => {
    expect(Tree.safeParse({ params: {}, features: [], info: { partNumber: "X", tags: ["a"] } }).success).toBe(true)
    expect(Tree.safeParse({ params: {}, features: [{ id: "c", op: "component", standard: { type: "nut", size: "M3" }, info: { supplier: "McMaster" } }] }).success).toBe(true)
    expect(Tree.safeParse({ params: {}, features: [], info: { partNumber: 5 } }).success).toBe(false)
  })

  it("keeps the old info where a whole tree says nothing about it", () => {
    const prev: Tree = { params: {}, info: { material: "PLA" }, features: [{ id: "c", op: "component", file: "a.turnery.json", info: { partNumber: "P1" } }, { id: "d", op: "component", file: "b.turnery.json" }] }
    const next: Tree = { params: {}, features: [{ id: "c", op: "component", file: "a.turnery.json" }, { id: "d", op: "component", file: "b.turnery.json", info: { partNumber: "P2" } }] }
    const kept = keepInfo(prev, next)
    expect(kept.info).toEqual({ material: "PLA" })
    expect(kept.features[0]).toMatchObject({ info: { partNumber: "P1" } })
    expect(kept.features[1]).toMatchObject({ info: { partNumber: "P2" } })
    // Saying something wins, and a tree that has nothing to keep comes back as it is.
    expect(keepInfo(prev, { ...next, info: { material: "PETG" } }).info).toEqual({ material: "PETG" })
    expect(keepInfo(part(), next)).toBe(next)
  })
})

describe("the file format", () => {
  it("writes the header for format 3 when a file carries info, and none when it doesn't", () => {
    expect(FORMAT).toBeGreaterThanOrEqual(3)
    expect(headerFor(part({ partNumber: "A-1" }))).toEqual({ format: 3, app: "0.23.0" })
    expect(headerFor({ params: {}, features: [{ id: "c", op: "component", standard: { type: "nut", size: "M3" }, info: { supplier: "x" } }] })).toEqual({ format: 3, app: "0.23.0" })
    expect(headerFor(part())).toBeNull()
    expect(treeFileText(part({ title: "盖" }))).toMatch(/^\{\n {2}"turnery": \{\n {4}"format": 3,\n {4}"app": "0\.23\.0"/)
  })
})

describe("info never reaches a cache key", () => {
  const tree = (info?: Tree["info"], cinfo?: Tree["info"]): Tree => ({
    params: { L: 10 },
    features: [...box("L", 10, 5), { id: "c", op: "component", file: "p.turnery.json", ...(cinfo ? { info: cinfo } : {}) }],
    ...(info ? { info } : {}),
  })

  it("strips it from the tree and from components, and knows the same shape", () => {
    const a = tree({ partNumber: "A" }, { supplier: "S" })
    expect(withoutInfo(a)).toEqual(tree())
    expect(geometryOnly(a)).toEqual(tree())
    expect(sameShape(a, tree({ partNumber: "B" }))).toBe(true)
    expect(sameShape(a, { ...a, params: { L: 11 } })).toBe(false)
  })

  it("keeps componentKey, sourceKey and assemblyKey when only info changes, and moves them for a real change", () => {
    const src = (t: Tree): ComponentSource => ({ file: "p.turnery.json", tree: t, components: [{ file: "q.turnery.json", tree: t }] })
    const base = tree()
    const withInfo = tree({ partNumber: "A", tags: ["x"] }, { supplier: "S" })
    expect(componentKey(src(withInfo))).toBe(componentKey(src(base)))
    expect(sourceKey(src(withInfo))).toBe(sourceKey(src(base)))
    expect(assemblyKey([withInfo, [], [src(withInfo)], { assembly: "a", tree: withInfo, components: [src(withInfo)], self: "p" }])).toBe(
      assemblyKey([base, [], [src(base)], { assembly: "a", tree: base, components: [src(base)], self: "p" }]),
    )
    const longer = { ...base, params: { L: 11 } }
    expect(componentKey(src(longer))).not.toBe(componentKey(src(base)))
    expect(sourceKey(src(longer))).not.toBe(sourceKey(src(base)))
    expect(assemblyKey([longer])).not.toBe(assemblyKey([base]))
    // A parameter called info is a parameter, not part info.
    expect(assemblyKey([{ params: { info: 1 }, features: [] }])).not.toBe(assemblyKey([{ params: { info: 2 }, features: [] }]))
  })

  it("restyles instead of rebuilding when only info changed, in the part and on a component", () => {
    const k = new Kernel()
    k.setComponents([{ file: "p.turnery.json", tree: part() }])
    const base = tree()
    k.rebuild(base)
    expect(k.restyle(tree({ partNumber: "A" }, { supplier: "S" }))).toBe(true)
    expect(k.restyle({ ...tree({ partNumber: "A" }), params: { L: 12 } })).toBe(false)
    k.dispose()
  })
})

/** An engine whose kernel counts rebuilds. */
function setup() {
  const mem = memFiles()
  const kernel = new DirectKernel()
  const rebuild = vi.spyOn(kernel, "rebuild")
  const engine = new Engine({ kernel, files: mem.files, home: "/home/jim" })
  const run = (name: string, input: unknown, ctx: CallContext = AGENT) => engine.run(name, input, ctx)
  return { engine, rebuild, run, ...mem }
}
const read = (disk: Map<string, string | Uint8Array>, path: string) => JSON.parse(disk.get(path) as string)

describe("set_info", () => {
  it("writes info into the open part without rebuilding, shows it in get_state, and undoes", async () => {
    const { run, rebuild, disk } = setup()
    disk.set("/work/lid.turnery.json", JSON.stringify(part()))
    expect((await run("open_part", { path: "lid.turnery.json" })).ok).toBe(true)
    const builds = rebuild.mock.calls.length
    const r = await run("set_info", { info: { partNumber: "LID-01", material: "PETG", tags: ["盖"] } })
    expect(r.ok, r.text).toBe(true)
    expect(rebuild.mock.calls.length).toBe(builds)
    const saved = read(disk, "/work/lid.turnery.json")
    expect(saved.info).toEqual({ partNumber: "LID-01", material: "PETG", tags: ["盖"] })
    expect(saved.turnery).toEqual({ format: 3, app: "0.23.0" })
    expect((await run("get_state", {})).text).toMatch(/零件信息：料号 LID-01、材料 PETG、标签 盖/)
    // null removes one field; the rest stay.
    expect((await run("set_info", { info: { material: null } })).ok).toBe(true)
    expect(read(disk, "/work/lid.turnery.json").info).toEqual({ partNumber: "LID-01", tags: ["盖"] })
    expect((await run("set_info", { info: { partNumber: "LID-01" } })).text).toMatch(/没变/)
    expect((await run("undo", {})).ok).toBe(true)
    expect(read(disk, "/work/lid.turnery.json").info.material).toBe("PETG")
    expect(rebuild.mock.calls.length).toBe(builds)
  })

  it("is kept when a whole tree is set without it, and a file with none has no header again once it is cleared", async () => {
    const { run, disk } = setup()
    disk.set("/work/lid.turnery.json", JSON.stringify(part({ partNumber: "LID-01" })))
    expect((await run("open_part", { path: "lid.turnery.json" })).ok).toBe(true)
    const r = await run("set_tree", { tree: { params: { w: 1 }, features: box(10, 10, 5) } })
    expect(r.ok, r.text).toBe(true)
    expect(read(disk, "/work/lid.turnery.json").info).toEqual({ partNumber: "LID-01" })
    expect((await run("set_info", { info: { partNumber: null } })).ok).toBe(true)
    const saved = read(disk, "/work/lid.turnery.json")
    expect(saved.info).toBeUndefined()
    expect(saved.turnery).toBeUndefined()
  })

  it("refuses names it doesn't know and says what it takes", async () => {
    const { run, disk } = setup()
    disk.set("/work/lid.turnery.json", JSON.stringify(part()))
    expect((await run("open_part", { path: "lid.turnery.json" })).ok).toBe(true)
    const r = await run("set_info", { info: { partno: "x" } })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/partNumber/)
    expect((await run("set_info", { info: {} })).ok).toBe(false)
  })

  it("writes a file that isn't open without opening it, and a component without a file of its own", async () => {
    const { engine, run, rebuild, disk } = setup()
    disk.set("/work/pen.turnery-asm.json", JSON.stringify({ params: {}, features: [{ id: "c1", op: "component", name: "螺母", standard: { type: "nut", size: "M3" } }, { id: "c2", op: "component", name: "盖", file: "lid.turnery.json" }] }))
    disk.set("/work/lid.turnery.json", JSON.stringify(part()))
    expect((await run("open_part", { path: "pen.turnery-asm.json" })).ok).toBe(true)
    const builds = rebuild.mock.calls.length
    const closed = await run("set_info", { path: "lid.turnery.json", info: { partNumber: "LID-01" } })
    expect(closed.ok, closed.text).toBe(true)
    expect(read(disk, "/work/lid.turnery.json").info).toEqual({ partNumber: "LID-01" })
    expect(rebuild.mock.calls.length).toBe(builds)
    expect(engine.docState("/work/lid.turnery.json")).toBeNull()
    const nut = await run("set_info", { component: "螺母", info: { partNumber: "ISO4032-M3", supplier: "Fastenal" } })
    expect(nut.ok, nut.text).toBe(true)
    expect(read(disk, "/work/pen.turnery-asm.json").features[0].info).toEqual({ partNumber: "ISO4032-M3", supplier: "Fastenal" })
    expect((await run("set_info", { component: "没有", info: { partNumber: "x" } })).text).toMatch(/没有叫「没有」的零件/)
    expect(rebuild.mock.calls.length).toBe(builds)
    // The window does the same through its own calls, on the open file or a closed one.
    expect((await run("set_info", { path: "lid.turnery.json", info: { supplier: "Mine" } }, USER)).ok).toBe(true)
    expect(read(disk, "/work/lid.turnery.json").info).toEqual({ partNumber: "LID-01", supplier: "Mine" })
  })
})

describe("the parts list", () => {
  async function workspace() {
    const w = setup()
    w.disk.set("/work/lid.turnery.json", JSON.stringify(part({ partNumber: "LID-01", material: "PETG" })))
    w.disk.set("/work/base.turnery.json", JSON.stringify(part()))
    w.disk.set(
      "/work/pen.turnery-asm.json",
      JSON.stringify({
        params: {},
        features: [
          { id: "c1", op: "component", name: "盖", file: "lid.turnery.json" },
          { id: "c2", op: "component", name: "底", file: "base.turnery.json", at: [0, 0, 6] },
          { id: "c3", op: "component", name: "螺母", standard: { type: "nut", size: "M3" }, at: [20, 0, 0], info: { partNumber: "N-3", supplier: "Fastenal" } },
        ],
      }),
    )
    expect((await w.run("open_part", { path: "pen.turnery-asm.json" })).ok).toBe(true)
    return w
  }

  it("adds part number, material and supplier: a component's own info over its file's, '—' where a part has none", async () => {
    const { run, disk } = await workspace()
    expect((await run("export", { path: "bom.md" })).ok).toBe(true)
    const md = disk.get("/work/bom.md") as string
    expect(md).toMatch(/\| 序号 \| 名称 \| 文件 \| 料号 \| 材料 \| 供应商 \| 数量 \| 颜色 \|/)
    expect(md).toMatch(/\| 盖 \| lid\.turnery\.json \| LID-01 \| PETG \| — \| 1 \|/)
    expect(md).toMatch(/\| 底 \| base\.turnery\.json \| — \| — \| — \| 1 \|/)
    expect(md).toMatch(/\| N-3 \| — \| Fastenal \| 1 \|/)
    // The component's own info wins over the file's, field by field.
    expect((await run("set_info", { component: "盖", info: { partNumber: "LID-02" } })).ok).toBe(true)
    expect((await run("export", { path: "bom.md" })).ok).toBe(true)
    expect(disk.get("/work/bom.md") as string).toMatch(/\| 盖 \| lid\.turnery\.json \| LID-02 \| PETG \|/)
  })

  it("lists a part's own info on its row, and leaves the table as it was when nothing has any", async () => {
    const { run, disk } = setup()
    disk.set("/work/lid.turnery.json", JSON.stringify(part({ supplier: "ACME" })))
    expect((await run("open_part", { path: "lid.turnery.json" })).ok).toBe(true)
    expect((await run("export", { path: "bom.md" })).ok).toBe(true)
    expect(disk.get("/work/bom.md") as string).toMatch(/\| 序号 \| 名称 \| 文件 \| 料号 \| 材料 \| 供应商 \| 数量 \|/)
    expect((await run("set_info", { info: { supplier: null } })).ok).toBe(true)
    expect((await run("export", { path: "bom.md" })).ok).toBe(true)
    expect(disk.get("/work/bom.md") as string).toMatch(/\| 序号 \| 名称 \| 文件 \| 数量 \| 颜色 \| 单件体积 \(cm³\) \| 外形 \(mm\) \|/)
    expect(disk.get("/work/bom.md") as string).not.toMatch(/料号/)
  })
})
