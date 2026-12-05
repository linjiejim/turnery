// Builds the template library from templates/<id>/ at the top of the repository (docs/dev/templates.md)
// into a folder the website serves under /templates/ and the desktop app carries in dist/templates/:
//
//   index.json          one entry per template (desktop/core/templates.ts TemplateEntry)
//   <id>.turnery        the model as a package, as written (Chinese names and intents)
//   <id>.en.turnery     the same with its strings in English (template.json's `en`)
//   <id>.png            its preview
//
//   npx tsx scripts/templates.ts <out folder>
//
// Stops with the reason when a template's template.json is malformed, its model reads a file that isn't
// in its folder, or a Chinese string in its files has no English. Whether each model builds and passes
// its checks is src/tests/unit/templates.test.ts.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type { Files } from "../src/desktop/core/engine"
import { buildPackage, modelFiles, readPackage } from "../src/desktop/core/package"
import { isAssemblyFile, isPartFile } from "../src/desktop/core/project"
import { PARAMS_EXT } from "../src/desktop/core/sources"
import { TEMPLATE_INDEX, TemplateFile, translateFile, type TemplateEntry } from "../src/desktop/core/templates"

const here = path.dirname(fileURLToPath(import.meta.url))
export const TEMPLATES_DIR = path.resolve(here, "../../templates")

const read = (p: string) => readFile(p).then((b) => new Uint8Array(b), () => null)

/** The disk as the engine's Files, read-only; `en` swaps each model file for its English. */
function diskFiles(en?: Record<string, string>): Files {
  const isModel = (p: string) => isPartFile(p) || isAssemblyFile(p) || p.endsWith(PARAMS_EXT)
  const text = async (p: string) => {
    const bytes = await read(p)
    if (!bytes) return null
    const t = new TextDecoder().decode(bytes)
    return en && isModel(p) ? translateFile(t, en).text : t
  }
  return {
    read: text,
    readBytes: async (p) => (en && isModel(p) ? ((s) => (s === null ? null : new TextEncoder().encode(s)))(await text(p)) : read(p)),
    write: async () => {
      throw new Error("read-only")
    },
    watch: () => () => {},
  }
}

export async function buildTemplates(out: string) {
  const ids = (await readdir(TEMPLATES_DIR, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort()
  const index: TemplateEntry[] = []
  const problems: string[] = []
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  for (const id of ids) {
    const dir = path.join(TEMPLATES_DIR, id)
    const fail = (why: string) => problems.push(`templates/${id}: ${why}`)
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) {
      fail("the folder name is the id: lowercase letters, digits and dashes")
      continue
    }
    const raw = await read(path.join(dir, "template.json"))
    if (!raw) {
      fail("no template.json")
      continue
    }
    const parsed = TemplateFile.safeParse(JSON.parse(new TextDecoder().decode(raw)))
    if (!parsed.success) {
      fail(`template.json: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`)
      continue
    }
    const t = parsed.data
    const entry = path.join(dir, t.entry)
    let files: string[]
    try {
      files = await modelFiles(diskFiles(), entry)
    } catch (e) {
      fail((e as Error).message)
      continue
    }
    const outside = files.filter((f) => !f.startsWith(`${dir}/`))
    if (outside.length) fail(`its model reads files outside its folder: ${outside.join(", ")}`)
    const missing = new Set<string>()
    for (const f of files.filter((x) => x.endsWith(".json"))) for (const m of translateFile(await readFile(f, "utf8"), t.en).missing) missing.add(m)
    if (missing.size) fail(`no English in template.json's "en" for: ${[...missing].map((m) => JSON.stringify(m)).join(", ")}`)
    const preview = await read(path.join(dir, "preview.png"))
    if (!preview) fail("no preview.png (desktop/scripts/template-previews.mjs makes it)")
    if (outside.length || missing.size || !preview) continue
    const zh = await buildPackage(diskFiles(), entry, { title: t.title.zh, preview })
    const en = await buildPackage(diskFiles(t.en), entry, { title: t.title.en, preview })
    // Opened as everyone will open them: a template that builds but whose package is refused stops here.
    const refused = (await Promise.all([zh, en].map((p) => readPackage(p.bytes).then(() => null, (e: Error) => e.message)))).filter(Boolean)
    if (refused.length) {
      fail(`its package doesn't open: ${refused.join("; ")}`)
      continue
    }
    await writeFile(path.join(out, `${id}.turnery`), zh.bytes)
    await writeFile(path.join(out, `${id}.en.turnery`), en.bytes)
    await writeFile(path.join(out, `${id}.png`), preview)
    index.push({
      id,
      title: t.title,
      summary: t.summary,
      try: t.try,
      kind: isAssemblyFile(t.entry) ? "assembly" : "part",
      files: zh.manifest.files.length,
      preview: `${id}.png`,
      packages: { zh: `${id}.turnery`, en: `${id}.en.turnery` },
    })
  }
  if (problems.length) throw new Error(`The template library has problems:\n${problems.join("\n")}`)
  // The order people see: the first-launch example first, then by title.
  index.sort((a, b) => Number(b.id === "sensor-enclosure") - Number(a.id === "sensor-enclosure") || a.id.localeCompare(b.id))
  await writeFile(path.join(out, TEMPLATE_INDEX), `${JSON.stringify(index, null, 2)}\n`)
  return index
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2]
  if (!out) {
    console.error("usage: npx tsx scripts/templates.ts <out folder>")
    process.exit(2)
  }
  buildTemplates(path.resolve(out)).then(
    (index) => console.log(`templates: ${index.map((t) => t.id).join(", ")} → ${out}`),
    (e) => {
      console.error((e as Error).message)
      process.exit(1)
    },
  )
}
