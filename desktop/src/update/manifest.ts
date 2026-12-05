// The update manifest (`turnery-update.json`, one per GitHub release) and its signatures.
// Each platform's archive is signed with Turnery's own ed25519 key: the signature covers the
// version, the platform and the archive's SHA-256 and size, so an installed copy only accepts
// an archive made for that version. The public half is built into the app (public-key.ts);
// the private half is the repository secret TURNERY_UPDATE_KEY and never leaves the release job.
//
// A release may also say that every copy older than some version must update before it is used
// again (a security hole, a bug that damages files): `minimum` at the top level of the manifest and
// of every feed (feed.ts), from desktop/update-policy.json, signed with the same key over a statement
// of its own (`minimumStatement`). The reason shown to people (`why`) is not signed, like the notes.
import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto"

/**
 * The language Turnery speaks (app/src/lib/agent-lang.ts), read when the text is made. Through
 * TURNERY_LANG, which the main process keeps current: this file also runs under plain Node (npm test,
 * scripts/release.mjs), so it imports nothing from app/.
 */
const ta = (zh: string, en: string) => (process.env.TURNERY_LANG === "en" ? en : zh)

export type UpdateAsset = {
  /** Where the archive (a zip of Turnery.app) is downloaded from. */
  url: string
  sha256: string
  size: number
  /** base64 ed25519 signature of `statement(version, platform, asset)`. */
  signature: string
}

export type UpdateManifest = {
  version: string
  pub_date?: string
  notes?: string
  /** Keyed by `darwin-arm64`, `darwin-x64`. */
  platforms: Record<string, UpdateAsset>
}

/** The platform key of this machine, e.g. `darwin-arm64`. */
export const platformKey = (platform: string = process.platform, arch: string = process.arch) => `${platform}-${arch}`

/** What a signature covers. Changing it means every installed copy rejects the new releases. */
export function statement(version: string, platform: string, asset: Pick<UpdateAsset, "sha256" | "size">) {
  return `turnery-update\n${version}\n${platform}\n${asset.sha256}\n${asset.size}\n`
}

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/

/** -1, 0 or 1. Plain `x.y.z` only: anything else throws (releases never use pre-release tags). */
export function compareVersions(a: string, b: string) {
  const pa = VERSION.exec(a)
  const pb = VERSION.exec(b)
  if (!pa || !pb) throw new Error(ta(`版本号不是 x.y.z：${pa ? b : a}`, `The version is not x.y.z: ${pa ? b : a}`))
  for (let i = 1; i <= 3; i++) {
    const d = Number(pa[i]) - Number(pb[i])
    if (d) return d < 0 ? -1 : 1
  }
  return 0
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)

/** Checks the shape; throws an Error saying what is wrong. Signatures are checked by `assetFor`. */
export function parseManifest(json: unknown): UpdateManifest {
  if (!isObject(json)) throw new Error(ta("更新清单不是 JSON 对象", "The update manifest is not a JSON object"))
  const { version, platforms, pub_date, notes } = json
  if (typeof version !== "string" || !VERSION.test(version)) throw new Error(ta("更新清单里的版本号不对", "The update manifest’s version is invalid"))
  if (!isObject(platforms)) throw new Error(ta("更新清单里没有 platforms", "The update manifest has no platforms"))
  const out: Record<string, UpdateAsset> = {}
  for (const [key, a] of Object.entries(platforms)) {
    if (!isObject(a)) throw new Error(ta(`更新清单里 ${key} 不对`, `The update manifest’s ${key} is invalid`))
    const { url, sha256, size, signature } = a
    if (typeof url !== "string" || !/^https?:\/\//.test(url)) throw new Error(ta(`更新清单里 ${key} 的地址不对`, `The update manifest’s ${key} has an invalid address`))
    if (typeof sha256 !== "string" || !/^[0-9a-f]{64}$/.test(sha256)) throw new Error(ta(`更新清单里 ${key} 的 sha256 不对`, `The update manifest’s ${key} has an invalid sha256`))
    if (typeof size !== "number" || !Number.isSafeInteger(size) || size <= 0) throw new Error(ta(`更新清单里 ${key} 的大小不对`, `The update manifest’s ${key} has an invalid size`))
    if (typeof signature !== "string" || !signature) throw new Error(ta(`更新清单里 ${key} 没有签名`, `The update manifest’s ${key} has no signature`))
    out[key] = { url, sha256, size, signature }
  }
  return {
    version,
    platforms: out,
    ...(typeof pub_date === "string" ? { pub_date } : {}),
    ...(typeof notes === "string" ? { notes } : {}),
  }
}

/** This platform's archive, once its signature checks out against `publicKeyPem`. */
export function assetFor(manifest: UpdateManifest, platform: string, publicKeyPem: string): UpdateAsset {
  const asset = manifest.platforms[platform]
  if (!asset) throw new Error(ta(`${manifest.version} 没有 ${platform} 的更新包`, `${manifest.version} has no update for ${platform}`))
  const ok = verify(null, Buffer.from(statement(manifest.version, platform, asset)), createPublicKey(publicKeyPem), Buffer.from(asset.signature, "base64"))
  if (!ok) throw new Error(ta(`${manifest.version} 的 ${platform} 更新包签名不对`, `The signature of the ${manifest.version} update for ${platform} is invalid`))
  return asset
}

/** For the release job: sign one platform's archive. */
export function signAsset(version: string, platform: string, asset: Pick<UpdateAsset, "sha256" | "size">, privateKeyPem: string) {
  return sign(null, Buffer.from(statement(version, platform, asset)), createPrivateKey(privateKeyPem)).toString("base64")
}

// ---- A minimum version (forced update) ----

/** Why every copy below the minimum has to update, shown to people in their language. */
export type UpdateWhy = { zh: string; en: string }

/** `minimum` in the manifest and the feeds: copies older than `version` must update before they are used. */
export type UpdateMinimum = {
  version: string
  /** base64 ed25519 signature of `minimumStatement(version)`. */
  signature: string
  why?: UpdateWhy
}

/** desktop/update-policy.json: `minimum` 0.0.0 asks nothing of anyone. */
export type UpdatePolicy = { minimum: string; why: UpdateWhy }

/**
 * What a minimum's signature covers. Its own first line, so neither an asset's signature nor this one
 * can be passed off as the other. Changing it means every installed copy ignores the minimum.
 */
export const minimumStatement = (version: string) => `turnery-minimum\n${version}\n`

/** For the release job: sign a minimum version. */
export const signMinimum = (version: string, privateKeyPem: string) => sign(null, Buffer.from(minimumStatement(version)), createPrivateKey(privateKeyPem)).toString("base64")

/** Checks desktop/update-policy.json; throws an Error saying what is wrong. A minimum above 0.0.0 needs `why` in both languages. */
export function parsePolicy(json: unknown): UpdatePolicy {
  if (!isObject(json)) throw new Error(ta("update-policy.json 不是 JSON 对象", "update-policy.json is not a JSON object"))
  const { minimum, why } = json
  if (typeof minimum !== "string" || !VERSION.test(minimum)) throw new Error(ta("update-policy.json 的 minimum 不是 x.y.z", "update-policy.json’s minimum is not x.y.z"))
  const zh = isObject(why) && typeof why.zh === "string" ? why.zh.trim() : ""
  const en = isObject(why) && typeof why.en === "string" ? why.en.trim() : ""
  if (compareVersions(minimum, "0.0.0") > 0 && (!zh || !en))
    throw new Error(ta(`update-policy.json 要求 ${minimum} 以下的版本必须更新，但 why 的中文和英文没写全：用户会看到这句`, `update-policy.json makes versions before ${minimum} update, but why lacks Chinese or English: people are shown it`))
  return { minimum, why: { zh, en } }
}

/**
 * For the release job: the signed `minimum` for a release of `version`, or null when the policy asks
 * nothing or there is no key to sign it with. Throws when the policy's minimum is above `version`
 * (copies would be told to update to a version this release doesn't have), key or not.
 */
export function minimumFor(policy: UpdatePolicy, version: string, privateKeyPem: string | null): UpdateMinimum | null {
  if (compareVersions(policy.minimum, "0.0.0") <= 0) return null
  if (compareVersions(policy.minimum, version) > 0)
    throw new Error(ta(`update-policy.json 的 minimum（${policy.minimum}）比这次发布的版本（${version}）还新：最多写到 ${version}`, `update-policy.json’s minimum (${policy.minimum}) is above this release (${version}): it can be ${version} at most`))
  if (!privateKeyPem) return null
  return { version: policy.minimum, signature: signMinimum(policy.minimum, privateKeyPem), why: policy.why }
}

/** What a copy has to do about a minimum: update to at least `minimum`, for `why`. */
export type Required = { minimum: string; why?: UpdateWhy }

const WHY_MAX = 1000

/**
 * The minimum a manifest or a feed (its parsed JSON) asks of a copy running `running`, once its
 * signature checks out against `publicKeyPem`; null when there is none, or it is not above `running`.
 * A minimum that is malformed or wrongly signed is ignored with a warning: it never spoils a feed that
 * is otherwise good, and never forces anything.
 */
export function requiredMinimum(json: unknown, publicKeyPem: string, running: string): Required | null {
  if (!isObject(json) || json.minimum === undefined) return null
  const m = json.minimum
  const ignore = (why: string) => {
    console.warn(`[turnery] update: minimum ignored, ${why}`)
    return null
  }
  if (!isObject(m) || typeof m.version !== "string" || !VERSION.test(m.version)) return ignore("its version is not x.y.z")
  if (typeof m.signature !== "string" || !m.signature) return ignore("it has no signature")
  let ok = false
  try {
    ok = verify(null, Buffer.from(minimumStatement(m.version)), createPublicKey(publicKeyPem), Buffer.from(m.signature, "base64"))
  } catch {
    ok = false
  }
  if (!ok) return ignore(`the signature of ${m.version} is invalid`)
  try {
    if (compareVersions(m.version, running) <= 0) return null
  } catch {
    return ignore(`the running version ${running} is not x.y.z`)
  }
  const text = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, WHY_MAX) : "")
  const zh = isObject(m.why) ? text(m.why.zh) : ""
  const en = isObject(m.why) ? text(m.why.en) : ""
  return { minimum: m.version, ...(zh || en ? { why: { zh: zh || en, en: en || zh } } : {}) }
}
