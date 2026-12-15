// An in-memory file system for the Turnery engine: the unit tests, and the evals (desktop/core/eval-run.ts).
import type { Files } from "./engine"

/** An in-memory disk; `touch` plays someone else saving the file. */
export function memFiles() {
  const disk = new Map<string, string | Uint8Array>()
  const watchers = new Map<string, () => void>()
  /** Bumped on every write: the modification time of this disk. */
  const written = new Map<string, number>()
  let clock = 0
  // Like the real file system, `a/../b` reaches `b` when reading and writing.
  const norm = (p: string) => {
    const out: string[] = []
    for (const seg of p.split("/")) {
      if (seg === "..") out.pop()
      else out.push(seg)
    }
    return out.join("/")
  }
  // A file in the way of a folder: a path whose own name, or one above it, is a file.
  const underFile = (p: string) => {
    const segs = p.split("/")
    for (let i = 2; i <= segs.length; i++) if (disk.has(segs.slice(0, i).join("/"))) return true
    return false
  }
  const files: Files = {
    read: async (raw) => {
      const p = norm(raw)
      const v = disk.get(p)
      return v === undefined ? null : typeof v === "string" ? v : new TextDecoder().decode(v)
    },
    readBytes: async (raw) => {
      const p = norm(raw)
      const v = disk.get(p)
      return v === undefined ? null : typeof v === "string" ? new TextEncoder().encode(v) : v
    },
    stat: async (raw) => {
      const p = norm(raw)
      const v = disk.get(p)
      return v === undefined ? null : { size: typeof v === "string" ? v.length : v.byteLength, mtimeMs: written.get(p) ?? 0 }
    },
    list: async (raw) => {
      const dir = norm(raw).replace(/\/+$/, "")
      const out = new Map<string, boolean>()
      for (const k of disk.keys()) {
        if (!k.startsWith(`${dir}/`)) continue
        const rest = k.slice(dir.length + 1).split("/")
        out.set(rest[0], rest.length > 1 || out.get(rest[0]) === true)
      }
      return out.size ? [...out].map(([name, dir]) => ({ name, dir })) : null
    },
    write: async (raw, d) => {
      const p = norm(raw)
      disk.set(p, d)
      written.set(p, ++clock)
    },
    rename: async (rawFrom, rawTo) => {
      const from = norm(rawFrom)
      const to = norm(rawTo)
      if (disk.has(to)) throw new Error(`${to} 已经存在`)
      if (underFile(to)) throw new Error(`${to} 的上一级是个文件，不能放在它下面`)
      // A file, or a folder with everything in it.
      for (const k of [...disk.keys()]) {
        if (k !== from && !k.startsWith(`${from}/`)) continue
        const dest = to + k.slice(from.length)
        disk.set(dest, disk.get(k)!)
        written.set(dest, ++clock)
        disk.delete(k)
        watchers.get(k)?.()
      }
    },
    // Folders exist through what is in them: an empty one is a marker file (names with a dot are left out of projects).
    mkdir: async (raw) => {
      const p = norm(raw).replace(/\/+$/, "")
      if (underFile(p)) throw new Error(`${p} 在一个文件下面，建不了文件夹`)
      if ([...disk.keys()].some((k) => k.startsWith(`${p}/`))) return
      disk.set(`${p}/.folder`, "")
      written.set(`${p}/.folder`, ++clock)
    },
    // Only an empty folder (nothing but its marker) goes.
    rmdir: async (raw) => {
      const p = norm(raw).replace(/\/+$/, "")
      const inside = [...disk.keys()].filter((k) => k.startsWith(`${p}/`))
      if (inside.some((k) => k !== `${p}/.folder`)) throw new Error(`${p} 不是空的`)
      disk.delete(`${p}/.folder`)
      written.delete(`${p}/.folder`)
    },
    watch: (raw, cb) => {
      const p = norm(raw)
      watchers.set(p, cb)
      return () => watchers.delete(p)
    },
    unlink: async (raw) => {
      const p = norm(raw)
      if ([...disk.keys()].some((k) => k.startsWith(`${p}/`))) throw new Error(`${p} is a folder`)
      disk.delete(p)
      written.delete(p)
      watchers.get(p)?.()
    },
    purge: async (raw) => {
      const p = norm(raw).replace(/\/+$/, "")
      if (!p.includes("/.turnery/versions")) throw new Error(`${p} isn't an unpacked version`)
      for (const k of [...disk.keys()]) if (k === p || k.startsWith(`${p}/`)) disk.delete(k)
    },
    // Paths are told apart by case here, as on a disk that doesn't ignore it.
    same: async (a, b) => norm(a) === norm(b),
    // No symlinks in memory: `..` resolves by name, as the real file system would here.
    canonical: (p) => {
      const out: string[] = []
      for (const seg of p.split("/")) {
        if (seg === "..") out.pop()
        else out.push(seg)
      }
      return out.join("/")
    },
  }
  const touch = async (p: string, data: string | Uint8Array) => {
    disk.set(p, data)
    written.set(p, ++clock)
    watchers.get(p)?.()
  }
  return { disk, files, touch }
}

