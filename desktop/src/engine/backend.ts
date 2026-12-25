// Where the MCP server and the CLI send commands: the running app's engine
// (so the person sees every step), starting the app if needed, or, without a
// window, an engine of their own in this process (pictures drawn by a headless browser).
import { spawn } from "node:child_process"
import { randomBytes } from "node:crypto"
import { statSync } from "node:fs"
import { partAfter } from "../../../app/src/desktop/core/engine"
import type { CallContext, CommandResult } from "../../../app/src/desktop/core/protocol"
import { bundleOf } from "../update/install"
import { installUnderWay } from "../update/installing"
import { HOME, readAppInfo, readEngineInfo, type EngineInfo } from "./home"
import { startEngine } from "./host"
import { OffscreenScreen } from "./offscreen"
import { openExportedFile } from "./slicer"
import type { CallBody } from "./rpc"
import { ta } from "../../../app/src/lib/agent-lang"

declare const __TURNERY_VERSION__: string | undefined

export type Ctx = Omit<CallContext, "actor"> & { actor?: "agent" | "assistant" }

export interface Backend {
  readonly kind: "app" | "local"
  call(command: string, input: unknown, ctx: Ctx): Promise<CommandResult>
  close(): Promise<void>
}

export type ConnectOptions = {
  /** Start the app when it isn't running. */
  launch: boolean
  /** Start it without windows (`--headless`): it runs in the background, `look` still renders. */
  hidden?: boolean
  /** Never use the app, even when it runs (`--no-app`). */
  noApp?: boolean
  /** Fall back to an in-process engine (no window: look drawn by a headless browser, no picks). */
  fallback: boolean
  /** The build output folder (has kernel/kernel-thread.mjs). */
  distDir: URL
  log?: (msg: string) => void
  /** Who the app takes these calls to be (its window, its last part); default: this process only. */
  session?: string
}

async function alive(info: EngineInfo | null): Promise<EngineInfo | null> {
  if (!info) return null
  try {
    const res = await fetch(`http://127.0.0.1:${info.port}/health`, { signal: AbortSignal.timeout(1500) })
    const body = (await res.json()) as { name?: string; pid?: number }
    return res.ok && body.name === "turnery" && body.pid === info.pid ? info : null
  } catch {
    return null
  }
}

export const runningApp = () => alive(readEngineInfo())

class AppBackend implements Backend {
  readonly kind = "app"
  constructor(private info: EngineInfo) {}
  async call(command: string, input: unknown, ctx: Ctx): Promise<CommandResult> {
    const res = await fetch(`http://127.0.0.1:${this.info.port}/call`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.info.token}` },
      body: JSON.stringify({ command, input, ctx } satisfies CallBody),
    })
    if (!res.ok) throw new Error(ta(`Turnery 返回 HTTP ${res.status}`, `Turnery returned HTTP ${res.status}`))
    return (await res.json()) as CommandResult
  }
  async close() {}
}

class LocalBackend implements Backend {
  readonly kind = "local"
  private started: ReturnType<typeof startEngine>
  private screen: OffscreenScreen
  constructor(distDir: URL, allowOpen = false) {
    const screen = new OffscreenScreen(distDir)
    this.screen = screen
    this.started = startEngine({ distDir, screen: () => screen, openFile: allowOpen ? openExportedFile : undefined })
  }
  call(command: string, input: unknown, ctx: Ctx) {
    return this.started.engine.run(command, input, { actor: "agent", ...ctx })
  }
  async close() {
    // What this process changed is saved as a version before it goes.
    await this.started.engine.flushHistory()
    this.started.engine.dispose()
    await Promise.all([this.started.kernel.dispose(), this.screen.close()])
  }
}

/**
 * Whether the app can open windows for this user. On a Mac only the person logged in at the screen has a
 * desktop (an ssh session of theirs shares it); with nobody logged in, or someone else, the app can't
 * start, so the engine runs here instead.
 */
function hasDesktop(platform = process.platform) {
  if (platform !== "darwin") return true
  try {
    return statSync("/dev/console").uid === process.getuid?.()
  } catch {
    return true
  }
}

/** Start the app in the background: its window shows without taking focus, or not at all when `hidden`. */
export function launchApp(hidden = false): boolean {
  const app = readAppInfo()
  if (!app) return false
  const env = { ...process.env }
  // We may be running as Node inside Electron; the app must not.
  delete env.ELECTRON_RUN_AS_NODE
  try {
    const child = spawn(app.exec, [...app.args, "--from-agent", ...(hidden ? ["--headless"] : [])], { detached: true, stdio: "ignore", env })
    child.on("error", () => {})
    child.unref()
    return true
  } catch {
    return false
  }
}

/** An update is being put in place: the app would only step aside (update/installing.ts), so it is started after that. Five minutes at most. */
async function waitForInstall(log?: (msg: string) => void) {
  const app = readAppInfo()
  const bundle = app && bundleOf(app.exec)
  if (!bundle || typeof __TURNERY_VERSION__ !== "string") return
  const end = Date.now() + 5 * 60_000
  for (let told = false; Date.now() < end && installUnderWay(bundle, HOME, __TURNERY_VERSION__); told = true) {
    if (!told) log?.(ta("正在安装 Turnery 的更新，装好就启动…", "A Turnery update is being installed; starting the app after that…"))
    await new Promise((r) => setTimeout(r, 500))
  }
}

async function waitForApp(ms: number) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    const info = await alive(readEngineInfo())
    if (info) return info
    await new Promise((r) => setTimeout(r, 300))
  }
  return null
}

export async function connect(opts: ConnectOptions): Promise<Backend> {
  if (opts.noApp) return new LocalBackend(opts.distDir)
  const running = await runningApp()
  if (running) return new AppBackend(running)
  const desktop = !opts.launch || hasDesktop()
  if (!desktop) opts.log?.(ta("这台 Mac 上你没有登录桌面，开不了 Turnery App：在本进程里建模，看图用浏览器在后台画。", "You aren’t logged in to this Mac’s desktop, so the Turnery app can’t start: modeling runs in this process, and pictures are drawn by a browser in the background."))
  if (opts.launch && desktop) await waitForInstall(opts.log)
  if (opts.launch && desktop && launchApp(opts.hidden)) {
    opts.log?.(ta("正在启动 Turnery App…", "Starting the Turnery app…"))
    const info = await waitForApp(30_000)
    if (info) return new AppBackend(info)
    opts.log?.(ta("Turnery App 没有在 30 秒内启动", "The Turnery app didn’t start within 30 seconds"))
  }
  if (opts.fallback) return new LocalBackend(opts.distDir, !opts.noApp && !opts.hidden)
  throw new Error(ta("Turnery App 没在运行。先打开 Turnery（或运行 turnery open），再试一次。", "The Turnery app isn’t running. Open Turnery (or run turnery open), then try again."))
}

/**
 * A connection that follows the app: uses it whenever it runs, starts it when
 * asked, and moves from a headless engine to the app as soon as one appears.
 */
export class Link {
  readonly session: string
  private backend: Promise<Backend> | null = null

  constructor(private opts: ConnectOptions) {
    this.session = opts.session ?? `s-${process.pid}-${randomBytes(3).toString("hex")}`
  }

  private async get(): Promise<Backend> {
    this.backend ??= connect(this.opts).catch((e) => {
      this.backend = null
      throw e
    })
    const b = await this.backend
    if (b.kind === "local" && !this.opts.noApp) {
      const app = await runningApp()
      if (app) {
        await b.close()
        this.backend = Promise.resolve(new AppBackend(app))
        return this.backend
      }
    }
    return b
  }

  get kind() {
    return this.backend ? this.backend.then((b) => b.kind) : Promise.resolve(null)
  }

  async call(command: string, input: unknown, ctx: Omit<Ctx, "session">): Promise<CommandResult> {
    // Every command names this agent's part: a backend we move to (headless → app, a restarted app)
    // doesn't know the session, and must not fall back to whatever the window shows.
    const full = { ...ctx, part: ctx.part ?? this.part, session: this.session }
    const b = await this.get()
    let res: CommandResult
    try {
      res = await b.call(command, input, full)
    } catch (e) {
      // The app quit (or restarted): the request never arrived, so it's safe to send it again.
      const code = (e as { cause?: { code?: string } }).cause?.code
      if (b.kind !== "app" || code !== "ECONNREFUSED") throw e
      this.backend = null
      res = await (await this.get()).call(command, input, full)
    }
    this.part = partAfter(this.part, command, res)
    return res
  }

  /** The part this agent opened last (absolute). */
  private part: string | undefined

  async close() {
    if (this.backend) await (await this.backend.catch(() => null))?.close()
  }
}
