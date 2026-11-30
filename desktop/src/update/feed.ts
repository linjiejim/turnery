// The update feed Electron's own updater (Squirrel.Mac) reads, for Turnery builds with a team signature
// (docs/specs/2026-11-30-squirrel-delta-updates.md). One static JSON file per platform in every release,
// in Squirrel's "json" server type: `currentRelease` names the version, and its `updateTo` says where
// the zip is, with its SHA-256 and size, and optionally a Sparkle BinaryDelta patch from the version
// before it. Squirrel applies the delta when it starts from the running version (CFBundleVersion, the
// same x.y.z as the version for Turnery) and downloads the zip otherwise, or if anything about the
// delta fails; either way it installs only a bundle whose code signature satisfies the running app's.
// Builds without a team signature keep the ed25519 manifest (manifest.ts) and their own installer.
//
// Plain Node: npm test and scripts/release.mjs run this file too, so it imports nothing.

/** Same as manifest.ts: the language the main process keeps in TURNERY_LANG. */
const ta = (zh: string, en: string) => (process.env.TURNERY_LANG === "en" ? en : zh)

export type FeedDelta = {
  /** The CFBundleVersion this patch applies to. */
  from_version: string
  url: string
  sha256: string
  size: number
}

export type FeedUpdate = {
  version: string
  name: string
  notes?: string
  pub_date: string
  /** The zip of Turnery.app. */
  url: string
  sha256: string
  size: number
  delta?: FeedDelta
}

export type Feed = { currentRelease: string; releases: { version: string; updateTo: FeedUpdate }[] }

const RELEASES = "https://github.com/linjiejim/turnery/releases/latest/download"
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/
const SHA256 = /^[0-9a-f]{64}$/

/** The feed's file name in a release, e.g. `turnery-feed-darwin-arm64.json`. */
export const feedName = (platform: string) => `turnery-feed-${platform}.json`

/** Where this platform's feed is read from: the latest release, or TURNERY_FEED_URL (for testing). */
export const feedUrl = (platform: string, env: Record<string, string | undefined> = process.env) => env.TURNERY_FEED_URL || `${RELEASES}/${feedName(platform)}`

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

const older = (a: string, b: string) => {
  const x = VERSION.exec(a)!.slice(1).map(Number)
  const y = VERSION.exec(b)!.slice(1).map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i]
  return false
}

const bad = (what: string, en: string) => new Error(ta(`更新源里${what}不对`, `The update feed’s ${en} is invalid`))

function checkFile(where: string, en: string, f: Record<string, unknown>) {
  if (typeof f.url !== "string" || !/^https?:\/\//.test(f.url)) throw bad(`${where}的地址`, `${en} address`)
  if (typeof f.sha256 !== "string" || !SHA256.test(f.sha256)) throw bad(`${where}的 sha256`, `${en} sha256`)
  if (typeof f.size !== "number" || !Number.isSafeInteger(f.size) || f.size <= 0) throw bad(`${where}的大小`, `${en} size`)
}

/**
 * Checks an `updateTo` and returns only the keys Squirrel reads. Throws on anything Squirrel would
 * quietly ignore (a malformed `sha256`, `size` or `delta`): better to fail the release than ship a
 * feed that silently loses its delta.
 */
function checkUpdate(u: unknown): FeedUpdate {
  if (!isObject(u)) throw bad("的更新项", "update")
  const { version, name, notes, pub_date, delta } = u
  if (typeof version !== "string" || !VERSION.test(version)) throw bad("的版本号", "version")
  if (typeof name !== "string" || !name) throw bad("的名称", "name")
  if (notes !== undefined && typeof notes !== "string") throw bad("的更新说明", "notes")
  if (typeof pub_date !== "string" || Number.isNaN(Date.parse(pub_date))) throw bad("的发布时间", "pub_date")
  checkFile("完整包", "archive", u)
  const out: FeedUpdate = { version, name, ...(notes !== undefined ? { notes } : {}), pub_date, url: u.url as string, sha256: u.sha256 as string, size: u.size as number }
  if (delta === undefined) return out
  if (!isObject(delta)) throw bad("的增量包", "delta")
  const from = delta.from_version
  if (typeof from !== "string" || !VERSION.test(from) || !older(from, version)) throw bad("增量包的起始版本", "delta’s from_version")
  checkFile("增量包", "delta", delta)
  return { ...out, delta: { from_version: from, url: delta.url as string, sha256: delta.sha256 as string, size: delta.size as number } }
}

/** The feed announcing `update`. Throws if any field is one Squirrel would reject or ignore. */
export function buildFeed(update: FeedUpdate): Feed {
  const updateTo = checkUpdate(update)
  return { currentRelease: updateTo.version, releases: [{ version: updateTo.version, updateTo }] }
}

/** The update a feed announces: the `updateTo` of the release `currentRelease` names, as Squirrel picks it. */
export function parseFeed(json: unknown): FeedUpdate {
  if (!isObject(json) || typeof json.currentRelease !== "string") throw bad("的 currentRelease", "currentRelease")
  const current = json.currentRelease
  const release = Array.isArray(json.releases) ? json.releases.find((r) => isObject(r) && r.version === current) : undefined
  if (!isObject(release)) throw new Error(ta(`更新源里没有 ${current} 这一版`, `The update feed has no release ${current}`))
  const update = checkUpdate(release.updateTo)
  if (update.version !== current) throw bad(`里 ${current} 的版本号`, `version of ${current}`)
  return update
}

/**
 * A delta saves the download only when it is a fraction of the zip; past half, offering it costs a
 * second request (and a second copy of the release on the server) for little.
 */
export const worthDelta = (deltaSize: number, zipSize: number) => deltaSize > 0 && deltaSize <= zipSize / 2

/**
 * Whether `codesign -dv` (its stderr) describes code signed by a team: Squirrel.Mac only updates an
 * app signed that way, so ad hoc and unsigned builds keep Turnery's own installer.
 */
export function teamSigned(codesignOutput: string) {
  const team = /^TeamIdentifier=(.+)$/m.exec(codesignOutput)?.[1]?.trim()
  return Boolean(team) && team !== "not set" && !/^Signature=adhoc$/m.test(codesignOutput)
}
