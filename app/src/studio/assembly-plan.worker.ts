/// <reference lib="webworker" />
// Plans an assembly's timeline (assembly-steps.ts) off the window's thread: rays over every part's mesh
// take a second or more on an assembly of a hundred parts. assembly-planner.ts talks to it.
import { moveStep, planAssembly } from "./assembly-steps"
import type { PlanRequest } from "./assembly-planner"
import type { DisplayData } from "./kernel/build"

/** The display last sent: later requests about it don't send it again (and the meshes it made are kept). */
let current: { key: number; display: DisplayData } | null = null

self.onmessage = (e: MessageEvent<PlanRequest>) => {
  const m = e.data
  if (m.display) current = { key: m.key, display: m.display }
  const d = current?.key === m.key ? current.display : null
  let result: unknown = null
  try {
    result = m.type === "plan" ? planAssembly(m.features, d) : moveStep(m.plan, m.k, m.by, m.features, d)
  } catch (err) {
    console.error(err)
  }
  self.postMessage({ id: m.id, result })
}
