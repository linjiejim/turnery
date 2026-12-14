// The size of what is selected, asked of the kernel once per file, version and selection. A model that
// rebuilds drops what was asked; an answer that comes back for an older selection is thrown away.
import * as React from "react"
import type { DisplayData } from "@/studio/kernel/build"
import type { SizesResult } from "@/studio/kernel/sizes"
import { turnery } from "./bridge"

/** What the status bar shows for a selection (null: nothing selected, or not measured yet). */
export type SelectionSize = SizesResult & {
  /** Which parts were asked about (none: the whole file's body). */
  asked: string[]
}

/**
 * `names`: the selected parts; `step`: a step or face of a part that isn't split is selected (the whole
 * body's size then). `display` changes with every rebuild, which is when the answers expire.
 */
export function useSelectionSize(path: string | undefined, display: DisplayData | null, names: string[], step: boolean, enabled: boolean): SelectionSize | null {
  const want = enabled && !!display && !display.provisional && Boolean(path) && (names.length > 0 || step)
  const key = names.join("\n")
  const cache = React.useRef<{ display: DisplayData | null; path?: string; answers: Map<string, SizesResult | null> }>({ display: null, answers: new Map() })
  const [got, setGot] = React.useState<{ path?: string; display: DisplayData | null; key: string; result: SizesResult | null } | null>(null)
  React.useEffect(() => {
    if (!want || !path) return
    const c = cache.current
    if (c.display !== display || c.path !== path) {
      // A fresh map for each file and version: an answer still on its way keeps the map it was asked
      // for, so it can't land in the next model's.
      c.display = display
      c.path = path
      c.answers = new Map()
    }
    const answers = c.answers
    const hit = answers.get(key)
    if (hit !== undefined) {
      setGot({ path, display, key, result: hit })
      return
    }
    const life = { alive: true }
    turnery
      .kernel(path, { op: "sizes", parts: names.length ? key.split("\n") : [] })
      .then((r) => {
        const result = (r as SizesResult | null) ?? null
        answers.set(key, result)
        if (life.alive) setGot({ path, display, key, result })
      })
      .catch(() => life.alive && setGot({ path, display, key, result: null }))
    return () => {
      life.alive = false
    }
    // `names` is the same list as `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, path, display, key])
  if (!want || !got || got.path !== path || got.display !== display || got.key !== key || !got.result) return null
  return { ...got.result, asked: names }
}
