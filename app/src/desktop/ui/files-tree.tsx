import { memo, useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, type ReactNode } from "react"
import { Boxes, ChevronDown, ChevronRight, CircleAlert, Ellipsis, Folder, FolderOpen, FolderPlus, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import { IconButton } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogBody, DialogContent, DialogHeader } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { notify } from "@/components/ui/toast"
import { matchesPart } from "@/studio/part-selection"
import { turnery } from "../bridge"
import { isVersionPath } from "../core/history-port"
import type { PartSummary, ProjectFile, ProjectSummary } from "../core/protocol"
import { useFolderState } from "../panels"
import { ARCHIVE, buildTree, canDropOn, relativeTo, targetFolders, within, type TreeRow } from "./file-tree"
import { InlineName } from "./inline-name"
import { PartInfoDialog } from "./part-info-dialog"
import { LibrarySaveDialog } from "./library-save-dialog"
import { SectionTitle } from "./section-title"
import { fileStem } from "./words"
import { useWindowed } from "./windowed"

/** Every row of the tree is this tall: what lets a long list draw only the rows in view. */
const ROW = 32

/** A file or a folder of the project, as a thing to select, drag and move. */
type Item = { path: string; rel: string; folder: boolean; name: string; /** The folder it is in (relative, "" at the top). */ parent: string }

const parentOf = (rel: string) => rel.slice(0, Math.max(rel.lastIndexOf("/"), 0))
const dirOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), 0)) || "/"
const asMoving = (items: Item[]) => items.map((i) => ({ path: i.rel, folder: i.folder, parent: i.parent }))
const NO_PICKED: ReadonlyMap<string, Item> = new Map()

type Editing = { kind: "new"; parent: string } | { kind: "rename"; path: string } | null

const rowClass = (on: boolean) => cn("group relative flex h-8 items-center rounded-md", on ? "bg-selected" : "hover:bg-accent")
const buttonClass = "flex h-full min-w-0 flex-1 items-center gap-2 px-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
const hoverGone = "group-hover:invisible group-focus-within:invisible group-has-data-[state=open]:invisible"

const userResult = async (command: string, input: Record<string, unknown>) => {
  const r = await turnery.call(command, input)
  if (!r.ok) notify.error(r.text.replace(/^✗ /, ""))
  return r
}
const userCall = async (command: string, input: Record<string, unknown>) => (await userResult(command, input)).ok

/** What the rows of the tree do: the same object for every row and every redraw. */
type Actions = {
  open: (f: ProjectFile) => void
  toggleFolder: (path: string) => void
  pick: (item: Item) => void
  dragStart: (e: DragEvent, item: Item) => void
  dragEnd: () => void
  /** The entries of a row's ⋯, made when it opens. */
  menuItems: (item: Item) => ReactNode
  rename: (path: string, name: string) => Promise<boolean>
  makeFolder: (parent: string, name: string) => Promise<boolean>
  edit: (e: Editing) => void
}

/**
 * The 「文件」 section: the project's files as a tree of its real folders, or without a project the open
 * parts. A row opens its file (⌘ or ⇧ click selects instead, to move several at once), drags into a folder
 * to move it there, and has a ⋯ with the rest. Past a few hundred rows only those in view are drawn.
 */
export function FilesTree({ project, parts, active, query, folded, onFold, hint, onRenameFile, onDeleteFile }: {
  project: ProjectSummary | null
  parts: PartSummary[]
  active: string | null
  query: string
  folded: boolean
  onFold: () => void
  hint: string[]
  onRenameFile?: (path: string, name: string) => Promise<boolean>
  onDeleteFile?: (path: string) => void
}) {
  const root = project?.root ?? null
  const [opened, setOpened] = useFolderState(root)
  const [editing, setEditing] = useState<Editing>(null)
  const [picked, setPicked] = useState<ReadonlyMap<string, Item>>(NO_PICKED)
  const [drop, setDrop] = useState<string | null>(null)
  const [moving, setMoving] = useState<Item[] | null>(null)
  const [infoOf, setInfoOf] = useState<ProjectFile | null>(null)
  const [libraryOf, setLibraryOf] = useState<ProjectFile | null>(null)
  const nav = useRef<HTMLElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const dragging = useRef<Item[] | null>(null)
  const autoOpen = useRef<{ path: string; timer: ReturnType<typeof setTimeout> } | null>(null)

  const q = query.trim()
  const inProject = useMemo(() => new Set(project?.files.map((f) => f.path)), [project])
  // An old version on show is no file of the project.
  const others = parts.filter((p) => !inProject.has(p.path) && !isVersionPath(p.path) && matchesPart(q, p.name, p.path))
  const creating = editing?.kind === "new" ? editing.parent : null
  const rows = useMemo(() => treeFor(project, opened, creating, query), [project, opened, creating, query])
  const win = useWindowed(nav, list, rows.length, ROW)
  const shown = win.on ? rows.slice(win.start, win.end) : rows

  const absolute = useCallback((rel: string) => (root ? `${root}/${rel}` : rel), [root])
  const folderItem = useCallback((rel: string): Item => ({ path: absolute(rel), rel, folder: true, name: rel.slice(rel.lastIndexOf("/") + 1), parent: parentOf(rel) }), [absolute])
  const fileItem = useCallback((f: ProjectFile): Item => ({ path: f.path, rel: `${f.folder ? `${f.folder}/` : ""}${f.path.slice(f.path.lastIndexOf("/") + 1)}`, folder: false, name: f.name, parent: f.folder }), [])

  /** The files, or the folders, to move: the whole selection when this one is part of it. */
  const itemsFor = (item: Item) => (picked.has(item.path) ? [...picked.values()] : [item])

  const move = async (items: Item[], to: string) => {
    const r = await userResult("move_file", { paths: items.map((i) => i.path), to })
    setPicked(NO_PICKED)
    if (!r.ok) return
    if (to) setOpened([to], true)
    // What the engine moved, not what was asked: a folder and a file inside it make one move.
    const moves = r.moves ?? []
    if (!moves.length) return
    const folders = new Set(items.filter((i) => i.folder).map((i) => i.path))
    const sentence = moves.every((m) => !folders.has(m.from)) ? t(`已移动 ${moves.length} 个文件`, moves.length === 1 ? "Moved 1 file" : `Moved ${moves.length} files`) : t(`已移动 ${moves.length} 项`, moves.length === 1 ? "Moved 1 item" : `Moved ${moves.length} items`)
    // Back where each came from: one call for each folder they left.
    const back = new Map<string, string[]>()
    for (const m of moves) back.set(dirOf(m.from), [...(back.get(dirOf(m.from)) ?? []), m.to])
    notify.info(sentence, {
      action: {
        label: t("移回", "Move back"),
        onClick: () => void (async () => {
          // The folder as the project names it: an absolute path in a deep project can be longer than the command allows.
          for (const [parent, paths] of back) if (!(await userCall("move_file", { paths, to: relativeTo(root, parent) }))) return
        })(),
      },
    })
  }

  // What the rows reach through `actions`, which stays the same object: the latest of these.
  const live = useRef<{ move: typeof move; picked: ReadonlyMap<string, Item>; menuItems: (item: Item) => ReactNode; rows: TreeRow[] }>({ move, picked, menuItems: () => null, rows })

  const actions = useMemo<Actions>(
    () => ({
      open: (f) => void turnery.call("open_part", { path: f.path }),
      toggleFolder: (path) => setOpened([path], !rowsOpen(live.current.rows, path)),
      pick: (item) =>
        setPicked((prev) => {
          const next = new Map(prev)
          if (next.has(item.path)) next.delete(item.path)
          else next.set(item.path, item)
          return next
        }),
      dragStart: (e, item) => {
        const items = live.current.picked.has(item.path) ? [...live.current.picked.values()] : [item]
        dragging.current = items
        e.dataTransfer.effectAllowed = "move"
        e.dataTransfer.setData("text/plain", items.map((i) => i.name).join("\n"))
      },
      dragEnd: () => {
        dragging.current = null
        setDrop(null)
        if (autoOpen.current) clearTimeout(autoOpen.current.timer)
        autoOpen.current = null
      },
      menuItems: (item) => live.current.menuItems(item),
      rename: async (path, name) => userCall("rename_file", { path, name }),
      makeFolder: async (parent, name) => {
        const ok = await userCall("make_folder", { path: parent ? `${parent}/${name}` : name })
        if (ok) {
          if (parent) setOpened([parent], true)
          setEditing(null)
        }
        return ok
      },
      edit: setEditing,
    }),
    [setOpened],
  )

  // ------------------------------------------------------------------ dragging

  /** The folder a drop here goes to: the row's, or the top for the space between; null where nothing can be dropped. */
  const targetOf = (el: EventTarget | null) => {
    const hit = (el as Element | null)?.closest?.("[data-drop],[data-nodrop]")
    if (!hit) return ""
    return hit.hasAttribute("data-nodrop") ? null : (hit.getAttribute("data-drop") ?? "")
  }
  const onDragOver = (e: DragEvent) => {
    const items = dragging.current
    if (!items) return
    const to = targetOf(e.target)
    if (to === null || !canDropOn(to, asMoving(items))) {
      setDrop(null)
      return
    }
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
    setDrop(to)
    // Resting on a folded folder opens it.
    const folder = to ? live.current.rows.find((r) => r.kind === "folder" && r.path === to) : null
    if (folder?.kind === "folder" && !folder.open && autoOpen.current?.path !== to) {
      if (autoOpen.current) clearTimeout(autoOpen.current.timer)
      autoOpen.current = { path: to, timer: setTimeout(() => setOpened([to], true), 700) }
    }
  }
  const onDrop = (e: DragEvent) => {
    const items = dragging.current
    const to = targetOf(e.target)
    actions.dragEnd()
    if (!items || to === null || !canDropOn(to, asMoving(items))) return
    e.preventDefault()
    void live.current.move(items, to)
  }

  // ------------------------------------------------------------------ the menu of a row

  const archived = (item: Item) => within(ARCHIVE, item.rel)
  const [renamingFile, setRenamingFile] = useState<string | null>(null)
  const menuItems = (item: Item): ReactNode => {
    const items = itemsFor(item)
    const several = items.length > 1
    return (
      <>
        <DropdownMenuItem onSelect={() => setEditing({ kind: "new", parent: item.folder ? item.rel : item.parent })}>{t("新建文件夹", "New folder")}</DropdownMenuItem>
        {!several && (
          <DropdownMenuItem onSelect={() => (item.folder ? setEditing({ kind: "rename", path: item.rel }) : setRenamingFile(item.path))}>{t("改名", "Rename")}</DropdownMenuItem>
        )}
        {!item.folder && !several && (
          <DropdownMenuItem onSelect={() => setInfoOf(project?.files.find((f) => f.path === item.path) ?? null)}>{t("零件信息…", "Part info…")}</DropdownMenuItem>
        )}
        {!item.folder && !several && turnery.platform !== "web" && (
          <DropdownMenuItem onSelect={() => setLibraryOf(project?.files.find((f) => f.path === item.path) ?? null)}>{t("存到元件库…", "Save to the library…")}</DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => setMoving(items)}>{t("移到…", "Move to…")}</DropdownMenuItem>
        {!items.every(archived) && <DropdownMenuItem onSelect={() => void move(items.filter((i) => !archived(i)), ARCHIVE)}>{t("归档", "Archive")}</DropdownMenuItem>}
        {turnery.platform !== "web" && !several && (
          <DropdownMenuItem onSelect={() => void turnery.reveal(item.path)}>{turnery.platform === "darwin" ? t("在访达中显示", "Show in Finder") : t("在文件夹中显示", "Show in folder")}</DropdownMenuItem>
        )}
        {onDeleteFile && !item.folder && !several && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem tone="danger" onSelect={() => onDeleteFile(item.path)}>
              {t("删除", "Delete")}
            </DropdownMenuItem>
          </>
        )}
      </>
    )
  }
  useEffect(() => {
    live.current = { move, picked, menuItems, rows }
  })

  // A new folder is named in a row of its own: the section is opened and the row brought into view
  // (in a long list it may be outside the rows drawn, until the list is scrolled to it).
  useEffect(() => {
    if (editing?.kind !== "new") return
    const el = nav.current
    const at = rows.findIndex((r) => r.kind === "new")
    if (!el || at < 0) return
    const top = (list.current?.offsetTop ?? 0) + at * ROW
    if (top < el.scrollTop || top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, top - el.clientHeight / 2)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new request scrolls, not every change of the rows
  }, [editing])

  const empty = Boolean(project && project.files.length === 0 && !project.folders.length)
  return (
    <>
      <SectionTitle
        title={t("文件", "Files")}
        folded={folded}
        onFold={onFold}
        hint={hint}
        action={
          project && (
            <IconButton label={t("新建文件夹", "New folder")} size="icon-sm" className="text-muted-foreground" onClick={() => {
                if (folded) onFold()
                setEditing({ kind: "new", parent: "" })
              }}>
              <FolderPlus />
            </IconButton>
          )
        }
      />
      <nav
        ref={nav}
        aria-label={t("文件", "Files")}
        className={cn("relative min-h-0 overflow-y-auto px-1.5 pb-2", folded ? "hidden" : "flex-1", drop === "" && "bg-selected/40 ring-2 ring-inset ring-ring")}
        onDragOver={onDragOver}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDrop(null)}
        onDrop={onDrop}
        onKeyDown={(e) => e.key === "Escape" && picked.size && setPicked(NO_PICKED)}
      >
        {q && !rows.length && !others.length && <p className="px-2 py-2 text-small text-faint-foreground">{t("没有匹配的项目文件", "No matching project files")}</p>}
        {!project && parts.length === 0 && <p className="px-1.5 py-2 text-small text-faint-foreground">{t("还没有打开的零件", "No parts open yet")}</p>}
        {empty && <p className="px-1.5 py-2 text-small text-faint-foreground">{t("这个文件夹里还没有零件", "No parts in this folder yet")}</p>}
        {project && (
          <div ref={list} role="tree" aria-label={project.name} className="pt-1">
            {win.on && <div style={{ height: win.before }} aria-hidden />}
            {shown.map((row) => (
              <TreeItem
                key={row.key}
                row={row}
                active={row.kind === "file" && row.file.path === active}
                selected={row.kind === "folder" ? picked.has(absolute(row.path)) : row.kind === "file" && picked.has(row.file.path)}
                target={row.kind === "folder" && drop === row.path}
                renaming={row.kind === "folder" && editing?.kind === "rename" && editing.path === row.path}
                fileRenaming={row.kind === "file" && renamingFile === row.file.path}
                folderItem={folderItem}
                fileItem={fileItem}
                actions={actions}
                menu={Boolean(root)}
                deletable={Boolean(onDeleteFile)}
                onFileRenamed={() => setRenamingFile(null)}
                onRenameFile={onRenameFile}
                searching={Boolean(q)}
              />
            ))}
            {win.on && <div style={{ height: win.after }} aria-hidden />}
          </div>
        )}
        {others.length > 0 && (
          <div className="pb-1" data-nodrop>
            {project && <div className="px-2.5 pt-2 pb-1 text-caption text-faint-foreground">{t("其他", "Other")}</div>}
            {others.map((p) => (
              <OpenRow key={p.path} part={p} active={p.path === active} onRename={onRenameFile} />
            ))}
          </div>
        )}
        {project?.truncated && <p className="px-1.5 py-2 text-caption text-faint-foreground">{t("文件太多，只列出了一部分", "Too many files; only some are listed")}</p>}
      </nav>
      {libraryOf && <LibrarySaveDialog path={libraryOf.path} name={libraryOf.name} info={libraryOf.info} onClose={() => setLibraryOf(null)} />}
      {infoOf && <PartInfoDialog path={infoOf.path} name={infoOf.name} info={infoOf.info} onClose={() => setInfoOf(null)} />}
      {moving && project && (
        <MoveDialog
          items={moving}
          project={project}
          onClose={() => setMoving(null)}
          onPick={(to) => {
            const items = moving
            setMoving(null)
            void move(items, to)
          }}
        />
      )}
    </>
  )
}

/** The rows for the project's files, or none without a project; `q` is the search. */
function treeFor(project: ProjectSummary | null, open: Readonly<Record<string, boolean>>, creating: string | null, query: string) {
  const q = query.trim()
  if (!project) return []
  return buildTree(project.files, project.folders, { open, creating, ...(q ? { match: (f: ProjectFile) => matchesPart(q, f.name, f.path), matchFolder: (p: string, n: string) => matchesPart(q, n, p) } : {}) })
}

const rowsOpen = (rows: TreeRow[], path: string) => rows.some((r) => r.kind === "folder" && r.path === path && r.open)

type ItemProps = {
  row: TreeRow
  active: boolean
  selected: boolean
  target: boolean
  renaming: boolean
  fileRenaming: boolean
  folderItem: (rel: string) => Item
  fileItem: (f: ProjectFile) => Item
  actions: Actions
  menu: boolean
  deletable: boolean
  searching: boolean
  onFileRenamed: () => void
  onRenameFile?: (path: string, name: string) => Promise<boolean>
}

/** Keep the unit in the accessible description without taking space from the file name. */
function countDescription(file: ProjectFile | PartSummary) {
  const n = file.features
  if (n === null) return undefined
  return file.kind === "assembly" ? t(`${n} 个零件`, n === 1 ? "1 part" : `${n} parts`) : t(`${n} 个特征`, n === 1 ? "1 feature" : `${n} features`)
}

const indent = (depth: number) => ({ paddingLeft: 4 + depth * 14 })

/** One row of the tree: a folder, a file, or the field a new folder is named in. Drawn again only when something of its own changes. */
const TreeItem = memo(function TreeItem(p: ItemProps) {
  const { row, actions: a } = p
  if (row.kind === "new")
    return (
      <div className={rowClass(false)} style={indent(row.depth)} data-drop={row.parent} role="treeitem" aria-selected={false}>
        <Folder className="ml-4 size-3.5 shrink-0 text-faint-foreground" />
        <InlineName value="" label={t("文件夹名", "Folder name")} onDone={(name) => a.makeFolder(row.parent, name)} onCancel={() => a.edit(null)} />
      </div>
    )
  if (row.kind === "folder") {
    const item = p.folderItem(row.path)
    if (p.renaming)
      return (
        <div className={rowClass(false)} style={indent(row.depth)} role="treeitem" aria-selected={false}>
          <InlineName
            value={row.name}
            label={t("文件夹名", "Folder name")}
            onDone={async (name) => {
              const ok = name === row.name || (await a.rename(item.path, name))
              if (ok) a.edit(null)
              return ok
            }}
            onCancel={() => a.edit(null)}
          />
        </div>
      )
    return (
      <div
        role="treeitem"
        aria-expanded={row.open}
        aria-selected={p.selected}
        data-drop={row.path}
        draggable
        onDragStart={(e) => a.dragStart(e, item)}
        onDragEnd={a.dragEnd}
        className={cn(rowClass(p.selected || p.target), p.target && "ring-2 ring-inset ring-ring")}
      >
        <button
          type="button"
          className={cn(buttonClass, "gap-1.5")}
          style={indent(row.depth)}
          title={row.path}
          onClick={(e: MouseEvent) => (e.metaKey || e.ctrlKey || e.shiftKey ? a.pick(item) : a.toggleFolder(row.path))}
          onKeyDown={(e: KeyboardEvent) => {
            if (e.key === "F2") {
              e.preventDefault()
              a.edit({ kind: "rename", path: row.path })
            }
          }}
        >
          {p.searching || row.open ? <ChevronDown className="size-3.5 shrink-0 text-faint-foreground" /> : <ChevronRight className="size-3.5 shrink-0 text-faint-foreground" />}
          {row.open ? <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" /> : <Folder className="size-3.5 shrink-0 text-muted-foreground" />}
          <span className="min-w-0 flex-1 truncate text-body">{row.name}</span>
          {row.count > 0 && <span className={cn("ml-auto shrink-0 text-caption text-faint-foreground tabular", p.menu && hoverGone)}>{row.count}</span>}
        </button>
        {p.menu && <RowMenu label={t(`文件夹「${row.name}」的操作`, `Actions for folder “${row.name}”`)} item={item} actions={a} />}
      </div>
    )
  }
  const f = row.file
  const item = p.fileItem(f)
  const body = (rename: { onDoubleClick?: () => void; onKeyDown?: (e: KeyboardEvent) => void }) => (
    <div
      role="treeitem"
      aria-selected={p.selected}
      data-drop={f.folder}
      draggable
      onDragStart={(e) => a.dragStart(e, item)}
      onDragEnd={a.dragEnd}
      className={rowClass(p.active || p.selected)}
    >
      <button
        type="button"
        className={buttonClass}
        style={{ paddingLeft: 4 + row.depth * 14 + 14 }}
        title={t(`${f.path}\n双击改名`, `${f.path}\nDouble-click to rename`)}
        aria-description={countDescription(f)}
        aria-current={p.active ? "page" : undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey) return a.pick(item)
          if (e.detail < 2) a.open(f)
        }}
        {...rename}
      >
        <span className={cn("flex min-w-0 flex-1 items-center gap-1.5 truncate text-body", p.active && "font-medium", !f.open && !p.active && "text-muted-foreground")}>
          {f.kind === "assembly" && <Boxes className="size-3.5 shrink-0 text-faint-foreground" />}
          <span className="truncate">{f.name}</span>
        </span>
        <span className={cn("ml-auto shrink-0 text-caption text-faint-foreground tabular", p.menu && hoverGone)}>
          {f.features === null ? t("读不了", "Unreadable") : f.features}
          {f.openNotes > 0 && <span className="ml-1 text-warning">{t(`${f.openNotes} 条备注`, f.openNotes === 1 ? "1 note" : `${f.openNotes} notes`)}</span>}
        </span>
      </button>
      {f.open && !p.deletable && <CloseButton path={f.path} className="right-8" />}
      {p.menu && <RowMenu label={t(`「${f.name}」的操作`, `Actions for “${f.name}”`)} item={item} actions={a} />}
    </div>
  )
  return (
    <Renamable path={f.path} onRename={p.onRenameFile} requested={p.fileRenaming} onSettled={p.onFileRenamed}>
      {body}
    </Renamable>
  )
})

/** The ⋯ at the end of a row. */
function RowMenu({ label, item, actions }: { label: string; item: Item; actions: Actions }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton label={label} tooltip={false} size="icon-sm" className="absolute right-1 bg-sunken opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100">
          <Ellipsis />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <MenuItems item={item} actions={actions} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Mounted only while the menu is open, so what it offers is what is selected then. */
function MenuItems({ item, actions }: { item: Item; actions: Actions }) {
  return <>{actions.menuItems(item)}</>
}

/** A file's row, or the field renaming it. Click opens the file; double-click or F2 renames it (so does 改名 in its ⋯, through `requested`). */
function Renamable({ path, onRename, requested, onSettled, children }: { path: string; onRename?: (path: string, name: string) => Promise<boolean>; requested?: boolean; onSettled?: () => void; children: (rename: { onDoubleClick?: () => void; onKeyDown?: (e: KeyboardEvent) => void }) => ReactNode }) {
  const [renaming, setRenaming] = useState(false)
  const stem = fileStem(path)
  const on = renaming || Boolean(requested)
  const stop = () => {
    setRenaming(false)
    onSettled?.()
  }
  if (on && onRename)
    return (
      <div className={rowClass(false)}>
        <InlineName
          value={stem}
          label={t("文件名", "File name")}
          onDone={async (name) => {
            const ok = name === stem || (await onRename(path, name))
            if (ok) stop()
            return ok
          }}
          onCancel={stop}
        />
      </div>
    )
  return <>{children(onRename ? { onDoubleClick: () => setRenaming(true), onKeyDown: (e) => { if (e.key === "F2") { e.preventDefault(); setRenaming(true) } } } : {})}</>
}

/** An open part outside the project (or any open part, without a project). */
function OpenRow({ part: p, active, onRename }: { part: PartSummary; active: boolean; onRename?: (path: string, name: string) => Promise<boolean> }) {
  return (
    <Renamable path={p.path} onRename={onRename}>
      {(rename) => (
        <div className={rowClass(active)}>
          <button type="button" className={buttonClass} aria-description={countDescription(p)} title={t(`${p.path}\n双击改名`, `${p.path}\nDouble-click to rename`)} aria-current={active ? "page" : undefined} onClick={(e) => e.detail < 2 && void turnery.call("open_part", { path: p.path })} {...rename}>
            <span className={cn("flex min-w-0 flex-1 items-center gap-1.5 truncate text-body", active && "font-medium")}>
              {p.error && <CircleAlert className="size-3.5 shrink-0 text-destructive" aria-label={t("文件有错", "File has errors")} />}
              {p.kind === "assembly" && <Boxes className="size-3.5 shrink-0 text-faint-foreground" />}
              <span className="truncate">{p.name}</span>
            </span>
            <span className="ml-auto shrink-0 text-caption text-faint-foreground tabular group-hover:invisible group-focus-within:invisible">
              {p.features}
              {p.openNotes > 0 && <span className="ml-1 text-warning">{t(`${p.openNotes} 条备注`, p.openNotes === 1 ? "1 note" : `${p.openNotes} notes`)}</span>}
            </span>
          </button>
          <CloseButton path={p.path} />
        </div>
      )}
    </Renamable>
  )
}

function CloseButton({ path, className }: { path: string; className?: string }) {
  return (
    <IconButton
      label={t("关闭（文件不动）", "Close (the file stays)")}
      size="icon-sm"
      className={cn("absolute right-1 bg-sunken opacity-0 group-hover:opacity-100 focus-visible:opacity-100", className)}
      onClick={() => void turnery.call("close_part", { path })}
    >
      <X />
    </IconButton>
  )
}

/** 「移到…」: the folders a thing can go to, for whoever can't or won't drag. */
function MoveDialog({ items, project, onClose, onPick }: { items: Item[]; project: ProjectSummary; onClose: () => void; onPick: (to: string) => void }) {
  const [query, setQuery] = useState("")
  const all = useMemo(() => targetFolders(project.folders, project.files), [project])
  const moving = asMoving(items)
  const q = query.trim()
  const shown = all.filter((f) => !q || matchesPart(q, f || t("项目根", "Project root")))
  const title = items.length === 1 ? t(`把「${items[0].name}」移到…`, `Move “${items[0].name}” to…`) : t(`把 ${items.length} 项移到…`, `Move ${items.length} items to…`)
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent size="lg" fixed={all.length > 12}>
        <DialogHeader title={title} />
        <div className="px-5 pb-2">
          <Input type="search" aria-label={t("搜索文件夹", "Search folders")} placeholder={t("搜索文件夹", "Search folders")} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <DialogBody>
          {/* Keep the unfiltered row count for short lists. Long lists already fill the fixed dialog. */}
          <ul className="grid auto-rows-8 gap-0.5" style={all.length <= 12 ? { gridTemplateRows: `repeat(${all.length}, 2rem)` } : undefined}>
            {!shown.length && <li className="flex items-center px-2 text-small text-faint-foreground">{t("没有匹配的文件夹", "No matching folders")}</li>}
            {shown.slice(0, 300).map((f) => {
              const ok = canDropOn(f, moving)
              return (
                <li key={f || "/"}>
                  <button
                    type="button"
                    disabled={!ok}
                    className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-body outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:text-faint-foreground disabled:hover:bg-transparent"
                    onClick={() => onPick(f)}
                  >
                    <Folder className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="truncate">{f || t("项目根", "Project root")}</span>
                  </button>
                </li>
              )
            })}
          </ul>
          {shown.length > 300 && <p className="px-2 py-2 text-small text-faint-foreground">{t("只列出了前 300 个，输入名字缩小范围", "Only the first 300 are listed; type a name to narrow it down")}</p>}
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}
