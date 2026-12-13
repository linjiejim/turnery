import * as React from "react"

/**
 * The window's two side panels: how wide each is and whether it is open, and how the left one is
 * shared between the files and the open file's structure. Remembered per machine.
 */
export type Panels = {
  left: { open: boolean; w: number }
  /** Closed, the right panel is a rail of its tabs' icons. */
  right: { open: boolean; w: number }
  /** Height of the left panel's 「结构」 section. */
  structureH: number
  /** Sections of the left panel folded to their title. */
  filesFolded: boolean
  structureFolded: boolean
}

export const LEFT = { min: 180, max: 400, initial: 224 }
export const RIGHT = { min: 300, max: 560, initial: 380 }
export const STRUCTURE = { min: 96, initial: 300 }
/** The closed right panel: a column of icons. */
export const RAIL = 40
/** The model keeps at least this much width between the panels. */
export const VIEW_MIN = 360

const STORE = "turnery:panels"

export function defaultPanels(vw: number): Panels {
  return {
    left: { open: vw >= 1024, w: LEFT.initial },
    right: { open: true, w: vw >= 1280 ? RIGHT.initial : 340 },
    structureH: STRUCTURE.initial,
    filesFolded: false,
    structureFolded: false,
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** Widths as laid out in a window `vw` wide: the right panel gives way first so the model keeps its room. */
export function panelWidths(p: Panels, vw: number) {
  const left = p.left.open ? clamp(p.left.w, LEFT.min, LEFT.max) : 0
  const room = vw - left - VIEW_MIN
  const right = p.right.open ? clamp(Math.min(p.right.w, room), Math.min(RIGHT.min, Math.max(room, 0)), RIGHT.max) : RAIL
  return { left, right }
}

export function readPanels(vw: number): Panels {
  const base = defaultPanels(vw)
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "null") as Partial<Panels> | null
    if (!saved || typeof saved !== "object") return base
    const num = (v: unknown, d: number) => (typeof v === "number" && Number.isFinite(v) ? v : d)
    return {
      left: { open: typeof saved.left?.open === "boolean" ? saved.left.open : base.left.open, w: clamp(num(saved.left?.w, base.left.w), LEFT.min, LEFT.max) },
      right: { open: typeof saved.right?.open === "boolean" ? saved.right.open : base.right.open, w: clamp(num(saved.right?.w, base.right.w), RIGHT.min, RIGHT.max) },
      structureH: Math.max(STRUCTURE.min, num(saved.structureH, base.structureH)),
      filesFolded: saved.filesFolded === true,
      structureFolded: saved.structureFolded === true,
    }
  } catch {
    return base
  }
}

export function usePanels() {
  const [panels, setPanels] = React.useState(() => readPanels(window.innerWidth))
  const [vw, setVw] = React.useState(() => window.innerWidth)
  // Whether the last change is to be remembered: a resize handle's moves aren't, its commit is.
  const keep = React.useRef(true)
  React.useEffect(() => {
    if (!keep.current) return
    try {
      localStorage.setItem(STORE, JSON.stringify(panels))
    } catch {
      /* private mode: this window only */
    }
  }, [panels])
  React.useEffect(() => {
    const fit = () => setVw(window.innerWidth)
    window.addEventListener("resize", fit)
    return () => window.removeEventListener("resize", fit)
  }, [])
  /** `save: false` while a handle is being dragged; it saves once the drag is done. */
  const update = React.useCallback((change: (p: Panels) => Panels, save = true) => {
    keep.current = save
    setPanels(change)
  }, [])
  const toggleLeft = React.useCallback(() => update((p) => ({ ...p, left: { ...p.left, open: !p.left.open } })), [update])
  const toggleRight = React.useCallback((open?: boolean) => update((p) => ({ ...p, right: { ...p.right, open: open ?? !p.right.open } })), [update])
  return { panels, widths: panelWidths(panels, vw), update, toggleLeft, toggleRight }
}

export type PanelsState = ReturnType<typeof usePanels>

const FOLDERS = "turnery:folders"
/** Projects whose folded folders are remembered; the least recently changed are forgotten past this. */
const FOLDER_PROJECTS = 40
const NO_FOLDERS: Readonly<Record<string, boolean>> = {}

function readFolders(): Record<string, Record<string, boolean>> {
  try {
    const saved = JSON.parse(localStorage.getItem(FOLDERS) ?? "null") as unknown
    return saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as Record<string, Record<string, boolean>>) : {}
  } catch {
    return {}
  }
}

/**
 * Which folders of the file tree the person opened (true) or folded (false), by project folder, on this
 * machine only: it isn't written into the project. A folder not in the list takes its default
 * (`defaultOpen` in ui/file-tree.ts).
 */
export function useFolderState(root: string | null) {
  const [all, setAll] = React.useState(readFolders)
  const state = (root && all[root]) || NO_FOLDERS
  const set = React.useCallback(
    (paths: string[], open: boolean) => {
      if (!root) return
      setAll((prev) => {
        const mine = { ...prev[root] }
        for (const p of paths) mine[p] = open
        // The project just used goes last, so what is forgotten is what hasn't been touched for longest.
        const { [root]: _gone, ...rest } = prev
        const next = { ...rest, [root]: mine }
        const keys = Object.keys(next)
        for (const k of keys.slice(0, Math.max(0, keys.length - FOLDER_PROJECTS))) delete next[k]
        try {
          localStorage.setItem(FOLDERS, JSON.stringify(next))
        } catch {
          /* private mode: this window only */
        }
        return next
      })
    },
    [root],
  )
  return [state, set] as const
}
