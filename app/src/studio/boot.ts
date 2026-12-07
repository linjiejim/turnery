// The kernel is the slowest thing on the studio page (a 5 MB wasm). Start its Worker
// the moment the route is chosen, alongside the page's own code, and hand it over
// when the page mounts. This module stays small for that: the kernel host
// (web-host/worker-kernel.ts) comes with the page.
import { workerName } from "../lib/agent-lang"
import { sharedStop } from "../desktop/core/kernel-protocol"
import type { WebKernelSetup } from "./worker"

/** A kernel Worker started before the page's code was in, and what it said meanwhile (replayed to the host). */
export type EarlyWorker = { worker: Worker; setup: WebKernelSetup; said: Event[] }

/** A kernel Worker, sent its setup: the first message it reads. */
export function openKernelWorker(setup: WebKernelSetup): Worker {
  // Its name carries the language its messages are written in until a request says otherwise (lib/agent-lang.ts).
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module", name: workerName("turnery-kernel") })
  worker.postMessage(setup)
  return worker
}

let early: EarlyWorker | null = null

export function startKernel() {
  if (early) return
  const stop = sharedStop()
  const setup: WebKernelSetup = stop ? { stop } : {}
  const said: Event[] = []
  const worker = openKernelWorker(setup)
  const hold = (e: Event) => void said.push(e)
  worker.onmessage = hold
  worker.onerror = hold
  early = { worker, setup, said }
}

/** The Worker started early, if it hasn't been taken (the page mounted again: it starts its own). */
export function takeEarlyWorker(): EarlyWorker | null {
  const e = early
  early = null
  return e
}
