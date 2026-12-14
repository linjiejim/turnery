// The desktop app's kernel host: the shared one (app/src/desktop/core/thread-kernel.ts) on a Node worker
// thread, plus what needs the disk or more threads. An assembly's components are built in parallel threads
// (component-pool.ts), its preview and check results are cached by content, its exact checks run in a
// thread of their own after the model is shown, and the kernel thread keeps built steps on disk.
import { Worker } from "node:worker_threads"
import path from "node:path"
import { ThreadKernel, type AssetSource, type RebuildOptions, type Slot } from "../../../app/src/desktop/core/thread-kernel"
import type { KernelReply, KernelRequest, KernelSetup, KernelThread, ThreadEvents } from "../../../app/src/desktop/core/kernel-protocol"
import type { Tree } from "../../../app/src/studio/dsl"
import type { BuildReport, DisplayData, ComponentSource, ContextSource } from "../../../app/src/studio/kernel/build"
import { BuildStopped } from "../../../app/src/studio/kernel/build"
import { agentLang, ta } from "../../../app/src/lib/agent-lang"
import { ComponentPool } from "./component-pool"
import { fileURLToPath } from "node:url"
import { placementKeys, RecentDisplays, unchangedPairs } from "./display-cache"
import { ProjectPreview, readPreview } from "./project-preview"
import { AssemblyCache, assemblyKey, templateKey } from "./assembly-cache"
import type { KernelThreadData } from "./kernel-thread"

export class DesktopKernel extends ThreadKernel {
  private pool: ComponentPool
  private cache: Promise<AssemblyCache | null>
  private diagnosticWorkers = new Map<string, Worker>()
  private generations = new Map<string, number>()
  private projectPreview = new ProjectPreview()
  /** Per assembly: the project folder its preview is cached in (none: beside the assembly). */
  private previewRoots = new Map<string, string | null>()
  private writes = new Set<Promise<void>>()
  /** The last preview the kernel thread sent: what an assembly's cache keeps. */
  private preview: DisplayData | null = null
  private recent = new RecentDisplays()
  private ready = new WeakMap<Slot, { key: string; save: boolean }>()
  private priorChecks = new WeakMap<Slot, { keys: Map<string, string>; pairs: NonNullable<BuildReport["interferences"]> }>()
  private prepared: { slot: string; key: string; hit: boolean; save: boolean } | null = null
  /** Where the main thread keeps built steps: one folder per build of the app, beside the components'. */
  private readonly steps: Promise<string | null>
  /** The folder a kernel thread started now keeps its steps in (null: none). */
  private stepsDir: string | null = null

  constructor(
    private readonly file: URL,
    private readonly onPhase: () => void = () => {},
    private readonly onPreview: (display: DisplayData, slot: string) => void = () => {},
    private readonly onDiagnostics: (path: string, report: BuildReport) => void = () => {},
  ) {
    super({ persists: true })
    this.pool = new ComponentPool(file)
    this.cache = this.pool.directory.then((dir) => dir ? new AssemblyCache(path.join(dir, "assemblies")) : null)
    this.steps = this.pool.directory.then((dir) => (dir ? path.join(path.dirname(path.dirname(dir)), "steps", path.basename(dir)) : null))
  }

  /**
   * A thread on the kernel bundle. OpenCascade prints (STEP statistics, warnings) to stdout. Under
   * `turnery mcp` stdout is the protocol channel, so the thread gets its own streams and its chatter goes
   * to stderr.
   */
  private worker(workerData?: KernelThreadData) {
    const worker = new Worker(this.file, { stdout: true, stderr: true, ...(workerData ? { workerData } : {}) })
    worker.stdout.on("data", (b: Buffer) => process.stderr.write(b))
    worker.stderr.on("data", (b: Buffer) => process.stderr.write(b))
    return worker
  }

  protected override async beforeOpen() {
    this.stepsDir = process.env.TURNERY_NO_STEP_CACHE ? null : await this.steps
  }

  protected open(setup: KernelSetup, on: ThreadEvents): KernelThread {
    this.ready = new WeakMap()
    const worker = this.worker({ ...setup, ...(this.stepsDir ? { steps: this.stepsDir } : {}) })
    worker.on("message", (m: KernelReply) => on.message(m))
    worker.on("error", (e) => on.exit(e.message))
    worker.on("exit", (code) => on.exit(`exit ${code}`))
    return worker
  }

  protected override changed() {
    this.onPhase()
  }

  protected override previewed(display: DisplayData) {
    // The interactive worker has already prepared this mesh. Its display request
    // can consume it directly, without another topology walk or a second upload.
    this.preview = display
  }

  /** The components being built stop too. */
  protected override stopping() {
    this.pool.abort()
  }

  /** A dependency change invalidates any in-flight result for this slot. */
  private cancelDiagnostics() {
    this.generations.set(this.slot, (this.generations.get(this.slot) ?? 0) + 1)
    const prior = this.diagnosticWorkers.get(this.slot)
    if (prior) { this.diagnosticWorkers.delete(this.slot); void prior.terminate() }
  }

  async preparePreview(file: string, tree: Tree, assets: ComponentSource["assets"], components: ComponentSource[], context: ContextSource | null, root: string | null = null) {
    this.prepared = null
    this.previewRoots.set(file, root)
    const directory = await this.pool.directory
    if (!directory || !tree.features.length) return
    const inputs = [tree, assets ?? [], components, context]
    const key = assemblyKey(inputs)
    const build = path.basename(directory)
    const start = performance.now()
    const fromMemory = this.recent.get(key)
    // Templates never reference external STEP data or an enclosing assembly.
    const shipped = fromMemory || context || assets?.length || components.some(c => c.bytes) ? null : templateKey(inputs)
    const bundled = !shipped ? null : await readPreview(fileURLToPath(new URL("../templates/" + shipped + ".preview", this.file)), shipped, build)
    const display = fromMemory ?? bundled ?? await this.projectPreview.read(file, key, build, root)
    this.prepared = { slot: file, key, hit: !!display, save: !!bundled || !display }
    if (process.env.TURNERY_PROFILE) process.stderr.write(`CACHE ${fromMemory ? "memory" : bundled ? "template" : display ? "project" : "miss"} ${Math.round(performance.now()-start)} ms\n`)
    if (display) this.onPreview({ ...display, provisional: true }, file)
  }

  private savePreview(slot: string, key: string, display: DisplayData) {
    if (!path.isAbsolute(slot) || !display.mesh) return
    const root = this.previewRoots.get(slot)
    const write = this.pool.directory.then(dir => dir ? this.projectPreview.write(slot, key, path.basename(dir), display, root) : undefined)
    this.writes.add(write)
    void write.finally(() => this.writes.delete(write))
  }

  override async display(index?: number) {
    if (index !== undefined) return super.display(index)
    const state = this.ready.get(this.cur)
    const frame = state && this.recent.get(state.key, this.cur)
    if (frame) return frame
    const display = await super.display()
    if (state && state === this.ready.get(this.cur)) {
      this.recent.put(state.key, this.cur, display)
      if (state.save) this.savePreview(this.slot, state.key, display)
      state.save = false
    }
    return display
  }

  override async setAssets(list: AssetSource[]) {
    this.cancelDiagnostics()
    await super.setAssets(list)
  }

  /** An assembly's components, built in parallel threads (or read from their cache) before the kernel gets them. */
  override async setComponents(list: ComponentSource[]) {
    this.cancelDiagnostics()
    const gen = this.stopGen()
    this.progress = { stage: "prepare", completed: 0, total: list.length }
    this.onPhase()
    const prepared = await this.track(
      this.pool.prepare(list, (completed, total, label) => {
        if (gen !== this.stopGen()) return
        this.progress = { stage: "prepare", completed, total, label }
        this.onPhase()
      }),
    )
    // Cancelled while the components were being built: the assembly isn't opened.
    if (gen !== this.stopGen()) throw new BuildStopped()
    await super.setComponents(prepared)
  }

  override async setContext(ctx: ContextSource | null) {
    this.cancelDiagnostics()
    await super.setContext(ctx)
  }

  protected override async rebuilding(tree: Tree, { background = false }: RebuildOptions, gen: number) {
    const slot = this.slot
    const generation = (this.generations.get(slot) ?? 0) + 1
    this.generations.set(slot, generation)
    const prior = this.diagnosticWorkers.get(slot)
    if (prior) { void prior.terminate(); this.diagnosticWorkers.delete(slot) }
    const assembly = tree.features.some((f) => f.op === "component")
    this.ready.delete(this.cur)
    const key = assemblyKey([tree, this.cur.assets, this.cur.components, this.cur.context])
    const shown = this.prepared?.slot === slot && this.prepared.key === key && this.prepared.hit
    const save = !shown || this.prepared?.save === true
    this.prepared = null
    const cache = await this.cache
    const cached = assembly ? await cache?.get(key) : null
    this.preview = null
    if (!shown && cached) this.onPreview({ ...cached.display, provisional: true }, slot)
    const deferred = background && assembly
    const r = await this.build(tree, { interferences: cached?.interferences, deferChecks: deferred }, gen)
    if (process.env.TURNERY_PROFILE) process.stderr.write(`REBUILD ${slot} ${Math.round(r.ms)} ms${r.kept ? ` (${r.kept}/${tree.features.length} steps from the store)` : ""}\n`)
    const valid = !r.paramError && r.features.every(f => f.state !== "error" && f.state !== "skipped")
    const display = this.preview as DisplayData | null
    this.preview = null
    if (valid) {
      this.ready.set(this.cur, { key, save: save && !display })
      if (display) {
        this.recent.put(key, this.cur, display)
        if (save) this.savePreview(slot, key, display)
        if (!r.checksPending) await cache?.put(key, { display, interferences: r.interferences })
      }
    }
    if (deferred && display) {
      const owner = this.cur
      const keys = valid ? placementKeys(tree, owner, display) : new Map<string, string>()
      const known = cached?.interferences ?? unchangedPairs(this.priorChecks.get(owner), keys)
      if (process.env.TURNERY_PROFILE) process.stderr.write(`CACHE pairs ${known.length}\n`)
      this.checkInBackground(slot, generation, tree, { ...owner }, display, key, cache, r, known,
        pairs => this.priorChecks.set(owner, { keys, pairs }))
    }
    return r
  }

  private checkInBackground(slot: string, generation: number, tree: Tree, source: Slot, display: DisplayData, key: string, cache: AssemblyCache | null, initial: BuildReport, known: BuildReport["interferences"], remember: (pairs: NonNullable<BuildReport["interferences"]>) => void) {
    const worker = this.worker()
    this.diagnosticWorkers.set(slot, worker)
    const requests: [KernelRequest["op"], unknown[]][] = [["setAssets", [source.assets]], ["setComponents", [source.components]], ["setContext", [source.context]], ["rebuild", [tree, { interferences: known }]]]
    let index = 0
    let checkedDisplay: DisplayData | null = null
    const send = () => {
      const [op, args] = requests[index]
      worker.postMessage({ id: ++index, op, args, lang: agentLang() } satisfies KernelRequest)
    }
    const finish = () => { if (this.diagnosticWorkers.get(slot) === worker) this.diagnosticWorkers.delete(slot); void worker.terminate() }
    const fail = (message: string) => {
      if (this.generations.get(slot) === generation && !this.closed) this.onDiagnostics(slot, { ...initial, checksPending: false, checksError: message })
      finish()
    }
    worker.on("error", (e) => fail(e.message))
    worker.on("exit", (code) => { if (this.diagnosticWorkers.get(slot) === worker) fail(ta(`检查线程退出：${code}`, `The check thread exited: ${code}`)) })
    worker.on("message", async (m: KernelReply) => {
      if ("type" in m) {
        if (m.type === "ready") send()
        if (m.type === "preview") checkedDisplay = m.display
        if (m.type === "failed") fail(m.error)
        return
      }
      if (!m.ok) { fail(m.error); return }
      if (index < requests.length) { send(); return }
      if (this.generations.get(slot) !== generation || this.closed) { finish(); return }
      const report = m.result as BuildReport
      // Hashes are process-local. The same ordered topology maps check highlights
      // back to the interactive kernel; never publish another worker's hashes.
      const faces = new Map(checkedDisplay?.groups.map((g, i) => [g.hash, display.groups[i]?.hash]))
      const edges = new Map(checkedDisplay?.edgeGroups.map((g, i) => [g.hash, display.edgeGroups[i]?.hash]))
      report.checks?.forEach((c) => { c.faces = c.faces.flatMap((h) => faces.get(h) === undefined ? [] : [faces.get(h)!]); c.edges = c.edges.flatMap((h) => edges.get(h) === undefined ? [] : [edges.get(h)!]) })
      if (report.interferences) remember(report.interferences)
      this.onDiagnostics(slot, report)
      finish()
      if (report.features.every((f) => f.state !== "error" && f.state !== "skipped")) await cache?.put(key, { display, interferences: report.interferences })
    })
  }

  override async restyle(tree: Tree) {
    const ok = await super.restyle(tree)
    if (ok) this.ready.delete(this.cur)
    if (process.env.TURNERY_PROFILE) process.stderr.write(`RESTYLE ${this.slot} ${ok ? "ok" : "needs a rebuild"}\n`)
    return ok
  }

  protected override async release() {
    await Promise.all(this.writes)
    await Promise.all([...this.diagnosticWorkers.values()].map((w) => w.terminate()))
    this.diagnosticWorkers.clear()
    await this.pool.dispose()
  }
}
