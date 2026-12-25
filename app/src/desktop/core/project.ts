// A project is a folder: the assemblies and parts under it. A `turnery-project.json` at its top is
// optional and says which folder it is (the nearest one up from a file that has it), what it is called
// and which file opens first; without it the folder is guessed from what was opened. The engine scans
// the folder to fill the window's sidebar and `list_parts`.
import { z } from "zod"
import { ta } from "../../lib/agent-lang"
import { PartInfo } from "../../studio/info"
import type { Files } from "./engine"
import { PART_EXT, partExtOf } from "./protocol"
import { ASM_EXT, asmExtOf, PARAMS_EXT } from "./sources"

/** How deep, and how much, a scan looks: a project folder opened on a huge tree stays quick. */
export const SCAN_DEPTH = 8
export const SCAN_MAX_FILES = 2000
export const SCAN_MAX_DIRS = 3000
/** How far up from a part to look for the folder holding its assembly. */
export const ROOT_SEARCH = 3
/** The project's own file. Its name doesn't end in `.turnery.json`, so a scan never takes it for a part. */
export const PROJECT_MANIFEST = "turnery-project.json"
/** How many folders up a manifest is looked for. */
const MANIFEST_SEARCH = 40

/** What the manifest says; every field is optional and a field that isn't text is ignored. */
export type ProjectManifest = { name?: string; description?: string; entry?: string; cover?: string }

const Manifest = z.object({ name: z.string().max(120).optional().catch(undefined), description: z.string().max(2000).optional().catch(undefined), entry: z.string().max(300).optional().catch(undefined), cover: z.string().max(300).optional().catch(undefined) })

/** The manifest in `text`; null when it isn't a JSON object. */
export function parseManifest(text: string | null): ProjectManifest | null {
  if (text === null) return null
  try {
    const raw = JSON.parse(text) as unknown
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null
    const m = Manifest.parse(raw)
    return Object.fromEntries(Object.entries(m).flatMap(([k, v]) => (typeof v === "string" && v.trim() ? [[k, v.trim()]] : []))) as ProjectManifest
  } catch {
    return null
  }
}

export const manifestText = (m: ProjectManifest) => `${JSON.stringify(m, null, 2)}\n`

export type ProjectEntry = {
  /** Absolute, canonical: the same key as an open part's. */
  path: string
  /** File name without the ending. */
  name: string
  /** Folder relative to the project, "" at the top. */
  folder: string
  kind: "part" | "assembly"
  /** Features (parts) or components (assemblies); null when the file can't be read as a tree. */
  features: number | null
  /** The file's own part info, when it has some. */
  info?: PartInfo
}

/** `folders`: every folder found under the root (relative, "/" between levels), the empty ones too. `manifest`: turnery-project.json, when the folder has one. */
export type Scan = { root: string; entries: ProjectEntry[]; folders: string[]; truncated: boolean; manifest: ProjectManifest | null }

/** What a scan remembers per file, so unchanged files aren't read again. */
export type ScanCache = Map<string, { mtime: number; features: number | null; info?: PartInfo }>

export const isPartFile = (name: string) => partExtOf(name) !== null
export const isAssemblyFile = (name: string) => asmExtOf(name) !== null
export const baseName = (p: string) => p.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? p
export const dirName = (p: string) => p.replace(/[\\/]+$/, "").replace(/[\\/][^\\/]*$/, "") || "/"
export const stripEnding = (name: string) => name.replace(/\.(turnery|arbor)-asm\.json$|\.(turnery|arbor)\.json$|\.params\.json$/, "")
export const EXPORTS_DIR = "exports"
const join = (dir: string, name: string) => `${dir.replace(/[\\/]+$/, "")}/${name}`
const skip = (name: string) => name.startsWith(".") || name === "node_modules" || name === EXPORTS_DIR

/** Where exported files land by default: `<project>/exports` when inside a project, else `<docDir>/exports`. */
export function exportDirFor(docPath: string, projectRoot?: string | null) {
  const base = projectRoot && inside(projectRoot, docPath) ? projectRoot : dirName(docPath)
  return join(base, EXPORTS_DIR)
}

/** Default output path for an exported model, BOM or picture inside `exports/`. */
export function defaultExportPath(
  docPath: string,
  docName: string,
  format: "step" | "stl" | "3mf" | "py" | "json" | "bom" | "png" | "svg" | "turnery",
  projectRoot?: string | null,
) {
  const file = format === "bom" ? `${docName}-bom.md` : `${docName}.${format}`
  return join(exportDirFor(docPath, projectRoot), file)
}

/** `path` is `root` or inside it. */
export function inside(root: string, path: string) {
  const r = root.replace(/[\\/]+$/, "")
  return path === r || path.startsWith(`${r}/`)
}

/** `to` written relative to the folder `from` ("parts/a.turnery.json", "../pen.params.json"). */
export function relativePath(from: string, to: string) {
  const a = from.replace(/[\\/]+$/, "").split(/[\\/]/).filter(Boolean)
  const b = to.split(/[\\/]/).filter(Boolean)
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return [...a.slice(i).map(() => ".."), ...b.slice(i)].join("/") || "."
}

/**
 * A folder that may be a project: not the home folder or above it (scanning
 * those would wander through everything), not the file system's root.
 */
export function canBeRoot(dir: string, home?: string) {
  const d = dir.replace(/[\\/]+$/, "")
  if (!d || d === "/" || /^[A-Za-z]:$/.test(d)) return false
  if (home) {
    const h = home.replace(/[\\/]+$/, "")
    if (d === h || inside(d, h)) return false
  }
  return true
}

async function readManifestText(files: Files, dir: string): Promise<string | null> {
  try {
    return await files.read(join(dir, PROJECT_MANIFEST))
  } catch {
    // A folder this user can't read up the tree is not a project.
    return null
  }
}

/**
 * The nearest folder up from `path` (its own included) that holds a turnery-project.json, never the home
 * folder or anything above it: a manifest out there belongs to something else.
 */
export async function manifestRoot(files: Files, path: string, home?: string): Promise<string | null> {
  let d = dirName(path)
  for (let i = 0; i < MANIFEST_SEARCH; i++) {
    if (!canBeRoot(d, home)) return null
    if ((await readManifestText(files, d)) !== null) return d
    const up = dirName(d)
    if (up === d) return null
    d = up
  }
  return null
}

/**
 * The project a just-opened file belongs to: the folder of the nearest turnery-project.json up from it;
 * else the current one when the file is in it; an assembly's own folder; else the nearest folder up (at
 * most ROOT_SEARCH levels) holding an assembly; else the file's folder.
 */
export async function rootFor(files: Files, path: string, current: string | null, home?: string): Promise<string | null> {
  const declared = await manifestRoot(files, path, home)
  if (declared) return declared
  if (current && canBeRoot(current, home) && inside(current, path)) return current
  const dir = dirName(path)
  if (isAssemblyFile(path)) return canBeRoot(dir, home) ? dir : null
  if (files.list) {
    let d = dir
    for (let i = 0; i <= ROOT_SEARCH; i++) {
      if (!canBeRoot(d, home)) break
      const list = await files.list(d)
      if (list?.some((e) => !e.dir && isAssemblyFile(e.name))) return d
      const up = dirName(d)
      if (up === d) break
      d = up
    }
  }
  return canBeRoot(dir, home) ? dir : null
}

/** Every part and assembly under `root`, breadth first: shallow files before deep ones. */
export async function scanProject(files: Files, root: string, cache: ScanCache): Promise<Scan> {
  const entries: ProjectEntry[] = []
  const folders: string[] = []
  let truncated = false
  const manifest = parseManifest(await readManifestText(files, root))
  if (!files.list) return { root, entries, folders, truncated, manifest }
  let level = [root]
  let dirs = 0
  for (let depth = 0; depth <= SCAN_DEPTH && level.length; depth++) {
    const next: string[] = []
    for (const dir of level) {
      if (++dirs > SCAN_MAX_DIRS) {
        truncated = true
        break
      }
      const list = (await files.list(dir)) ?? []
      for (const e of [...list].sort((a, b) => a.name.localeCompare(b.name))) {
        if (skip(e.name)) continue
        const p = join(dir, e.name)
        if (e.dir) {
          folders.push(relativePath(root, p))
          if (depth < SCAN_DEPTH) next.push(p)
          continue
        }
        const kind = isAssemblyFile(e.name) ? "assembly" : isPartFile(e.name) ? "part" : null
        if (!kind) continue
        if (entries.length >= SCAN_MAX_FILES) {
          truncated = true
          continue
        }
        const path = files.canonical?.(p) ?? p
        const read = await readEntry(files, path, cache)
        entries.push({ path, name: stripEnding(e.name), folder: relativePath(root, dir) === "." ? "" : relativePath(root, dir), kind, features: read.features, ...(read.info ? { info: read.info } : {}) })
      }
    }
    level = next
  }
  return { root, entries, folders, truncated, manifest }
}

/** The file tree and Move to share the same destinations. Let a folder made in this session
 * accept its first file, but only while it still exists in the scan. */
export function visibleFolders(scan: Scan, created: ReadonlySet<string>): string[] {
  const keep = new Set(scan.entries.map((e) => e.folder))
  // Scans are breadth first. Going backwards keeps each ancestor of a visible folder in one pass.
  for (let i = scan.folders.length - 1; i >= 0; i--) {
    const folder = scan.folders[i]
    if (created.size && created.has(join(scan.root, folder))) keep.add(folder)
    const slash = folder.lastIndexOf("/")
    if (slash > 0 && keep.has(folder)) keep.add(folder.slice(0, slash))
  }
  return scan.folders.filter((folder) => keep.has(folder))
}

/** The file the manifest says opens first, if it names one that is in the scan. */
export function entryOf(scan: Scan): ProjectEntry | null {
  const want = scan.manifest?.entry?.trim().replace(/\\/g, "/").replace(/^\.\//, "")
  return (want && scan.entries.find((e) => relativePath(scan.root, e.path) === want)) || null
}

/** What a scan takes from a file: how many features it has and its part info (null / none when it can't be read as a tree). */
async function readEntry(files: Files, path: string, cache: ScanCache): Promise<{ features: number | null; info?: PartInfo }> {
  const st = await files.stat?.(path)
  const hit = cache.get(path)
  if (st && hit && hit.mtime === st.mtimeMs) return hit
  let features: number | null = null
  let info: PartInfo | undefined
  try {
    const text = await files.read(path)
    const tree = text === null ? null : (JSON.parse(text) as { features?: unknown; info?: unknown })
    features = Array.isArray(tree?.features) ? tree.features.length : null
    const parsed = PartInfo.safeParse(tree?.info)
    if (parsed.success && parsed.data) info = parsed.data
  } catch {
    features = null
  }
  const read = { features, ...(info ? { info } : {}) }
  if (st) cache.set(path, { mtime: st.mtimeMs, ...read })
  return read
}

/**
 * The skeleton of a new project: an empty assembly that uses an empty parameter file, the manifest that
 * names it, and a .gitignore (exports are rebuilt from the models; `.turnery/` is Turnery's own state).
 */
export function projectSkeleton(root: string, about: { title?: string; brief?: string } = {}) {
  const name = baseName(root)
  const params = `${name}${PARAMS_EXT}`
  const assembly = `${name}${ASM_EXT}`
  return {
    assembly: join(root, assembly),
    params: join(root, params),
    manifest: join(root, PROJECT_MANIFEST),
    gitignore: join(root, ".gitignore"),
    assemblyText: `${JSON.stringify({ uses: params, params: {}, features: [] }, null, 2)}\n`,
    paramsText: `${JSON.stringify({ params: {} }, null, 2)}\n`,
    manifestText: manifestText({ name: about.title?.trim() || name, ...(about.brief?.trim() ? { description: about.brief.trim() } : {}), entry: assembly }),
    gitignoreText: `${[
      ta("# 导出的文件可以从模型重新生成，不用进版本库", "# Exported files can be made again from the models"),
      `${EXPORTS_DIR}/`,
      ta("# Turnery 自己的本机状态（版本历史、缓存）", "# Turnery's own state on this machine (version history, caches)"),
      ".turnery/",
    ].join("\n")}\n`,
  }
}

/** A part's file name from what the person typed: no slashes, no ending, nothing the file system dislikes. */
export function partFileName(name: string) {
  const n = name
    .trim()
    .replace(/\.turnery\.json$/, "")
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/^\.+/, "")
  return n ? `${n}${PART_EXT}` : null
}
