// turnery-project.json: which folder is the project, its name and entry, a new project's skeleton,
// and the manifest a package opened as a project gets.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import { buildPackage, projectManifestOf } from "@/desktop/core/package"
import { PROJECT_MANIFEST, canBeRoot, entryOf, manifestRoot, parseManifest, projectSkeleton, rootFor, scanProject, type ScanCache } from "@/desktop/core/project"
import type { CallContext } from "@/desktop/core/protocol"
import { initNodeKernel } from "@/studio/kernel/node"
import { unzip } from "@/studio/zip"
import { memFiles } from "./mem-files"

const HOME = "/home/jim"
const AGENT: CallContext = { actor: "agent", session: "s1", cwd: HOME }
const tree = (features = 0) => JSON.stringify({ params: {}, features: Array.from({ length: features }, (_, i) => ({ id: `s${i}`, op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 10 }] })) })

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

describe("which folder a manifest makes the project", () => {
  it("is the nearest folder up from the file that has one, however deep the part is", async () => {
    const { files, disk } = memFiles()
    disk.set("/home/jim/big/turnery-project.json", JSON.stringify({ name: "Big" }))
    disk.set("/home/jim/big/modules/drive/gear/gear.turnery.json", tree(2))
    disk.set("/home/jim/big/modules/drive/drive.turnery-asm.json", tree())
    expect(await rootFor(files, "/home/jim/big/modules/drive/gear/gear.turnery.json", null, HOME)).toBe("/home/jim/big")
    // Over the guess from an assembly's folder, and over the project that was open.
    expect(await rootFor(files, "/home/jim/big/modules/drive/drive.turnery-asm.json", null, HOME)).toBe("/home/jim/big")
    expect(await rootFor(files, "/home/jim/big/modules/drive/gear/gear.turnery.json", "/home/jim/big/modules/drive", HOME)).toBe("/home/jim/big")
    expect(await manifestRoot(files, "/home/jim/big/modules/drive/gear/gear.turnery.json", HOME)).toBe("/home/jim/big")
    // A manifest nested in another project is its own project.
    disk.set("/home/jim/big/vendor/lib/turnery-project.json", "{}")
    disk.set("/home/jim/big/vendor/lib/x.turnery.json", tree())
    expect(await rootFor(files, "/home/jim/big/vendor/lib/x.turnery.json", null, HOME)).toBe("/home/jim/big/vendor/lib")
  })

  it("still guesses for a project without one, exactly as before", async () => {
    const { files, disk } = memFiles()
    disk.set("/home/jim/pen/pen.turnery-asm.json", tree())
    disk.set("/home/jim/pen/parts/barrel.turnery.json", tree(2))
    disk.set("/home/jim/loose/thing.turnery.json", tree(1))
    expect(await rootFor(files, "/home/jim/pen/parts/barrel.turnery.json", null, HOME)).toBe("/home/jim/pen")
    expect(await rootFor(files, "/home/jim/pen/pen.turnery-asm.json", null, HOME)).toBe("/home/jim/pen")
    expect(await rootFor(files, "/home/jim/loose/thing.turnery.json", "/home/jim/pen", HOME)).toBe("/home/jim/loose")
    expect(await rootFor(files, "/home/jim/pen/parts/barrel.turnery.json", "/home/jim/pen", HOME)).toBe("/home/jim/pen")
  })

  it("ignores a manifest in the home folder or above it", async () => {
    const { files, disk } = memFiles()
    disk.set("/home/jim/turnery-project.json", "{}")
    disk.set("/home/turnery-project.json", "{}")
    disk.set("/turnery-project.json", "{}")
    disk.set("/home/jim/work/a.turnery.json", tree(1))
    expect(await manifestRoot(files, "/home/jim/work/a.turnery.json", HOME)).toBeNull()
    expect(await rootFor(files, "/home/jim/work/a.turnery.json", null, HOME)).toBe("/home/jim/work")
    // A file right in the home folder still belongs to no project.
    disk.set("/home/jim/top.turnery.json", tree())
    expect(await rootFor(files, "/home/jim/top.turnery.json", null, HOME)).toBeNull()
    expect(canBeRoot("/home/jim", HOME)).toBe(false)
  })
})

describe("reading the manifest", () => {
  it("takes the fields that are text and ignores the rest, and says null for something that isn't an object", () => {
    expect(parseManifest(JSON.stringify({ name: " Pen ", description: "d", entry: "pen.turnery-asm.json", cover: 3, extra: 1 }))).toEqual({ name: "Pen", description: "d", entry: "pen.turnery-asm.json" })
    expect(parseManifest("{")).toBeNull()
    expect(parseManifest("[]")).toBeNull()
    expect(parseManifest(null)).toBeNull()
    expect(parseManifest("{}")).toEqual({})
  })

  it("never takes the manifest for a part, and picks the entry it names", async () => {
    const { files, disk } = memFiles()
    disk.set("/p/turnery-project.json", JSON.stringify({ name: "Big", entry: "modules/b/b.turnery-asm.json" }))
    disk.set("/p/p.turnery-asm.json", tree(1))
    disk.set("/p/modules/b/b.turnery-asm.json", tree(2))
    const scan = await scanProject(files, "/p", new Map() as ScanCache)
    expect(scan.entries.map((e) => e.name).sort()).toEqual(["b", "p"])
    expect(scan.manifest).toEqual({ name: "Big", entry: "modules/b/b.turnery-asm.json" })
    expect(entryOf(scan)?.name).toBe("b")
    expect(entryOf({ ...scan, manifest: { entry: "gone.turnery-asm.json" } })).toBeNull()
    expect(entryOf({ ...scan, manifest: null })).toBeNull()
    expect((await scanProject(files, "/q", new Map() as ScanCache)).manifest).toBeNull()
  })
})

describe("the engine and a manifest", () => {
  it("names the project from it, opens its entry (not the guess), and finds the root from a deep part", async () => {
    const mem = memFiles()
    mem.disk.set("/home/jim/big/turnery-project.json", JSON.stringify({ name: "大机器", entry: "modules/main/main.turnery-asm.json" }))
    mem.disk.set("/home/jim/big/big.turnery-asm.json", tree(1))
    mem.disk.set("/home/jim/big/modules/main/main.turnery-asm.json", tree(1))
    mem.disk.set("/home/jim/big/modules/main/parts/gear.turnery.json", tree(1))
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    const opened = await engine.run("open_project", { path: "big" }, AGENT)
    expect(opened.ok, opened.text).toBe(true)
    expect(opened.text).toMatch(/项目 大机器（\/home\/jim\/big）/)
    expect(engine.snapshot().project?.name).toBe("大机器")
    expect(engine.snapshot().active).toBe("/home/jim/big/modules/main/main.turnery-asm.json")
    engine.dispose()

    const deep = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    expect((await deep.run("open_part", { path: "big/modules/main/parts/gear.turnery.json" }, AGENT)).ok).toBe(true)
    expect(deep.projectRoot).toBe("/home/jim/big")
    expect(deep.snapshot().project?.name).toBe("大机器")
    deep.dispose()
  })

  it("keeps the folder's name and the old way of choosing without a manifest, and falls back when the entry is gone", async () => {
    const mem = memFiles()
    mem.disk.set("/home/jim/pen/pen.turnery-asm.json", tree(1))
    mem.disk.set("/home/jim/bad/turnery-project.json", JSON.stringify({ name: "Bad", entry: "nope.turnery-asm.json" }))
    mem.disk.set("/home/jim/bad/bad.turnery-asm.json", tree(1))
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    expect((await engine.run("open_project", { path: "pen" }, AGENT)).ok).toBe(true)
    expect(engine.snapshot().project?.name).toBe("pen")
    expect(engine.snapshot().active).toBe("/home/jim/pen/pen.turnery-asm.json")
    expect((await engine.run("open_project", { path: "bad" }, AGENT)).ok).toBe(true)
    expect(engine.snapshot().project?.name).toBe("Bad")
    expect(engine.snapshot().active).toBe("/home/jim/bad/bad.turnery-asm.json")
    engine.dispose()
  })
})

describe("a new project", () => {
  it("is made with a manifest naming the folder and its assembly, and a .gitignore with a reason for each line", async () => {
    const sk = projectSkeleton("/home/jim/wing")
    expect(JSON.parse(sk.manifestText)).toEqual({ name: "wing", entry: "wing.turnery-asm.json" })
    const lines = sk.gitignoreText.trim().split("\n")
    expect(lines.filter((l) => !l.startsWith("#"))).toEqual(["exports/", ".turnery/"])
    expect(lines.filter((l) => l.startsWith("#"))).toHaveLength(2)

    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    const r = await engine.run("open_project", { path: "wing", create: true }, AGENT)
    expect(r.ok, r.text).toBe(true)
    expect(JSON.parse(mem.disk.get("/home/jim/wing/turnery-project.json") as string)).toEqual({ name: "wing", entry: "wing.turnery-asm.json" })
    expect(mem.disk.get("/home/jim/wing/.gitignore")).toBe(sk.gitignoreText)
    expect(engine.snapshot().active).toBe("/home/jim/wing/wing.turnery-asm.json")
    engine.dispose()
  })

  it("keeps the title and what was settled, and tells whoever opens it", async () => {
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    const r = await engine.run("open_project", { path: "planter", create: true, title: " 阳台育苗架 ", brief: "6 个盆，深 300 以内，3D 打印。" }, AGENT)
    expect(r.ok, r.text).toBe(true)
    expect(JSON.parse(mem.disk.get("/home/jim/planter/turnery-project.json") as string)).toEqual({ name: "阳台育苗架", description: "6 个盆，深 300 以内，3D 打印。", entry: "planter.turnery-asm.json" })
    expect(engine.snapshot().project?.name).toBe("阳台育苗架")
    expect((await engine.run("list_parts", {}, AGENT)).text).toContain("说明：6 个盆，深 300 以内，3D 打印。")
    engine.dispose()
  })

  it("lists the projects on this machine for an agent, found by name, title or what they are about", async () => {
    const projects = async () => [
      { root: "/p/planter", name: "planter", title: "阳台育苗架", about: "6 个盆", openedAt: Date.UTC(2026, 11, 20) },
      { root: "/s/lamp", name: "lamp", space: "Team" },
    ]
    const engine = new Engine({ kernel: new DirectKernel(), files: memFiles().files, home: HOME, projects })
    const all = await engine.run("list_projects", {}, AGENT)
    expect(all.text).toBe("- planter: /p/planter（阳台育苗架；6 个盆；2026-12-20 打开过）\n- lamp: /s/lamp（共享空间 Team）")
    expect((await engine.run("list_projects", { query: "育苗" }, AGENT)).text).toMatch(/^- planter/)
    expect((await engine.run("list_projects", { query: "nothing" }, AGENT)).text).toContain("全部 2 个项目")
    engine.dispose()
    const bare = new Engine({ kernel: new DirectKernel(), files: memFiles().files, home: HOME })
    expect((await bare.run("list_projects", {}, AGENT)).ok).toBe(false)
    bare.dispose()
  })

  it("leaves a .gitignore and a manifest that are already there alone", async () => {
    const mem = memFiles()
    mem.disk.set("/home/jim/wing/.gitignore", "mine\n")
    mem.disk.set("/home/jim/wing/turnery-project.json", JSON.stringify({ name: "Mine" }))
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: HOME })
    expect((await engine.run("open_project", { path: "wing", create: true }, AGENT)).ok).toBe(true)
    expect(mem.disk.get("/home/jim/wing/.gitignore")).toBe("mine\n")
    expect(JSON.parse(mem.disk.get("/home/jim/wing/turnery-project.json") as string)).toEqual({ name: "Mine" })
    engine.dispose()
  })
})

describe("packages and the manifest", () => {
  const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
  const files = () => {
    const mem = memFiles()
    mem.disk.set("/p/turnery-project.json", json({ name: "Jar", entry: "jar.turnery-asm.json" }))
    mem.disk.set("/p/jar.turnery-asm.json", json({ params: {}, features: [{ id: "c1", op: "component", file: "lid.turnery.json" }] }))
    mem.disk.set("/p/lid.turnery.json", json({ params: {}, features: [] }))
    return mem
  }

  it("leaves it out of a package, and makes one named after the package when the package is opened as a project", async () => {
    const mem = files()
    const { bytes } = await buildPackage(mem.files, "/p/jar.turnery-asm.json", { title: "螺纹罐" })
    const names = (await unzip(bytes)).map((e) => e.name)
    expect(names).not.toContain(PROJECT_MANIFEST)
    expect(names).toContain("lid.turnery.json")
    expect(JSON.parse(projectManifestOf({ title: "螺纹罐", entry: "jar.turnery-asm.json" }))).toEqual({ name: "螺纹罐", entry: "jar.turnery-asm.json" })

    const into = memFiles()
    into.disk.set("/home/jim/jar.turnery", bytes)
    const engine = new Engine({ kernel: new DirectKernel(), files: into.files, home: HOME })
    const opened = await engine.run("open_package", { path: "/home/jim/jar.turnery", into: "/home/jim/out" }, AGENT)
    expect(opened.ok, opened.text).toBe(true)
    expect(JSON.parse(into.disk.get("/home/jim/out/turnery-project.json") as string)).toEqual({ name: "螺纹罐", entry: "jar.turnery-asm.json" })
    expect(engine.snapshot().project?.name).toBe("螺纹罐")
    engine.dispose()
  })
})
