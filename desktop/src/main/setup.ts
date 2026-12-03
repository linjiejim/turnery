// How to plug Turnery into a coding agent: one command per agent, built around
// the `turnery` executable on this machine. Agents that use MCP get the MCP
// server; agents that use skills and a shell get `turnery` on PATH (`turnery setup --link`).
import { accessSync, constants, lstatSync, mkdirSync, readlinkSync, realpathSync, statSync, symlinkSync, unlinkSync } from "node:fs"
import path from "node:path"
import type { AgentSetup } from "../../../app/src/desktop/core/protocol"

const quote = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`)

export function agentSetup(bin: string): AgentSetup {
  return {
    bin,
    claude: `claude mcp add --scope user turnery -- ${quote(bin)} mcp`,
    codex: `codex mcp add turnery -- ${quote(bin)} mcp`,
    json: JSON.stringify({ mcpServers: { turnery: { command: bin, args: ["mcp"] } } }, null, 2),
    cli: `${quote(bin)} setup --link`,
  }
}

const real = (p: string) => {
  try {
    return realpathSync(p)
  } catch {
    return null
  }
}
const writable = (dir: string) => {
  try {
    if (!statSync(dir).isDirectory()) return false
    accessSync(dir, constants.W_OK)
    return true
  } catch {
    return false
  }
}
const pathDirs = (pathEnv: string) => pathEnv.split(path.delimiter).filter(Boolean).map((d) => path.resolve(d))

/** The `turnery` on PATH that runs this `bin`, if there is one. */
export function onPath(bin: string, pathEnv: string): string | null {
  const target = real(bin)
  if (!target) return null
  for (const dir of pathDirs(pathEnv)) {
    const p = path.join(dir, "turnery")
    if (real(p) === target) return p
  }
  return null
}

export type LinkResult =
  /** made: a new link; same: it was already there; moved: an older link (to `old`) now points here. */
  | { status: "made" | "same" | "moved"; link: string; dir: string; onPath: boolean; target: string; old?: string }
  /** Something that isn't a link is in the way: left alone. */
  | { status: "taken"; link: string; dir: string }
  /** A broken link to itself (bin was this link): left alone. */
  | { status: "loop"; link: string; dir: string }

/**
 * Links `turnery` to the file `bin` really is in `dir`, or, without one, in /usr/local/bin when
 * this user can write there, else ~/.local/bin (made if missing). Replaces only an older link,
 * never a file. Run through the link itself, it finds the link already in place.
 */
export function linkOnPath(bin: string, opts: { dir?: string; home: string; pathEnv: string }): LinkResult {
  const target = real(bin) ?? path.resolve(bin)
  const dir = path.resolve(opts.dir ?? (writable("/usr/local/bin") ? "/usr/local/bin" : path.join(opts.home, ".local", "bin")))
  mkdirSync(dir, { recursive: true })
  const link = path.join(dir, "turnery")
  const onPath = pathDirs(opts.pathEnv).includes(dir)
  let old: string | undefined
  try {
    if (!lstatSync(link).isSymbolicLink()) return { status: "taken", link, dir }
    old = path.resolve(dir, readlinkSync(link))
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e
  }
  if (old !== undefined && real(link) === target) return { status: "same", link, dir, onPath, target }
  // A link that ends at itself (bin was this link, and it was broken) can't be fixed from here.
  if (target === link) return { status: "loop", link, dir }
  if (old !== undefined) unlinkSync(link)
  symlinkSync(target, link)
  return old === undefined ? { status: "made", link, dir, onPath, target } : { status: "moved", link, dir, onPath, target, old }
}
