// "Show in folder" for a path the agent wrote in an answer. Only ever selects something in the
// file manager (shell.showItemInFolder): nothing is opened, so a link to an app or a script runs nothing.

type PathOps = { home: string; root: string | null; exists: (p: string) => boolean; resolve: (...p: string[]) => string; dirname: (p: string) => string }

/**
 * What to select: `~` is the home folder and a relative path is in the project. A file that isn't
 * there (moved, or the agent misspelt it) selects the nearest folder above it that is. Null when
 * nothing along the way exists but the disk, or a relative path has no project to be in.
 */
export function revealTarget(raw: string, at: PathOps): string | null {
  const p = raw.trim()
  if (!p) return null
  const abs = p === "~" || p.startsWith("~/") ? at.resolve(at.home, p.slice(2)) : /^([\\/]|[A-Za-z]:[\\/])/.test(p) ? at.resolve(p) : at.root ? at.resolve(at.root, p) : null
  if (!abs) return null
  for (let cur = abs; ; ) {
    const up = at.dirname(cur)
    // The disk itself is no answer: nothing of the path is there.
    if (up === cur) return null
    if (at.exists(cur)) return cur
    cur = up
  }
}
