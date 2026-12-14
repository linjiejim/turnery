// The history service on a real folder: saving, listing, reading, deletions, the lock.
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import * as fs from "node:fs"
import git from "../../../node_modules/isomorphic-git/index.js"
import { HistoryBusy } from "@/desktop/core/history-port"
import { nodeFiles } from "../../../../desktop/src/engine/files"
import { historyService, LOCK_STALE_MS } from "../../../../desktop/src/engine/history"

let root = ""
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "turnery-history-"))
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const put = async (rel: string, text: string | Uint8Array) => {
  await mkdir(path.dirname(path.join(root, rel)), { recursive: true })
  await writeFile(path.join(root, rel), text)
}
const text = (b: Uint8Array | null) => (b ? new TextDecoder().decode(b) : null)

describe("version history of a project folder", () => {
  it("starts its repository on the first save, hides it from the person's git, and saves only what has changed", async () => {
    const h = historyService()
    await put("box.turnery.json", '{"v":1}')
    const first = await h.checkpoint(root, { message: "第一版", actor: "user" })
    expect(first).toMatchObject({ message: "第一版", actor: "user", milestone: false, files: ["box.turnery.json"] })
    expect(first!.id).toMatch(/^[0-9a-f]{7}$/)
    expect(await readFile(path.join(root, ".turnery/.gitignore"), "utf8")).toBe("*\n")
    expect((await stat(path.join(root, ".turnery/history.git/HEAD"))).isFile()).toBe(true)
    // Nothing is made in the project's own folder, so a git repository there is left alone.
    await expect(stat(path.join(root, ".git"))).rejects.toThrow()

    expect(await h.checkpoint(root, { message: "没变", actor: "user" })).toBeNull()
    await put("box.turnery.json", '{"v":2}')
    const second = await h.checkpoint(root, { message: "改了", actor: "agent,user", milestone: true })
    expect(second).toMatchObject({ actor: "agent,user", milestone: true, files: ["box.turnery.json"] })
  })

  it("lists versions newest first with who, why and what changed, and reads a file as it was", async () => {
    const h = historyService()
    await put("a.turnery.json", "A1")
    await put("b.params.json", "B1")
    const v1 = (await h.checkpoint(root, { message: "one", actor: "user" }))!
    await put("a.turnery.json", "A2")
    const v2 = (await h.checkpoint(root, { message: "two", actor: "assistant" }))!
    const list = await h.list(root)
    expect(list.map((v) => v.id)).toEqual([v2.id, v1.id])
    expect(list[0]).toMatchObject({ message: "two", actor: "assistant", files: ["a.turnery.json"] })
    expect(list[1].files).toEqual(["a.turnery.json", "b.params.json"])
    expect(list[0].at).toBeGreaterThan(list[1].at - 1)
    expect((await h.list(root, { limit: 1 })).map((v) => v.id)).toEqual([v2.id])
    expect((await h.list(root, { path: "b.params.json" })).map((v) => v.id)).toEqual([v1.id])
    expect(text(await h.read(root, v1.id, "a.turnery.json"))).toBe("A1")
    expect(text(await h.read(root, v2.id, "a.turnery.json"))).toBe("A2")
    expect(await h.read(root, v2.id, "nope.json")).toBeNull()
    expect(await h.read(root, "deadbee", "a.turnery.json")).toBeNull()
    expect(await h.files(root, v1.id)).toEqual(["a.turnery.json", "b.params.json"])
  })

  it("answers with nothing before the first save, and makes nothing on a read", async () => {
    const h = historyService()
    expect(await h.list(root)).toEqual([])
    expect(await h.files(root, "abcdef1")).toBeNull()
    await expect(stat(path.join(root, ".turnery"))).rejects.toThrow()
  })

  it("saves a deleted file as a deletion", async () => {
    const h = historyService()
    await put("a.turnery.json", "A")
    await put("sub/b.turnery.json", "B")
    const v1 = (await h.checkpoint(root, { message: "one", actor: "user" }))!
    await rm(path.join(root, "sub"), { recursive: true })
    const v2 = (await h.checkpoint(root, { message: "gone", actor: "user" }))!
    expect(v2.files).toEqual(["sub/b.turnery.json"])
    expect(await h.files(root, v2.id)).toEqual(["a.turnery.json"])
    expect(text(await h.read(root, v1.id, "sub/b.turnery.json"))).toBe("B")
  })

  it("saves models, data and imported material, not exports, its own folder, other tools' folders or big files", async () => {
    const h = historyService()
    await put("m.turnery-asm.json", "x")
    await put("m.params.json", "x")
    await put("m.notes.json", "x")
    await put("turnery-project.json", "x")
    await put(".turnery-origin.json", "x")
    await put("refs/board.step", "x")
    await put("refs/pic.PNG", new Uint8Array([1, 2, 3]))
    await put("notes.txt", "x")
    await put("exports/out.step", "x")
    await put("exports/out.turnery.json", "x")
    await put("node_modules/p/a.turnery.json", "x")
    await put(".cache/a.turnery.json", "x")
    await put(".turnery/versions/abc/a.turnery.json", "x")
    const v = (await h.checkpoint(root, { message: "all", actor: "user" }))!
    expect(v.files).toEqual([".turnery-origin.json", "m.notes.json", "m.params.json", "m.turnery-asm.json", "refs/board.step", "refs/pic.PNG", "turnery-project.json"])
    // A file the history doesn't take stays out when it changes, too.
    await put("notes.txt", "y")
    expect(await h.checkpoint(root, { message: "again", actor: "user" })).toBeNull()
  })

  it("is not affected by the project's own .gitignore, or a git repository there", async () => {
    const h = historyService()
    await put(".gitignore", "*.step\nexports/\n")
    await mkdir(path.join(root, ".git"), { recursive: true })
    await writeFile(path.join(root, ".git/HEAD"), "ref: refs/heads/main\n")
    await put("refs/board.step", "x")
    await put("a.turnery.json", "A")
    const v = (await h.checkpoint(root, { message: "all", actor: "user" }))!
    expect(v.files).toEqual(["a.turnery.json", "refs/board.step"])
    expect(await readFile(path.join(root, ".git/HEAD"), "utf8")).toBe("ref: refs/heads/main\n")
  })

  it("tells another process saving (busy) from nothing having changed, and takes over a lock that is too old", async () => {
    let clock = 1_000_000
    const h = historyService({ now: () => clock })
    await put("a.turnery.json", "A")
    await mkdir(path.join(root, ".turnery"), { recursive: true })
    const lock = path.join(root, ".turnery/history.lock")
    await writeFile(lock, JSON.stringify({ pid: 1, at: clock - 1000 }))
    await expect(h.checkpoint(root, { message: "busy", actor: "user" })).rejects.toBeInstanceOf(HistoryBusy)
    expect(await h.list(root)).toEqual([])
    // Still there: it isn't ours to remove.
    expect((await stat(lock)).isFile()).toBe(true)

    clock += LOCK_STALE_MS + 1
    const v = await h.checkpoint(root, { message: "took over", actor: "user" })
    expect(v?.message).toBe("took over")
    await expect(stat(lock)).rejects.toThrow()
  })

  it("takes over a lock file that was left empty or half written, by the file's own age", async () => {
    await put("a.turnery.json", "A")
    await mkdir(path.join(root, ".turnery"), { recursive: true })
    const lock = path.join(root, ".turnery/history.lock")
    for (const junk of ["", '{"pid": 12', "null", '{"at":"soon"}']) {
      await writeFile(lock, junk)
      // Just made: somebody may be writing it.
      await expect(historyService().checkpoint(root, { message: "busy", actor: "user" })).rejects.toBeInstanceOf(HistoryBusy)
      // Old: a dead process left it.
      const later = historyService({ now: () => Date.now() + LOCK_STALE_MS + 5_000 })
      const v = await later.checkpoint(root, { message: `took over ${junk.length}`, actor: "user" })
      expect(v?.message).toBe(`took over ${junk.length}`)
      await expect(stat(lock)).rejects.toThrow()
      await put("a.turnery.json", `A${junk.length}`)
    }
  })

  it("finds a version by its whole id exactly, by a short id only when it fits one, and says which fit several", async () => {
    const h = historyService()
    await put("a.turnery.json", "A1")
    const v1 = (await h.checkpoint(root, { message: "one", actor: "user" }))!
    await put("a.turnery.json", "A2")
    const v2 = (await h.checkpoint(root, { message: "two", actor: "agent" }))!
    const full = (await git.resolveRef({ fs, dir: root, gitdir: path.join(root, ".turnery/history.git"), ref: "HEAD" }))
    expect(full.startsWith(v2.id)).toBe(true)
    // As the list gives it (the time is kept to the second).
    const [l2, l1] = await h.list(root)
    expect(l1.id).toBe(v1.id)
    expect(await h.version(root, v1.id)).toEqual({ version: l1 })
    expect(await h.version(root, full)).toEqual({ version: l2 })
    expect(await h.version(root, full.slice(0, 5))).toEqual({ version: l2 })
    // Right at the start, wrong after it: not a version.
    expect(await h.version(root, `${full.slice(0, 7)}${full[7] === "0" ? "1" : "0"}${full.slice(8)}`)).toBeNull()
    expect(await h.version(root, "zz")).toBeNull()
    expect(await h.version(root, "deadbee")).toBeNull()
    expect(await historyService().version(path.join(root, "nowhere"), v1.id)).toBeNull()

    // Two commits that share the first four characters: neither is picked for the person.
    const gitdir = path.join(root, ".turnery/history.git")
    const head = await git.readCommit({ fs, dir: root, gitdir, oid: full })
    const seen = new Map<string, string>()
    let pair: [string, string] | null = null
    for (let i = 0; i < 4000 && !pair; i++) {
      const author = { name: "t", email: "t@t", timestamp: 1_700_000_000 + i, timezoneOffset: 0 }
      const oid = await git.writeCommit({ fs, gitdir, commit: { message: `x${i}`, tree: head.commit.tree, parent: [full], author, committer: author } })
      const other = seen.get(oid.slice(0, 4))
      if (other) pair = [other, oid]
      seen.set(oid.slice(0, 4), oid)
    }
    expect(pair).not.toBeNull()
    const lookup = await h.version(root, pair![0].slice(0, 4))
    expect(lookup).toMatchObject({ ambiguous: expect.arrayContaining([pair![0].slice(0, 10), pair![1].slice(0, 10)]) })
    // The short id is for showing; the whole one is what every later call about the version goes by.
    expect(await h.version(root, pair![1])).toMatchObject({ version: { id: pair![1].slice(0, 7), oid: pair![1], message: expect.stringMatching(/^x\d+$/) } })
    expect(await h.version(root, pair![0])).toMatchObject({ version: { oid: pair![0] } })
    expect(text(await h.read(root, pair![1], "a.turnery.json"))).toBe("A2")
    expect(await h.files(root, pair![1])).toEqual(["a.turnery.json"])
    expect(l2.oid).toBe(full)
  })

  it("keeps two saves in one process apart", async () => {
    const h = historyService()
    await put("a.turnery.json", "A")
    const [a, b] = await Promise.all([h.checkpoint(root, { message: "x", actor: "user" }), h.checkpoint(root, { message: "y", actor: "user" })])
    // The second finds nothing changed (not busy: they go one after the other).
    expect([a, b].filter(Boolean)).toHaveLength(1)
    expect(await h.list(root)).toHaveLength(1)
  })
})

describe("removing the unpacked old versions", () => {
  it("removes a versions folder under .turnery, and refuses any other path", async () => {
    await put(".turnery/versions/abc1234/box.turnery.json", "{}")
    await put(".turnery/versions/abc1234/parts/a.turnery.json", "{}")
    await put("keep.turnery.json", "{}")
    await put(".turnery/history.git/HEAD", "ref")
    await expect(nodeFiles.purge!(root)).rejects.toThrow()
    await expect(nodeFiles.purge!(path.join(root, ".turnery"))).rejects.toThrow()
    await expect(nodeFiles.purge!(path.join(root, "parts/versions"))).rejects.toThrow()
    await expect(nodeFiles.purge!(path.join(root, ".turnery/history.git"))).rejects.toThrow()
    await nodeFiles.purge!(path.join(root, ".turnery/versions"))
    await expect(stat(path.join(root, ".turnery/versions"))).rejects.toThrow()
    expect((await stat(path.join(root, "keep.turnery.json"))).isFile()).toBe(true)
    expect((await stat(path.join(root, ".turnery/history.git/HEAD"))).isFile()).toBe(true)
    // Nothing there is fine.
    await nodeFiles.purge!(path.join(root, ".turnery/versions"))
  })
})
