import * as React from "react"
import type { UIMessage } from "ai"
import {
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  Box,
  Brain,
  ChevronLeft,
  Clock,
  ChevronRight,
  CircleAlert,
  Crosshair,
  Download,
  Eye,
  FileInput,
  FilePen,
  FileText,
  FileX,
  FolderOpen,
  Globe,
  History,
  ImagePlus,
  List,
  ListChecks,
  ListTree,
  MessageSquareReply,
  MessageSquareText,
  MousePointerClick,
  Palette,
  PencilLine,
  PenTool,
  Plug,
  Redo2,
  Ruler,
  ScanSearch,
  Search,
  Settings2,
  ShieldQuestion,
  SlidersHorizontal,
  Square,
  SquarePen,
  SquareTerminal,
  ToggleLeft,
  Trash2,
  TriangleAlert,
  Undo2,
  Wrench,
  X,
  type LucideIcon,
} from "lucide-react"
import { Button, IconButton } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader } from "@/components/ui/dialog"
import { Input, Textarea } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Segmented } from "@/components/ui/segmented"
import { Select } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { notify } from "@/components/ui/toast"
import { Tooltip } from "@/components/ui/tooltip"
import { Markdown } from "@/studio/ui/markdown"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"
import { turnery } from "../bridge"
import type { TurnUsage } from "../core/assistant"
import { presetSees, type AgentInfo, type AgentOption, type AgentsState, type ModelSettings, type PartNote } from "../core/protocol"
import type { AgentNotice, PermissionCard } from "../core/acp-stream"
import { activity } from "../assistant-activity"
import { answerBlocks, attachedId, attachedImages, conversationImages, durationWords, imageId, modelLabel, notesRequest, toolSummary, usageWords, type StepItem, type ToolPart } from "../chat-view"
import { draggingFiles, IMAGE_TYPES, MAX_IMAGES, pictureFiles, readPicture, refusedWords, type Attached } from "../attach"
import { useAssistant } from "../assistant-context"
import type { Assistant, Queued } from "../use-assistant"
import { useSignIn } from "../use-sign-in"
import { ModelSettingsDialog } from "./model-settings"
import { ago, commandLabel, useNow } from "./words"

/** The open notes on the file in the window, for the strip over the input (see NotesToSend). */
export type OpenNotes = { list: PartNote[]; file: string; onShow: () => void }

/**
 * The conversation, the right panel's first tab: say what to build or change, with pictures to go
 * by. The built-in assistant works with the same commands an outside agent has; or the person's own
 * agent answers (Codex, OpenCode), and can be told more while it works.
 */
export function AssistantPanel({ notes }: { notes?: OpenNotes | null }) {
  const chat = useAssistant()
  const { draft: text, setDraft: setText } = chat
  const [settings, setSettings] = React.useState<ModelSettings | null>(null)
  const [agents, setAgents] = React.useState<AgentsState | null>(null)
  /** Who answers, known at once (the full state waits for the agent's check, which takes seconds). */
  const [use, setUse] = React.useState<string | null>(null)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  React.useEffect(() => {
    void turnery.models().then(setSettings)
    void turnery.agentUse?.().then(setUse)
    void turnery.agents().then(setAgents)
    // Changed in another window too: a send goes to whoever answers now, so this window shows that.
    const offAgents = turnery.onAgentsChanged(setAgents)
    const offModels = turnery.onModelsChanged?.(() => void turnery.models().then(setSettings))
    return () => {
      offAgents()
      offModels?.()
    }
  }, [])

  const current = settings?.presets.find((p) => p.id === settings.current)
  /** The outside agent answering instead of the built-in assistant (null: the built-in one). */
  const agent = agents && agents.use !== "builtin" ? (agents.agents.find((a) => a.id === agents.use) ?? null) : null
  const usable = agent ? !agent.problem : Boolean(current && (current.keyless || current.hasKey) && (current.model || current.defaultModel))
  /** Not usable, known for sure, and nothing said yet: the empty chat's button is the way to settings. */
  const setupFirst = !usable && Boolean(settings) && (Boolean(agents) || use === "builtin") && chat.messages.length === 0
  /** Why pictures can't go with a message now (null: they can). */
  const noPictures = !usable
    ? agent
      ? t(`先把 ${agent.name} 装好、登录`, `Install and sign in to ${agent.name} first`)
      : t("先配置模型", "Set up a model first")
    : !agent && current && !presetSees(current)
      ? t("这个模型看不了图：在模型设置里打开「这个模型能看图」", "This model can’t see images: turn on “This model can see images” in the model settings")
      : null
  const hasContent = Boolean(text.trim() || chat.images.length)
  const submit = () => {
    if (!usable || !hasContent) return
    const pictures = chat.images
    if (chat.busy) void chat.steer(text, pictures)
    else if (!chat.send(text, pictures)) return
    setText("")
    chat.setImages([])
  }
  const fileInput = React.useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = React.useState(false)
  /** Pictures dropped, pasted or picked: the ones that fit go into the input, the rest are named. */
  const attach = async (files: File[]) => {
    if (noPictures) return void notify.warning(noPictures)
    const { images, others } = pictureFiles(files)
    const take = images.slice(0, Math.max(0, MAX_IMAGES - chat.images.length))
    const refused = refusedWords(others, images.length - take.length)
    if (refused) notify.warning(refused)
    const read = await Promise.allSettled(take.map(readPicture))
    const ok = read.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []))
    if (ok.length < take.length) notify.error(t("有图片没能读出来", "Some pictures couldn’t be read"))
    if (ok.length) chat.setImages((cur) => [...cur, ...ok].slice(0, MAX_IMAGES))
  }

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragEnter={(e) => {
        if (!draggingFiles(e.dataTransfer.types)) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragOver={(e) => {
        if (!draggingFiles(e.dataTransfer.types)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = noPictures ? "none" : "copy"
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(e) => {
        if (!draggingFiles(e.dataTransfer.types)) return
        e.preventDefault()
        setDragging(false)
        void attach([...e.dataTransfer.files])
      }}
    >
      <div className="flex h-10 shrink-0 items-center gap-0.5 border-b pr-1.5 pl-3">
        <ChatTitle chat={chat} />
        <span className="flex-1" />
        <HistoryButton chat={chat} />
        <IconButton label={t("新对话", "New chat")} size="icon-sm" disabled={chat.busy || chat.messages.length === 0} onClick={chat.newChat}>
          <SquarePen />
        </IconButton>
      </div>

      <Conversation chat={chat} agent={agent} usable={usable} signIn={agent ? undefined : settings?.presets.find((p) => p.signIn && !p.hasKey)?.id} onSettings={() => setSettingsOpen(true)} />

      <form
        className="shrink-0 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        {notes && notes.list.length > 0 && !chat.busy && <NotesToSend notes={notes} usable={usable} onSend={() => chat.send(notesRequest(notes.list, notes.file))} />}
        {chat.queued.map((q) => (
          <QueuedRow key={q.id} queued={q} onRemove={() => chat.unqueue(q.id)} />
        ))}
        {chat.images.length > 0 && <AttachedRow images={chat.images} onRemove={(id) => chat.setImages((cur) => cur.filter((i) => i.id !== id))} />}
        <div className="relative">
          {/* A block: inline, the line's descent under it made this box taller and put the button on the border. */}
          <Textarea
            rows={3}
            value={text}
            disabled={!usable}
            aria-label={agent ? t(`对 ${agent.name} 说`, `Message ${agent.name}`) : t("对助手说", "Message the assistant")}
            // Not usable yet: the button in the empty chat says what's missing, so the field doesn't say it again.
            placeholder={
              !usable
                ? t("说要做什么", "Say what you want")
                : chat.busy
                  ? agent
                    ? t("补充一句，它做的过程中会读到", "Add something; it reads it while it works")
                    : t("补充一句，它下一步会读到", "Add something; it reads it at its next step")
                  : t("例如：把壁厚改成 3，再核对一遍", "For example: make the walls 3 mm thick, then check again")
            }
            className={cn("block max-h-[40vh] resize-none overflow-y-auto", chat.busy && hasContent ? "pr-30" : "pr-20")}
            onChange={(e) => setText(e.target.value)}
            onPaste={(e) => {
              const files = [...e.clipboardData.files]
              if (!pictureFiles(files).images.length) return
              // A picture with words on the clipboard (copied from a document): the words still paste.
              if (!e.clipboardData.types.includes("text/plain")) e.preventDefault()
              void attach(files)
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
          />
          <div className="absolute right-2 bottom-2 flex gap-1">
            <IconButton
              label={noPictures ?? t(`附上图片（也可以拖进来或粘贴，最多 ${MAX_IMAGES} 张）`, `Attach pictures (or drag them in, or paste; up to ${MAX_IMAGES})`)}
              size="icon-sm"
              className={cn(noPictures && "text-faint-foreground")}
              disabled={chat.images.length >= MAX_IMAGES}
              onClick={() => (noPictures ? notify.warning(noPictures) : fileInput.current?.click())}
            >
              <ImagePlus />
            </IconButton>
            {chat.busy && (
              <IconButton label={t("停止", "Stop")} variant="secondary" size="icon-sm" onClick={() => void chat.stop()}>
                <Square />
              </IconButton>
            )}
            {(!chat.busy || hasContent) && (
              <IconButton label={chat.busy ? t("现在补充", "Send now") : t("发送", "Send")} variant="primary" size="icon-sm" type="submit" disabled={!usable || !hasContent}>
                <ArrowUp />
              </IconButton>
            )}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept={IMAGE_TYPES.join(",")}
            multiple
            hidden
            aria-label={t("选择要附上的图片", "Choose pictures to attach")}
            onChange={(e) => {
              const list = [...(e.currentTarget.files ?? [])]
              e.currentTarget.value = ""
              void attach(list)
            }}
          />
        </div>
        {/* One row whatever the width: the choices' labels are cut short before anything wraps. Hidden while the
            empty chat's own button leads to the same settings; once set up, it's how the model is changed. */}
        {!setupFirst && <div className="mt-1.5 flex min-w-0 items-center gap-1">
          <button
            type="button"
            className={cn(
              "flex min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-caption text-muted-foreground hover:text-foreground",
              // Just the agent's name beside its choices: that stays whole, the choices give way.
              agent && !agent.problem && "shrink-0",
            )}
            onClick={() => setSettingsOpen(true)}
          >
            <Settings2 className="size-3.5 shrink-0" />
            {/* Until it's known that an outside agent answers and how it is, no name: not the built-in model's for a second, then Codex. */}
            <span className="truncate">
              {!agents && use !== "builtin" ? "\u00a0" : agent ? (agent.problem ? t(`${agent.name} · 还不能用`, `${agent.name} · not ready`) : agent.name) : current ? `${current.name} · ${current.model || current.defaultModel || t("还没填模型名", "No model name yet")}` : t("配置模型", "Set up model")}
            </span>
          </button>
          {agent && !agent.problem && <AgentOptions chat={chat} agent={agent} />}
        </div>}
      </form>
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-(--z-bench-notice) flex items-center justify-center rounded-lg border-2 border-dashed border-ring bg-background/90 px-6 text-center text-body" role="status">
          {noPictures ?? t("松开，把图片附到消息里", "Drop to attach the pictures to your message")}
        </div>
      )}
      <ModelSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} onSaved={setSettings} onAgents={setAgents} />
    </div>
  )
}

/** Pictures waiting in the input: each can be taken out again before sending. */
function AttachedRow({ images, onRemove }: { images: Attached[]; onRemove: (id: string) => void }) {
  return (
    <ul aria-label={t("要附上的图片", "Pictures to attach")} className="mb-1 flex gap-2 overflow-x-auto pt-1.5 pr-1.5 pb-1">
      {images.map((i) => (
        <li key={i.id} className="relative shrink-0">
          <img src={i.url} alt={i.name} title={i.name} className="size-14 rounded-md border bg-card object-cover" />
          <button
            type="button"
            aria-label={t(`去掉「${i.name}」`, `Remove “${i.name}”`)}
            title={t("去掉", "Remove")}
            className="absolute -top-1.5 -right-1.5 flex size-5 items-center justify-center rounded-full border bg-background text-muted-foreground hover:text-foreground focus-inset"
            onClick={() => onRemove(i.id)}
          >
            <X className="size-3" />
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * Said while the turn ran: on its way into it (it shows in the answer once it went), or not taken
 * there and going as the next message, unless taken out here.
 */
function QueuedRow({ queued, onRemove }: { queued: Queued; onRemove: () => void }) {
  const n = queued.images.length
  return (
    <div role="group" aria-label={queued.waiting ? t("正在交给它的话", "On its way in") : t("等着发的消息", "Waiting to send")} className="mb-2 flex min-h-(--control-sm) min-w-0 items-center gap-1.5 rounded-md border border-dashed bg-muted/50 py-0.5 pr-0.5 pl-2 text-small">
      {queued.waiting ? <Spinner className="size-3.5 shrink-0" /> : <Clock className="size-3.5 shrink-0 text-muted-foreground" />}
      <span className="shrink-0 font-medium">{queued.waiting ? t("等它读到", "Waiting for it to read this") : t("这一轮做完就发", "Sends when this turn ends")}</span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        {queued.text.replace(/\s+/g, " ")}
        {n ? t(`（${n} 张图）`, ` (${n === 1 ? "1 picture" : `${n} pictures`})`) : ""}
      </span>
      {!queued.waiting && (
        <IconButton label={t("不发了", "Don’t send it")} size="icon-sm" onClick={onRemove}>
          <X />
        </IconButton>
      )}
    </div>
  )
}

/**
 * The person's open notes, over the input: what they say at a glance, and one click to have the
 * agent work through them (the words go into the conversation like anything typed). Gone while a
 * turn runs; back after it if any are still open. The text opens the notes tab.
 */
function NotesToSend({ notes, usable, onSend }: { notes: OpenNotes; usable: boolean; onSend: () => void }) {
  const list = [...notes.list].sort((a, b) => a.n - b.n)
  return (
    <div role="group" aria-label={t("未处理的备注", "Open notes")} className="mb-2 flex min-w-0 items-center gap-1 rounded-md border bg-muted/50 py-1 pr-1 pl-2">
      <button
        type="button"
        title={t("看全部备注", "See all notes")}
        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-sm text-left text-small"
        onClick={notes.onShow}
      >
        <MessageSquareText className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="shrink-0 font-medium">{t(`${list.length} 条备注`, list.length === 1 ? "1 note" : `${list.length} notes`)}</span>
        <span className="min-w-0 truncate text-muted-foreground">
          {list.map((n, i) => (
            <React.Fragment key={n.id}>
              {i > 0 && " · "}
              <span className="font-medium text-foreground tabular">{n.n}</span> {n.text.replace(/\s+/g, " ").trim() || t("（只标了位置）", "(location only)")}
            </React.Fragment>
          ))}
        </span>
      </button>
      <Tooltip content={t("让 agent 按这些备注改", "Have the agent work through these notes")}>
        <Button size="sm" variant="primary" className="shrink-0" disabled={!usable} onClick={onSend}>
          <ArrowUp />
          {t("发送", "Send")}
        </Button>
      </Tooltip>
    </div>
  )
}

/**
 * The agent's model, reasoning and permission choices for this conversation: what its session
 * offers (or offered last time), applied to the session at once and kept as the defaults.
 */
function AgentOptions({ chat, agent }: { chat: Assistant; agent: AgentInfo }) {
  const [options, setOptions] = React.useState<AgentOption[]>([])
  // Read again when a turn starts and ends (the agent may change them); they're only locked while it runs.
  React.useEffect(() => {
    let alive = true
    const read = () => void turnery.agentOptions(chat.id).then((o) => alive && setOptions(o))
    const off = turnery.onAgentOptionsChanged?.(read)
    read()
    return () => {
      alive = false
      off?.()
    }
  }, [chat.id, chat.busy, agent.id])
  const label: Record<string, string> = { model: t("模型", "Model"), reasoning_effort: t("推理强度", "Reasoning"), effort: t("推理强度", "Reasoning"), mode: agent.id === "opencode" ? t("模式", "Mode") : t("权限", "Permissions") }
  return (
    <>
      {options.map((o, i) => (
        <Select
          key={o.id}
          aria-label={label[o.id] ?? o.name}
          className={cn(
            "h-6 w-auto gap-1 border-0 bg-transparent px-1.5 text-caption text-muted-foreground shadow-none hover:bg-accent hover:text-foreground [&>svg]:size-3.5 [&>svg]:shrink-0",
            // Too narrow for all of them: the last one (permissions, the longest label) gives way
            // first; the short ones before it keep their words unless they'd take over a third.
            i === options.length - 1 ? "max-w-40" : "max-w-[30%] shrink-0",
          )}
          disabled={chat.busy}
          value={o.value}
          onValueChange={(v) => {
            setOptions((all) => all.map((x) => (x.id === o.id ? { ...x, value: v } : x)))
            void turnery.setAgentOption(chat.id, o.id, v).then(setOptions)
          }}
          options={o.choices.map((c) => ({ value: c.value, label: o.id === "mode" ? (MODE_LABEL[c.value] ?? c.name) : o.id === "model" ? modelLabel(c.name) : c.name }))}
        />
      ))}
    </>
  )
}

/** The agents' modes, said the way the chat window says them: Codex's permissions, OpenCode's agents. */
const MODE_LABEL: Record<string, string> = {
  "read-only": t("只读，改动先问", "Read-only, asks first"),
  "workspace-write": t("可改项目文件", "Can edit project files"),
  agent: t("自动审查", "Auto review"),
  build: t("建模（改动先问）", "Build (asks before edits)"),
  plan: t("只出方案", "Plan only"),
}

/** The conversation's name; click to rename it. */
function ChatTitle({ chat }: { chat: Assistant }) {
  const [editing, setEditing] = React.useState(false)
  const [draft, setDraft] = React.useState("")
  if (editing)
    return (
      <Input
        autoFocus
        aria-label={t("对话名称", "Chat name")}
        value={draft}
        className="h-7 min-w-0 flex-1 text-small"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setEditing(false)
          void chat.rename(draft)
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) (e.target as HTMLInputElement).blur()
          if (e.key === "Escape") {
            setDraft(chat.title)
            setEditing(false)
          }
        }}
      />
    )
  return (
    <button
      type="button"
      title={t("改名", "Rename")}
      className="min-w-0 truncate rounded-md px-1 py-0.5 text-left text-small font-medium hover:bg-accent"
      onClick={() => {
        setDraft(chat.title)
        setEditing(true)
      }}
    >
      {chat.title}
    </button>
  )
}

/** Past conversations held here (or everywhere): open one to look back or carry on. */
function HistoryButton({ chat }: { chat: Assistant }) {
  const [open, setOpen] = React.useState(false)
  const now = useNow(30_000)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <IconButton label={t("历史对话", "Past chats")} size="icon-sm">
          <History />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex h-64 w-md flex-col p-0">
        <div className="flex items-center gap-2 border-b px-3 py-2">
          <span className="text-small font-medium">{t("历史对话", "Past chats")}</span>
          <span className="flex-1" />
          <Segmented
            size="sm"
            aria-label={t("范围", "Scope")}
            value={chat.scope}
            onValueChange={(v) => chat.setScope(v as "here" | "all")}
            options={[
              { value: "here", label: t("这个项目", "This project") },
              { value: "all", label: t("全部", "All") },
            ]}
          />
        </div>
        {chat.history.length === 0 ? (
          <p className="grid flex-1 place-items-center px-3 text-center text-small text-muted-foreground">{t("还没有保存的对话。每一轮回答完都会自动保存。", "No saved chats yet. Each chat is saved after every answer.")}</p>
        ) : (
          <ul className="min-h-0 flex-1 overflow-y-auto py-1" aria-label={t("历史对话", "Past chats")}>
            {chat.history.map((c) => (
              <li key={c.id} className="group flex items-center">
                <button
                  type="button"
                  disabled={chat.busy}
                  aria-current={c.id === chat.id || undefined}
                  className={cn("flex min-w-0 flex-1 flex-col px-3 py-1.5 text-left focus-inset hover:bg-accent disabled:opacity-50", c.id === chat.id && "bg-selected hover:bg-selected")}
                  onClick={() => {
                    void chat.open(c.id)
                    setOpen(false)
                  }}
                >
                  <span className="truncate text-small">{c.title}</span>
                  <span className="truncate text-caption text-faint-foreground">
                    {ago(c.updatedAt, now)} · {t(`${c.count} 条`, c.count === 1 ? "1 message" : `${c.count} messages`)}
                    {chat.scope === "all" && c.project ? ` · ${c.project.split(/[\\/]/).pop()}` : ""}
                  </span>
                </button>
                <IconButton label={t("删除这段对话", "Delete this chat")} size="icon-sm" className="mr-1.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" disabled={chat.busy && c.id === chat.id} onClick={() => void chat.remove(c.id)}>
                  <Trash2 />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}

/** The messages, kept at the bottom while the answer grows unless the person scrolled up to read. */
function Conversation({ chat, agent, usable, signIn, onSettings }: { chat: Assistant; agent: AgentInfo | null; usable: boolean; signIn?: string; onSettings: () => void }) {
  const box = React.useRef<HTMLDivElement>(null)
  const stuck = React.useRef(true)
  React.useEffect(() => {
    stuck.current = true
  }, [chat.id])
  React.useLayoutEffect(() => {
    const el = box.current
    if (el && stuck.current) el.scrollTop = el.scrollHeight
  }, [chat.messages, chat.busy, chat.id])
  const last = chat.messages.at(-1)
  const images = React.useMemo(() => conversationImages(chat.messages), [chat.messages])
  const [shown, setShown] = React.useState<string | null>(null)
  return (
    <ViewImage.Provider value={setShown}>
      <div
        ref={box}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
        aria-label={t("和助手的对话", "Chat with the assistant")}
        role="log"
        onScroll={(e) => {
          const el = e.currentTarget
          stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
        }}
      >
        {chat.messages.length === 0 ? (
          <div className="pt-6 text-body text-muted-foreground">
            <p className="text-heading font-semibold text-foreground">{t("用说的来建和改", "Build and change by talking")}</p>
            <p className="mt-2">{t("说出要做什么，你会看到它一步步做。", "Say what you want, and watch it work step by step.")}</p>
            {!usable && signIn && <SignInFirst preset={signIn} onSettings={onSettings} />}
            {!usable && !signIn && (
              <Button className="mt-4" variant="primary" onClick={onSettings}>
                {agent ? t(`看看 ${agent.name} 差什么`, `See what ${agent.name} needs`) : t("先配置模型", "Set up a model first")}
              </Button>
            )}
          </div>
        ) : (
          <ol className="flex flex-col gap-4">
            {chat.messages.map((m) => (
              <li key={m.id}>
                <Message message={m} live={chat.busy && m === last} />
              </li>
            ))}
          </ol>
        )}
        {chat.busy && <TurnStatus chat={chat} />}
        {chat.error && !chat.busy && <p className="mt-3 text-small text-destructive">{chat.error.message}</p>}
      </div>
      <ImageViewer images={images} shown={shown} onShow={setShown} />
    </ViewImage.Provider>
  )
}

/** The website's first visit: sign in with one click, or use a key from another provider. */
function SignInFirst({ preset, onSettings }: { preset: string; onSettings: () => void }) {
  const { leaving, signIn } = useSignIn()
  return (
    <>
      <p className="mt-2">{t("模型用你自己的账号，费用由你和服务商结算。", "It runs on your own model account; the provider bills you.")}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="primary" loading={leaving} onClick={() => void signIn(preset)}>
          {t("用 OpenRouter 登录", "Sign in with OpenRouter")}
        </Button>
        <Button variant="secondary" onClick={onSettings}>
          {t("填自己的 key", "Use my own key")}
        </Button>
      </div>
    </>
  )
}

/** Opens a picture from a tool call in the viewer (by its id; the viewer pages through all of them). */
const ViewImage = React.createContext<(id: string) => void>(() => {})

/** Shows the linked file in its folder (Finder; the website downloads it), from a link or a path in an answer. */
const revealFile = (path: string) => void turnery.reveal(path).catch((e: unknown) => notify.error(String((e as Error)?.message ?? e)))

/** Earlier messages don't change: only the one being written re-renders while it streams. */
const Message = React.memo(function Message({ message, live }: { message: UIMessage; live: boolean }) {
  if (message.role === "user") {
    const pictures = attachedImages(message)
    return (
      <div className="ml-8 rounded-lg bg-accent px-3 py-2 text-body whitespace-pre-wrap">
        {pictures.length > 0 && <Pictures owner={message.id} srcs={pictures.map((p) => p.url)} />}
        {message.parts.map((p, i) => (p.type === "text" ? <span key={i}>{p.text}</span> : null))}
      </div>
    )
  }
  const meta = message.metadata as { usage?: TurnUsage; durationMs?: number } | undefined
  return (
    <div className="flex flex-col gap-2">
      {answerBlocks(message.parts).map((b) => {
        switch (b.kind) {
          case "text":
            return <Markdown key={b.key} text={b.text} streaming={live && b.streaming} className="text-body" onFile={revealFile} />
          case "steps":
            return <Steps key={b.key} items={b.items} live={live} />
          case "permission":
            return <PermissionRow key={b.key} id={b.id} card={b.card} live={live} />
          case "notice":
            return <NoticeRow key={b.key} notice={b.notice} live={live} />
          case "steer":
            return (
              <div key={b.key} className="ml-8 rounded-lg bg-accent px-3 py-2 text-body whitespace-pre-wrap">
                <p className={cn("mb-0.5 text-caption", b.note.failed ? "text-destructive" : "text-muted-foreground")}>{b.note.failed ? t("做的过程中补充，但它没收到", "Added while it worked, but it didn’t get this") : t("做的过程中补充", "Added while it worked")}</p>
                {b.note.images?.length ? <Pictures owner={`${message.id}:${b.id}`} srcs={b.note.images} /> : null}
                {b.note.text}
              </div>
            )
        }
      })}
      {meta && !live && <UsageLine usage={meta.usage} durationMs={meta.durationMs} />}
    </div>
  )
})

/** Pictures the person attached, in their message: a click opens the viewer. */
function Pictures({ owner, srcs }: { owner: string; srcs: string[] }) {
  const view = React.useContext(ViewImage)
  return (
    <div className="mb-1.5 flex flex-wrap gap-1.5 whitespace-normal">
      {srcs.map((src, i) => (
        <button
          key={i}
          type="button"
          aria-label={t(`看大图：附图 ${i + 1}`, `Enlarge picture ${i + 1}`)}
          className="shrink-0 rounded border bg-card hover:border-ring focus-inset"
          onClick={() => view(attachedId(owner, i))}
        >
          <img src={src} alt={t(`附图 ${i + 1}`, `Picture ${i + 1}`)} className="h-20 max-w-40 rounded object-cover" />
        </button>
      ))}
    </div>
  )
}

/** Tool calls and thinking that follow each other: one line each, close together. */
function Steps({ items, live }: { items: StepItem[]; live: boolean }) {
  return (
    <div className="-mx-1.5 flex flex-col">
      {items.map((s) => (s.kind === "tool" ? <ToolRow key={s.key} part={s.part} /> : <Reasoning key={s.key} text={s.text} live={live && s.streaming} />))}
    </div>
  )
}

/** A step's line: icon, title, then what it said, cut to one line; a click opens the rest below. */
function StepLine({ icon, title, detail, tone = "muted", open, onToggle, label }: { icon: React.ReactNode; title: React.ReactNode; detail?: string; tone?: "muted" | "faint" | "error"; open: boolean; onToggle?: () => void; label?: string }) {
  const body = (
    <>
      {icon}
      <span className="shrink-0 font-medium">{title}</span>
      {detail && <span className={cn("min-w-0 flex-1 truncate", tone === "error" ? "text-destructive" : tone === "faint" ? "text-faint-foreground" : "text-muted-foreground")}>{detail}</span>}
      {onToggle && <ChevronRight className={cn("ml-auto size-3.5 shrink-0 text-faint-foreground opacity-0 transition-transform duration-(--duration-fast) group-hover:opacity-100 group-focus-visible:opacity-100", open && "rotate-90 opacity-100")} />}
    </>
  )
  const line = "flex w-full min-w-0 items-center gap-2 rounded-md px-1.5 py-0.5 text-left text-small"
  // Nothing more to open: a plain line (a disabled button would also swallow the icon's hover).
  if (!onToggle)
    return (
      <div className={line} aria-label={label} role={label ? "group" : undefined}>
        {body}
      </div>
    )
  return (
    <button type="button" aria-expanded={open} aria-label={label} onClick={onToggle} className={cn(line, "group hover:bg-accent focus-inset")}>
      {body}
    </button>
  )
}

/** The rest of a step, under its line, lined up with the title. */
function StepMore({ children }: { children: React.ReactNode }) {
  return <div className="mt-0.5 mb-1.5 ml-[1.375rem] space-y-1.5 border-l pr-1.5 pl-3">{children}</div>
}

/**
 * What the model is thinking. While it thinks, the latest lines show as they come (a long silence
 * was the worst part of waiting); afterwards it folds into one line that opens on a click.
 */
function Reasoning({ text, live }: { text: string; live: boolean }) {
  const [open, setOpen] = React.useState(false)
  const tail = React.useRef<HTMLDivElement>(null)
  React.useLayoutEffect(() => {
    if (live && tail.current) tail.current.scrollTop = tail.current.scrollHeight
  }, [text, live])
  if (live)
    return (
      <div className="px-1.5 py-0.5 text-small text-faint-foreground">
        <div className="flex items-center gap-2">
          <span className="flex size-4 shrink-0 items-center justify-center">
            <Spinner className="size-3.5" />
          </span>
          {t("思考中", "Thinking")}
        </div>
        <div ref={tail} className="mt-0.5 mb-1 ml-[0.4375rem] max-h-24 overflow-hidden border-l pl-[0.9375rem] whitespace-pre-wrap">
          {text}
        </div>
      </div>
    )
  // Codex writes a bold heading per thought: the first one, without its stars, says what it was about.
  const gist = (text.split("\n").find((l) => l.trim()) ?? "").replace(/^[\s#>]+/, "").replace(/\*\*|__|`/g, "").trim()
  return (
    <div>
      <StepLine
        icon={
          <span className="flex size-4 shrink-0 items-center justify-center">
            <Brain className="size-3.5 text-faint-foreground" />
          </span>
        }
        title={<span className="text-muted-foreground">{t("思考过程", "Reasoning")}</span>}
        detail={gist}
        tone="faint"
        open={open}
        onToggle={() => setOpen((o) => !o)}
      />
      {open && (
        <StepMore>
          {/* Plain text, as before: Markdown's site links need a router the desktop window doesn't have. */}
          <p className="text-small whitespace-pre-wrap text-muted-foreground">{text}</p>
        </StepMore>
      )}
    </div>
  )
}

/**
 * The agent's own words for its choices, in Chinese (Codex's, codex-acp 2.10; OpenCode's). Translated sentence
 * by sentence, never by kind: two choices of one kind can mean different things ("continue without
 * running it" and "tell Codex what to do differently" are both a rejection). Anything else shows as
 * the agent wrote it.
 */
const CHOICE_ZH: Record<string, string> = {
  Allow: "允许",
  "Allow for this session": "这次对话都允许",
  Deny: "拒绝",
  Cancel: "取消",
  "Yes, proceed": "可以，继续",
  "Yes, just this once": "可以，只这一次",
  "Yes, and don't ask again for this command in this session": "可以，这次对话里这个命令不用再问",
  "Yes, and allow this host for this conversation": "可以，这次对话里允许访问这个网站",
  "Yes, and allow these permissions for this session": "可以，这次对话里给它这些权限",
  "Yes, and don't ask again for these files": "可以，这些文件不用再问",
  "No, continue without running it": "不行，不运行它，接着做",
  "No, and tell Codex what to do differently": "不行，我来告诉它怎么改",
  "Yes, implement this plan": "可以，按这个计划做",
  "Allow once": "允许这一次",
  Reject: "拒绝",
}
const choiceLabel = (label: string) => (CHOICE_ZH[label] ? t(CHOICE_ZH[label], label) : label)

/** The agent asks before doing something: what it wants to do, and the person's answer. */
function PermissionRow({ id, card, live }: { id: string; card: PermissionCard; live: boolean }) {
  const [sent, setSent] = React.useState<string | null>(null)
  const answer = card.answer ?? sent
  const chosen = card.options.find((o) => o.id === answer)
  const open = !answer && live
  return (
    <div className={cn("rounded-md border px-2.5 py-2", open && "border-warning")} role={open ? "alert" : undefined}>
      <div className="flex items-start gap-2 text-small">
        <ShieldQuestion className={cn("mt-0.5 size-3.5 shrink-0", open ? "text-warning" : "text-muted-foreground")} />
        <span className="min-w-0 flex-1 font-medium">{card.title || commandLabel(`agent-${card.kind ?? "other"}`)}</span>
      </div>
      {card.detail && card.detail !== card.title && <pre className="mt-1 max-h-32 overflow-auto font-mono text-caption whitespace-pre-wrap text-muted-foreground">{card.detail}</pre>}
      {open ? (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {card.options.map((o) => (
            <Button
              key={o.id}
              size="sm"
              variant={o.kind === "allow_once" ? "primary" : o.kind.startsWith("allow") ? "secondary" : "ghost"}
              onClick={() => {
                setSent(o.id)
                void turnery.answerPermission(id, o.id)
              }}
            >
              {choiceLabel(o.label)}
            </Button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-caption text-faint-foreground">
          {chosen ? t(`你选了：${choiceLabel(chosen.label)}`, `You chose: ${chosen.label}`) : t("没有回答，已取消", "Not answered; canceled")}
        </p>
      )}
    </div>
  )
}

/**
 * The agent's own notice is a quiet line in its own words: faint for information (a compacted
 * context), marked for a warning or an error, which may be all the answer has (a hook stopped the
 * turn). The approval notice says the agent waits for an approval that never came here: the
 * person's own agent setup took it (an approval app hooked into Codex). Gone once the wait is over.
 */
function NoticeRow({ notice, live }: { notice: AgentNotice; live: boolean }) {
  if (notice.kind === "agent") {
    const error = notice.severity === "error"
    const marked = error || notice.severity === "warning"
    const Icon = error ? CircleAlert : TriangleAlert
    return (
      <div role="note" className={cn("flex items-start gap-1.5 text-caption", marked ? "text-muted-foreground" : "text-faint-foreground")}>
        {marked && <Icon className={cn("mt-0.5 size-3 shrink-0", error ? "text-destructive" : "text-warning")} />}
        <p className="min-w-0 whitespace-pre-line">{notice.description ? `${notice.title}\n${notice.description}` : notice.title}</p>
      </div>
    )
  }
  if (!notice.active || !live) return null
  return (
    <div role="status" className="flex items-start gap-2 rounded-md border border-warning px-2.5 py-2 text-small">
      <ShieldQuestion className="mt-0.5 size-3.5 shrink-0 text-warning" />
      <p>
        {t(
          "它在等你批准，请求发到了你自己的审批工具。去那里处理，或点「停止」。",
          "It’s waiting for your approval, which went to your own approval tool. Handle it there, or click Stop.",
        )}
      </p>
    </div>
  )
}

/** Each command's picture: the row's icon, green when it worked. */
const TOOL_ICONS: Record<string, LucideIcon> = {
  guide: BookOpen,
  open_part: FolderOpen,
  open_project: FolderOpen,
  list_parts: List,
  get_state: FileText,
  set_params: SlidersHorizontal,
  edit_feature: PencilLine,
  delete_feature: Trash2,
  inspect: ScanSearch,
  set_tree: ListTree,
  move_feature: ArrowUpDown,
  undo: Undo2,
  history: History,
  restore_version: Undo2,
  redo: Redo2,
  look: Eye,
  measure: Ruler,
  check: ListChecks,
  set_appearance: Palette,
  export: Download,
  import: FileInput,
  get_notes: MessageSquareText,
  resolve_note: MessageSquareReply,
  request_pick: MousePointerClick,
  show: Crosshair,
  sketch: PenTool,
  "agent-execute": SquareTerminal,
  "agent-read": FileText,
  "agent-edit": FilePen,
  "agent-delete": FileX,
  "agent-move": FileInput,
  "agent-search": Search,
  "agent-fetch": Globe,
  "agent-think": Brain,
  "agent-switch_mode": ToggleLeft,
  "agent-mcp": Plug,
}
// Every other command builds a feature (extrude, fillet, shell…); anything unknown is a tool.
const toolIcon = (name: string): LucideIcon => TOOL_ICONS[name] ?? (name.startsWith("agent-") ? Wrench : Box)

/**
 * One command the assistant ran, on one line: its icon (green: it worked; a red cross: it failed;
 * grey: still running; hover for the command's own name), what it is, the first line of the result.
 * A click shows the whole result and the arguments; pictures (`look`) sit under the line.
 */
function ToolRow({ part }: { part: ToolPart }) {
  const [open, setOpen] = React.useState(false)
  const view = React.useContext(ViewImage)
  const s = toolSummary(part)
  const failed = s.done && !s.ok
  const more = Boolean(s.text || s.args || (s.name.startsWith("agent-") && s.target))
  const images = part.output?.images ?? []
  const dropped = part.output?.imagesDropped ?? 0
  const state = !s.done ? t("进行中", "running") : s.ok ? t("完成", "done") : t("失败", "failed")
  return (
    <div>
      <StepLine
        icon={
          <Tooltip content={<span className="font-mono">{s.name}</span>}>
            <span className="flex size-4 shrink-0 items-center justify-center" data-testid="tool-icon">
              {failed ? <X className="size-3.5 text-destructive" /> : React.createElement(toolIcon(s.name), { className: cn("size-3.5", s.done ? "text-success" : "animate-pulse text-faint-foreground") })}
            </span>
          </Tooltip>
        }
        title={commandLabel(s.name)}
        detail={[s.target, s.line].filter(Boolean).join(" · ")}
        tone={failed ? "error" : "muted"}
        label={[t(`${commandLabel(s.name)}（${state}）`, `${commandLabel(s.name)} (${state})`), s.target, s.line].filter(Boolean).join(" · ")}
        open={open}
        onToggle={more ? () => setOpen((o) => !o) : undefined}
      />
      {open && (
        <StepMore>
          {s.name.startsWith("agent-") && s.target && <pre className="font-mono text-caption break-words whitespace-pre-wrap">{s.target}</pre>}
          {s.text && <pre className={cn("max-h-64 overflow-auto text-caption break-words whitespace-pre-wrap", s.name === "agent-execute" ? "font-mono" : "font-sans", failed ? "text-destructive" : "text-muted-foreground")}>{s.text}</pre>}
          {s.args && (
            <div>
              <p className="text-caption text-faint-foreground">{t("参数", "Arguments")}</p>
              <pre className="max-h-48 overflow-auto font-mono text-caption break-words whitespace-pre-wrap text-muted-foreground">{s.args}</pre>
            </div>
          )}
        </StepMore>
      )}
      {images.length > 0 ? (
        <div className="mt-0.5 mb-1.5 ml-[1.375rem] flex gap-1.5 overflow-x-auto pr-1.5">
          {images.map((src, i) => (
            <button
              key={i}
              type="button"
              aria-label={t(`看大图：视图 ${i + 1}`, `Enlarge view ${i + 1}`)}
              className="shrink-0 rounded border bg-card hover:border-ring focus-inset"
              onClick={() => view(imageId(part, i))}
            >
              <img src={src} alt={t(`视图 ${i + 1}`, `View ${i + 1}`)} className="h-20 rounded" />
            </button>
          ))}
        </div>
      ) : dropped ? (
        <p className="mb-1 ml-[1.375rem] text-caption text-faint-foreground">{t(`${dropped} 张视图没有保存`, dropped === 1 ? "1 view wasn’t saved" : `${dropped} views weren’t saved`)}</p>
      ) : null}
    </div>
  )
}

/**
 * The pictures of the conversation, one at a time and as large as the window allows: ← → or the
 * buttons page through all of them, Esc closes.
 */
function ImageViewer({ images, shown, onShow }: { images: ReturnType<typeof conversationImages>; shown: string | null; onShow: (id: string | null) => void }) {
  const at = shown ? images.findIndex((x) => x.id === shown) : -1
  const cur = at >= 0 ? images[at] : null
  const go = (step: number) => {
    const next = images[at + step]
    if (next) onShow(next.id)
  }
  return (
    <Dialog open={Boolean(cur)} onOpenChange={(o) => !o && onShow(null)}>
      {cur && (
        <DialogContent
          size="xl"
          aria-describedby={undefined}
          // Focus the picture's box, not the ‹ button: its tooltip would cover the picture.
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            ;(e.currentTarget as HTMLElement).focus()
          }}
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return
            e.preventDefault()
            go(e.key === "ArrowLeft" ? -1 : 1)
          }}
        >
          <DialogHeader
            title={
              cur.tool === null
                ? cur.count > 1
                  ? t(`附图 ${cur.index + 1}`, `Attached picture ${cur.index + 1}`)
                  : t("附图", "Attached picture")
                : cur.count > 1
                  ? t(`${commandLabel(cur.tool)} · 视图 ${cur.index + 1}`, `${commandLabel(cur.tool)} · view ${cur.index + 1}`)
                  : commandLabel(cur.tool)
            }
          />
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-14">
            <img src={cur.src} alt={cur.tool === null ? t(`附图 ${cur.index + 1}`, `Picture ${cur.index + 1}`) : t(`视图 ${cur.index + 1}`, `View ${cur.index + 1}`)} className="max-h-full max-w-full rounded-md border bg-card object-contain" />
            <IconButton label={t("上一张（←）", "Previous (←)")} variant="secondary" className="absolute top-1/2 left-3 -translate-y-1/2" disabled={at <= 0} onClick={() => go(-1)}>
              <ChevronLeft />
            </IconButton>
            <IconButton label={t("下一张（→）", "Next (→)")} variant="secondary" className="absolute top-1/2 right-3 -translate-y-1/2" disabled={at >= images.length - 1} onClick={() => go(1)}>
              <ChevronRight />
            </IconButton>
          </div>
          <p className="shrink-0 py-3 text-center text-caption text-muted-foreground tabular" aria-live="polite">
            {at + 1} / {images.length}
          </p>
        </DialogContent>
      )}
    </Dialog>
  )
}

/**
 * Tokens the turn used, short, and how long it took; the exact counts and the cached share on hover
 * (and for screen readers).
 */
function UsageLine({ usage, durationMs }: { usage?: TurnUsage; durationMs?: number }) {
  const words = usageWords(usage, durationMs)
  if (!words) return null
  return (
    <Tooltip content={words.detail} side="bottom">
      <p className="w-fit text-caption text-faint-foreground tabular">
        {words.line}
        <span className="sr-only">{words.detail}</span>
      </p>
    </Tooltip>
  )
}

/** What the turn is doing right now, under the conversation while it runs, with how long it has taken. */
function TurnStatus({ chat }: { chat: Assistant }) {
  const [start] = React.useState(() => Date.now())
  const now = useNow(1000)
  // Said the way the answer's line will say it once it's done.
  return (
    <div role="status" className="mt-3 flex items-center gap-2 text-small text-muted-foreground">
      <Spinner className="size-3.5" />
      <span className="truncate">{activity(chat)}…</span>
      {now - start >= 2500 && <span className="ml-auto shrink-0 text-caption text-faint-foreground tabular">{durationWords(now - start)}</span>}
    </div>
  )
}
