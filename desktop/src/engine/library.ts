// The component library on this machine: the local library at `<TURNERY_HOME>/library/`, any folders the
// person added (`<TURNERY_HOME>/library.json`, { "folders": [...] }) and the `library/` folder of each shared
// space here (#177). A component is a folder with its entry file in it (named like the folder, else the only
// model file) or a model file in the library's top folder; what describes it is the `info` of its entry file,
// there is no list kept beside it.
import { existsSync } from "node:fs"
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises"
import path from "node:path"
import {
  copyName,
  describe,
  freeName,
  mainFileOf,
  matches,
  PREVIEW_FILE,
  COMPONENT_MAX_FILES,
  type LibraryEntry,
  type LibraryFile,
  type LibraryItem,
  type LibraryPlace,
  type LibraryPort,
  type LibrarySave,
  type LibrarySaved,
} from "../../../app/src/desktop/core/library"
import { SPACE_LIBRARY } from "../../../app/src/desktop/core/space"
import { baseName, stripEnding } from "../../../app/src/desktop/core/project"
import { asmExtOf, ASM_EXT } from "../../../app/src/desktop/core/sources"
import { partExtOf, PART_EXT } from "../../../app/src/desktop/core/protocol"
import { HOME } from "./home"
import { readSpaces, syncProject } from "./space"

const LOCAL = "local:"
const FOLDER = "dir:"
/** A shared space's library: by the space's owner/repo, the same on every machine that has the space. */
const SPACE = "space:"
const SEP = "::"

type Found = { dir: string | null; /** Absolute path of the folder, or of the file for a single-file component. */ at: string; name: string; main: string; place: LibraryPlace; rel: string }

/** What a component's files look like on disk, without reading them: path, size and time. `truncated`: there are more files or deeper folders than a component may have. */
async function walk(dir: string): Promise<{ files: { path: string; abs: string; size: number; mtimeMs: number }[]; truncated: boolean }> {
  const files: { path: string; abs: string; size: number; mtimeMs: number }[] = []
  let truncated = false
  const visit = async (abs: string, rel: string, depth: number) => {
    let list
    try {
      list = await readdir(abs, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of list.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (files.length > COMPONENT_MAX_FILES) {
        truncated = true
        return
      }
      const childRel = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) {
        if (e.name.startsWith(".")) continue
        if (depth < 6) await visit(path.join(abs, e.name), childRel, depth + 1)
        else truncated = true
      } else if (e.isFile()) {
        const s = await stat(path.join(abs, e.name)).catch(() => null)
        if (s) files.push({ path: childRel, abs: path.join(abs, e.name), size: s.size, mtimeMs: s.mtimeMs })
      }
    }
  }
  await visit(dir, "", 0)
  return { files, truncated }
}

export type LibraryOptions = {
  /** Where the local library and library.json are; the app's home folder unless a test gives its own. */
  home?: string
  /** Shared spaces' libraries are places too (the app's own library; a test's has none). */
  spaces?: boolean
}

export function libraryService(opts: LibraryOptions = {}): LibraryPort {
  const home = opts.home ?? HOME
  const localDir = path.join(home, "library")
  const configFile = path.join(home, "library.json")
  /** What a component is, by the signature of its files (path, size, time): the index only, never the files' bytes. */
  const cache = new Map<string, { sig: string; entry: LibraryEntry }>()

  async function folders(): Promise<string[]> {
    try {
      const raw = JSON.parse(await readFile(configFile, "utf8")) as { folders?: unknown }
      return Array.isArray(raw.folders) ? raw.folders.filter((f): f is string => typeof f === "string" && !!f) : []
    } catch {
      return []
    }
  }

  async function places(): Promise<LibraryPlace[]> {
    const extra = (await folders()).map((p) => ({ path: p, label: baseName(p), local: false }))
    // A space whose folder is gone (moved, say) has no library here until it is added again.
    const shared = opts.spaces ? readSpaces().filter((s) => existsSync(s.dir)).map((s) => ({ path: path.join(s.dir, SPACE_LIBRARY), label: s.name, local: false, space: s.id, ...(s.readOnly ? { readOnly: true } : {}) })) : []
    return [{ path: localDir, label: baseName(localDir), local: true }, ...extra, ...shared]
  }

  const idOf = (place: LibraryPlace, rel: string) => (place.local ? `${LOCAL}${rel}` : place.space ? `${SPACE}${place.space}${SEP}${rel}` : `${FOLDER}${place.path}${SEP}${rel}`)

  /** The components in one library's top folder. */
  async function list(place: LibraryPlace): Promise<Found[]> {
    let top
    try {
      top = await readdir(place.path, { withFileTypes: true })
    } catch {
      return []
    }
    const out: Found[] = []
    for (const e of top.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (e.name.startsWith(".")) continue
      const at = path.join(place.path, e.name)
      if (e.isDirectory()) {
        let names: string[]
        try {
          names = (await readdir(at, { withFileTypes: true })).filter((c) => c.isFile()).map((c) => c.name)
        } catch {
          continue
        }
        const main = mainFileOf(e.name, names)
        if (main) out.push({ dir: at, at, name: e.name, main, place, rel: e.name })
      } else if (e.isFile() && (partExtOf(e.name) || asmExtOf(e.name))) {
        out.push({ dir: null, at, name: stripEnding(e.name), main: e.name, place, rel: e.name })
      }
    }
    return out
  }

  /** What `found` is. The entry comes from the cache while the files are as they were; the files, when asked for, are read from disk each time. */
  async function load(found: Found, withFiles: boolean): Promise<{ entry: LibraryEntry; files: LibraryFile[] | null; truncated: boolean } | null> {
    const own = found.dir ? await walk(found.dir) : { files: [{ path: found.main, abs: found.at, ...(await stat(found.at).then((s) => ({ size: s.size, mtimeMs: s.mtimeMs }), () => null) ?? { size: 0, mtimeMs: 0 }) }], truncated: false }
    const sig = own.files.map((f) => `${f.path}:${f.size}:${f.mtimeMs}`).join("|")
    const key = found.at
    const hit = cache.get(key)
    if (hit && hit.sig === sig && !withFiles) return { entry: hit.entry, files: null, truncated: own.truncated }
    const files: LibraryFile[] = []
    for (const f of own.files) {
      try {
        const b = await readFile(f.abs)
        files.push({ path: f.path, data: new Uint8Array(b.buffer, b.byteOffset, b.byteLength) })
      } catch {
        return null
      }
    }
    const entry = await describe(found.name, found.main, files, { id: idOf(found.place, found.rel), library: found.place.path })
    cache.set(key, { sig, entry })
    return { entry, files, truncated: own.truncated }
  }

  async function find(id: string): Promise<Found | null> {
    let place: LibraryPlace | undefined
    let rel: string
    if (id.startsWith(LOCAL)) {
      place = (await places())[0]
      rel = id.slice(LOCAL.length)
    } else if (id.startsWith(FOLDER) || id.startsWith(SPACE)) {
      const space = id.startsWith(SPACE)
      const body = id.slice(space ? SPACE.length : FOLDER.length)
      const cut = body.lastIndexOf(SEP)
      if (cut < 0) return null
      const root = body.slice(0, cut)
      place = (await places()).find((p) => (space ? p.space === root : !p.space && p.path === root))
      rel = body.slice(cut + SEP.length)
    } else return null
    if (!place || !rel || rel.includes("/") || rel.includes("\\") || rel.startsWith(".")) return null
    return (await list(place)).find((f) => f.rel === rel) ?? null
  }

  return {
    places,

    async search({ query, category }) {
      const wanted = category?.trim().toLowerCase()
      const out: LibraryEntry[] = []
      for (const place of await places()) {
        for (const found of await list(place)) {
          const got = await load(found, false)
          if (!got) continue
          if (wanted && (got.entry.category ?? "").toLowerCase() !== wanted) continue
          if (matches(got.entry, query)) out.push(got.entry)
        }
      }
      return out.sort((a, b) => a.title.localeCompare(b.title))
    },

    async get(id) {
      const found = await find(id)
      return found ? ((await load(found, false))?.entry ?? null) : null
    },

    async read(id): Promise<LibraryItem | null> {
      const found = await find(id)
      const got = found ? await load(found, true) : null
      if (!got?.files) return null
      return { entry: got.entry, files: got.files.filter((f) => f.path !== PREVIEW_FILE), ...(got.truncated ? { truncated: true } : {}) }
    },

    async preview(id) {
      const found = await find(id)
      if (!found?.dir) return null
      try {
        const b = await readFile(path.join(found.dir, PREVIEW_FILE))
        return new Uint8Array(b.buffer, b.byteOffset, b.byteLength)
      } catch {
        return null
      }
    },

    async save(input: LibrarySave): Promise<LibrarySaved> {
      const all = await places()
      const place = (input.place && all.find((p) => p.path === input.place)) || all[0]
      if (place.readOnly) throw new Error("read-only")
      await mkdir(place.path, { recursive: true })
      const taken = (await readdir(place.path)).map((n) => stripEnding(n))
      const dirName = freeName(copyName(input.name), taken)
      const ext = asmExtOf(input.main) ? ASM_EXT : PART_EXT
      const main = `${dirName}${ext}`
      const files = input.files.map((f) => (f.path === input.main ? { ...f, path: main } : f))
      // Written beside it and moved in, so a library being searched never sees half a component.
      const tmp = path.join(place.path, `.${dirName}.${process.pid}.tmp`)
      await rm(tmp, { recursive: true, force: true })
      try {
        for (const f of files) {
          const to = path.join(tmp, f.path)
          await mkdir(path.dirname(to), { recursive: true })
          await writeFile(to, f.data)
        }
        if (input.preview) await writeFile(path.join(tmp, PREVIEW_FILE), input.preview)
        await rename(tmp, path.join(place.path, dirName))
      } catch (e) {
        await rm(tmp, { recursive: true, force: true }).catch(() => {})
        throw e
      }
      const withPreview = input.preview ? [...files, { path: PREVIEW_FILE, data: input.preview }] : files
      const entry = await describe(dirName, main, withPreview, { id: idOf(place, dirName), library: place.path })
      // A space's library goes out to the space at once: the person chose to share it.
      const space = place.space ? readSpaces().find((s) => s.id === place.space) : undefined
      if (!space) return entry
      try {
        const r = await syncProject(space, SPACE_LIBRARY, { push: true, message: `${SPACE_LIBRARY}: ${entry.title}` })
        return { ...entry, pushed: { space: space.name, ok: r.ok, ...(r.ok ? {} : { why: r.why }) } }
      } catch (e) {
        return { ...entry, pushed: { space: space.name, ok: false, why: (e as Error).message } }
      }
    },

    async addFolder(folder) {
      const abs = path.resolve(folder)
      const s = await stat(abs).catch(() => null)
      if (!s?.isDirectory()) return false
      if (abs === localDir) return true
      const have = await folders()
      if (have.includes(abs)) return true
      await mkdir(home, { recursive: true })
      await writeFile(configFile, `${JSON.stringify({ folders: [...have, abs] }, null, 2)}\n`)
      return true
    },
  }
}

export const library: LibraryPort = libraryService({ spaces: true })
