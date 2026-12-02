// Links in an answer that point at a file on this computer (the agent's `[box.3mf](/Users/me/…)`):
// the window shows the file in Finder instead of trying to open a web page.

/**
 * The file on this computer a link in an answer points at, or null for anything else: `/…`, `~/…`,
 * `C:\…`, `file://…` and a relative file name (in the project), without a `:12` line or `#L12` anchor at the end. The site's own pages
 * (a lesson, the glossary) are not files.
 */
export function localFile(href: string | null | undefined): string | null {
  let s = (href ?? "").trim()
  if (!s) return null
  if (/^file:\/\//i.test(s)) {
    try {
      s = decodeURIComponent(new URL(s).pathname).replace(/^\/([A-Za-z]:\/)/, "$1")
    } catch {
      return null
    }
  } else {
    if (!(/^\/(?!\/)/.test(s) || s.startsWith("~/") || /^[A-Za-z]:[\\/]/.test(s) || RELATIVE_FILE.test(s))) return null
    if (SITE_PAGE.test(s)) return null
    try {
      s = decodeURI(s)
    } catch {
      // Not percent-encoded after all: as written.
    }
  }
  s = s.replace(/#L\d+(?:C\d+)?(?:-L?\d+(?:C\d+)?)?$/, "").replace(/:\d+(?::\d+)?$/, "")
  return s.length > 1 ? s : null
}

/**
 * `exports/box.3mf`, `../box.turnery.json:12`: a file name with an ending that has a letter in it
 * (not `v1.2`), no scheme, no anchor, not `www.…` (the main process puts it in the project).
 */
const RELATIVE_FILE = /^(?![A-Za-z][A-Za-z0-9+.-]*:(?!\d)|www\.)[^#?\s/\\][^#?]*\.(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{1,12}(?::\d+(?::\d+)?)?$/

const SITE_PAGE = /^\/(?:lesson|teardown|card|atlas|glossary|learn|en)(?:\/|$)/

/** Inline code that is a whole file path (`/Users/me/box/exports/box.3mf`): clickable too. */
export function codeFile(text: string): string | null {
  const s = text.trim()
  if (s.includes("\n") || s.includes("`")) return null
  // At least two levels: "/mm" or "/2" is not a path.
  if (!/^(?:~|[A-Za-z]:)?[\\/][^\\/\s][^\n]*[\\/][^\\/\s]/.test(s)) return null
  // A command after a program's path (`/usr/bin/env python`): its last word has no slash.
  if (/\s[^\\/]*$/.test(s)) return null
  return localFile(s)
}
