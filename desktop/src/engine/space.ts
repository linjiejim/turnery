// Shared spaces on this machine (#175): each space is a GitHub repository copied to
// `<TURNERY_HOME>/spaces/<owner>-<repo>/`, one project per top-level folder. The git data lives in the copy's
// own `.turnery-space/git` (not `.git`: the folder isn't a git work tree, and git run in it would bypass the
// checks below), with `.turnery-space/state.json` holding the commit each project last synced to.
//
// A project syncs alone: its files are merged three ways (what it last synced to, the space's newest, the
// folder now), and the commit pushed is the space's newest with only this project's folder replaced, so
// nothing of another project goes out with it and the space's history stays a straight line.
//
// The network and the account come from the app (`connectSpaces`): this module never holds a token.
import * as fs from "node:fs"
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import git from "../../../app/node_modules/isomorphic-git/index.js"
import type { HttpClient } from "../../../app/node_modules/isomorphic-git/index.js"
import { HISTORY_MAX_BYTES } from "../../../app/src/desktop/core/history-port"
import { outsideRefs } from "../../../app/src/desktop/core/package"
import { SCAN_DEPTH, SCAN_MAX_FILES, scanProject } from "../../../app/src/desktop/core/project"
import {
  changedPaths,
  isSpaceFile,
  merge3,
  nameProblem,
  sameJson,
  screen,
  SPACE_DATA,
  SPACE_FILE,
  SpaceOffline,
  type ProjectSync,
  type Resolution,
  type SpaceIdentity,
  type SpacePort,
  type SpaceRef,
  type SpaceWrite,
  type SyncPlan,
  type TreeEntry,
  type TreeFiles,
} from "../../../app/src/desktop/core/space"
import { nodeFiles } from "./files"
import { HOME } from "./home"

export const SPACES_DIR = path.join(HOME, "spaces")
const REGISTRY = path.join(HOME, "spaces.json")
const REMOTE = "refs/remotes/origin/main"
const LOCAL = "refs/heads/main"

/** How the app lends the network: an HTTP client (through the system proxy) and the account. */
export type SpaceNet = {
  http: HttpClient
  /** A valid access token, refreshed when needed (null: nobody is signed in). */
  token(): Promise<string | null>
  identity(): SpaceIdentity | null
  /** Where a space's git lives (https://github.com/<id>.git; the tests serve their own). */
  url(id: string): string
  /** GitHub refused the token (401): it may have been revoked. */
  refused?(): void
}

let net: SpaceNet | null = null
/** The app signs in and hands over the network; null takes it away. */
export function connectSpaces(n: SpaceNet | null) {
  net = n
}

/** An isomorphic-git HTTP client over a fetch (Electron's `net.fetch` goes through the system proxy). */
export function httpVia(fetchFn: (url: string, init: { method: string; headers: Record<string, string>; body?: Uint8Array }) => Promise<Response>): HttpClient {
  return {
    async request({ url, method = "GET", headers = {}, body }) {
      let data: Uint8Array | undefined
      if (body) {
        const parts: Uint8Array[] = []
        for await (const chunk of body) parts.push(chunk)
        data = Buffer.concat(parts)
      }
      const res = await fetchFn(url, { method, headers, body: data })
      const bytes = new Uint8Array(await res.arrayBuffer())
      return {
        url: res.url || url,
        method,
        statusCode: res.status,
        statusMessage: res.statusText,
        headers: Object.fromEntries(res.headers.entries()),
        body: (async function* () {
          yield bytes
        })(),
      }
    },
  }
}

// ------------------------------------------------------------------ registry

/** The spaces this machine has, as `spaces.json` lists them (folders that are gone are left out). */
export function readSpaces(): SpaceRef[] {
  try {
    const raw = JSON.parse(fs.readFileSync(REGISTRY, "utf8")) as { spaces?: unknown }
    if (!Array.isArray(raw.spaces)) return []
    return raw.spaces.filter((s): s is SpaceRef => typeof s?.id === "string" && typeof s?.dir === "string" && typeof s?.name === "string").map((s) => ({ ...s, readOnly: Boolean(s.readOnly) }))
  } catch {
    return []
  }
}

export function writeSpaces(list: SpaceRef[]) {
  fs.mkdirSync(HOME, { recursive: true })
  fs.writeFileSync(REGISTRY, `${JSON.stringify({ spaces: list }, null, 2)}\n`, { mode: 0o644 })
}

/** Where a space's copy goes: `owner-repo`, a name every disk takes. */
export function spaceDirFor(id: string) {
  return path.join(SPACES_DIR, id.replace("/", "-").replace(/[^A-Za-z0-9._-]/g, "_"))
}

// ------------------------------------------------------------------ state

type ProjectState = { base: string | null; syncedAt: number | null }
type SpaceState = {
  projects: Record<string, ProjectState>
  /** Hashes of the files on disk by path, while their size and time stay the same. */
  cache: Record<string, { size: number; mtime: number; oid: string }>
  fetchedAt: number | null
  offline: string | null
}

const gitdirOf = (dir: string) => path.join(dir, SPACE_DATA, "git")
const stateFile = (dir: string) => path.join(dir, SPACE_DATA, "state.json")

function readState(dir: string): SpaceState {
  try {
    const s = JSON.parse(fs.readFileSync(stateFile(dir), "utf8")) as Partial<SpaceState>
    return { projects: s.projects ?? {}, cache: s.cache ?? {}, fetchedAt: s.fetchedAt ?? null, offline: s.offline ?? null }
  } catch {
    return { projects: {}, cache: {}, fetchedAt: null, offline: null }
  }
}

function writeState(dir: string, s: SpaceState) {
  fs.mkdirSync(path.join(dir, SPACE_DATA), { recursive: true })
  const tmp = `${stateFile(dir)}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(s))
  fs.renameSync(tmp, stateFile(dir))
}

/**
 * One thing at a time per space in this process: the state file and the refs aren't shared safely. Fetches
 * queue apart (`fetches`): the network can take seconds, and a sync of another project needn't wait for it.
 */
const queues = new Map<string, Promise<unknown>>()
const fetches = new Map<string, Promise<unknown>>()
/** Pushes queue apart too: each one points the local branch at its commit and pushes the branch. */
const pushes = new Map<string, Promise<unknown>>()
function queued<T>(q: Map<string, Promise<unknown>>, dir: string, fn: () => Promise<T>): Promise<T> {
  const job = (q.get(dir) ?? Promise.resolve()).then(fn)
  q.set(
    dir,
    job.catch(() => undefined),
  )
  return job
}
const inSpace = <T>(dir: string, fn: () => Promise<T>) => queued(queues, dir, fn)

// ------------------------------------------------------------------ trees

async function tipOf(gitdir: string): Promise<string | null> {
  try {
    return await git.resolveRef({ fs, gitdir, ref: REMOTE })
  } catch {
    return null
  }
}

async function flatten(gitdir: string, tree: string, base = ""): Promise<TreeFiles> {
  const out: TreeFiles = new Map()
  const { tree: entries } = await git.readTree({ fs, gitdir, oid: tree })
  for (const e of entries) {
    const p = base ? `${base}/${e.path}` : e.path
    if (e.type === "tree") for (const [k, v] of await flatten(gitdir, e.oid, p)) out.set(k, v)
    else out.set(p, { oid: e.oid, mode: e.mode, type: e.type })
  }
  return out
}

async function rootEntries(gitdir: string, commit: string) {
  const { commit: c } = await git.readCommit({ fs, gitdir, oid: commit })
  return (await git.readTree({ fs, gitdir, oid: c.tree })).tree
}

/** The project's folder in a commit: its tree (null: not there) and its files. */
async function projectAt(gitdir: string, commit: string | null, project: string): Promise<{ tree: string | null; files: TreeFiles }> {
  if (!commit) return { tree: null, files: new Map() }
  const e = (await rootEntries(gitdir, commit)).find((t) => t.path === project && t.type === "tree")
  return e ? { tree: e.oid, files: await flatten(gitdir, e.oid) } : { tree: null, files: new Map() }
}

const sortKey = (e: { path: string; type: string }) => (e.type === "tree" ? `${e.path}/` : e.path)
const byGit = (a: { path: string; type: string }, b: { path: string; type: string }) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0)

async function writeTreeOf(gitdir: string, files: TreeFiles): Promise<string> {
  const here: { mode: string; path: string; oid: string; type: "blob" | "tree" | "commit" }[] = []
  const sub = new Map<string, TreeFiles>()
  for (const [p, e] of files) {
    const i = p.indexOf("/")
    if (i < 0) here.push({ mode: e.mode, path: p, oid: e.oid, type: e.type as "blob" })
    else {
      const head = p.slice(0, i)
      if (!sub.has(head)) sub.set(head, new Map())
      sub.get(head)!.set(p.slice(i + 1), e)
    }
  }
  for (const [name, m] of sub) here.push({ mode: "040000", path: name, oid: await writeTreeOf(gitdir, m), type: "tree" })
  return git.writeTree({ fs, gitdir, tree: here.sort(byGit) })
}

/** The project's files on disk that the space carries, hashed into the object store (unchanged ones from the cache). */
async function scanLocal(dir: string, project: string, state: SpaceState): Promise<{ files: TreeFiles; tooBig: string[] }> {
  const gitdir = gitdirOf(dir)
  const files: TreeFiles = new Map()
  const tooBig: string[] = []
  const root = path.join(dir, project)
  let level = [""]
  for (let depth = 0; depth <= SCAN_DEPTH && level.length; depth++) {
    const next: string[] = []
    for (const rel of level) {
      let list: fs.Dirent[]
      try {
        list = await readdir(path.join(root, rel), { withFileTypes: true })
      } catch {
        continue
      }
      for (const e of list.sort((a, b) => a.name.localeCompare(b.name))) {
        const child = rel ? `${rel}/${e.name}` : e.name
        if (e.isDirectory()) {
          if (!e.name.startsWith(".") && e.name !== "exports" && e.name !== "node_modules" && depth < SCAN_DEPTH) next.push(child)
          continue
        }
        if (!e.isFile() || !isSpaceFile(child) || nameProblem(e.name)) continue
        if (files.size >= SCAN_MAX_FILES) return { files, tooBig }
        const abs = path.join(root, child)
        const st = await stat(abs).catch(() => null)
        if (!st) continue
        if (st.size > HISTORY_MAX_BYTES) {
          tooBig.push(child)
          continue
        }
        const key = `${project}/${child}`
        const c = state.cache[key]
        let oid: string
        if (c && c.size === st.size && c.mtime === st.mtimeMs) oid = c.oid
        else {
          oid = await git.writeBlob({ fs, gitdir, blob: await readFile(abs) })
          state.cache[key] = { size: st.size, mtime: st.mtimeMs, oid }
        }
        files.set(child, { oid, mode: "100644", type: "blob" })
      }
    }
    level = next
  }
  return { files, tooBig }
}

/** Only what the space carries (no links, no hidden files): the side of a tree the merge looks at. */
function managed(files: TreeFiles): TreeFiles {
  return new Map([...files].filter(([p, e]) => e.type === "blob" && e.mode !== "120000" && isSpaceFile(p)))
}

/** JSON files of this machine found to hold the same as a file of the space (by path and both object ids: never stale). */
const sameSeen = new Map<string, boolean>()

/**
 * This machine's files, each JSON file that holds the same as the space's file of that path (in `refs`, the
 * first that matches) laid out differently standing as the space's: see sameJson.
 */
async function asInSpace(gitdir: string, local: TreeFiles, ...refs: TreeFiles[]): Promise<TreeFiles> {
  const out: TreeFiles = new Map(local)
  for (const [p, e] of local) {
    if (!/\.json$/i.test(p)) continue
    for (const ref of refs) {
      const r = ref.get(p)
      if (r?.oid === e.oid) break
      if (!r || r.type !== "blob") continue
      const key = `${p}\0${e.oid}\0${r.oid}`
      let same = sameSeen.get(key)
      if (same === undefined) {
        const [a, b] = await Promise.all([e.oid, r.oid].map(async (oid) => (await git.readBlob({ fs, gitdir, oid })).blob))
        same = sameJson(p, a, b)
        if (sameSeen.size > 10_000) sameSeen.clear()
        sameSeen.set(key, same)
      }
      if (same) {
        out.set(p, r)
        break
      }
    }
  }
  return out
}

async function blobSize(gitdir: string, oid: string): Promise<number> {
  const { blob } = await git.readBlob({ fs, gitdir, oid })
  return blob.length
}

/** Who made the commits from `base` (exclusive) to `tip` that changed the project, newest first, by name. */
async function authorsBetween(gitdir: string, project: string, base: string | null, tip: string | null): Promise<string[]> {
  if (!tip || tip === base) return []
  const names: string[] = []
  const log = await git.log({ fs, gitdir, ref: tip, depth: 200 }).catch(() => [])
  for (let i = 0; i < log.length; i++) {
    const c = log[i]
    if (c.oid === base) break
    const parent = c.commit.parent[0] ?? null
    const [a, b] = await Promise.all([projectAt(gitdir, c.oid, project).then((x) => x.tree), projectAt(gitdir, parent, project).then((x) => x.tree)])
    if (a !== b && !names.includes(c.commit.author.name)) names.push(c.commit.author.name)
  }
  return names
}

function offlineMessage(e: unknown) {
  const err = e as { code?: string; data?: { statusCode?: number }; message?: string }
  const status = err.data?.statusCode
  if (status === 401) net?.refused?.()
  if (status === 401 || status === 403) return `GitHub refused the account (${status})`
  if (status === 404) return "the repository isn't there, or the account can't see it"
  return err.message || String(e)
}

// ------------------------------------------------------------------ the port

async function auth() {
  const token = await net?.token()
  return token ? () => ({ username: "x-access-token", password: token }) : undefined
}

function requireNet(): SpaceNet {
  if (!net) throw new SpaceOffline("not signed in")
  return net
}

/** The space and project folder a path belongs to: `<space dir>/<project>`, nothing deeper or shallower. */
function locate(root: string): { space: SpaceRef; project: string } | null {
  const real = (p: string) => {
    try {
      return fs.realpathSync(p)
    } catch {
      return path.resolve(p)
    }
  }
  const r = real(root)
  for (const space of readSpaces()) {
    const d = real(space.dir)
    if (path.dirname(r) === d) {
      const project = path.basename(r)
      if (!project.startsWith(".") && !nameProblem(project)) return { space, project }
    }
  }
  return null
}

/** Bring the space's newest commits into the copy's git data (no project is written). */
function fetchSpace(space: SpaceRef) {
  return queued(fetches, space.dir, async () => {
    const gitdir = gitdirOf(space.dir)
    let offline: string | null = null
    try {
      const n = requireNet()
      await git.fetch({ fs, http: n.http, onAuth: await auth(), gitdir, dir: space.dir, url: n.url(space.id), ref: "main", singleBranch: true, tags: false })
    } catch (e) {
      // An empty repository has no main yet: that's not being offline.
      if (!((e as { code?: string }).code === "NotFoundError" && !(await tipOf(gitdir)))) offline = e instanceof SpaceOffline ? e.message : offlineMessage(e)
    }
    await inSpace(space.dir, async () => {
      const state = readState(space.dir)
      state.offline = offline
      if (!offline) state.fetchedAt = Date.now()
      writeState(space.dir, state)
    })
    if (offline) throw new SpaceOffline(offline)
  })
}

async function statusOf(root: string): Promise<ProjectSync | null> {
  const at = locate(root)
  if (!at) return null
  const { space, project } = at
  const gitdir = gitdirOf(space.dir)
  const state = readState(space.dir)
  const ps = state.projects[project] ?? { base: null, syncedAt: null }
  const tip = await tipOf(gitdir)
  const base = await projectAt(gitdir, ps.base, project)
  const there = await projectAt(gitdir, tip, project)
  const screened = screen(there.files)
  const local = await scanLocal(space.dir, project, state)
  writeState(space.dir, state)
  const baseFiles = managed(base.files)
  const keep = new Set(local.tooBig)
  const mine = await asInSpace(gitdir, local.files, baseFiles, screened.files)
  for (const p of keep) {
    const b = baseFiles.get(p)
    if (b) mine.set(p, b)
  }
  const { conflicts } = merge3(baseFiles, screened.files, mine, { keep })
  return {
    space,
    project,
    local: changedPaths(baseFiles, mine),
    remote: changedPaths(baseFiles, screened.files),
    conflicts,
    tooBig: local.tooBig,
    skipped: screened.skipped,
    problems: screened.problems,
    authors: await authorsBetween(gitdir, project, ps.base, tip),
    gone: Boolean(ps.base && base.tree && !there.tree),
    fresh: !ps.base || !base.tree,
    fetchedAt: state.fetchedAt,
    offline: state.offline,
    syncedAt: ps.syncedAt,
  }
}

async function planOf(root: string, resolve?: Record<string, Resolution>): Promise<SyncPlan> {
  const at = locate(root)
  if (!at) throw new Error("not a project of a space")
  const { space, project } = at
  const gitdir = gitdirOf(space.dir)
  const state = readState(space.dir)
  const ps = state.projects[project] ?? { base: null, syncedAt: null }
  const tip = await tipOf(gitdir)
  const baseAt = await projectAt(gitdir, ps.base, project)
  const base = managed(baseAt.files)
  const thereAt = await projectAt(gitdir, tip, project)
  const there = thereAt.files
  const authors = await authorsBetween(gitdir, project, ps.base, tip)
  // Removed from the space since the last sync: never emptied here by a merge, the person decides.
  const none = { conflicts: [], problems: [], skipped: [], writes: [], copies: {}, gone: false, syncedAt: ps.syncedAt }
  if (baseAt.tree && !thereAt.tree) return { ...none, tip, authors, gone: true }
  const local = await scanLocal(space.dir, project, state)
  writeState(space.dir, state)
  // Sizes of what would come from the space, before any of it is written.
  const sizes = new Map<string, number>()
  for (const [p, e] of there) if (e.type === "blob" && isSpaceFile(p) && local.files.get(p)?.oid !== e.oid) sizes.set(p, await blobSize(gitdir, e.oid))
  const screened = screen(there, sizes)
  if (screened.problems.length) return { ...none, tip, authors, problems: screened.problems, skipped: screened.skipped }
  const keep = new Set(local.tooBig)
  const tag = net?.identity()?.login ?? "mine"
  const here = await asInSpace(gitdir, local.files, base, screened.files)
  const { merged, conflicts, copies } = merge3(base, screened.files, here, { keep, resolve, tag })
  if (conflicts.length) return { ...none, tip, authors, conflicts, skipped: screened.skipped }
  const writes: SpaceWrite[] = []
  for (const p of changedPaths(here, merged)) {
    if (keep.has(p)) continue
    const e = merged.get(p)
    writes.push({ path: p, bytes: e ? (await git.readBlob({ fs, gitdir, oid: e.oid })).blob : null, expect: local.files.get(p)?.oid ?? null })
  }
  return { ...none, tip, authors, skipped: screened.skipped, writes, copies }
}

async function markMerged(root: string, tip: string | null) {
  const at = locate(root)
  if (!at) return
  const state = readState(at.space.dir)
  state.projects[at.project] = tip ? { base: tip, syncedAt: Date.now() } : { base: null, syncedAt: null }
  writeState(at.space.dir, state)
}

/** A file of a project as it is on disk: its git object id, without storing it (null: no such file). */
async function currentOid(root: string, rel: string): Promise<string | null> {
  const bytes = await readFile(path.join(root, rel)).catch(() => null)
  return bytes ? (await git.hashBlob({ object: bytes })).oid : null
}

async function commitProject(root: string, tip: string | null, message: string): Promise<string | null> {
  const at = locate(root)
  if (!at) throw new Error("not a project of a space")
  const { space, project } = at
  if (space.readOnly) return null
  const who = net?.identity()
  if (!who) throw new SpaceOffline("not signed in")
  const gitdir = gitdirOf(space.dir)
  const state = readState(space.dir)
  const there = await projectAt(gitdir, tip, project)
  const local = await scanLocal(space.dir, project, state)
  writeState(space.dir, state)
  // The space's own files Turnery doesn't manage stay as they are, and so do files here too big to carry.
  const files: TreeFiles = new Map()
  for (const [p, e] of there.files) if (!isSpaceFile(p) || e.type !== "blob" || e.mode === "120000" || local.tooBig.includes(p)) files.set(p, e)
  for (const [p, e] of await asInSpace(gitdir, local.files, there.files)) files.set(p, e)
  const tree = files.size ? await writeTreeOf(gitdir, files) : null
  if (tree === there.tree) return null
  const entries = (tip ? await rootEntries(gitdir, tip) : []).filter((e) => e.path !== project)
  if (tree) entries.push({ mode: "040000", path: project, oid: tree, type: "tree" })
  const rootTree = await git.writeTree({ fs, gitdir, tree: entries.sort(byGit) })
  const person = { name: who.name || who.login, email: who.email, timestamp: Math.floor(Date.now() / 1000), timezoneOffset: 0 }
  return git.writeCommit({ fs, gitdir, commit: { tree: rootTree, parent: tip ? [tip] : [], author: person, committer: person, message } })
}

/**
 * How a server says the branch moved after this push was worked out: someone pushed first. Not a refusal
 * for any other reason (a protected branch, a hook): those are no race and going round won't help.
 */
const LOST_RACE = /non-fast-forward|fetch first|stale info|incorrect old value|failed to update ref|cannot lock ref/i

async function pushCommit(root: string, commit: string): Promise<{ pushed: boolean; rejected: boolean }> {
  const at = locate(root)
  if (!at) throw new Error("not a project of a space")
  const { space } = at
  const n = requireNet()
  const gitdir = gitdirOf(space.dir)
  await git.writeRef({ fs, gitdir, ref: LOCAL, value: commit, force: true })
  let result
  try {
    result = await git.push({ fs, http: n.http, onAuth: await auth(), gitdir, dir: space.dir, url: n.url(space.id), ref: "main", remoteRef: "main" })
  } catch (e) {
    const err = e as { code?: string; message?: string; data?: unknown }
    if (err.code === "PushRejectedError" || (err.code === "GitPushError" && LOST_RACE.test(`${err.message} ${JSON.stringify(err.data ?? {})}`))) return { pushed: false, rejected: true }
    throw new SpaceOffline(offlineMessage(e))
  }
  if (!result.ok) {
    const why = JSON.stringify(result.refs)
    if (LOST_RACE.test(why)) return { pushed: false, rejected: true }
    throw new SpaceOffline(result.error ?? why)
  }
  await inSpace(space.dir, () => git.writeRef({ fs, gitdir, ref: REMOTE, value: commit, force: true }))
  return { pushed: true, rejected: false }
}

/** The engine's side of the spaces (the desktop app): the copy on this machine, and the network the app lent. */
export const spaces: SpacePort = {
  async spaceOf(root) {
    return locate(root)
  },
  fetch(space) {
    return fetchSpace(space)
  },
  status(root) {
    const at = locate(root)
    return at ? inSpace(at.space.dir, () => statusOf(root)) : Promise.resolve(null)
  },
  plan(root, resolve) {
    const at = locate(root)
    if (!at) return Promise.reject(new Error("not a project of a space"))
    return inSpace(at.space.dir, () => planOf(root, resolve))
  },
  current(root, rel) {
    return currentOid(root, rel)
  },
  merged(root, tip) {
    const at = locate(root)
    return at ? inSpace(at.space.dir, () => markMerged(root, tip)) : Promise.resolve()
  },
  forget(root) {
    const at = locate(root)
    return at ? inSpace(at.space.dir, () => markMerged(root, null)) : Promise.resolve()
  },
  commit(root, tip, message) {
    const at = locate(root)
    if (!at) return Promise.reject(new Error("not a project of a space"))
    return inSpace(at.space.dir, () => commitProject(root, tip, message))
  },
  // Not in the space's queue: the network may take a while, and the push touches nothing the queue guards until it's done.
  push(root, commit) {
    const at = locate(root)
    if (!at) return Promise.reject(new Error("not a project of a space"))
    return queued(pushes, at.space.dir, () => pushCommit(root, commit))
  },
  identity() {
    return net?.identity() ?? null
  },
}

// ------------------------------------------------------------------ the app's side: adding a space

/** The projects of a space's copy: its top-level folders. */
export async function spaceProjects(space: SpaceRef): Promise<string[]> {
  const list = await readdir(space.dir, { withFileTypes: true }).catch(() => [])
  return list
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && !nameProblem(e.name))
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b))
}

/**
 * Copy a space to this machine. An empty repository becomes a space (one commit with turnery-space.json).
 * Every project's files are checked before any is written; a project that fails the check is left out and named.
 */
export async function cloneSpace(space: SpaceRef, name: string): Promise<{ name: string; projects: string[]; refused: { project: string; problems: string[] }[]; created: boolean }> {
  const n = requireNet()
  const gitdir = gitdirOf(space.dir)
  await mkdir(gitdir, { recursive: true })
  if (!fs.existsSync(path.join(gitdir, "HEAD"))) await git.init({ fs, gitdir, dir: space.dir, defaultBranch: "main" })
  await fetchSpace(space)
  let tip = await tipOf(gitdir)
  let created = false
  if (!tip) {
    if (space.readOnly) throw new SpaceOffline("the repository is empty and this account can't write to it")
    const who = n.identity()
    if (!who) throw new SpaceOffline("not signed in")
    const text = `${JSON.stringify({ name }, null, 2)}\n`
    const blob = await git.writeBlob({ fs, gitdir, blob: Buffer.from(text) })
    const tree = await git.writeTree({ fs, gitdir, tree: [{ mode: "100644", path: SPACE_FILE, oid: blob, type: "blob" }] })
    const person = { name: who.name || who.login, email: who.email, timestamp: Math.floor(Date.now() / 1000), timezoneOffset: 0 }
    const commit = await git.writeCommit({ fs, gitdir, commit: { tree, parent: [], author: person, committer: person, message: "Turnery space" } })
    await git.writeRef({ fs, gitdir, ref: LOCAL, value: commit, force: true })
    try {
      const r = await git.push({ fs, http: n.http, onAuth: await auth(), gitdir, dir: space.dir, url: n.url(space.id), ref: "main", remoteRef: "main" })
      if (!r.ok) throw new Error(r.error ?? JSON.stringify(r.refs))
    } catch (e) {
      throw new SpaceOffline(offlineMessage(e))
    }
    await git.writeRef({ fs, gitdir, ref: REMOTE, value: commit, force: true })
    tip = commit
    created = true
  }
  const state = readState(space.dir)
  const projects: string[] = []
  const refused: { project: string; problems: string[] }[] = []
  const top = await rootEntries(gitdir, tip)
  // The space's own name, as its file says (else the one asked for).
  const named = top.find((e) => e.path === SPACE_FILE && e.type === "blob")
  let title = name
  if (named) {
    try {
      const v = (JSON.parse(Buffer.from((await git.readBlob({ fs, gitdir, oid: named.oid })).blob).toString("utf8")) as { name?: unknown }).name
      if (typeof v === "string" && v.trim()) title = v.trim().slice(0, 80)
    } catch {
      /* not JSON: the name asked for */
    }
  }
  for (const e of top) {
    if (e.type !== "tree" || e.path.startsWith(".") || nameProblem(e.path)) continue
    const files = await flatten(gitdir, e.oid)
    const sizes = new Map<string, number>()
    for (const [p, f] of files) if (f.type === "blob" && isSpaceFile(p)) sizes.set(p, await blobSize(gitdir, f.oid))
    const s = screen(files, sizes)
    if (s.problems.length) {
      refused.push({ project: e.path, problems: s.problems })
      continue
    }
    for (const [p, f] of s.files) {
      const abs = path.join(space.dir, e.path, p)
      if (fs.existsSync(abs)) continue
      await mkdir(path.dirname(abs), { recursive: true })
      await writeFile(abs, (await git.readBlob({ fs, gitdir, oid: f.oid })).blob)
      const st = await stat(abs)
      state.cache[`${e.path}/${p}`] = { size: st.size, mtime: st.mtimeMs, oid: f.oid }
    }
    state.projects[e.path] = { base: tip, syncedAt: Date.now() }
    projects.push(e.path)
  }
  writeState(space.dir, state)
  return { name: title, projects, refused, created }
}

/** Models in a project that read files outside it: what the space's copy would be missing ("part → file" each). */
export async function outsideOf(root: string): Promise<string[]> {
  const scan = await scanProject(nodeFiles, root, new Map())
  return outsideRefs(nodeFiles, root, scan.entries.map((e) => e.path))
}

/** The projects of a space with changes here that the space doesn't have yet (asked before the copy is removed). */
export async function unsyncedProjects(space: SpaceRef): Promise<string[]> {
  const out: string[] = []
  for (const p of await spaceProjects(space)) {
    const s = await spaces.status(path.join(space.dir, p)).catch(() => null)
    if (!s || s.local.length || (s.fresh && (await readdir(path.join(space.dir, p)).catch(() => [])).length)) out.push(p)
  }
  return out
}

export type { TreeEntry }
