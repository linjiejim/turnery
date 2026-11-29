/**
 * Addresses in the learning section (docs/specs/2026-11-30-learn-section.md). Everything the course
 * opens lives under /learn; the kind is in the address, so a lesson and a teardown can share an id.
 * No imports: the build (scripts/prerender.mjs) and the router read this too.
 */
export const LEARN = "/learn"

export const learnPath = {
  home: LEARN,
  /** A chapter: a curriculum module, by its id without the M (M1.2 → /learn/1.2). */
  chapter: (id: string) => `${LEARN}/${id}`,
  lesson: (id: string) => `${LEARN}/lesson/${id}`,
  card: (code: string) => `${LEARN}/card/${code}`,
  teardowns: `${LEARN}/teardown`,
  teardown: (id: string) => `${LEARN}/teardown/${id}`,
  atlas: `${LEARN}/atlas`,
  glossary: `${LEARN}/glossary`,
} as const

/** A module id as a chapter id: "M1.2" → "1.2". */
export const chapterId = (moduleId: string) => moduleId.replace(/^M/, "")

/**
 * Where an address from before the learning section went (null if it didn't move). Path only, without
 * the /en prefix; the caller keeps the query and the hash. /learn itself stays: its old #<code> anchors
 * are moved by the page (they need the curriculum to find the chapter).
 */
export function movedPath(path: string): string | null {
  const p = path.replace(/\/+$/, "") || "/"
  let m: RegExpMatchArray | null
  if ((m = p.match(/^\/lesson\/([^/]+)$/))) return learnPath.lesson(m[1])
  if ((m = p.match(/^\/card\/([^/]+)$/))) return learnPath.card(m[1])
  if ((m = p.match(/^\/teardown\/([^/]+)$/))) return learnPath.teardown(m[1])
  if (p === "/teardown") return learnPath.teardowns
  if (p === "/atlas") return learnPath.atlas
  if (p === "/glossary") return learnPath.glossary
  if (p === "/practice") return LEARN
  return null
}

