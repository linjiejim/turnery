// Shared spaces on the main-process side (#175): the GitHub account (a device-code sign-in through the
// Turnery Spaces app), the spaces copied to this machine, and moving a project into one.
//
// The token stays in this process. The engines borrow the network through connectSpaces and never see it,
// and neither do the window, the MCP server or an agent. Refreshing a token replaces both it and the
// refresh token, and the old ones stop working at once, so it happens here only, one refresh at a time.
import { BrowserWindow, dialog, net, session, shell, type IpcMain, type IpcMainInvokeEvent } from "electron"
import { cpSync, existsSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { SYNC_WHY, type Engine } from "../../../app/src/desktop/core/engine"
import { scanProject } from "../../../app/src/desktop/core/project"
import type { DeviceCode, SpaceAdd, SpaceRepo, SpacesState, UploadCandidate } from "../../../app/src/desktop/core/protocol"
import { nameProblem, SPACE_LIBRARY, SpaceBusy, SpaceOffline, SPACE_FILE, type SpaceRef } from "../../../app/src/desktop/core/space"
import { nodeFiles } from "../engine/files"
import { moveChats } from "../engine/chats"
import { followMovedProject, HOME } from "../engine/home"
import { describeProject } from "../engine/projects"
import {
  attachSpace,
  beganCopy,
  type AddOptions,
  cloneSpace,
  connectSpaces,
  discardCopy,
  httpVia,
  isSpaceCopy,
  outsideOf,
  placeSpace,
  projectNameProblem,
  readSpaces,
  releaseSpace,
  removeProject,
  renameProject,
  sameSpace,
  setSpaceInclude,
  spaceChecked,
  spaceDirFor,
  spaceInclude,
  spaceProjects,
  spaces,
  SPACES_DIR,
  sweepHalfCopies,
  syncProject,
  tipProjects,
  unsyncedProjects,
  writeSpaces,
} from "../engine/space"
import { secretBox } from "./assistant"
import { tm } from "./lang"

/** The Turnery Spaces GitHub App: a device-code sign-in needs only its public client id, no secret. */
const CLIENT_ID = "Iv23ctxnWPTSTmOaHzE5"
const APP_SLUG = "turnery-spaces"
// The tests point these at a GitHub of their own.
const WEB = (process.env.TURNERY_GITHUB_URL || "https://github.com").replace(/\/+$/, "")
const API = (process.env.TURNERY_GITHUB_API || "https://api.github.com").replace(/\/+$/, "")
const ACCOUNT_FILE = path.join(HOME, "github.json")
/** A token this close to expiring is refreshed before it is used. */
const EARLY_MS = 5 * 60_000

type Account = { login: string; id: number; name: string; email: string }
type Tokens = { access: string; accessExpires: number | null; refresh: string | null; refreshExpires: number | null }

let account: Account | null = null
let tokens: Tokens | null = null
let pending: (DeviceCode & { stop: () => void }) | null = null
/** Tries in a row that couldn't reach GitHub while waiting for the code: from the second on, the window says so. */
const OFFLINE_AFTER = 2
let lastError: string | null = null
let refreshing: Promise<string | null> | null = null

// Electron's fetch goes through the system's proxy, as the browser would: a direct line to GitHub is slow or cut in some places.
const fetchVia = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string | Uint8Array; signal?: AbortSignal }) => net.fetch(url, init as never) as unknown as Promise<Response>

class ApiError extends Error {
  constructor(readonly status: number) {
    super(`GitHub ${status}`)
  }
}

async function oauth(pathname: string, body: Record<string, string>): Promise<Record<string, unknown>> {
  const res = await fetchVia(`${WEB}${pathname}`, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok && !data.error) throw new ApiError(res.status)
  return data
}

async function api<T>(pathname: string, token: string, signal?: AbortSignal): Promise<T> {
  const res = await fetchVia(`${API}${pathname}`, { headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "Turnery" }, signal })
  if (!res.ok) throw new ApiError(res.status)
  return (await res.json()) as T
}

function tokensOf(d: Record<string, unknown>): Tokens {
  const now = Date.now()
  const secs = (v: unknown) => (typeof v === "number" || typeof v === "string") && Number(v) > 0 ? now + Number(v) * 1000 : null
  return { access: String(d.access_token), accessExpires: secs(d.expires_in), refresh: typeof d.refresh_token === "string" ? d.refresh_token : null, refreshExpires: secs(d.refresh_token_expires_in) }
}

// ------------------------------------------------------------------ kept across restarts

/** Kept only encrypted by the system: where that isn't to be had, the sign-in lasts until Turnery quits. */
export const realRoot = (p: string) => {
  try {
    return realpathSync(p)
  } catch {
    return p
  }
}

function load() {
  const box = secretBox()
  if (!box) return
  try {
    const raw = JSON.parse(readFileSync(ACCOUNT_FILE, "utf8")) as { account?: Account; tokens?: string }
    if (!raw.account?.login || !raw.tokens) return
    const t = JSON.parse(box.decrypt(raw.tokens)) as Tokens
    if (t.refreshExpires !== null && t.refreshExpires < Date.now()) return
    account = raw.account
    tokens = t
  } catch {
    /* nobody signed in, or written by another build that can't be read here */
  }
}

function save() {
  const box = secretBox()
  if (!box || !account || !tokens) {
    rmSync(ACCOUNT_FILE, { force: true })
    return
  }
  const tmp = `${ACCOUNT_FILE}.${process.pid}.tmp`
  writeFileSync(tmp, `${JSON.stringify({ account, tokens: box.encrypt(JSON.stringify(tokens)) })}\n`, { mode: 0o600 })
  renameSync(tmp, ACCOUNT_FILE)
}

// ------------------------------------------------------------------ the account

function signOut(why: string | null) {
  pending?.stop()
  pending = null
  account = null
  tokens = null
  lastError = why
  save()
  changed()
}

/** A token that works for the next while (refreshed first when it is about to expire); null: nobody is signed in. */
async function token(): Promise<string | null> {
  if (!tokens) return null
  if (tokens.accessExpires === null || tokens.accessExpires - Date.now() > EARLY_MS) return tokens.access
  if (!tokens.refresh) {
    signOut(tm("GitHub 登录已过期，请重新登录。", "The GitHub sign-in expired: sign in again."))
    return null
  }
  return (refreshing ??= refresh().finally(() => {
    refreshing = null
  }))
}

async function refresh(): Promise<string | null> {
  const used = tokens?.refresh
  if (!used) return null
  // A failure of the network throws: the token may still be good once the network is back.
  const r = await oauth("/login/oauth/access_token", { client_id: CLIENT_ID, grant_type: "refresh_token", refresh_token: used })
  if (r.error || typeof r.access_token !== "string") {
    if (tokens?.refresh === used) signOut(tm("GitHub 登录已过期，请重新登录。", "The GitHub sign-in expired: sign in again."))
    return null
  }
  tokens = tokensOf(r)
  save()
  return tokens.access
}

/** GitHub refused the token: when it refuses it for who the account is too, the authorization was revoked. */
async function refused() {
  const t = tokens?.access
  if (!t) return
  try {
    await api("/user", t)
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && tokens?.access === t) signOut(tm("GitHub 上的授权已经撤销，请重新登录。", "The authorization was revoked on GitHub: sign in again."))
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Start a sign-in: GitHub shows the person a page to enter the code on; this waits for them in the background. */
async function signIn(): Promise<DeviceCode> {
  pending?.stop()
  lastError = null
  const d = await oauth("/login/device/code", { client_id: CLIENT_ID })
  if (typeof d.device_code !== "string") throw new Error(String(d.error_description ?? d.error ?? tm("GitHub 没有给登录码", "GitHub gave no sign-in code")))
  let interval = Math.max(1, Number(d.interval) || 5) * 1000
  const expiresAt = Date.now() + (Number(d.expires_in) || 900) * 1000
  let stopped = false
  let misses = 0
  const me: DeviceCode & { stop: () => void } = { code: String(d.user_code), url: String(d.verification_uri || `${WEB}/login/device`), expiresAt, stop: () => void (stopped = true) }
  pending = me
  const finish = (error: string | null) => {
    if (pending === me) pending = null
    lastError = error
    changed()
  }
  void (async () => {
    while (!stopped && Date.now() < expiresAt) {
      await sleep(interval)
      if (stopped) return
      let r: Record<string, unknown>
      try {
        r = await oauth("/login/oauth/access_token", { client_id: CLIENT_ID, device_code: String(d.device_code), grant_type: "urn:ietf:params:oauth:grant-type:device_code" })
      } catch {
        // The network: it keeps trying until the code expires, and the window says it can't get through.
        if (++misses >= OFFLINE_AFTER && !me.offline && pending === me) {
          me.offline = true
          changed()
        }
        continue
      }
      misses = 0
      if (me.offline) {
        me.offline = false
        changed()
      }
      if (r.error === "authorization_pending") continue
      if (r.error === "slow_down") {
        interval = (Number(r.interval) || interval / 1000 + 5) * 1000
        continue
      }
      if (r.error || typeof r.access_token !== "string") {
        return finish(r.error === "access_denied" ? tm("在 GitHub 上取消了登录。", "The sign-in was cancelled on GitHub.") : String(r.error_description ?? r.error ?? tm("登录没有成功", "The sign-in didn’t go through")))
      }
      const t = tokensOf(r)
      try {
        const user = await api<{ login: string; id: number; name: string | null }>("/user", t.access)
        if (stopped) return
        account = { login: user.login, id: user.id, name: user.name || user.login, email: `${user.id}+${user.login}@users.noreply.github.com` }
        tokens = t
        save()
        return finish(null)
      } catch (e) {
        return finish(tm(`登录后读不到账号：${(e as Error).message}`, `Signed in, but the account couldn’t be read: ${(e as Error).message}`))
      }
    }
    if (!stopped) finish(tm("登录码过期了，再试一次。", "The code expired: try again."))
  })()
  changed()
  return { code: me.code, url: me.url, expiresAt }
}

// ------------------------------------------------------------------ spaces

async function state(): Promise<SpacesState> {
  const list = readSpaces()
  const s: SpacesState = {
    account: account && { login: account.login, name: account.name },
    remembered: secretBox() !== null,
    pending: pending && { code: pending.code, url: pending.url, expiresAt: pending.expiresAt, ...(pending.offline ? { offline: true } : {}) },
    error: lastError,
    // Roots as the engines name them (links resolved), so the window can tell a space's project among the recent ones.
    spaces: await Promise.all(
      list.map(async (s) => ({
        id: s.id,
        name: s.name,
        readOnly: s.readOnly,
        dir: s.dir,
        missing: !existsSync(s.dir),
        own: ownCopy(s.dir),
        include: await spaceInclude(s).catch(() => []),
        projects: (await spaceProjects(s)).map((name) => describeProject(realRoot(path.join(s.dir, name)))),
        ...spaceChecked(s),
      })),
    ),
    adds: [],
  }
  last = s
  return { ...s, adds: [...adds.values()] }
}

/** The state last read, for telling the window how an add goes many times a second without reading it all again. */
let last: SpacesState | null = null
/** The repositories being added (or stopped with something to say), by id, and how to stop each. */
const adds = new Map<string, SpaceAdd>()
const stops = new Map<string, AbortController>()
const toldAt = new Map<string, number>()
function tell(a: SpaceAdd) {
  const before = adds.get(a.id)
  adds.set(a.id, a)
  // Bytes come in many times a second; anything else is said at once.
  if (a.phase === "download" && before?.phase === "download" && Date.now() - (toldAt.get(a.id) ?? 0) < 250) return
  toldAt.set(a.id, Date.now())
  if (last) notify({ ...last, adds: [...adds.values()] })
}

/** A copy in Turnery's own folder for spaces (not one the person put somewhere). */
const ownCopy = (dir: string) => {
  const own = realRoot(SPACES_DIR)
  const d = realRoot(dir)
  return d.startsWith(`${own}${path.sep}`)
}

/** Fetch every space here (projects made by others come in on the way); what fails shows on the projects. */
function refreshAll() {
  if (!account) return
  for (const s of readSpaces()) if (existsSync(s.dir)) void spaces.fetch(s).catch(() => {}).finally(changed)
}

let notify: (s: SpacesState) => void = () => {}
function changed() {
  void state().then((s) => notify(s))
}

/** The repositories Turnery Spaces is installed on that the account can reach, and whether each is here already. */
async function repos(): Promise<SpaceRepo[]> {
  const t = await token()
  if (!t) return []
  const here = readSpaces()
  const out: SpaceRepo[] = []
  const { installations } = await api<{ installations: { id: number }[] }>("/user/installations?per_page=100", t)
  for (const inst of installations) {
    for (let page = 1; page <= 10; page++) {
      const r = await api<{ repositories: { full_name: string; private: boolean; size?: number; permissions?: { push?: boolean } }[] }>(`/user/installations/${inst.id}/repositories?per_page=100&page=${page}`, t)
      // A space whose folder is gone can be added again: pointed at where the folder went, or copied anew.
      for (const x of r.repositories) out.push({ id: x.full_name, private: x.private, readOnly: !x.permissions?.push, added: here.some((s) => s.id === x.full_name && existsSync(s.dir)), bytes: (x.size ?? 0) * 1024 })
      if (r.repositories.length < 100) break
    }
  }
  // What the account may do changes on GitHub: the spaces here follow.
  const next = here.map((s) => {
    const r = out.find((x) => x.id === s.id)
    return r && r.readOnly !== s.readOnly ? { ...s, readOnly: r.readOnly } : s
  })
  if (next.some((s, i) => s !== here[i])) {
    writeSpaces(next)
    changed()
  }
  refreshAll()
  return out.sort((a, b) => a.id.localeCompare(b.id))
}

const failText = (e: unknown) =>
  e instanceof SpaceBusy
    ? tm(`另一个 Turnery${e.pid ? `（进程 ${e.pid}）` : ""}正在用这个文件夹里的空间副本，先关掉它。`, `Another Turnery${e.pid ? ` (process ${e.pid})` : ""} is using the space’s copy in this folder: quit it first.`)
    : e instanceof SpaceOffline
      ? tm(`连不上 GitHub：${e.message}`, `Couldn’t reach GitHub: ${e.message}`)
      : (e as Error).message
const megabytes = (n: number) => (n / 1e6).toFixed(1)
const shortPath = (p: string) => p.replace(/^\/(Users|home)\/[^/]+/, "~")

/** What a repository without a turnery-space.json would turn into, asked before it is downloaded (null: nothing to ask). */
async function unlikeSpace(id: string, signal: AbortSignal): Promise<{ folders: string[]; left: boolean } | null> {
  const t = await token()
  if (!t) return null
  try {
    const top = await api<{ name: string; type: string }[]>(`/repos/${id}/contents`, t, signal)
    if (!Array.isArray(top) || !top.length || top.some((e) => e.name === SPACE_FILE)) return null
    const folders = top.filter((e) => e.type === "dir" && !e.name.startsWith(".") && e.name !== SPACE_LIBRARY && !nameProblem(e.name)).map((e) => e.name)
    return { folders, left: hasModels(top.map((e) => e.name)) }
  } catch {
    // Empty (404), or GitHub can't be asked: the add itself says what is wrong, if anything.
    return null
  }
}
const hasModels = (names: string[]) => names.some((n) => n === "turnery-project.json" || /\.(turnery|arbor)(-asm)?\.json$/i.test(n))

/** Which way the requests to GitHub go: the first thing to know when they don't get there. */
async function routeText() {
  const to = await session.defaultSession.resolveProxy(WEB).catch(() => "")
  const proxy = /(?:PROXY|HTTPS|SOCKS5?)\s+(\S+?);?$/i.exec(to.split(";")[0].trim())?.[1]
  return proxy ? tm(`走系统代理 ${proxy}。`, `Through the system proxy ${proxy}. `) : tm("直接连接，没有走代理。", "A direct connection, no proxy. ")
}

/** Stop an add (what had come is cleared away), or drop the question or the failure on its row. */
function cancelAdd(id: string) {
  stops.get(id)?.abort()
  if (stops.has(id)) return
  adds.delete(id)
  changed()
}

/**
 * Copy a space here: into Turnery's folder for spaces, or (`pick`) where the person says. A folder that holds
 * this space's copy already is taken as it is, after checking its history is the space's: nothing is copied
 * again, and what was not synced yet stays. How it goes, a question and a failure are on the repository's row (`adds`).
 */
async function add(id: string, { pick, anyway }: { pick: boolean; anyway: boolean }, win: BrowserWindow | null): Promise<{ ok: boolean; text: string }> {
  if (stops.has(id)) return { ok: true, text: "" }
  const stop = new AbortController()
  const { signal } = stop
  stops.set(id, stop)
  tell({ id, phase: "connect" })
  // Bytes of the download under way (0 once it is all here).
  let got = 0
  /** This add makes the copy: stopped, it leaves nothing behind. */
  let ours: SpaceRef | null = null
  const fail = (text: string, detail?: string) => {
    tell({ id, phase: "failed", text, ...(detail ? { detail } : {}) })
    return { ok: false, text }
  }
  const nothing = () => {
    adds.delete(id)
    return { ok: true, text: "" }
  }
  try {
    const list = await repos().catch((e: unknown) => {
      if (e instanceof ApiError) return []
      throw new SpaceOffline((e as Error).message)
    })
    const repo = list.find((r) => r.id === id)
    if (!repo) return fail(tm("这个仓库没有装 Turnery Spaces，或者这个账号进不去。", "Turnery Spaces isn’t installed on this repository, or this account can’t reach it."))
    const here = readSpaces().find((s) => s.id === id)
    if (here && existsSync(here.dir)) {
      nothing()
      return { ok: true, text: tm(`这个空间已经在了：${shortPath(here.dir)}`, `This space is here already: ${shortPath(here.dir)}`) }
    }
    if (!anyway) {
      const ask = await unlikeSpace(id, signal)
      signal.throwIfAborted()
      if (ask) {
        tell({ id, phase: "ask", ...ask })
        return { ok: true, text: "" }
      }
    }
    let dir = spaceDirFor(id)
    if (pick) {
      const options = { title: tm(`把空间 ${id} 放在哪`, `Where to put the space ${id}`), buttonLabel: tm("放在这里", "Put it here"), properties: ["openDirectory", "createDirectory"] as ("openDirectory" | "createDirectory")[] }
      const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
      if (r.canceled || !r.filePaths[0]) return nothing()
      const place = placeSpace(id, r.filePaths[0])
      if ("problem" in place) {
        return fail(
          place.problem === "inside-space"
            ? tm(`${shortPath(place.dir)} 和空间「${place.other ?? ""}」的文件夹套在一起了，换一个地方。`, `${shortPath(place.dir)} is in or around the folder of the space “${place.other ?? ""}”: pick another place.`)
            : tm(`${shortPath(place.dir)} 已经有别的东西了，换一个地方。`, `${shortPath(place.dir)} holds something else already: pick another place.`),
        )
      }
      dir = place.dir
    }
    const space: SpaceRef = { id, name: id.split("/")[1] ?? id, dir, readOnly: repo.readOnly }
    const where = pick ? tm(`，放在 ${shortPath(dir)}`, ` in ${shortPath(dir)}`) : ""
    const keep = (name: string) => writeSpaces([...readSpaces().filter((s) => s.id !== id), { ...space, name }])
    if (await beganCopy(dir)) ours = space
    const opts: AddOptions = {
      signal,
      on: (p) => {
        got = p.phase === "download" ? p.bytes : 0
        tell({ id, about: repo.bytes, ...p })
      },
    }
    if (isSpaceCopy(dir)) {
      const same = await sameSpace(space, opts)
      got = 0
      if (same === "other") return fail(tm(`${shortPath(dir)} 是另一个仓库的空间副本，换一个文件夹。`, `${shortPath(dir)} is the copy of another repository’s space: pick another folder.`))
      if (same === "same") {
        const r = await attachSpace(space, space.name, opts)
        keep(r.name)
        adds.delete(id)
        return { ok: true, text: tm(`接上了本机已有的空间副本 ${r.name}${where}，有 ${r.projects.length} 个项目。`, `Took the copy of ${r.name} already here${where}, with ${r.projects.length} project(s).`) }
      }
    }
    const r = await cloneSpace(space, space.name, opts)
    keep(r.name)
    adds.delete(id)
    const refused = r.refused.map((x) => `${x.project}（${x.problems.slice(0, 3).join("；")}）`)
    return {
      ok: true,
      text: [
        tm(`已添加空间 ${r.name}${where}，有 ${r.projects.length} 个项目。`, `Added the space ${r.name}${where}, with ${r.projects.length} project(s).`),
        refused.length ? tm(`这些项目的文件没通过检查，没有拿下来：${refused.join("、")}`, `These projects failed the checks and weren’t brought here: ${refused.join(", ")}`) : "",
      ]
        .filter(Boolean)
        .join("\n"),
    }
  } catch (e) {
    // Stopped, or nothing of it had come: no half of a copy stays. One that is all here is kept, and the next try goes on from it.
    if (ours && existsSync(ours.dir) && (signal.aborted || (await beganCopy(ours.dir)))) await discardCopy(ours).catch(() => {})
    if (signal.aborted) return nothing()
    if (!(e instanceof SpaceOffline) || e instanceof SpaceBusy) return fail(failText(e))
    const detail = `${await routeText()}${e.message}`
    return got > 0
      ? fail(tm(`网络断了，下到 ${megabytes(got)} MB。没下完的不保留，重试要从头下。`, `The connection dropped at ${megabytes(got)} MB. An unfinished download isn’t kept: trying again starts over.`), detail)
      : fail(tm("连不上 GitHub。", "Couldn’t reach GitHub."), detail)
  } finally {
    stops.delete(id)
    changed()
  }
}

async function remove(id: string, force: boolean, openRoots: string[]): Promise<{ ok: boolean; text: string; unsynced?: string[] }> {
  const space = readSpaces().find((s) => s.id === id)
  if (!space) return { ok: true, text: "" }
  const dir = realRoot(space.dir)
  const inIt = (p: string) => realRoot(p) === dir || realRoot(p).startsWith(`${dir}${path.sep}`)
  if (openRoots.some(inIt)) return { ok: false, text: tm("这个空间里有项目正打开着，先关掉它。", "A project of this space is open: close it first.") }
  // A copy the person put somewhere is theirs: it stops syncing and stays where it is.
  const trash = existsSync(space.dir) && ownCopy(space.dir)
  if (trash && !force) {
    const unsynced = await unsyncedProjects(space)
    if (unsynced.length) return { ok: false, unsynced, text: tm(`这些项目还有没同步的改动：${unsynced.join("、")}`, `These projects have changes not synced yet: ${unsynced.join(", ")}`) }
  }
  writeSpaces(readSpaces().filter((s) => s.id !== id))
  releaseSpace(space.dir)
  // Into the Trash, not gone: what was never synced can still be had back.
  if (trash) await shell.trashItem(space.dir).catch(() => {})
  changed()
  if (!existsSync(space.dir) && !trash) return { ok: true, text: tm(`已移除空间 ${space.name}。`, `Removed the space ${space.name}.`) }
  return {
    ok: true,
    text: trash
      ? tm(`已移除空间 ${space.name}，本机的副本放进了废纸篓。`, `Removed the space ${space.name}; the copy here went to the Trash.`)
      : tm(`已移除空间 ${space.name}，不再同步。文件夹留在 ${shortPath(space.dir)}。`, `Removed the space ${space.name}: it no longer syncs. The folder stays in ${shortPath(space.dir)}.`),
  }
}

/** Set what a space carries besides Turnery's files, for everyone in it. */
async function setInclude(id: string, include: string[]): Promise<{ ok: boolean; text: string }> {
  const space = readSpaces().find((s) => s.id === id)
  if (!space) return { ok: false, text: tm("没有这个空间。", "No such space.") }
  if (space.readOnly) return { ok: false, text: tm("这个空间你只能读，改不了。", "You can only read this space: it can’t be changed.") }
  try {
    const now = await setSpaceInclude(space, include, tm(`Turnery 空间：另外同步 ${include.join("、") || "（无）"}`, `Turnery space: also sync ${include.join(", ") || "(nothing)"}`))
    changed()
    return { ok: true, text: now.length ? tm(`已保存。${space.name} 另外同步：${now.join("、")}。`, `Saved. ${space.name} also syncs ${now.join(", ")}.`) : tm(`已保存。${space.name} 只同步 Turnery 的文件。`, `Saved. ${space.name} syncs Turnery’s files only.`) }
  } catch (e) {
    return { ok: false, text: failText(e) }
  }
}

/** Move a folder: a rename on one disk; across disks a copy, and the original to the Trash. */
export async function moveFolder(from: string, to: string) {
  try {
    renameSync(from, to)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EXDEV") throw e
    cpSync(from, to, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true })
    await shell.trashItem(from)
  }
}

/** The project's folder is somewhere else now: what is kept about it (opened lately, its conversations) follows. */
function follow(from: string, to: string) {
  followMovedProject(from, to)
  moveChats(from, to)
}

/** Move the window's project into a space, its own history with it, then sync it there. */
async function upload(engine: Engine, id: string): Promise<{ ok: boolean; text: string; root?: string }> {
  const root = engine.projectRoot
  if (!root) return { ok: false, text: tm("先打开一个项目。", "Open a project first.") }
  const space = readSpaces().find((s) => s.id === id)
  if (!space) return { ok: false, text: tm("没有这个空间。", "No such space.") }
  if (space.readOnly) return { ok: false, text: tm("这个空间你只能读，传不了。", "You can only read this space: nothing can be uploaded to it.") }
  if (await spaces.spaceOf(root)) return { ok: false, text: tm("这个项目已经在共享空间里了。", "This project is in a shared space already.") }
  const name = path.basename(root)
  if (nameProblem(name) || name.startsWith(".")) return { ok: false, text: tm(`项目文件夹名「${name}」在别的系统上用不了，先改个名。`, `The project folder’s name “${name}” doesn’t work on every system: rename it first.`) }
  const outside = await outsideOf(root)
  if (outside.length) {
    return { ok: false, text: tm(`这些模型用到了项目外的文件，放进空间以后别人拿不到。先把文件放进项目：\n${outside.slice(0, 10).join("\n")}`, `These models use files outside the project, which others wouldn’t get from the space. Move the files into the project first:\n${outside.slice(0, 10).join("\n")}`) }
  }
  let dest = path.join(space.dir, name)
  for (let i = 2; existsSync(dest); i++) dest = path.join(space.dir, `${name} ${i}`)
  await engine.flushHistory()
  await engine.run("close_project", {}, { actor: "user" })
  try {
    await moveFolder(root, dest)
  } catch (e) {
    await engine.run("open_project", { path: root }, { actor: "user" })
    return { ok: false, text: tm(`没能搬进空间：${(e as Error).message}`, `Couldn’t move it into the space: ${(e as Error).message}`) }
  }
  follow(root, realRoot(dest))
  const opened = await engine.run("open_project", { path: dest }, { actor: "user" })
  if (!opened.ok) return { ok: false, text: opened.text, root: dest }
  changed()
  const synced = await engine.run("space_sync", {}, { actor: "user" })
  return {
    ok: synced.ok,
    root: dest,
    text: synced.ok ? tm(`已上传到 ${space.name}。`, `Uploaded to ${space.name}.`) : tm(`项目已搬进空间，但还没推上去：${synced.text.replace(/^✗ /, "")}`, `The project is in the space now but isn’t pushed yet: ${synced.text.replace(/^✗ /, "")}`),
  }
}

/** A project of a space, as the window names it: its space and folder, or why not. */
function projectOf(id: string, project: string): { space: SpaceRef; root: string } | { text: string } {
  const space = readSpaces().find((s) => s.id === id)
  if (!space) return { text: tm("没有这个空间。", "No such space.") }
  if (space.readOnly) return { text: tm("这个空间你只能读，改不了。", "You can only read this space: it can’t be changed.") }
  const root = path.join(space.dir, project)
  if (!project || project === SPACE_LIBRARY || nameProblem(project) || project.startsWith(".") || !existsSync(root)) return { text: tm("空间里没有这个项目。", "The space has no such project.") }
  return { space, root }
}

/** The project is open: in this window it is closed first (`reopen` puts it back); in another, nothing happens. */
export async function letGo(engine: Engine, root: string, openRoots: string[]): Promise<{ ok: true; wasOpen: boolean } | { ok: false; text: string }> {
  const r = realRoot(root)
  const here = engine.projectRoot !== null && realRoot(engine.projectRoot) === r
  if (!here && openRoots.some((o) => realRoot(o) === r)) return { ok: false, text: tm("这个项目在另一个窗口里打开着，先关掉它。", "This project is open in another window: close it first.") }
  if (here) {
    await engine.flushHistory()
    await engine.run("close_project", {}, { actor: "user" })
  }
  return { ok: true, wasOpen: here }
}

/** Take a project out of the space (#184): the space drops it in one commit, the folder here goes to the Trash. */
async function removeFromSpace(engine: Engine, id: string, project: string, openRoots: string[]): Promise<{ ok: boolean; text: string }> {
  const at = projectOf(id, project)
  if ("text" in at) return { ok: false, text: at.text }
  const free = await letGo(engine, at.root, openRoots)
  if (!free.ok) return free
  try {
    await removeProject(at.space, project, tm(`${project}：从空间里删除`, `${project}: removed from the space`))
  } catch (e) {
    if (free.wasOpen) await engine.run("open_project", { path: at.root }, { actor: "user" })
    return { ok: false, text: failText(e) }
  }
  // Into the Trash, not gone: what was never synced can still be had back.
  await shell.trashItem(at.root).catch(() => {})
  changed()
  return { ok: true, text: tm(`已从空间「${at.space.name}」删除项目 ${project}，本机的文件夹放进了废纸篓。`, `Removed ${project} from the space “${at.space.name}”; the folder here went to the Trash.`) }
}

/** Rename a project of the space (#184): in the space and here; the others' copies follow when they fetch. */
async function renameInSpace(engine: Engine, id: string, project: string, to: string, openRoots: string[]): Promise<{ ok: boolean; text: string }> {
  const at = projectOf(id, project)
  if ("text" in at) return { ok: false, text: at.text }
  const name = to.trim()
  if (name === project) return { ok: true, text: "" }
  const why = projectNameProblem(at.space, name)
  const taken = why === "taken" || (await tipProjects(at.space)).some((p) => p.toLowerCase() === name.toLowerCase() && p !== project)
  if (why === "bad") return { ok: false, text: tm(`「${name}」在别的系统上做不了文件夹名，换一个。`, `“${name}” can’t be a folder name on every system: pick another.`) }
  if (why === "reserved") return { ok: false, text: tm(`「${name}」留给空间的元件库，换一个名字。`, `“${name}” is kept for the space’s component library: pick another name.`) }
  if (taken) return { ok: false, text: tm(`空间里已经有「${name}」了，换一个名字。`, `The space has a “${name}” already: pick another name.`) }
  const free = await letGo(engine, at.root, openRoots)
  if (!free.ok) return free
  const dest = path.join(at.space.dir, name)
  const was = realRoot(at.root)
  try {
    await renameProject(at.space, project, name, tm(`${project} 改名为 ${name}`, `${project} renamed ${name}`))
  } catch (e) {
    if (free.wasOpen) await engine.run("open_project", { path: at.root }, { actor: "user" })
    return { ok: false, text: e instanceof SpaceOffline ? failText(e) : tm(`没能改名：${(e as Error).message}`, `Couldn’t rename it: ${(e as Error).message}`) }
  }
  follow(was, realRoot(dest))
  if (free.wasOpen) await engine.run("open_project", { path: dest }, { actor: "user" })
  changed()
  return { ok: true, text: tm(`已改名为 ${name}。`, `Renamed ${name}.`) }
}

/** A folder holds a project itself: a project file, or models at its top. */
const isProjectFolder = (dir: string) => {
  try {
    return hasModels(readdirSync(dir))
  } catch {
    return false
  }
}

/** Why a folder can't go into a space, looked at again just before it goes. */
async function candidate(picked: string, openRoots: string[]): Promise<UploadCandidate | null> {
  // As the engines name it (links resolved): the files it reads are found by their real paths too.
  const dir = realRoot(picked)
  const name = path.basename(dir)
  const scan = await scanProject(nodeFiles, dir, new Map()).catch(() => null)
  const models = scan?.entries.length ?? 0
  if (!models) return null
  const r = dir
  const inSpace = readSpaces().some((s) => r === realRoot(s.dir) || r.startsWith(`${realRoot(s.dir)}${path.sep}`))
  let problem: UploadCandidate["problem"] = null
  let outside: string[] | undefined
  if (nameProblem(name) || name.startsWith(".")) problem = "name"
  else if (inSpace) problem = "in-space"
  else if (openRoots.some((o) => realRoot(o) === r)) problem = "open"
  else {
    outside = await outsideOf(dir).catch(() => [])
    if (outside.length) problem = "outside"
    else outside = undefined
  }
  return { name, dir, models, problem, ...(outside ? { outside: outside.slice(0, 10) } : {}) }
}

/** Ask for a folder: the projects in it that could go into a space (or the folder itself, when it is one). */
async function scanFolder(win: BrowserWindow | null, openRoots: string[]): Promise<{ folder: string; items: UploadCandidate[] } | null> {
  const options = { title: tm("选一个放着项目的文件夹", "Pick a folder with projects in it"), buttonLabel: tm("选这个文件夹", "Choose"), properties: ["openDirectory"] as "openDirectory"[] }
  const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (r.canceled || !r.filePaths[0]) return null
  const folder = r.filePaths[0]
  let dirs: string[] = []
  try {
    dirs = isProjectFolder(folder)
      ? [folder]
      : readdirSync(folder, { withFileTypes: true })
          .filter((e) => e.isDirectory() && !e.name.startsWith("."))
          .map((e) => path.join(folder, e.name))
          .sort((a, b) => a.localeCompare(b))
          .slice(0, 300)
  } catch {
    /* unreadable: nothing found */
  }
  const items: UploadCandidate[] = []
  for (const d of dirs) {
    const c = await candidate(d, openRoots)
    if (c) items.push(c)
  }
  return { folder, items }
}

/** Move these folders into a space (#184), one push each; a name the space has already gets a number. */
async function uploadMany(id: string, dirs: string[], openRoots: string[]): Promise<{ ok: boolean; text: string }> {
  const space = readSpaces().find((s) => s.id === id)
  if (!space) return { ok: false, text: tm("没有这个空间。", "No such space.") }
  if (space.readOnly) return { ok: false, text: tm("这个空间你只能读，传不了。", "You can only read this space: nothing can be uploaded to it.") }
  const done: string[] = []
  const failed: string[] = []
  const there = new Set((await tipProjects(space).catch(() => [])).map((p) => p.toLowerCase()))
  for (const dir of dirs) {
    const c = await candidate(dir, openRoots)
    if (!c || c.problem) {
      failed.push(tm(`${path.basename(dir)}（${!c ? "没有模型" : PROBLEM_WORDS[c.problem!]()}）`, `${path.basename(dir)} (${!c ? "no models" : PROBLEM_WORDS[c.problem!]()})`))
      continue
    }
    let name = c.name
    for (let i = 2; projectNameProblem(space, name) || there.has(name.toLowerCase()); i++) name = `${c.name} ${i}`
    try {
      await moveFolder(c.dir, path.join(space.dir, name))
    } catch (e) {
      failed.push(`${c.name}（${(e as Error).message}）`)
      continue
    }
    follow(c.dir, realRoot(path.join(space.dir, name)))
    there.add(name.toLowerCase())
    const r = await syncProject(space, name, { push: true, message: tm(`${name}：上传到空间`, `${name}: uploaded to the space`) }).catch((e: unknown) => ({ ok: false, why: failText(e) }))
    if (r.ok) done.push(name)
    // In the space's folder now: it goes out with its next sync.
    else {
      const why = r.why ? (SYNC_WHY[r.why]?.() ?? r.why) : ""
      failed.push(tm(`${name}（搬进去了，还没推送：${why}）`, `${name} (moved in, not pushed yet: ${why})`))
    }
    changed()
  }
  const lines = [
    done.length ? tm(`已上传到 ${space.name}：${done.join("、")}。`, `Uploaded to ${space.name}: ${done.join(", ")}.`) : "",
    failed.length ? tm(`这些没传成：${failed.join("、")}`, `These didn’t go: ${failed.join(", ")}`) : "",
  ].filter(Boolean)
  return { ok: failed.length === 0, text: lines.join("\n") }
}

const PROBLEM_WORDS: Record<NonNullable<UploadCandidate["problem"]>, () => string> = {
  name: () => tm("文件夹名在别的系统上用不了", "the folder name doesn’t work on every system"),
  "in-space": () => tm("已经在共享空间里", "already in a shared space"),
  open: () => tm("正打开着", "open in a window"),
  outside: () => tm("用到了项目外的文件", "uses files outside the project"),
}

/** The project folders of every space here, as the window names them. */
export const spaceRoots = () =>
  readSpaces().flatMap((s) => {
    try {
      return readdirSync(s.dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith(".")).map((e) => realRoot(path.join(s.dir, e.name)))
    } catch {
      return []
    }
  })

/** The folder of a space's project an agent names (space_open), to send the call to the window that has it. */
export function spaceProjectPath(input: unknown): string | null {
  const { space, project } = (input ?? {}) as { space?: unknown; project?: unknown }
  if (typeof project !== "string" || !project) return null
  const list = readSpaces()
  const s = typeof space === "string" && space ? list.find((x) => x.id === space || x.name === space) : list.length === 1 ? list[0] : undefined
  return s ? path.join(s.dir, project) : null
}

const GITHUB_PAGES = {
  install: `${WEB}/apps/${APP_SLUG}/installations/new`,
  new: `${WEB}/new`,
  authorizations: `${WEB}/settings/apps/authorizations`,
}

/**
 * Sign in from what was kept, lend the engines the network, and answer the window. `engineOf`: the
 * window's engine; `openRoots`: the projects open in any window.
 */
export function wireSpaces(ipcMain: IpcMain, engineOf: (e: IpcMainInvokeEvent) => Engine, openRoots: () => string[]) {
  load()
  connectSpaces({
    http: httpVia((url, init) => fetchVia(url, init)),
    token,
    identity: () => account && { login: account.login, name: account.name, email: account.email },
    url: (id) => `${WEB}/${id}.git`,
    refused: () => void refused(),
    changed: () => changed(),
    openRoots,
  })
  notify = (s) => {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send("turnery:spaces-changed", s)
  }
  // What others made in the spaces since last time comes in at the start; what an add that was cut off left goes.
  void sweepHalfCopies().catch(() => {})
  refreshAll()
  ipcMain.handle("turnery:spaces", () => state())
  ipcMain.handle("turnery:spaces-sign-in", () => signIn())
  ipcMain.handle("turnery:spaces-sign-out", async () => {
    signOut(null)
    return state()
  })
  ipcMain.handle("turnery:spaces-repos", () => repos())
  ipcMain.handle("turnery:spaces-add", (e, id: unknown, opts: unknown) => {
    const { pick, anyway } = (opts ?? {}) as { pick?: unknown; anyway?: unknown }
    return typeof id === "string" && /^[\w.-]+\/[\w.-]+$/.test(id) ? add(id, { pick: pick === true, anyway: anyway === true }, BrowserWindow.fromWebContents(e.sender)) : { ok: false, text: "?" }
  })
  ipcMain.handle("turnery:spaces-cancel-add", (_e, id: unknown) => {
    if (typeof id === "string") cancelAdd(id)
  })
  ipcMain.handle("turnery:spaces-remove", (_e, id: unknown, force: unknown) => (typeof id === "string" ? remove(id, force === true, openRoots()) : { ok: false, text: "?" }))
  ipcMain.handle("turnery:spaces-include", (_e, id: unknown, include: unknown) =>
    typeof id === "string" && Array.isArray(include) && include.every((x) => typeof x === "string") ? setInclude(id, include as string[]) : { ok: false, text: "?" },
  )
  ipcMain.handle("turnery:spaces-upload", (e, id: unknown) => (typeof id === "string" ? upload(engineOf(e), id) : { ok: false, text: "?" }))
  ipcMain.handle("turnery:spaces-scan", (e) => scanFolder(BrowserWindow.fromWebContents(e.sender), openRoots()))
  ipcMain.handle("turnery:spaces-upload-many", (_e, id: unknown, dirs: unknown) =>
    typeof id === "string" && Array.isArray(dirs) && dirs.every((d) => typeof d === "string" && path.isAbsolute(d)) ? uploadMany(id, dirs as string[], openRoots()) : { ok: false, text: "?" },
  )
  ipcMain.handle("turnery:spaces-remove-project", (e, id: unknown, project: unknown) => (typeof id === "string" && typeof project === "string" ? removeFromSpace(engineOf(e), id, project, openRoots()) : { ok: false, text: "?" }))
  ipcMain.handle("turnery:spaces-rename-project", (e, id: unknown, project: unknown, to: unknown) =>
    typeof id === "string" && typeof project === "string" && typeof to === "string" ? renameInSpace(engineOf(e), id, project, to, openRoots()) : { ok: false, text: "?" },
  )
  ipcMain.handle("turnery:spaces-github", (_e, page: unknown) => {
    const url = GITHUB_PAGES[page as keyof typeof GITHUB_PAGES]
    if (url) void shell.openExternal(url)
  })
}
