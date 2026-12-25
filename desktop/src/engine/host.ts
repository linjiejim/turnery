// Starting an engine on this machine: the kernel thread, the file system,
// recent parts. Used by the app (with a window) and by the CLI (headless).
import { readFile } from "node:fs/promises"
import os from "node:os"
import { Engine, type FileOpener, type Screen } from "../../../app/src/desktop/core/engine"
import { templateSource, type TemplateSource } from "../../../app/src/desktop/core/templates"
import { nodeFiles } from "./files"
import { addRecent, readRecent } from "./home"
import { history } from "./history"
import { library } from "./library"
import { spaces } from "./space"
import { DesktopKernel } from "./kernel-host"
import { knownProjects } from "./projects"

declare const __TURNERY_VERSION__: string | undefined

const libraries = new Map<string, TemplateSource>()
/** The template library the build put in dist/templates (scripts/build.mjs), read once per process. */
export function templateLibrary(distDir: URL) {
  let lib = libraries.get(distDir.href)
  if (!lib) {
    lib = templateSource((file) => readFile(new URL(`templates/${file}`, distDir)).then((b) => new Uint8Array(b), () => null))
    libraries.set(distDir.href, lib)
  }
  return lib
}

/** `distDir`: the folder with kernel/kernel-thread.mjs (the build output). */
export function startEngine(opts: { distDir: URL; screen?: () => Screen | null; openFile?: FileOpener; onKernel?: () => void }) {
  let engine: Engine | null = null
  const kernel = new DesktopKernel(new URL("kernel/kernel-thread.mjs", opts.distDir), () => {
    opts.onKernel?.()
    engine?.kernelChanged()
  }, (display, slot) => engine?.kernelPreview(display, slot), (path, report) => engine?.kernelDiagnostics(path, report))
  engine = new Engine({ kernel, files: nodeFiles, screen: opts.screen, openFile: opts.openFile, recent: readRecent(), onRecent: (paths) => paths[0] && addRecent(paths[0]), home: os.homedir(), version: typeof __TURNERY_VERSION__ === "string" ? __TURNERY_VERSION__ : undefined, templates: templateLibrary(opts.distDir), history, library, spaces, projects: knownProjects })
  return { engine, kernel }
}
