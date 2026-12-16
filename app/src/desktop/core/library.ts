// The component library: parts and assemblies kept to be used again in other projects. A component is a
// folder (its entry file and what the entry reads) or one model file. What the engine needs from whatever
// keeps them is `LibraryPort` (the desktop app keeps them in folders, desktop/src/engine/library.ts); this
// module holds what both sides share: how a component's entry file is found, which files make one, the
// hash that tells versions apart, and the standard parts that sit in the library as a shelf of their own.
// The website's workbench has no library.
import { z } from "zod"
import { ta } from "../../lib/agent-lang"
import { displayName, Tree, type Feature } from "../../studio/dsl"
import { FASTENER_TYPES, SCREW_HEADS, SCREW_LENGTHS, INSERT, designation, type FastenerSpec, type FastenerType } from "../../studio/fasteners"
import { SCREW_SIZES } from "../../studio/holes"
import { applyInfo, PartInfo, withInfo, type InfoChange } from "../../studio/info"
import { newerFormat, treeFileText, withoutHeader } from "../../studio/format"
import type { Files } from "./engine"
import { baseName, dirName, inside, relativePath, stripEnding } from "./project"
import { partExtOf } from "./protocol"
import { folderName } from "./package"
import { ASM_EXT, asmExtOf, besides, SharedFile } from "./sources"
import { dependencies } from "./version-tools"
import { retargetTree } from "./relocate"

/** One file of a component, its path relative to the component's folder (slashes). */
export type LibraryFile = { path: string; data: Uint8Array }

/** What the library tells about a component without handing over its files. */
export type LibraryEntry = {
  /** Stable across machines for the local library (`local:<folder>`), else names the folder it is in. */
  id: string
  /** The folder (or file) name: what a copy in a project is called. */
  name: string
  /** `info.title`, else the name. */
  title: string
  category?: string
  partNumber?: string
  tags: string[]
  description?: string
  kind: "part" | "assembly"
  /** The entry file inside the component (relative). */
  main: string
  /** Of every file but the picture: tells one version from another. */
  hash: string
  /** There is a preview picture. */
  preview: boolean
  /** Which library it is in: its folder. */
  library: string
}

/** `truncated`: the component has more files or deeper folders than the library reads, so `files` is not all of it. */
export type LibraryItem = { entry: LibraryEntry; files: LibraryFile[]; truncated?: boolean }

/**
 * A place components are kept: the local library, a folder the person added, or a shared space's library
 * (#177: `space`, its owner/repo; `readOnly`: components are taken from it, none saved).
 */
export type LibraryPlace = { path: string; label: string; local: boolean; space?: string; readOnly?: boolean }

/** A save to a shared space's library goes out to the space at once: whether it did, and why not. */
export type LibrarySaved = LibraryEntry & { pushed?: { space: string; ok: boolean; why?: string } }

export type LibrarySave = {
  /** What to call it: the folder, and the entry file's name. A taken name gets a number. */
  name: string
  /** The entry file's path in `files`. */
  main: string
  files: LibraryFile[]
  preview?: Uint8Array | null
  /** Which library (its path); none: the local one. */
  place?: string
}

export interface LibraryPort {
  /** Components whose title, part number, category, tags, description or name contain `query` (every word of it), in `category` when given. */
  search(q: { query?: string; category?: string }): Promise<LibraryEntry[]>
  get(id: string): Promise<LibraryEntry | null>
  read(id: string): Promise<LibraryItem | null>
  /** The preview picture (PNG), when it has one. */
  preview(id: string): Promise<Uint8Array | null>
  save(input: LibrarySave): Promise<LibrarySaved>
  places(): Promise<LibraryPlace[]>
  /** Add a folder to look in; false when it isn't a folder. */
  addFolder(path: string): Promise<boolean>
}

export const PREVIEW_FILE = "preview.png"
/** What a copy in a project says about where it came from (package.ts ORIGIN). */
const ORIGIN_FILE = ".turnery-origin.json"
/** Not part of a component's version: a picture made from it, and where a copy says it came from. */
const NOT_VERSIONED = new Set([PREVIEW_FILE, ORIGIN_FILE])
/** A component is at most this many files. */
export const COMPONENT_MAX_FILES = 200

const isModelName = (name: string) => partExtOf(name) !== null || asmExtOf(name) !== null

/** The model file a component starts from, among the files at the top of its folder: the one named like the folder, else the only one. */
export function mainFileOf(folder: string, names: string[]): string | null {
  const models = names.filter(isModelName)
  const same = models.find((n) => stripEnding(n) === folder)
  if (same) return same
  return models.length === 1 ? models[0] : null
}

/** Files of a component, in the order the hash reads them. */
const byPath = (a: { path: string }, b: { path: string }) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)

/** sha256 of the component's files (not the picture or the origin note), by path order: the same files give the same hash anywhere. */
export async function contentHash(files: LibraryFile[]): Promise<string> {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  for (const f of [...files].filter((f) => !NOT_VERSIONED.has(f.path)).sort(byPath)) {
    chunks.push(enc.encode(`${f.path}\0${f.data.byteLength}\0`), f.data)
  }
  const all = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0))
  let at = 0
  for (const c of chunks) {
    all.set(c, at)
    at += c.byteLength
  }
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", all))
  return [...digest].map((b) => b.toString(16).padStart(2, "0")).join("")
}

/** The part info an entry file carries (loosely read: a library of files from elsewhere may hold anything). */
export function infoOfText(text: string): PartInfo | undefined {
  try {
    const raw = JSON.parse(text) as { info?: unknown }
    const parsed = PartInfo.safeParse(raw?.info)
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

/** A library entry from the files of a component (`id` and `library` are the keeper's). */
export async function describe(name: string, main: string, files: LibraryFile[], where: { id: string; library: string }): Promise<LibraryEntry> {
  const entry = files.find((f) => f.path === main)
  const info = entry ? infoOfText(new TextDecoder().decode(entry.data)) : undefined
  return {
    id: where.id,
    name,
    title: info?.title?.trim() || name,
    ...(info?.category ? { category: info.category } : {}),
    ...(info?.partNumber ? { partNumber: info.partNumber } : {}),
    tags: info?.tags ?? [],
    ...(info?.description ? { description: info.description } : {}),
    kind: asmExtOf(main) ? "assembly" : "part",
    main,
    hash: await contentHash(files),
    preview: files.some((f) => f.path === PREVIEW_FILE),
    library: where.library,
  }
}

/** Whether every word of `query` is in `text` (any case); a blank query matches anything. */
export function matchesText(text: string, query?: string): boolean {
  const words = (query ?? "").toLowerCase().split(/\s+/).filter(Boolean)
  const hay = text.toLowerCase()
  return words.every((w) => hay.includes(w))
}

/** Whether `entry` matches a search: every word of the query is somewhere in its title, name, part number, category, tags or description. */
export function matches(entry: LibraryEntry, query?: string): boolean {
  return matchesText([entry.title, entry.name, entry.partNumber, entry.category, entry.description, ...entry.tags].filter(Boolean).join("\n"), query)
}

// ---------------------------------------------------------------- gathering a component from a project

type Source = { abs: string; rel: string; bytes: Uint8Array; tree?: Tree }

/**
 * The files that make the model at `entry` (an absolute path) a component: the entry itself under
 * `name`, and what it reads (parts, STEP files) in the same places relative to it. A file from outside the
 * entry's folder goes under `ext/`. Shared parameters are written into each file that used them, so a
 * component carries everything it needs and nothing of the project's. Every reference in it is relative to the
 * file that holds it, however the project wrote it. `info`: fields to put in the entry's own (null clears one).
 * Throws a message for the person when something can't be read or is from a newer format.
 */
export async function gatherComponent(
  files: Pick<Files, "read" | "readBytes">,
  entry: string,
  name: string,
  info?: InfoChange,
): Promise<{ main: string; files: LibraryFile[] }> {
  const ext = asmExtOf(entry) ? ASM_EXT : ".turnery.json"
  const main = `${name}${ext}`
  const home = dirName(entry)
  const taken = new Set<string>([main])
  const placed = new Map<string, string>([[entry, main]])
  const place = (abs: string) => {
    let rel = placed.get(abs)
    if (rel) return rel
    rel = abs.startsWith(`${home}/`) ? abs.slice(home.length + 1) : `ext/${baseName(abs)}`
    for (let n = 2; taken.has(rel); n++) rel = `${rel.replace(/(\.[^./]*)?$/, (e) => `-${n}${e}`)}`
    taken.add(rel)
    placed.set(abs, rel)
    return rel
  }
  const bad = (zh: string, en: string) => new Error(ta(zh, en))
  const found: Source[] = []
  const queue = [entry]
  const seen = new Set<string>()
  while (queue.length) {
    const abs = queue.shift()!
    if (seen.has(abs)) continue
    seen.add(abs)
    const bytes = await files.readBytes?.(abs)
    if (!bytes) throw bad(`读不到 ${abs}`, `Can’t read ${abs}`)
    const rel = place(abs)
    if (!isModelName(abs)) {
      found.push({ abs, rel, bytes })
      continue
    }
    let raw: unknown
    try {
      raw = JSON.parse(new TextDecoder().decode(bytes))
    } catch {
      throw bad(`${baseName(abs)} 不是合法的 JSON`, `${baseName(abs)} is not valid JSON`)
    }
    const newer = newerFormat(raw)
    if (newer) throw new Error(`${baseName(abs)}: ${newer}`)
    const parsed = Tree.safeParse(withoutHeader(raw))
    if (!parsed.success) throw bad(`${baseName(abs)} 不是合法的特征树`, `${baseName(abs)} is not a valid feature tree`)
    found.push({ abs, rel, bytes, tree: parsed.data })
    for (const f of parsed.data.features) {
      const file = (f as { file?: unknown }).file
      if ((f.op === "component" || f.op === "import") && typeof file === "string" && file.trim()) queue.push(besides(abs, file))
    }
    if (found.length > COMPONENT_MAX_FILES) throw bad(`这个元件超过 ${COMPONENT_MAX_FILES} 个文件`, `This component is more than ${COMPONENT_MAX_FILES} files`)
  }
  // Where each file lands, as absolute paths in a folder of its own, for the references to be worked out again.
  const base = "/component"
  const where = new Map(found.map((s) => [s.abs, `${base}/${s.rel}`]))
  const out: LibraryFile[] = []
  for (const s of found) {
    if (!s.tree) {
      out.push({ path: s.rel, data: s.bytes })
      continue
    }
    let tree = s.tree
    if (tree.uses) {
      const shared = await readShared(files, besides(s.abs, tree.uses), tree.uses)
      const { uses: _uses, ...rest } = tree
      void _uses
      // The shared file's values win over the part's own, as in a build.
      tree = { ...rest, params: { ...tree.params, ...shared.params }, ...(Object.keys({ ...(tree.paramNotes ?? {}), ...(shared.paramNotes ?? {}) }).length ? { paramNotes: { ...(tree.paramNotes ?? {}), ...(shared.paramNotes ?? {}) } } : {}) }
    }
    const to = where.get(s.abs)!
    const relative = relativeRefs(tree, s.abs)
    tree = retargetTree(relative, s.abs, to, (p) => where.get(p) ?? p)?.tree ?? relative
    if (s.abs === entry && info) tree = withInfo(tree, applyInfo(tree.info, info))
    out.push({ path: s.rel, data: new TextEncoder().encode(treeFileText(tree)) })
  }
  return { main, files: out }
}

async function readShared(files: Pick<Files, "read">, abs: string, name: string): Promise<SharedFile> {
  const text = await files.read(abs)
  if (text === null) throw new Error(ta(`读不到共享参数文件 ${name}（${abs}）`, `Can’t read the shared parameter file ${name} (${abs})`))
  try {
    const raw = JSON.parse(text) as unknown
    const newer = newerFormat(raw)
    if (newer) throw new Error(`${name}: ${newer}`)
    return SharedFile.parse(withoutHeader(raw))
  } catch (e) {
    if (e instanceof Error && e.message.startsWith(`${name}:`)) throw e
    throw new Error(ta(`共享参数文件 ${name} 格式不对`, `The shared parameter file ${name} has the wrong format`))
  }
}

/**
 * `tree` with the files it names written relative to itself: a retarget keeps a reference in the style it
 * was written (an absolute one stays absolute), and a component's folder has no place of its own on disk.
 */
function relativeRefs(tree: Tree, own: string): Tree {
  const from = dirName(own)
  let changed = false
  const features = tree.features.map((f) => {
    const file = (f as { file?: unknown }).file
    if ((f.op !== "component" && f.op !== "import") || typeof file !== "string" || !/^([A-Za-z]:)?[\\/]/.test(file.trim())) return f
    changed = true
    return { ...f, file: relativePath(from, besides(own, file)) }
  })
  return changed ? { ...tree, features } : tree
}

// ---------------------------------------------------------------- the copy in a project

/** Where components copied from a library go, under the project. */
export const LIB_DIR = "lib"

/** The copy's folder under the project (`lib/<name>`) that a component file at `abs` is in; null when it isn't in one. */
export function libFolderOf(root: string, abs: string): string | null {
  const rel = relativePath(root, abs)
  const parts = rel.split("/")
  return parts[0] === LIB_DIR && parts.length >= 3 ? `${root}/${parts[0]}/${parts[1]}` : null
}

/** The files under a folder (recursively, as `LibraryFile`s relative to it), within the component size limit. */
export async function readFolder(files: Pick<Files, "list" | "readBytes">, dir: string): Promise<LibraryFile[]> {
  const out: LibraryFile[] = []
  const walk = async (abs: string, rel: string, depth: number) => {
    const list = (await files.list?.(abs)) ?? []
    for (const e of [...list].sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (out.length > COMPONENT_MAX_FILES) return
      const childRel = rel ? `${rel}/${e.name}` : e.name
      if (e.dir) {
        if (depth < 6 && !e.name.startsWith(".")) await walk(`${abs}/${e.name}`, childRel, depth + 1)
      } else {
        const data = await files.readBytes?.(`${abs}/${e.name}`)
        if (data) out.push({ path: childRel, data })
      }
    }
  }
  await walk(dir, "", 0)
  return out
}

/**
 * What a component's entry file needs that its files don't hold: every file a model names (parts, STEP
 * files, shared parameters), followed from the entry. A name that leads out of the component counts as missing.
 * A name that differs from the file's only in case counts as there: the disks a library is kept on (macOS,
 * Windows) read it that way, and the model builds.
 */
export function missingFiles(main: string, files: LibraryFile[]): string[] {
  const home = "/component"
  const exact = new Map(files.map((f) => [f.path, f.data]))
  const folded = new Map(files.map((f) => [f.path.toLowerCase(), f.data]))
  const have = { get: (rel: string) => exact.get(rel) ?? folded.get(rel.toLowerCase()) }
  const missing: string[] = []
  const seen = new Set<string>()
  const queue = [main]
  while (queue.length) {
    const rel = queue.shift()!
    if (seen.has(rel)) continue
    seen.add(rel)
    const data = have.get(rel)
    if (!data) {
      missing.push(rel)
      continue
    }
    const tree = isModelName(rel) ? treeOf(data) : null
    if (!tree) continue
    for (const dep of dependencies(tree, `${home}/${rel}`)) {
      if (inside(home, dep)) queue.push(dep.slice(home.length + 1))
      else if (!seen.has(dep)) {
        seen.add(dep)
        missing.push(dep)
      }
    }
  }
  return missing
}

/** A name for a copy that is not taken: `name`, `name-2`, `name-3`. */
export function freeName(name: string, taken: Iterable<string>): string {
  const used = new Set([...taken].map((n) => n.toLowerCase()))
  let out = name
  for (let n = 2; used.has(out.toLowerCase()); n++) out = `${name}-${n}`
  return out
}

/** The tree in a model file's bytes; null when it isn't one. */
function treeOf(data: Uint8Array): Tree | null {
  try {
    const raw = JSON.parse(new TextDecoder().decode(data)) as unknown
    const parsed = Tree.safeParse(withoutHeader(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const equalBytes = (a: Uint8Array, b: Uint8Array) => a.byteLength === b.byteLength && a.every((x, i) => x === b[i])

/**
 * What differs between the copy in a project (`mine`) and the library's version (`theirs`), as lines to
 * read: the files added, gone or changed, and for each changed model its parameters and steps. Parameters
 * are listed as 「项目里 → 库里」; a step (matched by id) only by what changed in it, not how.
 */
export function componentDiff(mine: LibraryFile[], theirs: LibraryFile[]): string[] {
  const out: string[] = []
  const had = new Map(mine.filter((f) => !NOT_VERSIONED.has(f.path)).map((f) => [f.path, f.data]))
  const has = new Map(theirs.filter((f) => !NOT_VERSIONED.has(f.path)).map((f) => [f.path, f.data]))
  const sep = ta("、", ", ")
  const added = [...has.keys()].filter((p) => !had.has(p))
  const gone = [...had.keys()].filter((p) => !has.has(p))
  const changed = [...has].filter(([p, d]) => had.has(p) && !equalBytes(had.get(p)!, d)).map(([p]) => p)
  if (added.length) out.push(ta(`库里新增的文件：${added.join(sep)}`, `Files new in the library: ${added.join(sep)}`))
  if (gone.length) out.push(ta(`库里去掉的文件：${gone.join(sep)}`, `Files gone from the library: ${gone.join(sep)}`))
  for (const p of changed) {
    const before = out.length
    const a = treeOf(had.get(p)!)
    const b = treeOf(has.get(p)!)
    const at = changed.length > 1 || added.length || gone.length ? `${baseName(p)}${ta("：", ": ")}` : ""
    if (!a || !b) {
      out.push(`${at}${ta("内容不同", "differs")}`)
      continue
    }
    for (const k of new Set([...Object.keys(a.params), ...Object.keys(b.params)])) {
      if (a.params[k] === b.params[k]) continue
      out.push(`${at}${ta(`参数 ${k}：项目里 ${a.params[k] ?? "没有"}，库里 ${b.params[k] ?? "没有"}`, `parameter ${k}: ${a.params[k] ?? "none"} in the project, ${b.params[k] ?? "none"} in the library`)}`)
    }
    const was = new Map(a.features.map((f) => [f.id, f]))
    const is = new Map(b.features.map((f) => [f.id, f]))
    const name = (t: Tree, f: Feature) => displayName(t, f)
    for (const f of a.features) if (!is.has(f.id)) out.push(`${at}${ta(`库里去掉了「${name(a, f)}」`, `“${name(a, f)}” is gone in the library`)}`)
    for (const f of b.features) {
      const old = was.get(f.id)
      if (!old) out.push(`${at}${ta(`库里新增了「${name(b, f)}」`, `“${name(b, f)}” is new in the library`)}`)
      else if (!same({ ...old, intent: undefined }, { ...f, intent: undefined })) out.push(`${at}${ta(`「${name(b, f)}」有改动`, `“${name(b, f)}” changed`)}`)
    }
    // The order builds in order: the same steps in another order are a different model.
    const order = (t: Tree, other: Tree) => t.features.map((f) => f.id).filter((id) => other.features.some((g) => g.id === id))
    if (!same(order(a, b), order(b, a))) out.push(`${at}${ta("步骤的先后顺序有改动", "the order of the steps changed")}`)
    if (!same(a.info, b.info)) out.push(`${at}${ta("零件信息有改动", "part info changed")}`)
    // Bytes differ and nothing above says how: the person still hears there is a change.
    if (out.length === before) out.push(`${at}${ta("内容有改动", "content changed")}`)
  }
  return out
}

// ---------------------------------------------------------------- standard parts

/** The shelf standard parts are shown on, beside the categories components bring. */
export const STANDARD = "standard"

export const STANDARD_TYPE_NAMES: Record<FastenerType, { zh: string; en: string }> = {
  screw: { zh: "螺钉", en: "Screws" },
  nut: { zh: "六角螺母", en: "Hex nuts" },
  washer: { zh: "平垫圈", en: "Plain washers" },
  insert: { zh: "热熔螺母", en: "Heat-set inserts" },
}

export type StandardKind = { id: string; type: FastenerType; sizes: string[]; heads: readonly string[]; lengths: readonly number[] }

/** The ids of standard parts look like `std:screw`. */
export const standardId = (type: FastenerType) => `std:${type}`
export const standardTypeOf = (id: string): FastenerType | null => {
  const type = id.startsWith("std:") ? id.slice(4) : ""
  return (FASTENER_TYPES as readonly string[]).includes(type) ? (type as FastenerType) : null
}

/** What can be chosen of each standard part: its sizes, and for screws the heads and lengths. */
export function standardKinds(): StandardKind[] {
  return FASTENER_TYPES.map((type) => ({
    id: standardId(type),
    type,
    sizes: SCREW_SIZES.filter((s) => (type === "insert" ? INSERT[s] : true)),
    heads: type === "screw" ? SCREW_HEADS : [],
    lengths: type === "screw" ? SCREW_LENGTHS.filter((l) => l <= 60) : [],
  }))
}

/** What `library_insert` takes for a standard part. */
export const StandardChoice = z.object({
  size: z.enum(SCREW_SIZES),
  head: z.enum(SCREW_HEADS).optional(),
  length: z.number().positive().optional(),
})
export type StandardChoice = z.infer<typeof StandardChoice>

/** The spec for a standard part and its name in the BOM; throws what is wrong with the choice (a size the part doesn't come in, a screw without a length). */
export function standardSpec(type: FastenerType, choice: StandardChoice | undefined): { spec: FastenerSpec; name: string } {
  if (!choice) throw new Error(ta("标准件要写 standard：size（如 M3），螺钉还要 length，可选 head。", "A standard part needs standard: size (e.g. M3); a screw also needs length, and may have head."))
  const spec: FastenerSpec = { type, size: choice.size, ...(type === "screw" ? { head: choice.head ?? "socket", length: choice.length } : {}) }
  return { spec, name: designation(spec).name }
}

/** The folder name for a component of this title: no slashes, nothing hidden. */
export const copyName = (title: string) => folderName(title)

/** What the window's list shows: a component, or a kind of standard part (with what can be chosen of it). */
export type LibraryListItem = Pick<LibraryEntry, "id" | "name" | "title" | "category" | "partNumber" | "tags" | "description" | "preview"> & {
  kind: "part" | "assembly" | "standard"
  /** The library's folder; none for a standard part. */
  library?: string
  standard?: StandardKind
}
export type LibraryList = { items: LibraryListItem[]; categories: string[]; places: LibraryPlace[] }

/** A component of the open assembly that came from the library: its copy under `dir`, and where it stands against the library. */
export type LibraryStatus = { items: { name: string; file: string; id: string; dir: string; /** The library has a newer version. */ outdated: boolean; /** The library no longer has it. */ missing: boolean }[] }

/**
 * What updating a copy would change (library_update without `apply`). `token`: what the person looked at; apply
 * must carry it, so an update never goes through on a library or copy that is not the one shown.
 */
export type LibraryChanges = {
  dir: string
  title: string
  lines: string[]
  /** The copy in the project was changed since it was copied: updating overwrites that. */
  modified: boolean
  same: boolean
  token: string
  /** Why the copy can't be updated at all. */
  blocked?: string
  /** Set on an apply that was turned down because the library or the copy changed since `token`; the rest is the new look. */
  stale?: string
}
