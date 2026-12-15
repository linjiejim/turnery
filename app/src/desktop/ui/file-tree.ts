// The project's files as the rows of a tree: real folders; in each level the assemblies come first, then the folders, then the parts and other files.
// Pure, so the order, what a search keeps and what is folded can be tested without a window.
import type { ProjectFile } from "../core/protocol"

/** The folder archived files go to (the project root's own `archive/`): last among the folders, folded to begin with. */
export const ARCHIVE = "archive"

export type TreeRow =
  | { kind: "folder"; key: string; path: string; name: string; depth: number; open: boolean; count: number }
  | { kind: "file"; key: string; file: ProjectFile; depth: number }
  /** The field a new folder's name is typed in, inside `parent`. */
  | { kind: "new"; key: string; parent: string; depth: number }

type Node = { path: string; name: string; folders: Node[]; files: ProjectFile[]; count: number }

const parentOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), 0))
const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1)
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })

/** A folder is open unless the person folded it: the first level and below is, the archive and the deeper levels are not. */
export function defaultOpen(path: string) {
  return !path.includes("/") && path !== ARCHIVE && path !== "归档"
}

export type TreeOptions = {
  /** Folders with this state said; the others take `defaultOpen`. */
  open?: Readonly<Record<string, boolean>>
  /** A search: only what matches stays, and every folder holding a match is open. */
  match?: (file: ProjectFile) => boolean
  matchFolder?: (path: string, name: string) => boolean
  /** A folder being made in this folder ("" for the top). */
  creating?: string | null
}

/**
 * The rows to draw. `folders` are the project's folders (relative paths), the empty ones too; a file's
 * own folder is there even when `folders` leaves it out.
 */
export function buildTree(files: readonly ProjectFile[], folders: readonly string[], opts: TreeOptions = {}): TreeRow[] {
  const searching = Boolean(opts.match)
  const nodes = new Map<string, Node>()
  const node = (path: string): Node => {
    let n = nodes.get(path)
    if (n) return n
    n = { path, name: nameOf(path), folders: [], files: [], count: 0 }
    nodes.set(path, n)
    if (path) node(parentOf(path)).folders.push(n)
    return n
  }
  node("")
  for (const f of folders) if (f) node(f)
  // Under a folder the search matched by name, everything shows.
  const everything = (path: string): boolean => Boolean(path) && (Boolean(opts.matchFolder?.(path, nameOf(path))) || everything(parentOf(path)))
  for (const f of files) {
    if (searching && !everything(f.folder) && !opts.match!(f)) continue
    const n = node(f.folder)
    n.files.push(f)
  }
  const total = (n: Node): number => (n.count = n.files.length + n.folders.reduce((s, c) => s + total(c), 0))
  total(nodes.get("")!)

  const rows: TreeRow[] = []
  const emit = (n: Node, depth: number) => {
    const sorted = [...n.files].sort((a, b) => byName(a.name, b.name))
    for (const f of sorted) if (f.kind === "assembly") rows.push({ kind: "file", key: `f:${f.path}`, file: f, depth })
    const sub = [...n.folders]
      .filter((c) => !searching || c.count > 0 || everything(c.path))
      .sort((a, b) => (a.path === ARCHIVE ? 1 : b.path === ARCHIVE ? -1 : byName(a.name, b.name)))
    for (const c of sub) {
      const open = searching ? true : (opts.open?.[c.path] ?? defaultOpen(c.path)) || opts.creating === c.path
      rows.push({ kind: "folder", key: `d:${c.path}`, path: c.path, name: c.name, depth, open, count: c.count })
      if (open) emit(c, depth + 1)
    }
    if (opts.creating === n.path) rows.push({ kind: "new", key: `new:${n.path}`, parent: n.path, depth })
    for (const f of sorted) if (f.kind !== "assembly") rows.push({ kind: "file", key: `f:${f.path}`, file: f, depth })
  }
  emit(nodes.get("")!, 0)
  return rows
}

/** `path` as the project's `move_file` wants a target folder: relative to `root` ("" is the root itself); a path outside it stays as it is. */
export function relativeTo(root: string | null, path: string) {
  if (!root) return path
  if (path === root) return ""
  return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path
}

/** `path` is `folder` or inside it (relative paths, "" is the top). */
export const within = (folder: string, path: string) => folder === "" || path === folder || path.startsWith(`${folder}/`)

/**
 * Whether dropping `moving` (files by their folder, folders by their path) on `target` would change
 * something and be allowed: a folder doesn't go into itself or its own folders, and what is in the
 * target already stays where it is.
 */
export function canDropOn(target: string, moving: { path: string; folder: boolean; parent: string }[]) {
  if (!moving.length) return false
  if (moving.some((m) => m.folder && within(m.path, target))) return false
  return moving.some((m) => m.parent !== target)
}

/** Every folder a thing can be moved to (relative), the top as "": what the 「移到…」 list offers. */
export function targetFolders(folders: readonly string[], files: readonly ProjectFile[]) {
  const all = new Set<string>([""])
  for (const p of [...folders, ...files.map((f) => f.folder)]) {
    for (let at = p; at; at = parentOf(at)) all.add(at)
  }
  return [...all].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : a === ARCHIVE ? 1 : b === ARCHIVE ? -1 : byName(a, b)))
}
