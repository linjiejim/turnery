// The engine's side of the component library, against a library kept in memory: saving a part, putting a
// component in an assembly (copied once into lib/), standard parts, a newer version in the library, and
// the warning before an update overwrites changes made in the project.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import { describe as describeEntry, matches, PREVIEW_FILE, type LibraryFile, type LibraryList, type LibraryPort, type LibraryStatus, type LibraryChanges } from "@/desktop/core/library"
import { HistoryBusy, type HistoryPort } from "@/desktop/core/history-port"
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
const bytes = (t: string): LibraryFile["data"] => new TextEncoder().encode(t)

/** A library in memory: components by folder name. */
function fakeLibrary() {
  const parts = new Map<string, { main: string; files: LibraryFile[]; preview: Uint8Array | null }>()
  const entryOf = (name: string) => {
    const c = parts.get(name)!
    return describeEntry(name, c.main, c.preview ? [...c.files, { path: PREVIEW_FILE, data: c.preview }] : c.files, { id: `local:${name}`, library: "/lib" })
  }
  const port: LibraryPort = {
    async search({ query, category }) {
      const all = await Promise.all([...parts.keys()].map(entryOf))
      return all.filter((e) => matches(e, query) && (!category || e.category === category))
    },
    async get(id) {
      const name = id.replace(/^local:/, "")
      return parts.has(name) ? entryOf(name) : null
    },
    async read(id) {
      const name = id.replace(/^local:/, "")
      const c = parts.get(name)
      return c ? { entry: await entryOf(name), files: c.files } : null
    },
    async preview(id) {
      return parts.get(id.replace(/^local:/, ""))?.preview ?? null
    },
    async save(input) {
      let name = input.name
      for (let n = 2; parts.has(name); n++) name = `${input.name}-${n}`
      parts.set(name, { main: input.main, files: input.files, preview: input.preview ?? null })
      return entryOf(name)
    },
    async places() {
      return [{ path: "/lib", label: "lib", local: true }]
    },
    async addFolder() {
      return true
    },
  }
  return { port, parts }
}

const PNG = "data:image/png;base64,iVBORw0KGgo="

async function setup(withScreen = false, history?: HistoryPort) {
  const mem = memFiles()
  const library = fakeLibrary()
  const looks: number[] = []
  const screen = withScreen ? () => ({ look: async () => (looks.push(1), [PNG]) }) : undefined
  const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, library: library.port, screen, history })
  const put = (p: string, v: unknown) => mem.files.write(p, json(v))
  await put("/proj/p.params.json", { params: { W: 20 } })
  await put("/proj/parts/motor.turnery.json", { uses: "../p.params.json", params: { T: 2 }, features: box("W"), info: { title: "N20 电机", category: "电机" } })
  await put("/proj/main.turnery-asm.json", { params: {}, features: [] })
  await put("/other/main.turnery-asm.json", { params: {}, features: [] })
  const agent = (name: string, input: unknown = {}) => engine.run(name, input, AGENT)
  const user = (name: string, input: unknown = {}, part?: string) => engine.run(name, input, part ? { ...USER, part } : USER)
  const read = (p: string) => {
    const v = mem.disk.get(p)!
    return JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v))
  }
  return { ...mem, ...library, engine, put, agent, user, read, looks }
}

describe("saving to the library", () => {
  it("saves a part with its info, shared parameters written in, and no picture without a window", async () => {
    const t = await setup()
    const r = await t.agent("library_save", { path: "parts/motor.turnery.json", category: "驱动", tags: ["6V"] })
    expect(r.ok, r.text).toBe(true)
    const c = t.parts.get("N20 电机")!
    expect(c.main).toBe("N20 电机.turnery.json")
    const tree = JSON.parse(new TextDecoder().decode(c.files[0].data))
    expect(tree.uses).toBeUndefined()
    expect(tree.params).toEqual({ T: 2, W: 20 })
    expect(tree.info).toEqual({ title: "N20 电机", category: "驱动", tags: ["6V"] })
    expect(c.preview).toBeNull()
    // The project's own file is as it was.
    expect(t.read("/proj/parts/motor.turnery.json").uses).toBe("../p.params.json")
  })

  it("makes a picture of a file that isn't open, and leaves the window as it was", async () => {
    const t = await setup(true)
    await t.agent("open_project", { path: "/proj" })
    const before = t.engine.snapshot().parts.map((p) => p.path)
    const r = await t.user("library_store", { path: "/proj/parts/motor.turnery.json", title: "电机" })
    expect(r.ok, r.text).toBe(true)
    expect(t.looks.length).toBe(1)
    expect(t.parts.get("电机")!.preview!.length).toBeGreaterThan(0)
    expect(t.engine.snapshot().parts.map((p) => p.path)).toEqual(before)
  })

  it("refuses what isn't a part or assembly", async () => {
    const t = await setup()
    expect((await t.agent("library_save", { path: "p.params.json" })).ok).toBe(false)
  })
})

describe("putting a component in an assembly", () => {
  async function stored() {
    const t = await setup()
    await t.agent("library_save", { path: "parts/motor.turnery.json" })
    await t.agent("open_part", { path: "/proj/main.turnery-asm.json" })
    return t
  }

  it("copies it into lib/ with where it came from, and adds a component at the origin", async () => {
    const t = await stored()
    const r = await t.agent("library_insert", { id: "local:N20 电机" })
    expect(r.ok, r.text).toBe(true)
    expect([...t.disk.keys()].filter((k) => k.startsWith("/proj/lib/"))).toEqual(["/proj/lib/N20 电机/N20 电机.turnery.json", "/proj/lib/N20 电机/.turnery-origin.json"])
    const origin = t.read("/proj/lib/N20 电机/.turnery-origin.json")
    expect(origin.title).toBe("N20 电机")
    expect(origin.library.id).toBe("local:N20 电机")
    expect(origin.library.hash).toBe((await t.port.get("local:N20 电机"))!.hash)
    const f = t.read("/proj/main.turnery-asm.json").features[0]
    expect(f).toMatchObject({ op: "component", file: "lib/N20 电机/N20 电机.turnery.json", name: "N20 电机" })
    expect(f.at).toBeUndefined()
  })

  it("copies the same component only once, and a changed one beside it", async () => {
    const t = await stored()
    await t.agent("library_insert", { id: "local:N20 电机" })
    const again = await t.agent("library_insert", { id: "local:N20 电机", name: "右电机" })
    expect(again.ok, again.text).toBe(true)
    expect([...t.disk.keys()].filter((k) => k.endsWith(".turnery.json") && k.startsWith("/proj/lib/"))).toHaveLength(1)
    const features = t.read("/proj/main.turnery-asm.json").features
    expect(features.map((x: { name: string }) => x.name)).toEqual(["N20 电机", "右电机"])
    expect(features[1].file).toBe(features[0].file)
    // The library has a new version: it is another copy, the old one stays.
    const c = t.parts.get("N20 电机")!
    c.files = [{ ...c.files[0], data: bytes(json({ params: { T: 3 }, features: box(9) })) }]
    await t.agent("library_insert", { id: "local:N20 电机" })
    expect([...t.disk.keys()].filter((k) => k.endsWith(".turnery.json") && k.startsWith("/proj/lib/")).sort()).toEqual(["/proj/lib/N20 电机-2/N20 电机.turnery.json", "/proj/lib/N20 电机/N20 电机.turnery.json"])
  })

  it("needs an assembly, and says when the library has no such component", async () => {
    const t = await stored()
    expect((await t.agent("library_insert", { id: "local:none" })).text).toMatch(/local:none/)
    await t.agent("open_part", { path: "/proj/parts/motor.turnery.json" })
    expect((await t.agent("library_insert", { id: "local:N20 电机" })).ok).toBe(false)
  })

  it("places a standard part from its size, and says what is missing", async () => {
    const t = await stored()
    expect((await t.agent("library_insert", { id: "std:screw" })).ok).toBe(false)
    expect((await t.agent("library_insert", { id: "std:screw", standard: { size: "M3" } })).text).toMatch(/length|长度/)
    expect((await t.agent("library_insert", { id: "std:screw", standard: { size: "M99", length: 8 } })).ok).toBe(false)
    const ok = await t.agent("library_insert", { id: "std:screw", standard: { size: "M3", length: 8 } })
    expect(ok.ok, ok.text).toBe(true)
    expect((await t.agent("library_insert", { id: "std:nut", standard: { size: "M3" } })).ok).toBe(true)
    const features = t.read("/proj/main.turnery-asm.json").features
    expect(features[0].standard).toEqual({ type: "screw", size: "M3", head: "socket", length: 8 })
    expect(features[1].standard).toEqual({ type: "nut", size: "M3" })
    expect([...t.disk.keys()].some((k) => k.startsWith("/proj/lib/"))).toBe(false)
  })

  it("lists the library for the window and the agent, standard parts among them", async () => {
    const t = await stored()
    const list = JSON.parse((await t.user("library_list", { query: "n20" })).text) as LibraryList
    expect(list.items.map((i) => i.id)).toEqual(["local:N20 电机"])
    const all = JSON.parse((await t.user("library_list", {})).text) as LibraryList
    expect(all.items.map((i) => i.kind)).toEqual(["standard", "standard", "standard", "standard", "part"])
    expect(all.categories).toEqual(["电机"])
    expect((await t.agent("library_search", { category: "standard", query: "nut" })).text).toContain("std:nut")
    expect((await t.agent("library_search", { query: "电机" })).text).toContain("local:N20 电机")
    expect((await t.agent("library_search", { query: "没有的东西" })).ok).toBe(true)
    const pic = await t.user("library_preview", { id: "local:N20 电机" })
    expect(JSON.parse(pic.text).image).toBeNull()
  })
})

describe("a newer version in the library", () => {
  async function inserted(history?: HistoryPort) {
    const t = await setup(false, history)
    await t.agent("library_save", { path: "parts/motor.turnery.json" })
    await t.agent("open_part", { path: "/proj/main.turnery-asm.json" })
    await t.agent("library_insert", { id: "local:N20 电机" })
    const status = async () => (JSON.parse((await t.user("library_status", {}, "/proj/main.turnery-asm.json")).text) as LibraryStatus).items
    const newVersion = (w: number) => {
      const c = t.parts.get("N20 电机")!
      c.files = [{ ...c.files[0], data: bytes(json({ params: { T: w, W: 20 }, features: box("W") })) }]
    }
    return { ...t, status, newVersion }
  }

  it("is flagged on the component's row, and not before the library changes", async () => {
    const t = await inserted()
    expect(await t.status()).toMatchObject([{ name: "N20 电机", dir: "lib/N20 电机", outdated: false, missing: false }])
    t.newVersion(5)
    expect(await t.status()).toMatchObject([{ outdated: true }])
    t.parts.delete("N20 电机")
    expect(await t.status()).toMatchObject([{ outdated: false, missing: true }])
  })

  it("shows the differences first and overwrites the copy only when asked, then is up to date", async () => {
    const t = await inserted()
    t.newVersion(5)
    const file = "lib/N20 电机/N20 电机.turnery.json"
    const look = JSON.parse((await t.user("library_update", { file }, "/proj/main.turnery-asm.json")).text) as LibraryChanges
    expect(look).toMatchObject({ dir: "lib/N20 电机", title: "N20 电机", modified: false, same: false })
    expect(look.lines.join("\n")).toMatch(/T/)
    expect(t.read("/proj/lib/N20 电机/N20 电机.turnery.json").params.T).toBe(2)
    const done = await t.user("library_update", { file, apply: true }, "/proj/main.turnery-asm.json")
    expect(done.ok, done.text).toBe(true)
    expect(t.read("/proj/lib/N20 电机/N20 电机.turnery.json").params.T).toBe(5)
    expect(await t.status()).toMatchObject([{ outdated: false }])
  })

  it("notices changes made to the copy in the project before an update overwrites them", async () => {
    const t = await inserted()
    const file = "lib/N20 电机/N20 电机.turnery.json"
    const probe = async () => (JSON.parse((await t.user("library_update", { file }, "/proj/main.turnery-asm.json")).text) as LibraryChanges).modified
    expect(await probe()).toBe(false)
    const own = t.read("/proj/lib/N20 电机/N20 电机.turnery.json")
    await t.put("/proj/lib/N20 电机/N20 电机.turnery.json", { ...own, params: { ...own.params, T: 9 } })
    expect(await probe()).toBe(true)
    // A file the person adds beside the copy isn't a change to it.
    await t.put("/proj/lib/N20 电机/notes.json", { a: 1 })
    t.newVersion(5)
    await t.user("library_update", { file, apply: true }, "/proj/main.turnery-asm.json")
    expect(await probe()).toBe(false)
  })

  it("saves the project as a version before an update overwrites the copy, and touches nothing when it can't", async () => {
    const saved: string[] = []
    let busy = false
    const history: HistoryPort = {
      async checkpoint(_root, input) {
        if (busy) throw new HistoryBusy()
        saved.push(input.message)
        return null
      },
      version: async () => null,
      list: async () => [],
      read: async () => null,
      files: async () => null,
    }
    const t = await inserted(history)
    const file = "lib/N20 电机/N20 电机.turnery.json"
    const own = t.read("/proj/lib/N20 电机/N20 电机.turnery.json")
    await t.put("/proj/lib/N20 电机/N20 电机.turnery.json", { ...own, params: { ...own.params, T: 9 } })
    t.newVersion(5)
    busy = true
    const refused = await t.user("library_update", { file, apply: true }, "/proj/main.turnery-asm.json")
    expect(refused.ok).toBe(false)
    expect(t.read("/proj/lib/N20 电机/N20 电机.turnery.json").params.T).toBe(9)
    busy = false
    saved.length = 0
    const done = await t.user("library_update", { file, apply: true }, "/proj/main.turnery-asm.json")
    expect(done.ok, done.text).toBe(true)
    expect(saved[0]).toMatch(/lib\/N20 电机/)
    expect(t.read("/proj/lib/N20 电机/N20 电机.turnery.json").params.T).toBe(5)
  })

  it("is not asked of a part that didn't come from the library", async () => {
    const t = await inserted()
    await t.agent("component", { id: "z", file: "parts/motor.turnery.json" })
    expect((await t.status()).map((i) => i.name)).toEqual(["N20 电机"])
    expect((await t.user("library_update", { file: "parts/motor.turnery.json" }, "/proj/main.turnery-asm.json")).ok).toBe(false)
  })
})

describe("without a library", () => {
  it("says the library is only in the desktop app", async () => {
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const r = await engine.run("library_search", {}, AGENT)
    expect(r.ok).toBe(false)
    expect(engine.snapshot().library).toBeUndefined()
  })
})
