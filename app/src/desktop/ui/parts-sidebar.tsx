import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Tooltip as TooltipPrimitive } from "radix-ui"
import { ChevronDown, ChevronRight, CircleArrowUp, Ellipsis, Eye, EyeOff, FolderOpen, PanelLeft, X } from "lucide-react"
import { TurneryWordmark } from "@/components/turnery-mark"
import { WORD_VIEWBOX } from "@/components/turnery-mark-paths"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import { Button, IconButton } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Checkbox } from "@/components/ui/checkbox"
import { ResizeHandle } from "@/components/ui/resize-handle"
import { matchesPart } from "@/studio/part-selection"
import { isSet, lookText, type Appearance, type Look, type LookChange } from "@/studio/appearance"
import { LookDot, LookPicker } from "@/studio/ui/look-picker"
import { turnery } from "../bridge"
import type { Snapshot } from "../core/protocol"
import { LEFT, STRUCTURE, type Panels } from "../panels"
import { useTopInset } from "../use-full-screen"
import { FilesTree } from "./files-tree"
import { SpaceBar } from "./spaces"
import { InlineName } from "./inline-name"
import { SectionTitle } from "./section-title"
import { buildStructure, type StructureRow } from "./structure-tree"
import { useWindowed } from "./windowed"

/**
 * A part of the open file: in an assembly, a component (`own` when it comes from a part file of its own,
 * so its colour can go there; `layered` when a file under it has colours this assembly can set over;
 * `here`: what this assembly sets for it; `under`: how it looks without that); in a part split into
 * several, one of them (`body`).
 */
export type Instance = { name: string; id: string; file: string; index: number; look?: Look; own?: boolean; layered?: boolean; here?: Appearance; under?: Look; body?: boolean; /** The part this piece was split from. */ whole?: string; /** It was copied from the component library, which has a newer version now. */ outdated?: boolean }

/** What the 「结构」 section lists and does: the open file's parts. */
export type Structure = {
  kind: "assembly" | "part"
  items: Instance[]
  hidden: ReadonlySet<number>
  /** Shown alone (isolated) right now. */
  isolated: ReadonlySet<number>
  onToggleHidden: (p: Instance) => void
  /** Hide or show several at once (a group's eye); without it each is toggled in turn. */
  onSetHidden?: (parts: Instance[], hidden: boolean) => void
  onIsolate: (p: Instance) => void
  /** Open its own file; a string says why it can't be. */
  canOpen?: (p: Instance) => true | string
  onOpen?: (p: Instance) => void
  onEditInPlace?: (p: Instance) => void
  onNote?: (p: Instance) => void
  /** Update a component from the library (its row says there is a newer version). */
  onUpdate?: (p: Instance) => void
  onRename?: (p: Instance, name: string) => Promise<boolean>
  /** In the section's title (the assembly's 「+ 零件」). */
  add?: ReactNode
}

const NO_NAMES: string[] = []
const NO_ITEMS: Instance[] = []
const leftWidth = (w: number) => (p: Panels): Panels => ({ ...p, left: { ...p.left, w } })
const structureHeight = (structureH: number) => (p: Panels): Panels => ({ ...p, structureH })

/**
 * The left panel: the project's files (a folder: its assemblies and parts) or, without one, the open
 * parts; under them, what the open file is made of. Clicking a file opens it (and makes it the agent's
 * default); double-clicking renames it.
 */
export function PartsSidebar({ snapshot, width, panels, onPanels, onCollapse, structure, selected = NO_NAMES, onSelect, onPoint, onLook, onRenameFile, head, tools, filesHint, onDeleteFile }: {
  snapshot: Snapshot | null
  /** 收起左栏 (⌘B): the button at its top. */
  onCollapse: () => void
  width: number
  panels: Panels
  /** `save: false` while a handle is being dragged. */
  onPanels: (change: (p: Panels) => Panels, save?: boolean) => void
  structure?: Structure | null
  selected?: string[]
  onSelect?: (part: Instance, additive: boolean) => void
  onPoint?: (part: Instance | null) => void
  /** Colour these parts; `here`: only in this assembly, not in their part files. */
  onLook?: (names: string[], change: LookChange, here: boolean) => void
  /** Rename a file on disk (its references follow); false when it wasn't. */
  onRenameFile?: (path: string, name: string) => Promise<boolean>
  /** The website's workbench: its own top row (the project menu), in place of the brand. */
  head?: ReactNode
  /** The website's workbench: its own buttons beside the search, in place of 新建 / 打开. */
  tools?: ReactNode
  /** What 「文件」's ⓘ says, where it differs from the app's. */
  filesHint?: string[]
  /** The website's workbench: a file can be deleted (its row's ⋯), in place of closing it. */
  onDeleteFile?: (path: string) => void
}) {
  const [query, setQuery] = useState("")
  const box = useRef<HTMLElement>(null)
  // The panel's height, for how tall 「结构」 may get (the files keep 128 px).
  const [room, setRoom] = useState(() => window.innerHeight)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setRoom(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const inset = useTopInset()
  const instances = structure?.items ?? NO_ITEMS
  const project = snapshot?.project ?? null
  const parts = snapshot?.parts ?? []
  const active = snapshot?.active ?? null
  const found = useMemo(() => instances.filter((p) => matchesPart(query, p.name, p.id, p.file)), [instances, query])
  // Rows are drawn again only when something of their own changes (not on every hover in the view, or
  // every step of the explode slider): what they do is reached through one object that stays the same.
  const picked = useMemo(() => new Set(selected), [selected])
  // The groups open or closed by the person; a search shows everything.
  const [groups, setGroups] = useState<Record<string, boolean>>({})
  const live = useRef({ structure, onSelect, onPoint, onLook, picked })
  useEffect(() => {
    live.current = { structure, onSelect, onPoint, onLook, picked }
  })
  const [actions] = useState<RowActions>(() => ({
    select: (p, additive) => live.current.onSelect?.(p, additive),
    point: (p) => live.current.onPoint?.(p),
    look: (names, change, here) => live.current.onLook?.(names, change, here),
    toggleHidden: (p) => live.current.structure?.onToggleHidden(p),
    isolate: (p) => live.current.structure?.onIsolate(p),
    open: (p) => live.current.structure?.onOpen?.(p),
    editInPlace: (p) => live.current.structure?.onEditInPlace?.(p),
    note: (p) => live.current.structure?.onNote?.(p),
    update: (p) => live.current.structure?.onUpdate?.(p),
    rename: async (p, name) => (await live.current.structure?.onRename?.(p, name)) ?? false,
    fold: (key, open) => setGroups((g) => ({ ...g, [key]: open })),
    selectGroup: (items, additive) => {
      const { picked: now, onSelect: select } = live.current
      const all = items.every((i) => now.has(i.name))
      // Each call below adds or removes one part, so they follow each other whatever the view makes of them.
      if (additive || all) {
        for (const i of all ? items : items.filter((x) => !now.has(x.name))) select?.(i, true)
        return
      }
      const [first, ...rest] = items
      if (!(now.size === 1 && now.has(first.name))) select?.(first, false)
      for (const i of rest) select?.(i, true)
    },
    setHidden: (items, hidden) => {
      const s = live.current.structure
      if (s?.onSetHidden) return s.onSetHidden(items, hidden)
      for (const i of items) if (s?.hidden.has(i.index) !== hidden) s?.onToggleHidden(i)
    },
  }))
  const searching = Boolean(query.trim())
  const rows = useMemo(() => buildStructure(found, groups, searching, instances.length), [found, groups, searching, instances.length])
  const scroller = useRef<HTMLDivElement>(null)
  const listEl = useRef<HTMLUListElement>(null)
  const win = useWindowed(scroller, listEl, rows.length, STRUCTURE_ROW)
  // Several selected: a colour dot among them changes them all.
  const together = useMemo(() => (picked.size > 1 ? instances.filter((x) => picked.has(x.name)) : null), [picked, instances])
  const filesFolded = panels.filesFolded
  const structureFolded = panels.structureFolded
  const both = instances.length > 0 && !filesFolded && !structureFolded
  return (
    <aside ref={box} className="relative flex shrink-0 flex-col border-r bg-sunken" style={{ width }} aria-label={project ? t(`项目 ${project.name}`, `Project ${project.name}`) : t("零件", "Parts")}>
      <ResizeHandle
        side="right"
        label={t("调整左栏宽度", "Resize left panel")}
        value={width}
        min={LEFT.min}
        max={LEFT.max}
        defaultValue={LEFT.initial}
        onValueChange={(w) => onPanels(leftWidth(w), false)}
        onValueCommit={(w) => onPanels(leftWidth(w))}
      />
      {/*
        The top of the window, and it drags the window: on a Mac the traffic lights first (not in full screen,
        where they're gone), the name (back to the start page), and at the right end 打开 and 收起左栏. No
        新建 here: parts are mostly made by the agent (⌘N and the File menu still make one).
      */}
      {head ?? <div className="flex h-12 shrink-0 items-center gap-0.5 pr-1.5 select-none [-webkit-app-region:drag]" style={{ paddingLeft: inset }}>
        {/* Just the name, no mark (its "t" would stand beside the name's own). Smaller when the panel is narrow, and gone when there's no room. */}
        {wordmarkRoom(width, inset) >= WORDMARK_MIN && (
          <button
            type="button"
            title={t("回到首页（⇧⌘H）", "Back to start (⇧⌘H)")}
            aria-label={t("回到首页（⇧⌘H）", "Back to start (⇧⌘H)")}
            className="flex min-w-0 items-center rounded-md px-0.5 py-1 text-foreground outline-none [-webkit-app-region:no-drag] hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => void turnery.call("close_project", {})}
          >
            <TurneryWordmark className="w-auto shrink-0" style={{ height: wordmarkHeight(wordmarkRoom(width, inset)) }} />
          </button>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-0.5 [-webkit-app-region:no-drag]">
          {!tools && (
            <IconButton label={t("打开（⌘O）", "Open (⌘O)")} size="icon-sm" className="text-muted-foreground" onClick={() => void turnery.openPart()}>
              <FolderOpen />
            </IconButton>
          )}
          <IconButton label={t("收起左栏（⌘B）", "Hide left panel (⌘B)")} size="icon-sm" className="text-muted-foreground" onClick={onCollapse}>
            <PanelLeft />
          </IconButton>
        </div>
      </div>}
      <SpaceBar space={snapshot?.space} />
      <div className="mx-2 mb-2 flex items-center gap-0.5">
        <div className="relative min-w-0 flex-1">
          <Input type="search" aria-label={t("搜索零件", "Search parts")} placeholder={t("搜索零件、文件、步骤", "Search")} value={query} className="pr-8 [&::-webkit-search-cancel-button]:hidden"
            onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setQuery("") } }} />
          {query && <IconButton label={t("清空搜索", "Clear search")} size="icon-sm" className="absolute top-1 right-1" onClick={() => setQuery("")}><X /></IconButton>}
        </div>
        {tools}
      </div>
      <FilesTree
        project={project}
        parts={parts}
        active={active}
        query={query}
        folded={filesFolded}
        onFold={() => onPanels((p) => ({ ...p, filesFolded: !p.filesFolded }))}
        hint={
          filesHint ?? [
            t("项目就是一个文件夹：里面的装配和零件按文件夹列在这里。", "A project is a folder: its assemblies and parts are listed here by folder."),
            t("多个零件的东西：文件 → 新建项目，再在装配里加零件。", "For something with several parts: File → New Project, then add parts in the assembly."),
            t("点一个文件就打开它，agent 之后的命令也作用在它上面；双击改名。", "Click a file to open it; the agent’s next commands work on it too. Double-click to rename."),
            t("拖到文件夹上就是移进去，引用它的装配会跟着改；⌘ 或 ⇧ 点击多选。⋯ 里能归档（收进 archive 文件夹）。", "Drag onto a folder to move it there; the assemblies that use it follow. ⌘ or ⇧ click selects several. ⋯ archives (moves into the archive folder)."),
          ]
        }
        onRenameFile={onRenameFile}
        onDeleteFile={onDeleteFile}
      />
      {/* An empty assembly keeps its section: its ＋ is how the first part goes in. */}
      {structure && (instances.length > 0 || structure.kind === "assembly") && (
        <section
          aria-label={structure.kind === "assembly" ? t("装配零件", "Assembly parts") : t("零件里的各部分", "Pieces of the part")}
          className={cn("relative flex min-h-0 flex-col border-t", structureFolded ? "shrink-0" : filesFolded ? "flex-1" : "shrink-0")}
          style={both ? { height: panels.structureH, maxHeight: "calc(100% - 8rem)" } : undefined}
        >
          {both && (
            <ResizeHandle
              side="top"
              label={t("调整文件和结构的高度", "Resize files and structure")}
              value={panels.structureH}
              min={STRUCTURE.min}
              max={Math.max(STRUCTURE.min, room - 128)}
              defaultValue={STRUCTURE.initial}
              onValueChange={(h) => onPanels(structureHeight(h), false)}
              onValueCommit={(h) => onPanels(structureHeight(h))}
            />
          )}
          <SectionTitle
            title={t("结构", "Structure")}
            count={query.trim() ? `${found.length} / ${instances.length}` : `${instances.length}`}
            folded={structureFolded}
            onFold={() => onPanels((p) => ({ ...p, structureFolded: !p.structureFolded }))}
            hint={
              structure.kind === "assembly"
                ? [
                    t("点一行选中它，Shift 点击多选；拆成几块的零件每块一行，在 3D 视图里点一下选中整个零件。", "Click a row to select it, Shift-click to select several. A split part has a row per piece; clicking it in the 3D view selects the whole part."),
                    t("鼠标停在一行上，右边弹出它的文件、步骤和颜色。", "Rest the pointer on a row to see its file, step and color on the right."),
                    t("点圆点改颜色，选中的一起改；带外圈的只在这个装配里改过。", "Click a dot to change the color; selected parts change together. A ringed dot was changed only in this assembly."),
                    t("双击改名；⋯ 里可以单独打开零件、在装配里改、隔离。", "Double-click to rename. ⋯ opens the part on its own, edits it in the assembly, or isolates it."),
                  ]
                : [t("这个零件拆成了几个部分：点圆点改颜色，眼睛隐藏或显示。", "This part is split into pieces: click a dot to change its color, the eye to hide or show it.")]
            }
            action={structure.add}
          />
          {!structureFolded && (
            <>
              <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto px-1.5 pb-2">
                <ul ref={listEl} aria-label={structure.kind === "assembly" ? t("装配零件搜索结果", "Assembly parts found") : t("零件里的各部分", "Pieces of the part")}>
                  {win.on && <li style={{ height: win.before }} aria-hidden />}
                  {(win.on ? rows.slice(win.start, win.end) : rows).map((row) =>
                    row.kind === "group" ? (
                      <GroupRow key={row.key} row={row} selected={row.items.every((x) => picked.has(x.name))} hidden={row.items.every((x) => structure.hidden.has(x.index))} searching={searching} actions={actions} />
                    ) : (
                      <StructureRow
                        key={row.key}
                        part={row.item}
                        depth={row.depth}
                        lead={row.lead}
                        kind={structure.kind}
                        selected={picked.has(row.item.name)}
                        hidden={structure.hidden.has(row.item.index)}
                        isolated={structure.isolated.has(row.item.index)}
                        together={picked.has(row.item.name) ? together : null}
                        open={structure.canOpen?.(row.item) ?? t("没有零件文件", "No part file")}
                        looks={Boolean(onLook)}
                        renames={Boolean(structure.onRename) && !row.item.body}
                        edits={Boolean(structure.onEditInPlace)}
                        notes={Boolean(structure.onNote)}
                        opens={Boolean(structure.onOpen)}
                        actions={actions}
                      />
                    ),
                  )}
                  {win.on && <li style={{ height: win.after }} aria-hidden />}
                </ul>
              </div>
              {!found.length && (
                <p className="px-3 py-2 text-small text-faint-foreground" role="status">
                  {instances.length ? t("没有匹配的零件", "No matching parts") : t("还没有零件：点上面的 ＋ 加一个", "No parts yet: click ＋ above to add one")}
                </p>
              )}
            </>
          )}
        </section>
      )}

    </aside>
  )
}

/**
 * The colour dot of an assembly's part: the legend of the view, and the way to change it. With several
 * parts selected and this one among them, it changes all of them. A part set in this assembly (over its
 * part file) has a ring round its dot; its panel says so, keeps changing it here, and can drop it.
 */
function InstanceLook({ part, group, onLook }: { part: Instance; group: Instance[]; onLook: (names: string[], change: LookChange, here: boolean) => void }) {
  // Set here over a part file: only those decide where a change goes (the rest are always set here).
  const set = group.filter((p) => p.own && isSet(p.here))
  const [here, setHere] = useState(set.length > 0)
  const own = group.some((p) => p.own)
  const id = `look-here-${part.index}`
  const single = group.length === 1
  return (
    <LookPicker
      look={part.look}
      label={single ? t(`「${part.name}」的颜色`, `Color of “${part.name}”`) : t(`${group.length} 个零件的颜色`, `Color of ${group.length} parts`)}
      className="ml-1.5"
      mark={part.layered && isSet(part.here)}
      note={part.layered && isSet(part.here) ? t("只在这个装配里", "Only in this assembly") : undefined}
      // Already set in this assembly: keep changing it here, or the part file's change wouldn't show.
      onOpen={() => setHere(set.length > 0)}
      onChange={(change) => onLook(group.map((p) => p.name), change, here)}
      extra={
        own ? (
          <div className="space-y-1.5">
            {set.length > 0 && (
              <div className="space-y-1 rounded-md bg-muted px-2 py-1.5">
                <p className="text-caption text-muted-foreground">
                  {single ? t(`只在这个装配里设的；零件文件里${fileText(part.under)}`, `Set only in this assembly; in the part file it ${fileText(part.under)}.`) : t(`其中 ${set.length} 个只在这个装配里设了颜色`, `${set.length} of them have a color set only in this assembly`)}
                </p>
                <Button size="sm" variant="link" onClick={() => onLook(set.map((p) => p.name), { color: null, finish: null }, true)}>
                  {t("改回跟零件文件一致", "Match the part file again")}
                </Button>
              </div>
            )}
            <label htmlFor={id} className="flex items-center gap-2 text-small">
              <Checkbox id={id} checked={here} onCheckedChange={(v) => setHere(v === true)} />
              {t("只改这个装配里的", "Change only in this assembly")}
            </label>
            <p className="pl-6 text-caption text-faint-foreground">
              {here ? t("写在装配上，零件文件不变", "Saved in the assembly; the part file stays as it is") : set.length ? t("写进零件文件；这里单独设的仍然优先，这个装配里看不到变化", "Saved in the part file. What’s set here still wins, so this assembly won’t change") : t("写进零件文件，用到它的地方都跟着变", "Saved in the part file; everywhere it’s used follows")}
            </p>
          </div>
        ) : (
          <p className="text-caption text-faint-foreground">{t("标准件、外购件和子装配没有自己的零件文件，颜色写在这个装配里。", "Standard parts, bought-in parts and subassemblies have no part file of their own; their color is saved in this assembly.")}</p>
        )
      }
    />
  )
}

/** A part file's look, after 「零件文件里」: 「是蓝」「没设颜色（白模）」. */
const fileText = (l: Look | undefined) => (l && isSet(l) ? t(`是${lookText(l)}`, `is ${lookText(l, undefined, true)}`) : t("没设颜色（白模）", "has no color (clay)"))

/** What a row of 「结构」 does: the same object for every row and every redraw. */
type RowActions = {
  select: (p: Instance, additive: boolean) => void
  point: (p: Instance | null) => void
  look: (names: string[], change: LookChange, here: boolean) => void
  toggleHidden: (p: Instance) => void
  isolate: (p: Instance) => void
  open: (p: Instance) => void
  editInPlace: (p: Instance) => void
  note: (p: Instance) => void
  update: (p: Instance) => void
  rename: (p: Instance, name: string) => Promise<boolean>
  /** Open (true) or close a group of 「结构」. */
  fold: (key: string, open: boolean) => void
  /** A group's row clicked: all of its parts selected (⇧: added to the selection, or taken out when they all are). */
  selectGroup: (items: Instance[], additive: boolean) => void
  setHidden: (items: Instance[], hidden: boolean) => void
}

/** Every row of 「结构」 is this tall, which is what lets a long list draw only the rows in view. */
const STRUCTURE_ROW = 28

/**
 * A part in 「结构」, on one line: colour, name (double-click renames), eye, and ⋯. What doesn't fit on
 * the line (the full name, its file, its step, its colour) is on a card to the right of the panel when
 * the pointer rests on the row or the keyboard is on it.
 */
const StructureRow = memo(function StructureRow({ part: p, depth, lead, kind, selected, hidden, isolated, together, open, looks, renames, edits, notes, opens, actions: a }: {
  part: Instance
  /** How many groups it is inside, and how much of its name they already say. */
  depth: number
  lead: number
  kind: Structure["kind"]
  selected: boolean
  hidden: boolean
  isolated: boolean
  /** The selected parts, when this is one of several. */
  together: Instance[] | null
  /** Its own file can be opened; else why not. */
  open: true | string
  looks: boolean
  renames: boolean
  edits: boolean
  notes: boolean
  opens: boolean
  actions: RowActions
}) {
  const base = p.name.replace(/[#/].*$/, "")
  const group = together ?? [p]
  const [renaming, setRenaming] = useState(false)
  const reveal = "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[state=open]:opacity-100"
  return (
    <TooltipPrimitive.Root delayDuration={350} disableHoverableContent>
      <TooltipPrimitive.Trigger asChild>
        <li className={rowClass(selected)} style={depth ? { paddingLeft: depth * 12 + 16 } : undefined} onMouseEnter={() => a.point(p)} onMouseLeave={() => a.point(null)}>
          {!looks && p.look && <span className="ml-1.5 grid size-5 shrink-0 place-items-center"><LookDot look={p.look} mark={p.layered && isSet(p.here)} /></span>}
          {looks && (p.body ? <LookPicker look={p.look} label={t(`「${p.name}」的颜色`, `Color of “${p.name}”`)} className="ml-1.5" onChange={(change) => a.look(group.map((x) => x.name), change, false)} /> : <InstanceLook part={p} group={group} onLook={a.look} />)}
          {p.outdated && !renaming && (
            <IconButton label={t("库里有新版本", "A newer version is in the library")} size="icon-sm" className="ml-0.5 size-6 shrink-0 text-muted-foreground" onClick={() => a.update(p)}>
              <CircleArrowUp />
            </IconButton>
          )}
          {renaming && renames ? (
            <InlineName
              value={base}
              label={t("零件名", "Part name")}
              onDone={async (name) => {
                const ok = name === base || (await a.rename(p, name))
                if (ok) setRenaming(false)
                return ok
              }}
              onCancel={() => setRenaming(false)}
            />
          ) : (
            <button
              type="button"
              aria-label={t(`选择零件：${p.name}`, `Select part: ${p.name}`)}
              aria-pressed={selected}
              className="flex h-7 min-w-0 flex-1 items-center px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onFocus={() => a.point(p)}
              onBlur={() => a.point(null)}
              // The second click of a double-click renames; it doesn't toggle the selection back.
              onClick={(e) => e.detail < 2 && a.select(p, e.shiftKey)}
              onDoubleClick={() => renames && setRenaming(true)}
              onKeyDown={(e) => {
                if (e.key === "F2" && renames) {
                  e.preventDefault()
                  setRenaming(true)
                }
                // ↵ opens the part's own file, as in the view (Space still selects it); ⇧↵ edits it in the assembly.
                if (e.key === "Enter" && opens && open === true) {
                  e.preventDefault()
                  if (!e.shiftKey) a.open(p)
                  else if (edits) a.editInPlace(p)
                }
              }}
            >
              <span className={cn("flex min-w-0 text-small", hidden && "line-through opacity-60")}>
                <span className="min-w-0 truncate">{p.name.slice(lead)}</span>
              </span>
            </button>
          )}
          {!renaming && (
            // Over the end of the name, not beside it: the name keeps the whole row until the pointer comes.
            <span className={cn("flex shrink-0 items-center pr-0.5", !hidden && cn("absolute inset-y-0 right-0 rounded-r-md pl-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 has-[[data-state=open]]:opacity-100", selected ? "bg-selected" : "bg-sunken bg-[image:linear-gradient(var(--accent),var(--accent))]"))}>
              <IconButton label={hidden ? t(`显示「${p.name}」`, `Show “${p.name}”`) : t(`隐藏「${p.name}」`, `Hide “${p.name}”`)} tooltip={false} size="icon-sm" className={cn("size-6 text-muted-foreground", !hidden && reveal)} onClick={() => a.toggleHidden(p)}>
                {hidden ? <EyeOff /> : <Eye />}
              </IconButton>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton label={t(`「${p.name}」的更多操作`, `More for “${p.name}”`)} tooltip={false} size="icon-sm" className={cn("size-6 text-muted-foreground", reveal)}>
                    <Ellipsis />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {kind === "assembly" && (
                    <>
                      <DropdownMenuItem disabled={open !== true} onSelect={() => a.open(p)}>
                        {open === true ? t("打开零件", "Open part") : t(`打开零件（${open}）`, `Open part (${open})`)}
                        <DropdownMenuShortcut>↵</DropdownMenuShortcut>
                      </DropdownMenuItem>
                      {edits && open === true && (
                        <DropdownMenuItem onSelect={() => a.editInPlace(p)}>
                          {t("在装配里改", "Edit in assembly")}
                          <DropdownMenuShortcut>⇧↵</DropdownMenuShortcut>
                        </DropdownMenuItem>
                      )}
                    </>
                  )}
                  <DropdownMenuItem onSelect={() => a.isolate(p)}>
                    {isolated ? t("恢复显示", "Show all") : t("隔离", "Isolate")}
                    <DropdownMenuShortcut>I</DropdownMenuShortcut>
                  </DropdownMenuItem>
                  {notes && (
                    <DropdownMenuItem onSelect={() => a.note(p)}>
                      {t("写备注", "Write note")}
                      <DropdownMenuShortcut>C</DropdownMenuShortcut>
                    </DropdownMenuItem>
                  )}
                  {renames && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => setRenaming(true)}>{t("改名…", "Rename…")}</DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </span>
          )}
        </li>
      </TooltipPrimitive.Trigger>
      {!renaming && (
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content side="right" align="start" sideOffset={10} collisionPadding={8} className="z-(--z-overlay) w-64 rounded-lg border bg-popover p-3 text-small shadow-popover data-[state=delayed-open]:animate-fade-in data-[state=instant-open]:animate-fade-in">
            <PartCard part={p} hidden={hidden} isolated={isolated} kind={kind} open={open} renames={renames} />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      )}
    </TooltipPrimitive.Root>
  )
})

/** What a row of 「结构」 has no room for. */
function PartCard({ part: p, hidden, isolated, kind, open, renames }: { renames: boolean; part: Instance; hidden: boolean; isolated: boolean; kind: Structure["kind"]; open: true | string }) {
  const piece = p.whole ? p.name.slice(p.whole.length + 1) : ""
  const state = [hidden ? t("已隐藏", "Hidden") : "", isolated ? t("已隔离", "Isolated") : ""].filter(Boolean).join(" · ")
  const from = p.body ? "" : !p.file ? t("标准件", "Standard part") : /\.(step|stp)$/i.test(p.file) ? t("STEP 参考件", "STEP reference") : /-asm\.json$/i.test(p.file) ? t("子装配", "Subassembly") : t("零件文件", "Part file")
  const rows: [string, ReactNode][] = [
    ...(p.whole ? [[t("属于", "Part of"), p.whole] as [string, ReactNode]] : []),
    ...(from ? [[t("来源", "Source"), from] as [string, ReactNode]] : []),
    ...(p.file ? [[t("文件", "File"), <span key="f" className="font-mono text-caption break-all">{p.file}</span>] as [string, ReactNode]] : []),
    ...(p.id ? [[t("步骤", "Step"), <span key="i" className="font-mono text-caption break-all">{p.id}</span>] as [string, ReactNode]] : []),
    [t("颜色", "Color"), `${lookText(p.look, t("没设（白模）", "None (clay)"), true)}${p.layered && isSet(p.here) ? t("，只在这个装配里", ", only in this assembly") : ""}`],
    ...(state ? [[t("状态", "State"), state] as [string, ReactNode]] : []),
  ]
  return (
    <div className="space-y-2">
      <div className="font-medium break-words">{piece || p.name}</div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-faint-foreground">{k}</dt>
            <dd className="min-w-0 break-words">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-caption text-faint-foreground">
        {kind === "assembly" ? t(`单击选中，Shift 多选${renames ? " · 双击改名" : ""}${open === true ? " · ↵ 打开零件" : ""}`, `Click to select, Shift for several${renames ? " · double-click to rename" : ""}${open === true ? " · ↵ opens the part" : ""}`) : t("单击选中 · 圆点改颜色", "Click to select · dot changes the color")}
      </p>
    </div>
  )
}

/** The wordmark's height in the room it has: 18 px, down to 12 px when the panel is narrow. */
const [, , WORD_W, WORD_H] = WORD_VIEWBOX.split(" ").map(Number)
const wordmarkHeight = (room: number) => Math.max(12, Math.min(18, (room * WORD_H) / WORD_W))
/** The narrowest the name is drawn (12 px high); with less room the head shows only its buttons. */
const WORDMARK_MIN = Math.ceil((12 * WORD_W) / WORD_H)
/** Width left for the name in the panel's head: after the inset (past the lights), 打开 and 收起左栏 (28 px each), the gaps and the padding. */
const wordmarkRoom = (width: number, inset: number) => width - inset - 2 * 28 - 16

const rowClass = (active: boolean) => cn("group relative flex h-7 items-center rounded-md", active ? "bg-selected" : "hover:bg-accent")

/** A group of 「结构」 (a sub-assembly, a split part): a click selects all its parts, the arrow folds it, the eye hides or shows them. */
const GroupRow = memo(function GroupRow({ row, selected, hidden, searching, actions: a }: { row: Extract<StructureRow, { kind: "group" }>; selected: boolean; hidden: boolean; searching: boolean; actions: RowActions }) {
  const key = row.key.slice(2)
  const open = searching || row.open
  return (
    <li className={rowClass(selected)} style={{ paddingLeft: 4 + row.depth * 12 }}>
      <button
        type="button"
        aria-label={open ? t(`折叠「${row.label}」`, `Collapse “${row.label}”`) : t(`展开「${row.label}」`, `Expand “${row.label}”`)}
        aria-expanded={open}
        disabled={searching}
        className="flex size-6 shrink-0 items-center justify-center rounded-sm text-faint-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        onClick={() => a.fold(key, !open)}
      >
        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
      </button>
      <button
        type="button"
        aria-label={t(`选择整组：${key}`, `Select the group: ${key}`)}
        aria-pressed={selected}
        title={key}
        className="flex h-7 min-w-0 flex-1 items-center gap-1.5 px-1 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={(e) => a.selectGroup(row.items, e.shiftKey)}
      >
        <span className={cn("min-w-0 truncate text-small", hidden && "line-through opacity-60")}>{row.label}</span>
        <span className="shrink-0 text-caption text-faint-foreground tabular">{row.items.length}</span>
      </button>
      <IconButton label={hidden ? t(`显示整组「${key}」`, `Show the group “${key}”`) : t(`隐藏整组「${key}」`, `Hide the group “${key}”`)} tooltip={false} size="icon-sm" className={cn("mr-0.5 size-6 text-muted-foreground", !hidden && "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100")} onClick={() => a.setHidden(row.items, !hidden)}>
        {hidden ? <EyeOff /> : <Eye />}
      </IconButton>
    </li>
  )
})
