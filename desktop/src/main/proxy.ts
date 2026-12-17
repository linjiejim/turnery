// The proxy settings an outside agent gets, so it reaches its service the way it does in a terminal.
//
// An app opened from the Finder has none of the terminal's proxy variables. Codex then still sends
// its HTTPS requests through the system proxy, but opens its WebSocket to the service directly;
// where that is blocked, every new conversation waits about two minutes for it to time out before
// Codex falls back to HTTPS.

/** The variables a terminal's proxy setup exports, in both spellings tools read. */
export const PROXY_VARS = ["https_proxy", "http_proxy", "all_proxy", "no_proxy", "HTTPS_PROXY", "HTTP_PROXY", "ALL_PROXY", "NO_PROXY"] as const

/**
 * Never through the system proxy: this computer itself, which the agent's own requests may go to
 * (a model server here, a command it runs). The system proxy leaves them out too.
 */
const LOCAL = ["localhost", "127.0.0.1", "::1"]

type Env = Record<string, string | undefined>

/** The system proxy for the agent's service as Chromium resolves it ("PROXY host:port; DIRECT"), and the system's list of addresses that bypass it. */
export type SystemProxy = { proxy: string | null; bypass: string[] }

/** Some variable names a proxy (not only exceptions to one). */
const hasProxy = (env: Env) => PROXY_VARS.some((k) => !/no_proxy/i.test(k) && env[k]?.trim())

/**
 * A system proxy as Chromium resolves it for a URL (`PROXY 127.0.0.1:7890; DIRECT`): its first usable
 * entry as a proxy URL. DIRECT first means no proxy for that address; SOCKS4 can't be passed on.
 */
export function proxyUrlOf(resolved: string): { url: string; socks: boolean } | null {
  for (const entry of resolved.split(";")) {
    if (/^\s*DIRECT\s*$/i.test(entry)) return null
    const m = /^\s*(PROXY|HTTPS|SOCKS5)\s+(\S+)\s*$/i.exec(entry)
    if (!m) continue
    const kind = m[1].toUpperCase()
    if (kind === "SOCKS5") return { url: `socks5h://${m[2]}`, socks: true }
    return { url: `${kind === "HTTPS" ? "https" : "http"}://${m[2]}`, socks: false }
  }
  return null
}

/**
 * One of macOS's "bypass proxy settings for these hosts" as a NO_PROXY entry, or null when it can't
 * be one: `*.local` becomes `.local` (its subdomains) and `*jd.com` becomes `jd.com` (it and its
 * subdomains), `192.168.*` and the short `169.254/16` whole CIDR blocks; a `*` inside a number
 * (`172.2*`) has no NO_PROXY form.
 */
export function noProxyEntry(pattern: string): string | null {
  const p = pattern.trim()
  const whole = (parts: string[]) => [...parts, ...Array(4 - parts.length).fill("0")].join(".")
  const ip = /^(\d{1,3}(?:\.\d{1,3}){0,2})\.\*$/.exec(p)
  if (ip) return `${whole(ip[1].split("."))}/${ip[1].split(".").length * 8}`
  const cidr = /^(\d{1,3}(?:\.\d{1,3}){0,3})\/(\d{1,2})$/.exec(p)
  if (cidr) return `${whole(cidr[1].split("."))}/${cidr[2]}`
  const domain = p.startsWith("*") ? p.slice(1) : p
  return domain && !domain.includes("*") ? domain : null
}

/** The exceptions list in `scutil --proxy`'s output, as NO_PROXY entries. */
export function bypassOf(scutil: string): string[] {
  const list = /ExceptionsList : <array> \{([\s\S]*?)\}/.exec(scutil)?.[1] ?? ""
  return list.split("\n").flatMap((l) => {
    const entry = /^\s*\d+ : (.+)$/.exec(l)?.[1]
    return entry ? (noProxyEntry(entry) ?? []) : []
  })
}

/**
 * What to add to an agent's environment. Turnery's own environment comes first (started from a
 * terminal it has that terminal's settings: nothing is added); then the person's login shell, as a
 * terminal would give them; then the system proxy (asked only when it's needed), with the
 * addresses that bypass it.
 */
export async function proxyEnv(own: Env, shell: Env, system: () => Promise<SystemProxy>): Promise<{ env: Record<string, string>; from: "own" | "shell" | "system" | null }> {
  if (hasProxy(own)) return { env: {}, from: "own" }
  if (hasProxy(shell)) {
    const env: Record<string, string> = {}
    for (const k of PROXY_VARS) if (shell[k]?.trim()) env[k] = shell[k]!.trim()
    return { env, from: "shell" }
  }
  const sys = await system()
  const proxy = sys.proxy ? proxyUrlOf(sys.proxy) : null
  if (!proxy) return { env: {}, from: null }
  const env: Record<string, string> = proxy.socks
    ? { ALL_PROXY: proxy.url, all_proxy: proxy.url }
    : { HTTPS_PROXY: proxy.url, https_proxy: proxy.url, HTTP_PROXY: proxy.url, http_proxy: proxy.url }
  // The person's own exceptions, where they set them: Turnery's environment or their shell's.
  const mine = [own.NO_PROXY, own.no_proxy, shell.NO_PROXY, shell.no_proxy].flatMap((v) => v?.split(",") ?? []).map((s) => s.trim())
  const noProxy = [...new Set([...mine, ...LOCAL, ...sys.bypass].filter(Boolean))].join(",")
  return { env: { ...env, NO_PROXY: noProxy, no_proxy: noProxy }, from: "system" }
}
