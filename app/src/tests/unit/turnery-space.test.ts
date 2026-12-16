// Shared spaces (#175) end to end on this machine: `git http-backend` on 127.0.0.1 stands in for GitHub,
// another person is the git command line pushing to the same repository, and this machine is an engine
// with the real space copy (desktop/src/engine/space.ts), files and version history.
import { execFileSync, spawn } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import os from "node:os"
import path from "node:path"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import httpNode from "../../../node_modules/isomorphic-git/http/node/index.js"
import type { HttpClient } from "../../../node_modules/isomorphic-git/index.js"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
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
    cgi.stdout.on("data", (chunk: Buffer) => {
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
  const raced: HttpClient = {
    request: async (req) => {
      if (beforePush && req.method === "POST" && req.url.endsWith("/git-receive-pack")) {
        const go = beforePush
        beforePush = null
        go()
      }
      return httpNode.request(req)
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
const sync = (e: Engine, input: Record<string, unknown> = {}) => e.run("space_sync", input, USER)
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
