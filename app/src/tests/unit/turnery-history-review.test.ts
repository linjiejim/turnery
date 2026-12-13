// The version history, the cases a review found: what a restore may overwrite and where it may write,
// shared parameters and notes coming back, a preview that reads its own version, history without a window,
// version ids, the copies a preview leaves, a moved entry file, and the parts list's part info.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine, type Files } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { initNodeKernel } from "@/studio/kernel/node"
import { changedInfo, draftOf } from "@/desktop/ui/part-info-draft"
import type { HistoryPort, Version } from "@/desktop/core/history-port"
import { fakeHistory, fakeTimers, versionDir } from "./history-fixtures"
import { memFiles } from "./mem-files"

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/proj" }
const USER: CallContext = { actor: "user" }

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
const box = (w: string | number) => [
  { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w, h: 10 }] },
  { id: "box", op: "extrude", sketch: "sk", distance: 5 },
]
const text = (v: string | Uint8Array | undefined) => (typeof v === "string" ? v : v ? new TextDecoder().decode(v) : "")

/** A project with a part that takes its width from a shared parameter file, and an assembly placing it. */
async function project(wrap: (f: Files) => Files = (f) => f) {
  const mem = memFiles()
  const history = fakeHistory(mem.disk)
  const clock = fakeTimers()
  const files = wrap(mem.files)
  const engine = new Engine({ kernel: new DirectKernel(), files, history: history.port, timers: clock.timers })
  const put = (p: string, v: unknown) => mem.files.write(p, typeof v === "string" ? v : json(v))
  await put("/proj/dims.params.json", { params: { W: 20 } })
  await put("/proj/parts/lid.turnery.json", { params: {}, uses: "../dims.params.json", features: box("W") })
  await put("/proj/box.turnery-asm.json", { params: {}, features: [{ id: "a", op: "component", file: "parts/lid.turnery.json" }] })
  const agent = (name: string, input: unknown = {}) => engine.run(name, input, AGENT)
  const user = (name: string, input: unknown = {}) => engine.run(name, input, USER)
  const read = (p: string) => JSON.parse(text(mem.disk.get(p)))
  const width = (p: string) => engine.docState(p)?.report?.body?.size[0]
  return { ...mem, ...history, ...clock, engine, put, agent, user, read, width, files }
}

type Project = Awaited<ReturnType<typeof project>>
/** Open the project and the lid, save the first version, then widen the shared width to 30 and save that too. */
async function twoVersions(t: Project) {
  await t.agent("open_project", { path: "/proj" })
  await t.agent("open_part", { path: "parts/lid.turnery.json" })
  await t.engine.turnEnded()
  const set = await t.agent("set_params", { set: { W: 30 }, shared: true })
  expect(set.ok, set.text).toBe(true)
  await t.engine.turnEnded()
  expect(t.versions).toHaveLength(2)
  expect(t.width("/proj/parts/lid.turnery.json")).toBe(30)
}

describe("a restore only overwrites what the history holds", () => {
  it("refuses everything when the current state can't be saved first because another process is saving", async () => {
    const t = await project()
    await twoVersions(t)
    await t.agent("set_params", { set: { W: 40 }, shared: true })
    t.state.busy = true
    const r = await t.agent("restore_version", { version: t.versions[0].id })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/没有动任何文件.*另一个进程/)
    expect(t.read("/proj/dims.params.json").params.W).toBe(40)
    // The unsaved work is still to be saved by the next quiet spell.
    expect(t.engine.snapshot().history?.unsaved).toBe(true)
    expect(t.pending()).toBeGreaterThan(0)
    t.state.busy = false
    t.fire()
    await t.agent("history")
    expect(t.versions).toHaveLength(3)
  })

  it("leaves a file alone whose current content the history doesn't hold, and restores the rest", async () => {
    const t = await project()
    await t.put("/proj/parts/part.step", "STEP-OLD")
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    expect(t.versions[0].files).toContain("parts/part.step")
    // Grown past the history's limit since: it is no longer saved, and its content now exists nowhere else.
    await t.put("/proj/parts/part.step", "STEP-BIG-NEW")
    t.state.untracked.add("/proj/parts/part.step")
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.agent("set_params", { set: { W: 31 }, shared: true })
    const r = await t.agent("restore_version", { version: v1 })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/parts\/part\.step.*不在历史里.*没有覆盖/)
    expect(text(t.disk.get("/proj/parts/part.step"))).toBe("STEP-BIG-NEW")
    expect(t.read("/proj/dims.params.json").params.W).toBe(20)
    // A restore of only that file does nothing and says why.
    const one = await t.agent("restore_version", { version: v1, path: "parts/part.step" })
    expect(one.ok).toBe(false)
    expect(one.text).toMatch(/没有恢复任何文件/)
    expect(text(t.disk.get("/proj/parts/part.step"))).toBe("STEP-BIG-NEW")
  })

  it("writes nothing when a folder in the project is really a link to somewhere else", async () => {
    let linked = false
    const t = await project((f) => ({ ...f, canonical: (p) => (linked && p.startsWith("/proj/assets") ? `/shared${p.slice("/proj/assets".length)}` : (f.canonical?.(p) ?? p)) }))
    await t.put("/proj/assets/outer.turnery.json", { params: { Q: 1 }, features: box(5) })
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    await t.put("/proj/parts/lid.turnery.json", { params: { Z: 1 }, features: box(7) })
    linked = true
    const r = await t.agent("restore_version", { version: v1 })
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/项目外面.*assets\/outer\.turnery\.json/)
    // Not even the files that are fine.
    expect(t.read("/proj/parts/lid.turnery.json").params.Z).toBe(1)
    expect(t.versions).toHaveLength(1)
    const one = await t.agent("restore_version", { version: v1, path: "assets/outer.turnery.json" })
    expect(one.ok).toBe(false)
    expect(t.read("/proj/assets/outer.turnery.json").params.Q).toBe(1)
    linked = false
    expect((await t.agent("restore_version", { version: v1 })).ok).toBe(true)
  })

  it("does not call a file restored when it was saved by someone else during the write", async () => {
    // The engine keeps the file functions it was given: the test's own hook goes in before it starts.
    const hook: { read?: (p: string, real: Files["read"]) => Promise<string | null> } = {}
    const t = await project((f) => ({ ...f, read: (p) => (hook.read ? hook.read(p, f.read) : f.read(p)) }))
    await t.put("/proj/parts/lid.turnery.json", { params: { W: 20 }, features: box("W") })
    await t.agent("open_project", { path: "/proj" })
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    await t.agent("set_params", { set: { W: 5 } })
    await t.agent("open_part", { path: "box.turnery-asm.json" })
    await t.engine.turnEnded()
    // An editor saves the lid after the restore has read it and before it writes: theirs must stand.
    const path = "/proj/parts/lid.turnery.json"
    const theirs = json({ params: { W: 99 }, features: box("W") })
    let reads = 0
    hook.read = async (p, real) => {
      const v = await real(p)
      if (p === path && ++reads === 3) t.disk.set(path, theirs)
      return v
    }
    const r = await t.agent("restore_version", { version: v1, path: "parts/lid.turnery.json" })
    hook.read = undefined
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/lid\.turnery\.json（写入时文件刚被别人保存过/)
    expect(t.read(path).params.W).toBe(99)
  })

  it("takes in what an editor saved a moment ago, before saving the state it is about to overwrite", async () => {
    const t = await project()
    await t.put("/proj/parts/lid.turnery.json", { params: { W: 20 }, features: box("W") })
    await t.agent("open_project", { path: "/proj" })
    await t.agent("open_part", { path: "box.turnery-asm.json" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    // Saved from outside; the watcher hasn't told the engine yet.
    t.disk.set("/proj/parts/lid.turnery.json", json({ params: { W: 77 }, features: box("W") }))
    await t.agent("restore_version", { version: v1, path: "parts/lid.turnery.json" })
    expect(t.versions.some((v) => v.message === "恢复前")).toBe(true)
    const before = t.versions.find((v) => v.message === "恢复前")!
    expect(JSON.parse(text(await t.port.read("/proj", before.id, "parts/lid.turnery.json").then((b) => b ?? undefined))).params.W).toBe(77)
  })
})

describe("shared parameters and notes come back with a restore, an undo and a redo", () => {
  it("builds the model with the restored shared width, whichever file is in front", async () => {
    for (const front of ["parts/lid.turnery.json", "box.turnery-asm.json"]) {
      const t = await project()
      await twoVersions(t)
      await t.agent("open_part", { path: front })
      const r = await t.agent("restore_version", { version: t.versions[0].id })
      expect(r.ok, r.text).toBe(true)
      expect(t.read("/proj/dims.params.json").params.W).toBe(20)
      expect(t.width("/proj/parts/lid.turnery.json"), front).toBe(20)
      expect(t.engine.docState("/proj/parts/lid.turnery.json")!.tree.params.W).toBe(20)
      const back = await t.user("undo")
      expect(back.ok, back.text).toBe(true)
      expect(t.read("/proj/dims.params.json").params.W).toBe(30)
      expect(t.width("/proj/parts/lid.turnery.json"), `undo, ${front}`).toBe(30)
      const again = await t.user("redo")
      expect(again.ok, again.text).toBe(true)
      expect(t.read("/proj/dims.params.json").params.W).toBe(20)
      expect(t.width("/proj/parts/lid.turnery.json"), `redo, ${front}`).toBe(20)
    }
  })

  it("reads the notes in memory again, so the next note is added to the ones that came back", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.user("add_note", { text: "甲" })
    await t.engine.turnEnded()
    const v1 = t.versions.at(-1)!.id
    await t.user("add_note", { text: "乙" })
    await t.engine.turnEnded()
    await t.agent("open_part", { path: "box.turnery-asm.json" })
    const lid = "/proj/parts/lid.turnery.json"
    expect(t.engine.docState(lid)!.notes).toHaveLength(2)
    const r = await t.agent("restore_version", { version: v1 })
    expect(r.ok, r.text).toBe(true)
    expect(t.engine.docState(lid)!.notes.map((n) => n.text)).toEqual(["甲"])
    const back = await t.user("undo")
    expect(back.ok, back.text).toBe(true)
    expect(t.engine.docState(lid)!.notes.map((n) => n.text)).toEqual(["甲", "乙"])
    const again = await t.user("redo")
    expect(again.ok, again.text).toBe(true)
    expect(t.engine.docState(lid)!.notes.map((n) => n.text)).toEqual(["甲"])
    // A note added now goes on top of the ones that are there, not of a stale list.
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.user("add_note", { text: "丙" })
    expect(t.read("/proj/parts/lid.notes.json").notes.map((n: { text: string }) => n.text)).toEqual(["甲", "丙"])
  })
})

describe("what an outside edit of a model's files means for the history", () => {
  it("starts the quiet spell when a shared parameter file is saved from outside", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.engine.turnEnded()
    expect(t.pending()).toBe(0)
    await t.touch("/proj/dims.params.json", json({ params: { W: 25 } }))
    await t.agent("get_state")
    expect(t.engine.snapshot().history?.unsaved).toBe(true)
    expect(t.pending()).toBe(1)
    expect(t.width("/proj/parts/lid.turnery.json")).toBe(25)
    t.fire()
    await t.agent("history")
    expect(t.versions).toHaveLength(2)
    expect(t.versions[1]).toMatchObject({ actor: "file", files: ["dims.params.json"] })
  })

  it("lists shared parameters that differ in the history and in the preview", async () => {
    const t = await project()
    await twoVersions(t)
    const one = await t.agent("history", { version: t.versions[0].id })
    expect(one.text).toMatch(/dims\.params\.json：共享参数 W：那一版 20，现在 30/)
    const r = await t.user("preview_version", { version: t.versions[0].id })
    expect(r.ok, r.text).toBe(true)
    expect(t.engine.snapshot().history?.preview?.diff.join("\n")).toMatch(/共享参数 W：那一版 20，现在 30/)
  })
})

describe("looking at an old version reads that version's files", () => {
  it("also when the models name their files by absolute path, and says what that version didn't have", async () => {
    const t = await project()
    await t.put("/proj/dims.params.json", { params: { W: 20 } })
    await t.put("/proj/parts/lid.turnery.json", { params: {}, uses: "/proj/dims.params.json", features: box("W") })
    await t.put("/proj/box.turnery-asm.json", { params: {}, features: [{ id: "a", op: "component", file: "/proj/parts/lid.turnery.json" }] })
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    await t.put("/proj/dims.params.json", { params: { W: 30 } })
    // Made after that version, and used by the assembly now.
    await t.put("/proj/parts/extra.turnery.json", { params: {}, features: box(4) })
    await t.agent("open_part", { path: "box.turnery-asm.json" })
    await t.engine.turnEnded()
    await t.put("/proj/box.turnery-asm.json", { params: {}, features: [{ id: "a", op: "component", file: "/proj/parts/lid.turnery.json" }] })
    const r = await t.user("preview_version", { version: v1 })
    expect(r.ok, r.text).toBe(true)
    const dir = versionDir(t.disk, "/proj", v1)
    expect(t.width(`${dir}/parts/lid.turnery.json`) ?? t.engine.docState(`${dir}/box.turnery-asm.json`)?.report?.body?.size[0]).toBe(20)
    const lid = t.read(`${dir}/parts/lid.turnery.json`)
    expect(lid.uses).toBe(`${dir}/dims.params.json`)
    expect(t.read(`${dir}/box.turnery-asm.json`).features[0].file).toBe(`${dir}/parts/lid.turnery.json`)
    // Nothing of the preview points back at the files of now.
    expect(t.read("/proj/dims.params.json").params.W).toBe(30)
  })

  it("names a file the version didn't have, reading the one from now", async () => {
    const t = await project()
    // The shared file was never saved in the history (too big at the time): the version has the models, not it.
    t.state.untracked.add("/proj/dims.params.json")
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    const r = await t.user("preview_version", { version: t.versions[0].id })
    expect(r.ok, r.text).toBe(true)
    expect(t.engine.snapshot().history?.preview?.diff.join("\n")).toMatch(/那一版没有 dims\.params\.json，预览用的是现在的/)
    const dir = versionDir(t.disk, "/proj", t.versions[0].id)
    expect(t.engine.docState(`${dir}/box.turnery-asm.json`)?.report?.body?.size[0]).toBe(20)
  })

  it("keeps only the copies of the version on show, and none after leaving, switching project or closing it", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.engine.turnEnded()
    await t.agent("set_params", { set: { W: 30 }, shared: true })
    await t.engine.turnEnded()
    const [a, b] = [t.versions[0].id, t.versions[1].id]
    const copies = () => [...t.disk.keys()].filter((k) => k.includes("/.turnery/versions/") && !k.endsWith("/.alive"))
    await t.user("preview_version", { version: a })
    expect(copies().every((k) => new RegExp(`/versions/[^/]+/${a}/`).test(k))).toBe(true)
    expect(copies().length).toBeGreaterThan(0)
    await t.user("preview_version", { version: b })
    expect(copies().length).toBeGreaterThan(0)
    expect(copies().every((k) => new RegExp(`/versions/[^/]+/${b}/`).test(k))).toBe(true)
    await t.user("leave_preview")
    expect(copies()).toEqual([])
    await t.user("preview_version", { version: a })
    expect(copies().length).toBeGreaterThan(0)
    await t.user("close_project")
    expect(copies()).toEqual([])
    // Something that isn't an unpacked version is never touched.
    t.disk.set("/proj/.turnery/keep.txt", "x")
    t.disk.set("/proj/parts/versions/x.turnery.json", "{}")
    await t.user("preview_version", { version: a }).catch(() => undefined)
    await t.agent("open_project", { path: "/proj" })
    expect(t.disk.has("/proj/.turnery/keep.txt")).toBe(true)
    expect(t.disk.has("/proj/parts/versions/x.turnery.json")).toBe(true)
  })
})

describe("history without a window", () => {
  it("finds the project from the part or the folder the call comes from, like a session that opened it", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.engine.turnEnded()
    await t.agent("set_params", { set: { W: 30 }, shared: true })
    await t.engine.turnEnded()
    const fresh = () => new Engine({ kernel: new DirectKernel(), files: t.files, history: t.port, timers: fakeTimers().timers })
    const list = await fresh().run("history", {}, { actor: "agent", part: "/proj/parts/lid.turnery.json" })
    expect(list.ok, list.text).toBe(true)
    expect(list.text).toContain(t.versions[0].id)
    const byFolder = await fresh().run("history", { version: t.versions[0].id }, { actor: "agent", cwd: "/proj/parts" })
    expect(byFolder.ok, byFolder.text).toBe(true)
    expect(byFolder.text).toMatch(/共享参数 W：那一版 20，现在 30/)
    expect(JSON.parse((await fresh().run("versions", {}, { actor: "user", cwd: "/proj" })).text).versions).toHaveLength(2)
    const restored = await fresh().run("restore_version", { version: t.versions[0].id }, { actor: "agent", part: "/proj/box.turnery-asm.json" })
    expect(restored.ok, restored.text).toBe(true)
    expect(t.read("/proj/dims.params.json").params.W).toBe(20)
    const saved = await fresh().run("save_version", { message: "手动存的" }, { actor: "user", part: "/proj/box.turnery-asm.json" })
    expect(saved.ok, saved.text).toBe(true)
    // A folder that holds no models isn't a project: nothing is started there.
    t.disk.set("/elsewhere/readme.txt", "x")
    const none = await fresh().run("save_version", { message: "x" }, { actor: "user", cwd: "/elsewhere" })
    expect(none.ok).toBe(false)
    expect(none.text).toMatch(/还没有打开项目/)
  })
})

describe("version ids", () => {
  it("takes a whole id, never the newest that merely starts the same, and names the ones a short id fits", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.engine.turnEnded()
    await t.agent("set_params", { set: { W: 30 }, shared: true })
    await t.engine.turnEnded()
    const [a, b] = [t.versions[0].id, t.versions[1].id]
    const ambiguous = await t.agent("history", { version: "00000" })
    expect(ambiguous.ok).toBe(false)
    expect(ambiguous.text).toContain(a)
    expect(ambiguous.text).toContain(b)
    const restore = await t.agent("restore_version", { version: "00000" })
    expect(restore.ok).toBe(false)
    expect(t.read("/proj/dims.params.json").params.W).toBe(30)
    expect((await t.agent("history", { version: a })).ok).toBe(true)
    // The first seven characters right and the rest wrong is not that version.
    expect((await t.agent("history", { version: `${a}ffffffffff` })).ok).toBe(false)
    expect((await t.agent("history", { version: "xyz" })).text).toMatch(/没有这个版本/)
  })
})

describe("a version found by a short id is read by its whole one", () => {
  it("looks at, compares, previews and restores through the full id, so a short id that fits two versions can't send it to the wrong one", async () => {
    const t = await project()
    // A history where only the whole id reads a version: the short one stands for several.
    const full = (id: string) => id.padEnd(40, "a")
    const withOid = (v: Version): Version => ({ ...v, oid: full(v.id) })
    const strict: HistoryPort = {
      checkpoint: async (r, i) => {
        const v = await t.port.checkpoint(r, i)
        return v && withOid(v)
      },
      version: async (r, id) => {
        const hit = await t.port.version(r, id.length === 40 ? id.slice(0, 7) : id)
        return hit && "version" in hit ? { version: withOid(hit.version) } : hit
      },
      list: async (r, o) => (await t.port.list(r, o)).map(withOid),
      read: async (r, id, p) => (id.length === 40 ? t.port.read(r, id.slice(0, 7), p) : null),
      files: async (r, id) => (id.length === 40 ? t.port.files(r, id.slice(0, 7)) : null),
    }
    const engine = new Engine({ kernel: new DirectKernel(), files: t.files, history: strict, timers: fakeTimers().timers })
    const run = (name: string, input: unknown = {}) => engine.run(name, input, AGENT)
    await run("open_project", { path: "/proj" })
    await run("open_part", { path: "parts/lid.turnery.json" })
    await engine.turnEnded()
    await run("set_params", { set: { W: 30 }, shared: true })
    await engine.turnEnded()
    const first = t.versions[0].id
    const one = await run("history", { version: first })
    expect(one.ok, one.text).toBe(true)
    expect(one.text).toMatch(/共享参数 W：那一版 20，现在 30/)
    const look = await engine.run("preview_version", { version: first }, USER)
    expect(look.ok, look.text).toBe(true)
    expect(versionDir(t.disk, "/proj", full(first))).toContain(full(first))
    await engine.run("leave_preview", {}, USER)
    const back = await run("restore_version", { version: first })
    expect(back.ok, back.text).toBe(true)
    expect(t.read("/proj/dims.params.json").params.W).toBe(20)
  })
})

describe("the copies of a preview belong to the engine that unpacked them", () => {
  const other = (t: Project, now?: () => number) => new Engine({ kernel: new DirectKernel(), files: t.files, history: t.port, timers: fakeTimers().timers, ...(now ? { now } : {}) })

  it("are left alone by another engine on the same project, which only reads its history or leaves its own preview", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    expect((await t.user("preview_version", { version: v1 })).ok).toBe(true)
    const mine = versionDir(t.disk, "/proj", v1)
    const second = other(t)
    const list = await second.run("history", {}, { actor: "agent", cwd: "/proj" })
    expect(list.ok, list.text).toBe(true)
    expect(t.disk.has(`${mine}/box.turnery-asm.json`)).toBe(true)
    // It looks at the same version itself, and leaves again: its own copy goes, the window's stays.
    expect((await second.run("preview_version", { version: v1 }, { actor: "user", cwd: "/proj" })).ok).toBe(true)
    const copies = [...t.disk.keys()].filter((k) => k.endsWith("/box.turnery-asm.json") && k.includes("/.turnery/versions/"))
    expect(copies).toHaveLength(2)
    await second.run("leave_preview", {}, USER)
    expect([...t.disk.keys()].filter((k) => k.endsWith("/box.turnery-asm.json") && k.includes("/.turnery/versions/"))).toEqual([`${mine}/box.turnery-asm.json`])
    expect(t.engine.docState(`${mine}/box.turnery-asm.json`)?.report?.body).toBeTruthy()
  })

  it("that nobody has touched for a day are removed when a project is opened, the ones in use are not", async () => {
    const t = await project()
    const T = 1_800_000_000_000
    const hour = 3_600_000
    const unpacked = (name: string, at: number | null) => {
      t.disk.set(`/proj/.turnery/versions/${name}/abc1234/box.turnery-asm.json`, "{}")
      if (at !== null) t.disk.set(`/proj/.turnery/versions/${name}/.alive`, String(at))
    }
    unpacked("stale01", T - 25 * hour)
    unpacked("busy002", T - hour)
    // From before the copies were told apart by engine: no time written. Dated by the files directly in it (the
    // disk can't date a folder); with none there, left as it is.
    unpacked("legacy3", null)
    t.disk.set("/proj/.turnery/versions/legacy4/box.turnery-asm.json", "{}")
    const second = other(t, () => T)
    await second.run("open_project", { path: "/proj" }, AGENT)
    expect([...t.disk.keys()].filter((k) => k.startsWith("/proj/.turnery/versions/stale01"))).toEqual([])
    expect(t.disk.has("/proj/.turnery/versions/busy002/abc1234/box.turnery-asm.json")).toBe(true)
    expect(t.disk.has("/proj/.turnery/versions/legacy3/abc1234/box.turnery-asm.json")).toBe(true)
    expect(t.disk.has("/proj/.turnery/versions/legacy4/box.turnery-asm.json")).toBe(false)
  })
})

describe("a moved file that the project names as its entry", () => {
  const hook: { write?: (p: string, d: string | Uint8Array, real: Files["write"]) => Promise<void> } = {}
  const withManifest = async () => {
    const t = await project((f) => ({ ...f, write: (p, d) => (hook.write ? hook.write(p, d, f.write) : f.write(p, d)) }))
    await t.put("/proj/turnery-project.json", { name: "盒子", entry: "box.turnery-asm.json" })
    await t.agent("open_project", { path: "/proj" })
    return t
  }

  it("is followed by the manifest, whether it is renamed, moved, or inside a moved folder", async () => {
    const t = await withManifest()
    const rn = await t.user("rename_file", { path: "/proj/box.turnery-asm.json", name: "case" })
    expect(rn.ok, rn.text).toBe(true)
    expect(t.read("/proj/turnery-project.json")).toEqual({ name: "盒子", entry: "case.turnery-asm.json" })
    expect((await t.user("make_folder", { path: "/proj/main" })).ok).toBe(true)
    expect((await t.user("move_file", { paths: ["/proj/case.turnery-asm.json"], to: "/proj/main" })).ok).toBe(true)
    expect(t.read("/proj/turnery-project.json").entry).toBe("main/case.turnery-asm.json")
    expect((await t.user("rename_file", { path: "/proj/main", name: "top" })).ok).toBe(true)
    expect(t.read("/proj/turnery-project.json").entry).toBe("top/case.turnery-asm.json")
    // Reopening the project opens it.
    await t.agent("close_project")
    await t.agent("open_project", { path: "/proj" })
    expect(t.engine.snapshot().active).toBe("/proj/top/case.turnery-asm.json")
    // A file that isn't the entry leaves the manifest alone.
    const before = text(t.disk.get("/proj/turnery-project.json"))
    expect((await t.user("rename_file", { path: "/proj/parts/lid.turnery.json", name: "cap" })).ok).toBe(true)
    expect(text(t.disk.get("/proj/turnery-project.json"))).toBe(before)
  })

  it("is put back with the rest when the move fails halfway", async () => {
    const t = await withManifest()
    // A second assembly names the entry, so it has to be rewritten: and that write fails.
    await t.put("/proj/other.turnery-asm.json", { params: {}, features: [{ id: "x", op: "component", file: "box.turnery-asm.json" }] })
    const manifest = text(t.disk.get("/proj/turnery-project.json"))
    let manifestWritten = false
    hook.write = async (p, d, real) => {
      if (p === "/proj/turnery-project.json") manifestWritten = true
      if (p === "/proj/other.turnery-asm.json") throw new Error("disk full")
      return real(p, d)
    }
    const r = await t.user("rename_file", { path: "/proj/box.turnery-asm.json", name: "case" })
    hook.write = undefined
    expect(r.ok).toBe(false)
    // Written for the move, and put back when it failed.
    expect(manifestWritten).toBe(true)
    expect(text(t.disk.get("/proj/turnery-project.json"))).toBe(manifest)
    expect(t.disk.has("/proj/box.turnery-asm.json")).toBe(true)
    expect(t.disk.has("/proj/case.turnery-asm.json")).toBe(false)
  })
})

describe("the parts list", () => {
  const info = (partNumber: string, extra: Record<string, string> = {}) => ({ partNumber, ...extra })
  async function bomOf(t: Project, asm: string) {
    expect((await t.agent("open_part", { path: asm })).ok).toBe(true)
    const r = await t.agent("export", { path: "bom.md" })
    expect(r.ok, r.text).toBe(true)
    return text(t.disk.get("/proj/bom.md"))
  }

  it("names the one component of a single-component assembly, so its part info is found", async () => {
    const t = await project()
    await t.put("/proj/parts/lid.turnery.json", { params: {}, info: info("LID-1", { material: "PETG" }), features: box(10) })
    await t.put("/proj/box.turnery-asm.json", { params: {}, features: [{ id: "a", op: "component", name: "盖", file: "parts/lid.turnery.json", info: { supplier: "ACME" } }] })
    const md = await bomOf(t, "box.turnery-asm.json")
    expect(md).toMatch(/\| 盖 \| parts\/lid\.turnery\.json \| LID-1 \| PETG \| ACME \| 1 \|/)
  })

  it("reads the part info of parts inside a sub-assembly: the part's file, then its component in the sub-assembly", async () => {
    const t = await project()
    await t.put("/proj/parts/a.turnery.json", { params: {}, info: info("A-1", { material: "ABS" }), features: box(10) })
    await t.put("/proj/parts/b.turnery.json", { params: {}, info: info("B-1", { material: "PLA" }), features: box(12) })
    await t.put("/proj/sub.turnery-asm.json", {
      params: {},
      features: [
        { id: "x", op: "component", name: "甲", file: "parts/a.turnery.json" },
        { id: "y", op: "component", name: "乙", file: "parts/b.turnery.json", at: [30, 0, 0], info: { partNumber: "B-2" } },
      ],
    })
    // Info on the sub-assembly's own component describes the sub-assembly, not each part inside it.
    await t.put("/proj/top.turnery-asm.json", { params: {}, features: [{ id: "s", op: "component", name: "子装配", file: "sub.turnery-asm.json", info: { partNumber: "SUB-1", supplier: "不该出现" } }] })
    const md = await bomOf(t, "top.turnery-asm.json")
    expect(md).toMatch(/\| 子装配\/甲 \| sub\.turnery-asm\.json \| A-1 \| ABS \| — \| 1 \|/)
    expect(md).toMatch(/\| 子装配\/乙 \| sub\.turnery-asm\.json \| B-2 \| PLA \| — \| 1 \|/)
    expect(md).not.toMatch(/不该出现|SUB-1/)
  })

  it("finds the info of the part that was built when its sub-assembly also holds an empty part", async () => {
    const t = await project()
    await t.put("/proj/parts/a.turnery.json", { params: {}, info: info("A-1", { material: "ABS", supplier: "ACME" }), features: box(10) })
    // A part just made and not modelled yet: it builds nothing, so the sub-assembly's one solid is the formed part.
    await t.put("/proj/parts/empty.turnery.json", { params: {}, features: [] })
    await t.put("/proj/sub.turnery-asm.json", {
      params: {},
      features: [
        { id: "x", op: "component", name: "甲", file: "parts/a.turnery.json" },
        { id: "y", op: "component", name: "占位", file: "parts/empty.turnery.json", at: [30, 0, 0] },
      ],
    })
    await t.put("/proj/top.turnery-asm.json", { params: {}, features: [{ id: "s", op: "component", name: "子装配", file: "sub.turnery-asm.json", info: { partNumber: "SUB-1" } }] })
    const md = await bomOf(t, "top.turnery-asm.json")
    expect(md).toMatch(/A-1/)
    expect(md).toMatch(/ABS/)
    expect(md).toMatch(/ACME/)
    expect(md).not.toMatch(/SUB-1/)
  })

  it("keeps two part numbers apart even when they hold the separator", async () => {
    const t = await project()
    await t.put("/proj/parts/lid.turnery.json", { params: {}, features: box(10) })
    await t.put("/proj/box.turnery-asm.json", {
      params: {},
      features: [
        { id: "a", op: "component", name: "盖1", file: "parts/lid.turnery.json", info: { partNumber: "A|B", material: "C" } },
        { id: "b", op: "component", name: "盖2", file: "parts/lid.turnery.json", at: [20, 0, 0], info: { partNumber: "A", material: "B|C" } },
      ],
    })
    const md = await bomOf(t, "box.turnery-asm.json")
    // Both are one component name on purpose: the same part, two configurations.
    const rows = md.split("\n").filter((l) => l.startsWith("| ") && /A\/B|B\/C/.test(l))
    expect(rows.length).toBeGreaterThan(0)
    expect(md).toMatch(/共 2 件/)
    expect(rows).toHaveLength(2)
  })
})

describe("the part info dialog sends only what was changed", () => {
  it("leaves out the fields that still hold what the dialog opened with", () => {
    const start = draftOf({ partNumber: "P-1", material: "PLA", tags: ["电机", "支架"] })
    expect(changedInfo(start, { ...start })).toEqual({})
    // Someone filled in the supplier meanwhile: the dialog doesn't mention it, so it isn't overwritten.
    expect(changedInfo(start, { ...start, material: "PETG" })).toEqual({ material: "PETG" })
    expect(changedInfo(start, { ...start, material: "  " })).toEqual({ material: null })
    expect(changedInfo(start, { ...start, tags: "电机，支架" })).toEqual({})
    expect(changedInfo(start, { ...start, tags: "电机" })).toEqual({ tags: ["电机"] })
    expect(changedInfo(start, { ...start, tags: "" })).toEqual({ tags: null })
    expect(changedInfo(draftOf(undefined), { ...draftOf(undefined), partNumber: " X " })).toEqual({ partNumber: "X" })
  })
})
