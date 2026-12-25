// A conversation on the start page (#219): nothing is open yet, and the agent makes the project itself once
// it is clear what to build. What that takes on this side, for the built-in assistant and outside agents alike:
//
// - An outside agent works in a folder of the conversation's own, empty, until there is a project. Its calls
//   come from that folder, which is how they are known to be this window's (main.ts `agentRun`).
// - The names it gives are taken from where the person said the project goes (`place`), and once the window
//   has a project, from there.
// - A new project never lands in a folder that holds something already: it gets a number.
import { existsSync, mkdirSync, readdirSync, rmdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import path from "node:path"
import type { Engine } from "../../../app/src/desktop/core/engine"
import { folderName } from "../../../app/src/desktop/core/package"
import { isAssemblyFile, manifestText, partFileName, PROJECT_MANIFEST, stripEnding } from "../../../app/src/desktop/core/project"
import type { CallContext, CommandResult, NewProjectPlace } from "../../../app/src/desktop/core/protocol"
import { ta } from "../../../app/src/lib/agent-lang"
import { CHAT_ID } from "../../../app/src/desktop/core/chats"

export type StartChat = {
  /** The folder the outside agent works in until there is a project. */
  readonly dir: string
  place: NewProjectPlace
  /** Where `place` is, and the space's name when it is one. */
  base: string
  space: string | null
  /** The project made got a number: the name the agent gave it, and the folder it is in. The agent may go on using the name. */
  renamed?: { asked: string; dir: string }
}

/** A turn of such a conversation: `engine` runs its calls in the window they are for, `end` when it is over. */
export type StartTurn = { start: StartChat; engine: Engine; end(): void }

const isEmpty = (dir: string) => {
  const st = statSync(dir, { throwIfNoEntry: false })
  return !st || (st.isDirectory() && readdirSync(dir).every((n) => n.startsWith(".")))
}

/** `name` in `base`, or `name 2`, `name 3`…: a folder that isn't there, or has nothing in it. */
export function freeDir(base: string, name: string) {
  for (let i = 1; ; i++) {
    const dir = path.join(base, i === 1 ? name : `${name} ${i}`)
    if (isEmpty(dir)) return dir
  }
}

/** The conversation's work folder under `home`, made now. */
export function workDir(home: string, chat: string) {
  const dir = path.join(home, "chats", "work", CHAT_ID.test(chat) ? chat : "c-other")
  mkdirSync(dir, { recursive: true })
  return dir
}

/** Work folders nothing was put into go; one an agent wrote something in stays. */
export function clearWorkDirs(home: string) {
  const all = path.join(home, "chats", "work")
  try {
    for (const n of readdirSync(all)) {
      try {
        rmdirSync(path.join(all, n))
      } catch {
        /* something is in it */
      }
    }
  } catch {
    /* none */
  }
}

const isPath = (p: string) => path.isAbsolute(p) || /^[A-Za-z]:[\\/]/.test(p)
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "")

/**
 * Where a new project named `given` goes: a full path as it is, else a folder of `base` by its last name.
 * `here`: the window's project; naming it again means it, not another one.
 */
function target(base: string, given: string, here: string | null): { dir: string; asked: string } {
  const full = isPath(given)
  const parent = full ? path.dirname(given) : base
  const asked = path.join(parent, full ? path.basename(given) : folderName(path.basename(given)))
  return { dir: here !== null && asked === here ? asked : freeDir(parent, path.basename(asked)), asked }
}

/**
 * The paths of a call once the window has the project `here`, where they aren't simply relative to it. Agents
 * write 「pen/parts/cap」 as well as 「parts/cap」, and go on saying 「pen」 when it was made as 「pen 2」 (`asked`);
 * its main assembly has the number too (a part doesn't: its name is always the agent's own).
 */
function namesIn(here: string, asked: string | null, command: string, input: Record<string, unknown>, elsewhere: string[]) {
  const own = [path.basename(here), ...(asked ? [asked] : [])]
  const full = (v: unknown) => {
    const p = text(v).replace(/\\/g, "/")
    if (!p || isPath(p) || existsSync(path.join(here, p))) return null
    const [first, ...rest] = p.split("/")
    // 「pen」 alone: the project itself, or another one beside it.
    if (command === "open_project" && !rest.length) return own.includes(first) ? here : ([path.dirname(here), ...elsewhere].map((d) => path.join(d, p)).find((d) => existsSync(d)) ?? null)
    const at = rest.length && own.includes(first) ? path.join(here, ...rest) : path.join(here, p)
    const file = path.basename(at)
    const stem = stripEnding(file)
    if (asked && stem === asked && isAssemblyFile(file) && path.dirname(at) === here && !existsSync(at)) {
      const real = path.join(here, `${path.basename(here)}${file.slice(stem.length)}`)
      if (existsSync(real)) return real
    }
    return at === path.join(here, p) ? null : at
  }
  return Object.fromEntries(["path", "context"].flatMap((k) => (full(input[k]) ? [[k, full(input[k])]] : [])))
}

/** What to run for a call from a start-page conversation: names resolved, new projects given their folder. */
export function placeCall(start: Pick<StartChat, "base" | "renamed">, projects: string, here: string | null, command: string, input: Record<string, unknown>): { input: Record<string, unknown>; cwd: string; created?: string; asked?: string; note?: string; part?: { dir: string; title: string; entry: string } } {
  const made = (key: "path" | "into", given: string) => {
    const { dir, asked } = target(start.base, given, here)
    const note = dir === asked ? "" : ta(`「${path.basename(asked)}」已经有了，这个新项目建在「${path.basename(dir)}」。`, `There is a “${path.basename(asked)}” already: this new project is “${path.basename(dir)}”.`)
    return { input: { ...input, [key]: dir }, cwd: start.base, created: dir, asked: path.basename(asked), ...(note ? { note } : {}) }
  }
  if (command === "open_project" && input.create === true && text(input.path)) return made("path", text(input.path))
  if (command === "template" && text(input.id)) return made("into", text(input.into) || text(input.id))
  if (command === "open_package" && text(input.path)) return made("into", text(input.into) || path.basename(text(input.path)).replace(/\.turnery$/i, ""))
  const named = text(input.path)
  if (here !== null) {
    return { input: { ...input, ...namesIn(here, start.renamed?.dir === here ? start.renamed.asked : null, command, input, [start.base, projects]) }, cwd: here }
  }
  // A part on its own becomes a project of its own: loose files among the projects belong to nobody.
  if (command === "open_part" && input.create === true && named && !isPath(named) && !isAssemblyFile(named)) {
    const file = partFileName(path.basename(named))
    if (file) {
      const title = stripEnding(file)
      const dir = freeDir(start.base, folderName(title))
      return { input: { ...input, path: path.join(dir, file) }, cwd: dir, created: dir, part: { dir, title, entry: file } }
    }
  }
  // An existing project by name: where new ones go, else among this computer's.
  const cwd = command === "open_project" && named && !isPath(named) && !existsSync(path.join(start.base, named)) && existsSync(path.join(projects, named)) ? projects : start.base
  return { input, cwd }
}

/** The project folder a call opens that is there already, in full; null for any other call. */
export function opensProject(start: Pick<StartChat, "base" | "renamed">, projects: string, here: string | null, command: string, input: unknown): string | null {
  const given = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  if (command !== "open_project" || given.create === true || !text(given.path)) return null
  const call = placeCall(start, projects, here, command, given)
  return path.resolve(call.cwd, text(call.input.path))
}

/** Run a call from a start-page conversation. `made`: it made this project (told once). */
export async function runInStart(start: StartChat, projects: string, engine: Pick<Engine, "run" | "projectRoot">, command: string, input: unknown, ctx: CallContext, made: (root: string) => void): Promise<CommandResult> {
  const before = engine.projectRoot
  const call = placeCall(start, projects, before, command, (input && typeof input === "object" ? input : {}) as Record<string, unknown>)
  if (call.part) {
    mkdirSync(call.part.dir, { recursive: true })
    writeFileSync(path.join(call.part.dir, PROJECT_MANIFEST), manifestText({ name: call.part.title, entry: call.part.entry }))
  }
  const res = await engine.run(command, call.input, { ...ctx, cwd: call.cwd })
  const now = engine.projectRoot
  // Not opened: a folder with nothing but the file just written doesn't stay.
  if (call.part && !res.ok && now === before && readdirSync(call.part.dir).every((n) => n === PROJECT_MANIFEST)) rmSync(call.part.dir, { recursive: true, force: true })
  if (call.created && now !== null && now !== before) {
    if (call.asked) start.renamed = { asked: call.asked, dir: now }
    made(now)
  }
  return call.note && res.ok ? { ...res, text: `${call.note}\n${res.text}` } : res
}

/** In front of what the person says while the window is on the start page. */
export function startLine(start: Pick<StartChat, "place" | "base" | "space">, lang: "zh" | "en") {
  const { place, base, space } = start
  const where =
    place.kind === "space"
      ? lang === "en" ? `in the shared space “${space ?? place.id}”` : `在共享空间「${space ?? place.id}」里`
      : place.kind === "folder"
        ? lang === "en" ? `in ${base}` : `在 ${base} 里`
        : place.kind === "local"
          ? lang === "en" ? "among this computer’s projects" : "在本机的项目里"
          : lang === "en" ? "as a temporary project, which the person can keep or move later" : "，先作为临时项目，用户以后再决定留不留、放哪"
  return lang === "en"
    ? `(Turnery: the window is on its start page; no project is open. The person may only want to talk an idea through. While it isn’t clear what to build, ask about what it is for, the key dimensions, how it is made and what it has to fit, all in one go, each question with the answer you suggest, and make nothing yet. Once that is settled, or when the request was clear to begin with, build it without asking for permission: open_project with path (a short, recognisable name), create: true, title, and brief (what was settled); a thing that is one single part can start with open_part, create: true. The project is made ${where}, and the window switches to it. To go on with something made before, find it with list_projects.)`
    : `（Turnery：窗口停在首页，还没有打开项目。用户可能只是想先聊聊想法。还说不清要做什么时，先问清用途、关键尺寸、怎么做、要和什么配合，一次问完，每个问题带上你建议的答案，这时什么都别建。定下来了，或者一开始就说得清楚，就直接做，不用再请示：open_project，path 写一个短而好认的名字，create: true，title 写标题，brief 写定下来的内容；只有一个零件的东西可以直接 open_part，create: true。项目会建${where}，窗口会切过去。要接着做以前的东西，用 list_projects 找。）`
}
