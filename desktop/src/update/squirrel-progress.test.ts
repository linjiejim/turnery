// node --test src/update/squirrel-progress.test.ts
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, describe, it, mock } from "node:test"
import { feedSizes, listTemp, pickDownload, share, watchDownload, type TempFile } from "./squirrel-progress.ts"

const feed = (delta?: { from_version: string; size: number }) => ({
  currentRelease: "0.27.0",
  releases: [{ version: "0.27.0", updateTo: { version: "0.27.0", name: "Turnery 0.27.0", url: "https://x/z.zip", sha256: "a".repeat(64), size: 150_000_000, ...(delta ? { delta: { ...delta, url: "https://x/d.delta", sha256: "b".repeat(64) } } : {}) } }],
})

describe("feedSizes", () => {
  it("lists the delta first when it starts from the running version, then the zip", () => {
    assert.deepEqual(feedSizes(feed({ from_version: "0.26.0", size: 9_000_000 }), "0.27.0", "0.26.0"), [9_000_000, 150_000_000])
  })
  it("leaves out a delta from another version", () => {
    assert.deepEqual(feedSizes(feed({ from_version: "0.25.0", size: 9_000_000 }), "0.27.0", "0.26.0"), [150_000_000])
  })
  it("is empty for a feed it can't read", () => {
    assert.deepEqual(feedSizes(null, "0.27.0", "0.26.0"), [])
    assert.deepEqual(feedSizes({ releases: [{ version: "0.27.0" }] }, "0.27.0", "0.26.0"), [])
    assert.deepEqual(feedSizes(feed(), "0.28.0", "0.26.0"), [])
  })
})

describe("pickDownload", () => {
  const f = (name: string, born: number, size = 1): TempFile => ({ name, size, born })
  it("takes the one download file made since the check started", () => {
    assert.equal(pickDownload([f("CFNetworkDownload_old.tmp", 10), f("CFNetworkDownload_new.tmp", 100), f("other.tmp", 100)], 50)?.name, "CFNetworkDownload_new.tmp")
  })
  it("gives up when two apps download at once", () => {
    assert.equal(pickDownload([f("CFNetworkDownload_a.tmp", 100), f("CFNetworkDownload_b.tmp", 101)], 50), null)
  })
  it("finds nothing before the download starts", () => {
    assert.equal(pickDownload([f("CFNetworkDownload_old.tmp", 10)], 50), null)
  })
})

describe("share", () => {
  it("rounds down and stops at 99 until Squirrel is done", () => {
    assert.equal(share(0, 100), 0)
    assert.equal(share(425, 1000), 42)
    assert.equal(share(1000, 1000), 99)
    assert.equal(share(2000, 1000), 99)
  })
})

describe("watchDownload", () => {
  it("follows the delta, then the zip Squirrel falls back to", () => {
    mock.timers.enable({ apis: ["setInterval"] })
    try {
      let files: TempFile[] = []
      const seen: number[] = []
      const stop = watchDownload({ dir: "/t", sizes: [100, 1000], onShare: (s) => seen.push(s), since: 10_000, every: 500, list: () => files })
      files = [{ name: "CFNetworkDownload_d.tmp", size: 50, born: 10_100 }]
      mock.timers.tick(500)
      files = [{ name: "CFNetworkDownload_d.tmp", size: 100, born: 10_100 }]
      mock.timers.tick(500)
      // whole: Squirrel moved it away; the share stays where it was
      files = []
      mock.timers.tick(500)
      // the delta didn't apply: the zip comes down
      files = [{ name: "CFNetworkDownload_z.tmp", size: 250, born: 12_000 }]
      mock.timers.tick(500)
      stop()
      files = [{ name: "CFNetworkDownload_z.tmp", size: 900, born: 12_000 }]
      mock.timers.tick(500)
      assert.deepEqual(seen, [50, 99, 25])
    } finally {
      mock.timers.reset()
    }
  })
  it("moves to the zip's size when the file outgrows the delta's", () => {
    mock.timers.enable({ apis: ["setInterval"] })
    try {
      const seen: number[] = []
      const stop = watchDownload({ dir: "/t", sizes: [100, 1000], onShare: (s) => seen.push(s), since: 0, list: () => [{ name: "CFNetworkDownload_z.tmp", size: 500, born: 5 }] })
      stop()
      assert.deepEqual(seen, [50])
    } finally {
      mock.timers.reset()
    }
  })
  it("does nothing without sizes", () => {
    const seen: number[] = []
    const stop = watchDownload({ dir: "/t", sizes: [], onShare: (s) => seen.push(s), list: () => [{ name: "CFNetworkDownload_z.tmp", size: 5, born: Date.now() }] })
    stop()
    assert.deepEqual(seen, [])
  })
})

describe("listTemp", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "turnery-squirrel-progress-"))
  after(() => rmSync(dir, { recursive: true, force: true }))
  it("lists only download files, with their sizes", () => {
    writeFileSync(path.join(dir, "CFNetworkDownload_abc.tmp"), Buffer.alloc(1234))
    writeFileSync(path.join(dir, "something-else.tmp"), "x")
    const files = listTemp(dir)
    assert.deepEqual(
      files.map((f) => [f.name, f.size]),
      [["CFNetworkDownload_abc.tmp", 1234]],
    )
    assert.ok(files[0].born > 0)
  })
  it("is empty for a folder that isn't there", () => {
    assert.deepEqual(listTemp(path.join(dir, "missing")), [])
  })
})
