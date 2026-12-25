// What the person says to the agent: the input with its pictures, what waits to go, and who answers. The chat
// panel and the start page have the same one.
import * as React from "react"
import { ArrowUp, Clock, ImagePlus, Settings2, Square, X } from "lucide-react"
import { IconButton } from "@/components/ui/button"
import { Textarea } from "@/components/ui/input"
import { Select } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { notify } from "@/components/ui/toast"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { draggingFiles, IMAGE_TYPES, MAX_IMAGES, pictureFiles, type Attached } from "../attach"
import { turnery } from "../bridge"
import { modelLabel } from "../chat-view"
import type { AgentInfo, AgentOption } from "../core/protocol"
import type { Assistant, Queued } from "../use-assistant"
import { ModelSettingsDialog } from "./model-settings"
import type { Answerer } from "./use-answerer"

/** Pictures dropped anywhere on the conversation go into the message. */
export function PictureDrop({ who, className, children }: { who: Answerer; className?: string; children: React.ReactNode }) {
  const [dragging, setDragging] = React.useState(false)
  return (
    <div
      className={cn("relative flex min-h-0 flex-1 flex-col", className)}
      onDragEnter={(e) => {
        if (!draggingFiles(e.dataTransfer.types)) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragOver={(e) => {
        if (!draggingFiles(e.dataTransfer.types)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = who.noPictures ? "none" : "copy"
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(e) => {
        if (!draggingFiles(e.dataTransfer.types)) return
        e.preventDefault()
        setDragging(false)
        void who.attach([...e.dataTransfer.files])
      }}
    >
      {children}
      {dragging && (
        <div className="pointer-events-none absolute inset-2 z-(--z-bench-notice) flex items-center justify-center rounded-lg border-2 border-dashed border-ring bg-background/90 px-6 text-center text-body" role="status">
          {who.noPictures ?? t("松开，把图片附到消息里", "Drop to attach the pictures to your message")}
        </div>
      )}
    </div>
  )
}

/**
 * `above`: over the input (the open notes). `before`: first in the row under it (where a new project goes).
 * `eager`: it can be typed in before a model or an agent is set up; sending then opens the settings, and what
 * was typed stays.
 */
export function Composer({ chat, who, placeholder, above, before, eager = false, autoFocus, className }: { chat: Assistant; who: Answerer; placeholder: string; above?: React.ReactNode; before?: React.ReactNode; eager?: boolean; autoFocus?: boolean; className?: string }) {
  const { draft: text, setDraft: setText } = chat
  const { agent, usable, noPictures } = who
  const hasContent = Boolean(text.trim() || chat.images.length)
  const canType = usable || eager
  const submit = () => {
    if (!hasContent) return
    if (!usable) {
      if (eager && who.known) who.openSettings()
      return
    }
    const pictures = chat.images
    if (chat.busy) void chat.steer(text, pictures)
    else if (!chat.send(text, pictures)) return
    setText("")
    chat.setImages([])
  }
  const fileInput = React.useRef<HTMLInputElement>(null)
  return (
    <form
      className={cn("shrink-0", className)}
      onSubmit={(e) => {
        e.preventDefault()
        submit()
      }}
    >
      {above}
      {chat.queued.map((q) => (
        <QueuedRow key={q.id} queued={q} onRemove={() => chat.unqueue(q.id)} />
      ))}
      {chat.images.length > 0 && <AttachedRow images={chat.images} onRemove={(id) => chat.setImages((cur) => cur.filter((i) => i.id !== id))} />}
      <div className="relative">
        {/* A block: inline, the line's descent under it made this box taller and put the button on the border. */}
        <Textarea
          rows={3}
          value={text}
          disabled={!canType}
          autoFocus={autoFocus}
          aria-label={agent ? t(`对 ${agent.name} 说`, `Message ${agent.name}`) : t("对助手说", "Message the assistant")}
          // Not usable yet: the button in the empty chat says what's missing, so the field doesn't say it again.
          placeholder={
            !canType
              ? t("说要做什么", "Say what you want")
              : chat.busy
                ? agent
                  ? t("补充一句，它做的过程中会读到", "Add something; it reads it while it works")
                  : t("补充一句，它下一步会读到", "Add something; it reads it at its next step")
                : placeholder
          }
          className={cn("block max-h-[40vh] resize-none overflow-y-auto", chat.busy && hasContent ? "pr-30" : "pr-20")}
          onChange={(e) => setText(e.target.value)}
          onPaste={(e) => {
            const files = [...e.clipboardData.files]
            if (!pictureFiles(files).images.length) return
            // A picture with words on the clipboard (copied from a document): the words still paste.
            if (!e.clipboardData.types.includes("text/plain")) e.preventDefault()
            void who.attach(files)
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
            <IconButton label={chat.busy ? t("现在补充", "Send now") : t("发送", "Send")} variant="primary" size="icon-sm" type="submit" disabled={!canType || !hasContent}>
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
            void who.attach(list)
          }}
        />
      </div>
      {/* One row whatever the width: the choices' labels are cut short before anything wraps. In the panel it is
          hidden while the empty chat's own button leads to the same settings; once set up, it's how the model is changed. */}
      {(eager || !who.setupFirst) && (
        <div className="mt-1.5 flex min-w-0 items-center gap-1">
          {before}
          <button
            type="button"
            className={cn(
              "flex min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-caption text-muted-foreground hover:text-foreground",
              // Just the agent's name beside its choices: that stays whole, the choices give way.
              agent && !agent.problem && "shrink-0",
            )}
            onClick={who.openSettings}
          >
            <Settings2 className="size-3.5 shrink-0" />
            <span className="truncate">{who.name ?? "\u00a0"}</span>
          </button>
          {agent && !agent.problem && <AgentOptions chat={chat} agent={agent} />}
        </div>
      )}
      <ModelSettingsDialog open={who.settingsOpen} onOpenChange={who.setSettingsOpen} onSaved={who.setSettings} onAgents={who.setAgents} />
    </form>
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
