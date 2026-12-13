// The engine's side of version history, against a fake history kept in memory: when versions are saved,
// restoring (open files, files that aren't open, files made since, undo), and the read-only preview.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import { IDLE_MS } from "@/desktop/core/history-keeper"
import { HistoryBusy, isHistoryFile, type HistoryPort, type Version } from "@/desktop/core/history-port"
import type { CallContext } from "@/desktop/core/protocol"
import { initNodeKernel } from "@/studio/kernel/node"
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

/** A history in memory: each version is a copy of the project's model files. */
function fakeHistory(disk: Map<string, string | Uint8Array>) {
  const versions: (Version & { snap: Map<string, string | Uint8Array> })[] = []
  let n = 0
  /** `busy`: another process holds the lock. `untracked`: files the history leaves out (too big). */
  const state = { busy: false, untracked: new Set<string>() }
  const take = (root: string) => new Map([...disk].filter(([k]) => k.startsWith(`${root}/`) && !k.includes("/.turnery/") && !state.untracked.has(k) && isHistoryFile(k.split("/").pop()!)).map(([k, v]) => [k.slice(root.length + 1), v]))
  const same = (a: Map<string, string | Uint8Array>, b: Map<string, string | Uint8Array>) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v)
  const port: HistoryPort = {
    async version(_root, id) {
      const hit = versions.filter((v) => v.id === id.toLowerCase() || (id.length < 7 && v.id.startsWith(id.toLowerCase())))
      if (hit.length > 1) return { ambiguous: hit.map((v) => v.id) }
      if (!hit.length) return null
      const { snap: _s, ...v } = hit[0]
      return { version: v }
    },
    async checkpoint(root, input) {
      if (state.busy) throw new HistoryBusy()
      const snap = take(root)
      if (versions.length && same(snap, versions[versions.length - 1].snap)) return null
      const before = versions.at(-1)?.snap ?? new Map()
      const files = [...new Set([...snap.keys(), ...before.keys()])].filter((k) => snap.get(k) !== before.get(k)).sort()
      const v = { id: (++n).toString(16).padStart(7, "0"), at: 1_000 * n, actor: input.actor, message: input.message, milestone: Boolean(input.milestone), files, snap }
      versions.push(v)
      return v
    },
    async list(_root, o = {}) {
      return versions
        .filter((v) => !o.path || v.files.includes(o.path))
        .reverse()
        .slice(0, o.limit ?? 50)
        .map(({ snap: _s, ...v }) => v)
    },
    async read(_root, id, path) {
      const v = versions.find((x) => x.id === id)?.snap.get(path)
      return v === undefined ? null : typeof v === "string" ? new TextEncoder().encode(v) : v
    },
    async files(_root, id) {
      const v = versions.find((x) => x.id === id)
      return v ? [...v.snap.keys()].sort() : null
    },
  }
  return { port, versions, state }
}

/** Timers the test moves by hand. */
function fakeTimers() {
  const live = new Map<number, () => void>()
  let next = 0
  return {
    timers: {
      set: (fn: () => void, ms: number) => {
        expect(ms).toBe(IDLE_MS)
        live.set(++next, fn)
        return next
      },
      clear: (h: unknown) => void live.delete(h as number),
    },
    pending: () => live.size,
    fire: () => {
      const fns = [...live.values()]
      live.clear()
      for (const f of fns) f()
    },
  }
}

async function project() {
  const mem = memFiles()
  const history = fakeHistory(mem.disk)
  const clock = fakeTimers()
  const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, history: history.port, timers: clock.timers })
  const put = (p: string, v: unknown) => mem.files.write(p, json(v))
  await put("/proj/parts/lid.turnery.json", { params: { W: 20 }, features: box("W") })
  await put("/proj/box.turnery-asm.json", { params: {}, features: [{ id: "a", op: "component", file: "parts/lid.turnery.json" }] })
  const agent = (name: string, input: unknown = {}) => engine.run(name, input, AGENT)
  const user = (name: string, input: unknown = {}) => engine.run(name, input, USER)
  const read = (p: string) => {
    const v = mem.disk.get(p)!
    return JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v))
  }
  return { ...mem, ...history, ...clock, engine, put, agent, user, read }
}

describe("when a version is saved", () => {
  it("after a quiet spell, with the changes in its line and who made them", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    expect(t.versions).toHaveLength(1)
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    const r = await t.agent("set_params", { set: { W: 25 } })
    expect(r.ok, r.text).toBe(true)
    expect(t.pending()).toBe(1)
    // A later write starts the quiet spell over: still one timer.
    await t.agent("set_params", { set: { W: 26 } })
    expect(t.pending()).toBe(1)
    expect(t.versions).toHaveLength(1)
    t.fire()
    await t.agent("history")
    expect(t.versions).toHaveLength(2)
    expect(t.versions[1]).toMatchObject({ actor: "agent", files: ["parts/lid.turnery.json"] })
    expect(t.versions[1].message).toMatch(/^lid：.*W 20 → 25.*W 25 → 26|^lid：.*W/)
    expect(t.engine.snapshot().history).toMatchObject({ unsaved: false, saved: t.versions[1].at, preview: null })
  })

  it("when an agent's turn ends, nothing new being no version, and the person's own save with a milestone", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.agent("set_params", { set: { W: 30 } })
    expect(t.engine.snapshot().history?.unsaved).toBe(true)
    await t.engine.turnEnded()
    expect(t.versions).toHaveLength(1)
    expect(t.versions[0].actor).toBe("agent")
    await t.engine.turnEnded()
    expect(t.versions).toHaveLength(1)
    await t.user("set_params", { set: { W: 31 } })
    const r = await t.user("save_version", { message: "给客户的第一版", milestone: true })
    expect(r.ok, r.text).toBe(true)
    expect(t.versions[1]).toMatchObject({ message: "给客户的第一版", milestone: true, actor: "user" })
    expect((await t.user("save_version", { message: "没变" })).text).toMatch(/没有改动/)
  })

  it("lists the versions and what one changed against now", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.agent("set_params", { set: { W: 40 } })
    await t.engine.turnEnded()
    const list = await t.agent("history")
    expect(list.text).toContain(t.versions[0].id)
    expect(list.text).toContain(t.versions[1].id)
    const one = await t.agent("history", { version: t.versions[0].id })
    expect(one.ok, one.text).toBe(true)
    expect(one.text).toMatch(/lid：参数 W：那一版 20，现在 40/)
    expect((await t.agent("history", { version: "ffffff0" })).ok).toBe(false)
  })

  it("is only in the desktop app: without a history the commands say so", async () => {
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const r = await engine.run("history", {}, AGENT)
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/只在桌面版/)
    expect(engine.snapshot().history).toBeUndefined()
  })
})

describe("restoring a version", () => {
  it("puts back open and closed files, keeps the ones made since, and one undo takes it all back", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    // The part changes and is closed; the assembly (the open file) gets a second part; a new file appears.
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.agent("set_params", { set: { W: 30 } })
    await t.agent("close_part", { path: "/proj/parts/lid.turnery.json" })
    await t.put("/proj/parts/extra.turnery.json", { params: {}, features: box(5) })
    await t.agent("open_part", { path: "box.turnery-asm.json" })
    const c = await t.agent("component", { id: "b", file: "parts/extra.turnery.json", at: [30, 0, 0] })
    expect(c.ok, c.text).toBe(true)
    await t.engine.turnEnded()
    expect(t.versions).toHaveLength(2)
    expect(t.read("/proj/box.turnery-asm.json").features).toHaveLength(2)

    const r = await t.agent("restore_version", { version: v1 })
    expect(r.ok, r.text).toBe(true)
    expect(r.text).toContain("extra")
    expect(t.read("/proj/box.turnery-asm.json").features).toHaveLength(1)
    expect(t.read("/proj/parts/lid.turnery.json").params.W).toBe(20)
    // Made after that version: still there.
    expect(t.disk.has("/proj/parts/extra.turnery.json")).toBe(true)
    expect(t.engine.docState("/proj/box.turnery-asm.json")!.tree.features).toHaveLength(1)
    // The history only grows: the current state before (nothing new: it was saved already), and the restore.
    const list = await t.agent("history")
    expect(t.versions).toHaveLength(3)
    expect(t.versions[2].message).toMatch(/^恢复到 /)
    expect(list.text).toContain("恢复到")

    const back = await t.user("undo")
    expect(back.ok, back.text).toBe(true)
    expect(t.read("/proj/box.turnery-asm.json").features).toHaveLength(2)
    expect(t.read("/proj/parts/lid.turnery.json").params.W).toBe(30)
  })

  it("can restore one file, and refuses a file the version didn't have", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.agent("set_params", { set: { W: 50 } })
    await t.agent("open_part", { path: "box.turnery-asm.json" })
    await t.agent("component", { id: "b", file: "parts/lid.turnery.json", at: [30, 0, 0] })
    const r = await t.agent("restore_version", { version: v1, path: "parts/lid.turnery.json" })
    expect(r.ok, r.text).toBe(true)
    expect(t.read("/proj/parts/lid.turnery.json").params.W).toBe(20)
    // The other file is as it was left.
    expect(t.read("/proj/box.turnery-asm.json").features).toHaveLength(2)
    expect((await t.agent("restore_version", { version: v1, path: "nope.turnery.json" })).ok).toBe(false)
  })

  it("writes back a file that was deleted", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    t.disk.delete("/proj/parts/lid.turnery.json")
    const r = await t.agent("restore_version", { version: t.versions[0].id, path: "parts/lid.turnery.json" })
    expect(r.ok, r.text).toBe(true)
    expect(t.read("/proj/parts/lid.turnery.json").params.W).toBe(20)
  })
})

describe("looking at an old version", () => {
  it("opens it read-only beside the files it needs, lists how it differs, and goes back", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.agent("set_params", { set: { W: 44 } })
    await t.agent("open_part", { path: "box.turnery-asm.json" })

    const r = await t.user("preview_version", { version: v1 })
    expect(r.ok, r.text).toBe(true)
    const dir = `/proj/.turnery/versions/${v1}`
    expect(t.disk.has(`${dir}/box.turnery-asm.json`)).toBe(true)
    // What the assembly places comes along, at the same relative place.
    expect(t.disk.has(`${dir}/parts/lid.turnery.json`)).toBe(true)
    const snap = t.engine.snapshot()
    expect(snap.active).toBe(`${dir}/box.turnery-asm.json`)
    expect(snap.history?.preview?.id).toBe(v1)
    expect(snap.history?.preview?.diff.join("\n")).toMatch(/lid：参数 W：那一版 20，现在 44/)
    // Not listed among the project's files.
    expect(snap.project?.files.some((f) => f.path.includes(".turnery/"))).toBe(false)

    for (const [name, input] of [["set_params", { set: { W: 1 } }], ["undo", {}], ["add_note", { text: "x" }], ["component", { id: "z", file: "parts/lid.turnery.json" }]] as const) {
      const denied = await t.user(name, input)
      expect(denied.ok, name).toBe(false)
      expect(denied.text, name).toMatch(/只读/)
    }
    expect(t.read(`${dir}/parts/lid.turnery.json`).params.W).toBe(20)
    expect((await t.user("get_state")).ok).toBe(true)
    // Looking doesn't count as work: no version, no pending save.
    expect(t.pending()).toBe(1)

    const back = await t.user("leave_preview")
    expect(back.ok, back.text).toBe(true)
    expect(t.engine.snapshot().active).toBe("/proj/box.turnery-asm.json")
    expect(t.engine.snapshot().history?.preview).toBeNull()
    expect(t.engine.snapshot().parts.some((p) => p.path.includes(".turnery/"))).toBe(false)
  })

  it("is left before a restore, and the restore then changes the real files", async () => {
    const t = await project()
    await t.agent("open_project", { path: "/proj" })
    await t.engine.turnEnded()
    const v1 = t.versions[0].id
    await t.agent("open_part", { path: "parts/lid.turnery.json" })
    await t.agent("set_params", { set: { W: 44 } })
    await t.user("preview_version", { version: v1 })
    const r = await t.user("restore_version", { version: v1 })
    expect(r.ok, r.text).toBe(true)
    expect(t.engine.snapshot().history?.preview).toBeNull()
    expect(t.read("/proj/parts/lid.turnery.json").params.W).toBe(20)
    expect(t.engine.snapshot().active).toBe("/proj/parts/lid.turnery.json")
  })
})
