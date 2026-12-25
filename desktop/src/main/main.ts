// Turnery's main process: one workspace per window (an engine with its own kernel
// thread, so projects in different windows never wait on each other), the local
// endpoint the MCP server and CLI talk to, and the windows that show it all.
import "../lang-boot"
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeTheme, net, protocol, shell, type IpcMainEvent, type IpcMainInvokeEvent, type MenuItemConstructorOptions, type OpenDialogOptions, type SaveDialogOptions } from "electron"
import { existsSync, mkdirSync, readFileSync, realpathSync, rmdirSync, statSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { normalizePartPath, type Engine, type Screen } from "../../../app/src/desktop/core/engine"
import { exportDirFor, inside } from "../../../app/src/desktop/core/project"
import { revealTarget } from "../../../app/src/desktop/core/reveal"
import { PART_EXT, PRODUCT, type CallContext, type CommandResult, type ExportFormat, type KernelCall, type LookRequest, type MenuAction, type NewProjectPlace, type PickInfo, type Snapshot, type TemplateCard } from "../../../app/src/desktop/core/protocol"
import { addRecentProject, adoptLegacyHome, clearEngineInfo, hideProject, HOME, markTemporary, PROJECTS_DIR, projectStamp, readRecent, readSettings, writeAppInfo, writeEngineInfo, writeSettings } from "../engine/home"
import { startEngine, templateLibrary } from "../engine/host"
import { coverAt, projectsHere, recentRoots } from "../engine/projects"
import { folderName, PACKAGE_EXT, PACKAGE_LIMITS, readPackage } from "../../../app/src/desktop/core/package"
import { detectInstalledSlicers, openExportedFile, preferredSlicer } from "../engine/slicer"
import { currentLang, setLang, tm } from "./lang"
import { SITE_URL } from "../../../app/src/lib/site"
import { learnPath } from "../../../app/src/lib/learn-paths"
import { agentLang, setAgentLang, ta } from "../../../app/src/lib/agent-lang"
import { serveEngine } from "../engine/rpc"
import { readSpaces } from "../engine/space"
import { agentSetup } from "./setup"
import { wireAssistant } from "./assistant"
import { wireAgents, type AgentRunner } from "./agents"
import { spaceProjectPath, spaceRoots, wireSpaces } from "./spaces"
import { wireTemporary } from "./temporary"
import { createUpdater } from "./updater"
import { endWithin, saveBeforeQuit } from "./quit"
import { clearWorkDirs, freeDir, opensProject, runInStart, workDir, type StartChat, type StartTurn } from "./start-chat"

declare const __TURNERY_VERSION__: string

const distDir = new URL("./", import.meta.url)
const DIST = fileURLToPath(distDir)
const RENDERER_DIR = path.join(DIST, "renderer")
/** Dev: the Vite server for the window (`npm run dev`). */
const RENDERER_URL = process.env.TURNERY_RENDERER_URL
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'"

app.setName(PRODUCT)
// A separate TURNERY_HOME (tests, a second copy from source) is a separate app: its own single-instance lock and window state.
if (process.env.TURNERY_HOME) app.setPath("userData", path.join(HOME, "electron"))
protocol.registerSchemesAsPrivileged([{ scheme: "turnery", privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }])

/** Files passed as `--open <path>` (the CLI, a second launch). */
function filesIn(argv: string[]) {
  const out: string[] = []
  argv.forEach((a, i) => {
    if (argv[i - 1] === "--open") out.push(a)
  })
  return out
}

/**
 * `--headless`: no window shows and there is no Dock icon; agents' `look` still renders in a hidden
 * window. The person running Turnery (or `turnery open`), or an agent's request_pick, brings the windows up.
 */
let headless = process.argv.includes("--headless")
if (headless) app.dock?.hide()
/** A headless app nobody calls quits after this long. */
const HEADLESS_IDLE_MS = 30 * 60_000
/** A window closed while an agent works in it keeps its engine this long after the agent's last call. */
const AGENT_GRACE_MS = 10 * 60_000
const MIN_ZOOM = -3
const MAX_ZOOM = 4

const pendingOpen: string[] = [...filesIn(process.argv)]
// Finder: double-clicking an .turnery.json, or dropping it on the dock icon. Can come before `ready`.
app.on("open-file", (e, file) => {
  e.preventDefault()
  if (quitting) updater.openAgain([file])
  else if (engineReady) {
    // The person opening a file: the windows come up (as a second `turnery open` brings them), so what
    // they opened, or why it couldn't be, is in front of them.
    leaveHeadless()
    void openForUser(focused(), file)
  } else pendingOpen.push(file)
})

let engineReady = false
/** On its way out (saving, a few seconds at most): Turnery opens no window any more. */
let quitting = false
let lastAgentCall = Date.now()
/** Outside agents in the chat window (agents.ts). */
let agents: AgentRunner | null = null

// ---------------------------------------------------------------- workspaces

type Look = { resolve: (images: string[]) => void; reject: (e: Error) => void }
type Started = ReturnType<typeof startEngine>

/** A window and the engine behind it: one project, its open files, its own kernel thread. */
type Workspace = {
  id: number
  engine: Started["engine"]
  kernel: Started["kernel"]
  win: BrowserWindow | null
  ready: Promise<void>
  markReady: () => void
  looks: Map<number, Look>
  focusedAt: number
  agentAt: number
  dispose: () => void
}

const workspaces: Workspace[] = []
/** Which workspace each agent (MCP session) works in. */
const sessions = new Map<string, Workspace>()
/** Conversations begun on a start page, by the folder the outside agent works in (start-chat.ts): its calls belong to that window. */
const starts = new Map<string, { ws: Workspace; start: StartChat }>()
/** Windows whose start page has a turn running: the project it makes opens there, so anything else goes to another window. */
const talking = new Set<Workspace>()
let wsSeq = 0
let lookSeq = 0

function newWorkspace(): Workspace {
  const ws = { id: ++wsSeq, win: null, ready: Promise.resolve(), markReady: () => {}, looks: new Map(), focusedAt: Date.now(), agentAt: 0 } as unknown as Workspace
  // Headless, the window renders but nobody sees it: open_part doesn't say it shows the part.
  const screen: Screen = { look: (req) => lookIn(ws, req), shown: () => !headless }
  const { engine, kernel } = startEngine({
    distDir,
    screen: () => screen,
    openFile: (file, opts) =>
      headless
        ? Promise.resolve({
            ok: false,
            reason: ta("当前是无窗口模式（--headless），不会自动打开外部软件", "Running in headless mode (--headless): external apps are not opened"),
          })
        : openExportedFile(file, opts),
  })
  ws.engine = engine
  ws.kernel = kernel
  let lastRoot: string | null = null
  const off = engine.on((e) => {
    ws.win?.webContents.send("turnery:event", e)
    // The agent waits for a click: bring the window up and ask for attention.
    if (e.type === "pick" && e.request) {
      leaveHeadless()
      void ensureWindow(ws).then((w) => {
        w.show()
        if (process.platform === "darwin") app.dock?.bounce("informational")
      })
    }
    if (e.type === "snapshot") {
      const root = e.snapshot.project?.root ?? null
      if (root && root !== lastRoot) addRecentProject(root)
      if (root !== lastRoot) refreshMenu()
      lastRoot = root
      titleWindow(ws, e.snapshot)
    }
  })
  ws.dispose = () => {
    off()
    const i = workspaces.indexOf(ws)
    if (i >= 0) workspaces.splice(i, 1)
    for (const [s, w] of sessions) if (w === ws) sessions.delete(s)
    for (const [dir, s] of starts) if (s.ws === ws) starts.delete(dir)
    talking.delete(ws)
    engine.dispose()
    void kernel.dispose()
  }
  workspaces.push(ws)
  void kernel.start().catch(() => {})
  return ws
}

/** The window's title (Window menu, Mission Control): the project, else the open file. */
function titleWindow(ws: Workspace, snap: Snapshot) {
  if (!ws.win) return
  const doc = snap.parts.find((p) => p.path === snap.active)
  ws.win.setTitle(snap.project?.name ?? doc?.name ?? PRODUCT)
  if (process.platform === "darwin") ws.win.setRepresentedFilename(snap.project?.root ?? snap.active ?? "")
}

/** The workspace whose window has keyboard focus, else the one used last. */
function focused(): Workspace | null {
  const w = BrowserWindow.getFocusedWindow()
  return workspaces.find((ws) => ws.win && ws.win === w) ?? lastUsed()
}

function lastUsed(): Workspace | null {
  return workspaces.reduce<Workspace | null>((a, b) => (!a || b.focusedAt > a.focusedAt ? b : a), null)
}

/** Nothing is open in it, and no conversation on its start page is about to open something. */
const vacant = (w: Workspace) => w.engine.empty && !talking.has(w)

/** A workspace with nothing open, to take a project: the focused one first. */
function emptyWorkspace(): Workspace | null {
  const f = focused()
  if (f && vacant(f)) return f
  return workspaces.find((w) => vacant(w) && w.win) ?? workspaces.find(vacant) ?? null
}

const canonical = (p: string) => {
  try {
    return realpathSync(p)
  } catch {
    return p
  }
}

/** The workspace with this project folder open (or the project it lies in). */
function projectOwner(root: string) {
  return workspaces.find((w) => {
    const r = w.engine.projectRoot
    return r !== null && (r === root || inside(r, root))
  })
}

function wsOf(e: IpcMainInvokeEvent | IpcMainEvent): Workspace {
  const ws = workspaces.find((w) => w.win && !w.win.isDestroyed() && w.win.webContents === e.sender)
  if (!ws) throw new Error("这个窗口已经关掉了")
  return ws
}

/** A window closed: its workspace goes, unless it's the last one or an agent is still working in it. */
function retire(ws: Workspace) {
  if (ws.win || !workspaces.includes(ws) || workspaces.length <= 1) return
  if (ws.engine.snapshot().agent.busy || Date.now() - ws.agentAt < AGENT_GRACE_MS) return
  ws.dispose()
}

// -------------------------------------------------------------------- windows

const looksDone = (ws: Workspace, why: string) => {
  for (const [id, l] of ws.looks) {
    ws.looks.delete(id)
    l.reject(new Error(why))
  }
}

async function lookIn(ws: Workspace, req: LookRequest) {
  const w = await ensureWindow(ws)
  const id = ++lookSeq
  return new Promise<string[]>((resolve, reject) => {
    ws.looks.set(id, { resolve, reject })
    w.webContents.send("turnery:look", id, req)
    setTimeout(() => {
      if (ws.looks.delete(id)) reject(new Error("窗口没有在 30 秒内画出视图"))
    }, 30_000)
  })
}

function createWindow(ws: Workspace, mode: "focus" | "inactive") {
  // A second window opens a little down and to the right of the one in front.
  const front = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const at = front && !front.isFullScreen() ? front.getBounds() : null
  const w = new BrowserWindow({
    width: at?.width ?? 1440,
    height: at?.height ?? 900,
    ...(at ? { x: at.x + 28, y: at.y + 28 } : {}),
    minWidth: 980,
    minHeight: 620,
    title: PRODUCT,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#191919" : "#ffffff",
    titleBarStyle: process.platform === "darwin" ? "hiddenInset" : "default",
    trafficLightPosition: { x: 16, y: 16 },
    // backgroundThrottling off: the agent changes the model while the window sits behind a terminal (or
    // never shows, headless); keep it current and able to render `look`.
    webPreferences: { preload: path.join(DIST, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, backgroundThrottling: false },
  })
  ws.win = w
  ws.ready = new Promise((r) => (ws.markReady = r))
  w.once("ready-to-show", () => {
    if (headless) return
    if (mode === "inactive") w.showInactive()
    else w.show()
  })
  // In full screen the traffic lights are gone: the window's top row moves its first button to the edge.
  w.on("enter-full-screen", () => w.webContents.send("turnery:fullscreen", true))
  w.on("leave-full-screen", () => w.webContents.send("turnery:fullscreen", false))
  // The title says which project this window is (the page's own <title> would make every window 「Turnery」).
  w.on("page-title-updated", (e) => e.preventDefault())
  w.webContents.on("did-finish-load", () => {
    const zoom = readSettings().zoom
    if (zoom) w.webContents.setZoomLevel(zoom)
  })
  // Back from the editor or the terminal: files may have been added to the project.
  w.on("focus", () => {
    ws.focusedAt = Date.now()
    void ws.engine.run("scan_project", {}, userCtx())
  })
  w.on("closed", () => {
    if (ws.win === w) ws.win = null
    looksDone(ws, "窗口关掉了")
    void ws.engine.flushHistory()
    retire(ws)
  })
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: "deny" }
  })
  w.webContents.on("will-navigate", (e, url) => {
    const own = RENDERER_URL ? url.startsWith(new URL(RENDERER_URL).origin) : url.startsWith("turnery://app/")
    if (own) return
    e.preventDefault()
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
  })
  void w.loadURL(RENDERER_URL ?? "turnery://app/desktop.html")
  titleWindow(ws, ws.engine.snapshot())
  return w
}

/** The workspace's window, made (without taking focus) when an agent needs one and the person closed it. */
async function ensureWindow(ws: Workspace) {
  if (!ws.win) createWindow(ws, "inactive")
  let timer: NodeJS.Timeout | undefined
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Turnery 窗口没有在 20 秒内准备好")), 20_000)
  })
  try {
    await Promise.race([ws.ready, late])
  } finally {
    clearTimeout(timer)
  }
  if (!ws.win) throw new Error("Turnery 窗口刚被关掉了")
  return ws.win
}

/** Bring a workspace's window to the front (made if needed). */
function present(ws: Workspace) {
  if (!ws.win) createWindow(ws, "focus")
  else if (!headless) {
    if (ws.win.isMinimized()) ws.win.restore()
    ws.win.show()
    ws.win.focus()
  }
  ws.focusedAt = Date.now()
}

/** The person is here: show the Dock icon and every window. */
function leaveHeadless() {
  if (!headless) return
  headless = false
  void app.dock?.show()
  const shown = workspaces.filter((w) => w.win)
  for (const ws of shown) ws.win!.show()
  if (!shown.length) present(lastUsed() ?? newWorkspace())
}

/** The person's menu and window actions. */
const userCtx = (part?: string): CallContext => ({ actor: "user", part, currentOnly: true })

// -------------------------------------------------------- where calls go

/**
 * An agent's call goes to the window of the project it's about: the one that has the file or folder
 * open, else the agent's own window (open_project of another project: an empty window or a new one),
 * else an empty one, else a new one. An agent stays with its window.
 */
async function agentRun(command: string, input: unknown, ctx: CallContext) {
  lastAgentCall = Date.now()
  const stopped = stoppedForUpdate()
  if (stopped) return stopped
  const at = ctx.cwd ? starts.get(canonical(ctx.cwd)) : undefined
  if (at) {
    const run = startCall(at, command, input, ctx)
    at.ws.agentAt = Date.now()
    if (ctx.session) sessions.set(ctx.session, at.ws)
    return run
  }
  const ws = await routeAgent(command, input, ctx)
  ws.agentAt = Date.now()
  if (ctx.session) sessions.set(ctx.session, ws)
  return ws.engine.run(command, input, ctx)
}

/** A call from a start page's conversation, whoever answers in it. */
function startCall(at: { ws: Workspace; start: StartChat }, command: string, input: unknown, ctx: CallContext) {
  const projects = canonical(PROJECTS_DIR)
  // A project another window has open already: the conversation goes on there, never with a second engine on the same files.
  const named = command === "space_open" ? spaceProjectPath(input) : opensProject(at.start, projects, at.ws.engine.projectRoot, command, input)
  const owner = named ? projectOwner(canonical(named)) : undefined
  if (owner) at.ws = owner
  // Named in full from here on: a short name would mean something else in the window that has it.
  const given = owner && command === "open_project" ? { ...(input as object), path: named } : input
  return runInStart(at.start, projects, at.ws.engine, command, given, ctx, (root) => {
    // An agent told a full path puts it there, and that is said: not temporary.
    if (at.start.place.kind === "temporary" && inside(projects, root)) markTemporary(root, true)
    refreshMenu()
  })
}

/** Where the person said the project goes, as a folder; throws, in words, when that isn't possible (any more). */
function placeBase(place: NewProjectPlace): { base: string; space: string | null } {
  if (place.kind === "folder") {
    if (!statSync(place.dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error(tm(`没有这个文件夹了：${place.dir}。换一个地方放新项目。`, `This folder is gone: ${place.dir}. Pick another place for the new project.`))
    return { base: canonical(place.dir), space: null }
  }
  if (place.kind === "space") {
    const space = readSpaces().find((s) => s.id === place.id)
    if (!space || !existsSync(space.dir)) throw new Error(tm("这台电脑上没有这个共享空间了。换一个地方放新项目。", "This shared space isn’t on this computer any more. Pick another place for the new project."))
    if (space.readOnly) throw new Error(tm(`空间「${space.name}」你只能读，不能在里面建项目。换一个地方放新项目。`, `You can only read the space “${space.name}”. Pick another place for the new project.`))
    return { base: canonical(space.dir), space: space.name }
  }
  mkdirSync(PROJECTS_DIR, { recursive: true })
  return { base: canonical(PROJECTS_DIR), space: null }
}

const placeOf = (p: unknown): NewProjectPlace => {
  const { kind, id, dir } = (p && typeof p === "object" ? p : {}) as { kind?: unknown; id?: unknown; dir?: unknown }
  if (kind === "space" && typeof id === "string") return { kind, id }
  if (kind === "folder" && typeof dir === "string" && path.isAbsolute(dir)) return { kind, dir }
  return { kind: kind === "local" ? "local" : "temporary" }
}

/** A turn begins in a window: when that is on its start page, what the turn needs to make the project itself. */
function beginStart(ws: Workspace, chat: string, said: unknown): StartTurn | null {
  if (!ws.engine.empty) return null
  const place = placeOf(said)
  const dir = canonical(workDir(HOME, chat))
  const start: StartChat = { dir, place, ...placeBase(place) }
  const at = { ws, start }
  starts.set(dir, at)
  talking.add(ws)
  // Whatever is asked of it goes to the window the conversation is about by then (`at.ws`): the end of the
  // turn too, which saves a version of what the turn changed.
  const engine = new Proxy(ws.engine, {
    get(_, key) {
      if (key === "run") return async (command: string, input: unknown, ctx: CallContext) => stoppedForUpdate() ?? startCall(at, command, input, ctx)
      const value: unknown = Reflect.get(at.ws.engine, key)
      return typeof value === "function" ? value.bind(at.ws.engine) : value
    },
  })
  return { start, engine, end: () => void talking.delete(ws) }
}

/**
 * While the latest release requires this version to update (updater.ts), agents' calls stop here, the
 * built-in assistant's too (`stoppable`): a version with a security hole or a bug that damages files must
 * not keep working on them. The text is for the agent to pass on.
 */
function stoppedForUpdate(): CommandResult | null {
  const required = updater.required()
  if (!required) return null
  const mine = app.getVersion()
  const latest = "https://github.com/linjiejim/turnery/releases/latest"
  const why = required.why ? ta(`原因：${required.why.zh}\n`, `Why: ${required.why.en}\n`) : ""
  return {
    ok: false,
    text: `✗ ${ta(
      `这个版本的 Turnery（${mine}）已停用：${required.minimum} 之前的版本都要先更新才能再用，更新之前 Turnery 的工具都不能用。\n${why}请告诉用户：在 Turnery 窗口里点「重启以更新」，或者到 ${latest} 下载新版。`,
      `This version of Turnery (${mine}) is stopped: versions before ${required.minimum} must update before they can be used again, and Turnery’s tools don’t work until then.\n${why}Tell the person to click “Restart to update” in the Turnery window, or to download the new version from ${latest}.`,
    )}`,
  }
}

/** A project the built-in assistant asks for that another window has open: it would get a second engine on the same files. */
function openElsewhere(engine: Engine, command: string, input: unknown): CommandResult | null {
  const named = (input as { path?: unknown } | null)?.path
  const root = command === "space_open" ? spaceProjectPath(input) : command === "open_project" && typeof named === "string" && path.isAbsolute(named.trim()) ? named.trim() : null
  const owner = root ? projectOwner(canonical(root)) : undefined
  if (!owner || owner.engine === engine) return null
  return { ok: false, text: `✗ ${ta("这个项目在另一个窗口里打开着：请用户到那个窗口里接着说。", "This project is open in another window: ask the user to go on in that window.")}` }
}

/** The engine as the built-in assistant gets it: its calls stop like an agent's while an update is required. */
const stoppable = (engine: Engine): Engine =>
  new Proxy(engine, {
    get(target, key) {
      if (key === "run") return async (command: string, input: unknown, ctx: CallContext) => stoppedForUpdate() ?? openElsewhere(target, command, input) ?? target.run(command, input, ctx)
      const value: unknown = Reflect.get(target, key)
      return typeof value === "function" ? value.bind(target) : value
    },
  })

async function routeAgent(command: string, input: unknown, ctx: CallContext): Promise<Workspace> {
  const bound = ctx.session ? sessions.get(ctx.session) : undefined
  const mine = bound && workspaces.includes(bound) ? bound : undefined
  const named = (input as { path?: unknown } | null)?.path
  // A template or a package makes a new project: like open_project of another folder.
  if (command === "open_package" || (command === "template" && (input as { id?: unknown } | null)?.id)) return mine && vacant(mine) ? mine : fresh()
  const inSpace = command === "space_open" ? spaceProjectPath(input) : null
  const project = command === "open_project" && typeof named === "string" && named.trim() ? canonical(path.resolve(ctx.cwd ?? os.homedir(), named.trim())) : inSpace ? canonical(inSpace) : null
  const file = command === "open_part" && typeof named === "string" && named.trim() ? named : command !== "open_project" ? ctx.part : undefined
  if (project) {
    const owner = projectOwner(project)
    if (owner) return owner
    if (mine && vacant(mine)) return mine
    return fresh()
  }
  if (file) {
    const p = normalizePartPath(file, ctx.cwd)
    const owner = workspaces.find((w) => w.engine.owns(p))
    if (owner) return owner
    // A file outside every open project: the agent's own window follows it (only open_project opens another window).
    if (mine) return mine
    const ws = fresh()
    // Its window was closed and its engine let go: open the file again so the new window shows it.
    if (command !== "open_part") await ws.engine.run("open_part", { path: p }, { ...ctx, part: undefined })
    return ws
  }
  // No window yet and no file named: the window of the project the agent works in (its folder is
  // the cwd), as for an agent started from Turnery's chat window.
  const here = ctx.cwd ? projectAt(canonical(ctx.cwd)) : undefined
  return mine ?? here ?? lastUsed() ?? fresh()
}

/** The window whose project holds this folder: the deepest one when projects are nested (`/w` and `/w/sub`). */
function projectAt(dir: string) {
  let best: Workspace | undefined
  for (const w of workspaces) {
    const r = w.engine.projectRoot
    if (r !== null && (r === dir || inside(r, dir)) && (!best || r.length > best.engine.projectRoot!.length)) best = w
  }
  return best
}

/** An empty workspace (its window shown without taking focus), or a new one. */
function fresh() {
  const ws = emptyWorkspace() ?? newWorkspace()
  if (!ws.win) createWindow(ws, "inactive")
  return ws
}

/** Where a project the person opens goes: the window that has it, this one when it's empty, else a new window. */
function projectWindow(from: Workspace | null, root: string) {
  const owner = projectOwner(canonical(root))
  if (owner && owner.engine.projectRoot === canonical(root)) return owner
  if (from && vacant(from)) return from
  return emptyWorkspace() ?? newWorkspace()
}

async function openProjectAt(from: Workspace | null, root: string, create = false) {
  const ws = projectWindow(from, root)
  present(ws)
  if (ws.engine.projectRoot === canonical(root) && !create) return true
  const out = await ws.engine.run("open_project", { path: root, create }, userCtx())
  if (!out.ok) void dialog.showMessageBox({ type: "warning", message: create ? tm("没能新建项目", "Couldn’t create the project") : tm("没能打开项目", "Couldn’t open the project"), detail: out.text.replace(/^✗ /, "") })
  return out.ok
}

async function openForUser(from: Workspace | null, file: string, create = false) {
  if (file.toLowerCase().endsWith(PACKAGE_EXT)) return openPackageForUser(from, file)
  const p = normalizePartPath(path.resolve(file))
  const ws =
    workspaces.find((w) => w.engine.owns(p)) ??
    (from && !(from.engine.empty && talking.has(from)) && (from.engine.empty || !from.engine.projectRoot || inside(from.engine.projectRoot, canonical(path.dirname(p)))) ? from : (emptyWorkspace() ?? newWorkspace()))
  present(ws)
  const res = await ws.engine.openForUser(p, create)
  if (!res.ok && !res.cancelled) {
    const detail = res.text.replace(/^✗ /, "")
    // Headless, nobody is at a window: a dialog would jump in front of whatever the person is doing.
    if (headless) process.stderr.write(`[turnery] ${tm("打不开这个零件", "Can’t open this part")}: ${detail}\n`)
    else void dialog.showMessageBox({ type: "warning", message: tm("打不开这个零件", "Can’t open this part"), detail })
  }
  refreshMenu()
  return res.ok
}

/** Why something the person opened didn't open: a dialog, or (headless, nobody at a window) a line on stderr. */
function cantOpen(message: string, detail: string) {
  if (headless) process.stderr.write(`[turnery] ${message}: ${detail}\n`)
  else void dialog.showMessageBox({ type: "warning", message, detail })
}

/** A folder in ~/.turnery/projects for a new project: `name`, or `name 2`, `name 3`… whichever is free. */
function freeProjectDir(name: string) {
  mkdirSync(PROJECTS_DIR, { recursive: true })
  return freeDir(PROJECTS_DIR, name)
}

/** A package's or a template's files into the new folder `into` (the engine checks it all first), opened in a window. */
async function unpackForUser(from: Workspace | null, command: "open_package" | "template", input: Record<string, unknown>, into: string) {
  const ws = projectWindow(from, into)
  present(ws)
  const res = await ws.engine.run(command, input, userCtx())
  if (!res.ok) cantOpen(command === "template" ? tm("没能打开模板", "Couldn’t open the template") : tm("没能打开分享包", "Couldn’t open the package"), res.text.replace(/^✗ /, ""))
  refreshMenu()
  return res.ok
}

/** A .turnery package (Finder, the open dialog, `turnery open`): a new project in ~/.turnery/projects named after its title. */
async function openPackageForUser(from: Workspace | null, file: string) {
  let title: string
  try {
    // Nothing larger than a package may hold is read into memory to be refused there.
    if (statSync(file).size > PACKAGE_LIMITS.bytes) throw new Error(tm(`文件超过 ${PACKAGE_LIMITS.bytes / 1048576} MB，不是能打开的分享包`, `The file is over ${PACKAGE_LIMITS.bytes / 1048576} MB: not a package that can be opened`))
    title = (await readPackage(new Uint8Array(readFileSync(file)))).manifest.title
  } catch (err) {
    cantOpen(tm("没能打开分享包", "Couldn’t open the package"), err instanceof Error ? err.message : String(err))
    return false
  }
  const into = freeProjectDir(folderName(title))
  return unpackForUser(from, "open_package", { path: path.resolve(file), into }, into)
}

/** The template library (dist/templates) for the welcome page, each with its picture. */
async function templateCards(): Promise<TemplateCard[]> {
  const lib = templateLibrary(distDir)
  const list = await lib.list()
  return Promise.all(
    list.map(async (t) => {
      const png = await lib.read(t.preview)
      return { ...t, image: png ? `data:image/png;base64,${Buffer.from(png).toString("base64")}` : "" }
    }),
  )
}

/** A template as a new project in ~/.turnery/projects, named after its title in the window's language. */
async function openTemplate(from: Workspace | null, id: string) {
  const t = (await templateLibrary(distDir).list()).find((x) => x.id === id)
  if (!t) return false
  const into = freeProjectDir(folderName(t.title[currentLang()]))
  return unpackForUser(from, "template", { id, into }, into)
}

/**
 * The example the welcome page offers: the sensor enclosure template, copied
 * into ~/.turnery/projects/sensor-enclosure the first time and opened from there after that, so what the
 * person changes in it stays theirs.
 */
const EXAMPLE = { dir: "sensor-enclosure", part: "enclosure.turnery.json" }
async function openExample(from: Workspace | null) {
  const dest = path.join(PROJECTS_DIR, EXAMPLE.dir)
  const file = path.join(dest, EXAMPLE.part)
  if (!existsSync(file)) return unpackForUser(from, "template", { id: EXAMPLE.dir, into: dest }, dest)
  return (await openProjectAt(from, dest)) && (await openForUser(workspaces.find((w) => w.engine.projectRoot === canonical(dest)) ?? from, file))
}

// -------------------------------------------------------------------- dialogs

const saveDialog = (ws: Workspace | null, o: SaveDialogOptions) => (ws?.win ? dialog.showSaveDialog(ws.win, o) : dialog.showSaveDialog(o))
const openDialog = (ws: Workspace | null, o: OpenDialogOptions) => (ws?.win ? dialog.showOpenDialog(ws.win, o) : dialog.showOpenDialog(o))

async function newPartDialog(ws: Workspace | null) {
  const project = ws?.engine.snapshot().project
  const dir = project ? path.join(project.root, "parts") : PROJECTS_DIR
  mkdirSync(PROJECTS_DIR, { recursive: true })
  const res = await saveDialog(ws, {
    title: tm("新建零件", "New part"),
    defaultPath: path.join(dir, `${tm("零件", "part")}${PART_EXT}`),
    filters: [{ name: tm("Turnery 零件", "Turnery parts"), extensions: ["json"] }],
    properties: ["createDirectory", "showOverwriteConfirmation"],
  })
  if (res.canceled || !res.filePath) return null
  const file = res.filePath.endsWith(".json") ? res.filePath : `${res.filePath}${PART_EXT}`
  return (await openForUser(ws, file, true)) ? file : null
}

/** A new project folder: in ~/.turnery/projects, named by the time unless the person types a name. */
async function newProjectDialog(ws: Workspace | null) {
  mkdirSync(PROJECTS_DIR, { recursive: true })
  const res = await saveDialog(ws, {
    title: tm("新建项目", "New project"),
    message: tm("项目是一个文件夹：里面放装配、零件和共用的参数", "A project is a folder: its assemblies, parts and shared parameters"),
    nameFieldLabel: tm("项目名", "Project name"),
    defaultPath: path.join(PROJECTS_DIR, projectStamp()),
    properties: ["createDirectory", "showOverwriteConfirmation"],
  })
  if (res.canceled || !res.filePath) return null
  return (await openProjectAt(ws, res.filePath, true)) ? res.filePath : null
}

async function openProjectDialog(ws: Workspace | null) {
  const res = await openDialog(ws, { title: tm("打开项目文件夹", "Open a project folder"), defaultPath: existsSync(PROJECTS_DIR) ? PROJECTS_DIR : undefined, properties: ["openDirectory", "createDirectory"] })
  if (res.canceled || !res.filePaths[0]) return null
  return (await openProjectAt(ws, res.filePaths[0])) ? res.filePaths[0] : null
}

/** Something to put in the open assembly: a part or assembly file, or a STEP. */
async function pickFileDialog(ws: Workspace, kind: "part" | "step") {
  const doc = ws.engine.docState()
  const res = await openDialog(ws, {
    title: kind === "step" ? tm("选一个 STEP 文件", "Choose a STEP file") : tm("选一个零件或装配", "Choose a part or assembly"),
    defaultPath: doc ? path.dirname(doc.path) : undefined,
    filters: kind === "step" ? [{ name: "STEP", extensions: ["step", "stp"] }] : [{ name: tm("Turnery 零件和装配", "Turnery parts and assemblies"), extensions: ["json"] }],
    properties: ["openFile"],
  })
  return res.canceled ? null : (res.filePaths[0] ?? null)
}

/** A folder to add to the component library, or to put new projects in. */
async function pickFolderDialog(ws: Workspace, what: "library" | "projects") {
  const res = await openDialog(ws, { title: what === "library" ? tm("选一个元件库文件夹", "Choose a component library folder") : tm("新项目放在哪个文件夹里", "Pick the folder the new project goes into"), properties: ["openDirectory", "createDirectory"] })
  return res.canceled ? null : (res.filePaths[0] ?? null)
}

/** A part, an assembly, or a project folder. */
async function openPartDialog(ws: Workspace | null) {
  const res = await openDialog(ws, {
    title: tm("打开零件、装配或项目文件夹", "Open a part, assembly or project folder"),
    filters: [{ name: tm("Turnery 零件、装配和分享包", "Turnery parts, assemblies and packages"), extensions: ["json", "turnery"] }],
    properties: ["openFile", "openDirectory"],
  })
  const picked = res.canceled ? null : res.filePaths[0]
  if (!picked) return null
  if (statSync(picked, { throwIfNoEntry: false })?.isDirectory()) return (await openProjectAt(ws, picked)) ? picked : null
  return (await openForUser(ws, picked)) ? picked : null
}

const EXPORT_NAMES = (): Record<ExportFormat, string> => ({
  step: "STEP",
  stl: "STL",
  "3mf": "3MF",
  py: tm("build123d 代码", "build123d code"),
  json: tm("特征树 JSON", "feature tree JSON"),
  turnery: tm("分享包", "package"),
})

const dropEmptyDir = (dir: string, created: boolean) => {
  if (!created) return
  try {
    rmdirSync(dir)
  } catch {
    /* non-empty or already removed */
  }
}

async function exportDialog(ws: Workspace | null, format: ExportFormat) {
  const doc = ws?.engine.docState()
  if (!ws || !doc) return
  const dir = exportDirFor(doc.path, ws.engine.projectRoot)
  const created = !existsSync(dir)
  if (created) mkdirSync(dir, { recursive: true })
  const res = await saveDialog(ws, {
    title: tm(`导出 ${EXPORT_NAMES()[format]}`, `Export ${EXPORT_NAMES()[format]}`),
    defaultPath: path.join(dir, `${doc.name}.${format}`),
  })
  if (res.canceled || !res.filePath) {
    dropEmptyDir(dir, created)
    return
  }
  if (!inside(dir, res.filePath)) dropEmptyDir(dir, created)
  const out = await ws.engine.run("export", { path: res.filePath, format }, userCtx(doc.path))
  if (!out.ok) void dialog.showMessageBox({ type: "warning", message: tm("导出失败", "Export failed"), detail: out.text })
  else shell.showItemInFolder(out.path ?? res.filePath)
}

/** Export the current part as 3MF into exports/ and open it in the user's slicer. */
async function exportAndOpenSlicer(ws: Workspace | null) {
  const doc = ws?.engine.docState()
  if (!ws || !doc) return
  const out = await ws.engine.run("export", { format: "3mf" }, userCtx(doc.path))
  if (!out.ok || !out.path) {
    void dialog.showMessageBox({ type: "warning", message: tm("导出失败", "Export failed"), detail: out.text })
    return
  }
  const opened = await openExportedFile(out.path, { format: "3mf" })
  if (!opened.ok) {
    void dialog.showMessageBox({
      type: "warning",
      message: tm("已导出 3MF，但没能打开切片软件", "Exported 3MF, but couldn’t open a slicer"),
      detail: `${opened.reason}\n\n${out.path}`,
    })
    shell.showItemInFolder(out.path)
  }
}

/** A picture or line drawing of the view (「导出视图」): saved where the person says, under exports/ by default. */
async function saveFigureDialog(ws: Workspace | null, figure: { format: "png" | "svg"; data: string }) {
  // Only what the window makes: a PNG data URL or SVG text.
  const PNG = "data:image/png;base64,"
  if (typeof figure?.data !== "string" || (figure.format !== "png" && figure.format !== "svg")) return null
  if (figure.format === "png" && !figure.data.startsWith(PNG)) return null
  const doc = ws?.engine.docState()
  const png = figure.format === "png"
  const dir = doc ? exportDirFor(doc.path, ws?.engine.projectRoot) : app.getPath("documents")
  const created = Boolean(doc) && !existsSync(dir)
  if (created) mkdirSync(dir, { recursive: true })
  const res = await saveDialog(ws, {
    title: png ? tm("导出视图图片", "Export a picture of the view") : tm("导出线稿", "Export a line drawing"),
    defaultPath: path.join(dir, `${doc?.name ?? PRODUCT}-${png ? tm("视图", "view") : tm("线稿", "drawing")}.${figure.format}`),
    filters: [{ name: png ? tm("PNG 图片", "PNG image") : tm("SVG 线稿", "SVG line drawing"), extensions: [figure.format] }],
    properties: ["createDirectory", "showOverwriteConfirmation"],
  })
  if (res.canceled || !res.filePath) {
    dropEmptyDir(dir, created)
    return null
  }
  if (!inside(dir, res.filePath)) dropEmptyDir(dir, created)
  writeFileSync(res.filePath, png ? Buffer.from(figure.data.slice(PNG.length), "base64") : figure.data)
  shell.showItemInFolder(res.filePath)
  return res.filePath
}

/** Project folders opened lately that are still there, for the menu. */
const recentProjects = () => recentRoots().slice(0, 8)

/** Back to the start page: this window's project and files close (the files stay as they are). */
async function goHome(ws: Workspace | null) {
  if (ws) await ws.engine.run("close_project", {}, userCtx())
}

// ---------------------------------------------------------------- the menu

const updater = createUpdater({
  status: (s) => {
    for (const ws of workspaces) ws.win?.webContents.send("turnery:update", s)
  },
  // The answer to 检查更新…: in the window in front when there is one, otherwise a dialog.
  notice: (n) => {
    const ws = focused()
    if (ws?.win) ws.win.webContents.send("turnery:notice", n)
    else void dialog.showMessageBox({ type: n.tone === "error" ? "warning" : "info", message: n.text })
  },
})

function send(action: MenuAction) {
  focused()?.win?.webContents.send("turnery:menu", action)
}

/** ⌘= / ⌘- / ⌘0: the whole window, every window (they share one origin), kept for the next launch. */
function zoom(step: -1 | 0 | 1) {
  const front = focused()?.win ?? BrowserWindow.getAllWindows()[0]
  const level = step === 0 ? 0 : Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, (front?.webContents.getZoomLevel() ?? 0) + step * 0.5))
  for (const ws of workspaces) ws.win?.webContents.setZoomLevel(level)
  writeSettings({ ...readSettings(), zoom: level })
}

/** The `turnery` executable: inside the app bundle when packaged, the repo's bin/ in development. */
function turneryBin() {
  return app.isPackaged ? path.join(process.resourcesPath, "bin", "turnery") : path.join(app.getAppPath(), "bin", "turnery")
}

let menuKey: string | null = null

/** The app menu; rebuilt only when the recent lists change (the engines send snapshots on every agent call). */
function refreshMenu() {
  const mac = process.platform === "darwin"
  const projects = recentProjects()
  const paths = readRecent()
    .filter((p) => existsSync(p) && !projects.some((r) => inside(r, p)))
    .slice(0, 10)
  const slicers = detectInstalledSlicers()
  const slicer = preferredSlicer(slicers)
  // The language and slicer choice are part of it: switching either must rebuild the menu even with the same recent files.
  const key = [currentLang(), slicer?.spec.id ?? "", slicers.map((s) => s.spec.id).join(","), ...projects.map((p) => p), "", ...paths].join("\n")
  if (key === menuKey) return
  menuKey = key
  const tilde = (p: string) => p.replace(os.homedir(), "~")
  const recent: MenuItemConstructorOptions[] = [
    ...projects.map((root) => ({ label: tilde(root), click: () => void openProjectAt(focused(), root) })),
    ...(projects.length && paths.length ? [{ type: "separator" as const }] : []),
    ...paths.map((p) => ({ label: tilde(p), click: () => void openForUser(focused(), p) })),
  ]
  const template: MenuItemConstructorOptions[] = [
    ...(mac
      ? [
          {
            label: PRODUCT,
            submenu: [
              { role: "about" as const },
              { label: tm("检查更新…", "Check for updates…"), click: () => void updater.check(true) },
              { label: tm("查看更新内容…", "What’s new…"), click: () => send("whats-new") },
              {
                label: tm("自动检查更新", "Check for updates automatically"),
                type: "checkbox" as const,
                checked: updater.supported && updater.autoUpdate,
                enabled: updater.supported,
                click: (item: Electron.MenuItem) => updater.setAutoUpdate(item.checked),
              },
              { type: "separator" as const },
              { label: tm("接入 Agent…", "Connect an agent…"), click: () => send("agent-setup") },
              { type: "separator" as const },
              { role: "services" as const },
              { type: "separator" as const },
              { role: "hide" as const },
              { role: "hideOthers" as const },
              { role: "unhide" as const },
              { type: "separator" as const },
              { role: "quit" as const },
            ],
          },
        ]
      : []),
    {
      label: tm("文件", "File"),
      submenu: [
        { label: tm("新建项目…", "New project…"), accelerator: "CmdOrCtrl+Shift+N", click: () => void newProjectDialog(focused()) },
        { label: tm("打开项目…", "Open project…"), accelerator: "CmdOrCtrl+Shift+O", click: () => void openProjectDialog(focused()) },
        { label: tm("新建窗口", "New window"), accelerator: "CmdOrCtrl+Alt+N", click: () => present(newWorkspace()) },
        { type: "separator" },
        { label: tm("新建零件…", "New part…"), accelerator: "CmdOrCtrl+N", click: () => void newPartDialog(focused()) },
        { label: tm("打开…", "Open…"), accelerator: "CmdOrCtrl+O", click: () => void openPartDialog(focused()) },
        { label: tm("打开最近", "Open recent"), enabled: recent.length > 0, submenu: recent },
        { type: "separator" },
        { label: tm("回到首页", "Back to start"), accelerator: "CmdOrCtrl+Shift+H", click: () => void goHome(focused()) },
        { type: "separator" },
        { label: tm("共享空间…", "Shared spaces…"), click: () => send("spaces") },
        { label: tm("上传到共享空间…", "Upload to a shared space…"), click: () => send("upload-space") },
        { type: "separator" },
        { label: tm("导出 STEP…", "Export STEP…"), accelerator: "CmdOrCtrl+E", click: () => void exportDialog(focused(), "step") },
        { label: tm("导出 STL…", "Export STL…"), accelerator: "CmdOrCtrl+Shift+E", click: () => void exportDialog(focused(), "stl") },
        { label: tm("导出 3MF…", "Export 3MF…"), click: () => void exportDialog(focused(), "3mf") },
        { label: tm("导出分享包…", "Export package…"), click: () => void exportDialog(focused(), "turnery") },
        {
          label: slicer ? tm(`在 ${slicer.spec.name} 中打开 3MF`, `Open 3MF in ${slicer.spec.name}`) : tm("在切片软件中打开 3MF", "Open 3MF in slicer"),
          click: () => void exportAndOpenSlicer(focused()),
        },
        ...(slicers.length > 1
          ? [
              {
                label: tm("默认切片软件", "Default slicer"),
                submenu: slicers.map((s) => ({
                  label: s.spec.name,
                  type: "radio" as const,
                  checked: slicer?.spec.id === s.spec.id,
                  click: () => {
                    writeSettings({ ...readSettings(), slicer: s.spec.id })
                    refreshMenu()
                  },
                })),
              },
            ]
          : []),
        { type: "separator" },
        mac ? { role: "close" } : { role: "quit" },
      ],
    },
    {
      label: tm("编辑", "Edit"),
      submenu: [
        // The window decides: undo typing in a field, or undo the last change to the model.
        { label: tm("撤销", "Undo"), accelerator: "CmdOrCtrl+Z", click: () => send("undo") },
        { label: tm("重做", "Redo"), accelerator: "Shift+CmdOrCtrl+Z", click: () => send("redo") },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: tm("视图", "View"),
      submenu: [
        ...(app.isPackaged ? [] : [{ role: "reload" as const }, { role: "toggleDevTools" as const }, { type: "separator" as const }]),
        { label: tm("实际大小", "Actual size"), accelerator: "CmdOrCtrl+0", click: () => zoom(0) },
        { label: tm("放大", "Zoom in"), accelerator: "CmdOrCtrl+=", click: () => zoom(1) },
        // ⌘+ (with Shift on most keyboards) and the keypad do the same, without more rows in the menu.
        { label: tm("放大", "Zoom in"), accelerator: "CmdOrCtrl+Plus", visible: false, acceleratorWorksWhenHidden: true, click: () => zoom(1) },
        { label: tm("放大", "Zoom in"), accelerator: "CmdOrCtrl+numadd", visible: false, acceleratorWorksWhenHidden: true, click: () => zoom(1) },
        { label: tm("缩小", "Zoom out"), accelerator: "CmdOrCtrl+-", click: () => zoom(-1) },
        { label: tm("缩小", "Zoom out"), accelerator: "CmdOrCtrl+numsub", visible: false, acceleratorWorksWhenHidden: true, click: () => zoom(-1) },
        { type: "separator" },
        // The 3D view's one-letter keys (V C R P M X D E A F H I, ? for all) live in the window, not here:
        // a menu shortcut without ⌘ would eat the letter when typing in a field.
        { label: tm("左栏", "Left sidebar"), accelerator: "CmdOrCtrl+B", click: () => send("toggle-left") },
        { label: tm("右栏", "Right sidebar"), accelerator: "Alt+CmdOrCtrl+B", click: () => send("toggle-right") },
        { type: "separator" },
        { label: tm("后退", "Back"), accelerator: "CmdOrCtrl+[", click: () => send("back") },
        { label: tm("前进", "Forward"), accelerator: "CmdOrCtrl+]", click: () => send("forward") },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    { role: "windowMenu" },
    {
      role: "help",
      submenu: [
        { label: tm("接入 Agent…", "Connect an agent…"), click: () => send("agent-setup") },
        { type: "separator" },
        // The course on the website, in the window's language: opens in the browser.
        { label: tm("在线学习建模", "Learn modeling online"), click: () => void shell.openExternal(learnUrl(currentLang())) },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

/** The learning section of the website in a language: https://turnery.linjiejim.com/learn, or /en/learn. */
export const learnUrl = (lang: "zh" | "en") => `${SITE_URL}${lang === "en" ? "/en" : ""}${learnPath.home}`

// ------------------------------------------------------------------------ IPC

function wireIpc() {
  // The window's language (its own choice, else the system's): the menus and dialogs follow it.
  // A change (switched in one window, which reloaded itself) reloads the other windows too: they share
  // the stored choice but each read it when it loaded.
  ipcMain.handle("turnery:set-language", (e, lang: unknown) => {
    const l = lang === "en" ? "en" : lang === "zh" ? "zh" : null
    if (!l) return
    // Before TURNERY_LANG changes below: until the window first says, the menus' language comes from it.
    const changed = setLang(l)
    // What agents read follows the window: live here, and for the next `turnery mcp` and CLI through
    // the settings (lang-boot.ts).
    if (agentLang() !== l) {
      setAgentLang(l)
      process.env.TURNERY_LANG = l
    }
    if (readSettings().lang !== l) writeSettings({ ...readSettings(), lang: l })
    if (!changed) return
    refreshMenu()
    for (const w of BrowserWindow.getAllWindows()) if (w.webContents !== e.sender && !w.webContents.isLoading()) w.webContents.reload()
  })
  ipcMain.handle("turnery:state", (e) => {
    const { engine } = wsOf(e)
    return { snapshot: engine.snapshot(), doc: engine.docState(), pick: engine.pickRequest() }
  })
  ipcMain.handle("turnery:call", (e, command: string, input: Record<string, unknown>, part?: string) => wsOf(e).engine.run(command, input, userCtx(part)))
  ipcMain.handle("turnery:kernel", (e, p: string, call: KernelCall) => wsOf(e).engine.kernelCall(p, call, true))
  ipcMain.handle("turnery:cancel-load", (e) => wsOf(e).engine.cancelLoading())
  ipcMain.handle("turnery:answer-pick", (e, id: string, answer: { info: PickInfo; text?: string } | null) => wsOf(e).engine.answerPick(id, answer))
  ipcMain.handle("turnery:open-part", (e) => openPartDialog(wsOf(e)))
  ipcMain.handle("turnery:new-part", (e) => newPartDialog(wsOf(e)))
  ipcMain.handle("turnery:new-project", (e) => newProjectDialog(wsOf(e)))
  ipcMain.handle("turnery:open-project", (e) => openProjectDialog(wsOf(e)))
  ipcMain.handle("turnery:open-project-at", (e, root: string) => openProjectAt(wsOf(e), String(root)))
  ipcMain.handle("turnery:projects", () => projectsHere())
  ipcMain.handle("turnery:hide-project", (_e, root: unknown, hidden: unknown) => {
    if (typeof root === "string") hideProject(root, hidden !== false)
    refreshMenu()
  })
  ipcMain.handle("turnery:open-example", (e) => openExample(wsOf(e)))
  ipcMain.handle("turnery:templates", () => templateCards())
  ipcMain.handle("turnery:open-template", (e, id: string) => openTemplate(wsOf(e), String(id)))
  agents = wireAgents(ipcMain, (e) => wsOf(e).engine, DIST)
  wireAssistant(ipcMain, (e) => stoppable(wsOf(e).engine), agents, (e, chat, place) => beginStart(wsOf(e), chat, place))
  const openRoots = () => workspaces.map((w) => w.engine.projectRoot).filter((r): r is string => Boolean(r))
  wireSpaces(ipcMain, (e) => wsOf(e).engine, openRoots)
  wireTemporary(ipcMain, (e) => wsOf(e).engine, (e) => wsOf(e).win, openRoots)
  ipcMain.handle("turnery:pick-folder", (e, what: unknown) => pickFolderDialog(wsOf(e), what === "projects" ? "projects" : "library"))
  ipcMain.handle("turnery:pick-file", (e, kind: "part" | "step") => pickFileDialog(wsOf(e), kind === "step" ? "step" : "part"))
  // A path from an answer too (`~/…`, relative to the project, or no longer there): only ever selected, never opened.
  ipcMain.handle("turnery:reveal", (e, p: string) => {
    // Relative to where the agent works (agents.ts cwdOf): the project, else the open part's folder.
    const snap = wsOf(e).engine.snapshot()
    const root = snap.project?.root ?? (snap.active ? path.dirname(snap.active) : null)
    const target = revealTarget(String(p), { home: os.homedir(), root, exists: existsSync, resolve: path.resolve, dirname: path.dirname })
    if (target) shell.showItemInFolder(target)
  })
  ipcMain.handle("turnery:export", (e, format: ExportFormat) => exportDialog(wsOf(e), format))
  ipcMain.handle("turnery:open-in-slicer", (e) => exportAndOpenSlicer(wsOf(e)))
  ipcMain.handle("turnery:save-figure", (e, figure: { format: "png" | "svg"; data: string }) => saveFigureDialog(wsOf(e), figure))
  ipcMain.handle("turnery:agent-setup", () => agentSetup(turneryBin()))
  ipcMain.handle("turnery:copy", (_e, text: string) => clipboard.writeText(String(text)))
  ipcMain.handle("turnery:update", () => updater.status())
  ipcMain.handle("turnery:restart-to-update", () => updater.restart())
  ipcMain.handle("turnery:fullscreen", (e) => BrowserWindow.fromWebContents(e.sender)?.isFullScreen() ?? false)
  ipcMain.on("turnery:renderer-ready", (e) => workspaces.find((w) => w.win?.webContents === e.sender)?.markReady())
  ipcMain.on("turnery:look-done", (e, id: number, res: { images?: string[]; error?: string }) => {
    const ws = workspaces.find((w) => w.win?.webContents === e.sender)
    const l = ws?.looks.get(id)
    if (!ws || !l) return
    ws.looks.delete(id)
    if (res.images) l.resolve(res.images)
    else l.reject(new Error(res.error ?? "窗口没有画出视图"))
  })
}

// ---------------------------------------------------------------------- start

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  adoptLegacyHome()
  app.on("before-quit", () => (quitting = true))
  app.on("second-instance", (_e, argv) => {
    if (quitting) return updater.openAgain(filesIn(argv), argv)
    // Another agent starting the app: it's already here, nothing to show.
    if (argv.includes("--from-agent")) return
    leaveHeadless()
    const files = filesIn(argv)
    if (files.length) for (const f of files) void openForUser(focused(), f)
    else present(focused() ?? newWorkspace())
  })

  void app.whenReady().then(async () => {
    const fromAgent = process.argv.includes("--from-agent") || headless
    if (updater.stepAside(pendingOpen, !fromAgent)) return app.quit()
    protocol.handle("turnery", async (req) => {
      const url = new URL(req.url)
      if (url.pathname === "/project-cover") {
        const cover = coverAt(url, [...projectsHere().map((p) => p.root), ...spaceRoots()])
        return cover ? net.fetch(pathToFileURL(cover).toString()) : new Response("not found", { status: 404 })
      }
      const file = path.normalize(path.join(RENDERER_DIR, decodeURIComponent(url.pathname)))
      if (!file.startsWith(RENDERER_DIR + path.sep)) return new Response("not found", { status: 404 })
      const res = await net.fetch(pathToFileURL(file).toString())
      const headers = new Headers(res.headers)
      headers.set("Content-Security-Policy", CSP)
      return new Response(res.body, { status: res.status, headers })
    })
    wireIpc()
    const first = newWorkspace()
    refreshMenu()
    const rpc = await serveEngine(agentRun, __TURNERY_VERSION__)
    writeEngineInfo({ port: rpc.port, token: rpc.token, pid: process.pid, version: __TURNERY_VERSION__, startedAt: Date.now() })
    writeAppInfo({ exec: process.execPath, args: app.isPackaged ? [] : [app.getAppPath()] })
    engineReady = true
    // Before any file is opened: a big one takes a while, and Turnery may be quit meanwhile.
    saveBeforeQuit(
      app,
      () => Promise.all(workspaces.map((ws) => ws.engine.flushHistory().catch(() => {}))),
      () => {
        updater.installOnQuit()
        clearEngineInfo(process.pid)
        void rpc.close()
        agents?.dispose()
        for (const ws of [...workspaces]) ws.dispose()
        endWithin(8)
      },
    )
    updater.start()
    clearWorkDirs(HOME)
    // The start page, unless a file was asked for: the project worked on last may take long to load, and it
    // is the first one listed there.
    createWindow(first, fromAgent ? "inactive" : "focus")

    app.on("activate", () => {
      if (headless || quitting) return
      const shown = workspaces.filter((w) => w.win)
      if (!shown.length) present(lastUsed() ?? newWorkspace())
    })
    // Windows closed while an agent worked in them; a headless app nobody uses.
    setInterval(() => {
      for (const ws of [...workspaces]) retire(ws)
      if (headless && Date.now() - lastAgentCall > HEADLESS_IDLE_MS && !workspaces.some((w) => w.engine.snapshot().agent.busy)) app.quit()
    }, 60_000).unref()
    for (const f of pendingOpen.splice(0)) await openForUser(first, f)
  })

  // The engines keep serving agents with every window closed (macOS convention); `look` opens a new one.
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit()
  })
}
