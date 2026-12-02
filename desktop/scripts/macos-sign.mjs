// Developer ID signing, notarization and stapling for Turnery.app and its dmg, under the hardened
// runtime (resources/entitlements.mac.plist). scripts/release.mjs calls the signAndNotarize* functions;
// the file also runs on its own:
//
//   DEVELOPER_ID_APPLICATION=... APPLE_ID=... APPLE_APP_SPECIFIC_PASSWORD=... APPLE_TEAM_ID=... \
//     node scripts/macos-sign.mjs release/mac-arm64/Turnery.app
//
// Every command is execFileSync/spawnSync with an argument array: nothing is spliced into a shell, so a
// password with quotes or spaces is just a password. notarytool gets a .app only inside a temporary zip,
// and the release's own zip is made after staple, so the copy inside it carries the ticket.
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { signatureKind } from "../src/update/feed.ts"
import { planSigning, wrongTeam } from "../src/update/signing.ts"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const ENTITLEMENTS = path.join(root, "resources/entitlements.mac.plist")

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "inherit", "inherit"] })
const captured = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8" })

/** Sign the app with the team identity and hardened runtime, then check the result. */
export function signApp(app, identity) {
  run("/usr/bin/codesign", ["--force", "--deep", "--options", "runtime", "--timestamp", "--entitlements", ENTITLEMENTS, "--sign", identity, app])
  run("/usr/bin/codesign", ["--verify", "--deep", "--strict", app])
}

/** Sign the disk image itself, so `spctl` accepts it when opened from a browser. */
export function signDmg(dmg, identity) {
  run("/usr/bin/codesign", ["--force", "--timestamp", "--sign", identity, dmg])
  run("/usr/bin/codesign", ["--verify", dmg])
}

const notaryArgs = (credentials) => ["--apple-id", credentials.appleId, "--password", credentials.password, "--team-id", credentials.teamId]

/**
 * Submit `file` and wait. The exit code alone doesn't say whether Apple accepted the upload: only the
 * JSON's `status` does, and on anything else the log says why (Apple's answer is the useful part).
 */
export function notarize(file, credentials) {
  const submit = captured("/usr/bin/xcrun", ["notarytool", "submit", file, ...notaryArgs(credentials), "--wait", "--output-format", "json"])
  if (submit.error) throw submit.error
  const text = submit.stdout ?? ""
  const start = text.indexOf("{")
  let result
  try {
    if (start < 0) throw new Error("no JSON")
    result = JSON.parse(text.slice(start))
  } catch {
    throw new Error(`notarytool submit ${file} 的结果无法解析（exit ${submit.status}）：\n${text}${submit.stderr ?? ""}`)
  }
  if (result.status === "Accepted") return result
  const log = captured("/usr/bin/xcrun", ["notarytool", "log", result.id ?? "", ...notaryArgs(credentials)])
  const details = `${log.stdout ?? ""}${log.stderr ?? ""}`.trim()
  throw new Error(`Apple 没有接受 ${file}（${result.status ?? "unknown"}${result.id ? `, id ${result.id}` : ""}）：\n${details || result.message || "logs unavailable"}`)
}

/** Attach the notarization ticket so Gatekeeper accepts the file offline. */
export function staple(file) {
  run("/usr/bin/xcrun", ["stapler", "staple", file])
}

const accepted = (file, args) => {
  const gate = captured("/usr/sbin/spctl", args)
  if (gate.error) throw gate.error
  const text = `${gate.stdout ?? ""}${gate.stderr ?? ""}`
  if (gate.status !== 0 || !/accepted/.test(text)) throw new Error(`Gatekeeper 不接受 ${file}：\n${text}`)
}

/** The app's ticket, its signature by this team (`teamId`) with the hardened runtime, and Gatekeeper's verdict. */
export function verifyApp(app, teamId) {
  run("/usr/bin/xcrun", ["stapler", "validate", app])
  const info = captured("/usr/bin/codesign", ["-dv", "--verbose=4", app]).stderr ?? ""
  if (signatureKind(info) !== "team") throw new Error(`${app} 没有团队签名：\n${info}`)
  const wrong = wrongTeam(info, teamId)
  if (wrong) throw new Error(`${app}：${wrong}`)
  if (!/\(runtime\)/.test(info)) throw new Error(`${app} 没有开启 hardened runtime：\n${info}`)
  accepted(app, ["-a", "-vv", "-t", "exec", app])
}

/** The dmg's ticket and the signature Gatekeeper checks when it is opened. */
export function verifyDmg(dmg) {
  run("/usr/bin/xcrun", ["stapler", "validate", dmg])
  accepted(dmg, ["-a", "-t", "open", "--context", "context:primary-signature", "-vv", dmg])
}

/**
 * Sign the app, notarize it through a temporary zip (notarytool takes no bare .app), staple the app,
 * then verify it. The zip lives in a temp directory and goes away here: the release's zip is made from
 * the stapled app, so it carries the ticket too.
 */
export function signAndNotarizeApp(app, credentials) {
  signApp(app, credentials.identity)
  const scratch = mkdtempSync(path.join(os.tmpdir(), "turnery-notary-"))
  try {
    const zip = path.join(scratch, `${path.basename(app)}.zip`)
    run("/usr/bin/ditto", ["-c", "-k", "--keepParent", app, zip])
    notarize(zip, credentials)
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
  staple(app)
  verifyApp(app, credentials.teamId)
}

/** Sign the dmg, notarize it, staple it and verify it. */
export function signAndNotarizeDmg(dmg, credentials) {
  signDmg(dmg, credentials.identity)
  notarize(dmg, credentials)
  staple(dmg)
  verifyDmg(dmg)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2]
  if (!target || !/\.(app|dmg)$/.test(target)) {
    console.error("usage: node scripts/macos-sign.mjs <Turnery.app|Turnery.dmg>   (DEVELOPER_ID_APPLICATION, APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID from the environment)")
    process.exit(2)
  }
  const plan = planSigning({ env: process.env })
  if (plan.mode !== "team") {
    console.error(plan.mode === "refuse" ? plan.error : "macos-sign.mjs 需要四个签名凭据")
    process.exit(2)
  }
  const file = path.resolve(target)
  if (file.endsWith(".app")) signAndNotarizeApp(file, plan)
  else signAndNotarizeDmg(file, plan)
  console.log(`${target}: 已签名、公证并 staple`)
}
