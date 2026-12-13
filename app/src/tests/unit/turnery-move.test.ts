// Moving files and folders: what names a moved file (or is named by one) is written again for the
// new places; conflicts are refused before anything moves; a failure puts back what moved.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { pathMapper, retargetTree } from "@/desktop/core/relocate"
import type { Tree } from "@/studio/dsl"
import { initNodeKernel } from "@/studio/kernel/node"
import { memFiles } from "./mem-files"

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/work" }

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const box = (w: number, h: number, d: number) => [
  { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w, h }] },
  { id: "box", op: "extrude", sketch: "sk", distance: d },
]
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
const note = (n: number, part: string) => ({ id: `n${n}`, n, part, kind: "face", text: `关于 ${part}`, what: "", where: "", facts: "", origins: [], point: [0, 0, 0], selector: null, sketch: null, status: "open", createdAt: 1 })

/** A box: an assembly beside a shared parameter file, parts in parts/ (one of them with a STEP import), a sub-assembly in sub/. */
async function workspace() {
  const mem = memFiles()
  const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
  const put = (p: string, v: unknown) => mem.files.write(p, json(v))
  await put("/work/box.params.json", { params: { w: 20 } })
  await put("/work/parts/block.turnery.json", { uses: "../box.params.json", params: {}, features: [...box(20, 20, 10), { id: "imp", op: "import", file: "../models/board.step" }] })
  await put("/work/parts/block.notes.json", { next: 2, notes: [note(1, "主体")] })
  await put("/work/parts/lid.turnery.json", { params: {}, features: box(20, 20, 2) })
  await put("/work/sub/inner.turnery-asm.json", {
    params: {},
    features: [{ id: "x", op: "component", file: "../parts/lid.turnery.json" }],
  })
  await put("/work/box.turnery-asm.json", {
    uses: "box.params.json",
    params: {},
    features: [
      { id: "a", op: "component", file: "parts/block.turnery.json" },
      { id: "b", op: "component", file: "sub/inner.turnery-asm.json", at: [0, 0, 10] },
    ],
    checks: [{ id: "wall", kind: "min_wall", said: "壁厚", min: 0.8, part: "block" }],
  })
  await mem.files.write("/work/models/board.step", "STEP")
  const user = (name: string, input: unknown, part?: string) => engine.run(name, input, { actor: "user", ...(part ? { part } : {}) })
  const read = (p: string) => JSON.parse(mem.disk.get(p) as string)
  return { ...mem, engine, user, read }
}

describe("references of moved files (pure)", () => {
  const map = pathMapper([{ from: "/p/parts", to: "/p/lib/parts" }])
  const asm = (files: string[]): Tree => ({ params: {}, features: files.map((file, i) => ({ id: `c${i}`, op: "component", file })) }) as Tree

  it("is the same place for what didn't move, the mapped one for what did", () => {
    expect(map("/p/box.json")).toBe("/p/box.json")
    expect(map("/p/parts")).toBe("/p/lib/parts")
    expect(map("/p/parts/a.json")).toBe("/p/lib/parts/a.json")
    expect(map("/p/partsx/a.json")).toBe("/p/partsx/a.json")
  })

  it("rewrites what points into a moved folder, and leaves what moved together alone", () => {
    const out = retargetTree(asm(["parts/a.turnery.json", "other.turnery.json"]), "/p/box.turnery-asm.json", "/p/box.turnery-asm.json", map)
    expect(out!.tree.features.map((f) => (f as { file: string }).file)).toEqual(["lib/parts/a.turnery.json", "other.turnery.json"])
    // Inside the moved folder, a sibling stays "b.turnery.json"; what is outside gets one more level.
    const inner = retargetTree(asm(["b.turnery.json", "../other.turnery.json"]), "/p/parts/a.turnery-asm.json", "/p/lib/parts/a.turnery-asm.json", map)
    expect(inner!.tree.features.map((f) => (f as { file: string }).file)).toEqual(["b.turnery.json", "../../other.turnery.json"])
    expect(retargetTree(asm(["b.turnery.json"]), "/p/parts/a.turnery-asm.json", "/p/lib/parts/a.turnery-asm.json", map)).toBeNull()
  })

  it("keeps an absolute path absolute", () => {
    const out = retargetTree(asm(["/p/parts/a.turnery.json"]), "/p/box.turnery-asm.json", "/p/box.turnery-asm.json", map)
    expect((out!.tree.features[0] as { file: string }).file).toBe("/p/lib/parts/a.turnery.json")
  })

  it("renames the parts that went by a file's name, and reports a name clash", () => {
    const m = pathMapper([{ from: "/p/a.turnery.json", to: "/p/b.turnery.json" }])
    const out = retargetTree({ params: {}, features: [{ id: "x", op: "component", file: "a.turnery.json" }], checks: [{ id: "c", kind: "min_wall", said: "", min: 1, part: "a" }] } as unknown as Tree, "/p/x.turnery-asm.json", "/p/x.turnery-asm.json", m)
    expect(out?.renamed).toEqual([["a", "b"]])
    expect((out!.tree.checks![0] as { part: string }).part).toBe("b")
    const clash = retargetTree({ params: {}, features: [{ id: "x", op: "component", file: "a.turnery.json" }, { id: "y", op: "component", name: "b", file: "z.turnery.json" }] } as unknown as Tree, "/p/x.turnery-asm.json", "/p/x.turnery-asm.json", m)
    expect(clash?.clash).toBe("b")
  })
})

describe("move_file", () => {
  it("moves a file into a new folder: its notes, what names it, what it names", async () => {
    const { engine, user, read, disk } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const r = await user("move_file", { paths: ["parts/block.turnery.json"], to: "archive/old" })
    expect(r.ok, r.text).toBe(true)
    expect(disk.has("/work/parts/block.turnery.json")).toBe(false)
    expect(disk.has("/work/parts/block.notes.json")).toBe(false)
    expect(read("/work/archive/old/block.notes.json").notes).toHaveLength(1)
    const moved = read("/work/archive/old/block.turnery.json")
    expect(moved.uses).toBe("../../box.params.json")
    expect(moved.features[2].file).toBe("../../models/board.step")
    expect(read("/work/box.turnery-asm.json").features[0].file).toBe("archive/old/block.turnery.json")
    // The part keeps its name (the file's name did not change), so the check still finds it.
    expect(read("/work/box.turnery-asm.json").checks[0].part).toBe("block")
    const summary = engine.snapshot().project
    expect(summary?.folders).toEqual(expect.arrayContaining(["archive", "archive/old", "parts", "sub"]))
    expect(summary?.files.find((f) => f.name === "block")?.folder).toBe("archive/old")
  })

  it("moves a folder whole: what is inside keeps pointing at each other, what points across is worked out", async () => {
    const { engine, user, read } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const r = await user("move_file", { paths: ["/work/parts"], to: "lib" })
    expect(r.ok, r.text).toBe(true)
    expect(read("/work/lib/parts/block.turnery.json").uses).toBe("../../box.params.json")
    expect(read("/work/box.turnery-asm.json").features[0].file).toBe("lib/parts/block.turnery.json")
    expect(read("/work/sub/inner.turnery-asm.json").features[0].file).toBe("../lib/parts/lid.turnery.json")
    expect(read("/work/lib/parts/block.notes.json").notes).toHaveLength(1)
  })

  it("moves an assembly and the shared parameters together, a reference between them unchanged", async () => {
    const { engine, user, read } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const r = await user("move_file", { paths: ["box.turnery-asm.json", "box.params.json"], to: "boxes" })
    expect(r.ok, r.text).toBe(true)
    const asm = read("/work/boxes/box.turnery-asm.json")
    expect(asm.uses).toBe("box.params.json")
    expect(asm.features.map((f: { file: string }) => f.file)).toEqual(["../parts/block.turnery.json", "../sub/inner.turnery-asm.json"])
    // The part that used the parameters now reaches them in their new folder.
    expect(read("/work/parts/block.turnery.json").uses).toBe("../boxes/box.params.json")
  })

  it("keeps an open file open, with its history, and builds it from the new place", async () => {
    const { engine, user, read } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    await engine.run("open_part", { path: "box.turnery-asm.json" }, AGENT)
    await engine.run("set_params", { set: { gap: 1 } }, AGENT)
    const r = await user("move_file", { paths: ["/work/box.turnery-asm.json"], to: "boxes" })
    expect(r.ok, r.text).toBe(true)
    expect(engine.snapshot().active).toBe("/work/boxes/box.turnery-asm.json")
    const doc = engine.docState()!
    expect(doc.error).toBeUndefined()
    expect(doc.canUndo).toBe(true)
    await user("undo", {}, "/work/boxes/box.turnery-asm.json")
    const asm = read("/work/boxes/box.turnery-asm.json")
    expect(asm.params.gap).toBeUndefined()
    expect(asm.features[0].file).toBe("../parts/block.turnery.json")
    expect(engine.docState()?.error).toBeUndefined()
  })

  it("moving back gives the files as they were", async () => {
    const { engine, user, disk } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const before = new Map([...disk].filter(([k]) => !k.endsWith(".folder")))
    expect((await user("move_file", { paths: ["parts"], to: "lib/deep" })).ok).toBe(true)
    expect((await user("move_file", { paths: ["lib/deep/parts"], to: "" })).ok).toBe(true)
    for (const [k, v] of before) expect(k.endsWith(".json") ? JSON.parse(disk.get(k) as string) : disk.get(k), k).toEqual(k.endsWith(".json") ? JSON.parse(v as string) : v)
    expect([...disk.keys()].filter((k) => !k.endsWith(".folder")).sort()).toEqual([...before.keys()].sort())
  })

  it("refuses a name that is taken, a folder into itself, and what is outside the project, before moving anything", async () => {
    const { engine, user, disk, files } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    await files.write("/work/lib/block.turnery.json", json({ params: {}, features: [] }))
    const before = new Map(disk)
    expect((await user("move_file", { paths: ["parts/block.turnery.json", "parts/lid.turnery.json"], to: "lib" })).text).toMatch(/已经有 block\.turnery\.json/)
    expect((await user("move_file", { paths: ["parts"], to: "parts/inner" })).text).toMatch(/不能把文件夹「parts」移进它自己/)
    expect((await user("move_file", { paths: ["/etc/hosts"], to: "lib" })).ok).toBe(false)
    expect((await user("move_file", { paths: ["nope.turnery.json"], to: "lib" })).text).toMatch(/没有这个文件或文件夹/)
    expect((await user("move_file", { paths: ["parts/lid.turnery.json"], to: "../out" })).ok).toBe(false)
    expect(disk).toEqual(before)
  })

  it("refuses a move that gives a part the name of another one", async () => {
    const { engine, user, disk, files } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    await files.write("/work/archive/block.turnery.json", json({ params: {}, features: [] }))
    // 「block」 would stay 「block」: moving a file never renames its part. But a rename into a taken name is refused.
    expect((await user("rename_file", { path: "/work/parts/lid.turnery.json", name: "block" })).ok).toBe(false)
    expect(disk.has("/work/parts/lid.turnery.json")).toBe(true)
  })

  it("puts back what moved when a move fails halfway", async () => {
    const { engine, user, disk, files, read } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const before = new Map(disk)
    const move = files.rename!
    files.rename = async (a, b) => {
      if (a.endsWith("block.notes.json")) throw new Error("磁盘满了")
      await move(a, b)
    }
    const r = await user("move_file", { paths: ["parts/block.turnery.json"], to: "lib" })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/没能移动：磁盘满了/)
    files.rename = move
    // (A folder made for the move stays, empty.)
    expect(new Map([...disk].filter(([k]) => !k.endsWith(".folder")))).toEqual(before)
    expect(read("/work/box.turnery-asm.json").features[0].file).toBe("parts/block.turnery.json")
  })

  it("does nothing for what is in the folder already", async () => {
    const { engine, user } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    expect((await user("move_file", { paths: ["parts/lid.turnery.json"], to: "parts" })).text).toMatch(/没有移动/)
  })
})

describe("folders", () => {
  it("make_folder makes an empty folder that the project lists", async () => {
    const { engine, user } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    expect((await user("make_folder", { path: "归档/2025" })).ok).toBe(true)
    expect(engine.snapshot().project?.folders).toEqual(expect.arrayContaining(["归档", "归档/2025"]))
    expect((await user("make_folder", { path: "归档/2025" })).text).toMatch(/已经有/)
    expect((await user("make_folder", { path: "a/b:c" })).ok).toBe(false)
    expect((await user("make_folder", { path: "../x" })).ok).toBe(false)
  })

  it("rename_file renames a folder, and what names its files follows", async () => {
    const { engine, user, read } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const r = await user("rename_file", { path: "/work/parts", name: "零件" })
    expect(r.ok, r.text).toBe(true)
    expect(read("/work/box.turnery-asm.json").features[0].file).toBe("零件/block.turnery.json")
    expect(read("/work/零件/block.turnery.json").uses).toBe("../box.params.json")
    expect((await user("rename_file", { path: "/work/sub", name: "零件" })).text).toMatch(/已经有 零件/)
  })
})
