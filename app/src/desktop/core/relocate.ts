// Files that change place: what in a part, an assembly or a shared parameter file points at another file
// (`uses`, a component's `file`, an import's `file`) is worked out again from where each of the two ends up.
// Pure: the engine (engine.ts `relocate`) reads and writes the files.
import { componentName, type Feature, type Tree } from "../../studio/dsl"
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
  if (tree.uses) {
    const uses = newRef(tree.uses, oldOwn, newOwn, map)
    if (uses !== null) {
      out = { ...out, uses }
      changed = true
    }
  }
  const features = tree.features.map((f) => {
    if (f.op !== "component" && f.op !== "import") return f
    const file = (f as Component | Imported).file
    if (!file) return f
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
  const clash = renamed.map(([, now]) => now).find((now) => features.some((f) => f.op === "component" && !takers.has(f) && componentName(f) === now))
  return { tree: named, renamed, ...(clash ? { clash } : {}) }
}

/** The file's text with its references retargeted, as written back; null when it names no files that change, or isn't a feature tree. */
export function retargetText(text: string, oldOwn: string, newOwn: string, map: (p: string) => string): (Retargeted & { text: string }) | null {
  let raw: Tree
  try {
    raw = JSON.parse(text) as Tree
  } catch {
    return null
  }
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.features)) return null
  const next = retargetTree(raw, oldOwn, newOwn, map)
  return next ? { ...next, text: `${JSON.stringify(next.tree, null, 2)}\n` } : null
}
