// Shared spaces (#175), the rules that need neither git nor the network: which files a space carries, what
// a fetched project may hold before any of it is written, and the three-way merge by file.
import { describe, expect, it } from "vitest"
import { copyNameFor, includePattern, isSpaceFile, merge3, nameProblem, sameJson, screen, spaceRulesOf, type TreeFiles } from "@/desktop/core/space"
import { treeFileText } from "@/studio/format"
import { mergeable, mergeFile, type MergeItem } from "@/desktop/core/space-merge"

const blob = (oid: string) => ({ oid, mode: "100644", type: "blob" })
const files = (o: Record<string, string>): TreeFiles => new Map(Object.entries(o).map(([p, oid]) => [p, blob(oid)]))

describe("which files a space carries", () => {
  it("the history's files and Markdown, never hidden ones, exports or another tool's", () => {
    expect(isSpaceFile("box.turnery-asm.json")).toBe(true)
    expect(isSpaceFile("parts/lid.turnery.json")).toBe(true)
    expect(isSpaceFile("parts/board.step")).toBe(true)
    expect(isSpaceFile("turnery-project.json")).toBe(true)
    expect(isSpaceFile(".turnery-origin.json")).toBe(true)
    expect(isSpaceFile(".turnery/history.git/HEAD")).toBe(false)
    expect(isSpaceFile(".hidden/a.turnery.json")).toBe(false)
    expect(isSpaceFile("exports/box.stl")).toBe(false)
    expect(isSpaceFile("node_modules/x/a.turnery.json")).toBe(false)
    expect(isSpaceFile("README.md")).toBe(true)
    expect(isSpaceFile("docs/notes.MD")).toBe(true)
    expect(isSpaceFile("exports/notes.md")).toBe(false)
    expect(isSpaceFile("run.sh")).toBe(false)
  })

  it("what the space's rules add, by file name; never a hidden file or one in exports, whatever they say (#182)", () => {
    const rules = spaceRulesOf(JSON.stringify({ name: "Acme", include: ["*.py", "Make?ile", " *.SH ", "../x", ".env", "*", "a/b.py", 3] }))
    expect(rules.include).toEqual(["*.py", "Make?ile", "*.SH"])
    expect(isSpaceFile("gen/make_wall.py", rules)).toBe(true)
    expect(isSpaceFile("build.sh", rules)).toBe(true)
    expect(isSpaceFile("Makefile", rules)).toBe(true)
    expect(isSpaceFile("make_wall.pyc", rules)).toBe(false)
    expect(isSpaceFile("run.bat", rules)).toBe(false)
    expect(isSpaceFile(".env.py", rules)).toBe(false)
    expect(isSpaceFile(".venv/lib/x.py", rules)).toBe(false)
    expect(isSpaceFile("exports/gen.py", rules)).toBe(false)
    expect(isSpaceFile("node_modules/x/gen.py", rules)).toBe(false)
    // A pattern is a file name: no paths, no hidden names, not everything.
    for (const bad of ["", " ", "*", "**", "?", "a/b", "a\\b", ".env"]) expect(includePattern(bad), bad).toBeNull()
    expect(includePattern(" *.py ")).toBe("*.py")
    // Nothing readable: no rules.
    for (const text of [null, "", "{", "[]", JSON.stringify({ include: "*.py" })]) expect(spaceRulesOf(text).include).toEqual([])
  })

  it("names every system takes", () => {
    for (const bad of ["CON", "aux.txt", "lpt1", "a.", "a ", "a:b", "a|b", "a\tb", `a${String.fromCharCode(1)}b`, "..", ""]) expect(nameProblem(bad), bad).not.toBeNull()
    for (const ok of ["lid", "盖子", "a.b", "control"]) expect(nameProblem(ok), ok).toBeNull()
  })
})

describe("what a fetched project may hold", () => {
  it("refuses links, submodules, bad names, names that differ only in case, and files too big", () => {
    const tree: TreeFiles = new Map([
      ["a.turnery.json", blob("1")],
      ["link.turnery.json", { oid: "2", mode: "120000", type: "blob" }],
      ["sub", { oid: "3", mode: "160000", type: "commit" }],
      ["CON.turnery.json", blob("4")],
      ["parts/Lid.turnery.json", blob("5")],
      ["parts/lid.turnery.json", blob("6")],
      ["big.step", blob("7")],
      ["run.sh", blob("8")],
    ])
    const s = screen(tree, new Map([["big.step", 60 * 1024 * 1024]]))
    expect(s.problems.join("\n")).toMatch(/link\.turnery\.json: symbolic link/)
    expect(s.problems.join("\n")).toMatch(/sub: submodule/)
    expect(s.problems.join("\n")).toMatch(/CON\.turnery\.json: reserved on Windows/)
    expect(s.problems.join("\n")).toMatch(/only in case/)
    expect(s.problems.join("\n")).toMatch(/big\.step: over 50 MB/)
    // Not Turnery's: left in the space as it is, never written here.
    expect(s.skipped).toEqual(["run.sh"])
    expect(s.files.has("run.sh")).toBe(false)
    // Unless the space's rules take it.
    expect(screen(tree, new Map(), spaceRulesOf('{"include":["*.sh"]}')).files.has("run.sh")).toBe(true)
  })

  it("passes a clean project", () => {
    const s = screen(files({ "box.turnery-asm.json": "1", "parts/lid.turnery.json": "2", "notes.md": "3", "gen.py": "4" }))
    expect(s.problems).toEqual([])
    expect([...s.files.keys()]).toEqual(["box.turnery-asm.json", "parts/lid.turnery.json", "notes.md"])
    expect(s.skipped).toEqual(["gen.py"])
  })
})

describe("the three-way merge by file", () => {
  const base = files({ "a.turnery.json": "a0", "b.turnery.json": "b0", "c.turnery.json": "c0" })

  it("takes the side that changed a file; the same change on both sides is no conflict", () => {
    const theirs = files({ "a.turnery.json": "a1", "b.turnery.json": "b0", "c.turnery.json": "c2", "new.turnery.json": "n" })
    const mine = files({ "a.turnery.json": "a0", "b.turnery.json": "b1", "c.turnery.json": "c2" })
    const r = merge3(base, theirs, mine)
    expect(r.conflicts).toEqual([])
    expect(Object.fromEntries([...r.merged].map(([p, e]) => [p, e.oid]))).toEqual({ "a.turnery.json": "a1", "b.turnery.json": "b1", "c.turnery.json": "c2", "new.turnery.json": "n" })
  })

  it("a deletion on one side goes through when the other side left the file alone", () => {
    const r = merge3(base, files({ "b.turnery.json": "b0", "c.turnery.json": "c0" }), files({ "a.turnery.json": "a0", "b.turnery.json": "b0" }))
    expect(r.conflicts).toEqual([])
    expect([...r.merged.keys()]).toEqual(["b.turnery.json"])
  })

  it("stops at a file both changed differently, and at a change against a deletion", () => {
    const theirs = files({ "a.turnery.json": "a1", "c.turnery.json": "c1" })
    const mine = files({ "a.turnery.json": "a2", "b.turnery.json": "b2" })
    const r = merge3(base, theirs, mine)
    expect(r.conflicts).toEqual([
      { path: "a.turnery.json", kind: "both" },
      { path: "b.turnery.json", kind: "gone-there" },
      { path: "c.turnery.json", kind: "gone-here" },
    ])
    // Nothing is guessed for them.
    expect(r.merged.has("a.turnery.json")).toBe(false)
  })

  it("follows the person's choice; keeping both puts theirs under the name and mine beside it", () => {
    const theirs = files({ "a.turnery.json": "a1", "b.turnery.json": "b0", "c.turnery.json": "c1" })
    const mine = files({ "a.turnery.json": "a2", "b.turnery.json": "b0", "c.turnery.json": "c2" })
    const r = merge3(base, theirs, mine, { resolve: { "a.turnery.json": "both", "c.turnery.json": "mine" }, tag: "jim" })
    expect(r.conflicts).toEqual([])
    expect(r.merged.get("a.turnery.json")?.oid).toBe("a1")
    expect(r.merged.get("a (jim).turnery.json")?.oid).toBe("a2")
    expect(r.copies).toEqual({ "a.turnery.json": "a (jim).turnery.json" })
    expect(r.merged.get("c.turnery.json")?.oid).toBe("c2")
  })

  it("leaves files too big to carry as the space has them", () => {
    const r = merge3(files({ "big.step": "x0" }), files({ "big.step": "x1" }), files({}), { keep: new Set(["big.step"]) })
    expect(r.conflicts).toEqual([])
    expect(r.merged.get("big.step")?.oid).toBe("x1")
  })

  it("names a kept copy so it is free, keeping the kind of file", () => {
    const taken = new Set(["parts/lid (jim).turnery.json"])
    expect(copyNameFor("parts/lid.turnery.json", "jim", taken)).toBe("parts/lid (jim 2).turnery.json")
    expect(copyNameFor("box.turnery-asm.json", "jim", new Set())).toBe("box (jim).turnery-asm.json")
    expect(copyNameFor("board.step", "a/b", new Set())).toBe("board (ab).step")
  })
})

describe("a JSON file laid out differently", () => {
  const enc = (v: unknown, space?: number) => new TextEncoder().encode(JSON.stringify(v, null, space))
  const model = { features: [{ id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: "W", h: 10 }] }], params: { W: 20 } }

  it("holds the same when only the layout or the key order differs", () => {
    expect(sameJson("a.turnery.json", enc(model), enc({ params: { W: 20 }, features: model.features }, 2))).toBe(true)
    expect(sameJson("notes.json", enc({ a: 1, b: [1, 2] }), enc({ b: [1, 2], a: 1 }, 2))).toBe(true)
  })

  it("a model file as Turnery writes it back holds the same as the one it read", () => {
    const written = new TextEncoder().encode(treeFileText({ params: { W: 20 }, features: model.features } as never))
    expect(sameJson("parts/lid.turnery.json", enc(model), written)).toBe(true)
  })

  it("differs when what it holds differs, and never for a file that isn't JSON", () => {
    expect(sameJson("a.turnery.json", enc(model), enc({ ...model, params: { W: 21 } }))).toBe(false)
    expect(sameJson("notes.json", enc({ b: [1, 2] }), enc({ b: [2, 1] }))).toBe(false)
    expect(sameJson("a.turnery.json", new TextEncoder().encode("{"), new TextEncoder().encode("{"))).toBe(false)
  })
})

describe("merging Turnery's files by what they hold (#176)", () => {
  const text = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
  const sk = { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: "W", h: 10 }] }
  const box = { id: "box", op: "extrude", sketch: "sk", distance: 5 }
  const fillet = { id: "round", op: "fillet", name: "圆角", edges: { dir: "+Z" }, r: 1 }
  const chamfer = { id: "bevel", op: "chamfer", edges: { dir: "-Z" }, d: 0.5 }
  const base = { params: { W: 20, H: 5 }, features: [sk, box] }
  const merged = (r: ReturnType<typeof mergeFile>) => {
    expect(r.kind, JSON.stringify(r)).toBe("merged")
    return JSON.parse((r as { text: string }).text) as { params: Record<string, unknown>; features: { id: string }[]; checks?: { id: string }[]; info?: Record<string, unknown> }
  }

  it("a parameter changed here and a step added there both come through, in Turnery's own layout", () => {
    const r = mergeFile("a.turnery.json", text(base), text({ ...base, params: { W: 25, H: 5 } }), text({ ...base, features: [sk, box, fillet] }))
    const out = merged(r)
    expect(out.params).toEqual({ W: 25, H: 5 })
    expect(out.features.map((f) => f.id)).toEqual(["sk", "box", "round"])
    expect((r as { text: string }).text).toBe(treeFileText(JSON.parse((r as { text: string }).text)))
    expect((r as { items: MergeItem[] }).items.map((i) => [i.key, i.clash])).toEqual([
      ["param:W", false],
      ["feature:round", false],
    ])
  })

  it("the same parameter changed both ways waits for a choice, and the choice is taken item by item", () => {
    const mine = text({ ...base, params: { W: 25, H: 5 }, features: [sk, box, chamfer] })
    const theirs = text({ ...base, params: { W: 30, H: 5 }, features: [sk, box, fillet] })
    const r = mergeFile("a.turnery.json", text(base), mine, theirs)
    expect(r.kind).toBe("conflict")
    const items = (r as { items: MergeItem[] }).items
    expect(items.find((i) => i.key === "param:W")).toMatchObject({ kind: "param", name: "W", base: "20", mine: "25", theirs: "30", clash: true })
    expect(items.filter((i) => i.clash).map((i) => i.key)).toEqual(["param:W"])
    const out = merged(mergeFile("a.turnery.json", text(base), mine, theirs, { "param:W": "theirs" }))
    expect(out.params.W).toBe(30)
    // Both new steps are kept, this machine's first, the space's after what precedes it there.
    expect(out.features.map((f) => f.id)).toEqual(["sk", "box", "bevel", "round"])
  })

  it("a parameter removed on one side while a step of the other uses it merges here: the rebuild is what catches it", () => {
    const usesH = { id: "lip", op: "extrude", sketch: "sk", distance: "H" }
    const out = merged(mergeFile("a.turnery.json", text(base), text({ ...base, params: { W: 20 } }), text({ ...base, features: [sk, box, usesH] })))
    expect(out.params).toEqual({ W: 20 })
    expect(out.features.map((f) => f.id)).toEqual(["sk", "box", "lip"])
  })

  it("the same step changed both ways clashes; the steps reordered both ways clash; one side's order is kept", () => {
    const b = { params: {}, features: [sk, box, fillet, chamfer] }
    const r = mergeFile("a.turnery.json", text(b), text({ ...b, features: [sk, box, { ...fillet, r: 2 }, chamfer] }), text({ ...b, features: [sk, box, { ...fillet, r: 3 }, chamfer] }))
    expect(r.kind === "conflict" && r.items.find((i) => i.clash)).toMatchObject({ key: "feature:round", kind: "feature", name: "圆角 · round" })
    const moved = merged(mergeFile("a.turnery.json", text(b), text({ ...b, features: [sk, box, chamfer, fillet] }), text({ ...b, params: { W: 1 } })))
    expect(moved.features.map((f) => f.id)).toEqual(["sk", "box", "bevel", "round"])
    const both = mergeFile("a.turnery.json", text(b), text({ ...b, features: [sk, box, chamfer, fillet] }), text({ ...b, features: [sk, chamfer, box, fillet] }))
    expect(both.kind === "conflict" && both.items.find((i) => i.clash)?.key).toBe("order:features")
    expect(merged(mergeFile("a.turnery.json", text(b), text({ ...b, features: [sk, box, chamfer, fillet] }), text({ ...b, features: [sk, chamfer, box, fillet] }), { "order:features": "theirs" })).features.map((f) => f.id)).toEqual(["sk", "bevel", "box", "round"])
  })

  it("requirements by id, the part info field by field, and both sides adding the same file", () => {
    const size = { id: "size", kind: "size", said: "80 宽", expect: [80, 50, 30] }
    const b = { ...base, info: { material: "PLA" } }
    const out = merged(mergeFile("a.turnery.json", text(b), text({ ...b, info: { material: "PETG" } }), text({ ...b, info: { material: "PLA", supplier: "Acme" }, checks: [size] })))
    expect(out.info).toEqual({ material: "PETG", supplier: "Acme" })
    expect(out.checks?.map((c) => c.id)).toEqual(["size"])
    // No file to start from: what both added the same is no clash, what they added differently is.
    const added = mergeFile("p.params.json", null, text({ params: { W: 1, T: 2 } }), text({ params: { W: 1, T: 3 } }))
    expect(added.kind === "conflict" && added.items.filter((i) => i.clash).map((i) => i.key)).toEqual(["param:T"])
  })

  it("a shared parameter file by name, written the way Turnery writes one", () => {
    const r = mergeFile("box.params.json", text({ params: { W: 1, T: 2 } }), text({ params: { W: 5, T: 2 }, paramNotes: { W: "宽" } }), text({ params: { W: 1, T: 2, D: 9 } }))
    expect(r.kind === "merged" && r.text).toBe(text({ params: { W: 5, T: 2, D: 9 }, paramNotes: { W: "宽" } }))
  })

  it("a file from a newer Turnery, or one it can't read, is chosen whole", () => {
    const newer = { turnery: { format: 99, app: "9.0.0" }, ...base }
    expect(mergeFile("a.turnery.json", text(base), text(base), text(newer))).toEqual({ kind: "newer", format: 99, app: "9.0.0" })
    expect(mergeFile("a.turnery.json", text(base), "{", text(base)).kind).toBe("opaque")
    expect(mergeFile("board.step", "a", "b", "c").kind).toBe("opaque")
    expect(mergeable("parts/lid.turnery.json") && mergeable("lid.notes.json") && mergeable("x.params.json") && !mergeable("turnery-project.json")).toBe(true)
  })

  it("notes: everyone's are kept, the later change of one note wins, numbers two machines both gave out are made unique", () => {
    const note = (id: string, n: number, extra: Record<string, unknown> = {}) => ({ id, n, kind: "part", text: id, what: "", where: "", facts: "", origins: [], point: [0, 0, 0], selector: null, sketch: null, status: "open", createdAt: n * 10, ...extra })
    const b = { next: 3, notes: [note("n1", 1), note("n2", 2)] }
    const mine = { next: 4, notes: [note("n1", 1, { status: "resolved", statusAt: 100, statusBy: "jim" }), note("n2", 2), note("n3-aaaa", 3, { author: "jim", createdAt: 50 })] }
    const theirs = { next: 4, notes: [note("n1", 1, { status: "open", text: "改一下", editedAt: 200 }), note("n3-bbbb", 3, { author: "ann", createdAt: 60 })] }
    const r = mergeFile("box.notes.json", text(b), text(mine), text(theirs))
    expect(r.kind).toBe("merged")
    const out = JSON.parse((r as { text: string }).text) as { next: number; notes: { id: string; n: number; text: string; status: string }[] }
    // n1: both changed it, theirs later. n2: removed there, untouched here: removed.
    expect(out.notes.map((n) => [n.id, n.n])).toEqual([
      ["n1", 1],
      ["n3-aaaa", 3],
      ["n3-bbbb", 4],
    ])
    expect(out.notes[0]).toMatchObject({ text: "改一下", status: "open" })
    expect(out.next).toBe(5)
  })
})
