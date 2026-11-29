// Optional sign-in and progress sync through the shared account center (src/auth/, the protocol in
// Ohmwork's worker/README.md), against a small in-memory account service: what maps to the account's
// keys, signing in from a guest's progress, a lesson finished while signed in, someone else's
// progress left on the browser, a code this tab didn't ask for, going offline, signing out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/components/ui/toast", () => ({
  notify: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}))

const ORIGIN = "https://turnery.linjiejim.com"
const ACCOUNT = "https://account.test"

function fakeStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() {
      return m.size
    },
  }
}

/** The page's address and history, enough for the store (it reads the return hash and clears it). */
function fakeWindow(path: string) {
  const loc = new URL(path, ORIGIN)
  const listeners = new Map<string, () => void>()
  return {
    location: {
      get origin() {
        return loc.origin
      },
      get pathname() {
        return loc.pathname
      },
      get search() {
        return loc.search
      },
      get hash() {
        return loc.hash
      },
      get href() {
        return loc.href
      },
      assign: vi.fn(),
    },
    history: { state: null, replaceState: (_s: unknown, _t: string, url: string) => void Object.assign(loc, { href: new URL(url, loc).href }) },
    addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
    removeEventListener: (type: string) => listeners.delete(type),
    fire: (type: string) => listeners.get(type)?.(),
  }
}

/** The account center's side of the protocol, in memory: users, one-time codes, sessions, progress. */
function fakeAccountService() {
  const progress = new Map<string, Record<string, number>>()
  const codes = new Map<string, { user: string; challenge: string; redirectUri: string }>()
  const sessions = new Map<string, string>()
  const offline = { on: false }
  const users = new Map<string, { id: string; username: string; createdAt: number }>()
  const userFor = (name: string) => {
    if (!users.has(name)) users.set(name, { id: `u-${name}`, username: name, createdAt: 1 })
    return users.get(name)!
  }
  const payload = (user: string) => ({ done: { ...(progress.get(user) ?? {}) }, updatedAt: Date.now() })
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  const sha = async (s: string) => {
    const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))
    return btoa(String.fromCharCode(...d)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  }
  const KEY = /^[a-z0-9][a-z0-9._/-]{0,127}$/
  const fetchMock = vi.fn(async (input: string, init?: RequestInit) => {
    if (offline.on) throw new TypeError("Failed to fetch")
    const url = new URL(input)
    const body = init?.body ? JSON.parse(String(init.body)) : undefined
    const token = (init?.headers as Record<string, string> | undefined)?.Authorization?.replace(/^Bearer /, "")
    if (url.pathname === "/v1/token") {
      const c = codes.get(body.code)
      codes.delete(body.code)
      if (!c || body.app !== "turnery" || c.redirectUri !== body.redirect_uri || (await sha(body.code_verifier)) !== c.challenge) return json(400, { error: "bad code" })
      const t = `tok-${Math.random()}`
      sessions.set(t, c.user)
      return json(200, { token: t, user: userFor(c.user), progress: payload(c.user) })
    }
    const user = token ? sessions.get(token) : undefined
    if (!user) return json(401, { error: "signed out" })
    if (url.pathname === "/v1/me") return json(200, { user: userFor(user), app: "turnery", progress: payload(user) })
    if (url.pathname === "/v1/logout") return sessions.delete(token!), json(200, { ok: true })
    if (url.pathname === "/v1/progress/merge" || url.pathname === "/v1/progress") {
      const done = { ...(progress.get(user) ?? {}) }
      const changes: Record<string, number | true | null> = url.pathname.endsWith("merge") ? body.done : body.changes
      for (const [k, v] of Object.entries(changes)) {
        if (!KEY.test(k)) return json(400, { error: `bad key ${k}` })
        if (v === null) delete done[k]
        else if (url.pathname.endsWith("merge")) done[k] = Math.min(done[k] ?? Infinity, v as number)
        else done[k] = v === true ? Date.now() : (v as number)
      }
      progress.set(user, done)
      return json(200, payload(user))
    }
    return json(404, { error: "not found" })
  })
  /** The visitor signs in on the account center for this authorize address; where it sends them back. */
  const signIn = (authorize: string, username: string) => {
    const q = new URL(authorize).searchParams
    const code = `code-${Math.random()}`
    codes.set(code, { user: username, challenge: q.get("code_challenge")!, redirectUri: q.get("redirect_uri")! })
    return `${q.get("redirect_uri")}#acct_code=${code}&acct_state=${q.get("state")}`
  }
  return { fetchMock, progress, offline, signIn, sessions }
}

let svc: ReturnType<typeof fakeAccountService>
let win: ReturnType<typeof fakeWindow>
let local: ReturnType<typeof fakeStorage>
let session: ReturnType<typeof fakeStorage>
const navigations: string[] = []

/** A fresh page load at an address, with this browser's storage (the modules keep state, so reload them). */
async function load(path: string) {
  win = fakeWindow(path)
  vi.stubGlobal("window", win)
  vi.resetModules()
  const api = await import("@/auth/api")
  api.setAccountBaseForTest(ACCOUNT)
  const store = await import("@/auth/store")
  store.setExternalNavigatorForTest((url) => navigations.push(url))
  const progress = await import("@/lib/progress")
  return { api, store, progress }
}

const flush = () => new Promise((r) => setTimeout(r, 0))
const localDone = () => (JSON.parse(local.getItem("arbor:progress") ?? "{}").done as string[] | undefined)?.slice().sort() ?? []

beforeEach(() => {
  svc = fakeAccountService()
  local = fakeStorage()
  session = fakeStorage()
  navigations.length = 0
  vi.stubGlobal("localStorage", local)
  vi.stubGlobal("sessionStorage", session)
  vi.stubGlobal("fetch", svc.fetchMock)
})
afterEach(() => vi.unstubAllGlobals())

describe("进度映射到账号中心", () => {
  it("大纲编号、拆解照原样，工作台练习的冒号换成斜杠；小测和「上次看到哪」不上传", async () => {
    local.setItem("arbor:progress", JSON.stringify({ done: ["1.2.5", "mug", "practice:p3-1"], last: "1.2.5", quiz: { revolve: [{ score: 2, total: 3, at: 5 }] } }))
    const { progress } = await load("/learn")
    const snap = progress.readDoneSnapshot()
    expect(Object.keys(snap).sort()).toEqual(["1.2.5", "mug", "practice/p3-1"])
    expect(progress.toAccountKey("practice:p3-1")).toBe("practice/p3-1")
    expect(progress.fromAccountKey("practice/p3-1")).toBe("practice:p3-1")
    expect(progress.toAccountKey("Not A Key")).toBeNull()
    // Replacing from the server keeps what only lives here.
    progress.replaceProgress({ "1.2.5": 10, "practice/p3-2": 20 }, "u-jim")
    const p = JSON.parse(local.getItem("arbor:progress")!)
    expect(p.done.sort()).toEqual(["1.2.5", "practice:p3-2"])
    expect(p.doneAt["practice:p3-2"]).toBe(20)
    expect(p.last).toBe("1.2.5")
    expect(p.quiz.revolve).toHaveLength(1)
  })

  it("学完一项记下完成时间，登录时带着它上传", async () => {
    const { progress } = await load("/learn")
    vi.spyOn(Date, "now").mockReturnValue(1234)
    progress.markDone("0.1.1")
    vi.restoreAllMocks()
    expect(progress.readDoneSnapshot()).toEqual({ "0.1.1": 1234 })
  })
})

describe("登录与同步", () => {
  it("没配账号服务时不显示登录，也不发请求", async () => {
    const { api, store } = await load("/learn")
    api.setAccountBaseForTest("")
    store.resetAuthForTest()
    await store.initAuth()
    expect(api.isSyncEnabled()).toBe(false)
    expect(svc.fetchMock).not.toHaveBeenCalled()
  })

  it("游客的进度在登录后并进账号，之后学完的逐项上传", async () => {
    local.setItem("arbor:progress", JSON.stringify({ done: ["0.1.1", "practice:p3-1"] }))
    let page = await load("/learn/1.2")
    await page.store.initAuth()
    await page.store.startLogin()
    const authorize = navigations.pop()!
    expect(authorize.startsWith(`${ACCOUNT}/authorize?`)).toBe(true)
    expect(new URL(authorize).searchParams.get("app")).toBe("turnery")
    expect(new URL(authorize).searchParams.get("redirect_uri")).toBe(`${ORIGIN}/learn/1.2`)

    // Back from the account center, on the same page in a fresh load.
    page = await load(svc.signIn(authorize, "jim"))
    await page.store.initAuth()
    expect(win.location.hash, "the return hash is cleared").toBe("")
    expect(svc.progress.get("jim")).toMatchObject({ "0.1.1": expect.any(Number), "practice/p3-1": expect.any(Number) })

    page.progress.markDone("1.2.2")
    await flush()
    await flush()
    expect(Object.keys(svc.progress.get("jim")!).sort()).toEqual(["0.1.1", "1.2.2", "practice/p3-1"])
  })

  it("另一台设备学的，打开时同步下来", async () => {
    svc.progress.set("jim", { "5.1.1": 7 })
    let page = await load("/learn")
    await page.store.startLogin()
    page = await load(svc.signIn(navigations.pop()!, "jim"))
    await page.store.initAuth()
    expect(localDone()).toEqual(["5.1.1"])
    svc.progress.set("jim", { "5.1.1": 7, "mug": 9 })
    page = await load("/learn")
    await page.store.initAuth()
    expect(localDone()).toEqual(["5.1.1", "mug"])
  })

  it("别人的进度留在这个浏览器上时，不并进新登录的账号", async () => {
    local.setItem("arbor:progress", JSON.stringify({ done: ["0.1.1"] }))
    local.setItem("turnery:progress-owner", "u-someone-else")
    let page = await load("/learn")
    await page.store.startLogin()
    page = await load(svc.signIn(navigations.pop()!, "jim"))
    await page.store.initAuth()
    expect(svc.progress.get("jim") ?? {}).toEqual({})
  })

  it("不是这个标签页发起的登录凭证不换", async () => {
    const page = await load("/learn#acct_code=planted&acct_state=whatever")
    await page.store.initAuth()
    expect(svc.fetchMock).not.toHaveBeenCalled()
    expect(local.getItem("turnery:token")).toBeNull()
  })

  it("断网时学完的先排队，联网后补传", async () => {
    let page = await load("/learn")
    await page.store.startLogin()
    page = await load(svc.signIn(navigations.pop()!, "jim"))
    await page.store.initAuth()
    svc.offline.on = true
    page.progress.markDone("2.1.2")
    await flush()
    expect(JSON.parse(local.getItem("turnery:progress-pending")!)).toHaveProperty("2.1.2")
    svc.offline.on = false
    win.fire("online")
    await flush()
    await flush()
    expect(svc.progress.get("jim")).toHaveProperty("2.1.2")
    expect(local.getItem("turnery:progress-pending")).toBeNull()
  })

  it("退出登录：本地进度留着，再经账号中心退出", async () => {
    let page = await load("/learn")
    page.progress.markDone("0.1.1")
    await page.store.startLogin()
    page = await load(svc.signIn(navigations.pop()!, "jim"))
    await page.store.initAuth()
    await page.store.signOut()
    expect(local.getItem("turnery:token")).toBeNull()
    expect(localDone()).toEqual(["0.1.1"])
    expect(navigations.pop()!.startsWith(`${ACCOUNT}/logout?app=turnery&return_to=`)).toBe(true)
  })
})
