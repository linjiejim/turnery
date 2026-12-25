import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { describe, it } from "node:test"
import { endWithin, saveBeforeQuit } from "./quit.ts"

/**
 * Electron's Browser::Quit: a quit while one is under way is ignored, and `will-quit` is over only after
 * the promises settled in it have run (Electron empties that queue before the event returns).
 */
function electron() {
  const listeners: ((e: { preventDefault(): void }) => void)[] = []
  let quitting = false
  const app = {
    done: false,
    ignored: 0,
    on: (_: "will-quit", l: (e: { preventDefault(): void }) => void) => listeners.push(l),
    quit() {
      if (quitting) return void app.ignored++
      quitting = true
      let stopped = false
      for (const l of listeners) l({ preventDefault: () => (stopped = true) })
      void (async () => {
        for (let i = 0; i < 100; i++) await Promise.resolve()
        if (stopped) quitting = false
        else app.done = true
      })()
    },
  }
  return app
}
const until = async (ok: () => boolean, ms = 1000) => {
  for (const end = Date.now() + ms; !ok() && Date.now() < end; ) await new Promise((r) => setTimeout(r, 5))
}

describe("quitting", () => {
  it("quits when there is nothing to save", async () => {
    const app = electron()
    let last = 0
    saveBeforeQuit(app, async () => {}, () => last++)
    app.quit()
    await until(() => app.done)
    assert.equal(app.done, true)
    assert.equal(app.ignored, 0)
    assert.equal(last, 1)
  })

  it("waits for the saving, and quits also when it fails", async () => {
    const app = electron()
    let finished = false
    saveBeforeQuit(app, () => new Promise((_, no) => setTimeout(() => ((finished = true), no(new Error("disk full"))), 40)), () => assert.equal(finished, true))
    app.quit()
    await new Promise((r) => setTimeout(r, 15))
    assert.equal(app.done, false)
    await until(() => app.done)
    assert.equal(app.done, true)
  })

  it("doesn't wait longer than the limit", async () => {
    const app = electron()
    saveBeforeQuit(app, () => new Promise(() => {}), () => {}, 30)
    app.quit()
    await until(() => app.done)
    assert.equal(app.done, true)
  })
})

describe("a process that doesn't end", { skip: process.platform === "win32" }, () => {
  it("is ended after a while, and only when it is still the same program", async () => {
    const stuck = spawn("/bin/sleep", ["20"])
    const other = spawn("/bin/sleep", ["20"])
    const signal = new Promise((r) => stuck.once("exit", (_code, s) => r(s)))
    endWithin(0.2, stuck.pid, "/bin/sleep")
    endWithin(0.2, other.pid, "/Applications/Turnery.app/Contents/MacOS/Turnery")
    assert.equal(await signal, "SIGKILL")
    await new Promise((r) => setTimeout(r, 300))
    assert.equal(other.exitCode ?? other.signalCode, null)
    other.kill()
  })
})
