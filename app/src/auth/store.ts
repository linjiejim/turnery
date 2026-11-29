import * as React from "react"
import { notify } from "@/components/ui/toast"
import { onLocalProgressChange, readDoneSnapshot, readPendingChanges, readProgressOwner, replaceProgress, writePendingChanges, type PendingChanges } from "@/lib/progress"
import { t } from "@/lib/i18n"
import {
  accountLogoutUrl,
  ApiError,
  authorizeUrl,
  exchangeCode,
  fetchMe,
  isSyncEnabled,
  logout,
  mergeProgress,
  patchProgress,
  pkceChallenge,
  randomUrlSafe,
  type ProgressPayload,
  type PublicUser,
} from "./api"

/*
 * Optional sign-in through Jim's shared account center, and progress sync for this site: Ohmwork's
 * src/auth/store.ts, in both languages, over Turnery's progress (lib/progress.ts says what maps).
 * Signing in leaves the page for the account center and comes back with #acct_code (startLogin,
 * initAuth). Local progress works the same signed in or not; the server is a copy that follows it.
 */

const TOKEN_KEY = "turnery:token"
const USER_KEY = "turnery:user"
/** sessionStorage: survives the round trip to the account center in this tab, and nowhere else. */
const PENDING_LOGIN_KEY = "turnery:pending-login"
const PENDING_LOGIN_TTL_MS = 1000 * 60 * 15

export type AuthStatus = "disabled" | "loading" | "guest" | "authenticated"
export type SyncState = "idle" | "syncing" | "synced" | "offline"

export interface AuthState {
  status: AuthStatus
  user: PublicUser | null
  syncState: SyncState
  dialog: "none" | "account"
}

const initialState = (): AuthState => ({ status: isSyncEnabled() ? "loading" : "disabled", user: null, syncState: "idle", dialog: "none" })

let state: AuthState = initialState()
const listeners = new Set<() => void>()
let initialized = false
let teardownListeners: (() => void) | null = null

function emit(patch: Partial<AuthState>) {
  state = { ...state, ...patch }
  listeners.forEach((l) => l())
}

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

function writeSession(token: string | null, user: PublicUser | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user))
    else localStorage.removeItem(USER_KEY)
  } catch {
    /* storage blocked: signed in for this visit only */
  }
}

function readCachedUser(): PublicUser | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as PublicUser) : null
  } catch {
    return null
  }
}

export const displayName = (user: PublicUser) => user.username || t("学习者", "Learner")

// ---------------------------------------------------------------- the round trip to the account center

interface PendingLogin {
  state: string
  verifier: string
  redirectUri: string
  createdAt: number
}

/** Reads and forgets the sign-in this tab started; a code is only ever exchanged once. */
function takePendingLogin(): PendingLogin | null {
  try {
    const raw = sessionStorage.getItem(PENDING_LOGIN_KEY)
    sessionStorage.removeItem(PENDING_LOGIN_KEY)
    if (!raw) return null
    const p = JSON.parse(raw) as PendingLogin
    return Date.now() - p.createdAt < PENDING_LOGIN_TTL_MS ? p : null
  } catch {
    return null
  }
}

/** Only the account center's return hash; a page's own anchors (#1.2.5) stay untouched. */
function parseReturnHash(hash: string): { code: string; state: string } | null {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash
  if (!raw.includes("acct_code=")) return null
  const params = new URLSearchParams(raw)
  const code = params.get("acct_code")
  const returnedState = params.get("acct_state")
  return code && returnedState ? { code, state: returnedState } : null
}

let navigateExternal: (url: string) => void = (url) => window.location.assign(url)

/** Tests watch full-page navigations instead of performing them. */
export function setExternalNavigatorForTest(fn: ((url: string) => void) | null) {
  navigateExternal = fn ?? ((url) => window.location.assign(url))
}

/** Leaves for the account center; it sends the visitor back to this page with a one-time code. */
export async function startLogin() {
  const verifier = randomUrlSafe(32)
  const loginState = randomUrlSafe(24)
  const redirectUri = window.location.origin + window.location.pathname + window.location.search
  try {
    const pending: PendingLogin = { state: loginState, verifier, redirectUri, createdAt: Date.now() }
    sessionStorage.setItem(PENDING_LOGIN_KEY, JSON.stringify(pending))
  } catch {
    notify.error(t("浏览器不让这个网站存数据，没法登录", "Your browser blocks this site's storage, so you can't sign in"))
    return
  }
  navigateExternal(authorizeUrl({ redirectUri, state: loginState, codeChallenge: await pkceChallenge(verifier) }))
}

// ---------------------------------------------------------------- signing in and syncing

/** Returns false when local progress could not be merged yet and is queued for the next flush. */
async function applySignedIn(token: string, user: PublicUser, serverProgress: ProgressPayload): Promise<boolean> {
  const previous = readToken()
  if (previous && previous !== token) void logout(previous).catch(() => {})
  writeSession(token, user)
  const localDone = readDoneSnapshot()
  const owner = readProgressOwner()
  // Progress made as a guest, or by this same account, goes up; someone else's left on this browser doesn't.
  const shouldMergeLocal = Object.keys(localDone).length > 0 && (owner === null || owner === "guest" || owner === user.id)

  let finalProgress = serverProgress
  const unsynced: PendingChanges = {}
  if (shouldMergeLocal) {
    try {
      finalProgress = await mergeProgress(token, localDone)
    } catch {
      // Keep the union here and queue what the server lacks: without the queue the next /v1/me would
      // replace local progress with the server's and the lessons would be gone.
      for (const [k, v] of Object.entries(localDone)) if (!(k in serverProgress.done)) unsynced[k] = v
      finalProgress = { done: { ...serverProgress.done, ...localDone }, updatedAt: Date.now() }
    }
  }
  writePendingChanges(unsynced)
  replaceProgress(finalProgress.done, user.id)
  const synced = Object.keys(unsynced).length === 0
  emit({ status: "authenticated", user, syncState: synced ? "synced" : "offline", dialog: "none" })
  return synced
}

const signedInMessage = (synced: boolean) =>
  synced ? t("已登录，学习进度已同步", "Signed in. Your progress is synced.") : t("已登录，本地进度稍后自动上传", "Signed in. Progress on this device will upload shortly.")

let flushPromise: Promise<boolean> | null = null

/** One flush at a time: callers during a flush share it, and its loop picks up changes made meanwhile. */
function flushPending(): Promise<boolean> {
  flushPromise ??= runFlush().finally(() => {
    flushPromise = null
  })
  return flushPromise
}

function expire(message: string) {
  writeSession(null, null)
  writePendingChanges({})
  emit({ status: "guest", user: null, syncState: "idle", dialog: "none" })
  notify.warning(message)
}

async function runFlush(): Promise<boolean> {
  const token = readToken()
  if (!token || state.status !== "authenticated") return false
  try {
    for (;;) {
      const pending = readPendingChanges()
      const keys = Object.keys(pending)
      if (keys.length === 0) return true
      emit({ syncState: "syncing" })
      const res = await patchProgress(token, pending)
      // Signed out or switched account while the request was in flight: its result is not ours to apply.
      if (readToken() !== token) return false
      // Remove only the keys whose values didn't change again meanwhile.
      const latest = readPendingChanges()
      for (const k of keys) if (latest[k] === pending[k]) delete latest[k]
      writePendingChanges(latest)
      if (Object.keys(latest).length === 0) {
        if (state.user) replaceProgress(res.done, state.user.id)
        emit({ syncState: "synced" })
        return true
      }
    }
  } catch (err) {
    if (readToken() !== token) return false
    if (err instanceof ApiError && err.status === 401) {
      expire(t("登录过期了，进度留在这台设备上", "Your sign-in expired. Progress stays on this device."))
      return false
    }
    emit({ syncState: "offline" })
    return false
  }
}

function attachRuntimeListeners() {
  if (teardownListeners) return
  const offLocal = onLocalProgressChange((key, value) => {
    if (state.status !== "authenticated" || !readToken()) return
    const pending = readPendingChanges()
    pending[key] = value
    writePendingChanges(pending)
    void flushPending()
  })
  const onOnline = () => {
    if (state.status === "authenticated") void flushPending()
  }
  window.addEventListener("online", onOnline)
  teardownListeners = () => {
    offLocal()
    window.removeEventListener("online", onOnline)
  }
}

/** Once per page: restore the session, or finish a sign-in coming back from the account center. */
export async function initAuth() {
  if (initialized) return
  initialized = true
  if (!isSyncEnabled()) {
    emit({ status: "disabled", user: null, syncState: "idle" })
    return
  }
  attachRuntimeListeners()

  const returned = parseReturnHash(window.location.hash)
  if (returned) {
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search)
    const pending = takePendingLogin()
    // A code this tab did not ask for (an old link, or someone else's code planted in a link) is dropped:
    // exchanging it would sign this browser into someone else's account.
    if (!pending || pending.state !== returned.state) {
      notify.error(t("这个登录链接已失效，请重新登录", "This sign-in link has expired. Sign in again."))
    } else {
      try {
        const res = await exchangeCode(returned.code, pending.verifier, pending.redirectUri)
        notify.success(signedInMessage(await applySignedIn(res.token, res.user, res.progress)))
        return
      } catch (err) {
        notify.error(err instanceof Error ? err.message : t("登录没成功，请重新登录", "Sign-in failed. Try again."))
      }
    }
  }

  const token = readToken()
  if (!token) {
    emit({ status: "guest", user: null, syncState: "idle" })
    return
  }
  const cached = readCachedUser()
  if (cached) emit({ status: "authenticated", user: cached, syncState: "syncing" })
  try {
    const me = await fetchMe(token)
    writeSession(token, me.user)
    emit({ status: "authenticated", user: me.user, syncState: "syncing" })
    if (Object.keys(readPendingChanges()).length > 0 && readProgressOwner() === me.user.id) {
      await flushPending()
    } else {
      replaceProgress(me.progress.done, me.user.id)
      emit({ syncState: "synced" })
    }
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      writeSession(null, null)
      writePendingChanges({})
      emit({ status: "guest", user: null, syncState: "idle" })
    } else if (cached) emit({ status: "authenticated", user: cached, syncState: "offline" })
    else emit({ status: "guest", user: null, syncState: "offline" })
  }
}

export const openAccountDialog = () => emit({ dialog: "account" })
export const closeAccountDialog = () => emit({ dialog: "none" })

export async function syncNow() {
  const token = readToken()
  if (!token || state.status !== "authenticated") return
  emit({ syncState: "syncing" })
  try {
    if (Object.keys(readPendingChanges()).length > 0 && !(await flushPending())) return
    const me = await fetchMe(token)
    writeSession(token, me.user)
    replaceProgress(me.progress.done, me.user.id)
    emit({ user: me.user, syncState: "synced" })
    notify.success(t("学习进度已同步", "Progress synced"))
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) expire(t("登录过期了，请重新登录", "Your sign-in expired. Sign in again."))
    else {
      emit({ syncState: "offline" })
      notify.error(t("同步没成功，检查网络后重试", "Sync failed. Check your connection and try again."))
    }
  }
}

/**
 * Signs out here, then passes through the account center so it doesn't stay signed in behind us (on a
 * shared computer the next person would otherwise get "continue as …"). Offline, only this site signs out.
 */
export async function signOut() {
  const token = readToken()
  writeSession(null, null)
  writePendingChanges({})
  emit({ status: "guest", user: null, syncState: "idle", dialog: "none" })
  let reachable = false
  if (token) {
    try {
      await logout(token)
      reachable = true
    } catch (err) {
      reachable = err instanceof ApiError && err.status !== 0
    }
  }
  if (reachable) navigateExternal(accountLogoutUrl(window.location.href))
  else notify.info(t("已退出登录，进度还在这台设备上", "Signed out. Progress stays on this device."))
}

export function resetAuthForTest() {
  teardownListeners?.()
  teardownListeners = null
  initialized = false
  flushPromise = null
  state = initialState()
  listeners.forEach((l) => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

const getSnapshot = () => state

export function useAuth(): AuthState {
  return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}
