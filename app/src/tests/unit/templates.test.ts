// The template library (templates/ at the top of the repository, docs/dev/templates.md): every template
// is well formed, has English for every Chinese string, builds on the kernel without a failed step, and
// passes every check it carries. Nothing here writes to the templates: changes go to memory.
import { readdirSync, readFileSync, statSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine, type Files } from "@/desktop/core/engine"
import { modelFiles } from "@/desktop/core/package"
import type { CallContext } from "@/desktop/core/protocol"
import { TemplateFile, translateFile } from "@/desktop/core/templates"
import { initNodeKernel } from "@/studio/kernel/node"

const ROOT = path.resolve(__dirname, "../../../../templates")
const ids = readdirSync(ROOT).filter((d) => statSync(path.join(ROOT, d)).isDirectory())
const AGENT: CallContext = { actor: "agent", session: "t", cwd: ROOT }

/** The disk to read, memory to write: the engine may save a part again, the repository stays as it is. */
function overlay(): Files {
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

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

describe.each(ids)("template %s", (id) => {
  const dir = path.join(ROOT, id)
  const parsed = TemplateFile.safeParse(JSON.parse(readFileSync(path.join(dir, "template.json"), "utf8")))

  it("has a well-formed template.json, a preview, and English for every Chinese string", async () => {
    expect(parsed.error?.issues ?? []).toEqual([])
    expect(id).toMatch(/^[a-z0-9][a-z0-9-]*$/)
    expect(statSync(path.join(dir, "preview.png")).size).toBeGreaterThan(1000)
    const t = parsed.data!
    const files = await modelFiles(overlay(), path.join(dir, t.entry))
    expect(files.every((f) => f.startsWith(`${dir}/`)), files.join(", ")).toBe(true)
    const missing = files.filter((f) => f.endsWith(".json")).flatMap((f) => translateFile(readFileSync(f, "utf8"), t.en).missing)
    expect(missing).toEqual([])
  })

  it("builds without a failed step and passes its checks", async () => {
    const engine = new Engine({ kernel: new DirectKernel(), files: overlay(), home: "/nowhere" })
    try {
      const opened = await engine.run("open_part", { path: path.join(dir, parsed.data!.entry) }, AGENT)
      expect(opened.ok, opened.text).toBe(true)
      expect(opened.text, opened.text).not.toMatch(/^\s*✗/m)
      const checked = await engine.run("check", {}, AGENT)
      expect(checked.text, checked.text).not.toMatch(/^\s*✗/m)
      expect(checked.text).toMatch(/✓/)
    } finally {
      engine.dispose()
    }
  }, 180_000)
})
