import * as React from "react"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { TemplateCard } from "@/desktop/core/protocol"
import { CATEGORY_TITLES, featuredTemplates, templatesByCategory, templateShelf, type TemplateShelf } from "@/desktop/core/templates"
import { locale, t } from "@/lib/i18n"
import { cn } from "@/lib/utils"

type GridProps = Omit<React.ComponentProps<typeof TemplateGrid>, "items">

/**
 * The whole library: a tab per shelf with how many are on it. 「全部」 shows the featured ones first,
 * then every shelf under its name; a shelf's tab shows only its own. Give `shelf` and `onShelfChange`
 * to keep the tab somewhere (the site's page keeps it in the address); left out, the tabs keep it.
 */
export function TemplateLibrary({
  items,
  shelf,
  onShelfChange,
  ...grid
}: GridProps & { items: TemplateCard[]; shelf?: TemplateShelf; onShelfChange?: (shelf: TemplateShelf) => void }) {
  const [own, setOwn] = React.useState<TemplateShelf>("all")
  const library = React.useRef<HTMLDivElement>(null)
  const groups = templatesByCategory(items)
  const featured = featuredTemplates(items)
  const current = shelf ?? own
  const value = current === "all" || groups.some((g) => g.category === current) ? current : "all"
  const label = (text: string, n: number) => (
    <>
      {text}
      <span className="font-normal tabular-nums text-faint-foreground">{n}</span>
    </>
  )
  return (
    <Tabs
      ref={library}
      value={value}
      onValueChange={(v) => {
        const next = templateShelf(v)
        // In a dialog the category bar stays visible while the cards scroll beneath it.
        if (grid.onOpen) library.current?.scrollIntoView({ block: "start" })
        setOwn(next)
        onShelfChange?.(next)
      }}
    >
      <TabsList aria-label={t("模板分类", "Template categories")} className={grid.onOpen && "sticky top-0 z-(--z-sticky) bg-popover"}>
        <TabsTrigger value="all">{label(t("全部", "All"), items.length)}</TabsTrigger>
        {groups.map((g) => (
          <TabsTrigger key={g.category} value={g.category}>
            {label(CATEGORY_TITLES[g.category][locale], g.items.length)}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="all" className="flex flex-col gap-8 pt-4">
        {featured.length > 0 && (
          <Shelf title={t("精选", "Featured")}>
            <TemplateGrid items={featured} {...grid} />
          </Shelf>
        )}
        {groups.map((g) => (
          <Shelf key={g.category} title={CATEGORY_TITLES[g.category][locale]}>
            <TemplateGrid items={g.items} {...grid} />
          </Shelf>
        ))}
      </TabsContent>
      {groups.map((g) => (
        <TabsContent key={g.category} value={g.category} className="pt-4">
          <TemplateGrid items={g.items} {...grid} />
        </TabsContent>
      ))}
    </Tabs>
  )
}

function Shelf({ title, children }: { title: string; children: React.ReactNode }) {
  const id = React.useId()
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-2 text-small font-medium text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** What a template is, in a few words: a part or an assembly of n files. */
function templateKind(x: TemplateCard) {
  return x.kind === "assembly" ? t(`装配 · ${x.files} 个文件`, `Assembly · ${x.files} files`) : t("零件", "Part")
}

/**
 * The template library as cards: the picture, the name, what it is. `onOpen` makes the whole card the
 * button (the desktop window, the workbench's dialog); `actions` puts buttons under it instead (the
 * site's page). `pending`: the card being opened.
 */
export function TemplateGrid({
  items,
  onOpen,
  actions,
  pending,
  showTry = false,
}: {
  items: TemplateCard[]
  onOpen?: (item: TemplateCard) => void
  actions?: (item: TemplateCard) => React.ReactNode
  pending?: string | null
  showTry?: boolean
}) {
  return (
    <ul className={cn("grid gap-3", onOpen ? "grid-cols-[repeat(auto-fill,minmax(min(100%,16rem),1fr))]" : "grid-cols-3 max-lg:grid-cols-2 max-sm:grid-cols-1")}>
      {items.map((x) => {
        const body = (
          <>
            <div className="aspect-[4/3] bg-scene">
              <img src={x.image} alt="" loading="lazy" className="size-full object-contain" />
            </div>
            <div className="flex flex-1 flex-col gap-1 border-t p-3 text-left">
              <div className="flex items-baseline gap-2">
                <span className="text-heading font-semibold wrap-anywhere">{x.title[locale]}</span>
                <span className="ml-auto shrink-0 text-caption text-faint-foreground">{pending === x.id ? t("正在打开…", "Opening…") : templateKind(x)}</span>
              </div>
              <p className="text-small text-muted-foreground">{x.summary[locale]}</p>
              {showTry && (
                <p className="mt-1 text-caption text-faint-foreground">
                  {t("试试：", "Try: ")}
                  {x.try[locale]}
                </p>
              )}
              {actions && <div className="mt-auto flex flex-wrap gap-2 pt-2">{actions(x)}</div>}
            </div>
          </>
        )
        return (
          <li key={x.id} className="flex">
            {onOpen ? (
              <button
                type="button"
                disabled={Boolean(pending)}
                onClick={() => onOpen(x)}
                className="flex w-full scroll-mt-12 flex-col overflow-hidden rounded-lg border outline-none transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
              >
                {body}
              </button>
            ) : (
              <div className="flex w-full flex-col overflow-hidden rounded-lg border">{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
