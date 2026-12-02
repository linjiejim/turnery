// Developer ID signing and notarization for Turnery.app and its dmg, made the way the signed releases since
// 0.15.0 were (scripts/release.mjs calls these when the signing credentials are set, src/update/signing.ts):
//
// - Every Mach-O is signed on its own under the hardened runtime (@electron/osx-sign), data files left
//   alone: signing a .pak or .nib writes its signature into extended attributes, and Sparkle's BinaryDelta
//   then refuses to diff the bundle. The frameworks' CodeResources seal those files anyway.
// - The GPU, renderer and plugin helpers get osx-sign's own entitlements; everything else only JIT
//   (resources/entitlements.mac.plist).
// - The identity is picked by the certificate's team (its OU), not by its name: a Mac can hold Developer ID
//   certificates of several teams, and installed copies take only an update signed by their own team.
// - Each architecture is notarized once, as its dmg: Apple's ticket covers the App inside it too. Only the
//   dmg is stapled. The App isn't (stapling adds a file to the bundle), so the App in the dmg, in the update
//   zip and on users' Macs is byte for byte the one the next release's delta starts from.
//
// Every command is execFile with an argument array: nothing is spliced into a shell.
//
//   DEVELOPER_ID_APPLICATION=... APPLE_TEAM_ID=... APPLE_API_KEY_PATH=... APPLE_API_KEY_ID=... APPLE_API_ISSUER=... \
//     node scripts/macos-sign.mjs release/mac-arm64/Turnery.app     (signs the App only)
import { execFileSync, spawnSync } from "node:child_process"
import { X509Certificate } from "node:crypto"
import { closeSync, openSync, readSync, statSync } from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { planSigning, wrongTeam } from "../src/update/signing.ts"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const ENTITLEMENTS = path.join(root, "resources/entitlements.mac.plist")
const require = createRequire(import.meta.url)

const run = (cmd, args) => execFileSync(cmd, args, { stdio: ["ignore", "inherit", "inherit"] })
const captured = (cmd, args) => spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 26 })
const log = (m) => console.log(`[sign] ${m}`)

// A plain file that doesn't start with a Mach-O magic number: osx-sign leaves it alone. Folders (.app,
// .framework) are signed as usual.
const MACHO = new Set(["feedface", "cefaedfe", "feedfacf", "cffaedfe", "cafebabe", "bebafeca"])
export function notMachO(file) {
  try {
    if (!statSync(file).isFile()) return false
    const fd = openSync(file, "r")
    const head = Buffer.alloc(4)
    readSync(fd, head, 0, 4, 0)
    closeSync(fd)
    return !MACHO.has(head.toString("hex"))
  } catch {
    return false
  }
}

/** The keychain's signing identity (with its private key) named `name` and issued to `teamId`: its SHA-1. */
export function findIdentity(name, teamId) {
  const list = captured("/usr/bin/security", ["find-identity", "-v", "-p", "codesigning"]).stdout ?? ""
  const valid = [...list.matchAll(/^\s*\d+\)\s+([0-9A-F]{40})\s+"(.+)"$/gm)].map(([, hash, n]) => ({ hash, name: n }))
  const pems = (captured("/usr/bin/security", ["find-certificate", "-a", "-p"]).stdout ?? "").match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/g) ?? []
  const teamOf = new Map()
  for (const pem of pems) {
    try {
      const c = new X509Certificate(pem)
      teamOf.set(c.fingerprint.replaceAll(":", ""), /(?:^|\n)OU=(\w+)/.exec(c.subject)?.[1])
    } catch {
      // Not a certificate Node can read: not ours.
    }
  }
  const mine = valid.filter((i) => i.name === name && teamOf.get(i.hash) === teamId)
  if (!mine.length) throw new Error(`钥匙串里没有团队 ${teamId}、名为「${name}」且带私钥的签名身份`)
  return mine[0].hash
}

/** Sign the App, every Mach-O on its own, and check it carries this team's signature with the hardened runtime. */
export async function signApp(app, plan) {
  const identity = findIdentity(plan.identity, plan.teamId)
  run("/usr/bin/xattr", ["-cr", app])
  const { signAsync } = require("@electron/osx-sign")
  await signAsync({
    app,
    ignore: notMachO,
    identity,
    identityValidation: false,
    platform: "darwin",
    type: "distribution",
    preAutoEntitlements: false,
    preEmbedProvisioningProfile: false,
    optionsForFile: (file) => (/\((GPU|Renderer|Plugin)\)\.app/.test(file) ? null : { entitlements: ENTITLEMENTS, hardenedRuntime: true }),
  })
  run("/usr/bin/codesign", ["--verify", "--deep", "--strict", app])
  const info = captured("/usr/bin/codesign", ["-dv", "--verbose=4", app]).stderr ?? ""
  const wrong = wrongTeam(info, plan.teamId)
  if (wrong) throw new Error(`${app}：${wrong}`)
  if (!/flags=0x10000\(runtime\)/.test(info)) throw new Error(`${app} 没有开启 hardened runtime：\n${info}`)
  log(`${path.basename(path.dirname(app))}/Turnery.app：已签名（团队 ${plan.teamId}，hardened runtime）`)
  return identity
}

// An API key belongs to one team; an Apple ID needs the team spelled out.
const notaryArgs = ({ notary, teamId }) =>
  notary.kind === "api-key"
    ? ["--key", notary.keyPath, "--key-id", notary.keyId, "--issuer", notary.issuer]
    : ["--apple-id", notary.appleId, "--password", notary.password, "--team-id", teamId]

/**
 * Submit `file` and wait. The exit code alone doesn't say whether Apple accepted it: only the JSON's
 * `status` does, and on anything else Apple's log says why.
 */
export function notarize(file, plan) {
  const args = notaryArgs(plan)
  const submit = captured("/usr/bin/xcrun", ["notarytool", "submit", file, ...args, "--wait", "--timeout", "2h", "--output-format", "json"])
  if (submit.error) throw submit.error
  const text = submit.stdout ?? ""
  let result
  try {
    result = JSON.parse(text.slice(text.indexOf("{")))
  } catch {
    throw new Error(`notarytool submit ${path.basename(file)} 的结果无法解析（exit ${submit.status}）：\n${text}${submit.stderr ?? ""}`)
  }
  if (result.status === "Accepted") return result.id
  const logs = captured("/usr/bin/xcrun", ["notarytool", "log", result.id ?? "", ...args])
  throw new Error(`Apple 没有接受 ${path.basename(file)}（${result.status ?? "unknown"}${result.id ? `，id ${result.id}` : ""}）：\n${`${logs.stdout ?? ""}${logs.stderr ?? ""}`.trim() || result.message || ""}`)
}

const assess = (file, type) => {
  const gate = captured("/usr/sbin/spctl", ["-a", "-vv", "-t", type, ...(type === "open" ? ["--context", "context:primary-signature"] : []), file])
  const text = `${gate.stdout ?? ""}${gate.stderr ?? ""}`
  if (gate.status !== 0 || !/accepted/.test(text) || !/Notarized Developer ID/.test(text)) throw new Error(`Gatekeeper 不接受 ${file}：\n${text}`)
}

/**
 * Sign the dmg, notarize it (which covers the App inside), staple the dmg only, then have Gatekeeper judge
 * the dmg (opened) and the App (run).
 */
export function notarizeDmg(dmg, app, plan, identity) {
  run("/usr/bin/codesign", ["--sign", identity, "--timestamp", dmg])
  const id = notarize(dmg, plan)
  log(`${path.basename(dmg)}：公证通过（${id}）`)
  run("/usr/bin/xcrun", ["stapler", "staple", dmg])
  run("/usr/bin/xcrun", ["stapler", "validate", dmg])
  assess(dmg, "open")
  assess(app, "execute")
  log(`${path.basename(dmg)}：已 staple，Gatekeeper 认 dmg 和 App`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const target = process.argv[2]
  if (!target || !target.endsWith(".app")) {
    console.error("usage: node scripts/macos-sign.mjs <Turnery.app>   (signs only; the credentials come from the environment, src/update/signing.ts)")
    process.exit(2)
  }
  const plan = planSigning({ env: process.env })
  if (plan.mode !== "team") {
    console.error(plan.mode === "refuse" ? plan.error : "macos-sign.mjs 需要签名凭据")
    process.exit(2)
  }
  await signApp(path.resolve(target), plan)
}
