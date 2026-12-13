// The history service on a real folder: saving, listing, reading, deletions, the lock.
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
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

  it("skips a save when another process holds a fresh lock, and takes over a lock that is too old", async () => {
    let clock = 1_000_000
    const h = historyService({ now: () => clock })
    await put("a.turnery.json", "A")
    await mkdir(path.join(root, ".turnery"), { recursive: true })
    const lock = path.join(root, ".turnery/history.lock")
    await writeFile(lock, JSON.stringify({ pid: 1, at: clock - 1000 }))
    expect(await h.checkpoint(root, { message: "busy", actor: "user" })).toBeNull()
    expect(await h.list(root)).toEqual([])
    // Still there: it isn't ours to remove.
    expect((await stat(lock)).isFile()).toBe(true)

    clock += LOCK_STALE_MS + 1
    const v = await h.checkpoint(root, { message: "took over", actor: "user" })
    expect(v?.message).toBe("took over")
    await expect(stat(lock)).rejects.toThrow()
  })

  it("keeps two saves in one process apart", async () => {
    const h = historyService()
    await put("a.turnery.json", "A")
    const [a, b] = await Promise.all([h.checkpoint(root, { message: "x", actor: "user" }), h.checkpoint(root, { message: "y", actor: "user" })])
    expect([a, b].filter(Boolean)).toHaveLength(1)
    expect(await h.list(root)).toHaveLength(1)
  })
})
