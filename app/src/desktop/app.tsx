import * as React from "react"
import { Boxes, CircleAlert, History, MousePointerClick, Sparkles, X } from "lucide-react"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button, IconButton } from "@/components/ui/button"
import { Kbd } from "@/components/ui/kbd"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { selectGroup, wholeNames, wholeOf } from "@/studio/part-selection"
import { NO_PARTS_VIEW, type Hover, type PartsView } from "@/studio/scene"
import { CodePanel, ParamsPanel } from "@/studio/ui/side-panels"
import { DrawingSheet } from "@/studio/ui/drawing-sheet"
import { DESKTOP_WORDS, WordsContext } from "@/studio/ui/host-words"
import { StudioViewport, type ViewCamera } from "@/studio/ui/studio-viewport"
import { TreeOverlay } from "@/studio/ui/tree-overlay"
import { AssemblyTimeline } from "@/studio/ui/assembly-timeline"
import { useReselect } from "@/studio/use-reselect"
import { turnery, watchCalls } from "./bridge"
import { renderLook } from "./look-render"
import type { DocState, PickRequest, ShowRequest, Snapshot, VersionPreview } from "./core/protocol"
import { useDesktopNotes, useDesktopStudio, useEngine, type Compose } from "./use-desktop"
import { useSelectionSize } from "./use-sizes"
import { AssistantProvider } from "./use-assistant"
import { AssistantPanel } from "./ui/assistant-panel"
import { StatusBar, type StatusTarget } from "./ui/status-bar"
import { AgentSetupDialog } from "./ui/agent-setup"
import { UpdateDialogs } from "./ui/required-update"
import { AddPartMenu } from "./ui/assembly"
import { LibraryUpdateDialog } from "./ui/library-update-dialog"
import type { LibraryStatus } from "./core/library"
import { assemblyInstances, openTarget, previewBlock } from "./open-target"
import { renamedPart } from "./core/rename"
import { arrive, moveVisits, movesOf, renameVisits, type Renaming, type Visit, type Visits } from "./visits"
import { ago, fileStem, useNow } from "./ui/words"
import { NoteComposer } from "./ui/note-composer"
import { PartsSidebar, type Instance, type Structure } from "./ui/parts-sidebar"
import { RightPanel, type PanelTab } from "./ui/right-panel"
import { usePanels } from "./panels"
import { setPartLook } from "@/studio/appearance"
import type { SketchHost } from "@/studio/region"
import { ActivityPanel, NotesPanel } from "./ui/side-panels"
import { restoreVersion } from "./ui/version-actions"
import { VersionsSection } from "./ui/versions-panel"
import { isVersionPath } from "./core/history-port"
import { TitleBar } from "./ui/title-bar"
import { ChatFollowsProject } from "./ui/start-chat"
import { ProjectStart, Welcome } from "./ui/welcome"
import { SpacesHost } from "./ui/spaces"
import { openSpaces, SHOW_CHAT } from "./ui/spaces-state"
import { ModelLoading } from "./ui/model-loading"

/** A note pinned on a face or an edge (not one about the whole part). */

const NONE: string[] = []
const NO_FILES: ReadonlySet<string> = new Set()

const editing = () => {
  const el = document.activeElement as HTMLElement | null
  return Boolean(el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))
}

export function DesktopApp() {
  const { snapshot, doc, pick, show, setShow } = useEngine()
  const studio = useDesktopStudio(doc, snapshot)
  const notes = useDesktopNotes(studio, doc, pick)
  const reselect = useReselect(studio)
  const [partsView, setPartsView] = React.useState<PartsView>(NO_PARTS_VIEW)
  /** An assembly step shown on its timeline: its view, over the person's own (which comes back after). */
  const [stage, setStage] = React.useState<PartsView | null>(null)
  const [treeHover, setTreeHover] = React.useState<Hover | null>(null)
  const [stepSlot, setStepSlot] = React.useState<HTMLDivElement | null>(null)
  const [setupOpen, setSetupOpen] = React.useState(false)
  /** The tab chosen last (never 「详情」, which comes and goes with the selection). The conversation first. */
  const [tab, setTab] = React.useState<Exclude<PanelTab, "details">>("chat")
  const panels = usePanels()
  const history = useHistory(doc, snapshot?.project?.root ?? null)
  /** Where the camera was left in each file, for coming back to it (the view closes while a file loads). */
  const [cameras] = React.useState(() => new Map<string, ViewCamera>())
  const agentSeen = useAgentSeen(snapshot)
  /** 「工程图」 over the 3D view; parameters stay editable beside it. */
  const [sheet, setSheet] = React.useState(false)

  // The agent's `look`: render the views it asked for, from the mesh the engine sent.
  React.useEffect(() => turnery.onLook(async (req) => renderLook(req)), [])
  // What 检查更新… found.
  React.useEffect(() => turnery.onNotice((n) => void (n.tone === "error" ? notify.error(n.text) : notify[n.tone](n.text))), [])

  // Menu items and shortcuts: ⌘Z undoes typing in a field, otherwise the last change to the part.
  const path = doc?.path
  const menuRef = React.useRef({ toggleLeft: panels.toggleLeft, toggleRight: () => panels.toggleRight(), back: history.back, forward: history.forward })
  React.useEffect(() => {
    menuRef.current = { toggleLeft: panels.toggleLeft, toggleRight: () => panels.toggleRight(), back: history.back, forward: history.forward }
  })
  React.useEffect(
    () =>
      turnery.onMenu((action) => {
        if (action === "agent-setup") return setSetupOpen(true)
        if (action === "spaces") return openSpaces()
        if (action === "upload-space") return openSpaces("upload")
        // 查看更新内容…: WhatsNew, next to the Toaster, opens it.
        if (action === "whats-new") return
        if (action === "toggle-left") return menuRef.current.toggleLeft()
        if (action === "toggle-right") return menuRef.current.toggleRight()
        if (action === "back") return menuRef.current.back?.()
        if (action === "forward") return menuRef.current.forward?.()
        if (editing()) return void document.execCommand(action)
        if (path) void turnery.call(action, {}, path).then((r) => !r.ok && notify(r.text.replace(/^✗ /, "")))
      }),
    [path],
  )

  // The agent points something out: a feature lights up like a hover in the tree; faces or edges like a note.
  // Its highlight goes when it's cleared or replaced (only the one it set: the person's own stays).
  const { setFocus } = notes
  const shownByAgent = React.useRef(false)
  React.useEffect(() => {
    if (show && show.path === path && show.hashes?.length && show.kind) {
      setFocus({ kind: show.kind, hashes: show.hashes })
      shownByAgent.current = true
    } else if (shownByAgent.current) {
      setFocus(null)
      shownByAgent.current = false
    }
  }, [show, path, setFocus])
  const agentHover: Hover | null = show?.feature && show.path === path ? { ids: [show.feature], label: show.label ?? t("agent 指的特征", "Feature the agent points to") } : null
  const clearShow = () => setShow(null)
  // A pick request is answered only on the part it asks about.
  const pickHere = pick && pick.path === path ? pick : null

  const [annotation, setAnnotation] = React.useState(false)
  // `piece`: only the piece pointed at (⌥, or its row in 「结构」), not the whole part it was split from.
  const [pointed, setPointed] = React.useState<{ path?: string; id: string | null; part?: string; piece?: boolean } | null>(null)
  const [selected, setSelected] = React.useState<{ path?: string; id: string | null; parts: string[] } | null>(null)
  // Each file keeps what was hidden, isolated, pulled apart and selected while another one is open.
  const [kept, setKept] = React.useState<Record<string, { view: PartsView; selected: { id: string | null; parts: string[] } | null }>>({})
  const [partsPath, setPartsPath] = React.useState(doc?.path)
  if (partsPath !== doc?.path) {
    if (partsPath) setKept((k) => ({ ...k, [partsPath]: { view: partsView, selected: selected?.path === partsPath ? { id: selected.id, parts: selected.parts } : null } }))
    setPartsPath(doc?.path)
    const back = doc?.path ? kept[doc.path] : undefined
    setPartsView(back?.view ?? NO_PARTS_VIEW)
    if (back?.selected && doc) setSelected({ path: doc.path, ...back.selected })
  }
  const pointedFeature = pointed?.path === path ? pointed?.id : null
  const selectedNames = selected && selected.path === path ? selected.parts : NONE
  // The same list while the selection and the model stay the same: the view repaints only when it changes.
  const selectedParts = React.useMemo(() => {
    const at = new Map(studio.display?.parts?.map((p, i) => [p.name, i]))
    return selectedNames.flatMap((name) => (at.has(name) ? [at.get(name)!] : []))
  }, [selectedNames, studio.display])
  const selectedFeature = selected && selected.path === path ? (selectedParts.length ? studio.display?.groups.find((g) => g.part === selectedParts.at(-1))?.origin ?? null : selected.parts.length ? null : selected.id) : null
  // How big the selection is, for the status bar: asked once per file, version and selection.
  const selectionSize = useSelectionSize(path, studio.display, selectedNames, Boolean(selected && selected.path === path && selected.id), Boolean(doc) && !studio.rollback)
  const pointedPart = pointed?.part && pointed.path === path ? studio.display?.parts?.findIndex((p) => p.name === pointed.part) : undefined
  const [locateStep, setLocateStep] = React.useState<{ id: string; request: number } | null>(null)
  // A step or part selected: its details are a tab, brought to the front; closing them goes back to `tab`.
  const [details, setDetails] = React.useState<string | null>(null)
  const [detailsFront, setDetailsFront] = React.useState(false)
  const onDetails = React.useCallback((id: string | null) => {
    setDetails(id)
    setDetailsFront(Boolean(id))
  }, [])
  const chooseTab = (t: PanelTab) => {
    setDetailsFront(t === "details")
    if (t !== "details") setTab(t)
  }
  const pointFeature = React.useCallback((id: string | null, part?: number, piece = false) => {
    const name = part === undefined ? undefined : studio.display?.parts?.[part]?.name
    setPointed((p) => p?.id === id && p.path === path && p.part === name && Boolean(p.piece) === piece ? p : { path, id, part: name, piece })
  }, [path, studio.display])
  // A click in the view takes the whole part: every piece it was split into. `piece`: just that one.
  const selectFeature = React.useCallback((id: string | null, part?: number, additive = false, piece = false) => {
    if (!id && additive) return
    const all = studio.display?.parts ?? []
    const indices = part === undefined || !all[part] ? [] : piece ? [part] : wholeOf(all, part)
    const group = indices.map((i) => all[i].name)
    setSelected((p) => {
      const names = group.length ? selectGroup(p && p.path === path ? p.parts : [], group, additive) : []
      return { path, id: group.length ? (names.length ? id : null) : id, parts: names }
    })
    if (indices.length) setPartsView((v) => {
      if (!indices.some((i) => v.hidden.has(i))) return v
      const hidden = new Set(v.hidden)
      for (const i of indices) hidden.delete(i)
      return { ...v, hidden }
    })
  }, [path, studio.display])
  const selectionHover = pointedFeature
  const pointedPiece = pointed?.piece
  const display = studio.display
  // What lights up under the pointer is what a click would select.
  const pieces = display?.parts
  const faces = display?.groups
  const hoverFaces = React.useMemo(() => {
    if (pointedPart === undefined || pointedPart < 0 || !pieces || !faces) return undefined
    const lit = new Set(pointedPiece ? [pointedPart] : wholeOf(pieces, pointedPart))
    return faces.filter((g) => g.part !== undefined && lit.has(g.part)).map((g) => g.hash)
  }, [pointedPart, pointedPiece, pieces, faces])
  const ownHover = React.useMemo<Hover | null>(() => (selectionHover ? { ids: [selectionHover], feature: selectionHover, label: t("零件或步骤", "Part or step"), faces: hoverFaces, model: true } : null), [selectionHover, hoverFaces])
  const modelHover = ownHover ?? agentHover
  const tree = studio.tree
  // Components copied from the component library, and which of them the library has a newer version of.
  const [status, setStatus] = React.useState<{ path: string; rev: number; files: ReadonlySet<string> } | null>(null)
  const [updating, setUpdating] = React.useState<{ path: string; part: Instance } | null>(null)
  const [libraryTick, setLibraryTick] = React.useState(0)
  const hasLibrary = Boolean(snapshot?.library)
  const assembly = doc?.kind === "assembly" && !doc.context
  const [presented, setPresented] = React.useState<unknown>(null)
  const exact = !!display && !display.provisional && presented === display && !snapshot?.loading && !doc?.error
  const preview = !!display?.provisional
  const canSwitch = preview && presented === display && doc?.preview && !doc.error && !isVersionPath(doc.path) && snapshot?.loading?.path === doc.path && snapshot.loading.cancellable && snapshot.loading.switchable
  // The library check is about the current, loaded assembly, never a speculative open.
  const libraryAssembly = hasLibrary && assembly && exact ? doc.path : null
  React.useEffect(() => {
    const bump = () => setLibraryTick((n) => n + 1)
    window.addEventListener("focus", bump)
    return () => window.removeEventListener("focus", bump)
  }, [])
  const libraryRev = doc?.rev
  const outdatedFiles = status && status.path === libraryAssembly && status.rev === libraryRev ? status.files : NO_FILES
  if (status && status.path !== libraryAssembly) setStatus(null)
  if (updating && updating.path !== path) setUpdating(null)
  React.useEffect(() => {
    if (!libraryAssembly || libraryRev === undefined) return
    let alive = true
    void turnery.call("library_status", {}, libraryAssembly).then((r) => {
      if (!alive || !r.ok) return
      const items = (JSON.parse(r.text) as LibraryStatus).items.filter((i) => i.outdated).map((i) => i.file)
      setStatus({ path: libraryAssembly, rev: libraryRev, files: new Set(items) })
    })
    return () => {
      alive = false
    }
  }, [libraryAssembly, libraryRev, libraryTick])
  const assemblyParts = React.useMemo(() => assemblyInstances(display, tree, outdatedFiles), [display, tree, outdatedFiles])
  // Every entry point uses the same decision. Never use an index from a previous scene.
  const blocked = (p: Instance) => {
    if (!doc || assemblyParts[p.index] !== p || (!exact && !canSwitch)) return t("等待装配就绪", "Wait for the assembly to finish loading")
    return (preview && previewBlock(p)) || openTarget(doc, p.file).reason
  }
  const openInstance = (p: Instance, inPlace = false) => {
    if (!doc || !assembly || (inPlace && !exact)) return
    const reason = blocked(p)
    if (reason) return notify(reason)
    void openPart(doc, p.file, inPlace)
  }
  const indexOf = (name: string) => display?.parts?.findIndex((p) => p.name === name) ?? -1
  const isolated = new Set(partsView.focus?.mode === "isolate" ? partsView.focus.parts.map(indexOf).filter((i) => i >= 0) : [])
  const bodies = React.useMemo<Instance[]>(() => (!assembly && display?.parts && display.parts.length > 1 ? display.parts.map((p, index) => ({ name: p.name, index, id: display.groups.find((g) => g.part === index)?.origin ?? "", file: "", look: p.look, body: true })) : []), [assembly, display])
  const structure: Structure | null = !doc
    ? null
    : {
        kind: assembly ? "assembly" : "part",
        items: assembly ? assemblyParts : bodies,
        hidden: partsView.hidden,
        isolated,
        onToggleHidden: (p) => {
          const hidden = new Set(partsView.hidden)
          if (hidden.has(p.index)) hidden.delete(p.index)
          else hidden.add(p.index)
          setPartsView({ ...partsView, hidden })
        },
        onSetHidden: (items, hide) => {
          const hidden = new Set(partsView.hidden)
          for (const p of items) {
            if (hide) hidden.add(p.index)
            else hidden.delete(p.index)
          }
          setPartsView({ ...partsView, hidden })
        },
        onNote: exact ? (p) => noteOnParts([p.name]) : undefined,
        onIsolate: (p) => {
          const alone = partsView.focus?.mode === "isolate" && partsView.focus.parts.length === 1 && partsView.focus.parts[0] === p.name
          setPartsView({ ...partsView, focus: alone ? undefined : { parts: [p.name], mode: "isolate" } })
        },
        ...(assembly
          ? {
              canOpen: (p: Instance) => blocked(p) ?? true,
              onOpen: (p: Instance) => openInstance(p),
            }
          : {}),
        ...(assembly && exact
          ? {
              onEditInPlace: (p: Instance) => openInstance(p, true),
              onRename: async (p: Instance, name: string) => {
                const before = componentOf(p.name, assemblyParts.map((x) => x.name))
                const r = await turnery.call("rename_part", { id: p.id, name }, doc.path)
                if (!r.ok) {
                  notify.error(r.text.replace(/^✗ /, ""))
                  return false
                }
                // What is isolated, moved and selected here goes by the parts' names: they follow.
                const to = (n: string) => renamedPart(n, before, name.trim())
                setPartsView((v) => ({
                  ...v,
                  ...(v.focus ? { focus: { ...v.focus, parts: v.focus.parts.map(to) } } : {}),
                  ...(v.moved ? { moved: Object.fromEntries(Object.entries(v.moved).map(([n, m]) => [to(n), m])) } : {}),
                }))
                setSelected((s) => (s && s.path === doc.path ? { ...s, parts: s.parts.map(to) } : s))
                return true
              },
              onUpdate: (p: Instance) => setUpdating({ path: doc.path, part: p }),
              add: <AddPartMenu doc={doc} library={hasLibrary} />,
            }
          : {}),
      }
  // Open the part under the pointer (double-click) or the one selected (↵): its own file, as from the files list.
  const openPartAt = (index: number, inPlace = false) => {
    const p = assemblyParts[index]
    if (p) openInstance(p, inPlace)
  }
  /** Framing (R) and drawing (P) a note: kept like any other, with the area and its picture. */
  const sketchHost: SketchHost = {
    save: async (pick, text) => {
      const { point, part, parts, origins, image, ...rest } = pick
      const ok = await notes.addPartNote(text, { point, ...(part ? { part } : {}), region: { ...rest, parts, origins, ...(image ? { image } : {}) } })
      if (ok) chooseTab("notes")
      return ok
    },
  }
  /** A note about whole parts (by name): pinned at their middle, on the part when there's one. */
  const noteOnParts = (names: string[]) => {
    const ps = names.map((name) => display?.parts?.find((p) => p.name === name)).filter((p) => !!p)
    if (!ps.length) return
    const point = [0, 1, 2].map((k) => ps.reduce((a, p) => a + p.center[k], 0) / ps.length) as [number, number, number]
    notes.setCompose({ text: "", about: { parts: ps.map((p) => p.name), point, ...(ps.length === 1 ? { part: ps[0].name } : {}) } })
  }
  // One component of the assembly selected (all of it, or some of its pieces): it can be opened.
  const picked = assembly ? assemblyParts.filter((x) => selectedParts.includes(x.index)) : []
  const one = picked.length && picked.every((x) => x.id === picked[0].id && x.file === picked[0].file) ? picked[0] : undefined
  const why = !assembly ? null : picked.length && !one ? t("一次打开一个零件", "Open one part at a time") : one ? (blocked(one) ?? null) : null
  const noteButton = exact && (
    <Button size="sm" variant="ghost" title={t("给选中的零件写一条备注", "Write a note on the selected parts")} onClick={() => noteOnParts(selectedNames)}>
      {t("备注", "Note")}
      <Kbd>C</Kbd>
    </Button>
  )
  const selectionActions = !doc ? null : !assembly ? noteButton : (
    <>
      {noteButton}
      <Button size="sm" variant="ghost" title={why ?? t("单独打开它的零件文件（也可以双击零件）", "Open its part file on its own (or double-click the part)")} disabled={Boolean(why) || !one} onClick={() => one && openInstance(one)}>
        {t("打开零件", "Open part")}
        <Kbd>↵</Kbd>
      </Button>
      {exact && <Button size="sm" variant="ghost" title={why ?? t("在装配里改它，其余零件留在周围", "Edit it in the assembly, with the other parts around it")} disabled={Boolean(why) || !one} onClick={() => one && openInstance(one, true)}>
        {t("在装配里改", "Edit in assembly")}
        <Kbd>⇧↵</Kbd>
      </Button>}
    </>
  )
  // Something was handed to the agent in the chat (a conflict to merge): the chat comes to the front.
  React.useEffect(() => {
    const on = () => {
      panels.toggleRight(true)
      setDetailsFront(false)
      setTab("chat")
    }
    window.addEventListener(SHOW_CHAT, on)
    return () => window.removeEventListener(SHOW_CHAT, on)
  }, [panels])
  const goStatus = (to: StatusTarget) => {
    if (to === "setup") return setSetupOpen(true)
    panels.toggleRight(true)
    if (to === "failed") {
      const i = doc?.report?.features.findIndex((f) => f.state === "error") ?? -1
      const id = i >= 0 ? doc?.tree.features[i]?.id : undefined
      if (id) selectFeature(id)
      return
    }
    chooseTab(to)
  }
  const hasSidebar = Boolean(doc || snapshot?.project || snapshot?.parts.length || snapshot?.loading)
  /** Without an open file the conversation is the panel's only tab. */
  const panelTab: PanelTab = !doc ? "chat" : details && detailsFront ? "details" : tab
  const restoring = !!(studio.display?.mesh && studio.display.provisional && presented === studio.display && !doc?.error && snapshot?.kernel.phase !== "error" && !snapshot?.loading?.rebuild && (!snapshot?.loading || snapshot.loading.path === doc?.path))
  const cancel = snapshot?.loading?.cancellable ? () => void turnery.cancelLoad() : undefined
  const loading = snapshot?.loading ?? (doc && !doc.error && snapshot?.kernel.phase !== "error" && (!studio.display || studio.display.provisional || presented !== studio.display) ? { path: doc.path, name: doc.name, startedAt: 0, progress: { stage: "mesh" as const, completed: 0, total: 1 } } : null)
  /** Nothing open and nothing on its way: the welcome page. */
  const welcome = !doc && !loading && !snapshot?.project
  return (
    <WordsContext.Provider value={DESKTOP_WORDS}>
    <AssistantProvider project={snapshot?.project?.root ?? null} part={doc?.path ?? null}>
    <ChatFollowsProject project={snapshot?.project?.root ?? null} />
    <div className="flex h-dvh overflow-hidden bg-background">
      {/* The start page is just the start page: the sidebar comes with a project or an open file. It runs the
          window's full height, the brand and the traffic lights at its top; the bars sit beside it. */}
      {hasSidebar && panels.panels.left.open && (
          <PartsSidebar
            snapshot={snapshot}
            width={panels.widths.left}
            panels={panels.panels}
            onPanels={panels.update}
            onCollapse={panels.toggleLeft}
            structure={structure}
            selected={selectedNames}
            onSelect={(p, additive) => selectFeature(p.id || null, p.index, additive, true)}
            onPoint={(p) => pointFeature(p?.id || null, p?.index, true)}
            onLook={!exact ? undefined : async (parts, change, here) => {
              if (!assembly) {
                const err = await studio.editTree((t) => setPartLook(t, parts, change))
                if (err) notify.error(err)
                return
              }
              const r = await turnery.call("set_appearance", { parts, ...change, ...(here ? { where: "assembly" } : {}) }, path ?? undefined)
              if (!r.ok) notify.error(r.text.replace(/^✗ /, ""))
            }}
            onRenameFile={async (file, name) => {
              const base = baseOf(file)
              const was = fileStem(file)
              const now = `${file.slice(0, file.length - base.length)}${name.trim()}${base.slice(was.length)}`
              const rename = (path: string, to: string) => async () => {
                const r = await turnery.call("rename_file", { path, name: to })
                if (!r.ok) notify.error(r.text.replace(/^✗ /, ""))
                return r.ok
              }
              const ok = await history.renaming(file, now, rename(file, name))
              if (ok) notify.undo(t(`已改名为「${name.trim()}」`, `Renamed to “${name.trim()}”`), () => void history.renaming(now, file, rename(now, was)))
              return ok
            }}
          />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
      <TitleBar
        snapshot={snapshot}
        doc={doc}
        onSetup={() => setSetupOpen(true)}
        // The welcome page has its own 「接入 Agent」 in the middle.
        setup={!agentSeen && !welcome}
        sidebar={hasSidebar ? panels.panels.left.open : null}
        onSidebar={panels.toggleLeft}
      />
      <main className="relative min-h-0 min-w-0 flex-1" data-testid="model-viewport" data-document={path} data-pointed-part={pointed?.path === path ? pointed?.part ?? "" : ""} data-presented={Boolean(studio.display && presented === studio.display)} data-geometry-state={!studio.display ? "loading" : studio.display.provisional ? "preview" : "ready"}>
        {doc ? (
          <>
            <StudioViewport
              studio={studio}
              annotation={!preview && (annotation || Boolean(pickHere))}
              onAnnotation={preview ? undefined : setAnnotation}
              onPointFeature={pointFeature}
              onSelectFeature={selectFeature}
              onPresented={setPresented}
              selectedParts={selectedParts}
              // An assembly has no timeline to find the step in: its parts are in 「结构」.
              onLocateStep={selectedFeature && !assembly ? () => setLocateStep((r) => ({ id: selectedFeature, request: (r?.request ?? 0) + 1 })) : undefined}
              hover={treeHover ?? modelHover}
              annotations={notes}
              busy={Boolean(loading)}
              copy={{
                add: pickHere ? t("就是这里", "This one") : t("记下备注", "Save note"),
                next: notes.nextPin,
                busy: t("模型还在加载，加载完才能选面和备注", "The model is still loading. You can pick faces and add notes once it’s loaded."),
              }}
              reselect={reselect}
              parts={stage ?? partsView}
              onParts={stage ? undefined : setPartsView}
              selectionActions={selectionActions}
              sketch={exact ? sketchHost : undefined}
              onNoteSelection={exact ? () => noteOnParts(selectedNames) : undefined}
              pinNotes={notes.pinNotes}
              onSaveFigure={async (figure) => void (await turnery.saveFigure(figure))}
              onOpenPart={assembly ? openPartAt : undefined}
              keys={DESKTOP_KEYS}
              active={!sheet}
              viewKey={doc.path}
              cameras={cameras}
            />
            <TreeOverlay
              key={doc?.path}
              studio={studio}
              busy={Boolean(loading)}
              onHover={setTreeHover}
              selectedFeature={selectedFeature}
              locateStep={locateStep}
              onSelectFeature={selectFeature}
              reselect={reselect}
              annotations={preview ? undefined : notes}
              parts={partsView}
              onParts={setPartsView}
              partsList={false}
              looks={!assembly}
              timeline={!assembly}
              onDetails={onDetails}
              detailsIn={stepSlot}
            />
            {assembly && <AssemblyTimeline key={doc.path} studio={studio} onHover={setTreeHover} onView={setStage} busy={Boolean(loading)} />}
            {sheet && (
              <div className="absolute inset-0 z-(--z-bench-cover) bg-background">
                <DrawingSheet studio={studio} title={doc.name} />
              </div>
            )}
          </>
        ) : (
          welcome ? <Welcome onSetup={() => setSetupOpen(true)} /> : !loading && snapshot?.project && <ProjectStart name={snapshot.project.name} />
        )}
        {/* Loading and recomputing sit at the top with the agent's banners, out of the model's way. */}
        <div className="pointer-events-none absolute inset-x-0 top-3 z-(--z-bench-cover) flex flex-col items-center gap-2 pr-80 pl-16">
          {loading && !restoring && <ModelLoading load={loading} visible={Boolean(doc?.path === loading.path && studio.display?.mesh)} onCancel={cancel} />}
          {doc && (
            <>
              {snapshot?.history?.preview && isVersionPath(doc.path) && <VersionBanner preview={snapshot.history.preview} />}
              {pick && <PickBanner request={pick} elsewhere={pick.path !== path} />}
              {show && show.path === path && !pick && <ShowBanner request={show} onClose={clearShow} />}
              {doc.report?.checksError && <Banner tone="warning" icon={<Boxes />}>
                  {t(`装配核对失败：${doc.report.checksError}`, `Assembly checks failed: ${doc.report.checksError}`)}
                </Banner>}
              {doc.error && (
                <Banner tone="danger" icon={<CircleAlert />}>
                  {doc.error}
                </Banner>
              )}
            </>
          )}
        </div>
      </main>
      <StatusBar restoring={restoring} onCancel={cancel} snapshot={snapshot} doc={doc} pick={pick} size={selectionSize} onGo={goStatus} agentSeen={agentSeen} sheet={sheet && Boolean(doc)} onSheet={setSheet} />
      </div>
      {/* The right panel runs the window's full height too, like the sidebar; the bars stay over the model. */}
      {hasSidebar && (
        <RightPanel
          open={panels.panels.right.open}
          width={panels.widths.right}
          onWidth={(w, save) => panels.update((p) => ({ ...p, right: { ...p.right, w } }), save)}
          onOpen={panels.toggleRight}
          tab={panelTab}
          onTab={chooseTab}
          details={Boolean(details)}
          openNotes={doc?.notes.filter((n) => n.status === "open").length ?? 0}
          checksFailing={doc?.report?.checks?.filter((c) => !c.invalid && !c.pass).length ?? 0}
          slot={setStepSlot}
        >
          {{
            chat: <AssistantPanel notes={doc && { list: doc.notes.filter((n) => n.status === "open"), file: doc.name, onShow: () => chooseTab("notes") }} />,
            ...(doc && {
              notes: <NotesPanel doc={doc} onLocate={notes.locateNote} onWrite={() => notes.setCompose({ text: "" })} />,
              activity: <ActivityPanel doc={doc} versions={snapshot?.history && snapshot.project ? <VersionsSection snapshot={snapshot} file={inProject(snapshot.project.root, doc.path)} /> : undefined} />,
              params: <ParamsPanel studio={studio} onHover={setTreeHover} annotations={preview ? undefined : notes} />,
              code: <CodePanel studio={studio} />,
            }),
          }}
        </RightPanel>
      )}
      <AgentSetupDialog open={setupOpen} onOpenChange={setSetupOpen} />
      <SpacesHost project={snapshot?.project ? { root: snapshot.project.root, name: snapshot.project.name, space: Boolean(snapshot.space) } : null} />
      {updating && updating.path === libraryAssembly && doc && (
        <LibraryUpdateDialog
          assembly={doc.path}
          file={updating.part.file}
          name={updating.part.name}
          onClose={() => {
            setUpdating(null)
            setLibraryTick((n) => n + 1)
          }}
        />
      )}
      {/* An update being installed, or one this version must take: over everything until Turnery restarts. */}
      <UpdateDialogs />
      <NoteComposer
        text={notes.compose?.text ?? null}
        about={notes.compose ? composeAbout(notes.compose, doc?.kind === "assembly" ? t("装配", "assembly") : t("零件", "part"), display?.parts ?? []) : ""}
        onClose={() => notes.setCompose(null)}
        onSave={async (text) => {
          if (!(await notes.addPartNote(text, notes.compose?.about))) return false
          notes.setCompose(null)
          chooseTab("notes")
          return true
        }}
      />
    </div>
    </AssistantProvider>
    </WordsContext.Provider>
  )
}

/** `keep`: the text keeps its width (a short label beside several buttons) instead of wrapping. */
function Banner({ tone, icon, children, action, keep }: { tone: "info" | "warning" | "danger"; icon: React.ReactNode; children: React.ReactNode; action?: React.ReactNode; keep?: boolean }) {
  const color = { info: "border-info/40", warning: "border-warning/50", danger: "border-destructive/40" }[tone]
  const iconColor = { info: "text-info", warning: "text-warning", danger: "text-destructive" }[tone]
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={`pointer-events-auto flex max-w-xl items-center gap-2.5 rounded-lg border bg-background py-1.5 pr-1.5 pl-3 shadow-popover ${color}`}>
      <span className={`shrink-0 [&_svg]:size-4 ${iconColor}`}>{icon}</span>
      <span className={`${keep ? "shrink-0" : "min-w-0 flex-1"} text-body`}>{children}</span>
      {action}
    </div>
  )
}

/** The agent is waiting for a click: say what it asked, and let the person decline. */
function PickBanner({ request, elsewhere }: { request: PickRequest; elsewhere: boolean }) {
  const what = request.kind === "face" ? t("一个面", "a face") : request.kind === "edge" ? t("一条边", "an edge") : t("一个面或一条边", "a face or an edge")
  const part = request.path.split(/[\\/]/).pop()
  return (
    <Banner
      tone="warning"
      icon={<MousePointerClick />}
      action={
        <>
          {elsewhere && (
            <Button size="sm" variant="secondary" onClick={() => void turnery.call("open_part", { path: request.path })}>
              {t(`切到 ${part}`, `Switch to ${part}`)}
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => void turnery.answerPick(request.id, null)}>
            {t("不点了", "Skip")}
          </Button>
        </>
      }
    >
      <span className="font-medium">{t(`agent 请你${elsewhere ? `在 ${part} 上` : ""}点${what}：`, `The agent asks you to click ${what}${elsewhere ? ` on ${part}` : ""}: `)}</span>
      {request.prompt}
    </Banner>
  )
}

/** An old version is on show (read-only): how long ago it was, how it differs from now, and the way back or forward. */
function VersionBanner({ preview }: { preview: VersionPreview }) {
  const now = useNow()
  return (
    <Banner
      tone="info"
      icon={<History />}
      keep
      action={
        <>
          {preview.diff.length > 0 && (
            <Popover>
              <PopoverTrigger asChild>
                <Button size="sm" variant="ghost">
                  {t("和现在的差别", "Differences from now")}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="max-h-80 w-96 overflow-y-auto">
                <ul className="flex flex-col gap-1.5 text-body">
                  {preview.diff.map((line) => (
                    <li key={line} className="break-words">
                      {line}
                    </li>
                  ))}
                </ul>
              </PopoverContent>
            </Popover>
          )}
          <Button size="sm" variant="secondary" onClick={() => void turnery.call("leave_preview", {})}>
            {t("回到现在", "Back to now")}
          </Button>
          <Button size="sm" variant="primary" onClick={() => void restoreVersion(preview.id)}>
            {t("恢复这一版", "Restore this version")}
          </Button>
        </>
      }
    >
      {t(`正在看 ${ago(preview.at, now)}的版本（只读）`, `Looking at the version from ${ago(preview.at, now)} (read-only)`)}
    </Banner>
  )
}

/** `path` relative to the project folder, null when it isn't inside it (or is a version being looked at). */
function inProject(root: string, path: string) {
  return path.startsWith(`${root}/`) && !isVersionPath(path) ? path.slice(root.length + 1) : null
}

function ShowBanner({ request, onClose }: { request: ShowRequest; onClose: () => void }) {
  return (
    <Banner
      tone="info"
      icon={<Sparkles />}
      action={
        <IconButton label={t("取消高亮", "Clear highlight")} size="icon-sm" onClick={onClose}>
          <X />
        </IconButton>
      }
    >
      <span className="font-medium">{t("agent 指给你看：", "The agent shows you: ")}</span>
      {request.label ??
        (request.hashes
          ? t(
              `${request.hashes.length} ${request.kind === "face" ? "个面" : "条边"}`,
              `${request.hashes.length} ${request.kind === "face" ? (request.hashes.length === 1 ? "face" : "faces") : request.hashes.length === 1 ? "edge" : "edges"}`,
            )
          : "")}
    </Banner>
  )
}

/** The window's own keys, after the view's in the 「快捷键」 card. */
const DESKTOP_KEYS = [
  { keys: "↵ / ⇧↵", what: t("单独打开选中的零件（也可以双击零件）/ 在装配里改它", "Open the selected part on its own (or double-click it) / edit it in the assembly") },
  { keys: "⌘B / ⌥⌘B", what: t("收起或展开左栏 / 右栏", "Hide or show the left / right panel") },
  { keys: "⌘[ / ⌘]", what: t("后退 / 前进", "Back / forward") },
]

/**
 * The files opened in this window, in order, for 后退 / 前进 (⌘[ / ⌘]). A file in an assembly is
 * opened again in it. Going back and then opening another file drops what was ahead, as in a browser.
 */
function useHistory(doc: DocState | null, root: string | null) {
  const [history, setHistory] = React.useState<Visits>({ list: [], at: -1 })
  /** Where back / forward is going, until the file opens (or fails to). */
  const [travel, setTravel] = React.useState<number | null>(null)
  /** A file being renamed: shown again under its new name, it is the same visit. */
  const [renaming, setRenaming] = React.useState<Renaming | null>(null)
  const visit: Visit | null = doc && !isVersionPath(doc.path) ? { path: doc.path, ...(doc.context ? { context: doc.context.assembly } : {}) } : null
  const key = visit ? `${visit.path}\n${visit.context ?? ""}` : ""
  const [seen, setSeen] = React.useState("")
  if (key !== seen) {
    setSeen(key)
    // No file while the next one loads: where back / forward is going holds until it arrives.
    if (visit) {
      setHistory(arrive(history, visit, travel, renaming))
      setTravel(null)
    }
  }
  // A move (dragging in the file tree, or anything else that sends move_file): the file shown reopens at its new
  // place, which is the same visit; and once it's done every visit to what moved goes to the new place.
  React.useEffect(() => {
    if (!root) return
    return watchCalls((command, input) => {
      if (command !== "move_file" || !Array.isArray(input.paths)) return
      const moves = movesOf(root, input.paths.map(String), typeof input.to === "string" ? input.to : "")
      if (!moves.length) return
      setRenaming(moves)
      // What the engine says it moved wins over the guess made before the call.
      return (ok, result) => {
        setRenaming(null)
        if (ok) setHistory((h) => moveVisits(h, result?.moves ?? moves))
      }
    })
  }, [root])
  const go = (at: number) => {
    const v = history.list[at]
    if (!v) return
    setTravel(at)
    void turnery.call("open_part", v.context ? { path: v.path, context: v.context } : { path: v.path }).then((r) => {
      if (r.ok) return
      setTravel(null)
      if (!r.cancelled) notify.error(r.text.replace(/^✗ /, ""))
    })
  }
  return {
    back: history.at > 0 ? () => go(history.at - 1) : null,
    forward: history.at >= 0 && history.at < history.list.length - 1 ? () => go(history.at + 1) : null,
    /**
     * Rename a file (`run`): the file reopening under its new name is no new visit (which would drop
     * what is ahead), and once it's done the visits to it go to the new name. Nothing changes if it fails.
     */
    renaming: async (from: string, to: string, run: () => Promise<boolean>) => {
      setRenaming([{ from, to }])
      const ok = await run().finally(() => setRenaming(null))
      if (ok) setHistory((h) => renameVisits(h, from, to))
      return ok
    },
  }
}

/** The component a part belongs to: 「螺钉#2/垫圈」→「螺钉」 (the longest name among the parts that fits). */
function componentOf(part: string, all: string[]) {
  const bases = [...new Set(all.map((n) => n.replace(/[#/].*$/, "")))].filter((b) => part === b || part.startsWith(`${b}#`) || part.startsWith(`${b}/`))
  return bases.sort((a, b) => b.length - a.length)[0] ?? part.replace(/[#/].*$/, "")
}
const baseOf = (p: string) => p.split(/[\\/]/).pop() ?? p

/** The dialog's line on what the note is about. */
function composeAbout(c: Compose, whole: string, parts: { name: string; whole?: string }[]) {
  const a = c.about
  if (a?.feature) return t(`关于步骤「${a.name ?? a.feature}」。`, `About step “${a.name ?? a.feature}”.`)
  if (a?.parts?.length) {
    const names = wholeNames(parts, a.parts)
    return t(`关于零件${names.map((p) => `「${p}」`).join("")}。`, `About ${names.length === 1 ? "part" : "parts"} ${names.map((p) => `“${p}”`).join(", ")}.`)
  }
  return t(`关于整个${whole}。`, `About the whole ${whole}.`)
}

const AGENT_SEEN = "turnery:agent-seen"

/** Whether an outside agent has worked in Turnery on this machine (then 「接入 Agent」 leaves the top bar). */
function useAgentSeen(snapshot: Snapshot | null) {
  const [seen, setSeen] = React.useState(() => {
    try {
      return localStorage.getItem(AGENT_SEEN) === "1"
    } catch {
      return false
    }
  })
  const now = snapshot?.agent.who === "agent" && snapshot.agent.at !== null
  if (now && !seen) setSeen(true)
  React.useEffect(() => {
    if (!seen) return
    try {
      localStorage.setItem(AGENT_SEEN, "1")
    } catch {
      /* private mode: this window only */
    }
  }, [seen])
  return seen
}

/** Open a component's own file: alone (as from the files list), or inside this assembly. */
async function openPart(doc: DocState, file: string, inPlace: boolean) {
  const t = openTarget(doc, file)
  if (t.reason) return notify(t.reason)
  const r = await turnery.call("open_part", inPlace && !t.nested ? { path: t.path, context: doc.path } : { path: t.path }, doc.path)
  if (!r.ok && !r.cancelled) notify.error(r.text.replace(/^✗ /, ""))
}
