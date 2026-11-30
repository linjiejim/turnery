import * as React from "react"
import { Search } from "lucide-react"
import { Kbd } from "@/components/ui/kbd"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import { loadPalette, openSearch, prefetchSearch, SEARCH_KEY, searchOpen, setSearchOpen, subscribeSearch } from "@/lib/search"

/**
 * ⌘K anywhere on the site (the workbench has keys of its own): search every lesson, card, teardown,
 * chapter, modeling command and term. The palette and what it searches download the first time it
 * opens (components/search-palette.tsx), so the home page's first download doesn't grow.
 */
const Palette = React.lazy(() => loadPalette().then((m) => ({ default: m.SearchPalette })))

/** The palette and its ⌘K / Ctrl+K: one per page. */
export function SiteSearch() {
  const isOpen = React.useSyncExternalStore(subscribeSearch, searchOpen, () => false)
  const [wanted, setWanted] = React.useState(false)
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        setSearchOpen(!searchOpen())
      }
    }
    window.addEventListener("keydown", onKey)
    return () => {
      window.removeEventListener("keydown", onKey)
      setSearchOpen(false)
    }
  }, [])
  // Once opened, it stays mounted: closing animates, and the next ⌘K is instant.
  if (isOpen && !wanted) setWanted(true)
  if (!wanted) return null
  return (
    <React.Suspense fallback={null}>
      <Palette open={isOpen} onOpenChange={setSearchOpen} />
    </React.Suspense>
  )
}

/** The search entry in a top bar: a quiet field-like button with its shortcut; an icon on phones. */
export function SearchButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={openSearch}
      onPointerEnter={prefetchSearch}
      onFocus={prefetchSearch}
      aria-label={t("搜索", "Search")}
      className={cn(
        "flex h-(--control-md) items-center gap-2 rounded-md border bg-background px-2.5 text-body text-muted-foreground transition-colors duration-(--duration-fast) hover:border-input hover:text-foreground",
        "max-md:w-(--control-md) max-md:justify-center max-md:border-transparent max-md:px-0",
        className,
      )}
    >
      <Search className="size-4 shrink-0" />
      <span className="min-w-24 text-left max-md:hidden">{t("搜索", "Search")}</span>
      <Kbd className="max-md:hidden">{SEARCH_KEY}</Kbd>
    </button>
  )
}
