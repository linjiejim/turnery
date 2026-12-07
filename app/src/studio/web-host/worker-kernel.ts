// The site's kernel host: the one the desktop app uses too (desktop/core/thread-kernel.ts), on a Web
// Worker (studio/worker.ts). The page has no step store, and can't share memory with the Worker (GitHub
// Pages sends no COOP/COEP headers): a cancelled load that doesn't end within the grace has its Worker
// ended. The next Worker gets the kernel the first one compiled, so it starts without downloading again.
import { ta } from "@/lib/agent-lang"
import type { KernelReply, KernelSetup, KernelThread, ThreadEvents } from "@/desktop/core/kernel-protocol"
import { ThreadKernel } from "@/desktop/core/thread-kernel"
import { openKernelWorker, takeEarlyWorker, type EarlyWorker } from "../boot"
import type { DisplayData } from "../kernel/build"
import type { WebKernelNote } from "../worker"

export class WebKernel extends ThreadKernel {
  /** Megabytes of the kernel's wasm downloaded so far (the page shows it while the kernel loads). */
  loadedMB = 0
  /** The Worker boot.ts started, until the first thread is opened on it. */
  private early: EarlyWorker | null
  /** The kernel the first Worker compiled. */
  private module: WebAssembly.Module | null = null
  private listeners = new Set<() => void>()
  private previews = new Set<(display: DisplayData, slot: string) => void>()

  constructor(early: EarlyWorker | null = null) {
    super({ stop: early?.setup.stop })
    this.early = early
  }

  protected open(setup: KernelSetup, on: ThreadEvents): KernelThread {
    const early = this.early
    this.early = null
    const worker = early?.worker ?? openKernelWorker({ ...setup, ...(this.module ? { module: this.module } : {}) })
    const heard = (m: KernelReply | WebKernelNote) => {
      if ("type" in m && m.type === "loading") {
        this.loadedMB = m.loadedMB
        this.changed()
      } else if ("type" in m && m.type === "module") this.module = m.module
      else on.message(m)
    }
    // A Worker that failed to load (or threw outside a request) isn't trusted again: the next call starts another.
    const failed = (e: ErrorEvent) => {
      worker.terminate()
      on.exit(e.message || ta("建模内核崩溃了", "The modeling kernel crashed"))
    }
    worker.onmessage = (e: MessageEvent<KernelReply | WebKernelNote>) => heard(e.data)
    worker.onerror = failed
    // After `open` returns (the host reads its events by the thread it returned), before any later message.
    if (early?.said.length)
      queueMicrotask(() => {
        for (const e of early.said) {
          if (e instanceof MessageEvent) heard(e.data)
          else return failed(e as ErrorEvent)
        }
      })
    return worker
  }

  /** Called when the phase, the build progress or the download progress changes. */
  onChange(cb: () => void) {
    this.listeners.add(cb)
    return () => void this.listeners.delete(cb)
  }

  /** Called with an assembly's geometry before its checks are done, and the part it is of. */
  onPreview(cb: (display: DisplayData, slot: string) => void) {
    this.previews.add(cb)
    return () => void this.previews.delete(cb)
  }

  protected override changed() {
    for (const cb of this.listeners) cb()
  }

  protected override previewed(display: DisplayData, slot: string) {
    for (const cb of this.previews) cb(display, slot)
  }

  override async dispose() {
    this.early?.worker.terminate()
    this.early = null
    this.listeners.clear()
    this.previews.clear()
    await super.dispose()
  }
}

/** The page's kernel, on the Worker started early if there is one, started now. */
export function startWebKernel(): WebKernel {
  const kernel = new WebKernel(takeEarlyWorker())
  // One that fails to come up says so in its phase, which the page shows.
  kernel.start().catch(() => {})
  return kernel
}
