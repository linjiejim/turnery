// A project's version history: a git repository of its own at `<project>/.turnery/history.git`,
// worked on with isomorphic-git (pure JS: nobody needs git installed). The work tree is the project
// folder; `.turnery/.gitignore` hides the whole `.turnery/` folder from the person's own git.
// Nothing here edits the project: it only reads files to save them, and hands saved ones back.
import * as fs from "node:fs"
import { mkdir, open, readdir, readFile, stat, unlink, writeFile } from "node:fs/promises"
import path from "node:path"
// Resolved through app/node_modules (the package is installed there, not beside desktop/): the
// build, the tests and the type check all reach it by this path.
import git, { TREE } from "../../../app/node_modules/isomorphic-git/index.js"
import { HISTORY_MAX_BYTES, HistoryBusy, isHistoryFile, isHistoryFolder, type CheckpointInput, type HistoryPort, type Version } from "../../../app/src/desktop/core/history-port"
import { SCAN_DEPTH, SCAN_MAX_DIRS, SCAN_MAX_FILES } from "../../../app/src/desktop/core/project"

/** A lock older than this is a dead process's: the next one takes it over. */
export const LOCK_STALE_MS = 2 * 60 * 1000
const ACTOR_TRAILER = "Turnery-Actor"
const MILESTONE_TRAILER = "Turnery-Milestone"
/** How the versions' authors read in a plain `git log`. */
const AUTHOR_NAMES: Record<string, string> = { user: "You", agent: "Agent", assistant: "Assistant", file: "File edit" }
const SHORT = 7
const DEFAULT_LIMIT = 50
/** With a path filter, this many versions are looked through at most. */
const PATH_SEARCH = 500

const gitdirOf = (root: string) => path.join(root, ".turnery", "history.git")

export type HistoryOptions = {
  /** For the lock's age and the versions' time; tests move it. */
  now?: () => number
}

/** The files of a project that go into its history, relative to the root (slash-separated), within the scan's limits. */
export async function trackedFiles(root: string): Promise<string[]> {
  const out: string[] = []
  let level = [""]
  let dirs = 0
  for (let depth = 0; depth <= SCAN_DEPTH && level.length; depth++) {
    const next: string[] = []
    for (const rel of level) {
      if (++dirs > SCAN_MAX_DIRS) return out
      let list: fs.Dirent[]
      try {
        list = await readdir(path.join(root, rel), { withFileTypes: true })
      } catch {
        continue
      }
      for (const e of list.sort((a, b) => a.name.localeCompare(b.name))) {
        const child = rel ? `${rel}/${e.name}` : e.name
        if (e.isDirectory()) {
          if (isHistoryFolder(e.name) && depth < SCAN_DEPTH) next.push(child)
        } else if (e.isFile() && isHistoryFile(e.name)) {
          if (out.length >= SCAN_MAX_FILES) return out
          const size = await stat(path.join(root, child)).then((s) => s.size, () => Infinity)
          if (size <= HISTORY_MAX_BYTES) out.push(child)
        }
      }
    }
    level = next
  }
  return out
}

export function historyService(opts: HistoryOptions = {}): HistoryPort {
  const now = opts.now ?? Date.now
  /** Saves in this process go one after the other per project; the lock file keeps other processes apart. */
  const queues = new Map<string, Promise<unknown>>()

  const inQueue = <T>(root: string, fn: () => Promise<T>): Promise<T> => {
    const job = (queues.get(root) ?? Promise.resolve()).then(fn)
    queues.set(root, job.catch(() => undefined))
    return job
  }

  /** `fn` with the project's lock held; HistoryBusy when somebody else holds a fresh one. */
  async function locked<T>(root: string, fn: () => Promise<T>): Promise<T> {
    const file = path.join(root, ".turnery", "history.lock")
    await mkdir(path.dirname(file), { recursive: true })
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const h = await open(file, "wx")
        try {
          await h.writeFile(JSON.stringify({ pid: process.pid, at: now() }))
        } finally {
          await h.close()
        }
        break
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e
        // A process that died between creating the lock and writing it leaves an empty or half-written file:
        // whatever can't be read or parsed is dated by the file's own modification time.
        let at: unknown
        try {
          at = (JSON.parse(await readFile(file, "utf8")) as { at?: unknown } | null)?.at
        } catch {
          at = undefined
        }
        const born = typeof at === "number" ? at : await stat(file).then((s) => s.mtimeMs, () => 0)
        if (now() - born <= LOCK_STALE_MS || attempt === 1) throw new HistoryBusy()
        await unlink(file).catch(() => {})
      }
    }
    try {
      return await fn()
    } finally {
      await unlink(file).catch(() => {})
    }
  }

  const exists = (p: string) => stat(p).then(() => true, () => false)

  /** The repository, made on first use. */
  async function ensure(root: string) {
    const gitdir = gitdirOf(root)
    if (!(await exists(path.join(gitdir, "HEAD")))) {
      await mkdir(gitdir, { recursive: true })
      await git.init({ fs, dir: root, gitdir, defaultBranch: "main" })
    }
    const ignore = path.join(root, ".turnery", ".gitignore")
    if (!(await exists(ignore))) await writeFile(ignore, "*\n")
    return gitdir
  }

  async function head(root: string): Promise<string | null> {
    try {
      return await git.resolveRef({ fs, dir: root, gitdir: gitdirOf(root), ref: "HEAD" })
    } catch {
      return null
    }
  }

  /** A version's full object id from what the person or the list gave (short id, or full). */
  async function resolve(root: string, id: string): Promise<string | null> {
    if (!/^[0-9a-f]{4,40}$/i.test(id) || !(await exists(path.join(gitdirOf(root), "HEAD")))) return null
    try {
      return await git.expandOid({ fs, dir: root, gitdir: gitdirOf(root), oid: id.toLowerCase() })
    } catch {
      return null
    }
  }

  async function changedFiles(root: string, oid: string, parent: string | undefined): Promise<string[]> {
    const gitdir = gitdirOf(root)
    const trees = parent ? [TREE({ ref: parent }), TREE({ ref: oid })] : [TREE({ ref: oid })]
    const out: string[] = []
    await git.walk({
      fs,
      dir: root,
      gitdir,
      trees,
      map: async (filepath, entries) => {
        if (filepath === ".") return
        const types = await Promise.all(entries.map((e) => e?.type()))
        if (types.includes("tree")) {
          // A folder with the same id on both sides holds the same files: no need to go in.
          if (entries.length === 2 && entries[0] && entries[1] && (await entries[0].oid()) === (await entries[1].oid())) return null
          return
        }
        if (!types.includes("blob")) return
        if (entries.length === 2) {
          const [a, b] = await Promise.all(entries.map((e) => e?.oid()))
          if (a === b) return
        }
        out.push(filepath)
      },
    })
    return out.sort()
  }

  /** A commit as the version the engine sees. */
  async function versionOf(root: string, oid: string, commit: { message: string; parent: string[]; author: { timestamp: number } }): Promise<Version> {
    const text = commit.message
    const actor = new RegExp(`^${ACTOR_TRAILER}: (.+)$`, "m").exec(text)?.[1]?.trim() ?? "user"
    const message = text.replace(/\n\nTurnery-[A-Za-z]+: .*\s*$/s, "").trim()
    return { id: oid.slice(0, SHORT), oid, at: commit.author.timestamp * 1000, actor, message, milestone: new RegExp(`^${MILESTONE_TRAILER}: true$`, "m").test(text), files: await changedFiles(root, oid, commit.parent[0]) }
  }

  async function checkpointNow(root: string, input: CheckpointInput): Promise<Version | null> {
    const gitdir = await ensure(root)
    const wanted = await trackedFiles(root)
    const wantedSet = new Set(wanted)
    // What the last version held is looked at too: a file gone from the folder is a deletion. One that is still
    // there but no longer qualifies (grew past the size limit) is left as it was saved.
    const saved = (await head(root)) ? await git.listFiles({ fs, dir: root, gitdir, ref: "HEAD" }) : []
    const gone: string[] = []
    for (const f of saved) if (!wantedSet.has(f) && !(await exists(path.join(root, f)))) gone.push(f)
    const rows = await git.statusMatrix({ fs, dir: root, gitdir, filepaths: [...wanted, ...gone], ignored: true })
    let changed = 0
    for (const [file, headState, workdir, stage] of rows) {
      if (headState === 1 && workdir === 1 && stage === 1) continue
      changed++
      if (workdir === 0) await git.remove({ fs, dir: root, gitdir, filepath: file })
      // `force`: the person's own .gitignore is about their git, not this history.
      else await git.add({ fs, dir: root, gitdir, filepath: file, force: true })
    }
    if (!changed) return null
    const at = now()
    const actor = input.actor || "user"
    const trailers = [`${ACTOR_TRAILER}: ${actor}`, ...(input.milestone ? [`${MILESTONE_TRAILER}: true`] : [])]
    const names = actor.split(",")
    const author = { name: names.map((a) => AUTHOR_NAMES[a] ?? a).join(" & "), email: "history@turnery.local", timestamp: Math.floor(at / 1000), timezoneOffset: 0 }
    const message = input.message.trim() || rows.filter((r) => !(r[1] === 1 && r[2] === 1 && r[3] === 1)).map((r) => r[0]).slice(0, 3).join(", ")
    const oid = await git.commit({ fs, dir: root, gitdir, message: `${message}\n\n${trailers.join("\n")}\n`, author, committer: author })
    const parent = (await git.readCommit({ fs, dir: root, gitdir, oid })).commit.parent[0]
    return { id: oid.slice(0, SHORT), oid, at, actor, message, milestone: Boolean(input.milestone), files: await changedFiles(root, oid, parent) }
  }

  return {
    checkpoint(root, input) {
      return inQueue(root, () => locked(root, () => checkpointNow(root, input)))
    },

    async version(root, id) {
      const wanted = id.trim().toLowerCase()
      if (!/^[0-9a-f]{4,40}$/.test(wanted) || !(await exists(path.join(gitdirOf(root), "HEAD")))) return null
      const gitdir = gitdirOf(root)
      let oid: string
      try {
        oid = await git.expandOid({ fs, dir: root, gitdir, oid: wanted })
      } catch (e) {
        const matches = (e as { data?: { matches?: string[] } }).data?.matches
        return (e as { code?: string }).code === "AmbiguousError" && matches?.length ? { ambiguous: matches.map((m) => m.slice(0, 10)).sort() } : null
      }
      try {
        const { commit } = await git.readCommit({ fs, dir: root, gitdir, oid })
        return { version: await versionOf(root, oid, commit) }
      } catch {
        return null
      }
    },

    async list(root, o = {}) {
      if (!(await head(root))) return []
      const gitdir = gitdirOf(root)
      const limit = Math.max(1, o.limit ?? DEFAULT_LIMIT)
      const log = await git.log({ fs, dir: root, gitdir, depth: o.path ? PATH_SEARCH : limit })
      const out: Version[] = []
      for (const { oid, commit } of log) {
        const v = await versionOf(root, oid, commit)
        if (o.path && !v.files.includes(o.path)) continue
        out.push(v)
        if (out.length >= limit) break
      }
      return out
    },

    async read(root, id, file) {
      const oid = await resolve(root, id)
      if (!oid) return null
      try {
        const { blob } = await git.readBlob({ fs, dir: root, gitdir: gitdirOf(root), oid, filepath: file })
        return blob
      } catch {
        return null
      }
    },

    async files(root, id) {
      const oid = await resolve(root, id)
      if (!oid) return null
      return (await git.listFiles({ fs, dir: root, gitdir: gitdirOf(root), ref: oid })).sort()
    },
  }
}

/** Used by the app and the command line: one service for the whole process. */
export const history: HistoryPort = historyService()
