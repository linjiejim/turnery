// The engine's handle on the kernel in a thread of its own (a Web Worker on the site, a Node worker thread
// in the desktop app), so a long rebuild never blocks the engine. The OpenCascade wasm heap only grows:
// past RECYCLE_MB the thread is replaced and the part it held is rebuilt in the new one, which the engine
// never notices. Each platform says how to start a thread (`open`) and adds what it has on top.
import { agentLang, ta } from "../../lib/agent-lang"
import type { Appearance, Look } from "../../studio/appearance"
import type { PickInfo } from "../../studio/annotations"
import type { Tree } from "../../studio/dsl"
import { BuildStopped, type BodyFormat, type BuildProgress, type BuildReport, type ComponentSource, type ContextSource, type DisplayData, type Trail } from "../../studio/kernel/build"
import type { Dim } from "../../studio/kernel/dims"
import type { DrawingData, DrawingRequest } from "../../studio/kernel/drawing"
import type { MeasureResult, MeasureSpec } from "../../studio/kernel/measure"
import type { SizesResult } from "../../studio/kernel/sizes"
import type { KernelHost } from "./engine"
import { sharedStop, type KernelOp, type KernelReply, type KernelSetup, type KernelThread, type ThreadEvents } from "./kernel-protocol"
import type { KernelPhase, V3 } from "./protocol"

const RECYCLE_MB = 1400
/** A stopped rebuild ends at the next feature; one stuck inside a long feature gets this long before its thread is ended. */
const STOP_GRACE_MS = 600
/** Idle this long after a call before keeping what was built (so a string of edits isn't held up writing). */
const PERSIST_IDLE_MS = 400
/** One `persist` call's share of the thread: calls from the window wait at most about this long behind it. */
const PERSIST_SLICE_MS = 120

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void }
export type AssetSource = { name: string; bytes: Uint8Array | null; error?: string }
export type RebuildOptions = { background?: boolean; interferences?: BuildReport["interferences"]; deferChecks?: boolean }

/** What one part's kernel in the thread holds: replayed into a replacement thread. */
export type Slot = { assets: AssetSource[]; components: ComponentSource[]; context: ContextSource | null; lastTree: Tree | null }
const newSlot = (): Slot => ({ assets: [], components: [], context: null, lastTree: null })

const closedError = () => new Error(ta("建模内核已关闭", "The modeling kernel is closed"))

export abstract class ThreadKernel implements KernelHost {
  phase: KernelPhase = { phase: "loading" }
  progress: BuildProgress | null = null
  private thread: KernelThread | null = null
  private started: Promise<void> | null = null
  private seq = 0
  private pending = new Map<number, Pending>()
  private stale = false
  /** The part the calls go to, and per part what the thread was last handed (a replacement thread gets the current one again). */
  protected slot = ""
  private slots = new Map<string, Slot>([["", newSlot()]])
  /** Disposed: a late call (a file change already on its way) must not start a new thread. */
  protected closed = false
  /**
   * Bumped to stop the rebuild under way. Shared with the thread where the platform allows (`shared`): it
   * checks the count between features. Without that the count still tells stale progress apart, and a stop
   * that the rebuild can't see ends its thread once the grace is over.
   */
  private readonly stopCount: Int32Array
  private readonly shared: boolean
  /** The rebuild (or file reading, or component preparation) under way, if any: `cancel` waits for it to stop. */
  private building: Promise<unknown> | null = null
  /** Rejects the thread being started (it was ended before it was ready). */
  private abortSpawn: ((e: Error) => void) | null = null
  /** Bumped whenever a thread is ended: a start still on its way then doesn't put its thread in place. */
  private spawns = 0
  private persistTimer: ReturnType<typeof setTimeout> | null = null
  /** Built steps the thread hasn't kept yet (its last `persist` said so, or something was built since). */
  private unkept = false
  /** The thread keeps built steps (a StepStore): they are written out while it is idle. */
  private readonly persists: boolean

  /** `stop`: the shared stop count a thread started before this host already has (sharedStop). */
  constructor(opts: { persists?: boolean; stop?: SharedArrayBuffer } = {}) {
    this.persists = opts.persists ?? false
    const stop = opts.stop ?? sharedStop()
    this.shared = stop !== undefined
    this.stopCount = new Int32Array(stop ?? new ArrayBuffer(4))
  }

  /** Start a thread: `setup` goes to it before any request, and it reports to `on`, never before `open` returns. */
  protected abstract open(setup: KernelSetup, on: ThreadEvents): KernelThread
  /** Before a thread is started (the desktop app finds the folder its steps go in). */
  protected async beforeOpen(): Promise<void> {}
  /** The phase or the progress changed. */
  protected changed(): void {}
  /** The thread shows `display` (an assembly's geometry before its checks) for the part in `slot`. */
  protected previewed(_display: DisplayData, _slot: string): void {}
  /** A stop was asked for; the stop count has moved on. */
  protected stopping(): void {}
  /** Let go of what the host holds besides its thread (when disposed). */
  protected async release(): Promise<void> {}

  /** Start the thread now (the app does this at launch so the first command is fast). */
  start() {
    this.started ??= this.spawn()
    return this.started
  }

  private async spawn(): Promise<void> {
    const n = this.spawns
    await this.beforeOpen()
    if (this.closed) throw closedError()
    // Ended (cancelled, replaced) while getting ready: no thread for that start.
    if (n !== this.spawns) throw new BuildStopped()
    return new Promise<void>((resolve, reject) => {
      this.abortSpawn = reject
      const thread: KernelThread = this.open(this.shared ? { stop: this.stopCount.buffer as SharedArrayBuffer } : {}, {
        message: (m: KernelReply) => {
          if ("type" in m) {
            // Left over from a rebuild that was stopped: not the part being opened now.
            if ((m.type === "progress" || m.type === "preview") && m.gen !== undefined && m.gen !== this.stopGen()) return
            if (m.type === "progress") {
              this.progress = m.progress
              this.changed()
            } else if (m.type === "preview") {
              this.previewed(m.display, this.slot)
            } else if (m.type === "ready") {
              if (this.thread === thread) this.abortSpawn = null
              this.setPhase({ phase: "ready" })
              resolve()
            } else {
              if (this.thread === thread) this.abortSpawn = null
              this.setPhase({ phase: "error", message: m.error })
              reject(new Error(m.error))
            }
            return
          }
          const p = this.pending.get(m.id)
          if (!p) return
          this.pending.delete(m.id)
          if (m.ok) {
            if (m.heapMB > RECYCLE_MB) this.stale = true
            p.resolve(m.result)
          } else p.reject(m.stopped ? new BuildStopped() : new Error(m.error))
        },
        exit: (why: string) => {
          if (this.thread !== thread) return
          this.thread = null
          this.started = null
          this.abortSpawn = null
          for (const p of this.pending.values()) p.reject(new Error(ta(`建模内核意外退出（${why}），下一次调用会自动重启`, `The modeling kernel quit unexpectedly (${why}); the next call restarts it`)))
          this.pending.clear()
          // Gone before it was ever ready (its script didn't load): say so rather than loading forever.
          if (this.phase.phase === "loading") this.setPhase({ phase: "error", message: why })
          reject(new Error(why))
        },
      })
      this.thread = thread
    })
  }

  private setPhase(p: KernelPhase) {
    this.phase = p
    this.changed()
  }

  /** The stop count now: work that began at another count was stopped. */
  protected stopGen() {
    return Atomics.load(this.stopCount, 0)
  }

  /** `gen`: the stop count when the work this call is part of began (a rebuild takes it before reading its cache). */
  protected async call<T>(op: KernelOp, args: unknown[], gen = this.stopGen()): Promise<T> {
    if (this.closed) throw closedError()
    // `started`, not `thread`: a thread being started has none yet, and starting a second one would orphan it.
    if (this.stale || !this.started) await this.restart()
    else await this.start()
    // Stopped while the thread was starting: this call belonged to the load that was cancelled.
    if (gen !== this.stopGen()) throw new BuildStopped()
    if (this.persists) this.persistLater()
    return this.post<T>(op, args, gen)
  }

  /** Hand the current thread a request. `gen` -1: never stopped (bringing a replacement thread up to date). */
  private post<T>(op: KernelOp, args: unknown[], gen: number): Promise<T> {
    const id = ++this.seq
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
      this.thread!.postMessage({ id, op, args, lang: agentLang(), gen })
    })
  }

  /** The rebuild, file reading or component preparation a cancel should wait for. */
  protected track<T>(job: Promise<T>): Promise<T> {
    this.building = job
    const done = () => {
      if (this.building === job) this.building = null
    }
    void job.then(done, done)
    return job
  }

  /** End the thread (the next call starts another); whatever waits on it is told `why`. */
  private endThread(why: Error) {
    const old = this.thread
    this.spawns++
    this.thread = null
    this.started = null
    this.abortSpawn?.(why)
    this.abortSpawn = null
    for (const p of this.pending.values()) p.reject(why)
    this.pending.clear()
    if (old) void old.terminate()
  }

  /**
   * Keep what the thread built, on the thread as it is: not through `call`, which would first replace a thread
   * grown too big, and the steps with it. `flush`: wait for the folder's upkeep too (the thread is about to end).
   */
  private async keepBuilt(budgetMs: number, flush = false): Promise<number> {
    if (!this.started || this.closed) return 0
    await this.started
    if (!this.thread) return 0
    return this.post<number>("persist", [budgetMs, flush], -1)
  }

  /**
   * Keep what the thread built (kernel/build.ts, StepStore) once it has been idle a moment, a slice at a
   * time: the next call from the window waits at most one slice behind it.
   */
  private persistLater(delay = PERSIST_IDLE_MS) {
    this.unkept = true
    if (this.persistTimer) clearTimeout(this.persistTimer)
    this.persistTimer = setTimeout(() => void this.persistSlice(), delay)
    // Never keeps a CLI command from ending (a browser's timer is a number, with no `unref`).
    ;(this.persistTimer as unknown as { unref?: () => void }).unref?.()
  }

  private async persistSlice() {
    this.persistTimer = null
    if (this.closed || !this.thread || !this.unkept) return
    if (this.pending.size) return this.persistLater()
    try {
      const left = await this.keepBuilt(PERSIST_SLICE_MS)
      if (left > 0) this.persistLater(20)
      else this.unkept = false
    } catch {
      /* a thread that went away kept what it had */
    }
  }

  /**
   * Stop the rebuild under way (the person cancelled the load, or opened another part). Where the thread
   * shares the stop count it stops at the next feature, keeping the ones built; one stuck inside a long
   * feature, or one that can't see the count, has its thread ended once the grace is over (the parts it held
   * are built again, or read back from the store, when opened again). `reset`: the thread was ended, so it
   * holds no part now.
   */
  async cancel(): Promise<"idle" | "stopped" | "reset"> {
    Atomics.add(this.stopCount, 0, 1)
    this.stopping()
    this.progress = null
    this.changed()
    const busy = this.building
    if (!busy) return "idle"
    let timer: ReturnType<typeof setTimeout> | undefined
    const stopped = await Promise.race([busy.then(() => true, () => true), new Promise<boolean>((r) => (timer = setTimeout(() => r(false), STOP_GRACE_MS)))])
    clearTimeout(timer)
    if (stopped) return "stopped"
    this.endThread(new BuildStopped())
    this.stale = false
    // Nothing to replay into the next thread: the part that was loading isn't open in it.
    this.slot = ""
    this.slots = new Map([["", newSlot()]])
    return "reset"
  }

  /** A fresh thread holding the same files and tree as the old one. */
  private async restart() {
    this.stale = false
    if (this.thread || this.started) this.endThread(new Error(ta("建模内核换了一个新线程，请再试一次", "The modeling kernel moved to a new thread: try again")))
    await this.start()
    // Not stopped by a cancel: the engine counts on the part it last built being there.
    const send = (op: KernelOp, args: unknown[]) => this.post(op, args, -1)
    // The other parts' kernels are gone with the old thread: the next `use` of each says it's empty.
    const cur = this.slots.get(this.slot) ?? newSlot()
    this.slots = new Map([[this.slot, cur]])
    await send("use", [this.slot])
    if (cur.assets.length) await send("setAssets", [cur.assets])
    if (cur.components.length) await send("setComponents", [cur.components])
    if (cur.context) await send("setContext", [cur.context])
    if (cur.lastTree) await send("rebuild", [cur.lastTree])
  }

  /** What the current part's kernel was handed. */
  protected get cur() {
    let s = this.slots.get(this.slot)
    if (!s) this.slots.set(this.slot, (s = newSlot()))
    return s
  }

  /** One kernel per part in the thread: true when this part's starts empty (the engine hands everything over again). */
  async use(slot: string) {
    const fresh = await this.call<boolean>("use", [slot])
    this.slot = slot
    if (fresh) this.slots.set(slot, newSlot())
    return fresh
  }

  async setAssets(list: AssetSource[]) {
    this.cur.assets = list
    // Reading a big STEP takes a while: a cancel waits for it, then ends the thread.
    await this.track(this.call<void>("setAssets", [list]))
  }

  /** An assembly's components; kept for a replacement thread too. */
  async setComponents(list: ComponentSource[]) {
    this.cur.components = list
    await this.call<void>("setComponents", [list])
  }

  /** The context of a part edited inside an assembly; kept for a replacement thread too. */
  async setContext(ctx: ContextSource | null) {
    this.cur.context = ctx
    await this.call<void>("setContext", [ctx])
  }

  rebuild(tree: Tree, options: RebuildOptions = {}): Promise<BuildReport> {
    // The stop count now, before anything is read: a cancel from here on stops this rebuild.
    const gen = this.stopGen()
    return this.track(
      this.rebuilding(tree, options, gen).finally(() => {
        this.progress = null
        this.changed()
      }),
    )
  }

  /** A rebuild, `gen` its stop count (the desktop app puts its caches around it). */
  protected rebuilding(tree: Tree, options: RebuildOptions, gen: number): Promise<BuildReport> {
    return this.build(tree, { interferences: options.interferences, deferChecks: options.deferChecks }, gen)
  }

  /** Rebuild in the thread; the tree is kept for a replacement thread. */
  protected async build(tree: Tree, options: { interferences?: BuildReport["interferences"]; deferChecks?: boolean }, gen: number) {
    const r = await this.call<BuildReport>("rebuild", [tree, options], gen)
    this.cur.lastTree = tree
    return r
  }

  /** Only colours changed: the thread takes the tree without rebuilding (false: rebuild instead). */
  async restyle(tree: Tree) {
    const ok = await this.call<boolean>("restyle", [tree])
    if (ok) this.cur.lastTree = tree
    return ok
  }

  looks() {
    return this.call<{ name: string; look: Look; here?: Appearance; trail?: Trail }[]>("looks", [])
  }
  inspect(what: "body" | "faces" | "edges" | "seams", selector?: unknown) {
    return this.call<string>("inspect", [what, selector])
  }
  display(index?: number) {
    return this.call<DisplayData>("display", [index])
  }
  pick(kind: "face" | "edge", hash: number, point: V3) {
    return this.call<PickInfo | null>("pick", [kind, hash, point])
  }
  locate(kind: "face" | "edge", selector: unknown, before?: number) {
    return this.call<number[] | null>("locate", [kind, selector, before])
  }
  selectorFor(kind: "face" | "edge", hashes: number[], before: number) {
    return this.call<{ selector: Record<string, unknown>; count: number } | null>("selectorFor", [kind, hashes, before])
  }
  faceEdges(hash: number, before: number) {
    return this.call<number[]>("faceEdges", [hash, before])
  }
  measure(targets: MeasureSpec[]) {
    return this.call<MeasureResult | null>("measure", [targets])
  }
  sizes(names: string[]) {
    return this.call<SizesResult | null>("sizes", [names])
  }
  dimensions() {
    return this.call<Dim[]>("dimensions", [])
  }
  drawing(withIso: boolean, req?: DrawingRequest) {
    return this.call<DrawingData | null>("drawing", [withIso, req])
  }
  exportBody(format: BodyFormat, index?: number) {
    return this.call<Uint8Array | null>("exportBody", [format, index])
  }

  async dispose() {
    if (this.persistTimer) clearTimeout(this.persistTimer)
    this.persistTimer = null
    // What was built and not kept yet (a CLI command that ends at once): kept now, for a while at most.
    if (this.thread && this.unkept && !this.pending.size) {
      let timer: ReturnType<typeof setTimeout> | undefined
      await Promise.race([this.keepBuilt(Infinity, true).catch(() => 0), new Promise((r) => (timer = setTimeout(r, 5000)))])
      clearTimeout(timer)
    }
    this.closed = true
    await this.release()
    const t = this.thread
    this.thread = null
    if (t) await t.terminate()
  }
}
