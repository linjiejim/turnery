// The component library, the cases a review found: what an update may overwrite and where it may write, the
// copy's references and entry file, a component that is not all there, a copy that can be used again,
// what the person confirmed against what is there, and clearing the category or tags of the library's copy.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine, type Files } from "@/desktop/core/engine"
import type { LibraryChanges, LibraryFile, LibraryPort } from "@/desktop/core/library"
import type { CallContext } from "@/desktop/core/protocol"
import { initNodeKernel } from "@/studio/kernel/node"
import { libraryService } from "../../../../desktop/src/engine/library"
import { fakeHistory, fakeTimers } from "./history-fixtures"
import { fakeLibrary } from "./library-fixtures"
import { memFiles } from "./mem-files"

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/proj" }
const USER: CallContext = { actor: "user" }
const ASM = "/proj/main.turnery-asm.json"

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
const box = (w: string | number) => [
  { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w, h: 10 }] },
  { id: "box", op: "extrude", sketch: "sk", distance: 5 },
]
const bytes = (t: string): LibraryFile["data"] => new TextEncoder().encode(t)
const text = (v: string | Uint8Array | undefined) => (typeof v === "string" ? v : v ? new TextDecoder().decode(v) : "")
const COPY = "/proj/lib/N20 电机"
const MAIN = "lib/N20 电机/N20 电机.turnery.json"

/** `unreadable`: paths whose bytes can't be read (a link to a folder, read as a file). */
type Options = { history?: boolean; library?: LibraryPort; canonical?: (p: string, real: (p: string) => string) => string; unreadable?: (p: string) => boolean }

/** A project with an assembly and one component of the library (`N20 电机`, a box) put in it, and the engine's way to look at an update. */
async function setup(opts: Options = {}) {
  const mem = memFiles()
  const lib = fakeLibrary()
  const history = fakeHistory(mem.disk)
  const clock = fakeTimers()
  const files: Files = {
    ...mem.files,
    canonical: (p) => (opts.canonical ? opts.canonical(p, mem.files.canonical ?? ((x) => x)) : (mem.files.canonical?.(p) ?? p)),
    readBytes: async (p) => {
      if (opts.unreadable?.(p)) throw new Error(`EISDIR: illegal operation on a directory, read ${p}`)
      return mem.files.readBytes!(p)
    },
  }
  const engine = new Engine({ kernel: new DirectKernel(), files, library: opts.library ?? lib.port, history: opts.history === false ? undefined : history.port, timers: clock.timers })
  const put = (p: string, v: unknown) => mem.files.write(p, typeof v === "string" ? v : json(v))
  await put("/proj/main.turnery-asm.json", { params: {}, features: [] })
  await put("/proj/parts/motor.turnery.json", { params: { W: 20 }, features: box("W"), info: { title: "N20 电机", category: "电机", tags: ["微型"] } })
  const agent = (name: string, input: unknown = {}) => engine.run(name, input, AGENT)
  const user = (name: string, input: unknown = {}) => engine.run(name, input, { ...USER, part: ASM })
  const read = (p: string) => JSON.parse(text(mem.disk.get(p)))
  const look = async (file = MAIN) => JSON.parse((await user("library_update", { file })).text) as LibraryChanges
  const apply = async (file = MAIN, token?: string) => user("library_update", { file, apply: true, token: token ?? (await look(file)).token })
  /** A new version of the component in the (fake) library: its files, as written by the person who keeps the library. */
  const publish = (files: Record<string, string>, main = "N20 电机.turnery.json") => {
    const c = lib.parts.get("N20 电机")!
    c.main = main
    c.files = Object.entries(files).map(([p, d]) => ({ path: p, data: bytes(d) }))
  }
  return { ...mem, ...lib, ...clock, history, engine, put, agent, user, read, look, apply, publish }
}

/** The component in the library, saved from the project's motor, and put in the assembly. */
async function inserted(opts: Options = {}, extra: Record<string, string> = {}) {
  const t = await setup(opts)
  expect((await t.agent("library_save", { path: "parts/motor.turnery.json" })).ok).toBe(true)
  const c = t.parts.get("N20 电机")!
  for (const [p, d] of Object.entries(extra)) c.files.push({ path: p, data: bytes(d) })
  await t.agent("open_part", { path: ASM })
  const r = await t.agent("library_insert", { id: "local:N20 电机" })
  expect(r.ok, r.text).toBe(true)
  await t.engine.turnEnded()
  return t
}

const motor = (w: number) => json({ params: { W: w }, features: box("W"), info: { title: "N20 电机" } })

describe("an update only overwrites what the history holds", () => {
  it("refuses, writing nothing, when a file it would overwrite was never saved in the history", async () => {
    const t = await inserted({}, { "ext/board.step": "STEP-V1" })
    expect(t.history.versions.length).toBeGreaterThan(0)
    // Grown past the history's size limit in the project: it is no longer saved, and what it holds exists nowhere else.
    t.history.state.untracked.add(`${COPY}/ext/board.step`)
    await t.put(`${COPY}/ext/board.step`, "STEP-BIG-LOCAL")
    t.publish({ "N20 电机.turnery.json": motor(33), "ext/board.step": "STEP-V2" })
    const r = await t.apply()
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/ext\/board\.step/)
    expect(r.text).toMatch(/不在版本历史里/)
    expect(text(t.disk.get(`${COPY}/ext/board.step`))).toBe("STEP-BIG-LOCAL")
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(20)
    // Once the file is in the history (or the same as the library's) the update goes through.
    t.history.state.untracked.delete(`${COPY}/ext/board.step`)
    const done = await t.apply()
    expect(done.ok, done.text).toBe(true)
    expect(text(t.disk.get(`${COPY}/ext/board.step`))).toBe("STEP-V2")
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(33)
  })

  it("goes through on an untouched copy, whose files are only the library's old version, even one the history doesn't keep", async () => {
    const t = await inserted({}, { "ext/board.step": "STEP-V1" })
    // Too big for the history from the start: it holds nothing of the person's, and must not block every update.
    t.history.state.untracked.add(`${COPY}/ext/board.step`)
    t.publish({ "N20 电机.turnery.json": motor(33), "ext/board.step": "STEP-V2" })
    const done = await t.apply()
    expect(done.ok, done.text).toBe(true)
    expect(text(t.disk.get(`${COPY}/ext/board.step`))).toBe("STEP-V2")
  })

  it("updates as before where there is no version history", async () => {
    const t = await inserted({ history: false }, { "ext/board.step": "STEP-V1" })
    await t.put(`${COPY}/ext/board.step`, "STEP-LOCAL")
    t.publish({ "N20 电机.turnery.json": motor(33), "ext/board.step": "STEP-V2" })
    expect((await t.apply()).ok).toBe(true)
    expect(text(t.disk.get(`${COPY}/ext/board.step`))).toBe("STEP-V2")
  })
})

describe("what the library's copy refers to", () => {
  it("is written relative to each file, also when the model named its files by absolute path, so it builds in another project", async () => {
    const t = await setup()
    await t.put("/proj/p.params.json", { params: { W: 24 } })
    await t.put("/proj/parts/a.turnery.json", { uses: "/proj/p.params.json", params: {}, features: box("W") })
    await t.put("/proj/asm.turnery-asm.json", { params: {}, features: [{ id: "a", op: "component", file: "/proj/parts/a.turnery.json" }, { id: "b", op: "component", file: "/proj/parts/motor.turnery.json", at: [30, 0, 0] }] })
    expect((await t.agent("library_save", { path: "asm.turnery-asm.json", title: "整机" })).ok).toBe(true)
    const saved = t.parts.get("整机")!
    for (const f of saved.files.filter((x) => x.path.endsWith(".json"))) {
      const refs = (JSON.parse(text(f.data)).features as { file?: string }[]).flatMap((x) => (x.file ? [x.file] : []))
      expect(refs.filter((r) => r.startsWith("/")), f.path).toEqual([])
    }
    // Put into a project that has none of those paths: every file it names is there beside it, and it builds.
    await t.put("/other/main.turnery-asm.json", { params: {}, features: [] })
    await t.engine.run("open_part", { path: "/other/main.turnery-asm.json" }, AGENT)
    const r = await t.engine.run("library_insert", { id: "local:整机" }, { actor: "agent", part: "/other/main.turnery-asm.json" })
    expect(r.ok, r.text).toBe(true)
    const folder = "/other/lib/整机"
    const asm = JSON.parse(text(t.disk.get(`${folder}/整机.turnery-asm.json`)))
    for (const f of asm.features as { file: string }[]) expect(t.disk.has(`${folder}/${f.file}`), f.file).toBe(true)
    const report = t.engine.docState("/other/main.turnery-asm.json")?.report
    expect(report?.features.every((x) => x.state === "ok")).toBe(true)
    expect(report?.body?.size[0]).toBeGreaterThan(24)
  })
})

describe("a library entry file that was renamed", () => {
  it("is refused, in the look and in the apply, and nothing is written", async () => {
    const t = await inserted()
    t.publish({ "新名.turnery.json": motor(33) }, "新名.turnery.json")
    const look = await t.look()
    expect(look.blocked).toMatch(/入口文件改了名.*N20 电机\.turnery\.json → 新名\.turnery\.json.*先从装配里删掉它.*重新放进来/)
    const before = [...t.disk.keys()].sort()
    const r = await t.apply()
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/改了名/)
    expect([...t.disk.keys()].sort()).toEqual(before)
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(20)
  })
})

describe("a part of the person's own in the copy's folder", () => {
  it("is not taken for a renamed library entry: the update goes through and leaves it as it is", async () => {
    const t = await inserted()
    await t.put(`${COPY}/my-bracket.turnery.json`, { params: {}, features: box(8) })
    const add = await t.agent("component", { id: "own", name: "支架", file: "lib/N20 电机/my-bracket.turnery.json", at: [40, 0, 0] })
    expect(add.ok, add.text).toBe(true)
    t.publish({ "N20 电机.turnery.json": motor(33) })
    const look = await t.look()
    expect(look.blocked).toBeUndefined()
    const done = await t.apply()
    expect(done.ok, done.text).toBe(true)
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(33)
    expect(t.read(`${COPY}/my-bracket.turnery.json`).features).toEqual(box(8))
  })
})

describe("what insert and update write stays inside the project", () => {
  const linked = { on: false }
  const link = (p: string, real: (p: string) => string) => (linked.on && p.startsWith("/proj/lib") ? `/shared${p.slice("/proj/lib".length)}` : real(p))
  afterEach(() => {
    linked.on = false
  })

  it("refuses an insert whose lib/ is a link to somewhere else", async () => {
    linked.on = true
    const t = await setup({ canonical: link })
    await t.agent("library_save", { path: "parts/motor.turnery.json" })
    await t.agent("open_part", { path: ASM })
    const r = await t.agent("library_insert", { id: "local:N20 电机" })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/项目外面/)
    expect([...t.disk.keys()].filter((k) => k.startsWith("/proj/lib/") || k.startsWith("/shared"))).toEqual([])
    expect(t.read(ASM).features).toEqual([])
  })

  it("refuses an update whose folder in the copy is a link to somewhere else, writing none of the files", async () => {
    const t = await inserted({ canonical: link })
    t.publish({ "N20 电机.turnery.json": motor(33), "ext/more.json": "{}" })
    linked.on = true
    const look = await t.look()
    expect(look.blocked).toMatch(/项目外面/)
    const r = await t.apply()
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/项目外面/)
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(20)
    expect(t.disk.has(`${COPY}/ext/more.json`)).toBe(false)
  })
})

describe("a component that is not all there", () => {
  let dir = ""
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true })
  })
  async function onDisk() {
    dir = await mkdtemp(path.join(tmpdir(), "turnery-library-review-"))
    const put = async (rel: string, v: string) => {
      await mkdir(path.dirname(path.join(dir, rel)), { recursive: true })
      await writeFile(path.join(dir, rel), v)
    }
    const library = libraryService({ home: path.join(dir, "home") })
    const t = await setup({ library })
    await t.agent("open_part", { path: ASM })
    return { t, put }
  }

  it("is not copied when a single-file component names a shared parameter file", async () => {
    const { t, put } = await onDisk()
    await put("home/library/motor.turnery.json", json({ uses: "dims.params.json", params: {}, features: box("W") }))
    const r = await t.agent("library_insert", { id: "local:motor.turnery.json" })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/元件「motor」缺少 dims\.params\.json，没有放进来/)
    expect(r.text).toMatch(/存到元件库/)
    expect([...t.disk.keys()].some((k) => k.startsWith("/proj/lib/"))).toBe(false)
    expect(t.read(ASM).features).toEqual([])
  })

  it("is not copied when a file it names is nested deeper than the library reads", async () => {
    const { t, put } = await onDisk()
    const deep = "a/b/c/d/e/f/g/inner.turnery.json"
    await put("home/library/deep/deep.turnery-asm.json", json({ params: {}, features: [{ id: "x", op: "component", file: deep }] }))
    await put(`home/library/deep/${deep}`, json({ params: {}, features: box(5) }))
    const r = await t.agent("library_insert", { id: "local:deep" })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/缺少|太深/)
    expect([...t.disk.keys()].some((k) => k.startsWith("/proj/lib/"))).toBe(false)
  })

  it("is copied when a name differs from its file's only in case, as the library's disk reads it", async () => {
    const { t, put } = await onDisk()
    await put("home/library/pair/pair.turnery-asm.json", json({ params: {}, features: [{ id: "x", op: "component", file: "inner.turnery.json" }] }))
    await put("home/library/pair/Inner.turnery.json", json({ params: {}, features: box(5) }))
    const r = await t.agent("library_insert", { id: "local:pair" })
    expect(r.text).not.toMatch(/缺少/)
    expect(t.disk.has("/proj/lib/pair/Inner.turnery.json")).toBe(true)
  })

  it("is copied when everything it names is in it", async () => {
    const { t, put } = await onDisk()
    await put("home/library/pair/pair.turnery-asm.json", json({ params: {}, features: [{ id: "x", op: "component", file: "inner.turnery.json" }] }))
    await put("home/library/pair/inner.turnery.json", json({ params: {}, features: box(5) }))
    const r = await t.agent("library_insert", { id: "local:pair" })
    expect(r.ok, r.text).toBe(true)
    expect(t.disk.has("/proj/lib/pair/inner.turnery.json")).toBe(true)
  })
})

describe("a command line call without a project open", () => {
  it("finds the project of the assembly (its manifest first) and puts the copy in its lib/", async () => {
    const t = await setup()
    await t.agent("library_save", { path: "parts/motor.turnery.json" })
    await t.put("/proj/turnery-project.json", { name: "项目", entry: "main.turnery-asm.json" })
    await t.put("/proj/sub/inner.turnery-asm.json", { params: {}, features: [] })
    const fresh = () => new Engine({ kernel: new DirectKernel(), files: t.files, library: t.port, history: t.history.port, timers: fakeTimers().timers })
    const sub = { actor: "agent" as const, part: "/proj/sub/inner.turnery-asm.json" }
    const r = await fresh().run("library_insert", { id: "local:N20 电机" }, sub)
    expect(r.ok, r.text).toBe(true)
    expect(t.disk.has("/proj/lib/N20 电机/N20 电机.turnery.json")).toBe(true)
    expect([...t.disk.keys()].some((k) => k.startsWith("/proj/sub/lib/"))).toBe(false)
    expect(t.read("/proj/sub/inner.turnery-asm.json").features[0].file).toBe("../lib/N20 电机/N20 电机.turnery.json")
    // The same engine rule finds that copy when the update is asked from the command line, too.
    t.parts.get("N20 电机")!.files = [{ path: "N20 电机.turnery.json", data: bytes(motor(41)) }]
    const status = JSON.parse((await fresh().run("library_status", {}, { ...sub, actor: "user" })).text) as { items: { outdated: boolean; dir: string }[] }
    expect(status.items).toMatchObject([{ outdated: true, dir: "lib/N20 电机" }])
  })
})

describe("a copy that can be used again", () => {
  it("is used only while all its files are there as they were copied", async () => {
    const t = await inserted()
    const copies = () => [...new Set([...t.disk.keys()].filter((k) => k.startsWith("/proj/lib/")).map((k) => k.split("/")[3]))]
    expect((await t.agent("library_insert", { id: "local:N20 电机" })).ok).toBe(true)
    expect(copies()).toEqual(["N20 电机"])
    // The person renames the copy's file in the project: the assembly follows, the copy's record keeps the old name.
    const rn = await t.user("rename_file", { path: `${COPY}/N20 电机.turnery.json`, name: "电机甲" })
    expect(rn.ok, rn.text).toBe(true)
    const again = await t.agent("library_insert", { id: "local:N20 电机", name: "新的" })
    expect(again.ok, again.text).toBe(true)
    expect(copies().sort()).toEqual(["N20 电机", "N20 电机-2"])
    const added = t.read(ASM).features.at(-1)
    expect(added.file).toBe("lib/N20 电机-2/N20 电机.turnery.json")
    expect(t.engine.docState(ASM)?.report?.features.every((f) => f.state === "ok")).toBe(true)
  })
})

describe("a copy that can't be read to check it", () => {
  it("is not used again, and a new copy is made instead of the insert failing", async () => {
    const broken = { on: false }
    const t = await inserted({ unreadable: (p) => broken.on && p.startsWith(`${COPY}/`) })
    broken.on = true
    const again = await t.agent("library_insert", { id: "local:N20 电机", name: "又一个" })
    expect(again.ok, again.text).toBe(true)
    expect(t.read(ASM).features.at(-1).file).toBe("lib/N20 电机-2/N20 电机.turnery.json")
  })
})

describe("the look at an update", () => {
  it("lists the files of the person's own that the library's new file would overwrite", async () => {
    const t = await inserted()
    await t.put(`${COPY}/extra.png`, "mine")
    await t.put(`${COPY}/same.png`, "a")
    t.publish({ "N20 电机.turnery.json": motor(20), "extra.png": "theirs", "same.png": "a" })
    const look = await t.look()
    expect(look.lines[0]).toMatch(/会覆盖项目里的 extra\.png/)
    expect(look.lines.filter((l) => /会覆盖项目里的/.test(l))).toHaveLength(1)
    // Applying is not refused for it: the confirmation is the warning, and the history has the file.
    expect((await t.apply()).ok).toBe(true)
    expect(text(t.disk.get(`${COPY}/extra.png`))).toBe("theirs")
  })

  it("names a change of the order of the steps, and a change nothing else tells of", async () => {
    const t = await inserted()
    const steps = box("W")
    t.publish({ "N20 电机.turnery.json": json({ params: { W: 20 }, features: [steps[0], { id: "sk2", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 3, h: 3 }] }, steps[1]], info: { title: "N20 电机" } }) })
    const first = await t.look()
    await t.apply()
    t.publish({ "N20 电机.turnery.json": json({ params: { W: 20 }, features: [steps[0], steps[1], { id: "sk2", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 3, h: 3 }] }], info: { title: "N20 电机" } }) })
    const moved = await t.look()
    expect(first.lines.length).toBeGreaterThan(0)
    expect(moved.same).toBe(false)
    expect(moved.lines.join("\n")).toMatch(/先后顺序/)
  })
})

describe("applying what was looked at", () => {
  it("needs the token of the look", async () => {
    const t = await inserted()
    t.publish({ "N20 电机.turnery.json": motor(33) })
    const r = await t.user("library_update", { file: MAIN, apply: true })
    expect(r.ok).toBe(false)
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(20)
  })

  it("is turned down, with the new differences, when the library changed after the look", async () => {
    const t = await inserted()
    t.publish({ "N20 电机.turnery.json": motor(33) })
    const shown = await t.look()
    t.publish({ "N20 电机.turnery.json": motor(44) })
    const r = await t.user("library_update", { file: MAIN, apply: true, token: shown.token })
    expect(r.ok).toBe(false)
    const again = JSON.parse(r.text) as LibraryChanges
    expect(again.stale).toMatch(/又变了/)
    expect(again.lines.join("\n")).toMatch(/W：项目里 20，库里 44|W: 20 in the project, 44 in the library/)
    expect(again.token).not.toBe(shown.token)
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(20)
    // Confirmed again with the new token.
    expect((await t.user("library_update", { file: MAIN, apply: true, token: again.token })).ok).toBe(true)
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(44)
  })

  it("is turned down when the copy changes while the version before the update is saved, and overwrites nothing", async () => {
    const t = await inserted({}, { "ext/board.step": "STEP-V1" })
    t.publish({ "N20 电机.turnery.json": motor(33), "ext/board.step": "STEP-V2" })
    const look = await t.look()
    const save = t.history.port.checkpoint
    t.history.port.checkpoint = async (root, input) => {
      // An editor writes the copy's STEP while the version is being saved, too big for the history to keep.
      t.history.state.untracked.add(`${COPY}/ext/board.step`)
      await t.put(`${COPY}/ext/board.step`, "STEP-EDITED")
      return save(root, input)
    }
    const r = await t.user("library_update", { file: MAIN, apply: true, token: look.token })
    expect(r.ok).toBe(false)
    const again = JSON.parse(r.text) as LibraryChanges
    expect(again.stale).toMatch(/又变了/)
    expect(again.token).not.toBe(look.token)
    expect(text(t.disk.get(`${COPY}/ext/board.step`))).toBe("STEP-EDITED")
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(20)
  })

  it("is turned down when the copy in the project changed after the look", async () => {
    const t = await inserted()
    t.publish({ "N20 电机.turnery.json": motor(33) })
    const shown = await t.look()
    await t.put(`${COPY}/N20 电机.turnery.json`, json({ params: { W: 77 }, features: box("W") }))
    const r = await t.user("library_update", { file: MAIN, apply: true, token: shown.token })
    expect(r.ok).toBe(false)
    expect(JSON.parse(r.text)).toMatchObject({ stale: expect.stringMatching(/又变了/), modified: true })
    expect(t.read(`${COPY}/N20 电机.turnery.json`).params.W).toBe(77)
  })
})

describe("saving to the library with the category or tags cleared", () => {
  it("clears them in the library's copy only, and a field left out keeps what the file had", async () => {
    const t = await setup()
    const cleared = await t.user("library_store", { path: "/proj/parts/motor.turnery.json", title: "清空的", category: null, tags: null })
    expect(cleared.ok, cleared.text).toBe(true)
    expect(JSON.parse(text(t.parts.get("清空的")!.files[0].data)).info).toEqual({ title: "清空的" })
    expect(t.read("/proj/parts/motor.turnery.json").info).toEqual({ title: "N20 电机", category: "电机", tags: ["微型"] })
    const kept = await t.user("library_store", { path: "/proj/parts/motor.turnery.json", title: "保留的" })
    expect(kept.ok, kept.text).toBe(true)
    expect(JSON.parse(text(t.parts.get("保留的")!.files[0].data)).info).toEqual({ title: "保留的", category: "电机", tags: ["微型"] })
  })
})

describe("an engine on a page served over plain http", () => {
  it("starts without crypto.randomUUID, which such a page doesn't have", async () => {
    const crypto = globalThis.crypto as { randomUUID?: unknown }
    const had = Object.getOwnPropertyDescriptor(crypto, "randomUUID")
    Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true })
    try {
      const t = await setup({ history: false })
      expect((await t.agent("open_part", { path: ASM })).ok).toBe(true)
    } finally {
      if (had) Object.defineProperty(crypto, "randomUUID", had)
      else delete crypto.randomUUID
    }
  })
})
