import { createHash } from "node:crypto"
import { gzipSync } from "node:zlib"
import { afterEach, describe, expect, it, vi } from "vitest"
import { loadKernelWasm, preferMirror, untarFile, type KernelMirror } from "@/studio/kernel-wasm"

/** A ustar archive as npm packs it: 512-byte headers, data padded to 512, two zero blocks at the end. */
function tar(entries: { name: string; data: Uint8Array; prefix?: string; type?: string }[]): Uint8Array {
  const blocks: Uint8Array[] = []
  for (const e of entries) {
    const h = new Uint8Array(512)
    const put = (at: number, s: string) => h.set(new TextEncoder().encode(s), at)
    put(0, e.name)
    put(100, "0000644\0")
    put(124, `${e.data.byteLength.toString(8).padStart(11, "0")}\0`)
    h[156] = (e.type ?? "0").charCodeAt(0)
    put(257, "ustar\0")
    put(263, "00")
    if (e.prefix) put(345, e.prefix)
    blocks.push(h, e.data, new Uint8Array((512 - (e.data.byteLength % 512)) % 512))
  }
  blocks.push(new Uint8Array(1024))
  const out = new Uint8Array(blocks.reduce((n, b) => n + b.byteLength, 0))
  let at = 0
  for (const b of blocks) {
    out.set(b, at)
    at += b.byteLength
  }
  return out
}

const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 0xff)
const WASM = bytes(70_000, 7)
const OTHER = bytes(1_234, 3)
const TGZ = gzipSync(tar([{ name: "package/package.json", data: OTHER }, { name: "package/dist/replicad_single.wasm", data: WASM }]))
const MIRROR: KernelMirror = {
  url: "https://registry.npmmirror.com/replicad-opencascadejs/-/replicad-opencascadejs-1.1.0.tgz",
  path: "package/dist/replicad_single.wasm",
  sha256: createHash("sha256").update(WASM).digest("hex"),
  bytes: WASM.byteLength,
}
const BUNDLED = "https://turnery.linjiejim.com/assets/replicad_single-x.wasm"

type Route = Uint8Array | number | "hang" | Error
/** A fetch that answers each URL with bytes, an HTTP status, an error, or never (until aborted). */
function stubFetch(routes: Record<string, Route>) {
  const calls: string[] = []
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    calls.push(url)
    const r = routes[url]
    if (r instanceof Error) return Promise.reject(r)
    if (r === "hang")
      return new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)))
    if (typeof r === "number") return Promise.resolve(new Response(null, { status: r }))
    return Promise.resolve(new Response(new Blob([r as Uint8Array<ArrayBuffer>]), { headers: { "content-length": String(r.byteLength) } }))
  })
  return calls
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("untarFile", () => {
  it("finds a file by its full path, prefix included, as a view of the archive", () => {
    const archive = tar([
      { name: "package/a.txt", data: OTHER },
      { name: "replicad_single.wasm", prefix: "package/dist", data: WASM },
    ])
    const got = untarFile(archive, "package/dist/replicad_single.wasm")
    expect(got && Buffer.from(got).equals(Buffer.from(WASM))).toBe(true)
    expect(got?.buffer).toBe(archive.buffer)
    expect(untarFile(archive, "package/a.txt")?.byteLength).toBe(OTHER.byteLength)
  })

  it("returns null for a missing path, a directory entry, or a truncated archive", () => {
    const archive = tar([{ name: "package/dist/", data: new Uint8Array(0), type: "5" }])
    expect(untarFile(archive, "package/dist/replicad_single.wasm")).toBeNull()
    expect(untarFile(archive, "package/dist/")).toBeNull()
    const whole = tar([{ name: "package/x.bin", data: WASM }])
    expect(untarFile(whole.subarray(0, 4096), "package/x.bin")).toBeNull()
  })
})

describe("preferMirror", () => {
  it("only for Greater China time zones on the https site", () => {
    expect(preferMirror("Asia/Shanghai", { protocol: "https:" })).toBe(true)
    expect(preferMirror("Asia/Urumqi", { protocol: "https:" })).toBe(true)
    // a Mac in Shenzhen may be set to Taipei
    expect(preferMirror("Asia/Taipei", { protocol: "https:" })).toBe(true)
    expect(preferMirror("Asia/Hong_Kong", { protocol: "https:" })).toBe(true)
    expect(preferMirror("Asia/Singapore", { protocol: "https:" })).toBe(false)
    expect(preferMirror("America/New_York", { protocol: "https:" })).toBe(false)
    expect(preferMirror(undefined, { protocol: "https:" })).toBe(false)
    // the desktop app and local dev load the bundled copy
    expect(preferMirror("Asia/Shanghai", { protocol: "turnery:" })).toBe(false)
    expect(preferMirror("Asia/Shanghai", { protocol: "http:" })).toBe(false)
  })
})

describe("loadKernelWasm", () => {
  const load = (mirrorFirst: boolean, progress: number[] = []) =>
    loadKernelWasm({ bundledUrl: BUNDLED, mirror: MIRROR, mirrorFirst, onProgress: (n) => progress.push(n) })

  it("unpacks the wasm from the mirror's tarball and never touches the bundled copy", async () => {
    const calls = stubFetch({ [MIRROR.url]: TGZ, [BUNDLED]: 500 })
    const progress: number[] = []
    const wasm = await load(true, progress)
    expect(Buffer.from(wasm).equals(Buffer.from(WASM))).toBe(true)
    expect(calls).toEqual([MIRROR.url])
    // progress is reported in wasm bytes and ends at the wasm's size
    expect(progress.at(-1)).toBeCloseTo(WASM.byteLength)
  })

  it("falls back to the bundled copy when the mirror's wasm does not match", async () => {
    const forged = gzipSync(tar([{ name: "package/dist/replicad_single.wasm", data: bytes(WASM.byteLength, 9) }]))
    const calls = stubFetch({ [MIRROR.url]: forged, [BUNDLED]: WASM })
    const progress: number[] = []
    const wasm = await load(true, progress)
    expect(Buffer.from(wasm).equals(Buffer.from(WASM))).toBe(true)
    expect(calls).toEqual([MIRROR.url, BUNDLED])
    expect(progress).toContain(0) // the bar restarts for the second source
  })

  it("gives up on a silent mirror after 8 s and uses the bundled copy", async () => {
    vi.useFakeTimers()
    const calls = stubFetch({ [MIRROR.url]: "hang", [BUNDLED]: WASM })
    const pending = load(true)
    await vi.advanceTimersByTimeAsync(8_000)
    const wasm = await pending
    expect(wasm.byteLength).toBe(WASM.byteLength)
    expect(calls).toEqual([MIRROR.url, BUNDLED])
  })

  it("starts with the bundled copy outside mainland China and falls back to the mirror", async () => {
    const calls = stubFetch({ [BUNDLED]: 404, [MIRROR.url]: TGZ })
    const wasm = await load(false)
    expect(Buffer.from(wasm).equals(Buffer.from(WASM))).toBe(true)
    expect(calls).toEqual([BUNDLED, MIRROR.url])
  })

  it("names both failures when neither source works", async () => {
    stubFetch({ [MIRROR.url]: new Error("offline"), [BUNDLED]: 503 })
    await expect(load(true)).rejects.toThrow(/下载建模内核失败（offline；HTTP 503）/)
  })
})
