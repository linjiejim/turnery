// The component library on a real folder: how a component's entry file is found, searching by part info,
// saving a part with what it reads (shared parameters written into each file), and the hash that tells
// versions apart.
import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { libraryService } from "../../../../desktop/src/engine/library"
import { nodeFiles } from "../../../../desktop/src/engine/files"
import { componentDiff, contentHash, gatherComponent, mainFileOf, type LibraryFile } from "@/desktop/core/library"

let dir = ""
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "turnery-library-"))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
const put = async (rel: string, text: string | Uint8Array) => {
  await mkdir(path.dirname(path.join(dir, rel)), { recursive: true })
  await writeFile(path.join(dir, rel), text)
}
const box = (w: string | number) => [
  { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w, h: 10 }] },
  { id: "box", op: "extrude", sketch: "sk", distance: 5 },
]
const text = (f: LibraryFile | undefined) => new TextDecoder().decode(f!.data)
const lib = () => libraryService({ home: path.join(dir, "home") })

describe("which file starts a component", () => {
  it("is the one named like its folder, else the only model file, else none", () => {
    expect(mainFileOf("motor", ["a.turnery.json", "motor.turnery.json", "x.step"])).toBe("motor.turnery.json")
    expect(mainFileOf("pump", ["body.turnery.json", "x.step"])).toBe("body.turnery.json")
    expect(mainFileOf("pump", ["body.turnery.json", "lid.turnery.json"])).toBeNull()
    expect(mainFileOf("pump", ["pump.params.json", "notes.txt"])).toBeNull()
  })
})

describe("the library folder", () => {
  it("lists folders with an entry file and single model files, and nothing else", async () => {
    const home = "home/library"
    await put(`${home}/motor/motor.turnery.json`, json({ params: { W: 20 }, features: box("W"), info: { title: "N20 电机", partNumber: "N20-6V", category: "电机", tags: ["微型", "减速"] } }))
    await put(`${home}/motor/preview.png`, new Uint8Array([1, 2, 3]))
    await put(`${home}/bracket.turnery.json`, json({ params: {}, features: box(10) }))
    await put(`${home}/mess/a.turnery.json`, json({ params: {}, features: [] }))
    await put(`${home}/mess/b.turnery.json`, json({ params: {}, features: [] }))
    await put(`${home}/.hidden/h.turnery.json`, json({ params: {}, features: [] }))
    await put(`${home}/readme.md`, "x")
    const s = lib()
    const all = await s.search({})
    expect(all.map((e) => e.id).sort()).toEqual(["local:bracket.turnery.json", "local:motor"])
    const motor = all.find((e) => e.name === "motor")!
    expect(motor).toMatchObject({ title: "N20 电机", category: "电机", partNumber: "N20-6V", tags: ["微型", "减速"], kind: "part", main: "motor.turnery.json", preview: true })
    expect(all.find((e) => e.name === "bracket")).toMatchObject({ title: "bracket", preview: false })
  })

  it("searches by title, part number, category, tags and file name, every word of the query", async () => {
    const home = "home/library"
    await put(`${home}/motor/motor.turnery.json`, json({ params: {}, features: [], info: { title: "N20 电机", partNumber: "N20-6V", category: "电机", tags: ["微型", "减速"] } }))
    await put(`${home}/arm/arm.turnery-asm.json`, json({ params: {}, features: [], info: { title: "机械臂", category: "结构件", description: "三轴" } }))
    const s = lib()
    expect((await s.search({ query: "n20" })).map((e) => e.name)).toEqual(["motor"])
    expect((await s.search({ query: "6V" })).map((e) => e.name)).toEqual(["motor"])
    expect((await s.search({ query: "减速 微型" })).map((e) => e.name)).toEqual(["motor"])
    expect((await s.search({ query: "arm" })).map((e) => e.name)).toEqual(["arm"])
    expect((await s.search({ query: "arm" }))[0].kind).toBe("assembly")
    expect((await s.search({ query: "减速 机械" })).length).toBe(0)
    expect((await s.search({ category: "电机" })).map((e) => e.name)).toEqual(["motor"])
    expect((await s.search({ category: "结构件", query: "三轴" })).map((e) => e.name)).toEqual(["arm"])
  })

  it("reads a component's files, without its picture, and gives the same hash every time", async () => {
    await put("home/library/motor/motor.turnery.json", json({ params: {}, features: [] }))
    await put("home/library/motor/ref/m.step", "ISO-10303-21;")
    await put("home/library/motor/preview.png", new Uint8Array([9]))
    const s = lib()
    const a = (await s.read("local:motor"))!
    expect(a.files.map((f) => f.path).sort()).toEqual(["motor.turnery.json", "ref/m.step"])
    const again = (await libraryService({ home: path.join(dir, "home") }).read("local:motor"))!
    expect(again.entry.hash).toBe(a.entry.hash)
    expect(a.entry.hash).toMatch(/^[0-9a-f]{64}$/)
    // The picture is not the version; a change to a file is.
    await put("home/library/motor/preview.png", new Uint8Array([7, 7]))
    expect((await s.get("local:motor"))!.hash).toBe(a.entry.hash)
    await put("home/library/motor/ref/m.step", "ISO-10303-21; changed")
    expect((await s.get("local:motor"))!.hash).not.toBe(a.entry.hash)
    expect(await s.read("local:nothing")).toBeNull()
    expect(await s.read("local:../x")).toBeNull()
  })

  it("keeps folders the person added, and looks in them too", async () => {
    await put("shared/valve/valve.turnery.json", json({ params: {}, features: [], info: { title: "阀" } }))
    const s = lib()
    expect(await s.addFolder(path.join(dir, "shared"))).toBe(true)
    expect(await s.addFolder(path.join(dir, "nothing"))).toBe(false)
    await s.addFolder(path.join(dir, "shared"))
    expect(JSON.parse(await readFile(path.join(dir, "home/library.json"), "utf8"))).toEqual({ folders: [path.join(dir, "shared")] })
    const found = await lib().search({ query: "阀" })
    expect(found).toHaveLength(1)
    expect(found[0].id).toBe(`dir:${path.join(dir, "shared")}::valve`)
    expect((await lib().read(found[0].id))!.files).toHaveLength(1)
    expect((await lib().places()).map((p) => p.local)).toEqual([true, false])
  })
})

describe("what the library service keeps in memory", () => {
  it("is the index of the components: the files are read from disk each time they are asked for", async () => {
    const file = "home/library/motor/motor.turnery.json"
    const at = path.join(dir, file)
    await put(file, "aaaa")
    // Same size and same time: all the cache goes by.
    await utimes(at, 1_700_000_000, 1_700_000_000)
    const s = lib()
    expect(text((await s.read("local:motor"))!.files[0])).toBe("aaaa")
    await writeFile(at, "bbbb")
    await utimes(at, 1_700_000_000, 1_700_000_000)
    // The bytes are not remembered, so the new ones come.
    expect(text((await s.read("local:motor"))!.files[0])).toBe("bbbb")
    expect((await s.search({})).map((e) => e.id)).toEqual(["local:motor"])
  })

  it("says so when a component has more folders than it reads, instead of handing over part of it", async () => {
    await put("home/library/deep/deep.turnery.json", json({ params: {}, features: [] }))
    await put("home/library/deep/a/b/c/d/e/f/g/x.step", "x")
    expect((await lib().read("local:deep"))!.truncated).toBe(true)
    await put("home/library/flat/flat.turnery.json", json({ params: {}, features: [] }))
    expect((await lib().read("local:flat"))!.truncated).toBeUndefined()
  })
})

describe("saving a part of a project", () => {
  async function project() {
    await put("proj/p.params.json", json({ params: { W: 40, H: 8 }, paramNotes: { W: "宽" } }))
    await put("proj/parts/lid.turnery.json", json({ uses: "../p.params.json", params: { W: 1, T: 2 }, features: box("W") }))
    await put("proj/refs/board.step", "ISO-10303-21;")
    await put("proj/box.turnery-asm.json", json({ uses: "p.params.json", params: {}, features: [{ id: "a", op: "component", file: "parts/lid.turnery.json" }, { id: "b", op: "component", file: "refs/board.step" }] }))
  }

  it("writes shared parameters into each file and keeps the references working", async () => {
    await project()
    const made = await gatherComponent(nodeFiles, path.join(dir, "proj/box.turnery-asm.json"), "box", { title: "盒子", category: "外壳", tags: ["a"] })
    expect(made.main).toBe("box.turnery-asm.json")
    expect(made.files.map((f) => f.path).sort()).toEqual(["box.turnery-asm.json", "parts/lid.turnery.json", "refs/board.step"])
    const asm = JSON.parse(text(made.files.find((f) => f.path === made.main)))
    expect(asm.uses).toBeUndefined()
    expect(asm.params).toEqual({ W: 40, H: 8 })
    expect(asm.paramNotes).toEqual({ W: "宽" })
    expect(asm.info).toEqual({ title: "盒子", category: "外壳", tags: ["a"] })
    const lid = JSON.parse(text(made.files.find((f) => f.path === "parts/lid.turnery.json")))
    // The shared file's value wins over the part's own, as in a build; the part's own other values stay.
    expect(lid.uses).toBeUndefined()
    expect(lid.params).toEqual({ W: 40, T: 2, H: 8 })
    // Nothing of the project's parameter file is in it.
    expect(made.files.some((f) => f.path.endsWith(".params.json"))).toBe(false)
    expect(asm.features.map((f: { file: string }) => f.file)).toEqual(["parts/lid.turnery.json", "refs/board.step"])
  })

  it("puts what lies outside the part's folder under ext/ and points at it from there", async () => {
    await project()
    await put("proj/parts/uses-board.turnery.json", json({ params: {}, features: [{ id: "i", op: "import", file: "../refs/board.step" }] }))
    const made = await gatherComponent(nodeFiles, path.join(dir, "proj/parts/uses-board.turnery.json"), "board-holder")
    expect(made.main).toBe("board-holder.turnery.json")
    expect(made.files.map((f) => f.path).sort()).toEqual(["board-holder.turnery.json", "ext/board.step"])
    expect(JSON.parse(text(made.files.find((f) => f.path === made.main))).features[0].file).toBe("ext/board.step")
  })

  it("writes a reference to a STEP file or a part relative to the file that holds it, whatever way the project wrote it", async () => {
    await project()
    const abs = (rel: string) => path.join(dir, rel)
    await put("proj/parts/board.turnery.json", json({ params: {}, features: [{ id: "i", op: "import", file: abs("proj/refs/board.step") }] }))
    await put("proj/abs.turnery-asm.json", json({ params: {}, features: [{ id: "a", op: "component", file: abs("proj/parts/board.turnery.json") }, { id: "b", op: "component", file: abs("proj/parts/lid.turnery.json") }] }))
    const made = await gatherComponent(nodeFiles, abs("proj/abs.turnery-asm.json"), "abs")
    const refs = (p: string) => (JSON.parse(text(made.files.find((f) => f.path === p))).features as { file: string }[]).map((f) => f.file)
    expect(refs("abs.turnery-asm.json")).toEqual(["parts/board.turnery.json", "parts/lid.turnery.json"])
    expect(refs("parts/board.turnery.json")).toEqual(["../refs/board.step"])
    expect(made.files.map((f) => f.path).sort()).toEqual(["abs.turnery-asm.json", "parts/board.turnery.json", "parts/lid.turnery.json", "refs/board.step"])
  })

  it("saves into the library under a free name, and a second save of the same name is numbered", async () => {
    await project()
    const made = await gatherComponent(nodeFiles, path.join(dir, "proj/box.turnery-asm.json"), "盒子", { title: "盒子" })
    const s = lib()
    const a = await s.save({ name: "盒子", main: made.main, files: made.files, preview: new Uint8Array([1, 2]) })
    expect(a).toMatchObject({ id: "local:盒子", name: "盒子", title: "盒子", main: "盒子.turnery-asm.json", preview: true, kind: "assembly" })
    const b = await s.save({ name: "盒子", main: made.main, files: made.files })
    expect(b).toMatchObject({ id: "local:盒子-2", main: "盒子-2.turnery-asm.json", preview: false })
    expect((await stat(path.join(dir, "home/library/盒子-2/盒子-2.turnery-asm.json"))).isFile()).toBe(true)
    expect((await s.preview("local:盒子"))!.length).toBe(2)
    expect(await s.preview("local:盒子-2")).toBeNull()
    expect((await s.search({})).map((e) => e.id)).toEqual(["local:盒子", "local:盒子-2"])
  })
})

describe("hash and diff", () => {
  const f = (p: string, t: string): LibraryFile => ({ path: p, data: new TextEncoder().encode(t) })
  it("depends on paths and contents, not on order, the picture or the origin note", async () => {
    const a = await contentHash([f("a", "1"), f("b/c", "2")])
    expect(await contentHash([f("b/c", "2"), f("a", "1")])).toBe(a)
    expect(await contentHash([f("a", "1"), f("b/c", "2"), f("preview.png", "x"), f(".turnery-origin.json", "{}")])).toBe(a)
    expect(await contentHash([f("a", "1"), f("b/d", "2")])).not.toBe(a)
    expect(await contentHash([f("a", "2"), f("b/c", "2")])).not.toBe(a)
  })

  it("lists changed parameters and steps, and files added or gone", () => {
    const tree = (w: number, extra: unknown[] = []) => f("m.turnery.json", json({ params: { W: w }, features: [...box("W"), ...extra] }))
    expect(componentDiff([tree(10)], [tree(10)])).toEqual([])
    const lines = componentDiff([tree(10), f("old.step", "1")], [tree(12, [{ id: "f1", op: "fillet", edges: { of: "box" }, r: 1 }]), f("new.step", "2")])
    expect(lines.join("\n")).toMatch(/参数 W：项目里 10，库里 12|parameter W: 10 in the project, 12 in the library/)
    expect(lines.join("\n")).toMatch(/f1|圆角|fillet/)
    expect(lines.join("\n")).toMatch(/new\.step/)
    expect(lines.join("\n")).toMatch(/old\.step/)
  })

  it("names the same steps in another order, and says something when the bytes differ and nothing else does", () => {
    const [sk, ex] = box("W")
    const tree = (features: unknown[]) => f("m.turnery.json", json({ params: { W: 10 }, features }))
    const other = { id: "o", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 3, h: 3 }] }
    expect(componentDiff([tree([sk, other, ex])], [tree([sk, ex, other])]).join("\n")).toMatch(/先后顺序|order of the steps/)
    expect(componentDiff([tree([sk, ex])], [f("m.turnery.json", `${json({ params: { W: 10 }, features: [sk, ex] })} `)])).toEqual([expect.stringMatching(/内容有改动|content changed/)])
  })
})
