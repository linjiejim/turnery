// What 后退 / 前进 (⌘[ / ⌘]) walk through: the files opened in this window, in order. A file opened
// in an assembly is a visit to it there.

export type Visit = { path: string; context?: string }
export type Visits = { list: Visit[]; at: number }

export const sameVisit = (a: Visit | undefined, b: Visit) => Boolean(a && a.path === b.path && a.context === b.context)

/** At most this many visits are kept. */
const MAX = 50

/** Files or folders going to new paths (`rename_file` or `move_file` running). */
export type Renaming = { from: string; to: string }[]

/** Where `path` is after the moves: a moved folder takes what is inside it along. */
export function relocated(path: string, moves: Renaming): string {
  let best: { from: string; to: string } | null = null
  for (const m of moves) if ((path === m.from || path.startsWith(`${m.from}/`)) && (!best || m.from.length > best.from.length)) best = m
  return best ? best.to + path.slice(best.from.length) : path
}

const renamedVisit = (v: Visit, moves: Renaming): Visit => ({ path: relocated(v.path, moves), ...(v.context ? { context: relocated(v.context, moves) } : {}) })

/**
 * A file now shown. The one shown before, reopened under its new name or place (`renaming`), is the same
 * visit. Where back / forward was going (`travel`), it moves there; otherwise it's a new visit, and
 * what was ahead is dropped, as in a browser.
 */
export function arrive(h: Visits, visit: Visit, travel: number | null, renaming: Renaming | null = null): Visits {
  if (sameVisit(h.list[h.at], visit)) return h
  if (renaming && h.list[h.at] && sameVisit(renamedVisit(h.list[h.at], renaming), visit)) return moveVisits(h, renaming)
  if (travel !== null && sameVisit(h.list[travel], visit)) return { ...h, at: travel }
  const list = [...h.list.slice(0, h.at + 1), visit].slice(-MAX)
  return { list, at: list.length - 1 }
}

/** Files moved or renamed: visits to them (to the files inside a moved folder, and to parts in an assembly that moved) go to the new paths; the same visit twice in a row is one. */
export function moveVisits(h: Visits, moves: Renaming): Visits {
  const list: Visit[] = []
  let at = -1
  h.list.forEach((v, i) => {
    const w = renamedVisit(v, moves)
    if (!sameVisit(list.at(-1), w)) list.push(w)
    if (i === h.at) at = list.length - 1
  })
  return { list, at }
}

/** A file renamed. */
export const renameVisits = (h: Visits, from: string, to: string): Visits => moveVisits(h, [{ from, to }])

/**
 * What `move_file` with these paths and target folder does to the paths, from the project folder `root`
 * (a relative path is from it; an empty target is the root itself). A file already in the target stays.
 */
export function movesOf(root: string, paths: string[], to: string): Renaming {
  const place = (p: string) => (/^([a-zA-Z]:)?[\\/]/.test(p) ? p : `${root}/${p}`).replace(/\/+$/, "")
  const dest = to.trim() ? place(to.trim()) : root
  // Like the engine: a folder listed with something inside it takes that along, so the inside one is not a move of its own.
  const all = [...new Set(paths.map(place))]
  const top = all.filter((p) => !all.some((q) => q !== p && p.startsWith(`${q}/`)))
  return top.flatMap((from) => {
    const name = from.slice(from.lastIndexOf("/") + 1)
    return from.slice(0, from.length - name.length - 1) === dest ? [] : [{ from, to: `${dest}/${name}` }]
  })
}
