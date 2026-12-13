// The messages between a kernel host (thread-kernel.ts) and the kernel in its thread (kernel-serve.ts).
// The same on the site, where the thread is a Web Worker, and in the desktop app, a Node worker thread.
import type { AgentLang } from "../../lib/agent-lang"
import type { BuildProgress, DisplayData } from "../../studio/kernel/build"

export type KernelOp =
  | "compileComponent"
  | "use"
  | "setAssets"
  | "setComponents"
  | "setContext"
  | "rebuild"
  | "restyle"
  | "looks"
  | "inspect"
  | "display"
  | "pick"
  | "locate"
  | "selectorFor"
  | "faceEdges"
  | "measure"
  | "sizes"
  | "dimensions"
  | "drawing"
  | "exportBody"
  | "persist"

export type KernelRequest = {
  id: number
  op: KernelOp
  args: unknown[]
  /** The language the kernel's messages are written in, as the host has it now: the thread kept the one it started with otherwise. */
  lang?: AgentLang
  /** The host's stop count when it sent this: a rebuild stops between features once the count moves on (see `stop`). -1: never stops. */
  gen?: number
}

export type KernelReply =
  | { id: number; ok: true; result: unknown; heapMB: number }
  | { id: number; ok: false; error: string; stopped?: boolean }
  | { type: "ready" }
  | { type: "failed"; error: string }
  | { type: "progress"; progress: BuildProgress; gen?: number }
  | { type: "preview"; display: DisplayData; gen?: number }

/**
 * What the host hands a thread it starts, before any request. `stop`: one Int32 the host bumps to stop the
 * rebuild under way. Only where threads can share memory (Node, a cross-origin isolated page); without it
 * the thread never sees a stop, and the host ends the thread instead.
 */
export type KernelSetup = { stop?: SharedArrayBuffer }

/**
 * A stop count for a host and its threads, where threads can share memory: Node, or a page served
 * cross-origin isolated (COOP/COEP headers). The site on GitHub Pages can't send those, so in a browser
 * this is usually undefined.
 */
export function sharedStop(): SharedArrayBuffer | undefined {
  const isolated = (globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated !== false
  return typeof SharedArrayBuffer === "function" && isolated ? new SharedArrayBuffer(4) : undefined
}

/** A kernel thread as its host holds it: a browser `Worker` and a Node `worker_threads.Worker` both fit. */
export type KernelThread = { postMessage(m: KernelRequest): void; terminate(): unknown }

/** What a thread tells its host: its replies, and that it is gone (crashed, or exited on its own). */
export type ThreadEvents = { message(m: KernelReply): void; exit(why: string): void }
