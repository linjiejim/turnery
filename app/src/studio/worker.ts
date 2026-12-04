/// <reference lib="webworker" />
// Owns the OpenCascade kernel (wasm) so modelling never blocks the page.
import opencascade from "replicad-opencascadejs"
import wasmUrl from "replicad-opencascadejs/wasm?url"
import { setOC } from "replicad"
import type { Tree } from "./dsl"
import { Kernel, type BuildReport, type ComponentSource, type ContextSource } from "./kernel/build"
import { ensureFonts } from "./kernel/fonts"
import type { DrawingRequest } from "./kernel/drawing"
import type { MeasureSpec } from "./kernel/measure"
import { loadKernelWasm, preferMirror } from "./kernel-wasm"

export type WorkerRequest =
  | { id: number; type: "init" }
  | { id: number; type: "rebuild"; tree: Tree; options?: RebuildOptions }
  | { id: number; type: "restyle"; tree: Tree }
  | { id: number; type: "looks" }
  | { id: number; type: "setAssets"; list: AssetSource[] }
  | { id: number; type: "setComponents"; list: ComponentSource[] }
  | { id: number; type: "setContext"; ctx: ContextSource | null }
  | { id: number; type: "display"; index?: number }
  | { id: number; type: "inspect"; what: "body" | "faces" | "edges" | "seams"; selector?: unknown }
  | { id: number; type: "export"; format: "step" | "stl" | "3mf"; index?: number }
  | { id: number; type: "pick"; kind: "face" | "edge"; hash: number; point: [number, number, number] }
  | { id: number; type: "locate"; kind: "face" | "edge"; selector: unknown; before?: number }
  | { id: number; type: "measure"; targets: MeasureSpec[] }
  | { id: number; type: "dimensions" }
  | { id: number; type: "drawing"; iso: boolean; req?: DrawingRequest }
  | { id: number; type: "selectorFor"; kind: "face" | "edge"; hashes: number[]; before: number }
  | { id: number; type: "faceEdges"; hash: number; before: number }

/** What a rebuild may be told besides the tree (the desktop engine's options; hooks stay in the worker). */
export type RebuildOptions = { deferChecks?: boolean; interferences?: BuildReport["interferences"] }
/** A file an `import` feature reads, as the host hands it over. */
export type AssetSource = { name: string; bytes: Uint8Array | null; error?: string }

export type WorkerMessage =
  | { id: number; ok: true; result: unknown; heapMB: number }
  | { id: number; ok: false; error: string }
  | { type: "progress"; loadedMB: number }

const post = (m: WorkerMessage, transfer: Transferable[] = []) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m, transfer)

const fetchBuffer = async (url: URL) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.arrayBuffer()
}

let kernel: Kernel | null = null
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let oc: any = null

const ready = (async () => {
  // Download the 23 MB wasm ourselves so the page can show progress; Greater China gets it from npmmirror (kernel-wasm.ts).
  let lastPost = 0
  const bytes = await loadKernelWasm({
    bundledUrl: wasmUrl,
    mirror: __KERNEL_MIRROR__,
    mirrorFirst: preferMirror(Intl.DateTimeFormat().resolvedOptions().timeZone, self.location),
    onProgress: (loaded) => {
      if (loaded !== 0 && loaded - lastPost <= 512 * 1024) return
      lastPost = loaded
      post({ type: "progress", loadedMB: loaded / 1048576 })
    },
  })
  const module = await WebAssembly.compile(bytes as Uint8Array<ArrayBuffer>)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  oc = await (opencascade as any)({
    instantiateWasm(imports: WebAssembly.Imports, receive: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) {
      WebAssembly.instantiate(module, imports).then((instance) => receive(instance, module))
      return {}
    },
  })
  setOC(oc)
  kernel = new Kernel()
})()

/** Every feature tree among an assembly's components, nested ones too. */
function treesOf(list: ComponentSource[]): Tree[] {
  return list.flatMap((c) => [...(c.tree ? [c.tree] : []), ...treesOf(c.components ?? [])])
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const req = e.data
  try {
    await ready
    const k = kernel!
    let result: unknown = null
    const transfer: Transferable[] = []
    switch (req.type) {
      case "init":
        break
      case "rebuild":
        // A text whose font didn't arrive fails on its own step, with a message saying so.
        await ensureFonts(req.tree, fetchBuffer).catch(() => {})
        result = k.rebuild(req.tree, req.options ?? {})
        break
      case "restyle":
        result = k.restyle(req.tree)
        break
      case "looks":
        result = k.looks()
        break
      case "setAssets":
        k.setAssets(req.list)
        break
      case "setComponents":
        // The parts of an assembly may carry text of their own: their fonts too.
        for (const tree of treesOf(req.list)) await ensureFonts(tree, fetchBuffer).catch(() => {})
        k.setComponents(req.list)
        break
      case "setContext":
        if (req.ctx) for (const tree of [req.ctx.tree, ...treesOf(req.ctx.components)]) await ensureFonts(tree, fetchBuffer).catch(() => {})
        k.setContext(req.ctx)
        break
      case "display": {
        const d = k.display(req.index)
        if (d.mesh) transfer.push(d.mesh.vertices.buffer, d.mesh.normals.buffer, d.mesh.triangles.buffer)
        if (d.edges) transfer.push(d.edges.buffer)
        if (d.sketch) transfer.push(d.sketch.buffer)
        result = d
        break
      }
      case "inspect":
        result = k.inspect(req.what, undefined, req.selector)
        break
      case "export":
        result = await k.exportBody(req.format, req.index)
        break
      case "pick":
        result = k.pick({ kind: req.kind, hash: req.hash, point: req.point })
        break
      case "locate":
        result = k.locate(req.kind, req.selector, req.before)
        break
      case "measure":
        result = k.measure(req.targets)
        break
      case "dimensions":
        result = k.dimensions()
        break
      case "drawing":
        result = k.drawing(req.iso, req.req)
        break
      case "selectorFor":
        result = k.selectorFor(req.kind, req.hashes, req.before)
        break
      case "faceEdges":
        result = k.faceEdges(req.hash, req.before)
        break
    }
    post({ id: req.id, ok: true, result, heapMB: oc.wasmMemory.buffer.byteLength / 1048576 }, transfer)
  } catch (err) {
    post({ id: req.id, ok: false, error: String((err as Error)?.message ?? err) })
  }
}
