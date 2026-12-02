// Projects (docs/specs/2026-11-08-turnery-rename-surfaces.md §4): a folder is a
// project; which folder, what a scan finds, open_project's skeleton, adding
// parts to an assembly from the window, and list_parts. Also the walkthrough
// order of the ⓘ hints and the move of the learning-progress key.
import { beforeAll, describe, expect, it, vi } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import { canBeRoot, defaultExportPath, exportDirFor, partFileName, relativePath, rootFor, scanProject, type ScanCache } from "@/desktop/core/project"
import type { CallContext } from "@/desktop/core/protocol"
import type { Check, Tree } from "@/studio/dsl"
import { initNodeKernel } from "@/studio/kernel/node"
import { withPinned } from "@/studio/pinned"
import { MOVE_PREFIX, mergeProgress, readEnvelope, takeMoved } from "@/lib/moved"
import { memFiles } from "./mem-files"

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/home/jim/work" }
const USER: CallContext = { actor: "user" }
const HOME = "/home/jim"
const tree = (features = 0) => JSON.stringify({ params: {}, features: Array.from({ length: features }, (_, i) => ({ id: `s${i}`, op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 10 }] })) })

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

describe("which folder is the project", () => {
  it("keeps the current project for a file inside it; an assembly's folder; the nearest folder up with an assembly; else the file's folder", async () => {
    const { files, disk } = memFiles()
    disk.set("/home/jim/pen/pen.turnery-asm.json", tree())
    disk.set("/home/jim/pen/parts/barrel.turnery.json", tree(2))
    disk.set("/home/jim/loose/thing.turnery.json", tree(1))
    expect(await rootFor(files, "/home/jim/pen/parts/barrel.turnery.json", null, HOME)).toBe("/home/jim/pen")
    expect(await rootFor(files, "/home/jim/pen/parts/barrel.turnery.json", "/home/jim", HOME)).toBe("/home/jim/pen")
    expect(await rootFor(files, "/home/jim/pen/pen.turnery-asm.json", null, HOME)).toBe("/home/jim/pen")
    expect(await rootFor(files, "/home/jim/loose/thing.turnery.json", "/home/jim/pen", HOME)).toBe("/home/jim/loose")
    expect(await rootFor(files, "/home/jim/pen/parts/barrel.turnery.json", "/home/jim/pen", HOME)).toBe("/home/jim/pen")
    // A file right in the home folder belongs to no project.
    disk.set("/home/jim/top.turnery.json", tree())
    expect(await rootFor(files, "/home/jim/top.turnery.json", null, HOME)).toBeNull()
  })

  it("never takes the home folder, anything above it, or the file system root", () => {
    expect(canBeRoot("/home/jim", HOME)).toBe(false)
    expect(canBeRoot("/home", HOME)).toBe(false)
    expect(canBeRoot("/", HOME)).toBe(false)
    expect(canBeRoot("/home/jim/pen", HOME)).toBe(true)
    expect(canBeRoot("/tmp/pen", HOME)).toBe(true)
  })

  it("writes relative paths, export paths, and part file names", () => {
    expect(relativePath("/a/pen", "/a/pen/parts/x.turnery.json")).toBe("parts/x.turnery.json")
    expect(relativePath("/a/pen/parts", "/a/pen/pen.params.json")).toBe("../pen.params.json")
    expect(exportDirFor("/a/pen/pen.turnery-asm.json", "/a/pen")).toBe("/a/pen/exports")
    expect(exportDirFor("/a/pen/parts/lid.turnery.json", "/a/pen")).toBe("/a/pen/exports")
    expect(exportDirFor("/tmp/loose.turnery.json", "/a/pen")).toBe("/tmp/exports")
    expect(exportDirFor("/tmp/loose.turnery.json", null)).toBe("/tmp/exports")
    expect(defaultExportPath("/a/pen/parts/lid.turnery.json", "lid", "3mf", "/a/pen")).toBe("/a/pen/exports/lid.3mf")
    expect(defaultExportPath("/a/pen/pen.turnery-asm.json", "pen", "bom", "/a/pen")).toBe("/a/pen/exports/pen-bom.md")
    expect(partFileName(" 笔杆 ")).toBe("笔杆.turnery.json")
    expect(partFileName("a/b:c")).toBe("a-b-c.turnery.json")
    expect(partFileName("  ")).toBeNull()
  })
})

describe("scanning a project", () => {
  it("lists assemblies and parts breadth first, skips hidden folders, node_modules and exports, counts features, caches by mtime", async () => {
    const { files, disk, touch } = memFiles()
    disk.set("/p/p.turnery-asm.json", tree(2))
    disk.set("/p/parts/a.turnery.json", tree(3))
    disk.set("/p/parts/deep/b.turnery.json", tree(1))
    disk.set("/p/.git/x.turnery.json", tree())
    disk.set("/p/node_modules/y.turnery.json", tree())
    disk.set("/p/exports/a.turnery.json", tree())
    disk.set("/p/exports/p.3mf", "3mf")
    disk.set("/p/p.params.json", "{}")
    disk.set("/p/notes.txt", "")
    disk.set("/p/parts/broken.turnery.json", "{")
    const cache: ScanCache = new Map()
    const scan = await scanProject(files, "/p", cache)
    expect(scan.entries.map((e) => [e.name, e.kind, e.folder, e.features])).toEqual([
      ["p", "assembly", "", 2],
      ["a", "part", "parts", 3],
      ["broken", "part", "parts", null],
      ["b", "part", "parts/deep", 1],
    ])
    await touch("/p/parts/a.turnery.json", tree(5))
    const again = await scanProject(files, "/p", cache)
    expect(again.entries.find((e) => e.name === "a")?.features).toBe(5)
  })
})

describe("projects in the engine", () => {
  it("open_project create writes an assembly using a parameter file, opens it, and lists the project", async () => {
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    const r = await engine.run("open_project", { path: "pen", create: true }, AGENT)
    expect(r.ok, r.text).toBe(true)
    expect(JSON.parse(mem.disk.get("/home/jim/work/pen/pen.turnery-asm.json") as string)).toEqual({ uses: "pen.params.json", params: {}, features: [] })
    expect(JSON.parse(mem.disk.get("/home/jim/work/pen/pen.params.json") as string)).toEqual({ params: {} })
    const snap = engine.snapshot()
    expect(snap.active).toBe("/home/jim/work/pen/pen.turnery-asm.json")
    expect(snap.project?.name).toBe("pen")
    expect(snap.project?.files.map((f) => [f.name, f.kind, f.open])).toEqual([["pen", "assembly", true]])
    // Creating again doesn't overwrite.
    mem.disk.set("/home/jim/work/pen/pen.params.json", JSON.stringify({ params: { L: 140 } }))
    expect((await engine.run("open_project", { path: "pen", create: true }, AGENT)).ok).toBe(true)
    expect(JSON.parse(mem.disk.get("/home/jim/work/pen/pen.params.json") as string).params.L).toBe(140)
  })

  it("a change reported after dispose rebuilds nothing (else the CLI can't exit)", async () => {
    const mem = memFiles()
    // A watcher's call can already be on its way when the engine is disposed: keep them to call late.
    const late: (() => void)[] = []
    const files = { ...mem.files, watch: (p: string, cb: () => void) => (late.push(cb), mem.files.watch(p, cb)) }
    const kernel = new DirectKernel()
    const engine = new Engine({ kernel, files, home: HOME })
    expect((await engine.run("open_project", { path: "lamp", create: true }, AGENT)).ok).toBe(true)
    const rebuild = vi.spyOn(kernel, "rebuild")
    const change = async (L: number) => {
      mem.disk.set("/home/jim/work/lamp/lamp.params.json", JSON.stringify({ params: { L } }))
      for (const cb of late) cb()
      await engine.run("list_parts", {}, AGENT) // after the queued work
    }
    await change(1)
    expect(rebuild).toHaveBeenCalled()
    rebuild.mockClear()
    engine.dispose()
    await change(2)
    expect(rebuild).not.toHaveBeenCalled()
  })

  it("create keeps a parameter file that is already there", async () => {
    const mem = memFiles()
    mem.disk.set("/home/jim/work/p/p.params.json", JSON.stringify({ params: { L: 140 } }))
    mem.disk.set("/home/jim/work/p/parts/a.turnery.json", tree(1))
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    const r = await engine.run("open_project", { path: "p", create: true }, AGENT)
    expect(r.text).toMatch(/用已有的参数文件 p\.params\.json/)
    expect(JSON.parse(mem.disk.get("/home/jim/work/p/p.params.json") as string).params.L).toBe(140)
    expect(mem.disk.has("/home/jim/work/p/p.turnery-asm.json")).toBe(true)
  })

  it("the same part added twice gets a second name, not a failed component", async () => {
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    await engine.run("open_project", { path: "/home/jim/work/kit", create: true }, USER)
    mem.disk.set("/home/jim/work/kit/parts/bolt.turnery.json", JSON.stringify({ params: {}, features: [{ id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 6 }] }, { id: "e", op: "extrude", sketch: "s", distance: 20 }] }))
    expect((await engine.run("add_part", { file: "/home/jim/work/kit/parts/bolt.turnery.json" }, USER)).ok).toBe(true)
    const second = await engine.run("add_part", { file: "/home/jim/work/kit/parts/bolt.turnery.json" }, USER)
    expect(second.ok, second.text).toBe(true)
    const asm = JSON.parse(mem.disk.get("/home/jim/work/kit/kit.turnery-asm.json") as string)
    expect(asm.features.map((f: { name: string }) => f.name)).toEqual(["bolt", "bolt-2"])
  })

  it("refuses the home folder and a missing folder without create", async () => {
    const engine = new Engine({ kernel: new DirectKernel(), files: memFiles().files, home: HOME })
    expect((await engine.run("open_project", { path: HOME }, AGENT)).text).toMatch(/不能做项目/)
    expect((await engine.run("open_project", { path: "nope" }, AGENT)).text).toMatch(/没有这个文件夹/)
  })

  it("the window adds a new part to the assembly: parts/<name>, sharing the parameters, edited in place", async () => {
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    await engine.run("open_project", { path: "/home/jim/work/pen", create: true }, USER)
    const r = await engine.run("add_part", { name: "笔杆" }, USER)
    expect(r.ok, r.text).toBe(true)
    const part = JSON.parse(mem.disk.get("/home/jim/work/pen/parts/笔杆.turnery.json") as string)
    expect(part.uses).toBe("../pen.params.json")
    const asm = JSON.parse(mem.disk.get("/home/jim/work/pen/pen.turnery-asm.json") as string)
    expect(asm.features.map((f: { op: string; file: string; name: string }) => [f.op, f.file, f.name])).toEqual([["component", "parts/笔杆.turnery.json", "笔杆"]])
    const doc = engine.docState()
    expect(doc?.path).toBe("/home/jim/work/pen/parts/笔杆.turnery.json")
    expect(doc?.context?.assembly).toBe("/home/jim/work/pen/pen.turnery-asm.json")
    expect(engine.snapshot().project?.files.map((f) => f.name)).toEqual(["pen", "笔杆"])
    // The same name again is refused; an existing file goes in by its path.
    await engine.run("open_part", { path: "/home/jim/work/pen/pen.turnery-asm.json" }, USER)
    expect((await engine.run("add_part", { name: "笔杆" }, USER)).text).toMatch(/已经有这个零件/)
    mem.disk.set("/home/jim/work/vendor/cap.turnery.json", tree())
    expect((await engine.run("add_part", { file: "/home/jim/work/vendor/cap.turnery.json" }, USER)).ok).toBe(true)
    const after = JSON.parse(mem.disk.get("/home/jim/work/pen/pen.turnery-asm.json") as string)
    expect(after.features.at(-1)).toMatchObject({ op: "component", file: "../vendor/cap.turnery.json", name: "cap" })
  })

  it("add_part is the window's: the agent builds parts with open_part and component", async () => {
    const engine = new Engine({ kernel: new DirectKernel(), files: memFiles().files, home: HOME })
    await engine.run("open_project", { path: "pen", create: true }, AGENT)
    expect((await engine.run("add_part", { name: "x" }, AGENT)).text).toMatch(/没有这个命令/)
  })

  it("another project closes what was open from the last one, and opens the assembly named after its folder", async () => {
    const mem = memFiles()
    mem.disk.set("/home/jim/work/a/a.turnery-asm.json", tree(1))
    mem.disk.set("/home/jim/work/b/b.turnery-asm.json", tree(1))
    mem.disk.set("/home/jim/work/b/exploded.turnery-asm.json", tree(1))
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    await engine.run("open_project", { path: "/home/jim/work/a" }, USER)
    expect(engine.snapshot().active).toBe("/home/jim/work/a/a.turnery-asm.json")
    await engine.run("open_project", { path: "/home/jim/work/b" }, USER)
    const snap = engine.snapshot()
    expect(snap.project?.root).toBe("/home/jim/work/b")
    expect(snap.active).toBe("/home/jim/work/b/b.turnery-asm.json")
    expect(snap.parts.map((p) => p.path)).toEqual(["/home/jim/work/b/b.turnery-asm.json"])
    expect(engine.owns("/home/jim/work/b/exploded.turnery-asm.json")).toBe(true)
    expect(engine.owns("/home/jim/work/a/a.turnery-asm.json")).toBe(false)
  })

  it("several top-level assemblies, none named after the folder: nothing stays open from before", async () => {
    const mem = memFiles()
    mem.disk.set("/home/jim/work/a/a.turnery-asm.json", tree(1))
    mem.disk.set("/home/jim/work/c/one.turnery-asm.json", tree(1))
    mem.disk.set("/home/jim/work/c/two.turnery-asm.json", tree(1))
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    await engine.run("open_project", { path: "/home/jim/work/a" }, USER)
    await engine.run("open_project", { path: "/home/jim/work/c" }, USER)
    expect(engine.snapshot().active).toBeNull()
    expect(engine.snapshot().parts).toEqual([])
    expect(engine.docState()).toBeNull()
  })

  it("close_project is the window's way home: no project, nothing open", async () => {
    const engine = new Engine({ kernel: new DirectKernel(), files: memFiles().files, home: HOME })
    await engine.run("open_project", { path: "pen", create: true }, USER)
    expect(engine.empty).toBe(false)
    expect((await engine.run("close_project", {}, AGENT)).text).toMatch(/没有这个命令/)
    expect((await engine.run("close_project", {}, USER)).ok).toBe(true)
    expect(engine.snapshot()).toMatchObject({ project: null, active: null, parts: [] })
    expect(engine.empty).toBe(true)
  })

  it("list_parts lists the whole project, open or not; without a project, the open parts", async () => {
    const mem = memFiles()
    mem.disk.set("/home/jim/work/pen/pen.turnery-asm.json", tree(1))
    mem.disk.set("/home/jim/work/pen/parts/barrel.turnery.json", tree(2))
    mem.disk.set("/home/jim/work/pen/parts/cap.turnery.json", tree(4))
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    await engine.run("open_part", { path: "pen/parts/barrel.turnery.json" }, AGENT)
    const text = (await engine.run("list_parts", {}, AGENT)).text
    expect(text).toContain("项目 pen")
    expect(text).toContain("▸ parts/barrel.turnery.json（零件）：2 个特征，打开着")
    expect(text).toContain("- parts/cap.turnery.json（零件）：4 个特征")
    expect(text).toContain("- pen.turnery-asm.json（装配）：1 个零件")

    const bare = new Engine({ kernel: new DirectKernel(), files: { ...memFiles().files, list: undefined }, home: HOME })
    await bare.run("open_part", { path: "/x/a.turnery.json", create: true }, AGENT)
    expect((await bare.run("list_parts", {}, AGENT)).text).toMatch(/打开的零件/)
    expect(bare.snapshot().project).toBeNull()
  })
})

describe("a practice's checks stay pinned", () => {
  const pinned = [{ id: "p-size", kind: "size", said: "60×40×20", expect: [60, 40, 20] }] as unknown as Check[]
  it("adds them back when deleted, restores them when edited, keeps the others, and returns the same tree when nothing changed", () => {
    const t: Tree = { params: {}, features: [] }
    const a = withPinned(t, pinned)
    expect(a.checks).toEqual(pinned)
    expect(withPinned(a, pinned)).toBe(a)
    const edited = { ...a, checks: [{ ...pinned[0], expect: [1, 2, 3] }, { id: "own", kind: "solids", said: "一个实体", expect: 1 }] } as unknown as Tree
    const fixed = withPinned(edited, pinned)
    expect(fixed.checks?.map((c) => c.id)).toEqual(["p-size", "own"])
    expect(fixed.checks?.[0]).toEqual(pinned[0])
    expect(withPinned(t, null)).toBe(t)
  })
})

describe("learning progress after the rename", () => {
  it("moves featuretree:progress to arbor:progress once", async () => {
    const store = new Map<string, string>([["featuretree:progress", JSON.stringify({ done: ["1.1.1"] })]])
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
    vi.resetModules()
    const { markDone } = await import("@/lib/progress")
    markDone("1.1.2")
    expect(store.has("featuretree:progress")).toBe(false)
    expect(JSON.parse(store.get("arbor:progress")!).done).toEqual(["1.1.1", "1.1.2"])
    vi.unstubAllGlobals()
  })
})

describe("moving from the old host", () => {
  const store = (init: Record<string, string> = {}) => {
    const m = new Map(Object.entries(init))
    return { m, s: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) } }
  }
  const hand = (d: Record<string, string>, h?: string) => MOVE_PREFIX + encodeURIComponent(JSON.stringify({ d, h }))

  it("merges progress (attempts once each, oldest first), share links by id, and takes the rest only where this host has nothing", () => {
    const { m, s } = store({
      "arbor:progress": JSON.stringify({ done: ["1.1.2"], quiz: { a: [{ score: 3, total: 3, at: 1 }] } }),
      "ft-studio-mode": "build",
      "ft-studio-shares-v1": JSON.stringify({ x: "new-x" }),
    })
    const old = {
      "featuretree:progress": JSON.stringify({ done: ["1.1.1", "1.1.2"], last: "1.1.1", quiz: { a: [{ score: 1, total: 3, at: 2 }], b: [{ score: 3, total: 3, at: 5 }] } }),
      "ft-studio-mode": "teach",
      "ft-studio-v1": '{"tree":{"params":{},"features":[]},"history":[]}',
      "ft-studio-shares-v1": JSON.stringify({ x: "old-x", y: "old-y" }),
      "evil-key": "x",
    }
    const e = readEnvelope(hand(old, "#tnp"))!
    expect(e.h).toBe("#tnp")
    expect(Object.keys(e.d), "only the keys a hand-over may carry").not.toContain("evil-key")
    takeMoved(e, s)
    takeMoved(e, s) // sent again on the next visit: nothing doubles
    const p = JSON.parse(m.get("arbor:progress")!)
    expect(p.done.sort()).toEqual(["1.1.1", "1.1.2"])
    expect(p.quiz.a.map((x: { at: number }) => x.at), "oldest first: the review list reads the last as the latest").toEqual([1, 2])
    expect(p.quiz.b).toHaveLength(1)
    expect(m.get("ft-studio-mode"), "this host's own setting wins").toBe("build")
    expect(JSON.parse(m.get("ft-studio-shares-v1")!)).toEqual({ x: "new-x", y: "old-y" })
    expect(m.get("ft-studio-v1")).toContain('"features":[]')
  })

  it("ignores other fragments and survives a broken hand-over", () => {
    const { m, s } = store()
    expect(readEnvelope("#term-datum")).toBeNull()
    const broken = readEnvelope(MOVE_PREFIX + "%7Bbroken")!
    takeMoved(broken, s)
    expect(m.size).toBe(0)
    expect(readEnvelope(hand({}, MOVE_PREFIX + "loop"))!.h, "never restores a hand-over as the visitor's fragment").toBeUndefined()
    expect(mergeProgress(null, null)).toBeNull()
  })
})
