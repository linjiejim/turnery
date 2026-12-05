// The assembly timeline's plans, worked out in a worker (assembly-plan.worker.ts) so the window doesn't
// stall on a big assembly; where there are no workers (tests), right here.
import { workerName } from "../lib/agent-lang"
import { moveStep, planAssembly, type AssemblyPlan, type MoveRefusal } from "./assembly-steps"
import type { Feature } from "./dsl"
import type { DisplayData } from "./kernel/build"

export type PlanRequest =
  | { id: number; key: number; display?: DisplayData; type: "plan"; features: Feature[] }
  | { id: number; key: number; display?: DisplayData; type: "move"; features: Feature[]; plan: AssemblyPlan; k: number; by: -1 | 1 }

type Ask = { type: "plan"; features: Feature[] } | { type: "move"; features: Feature[]; plan: AssemblyPlan; k: number; by: -1 | 1 }

let worker: Worker | null | undefined
const pending = new Map<number, (r: unknown) => void>()
const keys = new WeakMap<DisplayData, number>()
let nextKey = 1
let nextId = 1
/** The display the worker has: sent once, then named by its key. */
let sent = 0

function theWorker(): Worker | null {
  if (worker !== undefined) return worker
  if (typeof Worker === "undefined") return (worker = null)
  try {
    worker = new Worker(new URL("./assembly-plan.worker.ts", import.meta.url), { type: "module", name: workerName("turnery-assembly-plan") })
    worker.onmessage = (e: MessageEvent<{ id: number; result: unknown }>) => {
      pending.get(e.data.id)?.(e.data.result)
      pending.delete(e.data.id)
    }
    // Gone (it crashed): what was asked gets nothing; the next ask starts another.
    worker.onerror = () => {
      worker = undefined
      sent = 0
      for (const done of pending.values()) done(null)
      pending.clear()
    }
  } catch {
    worker = null
  }
  return worker
}

function ask(req: Ask, display: DisplayData): Promise<unknown> {
  const w = theWorker()
  if (!w)
    return new Promise((done) =>
      setTimeout(() => done(req.type === "plan" ? planAssembly(req.features, display) : moveStep(req.plan, req.k, req.by, req.features, display)), 0),
    )
  let key = keys.get(display)
  if (!key) keys.set(display, (key = nextKey++))
  const id = nextId++
  const msg: PlanRequest = { ...req, id, key, ...(sent !== key ? { display } : {}) }
  sent = key
  return new Promise((done) => {
    pending.set(id, done)
    w.postMessage(msg)
  })
}

/** The steps of an assembly on screen (null: nothing to put together). */
export const planSteps = (features: readonly Feature[], display: DisplayData) => ask({ type: "plan", features: [...features] }, display) as Promise<AssemblyPlan | null>

/** Step `k` moved one step earlier or later: the order to write, or why not. */
export const moveSteps = (plan: AssemblyPlan, k: number, by: -1 | 1, features: readonly Feature[], display: DisplayData) =>
  ask({ type: "move", features: [...features], plan, k, by }, display) as Promise<{ order: string[] } | MoveRefusal | null>
