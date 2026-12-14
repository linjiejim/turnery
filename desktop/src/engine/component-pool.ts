// Independent component files can build in parallel. Cache native B-reps by the
// complete source content and the worker build, never by file name or mtime.
import { createHash } from "node:crypto"
import { availableParallelism } from "node:os"
import path from "node:path"
import { mkdir, readFile, readdir, rename, rm, stat, utimes, writeFile } from "node:fs/promises"
import { serialize, deserialize } from "node:v8"
import { Worker } from "node:worker_threads"
import type { ComponentSource, CompiledComponent } from "../../../app/src/studio/kernel/build"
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
  const [js, wasm] = await Promise.all([readFile(file), readFile(new URL("../vendor/opencascade/replicad_single.wasm", file))])
  return createHash("sha256").update(js).update(wasm).digest("hex")
}

export class ComponentPool {
  readonly directory: Promise<string | null>
  private runners: Runner[] = []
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

  private runner(index: number): Runner {
    if (this.closed) throw new Error(ta("零件工作线程已关闭", "The part worker threads are closed"))
    if (this.runners[index]) return this.runners[index]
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
    this.runners[index] = runner
    return runner
  }

  async prepare(sources: ComponentSource[], progress: (done: number, total: number, label: string) => void) {
    if (!sources.length) return []
    const cache = await this.cache
    const output = [...sources]
    const jobs: { i: number; key: string }[] = []
    let done = 0
    // Cache reads are independent and cheap; a completely cached assembly starts
    // no extra workers at all.
    await Promise.all(sources.map(async (source, i) => {
      const key = sourceKey(source)
      const hit = this.memory.get(key) ?? await cache?.get(key)
      if (hit) {
        output[i] = { ...source, compiled: hit }
        progress(++done, sources.length, source.file)
      } else if (source.error) progress(++done, sources.length, source.file)
      else jobs.push({ i, key })
    }))
    // Biggest trees first reduces the final straggler on ordinary assemblies.
    const cost = (source: ComponentSource) => {
      const copies = new Map<string, number>()
      return (source.tree?.features ?? []).reduce((total, f) => {
        const count = f.op === "linear_pattern" || f.op === "circular_pattern" ? (typeof f.count === "number" ? f.count : 4) * f.features.reduce((sum, id) => sum + (copies.get(id) ?? 1), 0) : 1
        copies.set(f.id, count)
        return total + count
      }, 0)
    }
    jobs.sort((a, b) => cost(sources[b.i]) - cost(sources[a.i]))
    let next = 0
    const round = this.round
    await Promise.all(Array.from({ length: Math.min(jobs.length, 4, Math.max(1, availableParallelism() - 1)) }, async (_, runnerIndex) => {
      while (next < jobs.length && !this.closed && round === this.round) {
        const { i, key } = jobs[next++]
        try {
          const started = performance.now()
          const compiled = await this.runner(runnerIndex).call(sources[i])
          if (process.env.TURNERY_PROFILE) process.stderr.write(`COMPONENT ${sources[i].file} ${Math.round(performance.now() - started)} ms\n`)
          output[i] = { ...sources[i], compiled }
          this.memory.set(key, compiled)
          if (!compiled.failed) await cache?.put(key, compiled)
        } catch { /* The main kernel retries and reports the actual feature error. */ }
        progress(++done, sources.length, sources[i].file)
      }
    }))
    for (const key of this.memory.keys()) {
      if (this.memory.size <= 64) break
      this.memory.delete(key)
    }
    // Parallel preparation is a burst. Release the extra WASM heaps afterwards;
    // their exact shapes are now in the main kernel and the content cache.
    await Promise.all(this.runners.splice(0).map((r) => r.worker.terminate()))
    if (jobs.length) void cache?.trim()
    void this.trimAll()
    return output
  }

  /** Stop a preparation under way (the load was cancelled): its threads end now, what is cached stays. */
  abort() {
    this.round++
    for (const r of this.runners.splice(0)) void r.worker.terminate()
  }

  async dispose() {
    this.closed = true
    await Promise.all(this.runners.splice(0).map((r) => r.worker.terminate()))
    this.memory.clear()
  }
}
