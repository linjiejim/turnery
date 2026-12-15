// The left panel's trees: files by real folder, what a scan finds (empty folders too, up to its limits),
// the structure's groups, and which rows of a long list are drawn.
import { describe, expect, it } from "vitest"
import { SCAN_DEPTH, SCAN_MAX_FILES, scanProject, visibleFolders, type ScanCache } from "@/desktop/core/project"
import type { ProjectFile } from "@/desktop/core/protocol"
import { buildTree, canDropOn, defaultOpen, relativeTo, targetFolders, within } from "@/desktop/ui/file-tree"
import type { Instance } from "@/desktop/ui/parts-sidebar"
import { buildStructure, groupsOf } from "@/desktop/ui/structure-tree"
import { WINDOW_FROM, windowOf } from "@/desktop/ui/windowed"
import { memFiles } from "./mem-files"

const file = (folder: string, name: string, kind: ProjectFile["kind"] = "part"): ProjectFile => ({ path: `/p/${folder ? `${folder}/` : ""}${name}.turnery.json`, name, folder, kind, features: 1, open: false, openNotes: 0 })
const names = (rows: ReturnType<typeof buildTree>) => rows.map((r) => `${"  ".repeat(r.depth)}${r.kind === "folder" ? `${r.name}/${r.open ? "" : "(folded)"} ${r.count}` : r.kind === "file" ? r.file.name : "+"}`)

describe("the file tree", () => {
  const files = [file("", "b-part"), file("", "main", "assembly"), file("", "a-part"), file("parts", "lid"), file("parts/deep", "screw"), file("archive", "old"), file("zeta", "z")]

  it("lists each level as assemblies, then folders (the archive last of them), then parts, each by name", () => {
    expect(names(buildTree(files, ["parts", "parts/deep", "archive", "zeta", "empty"]))).toEqual([
      "main",
      "empty/ 0",
      "parts/ 2",
      "  deep/(folded) 1",
      "  lid",
      "zeta/ 1",
      "  z",
      "archive/(folded) 1",
      "a-part",
      "b-part",
    ])
  })

  it("opens the first level and folds the deeper ones and the archive, unless the person said otherwise", () => {
    expect(defaultOpen("parts")).toBe(true)
    expect(defaultOpen("parts/deep")).toBe(false)
    expect(defaultOpen("archive")).toBe(false)
    expect(defaultOpen("归档")).toBe(false)
    const rows = buildTree(files, ["parts", "parts/deep", "archive"], { open: { "parts/deep": true, parts: false, archive: true } })
    expect(names(rows)).toEqual(["main", "parts/(folded) 2", "zeta/ 1", "  z", "archive/ 1", "  old", "a-part", "b-part"])
    expect(rows.filter((r) => r.kind === "file").map((r) => (r.kind === "file" ? r.file.name : ""))).toContain("old")
    expect(rows.some((r) => r.kind === "file" && r.file.name === "lid")).toBe(false)
  })

  it("keeps a file's folder even when the folder list leaves it out", () => {
    expect(names(buildTree([file("x/y", "a")], [], { open: { "x/y": true } }))).toEqual(["x/ 1", "  y/ 1", "    a"])
  })

  it("a search keeps what matches, opens the folders holding it (the archive too), and shows the contents of a folder that matches by name", () => {
    const rows = buildTree(files, ["parts", "parts/deep", "archive", "empty"], { match: (f) => f.name === "screw" })
    expect(names(rows)).toEqual(["parts/ 1", "  deep/ 1", "    screw"])
    const byFolder = buildTree(files, ["parts", "parts/deep", "archive"], { match: () => false, matchFolder: (_p, n) => n === "archive" })
    expect(names(byFolder)).toEqual(["archive/ 1", "  old"])
  })

  it("puts the field for a new folder in its folder, and opens that folder", () => {
    const rows = buildTree(files, ["parts", "parts/deep"], { creating: "parts/deep" })
    expect(names(rows)).toContain("    +")
    expect(names(buildTree(files, [], { creating: "" }))).toContain("+")
  })

  it("names a folder to move back to relative to the project, so a deep project's long paths stay in the command's limit", () => {
    const root = `/${"deep/".repeat(60)}proj`
    expect(relativeTo(root, root)).toBe("")
    expect(relativeTo(root, `${root}/parts/sub`)).toBe("parts/sub")
    expect(relativeTo(root, `${root}x/parts`)).toBe(`${root}x/parts`)
    expect(relativeTo(null, "/a/b")).toBe("/a/b")
  })

  it("lets things be dropped where something would change, never a folder into itself", () => {
    const move = (path: string, folder = false) => ({ path, folder, parent: path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "" })
    expect(canDropOn("archive", [move("parts/lid.turnery.json")])).toBe(true)
    expect(canDropOn("parts", [move("parts/lid.turnery.json")])).toBe(false)
    expect(canDropOn("", [move("parts/lid.turnery.json")])).toBe(true)
    expect(canDropOn("parts/deep", [move("parts", true)])).toBe(false)
    expect(canDropOn("parts", [move("parts", true)])).toBe(false)
    expect(canDropOn("partsx", [move("parts", true)])).toBe(true)
    expect(within("parts", "parts/deep")).toBe(true)
    expect(within("parts", "partsx")).toBe(false)
    expect(targetFolders(["parts/deep", "archive"], files)).toEqual(["", "parts", "parts/deep", "zeta", "archive"])
  })
})

describe("scanning folders", () => {
  const tree = JSON.stringify({ params: {}, features: [] })

  it("lists every folder, the empty ones too, and leaves out hidden ones", async () => {
    const { files, disk } = memFiles()
    disk.set("/p/a.turnery-asm.json", tree)
    disk.set("/p/parts/x.turnery.json", tree)
    disk.set("/p/images/pic.png", "")
    disk.set("/p/empty/.folder", "")
    disk.set("/p/.git/config", "")
    const scan = await scanProject(files, "/p", new Map() as ScanCache)
    expect([...scan.folders].sort()).toEqual(["empty", "images", "parts"])
  })

  it("shows only model paths and new destinations in the tree, search and Move to", async () => {
    const { files, disk } = memFiles()
    for (const name of ["empty/.folder", "tools/__pycache__/a.pyc", "box.asm.notes/n1.png", "parts/lid.notes/n1.png", "view/image.png", "parts/shared.params.json", "new/deep/.folder"]) disk.set(`/p/${name}`, "")
    disk.set("/p/parts/lid.turnery.json", tree)
    disk.set("/p/tools/nested/old.arbor-asm.json", tree)
    disk.set("/p/other/broken.turnery.json", "{")
    const scan = await scanProject(files, "/p", new Map())
    const folders = visibleFolders(scan, new Set(["/p/new/deep", "/p/gone", "/else/empty"]))
    expect([...folders].sort()).toEqual(["new", "new/deep", "other", "parts", "tools", "tools/nested"])
    const models = scan.entries.map((e) => ({ ...e, open: false, openNotes: 0 }))
    expect(targetFolders(folders, models)).toEqual(["", "new", "new/deep", "other", "parts", "tools", "tools/nested"])
    expect(buildTree(models, folders, { match: () => false, matchFolder: (path) => path.includes("notes") })).toEqual([])
    expect(names(buildTree(models, folders))).toContain("  broken")
  })

  it("reads eight levels down and up to two thousand files", async () => {
    const { files, disk } = memFiles()
    const deep = (n: number) => Array.from({ length: n }, (_, i) => `d${i}`).join("/")
    disk.set(`/p/${deep(SCAN_DEPTH)}/ok.turnery.json`, tree)
    disk.set(`/p/${deep(SCAN_DEPTH + 1)}/too-deep.turnery.json`, tree)
    expect(SCAN_DEPTH).toBe(8)
    const a = await scanProject(files, "/p", new Map())
    expect(a.entries.map((e) => e.name)).toEqual(["ok"])
    for (let i = 0; i < SCAN_MAX_FILES + 50; i++) disk.set(`/p/bulk/f${String(i).padStart(4, "0")}.turnery.json`, tree)
    const b = await scanProject(files, "/p", new Map())
    expect(b.entries).toHaveLength(SCAN_MAX_FILES)
    expect(b.truncated).toBe(true)
  })
})

describe("the structure's groups", () => {
  const item = (name: string, index: number): Instance => ({ name, id: `c${index}`, file: "", index })
  const parts = [item("盖", 0), item("风扇组/风筒/前半", 1), item("风扇组/风筒/后半", 2), item("风扇组/叶片#1", 3), item("风扇组/叶片#2", 4), item("螺钉#1", 5)]

  it("makes a group of each level a name has", () => {
    expect(groupsOf("风扇组/风筒/前半")).toEqual(["风扇组", "风扇组/风筒"])
    expect(groupsOf("螺钉#1")).toEqual([])
    const rows = buildStructure(parts, {}, false)
    expect(rows.map((r) => (r.kind === "group" ? `${r.depth}:${r.label}(${r.items.length})` : `${r.depth}:${r.item.name.slice(r.lead)}`))).toEqual(["0:盖", "0:风扇组(4)", "1:风筒(2)", "2:前半", "2:后半", "1:叶片#1", "1:叶片#2", "0:螺钉#1"])
  })

  it("hides what is in a closed group, and shows everything while searching", () => {
    const closed = buildStructure(parts, { 风扇组: false }, false)
    expect(closed.map((r) => r.key)).toEqual(["i:盖", "g:风扇组", "i:螺钉#1"])
    const inner = buildStructure(parts, { "风扇组/风筒": false }, false)
    expect(inner.map((r) => r.key)).toEqual(["i:盖", "g:风扇组", "g:风扇组/风筒", "i:风扇组/叶片#1", "i:风扇组/叶片#2", "i:螺钉#1"])
    expect(buildStructure(parts, { 风扇组: false }, true)).toHaveLength(parts.length + 2)
  })

  it("folds the deeper groups of a long list to begin with", () => {
    const many = Array.from({ length: 80 }, (_, i) => item(`组${i % 2}/子/零件${i}`, i))
    const rows = buildStructure(many, {}, false)
    expect(rows.map((r) => r.kind)).toEqual(["group", "group", "group", "group"])
    expect(buildStructure(many, { "组0/子": true }, false).filter((r) => r.kind === "item")).toHaveLength(40)
  })
})

describe("windowing a long list", () => {
  it("draws everything up to a few hundred rows, a screenful and a margin beyond", () => {
    expect(windowOf(WINDOW_FROM, 32, 0, 600)).toEqual({ start: 0, end: WINDOW_FROM, before: 0, after: 0, on: false })
    const w = windowOf(5000, 32, 32 * 1000, 640)
    expect(w.on).toBe(true)
    expect(w.start).toBe(990)
    expect(w.end).toBe(1030)
    expect(w.before).toBe(990 * 32)
    expect(w.after).toBe((5000 - 1030) * 32)
    expect(windowOf(5000, 32, 32 * 4990, 640).end).toBe(5000)
  })
})
