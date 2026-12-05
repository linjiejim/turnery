// The template library: ready-made models in templates/<id>/ at the top of the repository. The build
// (app/scripts/templates.ts) checks each one and writes an index plus one .turnery package per language;
// the website serves them under /templates/, the desktop app carries them in dist/templates/. A host
// hands the engine a TemplateSource reading that output, for the `template` command.
import { z } from "zod"

const Both = z.object({ zh: z.string().min(1), en: z.string().min(1) })

export const TemplateEntry = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  title: Both,
  summary: Both,
  try: Both,
  kind: z.enum(["part", "assembly"]),
  /** How many files the model is (parts, assemblies, parameter files, STEP). */
  files: z.number().int().min(1),
  /** The preview picture, beside the index. */
  preview: z.string(),
  /** The package per language, beside the index. */
  packages: z.object({ zh: z.string(), en: z.string() }),
})
export type TemplateEntry = z.infer<typeof TemplateEntry>
export const TemplateIndex = z.array(TemplateEntry)

export const TEMPLATE_INDEX = "index.json"

/** Where the built templates are read from. */
export interface TemplateSource {
  list(): Promise<TemplateEntry[]>
  /** A file beside the index (a package or a preview), or null. */
  read(file: string): Promise<Uint8Array | null>
}

/** A TemplateSource over any way of reading the built folder (a URL on the site, a folder on disk). */
export function templateSource(read: (file: string) => Promise<Uint8Array | null>): TemplateSource {
  let index: Promise<TemplateEntry[]> | null = null
  return {
    list: () =>
      (index ??= read(TEMPLATE_INDEX).then((bytes) => {
        if (!bytes) return []
        const parsed = TemplateIndex.safeParse(JSON.parse(new TextDecoder().decode(bytes)))
        return parsed.success ? parsed.data : []
      })).catch(() => {
        index = null
        return []
      }),
    read,
  }
}

/** templates/<id>/template.json, as written by hand. */
export const TemplateFile = z.object({
  title: Both,
  summary: Both,
  try: Both,
  /** The part or assembly to open, relative to the template's folder. */
  entry: z.string().min(1),
  /** Every Chinese string in the model's files (names, intents, notes, checks, part names) → its English. */
  en: z.record(z.string(), z.string().min(1)),
})
export type TemplateFile = z.infer<typeof TemplateFile>

const hasChinese = (s: string) => /[㐀-鿿]/.test(s)

/**
 * A model file in English: every string (value or key) that is a key of `en` becomes its value, so a part
 * name stays the same wherever it is used. `missing`: Chinese strings `en` has no English for.
 */
export function translateFile(text: string, en: Record<string, string>): { text: string; missing: string[] } {
  const missing = new Set<string>()
  const word = (s: string) => {
    if (!hasChinese(s)) return s
    if (en[s] !== undefined) return en[s]
    missing.add(s)
    return s
  }
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") return word(v)
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [word(k), walk(x)]))
    return v
  }
  const out = walk(JSON.parse(text))
  return { text: `${JSON.stringify(out, null, 2)}\n`, missing: [...missing] }
}
