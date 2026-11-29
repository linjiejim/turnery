/**
 * The site search's open state, shared by its ⌘K, the search buttons and the palette
 * (components/site-search.tsx). One palette per page, so one flag.
 */
let open = false
const listeners = new Set<() => void>()

export const searchOpen = () => open
export function setSearchOpen(v: boolean) {
  open = v
  listeners.forEach((l) => l())
}
export function subscribeSearch(cb: () => void) {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

/** Open the search palette (from a button). */
export const openSearch = () => setSearchOpen(true)

/** The palette's code: downloaded the first time it opens, or when a search button is pointed at. */
export const loadPalette = () => import("@/components/search-palette")
export const prefetchSearch = () => void loadPalette().catch(() => {})

const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)
/** The shortcut as printed beside a search button. */
export const SEARCH_KEY = mac ? "⌘K" : "Ctrl K"
