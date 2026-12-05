// The file format's revisions (studio/format.ts): every op, field and option added since revision 1 is
// registered, files from a newer format are refused and never written, and a file using only old
// things stays as it was.
import { readFileSync } from "node:fs"
import { beforeAll, describe, expect, it } from "vitest"
import { z } from "zod"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import { SharedFile } from "@/desktop/core/sources"
import type { CallContext } from "@/desktop/core/protocol"
import { FORMAT, SINCE, headerFor, headerOf, newerFormat, shapePaths, treeFileText, treeJsonSchema, usedPaths, withoutHeader } from "@/studio/format"
import baseline from "@/studio/format-baseline.json"
import { initNodeKernel } from "@/studio/kernel/node"
import { STARTERS } from "@/studio/starters"
import { memFiles } from "./mem-files"

const paramsPaths = () => shapePaths(z.toJSONSchema(SharedFile, { io: "input", unrepresentable: "any" })).map((p) => `params-file:${p}`)

describe("what the format can say", () => {
  it("has nothing new that isn't registered in SINCE", () => {
    const known = new Set([...baseline, ...Object.keys(SINCE)])
    const fresh = [...shapePaths(treeJsonSchema()), ...paramsPaths()].filter((p) => !known.has(p))
    // A new op, field or option: older versions can't read a file that uses it. Add each path to SINCE
    // in studio/format.ts with the next revision and the release that will ship it (docs/dev/file-format.md).
    // Never add to format-baseline.json: that is revision 1, as it was.
    expect(fresh, `Not registered in SINCE (studio/format.ts):\n${fresh.join("\n")}`).toEqual([])
  })

  it("registers only paths that exist, each with a revision above 1 and a release", () => {
    const now = new Set(shapePaths(treeJsonSchema()))
    for (const [path, s] of Object.entries(SINCE)) {
      expect(now.has(path), path).toBe(true)
      expect(s.rev).toBeGreaterThan(1)
      expect(s.app).toMatch(/^\d+\.\d+\.\d+$/)
    }
    expect(FORMAT).toBe(Math.max(1, ...Object.values(SINCE).map((s) => s.rev)))
  })

  it("names what a file uses the same way it names what the format has", () => {
    const all = new Set(shapePaths(treeJsonSchema()))
    const example = JSON.parse(readFileSync(new URL("../../../../templates/sensor-enclosure/enclosure.turnery.json", import.meta.url), "utf8"))
    for (const tree of [example, ...STARTERS.map((s) => s.tree)]) {
      const used = usedPaths(treeJsonSchema(), tree)
      expect(used.length).toBeGreaterThan(5)
      expect(used.filter((p) => !all.has(p))).toEqual([])
    }
    const used = usedPaths(treeJsonSchema(), example)
    expect(used).toContain("features[]<op=extrude>.distance")
    expect(used).toContain("features[]<op=sketch>.shapes[]<type=rect>")
    expect(used).toContain("#EdgeSelector.outer")
  })
})

describe("reading and writing files", () => {
  it("leaves a file that uses only revision-1 things without a header", () => {
    const tree = STARTERS[0].tree
    expect(treeFileText(tree)).toBe(`${JSON.stringify(tree, null, 2)}\n`)
  })

  it("gives a file that uses something newer the header naming its revision and release", () => {
    const since = { "features[]<op=extrude>.draft": { rev: 2, app: "0.30.0" }, "#EdgeSelector.outer": { rev: 3, app: "0.31.0" } }
    const plain = STARTERS.find((s) => s.id === "box-fillet-first")!.tree
    expect(headerFor(plain, since)).toBeNull()
    const drafted = { ...plain, features: plain.features.map((f) => (f.op === "extrude" ? { ...f, draft: 2 } : f)) }
    expect(headerFor(drafted, since)).toEqual({ format: 2, app: "0.30.0" })
    const example = JSON.parse(readFileSync(new URL("../../../../templates/sensor-enclosure/enclosure.turnery.json", import.meta.url), "utf8"))
    expect(headerFor(example, since)).toEqual({ format: 3, app: "0.31.0" })
  })

  it("refuses a file from a newer format and names the release it needs", () => {
    const raw = { turnery: { format: FORMAT + 1, app: "9.1.0" }, params: {}, features: [] }
    expect(headerOf(raw)).toEqual({ format: FORMAT + 1, app: "9.1.0" })
    expect(newerFormat(raw)).toMatch(/9\.1\.0/)
    expect(newerFormat({ turnery: { format: FORMAT }, params: {}, features: [] })).toBeNull()
    expect(newerFormat({ params: {}, features: [] })).toBeNull()
    expect(withoutHeader(raw)).toEqual({ params: {}, features: [] })
  })
})

describe("the engine and a file from a newer format", () => {
  const USER: CallContext = { actor: "user" }
  const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/w" }
  beforeAll(async () => {
    await initNodeKernel()
  }, 60_000)

  it("won't open it, won't build an assembly with it, and never writes it", async () => {
    const { files, disk } = memFiles()
    // Something this version doesn't know, as a newer one would write it.
    const newer = `${JSON.stringify({ turnery: { format: FORMAT + 1, app: "9.1.0" }, params: { L: 10 }, features: [{ id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: "L" }] }, { id: "w", op: "warp", amount: 3 }] }, null, 2)}\n`
    disk.set("/w/new.turnery.json", newer)
    disk.set("/w/a.turnery-asm.json", JSON.stringify({ params: {}, features: [{ id: "c", op: "component", file: "new.turnery.json" }] }))
    const engine = new Engine({ files, kernel: new DirectKernel() })
    const opened = await engine.run("open_part", { path: "/w/new.turnery.json" }, USER)
    expect(opened.ok).toBe(false)
    expect(opened.text).toMatch(/9\.1\.0/)
    const asm = await engine.run("open_part", { path: "a.turnery-asm.json" }, AGENT)
    expect(asm.text).toMatch(/9\.1\.0/)
    expect(disk.get("/w/new.turnery.json")).toBe(newer)
    engine.dispose()
  })

  it("won't edit an open part whose file a newer version saved over (a git pull, a synced folder)", async () => {
    const { files, disk, touch } = memFiles()
    disk.set("/w/p.turnery.json", JSON.stringify({ params: { L: 10, H: 5 }, features: [{ id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: "L" }] }, { id: "e", op: "extrude", sketch: "s", distance: "H" }] }))
    const engine = new Engine({ files, kernel: new DirectKernel() })
    expect((await engine.run("open_part", { path: "/w/p.turnery.json" }, USER)).ok).toBe(true)
    // One edit first, so there is something to undo.
    expect((await engine.run("set_params", { set: { H: 6 } }, USER)).ok).toBe(true)
    const mine = disk.get("/w/p.turnery.json") as string
    const newer = `${JSON.stringify({ turnery: { format: FORMAT + 1, app: "9.1.0" }, params: { L: 10, H: 5 }, features: [{ id: "w", op: "warp", amount: 3 }] }, null, 2)}\n`
    await touch("/w/p.turnery.json", newer)
    for (const [name, input] of [
      ["set_params", { set: { H: 8 } }],
      ["undo", {}],
      ["share_params", { file: "dims.params.json", create: true, move: ["L"] }],
      ["set_appearance", { color: "#ff0000" }],
    ] as const) {
      const r = await engine.run(name, input, USER)
      expect(r.ok, name).toBe(false)
      expect(r.text, name).toMatch(/9\.1\.0/)
    }
    expect((await engine.run("get_state", {}, USER)).text).toMatch(/9\.1\.0/)
    expect(disk.get("/w/p.turnery.json")).toBe(newer)
    expect(disk.has("/w/dims.params.json")).toBe(false)
    expect(engine.docState("/w/p.turnery.json")!.error).toMatch(/9\.1\.0/)
    // The file back as this version wrote it: editing works again, and the refused undo lost nothing
    // (the first undo takes back the file coming back, the second the edit from before).
    await touch("/w/p.turnery.json", mine)
    for (let i = 0; i < 2; i++) {
      const undo = await engine.run("undo", {}, USER)
      expect(undo.ok, undo.text).toBe(true)
    }
    expect(engine.docState("/w/p.turnery.json")!.tree.params.H).toBe(5)
    engine.dispose()
  }, 30_000)
})
