// The start page once there are projects: what to make next is said at the top (start-chat.tsx), under it the places they are in down the left (what was opened lately, this
// computer, each shared space), the chosen one's projects beside them, found by picture or by name. One place at
// a time, however many projects the others hold.
import * as React from "react"
import { Clock, Cloud, Ellipsis, Folder, FolderClock, FolderOpen, FolderPlus, HardDrive, LayoutTemplate, LoaderCircle, Plug, Plus, Search, TriangleAlert } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { StateView } from "@/components/ui/state"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { turnery } from "../bridge"
import type { ProjectHere, SpaceHere, SpacesState } from "../core/protocol"
import { placesOf, type PlacedProject as Item } from "./places"
import { RenameDialog } from "./spaces"
import { addLine, checkedText, openSpaces, underWay, useRemoveFromSpace } from "./spaces-state"
import { TemporaryItems } from "./temporary"
import { useTemporary, writable } from "./temporary-state"
import { ago, useNow } from "./words"

const RECENT = "recent"
const titleOf = (p: ProjectHere) => p.title ?? p.name
const matches = (p: Item, q: string) => [p.title, p.name, p.description].some((x) => x?.toLowerCase().includes(q))

async function open(p: Item) {
  if (!(await turnery.openProjectAt(p.root).catch(() => false))) notify.error(t(`打不开 ${titleOf(p)}`, `Couldn’t open ${titleOf(p)}`))
}

/** The project's picture, cut to the frame whatever its own shape is. */
function Cover({ item, className }: { item: Item; className?: string }) {
  return (
    <span className={cn("relative grid shrink-0 place-items-center overflow-hidden bg-scene", className)}>
      {item.cover ? <img src={item.cover} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" /> : <Folder className="size-6 text-faint-foreground" />}
    </span>
  )
}

type Actions = { onRename: (p: Item) => void; onRemove: (p: Item) => void; onHide: (p: Item) => void; temporary: ReturnType<typeof useTemporary>; spaces: SpaceHere[] }

function ProjectCard({ item, note, actions }: { item: Item; note?: string; actions: Actions }) {
  const name = titleOf(item)
  return (
    <li className="group/card relative min-w-0">
      <button type="button" title={[item.description, item.root].filter(Boolean).join("\n")} onClick={() => void open(item)} className="block w-full overflow-hidden rounded-lg border text-left transition-colors duration-(--duration-fast) hover:border-input hover:bg-accent/40">
        <Cover item={item} className="aspect-[4/3] w-full" />
        <span className="flex flex-col border-t px-3 py-2">
          <span className="truncate text-body font-medium">{name}</span>
          {note && <span className="truncate text-caption text-faint-foreground">{note}</span>}
        </span>
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t(`「${name}」的操作`, `Actions for “${name}”`)} tooltip={false} size="icon-sm" className="absolute top-1.5 right-1.5 border bg-background opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100">
            <Ellipsis />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => void turnery.reveal(item.root)}>{turnery.platform === "darwin" ? t("在访达中显示", "Show in Finder") : t("在文件夹中显示", "Show in folder")}</DropdownMenuItem>
          {item.space && !item.space.readOnly && (
            <>
              <DropdownMenuItem onSelect={() => actions.onRename(item)}>{t("改文件夹名…", "Rename the folder…")}</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem tone="danger" onSelect={() => actions.onRemove(item)}>
                {t("从空间删除…", "Remove from the space…")}
              </DropdownMenuItem>
            </>
          )}
          {item.temporary && !item.space && <TemporaryItems root={item.root} name={name} open={false} spaces={actions.spaces} actions={actions.temporary} />}
          {!item.space && !item.temporary && <DropdownMenuItem onSelect={() => actions.onHide(item)}>{t("从列表移除", "Take off this list")}</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  )
}

function ProjectGrid({ items, note, actions }: { items: Item[]; note?: (p: Item) => string | undefined; actions: Actions }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-(--space-card)">
      {items.map((p) => (
        <ProjectCard key={p.root} item={p} note={note?.(p)} actions={actions} />
      ))}
    </ul>
  )
}

function SearchBox({ value, onChange, className }: { value: string; onChange: (v: string) => void; className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-faint-foreground" />
      <Input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={t("搜索项目", "Search projects")} aria-label={t("搜索项目", "Search projects")} className="pl-8" />
    </div>
  )
}

/** The ways in besides the conversation: opening what is there, the rest behind ⋯. */
function Ways({ onSetup, onTemplates }: { onSetup: () => void; onTemplates: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" onClick={() => void turnery.openPart()}>
        <FolderOpen />
        {t("打开…", "Open…")}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t("更多", "More")} tooltip={false}>
            <Ellipsis />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => void turnery.newProject()}>
            <FolderPlus />
            {t("新建空项目…", "New empty project…")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onTemplates}>
            <LayoutTemplate />
            {t("从模板开始…", "Start from a template…")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onSetup}>
            <Plug />
            {t("接入 Agent…", "Connect an agent…")}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => openSpaces()}>
            <Cloud />
            {t("管理共享空间…", "Manage shared spaces…")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

/** The place looked at last: still there when the start page comes back. */
let lastPlace = RECENT

export function Home({ projects, spaces: state, composer, onSetup, onTemplates, onChanged }: { projects: ProjectHere[]; spaces: SpacesState | null; composer: React.ReactNode; onSetup: () => void; onTemplates: () => void; onChanged: () => void }) {
  const { places, lately } = placesOf(projects, state?.spaces.filter((s) => !s.missing) ?? [])
  const [chosen, setChosen] = React.useState(lastPlace)
  const [q, setQ] = React.useState("")
  const [renaming, setRenaming] = React.useState<Item | null>(null)
  const removal = useRemoveFromSpace()
  const temporary = useTemporary(onChanged)
  const now = useNow(60_000)
  const query = q.trim().toLowerCase()
  const place = places.find((p) => p.id === chosen) ?? (lately.length ? null : places[0])
  const at = query ? null : (place?.id ?? RECENT)
  const go = (id: string) => {
    lastPlace = id
    setChosen(id)
    setQ("")
  }
  const actions: Actions = {
    temporary,
    spaces: writable(state?.spaces),
    onRename: setRenaming,
    onRemove: (p) => void removal.remove(p.space!, p),
    onHide: async (p) => {
      await turnery.hideProject(p.root, true)
      onChanged()
      notify.undo(t(`「${titleOf(p)}」不再列在这里，文件夹没动`, `“${titleOf(p)}” is off the list; its folder stays`), () => void turnery.hideProject(p.root, false).then(onChanged))
    },
  }
  const row = (id: string, icon: React.ReactNode, name: string, n?: number) => (
    <button
      type="button"
      key={id}
      aria-current={at === id ? "page" : undefined}
      onClick={() => go(id)}
      className={cn(RAIL_ROW, at === id && "bg-selected font-medium")}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {n !== undefined && <span className="text-caption font-normal text-faint-foreground tabular-nums">{n}</span>}
    </button>
  )
  const found = query ? places.flatMap((x) => x.items.filter((p) => matches(p, query)).map((p) => ({ ...p, from: x.name }))) : []
  const from = new Map(found.map((p) => [p.root, p.from]))
  const checked = place?.space && checkedText(place.space, now)
  return (
    <div className="flex h-full">
      <nav aria-label={t("项目在哪", "Where the projects are")} className="flex w-60 shrink-0 flex-col gap-0.5 overflow-y-auto border-r p-3">
        <SearchBox value={q} onChange={setQ} className="mb-2" />
        {lately.length > 0 && row(RECENT, <Clock />, t("最近", "Recent"))}
        {places.filter((p) => !p.space).map((p) => row(p.id, p.id === "temporary" ? <FolderClock /> : <HardDrive />, p.name, p.items.length))}
        {state && (
          <>
            <h2 className="px-2 pt-4 pb-1 font-sans text-caption text-faint-foreground">{t("共享空间", "Shared spaces")}</h2>
            {places.filter((p) => p.space).map((p) => row(p.id, <Cloud />, p.name, p.items.length))}
            {state.adds.map((a) => (
              <button key={a.id} type="button" title={a.id} onClick={() => openSpaces()} className={RAIL_ROW}>
                {underWay(a) ? <LoaderCircle className="animate-spin" /> : <TriangleAlert className="text-warning!" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{a.id.split("/")[1]}</span>
                  <span className="block truncate text-caption text-faint-foreground tabular-nums">{underWay(a) ? addLine(a) : a.phase === "ask" ? t("要你看一眼", "Needs a look") : t("没有加上", "Not added")}</span>
                </span>
              </button>
            ))}
            <button type="button" onClick={() => openSpaces()} className={cn(RAIL_ROW, "text-muted-foreground")}>
              <Plus />
              {t("添加空间…", "Add a space…")}
            </button>
          </>
        )}
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1200px] px-(--space-page) pt-(--space-page) pb-10">
          <div className="mb-8">{composer}</div>
          <div className="mb-4 flex items-center gap-3">
            <h1 className="min-w-0 truncate font-sans text-title font-semibold">{query ? t("搜索结果", "Results") : (place?.name ?? t("最近", "Recent"))}</h1>
            {checked && !query && <span className={cn("shrink-0 text-caption", place?.space?.offline ? "text-warning" : "text-faint-foreground")}>{checked}</span>}
            <div className="ml-auto shrink-0">
              <Ways onSetup={onSetup} onTemplates={onTemplates} />
            </div>
          </div>
          {query ? (
            found.length ? <ProjectGrid items={found} note={(p) => from.get(p.root)} actions={actions} /> : <StateView kind="no-match" title={t("没有找到项目", "No project found")} onClearFilters={() => setQ("")} />
          ) : !place ? (
            <ProjectGrid items={lately} note={(p) => [p.space?.name ?? (p.temporary ? t("临时", "Temporary") : t("本机", "This computer")), p.openedAt && ago(p.openedAt, now)].filter(Boolean).join(" · ")} actions={actions} />
          ) : place.items.length ? (
            <ProjectGrid items={place.items} actions={actions} />
          ) : (
            <StateView kind="empty" title={t("这个空间还没有项目", "No project in this space yet")} />
          )}
        </div>
      </div>
      {removal.element}
      {temporary.element}
      {renaming?.space && <RenameDialog key={renaming.root} space={renaming.space} project={renaming.name} onClose={() => setRenaming(null)} />}
    </div>
  )
}

const RAIL_ROW = "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-body hover:bg-accent focus-inset [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-faint-foreground"
