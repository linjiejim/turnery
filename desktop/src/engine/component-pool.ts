// Independent component files can build in parallel. Cache native B-reps by the
// complete source content and the worker build, never by file name or mtime.
import { createHash } from "node:crypto"
import { availableParallelism, cpus, freemem, totalmem } from "node:os"
import path from "node:path"
import { mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises"
import { serialize, deserialize } from "node:v8"
import { Worker } from "node:worker_threads"
import type { ComponentSource, CompiledComponent } from "../../../app/src/studio/kernel/build"
import { num, resolveParams, type Scope } from "../../../app/src/studio/expr"
import { componentGeometry } from "../../../app/src/studio/kernel/dependencies"
import type { KernelReply, KernelRequest } from "../../../app/src/desktop/core/kernel-protocol"
import { contentKey } from "./content-key"
import { HOME } from "./home"
import { agentLang, ta } from "../../../app/src/lib/agent-lang"
import { DAY_MS, trimCacheRoot, type CacheLimits } from "./cache-trim"

const hash = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex")

/**
 * Every build's components and assembly previews together (one folder per build, each also held to 128
 * entries and 256 MB of each kind by `ComponentCache.trim`): an update or a build from source leaves its
 * folder behind, so the folders of builds no longer run go first.
 */
export const COMPONENT_LIMITS: CacheLimits = { bytes: 1024 * 1024 * 1024, files: 2_000, staleMs: 14 * DAY_MS }
/** After launch, once the window is up: the folders of old builds go in the background. */
const LAUNCH_TRIM_MS = 10_000

/** A cache entry was just used: the last to go when its folder or the root is trimmed. */
export const touch = (file: string) => {
  const now = new Date()
  void utimes(file, now, now).catch(() => {})
}
/**
 * What a worker builds from a source. Colours, finishes and part info never change the shapes, and neither does the path the
 * assembly names the file by: moving a part to another folder rewrites that path, and the part is still built from
 * the same tree and bytes.
 */
const geometryOf = ({ file: _file, compiled: _compiled, ...s }: ComponentSource): unknown => ({ ...s, ...(s.tree ? { tree: componentGeometry(s.tree) } : {}), ...(s.components ? { components: s.components.map(geometryOf) } : {}) })
export const sourceKey = (s: ComponentSource) => contentKey(geometryOf(s))

/** A disposable cache: corrupt, stale or unwritable entries behave as misses. */
export class ComponentCache {
  constructor(private readonly dir: string) {}
  async get(key: string): Promise<CompiledComponent | null> {
    try {
      const file = path.join(this.dir, `${key}.json`)
      const raw = await readFile(file)
      const payload = raw.subarray(64)
      if (hash(payload) !== raw.subarray(0, 64).toString()) return null
      const data = deserialize(payload) as CompiledComponent
      if (!(Array.isArray(data.parts) && data.parts.every((p) => typeof p.brep === "string" && (p.name === null || typeof p.name === "string")) && Number.isInteger(data.failed))) return null
      touch(file)
      return data
    } catch { return null }
  }
  async put(key: string, value: CompiledComponent) {
    const file = path.join(this.dir, `${key}.json`)
    const temp = `${file}.${process.pid}.tmp`
    try {
      await mkdir(this.dir, { recursive: true })
      const data = serialize(value)
      await writeFile(temp, Buffer.concat([Buffer.from(hash(data)), data]), { mode: 0o600 })
      await rename(temp, file)
    } catch {
      await rm(temp, { force: true }).catch(() => {})
    }
  }
  async trim() {
    try {
      const files = await Promise.all((await readdir(this.dir)).filter((f) => /^[a-f0-9]{64}\.json$/.test(f)).map(async (f) => ({ file: path.join(this.dir, f), ...await stat(path.join(this.dir, f)) })))
      files.sort((a, b) => b.mtimeMs - a.mtimeMs)
      let bytes = 0
      await Promise.all(files.map((f, i) => {
        bytes += f.size
        return i >= 128 || bytes > 256 * 1024 * 1024 ? rm(f.file, { force: true }) : Promise.resolve()
      }))
    } catch { /* Cache maintenance must never block opening a model. */ }
  }
}

type Runner = { worker: Worker; call: (source: ComponentSource) => Promise<CompiledComponent> }

export async function kernelFingerprint(file: URL) {
  const binary = new URL("../vendor/opencascade/replicad_single.wasm", file)
  const [js, wasm] = await Promise.all([readFile(file), readFile(binary)])
  return createHash("sha256").update(js).update(wasm).digest("hex")
}

const MiB = 1024 ** 2

/** Allow for each worker's independent OCCT heap, plus the live view. This
 * budgets admission, not a hard limit on a single part's native allocations. */
export function workerLimit(cores: number, totalMB: number, availableMB: number, idleFraction = 1) {
  const tier = totalMB <= 8192 ? 4 : totalMB <= 16384 ? 6 : 8
  // Let a busy machine keep the original four-way ceiling instead of
  // introducing extra competition. Always leave a logical CPU for the UI.
  const cpuBudget = Math.max(4, Math.ceil(cores * idleFraction))
  return Math.max(1, Math.min(cores - 1, cpuBudget, tier, Math.floor((availableMB - 512) / 256)))
}

function cpuTime() {
  let idle = 0, total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    total += times.idle + times.user + times.sys + times.nice + times.irq
  }
  return { idle, total }
}

function capacity(idle: number) {
  // Electron reports KiB. macOS keeps few pages completely free; allow a
  // fraction of file-backed pages, without counting purgeable pages twice.
  const info = process.getSystemMemoryInfo?.()
  // Plain Node on macOS (CLI and release baking) lacks reclaimable memory
  // figures. Keep its four-worker cap instead of keying off free pages alone.
  if (!info && process.platform === "darwin") return Math.max(1, Math.min(4, availableParallelism() - 1))
  const available = info ? (info.available || info.free + Math.max(info.purgeable || 0, (info.fileBacked || 0) / 2)) / 1024 : freemem() / MiB
  return workerLimit(availableParallelism(), totalmem() / MiB, available, idle)
}

/** Prefer expensive arrays early even when their count comes from shared
 * parameters. Broken expressions must still reach the kernel for diagnosis. */
export function componentCost(source: ComponentSource) {
  const copies = new Map<string, number>()
  let scope: Scope = {}
  try { scope = resolveParams(source.tree?.params ?? {}) } catch { /* invalid parameters */ }
  return (source.tree?.features ?? []).reduce((total, f) => {
    let count = f.op === "sketch" ? Math.max(1, f.shapes.length) : 1
    if (f.op === "linear_pattern" || f.op === "circular_pattern") {
      let n = 4
      try { n = num(f.count, scope) } catch { /* unknown count */ }
      count = n * f.features.reduce((sum, id) => sum + (copies.get(id) ?? 1), 0)
    }
    copies.set(f.id, count)
    return total + count
  }, 0)
}

export class ComponentPool {
  readonly directory: Promise<string | null>
  private runners = new Set<Runner>()
  private cpu = cpuTime()
  private memory = new Map<string, CompiledComponent>()
  private cache: Promise<ComponentCache | null>
  private closed = false
  /** Bumped by `abort`: a preparation under way stops starting components. */
  private round = 0
  private trimmedAll = 0
  private trimmingAll: Promise<void> | null = null

  /** `root`: where every build keeps its folder (tests give their own). */
  constructor(private readonly file: URL, root = path.join(HOME, "cache", "components")) {
    // The bundle includes the kernel and replicad. Include the external WASM too,
    // so even a replaceable OpenCascade binary invalidates old geometry.
    this.directory = kernelFingerprint(file).then((key) => path.join(root, key)).catch(() => null)
    this.cache = this.directory.then((dir) => dir ? new ComponentCache(dir) : null)
    // Not before the window is up, and never keeping a CLI command from ending.
    void this.directory.then((dir) => dir && setTimeout(() => void this.trimAll(), LAUNCH_TRIM_MS).unref())
  }

  /**
   * Keep every build's folder under COMPONENT_LIMITS, at most once a minute. In the background: callers
   * don't wait for it (the promise is for tests).
   */
  trimAll(): Promise<void> {
    if (this.trimmingAll) return this.trimmingAll
    if (Date.now() - this.trimmedAll < 60_000) return Promise.resolve()
    this.trimmedAll = Date.now()
    const job = this.directory.then((dir) => (dir ? trimCacheRoot(path.dirname(dir), path.basename(dir), COMPONENT_LIMITS) : undefined))
    this.trimmingAll = job.finally(() => (this.trimmingAll = null))
    return this.trimmingAll
  }

  private runner(): Runner {
    if (this.closed) throw new Error(ta("零件工作线程已关闭", "The part worker threads are closed"))
    const worker = new Worker(this.file, { stdout: true, stderr: true })
    worker.stdout.on("data", (b: Buffer) => process.stderr.write(b))
    worker.stderr.on("data", (b: Buffer) => process.stderr.write(b))
    let seq = 0
    let pending: { resolve: (c: CompiledComponent) => void; reject: (e: Error) => void } | null = null
    let failure: Error | null = null
    worker.on("message", (m: KernelReply) => {
      if ("type" in m) {
        if (m.type === "failed") { failure = new Error(m.error); pending?.reject(failure); pending = null }
        return
      }
      if (m.ok) pending?.resolve(m.result as CompiledComponent)
      else pending?.reject(new Error(m.error))
      pending = null
    })
    const crashed = (e: Error) => { failure = e; pending?.reject(e); pending = null }
    worker.on("error", crashed)
    worker.on("exit", (code) => crashed(new Error(ta(`零件工作线程退出：${code}`, `A part worker thread exited: ${code}`))))
    const runner: Runner = {
      worker,
      call: (source) => new Promise((resolve, reject) => {
        if (failure) return reject(failure)
        pending = { resolve, reject }
        worker.postMessage({ id: ++seq, op: "compileComponent", args: [source], lang: agentLang() } satisfies KernelRequest)
      }),
    }
    this.runners.add(runner)
    return runner
  }

  async prepare(sources: ComponentSource[], progress: (done: number, total: number, label: string) => void) {
    if (!sources.length) return []
    const round = this.round
    const cache = await this.cache
    const output = [...sources]
    let done = 0
    // Equal sources can have different filenames. Keep the caller's ordering
    // and provenance but schedule only one compile per missing geometry.
    const groups = new Map<string, number[]>()
    sources.forEach((source, i) => {
      const key = sourceKey(source)
      const group = groups.get(key)
      if (group) group.push(i)
      else groups.set(key, [i])
    })
    const finish = (indices: number[], compiled?: CompiledComponent) => {
      if (this.closed || round !== this.round) return
      for (const i of indices) {
        if (compiled) output[i] = { ...sources[i], compiled }
        progress(++done, sources.length, sources[i].file)
      }
    }
    const jobs: { indices: number[]; key: string; cost: number }[] = []
    await Promise.all(Array.from(groups, async ([key, indices]) => {
      const source = sources[indices[0]]
      const hit = this.memory.get(key) ?? await cache?.get(key)
      if (hit || source.error) finish(indices, hit ?? undefined)
      else jobs.push({ indices, key, cost: componentCost(source) })
    }))
    if (round !== this.round || this.closed) return output
    jobs.sort((a, b) => b.cost - a.cost || a.indices[0] - b.indices[0])
    let next = 0
    const now = cpuTime()
    const idle = now.total > this.cpu.total ? (now.idle - this.cpu.idle) / (now.total - this.cpu.total) : 1
    this.cpu = now
    const workers = jobs.length ? Math.min(jobs.length, capacity(idle)) : 0
    if (process.env.TURNERY_PROFILE) process.stderr.write(`PROFILE ${workers} workers for ${jobs.length} uncached components\n`)
    await Promise.all(Array.from({ length: workers }, async () => {
      let runner: Runner | undefined
      try {
        while (next < jobs.length && !this.closed && round === this.round) {
          const { indices, key } = jobs[next++]
          const source = sources[indices[0]]
          let compiled: CompiledComponent | undefined
          try {
            const started = performance.now()
            compiled = await (runner ??= this.runner()).call(source)
            if (process.env.TURNERY_PROFILE) process.stderr.write(`COMPONENT ${source.file} ${Math.round(performance.now() - started)} ms\n`)
            if (round !== this.round || this.closed) return
            this.memory.set(key, compiled)
            if (!compiled.failed) await cache?.put(key, compiled)
          } catch { /* The main kernel retries and reports the actual feature error. */ }
          finish(indices, compiled)
        }
      } finally {
        // Don't keep an idle WASM heap alive for the last, slowest part.
        if (runner && this.runners.delete(runner)) await runner.worker.terminate()
      }
    }))
    if (round !== this.round || this.closed) return output
    for (const key of this.memory.keys()) {
      if (this.memory.size <= 64) break
      this.memory.delete(key)
    }
    if (jobs.length) void cache?.trim()
    void this.trimAll()
    return output
  }

  /** Stop a preparation under way (the load was cancelled): its threads end now, what is cached stays. */
  abort() {
    this.round++
    for (const r of this.runners) void r.worker.terminate()
    this.runners.clear()
  }

  async dispose() {
    this.closed = true
    await Promise.all(Array.from(this.runners, r => r.worker.terminate()))
    this.runners.clear()
    this.memory.clear()
  }
}
