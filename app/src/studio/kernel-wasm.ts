/**
 * Where the workbench gets the OpenCascade kernel's 23 MB wasm (docs/deploy.md → "建模内核的国内镜像").
 *
 * The site is on GitHub Pages, which mainland China reaches through Tokyo at about 50 KB/s: the kernel took over two
 * minutes there. npmmirror (Alibaba Cloud, in China) serves the package's npm tarball at MB/s and sends CORS headers;
 * its single-file endpoint only serves whitelisted packages, so we take the whole tarball (15 MB, both kernel builds),
 * unpack the wasm and check it against the SHA-256 of the copy bundled with the site.
 *
 * Visitors in a Greater China time zone try the mirror first (time zones there don't say which side of the border:
 * a Mac in Shenzhen can report Asia/Taipei); everyone else starts with the bundled copy. The mirror is fast from
 * Tokyo too, so the cost for Hong Kong and Taiwan is the bigger download (15 MB instead of about 7 MB gzipped).
 * Each source falls back to the other (no answer within 8 s, a stall, a wrong hash, a browser without
 * DecompressionStream). The desktop app (turnery://) and local dev (http://) only ever use the bundled copy.
 */

/** The kernel on npmmirror, filled in at build time from the installed package (vite.config.ts). */
export type KernelMirror = { url: string; path: string; sha256: string; bytes: number }

/**
 * Greater China's IANA zones: mainland browsers usually report Asia/Shanghai (the rest of the first line are older
 * names for it), but a machine there may well be set to Hong Kong, Macau or Taipei.
 */
const MIRROR_ZONES = new Set([
  "Asia/Shanghai", "Asia/Chongqing", "Asia/Chungking", "Asia/Harbin", "Asia/Urumqi", "Asia/Kashgar", "PRC",
  "Asia/Hong_Kong", "Hongkong", "Asia/Macau", "Asia/Macao", "Asia/Taipei", "ROC",
])

/** Whether to try the mirror before the bundled copy. */
export function preferMirror(timeZone: string | undefined, location: { protocol: string }): boolean {
  if (location.protocol !== "https:") return false
  return !!timeZone && MIRROR_ZONES.has(timeZone)
}

/** How long a source may stay silent before we try the other one; the last source left gets no limit. */
export type Limits = { firstByteMs: number; stallMs: number }
const FIRST_TRY: Limits = { firstByteMs: 8_000, stallMs: 15_000 }
const LAST_TRY: Limits = { firstByteMs: Infinity, stallMs: Infinity }

/** The bytes of one regular file in a tar archive (ustar, as npm packs it), as a view into `tar`; null if absent. */
export function untarFile(tar: Uint8Array, want: string): Uint8Array | null {
  const text = (from: number, to: number) => {
    let s = ""
    for (let i = from; i < to && tar[i] !== 0; i++) s += String.fromCharCode(tar[i])
    return s
  }
  for (let off = 0; off + 512 <= tar.length; ) {
    if (tar[off] === 0) return null // the zero block that ends the archive
    const size = parseInt(text(off + 124, off + 136).trim() || "0", 8)
    if (!Number.isFinite(size) || size < 0) return null
    const prefix = text(off + 257, off + 263).startsWith("ustar") ? text(off + 345, off + 500) : ""
    const name = prefix ? `${prefix}/${text(off, off + 100)}` : text(off, off + 100)
    const type = tar[off + 156]
    const data = off + 512
    if ((type === 0x30 || type === 0) && name === want) return data + size <= tar.length ? tar.subarray(data, data + size) : null
    off = data + Math.ceil(size / 512) * 512
  }
  return null
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>))
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("")
}

/** Download `url` into memory, giving up when it stays silent longer than `limits` allow. */
async function download(url: string, limits: Limits, onChunk: (loaded: number, total: number | null) => void): Promise<Uint8Array> {
  const ctrl = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const arm = (ms: number) => {
    clearTimeout(timer)
    if (Number.isFinite(ms)) timer = setTimeout(() => ctrl.abort(new Error(`no data for ${ms / 1000} s`)), ms)
  }
  arm(limits.firstByteMs)
  try {
    const res = await fetch(url, { signal: ctrl.signal })
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
    // A compressed response's Content-Length counts compressed bytes while the stream yields decompressed ones.
    const total = res.headers.get("content-encoding") ? null : Number(res.headers.get("content-length")) || null
    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let loaded = 0
    for (;;) {
      arm(limits.stallMs)
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      loaded += value.byteLength
      onChunk(loaded, total)
    }
    const bytes = new Uint8Array(loaded)
    let at = 0
    for (const c of chunks) {
      bytes.set(c, at)
      at += c.byteLength
    }
    return bytes
  } finally {
    clearTimeout(timer)
  }
}

/** The kernel's wasm from the mirror's npm tarball, checked against the bundled copy. */
async function fromMirror(mirror: KernelMirror, limits: Limits, onProgress: (wasmBytes: number) => void): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") throw new Error("no DecompressionStream")
  // The tarball is smaller than the wasm: report progress in wasm bytes, which is what the workbench counts against.
  const tgz = await download(mirror.url, limits, (loaded, total) => {
    if (total) onProgress((loaded / total) * mirror.bytes)
  })
  const tar = new Uint8Array(await new Response(new Blob([tgz as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer())
  const wasm = untarFile(tar, mirror.path)
  if (!wasm) throw new Error(`${mirror.path} is not in the tarball`)
  if (wasm.byteLength !== mirror.bytes || (await sha256Hex(wasm)) !== mirror.sha256) throw new Error("the mirror's kernel does not match the bundled one")
  return wasm
}

/**
 * The kernel's wasm bytes, from whichever source answers. `onProgress` gets wasm bytes so far (it restarts from 0
 * when one source gives up and the other takes over).
 */
export async function loadKernelWasm(opts: {
  bundledUrl: string
  mirror: KernelMirror
  mirrorFirst: boolean
  onProgress: (wasmBytes: number) => void
}): Promise<Uint8Array> {
  const bundled = (limits: Limits) => download(opts.bundledUrl, limits, (loaded) => opts.onProgress(loaded))
  const mirror = (limits: Limits) => fromMirror(opts.mirror, limits, opts.onProgress)
  const order = opts.mirrorFirst ? [mirror, bundled] : [bundled, mirror]
  const errors: string[] = []
  for (const [i, attempt] of order.entries()) {
    try {
      return await attempt(i === order.length - 1 ? LAST_TRY : FIRST_TRY)
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e))
      opts.onProgress(0)
    }
  }
  throw new Error(`下载建模内核失败（${errors.join("；")}）`)
}
