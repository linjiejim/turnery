import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { test } from "node:test"
import { readShell, shellScript } from "./login-shell.ts"

const bins = ["codex", "opencode"]
const vars = ["https_proxy", "http_proxy", "NO_PROXY"]

test("reads the marked lines, whatever the rc files print around them", () => {
  const stdout = [
    "Last login: today", // an rc file's own output
    "__TURNERY__/opt/homebrew/bin:/usr/bin",
    "__TURNERY_BIN__codex=/Users/me/.nvm/versions/node/v22/bin/codex",
    "__TURNERY_BIN__opencode=",
    "__TURNERY_ENV__https_proxy=http://127.0.0.1:7890",
    "__TURNERY_ENV__http_proxy=",
    "",
  ].join("\n")
  assert.deepEqual(readShell(stdout, bins, vars), {
    PATH: "/opt/homebrew/bin:/usr/bin",
    found: { codex: "/Users/me/.nvm/versions/node/v22/bin/codex", opencode: null },
    // http_proxy is empty: not set, and https_proxy's value doesn't leak into it.
    env: { https_proxy: "http://127.0.0.1:7890" },
  })
})

test("a shell that printed nothing usable gives nothing", () => {
  assert.deepEqual(readShell("zsh: command not found: nvm\n", bins, vars), { PATH: null, found: { codex: null, opencode: null }, env: {} })
})

test("the script runs in a real shell and reads its exported variables", () => {
  // printenv is /usr/bin/printenv on macOS and on Linux (where /bin may be a link to /usr/bin).
  const out = execFileSync("/bin/sh", ["-c", shellScript(["printenv"], vars)], { env: { PATH: "/usr/bin:/bin", https_proxy: "http://proxy:1", NO_PROXY: "localhost" }, encoding: "utf8" })
  const r = readShell(out, ["printenv"], vars)
  assert.equal(r.PATH, "/usr/bin:/bin")
  assert.equal(r.found.printenv, "/usr/bin/printenv")
  assert.deepEqual(r.env, { https_proxy: "http://proxy:1", NO_PROXY: "localhost" })
})
