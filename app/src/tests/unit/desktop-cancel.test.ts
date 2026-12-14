// Cancelling a load: the person stops opening a part (or opens another), the window is free at once, and
// nothing of the stopped load turns up on the part opened next.
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { describe, expect, it } from "vitest"
import { Engine, type KernelHost } from "@/desktop/core/engine"
import type { KernelPhase, Snapshot } from "@/desktop/core/protocol"
import { BuildStopped, type BuildReport, type DisplayData } from "@/studio/kernel/build"
import type { Tree } from "@/studio/dsl"
import type { KernelRequest, KernelSetup, KernelThread, ThreadEvents } from "@/desktop/core/kernel-protocol"
import { ThreadKernel } from "@/desktop/core/thread-kernel"
import { DesktopKernel } from "../../../../desktop/src/engine/kernel-host"
import { memFiles } from "./mem-files"
import { fakeLibrary } from "./library-fixtures"

const report = (tree: Tree): BuildReport => ({ params: {}, features: [], lastOk: tree.features.length - 1, body: null, ms: 0 })
const display = (index = 0): DisplayData => ({ index, mesh: null, groups: [], edges: null, edgeGroups: [], sketch: null, bbox: null, threads: [] })

/**
 * A kernel whose parts named in `slow` take until `finish` (or a cancel) to build, like a big part does.
 * One part at a time, as the real one: it records which part each rebuild was for.
 */
class SlowKernel implements KernelHost {
  phase: KernelPhase = { phase: "ready" }
  progress = null
  slow = new Set<string>()
  /** Parts whose kernel comes back empty (dropped to make room): the engine builds them again. */
  fresh = new Set<string>()
  built: string[] = []
  stopped: string[] = []
  private slot = ""
  private current: { slot: string; finish: () => void; stop: () => void } | null = null
  async use(slot: string) {
    this.slot = slot
    return this.fresh.delete(slot)
  }
  rebuild(tree: Tree) {
    const slot = this.slot
    if (!this.slow.has(slot)) {
      this.built.push(slot)
      return Promise.resolve(report(tree))
    }
    return new Promise<BuildReport>((resolve, reject) => {
      this.current = {
        slot,
        finish: () => {
          this.built.push(slot)
          resolve(report(tree))
        },
        stop: () => {
          this.stopped.push(slot)
          reject(new BuildStopped())
        },
      }
    })
  }
  /** The slow rebuild under way finishes. */
  finish() {
    const c = this.current
    this.current = null
    c?.finish()
  }
  get busy() {
    return this.current?.slot ?? null
  }
  async cancel() {
    const c = this.current
    if (!c) return "idle" as const
    this.current = null
    c.stop()
    return "stopped" as const
  }
  inspect = async () => ""
  display = async (index?: number) => display(index)
  pick = async () => null
  locate = async () => null
  selectorFor = async () => null
  faceEdges = async () => []
  measure = async () => null
  sizes = async () => null
  dimensions = async () => []
  drawing = async () => null
  exportBody = async () => null
}

const PART = JSON.stringify({ params: {}, features: [{ id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 10, h: 10 }] }] })

function setup() {
  const mem = memFiles()
  for (const name of ["a", "b", "big"]) mem.disk.set(`/p/${name}.turnery.json`, PART)
  const kernel = new SlowKernel()
  kernel.slow.add("/p/big.turnery.json")
  const engine = new Engine({ kernel, files: mem.files, library: fakeLibrary().port })
  const snapshots: Snapshot[] = []
  engine.on((e) => e.type === "snapshot" && snapshots.push(e.snapshot))
  const open = (p: string, actor: "user" | "agent" = "user") => engine.run("open_part", { path: p }, { actor })
  /** Until the slow part's rebuild has started. */
  const loadingBig = async () => {
    for (let i = 0; i < 100 && kernel.busy !== "/p/big.turnery.json"; i++) await new Promise((r) => setTimeout(r, 2))
    expect(kernel.busy).toBe("/p/big.turnery.json")
  }
  return { engine, kernel, mem, snapshots, open, loadingBig }
}

describe("cancelling a load", () => {
  it("drops queued library reads when the assembly they describe was cancelled", async () => {
    const { engine, kernel, mem, open } = setup()
    const part = "/p/main.turnery-asm.json"
    mem.disk.set(part, JSON.stringify({ params: {}, features: [{ id: "a", op: "component", file: "a.turnery.json" }] }))
    kernel.slow.add(part)
    const opening = open(part)
    await expect.poll(() => kernel.busy).toBe(part)
    const ctx = { actor: "user" as const, part }
    const status = engine.run("library_status", {}, ctx)
    const diff = engine.run("library_update", { file: "a.turnery.json" }, ctx)
    // A mistaken second load would finish, so we can count it without timing out.
    kernel.slow.delete(part)
    const next = open("/p/a.turnery.json")
    expect((await opening).cancelled).toBe(true)
    expect((await next).ok).toBe(true)
    expect(kernel.built).toEqual(["/p/a.turnery.json"])
    expect(engine.docState(part)).toBeNull()
    expect((await status).cancelled).toBe(true)
    expect((await diff).cancelled).toBe(true)
    // IPC may deliver the query after the part has already changed.
    expect((await engine.run("library_status", {}, { ...ctx, currentOnly: true })).cancelled).toBe(true)
    await expect(engine.kernelCall(part, { op: "sizes", parts: ["a"] }, true)).rejects.toBeInstanceOf(BuildStopped)
    expect(kernel.built).toEqual(["/p/a.turnery.json"])
    expect((await open(part)).ok).toBe(true)
    expect((await engine.run("library_status", {}, ctx)).ok).toBe(true)
  })

  it("opens only the last destination queued while an assembly is stopping", async () => {
    const { engine, kernel, open, loadingBig } = setup()
    const first = open("/p/big.turnery.json")
    await loadingBig()
    const intermediate = open("/p/a.turnery.json")
    const last = open("/p/b.turnery.json")
    expect((await first).cancelled).toBe(true)
    expect((await intermediate).cancelled).toBe(true)
    expect((await last).ok).toBe(true)
    expect(kernel.built).toEqual(["/p/b.turnery.json"])
    expect(engine.snapshot().active).toBe("/p/b.turnery.json")
  })

  it("stops opening a part when asked: the window goes back to what it showed, and the part isn't left half open", async () => {
    const { engine, kernel, open, loadingBig } = setup()
    expect((await open("/p/a.turnery.json")).ok).toBe(true)
    const opening = open("/p/big.turnery.json")
    await loadingBig()
    expect(engine.snapshot().loading).toMatchObject({ path: "/p/big.turnery.json", cancellable: true })
    expect(await engine.cancelLoading()).toBe(true)
    const r = await opening
    expect(r).toMatchObject({ ok: false, cancelled: true })
    expect(r.text).toMatch(/取消|canceled/i)
    expect(kernel.stopped).toEqual(["/p/big.turnery.json"])
    const s = engine.snapshot()
    expect(s.active).toBe("/p/a.turnery.json")
    expect(s.loading).toBeNull()
    expect(s.parts.map((p) => p.path)).toEqual(["/p/a.turnery.json"])
    // Nothing left to stop.
    expect(await engine.cancelLoading()).toBe(false)
  })

  it("opening another part stops the one loading, without waiting for it", async () => {
    const { engine, kernel, open, loadingBig } = setup()
    const opening = open("/p/big.turnery.json")
    await loadingBig()
    const other = await open("/p/b.turnery.json")
    expect(other.ok).toBe(true)
    expect((await opening).ok).toBe(false)
    // The big part never finished; the other one was built after it stopped.
    expect(kernel.stopped).toEqual(["/p/big.turnery.json"])
    expect(kernel.built).toEqual(["/p/b.turnery.json"])
    expect(engine.snapshot().active).toBe("/p/b.turnery.json")
    expect(engine.docState()?.path).toBe("/p/b.turnery.json")
  })

  it("opening the cancelled part again carries on and opens it", async () => {
    const { engine, kernel, open, loadingBig } = setup()
    const first = open("/p/big.turnery.json")
    await loadingBig()
    await engine.cancelLoading()
    expect((await first).ok).toBe(false)
    const again = open("/p/big.turnery.json")
    await loadingBig()
    kernel.finish()
    expect((await again).ok).toBe(true)
    expect(engine.snapshot().active).toBe("/p/big.turnery.json")
    expect(engine.docState()?.error).toBeUndefined()
  })

  it("never puts a stopped load's preview on the part opened next", async () => {
    const { engine, open, loadingBig, kernel } = setup()
    kernel.slow.add("/p/b.turnery.json")
    const opening = open("/p/big.turnery.json")
    await loadingBig()
    const next = open("/p/b.turnery.json")
    await opening
    for (let i = 0; i < 100 && kernel.busy !== "/p/b.turnery.json"; i++) await new Promise((r) => setTimeout(r, 2))
    // The old load's geometry arrives late: it is for the big part, not the one loading now.
    engine.kernelPreview({ ...display(), provisional: true }, "/p/big.turnery.json")
    kernel.finish()
    await next
    expect(engine.docState("/p/b.turnery.json")?.preview).toBeUndefined()
  })

  it("leaves an agent's open alone when the window opens another part (that one waits its turn)", async () => {
    const { engine, kernel, open, loadingBig } = setup()
    const agent = open("/p/big.turnery.json", "agent")
    await loadingBig()
    const user = open("/p/a.turnery.json")
    await new Promise((r) => setTimeout(r, 20))
    expect(kernel.stopped).toEqual([])
    kernel.finish()
    expect((await agent).ok).toBe(true)
    expect((await user).ok).toBe(true)
    expect(kernel.built).toEqual(["/p/big.turnery.json", "/p/a.turnery.json"])
    expect(engine.snapshot().active).toBe("/p/a.turnery.json")
  })

  it("a load the window started by drawing a part gives way too, and isn't started again by drawing it", async () => {
    const { engine, kernel, open, loadingBig } = setup()
    kernel.slow.clear()
    expect((await open("/p/big.turnery.json")).ok).toBe(true)
    expect((await open("/p/a.turnery.json")).ok).toBe(true)
    // The big part's kernel was dropped to make room: drawing it builds it again, slowly.
    kernel.slow.add("/p/big.turnery.json")
    kernel.fresh.add("/p/big.turnery.json")
    kernel.built = []
    const draw = engine.kernelCall("/p/big.turnery.json", { op: "display" })
    await loadingBig()
    expect((await open("/p/b.turnery.json")).ok).toBe(true)
    await expect(draw).rejects.toBeInstanceOf(BuildStopped)
    expect(kernel.built).toEqual(["/p/b.turnery.json"])
    // Asking to draw it again doesn't start the load the person cancelled; opening it does.
    await expect(engine.kernelCall("/p/big.turnery.json", { op: "display" })).rejects.toBeInstanceOf(BuildStopped)
    expect(kernel.busy).toBeNull()
    const again = open("/p/big.turnery.json")
    await loadingBig()
    kernel.finish()
    expect((await again).ok).toBe(true)
    expect(engine.docState("/p/big.turnery.json")?.error).toBeUndefined()
    await expect(engine.kernelCall("/p/big.turnery.json", { op: "display" })).resolves.toMatchObject({ index: 0 })
  })

  it("doesn't let a cancel stop a whole-tree edit half applied", async () => {
    const { engine, kernel, mem, open } = setup()
    expect((await open("/p/a.turnery.json")).ok).toBe(true)
    kernel.slow.add("/p/a.turnery.json")
    const tree = { params: {}, features: [...JSON.parse(PART).features, { id: "s2", op: "sketch", on: { plane: "XY", offset: 5 }, shapes: [{ type: "rect", w: 4, h: 4 }] }] }
    const edit = engine.run("set_tree", { tree }, { actor: "agent" })
    for (let i = 0; i < 100 && !kernel.busy; i++) await new Promise((r) => setTimeout(r, 2))
    expect(engine.snapshot().loading?.cancellable).toBe(false)
    expect(await engine.cancelLoading()).toBe(false)
    kernel.finish()
    expect((await edit).ok).toBe(true)
    // Applied in full: saved, and the window can draw it.
    expect(JSON.parse(String(mem.disk.get("/p/a.turnery.json"))).features).toHaveLength(2)
    await expect(engine.kernelCall("/p/a.turnery.json", { op: "display" })).resolves.toMatchObject({ index: 0 })
  })

  it("builds a part again after a cancelled forced rebuild, instead of taking the half built one", async () => {
    const { engine, kernel, mem, open, loadingBig } = setup()
    kernel.slow.clear()
    expect((await open("/p/a.turnery.json")).ok).toBe(true)
    // Opened inside an assembly: its kernel must take the context, so it is built again (forced).
    mem.disk.set("/p/asm.turnery-asm.json", JSON.stringify({ params: {}, features: [{ id: "c", op: "component", file: "big.turnery.json" }] }))
    expect((await open("/p/big.turnery.json")).ok).toBe(true)
    kernel.slow.add("/p/big.turnery.json")
    const inside = engine.run("open_part", { path: "/p/big.turnery.json", context: "/p/asm.turnery-asm.json" }, { actor: "user" })
    await loadingBig()
    await engine.cancelLoading()
    expect((await inside).cancelled).toBe(true)
    // Drawing it doesn't take the half built kernel; opening it again builds it.
    kernel.built = []
    await expect(engine.kernelCall("/p/big.turnery.json", { op: "display" })).rejects.toBeInstanceOf(BuildStopped)
    const again = open("/p/big.turnery.json")
    await loadingBig()
    kernel.finish()
    expect((await again).ok).toBe(true)
    expect(kernel.built).toEqual(["/p/big.turnery.json"])
  })

  it("doesn't offer to cancel an edit being applied", async () => {
    const { engine, kernel, open } = setup()
    expect((await open("/p/a.turnery.json")).ok).toBe(true)
    kernel.slow.add("/p/a.turnery.json")
    const edit = engine.run("set_params", { params: { w: 3 } }, { actor: "agent" })
    for (let i = 0; i < 100 && !kernel.busy; i++) await new Promise((r) => setTimeout(r, 2))
    expect(engine.snapshot().loading?.cancellable).toBe(false)
    expect(await engine.cancelLoading()).toBe(false)
    kernel.finish()
    expect((await edit).ok).toBe(true)
  })
})

describe("stopping the kernel thread", () => {
  // A stand-in for kernel-thread.mjs: "steps" checks the stop count between steps, "stuck" never looks.
  const WORKER = `
    import { parentPort as p, workerData } from 'node:worker_threads';
    const stop = new Int32Array(workerData.stop);
    p.postMessage({ type: 'ready' });
    p.on('message', async ({ id, op, args, gen }) => {
      if (op === 'rebuild') {
        const how = args[0].params.how;
        if (how === 'stuck') { const end = Date.now() + 5000; while (Date.now() < end) {} }
        for (let i = 0; i < 500; i++) {
          if (Atomics.load(stop, 0) !== gen) { p.postMessage({ id, ok: false, error: 'stopped', stopped: true }); return; }
          p.postMessage({ type: 'progress', progress: { stage: 'build', completed: i, total: 500 }, gen });
          await new Promise((r) => setTimeout(r, 5));
        }
        p.postMessage({ id, ok: true, result: { params: {}, features: [], lastOk: -1, body: null, ms: 0 }, heapMB: 1 });
        return;
      }
      p.postMessage({ id, ok: true, result: op === 'use' ? false : op === 'persist' ? 0 : null, heapMB: 1 });
    });
  `

  it("doesn't hang when a load is cancelled while the thread is still starting, and starts one thread at a time", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "turnery-cancel-"))
    const file = path.join(dir, "worker.mjs")
    const started = path.join(dir, "started")
    // Slow to come up (the wasm loading), and counts how many threads were started.
    await writeFile(file, `
      import { appendFileSync } from 'node:fs';
      appendFileSync(${JSON.stringify(started)}, 'x');
      ${WORKER.replace("p.postMessage({ type: 'ready' });", "setTimeout(() => p.postMessage({ type: 'ready' }), 1500);")}
    `)
    const kernel = new DesktopKernel(pathToFileURL(file))
    const tree: Tree = { params: { how: "steps" }, features: [] } as unknown as Tree
    try {
      // The app starts the thread at launch; the first open arrives before it is ready.
      void kernel.start().catch(() => {})
      await kernel.use("a")
      expect((await readFile(started, "utf8")).length).toBe(1)
      // Thread ended (cancelled mid-rebuild), then a rebuild that has to start a new, slow thread is cancelled.
      const stuck = kernel.rebuild({ params: { how: "stuck" }, features: [] } as unknown as Tree).catch((e) => e)
      await new Promise((r) => setTimeout(r, 50))
      expect(await kernel.cancel()).toBe("reset")
      expect(await stuck).toBeInstanceOf(BuildStopped)
      const starting = kernel.rebuild(tree).catch((e) => e)
      await new Promise((r) => setTimeout(r, 100))
      expect(await kernel.cancel()).toBe("reset")
      expect(await starting).toBeInstanceOf(BuildStopped)
      // Free again: the next call gets a working thread.
      await expect(kernel.use("b")).resolves.toBe(false)
    } finally {
      await kernel.dispose()
      await rm(dir, { recursive: true, force: true })
    }
  }, 30_000)

  it("stops a rebuild between steps, or ends a stuck thread and starts afresh", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "turnery-cancel-"))
    const file = path.join(dir, "worker.mjs")
    await writeFile(file, WORKER)
    const kernel = new DesktopKernel(pathToFileURL(file))
    const tree = (how: string): Tree => ({ params: { how }, features: [] }) as unknown as Tree
    try {
      await kernel.use("big")
      expect(await kernel.cancel()).toBe("idle")
      // Between steps: it stops at the next one, and the thread carries on serving.
      const steps = kernel.rebuild(tree("steps"))
      await new Promise((r) => setTimeout(r, 50))
      expect(kernel.progress).not.toBeNull()
      const started = Date.now()
      expect(await kernel.cancel()).toBe("stopped")
      await expect(steps).rejects.toBeInstanceOf(BuildStopped)
      expect(Date.now() - started).toBeLessThan(500)
      expect(kernel.progress).toBeNull()
      expect(await kernel.use("small")).toBe(false)
      // Stuck inside one long step: the thread is ended after a moment, and the next call gets a new one.
      const stuck = kernel.rebuild(tree("stuck"))
      const caught = stuck.catch((e) => e)
      await new Promise((r) => setTimeout(r, 50))
      const t0 = Date.now()
      expect(await kernel.cancel()).toBe("reset")
      expect(Date.now() - t0).toBeLessThan(2000)
      expect(await caught).toBeInstanceOf(BuildStopped)
      await expect(kernel.use("small")).resolves.toBe(false)
    } finally {
      await kernel.dispose()
      await rm(dir, { recursive: true, force: true })
    }
  }, 20_000)

  // The site's case: a page that isn't cross-origin isolated has no SharedArrayBuffer, so its Worker never
  // sees the stop count. An in-process stand-in for the Worker: "rebuild" never answers, like a build busy
  // inside OpenCascade.
  class BusyWorkerKernel extends ThreadKernel {
    opened: KernelSetup[] = []
    ended = 0
    progressFor: number[] = []
    protected open(setup: KernelSetup, on: ThreadEvents): KernelThread {
      this.opened.push(setup)
      setTimeout(() => on.message({ type: "ready" }))
      return {
        postMessage: (m: KernelRequest) => {
          if (m.op === "rebuild") {
            this.progressFor.push(m.gen ?? -1)
            setTimeout(() => on.message({ type: "progress", progress: { stage: "build", completed: 1, total: 2 }, gen: m.gen }), 30)
            return
          }
          setTimeout(() => on.message({ id: m.id, ok: true, result: m.op === "use" ? false : null, heapMB: 1 }))
        },
        terminate: () => void this.ended++,
      }
    }
  }

  it("without shared memory, ends the thread once the grace is over and starts a fresh one", async () => {
    const g = globalThis as { crossOriginIsolated?: boolean }
    const before = g.crossOriginIsolated
    g.crossOriginIsolated = false
    try {
      const kernel = new BusyWorkerKernel()
      await kernel.use("big")
      expect(kernel.opened).toEqual([{}])
      const busy = kernel.rebuild({ params: {}, features: [] } as unknown as Tree).catch((e) => e)
      // The thread has the request (stopped before that, it never gets it).
      for (let i = 0; i < 100 && !kernel.progressFor.length; i++) await new Promise((r) => setTimeout(r, 2))
      const t0 = Date.now()
      expect(await kernel.cancel()).toBe("reset")
      expect(Date.now() - t0).toBeGreaterThanOrEqual(500)
      expect(await busy).toBeInstanceOf(BuildStopped)
      expect(kernel.ended).toBe(1)
      // The stopped build's progress, arriving late, isn't shown.
      await new Promise((r) => setTimeout(r, 50))
      expect(kernel.progress).toBeNull()
      // The next call gets a new thread.
      await expect(kernel.use("small")).resolves.toBe(false)
      expect(kernel.opened).toHaveLength(2)
      await kernel.dispose()
    } finally {
      g.crossOriginIsolated = before
    }
  })

  it("hands the stop count to the thread where memory can be shared", async () => {
    const kernel = new BusyWorkerKernel()
    await kernel.use("a")
    expect(kernel.opened[0].stop).toBeInstanceOf(SharedArrayBuffer)
    await kernel.dispose()
  })
})
