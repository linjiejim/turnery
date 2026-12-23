// Opening exported models in a local 3D slicer on macOS (Bambu Studio, OrcaSlicer, PrusaSlicer, …).
// Strictly allowlisted app bundles: untrusted strings never reach a shell or `open -a`.
import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import type { ExportAnyFormat, OpenFileResult } from "../../../app/src/desktop/core/engine"
import { ta } from "../../../app/src/lib/agent-lang"
import { readSettings } from "./home"

export type SlicerSpec = {
  id: string
  name: string
  aliases: string[]
  /** Candidate .app bundle paths under /Applications or ~/Applications. */
  bundles: string[]
}

export type InstalledSlicer = { spec: SlicerSpec; appPath: string }

/** Known macOS slicers, in auto-detection preference order. */
export const SLICERS: readonly SlicerSpec[] = [
  {
    id: "bambu-studio",
    name: "Bambu Studio",
    aliases: ["bambu-studio", "bambu studio", "bambustudio", "bambu", "拓竹"],
    bundles: ["BambuStudio.app", "Bambu Studio.app"],
  },
  {
    id: "orca-slicer",
    name: "OrcaSlicer",
    aliases: ["orca-slicer", "orcaslicer", "orca slicer", "orca"],
    bundles: ["OrcaSlicer.app"],
  },
  {
    id: "prusa-slicer",
    name: "PrusaSlicer",
    aliases: ["prusa-slicer", "prusaslicer", "prusa slicer", "prusa"],
    bundles: ["PrusaSlicer.app", "Original Prusa Drivers/PrusaSlicer.app"],
  },
  {
    id: "cura",
    name: "UltiMaker Cura",
    aliases: ["cura", "ultimaker cura", "ultimaker-cura", "ultimaker"],
    bundles: ["UltiMaker Cura.app", "Ultimaker Cura.app", "Cura.app"],
  },
  {
    id: "creality-print",
    name: "Creality Print",
    aliases: ["creality-print", "creality print", "crealityprint", "creality", "创想"],
    bundles: ["Creality Print.app", "CrealityPrint.app"],
  },
  {
    id: "anycubic-slicer",
    name: "AnycubicSlicerNext",
    aliases: ["anycubic-slicer", "anycubicslicernext", "anycubic slicer next", "anycubic slicer", "anycubic", "纵维立方"],
    bundles: ["AnycubicSlicerNext.app", "Anycubic Slicer Next.app"],
  },
  {
    id: "qidi-studio",
    name: "QIDI Studio",
    aliases: ["qidi-studio", "qidi studio", "qidistudio", "qidi"],
    bundles: ["QIDIStudio.app", "QIDI Studio.app"],
  },
  {
    id: "elegoo-slicer",
    name: "ElegooSlicer",
    aliases: ["elegoo-slicer", "elegooslicer", "elegoo slicer", "elegoo"],
    bundles: ["ElegooSlicer.app"],
  },
]

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, " ")

/** Match a user/agent-provided slicer name against the known allowlist. */
export function findSlicerSpec(query: string): SlicerSpec | null {
  const q = norm(query)
  if (!q) return null
  return SLICERS.find((s) => norm(s.id) === q || norm(s.name) === q || s.aliases.some((a) => norm(a) === q)) ?? null
}

/** 3D model formats that should open in a slicer when `open: true`. */
export const isSlicerFormat = (format: ExportAnyFormat) => format === "3mf" || format === "stl" || format === "step"

export type DetectOptions = {
  roots?: string[]
  exists?: (p: string) => boolean
}

const defaultRoots = () => ["/Applications", path.join(os.homedir(), "Applications")]

/** Installed slicers on this Mac, in priority order. */
export function detectInstalledSlicers(opts: DetectOptions = {}): InstalledSlicer[] {
  const roots = opts.roots ?? defaultRoots()
  const exists = opts.exists ?? existsSync
  const found: InstalledSlicer[] = []
  for (const spec of SLICERS) {
    let appPath: string | null = null
    for (const root of roots) {
      for (const bundle of spec.bundles) {
        const candidate = path.join(root, bundle)
        if (exists(candidate)) {
          appPath = candidate
          break
        }
      }
      if (appPath) break
    }
    if (appPath) found.push({ spec, appPath })
  }
  return found
}

/** Pick the active slicer for the menu/default open: preferred setting if installed, else the first detected one. */
export function preferredSlicer(installed: InstalledSlicer[], preferred = readSettings().slicer): InstalledSlicer | null {
  if (preferred) {
    const spec = findSlicerSpec(preferred)
    const hit = spec ? installed.find((s) => s.spec.id === spec.id) : null
    if (hit) return hit
  }
  return installed[0] ?? null
}

export type SlicerEnv = DetectOptions & {
  platform?: NodeJS.Platform
  preferred?: string
  /** Runs macOS `/usr/bin/open <args>`; returns null on success or an error message on failure. */
  runOpen?: (args: string[]) => Promise<string | null>
}

function macOpen(args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    execFile("/usr/bin/open", args, { timeout: 15_000 }, (err, _stdout, stderr) => {
      if (!err) return resolve(null)
      const detail = stderr?.trim() || err.message
      resolve(detail)
    })
  })
}

/**
 * Open an exported file on macOS:
 * - If `opts.app` is named, it must match a known slicer on disk (no arbitrary app execution).
 * - For 3D formats (`3mf` / `stl` / `step`), uses the preferred or first detected slicer, falling
 *   back to the system default handler for that file extension.
 * - For pictures, GLB, the parts list and the feature tree (`png` / `svg` / `glb` / `bom` / `json`), uses the
 *   system default handler. build123d code (`py`) is never opened: its default app may be one that runs it.
 */
export async function openExportedFile(rawPath: string, opts: { format: ExportAnyFormat; app?: string }, env: SlicerEnv = {}): Promise<OpenFileResult> {
  const platform = env.platform ?? process.platform
  if (platform !== "darwin") {
    return {
      ok: false,
      reason: ta("自动打开切片软件目前只支持 macOS", "Opening a slicer automatically is currently supported on macOS only"),
    }
  }
  // A script's default app can be one that runs it (Python Launcher): build123d code is only saved.
  if (opts.format === "py")
    return {
      ok: false,
      reason: ta("build123d 代码不自动打开：它的默认程序可能会直接运行它，请用编辑器打开", "build123d code isn't opened automatically: its default app may run it; open it in an editor"),
    }
  // Absolute, so it can't be read as one of open's own options.
  const filePath = path.resolve(rawPath)
  const runOpen = env.runOpen ?? macOpen
  const installed = detectInstalledSlicers(env)

  if (opts.app?.trim()) {
    const spec = findSlicerSpec(opts.app)
    if (!spec) {
      const supported = SLICERS.map((s) => s.name).join(ta("、", ", "))
      return {
        ok: false,
        reason: ta(`不支持的切片软件「${opts.app}」。支持：${supported}`, `Unknown slicer “${opts.app}”. Supported: ${supported}`),
      }
    }
    const match = installed.find((s) => s.spec.id === spec.id)
    if (!match) {
      const have = installed.length
        ? ta(`（已安装：${installed.map((s) => s.spec.name).join("、")}）`, ` (installed: ${installed.map((s) => s.spec.name).join(", ")})`)
        : ta("（未检测到已安装的切片软件）", " (no installed slicers detected)")
      return {
        ok: false,
        reason: ta(`未安装 ${spec.name}${have}`, `${spec.name} is not installed${have}`),
      }
    }
    const err = await runOpen(["-a", match.appPath, filePath])
    return err ? { ok: false, reason: err } : { ok: true, app: match.spec.name }
  }

  if (isSlicerFormat(opts.format)) {
    const chosen = preferredSlicer(installed, "preferred" in env ? env.preferred : readSettings().slicer)
    if (chosen) {
      const err = await runOpen(["-a", chosen.appPath, filePath])
      return err ? { ok: false, reason: err } : { ok: true, app: chosen.spec.name }
    }
    // No known slicer detected: try the OS default handler (e.g. a user-configured niche slicer).
    const err = await runOpen([filePath])
    if (!err) return { ok: true }
    return {
      ok: false,
      reason: ta(
        "未检测到已安装的切片软件（如 Bambu Studio、OrcaSlicer、PrusaSlicer），系统也没有默认程序打开这个文件",
        "No installed slicer found (such as Bambu Studio, OrcaSlicer, PrusaSlicer), and no system default app can open this file",
      ),
    }
  }

  const err = await runOpen([filePath])
  return err ? { ok: false, reason: err } : { ok: true }
}
