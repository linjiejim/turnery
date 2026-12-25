// ~/.turnery: how the MCP server and the CLI find the running app (engine.json),
// how they can start it (app.json), and the recently opened parts.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

export const HOME = process.env.TURNERY_HOME || path.join(os.homedir(), ".turnery")

/** Where the app's engine listens. Written by the app at launch, removed when it quits. */
export type EngineInfo = { port: number; token: string; pid: number; version: string; startedAt: number }
/** How to start the app: the executable and its arguments. */
export type AppInfo = { exec: string; args: string[] }

const file = (name: string) => path.join(HOME, name)

/**
 * Before the rename the app was called Arbor and kept its state in ~/.arbor. The first start of
 * Turnery takes that folder over (recent projects, settings, the projects made there), unless the old
 * app is still running or TURNERY_HOME points somewhere else. Paths remembered inside follow the move.
 */
export function adoptLegacyHome(legacy = path.join(os.homedir(), ".arbor")): boolean {
  if (process.env.TURNERY_HOME || existsSync(HOME) || !existsSync(legacy)) return false
  try {
    const running = JSON.parse(readFileSync(path.join(legacy, "engine.json"), "utf8")) as EngineInfo
    process.kill(running.pid, 0)
    return false // the old app is alive and using it
  } catch {
    /* no engine.json, or its process is gone */
  }
  try {
    renameSync(legacy, HOME)
  } catch {
    return false
  }
  // Parts elsewhere may name files in there by the old path (a component, a shared parameter file):
  // the old name stays as a link, so they still resolve.
  try {
    symlinkSync(HOME, legacy, "dir")
  } catch {
    /* they will report the missing file */
  }
  for (const stale of ["engine.json", "app.json"]) rmSync(file(stale), { force: true })
  for (const name of ["recent.json", "recent-projects.json"]) {
    try {
      const text = readFileSync(file(name), "utf8")
      writeFileSync(file(name), text.split(JSON.stringify(legacy).slice(1, -1)).join(JSON.stringify(HOME).slice(1, -1)))
    } catch {
      /* not there */
    }
  }
  return true
}

function readJson<T>(name: string): T | null {
  try {
    return JSON.parse(readFileSync(file(name), "utf8")) as T
  } catch {
    return null
  }
}

function writeJson(name: string, value: unknown, mode = 0o600) {
  mkdirSync(HOME, { recursive: true })
  writeFileSync(file(name), `${JSON.stringify(value, null, 2)}\n`, { mode })
}

export const readEngineInfo = () => readJson<EngineInfo>("engine.json")
export const writeEngineInfo = (info: EngineInfo) => writeJson("engine.json", info)
export function clearEngineInfo(pid: number) {
  if (readEngineInfo()?.pid === pid) rmSync(file("engine.json"), { force: true })
}

export const readAppInfo = () => readJson<AppInfo>("app.json")
export const writeAppInfo = (info: AppInfo) => writeJson("app.json", info, 0o644)

export const readRecent = () => readJson<string[]>("recent.json") ?? []
export const writeRecent = (paths: string[]) => writeJson("recent.json", paths.slice(0, 20), 0o644)
/** Several engines (one per window) share the list: the one just opened goes first, the others' stay. */
export const addRecent = (path: string) => writeRecent([path, ...readRecent().filter((p) => p !== path)])

/** Project folders opened lately, newest first: the start page lists them. */
export const readRecentProjects = () => readJson<string[]>("recent-projects.json") ?? []
/**
 * What the start page keeps about a project folder: when it was last opened, whether it was taken off the
 * list, and whether it is `temporary`: made from a conversation nobody said where to put. Only a mark: the
 * folder is where every other project of Turnery's is, so keeping it moves nothing.
 */
type ProjectNote = { openedAt?: number; hidden?: boolean; temporary?: boolean }
export const projectNotes = () => readJson<Record<string, ProjectNote>>("projects.json") ?? {}
function noteProject(root: string, note: ProjectNote) {
  const all = projectNotes()
  // Notes of folders that are gone go with them; a disk that isn't plugged in now keeps its own.
  const kept = Object.fromEntries(Object.entries(all).filter(([p]) => stillThere(p)))
  writeJson("projects.json", { ...kept, [root]: note }, 0o644)
}
const stillThere = (p: string) => existsSync(p) || p.startsWith("/Volumes/")

export function addRecentProject(root: string) {
  const { temporary } = projectNotes()[root] ?? {}
  noteProject(root, { openedAt: Date.now(), ...(temporary ? { temporary } : {}) })
  const list = readRecentProjects()
  if (list[0] === root) return
  // Folders deleted since would take the places of ones still there.
  writeJson("recent-projects.json", [root, ...list.filter((p) => p !== root && stillThere(p))].slice(0, 20), 0o644)
}

/** Take a project off the start page's list, or (`hidden` false) put it back. The folder stays as it is; opening it lists it again. */
export function hideProject(root: string, hidden: boolean) {
  const { hidden: _was, ...note } = projectNotes()[root] ?? {}
  void _was
  noteProject(root, hidden ? { ...note, hidden } : note)
}

/** Mark a project as temporary, or keep it (`temporary` false). */
export function markTemporary(root: string, temporary: boolean) {
  const { temporary: _was, ...note } = projectNotes()[root] ?? {}
  void _was
  noteProject(root, temporary ? { ...note, temporary } : note)
}

/** A project went to the Trash: a new one made in its place starts without what was kept about it. */
export function forgetProject(root: string) {
  const { [root]: _gone, ...rest } = projectNotes()
  void _gone
  writeJson("projects.json", rest, 0o644)
}

/** A project's folder went to another place, where it is no longer temporary: the lists of what was opened lately go along. */
export function followMovedProject(from: string, to: string) {
  const at = (p: string) => (p === from ? to : p.startsWith(`${from}${path.sep}`) ? `${to}${p.slice(from.length)}` : p)
  const all = projectNotes()
  if (all[from]) {
    const { [from]: note, ...rest } = all
    const { temporary: _was, ...kept } = note
    void _was
    writeJson("projects.json", { ...rest, [to]: kept }, 0o644)
  }
  const swap = (name: string, list: string[]) => list.some((p) => at(p) !== p) && writeJson(name, [...new Set(list.map(at))], 0o644)
  swap("recent-projects.json", readRecentProjects())
  swap("recent.json", readRecent())
}

/** Where 新建项目 puts a project unless the person picks another folder. */
export const PROJECTS_DIR = path.join(HOME, "projects")

/** A new project's name unless the person types one: the time, YYYYMMDDhhmmss. */
export function projectStamp(d = new Date()) {
  const two = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`
}

/** The app's own preferences (checkboxes in the app menu; the window zoom). */
export type AppSettings = {
  autoUpdate: boolean
  zoom?: number
  /** The window's language, last it said: what the agent reads follows it (lang-boot.ts). */
  lang?: "zh" | "en"
  /** Preferred 3D slicer id (slicer.ts) when opening exported 3MF / STL / STEP files. */
  slicer?: string
}
export const readSettings = (): AppSettings => ({ autoUpdate: true, ...readJson<Partial<AppSettings>>("settings.json") })
export const writeSettings = (s: AppSettings) => writeJson("settings.json", s, 0o644)
