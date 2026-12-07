// node --test src/engine/   (Node 22.18+ runs the TypeScript directly)
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { browserArgs, findBrowser } from "./browser.ts"

const only = (...files: string[]) => (file: string) => files.includes(file)

describe("findBrowser", () => {
  it("uses TURNERY_CHROME as given, even when nothing is there (starting it then says what's wrong)", () => {
    assert.equal(findBrowser({ env: { TURNERY_CHROME: " /opt/x/chrome ", PATH: "/usr/bin" }, platform: "linux", home: "/root", isRunnable: only("/usr/bin/chromium") }), "/opt/x/chrome")
  })

  it("takes Chrome's headless build on PATH before a full browser", () => {
    const isRunnable = only("/usr/bin/chromium", "/home/a/.local/bin/chrome-headless-shell")
    assert.equal(findBrowser({ env: { PATH: "/usr/bin:/home/a/.local/bin" }, platform: "linux", home: "/home/a", isRunnable }), "/home/a/.local/bin/chrome-headless-shell")
  })

  it("finds Chrome in a Mac's Applications folders, the person's own too", () => {
    const own = "/Users/a/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
    assert.equal(findBrowser({ env: { PATH: "/usr/bin" }, platform: "darwin", home: "/Users/a", isRunnable: only(own) }), own)
  })

  it("says null when there is none", () => {
    assert.equal(findBrowser({ env: { PATH: "/usr/bin:/bin" }, platform: "linux", home: "/root", isRunnable: () => false }), null)
  })
})

describe("browserArgs", () => {
  it("starts it without a window, over a pipe, drawing in software, in its own profile", () => {
    const args = browserArgs({ profile: "/tmp/p", platform: "linux", root: false })
    for (const a of ["--headless", "--remote-debugging-pipe", "--user-data-dir=/tmp/p", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]) assert.ok(args.includes(a), a)
    assert.ok(!args.includes("--no-sandbox"))
  })

  it("drops the sandbox only for root (containers), and keeps Chrome off the Mac's keychain", () => {
    assert.ok(browserArgs({ profile: "/tmp/p", platform: "linux", root: true }).includes("--no-sandbox"))
    assert.ok(browserArgs({ profile: "/tmp/p", platform: "darwin", root: false }).includes("--use-mock-keychain"))
  })
})
