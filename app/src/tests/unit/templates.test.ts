// The template library (templates/ at the top of the repository, docs/dev/templates.md): every template is well
// formed, has a preview and English for every Chinese string, and the library keeps its order. Building each one
// on the kernel and running its checks is in templates-build-*.test.ts, dealt out by template-builds.ts so the
// builds run side by side.
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { modelFiles } from "@/desktop/core/package"
import { featuredTemplates, sortTemplates, TemplateFile, templatesByCategory, translateFile, type TemplateEntry } from "@/desktop/core/templates"
import { ids, overlay, ROOT, share, SHARES, wanted } from "./template-builds"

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
})

describe("dealing the builds out (template-builds.ts)", () => {
  const dealt = (list: readonly string[]) => Array.from({ length: SHARES }, (_, i) => share(list, i + 1, SHARES))

  it("puts every template in exactly one file, the same way whatever order they come in", () => {
    const files = dealt(ids)
    expect(files.flat().sort()).toEqual(ids)
    expect(dealt([...ids].reverse())).toEqual(files)
  })

  it("has a file for each share, building that share", () => {
    const files = readdirSync(import.meta.dirname).filter((f) => /^templates-build-\d+\.test\.ts$/.test(f))
    expect(files.sort()).toEqual(Array.from({ length: SHARES }, (_, i) => `templates-build-${i + 1}.test.ts`).sort())
    for (const f of files) expect(readFileSync(path.join(import.meta.dirname, f), "utf8"), f).toContain(`buildShare(${f.match(/\d+/)![0]})`)
  })

  it("spreads a few templates over different files", () => {
    expect(dealt(["knob", "spin-top"]).filter((f) => f.length)).toHaveLength(2)
    expect(dealt([]).flat()).toEqual([])
  })

  it("builds what TURNERY_TEMPLATES asks for: all, none, or a list of ids", () => {
    expect(wanted("")).toEqual(ids)
    expect(wanted("all")).toEqual(ids)
    expect(wanted("none")).toEqual([])
    expect(wanted(" spin-top,knob ")).toEqual(["knob", "spin-top"])
    expect(() => wanted("knob,no-such-template")).toThrow(/no-such-template/)
  })
})
