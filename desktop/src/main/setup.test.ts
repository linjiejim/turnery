// node --test src/main/setup.test.ts   (Node 22.18+ runs the TypeScript directly)
import assert from "node:assert/strict"
import { chmodSync, mkdirSync, mkdtempSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { agentSetup, linkOnPath, onPath } from "./setup.ts"

const root = mkdtempSync(path.join(os.tmpdir(), "turnery-setup-"))
after(() => rmSync(root, { recursive: true, force: true }))
const bin = path.join(root, "Turnery.app", "bin", "turnery")
mkdirSync(path.dirname(bin), { recursive: true })
writeFileSync(bin, "#!/bin/sh\n")
chmodSync(bin, 0o755)
// The temporary folder may itself be behind a link (/var → /private/var on macOS).
const realBin = realpathSync(bin)

describe("agentSetup", () => {
  it("quotes a path with spaces in every command", () => {
    const s = agentSetup("/Applications/My Apps/Turnery.app/Contents/Resources/bin/turnery")
    assert.equal(s.cli, "'/Applications/My Apps/Turnery.app/Contents/Resources/bin/turnery' setup --link")
    assert.match(s.claude, /^claude mcp add --scope user turnery -- '\/Applications\/My Apps\/.+' mcp$/)
  })
})

describe("linkOnPath", () => {
  it("links into the folder it is given and says whether that folder is on PATH", () => {
    const dir = path.join(root, "bin-a")
    const res = linkOnPath(bin, { dir, home: root, pathEnv: `/usr/bin${path.delimiter}${dir}` })
    assert.deepEqual(res, { status: "made", link: path.join(dir, "turnery"), dir, onPath: true, target: realBin })
    assert.equal(readlinkSync(res.link), realBin)
    assert.equal(onPath(bin, `/usr/bin${path.delimiter}${dir}`), res.link)
    assert.equal(linkOnPath(bin, { dir, home: root, pathEnv: "/usr/bin" }).status, "same")
  })

  it("run through the link itself, finds it in place instead of linking it to itself", () => {
    const dir = path.join(root, "bin-self")
    const { link } = linkOnPath(bin, { dir, home: root, pathEnv: "" })
    assert.equal(linkOnPath(link, { dir, home: root, pathEnv: "" }).status, "same")
    assert.equal(readlinkSync(link), realBin)
  })

  it("moves an older link, leaves a file alone", () => {
    const dir = path.join(root, "bin-b")
    mkdirSync(dir)
    symlinkSync("/Applications/Old.app/bin/turnery", path.join(dir, "turnery"))
    assert.deepEqual(linkOnPath(bin, { dir, home: root, pathEnv: "" }), { status: "moved", link: path.join(dir, "turnery"), dir, onPath: false, target: realBin, old: "/Applications/Old.app/bin/turnery" })
    assert.equal(readlinkSync(path.join(dir, "turnery")), realBin)

    const taken = path.join(root, "bin-c")
    mkdirSync(taken)
    writeFileSync(path.join(taken, "turnery"), "something else")
    assert.deepEqual(linkOnPath(bin, { dir: taken, home: root, pathEnv: "" }), { status: "taken", link: path.join(taken, "turnery"), dir: taken })
  })

  it("leaves a broken link to itself alone", () => {
    const dir = path.join(root, "bin-loop")
    mkdirSync(dir)
    const link = path.join(dir, "turnery")
    symlinkSync(link, link)
    assert.deepEqual(linkOnPath(link, { dir, home: root, pathEnv: "" }), { status: "loop", link, dir })
  })

  it("finds no turnery on a PATH without one", () => {
    assert.equal(onPath(bin, "/nonexistent"), null)
  })
})
