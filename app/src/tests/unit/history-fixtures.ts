// A version history and timers kept in memory, for the engine tests (the real one is desktop/src/engine/history.ts).
import { expect } from "vitest"
import { IDLE_MS } from "@/desktop/core/history-keeper"
import { HistoryBusy, isHistoryFile, type HistoryPort, type Version } from "@/desktop/core/history-port"

/** A history in memory: each version is a copy of the project's model files. */
export function fakeHistory(disk: Map<string, string | Uint8Array>) {
  const versions: (Version & { snap: Map<string, string | Uint8Array> })[] = []
  let n = 0
  /** `busy`: another process holds the lock. `untracked`: files the history leaves out (too big). */
  const state = { busy: false, untracked: new Set<string>() }
  const take = (root: string) => new Map([...disk].filter(([k]) => k.startsWith(`${root}/`) && !k.includes("/.turnery/") && !state.untracked.has(k) && isHistoryFile(k.split("/").pop()!)).map(([k, v]) => [k.slice(root.length + 1), v]))
  const same = (a: Map<string, string | Uint8Array>, b: Map<string, string | Uint8Array>) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v)
  const port: HistoryPort = {
    async version(_root, id) {
      const hit = versions.filter((v) => v.id === id.toLowerCase() || (id.length < 7 && v.id.startsWith(id.toLowerCase())))
      if (hit.length > 1) return { ambiguous: hit.map((v) => v.id) }
      if (!hit.length) return null
      const { snap: _s, ...v } = hit[0]
      return { version: v }
    },
    async checkpoint(root, input) {
      if (state.busy) throw new HistoryBusy()
      const snap = take(root)
      if (versions.length && same(snap, versions[versions.length - 1].snap)) return null
      const before = versions.at(-1)?.snap ?? new Map()
      const files = [...new Set([...snap.keys(), ...before.keys()])].filter((k) => snap.get(k) !== before.get(k)).sort()
      const id = (++n).toString(16).padStart(7, "0")
      const v = { id, oid: id, at: 1_000 * n, actor: input.actor, message: input.message, milestone: Boolean(input.milestone), files, snap }
      versions.push(v)
      return v
    },
    async list(_root, o = {}) {
      return versions
        .filter((v) => !o.path || v.files.includes(o.path))
        .reverse()
        .slice(0, o.limit ?? 50)
        .map(({ snap: _s, ...v }) => v)
    },
    async read(_root, id, path) {
      const v = versions.find((x) => x.id === id)?.snap.get(path)
      return v === undefined ? null : typeof v === "string" ? new TextEncoder().encode(v) : v
    },
    async files(_root, id) {
      const v = versions.find((x) => x.id === id)
      return v ? [...v.snap.keys()].sort() : null
    },
  }
  return { port, versions, state }
}

/** Timers the test moves by hand. */
export function fakeTimers() {
  const live = new Map<number, () => void>()
  let next = 0
  return {
    timers: {
      set: (fn: () => void, ms: number) => {
        expect(ms).toBe(IDLE_MS)
        live.set(++next, fn)
        return next
      },
      clear: (h: unknown) => void live.delete(h as number),
    },
    pending: () => live.size,
    fire: () => {
      const fns = [...live.values()]
      live.clear()
      for (const f of fns) f()
    },
  }
}

/** Where an engine unpacked a version to look at: `<root>/.turnery/versions/<the engine's own folder>/<version>`. */
export function versionDir(disk: Map<string, unknown>, root: string, version: string): string {
  const found = [...disk.keys()].map((k) => k.match(new RegExp(`^(${root}/\\.turnery/versions/[^/]+/${version})/`))?.[1]).find(Boolean)
  if (!found) throw new Error(`no unpacked copy of ${version}`)
  return found
}
