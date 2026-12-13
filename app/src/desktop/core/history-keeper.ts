// When a project's history is saved: after a quiet spell (nobody wrote for a while), and when told to
// (an agent's turn ended, the project is closing). This keeps what changed since the last version; the
// engine does the saving. The clock is a parameter, so tests move it.
import { versionMessage } from "./version-tools"

export type Timers = { set(fn: () => void, ms: number): unknown; clear(handle: unknown): void }

/** Nobody wrote to the project for this long: save a version. */
export const IDLE_MS = 30_000

/** Real timers; on Node they don't keep the process alive. */
export const realTimers: Timers = {
  set: (fn, ms) => {
    const t = setTimeout(fn, ms) as unknown as { unref?: () => void }
    t.unref?.()
    return t
  },
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
}

export class HistoryKeeper {
  /** Something was written since the last version. */
  dirty = false
  private changes = new Map<string, string[]>()
  private actors = new Set<string>()
  private timer: unknown = null

  private timers: Timers
  private idle: () => void

  constructor(timers: Timers, idle: () => void) {
    this.timers = timers
    this.idle = idle
  }

  /** Something was written (`name`, `summary`: which file and how, when known). Starts the quiet spell over. */
  touch(actor: string, name?: string, summary?: string) {
    this.dirty = true
    this.actors.add(actor)
    if (name && summary) this.changes.set(name, [...(this.changes.get(name) ?? []), summary])
    if (this.timer !== null) this.timers.clear(this.timer)
    this.timer = this.timers.set(() => {
      this.timer = null
      this.idle()
    }, IDLE_MS)
  }

  /** What to save the next version as; the notes start over. */
  take(): { message: string; actors: string[] } {
    this.cancel()
    const out = { message: versionMessage(this.changes), actors: [...this.actors] }
    this.changes = new Map()
    this.actors = new Set()
    this.dirty = false
    return out
  }

  cancel() {
    if (this.timer !== null) this.timers.clear(this.timer)
    this.timer = null
  }
}
