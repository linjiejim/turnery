// A portable, derived project artifact. It travels with the project folder, unlike
// TURNERY_HOME caches. The complete dependency key prevents stale geometry flashes.
//
// Previews live in one hidden folder, `.turnery/cache/` at the top of the project (beside the
// assembly when it is opened on its own), under the assembly's path in the project. They used to
// sit next to each assembly as `*-asm.preview`; those are moved in (or dropped, when their assembly
// is gone) the next time an assembly beside them is opened.
import { createHash, randomUUID } from "node:crypto"
import { access, mkdir, open, readdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { gzip, gunzip } from "node:zlib"
import { promisify } from "node:util"
import type { DisplayData } from "../../../app/src/studio/kernel/build"
import { ta } from "../../../app/src/lib/agent-lang"

const compress = promisify(gzip), decompress = promisify(gunzip)
const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
const FORMAT = 2
/** In a project: everything Turnery derives and can make again. Safe to delete. */
export const CACHE_DIR = path.join(".turnery", "cache")
const stem = (assembly: string) => assembly.replace(/\.json$/i, "")
const within = (root: string, file: string) => !path.relative(root, file).startsWith("..") && !path.isAbsolute(path.relative(root, file))

/** Where an assembly's preview is kept. `root`: the project it is in (none, or outside it: its own folder). */
export function previewPath(assembly: string, root?: string | null) {
  const base = root && within(root, assembly) ? root : path.dirname(assembly)
  return path.join(base, CACHE_DIR, `${stem(path.relative(base, assembly))}.preview`)
}
/** Before 0.9: beside the assembly. */
export const legacyPreviewPath = (assembly: string) => `${stem(assembly)}.preview`

const exists = (file: string) => access(file).then(() => true, () => false)

/** One of ours: 64 hex digits of checksum, then gzip. Nothing else is ever moved or removed. */
async function isPreview(file: string) {
  const handle = await open(file, "r").catch(() => null)
  if (!handle) return false
  try {
    const head = Buffer.alloc(66)
    const { bytesRead } = await handle.read(head, 0, 66, 0)
    return bytesRead === 66 && /^[0-9a-f]{64}$/.test(head.subarray(0, 64).toString("latin1")) && head[64] === 0x1f && head[65] === 0x8b
  } finally { await handle.close() }
}

/**
 * Previews left beside the assemblies in `dir` by earlier versions: into the cache folder when their
 * assembly is still there, removed when it isn't. And previews in the cache whose assembly is gone
 * (renamed, deleted). Never throws: a read-only folder just stays as it is.
 */
export async function tidyPreviews(dir: string, root?: string | null) {
  try {
    for (const name of await readdir(dir)) {
      if (!/-asm\.preview$/i.test(name)) continue
      const old = path.join(dir, name)
      if (!(await isPreview(old))) continue
      const assembly = `${old.slice(0, -".preview".length)}.json`
      const target = previewPath(assembly, root)
      if ((await exists(assembly)) && !(await exists(target))) {
        await prepare(target, root && within(root, assembly) ? root : dir)
        await rename(old, target)
      } else await rm(old, { force: true })
    }
  } catch { /* leave it */ }
  try {
    const base = root && within(root, dir) ? root : dir
    const cache = path.join(base, CACHE_DIR, path.relative(base, dir))
    for (const name of await readdir(cache)) {
      if (!name.endsWith(".preview")) continue
      if (!(await exists(path.join(dir, `${name.slice(0, -".preview".length)}.json`)))) await rm(path.join(cache, name), { force: true })
    }
  } catch { /* no cache yet */ }
}

/** Make the cache folder for `file`; it keeps itself out of git (derived, and rewritten on every change). */
async function prepare(file: string, base: string) {
  await mkdir(path.dirname(file), { recursive: true })
  const ignore = path.join(base, CACHE_DIR, ".gitignore")
  if (!(await exists(ignore))) await writeFile(ignore, ta("# Turnery 的缓存：打开装配时的预览，可以随时删掉\n*\n", "# Turnery’s cache: previews for opening assemblies; safe to delete at any time\n*\n")).catch(() => {})
}

// Project folders are untrusted. Keep the metadata as bounded JSON and the
// typed buffers in a contiguous little-endian payload, never native objects.
const MAX_BYTES = 128 * 1024 * 1024

export async function encodePreview(key: string, kernel: string, display: DisplayData) {
  const chunks: Buffer[] = []
  let size = 0
  const meta = Buffer.from(JSON.stringify({ format: FORMAT, key, kernel, display: { ...display, provisional: undefined } }, (_, value) => {
    if (!(value instanceof Float32Array || value instanceof Uint32Array)) return value
    const offset = size
    chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength))
    size += value.byteLength
    return { array: value instanceof Float32Array ? "f32" : "u32", offset, length: value.length }
  }))
  if (meta.length + 8 + size > MAX_BYTES) throw Error("Preview too large")
  const header = Buffer.alloc(8)
  header.write("TRP2")
  header.writeUInt32LE(meta.length, 4)
  const bytes = await compress(Buffer.concat([header, meta, ...chunks]), { level: 3 })
  return Buffer.concat([Buffer.from(digest(bytes)), bytes])
}

export async function readPreview(file: string, key: string, kernel: string): Promise<DisplayData | null> {
  try {
    const bytes = await readFile(file)
    const payload = bytes.subarray(64)
    if (digest(payload) !== bytes.subarray(0, 64).toString()) return null
    const raw = await decompress(payload, { maxOutputLength: MAX_BYTES })
    const binary = raw.toString("ascii", 0, 4) === "TRP2"
    const start = binary ? 8 + raw.readUInt32LE(4) : raw.length
    if (start > raw.length) return null
    let cursor = 0
    const data = JSON.parse(raw.toString("utf8", binary ? 8 : 0, start), (_key, value) => {
      if (!value || typeof value !== "object" || !["f32", "u32"].includes(value.array)) return value
      let bytes: Buffer
      if (binary) {
        if (value.offset !== cursor || !Number.isSafeInteger(value.length) || value.length < 0 || value.length > (raw.length - start - cursor) / 4) throw Error("Invalid range")
        bytes = raw.subarray(start + cursor, start + cursor + value.length * 4)
        cursor += bytes.length
      } else bytes = Buffer.from(value.data, "base64")
      if (bytes.length % 4) throw Error("Invalid preview buffer")
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      return value.array === "f32" ? new Float32Array(buffer) : new Uint32Array(buffer)
    })
    if (cursor + start !== raw.length || data.format !== (binary ? FORMAT : 1) || data.key !== key || data.kernel !== kernel) return null
    const d = data.display as DisplayData
    if (!d?.mesh || !(d.mesh.vertices instanceof Float32Array) || !(d.mesh.normals instanceof Float32Array) || !(d.mesh.triangles instanceof Uint32Array)) return null
    if (d.mesh.vertices.length % 3 || d.mesh.normals.length !== d.mesh.vertices.length || d.mesh.triangles.length % 3) return null
    if (!d.mesh.vertices.every(Number.isFinite) || !d.mesh.normals.every(Number.isFinite) || !d.mesh.triangles.every((i) => i < d.mesh!.vertices.length / 3)) return null
    if (!Array.isArray(d.groups) || !Array.isArray(d.edgeGroups) || !Array.isArray(d.threads)) return null
    if (!d.groups.every((g) => typeof g.origin === "string" && Number.isInteger(g.start) && Number.isInteger(g.count) && g.start >= 0 && g.count >= 0 && g.start + g.count <= d.mesh!.triangles.length)) return null
    if (d.edges !== null && !(d.edges instanceof Float32Array)) return null
    if (!d.edgeGroups.every((g) => g.start >= 0 && g.count >= 0 && (g.start + g.count) * 3 <= (d.edges?.length ?? 0))) return null
    if (!d.bbox || !d.bbox.flat().every(Number.isFinite) || d.bbox.some((p) => p.length !== 3)) return null
    if (d.parts && !d.parts.every((p) => typeof p.name === "string" && p.center.length === 3 && p.explode.length === 3 && [...p.center, ...p.explode].every(Number.isFinite))) return null
    return { ...d, provisional: true }
  } catch { return null }
}


export class ProjectPreview {
  async read(assembly: string, key: string, kernel: string, root?: string | null): Promise<DisplayData | null> {
    if (/-asm\.json$/i.test(assembly)) await tidyPreviews(path.dirname(assembly), root)
    return readPreview(previewPath(assembly, root), key, kernel)
  }

  async write(assembly: string, key: string, kernel: string, display: DisplayData, root?: string | null) {
    const file = previewPath(assembly, root), temp = `${file}.${randomUUID()}.tmp`
    try {
      if (!display.mesh || !display.bbox) return
      // Only beside an assembly that is there: a path that leads nowhere gets no folder made for it.
      if (!(await exists(assembly))) return
      await prepare(file, root && within(root, assembly) ? root : path.dirname(assembly))
      await writeFile(temp, await encodePreview(key, kernel, display), { mode: 0o600 })
      await rename(temp, file)
    } catch { await rm(temp, { force: true }).catch(() => {}) }
  }
}
