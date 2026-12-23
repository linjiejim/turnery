// Signing in to OpenRouter from the workbench: their documented OAuth flow for apps without a server
// (PKCE, https://openrouter.ai/docs/guides/overview/auth/oauth). The page goes to openrouter.ai, the
// person agrees there, and comes back with a one-time code that only this tab can exchange for a key
// of the person's own account. Turnery registers nothing and sees no password.

const AUTHORIZE = "https://openrouter.ai/auth"
const EXCHANGE = "https://openrouter.ai/api/v1/auth/keys"
const PENDING = "turnery:openrouter-login"
/** Filled in on OpenRouter's page, where the person can change them: a leaked key can't spend much or for long. */
const LIMIT_USD = "5"
const EXPIRATION = "90-days"

type Pending = { verifier: string; state: string }

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)))

/** Where to send the person, and what this tab has to remember until they are back. `back`: this page, without its query. */
export async function loginUrl(back: string): Promise<{ url: string; pending: Pending }> {
  const pending = { verifier: random(), state: random() }
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pending.verifier))))
  const url = new URL(AUTHORIZE)
  url.search = new URLSearchParams({
    callback_url: back,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: pending.state,
    key_label: "Turnery",
    limit: LIMIT_USD,
    expiration: EXPIRATION,
  }).toString()
  return { url: url.href, pending }
}

/** Leave for OpenRouter. */
export async function startLogin() {
  const { url, pending } = await loginUrl(`${window.location.origin}${window.location.pathname}`)
  sessionStorage.setItem(PENDING, JSON.stringify(pending))
  window.location.assign(url)
}

export type LoginReturn = { code: string; verifier: string } | { failed: "denied" | "mismatch" }

/** This visit comes from OpenRouter's page (without taking the answer: takeReturn does). */
export const isReturning = (url: URL, store: Pick<Storage, "getItem">) => (url.searchParams.has("code") || url.searchParams.has("error")) && store.getItem(PENDING) !== null

/**
 * Back from OpenRouter? Takes the answer off the address and forgets the sign-in under way, so
 * neither can be used twice (a reload, a shared link). Null: this visit has nothing to do with it.
 */
export function takeReturn(url: URL, store: Pick<Storage, "getItem" | "removeItem">): { back: LoginReturn; url: URL } | null {
  let pending: Partial<Pending> | null = null
  try {
    pending = JSON.parse(store.getItem(PENDING) ?? "null") as Partial<Pending> | null
  } catch {
    /* not ours */
  }
  if (!pending) return null
  store.removeItem(PENDING)
  const code = url.searchParams.get("code")
  const state = url.searchParams.get("state")
  const error = url.searchParams.get("error")
  // Came back without an answer (the browser's Back button): nothing to say.
  if (!code && !error) return null
  const clean = new URL(url)
  for (const k of ["code", "state", "error", "error_description"]) clean.searchParams.delete(k)
  if (!code) return { back: { failed: "denied" }, url: clean }
  if (!pending.verifier || state !== pending.state) return { back: { failed: "mismatch" }, url: clean }
  return { back: { code, verifier: pending.verifier }, url: clean }
}

/** The one-time code for a key of the person's account. */
export async function exchangeCode(code: string, verifier: string, fetcher: typeof fetch = fetch): Promise<string> {
  const res = await fetcher(EXCHANGE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }),
  })
  const body = (await res.json().catch(() => null)) as { key?: unknown; error?: { message?: string } | string } | null
  if (!res.ok || typeof body?.key !== "string" || !body.key) {
    const why = typeof body?.error === "string" ? body.error : body?.error?.message
    throw new Error(why || `HTTP ${res.status}`)
  }
  return body.key
}
