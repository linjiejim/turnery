// The OpenCascade kernel in its own worker thread, so a long rebuild never
// blocks the engine, and the wasm heap (which only grows) can be thrown away
// by ending the thread. What it does with requests is shared with the site's
// Worker (app/src/desktop/core/kernel-serve.ts); here it keeps built steps on disk.
import v8 from "node:v8"
import vm from "node:vm"
import { parentPort, workerData } from "node:worker_threads"
import type { KernelSetup } from "../../../app/src/desktop/core/kernel-protocol"
import { serveKernel } from "../../../app/src/desktop/core/kernel-serve"
import { initNodeKernel } from "../../../app/src/studio/kernel/node"
import { DiskStepStore } from "./step-store"

/**
 * What the host hands a thread when it starts it: the stop count (KernelSetup), and `steps`, the folder to
 * keep built steps in (the main kernel thread only).
 */
export type KernelThreadData = KernelSetup & { steps?: string }

const port = parentPort!
const data = (workerData ?? {}) as KernelThreadData
const store = data.steps ? DiskStepStore.open(data.steps) : null
// A way to ask V8 for a full collection when idle (kernel-serve.ts says why): the flag is process-wide,
// and a new context made after it has `gc`.
v8.setFlagsFromString("--expose-gc")
const collect = vm.runInNewContext("gc") as () => void

serveKernel(
  { post: (m, transfer = []) => port.postMessage(m, transfer), listen: (on) => void port.on("message", on) },
  { ready: initNodeKernel(), stop: data.stop, store, flush: async () => store?.flush(), collect },
)
