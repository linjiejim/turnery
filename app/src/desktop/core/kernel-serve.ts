// The kernel's side of a kernel thread: the host's requests (kernel-protocol.ts) run on a DirectKernel,
// one at a time. The thread's own entry sets OpenCascade up and passes what differs by platform: the
// site's Worker (studio/worker.ts) loads fonts on demand, the desktop app's thread
// (desktop/src/engine/kernel-thread.ts) keeps built steps on disk.
import { setAgentLang } from "../../lib/agent-lang"
import { BuildStopped, compileComponent, type CompiledComponent, type DisplayData, type StepStore } from "../../studio/kernel/build"
import { DirectKernel, wasmHeapMB } from "./direct-kernel"
import type { KernelReply, KernelRequest } from "./kernel-protocol"

/** The thread's end of the channel to its host. */
export type HostChannel = {
  post(m: KernelReply, transfer?: ArrayBuffer[]): void
  listen(on: (req: KernelRequest) => void): void
}

export type ServeOptions = {
  /** Resolves once OpenCascade is set up (setOC); a rejection is the thread's failure. */
  ready: Promise<unknown>
  /** The host's stop count (KernelSetup.stop). */
  stop?: SharedArrayBuffer
  /** Where the parts' kernels keep what they built. */
  store?: StepStore | null
  /** Until what the store does in the background is done: the host is about to end the thread. */
  flush?: () => Promise<unknown>
  /** Before a request runs (the site fetches the fonts its text needs). */
  before?: (req: KernelRequest) => Promise<void>
  /**
   * A full garbage collection, where the platform lets the thread ask for one (Node does, a browser
   * doesn't). replicad frees an OpenCascade object when its JS wrapper is collected; the wrappers are
   * small, so V8 seldom bothers while the wasm heap they hold grows by megabytes a rebuild.
   */
  collect?: () => void
}

/** Quiet this long after the last request, the thread collects: not between edits typed in a row. */
const COLLECT_IDLE_MS = 250

/** displayOf supplies copies. Hand over the copies, including context meshes,
 * without cloning the whole assembly again at the worker boundary. */
function displayBuffers(d: DisplayData) {
  const buffers = new Set<ArrayBuffer>()
  for (const p of [d, ...(d.refs ?? [])]) {
    for (const a of [p.mesh?.vertices, p.mesh?.normals, p.mesh?.triangles, p.edges]) if (a) buffers.add(a.buffer as ArrayBuffer)
  }
  if (d.sketch) buffers.add(d.sketch.buffer as ArrayBuffer)
  return [...buffers]
}

export function serveKernel(host: HostChannel, opts: ServeOptions) {
  const stopCount = opts.stop ? new Int32Array(opts.stop) : null
  /** The stop count of the request being worked on. */
  let gen = 0
  const ready = opts.ready.then(
    () =>
      new DirectKernel(
        {
          progress: (progress) => host.post({ type: "progress", progress, gen }),
          preview: (display) => host.post({ type: "preview", display, gen }, displayBuffers(display)),
          stop: () => stopCount !== null && gen >= 0 && Atomics.load(stopCount, 0) !== gen,
        },
        opts.store ?? null,
      ),
  )
  ready.then(
    () => host.post({ type: "ready" }),
    (e) => host.post({ type: "failed", error: String((e as Error)?.message ?? e) }),
  )

  let busy = 0
  let idle: ReturnType<typeof setTimeout> | undefined
  host.listen(async (req) => {
    if (req.lang) setAgentLang(req.lang)
    busy++
    clearTimeout(idle)
    try {
      const k = await ready
      if (opts.before) await opts.before(req)
      gen = req.gen ?? (stopCount ? Atomics.load(stopCount, 0) : 0)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const result = req.op === "compileComponent" ? compileComponent(req.args[0] as Parameters<typeof compileComponent>[0]) : await (k as any)[req.op](...req.args)
      const transfer: ArrayBuffer[] = []
      if (req.op === "display" && result) transfer.push(...displayBuffers(result))
      // packDisplay copied these arrays out of WASM for this reply. The
      // worker keeps the B-rep, never the outgoing display buffers.
      if (req.op === "compileComponent") {
        for (const { display } of (result as CompiledComponent).parts) {
          if (!display) continue
          const { vertices, normals, triangles } = display.mesh
          for (const a of [vertices, normals, triangles, display.edges.lines]) transfer.push(a.buffer as ArrayBuffer)
        }
      }
      if (req.op === "exportBody" && result) transfer.push((result as Uint8Array).buffer as ArrayBuffer)
      // Waits for what `persist` wrote, so a host about to end the thread loses nothing.
      if (req.op === "persist" && req.args[1] === true) await opts.flush?.()
      host.post({ id: req.id, ok: true, result, heapMB: wasmHeapMB() }, transfer)
    } catch (e) {
      host.post({ id: req.id, ok: false, error: String((e as Error)?.message ?? e), ...(e instanceof BuildStopped ? { stopped: true } : {}) })
    } finally {
      const collect = opts.collect
      if (--busy === 0 && collect) idle = setTimeout(() => busy === 0 && collect(), COLLECT_IDLE_MS)
    }
  })
}
