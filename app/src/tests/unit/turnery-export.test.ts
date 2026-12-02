import { beforeAll, describe, expect, it, vi } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine, type FileOpener } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { initNodeKernel } from "@/studio/kernel/node"
import { detectInstalledSlicers, findSlicerSpec, openExportedFile, preferredSlicer } from "../../../../desktop/src/engine/slicer"
import { memFiles } from "./mem-files"

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/work" }

async function makePartEngine(opts: { openFile?: FileOpener; inProject?: boolean; split?: boolean } = {}) {
  const mem = memFiles()
  const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, openFile: opts.openFile, home: "/home/jim" })
  const run = (name: string, input: unknown, ctx = AGENT) => engine.run(name, input, ctx)
  if (opts.inProject) {
    expect((await run("open_project", { path: "/work/case", create: true })).ok).toBe(true)
    expect((await run("open_part", { path: "/work/case/parts/lid.turnery.json", create: true })).ok).toBe(true)
  } else {
    expect((await run("open_part", { path: "/work/box.turnery.json", create: true })).ok).toBe(true)
  }
  await run("sketch", { id: "sk", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 30 }] })
  await run("extrude", { id: "ex", sketch: "sk", distance: 20 })
  if (opts.split) {
    const sp = await run("split", { id: "sp", by: { plane: "XY", offset: 10 }, parts: ["底壳", "上盖"] })
    expect(sp.ok, sp.text).toBe(true)
  }
  return { engine, run, ...mem }
}

describe("export archiving into exports/", () => {
  it("defaults exports into <project>/exports/ even when editing a part under parts/", async () => {
    const { run, disk } = await makePartEngine({ inProject: true })
    const res = await run("export", { format: "3mf" })
    expect(res.ok, res.text).toBe(true)
    expect(res.path).toBe("/work/case/exports/lid.3mf")
    expect(disk.has("/work/case/exports/lid.3mf")).toBe(true)
    expect(disk.has("/work/case/parts/lid.3mf")).toBe(false)

    const bom = await run("export", { format: "bom" })
    expect(bom.ok, bom.text).toBe(true)
    expect(bom.path).toBe("/work/case/exports/lid-bom.md")
    expect(disk.has("/work/case/exports/lid-bom.md")).toBe(true)
  }, 30_000)

  it("defaults standalone part exports into <docDir>/exports/ and reports the .zip path for multi-part STL", async () => {
    const { run, disk } = await makePartEngine({ split: true })
    const stl = await run("export", { format: "stl" })
    expect(stl.ok, stl.text).toBe(true)
    expect(stl.path).toBe("/work/exports/box.zip")
    expect(disk.has("/work/exports/box.zip")).toBe(true)

    const custom = await run("export", { path: "custom/out.3mf" })
    expect(custom.ok, custom.text).toBe(true)
    expect(custom.path).toBe("/work/custom/out.3mf")
    expect(disk.has("/work/custom/out.3mf")).toBe(true)
  }, 30_000)

  it("requires format or path unless open is true (which defaults to 3mf)", async () => {
    const opened: { path: string; format: string; app?: string }[] = []
    const openFile: FileOpener = async (path, opts) => {
      opened.push({ path, ...opts })
      return { ok: true, app: "Bambu Studio" }
    }
    const { run, disk } = await makePartEngine({ openFile })

    const missing = await run("export", {})
    expect(missing.ok).toBe(false)
    expect(missing.text).toContain("format")

    const quick = await run("export", { open: true })
    expect(quick.ok, quick.text).toBe(true)
    expect(quick.path).toBe("/work/exports/box.3mf")
    expect(quick.text).toContain("Bambu Studio")
    expect(disk.has("/work/exports/box.3mf")).toBe(true)
    expect(opened).toEqual([{ path: "/work/exports/box.3mf", format: "3mf", app: undefined }])

    const named = await run("export", { format: "3mf", open: true, app: "OrcaSlicer" })
    expect(named.ok, named.text).toBe(true)
    expect(opened.at(-1)).toEqual({ path: "/work/exports/box.3mf", format: "3mf", app: "OrcaSlicer" })

    const svg = await run("export", { format: "svg", open: true })
    expect(svg.ok, svg.text).toBe(true)
    expect(svg.path).toBe("/work/exports/box.svg")
    expect(opened.at(-1)).toEqual({ path: "/work/exports/box.svg", format: "svg", app: undefined })
  }, 30_000)

  it("still succeeds when opening an external app is unavailable or fails", async () => {
    const windowless = await makePartEngine()
    const r1 = await windowless.run("export", { format: "3mf", open: true })
    expect(r1.ok, r1.text).toBe(true)
    expect(r1.path).toBe("/work/exports/box.3mf")
    expect(r1.text).toContain("无窗口模式")
    expect(windowless.disk.has("/work/exports/box.3mf")).toBe(true)

    const failing = await makePartEngine({
      openFile: async () => ({ ok: false, reason: "未安装 OrcaSlicer" }),
    })
    const r2 = await failing.run("export", { format: "3mf", open: true, app: "OrcaSlicer" })
    expect(r2.ok, r2.text).toBe(true)
    expect(r2.path).toBe("/work/exports/box.3mf")
    expect(r2.text).toContain("⚠ 没能打开外部软件：未安装 OrcaSlicer")
  }, 30_000)
})

describe("macOS slicer detection and opening", () => {
  it("matches known slicers by id, name or alias and rejects unknown apps", () => {
    expect(findSlicerSpec("Bambu Studio")?.id).toBe("bambu-studio")
    expect(findSlicerSpec("bambustudio")?.id).toBe("bambu-studio")
    expect(findSlicerSpec("拓竹")?.id).toBe("bambu-studio")
    expect(findSlicerSpec("orca")?.id).toBe("orca-slicer")
    expect(findSlicerSpec("PrusaSlicer")?.id).toBe("prusa-slicer")
    expect(findSlicerSpec("Terminal")).toBeNull()
    expect(findSlicerSpec("/bin/sh")).toBeNull()
  })

  it("detects installed slicers across /Applications and ~/Applications and honors preference", () => {
    const present = new Set(["/Applications/OrcaSlicer.app", "/Users/me/Applications/BambuStudio.app"])
    const installed = detectInstalledSlicers({
      roots: ["/Applications", "/Users/me/Applications"],
      exists: (p) => present.has(p),
    })
    expect(installed.map((s) => [s.spec.id, s.appPath])).toEqual([
      ["bambu-studio", "/Users/me/Applications/BambuStudio.app"],
      ["orca-slicer", "/Applications/OrcaSlicer.app"],
    ])
    expect(preferredSlicer(installed, "orca-slicer")?.spec.id).toBe("orca-slicer")
    expect(preferredSlicer(installed, "prusa-slicer")?.spec.id).toBe("bambu-studio")
    expect(preferredSlicer(installed, undefined)?.spec.id).toBe("bambu-studio")
  })

  it("launches the detected or requested slicer safely, falls back cleanly, and refuses unknown apps", async () => {
    const present = new Set(["/Applications/BambuStudio.app", "/Applications/OrcaSlicer.app"])
    const runOpen = vi.fn(async (_args: string[]) => null as string | null)
    const env = { platform: "darwin" as const, roots: ["/Applications"], exists: (p: string) => present.has(p), preferred: undefined, runOpen }

    const auto = await openExportedFile("/work/exports/box.3mf", { format: "3mf" }, env)
    expect(auto).toEqual({ ok: true, app: "Bambu Studio" })
    expect(runOpen).toHaveBeenLastCalledWith(["-a", "/Applications/BambuStudio.app", "/work/exports/box.3mf"])

    const pref = await openExportedFile("/work/exports/box.3mf", { format: "3mf" }, { ...env, preferred: "orca-slicer" })
    expect(pref).toEqual({ ok: true, app: "OrcaSlicer" })
    expect(runOpen).toHaveBeenLastCalledWith(["-a", "/Applications/OrcaSlicer.app", "/work/exports/box.3mf"])

    const explicit = await openExportedFile("/work/exports/box.stl", { format: "stl", app: "Orca" }, env)
    expect(explicit).toEqual({ ok: true, app: "OrcaSlicer" })

    const non3d = await openExportedFile("/work/exports/box.svg", { format: "svg" }, env)
    expect(non3d).toEqual({ ok: true })
    expect(runOpen).toHaveBeenLastCalledWith(["/work/exports/box.svg"])

    runOpen.mockClear()
    const bad = await openExportedFile("/work/exports/box.3mf", { format: "3mf", app: "Terminal" }, env)
    expect(bad.ok).toBe(false)
    expect(runOpen).not.toHaveBeenCalled()

    const missing = await openExportedFile("/work/exports/box.3mf", { format: "3mf", app: "PrusaSlicer" }, env)
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.reason).toContain("PrusaSlicer")
    expect(runOpen).not.toHaveBeenCalled()

    const noneInstalled = await openExportedFile(
      "/work/exports/box.3mf",
      { format: "3mf" },
      { platform: "darwin", roots: ["/Applications"], exists: () => false, preferred: undefined, runOpen: async () => "No application knows how to open" },
    )
    expect(noneInstalled.ok).toBe(false)

    const linux = await openExportedFile("/work/exports/box.3mf", { format: "3mf" }, { ...env, platform: "linux" })
    expect(linux.ok).toBe(false)
  })

  it("never opens build123d code, and hands open only absolute paths", async () => {
    const runOpen = vi.fn(async (_args: string[]) => null as string | null)
    const env = { platform: "darwin" as const, roots: ["/Applications"], exists: () => false, preferred: undefined, runOpen }
    // A .py's default app can be Python Launcher, which runs it.
    const py = await openExportedFile("/work/exports/box.py", { format: "py" }, env)
    expect(py.ok).toBe(false)
    if (!py.ok) expect(py.reason).toMatch(/不自动打开|isn't opened/)
    expect(runOpen).not.toHaveBeenCalled()
    // A relative path that starts with "-" would read as one of open's options.
    await openExportedFile("-R.svg", { format: "svg" }, env)
    const [[args]] = runOpen.mock.calls
    expect(args).toHaveLength(1)
    expect(args[0].startsWith("/")).toBe(true)
    expect(args[0].endsWith("/-R.svg")).toBe(true)
  })
})
