// Release files from the .app bundles electron-builder left in release/ (run after
// `electron-builder --mac dir`), into release/upload/:
//   Turnery-<version>-<arch>.dmg                   to download and drag into Applications
//   Turnery-<version>-mac-<arch>.zip               what installed copies download to update themselves
//   turnery-update.json                            the update manifest for ad hoc builds, signed (only with a key, see below)
//   turnery-feed-darwin-<arch>.json                the feed Electron's updater reads in team-signed builds (feed.ts);
//                                                  only for team-signed bundles: such a copy rejects any other, so a
//                                                  feed for an ad hoc zip would only make it download and refuse it
//   Turnery-<version>-from-<prev>-mac-<arch>.delta a delta from the previous release (only with --delta-from)
//
// Each bundle is signed and notarized by default, when the signing credentials are set (the certificate's
// name and team, and an App Store Connect API key or an Apple ID for notarytool: src/update/signing.ts).
// scripts/macos-sign.mjs signs every Mach-O in the App under the hardened runtime, then the dmg is signed,
// notarized (Apple's ticket covers the App inside), stapled and judged by Gatekeeper together with the App.
// The App itself isn't stapled, so the copy in the dmg, in the zip and on users' Macs is the same, byte for
// byte. Without the credentials the release stops before it clears release/upload/, and says which ones
// are missing. --allow-adhoc makes an unsigned, unnotarized test build instead (warned about, no feed);
// --keep-signature trusts a team signature and notarization made earlier.
//
// The update key: env TURNERY_UPDATE_KEY (the PEM itself, as in CI) or --key <file>. Without one
// the manifest isn't written. The manifest is checked against the public key built into the
// app before it's written, so a wrong key fails here and not on every installed copy.
//
// desktop/update-policy.json: a `minimum` above 0.0.0 makes every copy older than it update before it is
// used again (desktop/README.md, "Forced updates"). It must not be above this version. With the update
// key it goes, signed (manifest.ts `minimumFor`), into turnery-update.json and every feed; without a key
// it is left out, with a warning.
//
// --notes <file>: this version's release notes (scripts/release-notes.mjs notes, as in CI), put in the
// manifest's and the feeds' `notes`. The signatures don't cover them (manifest.ts `statement`), so they
// change nothing an installed copy checks.
//
// --keep-signature: the bundles already carry a team signature (made after electron-builder): keep it,
// do not re-sign or notarize, and stop if one has no team signature. Needs the update key: the zips
// change, so turnery-update.json (which ad hoc copies update from) has to be signed again for them.
//
// --delta-from <dir>: the previous release's bundles, laid out like release/ (mac-arm64/Turnery.app,
// mac/Turnery.app). For each architecture found there, a Sparkle delta from that bundle to this one goes
// into the feed (scripts/binary-delta.mjs), unless it comes out larger than half the zip. Both bundles
// must be the ones that ship, so this goes with a team signature (signed here, or --keep-signature). A new bundle the previous one's
// designated requirement rejects stops the release (installed copies would refuse the zip too); a delta
// that can't be made or doesn't check out is only left out (the feed offers the zip alone), with the reason.
//
//   node scripts/release.mjs [--key ~/.arbor-release/update-key.pem] [--base-url <url>] [--notes notes.md]
//                            [--keep-signature] [--delta-from <dir>] [--allow-adhoc]
import { execFileSync, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync, mkdirSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { buildFeed, feedName, older, teamSigned, worthDelta } from "../src/update/feed.ts"
import { assetFor, compareVersions, minimumFor, parseManifest, parsePolicy, requiredMinimum, signAsset } from "../src/update/manifest.ts"
import { UPDATE_PUBLIC_KEY } from "../src/update/public-key.ts"
import { planSigning } from "../src/update/signing.ts"
import { checkPair, createDelta } from "./binary-delta.mjs"
import { notarizeDmg, signApp } from "./macos-sign.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"))
const version = pkg.version
const arg = (name) => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : undefined
}
const keyFile = arg("--key")
const key = process.env.TURNERY_UPDATE_KEY || (keyFile ? readFileSync(keyFile.replace(/^~(?=\/)/, os.homedir()), "utf8") : null)
const baseUrl = arg("--base-url") ?? `https://github.com/linjiejim/turnery/releases/download/turnery-v${version}`
const notesFile = arg("--notes")
const notes = notesFile ? readFileSync(notesFile, "utf8").trim() : ""
const keepSignature = process.argv.includes("--keep-signature")
const allowAdhoc = process.argv.includes("--allow-adhoc")
const deltaFrom = arg("--delta-from")
if (keepSignature && !key) throw new Error("--keep-signature 要带更新密钥（--key 或 TURNERY_UPDATE_KEY）：zip 换了，turnery-update.json 也得重新签，不然 ad hoc 的老版本更新时对不上")
if (keepSignature && allowAdhoc) console.warn("--keep-signature 优先于 --allow-adhoc：保留已有团队签名，不重签也不公证")
const pubDate = new Date().toISOString()

// The forced update, checked before anything is built: a minimum above this version stops the release.
const policy = parsePolicy(JSON.parse(readFileSync(path.join(root, "update-policy.json"), "utf8")))
const minimum = minimumFor(policy, version, key)
// Checked against the built-in key now, so a wrong key fails here and not on every installed copy.
if (minimum && requiredMinimum({ minimum }, UPDATE_PUBLIC_KEY, "0.0.0")?.minimum !== minimum.version) throw new Error("update-policy.json 的 minimum 签名没通过内置公钥的验证：更新密钥不对")
if (compareVersions(policy.minimum, "0.0.0") > 0) {
  if (minimum) console.log(`update-policy.json: copies before ${minimum.version} must update (signed, in turnery-update.json and the feeds)`)
  else console.warn(`update-policy.json asks copies before ${policy.minimum} to update, but there is no update key: minimum left out`)
}

// Decide before clearing release/upload/: a refusal must leave the previous run's files alone.
const plan = planSigning({ env: process.env, keepSignature, allowAdhoc })
if (plan.mode === "refuse") throw new Error(plan.error)
if (deltaFrom && plan.mode !== "keep" && plan.mode !== "team") throw new Error("--delta-from 只给团队签名的包用（签名凭据齐备，或 --keep-signature）：增量包必须从发布出去的签名包生成")
if (plan.mode === "adhoc") {
  console.warn(plan.warning)
  if (process.env.GITHUB_ACTIONS) for (const line of plan.warning.split("\n")) console.warn(`::warning::${line}`)
}

const out = path.join(root, "release/upload")
rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: ["ignore", "inherit", "inherit"], ...opts })
const plist = (app, field) => execFileSync("/usr/bin/plutil", ["-extract", field, "raw", "-o", "-", path.join(app, "Contents/Info.plist")]).toString().trim()
// codesign -dv writes to stderr (and exits non-zero for unsigned code, which teamSigned reads as unsigned).
const codesignInfo = (app) => spawnSync("/usr/bin/codesign", ["-dv", app], { encoding: "utf8" }).stderr ?? ""
const sha256 = (file) => createHash("sha256").update(readFileSync(file)).digest("hex")

// electron-builder's folders: mac-arm64/ for Apple silicon, mac/ for Intel.
const builds = [
  { arch: "arm64", dir: "mac-arm64" },
  { arch: "x64", dir: "mac" },
].filter((b) => existsSync(path.join(root, "release", b.dir, "Turnery.app")))
if (!builds.length) throw new Error("release/ 里没有 Turnery.app：先运行 electron-builder --mac dir")

const platforms = {}
for (const { arch, dir } of builds) {
  const app = path.join(root, "release", dir, "Turnery.app")
  let identity
  const plistVersion = plist(app, "CFBundleShortVersionString")
  if (plistVersion !== version) throw new Error(`${dir}/Turnery.app 是 ${plistVersion}，package.json 是 ${version}：重新打包`)

  if (plan.mode === "keep") {
    if (!teamSigned(codesignInfo(app))) throw new Error(`${dir}/Turnery.app 没有团队签名，不能 --keep-signature`)
    sh("/usr/bin/codesign", ["--verify", "--deep", "--strict", app])
  } else if (plan.mode === "team") {
    identity = await signApp(app, plan)
  } else {
    sh("/usr/bin/codesign", ["--force", "--deep", "--sign", "-", app])
    sh("/usr/bin/codesign", ["--verify", "--deep", "--strict", app])
  }

  const zip = path.join(out, `Turnery-${version}-mac-${arch}.zip`)
  sh("/usr/bin/ditto", ["-c", "-k", "--keepParent", app, zip])

  const stage = mkdtempSync(path.join(os.tmpdir(), "turnery-dmg-"))
  const dmg = path.join(out, `Turnery-${version}-${arch}.dmg`)
  sh("/usr/bin/ditto", [app, path.join(stage, "Turnery.app")])
  symlinkSync("/Applications", path.join(stage, "Applications"))
  sh("/usr/bin/hdiutil", ["create", "-volname", `Turnery ${version}`, "-srcfolder", stage, "-ov", "-format", "UDZO", dmg])
  rmSync(stage, { recursive: true, force: true })
  if (plan.mode === "team") notarizeDmg(dmg, app, plan, identity)

  const platform = `darwin-${arch}`
  const asset = { sha256: sha256(zip), size: statSync(zip).size }
  const url = `${baseUrl}/${path.basename(zip)}`
  if (key) platforms[platform] = { url, ...asset, signature: signAsset(version, platform, asset, key) }

  // A feed only for a bundle Electron's updater would accept: team-signed, freshly or kept (see the
  // header). The ad hoc test build gets none.
  if (plan.mode !== "keep" && plan.mode !== "team") continue

  let delta
  const previous = deltaFrom && path.join(deltaFrom, dir, "Turnery.app")
  const from = previous && existsSync(previous) ? plist(previous, "CFBundleVersion") : null
  if (from && !older(from, version)) console.log(`${dir}: the bundle in --delta-from is ${from}, not older than ${version}: no delta`)
  else if (from) {
    // Installed copies of the previous release must accept this one at all (zip or delta): if not, stop.
    await checkPair(previous, app)
    const file = path.join(out, `Turnery-${version}-from-${from}-mac-${arch}.delta`)
    try {
      const size = await createDelta(previous, app, file)
      if (worthDelta(size, asset.size)) delta = { from_version: from, url: `${baseUrl}/${path.basename(file)}`, sha256: sha256(file), size }
      else {
        console.log(`${path.basename(file)}: ${size} bytes, more than half the zip (${asset.size}): not offered`)
        rmSync(file)
      }
    } catch (e) {
      console.warn(`${path.basename(file)}: not offered, ${e instanceof Error ? e.message : e}`)
      rmSync(file, { force: true })
    }
  }
  const feed = buildFeed({ version, name: `Turnery ${version}`, ...(notes ? { notes } : {}), pub_date: pubDate, url, ...asset, ...(delta ? { delta } : {}) }, minimum)
  writeFileSync(path.join(out, feedName(platform)), `${JSON.stringify(feed, null, 2)}\n`)
  console.log(`${feedName(platform)}: ${version}${delta ? `, delta from ${delta.from_version} (${delta.size} bytes)` : ", full zip only"}`)
}

if (key) {
  const manifest = parseManifest({ version, pub_date: pubDate, ...(notes ? { notes } : {}), platforms })
  for (const platform of Object.keys(platforms)) assetFor(manifest, platform, UPDATE_PUBLIC_KEY)
  writeFileSync(path.join(out, "turnery-update.json"), `${JSON.stringify({ ...manifest, ...(minimum ? { minimum } : {}) }, null, 2)}\n`)
  console.log(`turnery-update.json: ${version} for ${Object.keys(platforms).join(", ")}${notes ? ", with notes" : ""}${minimum ? `, minimum ${minimum.version}` : ""}, signed and checked against the built-in key`)
} else {
  console.log("no update key: no turnery-update.json")
}
sh("/bin/ls", ["-la", out])
