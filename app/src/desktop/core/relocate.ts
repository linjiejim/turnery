// Files that change place: what in a part, an assembly or a shared parameter file points at another file
// (`uses`, a component's `file`, an import's `file`) is worked out again from where each of the two ends up.
// Pure: the engine (engine.ts `relocate`) reads and writes the files.
import { componentName, type Feature, type Tree } from "../../studio/dsl"
import { newerFormat } from "../../studio/format"
import { dirName, relativePath } from "./project"
import { renameInAssembly } from "./rename"
import { besides } from "./sources"

/** One file or folder going from `from` to `to` (absolute, canonical). */
export type Move = { from: string; to: string }

/** Where a path ends up: itself, or under a moved folder, or the moved file. */
export function pathMapper(moves: Move[]) {
  const ordered = [...moves].sort((a, b) => b.from.length - a.from.length)
  return (p: string) => {
    for (const m of ordered) {
      if (p === m.from) return m.to
      if (p.startsWith(`${m.from}/`)) return m.to + p.slice(m.from.length)
    }
    return p
  }
}

const isAbsolute = (f: string) => /^([A-Za-z]:)?\//.test(f.trim().replace(/\\/g, "/"))

/** `raw`, written in the file now at `oldOwn` and going to `newOwn`, as it has to read afterwards; null when it already does. */
function newRef(raw: string, oldOwn: string, newOwn: string, map: (p: string) => string) {
  const target = map(besides(oldOwn, raw))
  if (besides(newOwn, raw) === target) return null
  return isAbsolute(raw) ? target : relativePath(dirName(newOwn), target)
}

type Component = Extract<Feature, { op: "component" }>
type Imported = Extract<Feature, { op: "import" }>

/** A tree with its references worked out again, and the parts that went by a file's name, which now has another one. */
export type Retargeted = { tree: Tree; renamed: [from: string, to: string][]; /** A name a renamed part would share with another part. */ clash?: string }

/**
 * `tree` (the file at `oldOwn`, to be at `newOwn`) with every file it names written for where that file
 * and this one end up. A component without a `name` of its own is called after its file, so a file that
 * changes its name changes the component's: `renamed` lists those, for the mates, checks and notes that name them.
 * Null when nothing in it changes.
 */
export function retargetTree(tree: Tree, oldOwn: string, newOwn: string, map: (p: string) => string): Retargeted | null {
  let changed = false
  const renamed: [string, string][] = []
  const takers = new Set<Feature>()
  let out = tree
  // A file in the project may be damaged anywhere: what is not the type it should be is left as it is, not thrown over.
  if (typeof tree.uses === "string" && tree.uses) {
    const uses = newRef(tree.uses, oldOwn, newOwn, map)
    if (uses !== null) {
      out = { ...out, uses }
      changed = true
    }
  }
  const features = tree.features.map((f) => {
    if (!f || typeof f !== "object" || (f.op !== "component" && f.op !== "import")) return f
    const file = (f as Component | Imported).file
    if (typeof file !== "string" || !file) return f
    const next = newRef(file, oldOwn, newOwn, map)
    if (next === null) return f
    changed = true
    if (f.op === "component" && !f.name) {
      const was = componentName({ file })
      const now = componentName({ file: next })
      if (was !== now && !renamed.some(([a]) => a === was)) renamed.push([was, now])
      if (was !== now) takers.add(f)
    }
    const moved = { ...f, file: next }
    if (takers.has(f)) takers.add(moved)
    return moved
  })
  if (!changed) return null
  // Where the parts went by the file's name, the mates and checks that name them follow.
  const named = renamed.reduce((t, [was, now]) => renameInAssembly(t, was, now, () => null), features.some((f, i) => f !== tree.features[i]) ? { ...out, features } : out)
  const clash = renamed.map(([, now]) => now).find((now) => features.some((f) => f?.op === "component" && !takers.has(f) && componentName(f) === now))
  return { tree: named, renamed, ...(clash ? { clash } : {}) }
}

/** What retargeting a file's text comes to: not a feature tree, from a newer format (it must not be written), nothing to change, or the text to write. */
export type Retargeting = { kind: "invalid" } | { kind: "unwritable"; why: string } | { kind: "newer"; why: string } | { kind: "same" } | ({ kind: "changed" } & Retargeted & { text: string })

/** The file's text with its references retargeted, as written back. */
export function retargetFile(text: string, oldOwn: string, newOwn: string, map: (p: string) => string): Retargeting {
  let raw: Tree
  try {
    raw = JSON.parse(text) as Tree
  } catch {
    return { kind: "invalid" }
  }
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.features)) return { kind: "invalid" }
  let next: Retargeted | null
  try {
    next = retargetTree(raw, oldOwn, newOwn, map)
  } catch (e) {
    // It names files but is damaged where the new names have to go: not rewritten, and the caller says so
    // (silently skipping it would leave it pointing at what is gone). Without such names there is nothing to lose.
    const names = (raw.features as unknown[]).some((f) => typeof (f as { file?: unknown } | null)?.file === "string") || typeof raw.uses === "string"
    return names ? { kind: "unwritable", why: (e as Error).message } : { kind: "invalid" }
  }
  if (!next) return { kind: "same" }
  // A file from a newer Turnery may hold what this one doesn't know: it is left as it is, so the move is refused.
  const newer = newerFormat(raw)
  if (newer) return { kind: "newer", why: newer }
  return { kind: "changed", ...next, text: `${JSON.stringify(next.tree, null, 2)}\n` }
}

/** The file's text with its references retargeted; null when it names no files that change, or isn't a feature tree. */
export function retargetText(text: string, oldOwn: string, newOwn: string, map: (p: string) => string): (Retargeted & { text: string }) | null {
  const out = retargetFile(text, oldOwn, newOwn, map)
  return out.kind === "changed" ? out : null
}
