// Moving files and folders: what names a moved file (or is named by one) is written again for the
// new places; conflicts are refused before anything moves; a failure puts back what moved.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { pathMapper, retargetTree } from "@/desktop/core/relocate"
import type { Tree } from "@/studio/dsl"
import { initNodeKernel } from "@/studio/kernel/node"
import { SCAN_MAX_FILES } from "@/desktop/core/project"
import { BrowserFiles, memoryStore } from "@/studio/web-host/browser-files"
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
async function workspace(kernel: DirectKernel = new DirectKernel()) {
  const mem = memFiles()
  const engine = new Engine({ kernel, files: mem.files })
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
  return { ...mem, engine, user, read, put }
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

describe("references through links", () => {
  it("writes the real target for a link that moves with its folder, and follows a link elsewhere to a file that moves", async () => {
    const { engine, user, put, read, files, disk } = await workspace()
    // `group/link` and `/work/via` both lead to /work/parts, which memory can't draw: told here instead. The
    // link in `group` is a relative one: once `group` has moved, its old path leads nowhere.
    files.canonical = (p) => p.replace(disk.has("/work/group/readme.json") ? "/work/group/link/" : "\0", "/work/parts/").replace("/work/via/", "/work/parts/")
    await put("/work/group/readme.json", { x: 1 })
    await put("/work/links.turnery-asm.json", {
      params: {},
      features: [
        { id: "a", op: "component", file: "group/link/lid.turnery.json" },
        { id: "b", op: "component", file: "via/block.turnery.json" },
      ],
    })
    await engine.run("open_project", { path: "/work" }, AGENT)
    const r = await user("move_file", { paths: ["group"], to: "lib" })
    expect(r.ok, r.text).toBe(true)
    // The link's own spelling can't be trusted from the new place (a relative one leads elsewhere), so the reference names the target.
    expect(read("/work/links.turnery-asm.json").features[0].file).toBe("parts/lid.turnery.json")
    expect(read("/work/links.turnery-asm.json").features[1].file).toBe("via/block.turnery.json")
    const r2 = await user("move_file", { paths: ["parts/block.turnery.json"], to: "archive" })
    expect(r2.ok, r2.text).toBe(true)
    expect(read("/work/links.turnery-asm.json").features[1].file).toBe("archive/block.turnery.json")
  })
})

describe("a file that names parts and is damaged where the new name must go", () => {
  it("is refused with its name when it can't be rewritten, and a mate without a target is not damage", async () => {
    const { engine, user, put, read } = await workspace()
    await put("/work/hurt.turnery-asm.json", { params: {}, features: [{ id: "a", op: "component", file: "parts/lid.turnery.json", mates: "bad" }] })
    await engine.run("open_project", { path: "/work" }, AGENT)
    const r = await user("rename_file", { path: "/work/parts/lid.turnery.json", name: "cover" })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/hurt/)
    expect(read("/work/parts/lid.turnery.json")).toBeTruthy()
    await put("/work/hurt.turnery-asm.json", { params: {}, features: [{ id: "a", op: "component", file: "parts/lid.turnery.json", mates: [{ from: {} }] }] })
    const ok = await user("rename_file", { path: "/work/parts/lid.turnery.json", name: "cover" })
    expect(ok.ok, ok.text).toBe(true)
    expect(read("/work/hurt.turnery-asm.json").features[0].file).toBe("parts/cover.turnery.json")
  })
})

describe("a move that fails", () => {
  it("keeps the open document and its history when the file was saved as something unreadable meanwhile", async () => {
    const { engine, user, files, disk, put } = await workspace()
    const block = "/work/parts/block.turnery.json"
    // Its own `uses` has to be rewritten for the new place, so the move needs the file readable then.
    await put(block, { uses: "../box.params.json", params: {}, features: box(20, 20, 10) })
    await engine.run("open_project", { path: "/work" }, AGENT)
    await user("open_part", { path: block })
    const edit = await user("set_params", { set: { depth: 3 } }, block)
    expect(edit.ok, edit.text).toBe(true)
    // An editor saves the file with a broken text right after it was moved (after the check, before its references are written).
    const rename = files.rename!.bind(files)
    files.rename = async (from, to) => {
      await rename(from, to)
      if (to.endsWith("/block.turnery.json")) disk.set(to, "{ not json")
    }
    const r = await user("move_file", { paths: [block], to: "archive/old" })
    expect(r.ok).toBe(false)
    // The file is back, as the editor left it; the window still has the part, and it can still undo.
    expect(disk.get(block)).toBe("{ not json")
    expect(engine.snapshot().project?.files.find((f) => f.name === "block")?.open).toBe(true)
    const undo = await user("undo", {}, block)
    expect(undo.ok, undo.text).toBe(true)
  })
})

describe("after the move has happened", () => {
  it("is still a move when the rebuild fails: the moves come back, with a line about the rebuild", async () => {
    let broken = false
    class Flaky extends DirectKernel {
      override async rebuild(...a: Parameters<DirectKernel["rebuild"]>) {
        if (broken) throw new Error("kernel went away")
        return super.rebuild(...a)
      }
    }
    const { engine, user } = await workspace(new Flaky())
    await engine.run("open_project", { path: "/work" }, AGENT)
    await engine.run("open_part", { path: "box.turnery-asm.json" }, AGENT)
    broken = true
    const r = await user("move_file", { paths: ["parts/block.turnery.json"], to: "archive/old" })
    expect(r.ok, r.text).toBe(true)
    expect(r.moves).toEqual([{ from: "/work/parts/block.turnery.json", to: "/work/archive/old/block.turnery.json" }])
    expect(r.text).toMatch(/kernel went away/)
  })

  it("watches what the restored document reads again, so shared parameters changed meanwhile are seen", async () => {
    const { engine, user, files, disk, put, touch } = await workspace()
    const block = "/work/parts/block.turnery.json"
    const text = json({ uses: "../box.params.json", params: {}, features: box(20, 20, 10) })
    await put(block, JSON.parse(text))
    await engine.run("open_project", { path: "/work" }, AGENT)
    await user("open_part", { path: block })
    const rename = files.rename!.bind(files)
    files.rename = async (from, to) => {
      await rename(from, to)
      if (to.endsWith("/block.turnery.json")) disk.set(to, "{ not json")
    }
    expect((await user("move_file", { paths: [block], to: "archive/old" })).ok).toBe(false)
    files.rename = rename
    await touch("/work/box.params.json", json({ params: { w: 50 } }))
    await touch(block, text)
    const state = await user("get_state", {}, block)
    expect(state.text, state.text).toMatch(/w = 50/)
  })
})

describe("a damaged file in the project", () => {
  it("is read past in what it names, and never stops another file from moving", async () => {
    const map = pathMapper([{ from: "/p/parts", to: "/p/lib/parts" }])
    const damaged = { params: {}, uses: 5, features: [null, 3, { id: "n", op: "component", file: 7 }, { id: "c", op: "component", file: "parts/a.turnery.json" }] } as unknown as Tree
    const out = retargetTree(damaged, "/p/box.turnery-asm.json", "/p/box.turnery-asm.json", map)
    expect((out!.tree.features[3] as { file: string }).file).toBe("lib/parts/a.turnery.json")
    expect(out!.tree.features.slice(0, 3)).toEqual(damaged.features.slice(0, 3))
    const { engine, user, put, read } = await workspace()
    await put("/work/bad.turnery.json", { params: {}, features: [null] })
    await put("/work/worse.turnery-asm.json", { params: {}, features: [{ id: "x", op: "component", file: ["parts/block.turnery.json"] }, null] })
    await engine.run("open_project", { path: "/work" }, AGENT)
    const r = await user("move_file", { paths: ["parts/block.turnery.json"], to: "archive/old" })
    expect(r.ok, r.text).toBe(true)
    expect(read("/work/box.turnery-asm.json").features[0].file).toBe("archive/old/block.turnery.json")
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

  it("tells the window the new places before the open assembly is rebuilt", async () => {
    // A kernel whose rebuilds wait for a gate: the assembly is open and a part it uses moves.
    let gate: Promise<void> = Promise.resolve()
    class Slow extends DirectKernel {
      override async rebuild(...a: Parameters<DirectKernel["rebuild"]>) {
        await gate
        return super.rebuild(...a)
      }
    }
    const { engine, user, read } = await workspace(new Slow())
    await engine.run("open_project", { path: "/work" }, AGENT)
    await engine.run("open_part", { path: "box.turnery-asm.json" }, AGENT)
    let release!: () => void
    gate = new Promise<void>((r) => (release = r))
    let done = false
    const moving = user("move_file", { paths: ["parts/block.turnery.json"], to: "archive/old" }).then((r) => ((done = true), r))
    const where = () => engine.snapshot().project?.files.find((f) => f.name === "block")?.folder
    for (let i = 0; i < 200 && where() !== "archive/old"; i++) await new Promise((r) => setTimeout(r, 10))
    // The list already says where the file is, the text is written, and the command is still waiting for the rebuild.
    expect(where()).toBe("archive/old")
    expect(read("/work/box.turnery-asm.json").features[0].file).toBe("archive/old/block.turnery.json")
    expect(done).toBe(false)
    release()
    const r = await moving
    expect(r.ok, r.text).toBe(true)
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
    // The folder made for the move goes again.
    expect(disk).toEqual(before)
    expect(read("/work/box.turnery-asm.json").features[0].file).toBe("parts/block.turnery.json")
  })

  it("does nothing for what is in the folder already", async () => {
    const { engine, user } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    expect((await user("move_file", { paths: ["parts/lid.turnery.json"], to: "parts" })).text).toMatch(/没有移动/)
  })
})

describe("move_file: what it checks and keeps", () => {
  it("goes by where a folder really is: a link in the project that leads out is refused", async () => {
    const { engine, user, disk, files } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    // Like the disk, `canonical` resolves the folders above a path but leaves its last name alone.
    files.canonical = (p) => p.replace(/^\/work\/link\//, "/outside/")
    await files.write("/outside/keep.txt", "x")
    const before = new Map(disk)
    const r = await user("move_file", { paths: ["parts/lid.turnery.json"], to: "link" })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/项目外面/)
    expect((await user("move_file", { paths: ["parts/lid.turnery.json"], to: "link/deeper" })).ok).toBe(false)
    expect((await user("make_folder", { path: "link" })).text).toMatch(/项目外面/)
    expect(disk).toEqual(before)
  })

  it("rewrites a moved part from what it holds when it moves, not from what it held when it was checked", async () => {
    const { engine, user, disk, files, read } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const move = files.rename!
    let saved = false
    files.rename = async (a, b) => {
      if (!saved && a.endsWith("parts/block.turnery.json")) {
        saved = true
        // Someone saves the part (and the assembly) after the check, before the move.
        const part = JSON.parse(disk.get(a) as string)
        await files.write(a, json({ ...part, params: { fresh: 7 } }))
        const asm = JSON.parse(disk.get("/work/box.turnery-asm.json") as string)
        await files.write("/work/box.turnery-asm.json", json({ ...asm, params: { gap: 3 } }))
      }
      await move(a, b)
    }
    const r = await user("move_file", { paths: ["parts/block.turnery.json"], to: "lib/deep" })
    expect(r.ok, r.text).toBe(true)
    expect(read("/work/lib/deep/block.turnery.json").params).toEqual({ fresh: 7 })
    expect(read("/work/lib/deep/block.turnery.json").uses).toBe("../../box.params.json")
    expect(read("/work/box.turnery-asm.json").params).toEqual({ gap: 3 })
    expect(read("/work/box.turnery-asm.json").features[0].file).toBe("lib/deep/block.turnery.json")
  })

  it("stops and puts everything back when a moved part is no longer a feature tree by the time it is written", async () => {
    const { engine, user, disk, files } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const move = files.rename!
    files.rename = async (a, b) => {
      if (a.endsWith("parts/block.turnery.json")) await files.write(a, "this is not a part")
      await move(a, b)
    }
    const r = await user("move_file", { paths: ["parts/block.turnery.json"], to: "lib/deep" })
    files.rename = move
    expect(r.ok, r.text).toBe(false)
    expect(r.text).toMatch(/没能移动：.*读不懂/)
    expect(disk.get("/work/parts/block.turnery.json")).toBe("this is not a part")
    expect([...disk.keys()].some((k) => k.startsWith("/work/lib"))).toBe(false)
    expect(disk.has("/work/parts/block.notes.json")).toBe(true)
  })

  it("looks at the project again, so an assembly made since (or one the last scan didn't list) follows", async () => {
    const { engine, user, files, read } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    await files.write("/work/late.turnery-asm.json", json({ params: {}, features: [{ id: "x", op: "component", file: "parts/lid.turnery.json" }] }))
    expect((await user("move_file", { paths: ["parts/lid.turnery.json"], to: "lib" })).ok).toBe(true)
    expect(read("/work/late.turnery-asm.json").features[0].file).toBe("lib/lid.turnery.json")
  })

  it("refuses, before changing anything, when the project is too big to know what names a file", async () => {
    const { engine, user, disk, files } = await workspace()
    for (let i = 0; i <= SCAN_MAX_FILES; i++) await files.write(`/work/many/p${i}.turnery.json`, json({ params: {}, features: [] }))
    await engine.run("open_project", { path: "/work" }, AGENT)
    const before = new Map(disk)
    const r = await user("move_file", { paths: ["parts/lid.turnery.json"], to: "lib" })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/文件太多/)
    expect(disk).toEqual(before)
  }, 30_000)

  it("finds what names a file by what the JSON says, escaped or not", async () => {
    const { engine, user, files, read } = await workspace()
    await files.write("/work/parts/块.turnery.json", json({ params: {}, features: box(5, 5, 5) }))
    // The name is written with \u escapes: the text never holds it as it is.
    await files.write("/work/esc.turnery-asm.json", '{"params":{},"features":[{"id":"x","op":"component","file":"parts/\\u5757.turnery.json"}]}')
    await engine.run("open_project", { path: "/work" }, AGENT)
    expect((await user("move_file", { paths: ["parts/块.turnery.json"], to: "lib" })).ok).toBe(true)
    expect(read("/work/esc.turnery-asm.json").features[0].file).toBe("lib/块.turnery.json")
  })

  it("refuses to rewrite a file from a newer Turnery, before anything moves", async () => {
    const { engine, user, disk, files } = await workspace()
    await files.write("/work/new.turnery-asm.json", json({ turnery: { format: 999, app: "9.9.9" }, params: {}, features: [{ id: "x", op: "component", file: "parts/lid.turnery.json" }] }))
    await engine.run("open_project", { path: "/work" }, AGENT)
    const before = new Map(disk)
    const r = await user("move_file", { paths: ["parts/lid.turnery.json"], to: "lib" })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/9\.9\.9/)
    expect(disk).toEqual(before)
  })

  it("says what it moved: a folder picked with a file inside it is one move", async () => {
    const { engine, user } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const r = await user("move_file", { paths: ["/work/parts", "/work/parts/lid.turnery.json"], to: "lib" })
    expect(r.ok, r.text).toBe(true)
    expect(r.moves).toEqual([{ from: "/work/parts", to: "/work/lib/parts" }])
    const back = await user("move_file", { paths: r.moves!.map((m) => m.to), to: "/work" })
    expect(back.ok, back.text).toBe(true)
  })

  it("makes the target folder before closing anything: if it can't be made, an open file stays open with its history", async () => {
    const { engine, user, files, disk } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    await engine.run("open_part", { path: "box.turnery-asm.json" }, AGENT)
    await engine.run("set_params", { set: { gap: 1 } }, AGENT)
    const before = new Map(disk)
    files.mkdir = async () => {
      throw new Error("没有权限")
    }
    const r = await user("move_file", { paths: ["box.turnery-asm.json"], to: "boxes" })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/没有权限/)
    expect(engine.snapshot().active).toBe("/work/box.turnery-asm.json")
    expect(engine.docState()?.canUndo).toBe(true)
    expect(new Map([...disk].filter(([k]) => k !== "/work/box.turnery-asm.json"))).toEqual(new Map([...before].filter(([k]) => k !== "/work/box.turnery-asm.json")))
  })

  it("takes away the folders it made for a move that failed, and only those", async () => {
    const { engine, user, files, disk } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    await files.write("/work/archive/keep.txt", "x")
    const move = files.rename!
    files.rename = async (a, b) => {
      if (a.endsWith("block.notes.json")) throw new Error("磁盘满了")
      await move(a, b)
    }
    expect((await user("move_file", { paths: ["parts/block.turnery.json"], to: "archive/old/deep" })).ok).toBe(false)
    expect([...disk.keys()].filter((k) => k.startsWith("/work/archive")).sort()).toEqual(["/work/archive/keep.txt"])
  })

  it("won't make a folder, or move into one, under a plain file", async () => {
    const { engine, user, disk } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const before = new Map(disk)
    expect((await user("make_folder", { path: "box.params.json/x" })).text).toMatch(/是个文件/)
    expect((await user("move_file", { paths: ["parts/lid.turnery.json"], to: "box.params.json/x" })).text).toMatch(/是个文件/)
    expect(disk).toEqual(before)
  })

  it("brings an earlier colour change one undo away along with the part it wrote to", async () => {
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const put = (p: string, v: unknown) => mem.files.write(p, json(v))
    await put("/work/box.params.json", { params: { w: 20 } })
    await put("/work/parts/p.turnery.json", { uses: "../box.params.json", params: {}, features: box(10, 10, 10) })
    await put("/work/a.turnery-asm.json", { params: {}, features: [{ id: "a", op: "component", file: "parts/p.turnery.json" }] })
    await engine.run("open_project", { path: "/work" }, AGENT)
    const asm = "/work/a.turnery-asm.json"
    const user = (name: string, input: unknown) => engine.run(name, input, { actor: "user", part: asm })
    await engine.run("open_part", { path: "a.turnery-asm.json" }, AGENT)
    const colour = await user("set_appearance", { parts: ["p"], color: "orange" })
    expect(colour.ok, colour.text).toBe(true)
    expect(JSON.parse(mem.disk.get("/work/parts/p.turnery.json") as string).appearance).toEqual({ color: "orange" })
    // The part moves one folder down: the reference to its parameters is written again, and so is the text the undo expects.
    const r = await user("move_file", { paths: ["parts/p.turnery.json"], to: "parts/deep" })
    expect(r.ok, r.text).toBe(true)
    expect(JSON.parse(mem.disk.get("/work/parts/deep/p.turnery.json") as string).uses).toBe("../../box.params.json")
    const undone = await user("undo", {})
    expect(undone.ok, undone.text).toBe(true)
    expect(undone.text).not.toMatch(/又被改过/)
    const part = JSON.parse(mem.disk.get("/work/parts/deep/p.turnery.json") as string)
    expect(part.appearance).toBeUndefined()
    expect(part.uses).toBe("../../box.params.json")
    // A real outside change is still noticed.
    await user("redo", {})
    await mem.touch("/work/parts/deep/p.turnery.json", json({ ...JSON.parse(mem.disk.get("/work/parts/deep/p.turnery.json") as string), params: { x: 1 } }))
    const kept = await user("undo", {})
    expect(kept.text).toMatch(/又被改过/)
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

  it("keeps new folders through rescans, renames and moves until the project closes", async () => {
    const { engine, user, files } = await workspace()
    await engine.run("open_project", { path: "/work" }, AGENT)
    const folders = () => engine.snapshot().project?.folders
    expect(folders()).not.toContain("models")
    expect((await user("make_folder", { path: "new/deep" })).ok).toBe(true)
    expect((await user("rename_file", { path: "/work/new", name: "renamed" })).ok).toBe(true)
    expect(folders()).toContain("renamed/deep")
    expect((await user("move_file", { paths: ["/work/renamed"], to: "parts" })).ok).toBe(true)
    await user("scan_project", {})
    expect(folders()).toContain("parts/renamed/deep")
    expect((await user("close_project", {})).ok).toBe(true)
    await engine.run("open_project", { path: "/work" }, AGENT)
    expect(folders()).not.toContain("parts/renamed/deep")
    expect(await files.list?.("/work/parts/renamed/deep")).not.toBeNull()
    expect((await user("move_file", { paths: ["parts/lid.turnery.json"], to: "parts/renamed/deep" })).ok).toBe(true)
    expect(folders()).toContain("parts/renamed/deep")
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

describe("the browser's files", () => {
  it("won't make a folder, or move a file, under a plain file; an empty folder can be taken away again", async () => {
    const f = await BrowserFiles.open(memoryStore())
    await f.write("/web/p/a.txt", "x")
    await f.write("/web/p/b.txt", "y")
    await expect(f.mkdir("/web/p/a.txt/sub")).rejects.toThrow(/是个文件|is a file/)
    await expect(f.mkdir("/web/p/a.txt")).rejects.toThrow()
    await expect(f.rename("/web/p/b.txt", "/web/p/a.txt/b.txt")).rejects.toThrow(/是个文件|is a file/)
    expect(await f.read("/web/p/b.txt")).toBe("y")
    await f.mkdir("/web/p/empty")
    expect(await f.list("/web/p/empty")).toEqual([{ name: ".folder", dir: false }])
    await f.rmdir("/web/p/empty")
    expect(f.exists("/web/p/empty")).toBe(false)
    await f.write("/web/p/full/x.txt", "z")
    await expect(f.rmdir("/web/p/full")).rejects.toThrow()
    expect(await f.read("/web/p/full/x.txt")).toBe("z")
  })
})
