// Talking to the agent before there is a project (#219): the start page's input, and the conversation in the
// window's whole width until the agent opens something; then it goes on in the right panel.
import * as React from "react"
import { ArrowLeft, Check, ChevronDown, Cloud, Folder, FolderOpen, HardDrive, SquarePen } from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Spinner } from "@/components/ui/spinner"
import { t } from "@/lib/i18n"
import { useAssistant } from "../assistant-context"
import { turnery } from "../bridge"
import type { NewProjectPlace, SpaceHere } from "../core/protocol"
import type { Assistant } from "../use-assistant"
import { ChatTitle, Conversation, HistoryButton } from "./assistant-panel"
import { Composer, PictureDrop } from "./composer"
import { SHOW_CHAT } from "./spaces-state"
import { writable } from "./temporary-state"
import type { Answerer } from "./use-answerer"

const folderOf = (dir: string) => dir.split(/[\\/]/).filter(Boolean).pop() ?? dir

/** Where the project the agent makes goes: nobody has to say, so 临时项目 is what it says until somebody does. */
function PlacePicker({ chat, spaces: all }: { chat: Assistant; spaces: SpaceHere[] | undefined }) {
  const { place, setPlace } = chat
  const spaces = writable(all)
  const space = place.kind === "space" ? spaces.find((s) => s.id === place.id) : undefined
  // The space chosen went away, or can't be written to any more: back to not having said, for the next message too.
  const gone = Boolean(all) && place.kind === "space" && !space
  React.useEffect(() => {
    if (gone) setPlace({ kind: "temporary" })
  }, [gone, setPlace])
  const now: NewProjectPlace = place.kind === "space" && !space ? { kind: "temporary" } : place
  const label = now.kind === "temporary" ? t("临时项目", "Temporary project") : now.kind === "local" ? t("本机的项目", "This computer") : now.kind === "space" ? space!.name : folderOf(now.dir)
  const row = (to: NewProjectPlace, icon: React.ReactNode, name: string, on: boolean) => (
    <DropdownMenuItem key={name} onSelect={() => setPlace(to)}>
      {icon}
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {on && <Check />}
    </DropdownMenuItem>
  )
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" title={now.kind === "folder" ? now.dir : t("新项目放在哪", "Where the new project goes")} className="flex max-w-48 shrink-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-caption text-muted-foreground hover:text-foreground">
          {now.kind === "space" ? <Cloud className="size-3.5 shrink-0" /> : <Folder className="size-3.5 shrink-0" />}
          <span className="truncate">{label}</span>
          <ChevronDown className="size-3 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-w-72">
        {row({ kind: "temporary" }, <Folder />, t("临时项目，以后再定", "Temporary, decide later"), now.kind === "temporary")}
        {row({ kind: "local" }, <HardDrive />, t("本机的项目", "This computer"), now.kind === "local")}
        {spaces.map((s) => row({ kind: "space", id: s.id }, <Cloud />, s.name, now.kind === "space" && now.id === s.id))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void turnery.pickFolder("projects").then((dir) => dir && setPlace({ kind: "folder", dir }))}>
          <FolderOpen />
          {t("选文件夹…", "Choose a folder…")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The start page's input. While a turn of the conversation still runs, the way back to it instead. */
export function StartComposer({ who, spaces, placeholder, onBack }: { who: Answerer; spaces: SpaceHere[] | undefined; placeholder: string; onBack: () => void }) {
  const chat = useAssistant()
  if (chat.messages.length > 0)
    return (
      <div role="group" aria-label={t("正在进行的对话", "The conversation going on")} className="flex items-center gap-2 rounded-lg border py-2 pr-2 pl-3">
        {chat.busy && <Spinner className="size-4 shrink-0" />}
        <span className="min-w-0 flex-1 truncate text-body">{chat.title}</span>
        <Button size="sm" onClick={onBack}>
          {t("回到对话", "Back to the chat")}
        </Button>
      </div>
    )
  return (
    <Composer
      chat={chat}
      who={who}
      eager
      autoFocus
      placeholder={placeholder}
      before={<PlacePicker chat={chat} spaces={spaces} />}
    />
  )
}

/** The conversation while nothing is open. `onLeave`: back to the projects (a running turn goes on). */
export function StartConversation({ who, spaces, onLeave }: { who: Answerer; spaces: SpaceHere[] | undefined; onLeave: () => void }) {
  const chat = useAssistant()
  return (
    <PictureDrop who={who} className="h-full">
      <div className="flex h-10 shrink-0 items-center gap-0.5 border-b px-2">
        <IconButton label={t("回到首页", "Back to the start page")} size="icon-sm" onClick={onLeave}>
          <ArrowLeft />
        </IconButton>
        <ChatTitle chat={chat} />
        <span className="flex-1" />
        <HistoryButton chat={chat} />
        <IconButton label={t("新对话", "New chat")} size="icon-sm" disabled={chat.busy} onClick={chat.newChat}>
          <SquarePen />
        </IconButton>
      </div>
      <Conversation chat={chat} who={who} className="[&>ol]:mx-auto [&>ol]:max-w-3xl [&>ol]:px-4" />
      <Composer chat={chat} who={who} autoFocus className="mx-auto w-full max-w-3xl px-4 pt-1 pb-4" placeholder={t("接着说", "Go on")} before={<PlacePicker chat={chat} spaces={spaces} />} />
    </PictureDrop>
  )
}

/** The agent opened a project in the middle of the start page's conversation: the right panel shows how it goes on. */
export function ChatFollowsProject({ project }: { project: string | null }) {
  const { busy } = useAssistant()
  const was = React.useRef(project)
  React.useEffect(() => {
    if (was.current === null && project !== null && busy) window.dispatchEvent(new Event(SHOW_CHAT))
    was.current = project
    // Only a project appearing counts, not a turn ending later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project])
  return null
}
