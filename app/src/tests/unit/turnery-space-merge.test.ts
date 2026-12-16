// Shared spaces (#175), the rules that need neither git nor the network: which files a space carries, what
// a fetched project may hold before any of it is written, and the three-way merge by file.
import { describe, expect, it } from "vitest"
import { copyNameFor, includePattern, isSpaceFile, merge3, nameProblem, sameJson, screen, spaceRulesOf, type TreeFiles } from "@/desktop/core/space"
import { treeFileText } from "@/studio/format"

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
