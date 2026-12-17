// Building every template on the kernel takes minutes (the largest alone about two), and a test file runs on one
// thread. So the builds are dealt out over the templates-build-<n>.test.ts files, which vitest runs side by side,
// and this is what each of them runs. templates.test.ts checks the rest (well formed, English, the order).
//
// TURNERY_TEMPLATES says which templates to build: unset or "all" for every one, "none" for none, or ids
// separated by commas. A pull request sets it from what it changes (app/e2e/select.mjs).
import { readdirSync, readFileSync, statSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine, type Files } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { TemplateFile } from "@/desktop/core/templates"
import { initNodeKernel } from "@/studio/kernel/node"

export const ROOT = path.resolve(import.meta.dirname, "../../../../templates")
// Sorted: the order a directory lists in differs between file systems.
export const ids = readdirSync(ROOT)
  .filter((d) => statSync(path.join(ROOT, d)).isDirectory())
  .sort()
const AGENT: CallContext = { actor: "agent", session: "t", cwd: ROOT }

/** How many files the builds are dealt over: templates-build-1.test.ts to templates-build-<SHARES>.test.ts. */
export const SHARES = 6

/** The disk to read, memory to write: the engine may save a part again, the repository stays as it is. */
export function overlay(): Files {
  const mem = new Map<string, string | Uint8Array>()
  const bytes = async (p: string) => {
    const m = mem.get(p)
    if (m !== undefined) return typeof m === "string" ? new TextEncoder().encode(m) : m
    return readFile(p).then((b) => new Uint8Array(b), () => null)
  }
  return {
    read: async (p) => ((b) => (b ? new TextDecoder().decode(b) : null))(await bytes(p)),
    readBytes: bytes,
    stat: async (p) => {
      const b = await bytes(p)
      return b ? { size: b.byteLength, mtimeMs: 0 } : null
    },
    list: async (dir) => {
      try {
        return readdirSync(dir, { withFileTypes: true }).map((e) => ({ name: e.name, dir: e.isDirectory() }))
      } catch {
        return null
      }
    },
    write: async (p, data) => void mem.set(p, data),
    watch: () => () => {},
  }
}

/**
 * The templates asked for (TURNERY_TEMPLATES), by id. An id that isn't a template stops the run:
 * a typo would otherwise build nothing.
 */
export function wanted(env = process.env.TURNERY_TEMPLATES): string[] {
  const v = env?.trim() ?? ""
  if (!v || v === "all") return ids
  if (v === "none") return []
  const asked = new Set(v.split(",").map((s) => s.trim()).filter(Boolean))
  const unknown = [...asked].filter((id) => !ids.includes(id))
  if (unknown.length) throw new Error(`TURNERY_TEMPLATES names no template: ${unknown.join(", ")}`)
  return ids.filter((id) => asked.has(id))
}

/**
 * Seconds a CI runner takes to build the templates that take more than ten. A model's size says little about
 * its time: threads, lofts and gear teeth are slow in a small file, while a big assembly of plain blocks is quick.
 * It only evens out the files: a number gone stale makes one file run longer, never a template go unbuilt.
 */
const SLOW: Record<string, number> = {
  "formula-24": 180,
  "tf18-turbofan": 122,
  "roadster-2": 83,
  "skadis-kit": 58,
  "twisted-vase": 39,
  "planetary-gears": 37,
  "sirocco-road-bicycle": 33,
  "spin-top": 31,
  "cybertruck-fan-model": 27,
  "ta40-airliner": 25,
  "screw-jar": 23,
  "cryptex": 21,
  "falcon9-display": 17,
  "spur-gears": 16,
  "renault-ft": 16,
  "mesa-trailster": 15,
}

// The F24 chassis, wings and wheel bearings leave many close curved surfaces for exact checks.
// Its first build includes those checks with a cold kernel, as it does when a share package is opened.
const BUILD_TIMEOUT: Record<string, number> = { "formula-24": 600_000 }

/** A guess at a template's build time in seconds: as measured when it is slow, else a second per 15 KB of model. */
function weight(id: string) {
  if (SLOW[id] !== undefined) return SLOW[id]
  let bytes = 0
  const walk = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) walk(p)
      else if (/\.(turnery|turnery-asm|params)\.json$/.test(e.name)) bytes += statSync(p).size
    }
  }
  walk(path.join(ROOT, id))
  return Math.max(1, bytes / 15_000)
}

/**
 * Share `k` of `n` (1-based): the slowest first, each to the share with the least so far, so no file ends up
 * with all the large assemblies. The same ids always deal the same way, in whatever order they come.
 */
export function share(list: readonly string[], k: number, n: number): string[] {
  const loads = Array.from({ length: n }, () => ({ total: 0, ids: [] as string[] }))
  const heavy = [...list].map((id) => ({ id, w: weight(id) })).sort((a, b) => b.w - a.w || a.id.localeCompare(b.id))
  for (const t of heavy) {
    const least = loads.reduce((a, b) => (b.total < a.total ? b : a))
    least.total += t.w
    least.ids.push(t.id)
  }
  return loads[k - 1].ids.sort()
}

/** The tests of one file: its share of the templates, each built and checked. */
export function buildShare(k: number) {
  const mine = share(wanted(), k, SHARES)
  if (!mine.length) {
    // A file with no test fails the run.
    it.skip(`builds no template here (TURNERY_TEMPLATES=${process.env.TURNERY_TEMPLATES ?? "all"})`, () => {})
    return
  }
  beforeAll(async () => {
    await initNodeKernel()
  }, 60_000)
  describe.each(mine)("template %s", (id) => {
    it("builds without a failed step and passes its checks", async () => {
      const t = TemplateFile.parse(JSON.parse(readFileSync(path.join(ROOT, id, "template.json"), "utf8")))
      const engine = new Engine({ kernel: new DirectKernel(), files: overlay(), home: "/nowhere" })
      try {
        const opened = await engine.run("open_part", { path: path.join(ROOT, id, t.entry) }, AGENT)
        expect(opened.ok, opened.text).toBe(true)
        expect(opened.text, opened.text).not.toMatch(/^\s*✗/m)
        const checked = await engine.run("check", {}, AGENT)
        expect(checked.text, checked.text).not.toMatch(/^\s*✗/m)
        expect(checked.text).toMatch(/✓/)
      } finally {
        engine.dispose()
      }
    }, BUILD_TIMEOUT[id] ?? 180_000)
  })
}
