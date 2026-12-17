import * as React from "react"
import * as THREE from "three"
import { CSS2DObject } from "three/addons/renderers/CSS2DRenderer.js"
import { LineSegments2 } from "three/addons/lines/LineSegments2.js"
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js"
import { Button } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { Textarea } from "@/components/ui/input"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { Spinner } from "@/components/ui/spinner"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { Viewport } from "@/components/viewport"
import { disposeObject, type Projection, type Viewer } from "@/three/viewer"
import type { ViewStyle } from "@/three/materials"
import { gridFor } from "@/three/framing"
import { MoveGizmo } from "@/three/move-gizmo"
import { ease } from "@/three/tween"
import { circled, type PickInfo } from "../annotations"
import type { DisplayData } from "../kernel/build"
import type { MeasureResult, MeasureTarget, ShapeTarget } from "../kernel/measure"
import { nearestSnap, partOf, sameSnap, sameTarget, snapPoints, snapTarget, type Snap } from "../measure-snap"
import type { Pin } from "../look"
import { applyStyle, applyView, edgeHighlight, regionStrokes, facesBox, groupAt, faceTarget, hasLooks, hasMoves, partOffset, partsBox, partVisible, modelObject, promotePreview, NO_PARTS_VIEW, repaint, withoutMoves, type Hover, type Paint, type PartsView } from "../scene"
import type { Annotations, FocusRegion } from "../use-annotations"
import type { Studio } from "../studio"
import type { Reselect } from "../use-reselect"
import { wholeNames } from "../part-selection"
import { newSection, sectionPlane, type Section } from "../section"
import type { SketchHost } from "../region"
import type { PinNotes } from "../pin-notes"
import { PinNoteCard } from "./pin-card"
import { SketchLayer } from "./sketch-layer"
import { gatherRegion } from "../region-pick"
import { DimensionLayer, dimParam, type DimWant } from "../dimension-layer"
import { TIER } from "../dimension-fit"
import { boxDims, designDims, sameSize, type Dim } from "../kernel/dims"
import { DimEditor } from "./dim-editor"
import { MeasurePanel, ViewTools, type ExportViewOptions } from "./viewport-tools"
import { renderPicture } from "../figure"
import { lineFigure } from "../figure-lines"
import { DRAG_ARROWS, VIEW_KEYS, type KeyRow, type ViewTool } from "../view-keys"
import { colourKey, drawsColours, lookPrefs, nextLook, viewLook, type ViewLook } from "../view-look"
import { useWords } from "./host-words"

type V3 = [number, number, number]
/** A press that moves less than this is a click, not a camera drag. */
const CLICK_PX = 5

const LOOKS_STORE = "ft-studio-looks"
/** Colours or a white model: the person's own way of looking, kept across parts and launches (never in a file). */
function useLooksSwitch(): [boolean, (on: boolean) => void] {
  const [on, setOn] = React.useState(() => {
    try {
      return localStorage.getItem(LOOKS_STORE) !== "off"
    } catch {
      return true
    }
  })
  const set = React.useCallback((v: boolean) => {
    setOn(v)
    try {
      localStorage.setItem(LOOKS_STORE, v ? "on" : "off")
    } catch {
      /* private mode: this window only */
    }
  }, [])
  return [on, set]
}

const VIEW_STORE = "ft-studio-view"
/** How the model is drawn and projected: like the colours, the person's own way of looking, kept across parts and launches. */
type ViewPrefs = { style: ViewStyle; projection: Projection }
const VIEW_DEFAULT: ViewPrefs = { style: "shaded", projection: "perspective" }
const STYLES: ViewStyle[] = ["shaded", "lines", "xray"]
function useViewPrefs(): [ViewPrefs, (p: Partial<ViewPrefs>) => void] {
  const [prefs, setPrefs] = React.useState<ViewPrefs>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(VIEW_STORE) ?? "{}") as Partial<ViewPrefs>
      return {
        style: STYLES.includes(saved.style as ViewStyle) ? (saved.style as ViewStyle) : VIEW_DEFAULT.style,
        projection: saved.projection === "orthographic" ? "orthographic" : "perspective",
      }
    } catch {
      return VIEW_DEFAULT
    }
  })
  const update = React.useCallback((p: Partial<ViewPrefs>) => {
    setPrefs((was) => {
      const next = { ...was, ...p }
      try {
        localStorage.setItem(VIEW_STORE, JSON.stringify(next))
      } catch {
        /* private mode: this window only */
      }
      return next
    })
  }, [])
  return [prefs, update]
}

/** A picture of the view to keep: a PNG data URL, or SVG text. */
export type SavedFigure = { format: "png"; data: string } | { format: "svg"; data: string }

/** The browser's way of keeping a picture: a download. */
async function downloadFigure(f: SavedFigure) {
  const a = document.createElement("a")
  const url = f.format === "png" ? f.data : URL.createObjectURL(new Blob([f.data], { type: "image/svg+xml" }))
  a.href = url
  a.download = f.format === "png" ? t("视图.png", "view.png") : t("线稿.svg", "line-drawing.svg")
  a.click()
  if (f.format === "svg") setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** How long pulling the parts apart (or putting them back) takes when the explode panel opens or closes. */
const EXPLODE_MS = 450
/** How far the parts come apart when the explode panel opens. */
const EXPLODE_OPEN = 0.5

/** Wording and numbering for hosts other than the web studio (the desktop app's notes). */
/** Where the camera was left in a file. */
export type ViewCamera = { position: THREE.Vector3; target: THREE.Vector3; size: number }

export type ViewportCopy = {
  /** The note card's button. */
  add?: string
  /** Number on the next pin (default: after the pending ones). */
  next?: number
  /** Told when a click lands while `busy`. */
  busy?: string
}

/**
 * The studio's 3D view: the model, coloured by step status or by what's
 * highlighted; click a face or an edge to annotate it.
 */
export function StudioViewport({
  studio,
  hover,
  annotations,
  busy,
  reselect,
  parts = NO_PARTS_VIEW,
  onParts,
  readOnly = false,
  annotation = true,
  onAnnotation,
  onPointFeature,
  onSelectFeature,
  onPresented,
  selectedParts = [],
  onLocateStep,
  copy,
  selectionActions,
  onNoteSelection,
  onOpenPart,
  sketch,
  keys = [],
  active = true,
  viewKey,
  cameras: cameraMemory,
  pinNotes,
  onSaveFigure = downloadFigure,
}: {
  studio: Studio
  hover: Hover | null
  annotations: Annotations
  busy: boolean
  /** 「在模型上重选」 and a form's pick box. */
  reselect?: Reselect
  /** A split body: explode amount and hidden parts. */
  parts?: PartsView
  onParts?: (v: PartsView) => void
  /** Off on the site: measure and section, but no annotating (there is nobody to send notes to). */
  annotation?: boolean
  onAnnotation?: (on: boolean) => void
  /** `piece`: just the piece under the pointer (⌥), not the whole part it belongs to. */
  onPointFeature?: (id: string | null, part?: number, piece?: boolean) => void
  onSelectFeature?: (id: string | null, part?: number, additive?: boolean, piece?: boolean) => void
  onPresented?: (display: DisplayData) => void
  selectedParts?: number[]
  onLocateStep?: () => void
  readOnly?: boolean
  copy?: ViewportCopy
  /** More buttons on the selected parts' toolbar, after their name (the desktop's 打开零件, 备注). */
  selectionActions?: React.ReactNode
  /** C with parts selected: a note about them, not a click on a face. */
  onNoteSelection?: () => void
  /** A part double-clicked (or ↵ with one selected): open its own file. */
  onOpenPart?: (part: number, inPlace?: boolean) => void
  /** Framing (R) and drawing (P) a note: how the host keeps it. Without it, neither tool is offered. */
  sketch?: SketchHost
  /** The host's keys, listed after the view's own in the 「快捷键」 card. */
  keys?: KeyRow[]
  /** Off while something covers the view (the drawing sheet): its keys do nothing. */
  active?: boolean
  /** Which file is shown: going back to one puts the camera where it was left. */
  viewKey?: string
  /** Where the camera was left in each file (`viewKey`), kept by the host: the view may be closed in between (a file loading). */
  cameras?: Map<string, ViewCamera>
  /** Notes already on the model: a click on a pin opens its card (none on the site). */
  pinNotes?: PinNotes
  /** Keep an exported picture or line drawing (the desktop asks where); without it, the browser downloads it. */
  onSaveFigure?: (figure: SavedFigure) => Promise<void>
}) {
  const [viewer, setViewer] = React.useState<Viewer | null>(null)
  const current = React.useRef<THREE.Group | null>(null)
  const fittedSize = React.useRef(0)
  /** Where the camera was in each file shown before (`viewKey`), and which one is shown now (none yet: the first one may be gone back to). */
  const [ownCameras] = React.useState(() => new Map<string, ViewCamera>())
  const cameras = cameraMemory ?? ownCameras
  const shownKey = React.useRef<string | undefined>(undefined)
  // While re-picking a feature's faces or edges, the view shows the body that feature starts from.
  const rs = reselect?.state ?? null
  const display = rs?.display ?? studio.display
  const { kernel } = studio
  const { focus, draft } = annotations
  const nextPin = copy?.next ?? annotations.pending.length + 1

  // Measure mode: up to two picked faces / edges and what the kernel says about them.
  const [measuring, setMeasuring] = React.useState(false)
  /** Framing or drawing a note: one go, then back to the tool before. */
  const [sketching, setSketching] = React.useState<"box" | "pen" | null>(null)
  const [exploding, setExploding] = React.useState(false)
  const [keysOpen, setKeysOpen] = React.useState(false)
  const [picked, setPicked] = React.useState<MeasureTarget[]>([])
  const [measured, setMeasured] = React.useState<{ key: string; result: MeasureResult | null } | null>(null)
  /** What the pointer is over, measured against the one item picked: shown faint until it is clicked. `of`: the item it was measured from. */
  const [previewed, setPreviewed] = React.useState<{ of: string; result: MeasureResult | null } | null>(null)
  const previewReset = React.useRef<() => void>(() => {})
  /** The point the pointer snaps to while measuring: a vertex, an edge's midpoint or a circle's centre. */
  const [snapped, setSnapped] = React.useState<Snap | null>(null)
  const [section, setSection] = React.useState<Section | null>(null)
  const [looks, setLooks] = useLooksSwitch()
  const [prefs, setPrefs] = useViewPrefs()
  const style = prefs.style
  // The card's one choice (白模 / 彩色 / 线描 / 半透明), kept as the two switches it always was.
  const look = viewLook(style, looks)
  // Only shaded follows the switch; see-through and a line drawing always use the parts' own looks.
  const coloured = drawsColours(style, looks)
  const chooseLook = React.useCallback(
    (next: ViewLook) => {
      const p = lookPrefs(next)
      if (p.colours !== undefined) setLooks(p.colours)
      setPrefs({ style: p.style })
    },
    [setLooks, setPrefs],
  )
  // A new model invalidates the picks (hashes belong to the old one).
  const [shownDisplay, setShownDisplay] = React.useState(display)
  if (shownDisplay !== display) {
    setShownDisplay(display)
    if (picked.length) setPicked([])
  }
  const pickKey = JSON.stringify(picked)
  const result = measured?.key === pickKey ? measured.result : null
  const previewResult = measuring && picked.length === 1 && previewed?.of === JSON.stringify(picked[0]) ? previewed.result : null
  // What measuring can snap to on this model: worked out once it starts, again for each new model.
  const snaps = React.useMemo(() => (measuring && display ? snapPoints(display) : []), [measuring, display])
  // How big the whole is: the part the first item is on, else the whole model (also before anything is picked).
  const report = studio.report
  const wholeSize = React.useMemo(() => {
    if (!measuring || !report?.body || !display) return null
    const i = picked[0] ? partOf(display, picked[0]) : undefined
    const name = i === undefined ? undefined : display.parts?.[i]?.name
    const part = name ? report.parts?.find((p) => p.name === name) : undefined
    const size = (part?.size ?? report.body.size).map(mm).join(" × ")
    return part ? t(`零件「${name}」外形 ${size} mm`, `Part “${name}”: ${size} mm overall`) : t(`整体外形 ${size} mm（X × Y × Z）`, `Overall ${size} mm (X × Y × Z)`)
  }, [measuring, report, display, picked])
  // A new model has new hashes: what was asked about the old one goes.
  React.useEffect(() => previewReset.current(), [display])
  React.useEffect(() => {
    if (!picked.length) return
    let live = true
    void studio.measure(picked).then((r) => live && setMeasured({ key: JSON.stringify(picked), result: r }))
    return () => {
      live = false
    }
  }, [studio, picked])
  const stopMeasuring = React.useCallback(() => {
    setMeasuring(false)
    setPicked([])
    setSnapped(null)
  }, [])

  const onReady = React.useCallback((v: Viewer) => {
    setViewer(v)
    return () => setViewer(null)
  }, [])

  const [showChanges, setShowChanges] = React.useState(false)
  const tool: ViewTool = sketching ?? (measuring ? "measure" : onAnnotation && annotation ? "note" : "select")
  /** The tool before framing or drawing: one note, then back to it. */
  const sketchFrom = React.useRef<ViewTool>("select")
  const chooseTool = React.useCallback(
    (t: ViewTool) => {
      if ((t === "box" || t === "pen") && tool !== "box" && tool !== "pen") sketchFrom.current = tool
      if (t !== "measure") {
        setMeasuring(false)
        setPicked([])
        setSnapped(null)
      }
      if (t !== "box" && t !== "pen") setSketching(null)
      if (t === "select" || t === "measure" || t === "box" || t === "pen") {
        if (onAnnotation && annotation) onAnnotation(false)
        annotations.cancel()
        onPointFeature?.(null)
      }
      if (t === "note") onAnnotation?.(true)
      if (t === "measure") setMeasuring(true)
      if (t === "box" || t === "pen") setSketching(t)
    },
    [annotation, onAnnotation, annotations, onPointFeature, tool],
  )
  const paint = React.useMemo<Paint>(() => {
    if (rs) return { status: false, faces: rs.kind === "face" ? rs.hashes : [] }
    if (measuring && picked.length) return { status: false, faces: picked.flatMap((t) => (t.kind === "face" ? [t.hash] : [])) }
    if (focus) return { status: false, faces: focus.kind === "face" ? focus.hashes : [] }
    return { status: showChanges, selected: selectedParts, hovered: hover?.faces ?? display?.groups.filter((g) => hover?.ids.includes(g.origin)).map((g) => g.hash) }
  }, [focus, hover, measuring, picked, rs, selectedParts, showChanges, display])
  // Selected parts are outlined as well as lit: a part already blue still shows it is the one selected.
  const selectedEdges = React.useMemo(
    () => (selectedParts.length && display ? display.edgeGroups.filter((g) => g.part !== undefined && selectedParts.includes(g.part)).map((g) => g.hash) : []),
    [selectedParts, display],
  )
  const edgeHashes = React.useMemo(
    () =>
      rs
        ? rs.kind === "edge"
          ? rs.hashes
          : []
        : hover?.edges?.length
          ? hover.edges
          : measuring
            ? picked.flatMap((t) => (t.kind === "edge" ? [t.hash] : []))
            : focus?.kind === "edge"
              ? focus.hashes
              : focus
                ? []
                : selectedEdges,
    [measuring, picked, focus, rs, hover, selectedEdges],
  )
  const paintRef = React.useRef(paint)
  React.useEffect(() => {
    paintRef.current = paint
  }, [paint])

  // What the view keeps by name (isolated, moved) only for parts the model still has: a part renamed
  // or removed since (an undo, the agent) leaves nothing behind that can't be seen or put back.
  const view = React.useMemo(() => {
    if (!display?.parts || rs) return NO_PARTS_VIEW
    const known = (name: string) => display.parts!.some((p) => p.name === name)
    let v = parts
    if (v.focus && !v.focus.parts.every(known)) {
      const names = v.focus.parts.filter(known)
      v = { ...v, focus: names.length ? { ...v.focus, parts: names } : undefined }
    }
    if (v.moved && !Object.keys(v.moved).every(known)) {
      const moved = Object.fromEntries(Object.entries(v.moved).filter(([name]) => known(name)))
      v = { ...v, moved: Object.keys(moved).length ? moved : undefined }
    }
    return v
  }, [display, rs, parts])
  // Dimensions on the model. With 「显示尺寸」 on, the model's overall length, width and height are always there;
  // what the pointer rests on and the selected parts add theirs. A parameter's, a step's or a dimension's row
  // pointed at in a panel shows its own whatever the switch says. Which of all that fits on screen is the
  // layer's call (dimension-layer.ts, dimension-fit.ts).
  const [showDims, setShowDims] = React.useState(false)
  const [editingDim, setEditingDim] = React.useState<{ dim: Dim; el: HTMLElement } | null>(null)
  const held = useHeldHover(hover)
  /** The part or step under the pointer in the view. */
  const [pointer, setPointer] = React.useState<{ part?: number; feature?: string } | null>(null)
  const rested = useRested(pointer, showDims && !rs, held.onLabel)
  const dimsOn = React.useRef(showDims)
  React.useEffect(() => {
    dimsOn.current = showDims
  }, [showDims])
  const drawable = React.useMemo(() => {
    const upTo = new Set(studio.tree.features.slice(0, (display?.index ?? -1) + 1).map((f) => f.id))
    return studio.dims.filter((d) => d.source.type !== "derived" && upTo.has(d.feature))
  }, [studio.dims, studio.tree, display?.index])
  /** The parts a dimension can belong to: what a click selects (a split part's pieces are one), and where its pieces are. */
  const wholes = React.useMemo(() => {
    const out = new Map<string, number[]>()
    display?.parts?.forEach((p, i) => out.set(p.whole ?? p.name, [...(out.get(p.whole ?? p.name) ?? []), i]))
    return out
  }, [display])
  const inAssembly = React.useMemo(() => studio.tree.features.some((f) => f.op === "component"), [studio.tree])
  const dimTotal = (display?.bbox ? 3 : 0) + drawable.length
  const wants = React.useMemo<DimWant[]>(() => {
    const out = new Map<string, DimWant>()
    const put = (dim: Dim, tier: number, accent: boolean, asked = false) => {
      const at = dim.part === undefined ? undefined : wholes.get(dim.part)
      // Pulled apart or moved aside, a part's dimensions go with it; hidden, they go.
      if (at && display && !at.some((i) => partVisible(display, view, i))) return
      const was = out.get(dim.id)
      if (was && was.tier >= tier) return
      out.set(dim.id, { dim, tier, accent, asked, ...(at && display ? { offset: partOffset(display, view, at[0]) } : {}) })
    }
    // From a panel row; a dimension of the model's own pointing is the resting rule below, not this.
    const panel = held.hover && !held.hover.model ? held.hover : null
    if (panel?.dim) drawable.filter((d) => d.id === panel.dim).forEach((d) => put(d, TIER.asked, true, true))
    else if (panel?.param) drawable.filter((d) => dimParam(d) === panel.param).forEach((d) => put(d, TIER.asked, true, true))
    else if (panel?.feature) drawable.filter((d) => d.feature === panel.feature).forEach((d) => put(d, TIER.asked, true, true))
    const editing = editingDim && studio.dims.find((d) => d.id === editingDim.dim.id)
    if (editing) put(editing, TIER.asked, true, true)
    if (showDims && !rs) {
      // A part file shows its parameter-driven dimensions first (named, as in the card); the overall box only when it
      // has none, and never a side that repeats a size already drawn (below).
      if (!inAssembly) for (const d of designDims(drawable)) put(d, TIER.design, false)
      const chosen = new Set(selectedParts.flatMap((i) => (display?.parts?.[i] ? [display.parts[i].whole ?? display.parts[i].name] : [])))
      for (const d of drawable) if (d.part !== undefined && chosen.has(d.part)) put(d, TIER.selected, true)
      // A part of an assembly has its dimensions by name; a part file's pieces (a body split in several) and its steps by the step.
      const p = rested && rested.part !== undefined ? display?.parts?.[rested.part] : undefined
      let named = false
      if (p)
        for (const d of drawable)
          if (d.part === (p.whole ?? p.name)) {
            put(d, TIER.hover, false)
            named = true
          }
      if (!named && rested?.feature) for (const d of drawable) if (d.part === undefined && d.feature === rested.feature) put(d, TIER.hover, false)
    }
    // In a part file the step under the pointer shows its dimensions without the switch (the pointer is that step's
    // row, as far as the app goes); in an assembly they come only with it, from the rule above.
    if (held.hover?.model && held.hover.feature) for (const d of drawable) if (d.part === undefined && d.feature === held.hover.feature) put(d, TIER.hover, true)
    // The overall box comes last so it can give way to a dimension of the same size on the same axis.
    if (showDims && !rs && display?.bbox && (inAssembly || !designDims(drawable).length)) {
      const own = [...out.values()].filter((w) => w.dim.part === undefined).map((w) => w.dim)
      for (const d of boxDims(display.bbox, "bbox")) if (inAssembly || !own.some((o) => sameSize(o, d))) put(d, TIER.overall, false)
    }
    return [...out.values()]
  }, [inAssembly, drawable, wholes, display, view, held.hover, editingDim, studio.dims, showDims, rs, selectedParts, rested])
  const scale = React.useMemo(() => {
    const b = display?.bbox
    return b ? Math.max(1, 0.02 * Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1], b[1][2] - b[0][2])) : 2
  }, [display])
  const setLabelPointed = held.setLabelPointed
  // A click on a label: editable ones open their editor. In an assembly the number lives in the part's own file.
  const dimClick = React.useRef<(d: Dim, el: HTMLElement) => void>(() => {})
  React.useEffect(() => {
    dimClick.current = (dim, el) => {
      if (dim.part === undefined) return setEditingDim({ dim, el })
      const index = wholes.get(dim.part)?.[0]
      notify.info(
        t("装配里的尺寸只读：这个数写在零件自己的文件里", "Dimensions are read-only in an assembly: the number lives in the part’s own file"),
        onOpenPart && index !== undefined ? { action: { label: t("在装配里改", "Edit in the assembly"), onClick: () => onOpenPart(index, true) } } : undefined,
      )
    }
  })
  // One layer for the model as it is now; pointing somewhere else only changes which of its nodes show.
  const [layer, setLayer] = React.useState<DimensionLayer | null>(null)
  React.useEffect(() => {
    if (!viewer || rs) return
    const next = new DimensionLayer(viewer, {
      scale,
      onClick: busy ? undefined : (dim, el) => dimClick.current(dim, el),
      onPointLabel: setLabelPointed,
    })
    viewer.scene.add(next.group)
    // Labels follow the camera by themselves; what fits is sorted out once it has been still a moment.
    const stop = viewer.onCameraChange(() => next.cameraMoved())
    setLayer(next)
    return () => {
      stop()
      setLayer(null)
      viewer.scene.remove(next.group)
      next.dispose()
      viewer.invalidate()
    }
    // `display`: the overall box in it is part of what the nodes draw.
  }, [viewer, scale, busy, studio.dims, display?.bbox, setLabelPointed, rs])
  React.useEffect(() => layer?.set(wants), [layer, wants])

  // The model is built once per display; hiding, isolating and pulling apart only move and show its parts.
  const pendingMesh = React.useRef<{ display: DisplayData; viewer: Viewer; coloured: boolean } | null>(null)
  const viewRef = React.useRef(view)
  const styleRef = React.useRef(style)
  React.useEffect(() => {
    if (!viewer || !display) return
    const prev = pendingMesh.current
    if (prev?.viewer === viewer && prev.coloured === coloured && shownKey.current === viewKey && current.current && promotePreview(current.current, prev.display, display)) {
      repaint(current.current, paintRef.current)
      viewer.invalidate()
    } else {
      const g = modelObject(display, viewer.kit, paintRef.current, viewRef.current, coloured, styleRef.current)
      viewer.setContent(g)
      current.current = g
    }
    pendingMesh.current = display.provisional ? { display, viewer, coloured } : null
    if (viewKey !== shownKey.current) {
      if (shownKey.current && fittedSize.current) cameras.set(shownKey.current, { position: viewer.camera.position.clone(), target: viewer.controls.target.clone(), size: fittedSize.current })
      shownKey.current = viewKey
      const back = viewKey ? cameras.get(viewKey) : undefined
      if (back) void viewer.flyTo(back.position, back.target, 0)
      fittedSize.current = back?.size ?? 0
    }
    const stop = viewer.onRendered(() => { stop(); onPresented?.(display) })
    if (display.bbox) {
      const box = new THREE.Box3(new THREE.Vector3(...display.bbox[0]), new THREE.Vector3(...display.bbox[1]))
      const size = box.getSize(new THREE.Vector3()).length()
      // Re-frame on the first model and when it changes size a lot; otherwise keep the learner's camera.
      if (!fittedSize.current || size > fittedSize.current * 1.6 || size < fittedSize.current / 2.5) {
        void viewer.fit(box, { view: fittedSize.current ? undefined : "iso", animate: fittedSize.current > 0 })
        fittedSize.current = size
      }
    } else fittedSize.current = 0
    return stop
  }, [viewer, display, onPresented, coloured, viewKey, cameras])
  // The ground grid under the model: ±200 mm for a part, out to metres under a car body.
  const gridReach = display?.bbox ? Math.max(...display.bbox.flatMap((p) => [Math.abs(p[0]), Math.abs(p[1])])) : 0
  React.useEffect(() => {
    if (viewer) viewer.setGrid(...gridFor(gridReach))
  }, [viewer, gridReach])
  React.useEffect(() => {
    viewRef.current = view
    if (!viewer || !display || !current.current) return
    applyView(current.current, display, view, viewer.kit)
    viewer.invalidate()
  }, [viewer, display, view])
  // Shaded, a line drawing or see-through: the same model, other materials.
  React.useEffect(() => {
    styleRef.current = style
    if (!viewer || !display || !current.current) return
    applyStyle(current.current, display, viewRef.current, viewer.kit, style)
    viewer.invalidate()
  }, [viewer, display, style])
  React.useEffect(() => {
    viewer?.setProjection(prefs.projection)
  }, [viewer, prefs.projection])
  // Closed (another file loading): where the camera is now is kept for coming back.
  React.useEffect(() => {
    if (!viewer) return
    return () => {
      if (shownKey.current && fittedSize.current) cameras.set(shownKey.current, { position: viewer.camera.position.clone(), target: viewer.controls.target.clone(), size: fittedSize.current })
    }
  }, [viewer, cameras])

  /** The box round the parts as shown: pulled apart, moved, the hidden ones left out. */
  const shownBox = React.useCallback(
    (v: PartsView) => (display?.parts ? partsBox(display, v, display.parts.flatMap((_, i) => (partVisible(display, v, i) ? [i] : []))) : null),
    [display],
  )
  // Frame the parts as shown: when the learner lets go of the explode slider, or
  // where they are going when the explode panel opens.
  const frameShown = React.useCallback(
    (explode?: number) => {
      if (!viewer) return
      const box = shownBox(explode === undefined ? view : { ...view, explode })
      if (box) void viewer.fit(box, { animate: true })
    },
    [viewer, view, shownBox],
  )
  // The house on the view cube frames the parts as shown; a part with no parts list (or every part hidden), its own box.
  React.useEffect(() => {
    if (!viewer) return
    return viewer.setHome(() => shownBox(view) ?? (display?.bbox ? new THREE.Box3(new THREE.Vector3(...display.bbox[0]), new THREE.Vector3(...display.bbox[1])) : null))
  }, [viewer, display, view, shownBox])
  // Opening the explode panel pulls the parts halfway apart (and frames them there); closing it puts them back.
  // Read by the animation between renders: kept current before the next frame.
  const partsRef = React.useRef(parts)
  React.useLayoutEffect(() => {
    partsRef.current = parts
  }, [parts])
  const explodeTo = React.useCallback(
    (to: number) => {
      if (!viewer || !onParts) return
      const from = partsRef.current.explode
      if (from === to) return
      void viewer.tweens.run(EXPLODE_MS, (k) => onParts({ ...partsRef.current, explode: from + (to - from) * k }), { tag: "explode", ease: ease.inOut })
    },
    [viewer, onParts],
  )
  const openExplode = React.useCallback(
    (on: boolean) => {
      setExploding(on)
      if (!onParts) return
      if (on) frameShown(EXPLODE_OPEN)
      explodeTo(on ? EXPLODE_OPEN : 0)
    },
    [explodeTo, frameShown, onParts],
  )

  React.useEffect(() => {
    if (!viewer || !current.current) return
    repaint(current.current, paint)
    viewer.invalidate()
  }, [viewer, paint])

  // Highlighted edges: thick lines over the model.
  React.useEffect(() => {
    if (!viewer || !display || !edgeHashes.length) return
    const lines = edgeHighlight(display, edgeHashes, viewer.kit, view)
    if (!lines) return
    viewer.scene.add(lines)
    viewer.invalidate()
    return () => {
      viewer.scene.remove(lines)
      disposeObject(lines)
      ;((lines as THREE.Mesh).material as THREE.Material).dispose()
      viewer.invalidate()
    }
  }, [viewer, display, edgeHashes, view])

  // What a measurement draws on the model: the segment the distance between two items is measured along, with
  // its length on it; one face's extent as dimension lines; a dot on each picked point; a ring on the point the
  // pointer snaps to, and what it is. With one item picked, the pointer's item is measured against it: that is
  // what shows, faint, until a click makes it the second.
  const preview = Boolean(previewResult)
  const shown = previewResult ?? result
  const measureLines = React.useMemo(() => {
    /** `ends`: a dot at each end. `from`: the points on the model it is drawn out from (extension lines). */
    const out: { a: V3; b: V3; value: string; ends: boolean; from?: [V3, V3] }[] = []
    const seg = shown?.segment
    if (seg) out.push({ a: seg[0], b: seg[1], value: `${mm(new THREE.Vector3(...seg[0]).distanceTo(new THREE.Vector3(...seg[1])))} mm`, ends: true })
    const ext = shown?.extent ?? []
    const [u, v] = ext
    if (u && v && new THREE.Vector3(...u.a).distanceTo(new THREE.Vector3(...v.a)) < 1e-6) {
      // A face's two sides from one corner: each drawn a little off the face, the way a drawing dimensions
      // it, so it doesn't vanish into the face's own edge.
      const corner = new THREE.Vector3(...u.a)
      const [bu, bv] = [new THREE.Vector3(...u.b), new THREE.Vector3(...v.b)]
      const [du, dv] = [bu.clone().sub(corner), bv.clone().sub(corner)]
      const gap = Math.max(2, 0.15 * Math.min(du.length(), dv.length()))
      const off = (d: THREE.Vector3) => d.clone().normalize().multiplyScalar(-gap)
      const shift = (p: THREE.Vector3, d: THREE.Vector3) => p.clone().add(d).toArray() as V3
      out.push({ a: shift(corner, off(dv)), b: shift(bu, off(dv)), value: u.value, ends: false, from: [u.a, u.b] })
      out.push({ a: shift(corner, off(du)), b: shift(bv, off(du)), value: v.value, ends: false, from: [v.a, v.b] })
    } else for (const x of ext) out.push({ ...x, ends: false })
    return out
  }, [shown])
  const pickedPoints = React.useMemo(() => (measuring ? picked.flatMap((t) => (t.kind === "point" ? [t.at] : [])) : []), [measuring, picked])
  React.useEffect(() => {
    if (!viewer || (!measureLines.length && !pickedPoints.length && !snapped)) return
    const group = new THREE.Group()
    const faint = preview ? " opacity-50" : ""
    const put = (el: HTMLElement, at: THREE.Vector3) => {
      const o = new CSS2DObject(el)
      o.position.copy(at)
      group.add(o)
    }
    const dot = (at: THREE.Vector3, extra = "") => {
      const el = document.createElement("div")
      el.className = `pointer-events-none size-2 rounded-full bg-primary ring-2 ring-background${extra}`
      put(el, at)
    }
    const stroke = (points: number[], width: number) => {
      const geo = new LineSegmentsGeometry()
      geo.setPositions(points)
      const mat = viewer.kit.dimension.clone()
      mat.color.copy(viewer.kit.edgeHighlight.color)
      mat.linewidth = width
      mat.depthTest = false
      if (preview) {
        mat.transparent = true
        mat.opacity = 0.45
      }
      mat.resolution.copy(viewer.kit.dimension.resolution)
      const line = new LineSegments2(geo, mat)
      line.renderOrder = 6
      group.add(line)
    }
    for (const { a: pa, b: pb, value, ends, from } of measureLines) {
      const [a, b] = [new THREE.Vector3(...pa), new THREE.Vector3(...pb)]
      if (a.distanceTo(b) <= 1e-6) {
        if (ends) dot(a, faint)
        continue
      }
      stroke([...pa, ...pb], 2)
      if (from) stroke([...from[0], ...pa, ...from[1], ...pb], 1)
      if (ends) for (const p of [a, b]) dot(p, faint)
      // The renderer positions the outer box; the tag itself sits a little above the line.
      const box = document.createElement("div")
      const tag = document.createElement("div")
      tag.className = `pointer-events-none -translate-y-4 rounded-sm bg-primary px-1.5 py-0.5 font-mono text-caption whitespace-nowrap text-primary-foreground tabular${preview ? " opacity-60" : ""}`
      tag.textContent = value
      box.append(tag)
      put(box, a.clone().add(b).multiplyScalar(0.5))
    }
    for (const p of pickedPoints) dot(new THREE.Vector3(...p))
    if (snapped) {
      // A ring round the point, and what it is beside it.
      const box = document.createElement("div")
      box.className = "pointer-events-none relative size-0"
      const ring = document.createElement("div")
      ring.className = "absolute size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-background/40"
      const label = document.createElement("div")
      label.className = "absolute top-2 left-2.5 rounded-sm bg-background/90 px-1 text-caption whitespace-nowrap text-foreground shadow-popover"
      label.textContent = SNAP_WORDS[snapped.to]()
      box.append(ring, label)
      put(box, new THREE.Vector3(...snapped.point))
    }
    viewer.scene.add(group)
    viewer.invalidate()
    return () => {
      viewer.scene.remove(group)
      group.traverse((o) => ((o as LineSegments2).material as THREE.Material | undefined)?.dispose?.())
      disposeObject(group)
      viewer.invalidate()
    }
  }, [viewer, measureLines, pickedPoints, snapped, preview])

  // Section: clip the model, paint the cut flat.
  const plane = React.useMemo(() => (section ? sectionPlane(section) : null), [section])
  React.useEffect(() => {
    if (!viewer) return
    viewer.kit.setSection(plane)
    viewer.invalidate()
    return () => {
      viewer.kit.setSection(null)
      viewer.invalidate()
    }
  }, [viewer, plane, display])

  // Esc leaves re-picking (the card's 取消 does the same).
  const cancelReselect = reselect?.cancel
  React.useEffect(() => {
    if (!rs) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement)?.closest?.("input, textarea")) cancelReselect?.()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [rs, cancelReselect])

  // Numbered pins: annotations in the composer and of the message being answered, the draft, a located one.
  const pins = React.useMemo(() => {
    const out: (Pin & { tone: "solid" | "draft" | "ghost" })[] = annotations.pins.map((p) => ({ ...p, tone: "solid" }))
    if (draft) out.push({ n: nextPin, point: draft.point, part: draft.part, tone: "draft" })
    if (focus?.pin) out.push({ ...focus.pin, tone: "ghost" })
    return out.flatMap((pin) => {
      const index = pin.part ? display?.parts?.findIndex((p) => p.name === pin.part) : undefined
      if (display && index !== undefined && index >= 0 && !partVisible(display, view, index)) return []
      const offset = display ? partOffset(display, view, index) : [0, 0, 0]
      return [{ ...pin, point: pin.point.map((v, k) => v + offset[k]) as V3 }]
    })
  }, [annotations.pins, nextPin, draft, focus, display, view])

  // The note card a pin opened (by its number).
  const [openPin, setOpenPin] = React.useState<number | null>(null)
  const openPinAt = openPin === null ? null : (pins.find((p) => p.n === openPin && p.tone === "solid") ?? null)
  const openNote = openPinAt && pinNotes ? pinNotes.get(openPinAt.n) : null
  if (openPin !== null && !openNote) setOpenPin(null)
  const pinNotesRef = React.useRef(pinNotes)
  React.useEffect(() => {
    pinNotesRef.current = pinNotes
  }, [pinNotes])
  React.useEffect(() => {
    if (!viewer) return
    const group = new THREE.Group()
    for (const p of pins) {
      const el = document.createElement("div")
      el.className =
        p.tone === "ghost"
          ? "grid size-6 place-items-center rounded-full border-2 border-primary bg-background text-caption font-semibold text-primary shadow-popover"
          : "grid size-6 place-items-center rounded-full border-2 border-background bg-primary text-caption font-semibold text-primary-foreground shadow-popover"
      if (p.tone === "draft") el.classList.add("opacity-80")
      el.textContent = String(p.n)
      // Saved notes' pins open their card; hovering shows the words.
      const note = p.tone === "solid" ? pinNotesRef.current?.get(p.n) : null
      if (note) {
        el.classList.add("interactive", "cursor-pointer")
        el.title = note.text || note.about
        el.setAttribute("role", "button")
        el.setAttribute("aria-label", t(`备注 ${p.n}：${note.text || note.about}`, `Note ${p.n}: ${note.text || note.about}`))
        el.addEventListener("pointerdown", (e) => e.stopPropagation())
        el.addEventListener("click", (e) => {
          e.stopPropagation()
          setOpenPin(p.n)
        })
      }
      const o = new CSS2DObject(el)
      o.position.set(...p.point)
      group.add(o)
    }
    viewer.scene.add(group)
    viewer.invalidate()
    return () => {
      viewer.scene.remove(group)
      disposeObject(group)
      viewer.invalidate()
    }
  }, [viewer, pins, pinNotes])

  // Locating a note on an area: back to the view it was marked from, its strokes on the model, its box
  // over the view until the camera moves again.
  const focusRegion = focus?.region
  const [regionBox, setRegionBox] = React.useState<FocusRegion | null>(null)
  const [seenRegion, setSeenRegion] = React.useState(focusRegion)
  if (focusRegion !== seenRegion) {
    setSeenRegion(focusRegion)
    setRegionBox(focusRegion?.rect ? focusRegion : null)
  }
  React.useEffect(() => {
    if (!viewer || !focusRegion) return
    void viewer.flyTo(new THREE.Vector3(...focusRegion.camera.position), new THREE.Vector3(...focusRegion.camera.target))
    const lines = focusRegion.strokes ? regionStrokes(focusRegion.strokes, viewer.kit) : null
    if (lines) viewer.scene.add(lines)
    // Turning the view away puts the box out of place: it goes.
    let flying = true
    const t = window.setTimeout(() => (flying = false), 900)
    const moved = () => !flying && setRegionBox(null)
    viewer.controls.addEventListener("start", moved)
    viewer.invalidate()
    return () => {
      window.clearTimeout(t)
      viewer.controls.removeEventListener("start", moved)
      if (lines) {
        viewer.scene.remove(lines)
        disposeObject(lines)
      }
      viewer.invalidate()
    }
  }, [viewer, focusRegion])

  // The screenshot sent with annotations is taken from where the learner is looking.
  React.useEffect(() => {
    if (!viewer) return
    return viewer.onCameraChange(() => {
      annotations.viewDir.current.copy(viewer.camera.position).sub(viewer.controls.target).normalize()
    })
  }, [viewer, annotations.viewDir])

  // ---------------------------------------------------------------- clicking

  const words = useWords()
  // On the site nobody else changes the model: busy is a rebuild, said in the host's own words.
  const busyText = copy?.busy ?? (words.helper ? t(`${words.helper}正在改模型，这一轮结束后再写备注`, `The ${words.helper} is changing the model. Add notes once this turn ends.`) : words.busy)
  const latest = React.useRef({ studio, busy, busyText, display, open: annotations.open, cancel: annotations.cancel, measuring, plane, reselect, readOnly, annotation, onPointFeature, onSelectFeature, view, onOpenPart, sketching, picked, snaps })
  const pickRevision = React.useRef(0)
  React.useEffect(() => { pickRevision.current++ }, [annotation, measuring, display, view, busy])
  React.useEffect(() => {
    latest.current = { studio, busy, busyText, display, open: annotations.open, cancel: annotations.cancel, measuring, plane, reselect, readOnly, annotation, onPointFeature, onSelectFeature, view, onOpenPart, sketching, picked, snaps }
  }, [studio, busy, busyText, display, annotations.open, annotations.cancel, measuring, plane, reselect, readOnly, annotation, onPointFeature, onSelectFeature, view, onOpenPart, sketching, picked, snaps])

  React.useEffect(() => {
    if (!viewer) return
    const canvas = viewer.renderer.domElement
    const revisions = pickRevision
    const press: { at: { x: number; y: number } | null } = { at: null }
    const onDown = (e: PointerEvent) => {
      press.at = e.button === 0 ? { x: e.clientX, y: e.clientY } : null
    }
    const onUp = (e: PointerEvent) => {
      const at = press.at
      press.at = null
      if (at && Math.hypot(e.clientX - at.x, e.clientY - at.y) <= CLICK_PX) void onClick(e)
    }
    // Measuring with one item picked: what the pointer is over is measured against it as it moves, the way a
    // click would pick it (`target` below is the click's own rule). One request at a time; the newest
    // replaces the one waiting; the same face, edge or point under the pointer isn't asked twice.
    const preview = { running: false, key: "", next: null as { key: string; target: MeasureTarget } | null, results: new Map<string, MeasureResult | null>() }
    const clearPreview = () => {
      preview.key = ""
      preview.next = null
      setPreviewed(null)
    }
    /** The point under the pointer that measuring snaps to, if any: one the model doesn't hide, nor the section cut away. */
    const snapAt = (e: PointerEvent): Snap | null => {
      const l = latest.current
      if (!l.measuring || !l.snaps.length || !l.display?.mesh || l.view.explode > 0 || hasMoves(l.view)) return null
      const meshes = pickable(current.current)
      const cut = l.plane
      return nearestSnap(
        viewer,
        l.snaps,
        l.display,
        e,
        l.view,
        (p) => !cut || cut.distanceToPoint(p) >= -1e-6,
        (p, x, y) => {
          const hit = pickVisible(viewer, { clientX: x, clientY: y }, meshes, cut)
          const depth = viewer.depthOf(p)
          return !!hit && hit.distance < depth - Math.max(0.05, depth * 0.002)
        },
      )
    }
    const previewMeasure = async (e: PointerEvent, snap: Snap | null) => {
      const l = latest.current
      const first = l.picked[0]
      const moved = l.view.explode > 0 || hasMoves(l.view)
      if (!first || l.picked.length !== 1 || l.busy || moved || l.studio.rollback) return clearPreview()
      const meshes = pickable(current.current)
      if (!l.display?.mesh || !meshes.length || l.studio.kernel.phase !== "ready") return
      let key: string
      let target: MeasureTarget | null
      if (snap) {
        key = `p:${snap.edge}:${snap.to}:${snap.point.join(",")}`
        target = snapTarget(snap)
      } else {
        const { edge, face } = pickTargets(viewer, l.display, meshes, e, l.plane, l.view)
        key = `${edge?.hash ?? "-"}:${face?.hash ?? "-"}`
        target = edge || face ? askedTarget(edge, face) : null
      }
      if (key === preview.key) return
      preview.key = key
      // What was shown belonged to the last thing under the pointer: it goes now, not when the kernel answers.
      setPreviewed(null)
      // Nothing there, or the item itself: nothing to show.
      if (!target || sameTarget(target, first)) {
        preview.next = null
        return
      }
      preview.next = { key, target }
      if (preview.running) return
      preview.running = true
      try {
        while (preview.next) {
          const { key: at, target: asked } = preview.next
          preview.next = null
          const now = latest.current
          const base = now.picked[0]
          if (!base || now.picked.length !== 1) break
          // One request: the kernel takes the face where the edge is a fillet's tangent line, as a click does.
          // Coming back to something already measured against this one needs no new request.
          const memo = `${JSON.stringify(base)}|${at}`
          let res = preview.results.get(memo)
          if (res === undefined) {
            res = await now.studio.measure([base, asked])
            preview.results.set(memo, res)
          }
          // An edge that turned out to mean the face already picked: nothing to show.
          const second = res?.items[1]
          const same = base.kind !== "point" && second && second.kind === base.kind && second.hash === base.hash
          // A newer one is waiting: this answer is already out of date.
          if (!preview.next && preview.key === at) setPreviewed(same ? null : { of: JSON.stringify(base), result: res })
        }
      } finally {
        preview.running = false
      }
    }
    previewReset.current = () => {
      preview.results.clear()
      clearPreview()
    }
    const onClick = async (e: PointerEvent) => {
      clearPreview()
      const revision = ++pickRevision.current
      const { studio: s, busy: isBusy, busyText: whyBusy, display: d, open, cancel, measuring: isMeasuring, plane: cut, reselect: rsel } = latest.current
      if (!latest.current.annotation && !isMeasuring && !rsel?.state) {
        const meshes = pickable(current.current)
        const hit = pickVisible(viewer, e, meshes, cut)
        const group = hit ? groupAt(hit) : null
        // A click takes the whole part (every piece it was split into); ⌥ takes only the piece under the pointer.
        latest.current.onSelectFeature?.(group?.origin ?? null, group?.part, e.shiftKey, e.altKey)
        return
      }
      if (isBusy) return notify(whyBusy)
      if (isMeasuring && (latest.current.view.explode > 0 || hasMoves(latest.current.view))) return notify(t("先把零件合回原位再测量", "Put the parts back together to measure"))
      // The model's own mesh (not a see-through reference body, which can't be picked).
      const meshes = pickable(current.current)
      if (!d?.mesh || !meshes.length || s.kernel.phase !== "ready") return
      const { edge, face } = pickTargets(viewer, d, meshes, e, cut, latest.current.view)
      if (rsel?.state) return void rsel.toggle({ edge: edge?.hash ?? null, face: face?.hash ?? null })
      if (isMeasuring) {
        if (s.rollback) return notify(t("先回到最新一步，再测量", "Go back to the latest step to measure"))
        // Near a vertex, a long edge's midpoint or a circle's centre: that point.
        const snap = snapAt(e)
        if (snap) return setPicked((p) => toggled(p, snapTarget(snap)))
        if (!edge && !face) return setPicked([])
        // Same rule as annotating: a fillet's tangent line means the face under the pointer.
        const asked = askedTarget(edge, face)
        // Only an edge that comes with a face can turn out to be a tangent line; the kernel says which it measured.
        const kept = asked.orFace ? (await s.measure([asked]))?.items[0] : null
        if (revision !== pickRevision.current) return
        const target: MeasureTarget = asked.orFace && kept?.kind !== "edge" ? { kind: "face", ...face! } : { kind: asked.kind, hash: asked.hash, point: asked.point }
        setPicked((p) => toggled(p, target))
        return
      }
      if (!edge && !face) return cancel()
      if (latest.current.readOnly) return
      if (s.rollback) return notify(t("先回到最新一步，再在模型上写备注", "Go back to the latest step to add notes on the model"))
      let info = edge ? await s.pick("edge", edge.hash, edge.point) : null
      // A fillet's tangent line looks like an edge but has no corner: the face under the pointer is what's meant.
      if ((!info || info.smooth) && face) info = (await s.pick("face", face.hash, face.point)) ?? info
      if (revision !== pickRevision.current) return
      if (info) {
        const part = (info.kind === "face" ? d.groups : d.edgeGroups).find((g) => g.hash === info.hash)?.part
        open({ ...info, part: part === undefined ? undefined : d.parts?.[part]?.name })
      }
    }
    const hoverFrame = { current: 0 }
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(hoverFrame.current)
      hoverFrame.current = requestAnimationFrame(() => {
        if (e.buttons || latest.current.annotation) return
        if (latest.current.measuring) {
          const snap = snapAt(e)
          setSnapped((was) => (sameSnap(was, snap) ? was : snap))
          return void previewMeasure(e, snap)
        }
        // Not showing dimensions: nothing the pointer rested on before is kept for later.
        if (!dimsOn.current) setPointer((p) => (p ? null : p))
        if (!latest.current.onPointFeature && !dimsOn.current) return
        const meshes = pickable(current.current)
        const hit = pickVisible(viewer, e, meshes, latest.current.plane)
        const group = hit ? groupAt(hit) : null
        latest.current.onPointFeature?.(group?.origin ?? null, group?.part, e.altKey)
        // What the dimensions follow: the part (an assembly) or the step (a part) under the pointer.
        if (dimsOn.current) setPointer((p) => (p?.part === group?.part && p?.feature === group?.origin ? p : group ? { part: group.part, feature: group.origin } : null))
      })
    }
    const onLeave = () => {
      cancelAnimationFrame(hoverFrame.current)
      latest.current.onPointFeature?.(null)
      setPointer(null)
      setSnapped(null)
      clearPreview()
    }
    // A double-click on a part (selecting, not noting or measuring) opens its own file.
    const onDouble = (e: MouseEvent) => {
      const l = latest.current
      if (!l.onOpenPart || l.annotation || l.measuring || l.sketching || l.reselect?.state) return
      const meshes = pickable(current.current)
      const hit = pickVisible(viewer, e, meshes, l.plane)
      const part = hit ? groupAt(hit)?.part : undefined
      if (part !== undefined) l.onOpenPart(part)
    }
    // The view moved under a still pointer: the point it snapped to is no longer under it.
    const onView = () => setSnapped(null)
    viewer.controls.addEventListener("change", onView)
    canvas.addEventListener("dblclick", onDouble)
    canvas.addEventListener("pointermove", onMove)
    canvas.addEventListener("pointerleave", onLeave)
    canvas.addEventListener("pointerdown", onDown)
    canvas.addEventListener("pointerup", onUp)
    return () => {
      revisions.current++
      previewReset.current = () => {}
      cancelAnimationFrame(hoverFrame.current)
      viewer.controls.removeEventListener("change", onView)
      canvas.removeEventListener("dblclick", onDouble)
      canvas.removeEventListener("pointermove", onMove)
      canvas.removeEventListener("pointerleave", onLeave)
      canvas.removeEventListener("pointerdown", onDown)
      canvas.removeEventListener("pointerup", onUp)
    }
  }, [viewer])

  const selectionNames = selectedParts.flatMap((i) => display?.parts?.[i] ? [display.parts[i].name] : [])
  // A part selected with all its pieces reads as that one part, not as so many pieces.
  const selectionLabels = display?.parts ? wholeNames(display.parts, selectionNames) : selectionNames
  const hiddenLabels = display?.parts ? wholeNames(display.parts, [...view.hidden].flatMap((i) => (display.parts![i] ? [display.parts![i].name] : []))).length : view.hidden.size
  /** Everything selected was placed by one component of the assembly: ↵ can open it. */
  const oneComponent = selectedParts.length > 0 && selectedParts.every((i) => (display?.parts?.[i]?.component ?? i) === (display?.parts?.[selectedParts[0]]?.component ?? selectedParts[0]))
  // H hides the selected parts, ⇧H brings every hidden one back (the eyes in the tree do one at a time).
  const hideSelected = () => {
    if (!onParts || !selectionNames.length) return
    onParts({ ...view, hidden: new Set([...view.hidden, ...selectedParts]) })
    onSelectFeature?.(null)
  }
  const showAll = () => onParts?.({ ...view, hidden: new Set() })
  const focusMatches = !!view.focus && selectionNames.length === view.focus.parts.length && selectionNames.every((n) => view.focus!.parts.includes(n))
  const isolateSelected = () => {
    if (!onParts) return
    if (view.focus && (focusMatches || !selectionNames.length)) return onParts({ ...view, focus: undefined })
    if (selectionNames.length) onParts({ ...view, focus: { parts: selectionNames, mode: "isolate" } })
  }
  const ghostOthers = () => {
    if (!onParts || !selectionNames.length) return
    onParts({ ...view, focus: focusMatches && view.focus?.mode === "ghost" ? undefined : { parts: selectionNames, mode: "ghost" } })
  }
  // Selected parts can be pulled out along X, Y or Z to look at them: arrows at their middle. Only the
  // view moves them (`view.moved`); the file keeps where they are, and 「移回原位」 puts them back.
  const canMove = tool === "select" && !rs && !!onParts && !!display?.parts && display.parts.length > 1 && selectedParts.length > 0
  // What a drag moves: the selected parts that are shown (the arrows stand in their middle).
  const movable = display?.parts ? selectedParts.flatMap((i) => (partVisible(display, view, i) ? [display.parts![i].name] : [])) : []
  const moving = React.useRef({ view, onParts, names: movable })
  React.useLayoutEffect(() => {
    moving.current = { view, onParts, names: movable }
  })
  const [gizmo, setGizmo] = React.useState<MoveGizmo | null>(null)
  React.useEffect(() => {
    if (!viewer || !canMove) return
    // Where each selected part was when the drag began: the drag moves them all by the same amount from there.
    const from = new Map<string, V3>()
    const g = new MoveGizmo(viewer, {
      start: () => {
        const { view: v, names } = moving.current
        from.clear()
        for (const n of names) from.set(n, v.moved?.[n] ?? [0, 0, 0])
      },
      move: (axis, mm) => {
        const { view: v, onParts: set } = moving.current
        const moved = { ...v.moved }
        for (const [name, was] of from) {
          const to = [...was] as V3
          to[axis] = Math.round((was[axis] + mm) * 1e6) / 1e6
          moved[name] = to
        }
        set?.({ ...v, moved })
      },
    })
    setGizmo(g)
    return () => {
      g.dispose()
      setGizmo(null)
    }
  }, [viewer, canMove])
  // The arrows stand in the middle of the selected parts as shown, and go along with them.
  React.useEffect(() => {
    if (!gizmo || !display) return
    const box = partsBox(display, view, selectedParts.filter((i) => partVisible(display, view, i)))
    gizmo.setAt(box ? box.getCenter(new THREE.Vector3()) : null)
  }, [gizmo, display, view, selectedParts])
  const movedNames = Object.entries(view.moved ?? {}).flatMap(([name, m]) => (m.some((x) => x !== 0) && display?.parts?.some((p) => p.name === name) ? [name] : []))
  const selectionMoved = selectionNames.some((n) => movedNames.includes(n))
  const movedElsewhere = movedNames.some((n) => !selectionNames.includes(n))
  const movedLabels = display?.parts ? wholeNames(display.parts, movedNames).length : movedNames.length
  const moveBack = (names?: string[]) => onParts?.(withoutMoves(view, names))

  // 「导出视图」: what the view shows, from where it looks now.
  const exportView = async (o: ExportViewOptions) => {
    if (!viewer || !display?.mesh) return
    // A copy without the lights that ride on the view's camera.
    const eye = viewer.eye
    const camera = eye instanceof THREE.OrthographicCamera ? new THREE.OrthographicCamera().copy(eye, false) : new THREE.PerspectiveCamera().copy(eye, false)
    const { w, h } = viewer.size
    try {
      if (o.format === "png") {
        // Twice the view's size (as sharp as a Retina screen), at most 4096 px on the long side.
        const k = Math.min(2, 4096 / Math.max(w, h))
        const data = renderPicture(display, { camera, width: Math.round(w * k), height: Math.round(h * k), view, style, looks: coloured, section: plane, background: o.background })
        if (!data) return void notify(t("还没有东西可以导出", "Nothing to export yet"))
        await onSaveFigure({ format: "png", data })
      } else {
        const figure = lineFigure(display, { camera, width: w, height: h, view, section: plane, hidden: o.hidden, labels: o.labels, labelParts: selectedParts.length ? selectedParts : undefined })
        if (!figure) return void notify(t("这个视角下没有可画的线", "No lines to draw from this angle"))
        await onSaveFigure({ format: "svg", data: figure.svg })
      }
    } catch (e) {
      notify.error(t(`导出没成功：${(e as Error)?.message ?? e}`, `Export failed: ${(e as Error)?.message ?? e}`))
    }
  }

  /** F: the selected parts, or everything (pulled apart and moved as shown). */
  const frame = () => {
    if (!viewer || !display?.bbox) return
    const box = selectedParts.length ? facesBox(display, view, (g) => g.part !== undefined && selectedParts.includes(g.part)) : null
    if (box) return void viewer.fit(new THREE.Box3(new THREE.Vector3(...box[0]), new THREE.Vector3(...box[1])), { animate: true })
    if (display.parts && (parts.explode > 0 || hasMoves(view))) return frameShown()
    void viewer.fit(new THREE.Box3(new THREE.Vector3(...display.bbox[0]), new THREE.Vector3(...display.bbox[1])), { animate: true })
  }

  // The view's one-letter keys (the card behind ? lists them). Not while typing, in a dialog or a menu,
  // with ⌘ / Ctrl / ⌥ held, or while the drawing sheet covers the view. By key position, so they work
  // with a Chinese input method on too. Esc goes back one level at a time: the open card or panel
  // handles its own, then the tool, then (the timeline's own handler) the selection and the step.
  const keyActions = { tool, chooseTool, sketch, onAnnotation, onNoteSelection, selectedParts, section, bbox: display?.bbox ?? null, showDims, dimsTotal: dimTotal, explodable: Boolean(display?.parts && display.parts.length > 1), exploding, openExplode, look, chooseLook, hasLooks: hasLooks(display), prefs, setPrefs, canHide: Boolean(onParts && display?.parts), hideSelected, showAll, isolateSelected, ghostOthers, oneComponent, frame, onOpenPart, busyCard: Boolean(draft || keysOpen || editingDim || openNote), stopMeasuring }
  const keyRef = React.useRef(keyActions)
  React.useEffect(() => {
    keyRef.current = keyActions
  })
  React.useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
      const target = e.target as HTMLElement | null
      if (target?.closest?.("input, textarea, select, [contenteditable=true], [role=dialog], [role=alertdialog], [role=menu], [role=listbox]")) return
      const k = keyRef.current
      const handled = () => {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      if (e.key === "Escape") {
        if (k.busyCard) return
        if (k.tool === "box" || k.tool === "pen") return handled(), k.chooseTool("select")
        if (k.tool === "measure") return handled(), k.stopMeasuring()
        if (k.tool === "note") return handled(), k.chooseTool("select")
        return
      }
      if (e.repeat) return
      if (e.key === "?") return handled(), setKeysOpen(true)
      if (e.key === "Enter") {
        if (target?.closest?.("button, a, [role=button], [role=tab], [role=separator]")) return
        if (k.onOpenPart && k.oneComponent) return handled(), k.onOpenPart(k.selectedParts[0], e.shiftKey)
        return
      }
      if (e.shiftKey && e.code !== "KeyH") return
      switch (e.code) {
        case "KeyV":
          if (k.onAnnotation) return handled(), k.chooseTool("select")
          return
        case "KeyC":
          if (k.onNoteSelection && k.selectedParts.length) return handled(), k.onNoteSelection()
          if (k.onAnnotation) return handled(), k.chooseTool(k.tool === "note" ? "select" : "note")
          return
        case "KeyR":
          if (k.sketch) return handled(), k.chooseTool("box")
          return
        case "KeyP":
          if (k.sketch) return handled(), k.chooseTool("pen")
          return
        case "KeyM":
          return handled(), k.chooseTool(k.tool === "measure" ? "select" : "measure")
        case "KeyX":
          if (k.bbox) return handled(), setSection(k.section ? null : newSection(k.bbox))
          return
        case "KeyD":
          if (k.dimsTotal) return handled(), setShowDims(!k.showDims)
          return
        case "KeyE":
          if (k.explodable) return handled(), k.openExplode(!k.exploding)
          return
        case "KeyA":
          // 白模 ⇄ 彩色 (from a line drawing or see-through, to 彩色); nothing to colour, nothing to switch.
          if (k.hasLooks) return handled(), k.chooseLook(colourKey(k.look))
          return
        case "KeyO":
          return handled(), k.setPrefs({ projection: k.prefs.projection === "perspective" ? "orthographic" : "perspective" })
        case "KeyW":
          return handled(), k.chooseLook(nextLook(k.look))
        case "KeyF":
          return handled(), k.frame()
        case "KeyH":
          if (!k.canHide) return
          handled()
          return e.shiftKey ? k.showAll() : k.hideSelected()
        case "KeyI":
          if (k.canHide) return handled(), k.isolateSelected()
          return
        case "KeyT":
          if (k.canHide && k.selectedParts.length) return handled(), k.ghostOthers()
          return
      }
    }
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [active])
  return (
    <Viewport className="absolute inset-0" onReady={onReady} triadBesideCube>
      {onParts && display?.parts && (selectedParts.length > 0 || view.focus || view.hidden.size > 0 || movedNames.length > 0) && (
        <div role="toolbar" aria-label={t("选中零件", "Selected parts")} className="absolute left-3 z-[3] flex max-w-[calc(100%_-_1.5rem)] flex-wrap items-center gap-0.5 rounded-md border bg-background/95 p-1 shadow-popover [&_button]:px-2" style={{ bottom: "calc(var(--timeline-h, 0px) + 1.25rem)" }}>
          <span className="max-w-48 truncate px-2 text-caption" title={selectionLabels.join(t("、", ", "))}>
            {selectionLabels.length > 1
              ? t(`已选 ${selectionLabels.length} 个零件`, `${selectionLabels.length} parts selected`)
              : (selectionLabels[0] ??
                (view.focus
                  ? t(`${view.focus.mode === "ghost" ? "保留实体" : "已隔离"} ${wholeNames(display.parts, view.focus.parts).length} 个零件`, `${countParts(wholeNames(display.parts, view.focus.parts).length)} ${view.focus.mode === "ghost" ? "kept solid" : "isolated"}`)
                  : view.hidden.size
                    ? t(`已隐藏 ${hiddenLabels} 个零件`, `${countParts(hiddenLabels)} hidden`)
                    : t(`已挪开 ${movedLabels} 个零件`, `${countParts(movedLabels)} moved`)))}
          </span>
          {selectionNames.length > 0 && selectionActions}
          {selectionNames.length > 0 && selectionActions && <span aria-hidden className="mx-0.5 h-4 w-px bg-border" />}
          <Button size="sm" variant="ghost" disabled={!selectionNames.length} onClick={hideSelected}>{t("隐藏", "Hide")}<Kbd>H</Kbd></Button>
          <Button size="sm" variant={focusMatches && view.focus?.mode === "isolate" ? "secondary" : "ghost"} aria-pressed={focusMatches && view.focus?.mode === "isolate"} disabled={!selectionNames.length} onClick={isolateSelected}>{t("隔离", "Isolate")}<Kbd>I</Kbd></Button>
          <Button size="sm" variant={focusMatches && view.focus?.mode === "ghost" ? "secondary" : "ghost"} aria-pressed={focusMatches && view.focus?.mode === "ghost"} disabled={!selectionNames.length} onClick={ghostOthers}>{t("其余透明", "See-through rest")}<Kbd>T</Kbd></Button>
          {onLocateStep && <Button size="sm" variant="ghost" onClick={onLocateStep}>{t("定位步骤", "Find step")}</Button>}
          {selectionNames.length > 0 && <Button size="sm" variant="ghost" onClick={() => onSelectFeature?.(null)}>{t("清除选择", "Clear selection")}<Kbd>Esc</Kbd></Button>}
          {view.focus && <Button size="sm" variant="ghost" onClick={() => onParts({ ...view, focus: undefined })}>{t("恢复显示", "Show all again")}{!selectionNames.length && <Kbd>I</Kbd>}</Button>}
          {view.hidden.size > 0 && <Button size="sm" variant="ghost" onClick={showAll}>{t(`显示隐藏的 ${hiddenLabels} 个`, `Show ${hiddenLabels} hidden`)}<Kbd>⇧H</Kbd></Button>}
          {selectionMoved && <Button size="sm" variant="ghost" title={t("选中的零件回到文件里的位置", "Return the selected parts to where the file puts them")} onClick={() => moveBack(selectionNames)}>{t("移回原位", "Move back")}</Button>}
          {movedElsewhere && <Button size="sm" variant="ghost" title={t("挪开的零件都回到文件里的位置", "Return every moved part to where the file puts it")} onClick={() => moveBack()}>{t("全部移回原位", "Move all back")}</Button>}
        </div>
      )}
      {kernel.phase === "loading" && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="flex items-center gap-2 rounded-md border bg-background px-4 py-3 text-body">
            <Spinner className="size-4" />
            {t("正在准备建模…", "Getting ready to model…")}
            {/* The worker counts the wasm as it arrives, uncompressed; the build knows its whole size. */}
            {kernel.loadedMB > 0 && <span className="tabular text-muted-foreground">{Math.min(99, Math.round(((kernel.loadedMB * 1048576) / __KERNEL_WASM_BYTES__) * 100))}%</span>}
          </div>
        </div>
      )}
      {kernel.phase === "error" && (
        <div className="absolute inset-0 grid place-items-center p-6">
          <div role="alert" className="max-w-sm rounded-md border border-destructive/40 bg-background p-4 text-body">
            {t("建模功能没能启动：", "Modeling didn’t start: ")}
            {kernel.message}
            <div className="mt-3">
              <Button size="sm" variant="secondary" onClick={() => location.reload()}>
                {t("重新加载", "Reload")}
              </Button>
            </div>
          </div>
        </div>
      )}
      {measuring && <MeasurePanel result={previewResult ?? result} preview={preview} count={picked.length} whole={wholeSize} onClose={stopMeasuring} />}
      {display?.mesh && kernel.phase === "ready" && !rs && (
        <ViewTools
          tool={tool}
          onTool={chooseTool}
          notes={Boolean(onAnnotation)}
          sketch={Boolean(sketch) && !readOnly}
          section={section}
          onSection={setSection}
          bbox={display.bbox}
          dims={{ on: showDims, total: dimTotal }}
          onDims={setShowDims}
          explode={display.parts && display.parts.length > 1 ? parts.explode : null}
          exploding={exploding}
          onExploding={openExplode}
          onExplode={(explode) => {
            viewer?.tweens.cancel("explode")
            onParts?.({ ...parts, explode })
          }}
          onExplodeEnd={() => frameShown()}
          display={{ look, projection: prefs.projection, colours: hasLooks(display), canSetColours: !readOnly }}
          onDisplay={(d) => {
            if (d.look) chooseLook(d.look)
            if (d.projection) setPrefs({ projection: d.projection })
          }}
          onExportView={exportView}
          numbered={Boolean(display.parts && display.parts.length > 1)}
          changes={showChanges}
          onChanges={setShowChanges}
          keysOpen={keysOpen}
          onKeysOpen={setKeysOpen}
          keys={[...VIEW_KEYS.filter((k) => (onAnnotation || !"VCRP".includes(k.keys)) && (sketch || !"RP".includes(k.keys)) && (onParts || !["H / ⇧H", "I", DRAG_ARROWS].includes(k.keys)) && (onSelectFeature || k.keys !== DRAG_ARROWS)), ...keys]}
          // What a click does is the 「快捷键」 rows' job (C for notes); the tips say only how the view moves.
          tips={[t("拖动转视角，滚轮缩放；拖右上角的方块也能转，点它的面、棱或角转到对应的视图。", "Drag to orbit, scroll to zoom. The cube at top right turns the view too: click a face, edge or corner of it for that view.")]}
        />
      )}
      {rs && (
        <div role="status" className="pointer-events-none absolute top-3 left-1/2 max-w-[calc(100%-12rem)] -translate-x-1/2 rounded-md border border-primary bg-background/95 px-2.5 py-1 text-center text-caption text-foreground">
          {rs.kind === "edge"
            ? t("点边选中，再点取消；点面选一圈边", "Click edges to pick, again to drop; click a face for the edges around it")
            : t("点面选中，再点取消", "Click faces to pick, again to drop")}
          {t(" · Esc 退出", " · Esc to exit")}
        </div>
      )}
      {editingDim && !busy && (
        <DimEditor key={editingDim.dim.id} dim={studio.dims.find((d) => d.id === editingDim.dim.id) ?? editingDim.dim} anchor={editingDim.el} studio={studio} onClose={() => setEditingDim(null)} />
      )}
      {regionBox?.rect && (
        <div
          aria-hidden
          className="pointer-events-none absolute z-[1] rounded-sm border-2 border-primary bg-primary/5"
          style={{ left: `${regionBox.rect[0] * 100}%`, top: `${regionBox.rect[1] * 100}%`, width: `${(regionBox.rect[2] - regionBox.rect[0]) * 100}%`, height: `${(regionBox.rect[3] - regionBox.rect[1]) * 100}%` }}
        />
      )}
      {viewer && display && sketch && sketching && (
        <SketchLayer
          key={sketching}
          viewer={viewer}
          shape={sketching}
          gather={(marks) => {
            const meshes = pickable(current.current)
            return gatherRegion(viewer, display, (at) => pickVisible(viewer, at, meshes, plane), marks)
          }}
          onSave={sketch.save}
          onClose={() => chooseTool(sketchFrom.current)}
        />
      )}
      {viewer && openPinAt && openNote && pinNotes && (
        <PinNoteCard
          key={openPinAt.n}
          viewer={viewer}
          point={openPinAt.point}
          note={openNote}
          onSave={(text) => pinNotes.save(openPinAt.n, text)}
          onResolve={() => {
            pinNotes.resolve(openPinAt.n)
            setOpenPin(null)
          }}
          onRemove={() => {
            pinNotes.remove(openPinAt.n)
            setOpenPin(null)
          }}
          onClose={() => setOpenPin(null)}
        />
      )}
      {viewer && draft && (
        <AnnotationCard
          key={`${draft.kind}-${draft.hash}-${draft.point.join(",")}`}
          viewer={viewer}
          draft={draft}
          offset={display ? partOffset(display, view, display.parts?.findIndex((p) => p.name === draft.part)) : [0, 0, 0]}
          n={nextPin}
          addLabel={copy?.add ?? t("加到消息", "Add to message")}
          onAdd={annotations.add}
          onCancel={annotations.cancel}
        />
      )}
    </Viewport>
  )
}


/** "3 parts", for the selection bar in English. */
const countParts = (n: number) => `${n} ${n === 1 ? "part" : "parts"}`

/**
 * The hover from a panel row, held a moment after the pointer leaves it, and
 * for as long as it rests on a dimension label: so the learner can travel from
 * the row to the label and click it.
 */
function useHeldHover(hover: Hover | null) {
  const [last, setLast] = React.useState<Hover | null>(hover)
  const [expired, setExpired] = React.useState(false)
  const [onLabel, setOnLabel] = React.useState(false)
  if (hover && (hover !== last || expired)) {
    setLast(hover)
    setExpired(false)
  }
  React.useEffect(() => {
    if (hover || onLabel) return
    const t = window.setTimeout(() => setExpired(true), 1200)
    return () => window.clearTimeout(t)
  }, [hover, onLabel])
  return { hover: hover ?? (expired ? null : last), setLabelPointed: setOnLabel, onLabel }
}

/** How long the pointer rests on a part or step before its dimensions show. */
const REST_MS = 120
/** How long they stay after it leaves (long enough to reach one of the labels). */
const LEAVE_MS = 350

/**
 * What the pointer rests on: it takes hold after `REST_MS` on the same thing, and lets go `LEAVE_MS` after the
 * pointer is off it, or at once when it moves to another thing. Held while the pointer is on a label.
 */
function useRested<T extends object>(pointer: T | null, on: boolean, hold: boolean): T | null {
  const [rested, setRested] = React.useState<T | null>(null)
  React.useEffect(() => {
    if (!on) {
      const t = window.setTimeout(() => setRested(null), 0)
      return () => window.clearTimeout(t)
    }
    if (!pointer) {
      if (hold) return
      const t = window.setTimeout(() => setRested(null), LEAVE_MS)
      return () => window.clearTimeout(t)
    }
    const t = window.setTimeout(() => setRested(pointer), REST_MS)
    return () => window.clearTimeout(t)
  }, [pointer, on, hold])
  // Resting on another thing than the pointer is on now: gone at once, not after a delay.
  if (!on || (pointer && JSON.stringify(rested) !== JSON.stringify(pointer))) return null
  return rested
}

type Target = { hash: number; point: V3 }

/** A click on a measured item takes it back; a third starts over. */
const toggled = (p: MeasureTarget[], t: MeasureTarget) => (p.some((x) => sameTarget(x, t)) ? p.filter((x) => !sameTarget(x, t)) : p.length >= 2 ? [t] : [...p, t])
/** What the ring on a snap point says it is. */
const SNAP_WORDS = { end: () => t("顶点", "Vertex"), mid: () => t("中点", "Midpoint"), centre: () => t("圆心", "Center") } as const
/** A length as measuring shows it: to 0.01 mm. */
const mm = (x: number) => String(Math.round(x * 100) / 100)

/** What measuring takes for the edge and the face under the pointer: the edge, with the face to mean in its place where the edge is only a fillet's tangent line. */
function askedTarget(edge: Target | null, face: Target | null): ShapeTarget {
  if (!edge) return { kind: "face", ...face! }
  return { kind: "edge", ...edge, ...(face && { orFace: face }) }
}

/** The model's own meshes that can be clicked: shown ones, and not a see-through reference body. */
const pickable = (root: THREE.Object3D | null) => root?.children.filter((c): c is THREE.Mesh => (c as THREE.Mesh).isMesh && c.visible && !c.userData.reference) ?? []

/** Prefer solid geometry behind transparent context; context remains selectable in empty space. */
function pickVisible(viewer: Viewer, e: { clientX: number; clientY: number }, meshes: THREE.Object3D[], cut: THREE.Plane | null) {
  const accept = (h: THREE.Intersection, ray: THREE.Ray) => (!cut || cut.distanceToPoint(h.point) >= -1e-6) && (!cut || !h.face || h.face.normal.dot(ray.direction) < 0)
  const solid = meshes.filter((m) => !m.userData.contextGhost)
  // Nothing see-through: the second look would find the same nothing.
  return viewer.pick(e, solid, false, accept) ?? (solid.length < meshes.length ? viewer.pick(e, meshes, false, accept) : null)
}

/**
 * The face under the pointer, and an edge within a few pixels of it that isn't hidden behind that face.
 * With a section on, what the plane cut away can't be picked, nor the back faces seen through the cut.
 */
function pickTargets(viewer: Viewer, d: DisplayData, meshes: THREE.Mesh[], e: PointerEvent, cut: THREE.Plane | null = null, view: PartsView = NO_PARTS_VIEW): { edge: Target | null; face: Target | null } {
  const kept = (p: THREE.Vector3) => !cut || cut.distanceToPoint(p) >= -1e-6
  const hit = pickVisible(viewer, e, meshes, cut)
  const edge = nearestEdge(viewer, d, e, e.pointerType === "touch" ? 14 : 8, hit ?? undefined, kept, view, hit ? groupAt(hit)?.part : undefined)
  return { edge, face: hit ? faceTarget(hit) : null }
}

function nearestEdge(viewer: Viewer, d: DisplayData, e: PointerEvent, maxPx: number, face?: THREE.Intersection, kept: (p: THREE.Vector3) => boolean = () => true, view: PartsView = NO_PARTS_VIEW, hitPart?: number) {
  const pts = d.edges
  if (!pts) return null
  const rect = viewer.renderer.domElement.getBoundingClientRect()
  const mx = e.clientX - rect.left
  const my = e.clientY - rect.top
  const a = new THREE.Vector3()
  const b = new THREE.Vector3()
  // Edges on the far side sit deeper than the face under the pointer (by more than a little, which grows
  // with how far off the face is: on a drawing as well, where every pick's ray starts far behind).
  const faceDistance = face?.distance
  const slack = face ? Math.max(0.5, face.point.distanceTo(viewer.camera.position) * 0.02) : Infinity
  let best: { hash: number; point: V3; px: number } | null = null
  for (const g of d.edgeGroups) {
    if (g.part !== undefined && (!partVisible(d, view, g.part) || (hitPart !== undefined && g.part !== hitPart))) continue
    const offset = new THREE.Vector3(...partOffset(d, view, g.part))
    for (let i = g.start; i + 1 < g.start + g.count; i += 2) {
      a.fromArray(pts, i * 3).add(offset)
      b.fromArray(pts, (i + 1) * 3).add(offset)
      const pa = viewer.project(a)
      const pb = viewer.project(b)
      if (pa.behind || pb.behind) continue
      const vx = pb.x - pa.x
      const vy = pb.y - pa.y
      const len2 = vx * vx + vy * vy
      const t = len2 > 0 ? Math.min(1, Math.max(0, ((mx - pa.x) * vx + (my - pa.y) * vy) / len2)) : 0
      const px = Math.hypot(pa.x + t * vx - mx, pa.y + t * vy - my)
      if (px > maxPx || (best && px >= best.px)) continue
      const p = a.clone().lerp(b, t)
      if (!kept(p)) continue
      if (faceDistance !== undefined && viewer.depthOf(p) > faceDistance + slack) continue
      best = { hash: g.hash, point: p.sub(offset).toArray() as V3, px }
    }
  }
  return best && { hash: best.hash, point: best.point }
}

/** The note card next to a fresh pick. Hidden while the camera moves, then placed again. */
function AnnotationCard({
  viewer,
  offset,
  draft,
  n,
  addLabel,
  onAdd,
  onCancel,
}: {
  viewer: Viewer
  offset: V3
  draft: PickInfo
  n: number
  addLabel: string
  onAdd: (note: string) => void
  onCancel: () => void
}) {
  const [note, setNote] = React.useState("")
  const [moving, setMoving] = React.useState(false)
  const [place, setPlace] = React.useState(0)
  const anchor = React.useRef({ getBoundingClientRect: () => new DOMRect() })

  // Re-anchor to the pick whenever the view settles (and for a new pick).
  React.useLayoutEffect(() => {
    const p = viewer.project(new THREE.Vector3(...draft.point).add(new THREE.Vector3(...offset)))
    const r = viewer.renderer.domElement.getBoundingClientRect()
    anchor.current = { getBoundingClientRect: () => new DOMRect(r.left + p.x, r.top + p.y, 0, 0) }
  }, [viewer, draft, place, offset])

  React.useEffect(() => {
    const start = () => setMoving(true)
    const end = () => {
      setMoving(false)
      setPlace((k) => k + 1)
    }
    viewer.controls.addEventListener("start", start)
    viewer.controls.addEventListener("end", end)
    return () => {
      viewer.controls.removeEventListener("start", start)
      viewer.controls.removeEventListener("end", end)
    }
  }, [viewer])

  const add = () => onAdd(note)
  // Beside the pin on wide screens; below it on a phone, where there's no room to the side.
  const [narrow] = React.useState(() => window.matchMedia("(max-width: 640px)").matches)
  return (
    <Popover open={!moving} onOpenChange={(open) => !open && onCancel()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        key={`${draft.hash}-${place}`}
        side={narrow ? "bottom" : "right"}
        align={narrow ? "center" : "start"}
        sideOffset={16}
        className="w-80 max-w-[calc(100vw-1rem)]"
        aria-label={t(`备注 ${circled(n)}`, `Note ${circled(n)}`)}
        // Clicks on the model pick something else or drag the camera; they don't dismiss the card.
        onInteractOutside={(e) => {
          if (viewer.renderer.domElement.contains(e.target as Node)) e.preventDefault()
        }}
      >
        <div className="text-body font-medium">
          {circled(n)} {draft.kind === "face" ? t("面", "Face") : t("边", "Edge")} · {draft.what}
        </div>
        <div className="mt-0.5 text-small text-muted-foreground">
          {draft.where} · {draft.facts}
        </div>
        <Textarea
          className="mt-3 field-sizing-fixed resize-none overflow-y-auto"
          rows={3}
          value={note}
          placeholder={draft.kind === "face" ? t("这里想怎么改？例如：开一个 ⌀8 的通孔", "What should change here? e.g. a ⌀8 through hole") : t("这条边想怎么改？例如：倒 R3 圆角", "What should change on this edge? e.g. an R3 fillet")}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              add()
            }
          }}
          aria-label={t("备注内容", "Note text")}
        />
        <div className="mt-3 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={onCancel}>
            {t("取消", "Cancel")}
          </Button>
          <Button size="sm" variant="primary" onClick={add}>
            {addLabel}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
