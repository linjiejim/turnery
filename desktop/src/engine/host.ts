// Starting an engine on this machine: the kernel thread, the file system,
// recent parts. Used by the app (with a window) and by the CLI (headless).
import os from "node:os"
import { Engine, type FileOpener, type Screen } from "../../../app/src/desktop/core/engine"
import { nodeFiles } from "./files"
import { addRecent, readRecent } from "./home"
import { ThreadKernel } from "./kernel-host"

/** `distDir`: the folder with kernel/kernel-thread.mjs (the build output). */
export function startEngine(opts: { distDir: URL; screen?: () => Screen | null; openFile?: FileOpener; onKernel?: () => void }) {
  let engine: Engine | null = null
  const kernel = new ThreadKernel(new URL("kernel/kernel-thread.mjs", opts.distDir), () => {
    opts.onKernel?.()
    engine?.kernelChanged()
  }, (display, slot) => engine?.kernelPreview(display, slot), (path, report) => engine?.kernelDiagnostics(path, report))
  engine = new Engine({ kernel, files: nodeFiles, screen: opts.screen, openFile: opts.openFile, recent: readRecent(), onRecent: (paths) => paths[0] && addRecent(paths[0]), home: os.homedir() })
  return { engine, kernel }
}
