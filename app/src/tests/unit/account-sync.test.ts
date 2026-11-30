// Optional sign-in and progress sync through the shared account center (src/auth/ over jim-learn's client
// core), against the real account service from jim-learn/testing (in-memory SQLite): what maps to the
// account's keys, signing in from a guest's progress, a lesson finished while signed in, someone else's
// progress left on the browser, a code this tab didn't ask for, going offline, signing out.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createTestAccountService, memoryStorage, type TestAccountService } from "jim-learn/testing"

vi.mock("@/components/ui/toast", () => ({
  notify: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() }),
}))

const ORIGIN = "https://turnery.linjiejim.com"
const ACCOUNT = "https://account.test"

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

let svc: TestAccountService
let win: ReturnType<typeof fakeWindow>
let local: Storage
let session: Storage
const navigations: string[] = []
const registered = new Set<string>()

/** The visitor signs in (or registers, the first time) on the account center for this authorize address; where it sends them back. */
async function signIn(authorize: string, username: string) {
  const back = registered.has(username) ? await svc.signIn(authorize, username) : await svc.register(authorize, username)
  registered.add(username)
  return back.href
}

const serverDone = (username: string) => svc.serverDone("turnery", username)

/** Progress made on another device of this account. */
async function finishElsewhere(username: string, changes: Record<string, number>) {
  const { token } = registered.has(username) ? { token: "" } : await svc.issueToken("turnery", username)
  registered.add(username)
  const res = await svc.handle(
    new Request(`${ACCOUNT}/v1/progress`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Origin: ORIGIN },
      body: JSON.stringify({ changes }),
    }),
  )
  expect(res.status).toBe(200)
}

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

const localDone = () => (JSON.parse(local.getItem("arbor:progress") ?? "{}").done as string[] | undefined)?.slice().sort() ?? []

beforeEach(() => {
  svc = createTestAccountService({ base: ACCOUNT, origin: ORIGIN, apps: { turnery: { name: "Turnery", origins: [ORIGIN] } } })
  local = memoryStorage()
  session = memoryStorage()
  navigations.length = 0
  registered.clear()
  vi.stubGlobal("localStorage", local)
  vi.stubGlobal("sessionStorage", session)
  vi.stubGlobal("fetch", vi.fn(svc.fetch))
})
afterEach(async () => {
  await vi.waitFor(() => expect(svc.inFlight).toBe(0))
  vi.unstubAllGlobals()
  svc.close()
})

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
    progress.replaceProgress({ "1.2.5": 10, "practice/p3-2": 20 })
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
  it("没配账号服务时不显示登录，也不发请求，进度照常存在本地", async () => {
    const { api, store, progress } = await load("/learn")
    api.setAccountBaseForTest("")
    store.resetAuthForTest()
    await store.initAuth()
    expect(api.isSyncEnabled()).toBe(false)
    progress.markDone("0.1.1")
    expect(localDone()).toEqual(["0.1.1"])
    expect(fetch).not.toHaveBeenCalled()
    expect(local.getItem("turnery:token")).toBeNull()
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
    page = await load(await signIn(authorize, "jim"))
    await page.store.initAuth()
    expect(win.location.hash, "the return hash is cleared").toBe("")
    expect(await serverDone("jim")).toEqual(["0.1.1", "practice/p3-1"])

    page.progress.markDone("1.2.2")
    await vi.waitFor(async () => expect(await serverDone("jim")).toEqual(["0.1.1", "1.2.2", "practice/p3-1"]))
  })

  it("另一台设备学的，打开时同步下来", async () => {
    await finishElsewhere("jim", { "5.1.1": 7 })
    let page = await load("/learn")
    await page.store.startLogin()
    page = await load(await signIn(navigations.pop()!, "jim"))
    await page.store.initAuth()
    expect(localDone()).toEqual(["5.1.1"])
    const token = local.getItem("turnery:token")!
    await svc.handle(
      new Request(`${ACCOUNT}/v1/progress`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Origin: ORIGIN },
        body: JSON.stringify({ changes: { mug: 9 } }),
      }),
    )
    page = await load("/learn")
    await page.store.initAuth()
    expect(localDone()).toEqual(["5.1.1", "mug"])
  })

  it("别人的进度留在这个浏览器上时，不并进新登录的账号", async () => {
    local.setItem("arbor:progress", JSON.stringify({ done: ["0.1.1"] }))
    local.setItem("turnery:progress-owner", "u-someone-else")
    let page = await load("/learn")
    await page.store.startLogin()
    page = await load(await signIn(navigations.pop()!, "jim"))
    await page.store.initAuth()
    expect(await serverDone("jim")).toEqual([])
  })

  it("不是这个标签页发起的登录凭证不换", async () => {
    const page = await load("/learn#acct_code=planted&acct_state=whatever")
    await page.store.initAuth()
    expect(fetch).not.toHaveBeenCalled()
    expect(local.getItem("turnery:token")).toBeNull()
  })

  it("断网时学完的先排队，联网后补传", async () => {
    let page = await load("/learn")
    await page.store.startLogin()
    page = await load(await signIn(navigations.pop()!, "jim"))
    await page.store.initAuth()
    svc.offline.add("*")
    page.progress.markDone("2.1.2")
    expect(localDone()).toContain("2.1.2")
    expect(JSON.parse(local.getItem("turnery:progress-pending")!)).toHaveProperty("2.1.2")
    svc.offline.clear()
    win.fire("online")
    await vi.waitFor(() => expect(local.getItem("turnery:progress-pending")).toBeNull())
    expect(await serverDone("jim")).toContain("2.1.2")
  })

  it("打开时连不上账号中心：还是登录状态，照常能学，连上后补传", async () => {
    let page = await load("/learn")
    await page.store.startLogin()
    page = await load(await signIn(navigations.pop()!, "jim"))
    await page.store.initAuth()
    svc.offline.add("*")
    page = await load("/learn")
    await page.store.initAuth()
    expect(local.getItem("turnery:token"), "a dropped connection doesn't sign anyone out").not.toBeNull()
    page.progress.markDone("3.1.1")
    expect(localDone()).toContain("3.1.1")
    await vi.waitFor(() => expect(local.getItem("turnery:progress-pending")).toContain("3.1.1"))
    svc.offline.clear()
    win.fire("online")
    await vi.waitFor(async () => expect(await serverDone("jim")).toContain("3.1.1"))
  })

  it("退出登录：本地进度留着，再经账号中心退出", async () => {
    let page = await load("/learn")
    page.progress.markDone("0.1.1")
    await page.store.startLogin()
    page = await load(await signIn(navigations.pop()!, "jim"))
    await page.store.initAuth()
    await page.store.signOut()
    expect(local.getItem("turnery:token")).toBeNull()
    expect(localDone()).toEqual(["0.1.1"])
    expect(navigations.pop()!.startsWith(`${ACCOUNT}/logout?app=turnery&return_to=`)).toBe(true)
  })
})
