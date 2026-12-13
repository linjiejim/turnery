// What the open file is made of as a tree: the names already carry the levels (「风扇组/风筒/前半」),
// a sub-assembly or a split part is a group of the rows under it. Pure.
import type { Instance } from "./parts-sidebar"

export type StructureRow =
  | { kind: "group"; key: string; label: string; depth: number; open: boolean; items: Instance[] }
  | { kind: "item"; key: string; item: Instance; depth: number; /** How much of the name the levels above already say. */ lead: number }

/** The group a name starts in, one level at a time: 「a/b/c」 → 「a」, 「a/b」. */
export const groupsOf = (name: string) => {
  const parts = name.split("/")
  return parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/"))
}

/** Groups are open unless folded, except in a long list, where only the top level is. */
export function groupOpen(key: string, opened: Readonly<Record<string, boolean>>, total: number) {
  const said = opened[key]
  if (said !== undefined) return said
  return total <= 60 || !key.includes("/")
}

/**
 * The rows for `items` (in their order). `opened`: groups the person opened (true) or closed (false),
 * the others take the default. A search shows what matches with every group open.
 */
export function buildStructure(items: readonly Instance[], opened: Readonly<Record<string, boolean>>, searching: boolean, total = items.length): StructureRow[] {
  const members = new Map<string, Instance[]>()
  for (const it of items) for (const g of groupsOf(it.name)) (members.get(g) ?? members.set(g, []).get(g)!).push(it)
  const rows: StructureRow[] = []
  const seen = new Set<string>()
  let closed: string | null = null
  for (const it of items) {
    const groups = groupsOf(it.name)
    // Inside a folded group nothing shows until its last row has passed.
    if (closed !== null && !(it.name.startsWith(`${closed}/`))) closed = null
    if (closed !== null) continue
    for (let d = 0; d < groups.length; d++) {
      const g = groups[d]
      if (seen.has(g)) {
        if (!(searching || groupOpen(g, opened, total))) {
          closed = g
          break
        }
        continue
      }
      seen.add(g)
      const open = searching || groupOpen(g, opened, total)
      rows.push({ kind: "group", key: `g:${g}`, label: g.slice(g.lastIndexOf("/") + 1), depth: d, open, items: members.get(g)! })
      if (!open) {
        closed = g
        break
      }
    }
    if (closed !== null) continue
    rows.push({ kind: "item", key: `i:${it.name}`, item: it, depth: groups.length, lead: it.name.lastIndexOf("/") + 1 })
  }
  return rows
}
