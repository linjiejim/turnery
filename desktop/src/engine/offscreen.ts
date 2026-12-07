// Pictures without a window. When the engine runs in this process (no Turnery app: a Linux server, CI,
// a Mac nobody is logged in to), `look` and png exports are drawn by the machine's Chrome or Chromium
// running headless (browser.ts finds it), on the window's own drawing code (app/look.html,
// app/src/desktop/look-page.ts): the same pictures, and no browser shipped with Turnery.
//
// The browser talks Chrome's DevTools protocol over a pipe (no port is opened) and loads the page from
// dist/ by answering its requests itself; any other request is refused, so nothing goes to the network.
import { spawn, type ChildProcess } from "node:child_process"
import { mkdtempSync, rmSync } from "node:fs"
import { readFile } from "node:fs/promises"
import os from "node:os"
import path from "node:path"
import type { Readable, Writable } from "node:stream"
import type { Screen } from "../../../app/src/desktop/core/engine"
import { encodeLook } from "../../../app/src/desktop/core/look-wire"
import type { LookRequest } from "../../../app/src/desktop/core/protocol"
import { agentLang, ta } from "../../../app/src/lib/agent-lang"
import { browserArgs, findBrowser } from "./browser"

/** Never looked up: every request to it is answered from dist/. */
const ORIGIN = "http://turnery.invalid"
/** A browser nobody asked to draw for this long closes; the next look starts it again (a second or two). */
const IDLE_MS = 5 * 60_000
const START_MS = 30_000
const LOOK_MS = 60_000

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
}

type Message = { id?: number; method?: string; params?: Record<string, unknown>; sessionId?: string; result?: Record<string, unknown>; error?: { message: string } }

/** Chrome's DevTools protocol over --remote-debugging-pipe: JSON messages ending in a NUL byte. */
class Pipe {
  private seq = 0
  private pending = new Map<number, { resolve: (r: Record<string, unknown>) => void; reject: (e: Error) => void }>()
  private chunks: Buffer[] = []
  closed: Error | null = null
  onEvent: (m: Message) => void = () => {}

  constructor(
    private out: Writable,
    input: Readable,
  ) {
    input.on("data", (data: Buffer) => this.read(data))
    out.on("error", () => {})
  }

  private read(data: Buffer) {
    let start = 0
    for (let end = data.indexOf(0); end !== -1; end = data.indexOf(0, start)) {
      this.chunks.push(data.subarray(start, end))
      const text = Buffer.concat(this.chunks).toString("utf8")
      this.chunks = []
      start = end + 1
      const m = JSON.parse(text) as Message
      if (m.id === undefined) this.onEvent(m)
      else {
        const p = this.pending.get(m.id)
        this.pending.delete(m.id)
        if (m.error) p?.reject(new Error(m.error.message))
        else p?.resolve(m.result ?? {})
      }
    }
    if (start < data.length) this.chunks.push(data.subarray(start))
  }

  send<T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<T> {
    if (this.closed) return Promise.reject(this.closed)
    const id = ++this.seq
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (r: Record<string, unknown>) => void, reject })
      this.out.write(`${JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })}\0`)
    })
  }

  close(why: Error) {
    this.closed = why
    for (const p of this.pending.values()) p.reject(why)
    this.pending.clear()
  }
}

const within = <T>(ms: number, p: Promise<T>, why: () => string) => {
  let timer: NodeJS.Timeout | undefined
  return Promise.race([p, new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(why())), ms)))]).finally(() => clearTimeout(timer))
}

const noBrowser = () =>
  ta(
    "没有 Turnery 窗口，这台机器上也没找到 Chrome / Chromium 来出图。装一个（macOS 装 Google Chrome；Linux 用包管理器装 chromium，或 npx @puppeteer/browsers install chrome-headless-shell@stable），或用环境变量 TURNERY_CHROME 写它的路径；在有桌面的 Mac 上也可以先打开 Turnery App。",
    "There's no Turnery window, and no Chrome / Chromium on this machine to draw with. Install one (on macOS, Google Chrome; on Linux, chromium from the package manager, or npx @puppeteer/browsers install chrome-headless-shell@stable), or set TURNERY_CHROME to its path. On a Mac with a desktop you can also open the Turnery app first.",
  )

/** A running browser with the look page open; `gone` settles when it quits. */
type Drawer = { pipe: Pipe; session: string; child: ChildProcess; gone: Promise<never> }

/** The engine's screen when there is no window: draws with a headless browser, started on the first look. */
export class OffscreenScreen implements Screen {
  /** Pictures only: no one watches, and nothing can be picked in it. */
  readonly offscreen = true
  private drawer: Promise<Drawer> | null = null
  private idle: NodeJS.Timeout | undefined

  constructor(private distDir: URL) {}

  async look(req: LookRequest): Promise<string[]> {
    clearTimeout(this.idle)
    const d = await this.running()
    try {
      const expression = `window.turneryLook(${JSON.stringify(encodeLook(req))}, ${JSON.stringify(agentLang())})`
      const res = await within(LOOK_MS, d.pipe.send<{ result?: { value?: unknown }; exceptionDetails?: { text?: string; exception?: { description?: string } } }>("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, d.session), () =>
        ta("浏览器没有在 60 秒内画出视图", "The browser didn’t draw the views within 60 seconds"),
      )
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? "look failed")
      return res.result?.value as string[]
    } finally {
      this.idle = setTimeout(() => void this.close(), IDLE_MS)
      this.idle.unref()
    }
  }

  /** The browser, started if it isn't running (or quit since). */
  private running(): Promise<Drawer> {
    if (this.drawer) return this.drawer
    const started = this.start()
    const forget = () => {
      if (this.drawer === started) this.drawer = null
    }
    this.drawer = started
    started.then((d) => d.gone.catch(forget), forget)
    return started
  }

  private async start(): Promise<Drawer> {
    const exe = findBrowser({ env: process.env, platform: process.platform, home: os.homedir() })
    if (!exe) throw new Error(noBrowser())
    const profile = mkdtempSync(path.join(os.tmpdir(), "turnery-browser-"))
    const env = { ...process.env }
    delete env.ELECTRON_RUN_AS_NODE
    const child = spawn(exe, browserArgs({ profile, platform: process.platform, root: process.getuid?.() === 0 }), { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"], env })
    let said = ""
    child.stderr!.on("data", (b: Buffer) => (said = (said + b.toString("utf8")).slice(-2000)))
    const pipe = new Pipe(child.stdio[3] as Writable, child.stdio[4] as Readable)
    const lastWords = () => (said.trim() ? `\n${said.trim().split("\n").slice(-6).join("\n")}` : "")
    const gone = new Promise<never>((_, reject) => {
      const end = (why: Error) => {
        pipe.close(why)
        rmSync(profile, { recursive: true, force: true })
        reject(why)
      }
      child.on("error", (e) => end(new Error(ta(`启动不了浏览器 ${exe}：${e.message}`, `Couldn’t start the browser ${exe}: ${e.message}`))))
      child.on("exit", (code, signal) => end(new Error(ta(`浏览器 ${exe} 退出了（${signal ?? code}）`, `The browser ${exe} quit (${signal ?? code})`) + lastWords())))
    })
    gone.catch(() => {})
    const open = async (): Promise<Drawer> => {
      const { targetId } = await pipe.send<{ targetId: string }>("Target.createTarget", { url: "about:blank" })
      const { sessionId } = await pipe.send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true })
      pipe.onEvent = (m) => {
        if (m.method === "Fetch.requestPaused" && m.sessionId === sessionId) void this.serve(pipe, sessionId, m.params as { requestId: string; request: { url: string } })
      }
      // Every request stops here: the page's own files are answered from dist/, anything else is refused.
      await pipe.send("Fetch.enable", { patterns: [{ urlPattern: "*" }] }, sessionId)
      await pipe.send("Page.navigate", { url: `${ORIGIN}/look.html` }, sessionId)
      // The page is ready when its module has run.
      for (;;) {
        const r = await pipe.send<{ result?: { value?: unknown } }>("Runtime.evaluate", { expression: "typeof window.turneryLook", returnByValue: true }, sessionId)
        if (r.result?.value === "function") return { pipe, session: sessionId, child, gone }
        await new Promise((r) => setTimeout(r, 100))
      }
    }
    try {
      return await within(START_MS, Promise.race([open(), gone]), () => ta(`浏览器 ${exe} 没有在 30 秒内打开出图页`, `The browser ${exe} didn’t open the drawing page within 30 seconds`) + lastWords())
    } catch (e) {
      child.kill()
      throw e
    }
  }

  /** The page's own files: the renderer build, and the kernel's fonts for the labels. */
  private async serve(pipe: Pipe, sessionId: string, { requestId, request }: { requestId: string; request: { url: string } }) {
    const url = new URL(request.url)
    if (url.origin !== ORIGIN) return void pipe.send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" }, sessionId).catch(() => {})
    const at = decodeURIComponent(url.pathname)
    const file = at.split("/").includes("..") ? null : at.startsWith("/fonts/") ? new URL(`.${at}`, this.distDir) : new URL(`renderer${at}`, this.distDir)
    const body = file ? await readFile(file).catch(() => null) : null
    const reply = body
      ? { responseCode: 200, responseHeaders: [{ name: "Content-Type", value: TYPES[path.extname(at)] ?? "application/octet-stream" }], body: body.toString("base64") }
      : { responseCode: 404, responseHeaders: [], body: "" }
    await pipe.send("Fetch.fulfillRequest", { requestId, ...reply }, sessionId).catch(() => {})
  }

  /** Close the browser (the next look starts it again). */
  async close() {
    clearTimeout(this.idle)
    const d = await this.drawer?.catch(() => null)
    this.drawer = null
    if (!d) return
    await within(2000, d.pipe.send("Browser.close"), () => "").catch(() => {})
    if (d.child.exitCode === null && d.child.signalCode === null) d.child.kill()
  }
}
