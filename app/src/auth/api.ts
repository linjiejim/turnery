import { t } from "@/lib/i18n"
import type { DoneMap, PendingChanges } from "@/lib/progress"

/*
 * Client for Jim's shared account center (https://account.jimlin.me; the protocol is Ohmwork's
 * worker/README.md, this client is Ohmwork's src/auth/api.ts in both languages). Passwords are only
 * typed on the account center: the site sends the visitor there, gets a one-time code back and
 * exchanges it, with its PKCE verifier, for a session of its own that reads and writes only this
 * site's progress.
 *
 * Off unless the build sets VITE_ACCOUNT_BASE: then nothing here runs and the site stays local-only.
 */

export interface PublicUser {
  id: string
  username: string | null
  createdAt: number
}

export interface ProgressPayload {
  done: DoneMap
  updatedAt: number
}

export interface SessionResponse {
  token: string
  user: PublicUser
  progress: ProgressPayload
}

export interface MeResponse {
  user: PublicUser
  app: string
  progress: ProgressPayload
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

/** This site in the account center's registry (Ohmwork's worker/wrangler.toml, [vars.APPS.turnery]). */
export const APP_ID = "turnery"

let accountBaseOverride: string | null = null

/** Tests point the client at a fake account service (pass "" to switch it off). */
export function setAccountBaseForTest(url: string | null) {
  accountBaseOverride = url
}

export function getAccountBase(): string {
  if (accountBaseOverride !== null) return accountBaseOverride.replace(/\/+$/, "")
  const configured = (import.meta.env.VITE_ACCOUNT_BASE as string | undefined)?.trim()
  return configured ? configured.replace(/\/+$/, "") : ""
}

export const isSyncEnabled = () => getAccountBase().length > 0

async function requestJson<T>(path: string, opts: { method?: string; token?: string; body?: unknown } = {}): Promise<T> {
  const base = getAccountBase()
  if (!base) throw new ApiError(0, t("账号服务没有配置", "The account service isn't set up"))
  const headers: Record<string, string> = {}
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`
  if (opts.body !== undefined) headers["Content-Type"] = "application/json"

  let res: Response
  try {
    res = await fetch(`${base}${path}`, { method: opts.method ?? "GET", headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined })
  } catch {
    throw new ApiError(0, t("连不上账号服务，检查网络后重试", "Can't reach the account service. Check your connection and try again."))
  }

  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!res.ok) {
    const msg =
      data && typeof data === "object" && "error" in data && typeof (data as { error: unknown }).error === "string"
        ? (data as { error: string }).error
        : t(`请求失败（${res.status}）`, `Request failed (${res.status})`)
    throw new ApiError(res.status, msg)
  }
  return data as T
}

// ---------------------------------------------------------------- PKCE

function base64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export function randomUrlSafe(bytes = 32): string {
  const buf = new Uint8Array(bytes)
  crypto.getRandomValues(buf)
  return base64Url(buf)
}

export async function pkceChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))
  return base64Url(new Uint8Array(digest))
}

// ---------------------------------------------------------------- account center pages

export function authorizeUrl(params: { redirectUri: string; state: string; codeChallenge: string }): string {
  const q = new URLSearchParams({
    app: APP_ID,
    redirect_uri: params.redirectUri,
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: "S256",
  })
  return `${getAccountBase()}/authorize?${q.toString()}`
}

export const accountCenterUrl = () => `${getAccountBase()}/`

export const accountLogoutUrl = (returnTo: string) => `${getAccountBase()}/logout?${new URLSearchParams({ app: APP_ID, return_to: returnTo }).toString()}`

// ---------------------------------------------------------------- this site's API

export const exchangeCode = (code: string, verifier: string, redirectUri: string) =>
  requestJson<SessionResponse>("/v1/token", { method: "POST", body: { app: APP_ID, code, code_verifier: verifier, redirect_uri: redirectUri } })

export const fetchMe = (token: string) => requestJson<MeResponse>("/v1/me", { token })

export const logout = (token: string) => requestJson<{ ok: boolean }>("/v1/logout", { method: "POST", token })

export const mergeProgress = (token: string, done: DoneMap) => requestJson<ProgressPayload>("/v1/progress/merge", { method: "POST", token, body: { done } })

export const patchProgress = (token: string, changes: PendingChanges) => requestJson<ProgressPayload>("/v1/progress", { method: "PATCH", token, body: { changes } })
