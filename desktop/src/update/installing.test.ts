import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { AFTER_INSTALL, awaitedVersion, installUnderWay, noteReady, reopenAfter, shipItOf } from "./installing.ts"

const tmp = mkdtempSync(path.join(os.tmpdir(), "turnery-installing-"))
after(() => rmSync(tmp, { recursive: true, force: true }))
const APP = "/Applications/Turnery.app"
const SHIPIT = `${APP}/Contents/Frameworks/Squirrel.framework/Resources/ShipIt com.linjiejim.turnery.ShipIt /Users/a/Library/Caches/com.linjiejim.turnery.ShipIt/ShipItState.plist`

describe("an install under way", () => {
  it("finds this app's ShipIt, and no other app's", () => {
    const others = `  1 /sbin/launchd\n 54533 ${SHIPIT.replaceAll("Turnery.app", "Visual Studio Code.app")}\n 19243 ${APP}/Contents/MacOS/Turnery\n`
    assert.equal(shipItOf(others, [APP]), null)
    assert.equal(shipItOf(`${others}13312 ${SHIPIT}\n`, [APP]), 13312)
    // Squirrel names a bundle under /private/tmp without the /private.
    assert.equal(shipItOf(`7 ${SHIPIT.replaceAll("/Applications", "/tmp/x")}\n`, ["/private/tmp/x/Turnery.app"]), 7)
  })

  it("remembers a downloaded update until this copy is that version", () => {
    const home = mkdtempSync(path.join(tmp, "home-"))
    assert.equal(awaitedVersion(home, "0.29.0"), null)
    noteReady(home, "0.30.0")
    assert.equal(awaitedVersion(home, "0.29.0"), "0.30.0")
    // The new version, started by ShipIt itself while that is still finishing, goes on starting.
    assert.equal(installUnderWay(APP, home, "0.30.0"), null)
    assert.equal(existsSync(path.join(home, "update-ready.json")), false)
  })

  it("goes on starting when no installer runs (it failed, or was called off)", () => {
    const home = mkdtempSync(path.join(tmp, "home-"))
    noteReady(home, "0.30.0")
    assert.equal(installUnderWay(tmp, home, "0.29.0"), null)
  })
})

describe("opening again after the install", { skip: process.platform === "win32" }, () => {
  it("waits for the installer to end, then opens the app with what it was asked to open", async () => {
    const dir = path.join(tmp, "a b")
    mkdirSync(dir)
    const open = path.join(dir, "open")
    const log = path.join(dir, "log")
    writeFileSync(open, `#!/bin/sh\nfor a in "$@"; do printf '%s\\n' "$a"; done > "${log}.part"\nmv "${log}.part" "${log}"\n`)
    chmodSync(open, 0o755)
    const installer = spawn("sleep", ["0.8"])
    const file = path.join(dir, "my part.turnery.json")
    const { TURNERY_HOME } = process.env
    delete process.env.TURNERY_HOME
    reopenAfter({ pid: installer.pid!, bundle: APP, files: [file], args: [AFTER_INSTALL, "--from-agent"], behind: true }, open)
    if (TURNERY_HOME !== undefined) process.env.TURNERY_HOME = TURNERY_HOME
    await new Promise((r) => setTimeout(r, 400))
    assert.equal(existsSync(log), false)
    for (const end = Date.now() + 5000; !existsSync(log) && Date.now() < end; ) await new Promise((r) => setTimeout(r, 50))
    assert.deepEqual(readFileSync(log, "utf8").trimEnd().split("\n"), ["-g", "-a", APP, file, "--args", AFTER_INSTALL, "--from-agent"])
  })
})
