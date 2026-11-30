import * as React from "react"
import { createAccountClient, type AccountClient, type AccountNotice, type AccountState, type PublicUser } from "jim-learn"
import { notify } from "@/components/ui/toast"
import { onLocalProgressChange, readDoneSnapshot, replaceProgress } from "@/lib/progress"
import { t } from "@/lib/i18n"
import { APP_ID, getAccountBase, isSyncEnabled } from "./api"

/*
 * Optional sign-in through Jim's shared account center, and progress sync for this site. The round trip, the
 * session, merging a guest's progress and the upload queue are jim-learn's client core; this file gives it
 * Turnery's progress (lib/progress.ts says what maps), its words in both languages, and the account dialog.
 * Local progress works the same signed in or not; the server is a copy that follows it.
 */

export type { PublicUser }
export type AuthStatus = AccountState["status"]
export type SyncState = AccountState["syncState"]

export interface AuthState extends AccountState {
  dialog: "none" | "account"
}

const initialState = (): AuthState => ({ status: isSyncEnabled() ? "loading" : "disabled", user: null, syncState: "idle", dialog: "none" })

let state: AuthState = initialState()
let dialog: AuthState["dialog"] = "none"
let client: AccountClient | null = null
const listeners = new Set<() => void>()

function publish() {
  if (client) {
    const s = client.getState()
    // The dialog is about a signed-in account: it closes when there is none.
    if (s.status !== "authenticated") dialog = "none"
    state = { ...s, dialog }
  } else state = { ...state, dialog }
  listeners.forEach((l) => l())
}

export const displayName = (user: PublicUser) => user.username || t("学习者", "Learner")

function tell(notice: AccountNotice) {
  switch (notice.type) {
    case "storage-blocked":
      return notify.error(t("浏览器禁止了本地存储，无法登录", "Your browser blocks local storage, so you can't sign in."))
    case "signed-in":
      return notice.synced
        ? notify.success(t("已登录，学习进度已同步", "Signed in. Your progress is synced."))
        : notify.success(t("已登录，本地进度稍后自动上传", "Signed in. Progress on this device will upload shortly."))
    case "link-expired":
      return notify.error(t("这个登录链接已失效，请重新登录", "This sign-in link has expired. Sign in again."))
    case "sign-in-failed":
      // The account center's own error text is Chinese only: say it in this page's language instead.
      return notice.error.status === 0
        ? notify.error(t("连不上账号中心，检查网络后重试", "Can't reach the account center. Check your connection and try again."))
        : notify.error(t("登录失败，请重新登录", "Sign-in failed. Try again."))
    case "session-expired":
      return notice.during === "sync"
        ? notify.warning(t("登录已过期，进度留在这台设备上", "Your sign-in expired. Progress stays on this device."))
        : notify.warning(t("登录已过期，请重新登录", "Your sign-in expired. Sign in again."))
    case "synced":
      return notify.success(t("学习进度已同步", "Progress synced"))
    case "sync-failed":
      return notify.error(t("同步失败，检查网络后重试", "Sync failed. Check your connection and try again."))
    case "signed-out-offline":
      return notify.info(t("已退出登录，进度留在这台设备上", "Signed out. Progress stays on this device."))
  }
}

let navigateExternal: (url: string) => void = (url) => window.location.assign(url)

/** Tests watch full-page navigations instead of performing them. */
export function setExternalNavigatorForTest(fn: ((url: string) => void) | null) {
  navigateExternal = fn ?? ((url) => window.location.assign(url))
}

/** Made on first use, so a test can point it at its account service first. */
function account(): AccountClient {
  if (!client) {
    const c = createAccountClient({
      base: getAccountBase(),
      app: APP_ID,
      storagePrefix: "turnery",
      progress: { read: readDoneSnapshot, replace: replaceProgress, onChange: onLocalProgressChange },
      onNotice: tell,
      navigate: (url) => navigateExternal(url),
    })
    c.subscribe(publish)
    client = c
  }
  return client
}

/** Once per page: restore the session, or finish a sign-in coming back from the account center. */
export const initAuth = () => account().init()

/** Leaves for the account center; it sends the visitor back to this page with a one-time code. */
export const startLogin = () => account().startLogin()

export const syncNow = () => account().syncNow()

/** Signs out here and on the account center (offline: here only). */
export const signOut = () => account().signOut()

export function openAccountDialog() {
  dialog = "account"
  publish()
}

export function closeAccountDialog() {
  dialog = "none"
  publish()
}

export function resetAuthForTest() {
  client?.dispose()
  client = null
  dialog = "none"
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
