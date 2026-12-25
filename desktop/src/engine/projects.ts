// The projects of this computer as the start page shows them: the ones opened lately and the ones in Turnery's
// own projects folder, each with the name, description and picture its turnery-project.json gives.
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { inside, parseManifest, PROJECT_MANIFEST } from "../../../app/src/desktop/core/project"
import type { KnownProject } from "../../../app/src/desktop/core/engine"
import type { ProjectHere } from "../../../app/src/desktop/core/protocol"
import { PROJECTS_DIR, projectNotes, readRecentProjects } from "./home"
import { spaces } from "./space"

const canonical = (p: string) => {
  try {
    return realpathSync(p)
  } catch {
    return path.resolve(p)
  }
}

const COVER = /\.(png|jpe?g|webp)$/i
/** A picture larger than this is no cover: the start page draws dozens at once. */
const COVER_MAX = 20 * 1024 * 1024

/** The project's picture on disk: what its manifest names, else `cover.png` or `cover.jpg` beside it. Never a file outside the project. */
export function coverFile(root: string, named?: string): string | null {
  for (const rel of [named, "cover.png", "cover.jpg"]) {
    if (!rel || !COVER.test(rel)) continue
    const file = canonical(path.join(root, rel))
    if (!inside(canonical(root), file)) continue
    const st = statSync(file, { throwIfNoEntry: false })
    if (st?.isFile() && st.size <= COVER_MAX) return file
  }
  return null
}

const manifestOf = (root: string) => {
  try {
    return parseManifest(readFileSync(path.join(root, PROJECT_MANIFEST), "utf8"))
  } catch {
    return null
  }
}

/** A project folder with what its manifest says. `cover`: where the window gets the picture (coverAt answers it). */
export function describeProject(root: string): ProjectHere {
  const m = manifestOf(root)
  const cover = coverFile(root, m?.cover)
  return {
    root,
    name: path.basename(root),
    ...(m?.name ? { title: m.name } : {}),
    ...(m?.description ? { description: m.description } : {}),
    ...(projectNotes()[root]?.temporary ? { temporary: true } : {}),
    // The time is part of the address: a picture that changed is fetched again.
    ...(cover ? { cover: `turnery://app/project-cover?${new URLSearchParams({ root, v: String(Math.round(statSync(cover).mtimeMs)) })}` } : {}),
  }
}

/** The picture a cover address stands for, when it is of one of the `known` projects. */
export function coverAt(url: URL, known: Iterable<string>): string | null {
  const root = url.searchParams.get("root")
  if (!root || ![...known].includes(root)) return null
  return coverFile(root, manifestOf(root)?.cover)
}

/** Folders opened lately that are still there, newest first, but not scratch folders (tests, an agent's throwaway work) nor ones taken off the list. */
export function recentRoots(): string[] {
  const tmp = canonical(os.tmpdir())
  const notes = projectNotes()
  return readRecentProjects().filter((p) => existsSync(p) && !notes[p]?.hidden && !inside(tmp, p) && !inside("/private/var/folders", p))
}

/** Every project the start page can list, the spaces' own aside: opened lately first (with when), then the rest of the projects folder by name. */
export function projectsHere(): ProjectHere[] {
  const notes = projectNotes()
  const recent = recentRoots()
  const seen = new Set(recent)
  const rest = (() => {
    try {
      return readdirSync(PROJECTS_DIR, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith("."))
        .map((e) => canonical(path.join(PROJECTS_DIR, e.name)))
        .filter((p) => !seen.has(p) && !notes[p]?.hidden)
        .sort((a, b) => path.basename(a).localeCompare(path.basename(b)))
    } catch {
      return []
    }
  })()
  // Opened before Turnery kept the time: still in order, just without saying when.
  return [...recent.map((root) => ({ ...describeProject(root), openedAt: notes[root]?.openedAt ?? null })), ...rest.map(describeProject)]
}

/** The same for an agent (`list_projects`): with every space's projects, each once. */
export async function knownProjects(): Promise<KnownProject[]> {
  const inSpace = new Map<string, string>()
  for (const { space, projects } of await spaces.list()) for (const p of projects) inSpace.set(canonical(path.join(space.dir, p)), space.name)
  const known = ({ root, name, title, description, openedAt }: ProjectHere): KnownProject => {
    const space = inSpace.get(canonical(root))
    return { root, name, ...(title ? { title } : {}), ...(description ? { about: description } : {}), ...(space ? { space } : {}), ...(openedAt ? { openedAt } : {}) }
  }
  const here = projectsHere().map(known)
  const seen = new Set(here.map((p) => canonical(p.root)))
  return [...here, ...[...inSpace.keys()].filter((r) => !seen.has(r)).map((r) => known(describeProject(r)))]
}
