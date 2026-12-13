import type { ReactNode } from "react"
import { ChevronDown, ChevronRight } from "lucide-react"
import { Hint } from "@/components/hint"
import { t } from "@/lib/i18n"

/** A section of the left panel: its title folds it; `action` sits on the right. */
export function SectionTitle({ title, count, folded, onFold, hint, action }: { title: string; count?: string; folded: boolean; onFold: () => void; hint?: string[]; action?: ReactNode }) {
  return (
    <div className="flex h-8 shrink-0 items-center gap-1 pr-1.5 pl-1.5">
      <button type="button" aria-expanded={!folded} className="flex min-w-0 items-center gap-1 rounded-sm px-1 py-0.5 text-caption text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring" onClick={onFold}>
        {folded ? <ChevronRight className="size-3.5 shrink-0" /> : <ChevronDown className="size-3.5 shrink-0" />}
        <span className="truncate">{title}</span>
        {count && <span className="ml-1 text-faint-foreground tabular">{count}</span>}
      </button>
      {hint && <Hint label={t(`${title}怎么用`, `About ${title.toLowerCase()}`)} tips={hint} />}
      <span className="ml-auto flex items-center">{action}</span>
    </div>
  )
}
