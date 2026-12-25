// Quitting waits for what is not saved yet: the first `will-quit` is stopped, the saving is given a few
// seconds, then Turnery quits for good.
//
// Electron ignores app.quit() while it is still handling the `will-quit` before it. With nothing to save
// (no project open) the saving is over within that very event, so the second quit has to wait for a task of
// its own; called at once it was lost, and Turnery stayed in the Dock with its windows gone: after ⌘Q, and
// after 重启以更新, which then never installed (#219).

import { spawn } from "node:child_process"

/** What this needs of Electron's `app`. */
type Quitting = { on(event: "will-quit", listener: (e: { preventDefault(): void }) => void): unknown; quit(): void }

/** `save`: what must be kept, never longer than `limit` ms. `last`: once, when Turnery does quit. */
export function saveBeforeQuit(app: Quitting, save: () => Promise<unknown>, last: () => void, limit = 5000) {
  let saved = false
  app.on("will-quit", (e) => {
    if (saved) return last()
    saved = true
    e.preventDefault()
    const late = new Promise((r) => setTimeout(r, limit))
    void Promise.race([save().catch(() => {}), late]).finally(() => setImmediate(() => app.quit()))
  })
}

// $1 the process, $2 its executable (another process may have got the number since), $3 how long to wait.
const WATCH = 'sleep "$3"; case "$(ps -p "$1" -o command= 2>/dev/null)" in "$2"*) kill -9 "$1" ;; esac'

/**
 * Turnery has saved everything and is on its way out; Electron still ends its helpers and threads, which on
 * a busy machine can take half a minute with nothing on screen, and an update waits for it. After `seconds`
 * the process is ended from outside.
 */
export function endWithin(seconds: number, pid = process.pid, exe = process.execPath) {
  if (process.platform === "win32") return
  spawn("/bin/sh", ["-c", WATCH, "turnery-quit", String(pid), exe, String(seconds)], { detached: true, stdio: "ignore" }).unref()
}
