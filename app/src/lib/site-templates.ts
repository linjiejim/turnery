// The site's template library: what app/scripts/templates.ts builds into public/templates/ (an index,
// one .turnery package per language, a picture each). The templates page and the workbench read it.
import type { TemplateCard } from "@/desktop/core/protocol"
import { TemplateIndex, type TemplateEntry } from "@/desktop/core/templates"
import { t } from "@/lib/i18n"

/** Where the site serves the library. */
export const TEMPLATES_BASE = `${import.meta.env.BASE_URL}templates`

let list: Promise<TemplateEntry[]> | null = null

/** The library's index, read once (again after a failure). */
export function siteTemplates() {
  return (list ??= fetch(`${TEMPLATES_BASE}/index.json`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((raw) => TemplateIndex.parse(raw))
    .catch((e: unknown) => {
      list = null
      throw new Error(t(`模板列表读不到：${(e as Error).message}`, `Couldn’t load the templates: ${(e as Error).message}`))
    }))
}

/** The index with each template's picture. */
export const siteTemplateCards = async (): Promise<TemplateCard[]> => (await siteTemplates()).map((x) => ({ ...x, image: `${TEMPLATES_BASE}/${x.preview}` }))
