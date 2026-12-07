// Suppressing a feature, and what it takes with it.
import { referencesOf } from "../apply"
import type { Tree } from "../dsl"

/** Suppressing a feature suppresses what is built on it, as in SolidWorks. Value: the suppressed one it uses (null: itself). */
export function suppressedOf(tree: Tree) {
  const off = new Map<string, string | null>()
  for (const f of tree.features) {
    if (f.suppressed) off.set(f.id, null)
    else {
      const parent = referencesOf(f).find((r) => off.has(r))
      if (parent) off.set(f.id, parent)
    }
  }
  return off
}
