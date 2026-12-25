import { beforeAll, describe, expect, it } from "vitest"
import { initNodeKernel } from "@/studio/kernel/node"
import { agentCommands, COMMANDS, inputJsonSchema } from "@/desktop/core/catalog"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine, normalizePartPath, notesPath, partName, type Screen } from "@/desktop/core/engine"
import type { CallContext, EngineEvent, PickInfo } from "@/desktop/core/protocol"
import { describeTreeChange } from "@/desktop/core/tree-diff"
import { memFiles } from "./mem-files"

/** A 60 × 40 × 10 block standing on XY, as a STEP file: the kernel's own export plays a vendor's board model. */
async function boardStep(w = 60, d = 40, h = 10) {
  const k = new DirectKernel()
  await k.rebuild({
    params: {},
    features: [
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w, h: d }] },
      { id: "e", op: "extrude", sketch: "s", distance: h },
    ],
  })
  const bytes = (await k.exportBody("step"))!
  k.dispose()
  return bytes
}

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/work" }
const USER: CallContext = { actor: "user" }
const PART = "/work/box.turnery.json"

async function boxEngine(screen?: Screen) {
  const mem = memFiles()
  const events: EngineEvent[] = []
  const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, screen: screen ? () => screen : undefined })
  engine.on((e) => events.push(e))
  const run = (name: string, input: unknown, ctx = AGENT) => engine.run(name, input, ctx)
  expect((await run("open_part", { path: "box", create: true })).ok).toBe(true)
  await run("set_params", { set: { L: 80, W: 50, H: 30, d: 8 } })
  await run("sketch", { id: "sk1", on: { plane: "XY" }, shapes: [{ type: "rect", w: "L", h: "W" }] })
  await run("extrude", { id: "ex1", sketch: "sk1", distance: "H" })
  const hole = await run("hole", { id: "h1", on: { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }, at: [[0, 0]], d: "d" })
  expect(hole.ok, hole.text).toBe(true)
  return { engine, run, events, ...mem }
}

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

describe("turnery: paths and catalog", () => {
  it("publishes loading and a preview before open resolves, then clears loading on success and failure", async () => {
    const mem = memFiles()
    const tree = { params: {}, features: [{ id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 12, h: 10 }] }, { id: "e", op: "extrude", sketch: "s", distance: 5 }] }
    await mem.files.write(PART, JSON.stringify(tree))
    let enter!: () => void
    let release!: () => void
    const entered = new Promise<void>((resolve) => { enter = resolve })
    const hold = new Promise<void>((resolve) => { release = resolve })
    class SlowKernel extends DirectKernel {
      override async rebuild(t: Parameters<DirectKernel["rebuild"]>[0]) {
        const r = await super.rebuild(t)
        engine.kernelPreview(await this.display())
        enter()
        await hold
        return r
      }
    }
    const kernel = new SlowKernel()
    const engine = new Engine({ kernel, files: mem.files })
    const opening = engine.openForUser(PART)
    await entered
    expect(engine.snapshot().loading?.path).toBe(PART)
    expect(engine.snapshot().active).toBe(PART)
    expect(engine.docState()?.preview?.mesh).toBeTruthy()
    expect(engine.docState()?.report).toBeNull()
    release()
    expect((await opening).ok).toBe(true)
    expect(engine.snapshot().loading).toBeNull()
    expect(engine.docState()?.preview).toBeUndefined()
    expect((await engine.openForUser("/work/missing.turnery.json")).ok).toBe(false)
    expect(engine.snapshot().active).toBe(PART)
    expect(engine.snapshot().loading).toBeNull()
    engine.dispose()
    kernel.dispose()
  })

  it("normalizes part paths and derives names", () => {
    expect(normalizePartPath("parts/box", "/work")).toBe("/work/parts/box.turnery.json")
    expect(normalizePartPath("/abs/x.json")).toBe("/abs/x.json")
    // `..` is left to the file system: after a symlinked folder it means the target's parent.
    expect(normalizePartPath("./parts/../box", "/work/")).toBe("/work/parts/../box.turnery.json")
    expect(normalizePartPath("/work//a/./b.json")).toBe("/work/a/b.json")
    expect(partName("/a/b/lid.turnery.json")).toBe("lid")
    expect(notesPath("/a/lid.turnery.json")).toBe("/a/lid.notes.json")
  })

  it("still opens parts and assemblies saved under the name the app had before (.arbor.json)", async () => {
    expect(partName("/a/b/lid.arbor.json")).toBe("lid")
    expect(partName("/a/pen.arbor-asm.json")).toBe("pen")
    expect(notesPath("/a/lid.arbor.json")).toBe("/a/lid.notes.json")
    expect(notesPath("/a/pen.arbor-asm.json")).toBe("/a/pen.asm.notes.json")
    expect(normalizePartPath("/work/lid.arbor.json")).toBe("/work/lid.arbor.json")
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const tree = { params: { L: 10 }, features: [{ id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: "L", h: 5 }] }, { id: "e", op: "extrude", sketch: "s", distance: 3 }] }
    await mem.files.write("/old/parts/base.arbor.json", JSON.stringify(tree))
    await mem.files.write("/old/old.arbor-asm.json", JSON.stringify({ params: {}, features: [{ id: "c1", op: "component", file: "parts/base.arbor.json", name: "base" }] }))
    const opened = await engine.run("open_project", { path: "/old" }, AGENT)
    expect(opened.ok, opened.text).toBe(true)
    expect(opened.text).toContain("old.arbor-asm.json")
    expect(opened.text).toContain("parts/base.arbor.json")
    // The assembly named after the folder opens, old ending or not, and edits go back to the same file.
    const state = await engine.run("get_state", {}, AGENT)
    expect(state.text).toContain("base")
    const part = await engine.run("open_part", { path: "/old/parts/base.arbor.json" }, AGENT)
    expect(part.ok, part.text).toBe(true)
    expect((await engine.run("set_params", { set: { L: 12 } }, AGENT)).ok).toBe(true)
    expect(JSON.parse((await mem.files.read("/old/parts/base.arbor.json"))!).params.L).toBe(12)
  })

  it("turns every command's input into a JSON schema, and keeps window-only commands from agents", () => {
    for (const c of COMMANDS) expect(inputJsonSchema(c).type).toBe("object")
    const names = agentCommands().map((c) => c.name)
    expect(names).toContain("extrude")
    expect(names).toContain("request_pick")
    expect(names).not.toContain("add_note")
    expect(names).not.toContain("look-in-browser")
  })

  it("keeps the tool list small: selectors once per tool under $defs, every $ref resolving", () => {
    let total = 0
    for (const c of agentCommands()) {
      const s = inputJsonSchema(c)
      const text = JSON.stringify(s)
      total += text.length
      const defs = (s.$defs ?? {}) as Record<string, unknown>
      for (const m of text.matchAll(/"\$ref":"#\/\$defs\/(\w+)"/g)) expect(defs[m[1]], `${c.name} → ${m[1]}`).toBeTruthy()
    }
    // Was ~236 000 characters with every selector inlined (set_tree alone ~100 000), then ~86 000 with
    // selectors under $defs. Now a selector's `not` only says "same fields", and anything else written
    // twice in one tool (a path's and a polyline's points, the two ends of a distance) is hoisted too.
    // (62 400 then; the three printing checks and 3MF added about 1 600, export's pictures — png and
    // svg, their view, style, explode and labels — about 750, the seam check / inspect seams about 550,
    // export's open / app options about 200, and template, open_package and a package's title about 750;
    // history and restore_version about 300; the library's three tools, library_search, library_insert
    // and library_save, about 600: their parameters are bare names and the explanations are in the tool
    // descriptions, which this doesn't count; the shared spaces' space_list, space_projects, space_open and
    // space_sync about 300, the window's choices for a sync left to a tool of its own; measure's point about
    // 150; list_projects and open_project's title and brief about 150.)
    expect(total).toBeLessThan(71_400)
    const byName = (n: string) => JSON.stringify(inputJsonSchema(agentCommands().find((c) => c.name === n)!)).length
    expect(byName("set_tree")).toBeLessThan(4_000)
    expect(byName("check")).toBeLessThan(11_000)
    const sketch = inputJsonSchema(agentCommands().find((c) => c.name === "sketch")!)
    expect(Object.keys(sketch.$defs as object)).toContain("Points")
    expect(JSON.stringify(sketch)).toContain("倒圆角的拐角")
    // Field descriptions survive (they are the agent's documentation).
    const fillet = JSON.stringify(inputJsonSchema(agentCommands().find((c) => c.name === "fillet")!))
    expect(fillet).toContain("沿这个方向最靠外的边")
    expect(fillet).toContain('"$ref":"#/$defs/EdgeSelector"')
    expect(fillet).toContain("字段和上面一样")
    expect(fillet).not.toMatch(/"not":\{[^}]*"properties"/)
  })

  it("still validates a whole tree strictly behind the short set_tree schema", async () => {
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const ctx: CallContext = { actor: "agent", session: "s", cwd: "/w" }
    await engine.run("open_part", { path: "t", create: true }, ctx)
    const bad = await engine.run("set_tree", { tree: { params: {}, features: [{ id: "e", op: "extrude", sketch: 3 }] } }, ctx)
    expect(bad.ok).toBe(false)
    expect(bad.text).toMatch(/tree\.features\.0/)
  })

  it("says how a tree changed in one line", () => {
    const a = { params: { W: 40 }, features: [{ id: "f1", op: "fillet" as const, name: "圆角", edges: {}, r: 2 }] }
    const b = { params: { W: 45, t: 2 }, features: [{ ...a.features[0], r: 3 }] }
    expect(describeTreeChange(a, b)).toBe("参数 W 40 → 45、+t = 2；改了 「圆角」（f1） 的 r")
  })
})

describe("turnery: the engine", () => {
  it("builds through tools, writes the file, and reports state", async () => {
    const { run, disk } = await boxEngine()
    const text = disk.get(PART) as string
    expect(JSON.parse(text).features.map((f: { id: string }) => f.id)).toEqual(["sk1", "ex1", "h1"])
    const state = await run("get_state", {})
    expect(state.text).toContain("80 × 50 × 30")
    expect(state.text).toContain("第 4 版")
  }, 30_000)

  it("keeps requirements on the part (the site's checklist), measured by the kernel on every rebuild", async () => {
    const { engine, run, disk } = await boxEngine()
    await run("check", {
      items: [
        { id: "size", said: "80×50×30", kind: "size", expect: [80, 50, 30] },
        { id: "hole", said: "⌀8 通孔", kind: "holes", faces: { kind: "cylinder" }, count: 1, d: 8 },
      ],
    })
    expect(JSON.parse(disk.get(PART) as string).checks).toHaveLength(2)
    expect(engine.docState(PART)!.report!.checks!.every((c) => c.pass)).toBe(true)
    // The person makes the box taller: the requirement is re-measured and no longer holds.
    await engine.run("set_params", { set: { H: 31 } }, USER)
    const size = engine.docState(PART)!.report!.checks!.find((c) => c.id === "size")!
    expect(size).toMatchObject({ pass: false, actual: "80 × 50 × 31" })
    const m = await run("measure", { a: { face: { normal: "+Z", extreme: "+Z" } }, b: { face: { normal: "-Z" } } })
    expect(m.text).toContain("平行面间距：31 mm")
  }, 30_000)

  it("only looking at a part leaves its file as someone laid it out: checking it again, measuring, inspecting", async () => {
    const { run, disk, files } = await boxEngine()
    const size = { id: "size", said: "80×50×30", kind: "size", expect: [80, 50, 30] }
    await run("check", { items: [size] })
    // As another tool or a person's editor may write it: its own spacing, and empty lists Turnery leaves out.
    const theirs = JSON.stringify({ paramNotes: {}, ...JSON.parse(disk.get(PART) as string) }, null, 4)
    const lib = "/work/lib.turnery.json"
    await files.write(lib, theirs)
    const asm = "/work/kit.turnery-asm.json"
    const kit = JSON.stringify({ params: {}, features: [{ id: "box", op: "component", file: "lib.turnery.json" }], checks: [], paramNotes: {} }, null, 4)
    await files.write(asm, kit)
    for (const [file, text] of [[lib, theirs], [asm, kit]]) {
      expect((await run("open_part", { path: file })).ok).toBe(true)
      for (const [name, input] of [
        ["check", {}],
        ["check", { remove: ["no-such-item"] }],
        ["inspect", { what: "tree" }],
        ["inspect", { what: "body" }],
        ["measure", { a: { face: { normal: "+Z", extreme: "+Z" } }, b: { face: { normal: "-Z" } } }],
        ["get_state", {}],
        ["export", { format: "step" }],
      ] as [string, Record<string, unknown>][]) {
        const r = await run(name, input)
        expect(r.ok, `${name}: ${r.text}`).toBe(true)
        expect(disk.get(file), `${name} wrote ${file}`).toBe(text)
      }
    }
    // The requirement it holds already, sent again, is nothing new; a different one is, and is kept.
    await run("open_part", { path: lib })
    const again = await run("check", { items: [size] })
    expect(again.text).toContain("80 × 50 × 30")
    expect(disk.get(lib)).toBe(theirs)
    expect((await run("undo", {})).text).toContain("没有可以撤销的改动")
    await run("check", { items: [{ ...size, expect: [80, 50, 31] }] })
    expect(JSON.parse(disk.get(lib) as string).checks[0].expect).toEqual([80, 50, 31])
  }, 30_000)

  it("checks again a part with shared parameters without writing it, and tells the window how it went", async () => {
    const { engine, run, disk, files, events } = await boxEngine()
    await files.write("/work/box.params.json", JSON.stringify({ params: { H: 30 }, notes: {} }))
    const own = JSON.parse(disk.get(PART) as string)
    delete own.params.H
    const text = JSON.stringify({ uses: "box.params.json", ...own, checks: [{ id: "size", said: "80×50×30", kind: "size", expect: [80, 50, 30] }] }, null, 4)
    const shared = "/work/shared.turnery.json"
    await files.write(shared, text)
    await run("open_part", { path: shared })
    const rev = engine.docState(shared)!.rev
    events.length = 0
    expect((await run("check", {})).text).toContain("80 × 50 × 30")
    expect(disk.get(shared)).toBe(text)
    expect(engine.docState(shared)!.rev).toBe(rev)
    const told = events.filter((e) => e.type === "doc").at(-1)
    expect(told && "doc" in told && told.doc.report?.checks?.[0]).toMatchObject({ pass: true })
  }, 30_000)

  it("tells the agent what the person and the file changed since its last call", async () => {
    const { engine, run, touch, disk } = await boxEngine()
    await engine.run("set_params", { set: { H: 40 } }, USER)
    const r1 = await run("inspect", { what: "body" })
    expect(r1.text).toMatch(/用户在窗口里：参数 H 30 → 40/)
    const again = await run("inspect", { what: "body" })
    expect(again.text).not.toContain("自你上次调用以来")

    const tree = JSON.parse(disk.get(PART) as string)
    tree.params.L = 100
    await touch(PART, JSON.stringify(tree))
    const r2 = await run("inspect", { what: "body" })
    expect(r2.text).toMatch(/文件被直接修改：参数 L 80 → 100/)
    expect(r2.text).toContain("100 × 50 × 40")
    // The engine doesn't write a file someone else just saved.
    expect(disk.get(PART)).toBe(JSON.stringify(tree))

    await touch(PART, "{ not json")
    await run("get_state", {})
    const s = engine.docState(PART)!
    expect(s.error).toMatch(/JSON/)
    expect(s.tree.params.L).toBe(100)
  }, 30_000)

  it("catches up with a save the watcher hasn't reported yet before running a command", async () => {
    const { run, disk } = await boxEngine()
    // Saved a moment ago, before the (debounced) watcher fired: the next command builds on it.
    const tree = JSON.parse(disk.get(PART) as string)
    tree.params.W = 60
    disk.set(PART, JSON.stringify(tree))
    const r = await run("set_params", { set: { H: 40 } })
    expect(r.text).toMatch(/文件被直接修改：参数 W 50 → 60/)
    expect(JSON.parse(disk.get(PART) as string).params).toMatchObject({ W: 60, H: 40 })
  }, 30_000)

  it("yields to a save made while a command runs: the file wins, the command's change is one undo away", async () => {
    const mem = memFiles()
    const direct = new DirectKernel()
    let during: (() => void) | null = null
    // The editor's save lands while the kernel rebuilds: after the command read the file, before it writes.
    const kernel = Object.assign(Object.create(direct) as DirectKernel, {
      rebuild: async (t: Parameters<DirectKernel["rebuild"]>[0]) => {
        during?.()
        during = null
        return direct.rebuild(t)
      },
    })
    const engine = new Engine({ kernel, files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    await run("open_part", { path: "box", create: true })
    await run("set_params", { set: { L: 80, t: 2 } })
    const theirs = { params: { L: 120, t: 2 }, features: [] }
    during = () => mem.disk.set(PART, JSON.stringify(theirs))
    const c = await run("set_params", { set: { t: 3 } })
    expect(c.ok).toBe(false)
    expect(c.text).toMatch(/文件被别人保存过/)
    expect(JSON.parse(mem.disk.get(PART) as string)).toEqual(theirs)
    expect(engine.docState(PART)!.tree.params).toEqual(theirs.params)
    await run("undo", {})
    expect(engine.docState(PART)!.tree.params).toEqual({ L: 80, t: 3 })
  }, 30_000)

  it("treats one file reached by different paths as one part", async () => {
    const { engine, run } = await boxEngine()
    await run("open_part", { path: "parts/../box.turnery.json" })
    expect(engine.snapshot().parts).toHaveLength(1)
  }, 30_000)

  it("undoes and redoes whoever made the change, and refuses a stale whole-tree write", async () => {
    const { engine, run } = await boxEngine()
    await engine.run("delete_feature", { id: "h1" }, USER)
    expect(engine.docState()!.tree.features).toHaveLength(2)
    const u = await run("undo", {})
    expect(u.text).toMatch(/已撤销：删了 「.+」（h1）/)
    expect(engine.docState()!.tree.features).toHaveLength(3)
    await run("redo", {})
    expect(engine.docState()!.tree.features).toHaveLength(2)
    const rev = engine.docState()!.rev
    const stale = await run("set_tree", { tree: { params: {}, features: [] }, base_rev: rev - 1 })
    expect(stale.ok).toBe(false)
    expect((await run("set_tree", { tree: { params: {}, features: [] }, base_rev: rev })).ok).toBe(true)
  }, 30_000)

  it("keeps notes the person pins, hands them to the agent with a verified selector", async () => {
    const { engine, run, disk } = await boxEngine()
    const [hash] = (await engine.kernelCall(PART, { op: "locate", kind: "face", selector: { normal: "+Z", extreme: "+Z" } })) as number[]
    const pick = (await engine.kernelCall(PART, { op: "pick", kind: "face", hash, point: [20, 10, 30] })) as PickInfo
    expect(pick.selector).toBeTruthy()
    await engine.run("add_note", { pick, text: "这里开一个 ⌀5 的孔" }, USER)
    expect(JSON.parse(disk.get("/work/box.notes.json") as string).notes).toHaveLength(1)

    const r = await run("inspect", { what: "body" })
    expect(r.text).toContain("◆ 用户在窗口里留了 1 条新备注：n1「这里开一个 ⌀5 的孔」")
    const notes = await run("get_notes", {})
    expect(notes.text).toContain("[备注 n1]")
    expect(notes.text).toContain("已验证只选中它的选择器")
    expect(notes.text).toContain("点击处的草图坐标 (20, 10)")
    await run("resolve_note", { id: "n1", reply: "已加 ⌀5 通孔" })
    expect(engine.docState()!.notes[0]).toMatchObject({ status: "resolved", reply: "已加 ⌀5 通孔" })
    expect((await run("get_notes", {})).text).toBe("没有未处理的备注。")

    // What the person does with notes shows in the activity list, and the agent hears about it.
    await engine.run("update_note", { id: "n1", status: "open" }, USER)
    const changes = engine.docState()!.changes.map((c) => `${c.actor}:${c.summary}`)
    expect(changes.slice(0, 3)).toEqual(["user:把备注 n1 标为未处理", "agent:处理完备注 n1：已加 ⌀5 通孔", "user:记下备注 n1「这里开一个 ⌀5 的孔」"])
    const told = await run("get_state", {})
    expect(told.text).toContain("备注有变化：用户把备注 n1 标为未处理")
    expect(told.text).not.toContain("模型被改过")
  }, 30_000)

  it("exports files, renders through the window, and waits for a pick", async () => {
    let asked: EngineEvent | undefined
    const screen: Screen = { look: async (req) => req.views.map((v) => `data:image/png;base64,${v}`) }
    const { engine, run, disk, events } = await boxEngine(screen)
    expect((await run("export", { path: "out/box.step" })).text).toMatch(/已导出 STEP/)
    expect((disk.get("/work/out/box.step") as Uint8Array).byteLength).toBeGreaterThan(1000)
    expect(disk.get("/work/out/box.py")).toBeUndefined()
    await run("export", { path: "box.py" })
    expect(disk.get("/work/box.py") as string).toContain("from build123d import")

    const look = await run("look", { views: ["iso", "top"] })
    expect(look.images).toHaveLength(2)

    const waiting = run("request_pick", { prompt: "点一下要开孔的面", kind: "face", timeout_sec: 5 })
    await new Promise((r) => setTimeout(r, 20))
    asked = events.findLast((e) => e.type === "pick")
    expect(asked && asked.type === "pick" && asked.request?.prompt).toBe("点一下要开孔的面")
    const [hash] = (await engine.kernelCall(PART, { op: "locate", kind: "face", selector: { normal: "-Y" } })) as number[]
    const info = (await engine.kernelCall(PART, { op: "pick", kind: "face", hash, point: [0, -25, 15] })) as PickInfo
    engine.answerPick((asked as Extract<EngineEvent, { type: "pick" }>).request!.id, { info, text: "前面这块" })
    const res = await waiting
    expect(res.ok).toBe(true)
    expect(res.text).toContain("朝前（-Y）")
    expect(res.text).toContain("用户补充：前面这块")
  }, 30_000)

  it("says the window shows the part only when someone can see it; an offscreen screen draws but takes no pick", async () => {
    const draw = async (req: { views: string[] }) => req.views.map((v) => `data:image/png;base64,${v}`)
    const shownText = /窗口已切到/
    expect((await (await boxEngine({ look: draw })).run("open_part", { path: "box" })).text).toMatch(shownText)
    // The app running headless: the window renders, nobody sees it.
    expect((await (await boxEngine({ look: draw, shown: () => false })).run("open_part", { path: "box" })).text).not.toMatch(shownText)
    // No app: a browser without a window draws (desktop/src/engine/offscreen.ts).
    const { run } = await boxEngine({ look: draw, offscreen: true })
    expect((await run("open_part", { path: "box" })).text).not.toMatch(shownText)
    expect((await run("look", { views: ["iso"] })).images).toHaveLength(1)
    const pick = await run("request_pick", { prompt: "点一下顶面", kind: "face", timeout_sec: 5 })
    expect(pick.ok).toBe(false)
    expect(pick.text).toContain("先打开 Turnery App")
  }, 30_000)

  it("exports STL of an O-ring: a whole torus, alone and as one part of several", async () => {
    // Revolving a full circle merges into one torus face with no edges; it used to mesh to nothing,
    // so the ring was invisible and every STL export failed with "WRITE STL FILE FAILED".
    const triangles = (stl: Uint8Array) => {
      const n = new DataView(stl.buffer, stl.byteOffset).getUint32(80, true)
      expect(stl.byteLength).toBe(84 + 50 * n)
      return n
    }
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    await run("open_part", { path: "ring", create: true })
    await run("sketch", { id: "sec", on: { plane: "XZ" }, shapes: [{ type: "circle", d: 1.9, center: [20, 5] }] })
    expect((await run("revolve", { id: "ring", sketch: "sec", axis: "Z" })).ok).toBe(true)
    const alone = await run("export", { path: "out/ring.stl" })
    expect(alone.text).toMatch(/已导出 STL/)
    const ring = triangles(mem.disk.get("/work/out/ring.stl") as Uint8Array)
    expect(ring).toBeGreaterThan(1000)
    // Fine enough to print, not millions of triangles for a 2 mm cord.
    expect(ring).toBeLessThan(100_000)

    await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 10, h: 10 }] })
    expect((await run("extrude", { id: "blk", sketch: "s", distance: 10, part: "块" })).ok).toBe(true)
    const both = await run("export", { path: "out/ring.stl" })
    expect(both.text).toMatch(/已导出 STL 到 \/work\/out\/ring\.zip/)
    const zip = mem.disk.get("/work/out/ring.zip") as Uint8Array
    const entries = new Map<string, Uint8Array>()
    for (let at = 0; new DataView(zip.buffer, zip.byteOffset).getUint32(at, true) === 0x04034b50; ) {
      const v = new DataView(zip.buffer, zip.byteOffset + at)
      const size = v.getUint32(18, true)
      const nameLen = v.getUint16(26, true)
      const start = at + 30 + nameLen + v.getUint16(28, true)
      entries.set(new TextDecoder().decode(zip.slice(at + 30, at + 30 + nameLen)), zip.slice(start, start + size))
      at = start + size
    }
    expect([...entries.keys()]).toEqual(["主体.stl", "块.stl"])
    expect(triangles(entries.get("主体.stl")!)).toBe(ring)
    expect(triangles(entries.get("块.stl")!)).toBe(12)
    // macOS's unzip ignores the UTF-8 flag and turns the names of files made on DOS (host 0) from code
    // page 437 into Latin-1, which APFS refuses ("Illegal byte sequence"). Made on Unix (host 3), the
    // bytes go through as they are; the Unix mode then has to be set too, or the files come out 000.
    const view = new DataView(zip.buffer, zip.byteOffset)
    const central: { host: number; flags: number; mode: number }[] = []
    for (let at = view.getUint32(zip.length - 6, true); view.getUint32(at, true) === 0x02014b50; ) {
      central.push({ host: view.getUint8(at + 5), flags: view.getUint16(at + 8, true), mode: view.getUint32(at + 38, true) >>> 16 })
      at += 46 + view.getUint16(at + 28, true) + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
    }
    expect(central).toEqual([0, 1].map(() => ({ host: 3, flags: 0x0800, mode: 0o100644 })))
  }, 30_000)

  it("refuses look without a window, and window-only commands from the agent", async () => {
    const { run } = await boxEngine()
    expect((await run("look", {})).text).toMatch(/先打开 Turnery App/)
    expect((await run("add_note", { pick: {}, text: "x" })).text).toMatch(/没有这个命令/)
  }, 30_000)
})

describe("turnery: importing STEP", () => {
  const CASE = "/work/case.turnery.json"

  /** An open-top case around the board: inside 61 × 41, floor at z = 0, walls t. The board sits 1 mm up. */
  async function caseEngine() {
    const mem = memFiles()
    await mem.files.write("/work/vendor/board.step", await boardStep())
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    await run("open_part", { path: "case", create: true })
    const imp = await run("import", { id: "board", name: "开发板", file: "vendor/board.step", at: [0, 0, 1] })
    expect(imp.ok, imp.text).toBe(true)
    expect(imp.text).toContain("参考体 vendor/board.step · 60 × 40 × 10")
    await run("set_params", { set: { gap: 0.5, t: 2, W: "60 + 2*gap + 2*t", D: "40 + 2*gap + 2*t" } })
    await run("sketch", { id: "s", on: { plane: "XY", offset: "-t" }, shapes: [{ type: "rect", w: "W", h: "D" }] })
    await run("extrude", { id: "e", sketch: "s", distance: "14 + t" })
    const shell = await run("shell", { id: "sh", open: { normal: "+Z", extreme: "+Z" }, t: "t" })
    expect(shell.ok, shell.text).toBe(true)
    return { engine, run, ...mem }
  }

  it("brings a board in as a reference body and checks the fit against it", async () => {
    const { engine, run } = await caseEngine()
    await run("check", {
      items: [
        { id: "gap", said: "四周留 0.5", kind: "clearance", ref: "board", min: 0.5 },
        { id: "fit", said: "不能碰到板", kind: "interference", ref: "board" },
      ],
    })
    const report = engine.docState(CASE)!.report!
    expect(report.refs).toEqual([{ id: "board", name: "开发板", size: [60, 40, 10] }])
    expect(report.checks!.map((c) => [c.id, c.pass, c.actual])).toEqual([
      ["gap", true, "最小间隙 0.5 mm"],
      ["fit", true, "最小间隙 0.5 mm"],
    ])
    // The board is shown, the case is what's exported.
    const display = (await engine.kernelCall(CASE, { op: "display" })) as { refs?: unknown[]; mesh: unknown }
    expect(display.refs).toHaveLength(1)
    expect(display.mesh).toBeTruthy()
    expect(engine.docState(CASE)!.report!.body!.size).toEqual([65, 45, 16])

    // A cavity too small for the board: they overlap, and the checks say by how much.
    await engine.run("set_params", { set: { gap: -1 } }, USER)
    const after = engine.docState(CASE)!.report!.checks!
    expect(after.every((c) => !c.pass)).toBe(true)
    expect(after[1].actual).toMatch(/^相交 [\d.]+ mm³$/)
  }, 60_000)

  it("cuts a pocket with an imported shape, and rebuilds when the file changes", async () => {
    const { engine, run, touch } = await caseEngine()
    const before = engine.docState(CASE)!.report!.body!.volume
    // A connector-sized block poking through the front wall, subtracted.
    await touch("/work/vendor/usb.step", await boardStep(9, 8, 3.5))
    const cut = await run("import", { id: "usb", file: "vendor/usb.step", mode: "cut", at: [0, -22, 4] })
    expect(cut.ok, cut.text).toBe(true)
    expect(engine.docState(CASE)!.report!.body!.volume).toBeLessThan(before)

    // A new version of the board file: rebuilt without anyone touching the tree.
    const rev = engine.docState(CASE)!.rev
    await touch("/work/vendor/board.step", await boardStep(70, 40, 10))
    await run("get_state", {})
    const s = engine.docState(CASE)!
    expect(s.rev).toBe(rev + 1)
    expect(s.changes[0]).toMatchObject({ actor: "file", summary: "board.step 更新了，已重建" })
    expect(s.report!.refs![0].size).toEqual([70, 40, 10])
  }, 60_000)

  it("lets the agent see a reference body before there is any part: where it is, and its own faces", async () => {
    const mem = memFiles()
    await mem.files.write("/work/board.step", await boardStep())
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    await run("open_part", { path: "case", create: true })
    await run("import", { id: "board", file: "board.step", at: [0, 0, 3] })
    const body = await run("inspect", { what: "body" })
    expect(body.text).toContain("参考体 board（导入1）：包围盒 X -30…30，Y -20…20，Z 3…13")
    const faces = await run("inspect", { what: "faces", faces: { of: "board", normal: "-Y" } })
    expect(faces.text).toMatch(/法向 -Y 中心\(0, -20, 8\) 来自 board/)
  }, 60_000)

  it("cuts every split part an imported solid reaches: what's exported is what's reported", async () => {
    const k = new DirectKernel()
    await k.setAssets([{ name: "cutter.step", bytes: await boardStep(20, 20, 20) }])
    const cube = [
      { id: "s", op: "sketch" as const, on: { plane: "XY" as const }, shapes: [{ type: "rect" as const, w: 20, h: 20 }] },
      { id: "e", op: "extrude" as const, sketch: "s", distance: 20 },
      { id: "sp", op: "split" as const, by: { plane: "XY" as const, offset: 10 }, parts: ["low", "high"] },
    ]
    // The right half of both parts goes.
    const r = await k.rebuild({ params: {}, features: [...cube, { id: "c", op: "import", file: "cutter.step", mode: "cut", at: [10, 0, 0] }] })
    expect(r.features.at(-1)!.state).toBe("ok")
    expect(r.body!.volume).toBeCloseTo(4000, 3)
    expect(r.parts!.map((p) => p.volume)).toEqual([2000, 2000])
    const exported = (await k.exportBody("step"))!
    const again = new DirectKernel()
    await again.setAssets([{ name: "x.step", bytes: exported }])
    const back = await again.rebuild({ params: {}, features: [{ id: "i", op: "import", file: "x.step", mode: "add" }] })
    expect(back.body!.volume).toBeCloseTo(4000, 3)
    // Adding an imported solid after a split: it must land on one part, as any added material.
    const add = await k.rebuild({ params: {}, features: [...cube, { id: "a", op: "import", file: "cutter.step", mode: "add", at: [0, 0, 20] }] })
    expect(add.features.at(-1)!).toMatchObject({ state: "ok", summary: expect.stringContaining("high") })
    k.dispose()
    again.dispose()
  }, 60_000)

  it("tells what's wrong with a missing file, and that a kernel without a project can't read files at all", async () => {
    const { run } = await caseEngine()
    const missing = await run("import", { id: "nope", file: "nope.step" })
    expect(missing.text).toMatch(/找不到 \/work\/nope\.step/)
    const web = new DirectKernel()
    const r = await web.rebuild({ params: {}, features: [{ id: "i", op: "import", file: "board.step" }] })
    expect(r.features[0].message).toMatch(/要在项目里打开这个零件/)
    web.dispose()
  }, 60_000)
})

describe("turnery: each part keeps its last build", () => {
  it("switches between parts without rebuilding them, and rebuilds one that was dropped to make room", async () => {
    const { KERNEL_SLOTS } = await import("@/desktop/core/direct-kernel")
    const mem = memFiles()
    const kernel = new DirectKernel()
    let rebuilds = 0
    const real = kernel.rebuild.bind(kernel)
    kernel.rebuild = async (t) => {
      rebuilds++
      return real(t)
    }
    const engine = new Engine({ kernel, files: mem.files })
    const ctx: CallContext = { actor: "agent", session: "s", cwd: "/w" }
    const run = (n: string, i: unknown) => engine.run(n, i, ctx)
    const names = Array.from({ length: KERNEL_SLOTS + 1 }, (_, i) => `p${i}`)
    for (const [i, n] of names.entries()) {
      await run("open_part", { path: n, create: true })
      await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 10 + i, h: 10 }] })
      await run("extrude", { id: "e", sketch: "s", distance: 5 })
    }
    // The last few parts are still built: going back to one doesn't rebuild it.
    let before = rebuilds
    const back = await run("open_part", { path: names[2] })
    expect(back.ok, back.text).toBe(true)
    const st = await run("get_state", {})
    expect(st.text).toMatch(/12 × 10 × 5 mm/)
    expect(rebuilds).toBe(before)
    // The first one was dropped (more parts than slots): it builds again, and comes out the same.
    before = rebuilds
    await run("open_part", { path: names[0] })
    const st0 = await run("get_state", {})
    expect(st0.text).toMatch(/10 × 10 × 5 mm/)
    expect(rebuilds).toBe(before + 1)
  })
})
