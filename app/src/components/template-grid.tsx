import * as React from "react"
import type { TemplateCard } from "@/desktop/core/protocol"
import { locale, t } from "@/lib/i18n"
import { cn } from "@/lib/utils"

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
  columns = 3,
  showTry = false,
}: {
  items: TemplateCard[]
  onOpen?: (item: TemplateCard) => void
  actions?: (item: TemplateCard) => React.ReactNode
  pending?: string | null
  columns?: 2 | 3
  showTry?: boolean
}) {
  return (
    <ul className={cn("grid gap-3 max-sm:grid-cols-1", columns === 3 ? "grid-cols-3 max-lg:grid-cols-2" : "grid-cols-2")}>
      {items.map((x) => {
        const body = (
          <>
            <div className="aspect-[4/3] bg-scene">
              <img src={x.image} alt="" loading="lazy" className="size-full object-contain" />
            </div>
            <div className="flex flex-1 flex-col gap-1 border-t p-3 text-left">
              <div className="flex items-baseline gap-2">
                <span className="text-heading font-semibold">{x.title[locale]}</span>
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
                className="flex w-full flex-col overflow-hidden rounded-lg border outline-none transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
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
