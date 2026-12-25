// A conversation on the start page (desktop/src/main/start-chat.ts): where the project its agent makes goes.
import { mkdirSync, mkdtempSync, existsSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeEach, describe, expect, it } from "vitest"
import { clearWorkDirs, freeDir, opensProject, placeCall, runInStart, startLine, workDir, type StartChat } from "../../../../desktop/src/main/start-chat"
import { projectSkeleton } from "@/desktop/core/project"
import type { CallContext, CommandResult } from "@/desktop/core/protocol"

const top = realpathSync(mkdtempSync(path.join(os.tmpdir(), "turnery-start-")))
afterAll(() => rmSync(top, { recursive: true, force: true }))
let projects = ""
let n = 0
beforeEach(() => {
  projects = path.join(top, `projects-${++n}`)
  mkdirSync(projects)
})
const has = (name: string, file = "a.turnery.json") => {
  mkdirSync(path.join(projects, name), { recursive: true })
  writeFileSync(path.join(projects, name, file), "{}")
}
const place = (command: string, input: Record<string, unknown>, here: string | null = null) => placeCall({ base: projects }, projects, here, command, input)

describe("a new project from the start page", () => {
  it("goes where the person said, under the name the agent gave", () => {
    const c = place("open_project", { path: "planter", create: true, title: "阳台育苗架" })
    expect(c.input).toEqual({ path: path.join(projects, "planter"), create: true, title: "阳台育苗架" })
    expect(c.created).toBe(path.join(projects, "planter"))
    expect(c.note).toBeUndefined()
  })

  it("gets a number instead of opening the one that has the name", () => {
    has("planter")
    has("planter 2")
    const c = place("open_project", { path: "planter", create: true })
    expect(c.input.path).toBe(path.join(projects, "planter 3"))
    expect(c.note).toContain("planter 3")
    // A folder with nothing in it but what the Finder leaves is free.
    mkdirSync(path.join(projects, "box"))
    writeFileSync(path.join(projects, "box", ".DS_Store"), "")
    expect(freeDir(projects, "box")).toBe(path.join(projects, "box"))
    // A file has the name: taken.
    writeFileSync(path.join(projects, "note"), "")
    expect(freeDir(projects, "note")).toBe(path.join(projects, "note 2"))
  })

  it("is meant again when the agent asks for the one this window has", () => {
    has("planter")
    const here = path.join(projects, "planter")
    expect(place("open_project", { path: "planter", create: true }, here).input.path).toBe(here)
    expect(place("open_project", { path: here, create: true }, here).input.path).toBe(here)
  })

  it("can't climb out of the folder by its name; a full path is taken as it is", () => {
    expect(place("open_project", { path: "../../etc/pen", create: true }).input.path).toBe(path.join(projects, "pen"))
    expect(place("open_project", { path: "a/b/pen", create: true }).input.path).toBe(path.join(projects, "pen"))
    expect(place("open_project", { path: path.join(top, "desk", "pen"), create: true }).input.path).toBe(path.join(top, "desk", "pen"))
  })

  it("comes from a template or a package the same way", () => {
    has("snap-box")
    expect(place("template", { id: "snap-box" }).input.into).toBe(path.join(projects, "snap-box 2"))
    expect(place("template", {}).input).toEqual({})
    expect(place("open_package", { path: "/x/Lamp.turnery" }).input.into).toBe(path.join(projects, "Lamp"))
  })

  it("a part on its own gets a folder of its own", () => {
    const c = place("open_part", { path: "coaster.turnery.json", create: true })
    expect(c.input.path).toBe(path.join(projects, "coaster", "coaster.turnery.json"))
    expect(c.part).toEqual({ dir: path.join(projects, "coaster"), title: "coaster", entry: "coaster.turnery.json" })
  })
})

describe("names once there is a project", () => {
  it("are taken from it, with its own name in front or without", () => {
    has("planter", "parts/x".replace("/", "-"))
    const here = path.join(projects, "planter")
    expect(place("open_part", { path: "parts/leg.turnery.json", create: true }, here)).toMatchObject({ cwd: here, input: { path: "parts/leg.turnery.json" } })
    expect(place("open_part", { path: "planter/parts/leg.turnery.json", create: true }, here).input.path).toBe(path.join(here, "parts/leg.turnery.json"))
  })

  it("the name the agent gave still means the project when it was made with a number", () => {
    has("pen")
    const here = path.join(projects, "pen 2")
    const sk = projectSkeleton(here)
    has("pen 2", path.basename(sk.assembly))
    const call = (command: string, input: Record<string, unknown>, at = here) => placeCall({ base: projects, renamed: { asked: "pen", dir: here } }, projects, at, command, input).input
    expect(call("open_part", { path: "pen/parts/cap", create: true }).path).toBe(path.join(here, "parts/cap"))
    // Its main assembly was named after the folder it got.
    expect(call("open_part", { path: "parts/cap", context: "pen/pen.turnery-asm.json" })).toEqual({ path: "parts/cap", context: sk.assembly })
    expect(call("open_part", { path: "pen.turnery-asm.json" }).path).toBe(sk.assembly)
    expect(call("open_part", { path: "pen 2.turnery-asm.json" }).path).toBe("pen 2.turnery-asm.json")
    // A part of that name is a part of that name, not the one that happens to be called like the folder.
    has("pen 2", "pen 2.turnery.json")
    expect(call("open_part", { path: "pen.turnery.json", create: true }).path).toBe("pen.turnery.json")
    // In another project the name means nothing special.
    has("lamp")
    expect(call("open_part", { path: "pen/parts/cap" }, path.join(projects, "lamp")).path).toBe("pen/parts/cap")
  })

  it("the project's own name alone is the project, another's the one beside it", () => {
    for (const n of ["pen", "pen 2", "tank"]) has(n)
    const here = path.join(projects, "pen 2")
    const open = (name: string, at = here) => opensProject({ base: projects, renamed: { asked: "pen", dir: here } }, projects, at, "open_project", { path: name })
    expect(open("pen 2")).toBe(here)
    expect(open("pen")).toBe(here)
    expect(open("tank")).toBe(path.join(projects, "tank"))
    // Beside the project that is open, before the place new ones go to.
    const shared = path.join(top, `shared-${n}`)
    for (const x of ["pen", "tank"]) mkdirSync(path.join(shared, x), { recursive: true })
    expect(open("tank", path.join(shared, "pen"))).toBe(path.join(shared, "tank"))
    expect(open("pen", path.join(projects, "pen"))).toBe(path.join(projects, "pen"))
  })

  it("says which project a call opens, to look for the window that has it", () => {
    has("tank")
    const opens = (command: string, input: unknown) => opensProject({ base: projects }, projects, null, command, input)
    expect(opens("open_project", { path: "tank" })).toBe(path.join(projects, "tank"))
    expect(opens("open_project", { path: "/x/tank" })).toBe("/x/tank")
    expect(opens("open_project", { path: "tank", create: true })).toBeNull()
    expect(opens("open_part", { path: "tank/a" })).toBeNull()
  })

  it("an earlier project is found by name among this computer's", () => {
    has("tank")
    expect(placeCall({ base: path.join(top, "elsewhere") }, projects, null, "open_project", { path: "tank" }).cwd).toBe(projects)
  })
})

describe("running a call", () => {
  const start = (): StartChat => ({ dir: top, base: projects, space: null, place: { kind: "temporary" } })
  const ctx: CallContext = { actor: "agent", session: "s" }
  const engine = (open: string | null, run: (command: string, input: Record<string, unknown>, ctx: CallContext) => CommandResult) => {
    const e = {
      projectRoot: open,
      run: async (command: string, input: unknown, c: CallContext) => {
        const r = run(command, input as Record<string, unknown>, c)
        if (r.ok && command === "open_project") e.projectRoot = String((input as { path: string }).path)
        if (r.ok && command === "open_part") e.projectRoot = path.dirname(String((input as { path: string }).path))
        return r
      },
    }
    return e
  }

  it("tells once which project was made, and the agent when its name was taken", async () => {
    has("planter")
    const made: string[] = []
    const e = engine(null, () => ({ ok: true, text: "done" }))
    const s = start()
    const r = await runInStart(s, projects, e, "open_project", { path: "planter", create: true }, ctx, (root) => made.push(root))
    expect(made).toEqual([path.join(projects, "planter 2")])
    expect(r.text).toMatch(/planter 2.*\ndone$/s)
    expect(s.renamed).toEqual({ asked: "planter", dir: path.join(projects, "planter 2") })
    await runInStart(start(), projects, e, "open_project", { path: "planter 2", create: true }, ctx, (root) => made.push(root))
    expect(made).toHaveLength(1)
  })

  it("an existing project opened isn't one it made", async () => {
    has("tank")
    const made: string[] = []
    await runInStart(start(), projects, engine(null, () => ({ ok: true, text: "" })), "open_project", { path: path.join(projects, "tank") }, ctx, (root) => made.push(root))
    expect(made).toEqual([])
  })

  it("leaves no empty folder behind when the part couldn't be made", async () => {
    await runInStart(start(), projects, engine(null, () => ({ ok: false, text: "✗" })), "open_part", { path: "coaster", create: true }, ctx, () => {})
    expect(existsSync(path.join(projects, "coaster"))).toBe(false)
    await runInStart(start(), projects, engine(null, () => ({ ok: true, text: "" })), "open_part", { path: "coaster", create: true }, ctx, () => {})
    expect(JSON.parse(readFileSync(path.join(projects, "coaster", "turnery-project.json"), "utf8"))).toEqual({ name: "coaster", entry: "coaster.turnery.json" })
  })
})

describe("around it", () => {
  it("a work folder per conversation, cleared unless something is in it", () => {
    const a = workDir(top, "c-aaaaaa")
    const b = workDir(top, "c-bbbbbb")
    expect(path.basename(workDir(top, "../../x"))).toBe("c-other")
    writeFileSync(path.join(b, "note.md"), "x")
    clearWorkDirs(top)
    expect([existsSync(a), existsSync(b)]).toEqual([false, true])
  })

  it("the agent is told where the project goes", () => {
    const base = projects
    expect(startLine({ place: { kind: "temporary" }, base, space: null }, "zh")).toContain("临时项目")
    expect(startLine({ place: { kind: "space", id: "a/b" }, base, space: "Team" }, "en")).toContain("shared space “Team”")
    expect(startLine({ place: { kind: "folder", dir: base }, base, space: null }, "zh")).toContain(base)
  })
})
