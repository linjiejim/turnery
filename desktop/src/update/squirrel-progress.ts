// How far Squirrel.Mac's download is. Neither Squirrel nor Electron's autoUpdater reports it on macOS, but
// Squirrel downloads with an NSURLSession download task, and that writes the bytes into a
// CFNetworkDownload_*.tmp file in the user's temporary folder as they arrive (Squirrel moves it into its
// own folder once it is whole). Its size against the size the feed names is the share downloaded.
//
// Only ever read: when no such file turns up (a Squirrel that downloads another way, two downloads at
// once from different apps) the window shows the download without a share, as it did before.
//
// Plain Node: npm test runs this file too, so it imports nothing from Electron.
import { readdirSync, statSync } from "node:fs"
import path from "node:path"

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v)
const size = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v > 0 ? v : null)

/**
 * The sizes of what Squirrel downloads for `version`, in the order it downloads them: the delta when it
 * starts from the running version (`running`), then the full zip (also what it falls back to when the
 * delta fails). Empty when the feed doesn't say.
 */
export function feedSizes(json: unknown, version: string, running: string): number[] {
  if (!isObject(json) || !Array.isArray(json.releases)) return []
  const release = json.releases.find((r) => isObject(r) && r.version === version)
  const to = isObject(release) && isObject(release.updateTo) ? release.updateTo : null
  if (!to) return []
  const zip = size(to.size)
  const delta = isObject(to.delta) && to.delta.from_version === running ? size(to.delta.size) : null
  return [delta, zip].filter((n): n is number => n !== null)
}

/** A download file in the temporary folder: its name, size and when it was made. */
export type TempFile = { name: string; size: number; born: number }

const DOWNLOAD = /^CFNetworkDownload_.+\.tmp$/

/**
 * Squirrel's download among `files`: the one download file made since `since`. Null when there is none,
 * or more than one (another app downloading at the same time: no way to tell them apart).
 */
export function pickDownload(files: TempFile[], since: number): TempFile | null {
  const fresh = files.filter((f) => DOWNLOAD.test(f.name) && f.born >= since)
  return fresh.length === 1 ? fresh[0] : null
}

/** The share shown: never 100 before Squirrel says the update is ready (it still unpacks and checks it). */
export const share = (bytes: number, total: number) => Math.max(0, Math.min(99, Math.floor((bytes / total) * 100)))

/** The download files in `dir`, as `pickDownload` wants them. */
export function listTemp(dir: string): TempFile[] {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return []
  }
  const out: TempFile[] = []
  for (const name of names) {
    if (!DOWNLOAD.test(name)) continue
    try {
      const s = statSync(path.join(dir, name))
      out.push({ name, size: s.size, born: s.birthtimeMs })
    } catch {
      // gone between the listing and the stat: Squirrel just moved it
    }
  }
  return out
}

/**
 * Follows Squirrel's download while it runs: `onShare` gets the share (0–99) whenever it changes. Each new
 * download file takes the next size from `sizes`
 * (the delta, then the zip it falls back to); a file grown past its size takes the next one too. Returns
 * the function that stops it.
 */
export function watchDownload(opts: {
  dir: string
  sizes: number[]
  onShare: (share: number) => void
  since?: number
  every?: number
  list?: (dir: string) => TempFile[]
}) {
  const { dir, sizes, onShare, every = 500, list = listTemp } = opts
  // A second's slack: the file system's birth time and the clock round differently.
  const since = (opts.since ?? Date.now()) - 1000
  let file: string | null = null
  let which = 0
  // The window starts without a share; it only hears of a change.
  let shown: number | null = null
  const tick = () => {
    if (!sizes.length) return
    const found = pickDownload(list(dir), since)
    // Moved away once whole (or another app's file turned up): keep what was shown until there is more.
    if (!found) return
    if (file !== null && found.name !== file) which = Math.min(which + 1, sizes.length - 1)
    file = found.name
    while (found.size > sizes[which] && which < sizes.length - 1) which++
    const next = share(found.size, sizes[which])
    if (next === shown) return
    shown = next
    onShare(next)
  }
  const timer = setInterval(tick, every)
  tick()
  return () => clearInterval(timer)
}
