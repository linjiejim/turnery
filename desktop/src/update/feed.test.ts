// node --test src/update/   (Node 22.18+ runs the TypeScript directly)
import assert from "node:assert/strict"
import { generateKeyPairSync } from "node:crypto"
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { buildFeed, feedName, feedUrl, feedVersion, signatureKind, teamSigned, worthDelta, type FeedUpdate } from "./feed.ts"
import { requiredMinimum, signMinimum } from "./manifest.ts"
import { treeDiff, treeMap } from "./tree.ts"

const sha = (c: string) => c.repeat(64)
const update = (over: Partial<FeedUpdate> = {}): FeedUpdate => ({
  version: "0.15.1",
  name: "Turnery 0.15.1",
  notes: "Faster updates",
  pub_date: "2026-12-02T08:00:00.000Z",
  url: "https://github.com/linjiejim/turnery/releases/download/turnery-v0.15.1/Turnery-0.15.1-mac-arm64.zip",
  sha256: sha("a"),
  size: 131_170_888,
  ...over,
})
const delta = {
  from_version: "0.15.0",
  url: "https://github.com/linjiejim/turnery/releases/download/turnery-v0.15.1/Turnery-0.15.1-from-0.15.0-mac-arm64.delta",
  sha256: sha("b"),
  size: 4_194_304,
}

describe("feed", () => {
  it("is Squirrel.Mac's static JSON: currentRelease and the matching updateTo", () => {
    const feed = buildFeed(update({ delta }))
    assert.equal(feed.currentRelease, "0.15.1")
    assert.equal(feed.releases.length, 1)
    assert.equal(feed.releases[0].version, "0.15.1")
    assert.deepEqual(feed.releases[0].updateTo, update({ delta }))
    // Round trip through JSON, as the app reads it.
    assert.equal(feedVersion(JSON.parse(JSON.stringify(feed))), "0.15.1")
  })

  it("leaves delta out when there is none", () => {
    const feed = JSON.parse(JSON.stringify(buildFeed(update())))
    assert.equal("delta" in feed.releases[0].updateTo, false)
    assert.equal(feedVersion(feed), "0.15.1")
  })

  it("refuses what Squirrel would ignore or reject", () => {
    assert.throws(() => buildFeed(update({ version: "0.15" })))
    assert.throws(() => buildFeed(update({ url: "ftp://example.invalid/x.zip" })))
    assert.throws(() => buildFeed(update({ sha256: "ABC" })))
    assert.throws(() => buildFeed(update({ size: 0 })))
    assert.throws(() => buildFeed(update({ pub_date: "yesterday" })))
    // Every delta key is required, and a delta goes forward from an older version.
    assert.throws(() => buildFeed(update({ delta: { ...delta, sha256: "" } })))
    assert.throws(() => buildFeed(update({ delta: { ...delta, size: -1 } })))
    assert.throws(() => buildFeed(update({ delta: { ...delta, from_version: "0.15.1" } })))
    assert.throws(() => buildFeed(update({ delta: { ...delta, from_version: "0.16.0" } })))
  })

  it("gives the app the version of the release currentRelease names", () => {
    const old = buildFeed(update({ version: "0.15.0", name: "Turnery 0.15.0" })).releases[0]
    const feed = { ...buildFeed(update()), releases: [old, ...buildFeed(update()).releases] }
    assert.equal(feedVersion(feed), "0.15.1")
    assert.throws(() => feedVersion({ ...feed, currentRelease: "0.16.0" }))
    assert.throws(() => feedVersion({ ...feed, currentRelease: "0.16" }))
    assert.throws(() => feedVersion({ currentRelease: "0.15.1" }))
    assert.throws(() => feedVersion("not a feed"))
  })

  it("reads leniently: what Squirrel would ignore doesn't stop the app", () => {
    // A delta in a shape a newer release might use: Squirrel drops it and takes the zip; the app goes on.
    const feed = JSON.parse(JSON.stringify(buildFeed(update())))
    feed.releases[0].updateTo.delta = { from_version: "build 412", url: "https://example.invalid/d", sha256: "x", size: "big" }
    delete feed.releases[0].updateTo.pub_date
    assert.equal(feedVersion(feed), "0.15.1")
  })

  it("carries a release's minimum beside what Squirrel reads, which stays as it was", () => {
    const keys = generateKeyPairSync("ed25519")
    const priv = keys.privateKey.export({ type: "pkcs8", format: "pem" }).toString()
    const pub = keys.publicKey.export({ type: "spki", format: "pem" }).toString()
    const minimum = { version: "0.15.1", signature: signMinimum("0.15.1", priv), why: { zh: "修了一个安全问题", en: "Fixes a security hole" } }
    const plain = buildFeed(update({ delta }))
    const feed = JSON.parse(JSON.stringify(buildFeed(update({ delta }), minimum)))
    assert.deepEqual(feed.releases, JSON.parse(JSON.stringify(plain.releases)))
    assert.equal(feed.currentRelease, plain.currentRelease)
    assert.equal(feedVersion(feed), "0.15.1")
    assert.deepEqual(requiredMinimum(feed, pub, "0.15.0"), { minimum: "0.15.1", why: minimum.why })
    assert.equal(requiredMinimum(feed, pub, "0.15.1"), null)
    assert.equal("minimum" in buildFeed(update(), null), false)
  })

  it("lives in the latest release, one per platform, unless TURNERY_FEED_URL says otherwise", () => {
    assert.equal(feedName("darwin-arm64"), "turnery-feed-darwin-arm64.json")
    assert.equal(feedUrl("darwin-x64", {}), "https://github.com/linjiejim/turnery/releases/latest/download/turnery-feed-darwin-x64.json")
    assert.equal(feedUrl("darwin-x64", { TURNERY_FEED_URL: "http://127.0.0.1:9000/feed.json" }), "http://127.0.0.1:9000/feed.json")
  })
})

describe("delta", () => {
  it("is only worth shipping when it is at most half the full archive", () => {
    assert.equal(worthDelta(4_000_000, 130_000_000), true)
    assert.equal(worthDelta(65_000_000, 130_000_000), true)
    assert.equal(worthDelta(65_000_001, 130_000_000), false)
    assert.equal(worthDelta(0, 130_000_000), false)
  })
})

describe("signature", () => {
  const out = (lines: string[]) => lines.join("\n")
  it("tells a team-signed app from an ad hoc or unsigned one", () => {
    assert.equal(
      teamSigned(out(["Executable=/Applications/Turnery.app/Contents/MacOS/Turnery", "Identifier=com.linjiejim.turnery", "CodeDirectory v=20500 size=449 flags=0x10000(runtime)", "TeamIdentifier=ABCDE12345"])),
      true,
    )
    assert.equal(teamSigned(out(["Identifier=com.linjiejim.turnery", "CodeDirectory v=20400 size=302 flags=0x2(adhoc)", "Signature=adhoc", "TeamIdentifier=not set"])), false)
    assert.equal(teamSigned("/Applications/Turnery.app: code object is not signed at all"), false)
    assert.equal(teamSigned(""), false)
  })

  it("says so when it can't tell, rather than calling a signed app unsigned", () => {
    assert.equal(signatureKind(out(["Identifier=com.linjiejim.turnery", "TeamIdentifier=ABCDE12345"])), "team")
    assert.equal(signatureKind(out(["Signature=adhoc", "TeamIdentifier=not set"])), "none")
    assert.equal(signatureKind("/x/Turnery.app: code object is not signed at all"), "none")
    assert.equal(signatureKind(""), null)
    assert.equal(signatureKind("/x/Turnery.app: No such file or directory"), null)
  })
})

describe("bundle comparison", () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "turnery-tree-test-"))
  after(() => rmSync(tmp, { recursive: true, force: true }))
  const bundle = (name: string) => {
    const root = path.join(tmp, name, "Turnery.app")
    mkdirSync(path.join(root, "Contents/Frameworks/Lib.framework/Versions/A"), { recursive: true })
    writeFileSync(path.join(root, "Contents/Info.plist"), "<plist/>")
    writeFileSync(path.join(root, "Contents/Frameworks/Lib.framework/Versions/A/Lib"), "binary")
    symlinkSync("Versions/A/Lib", path.join(root, "Contents/Frameworks/Lib.framework/Lib"))
    return root
  }

  it("finds two copies of a bundle the same", () => {
    assert.deepEqual(treeDiff(treeMap(bundle("a")), treeMap(bundle("b"))), [])
  })

  it("notices changed contents, modes, symlinks and extra files", () => {
    const a = bundle("c")
    const b = bundle("d")
    writeFileSync(path.join(b, "Contents/Info.plist"), "<plist>changed</plist>")
    chmodSync(path.join(b, "Contents/Frameworks/Lib.framework/Versions/A/Lib"), 0o755)
    rmSync(path.join(b, "Contents/Frameworks/Lib.framework/Lib"))
    symlinkSync("Versions/A/Other", path.join(b, "Contents/Frameworks/Lib.framework/Lib"))
    writeFileSync(path.join(b, "Contents/extra"), "x")
    const diff = treeDiff(treeMap(a), treeMap(b))
    assert.equal(diff.length, 4)
    assert.match(diff.join("\n"), /Contents\/extra: missing → file/)
    assert.match(diff.join("\n"), /Lib\.framework\/Lib: link Versions\/A\/Lib → link Versions\/A\/Other/)
  })
})
