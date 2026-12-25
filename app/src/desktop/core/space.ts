// Shared spaces (#175): a GitHub repository holds a team's projects, one top-level folder each. This machine
// keeps a copy of it (under ~/.turnery/spaces/<owner>-<repo>/, or where the person put it: #182) and syncs
// one project at a time: a project's
// sync merges only its own folder and pushes one commit on top of the space's newest, so what an agent is
// doing in another project never goes out with it.
//
// Here: what the engine needs from whatever does the git and the network (desktop/src/engine/space.ts), and
// the rules that depend on neither: which files a space carries, what a fetched tree may hold before anything
// of it is written, and the three-way merge by file.
import { Tree } from "../../studio/dsl"
import { withoutHeader } from "../../studio/format"
import { HISTORY_MAX_BYTES, isHistoryFile } from "./history-port"
import { SCAN_MAX_FILES } from "./project"
import { PART_EXT } from "./protocol"
import { ASM_EXT } from "./sources"
import type { ItemPicks, MergeItem } from "./space-merge"

/** At the top of a space: its name. */
export const SPACE_FILE = "turnery-space.json"
/** The copy's own folder (git data, what each project last synced to): never a project, never synced. */
export const SPACE_DATA = ".turnery-space"
/** Most a project in a space may hold, all files together. */
export const SPACE_PROJECT_MAX_BYTES = 2 * 1024 * 1024 * 1024

/** A space as this machine has it. `id`: owner/repo. `readOnly`: the account can't push to it. */
export type SpaceRef = { id: string; name: string; dir: string; readOnly: boolean }

/** A file of a git tree: its object id and mode ("100644", "120000" for a link…) and type ("blob", "commit" for a submodule). */
export type TreeEntry = { oid: string; mode: string; type: string }
/** Files by path, relative to the project folder (slash-separated). */
export type TreeFiles = Map<string, TreeEntry>

/**
 * Two sides changed one file and the merge can't choose. `both`: both changed it, differently. `gone-there`:
 * the space deleted it, it was changed here. `gone-here`: it was deleted here, the space changed it.
 */
export type SyncConflict = {
  path: string
  kind: "both" | "gone-there" | "gone-here"
  /** A file Turnery merges by what it holds (#176): every change of either side, the ones that clash marked. */
  items?: MergeItem[]
  /** A side was written by a newer Turnery: only the space's file can be taken. */
  newer?: { format: number; app?: string }
  /** It merged, but the merge doesn't hold up: a step fails or a requirement stopped passing (said for the person). */
  reason?: string
}
/**
 * What the person chose for a conflict: keep this machine's file, take the space's, keep both (theirs under
 * the name, mine beside it), or, for a file merged by what it holds, a side for each item (`items`).
 */
export type Resolution = "mine" | "theirs" | "both" | { items: ItemPicks }
/** A resolution that is a whole file's. */
export const wholeChoice = (r: Resolution | undefined): "mine" | "theirs" | "both" | undefined => (typeof r === "string" ? r : undefined)

/**
 * What a space carries besides Turnery's own files, as its turnery-space.json says (`include`): file name
 * patterns, `*` and `?` the wildcards, e.g. `*.py`. The same for everyone in the space (#182).
 */
export type SpaceRules = { include: string[] }
export const NO_RULES: SpaceRules = { include: [] }
const INCLUDE_MAX = 50

/** A pattern as a space keeps it (trimmed), or null: not a file name pattern (a path, a hidden name, everything, empty or too long). */
export function includePattern(raw: string): string | null {
  const p = raw.trim()
  if (!p || p.length > 100 || /[/\\]/.test(p) || p.startsWith(".") || /^[*?]+$/.test(p) || [...p].some((c) => c.charCodeAt(0) < 32)) return null
  return p
}

/** The rules in a turnery-space.json's text; what can't be read is no rule. */
export function spaceRulesOf(text: string | null | undefined): SpaceRules {
  if (!text) return NO_RULES
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return NO_RULES
  }
  const list = (raw as { include?: unknown } | null)?.include
  if (!Array.isArray(list)) return NO_RULES
  const include = [...new Set(list.filter((x): x is string => typeof x === "string").map(includePattern).filter((x): x is string => x !== null))].slice(0, INCLUDE_MAX)
  return include.length ? { include } : NO_RULES
}

const patterns = new Map<string, RegExp>()
/** Whether a file name matches one of the space's patterns (case aside, as most disks people use are). */
function included(name: string, rules: SpaceRules): boolean {
  for (const p of rules.include) {
    let re = patterns.get(p)
    if (!re) {
      re = new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "i")
      patterns.set(p, re)
    }
    if (re.test(name)) return true
  }
  return false
}

/** Notes and read-mes that go with the models: every space carries them. */
const DOC_FILE = /\.md$/i

/**
 * Whether a file of a project is one the space carries: the files the version history keeps, Markdown, and
 * what the space's rules add. Never a hidden file, nor one in a hidden folder, `exports/` or `node_modules/`, whatever the rules say.
 */
export function isSpaceFile(rel: string, rules: SpaceRules = NO_RULES): boolean {
  const segs = rel.split("/")
  const name = segs[segs.length - 1]
  if (segs.slice(0, -1).some((s) => s.startsWith(".") || s === "exports" || s === "node_modules")) return false
  if (name.startsWith(".") && name !== ".turnery-origin.json") return false
  return isHistoryFile(name) || DOC_FILE.test(name) || included(name, rules)
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i
const WINDOWS_BAD = /[<>:"\\|?*]/
/** A control character (code below 32): no system takes it in a name. */
const hasControl = (name: string) => [...name].some((c) => c.charCodeAt(0) < 32)

/** Why a name can't be a file or folder on every system (null: it can). */
export function nameProblem(name: string): string | null {
  if (name === "" || name === "." || name === "..") return "not a name"
  if (WINDOWS_RESERVED.test(name)) return "reserved on Windows"
  if (WINDOWS_BAD.test(name) || hasControl(name) || /[. ]$/.test(name)) return "not allowed on Windows"
  return null
}

/** A fetched project's files sorted: what may be written, what is left in the space untouched, and why it refuses (any problem stops the whole sync). */
export type Screened = { files: TreeFiles; skipped: string[]; problems: string[] }

/**
 * Look at what the space holds for a project before writing any of it. A link, a submodule, a name that is
 * no file name, two names one disk can't tell apart, or a file too big refuse it all. Files the space
 * carries but Turnery doesn't (a hidden file, a script the space's rules leave out) are left out: never written,
 * kept in the space as they are. `sizes`: the size of each file the space carries, when known.
 */
export function screen(tree: TreeFiles, sizes?: Map<string, number>, rules: SpaceRules = NO_RULES): Screened {
  const files: TreeFiles = new Map()
  const skipped: string[] = []
  const problems: string[] = []
  const lower = new Map<string, string>()
  let total = 0
  for (const [p, e] of tree) {
    if (e.mode === "120000") problems.push(`${p}: symbolic link`)
    else if (e.type === "commit") problems.push(`${p}: submodule`)
    for (const seg of p.split("/")) {
      const why = nameProblem(seg)
      if (why) problems.push(`${p}: ${why}`)
    }
    const key = p.toLowerCase()
    const seen = lower.get(key)
    if (seen !== undefined && seen !== p) problems.push(`${p}: differs from ${seen} only in case`)
    lower.set(key, p)
    if (e.mode === "120000" || e.type !== "blob") continue
    if (!isSpaceFile(p, rules)) {
      skipped.push(p)
      continue
    }
    const size = sizes?.get(p)
    if (size !== undefined) {
      if (size > HISTORY_MAX_BYTES) problems.push(`${p}: over ${HISTORY_MAX_BYTES / 1024 / 1024} MB`)
      total += size
    }
    files.set(p, e)
  }
  if (files.size > SCAN_MAX_FILES) problems.push(`more than ${SCAN_MAX_FILES} files`)
  if (total > SPACE_PROJECT_MAX_BYTES) problems.push(`more than ${SPACE_PROJECT_MAX_BYTES / 1024 / 1024 / 1024} GB`)
  return { files, skipped: skipped.sort(), problems: [...new Set(problems)] }
}

/** The name a kept-both copy of this machine's file takes: `enclosure (jim).turnery.json`, free among `taken`. */
export function copyNameFor(path: string, tag: string, taken: Set<string>): string {
  const slash = path.lastIndexOf("/")
  const dir = slash >= 0 ? path.slice(0, slash + 1) : ""
  const name = path.slice(slash + 1)
  const ext = /\.((turnery|arbor)(-asm)?|params|notes)\.json$/i.exec(name)?.[0] ?? /\.[^.]+$/.exec(name)?.[0] ?? ""
  const stem = name.slice(0, name.length - ext.length)
  const safe = tag.replace(/[^\p{L}\p{N}_-]+/gu, "").slice(0, 40) || "mine"
  const lower = new Set([...taken].map((t) => t.toLowerCase()))
  for (let n = 1; ; n++) {
    const out = `${dir}${stem} (${safe}${n > 1 ? ` ${n}` : ""})${ext}`
    if (!lower.has(out.toLowerCase())) return out
  }
}

/** `copies`: for each file kept both ways, where this machine's copy went. */
export type MergeResult = { merged: TreeFiles; conflicts: SyncConflict[]; copies: Record<string, string> }

/**
 * The three-way merge by file. A file only one side changed takes that side; both changed it the same way
 * is no conflict; both changed it differently is one, unless `resolve` says which. `keep`: files here not
 * looked at (too big to carry), which stay as the space has them. `tag`: whose copy a kept-both file is.
 */
export function merge3(base: TreeFiles, theirs: TreeFiles, mine: TreeFiles, opts: { keep?: Set<string>; resolve?: Record<string, Resolution>; tag?: string } = {}): MergeResult {
  const merged: TreeFiles = new Map()
  const conflicts: SyncConflict[] = []
  const copies: [string, TreeEntry][] = []
  for (const p of [...new Set([...base.keys(), ...theirs.keys(), ...mine.keys()])].sort()) {
    const b = base.get(p)?.oid
    const r = theirs.get(p)?.oid
    const l = opts.keep?.has(p) ? r : mine.get(p)?.oid
    let side: "mine" | "theirs"
    if (l === r || l === b) side = "theirs"
    else if (r === b) side = "mine"
    else {
      const choice = wholeChoice(opts.resolve?.[p])
      if (!choice) {
        conflicts.push({ path: p, kind: !r ? "gone-there" : !l ? "gone-here" : "both" })
        continue
      }
      side = choice === "mine" ? "mine" : "theirs"
      // Keeping both: theirs under the name, mine beside it (when there is a file of mine to keep).
      if (choice === "both" && mine.get(p) && theirs.get(p)) copies.push([p, mine.get(p)!])
      else if (choice === "both" && mine.get(p)) side = "mine"
    }
    const e = side === "mine" ? (opts.keep?.has(p) ? theirs.get(p) : mine.get(p)) : theirs.get(p)
    if (e) merged.set(p, e)
  }
  const taken = new Set([...merged.keys(), ...mine.keys(), ...theirs.keys()])
  const placed: Record<string, string> = {}
  for (const [p, e] of copies) {
    const name = copyNameFor(p, opts.tag ?? "mine", taken)
    taken.add(name)
    merged.set(name, e)
    placed[p] = name
  }
  return { merged, conflicts, copies: placed }
}

/** Paths whose entries differ between two sides (added, removed or changed). */
export function changedPaths(a: TreeFiles, b: TreeFiles): string[] {
  return [...new Set([...a.keys(), ...b.keys()])].filter((p) => a.get(p)?.oid !== b.get(p)?.oid).sort()
}

/**
 * Whether two versions of a JSON file hold the same, however they are laid out. Turnery writes a model file
 * it takes in back in its own layout (its key order, what it fills in), so the file differs in bytes from the
 * space's and still holds the same: that counts as unchanged, or a pull would show here as a change to push,
 * and the next change from the space to that file as a conflict.
 */
export function sameJson(rel: string, a: Uint8Array, b: Uint8Array): boolean {
  const x = meaningOf(rel, a)
  return x !== null && x === meaningOf(rel, b)
}

function meaningOf(rel: string, bytes: Uint8Array): string | null {
  let raw: unknown
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return null
  }
  // A model file as Turnery reads it; one it can't read is compared as it is.
  if (rel.endsWith(PART_EXT) || rel.endsWith(ASM_EXT)) {
    const tree = Tree.safeParse(withoutHeader(raw))
    if (tree.success) raw = tree.data
  }
  return JSON.stringify(keysInOrder(raw))
}

const keysInOrder = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(keysInOrder) : v !== null && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, keysInOrder((v as Record<string, unknown>)[k])])) : v

/** Where a project stands against its space, as of the last fetch. */
export type ProjectSync = {
  space: SpaceRef
  /** The project's folder name in the space. */
  project: string
  /** Files changed here since the last sync. */
  local: string[]
  /** Files the space changed since the last sync (as of the last fetch). */
  remote: string[]
  /** Files both changed differently. */
  conflicts: SyncConflict[]
  /** Files here over the size limit: not synced. */
  tooBig: string[]
  /** Files in the space Turnery leaves alone (not written here). */
  skipped: string[]
  /** What stops a sync from writing anything (see `screen`). */
  problems: string[]
  /** Who changed what the space changed since the last sync (GitHub names). */
  authors: string[]
  /** The project was in the space at the last sync, and the space no longer has it. */
  gone: boolean
  /** Never synced yet (uploaded, not pushed). */
  fresh: boolean
  /** When the space was last fetched (ms), and the error of the last try when it failed. */
  fetchedAt: number | null
  offline: string | null
  /** When the project last synced (ms). */
  syncedAt: number | null
  /** Another Turnery has the space's copy (its process id; 0 when it can't be told): nothing was read, nothing syncs. */
  busy: number | null
  /** The space holds files of a newer format than this Turnery reads (as its turnery-space.json says): changes come in, none go out. */
  newer: { format: number; app?: string } | null
}

/**
 * A file to write into the project (bytes) or remove from it (null). `expect`: the file as the plan found it
 * (its object id; null: there was none). Written only while it still is: what changed meanwhile waits for the next sync.
 */
export type SpaceWrite = { path: string; bytes: Uint8Array | null; expect: string | null }

/** A sync worked out, before anything is written: what the space brings, and what is left for the person to decide. */
export type SyncPlan = {
  /** The space's newest commit this plan is against. */
  tip: string | null
  conflicts: SyncConflict[]
  problems: string[]
  skipped: string[]
  /** What to write into the project so it holds the merge. */
  writes: SpaceWrite[]
  authors: string[]
  /** Files kept as two copies (the copy of mine, by the original's path). */
  copies: Record<string, string>
  /** The space no longer has the project (someone removed it): nothing is written, the person decides. */
  gone: boolean
  /** When the project last synced, before this sync (ms). */
  syncedAt: number | null
  /**
   * Files both sides changed that merged by what they hold (#176): the engine rebuilds the models among them
   * and takes the merge back to the person when it doesn't hold up. `picked`: the person chose its items.
   */
  merged: AutoMerge[]
  /** The space holds files of a newer format than this Turnery reads: nothing goes out. */
  newer: { format: number; app?: string } | null
}

/** A file merged by what it holds: what each side had (to rebuild them), and what changed. */
export type AutoMerge = { path: string; mine: string; theirs: string; items: MergeItem[]; picked: boolean }

/** How far adding a space has got: bytes downloaded (git never says how many are to come), then projects written. */
export type AddProgress = { phase: "download"; bytes: number } | { phase: "write"; done: number; total: number }

/** The person signed in, as commits name them. */
export type SpaceIdentity = { login: string; name: string; email: string }

export class SpaceOffline extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SpaceOffline"
  }
}

/** Another Turnery (another process, `pid`) is using this copy of the space: nothing is done to it meanwhile. */
export class SpaceBusy extends SpaceOffline {
  readonly pid: number
  constructor(pid: number) {
    super(`another Turnery (process ${pid}) is using this copy of the space`)
    this.name = "SpaceBusy"
    this.pid = pid
  }
}

/**
 * What the engine needs to sync a project with its space. Fetching and pushing go over the network with the
 * account the app signed in (the engine never sees the token); everything else reads the copy on this machine.
 */
export interface SpacePort {
  /** The space a project folder is a project of (a top-level folder of a space's copy), else null. */
  spaceOf(root: string): Promise<{ space: SpaceRef; project: string } | null>
  /** Bring the space's newest commits (not written into any project). Throws SpaceOffline when the network or the account fails. */
  fetch(space: SpaceRef): Promise<void>
  /** Where the project stands, from what was last fetched. */
  status(root: string): Promise<ProjectSync | null>
  /** Work out a sync against what was last fetched. */
  plan(root: string, resolve?: Record<string, Resolution>): Promise<SyncPlan>
  /** A file of the project as it is on disk now: its object id (null: there is none). */
  current(root: string, rel: string): Promise<string | null>
  /** The project holds `tip`'s merge now: remember it as what it last synced to. */
  merged(root: string, tip: string): Promise<void>
  /** Forget what the project last synced to: the next sync takes it as new (to put back a project the space removed). */
  forget(root: string): Promise<void>
  /**
   * One commit of the project as it is on disk, on top of `tip`: only this project's folder changes.
   * Null: the space already holds it as it is (or the space is read-only), nothing to push. Nothing leaves this machine.
   */
  commit(root: string, tip: string | null, message: string): Promise<string | null>
  /** Push a commit `commit` made. `rejected`: the space moved meanwhile, fetch and plan again. */
  push(root: string, commit: string): Promise<{ pushed: boolean; rejected: boolean }>
  /** Who is signed in (null: nobody, so nothing can be pushed). */
  identity(): SpaceIdentity | null
  /** The spaces here and their projects (top-level folders; the space's component library left out). */
  list(): Promise<{ space: SpaceRef; projects: string[] }[]>
  /** A file of the project as it last synced and as the space has it now (null: not there), to merge it by hand. */
  sides(root: string, rel: string): Promise<{ base: Uint8Array | null; theirs: Uint8Array | null }>
}

/** The folder of a space that is its component library (#177): synced like a project, listed with the library. */
export const SPACE_LIBRARY = "library"
