// Delta updates for Electron's updater (Squirrel.Mac): a Sparkle BinaryDelta patch from the Turnery.app
// of the previous release to this one (docs/specs/2026-11-30-squirrel-delta-updates.md). Squirrel applies
// it to the running copy and installs the result only if its code signature checks out, falling back
// to the full zip otherwise.
//
// The tool is Sparkle's own BinaryDelta, from Sparkle's release on GitHub, pinned by version and SHA-256
// (the digest GitHub publishes for the asset) and cached in ~/Library/Caches/turnery-release/. Squirrel
// vendors Sparkle's apply side from August 2026 (between 2.9.5 and 2.9.6), which reads formats 3 and 4.
//
// Both bundles must be the exact ones that ship: signed, and stapled where that applies, before the zip
// is made. Every patch is applied once here, in a scratch folder, and has to give back the new bundle
// file for file (contents, symlinks, permissions) and pass `codesign --verify --deep --strict`.
//
//   node scripts/binary-delta.mjs create --from <old Turnery.app> --to <new Turnery.app> --out <file.delta>
import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"
import { signatureKind } from "../src/update/feed.ts"
import { treeDiff, treeMap } from "../src/update/tree.ts"

const run = promisify(execFile)

export const SPARKLE = {
  version: "2.9.5",
  url: "https://github.com/sparkle-project/Sparkle/releases/download/2.9.5/Sparkle-2.9.5.tar.xz",
  sha256: "015336b601493e05c237964954bff6191370003d94edefe663724c88840d73cc",
}
/** Squirrel.Mac reads formats 3 and 4; 4 is the current one. */
export const DELTA_FORMAT = 4

const cacheDir = () => path.join(os.homedir(), "Library/Caches/turnery-release", `sparkle-${SPARKLE.version}`)

/** Path of the pinned BinaryDelta, downloading and checking Sparkle's release the first time. */
export async function binaryDelta() {
  const dir = cacheDir()
  const tool = path.join(dir, "bin/BinaryDelta")
  if (existsSync(tool)) return tool
  mkdirSync(dir, { recursive: true })
  const archive = path.join(dir, path.basename(SPARKLE.url))
  if (!existsSync(archive)) {
    // curl, not fetch: it honours https_proxy, and GitHub downloads need it on some networks.
    await run("curl", ["-fsSL", "--retry", "5", "--retry-all-errors", "-o", archive, SPARKLE.url], { maxBuffer: 1 << 20 })
  }
  const digest = createHash("sha256").update(readFileSync(archive)).digest("hex")
  if (digest !== SPARKLE.sha256) {
    rmSync(archive, { force: true })
    throw new Error(`Sparkle ${SPARKLE.version}: SHA-256 is ${digest}, expected ${SPARKLE.sha256}`)
  }
  await run("/usr/bin/tar", ["-xJf", archive, "-C", dir, "bin/BinaryDelta"])
  return tool
}

/**
 * Both bundles intact and team-signed, and `toApp` satisfying `fromApp`'s designated requirement: what
 * Squirrel in an installed copy of `fromApp` checks before installing. Fails the release here rather
 * than on every signed copy (a different team or bundle id, a bundle re-signed by hand).
 */
export async function checkPair(fromApp, toApp) {
  for (const app of [fromApp, toApp]) {
    await run("/usr/bin/codesign", ["--verify", "--deep", "--strict", app])
    const { stderr } = await run("/usr/bin/codesign", ["-dv", app])
    if (signatureKind(stderr) !== "team") throw new Error(`${app} has no team signature`)
  }
  const { stdout } = await run("/usr/bin/codesign", ["-d", "-r-", fromApp])
  const requirement = /designated => (.+)/.exec(stdout)?.[1]
  if (!requirement) throw new Error(`no designated requirement in ${fromApp}`)
  await run("/usr/bin/codesign", ["--verify", "-R", `=${requirement}`, toApp]).catch((e) => {
    throw new Error(`${toApp} doesn't satisfy the requirement installed copies of ${fromApp} check (${requirement}): ${e.stderr || e.message}`)
  })
}

/**
 * Make the patch from `fromApp` to `toApp` at `out`, then prove it: apply it to `fromApp` in a scratch
 * folder and require the new bundle back, signature intact. Returns the patch's size in bytes.
 */
export async function createDelta(fromApp, toApp, out) {
  await checkPair(fromApp, toApp)
  const tool = await binaryDelta()
  rmSync(out, { force: true })
  await run(tool, ["create", `--version=${DELTA_FORMAT}`, fromApp, toApp, out], { maxBuffer: 1 << 26 })
  const scratch = mkdtempSync(path.join(os.tmpdir(), "turnery-delta-"))
  try {
    const patched = path.join(scratch, path.basename(toApp))
    await run(tool, ["apply", fromApp, patched, out], { maxBuffer: 1 << 26 })
    const diff = treeDiff(treeMap(toApp), treeMap(patched))
    if (diff.length) throw new Error(`the patched bundle differs from ${toApp}:\n${diff.join("\n")}`)
    await run("/usr/bin/codesign", ["--verify", "--deep", "--strict", patched])
  } catch (e) {
    rmSync(out, { force: true })
    throw e
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
  return statSync(out).size
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => {
    const i = process.argv.indexOf(name)
    return i > 0 ? process.argv[i + 1] : undefined
  }
  const [cmd] = process.argv.slice(2)
  const from = arg("--from")
  const to = arg("--to")
  const out = arg("--out")
  if (cmd !== "create" || !from || !to || !out) {
    console.error("usage: node scripts/binary-delta.mjs create --from <old Turnery.app> --to <new Turnery.app> --out <file.delta>")
    process.exit(2)
  }
  const size = await createDelta(path.resolve(from), path.resolve(to), path.resolve(out))
  console.log(`${out}: ${size} bytes, applies back to ${to} file for file`)
}
