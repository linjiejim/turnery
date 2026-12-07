// The template library: ready-made models in templates/<id>/ at the top of the repository. The build
// (app/scripts/templates.ts) checks each one and writes an index plus one .turnery package per language;
// the website serves them under /templates/, the desktop app carries them in dist/templates/. A host
// hands the engine a TemplateSource reading that output, for the `template` command.
import { z } from "zod"

const Both = z.object({ zh: z.string().min(1), en: z.string().min(1) })

/** The library's shelves, in the order they are shown. */
export const TEMPLATE_CATEGORIES = ["storage", "home", "workshop", "plants", "mechanisms", "kits"] as const
export const TemplateCategory = z.enum(TEMPLATE_CATEGORIES)
export type TemplateCategory = z.infer<typeof TemplateCategory>

/**
 * Each shelf's name in both languages, as data rather than t() or ta(): the pages show it in theirs, the
 * `template` command in the agent's, and this module also loads in the app's main process.
 */
export const CATEGORY_TITLES: Record<TemplateCategory, { zh: string; en: string }> = {
  storage: { zh: "收纳整理", en: "Storage" },
  home: { zh: "桌面家居", en: "Home" },
  workshop: { zh: "工坊零件", en: "Workshop" },
  plants: { zh: "种植", en: "Plants" },
  mechanisms: { zh: "机关玩具", en: "Mechanisms" },
  kits: { zh: "拼装模型", en: "Model kits" },
}

/** What the library's tabs can show: everything, or one shelf. */
export type TemplateShelf = "all" | TemplateCategory

/** A shelf from an address; anything else is "all". */
export const templateShelf = (v: string | null | undefined): TemplateShelf => (TemplateCategory.safeParse(v).success ? (v as TemplateCategory) : "all")

export const TemplateEntry = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
  title: Both,
  summary: Both,
  try: Both,
  category: TemplateCategory,
  /** Its place among the featured templates, 1 first; most have none. */
  featured: z.number().int().min(1).optional(),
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

const NOT_FEATURED = Number.MAX_SAFE_INTEGER

/**
 * The index's order: shelf by shelf; on each, the featured ones first, then the simpler models (fewer
 * files) before the bigger kits, then by id so the order never depends on the folder listing.
 */
export function sortTemplates<T extends TemplateEntry>(list: T[]): T[] {
  const shelf = (x: T) => TEMPLATE_CATEGORIES.indexOf(x.category)
  return [...list].sort((a, b) => shelf(a) - shelf(b) || (a.featured ?? NOT_FEATURED) - (b.featured ?? NOT_FEATURED) || a.files - b.files || a.id.localeCompare(b.id))
}

/** The featured templates in their order: the welcome page's row and the top of the library. */
export function featuredTemplates<T extends TemplateEntry>(list: T[]): T[] {
  return list.filter((x) => x.featured !== undefined).sort((a, b) => a.featured! - b.featured!)
}

/** The library shelf by shelf, each in the list's order; empty shelves left out. */
export function templatesByCategory<T extends TemplateEntry>(list: T[]): { category: TemplateCategory; items: T[] }[] {
  return TEMPLATE_CATEGORIES.map((category) => ({ category, items: list.filter((x) => x.category === category) })).filter((g) => g.items.length > 0)
}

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
  /** The shelf it goes on (TEMPLATE_CATEGORIES). */
  category: TemplateCategory,
  /** Featured: its place in the welcome page's row and at the top of the library, 1 first. Leave it out for most. */
  featured: z.number().int().min(1).optional(),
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
