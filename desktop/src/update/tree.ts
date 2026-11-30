// Comparing two bundles file for file, for scripts/binary-delta.mjs: a delta is only shipped once
// applying it gives back the new Turnery.app exactly. Plain Node (npm test runs it), no electron.
import { createHash } from "node:crypto"
import { lstatSync, readdirSync, readFileSync, readlinkSync } from "node:fs"
import path from "node:path"

/**
 * Every entry under `root` as `relative path → what it is`: a symlink's target, a folder's mode, or a
 * regular file's mode and SHA-256. Two bundles with equal maps are the same as far as their code
 * signature is concerned.
 */
export function treeMap(root: string) {
  const out = new Map<string, string>()
  const walk = (dir: string) => {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name)
      const rel = path.relative(root, full)
      const st = lstatSync(full)
      const mode = (st.mode & 0o7777).toString(8)
      if (st.isSymbolicLink()) out.set(rel, `link ${readlinkSync(full)}`)
      else if (st.isDirectory()) {
        out.set(rel, `dir ${mode}`)
        walk(full)
      } else out.set(rel, `file ${mode} ${createHash("sha256").update(readFileSync(full)).digest("hex")}`)
    }
  }
  walk(root)
  return out
}

/** The first `limit` differences between two maps, as `path: before → after`; empty when they match. */
export function treeDiff(a: Map<string, string>, b: Map<string, string>, limit = 10) {
  const out: string[] = []
  for (const key of [...new Set([...a.keys(), ...b.keys()])].sort()) {
    if (a.get(key) === b.get(key)) continue
    out.push(`${key}: ${a.get(key) ?? "missing"} → ${b.get(key) ?? "missing"}`)
    if (out.length >= limit) break
  }
  return out
}
