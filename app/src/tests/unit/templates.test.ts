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
import { featuredTemplates, sortTemplates, TemplateFile, templatesByCategory, translateFile, type TemplateEntry } from "@/desktop/core/templates"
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

describe("the library's order", () => {
  const files = ids.map((id) => TemplateFile.parse(JSON.parse(readFileSync(path.join(ROOT, id, "template.json"), "utf8"))))

  it("fills the welcome page's row with featured templates, each in a place of its own", () => {
    const places = files.flatMap((f) => (f.featured === undefined ? [] : [f.featured]))
    expect(places.length).toBeGreaterThanOrEqual(4)
    expect(new Set(places).size).toBe(places.length)
  })

  it("goes shelf by shelf, featured first, then the smaller models, then by id", () => {
    const entry = (id: string, category: TemplateEntry["category"], files: number, featured?: number): TemplateEntry => ({
      id,
      title: { zh: id, en: id },
      summary: { zh: id, en: id },
      try: { zh: id, en: id },
      category,
      ...(featured !== undefined && { featured }),
      kind: files > 1 ? "assembly" : "part",
      files,
      preview: `${id}.png`,
      packages: { zh: `${id}.turnery`, en: `${id}.en.turnery` },
    })
    const sorted = sortTemplates([entry("train", "kits", 9, 1), entry("horse", "kits", 14), entry("bin", "storage", 1, 2), entry("jar", "storage", 3), entry("clip", "storage", 1), entry("hook", "storage", 1)])
    expect(sorted.map((x) => x.id)).toEqual(["bin", "clip", "hook", "jar", "train", "horse"])
    expect(featuredTemplates(sorted).map((x) => x.id)).toEqual(["train", "bin"])
    expect(templatesByCategory(sorted).map((g) => [g.category, g.items.map((x) => x.id)])).toEqual([
      ["storage", ["bin", "clip", "hook", "jar"]],
      ["kits", ["train", "horse"]],
    ])
  })
})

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
