// The start page's projects: which folders are listed, what each says about itself, and whose picture is given out.
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync, renameSync } from "node:fs"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import type { ProjectHere, SpaceHere } from "@/desktop/core/protocol"
import { placesOf } from "@/desktop/ui/places"

let dir = ""
let home: typeof import("../../../../desktop/src/engine/home")
let projects: typeof import("../../../../desktop/src/engine/projects")

beforeAll(async () => {
  // Not under the system's temporary folder: projects there are scratch, and never listed.
  const base = path.resolve(import.meta.dirname, "../../../node_modules/.cache")
  mkdirSync(base, { recursive: true })
  dir = realpathSync(mkdtempSync(path.join(base, "turnery-projects-")))
  process.env.TURNERY_HOME = path.join(dir, "home")
  home = await import("../../../../desktop/src/engine/home")
  projects = await import("../../../../desktop/src/engine/projects")
})
afterAll(() => {
  delete process.env.TURNERY_HOME
  rmSync(dir, { recursive: true, force: true })
})

const project = (root: string, manifest?: object, files: Record<string, string> = {}) => {
  mkdirSync(root, { recursive: true })
  if (manifest) writeFileSync(path.join(root, "turnery-project.json"), JSON.stringify(manifest))
  for (const [f, text] of Object.entries(files)) writeFileSync(path.join(root, f), text)
  return root
}
const names = () => projects.projectsHere().map((p) => p.name)

describe("the projects of this computer", () => {
  it("lists the ones opened lately first, then the rest of Turnery's own folder; a deleted one goes and leaves its place", () => {
    const a = project(path.join(dir, "elsewhere/a"))
    const gone = project(path.join(dir, "elsewhere/gone"))
    const own = project(path.join(home.PROJECTS_DIR, "own"))
    project(path.join(home.PROJECTS_DIR, "older"))
    project(path.join(home.PROJECTS_DIR, ".hidden"))
    for (const p of [a, gone, own]) home.addRecentProject(p)
    expect(names()).toEqual(["own", "gone", "a", "older"])
    expect(projects.projectsHere().map((p) => typeof p.openedAt)).toEqual(["number", "number", "number", "undefined"])
    rmSync(gone, { recursive: true })
    expect(names()).toEqual(["own", "a", "older"])
    home.addRecentProject(a)
    expect(names()).toEqual(["a", "own", "older"])
    expect(home.readRecentProjects()).not.toContain(gone)
  })

  it("takes one off the list without touching its folder, until it is put back or opened again", () => {
    const own = path.join(home.PROJECTS_DIR, "own")
    const older = path.join(home.PROJECTS_DIR, "older")
    home.hideProject(own, true)
    home.hideProject(older, true)
    expect(names()).toEqual(["a"])
    home.hideProject(older, false)
    expect(names()).toEqual(["a", "older"])
    home.addRecentProject(own)
    expect(names()).toEqual(["own", "a", "older"])
  })

  it("says what the manifest says, with its picture; one outside the project, or not a picture, is left out", () => {
    const root = project(path.join(dir, "elsewhere/lamp"), { name: "台灯", description: "可调角度", cover: "pics.png" }, { "pics.png": "PNG" })
    const lamp = projects.describeProject(root)
    expect(lamp).toMatchObject({ name: "lamp", title: "台灯", description: "可调角度" })
    const url = new URL(lamp.cover!)
    expect(projects.coverAt(url, [root])).toBe(path.join(root, "pics.png"))
    // Only of a project the page lists.
    expect(projects.coverAt(url, [])).toBeNull()
    writeFileSync(path.join(dir, "secret.png"), "not yours")
    symlinkSync(path.join(dir, "secret.png"), path.join(root, "link.png"))
    for (const cover of ["../../secret.png", "link.png", "turnery-project.json", "missing.png"]) expect(projects.describeProject(project(root, { cover })).cover, cover).toBeUndefined()
    // Not named, but there.
    writeFileSync(path.join(root, "cover.png"), "PNG")
    expect(projects.coverAt(new URL(projects.describeProject(project(root, {})).cover!), [root])).toBe(path.join(root, "cover.png"))
    expect(readFileSync(path.join(dir, "secret.png"), "utf8")).toBe("not yours")
  })
})

describe("temporary projects", () => {
  it("stay marked when opened again, until they are kept", () => {
    const p = project(path.join(dir, "elsewhere/temp"))
    home.addRecentProject(p)
    home.markTemporary(p, true)
    home.addRecentProject(p)
    expect(projects.projectsHere().find((x) => x.root === p)).toMatchObject({ temporary: true, openedAt: expect.any(Number) })
    home.markTemporary(p, false)
    expect(projects.projectsHere().find((x) => x.root === p)?.temporary).toBeUndefined()
  })

  it("in the Trash leave nothing to a new project in the same place", () => {
    const p = project(path.join(dir, "elsewhere/again"))
    home.addRecentProject(p)
    home.markTemporary(p, true)
    home.forgetProject(p)
    home.addRecentProject(p)
    expect(projects.projectsHere().find((x) => x.root === p)?.temporary).toBeUndefined()
  })

  it("moved somewhere else, are kept there and still listed as opened lately", () => {
    const from = project(path.join(dir, "elsewhere/temp2"))
    home.addRecentProject(from)
    home.markTemporary(from, true)
    home.addRecent(path.join(from, "a.turnery.json"))
    const to = path.join(dir, "elsewhere/kept")
    renameSync(from, to)
    home.followMovedProject(from, to)
    expect(projects.projectsHere()[0]).toMatchObject({ root: to })
    expect(projects.projectsHere()[0].temporary).toBeUndefined()
    expect(home.readRecent()[0]).toBe(path.join(to, "a.turnery.json"))
    expect(home.readRecentProjects()).not.toContain(from)
  })
})

describe("the start page's places", () => {
  const p = (root: string, more: Partial<ProjectHere> = {}): ProjectHere => ({ root, name: root.slice(1), ...more })
  const space = (id: string, projects: ProjectHere[]): SpaceHere => ({ id, name: id, readOnly: false, dir: "/", missing: false, own: true, include: [], projects, checkedAt: null, offline: false })

  it("puts a space's project in its space only, and in what was opened lately with its space named", () => {
    const cup = p("/cup", { title: "马克杯" })
    expect(placesOf([p("/new", { temporary: true, openedAt: 9 }), p("/box")], []).places.map((x) => [x.id, x.items.length])).toEqual([["temporary", 1], ["local", 1]])
    const { places, lately } = placesOf([p("/cup", { openedAt: 5 }), p("/box", { openedAt: null }), p("/old")], [space("acme/cad", [cup]), space("acme/none", [])])
    expect(places.map((x) => [x.id, x.items.map((i) => i.root)])).toEqual([
      ["local", ["/box", "/old"]],
      ["acme/cad", ["/cup"]],
      ["acme/none", []],
    ])
    expect(lately).toMatchObject([{ root: "/cup", title: "马克杯", openedAt: 5, space: { id: "acme/cad" } }, { root: "/box" }])
  })
})
