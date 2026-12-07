/// <reference lib="webworker" />
// The site's kernel thread: OpenCascade (wasm) in a Worker, so modelling never blocks the page. The page's
// side is web-host/worker-kernel.ts; what the thread does with requests is shared with the desktop app
// (desktop/core/kernel-serve.ts).
import opencascade from "replicad-opencascadejs"
import wasmUrl from "replicad-opencascadejs/wasm?url"
import { setOC } from "replicad"
import type { KernelReply, KernelRequest, KernelSetup } from "../desktop/core/kernel-protocol"
import { serveKernel } from "../desktop/core/kernel-serve"
import type { Tree } from "./dsl"
import type { ComponentSource, ContextSource } from "./kernel/build"
import { ensureFonts } from "./kernel/fonts"
import { loadKernelWasm, preferMirror } from "./kernel-wasm"

/** The page's first message: the stop count (when shared), and the kernel an earlier Worker compiled. */
export type WebKernelSetup = KernelSetup & { module?: WebAssembly.Module }
/**
 * Besides the kernel's replies: how much of the wasm has arrived, and the compiled kernel, which the page
 * hands to the next Worker (a replacement after a cancel or a recycle) so it downloads and compiles nothing.
 */
export type WebKernelNote = { type: "loading"; loadedMB: number } | { type: "module"; module: WebAssembly.Module }

const scope = self as unknown as DedicatedWorkerGlobalScope
const post = (m: KernelReply | WebKernelNote, transfer: Transferable[] = []) => scope.postMessage(m, transfer)

const fetchBuffer = async (url: URL) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.arrayBuffer()
}

/** The kernel's wasm, compiled: handed over by the page, or downloaded with progress. */
async function compiled(setup: WebKernelSetup): Promise<WebAssembly.Module> {
  if (setup.module) return setup.module
  // Download the 23 MB wasm ourselves so the page can show progress; Greater China gets it from npmmirror (kernel-wasm.ts).
  let lastPost = 0
  const bytes = await loadKernelWasm({
    bundledUrl: wasmUrl,
    mirror: __KERNEL_MIRROR__,
    mirrorFirst: preferMirror(Intl.DateTimeFormat().resolvedOptions().timeZone, self.location),
    onProgress: (loaded) => {
      if (loaded !== 0 && loaded - lastPost <= 512 * 1024) return
      lastPost = loaded
      post({ type: "loading", loadedMB: loaded / 1048576 })
    },
  })
  const module = await WebAssembly.compile(bytes as Uint8Array<ArrayBuffer>)
  try {
    post({ type: "module", module })
  } catch {
    /* a browser that can't pass a module on: the next Worker downloads it again */
  }
  return module
}

async function start(module: WebAssembly.Module) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc = await (opencascade as any)({
    instantiateWasm(imports: WebAssembly.Imports, receive: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) {
      WebAssembly.instantiate(module, imports).then((instance) => receive(instance, module))
      return {}
    },
  })
  setOC(oc)
}

/** Every feature tree among an assembly's components, nested ones too. */
function treesOf(list: ComponentSource[]): Tree[] {
  return list.flatMap((c) => [...(c.tree ? [c.tree] : []), ...treesOf(c.components ?? [])])
}

/** The fonts a request's text needs, fetched first. A text whose font didn't arrive fails on its own step, saying so. */
async function fonts(req: KernelRequest) {
  const ctx = req.op === "setContext" ? (req.args[0] as ContextSource | null) : null
  const trees =
    req.op === "rebuild" ? [req.args[0] as Tree]
    : req.op === "setComponents" ? treesOf(req.args[0] as ComponentSource[])
    : ctx ? [ctx.tree, ...treesOf(ctx.components)]
    : []
  for (const tree of trees) await ensureFonts(tree, fetchBuffer).catch(() => {})
}

// The page sends its setup before any request; the requests that follow go to the kernel.
scope.onmessage = (e: MessageEvent<WebKernelSetup>) => {
  const setup = e.data
  serveKernel(
    { post, listen: (on) => (scope.onmessage = (e: MessageEvent<KernelRequest>) => on(e.data)) },
    { ready: compiled(setup).then(start), stop: setup.stop, before: fonts },
  )
}
