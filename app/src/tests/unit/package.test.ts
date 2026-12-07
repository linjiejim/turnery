// .turnery packages (desktop/core/package.ts): what goes in, what is refused on the way out, and how a
// package from anyone is checked before any of it is written.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import { MANIFEST, ORIGIN, PREVIEW, buildPackage, commonFolder, folderName, modelFiles, readPackage } from "@/desktop/core/package"
import { templateSource, type TemplateEntry } from "@/desktop/core/templates"
import type { CallContext } from "@/desktop/core/protocol"
import { FORMAT } from "@/studio/format"
import { initNodeKernel } from "@/studio/kernel/node"
import { unzip, zipDeflate, zipStore } from "@/studio/zip"
import { memFiles } from "./mem-files"

const enc = new TextEncoder()
const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
const STEP = "ISO-10303-21;\nHEADER;\nENDSEC;\nDATA;\nENDSEC;\nEND-ISO-10303-21;\n"
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])

const disc = { params: { d: 20 }, features: [{ id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: "d" }] }, { id: "e", op: "extrude", sketch: "s", distance: "t" }], uses: "../jar.params.json" }
const board = { params: {}, features: [{ id: "b", op: "import", file: "../models/board.step" }] }
const asm = { params: {}, uses: "jar.params.json", features: [{ id: "c1", op: "component", file: "parts/lid.turnery.json" }, { id: "c2", op: "component", file: "parts/board.turnery.json" }, { id: "c3", op: "component", standard: { type: "nut", size: "M3" } }] }

/** A project folder with an assembly, two parts, a shared parameter file, a STEP model, and things that must stay out. */
function project() {
  const mem = memFiles()
  mem.disk.set("/p/jar.turnery-asm.json", json(asm))
  mem.disk.set("/p/jar.params.json", json({ params: { t: 3 } }))
  mem.disk.set("/p/parts/lid.turnery.json", json(disc))
  mem.disk.set("/p/parts/board.turnery.json", json(board))
  mem.disk.set("/p/models/board.step", STEP)
  mem.disk.set("/p/jar.turnery-asm.notes.json", json({ notes: [{ id: 1, text: "private" }] }))
  mem.disk.set("/p/parts/unused.turnery.json", json(disc))
  mem.disk.set("/p/exports/jar.3mf", "x")
  return mem
}

describe("packing a model", () => {
  it("takes the entry and everything it reads, keeps their folders, and nothing else", async () => {
    const { files } = project()
    expect(await modelFiles(files, "/p/jar.turnery-asm.json")).toEqual(["/p/jar.turnery-asm.json", "/p/jar.params.json", "/p/parts/lid.turnery.json", "/p/parts/board.turnery.json", "/p/models/board.step"])
    const { bytes, manifest } = await buildPackage(files, "/p/jar.turnery-asm.json", { title: "罐子", madeWith: "0.21.0", preview: PNG, from: { title: "螺纹罐", template: "screw-jar" } })
    expect(manifest).toEqual({
      kind: "turnery-package",
      format: 1,
      title: "罐子",
      entry: "jar.turnery-asm.json",
      files: ["jar.turnery-asm.json", "jar.params.json", "parts/lid.turnery.json", "parts/board.turnery.json", "models/board.step"],
      preview: PREVIEW,
      madeWith: "0.21.0",
      from: { title: "螺纹罐", template: "screw-jar" },
    })
    const names = (await unzip(bytes)).map((e) => e.name)
    expect(names).toEqual([MANIFEST, ...manifest.files, PREVIEW])
    // Opened again: the same files, byte for byte.
    const opened = await readPackage(bytes)
    expect(opened.manifest).toEqual(manifest)
    expect(new TextDecoder().decode(opened.files.find((f) => f.path === "parts/lid.turnery.json")!.data)).toBe(json(disc))
    expect(opened.preview).toEqual(PNG)
  })

  it("packs from the folder holding all the files when the entry sits deeper", async () => {
    const { files } = project()
    const { manifest } = await buildPackage(files, "/p/parts/lid.turnery.json", { title: "盖" })
    expect(manifest.entry).toBe("parts/lid.turnery.json")
    expect(manifest.files).toEqual(["parts/lid.turnery.json", "jar.params.json"])
    expect(commonFolder(["/a/b/c.json", "/a/d.json"])).toBe("/a")
  })

  it("refuses a model that reaches a file by an absolute path, or a file that can't be read", async () => {
    const mem = project()
    mem.disk.set("/p/parts/lid.turnery.json", json({ ...disc, uses: "/elsewhere/x.params.json" }))
    await expect(buildPackage(mem.files, "/p/parts/lid.turnery.json", { title: "x" })).rejects.toThrow(/absolute|绝对路径/)
    mem.disk.delete("/p/models/board.step")
    await expect(buildPackage(mem.files, "/p/parts/board.turnery.json", { title: "x" })).rejects.toThrow(/board\.step/)
  })

  it("packs only the project's model: nothing outside the project folder, nothing but model files", async () => {
    const mem = project()
    mem.disk.set("/home/x/secret.step", STEP)
    mem.disk.set("/p/parts/board.turnery.json", json({ params: {}, features: [{ id: "b", op: "import", file: "../../home/x/secret.step" }] }))
    await expect(buildPackage(mem.files, "/p/parts/board.turnery.json", { title: "x", root: "/p" })).rejects.toThrow(/secret\.step.*(项目文件夹|outside the project)/)
    mem.disk.set("/p/notes.txt", "x")
    mem.disk.set("/p/parts/board.turnery.json", json({ params: {}, features: [{ id: "b", op: "import", file: "../notes.txt" }] }))
    await expect(buildPackage(mem.files, "/p/parts/board.turnery.json", { title: "x", root: "/p" })).rejects.toThrow(/notes\.txt/)
    // Inside the project, any folder of it.
    const { manifest } = await buildPackage(project().files, "/p/parts/lid.turnery.json", { title: "盖", root: "/p" })
    expect(manifest.files).toEqual(["parts/lid.turnery.json", "jar.params.json"])
  })
})

describe("opening a package from anyone", () => {
  const pack = async (manifest: Record<string, unknown>, files: Record<string, string | Uint8Array>) =>
    zipDeflate([{ name: MANIFEST, data: enc.encode(JSON.stringify(manifest)) }, ...Object.entries(files).map(([name, d]) => ({ name, data: typeof d === "string" ? enc.encode(d) : d }))])
  const base = { kind: "turnery-package", format: 1, title: "t", entry: "a.turnery.json", files: ["a.turnery.json"] }
  const part = json({ params: {}, features: [] })

  it("opens a good one", async () => {
    const opened = await readPackage(await pack(base, { "a.turnery.json": part, "ignored.txt": "not listed, not taken" }))
    expect(opened.files.map((f) => f.path)).toEqual(["a.turnery.json"])
  })

  it("refuses one from a newer format, naming the release", async () => {
    await expect(readPackage(await pack({ ...base, format: FORMAT + 1, app: "9.2.0", future: true }, { "a.turnery.json": part }))).rejects.toThrow(/9\.2\.0/)
  })

  it("refuses paths that leave the package, hidden files, other kinds of file, and missing files", async () => {
    for (const bad of ["../a.turnery.json", "/a.turnery.json", ".hidden/a.turnery.json", "a/./b.turnery.json"])
      await expect(readPackage(await pack({ ...base, entry: bad, files: [bad] }, { [bad]: part }))).rejects.toThrow()
    await expect(readPackage(await pack({ ...base, files: ["a.turnery.json", "run.sh"] }, { "a.turnery.json": part, "run.sh": "rm -rf ~" }))).rejects.toThrow(/run\.sh/)
    await expect(readPackage(await pack({ ...base, files: ["a.turnery.json", "m.step"] }, { "a.turnery.json": part, "m.step": "not a step" }))).rejects.toThrow(/m\.step/)
    await expect(readPackage(await pack(base, {}))).rejects.toThrow(/a\.turnery\.json/)
    await expect(readPackage(await pack({ ...base, entry: "b.turnery.json" }, { "a.turnery.json": part }))).rejects.toThrow(/b\.turnery\.json/)
  })

  it("refuses a model whose files read anything that isn't in the package", async () => {
    const reads = (ref: string) => json({ params: {}, features: [{ id: "b", op: "import", file: ref }] })
    const files = { "parts/a.turnery.json": reads("../m.step"), "m.step": STEP }
    const with2 = { ...base, entry: "parts/a.turnery.json", files: ["parts/a.turnery.json", "m.step"] }
    expect((await readPackage(await pack(with2, files))).files).toHaveLength(2)
    for (const ref of ["../../m.step", "/m.step", "C:/m.step", "..\\..\\m.step", "other.step"])
      await expect(readPackage(await pack(with2, { ...files, "parts/a.turnery.json": reads(ref) })), ref).rejects.toThrow(/不在分享包里|not in the package/)
    const usesOutside = json({ params: {}, features: [], uses: "../x.params.json" })
    expect([". .", " ..", "..", "a/b", "\u0001x"].map(folderName)).toEqual(["Turnery", "Turnery", "Turnery", "a-b", "-x"])
    await expect(readPackage(await pack(base, { "a.turnery.json": usesOutside }))).rejects.toThrow(/x\.params\.json/)
  })

  it("refuses a tree past the shared-link limits and a file that isn't a package", async () => {
    const huge = json({ params: {}, features: Array.from({ length: 2000 }, (_, i) => ({ id: `s${i}`, op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 1 }] })) })
    await expect(readPackage(await pack(base, { "a.turnery.json": huge }))).rejects.toThrow()
    await expect(readPackage(enc.encode("hello"))).rejects.toThrow()
    const plainZip = new Uint8Array(await zipStore([{ name: "a.turnery.json", data: enc.encode(part) }]).arrayBuffer())
    await expect(readPackage(plainZip)).rejects.toThrow(new RegExp(MANIFEST))
  })

  it("stops a file that inflates past the size the archive claims", async () => {
    const real = await zipDeflate([{ name: "big.txt", data: new Uint8Array(100_000) }])
    // Shrink the claimed size in the central directory (and the local header) to 10 bytes.
    const v = new DataView(real.buffer)
    for (let i = 0; i < real.length - 4; i++) {
      const sig = v.getUint32(i, true)
      if (sig === 0x04034b50) v.setUint32(i + 22, 10, true)
      if (sig === 0x02014b50) v.setUint32(i + 24, 10, true)
    }
    await expect(unzip(real)).rejects.toThrow(/damaged/)
  })
})

describe("the export command", () => {
  const USER: CallContext = { actor: "user" }
  beforeAll(async () => {
    await initNodeKernel()
  }, 60_000)

  it("writes a package of the open assembly, with where its project came from", async () => {
    const mem = project()
    mem.disk.set(`/p/${ORIGIN}`, json({ title: "螺纹罐", template: "screw-jar" }))
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: "/home/jim", version: "0.21.0" })
    expect((await engine.run("open_part", { path: "/p/jar.turnery-asm.json" }, USER)).ok).toBe(true)
    const out = await engine.run("export", { format: "turnery", title: "我的罐子" }, USER)
    expect(out.ok, out.text).toBe(true)
    expect(out.path).toBe("/p/exports/jar.turnery")
    const opened = await readPackage(mem.disk.get("/p/exports/jar.turnery") as Uint8Array)
    expect(opened.manifest).toMatchObject({ title: "我的罐子", entry: "jar.turnery-asm.json", madeWith: "0.21.0", from: { title: "螺纹罐", template: "screw-jar" } })
    expect(opened.files.map((f) => f.path)).not.toContain("jar.turnery-asm.notes.json")
    engine.dispose()
  })

  it("packs a part open from outside the project against its own folder", async () => {
    const mem = project()
    mem.disk.set("/home/jim/lone.turnery.json", json({ params: { d: 20, t: 3 }, features: disc.features }))
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: "/home/jim", version: "0.21.0" })
    expect((await engine.run("open_part", { path: "/p/jar.turnery-asm.json" }, USER)).ok).toBe(true)
    expect((await engine.run("open_part", { path: "/home/jim/lone.turnery.json" }, USER)).ok).toBe(true)
    expect(engine.projectRoot).toBe("/p")
    const out = await engine.run("export", { format: "turnery", title: "单个" }, USER)
    expect(out.ok, out.text).toBe(true)
    expect((await readPackage(mem.disk.get(out.path!) as Uint8Array)).manifest.entry).toBe("lone.turnery.json")
    engine.dispose()
  })
})

describe("starting from a package or a template", () => {
  const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/home/jim/work" }
  beforeAll(async () => {
    await initNodeKernel()
  }, 60_000)

  async function library() {
    const { files } = project()
    const { bytes } = await buildPackage(files, "/p/jar.turnery-asm.json", { title: "螺纹罐" })
    const entry: TemplateEntry = {
      id: "screw-jar",
      title: { zh: "螺纹罐", en: "Screw jar" },
      summary: { zh: "带螺纹盖的小罐", en: "A small jar with a screw lid" },
      try: { zh: "把 d 改成 30", en: "Change d to 30" },
      category: "storage",
      kind: "assembly",
      files: 5,
      preview: "screw-jar.png",
      packages: { zh: "screw-jar.turnery", en: "screw-jar.en.turnery" },
    }
    const served: Record<string, Uint8Array> = { "index.json": enc.encode(JSON.stringify([entry])), "screw-jar.turnery": bytes, "screw-jar.en.turnery": bytes }
    return { bytes, source: templateSource(async (f) => served[f] ?? null) }
  }

  it("lists the templates, then copies one into a new project and opens it", async () => {
    const { source } = await library()
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: "/home/jim", templates: source })
    const list = await engine.run("template", {}, AGENT)
    expect(list.text).toMatch(/^收纳整理：\n- screw-jar：/m)
    const made = await engine.run("template", { id: "screw-jar" }, AGENT)
    expect(made.ok, made.text).toBe(true)
    expect(mem.disk.has("/home/jim/work/screw-jar/jar.turnery-asm.json")).toBe(true)
    expect(mem.disk.has("/home/jim/work/screw-jar/models/board.step")).toBe(true)
    expect(JSON.parse(mem.disk.get(`/home/jim/work/screw-jar/${ORIGIN}`) as string)).toEqual({ title: "螺纹罐", template: "screw-jar" })
    expect(engine.projectRoot).toBe("/home/jim/work/screw-jar")
    // Again: a new folder beside it, never over the first.
    expect((await engine.run("template", { id: "screw-jar" }, AGENT)).ok).toBe(true)
    expect(mem.disk.has("/home/jim/work/screw-jar 2/jar.turnery-asm.json")).toBe(true)
    expect((await engine.run("template", { id: "nope" }, AGENT)).text).toMatch(/screw-jar/)
    engine.dispose()
  })

  it("opens a package into a new project, and never into a folder that has files", async () => {
    const { bytes } = await library()
    const mem = memFiles()
    mem.disk.set("/home/jim/work/jar.turnery", bytes)
    mem.disk.set("/home/jim/work/full/keep.txt", "mine")
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, home: "/home/jim" })
    const refused = await engine.run("open_package", { path: "jar.turnery", into: "full" }, AGENT)
    expect(refused.ok).toBe(false)
    expect([...mem.disk.keys()].filter((k) => k.startsWith("/home/jim/work/full/"))).toEqual(["/home/jim/work/full/keep.txt"])
    const opened = await engine.run("open_package", { path: "jar.turnery" }, AGENT)
    expect(opened.ok, opened.text).toBe(true)
    expect(mem.disk.has("/home/jim/work/螺纹罐/parts/lid.turnery.json")).toBe(true)
    engine.dispose()
  })
})
