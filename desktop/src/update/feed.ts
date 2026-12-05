// The update feed Electron's own updater (Squirrel.Mac) reads, for Turnery builds with a team signature.
// One static JSON file per platform in every release, in Squirrel's "json" server type:
// `currentRelease` names the version, and its `updateTo` says where the zip is, with its SHA-256 and size, and optionally a Sparkle BinaryDelta patch from the version
// before it. Squirrel applies the delta when it starts from the running version (CFBundleVersion, the
// same x.y.z as the version for Turnery) and downloads the zip otherwise, or if anything about the
// delta fails; either way it installs only a bundle whose code signature satisfies the running app's.
// Builds without a team signature keep the ed25519 manifest (manifest.ts) and their own installer.
// A release that forces older copies to update adds `minimum` at the top level (manifest.ts,
// `requiredMinimum`): Squirrel reads only `currentRelease` and `releases`, so it passes it by.
//
// Plain Node: npm test and scripts/release.mjs run this file too, so it imports nothing (but types).
import type { UpdateMinimum } from "./manifest.ts"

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

export type Feed = { currentRelease: string; releases: { version: string; updateTo: FeedUpdate }[]; minimum?: UpdateMinimum }

const RELEASES = "https://github.com/linjiejim/turnery/releases/latest/download"
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/
const SHA256 = /^[0-9a-f]{64}$/

/** The feed's file name in a release, e.g. `turnery-feed-darwin-arm64.json`. */
export const feedName = (platform: string) => `turnery-feed-${platform}.json`

/** Where this platform's feed is read from: the latest release, or TURNERY_FEED_URL (for testing). */
export const feedUrl = (platform: string, env: Record<string, string | undefined> = process.env) => env.TURNERY_FEED_URL || `${RELEASES}/${feedName(platform)}`

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

/** Whether version `a` comes before `b`. */
export const older = (a: string, b: string) => {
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

/**
 * The feed announcing `update`, with the release's signed `minimum` when it has one. Throws if any field
 * is one Squirrel would reject or ignore.
 */
export function buildFeed(update: FeedUpdate, minimum?: UpdateMinimum | null): Feed {
  const updateTo = checkUpdate(update)
  return { currentRelease: updateTo.version, releases: [{ version: updateTo.version, updateTo }], ...(minimum ? { minimum } : {}) }
}

/**
 * The version a feed announces, found the way Squirrel picks its update: the release `currentRelease`
 * names. Lenient on purpose: the app only needs the version to say what is on its way, and the rest is
 * Squirrel's to check. Reading it as strictly as `buildFeed` writes it could strand installed copies on
 * a feed Squirrel accepts (a delta in a shape this version doesn't know, say).
 */
export function feedVersion(json: unknown): string {
  if (!isObject(json) || typeof json.currentRelease !== "string" || !VERSION.test(json.currentRelease)) throw bad("的 currentRelease", "currentRelease")
  const current = json.currentRelease
  const listed = Array.isArray(json.releases) && json.releases.some((r) => isObject(r) && r.version === current && isObject(r.updateTo))
  if (!listed) throw new Error(ta(`更新源里没有 ${current} 这一版`, `The update feed has no release ${current}`))
  return current
}

/**
 * A delta saves the download only when it is a fraction of the zip; past half, offering it costs a
 * second request (and a second copy of the release on the server) for little.
 */
export const worthDelta = (deltaSize: number, zipSize: number) => deltaSize > 0 && deltaSize <= zipSize / 2

/**
 * What `codesign -dv` (its stderr) says about the signature: "team" for code signed by a team (Squirrel.Mac
 * can update it), "none" for ad hoc or unsigned code (Turnery's own installer), and null when the output
 * says neither, e.g. codesign couldn't run or read the bundle. A team-signed app must never be taken for
 * an unsigned one: it would skip the signature check on its updates.
 */
export function signatureKind(codesignOutput: string): "team" | "none" | null {
  const team = /^TeamIdentifier=(.+)$/m.exec(codesignOutput)?.[1]?.trim()
  if (/^Signature=adhoc$/m.test(codesignOutput) || /code object is not signed at all/.test(codesignOutput)) return "none"
  if (team && team !== "not set") return "team"
  return team === "not set" ? "none" : null
}

/** Whether `codesign -dv` describes code signed by a team. */
export const teamSigned = (codesignOutput: string) => signatureKind(codesignOutput) === "team"
