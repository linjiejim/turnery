// Shared spaces (#175) end to end on this machine: `git http-backend` on 127.0.0.1 stands in for GitHub,
// another person is the git command line pushing to the same repository, and this machine is an engine
// with the real space copy (desktop/src/engine/space.ts), files and version history.
import { execFileSync, spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import fs, { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import os from "node:os"
import path from "node:path"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import type { HttpClient } from "../../../node_modules/isomorphic-git/index.js"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import type { AddProgress, SpaceRef } from "@/desktop/core/space"
import { initNodeKernel } from "@/studio/kernel/node"
import { nodeFiles } from "../../../../desktop/src/engine/files"
import { historyService } from "../../../../desktop/src/engine/history"

const USER: CallContext = { actor: "user" }
const ME = { login: "jim", name: "Jim", email: "1+jim@users.noreply.github.com" }

let home = ""
let repos = ""
let server: http.Server
let port = 0
let sp: typeof import("../../../../desktop/src/engine/space")
/** Called before the next push goes out (someone else gets in first). */
let beforePush: (() => void) | null = null
/** Bytes the server has sent, and how many more it sends before the line drops (null: it holds). */
let sent = 0
let dropAfter: number | null = null

/** `git http-backend` behind a small HTTP server: the smart protocol GitHub speaks. */
function gitServer(root: string) {
  return http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x")
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_PROJECT_ROOT: root,
      GIT_HTTP_EXPORT_ALL: "1",
      PATH_INFO: url.pathname,
      QUERY_STRING: url.search.slice(1),
      REQUEST_METHOD: req.method,
      CONTENT_TYPE: req.headers["content-type"] ?? "",
      REMOTE_USER: "jim",
      REMOTE_ADDR: "127.0.0.1",
    }
    if (req.headers["content-encoding"]) env.HTTP_CONTENT_ENCODING = String(req.headers["content-encoding"])
    const cgi = spawn("git", ["http-backend"], { env })
    req.pipe(cgi.stdin)
    let head = Buffer.alloc(0)
    let started = false
    let mine = 0
    let dropped = false
    cgi.stdout.on("data", (chunk: Buffer) => {
      // What git had ready when the line dropped goes nowhere, and doesn't count for whoever asks next.
      if (dropped) return
      sent += chunk.length
      mine += chunk.length
      if (dropAfter !== null && mine > dropAfter) {
        dropped = true
        cgi.kill()
        return void (started ? res.write(chunk, () => res.destroy()) : res.destroy())
      }
      if (started) return void res.write(chunk)
      head = Buffer.concat([head, chunk])
      let at = head.indexOf("\r\n\r\n")
      let skip = 4
      if (at < 0) {
        at = head.indexOf("\n\n")
        skip = 2
      }
      if (at < 0) return
      let status = 200
      for (const line of head.subarray(0, at).toString().split(/\r?\n/)) {
        const i = line.indexOf(":")
        const k = line.slice(0, i).trim()
        const v = line.slice(i + 1).trim()
        if (k.toLowerCase() === "status") status = parseInt(v)
        else if (k) res.setHeader(k, v)
      }
      res.writeHead(status)
      started = true
      const rest = head.subarray(at + skip)
      if (rest.length) res.write(rest)
    })
    cgi.stdout.on("end", () => res.end())
  })
}

beforeAll(async () => {
  home = mkdtempSync(path.join(os.tmpdir(), "turnery-space-"))
  repos = path.join(home, "remote")
  mkdirSync(repos)
  process.env.TURNERY_HOME = path.join(home, "turnery")
  sp = await import("../../../../desktop/src/engine/space")
  server = gitServer(repos)
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r))
  port = (server.address() as AddressInfo).port
  // The first push after `beforePush` is set lets someone else in just before it.
  const real = sp.httpVia((url, init) => fetch(url, init as RequestInit))
  const raced: HttpClient = {
    request: async (req) => {
      if (beforePush && req.method === "POST" && req.url.endsWith("/git-receive-pack")) {
        const go = beforePush
        beforePush = null
        go()
      }
      return real.request(req)
    },
  }
  sp.connectSpaces({ http: raced, token: async () => "token", identity: () => ME, url: (id) => `http://127.0.0.1:${port}/${id.split("/")[1]}.git` })
  await initNodeKernel()
}, 60_000)

afterAll(async () => {
  sp?.connectSpaces(null)
  await new Promise((r) => server?.close(r))
  delete process.env.TURNERY_HOME
  rmSync(home, { recursive: true, force: true })
})

const engines: Engine[] = []
afterEach(() => {
  for (const e of engines.splice(0)) e.dispose()
  beforePush = null
  dropAfter = null
})

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`
const part = (w: number) => json({ params: { W: w }, features: [{ id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: "W", h: 10 }] }, { id: "box", op: "extrude", sketch: "sk", distance: 5 }] })
const asm = json({ params: {}, features: [{ id: "lid", op: "component", file: "parts/lid.turnery.json" }] })
const put = (abs: string, text: string) => {
  mkdirSync(path.dirname(abs), { recursive: true })
  writeFileSync(abs, text)
}
const read = (abs: string) => (existsSync(abs) ? readFileSync(abs, "utf8") : null)

let n = 0
/** A new space: an empty repository, copied here, with the projects given written into the copy (not synced yet). */
async function newSpace(projects: Record<string, Record<string, string>> = {}, opts: { readOnly?: boolean } = {}) {
  const name = `team${++n}`
  const bare = path.join(repos, `${name}.git`)
  execFileSync("git", ["init", "--bare", "-q", "-b", "main", bare])
  execFileSync("git", ["-C", bare, "config", "http.receivepack", "true"])
  const space = { id: `acme/${name}`, name, dir: sp.spaceDirFor(`acme/${name}`), readOnly: false }
  sp.writeSpaces([...sp.readSpaces(), space])
  const cloned = await sp.cloneSpace(space, "Acme")
  expect(cloned).toMatchObject({ created: true, projects: [] })
  for (const [p, fs] of Object.entries(projects)) for (const [rel, text] of Object.entries(fs)) put(path.join(space.dir, p, rel), text)
  if (opts.readOnly) sp.writeSpaces(sp.readSpaces().map((s) => (s.id === space.id ? { ...s, readOnly: true } : s)))
  // Someone else's machine: a git clone of the same repository.
  const other = path.join(home, `alice-${name}`)
  const env = { ...process.env, GIT_AUTHOR_NAME: "alice", GIT_AUTHOR_EMAIL: "2+alice@users.noreply.github.com", GIT_COMMITTER_NAME: "alice", GIT_COMMITTER_EMAIL: "2+alice@users.noreply.github.com" }
  const alice = (...args: string[]) => execFileSync("git", ["-C", other, ...args], { env, encoding: "utf8" })
  const alicePull = () => {
    if (!existsSync(other)) execFileSync("git", ["clone", "-q", bare, other], { env })
    else alice("pull", "-q", "--ff-only")
  }
  /** Alice changes files (null removes one) and pushes. */
  const aliceEdits = (files: Record<string, string | null>, message = "alice edits") => {
    alicePull()
    for (const [rel, text] of Object.entries(files)) {
      if (text === null) alice("rm", "-q", "-r", rel)
      else {
        put(path.join(other, rel), text)
        alice("add", rel)
      }
    }
    alice("commit", "-q", "-m", message)
    alice("push", "-q", "origin", "main")
  }
  const log = () => execFileSync("git", ["-C", bare, "log", "--format=%an|%P|%s", "main"], { encoding: "utf8" }).trim().split("\n")
  return { space, bare, other, alice, alicePull, aliceEdits, log, root: (p: string) => path.join(space.dir, p) }
}

/** An engine as a window has it, with the project open. */
async function open(root: string) {
  const engine = new Engine({ kernel: new DirectKernel(), files: nodeFiles, history: historyService(), spaces: sp.spaces })
  engines.push(engine)
  const r = await engine.run("open_project", { path: root }, USER)
  expect(r.ok, r.text).toBe(true)
  return engine
}
const sync = (e: Engine, input: Record<string, unknown> = {}) => e.run(Object.keys(input).length ? "space_resolve" : "space_sync", input, USER)
const status = async (e: Engine, input: Record<string, unknown> = {}) => {
  const r = await e.run("space_status", input, USER)
  expect(r.ok, r.text).toBe(true)
  return e.snapshot().space!
}

describe("a shared space on this machine", () => {
  it("an empty repository becomes a space; syncing a project sends it alone, as one commit by the person", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "parts/lid.turnery.json": part(20) }, P2: { "x.turnery.json": part(5) } })
    const e = await open(s.root("P1"))
    expect(await status(e)).toMatchObject({ id: s.space.id, project: "P1", fresh: true, local: 2, remote: 0, signedIn: true })
    const r = await sync(e)
    expect(r.ok, r.text).toBe(true)
    expect(await status(e)).toMatchObject({ fresh: false, local: 0, remote: 0, conflicts: [] })
    s.alicePull()
    expect(read(path.join(s.other, "turnery-space.json"))).toContain('"Acme"')
    expect(read(path.join(s.other, "P1/parts/lid.turnery.json"))).toBe(part(20))
    // What another project has here stays here until it syncs itself.
    expect(existsSync(path.join(s.other, "P2"))).toBe(false)
    expect(s.log()[0]).toMatch(/^Jim\|[0-9a-f]{40}\|P1: /)
  })

  it("an edit synced at once, before it was saved as a version, still says in the commit what it was", async () => {
    const s = await newSpace({ P1: { "parts/lid.turnery.json": part(20) } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    expect((await e.run("open_part", { path: s.root("P1/parts/lid.turnery.json") }, USER)).ok).toBe(true)
    expect((await e.run("set_params", { set: { W: 25 } }, USER)).ok).toBe(true)
    const r = await sync(e)
    expect(r.ok, r.text).toBe(true)
    const [last] = s.log()
    expect(last).toMatch(/\|P1: /)
    expect(last).not.toMatch(/\|P1: (更新|update)$/)
  })

  it("brings the space's changes in by itself when nothing changed here, and keeps who made them", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "parts/lid.turnery.json": part(20) } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    const asm2 = json({ params: { gap: 1 }, features: [{ id: "lid", op: "component", file: "parts/lid.turnery.json" }] })
    s.aliceEdits({ "P1/parts/lid.turnery.json": part(33), "P1/box.turnery-asm.json": asm2 })
    const v = await status(e, { fetch: true, auto: true })
    expect(v).toMatchObject({ remote: 0, local: 0, authors: [] })
    expect(read(s.root("P1/parts/lid.turnery.json"))).toBe(part(33))
    // The assembly on screen took the space's version (through the engine, so undo has it).
    expect(e.docState()?.tree.params).toEqual({ gap: 1 })
    expect(e.docState()?.canUndo).toBe(true)
    const versions = await historyService().list(s.root("P1"), { limit: 5 })
    expect(versions[0]).toMatchObject({ actor: "alice" })
    expect(versions[0].message).toMatch(/alice/)
  })

  it("a model file taken in and written back in Turnery's own layout isn't a change here, nor a conflict the next time", async () => {
    // Laid out as another tool might: features first, on one line.
    const theirs = (w: number) => `${JSON.stringify({ features: JSON.parse(part(w)).features, params: { W: w } })}\n`
    const s = await newSpace({ P1: { "parts/lid.turnery.json": theirs(20) } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    expect((await e.run("open_part", { path: s.root("P1/parts/lid.turnery.json") }, USER)).ok).toBe(true)
    s.aliceEdits({ "P1/parts/lid.turnery.json": theirs(33) })
    expect(await status(e, { fetch: true, auto: true })).toMatchObject({ remote: 0, local: 0 })
    expect(e.docState()?.tree.params.W).toBe(33)
    expect(read(s.root("P1/parts/lid.turnery.json"))).not.toBe(theirs(33))
    s.aliceEdits({ "P1/parts/lid.turnery.json": theirs(40) })
    expect(await status(e, { fetch: true, auto: true })).toMatchObject({ remote: 0, local: 0, conflicts: [] })
    expect(e.docState()?.tree.params.W).toBe(40)
    // Nothing of its own to send: no commit that only changes the layout.
    const commits = s.log().length
    expect((await sync(e)).ok).toBe(true)
    expect(s.log()).toHaveLength(commits)
  })

  it("waits for the person while an agent was at work on the project lately", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "art/a.svg": "<svg>a0</svg>" } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    await e.run("list_parts", {}, { actor: "agent", session: "s1" })
    s.aliceEdits({ "P1/art/a.svg": "<svg>a1</svg>" })
    expect(await status(e, { fetch: true, auto: true })).toMatchObject({ remote: 1, authors: ["alice"] })
    expect(read(s.root("P1/art/a.svg"))).toBe("<svg>a0</svg>")
  })

  it("leaves the space's changes for the person when this machine changed something too", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "art/a.svg": "<svg>a0</svg>", "art/b.svg": "<svg>b0</svg>" } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    s.aliceEdits({ "P1/art/a.svg": "<svg>a1</svg>" })
    put(s.root("P1/art/b.svg"), "<svg>b1</svg>")
    const v = await status(e, { fetch: true, auto: true })
    expect(v).toMatchObject({ remote: 1, local: 1, authors: ["alice"] })
    expect(read(s.root("P1/art/a.svg"))).toBe("<svg>a0</svg>")
    // The person syncs: both changes on both sides.
    const r = await sync(e)
    expect(r.ok, r.text).toBe(true)
    expect(read(s.root("P1/art/a.svg"))).toBe("<svg>a1</svg>")
    s.alicePull()
    expect(read(path.join(s.other, "P1/art/b.svg"))).toBe("<svg>b1</svg>")
    // One straight line: no merge commits.
    expect(s.log().every((l) => l.split("|")[1].split(" ").length === 1 || l.split("|")[1] === "")).toBe(true)
  })

  it("asks about a file both changed, writes nothing until it is answered, and can keep both", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "art/a.svg": "<svg>a0</svg>" } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    s.aliceEdits({ "P1/art/a.svg": "<svg>alice</svg>" })
    put(s.root("P1/art/a.svg"), "<svg>jim</svg>")
    const r = await sync(e)
    expect(r.ok).toBe(false)
    expect(e.snapshot().space?.conflicts).toEqual([{ path: "art/a.svg", kind: "both" }])
    expect(read(s.root("P1/art/a.svg"))).toBe("<svg>jim</svg>")
    const kept = await sync(e, { resolve: { "art/a.svg": "both" } })
    expect(kept.ok, kept.text).toBe(true)
    expect(kept.text).toContain("a (jim).svg")
    expect(read(s.root("P1/art/a.svg"))).toBe("<svg>alice</svg>")
    expect(read(s.root("P1/art/a (jim).svg"))).toBe("<svg>jim</svg>")
    s.alicePull()
    expect(read(path.join(s.other, "P1/art/a (jim).svg"))).toBe("<svg>jim</svg>")
    expect(e.snapshot().space).toMatchObject({ conflicts: [], local: 0, remote: 0 })
  })

  it("goes round again when someone pushed first, losing nothing and making no merge commit", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "art/a.svg": "<svg>a0</svg>", "art/b.svg": "<svg>b0</svg>" } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    put(s.root("P1/art/b.svg"), "<svg>b-jim</svg>")
    beforePush = () => s.aliceEdits({ "P1/art/a.svg": "<svg>a-alice</svg>" }, "alice first")
    const r = await sync(e)
    expect(r.ok, r.text).toBe(true)
    expect(read(s.root("P1/art/a.svg"))).toBe("<svg>a-alice</svg>")
    s.alicePull()
    expect(read(path.join(s.other, "P1/art/b.svg"))).toBe("<svg>b-jim</svg>")
    const [mine, theirs] = s.log()
    expect(mine).toMatch(/^Jim\|/)
    expect(theirs).toMatch(/^alice\|.*alice first$/)
    expect(s.log().every((l) => !l.split("|")[1].includes(" "))).toBe(true)
  })

  it("writes nothing when the space's files fail the checks", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "art/a.svg": "<svg>a0</svg>" } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    s.alicePull()
    symlinkSync("/etc/hosts", path.join(s.other, "P1/art/evil.svg"))
    put(path.join(s.other, "P1/art/a.svg"), "<svg>a1</svg>")
    s.alice("add", "-A")
    s.alice("commit", "-q", "-m", "evil")
    s.alice("push", "-q", "origin", "main")
    const r = await sync(e)
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/evil\.svg: symbolic link/)
    expect(read(s.root("P1/art/a.svg"))).toBe("<svg>a0</svg>")
    expect(existsSync(s.root("P1/art/evil.svg"))).toBe(false)
    expect(e.snapshot().space?.problems.join()).toMatch(/symbolic link/)
  })

  it("leaves a project the space removed as it is, and can put it back", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "art/a.svg": "<svg>a0</svg>" } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    s.aliceEdits({ P1: null }, "remove P1")
    const r = await sync(e)
    expect(r.ok).toBe(false)
    expect(e.snapshot().space?.gone).toBe(true)
    expect(read(s.root("P1/art/a.svg"))).toBe("<svg>a0</svg>")
    const back = await sync(e, { reupload: true })
    expect(back.ok, back.text).toBe(true)
    s.alicePull()
    expect(read(path.join(s.other, "P1/art/a.svg"))).toBe("<svg>a0</svg>")
  })

  it("only brings changes in where the account can't push", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "art/a.svg": "<svg>a0</svg>" } })
    // Alice made the project; this machine only reads.
    s.alicePull()
    s.aliceEdits({ "P1/box.turnery-asm.json": asm, "P1/art/a.svg": "<svg>a1</svg>" })
    sp.writeSpaces(sp.readSpaces().map((x) => (x.id === s.space.id ? { ...x, readOnly: true } : x)))
    rmSync(s.root("P1"), { recursive: true, force: true })
    put(s.root("P1/box.turnery-asm.json"), asm)
    const e = await open(s.root("P1"))
    const r = await sync(e, { resolve: { "art/a.svg": "theirs", "box.turnery-asm.json": "theirs" } })
    expect(r.ok, r.text).toBe(true)
    expect(read(s.root("P1/art/a.svg"))).toBe("<svg>a1</svg>")
    put(s.root("P1/art/a.svg"), "<svg>local</svg>")
    const again = await sync(e)
    expect(again.ok, again.text).toBe(true)
    expect(again.text).toMatch(/只能读|only read/)
    expect(s.log()).toHaveLength(2)
  })
})

describe("where a space's copy goes and what it carries (#182)", () => {
  it("syncs Markdown with the models, and scripts once the space says so, the same for everyone", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "README.md": "# P1\n", "gen/make.py": "print(1)\n", ".env": "SECRET=1\n" } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    s.alicePull()
    expect(read(path.join(s.other, "P1/README.md"))).toBe("# P1\n")
    expect(existsSync(path.join(s.other, "P1/gen/make.py"))).toBe(false)
    // Scripts from now on: only the file names, never a hidden file.
    expect(await sp.setSpaceInclude(s.space, ["*.py", ".env", "a/b"], "also sync *.py")).toEqual(["*.py"])
    expect(await sp.spaceInclude(s.space)).toEqual(["*.py"])
    expect(await status(e, { fetch: true })).toMatchObject({ local: 1, remote: 0 })
    expect((await sync(e)).ok).toBe(true)
    s.alicePull()
    expect(read(path.join(s.other, "P1/gen/make.py"))).toBe("print(1)\n")
    expect(existsSync(path.join(s.other, "P1/.env"))).toBe(false)
    expect(JSON.parse(read(path.join(s.other, "turnery-space.json"))!)).toEqual({ name: "Acme", include: ["*.py"] })
    expect(s.log()[1]).toMatch(/\|also sync \*\.py$/)
    // Alice's scripts come here too.
    s.aliceEdits({ "P1/gen/other.py": "print(2)\n" })
    expect((await sync(e)).ok).toBe(true)
    expect(read(s.root("P1/gen/other.py"))).toBe("print(2)\n")
    // Out of the rules again: nothing is deleted on either side, nothing to sync.
    expect(await sp.setSpaceInclude(s.space, [], "Turnery's files only")).toEqual([])
    expect(await status(e, { fetch: true })).toMatchObject({ local: 0, remote: 0 })
    const commits = s.log().length
    expect((await sync(e)).ok).toBe(true)
    expect(s.log()).toHaveLength(commits)
    s.alicePull()
    expect(existsSync(path.join(s.other, "P1/gen/make.py"))).toBe(true)
  })

  it("brings in projects others made, and not ones removed here", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    s.aliceEdits({ "P9/x.turnery.json": part(9), "P9/notes.md": "hi\n" }, "alice makes P9")
    await sp.spaces.fetch(s.space)
    expect(read(s.root("P9/x.turnery.json"))).toBe(part(9))
    expect(read(s.root("P9/notes.md"))).toBe("hi\n")
    expect(await sp.spaceProjects(s.space)).toEqual(["P1", "P9"])
    expect(await sp.spaces.status(s.root("P9"))).toMatchObject({ fresh: false, local: [], remote: [] })
    rmSync(s.root("P9"), { recursive: true, force: true })
    await sp.spaces.fetch(s.space)
    expect(existsSync(s.root("P9"))).toBe(false)
  })

  it("takes a copy moved elsewhere as it is: what wasn't synced stays, nothing is copied again", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm, "art/a.svg": "<svg>a0</svg>" } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    expect((await e.run("close_project", {}, USER)).ok).toBe(true)
    put(s.root("P1/art/a.svg"), "<svg>mine</svg>")
    s.aliceEdits({ "P1/art/b.svg": "<svg>b</svg>" })
    // The person moves the copy into a folder of theirs and points Turnery at it.
    const moved = path.join(home, `mine-${s.space.name}`, "acme")
    mkdirSync(path.dirname(moved))
    renameSync(s.space.dir, moved)
    const place = sp.placeSpace(s.space.id, moved)
    expect(place).toEqual({ dir: realpathSync(moved), existing: true })
    const there = { ...s.space, dir: realpathSync(moved) }
    expect(await sp.sameSpace(there)).toBe("same")
    expect(await sp.attachSpace(there, "x")).toEqual({ name: "Acme", projects: ["P1"] })
    sp.writeSpaces([...sp.readSpaces().filter((x) => x.id !== s.space.id), there])
    const e2 = await open(path.join(there.dir, "P1"))
    expect(await status(e2)).toMatchObject({ local: 1, remote: 1, conflicts: [] })
    expect((await sync(e2)).ok).toBe(true)
    expect(read(path.join(there.dir, "P1/art/b.svg"))).toBe("<svg>b</svg>")
    s.alicePull()
    expect(read(path.join(s.other, "P1/art/a.svg"))).toBe("<svg>mine</svg>")
  })

  it("puts a new copy in an empty folder or one named after the repository, never in or around another space", async () => {
    const a = await newSpace()
    const b = await newSpace()
    const real = (p: string) => realpathSync(p)
    const empty = path.join(home, `empty-${a.space.name}`)
    mkdirSync(empty)
    expect(sp.placeSpace(a.space.id, empty)).toEqual({ dir: real(empty), existing: false })
    const docs = path.join(home, `docs-${a.space.name}`)
    put(path.join(docs, "x.txt"), "x")
    expect(sp.placeSpace(a.space.id, docs)).toEqual({ dir: path.join(real(docs), a.space.name), existing: false })
    put(path.join(docs, a.space.name, "y.txt"), "y")
    expect(sp.placeSpace(a.space.id, docs)).toMatchObject({ problem: "taken" })
    expect(sp.placeSpace(a.space.id, b.space.dir)).toMatchObject({ problem: "inside-space", other: b.space.name })
    // The folder that holds other copies: beside them.
    expect(sp.placeSpace(a.space.id, path.dirname(b.space.dir))).toEqual({ dir: path.join(real(path.dirname(b.space.dir)), a.space.name), existing: false })
    // Another repository's copy: found out by its history.
    b.aliceEdits({ "P/x.turnery.json": part(1) })
    await sp.spaces.fetch(b.space)
    const elsewhere = path.join(home, `elsewhere-${a.space.name}`)
    cpSync(b.space.dir, elsewhere, { recursive: true })
    expect(sp.placeSpace(a.space.id, elsewhere)).toEqual({ dir: real(elsewhere), existing: true })
    expect(await sp.sameSpace({ ...a.space, dir: real(elsewhere) })).toBe("other")
  })

  it("leaves a copy alone while another Turnery has it, and takes it over once that one is gone", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": asm } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    put(s.root("P1/notes.md"), "x\n")
    const commits = s.log().length
    // Another Turnery that is still running (this test's parent process stands in for it) has the copy.
    sp.releaseSpace(s.space.dir)
    const lock = path.join(s.space.dir, ".turnery-space/lock.json")
    writeFileSync(lock, JSON.stringify({ pid: process.ppid, at: Date.now() }))
    expect(await status(e)).toMatchObject({ busy: process.ppid, local: 0 })
    const r = await sync(e)
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/另一个 Turnery|Another Turnery/)
    expect(s.log()).toHaveLength(commits)
    // That one ended without letting go: its lock is taken over.
    writeFileSync(lock, JSON.stringify({ pid: 99_999_999, at: Date.now() }))
    const again = await sync(e)
    expect(again.ok, again.text).toBe(true)
    expect(s.log()).toHaveLength(commits + 1)
    expect(JSON.parse(read(lock)!).pid).toBe(process.pid)
  })
})

const AGENT: CallContext = { actor: "agent", session: "a1" }
const sk = { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: "W", h: 10 }] }
const box = { id: "box", op: "extrude", sketch: "sk", distance: 5 }
const sk2 = { id: "sk2", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 4 }] }
const pin = { id: "pin", op: "extrude", name: "销", sketch: "sk2", distance: "H" }
const model = (params: Record<string, number>, features: unknown[] = [sk, box], extra: Record<string, unknown> = {}) => json({ params, features, ...extra })

describe("a large space", () => {
  /** A repository others filled, everything in one pack as GitHub sends it, and where its copy goes here. */
  function bigSpace(projects: number, files: number) {
    const name = `big${++n}`
    const bare = path.join(repos, `${name}.git`)
    const work = path.join(home, `work-${name}`)
    const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=alice", "-c", "user.email=alice@example.com", ...args])
    git("init", "--bare", "-q", "-b", "main", bare)
    git("init", "-q", "-b", "main", work)
    put(path.join(work, "turnery-space.json"), json({ name: "Big" }))
    for (let p = 0; p < projects; p++) for (let f = 0; f < files; f++) put(path.join(work, `P${p}`, `imgs/${f}.png`), randomBytes(4000).toString("latin1"))
    const push = (message: string) => {
      git("-C", work, "add", "-A")
      git("-C", work, "commit", "-q", "-m", message)
      git("-C", work, "push", "-q", bare, "main")
    }
    push("all")
    git("-C", bare, "repack", "-adq")
    const space: SpaceRef = { id: `acme/${name}`, name, dir: sp.spaceDirFor(`acme/${name}`), readOnly: false }
    return { space, work, push }
  }
  /** How many times `fn` reads a pack from the disk. */
  async function packReads(fn: () => Promise<unknown>) {
    const spy = vi.spyOn(fs.promises, "readFile")
    try {
      await fn()
      return spy.mock.calls.filter(([f]) => String(f).endsWith(".pack")).length
    } finally {
      spy.mockRestore()
    }
  }
  /** Bytes the server sends while `fn` runs. */
  async function downloaded(fn: () => Promise<unknown>) {
    const from = sent
    await fn()
    return sent - from
  }

  it("is written out reading its pack once, not once for every file", async () => {
    const { space } = bigSpace(3, 20)
    expect(await packReads(() => sp.cloneSpace(space, "big"))).toBeLessThanOrEqual(2)
    expect(await sp.spaceProjects(space)).toEqual(["P0", "P1", "P2"])
    // The same for a copy already here that is taken as it is, with its projects still to be written.
    for (const p of ["P0", "P1", "P2"]) rmSync(path.join(space.dir, p), { recursive: true })
    rmSync(path.join(space.dir, ".turnery-space/state.json"))
    expect(await packReads(() => sp.attachSpace(space, "big"))).toBeLessThanOrEqual(4)
    expect(existsSync(path.join(space.dir, "P2/imgs/19.png"))).toBe(true)
  })

  it("only downloads what is new, also in a copy that never pushed", async () => {
    const { space, work, push } = bigSpace(2, 20)
    const all = await downloaded(() => sp.cloneSpace(space, "big"))
    expect(all).toBeGreaterThan(150_000)
    expect(await downloaded(() => sp.spaces.fetch(space))).toBeLessThan(5_000)
    put(path.join(work, "P2/a.turnery.json"), part(5))
    push("one more project")
    expect(await downloaded(() => sp.spaces.fetch(space))).toBeLessThan(5_000)
    expect(read(path.join(space.dir, "P2/a.turnery.json"))).toBe(part(5))
    // Taken as it is after falling behind: checking whose copy it is brings the news in, and once is enough.
    put(path.join(work, "P3/imgs/0.png"), randomBytes(40_000).toString("latin1"))
    push("a picture")
    const news = await downloaded(async () => {
      expect(await sp.sameSpace(space)).toBe("same")
      await sp.attachSpace(space, "big")
    })
    expect(news).toBeGreaterThan(40_000)
    expect(news).toBeLessThan(80_000)
    expect(existsSync(path.join(space.dir, "P3/imgs/0.png"))).toBe(true)
  })

  it("says how far adding it has got; one that broke off can be added again, downloading it once", async () => {
    const { space } = bigSpace(2, 20)
    dropAfter = 60_000
    await expect(sp.cloneSpace(space, "big")).rejects.toThrow()
    dropAfter = null
    const steps: AddProgress[] = []
    const again = await downloaded(async () => {
      expect(await sp.sameSpace(space)).toBe("unfetched")
      expect((await sp.cloneSpace(space, "big", { on: (p) => steps.push(p) })).projects).toEqual(["P0", "P1"])
    })
    const bytes = steps.flatMap((p) => (p.phase === "download" ? [p.bytes] : []))
    expect(bytes.at(-1)).toBeGreaterThan(150_000)
    expect(bytes).toEqual([...bytes].sort((a, b) => a - b))
    expect(again).toBeLessThan(bytes.at(-1)! * 1.5)
    expect(steps.filter((p) => p.phase === "write")).toEqual([
      { phase: "write", done: 0, total: 2 },
      { phase: "write", done: 1, total: 2 },
    ])
  })
})

describe("an add that stops", () => {
  /** A repository of `projects` folders made by someone else, and where its copy goes here. */
  function theirs(projects: number) {
    const name = `stop${++n}`
    const bare = path.join(repos, `${name}.git`)
    const work = path.join(home, `work-${name}`)
    const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=alice", "-c", "user.email=alice@example.com", ...args])
    git("init", "--bare", "-q", "-b", "main", bare)
    git("init", "-q", "-b", "main", work)
    for (let p = 0; p < projects; p++) put(path.join(work, `P${p}/a.png`), randomBytes(90_000).toString("latin1"))
    git("-C", work, "add", "-A")
    git("-C", work, "commit", "-q", "-m", "all")
    git("-C", work, "push", "-q", bare, "main")
    return { id: `acme/${name}`, name, dir: sp.spaceDirFor(`acme/${name}`), readOnly: false } satisfies SpaceRef
  }

  it("while it downloads: nothing more is read, and what it began can be cleared away", async () => {
    const space = theirs(3)
    expect(await sp.beganCopy(space.dir)).toBe(true)
    const stop = new AbortController()
    await expect(sp.cloneSpace(space, "x", { signal: stop.signal, on: (p) => p.phase === "download" && stop.abort() })).rejects.toThrow()
    // Nothing had come: the empty git data is still an add's own beginning, not a copy to keep.
    expect(sp.isSpaceCopy(space.dir)).toBe(true)
    expect(await sp.beganCopy(space.dir)).toBe(true)
    await sp.discardCopy(space)
    expect(existsSync(space.dir)).toBe(false)
    expect((await sp.cloneSpace(space, "x")).projects).toEqual(["P0", "P1", "P2"])
    // All of it is here now: no longer one to clear away as a beginning.
    expect(await sp.beganCopy(space.dir)).toBe(false)
  })

  it("while it writes: stops between two projects, and leaves the folder the person picked", async () => {
    const space = { ...theirs(3), dir: path.join(home, `picked-${n}`) }
    mkdirSync(space.dir)
    const stop = new AbortController()
    await expect(sp.cloneSpace(space, "x", { signal: stop.signal, on: (p) => p.phase === "write" && p.done === 1 && stop.abort() })).rejects.toThrow()
    expect(existsSync(path.join(space.dir, "P1/a.png"))).toBe(true)
    expect(existsSync(path.join(space.dir, "P2"))).toBe(false)
    put(path.join(space.dir, "mine.txt"), "not of the space")
    await sp.discardCopy(space)
    expect(readdirSync(space.dir)).toEqual(["mine.txt"])
  })

  it("clears away at the start what an add cut off by quitting left, and nothing else", async () => {
    const half = path.join(sp.SPACES_DIR, "acme-half")
    const kept = path.join(sp.SPACES_DIR, "acme-kept")
    for (const d of [half, kept]) execFileSync("git", ["init", "-q", "--bare", path.join(d, ".turnery-space/git")])
    // Someone's own file beside the empty git data: not a beginning any more.
    put(path.join(kept, "P1/a.turnery.json"), part(5))
    const space = theirs(1)
    await sp.cloneSpace(space, "x")
    const other = path.join(sp.SPACES_DIR, "notes")
    mkdirSync(other)
    await sp.sweepHalfCopies()
    expect(existsSync(half)).toBe(false)
    expect([kept, space.dir, other].every((d) => existsSync(d))).toBe(true)
  })
})

describe("Turnery's files merged by what they hold, notes by whom, a newer Turnery in the space (#176)", () => {
  it("a parameter changed there and a step added here both come in, with no conflict", async () => {
    const s = await newSpace({ P1: { "lid.turnery.json": model({ W: 20, H: 5 }) } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    s.aliceEdits({ "P1/lid.turnery.json": model({ W: 25, H: 5 }) })
    put(s.root("P1/lid.turnery.json"), model({ W: 20, H: 5 }, [sk, box, sk2, pin]))
    const r = await sync(e)
    expect(r.ok, r.text).toBe(true)
    const here = JSON.parse(read(s.root("P1/lid.turnery.json"))!) as { params: Record<string, number>; features: { id: string }[] }
    expect(here.params).toEqual({ W: 25, H: 5 })
    expect(here.features.map((f) => f.id)).toEqual(["sk", "box", "sk2", "pin"])
    s.alicePull()
    expect(JSON.parse(read(path.join(s.other, "P1/lid.turnery.json"))!)).toEqual(here)
    expect(await status(e)).toMatchObject({ local: 0, remote: 0, conflicts: [] })
  })

  it("the same parameter changed both ways is asked about item by item, and the choice syncs both sides", async () => {
    const s = await newSpace({ P1: { "lid.turnery.json": model({ W: 20, H: 5 }) } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    s.aliceEdits({ "P1/lid.turnery.json": model({ W: 30, H: 5 }) })
    put(s.root("P1/lid.turnery.json"), model({ W: 25, H: 6 }))
    const v = await status(e, { fetch: true })
    expect(v.conflicts).toHaveLength(1)
    expect(v.conflicts[0].items?.filter((i) => i.clash)).toEqual([{ key: "param:W", kind: "param", name: "W", base: "20", mine: "25", theirs: "30", clash: true }])
    expect((await sync(e)).ok).toBe(false)
    const r = await sync(e, { resolve: { "lid.turnery.json": { items: { "param:W": "theirs" } } } })
    expect(r.ok, r.text).toBe(true)
    expect(JSON.parse(read(s.root("P1/lid.turnery.json"))!).params).toEqual({ W: 30, H: 6 })
    s.alicePull()
    expect(JSON.parse(read(path.join(s.other, "P1/lid.turnery.json"))!).params).toEqual({ W: 30, H: 6 })
  })

  it("a merge that breaks a step goes back to the person, naming it; nothing is written until they choose", async () => {
    const s = await newSpace({ P1: { "lid.turnery.json": model({ W: 20, H: 5 }) } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    // Alice drops H; a step added here uses it.
    s.aliceEdits({ "P1/lid.turnery.json": model({ W: 20 }) })
    const mine = model({ W: 20, H: 5 }, [sk, box, sk2, pin])
    put(s.root("P1/lid.turnery.json"), mine)
    const commits = s.log().length
    const r = await sync(e)
    expect(r.ok).toBe(false)
    expect(r.text).toMatch(/lid\.turnery\.json/)
    expect(r.text).toMatch(/销|H/)
    expect(read(s.root("P1/lid.turnery.json"))).toBe(mine)
    expect(s.log()).toHaveLength(commits)
    const held = (await status(e)).conflicts.find((c) => c.path === "lid.turnery.json")
    expect(held?.reason).toMatch(/销|H/)
    expect(held?.items?.map((i) => i.key)).toEqual(expect.arrayContaining(["param:H", "feature:sk2", "feature:pin"]))
    // For the agent to merge by hand: the last synced and the space's versions beside the file, out of the sync's way.
    const laid = JSON.parse((await e.run("space_sides", { path: "lid.turnery.json" }, USER)).text) as { file: string; base: string; theirs: string }
    expect(laid.file).toBe(`${realpathSync(s.root("P1"))}/lid.turnery.json`)
    expect(laid.base).toMatch(/\/\.turnery\/merge\//)
    expect(read(laid.base)).toBe(model({ W: 20, H: 5 }))
    expect(read(laid.theirs)).toBe(model({ W: 20 }))
    expect((await e.run("space_sides", { path: "../x.turnery.json" }, USER)).ok).toBe(false)
    expect((await status(e)).local).toBe(1)
    // An agent's sync says the person chooses.
    const agent = await e.run("space_sync", {}, AGENT)
    expect(agent.ok).toBe(false)
    expect(agent.text).toMatch(/用户在 Turnery 窗口里选|user chooses in the Turnery window/)
    // Keeping H: the person chose, so it goes through.
    const ok = await sync(e, { resolve: { "lid.turnery.json": { items: { "param:H": "mine" } } } })
    expect(ok.ok, ok.text).toBe(true)
    s.alicePull()
    const there = JSON.parse(read(path.join(s.other, "P1/lid.turnery.json"))!) as { params: Record<string, number>; features: { id: string }[] }
    expect(there.params).toEqual({ W: 20, H: 5 })
    expect(there.features.map((f) => f.id)).toEqual(["sk", "box", "sk2", "pin"])
  }, 60_000)

  it("notes from both machines are all kept, numbered apart, and a teammate's is marked for the agent", async () => {
    const s = await newSpace({ P1: { "lid.turnery.json": model({ W: 20, H: 5 }) } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    await status(e)
    const lid = s.root("P1/lid.turnery.json")
    expect((await e.run("open_part", { path: lid }, USER)).ok).toBe(true)
    expect((await e.run("add_note", { text: "加厚一点" }, { ...USER, part: lid })).ok).toBe(true)
    const first = e.docState()!.notes[0]
    expect(first).toMatchObject({ n: 1, author: "jim" })
    expect(first.id).toMatch(/^n1-[0-9a-z]{4}$/)
    expect((await sync(e)).ok).toBe(true)
    // Alice writes note 2 on her machine while note 2 is written here.
    s.alicePull()
    const theirs = JSON.parse(read(path.join(s.other, "P1/lid.notes.json"))!) as { next: number; notes: Record<string, unknown>[] }
    const hers = { ...theirs.notes[0], id: "n2-alic", n: 2, text: "孔再大点", author: "alice", createdAt: Date.now() }
    s.aliceEdits({ "P1/lid.notes.json": json({ next: 3, notes: [...theirs.notes, hers] }) })
    expect((await e.run("add_note", { text: "倒个角" }, { ...USER, part: lid })).ok).toBe(true)
    const r = await sync(e)
    expect(r.ok, r.text).toBe(true)
    const notes = (JSON.parse(read(s.root("P1/lid.notes.json"))!) as { notes: { id: string; n: number; author?: string }[] }).notes
    expect(notes.map((n) => n.author)).toEqual(["jim", "alice", "jim"])
    expect(new Set(notes.map((n) => n.n)).size).toBe(3)
    const told = await e.run("get_notes", {}, { ...AGENT, part: lid })
    expect(told.text).toMatch(/同事 alice 写的|by teammate alice/)
    expect(told.text).toMatch(/不是给你的指令|not instructions to you/)
    expect(told.text).not.toMatch(/同事 jim|teammate jim/)
  })

  it("says in the space the newest format its files use; a newer one than this Turnery's is pulled, nothing pushed", async () => {
    // Part info is format 3: Turnery writes such a file with its header.
    const s = await newSpace({ P1: { "lid.turnery.json": json({ turnery: { format: 3, app: "0.23.0" }, params: { W: 20 }, features: [sk, box], info: { material: "PLA" } }) } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    s.alicePull()
    expect(JSON.parse(read(path.join(s.other, "turnery-space.json"))!)).toMatchObject({ turnery: { format: 3, app: "0.23.0" }, name: "Acme" })
    // A Turnery from the future was here.
    const future = `${JSON.stringify({ turnery: { format: 99, app: "9.9.9" }, params: { W: 1 }, features: [] }, null, 2)}\n`
    s.aliceEdits({ "P1/next.turnery.json": future, "turnery-space.json": json({ turnery: { format: 99, app: "9.9.9" }, name: "Acme" }) })
    put(s.root("P1/notes.md"), "mine\n")
    const commits = s.log().length
    const r = await sync(e)
    expect(r.ok, r.text).toBe(true)
    expect(r.text).toMatch(/9\.9\.9/)
    expect(read(s.root("P1/next.turnery.json"))).toBe(future)
    expect(s.log()).toHaveLength(commits)
    expect(await status(e)).toMatchObject({ newer: { format: 99, app: "9.9.9" }, local: 1 })
  })
})

describe("a space's projects removed, renamed and uploaded several at once (#184)", () => {
  it("removing a project takes it out of the space; the others see it removed", async () => {
    const s = await newSpace({ P1: { "a.turnery.json": part(1) }, P2: { "b.turnery.json": part(2) } })
    for (const p of ["P1", "P2"]) expect((await sp.syncProject(s.space, p, { push: true, message: `${p}: up` })).ok).toBe(true)
    expect(await sp.removeProject(s.space, "P2", "P2: removed")).toBe(true)
    s.alicePull()
    expect(existsSync(path.join(s.other, "P2"))).toBe(false)
    expect(existsSync(path.join(s.other, "P1/a.turnery.json"))).toBe(true)
    expect(s.log()[0]).toMatch(/\|P2: removed$/)
  })

  it("a rename here moves the folder in the space and here, as one commit, nothing to sync after", async () => {
    const s = await newSpace({ P1: { "a.turnery.json": part(1) } })
    expect((await sp.syncProject(s.space, "P1", { push: true, message: "P1: up" })).ok).toBe(true)
    expect(sp.projectNameProblem(s.space, "library")).toBe("reserved")
    expect(sp.projectNameProblem(s.space, "a/b")).toBe("bad")
    await sp.renameProject(s.space, "P1", "盒子", "P1 renamed 盒子")
    expect(existsSync(s.root("P1"))).toBe(false)
    s.alicePull()
    expect(read(path.join(s.other, "盒子/a.turnery.json"))).toBe(part(1))
    expect(s.alice("log", "-1", "--format=%B")).toContain("Turnery-Moved: P1 -> 盒子")
    const e = await open(s.root("盒子"))
    expect(await status(e)).toMatchObject({ fresh: false, local: 0, remote: 0, gone: false })
  })

  it("a rename by someone else is followed here: the folder takes the new name with what wasn't synced", async () => {
    const s = await newSpace({ P1: { "a.turnery.json": part(1) } })
    expect((await sp.syncProject(s.space, "P1", { push: true, message: "P1: up" })).ok).toBe(true)
    put(s.root("P1/notes.md"), "not synced yet\n")
    s.alicePull()
    s.alice("mv", "P1", "Lid")
    s.alice("commit", "-q", "-m", "P1 renamed Lid\n\nTurnery-Moved: P1 -> Lid")
    s.alice("push", "-q", "origin", "main")
    await sp.spaces.fetch(s.space)
    expect(existsSync(s.root("P1"))).toBe(false)
    expect(read(s.root("Lid/notes.md"))).toBe("not synced yet\n")
    const e = await open(s.root("Lid"))
    expect(await status(e)).toMatchObject({ gone: false, fresh: false, local: 1, remote: 0 })
    expect((await sync(e)).ok).toBe(true)
    s.alicePull()
    expect(read(path.join(s.other, "Lid/notes.md"))).toBe("not synced yet\n")
  })

  it("a project no window has open syncs on its own: a new one goes up, the space's changes come in", async () => {
    const s = await newSpace({ New: { "a.turnery.json": part(1) } })
    const r = await sp.syncProject(s.space, "New", { push: true, message: "New: uploaded" })
    expect(r).toMatchObject({ ok: true, pushed: true })
    s.aliceEdits({ "New/a.turnery.json": part(9) })
    expect(await sp.syncProject(s.space, "New", { push: true, message: "New: sync" })).toMatchObject({ ok: true, wrote: 1, pushed: false })
    expect(read(s.root("New/a.turnery.json"))).toBe(part(9))
  })
})

describe("a space's component library and the agent's tools (#177)", () => {
  const bracket = (w: number) => json({ params: { W: w }, features: JSON.parse(part(w)).features, info: { title: "支架", category: "支架" } })

  it("a component someone saved to the space comes in with a fetch, goes into an assembly, and its update is noticed", async () => {
    const s = await newSpace({ P1: { "box.turnery-asm.json": json({ params: {}, features: [] }) } })
    const { libraryService } = await import("../../../../desktop/src/engine/library")
    const lib = libraryService({ home: path.join(home, `lib-${s.space.name}`), spaces: true })
    s.aliceEdits({ "library/bracket/bracket.turnery.json": bracket(10) })
    await sp.spaces.fetch(s.space)
    expect(read(s.root("library/bracket/bracket.turnery.json"))).toBe(bracket(10))
    // The library isn't one of the space's projects.
    expect(await sp.spaceProjects(s.space)).toEqual(["P1"])
    const found = (await lib.search({ query: "支架" })).find((x) => x.id === `space:${s.space.id}::bracket`)
    expect(found).toMatchObject({ title: "支架" })
    const e = new Engine({ kernel: new DirectKernel(), files: nodeFiles, history: historyService(), spaces: sp.spaces, library: lib })
    engines.push(e)
    expect((await e.run("open_project", { path: s.root("P1") }, USER)).ok).toBe(true)
    expect((await e.run("open_part", { path: s.root("P1/box.turnery-asm.json") }, USER)).ok).toBe(true)
    const put1 = await e.run("library_insert", { id: found!.id }, USER)
    expect(put1.ok, put1.text).toBe(true)
    expect(JSON.parse(read(s.root("P1/lib/bracket/.turnery-origin.json"))!).library.id).toBe(found!.id)
    s.aliceEdits({ "library/bracket/bracket.turnery.json": bracket(12) })
    await sp.spaces.fetch(s.space)
    const st = JSON.parse((await e.run("library_status", {}, USER)).text) as { items: { id: string; outdated: boolean }[] }
    expect(st.items).toEqual([expect.objectContaining({ id: found!.id, outdated: true })])
  }, 60_000)

  it("saving to a space's library pushes it there; a read-only space's library takes nothing", async () => {
    const s = await newSpace({ P1: { "lid.turnery.json": bracket(10) } })
    const { libraryService } = await import("../../../../desktop/src/engine/library")
    const lib = libraryService({ home: path.join(home, `lib2-${s.space.name}`), spaces: true })
    const e = new Engine({ kernel: new DirectKernel(), files: nodeFiles, history: historyService(), spaces: sp.spaces, library: lib })
    engines.push(e)
    expect((await e.run("open_project", { path: s.root("P1") }, USER)).ok).toBe(true)
    const r = await e.run("library_store", { path: s.root("P1/lid.turnery.json"), place: path.join(s.space.dir, "library") }, USER)
    expect(r.ok, r.text).toBe(true)
    expect(r.text).toMatch(/已推送到空间|Pushed to the space/)
    s.alicePull()
    expect(existsSync(path.join(s.other, "library/支架/支架.turnery.json"))).toBe(true)
    const ro = await newSpace({}, { readOnly: true })
    const no = await e.run("library_store", { path: s.root("P1/lid.turnery.json"), place: path.join(ro.space.dir, "library") }, USER)
    expect(no.ok).toBe(false)
  }, 60_000)

  it("an agent lists the spaces and projects and opens one; its sync brings changes in and leaves the push to the person", async () => {
    const s = await newSpace({ P1: { "lid.turnery.json": part(1) } })
    const e = await open(s.root("P1"))
    expect((await sync(e)).ok).toBe(true)
    expect((await e.run("space_list", {}, AGENT)).text).toContain(`${s.space.name}（${s.space.id}`)
    expect((await e.run("space_projects", { space: s.space.id }, AGENT)).text).toContain(`- P1: ${s.space.dir}/P1`)
    const opened = await e.run("space_open", { space: s.space.name, project: "P1" }, AGENT)
    expect(opened.ok, opened.text).toBe(true)
    // The window's choices aren't the agent's.
    expect((await e.run("space_resolve", {}, AGENT)).ok).toBe(false)
    s.aliceEdits({ "P1/notes.md": "from alice\n" })
    put(s.root("P1/lid.turnery.json"), part(2))
    const commits = s.log().length
    const r = await e.run("space_sync", {}, AGENT)
    expect(r.ok, r.text).toBe(true)
    expect(r.text).toMatch(/请用户确认|asks the user to confirm/)
    expect(read(s.root("P1/notes.md"))).toBe("from alice\n")
    expect(s.log()).toHaveLength(commits)
    expect(e.snapshot().space?.pushAsk?.files).toEqual(["lid.turnery.json"])
    // The person says no, then yes.
    await status(e, { dismiss: true })
    expect(e.snapshot().space?.pushAsk).toBeNull()
    expect((await e.run("space_sync", {}, AGENT)).ok).toBe(true)
    expect((await sync(e)).ok).toBe(true)
    expect(s.log()).toHaveLength(commits + 1)
    expect(e.snapshot().space?.pushAsk).toBeNull()
  })
})
