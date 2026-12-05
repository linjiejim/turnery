import * as React from "react"
import { useChat } from "@ai-sdk/react"
import type { ChatTransport, FileUIPart, UIMessage, UIMessageChunk } from "ai"
import { trimMessages } from "@/studio/trim"
import { locale, t } from "@/lib/i18n"
import { turnery } from "./bridge"
import { chatTitle, forStorage, newChatId, type ChatSummary } from "./core/chats"
import { withDuration } from "./chat-view"
import { MAX_IMAGES, type Attached } from "./attach"

/**
 * Said while a turn ran. `waiting`: on its way into the turn (the agent, or the built-in assistant's
 * next command, hasn't taken it yet); otherwise it wasn't taken and goes as the next message once
 * the turn ends.
 */
export type Queued = { id: string; text: string; images: Attached[]; waiting: boolean }

/** What goes as the next message: the waiting ones in order, as many as fit one message's pictures. */
export function nextBatch(queued: Queued[]): { now: Queued[]; later: Queued[] } {
  let n = 0
  let i = 0
  for (; i < queued.length; i++) {
    if (i > 0 && n + queued[i].images.length > MAX_IMAGES) break
    n += queued[i].images.length
  }
  return { now: queued.slice(0, i), later: queued.slice(i) }
}

const asFiles = (images: Attached[]): FileUIPart[] => images.map((i) => ({ type: "file", mediaType: i.mediaType, url: i.url, filename: i.name }))

/** Tool calls allowed per message before the loop stops and says so (the engine-side limit). */
export const MAX_STEPS = 30

/**
 * The chat's line to the main process: a turn is started with an id, its chunks come back as events
 * under that id, and the stream closes on the `null` that ends it. The model is never called from
 * the window (its CSP forbids it, and the key stays in the main process).
 */
function ipcTransport(): ChatTransport<UIMessage> {
  return {
    sendMessages: async ({ messages, abortSignal, body }) => {
      const id = `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      // The answer says how long the person waited for it: from here to its end.
      const sent = Date.now()
      let off = () => {}
      const stream = new ReadableStream<UIMessageChunk>({
        start(controller) {
          let closed = false
          const close = () => {
            if (closed) return
            closed = true
            off()
            controller.close()
          }
          off = turnery.onAssistant((from, chunk) => {
            if (from !== id || closed) return
            if (chunk === null) close()
            else controller.enqueue(withDuration(chunk as UIMessageChunk, Date.now() - sent))
          })
          abortSignal?.addEventListener("abort", () => {
            void turnery.assistantStop(id)
            close()
          })
        },
        cancel() {
          off()
          void turnery.assistantStop(id)
        },
      })
      // Old pictures stay out of the message: only the latest views matter to the model.
      // The conversation's id: an outside agent keeps one session per conversation.
      const chat = typeof (body as { chat?: unknown } | undefined)?.chat === "string" ? (body as { chat: string }).chat : undefined
      void turnery.assistantSend(id, trimMessages(messages), locale, chat).catch(() => undefined)
      return stream
    },
    reconnectToStream: async () => null,
  }
}

export type Assistant = ReturnType<typeof useAssistantState>

const AssistantContext = React.createContext<Assistant | null>(null)

/** The conversation, held by the window itself: it outlives switching parts, projects and panels. */
export function AssistantProvider({ project, part, children }: { project: string | null; part: string | null; children: React.ReactNode }) {
  const value = useAssistantState(project, part)
  return React.createElement(AssistantContext.Provider, { value }, children)
}

export function useAssistant(): Assistant {
  const a = React.useContext(AssistantContext)
  if (!a) throw new Error("useAssistant outside AssistantProvider")
  return a
}

type Meta = { id: string; title: string | null; project: string | null; part: string | null; createdAt: number }

function useAssistantState(project: string | null, part: string | null) {
  const transport = React.useMemo(() => ipcTransport(), [])
  // Re-render (and re-parse the Markdown) at most every 50 ms while an answer streams in.
  const chat = useChat({ transport, throttle: 50 })
  const busy = chat.status === "submitted" || chat.status === "streaming"
  const fresh = (): Meta => ({ id: newChatId(), title: null, project, part, createdAt: Date.now() })
  const [meta, setMeta] = React.useState<Meta>(fresh)
  const [history, setHistory] = React.useState<ChatSummary[]>([])
  const [scope, setScope] = React.useState<"here" | "all">("here")
  /** What the person is typing: kept when the panel moves between floating and docked. */
  const [draft, setDraft] = React.useState("")
  /** Pictures waiting in the input, kept with the draft. */
  const [images, setImages] = React.useState<Attached[]>([])
  const [queued, setQueued] = React.useState<Queued[]>([])
  /** The person pressed Stop: what waited doesn't go by itself; it goes back into the input. */
  const stopped = React.useRef(false)

  const refresh = React.useCallback(() => {
    void turnery
      .chats(scope)
      .then(setHistory)
      .catch(() => setHistory([]))
  }, [scope])
  React.useEffect(refresh, [refresh, project])

  // A conversation not begun yet belongs to wherever the window is when it begins.
  if (!busy && chat.messages.length === 0 && (meta.project !== project || meta.part !== part)) setMeta({ ...meta, project, part })
  const metaRef = React.useRef(meta)
  React.useLayoutEffect(() => {
    metaRef.current = meta
  })

  // Saved when a turn ends (finished, stopped or failed): the conversation survives a restart.
  // Only a turn ending counts: opening an old conversation doesn't move it to the top of the list.
  const { messages, status } = chat
  const wasBusy = React.useRef(false)
  /** Messages in the saved copy this window started from (see chatSave). */
  const savedCount = React.useRef(0)
  React.useEffect(() => {
    if (status === "submitted" || status === "streaming") {
      wasBusy.current = true
      return
    }
    if (!wasBusy.current || !messages.length) return
    wasBusy.current = false
    const m = metaRef.current
    const base = savedCount.current
    void turnery
      .chatSave({ id: m.id, title: m.title ?? chatTitle(messages), project: m.project, part: m.part, createdAt: m.createdAt, updatedAt: Date.now(), messages: forStorage(messages) }, base)
      .then((id) => {
        savedCount.current = messages.length
        // Another window had carried this conversation on: ours went into a copy, which is now the one open here.
        if (id && id !== m.id) setMeta((cur) => (cur.id === m.id ? { ...cur, id, title: `${m.title ?? chatTitle(messages)}（副本）` } : cur))
        refresh()
      })
      .catch(() => undefined)
  }, [status, messages, refresh])

  const send = (text: string, pictures: Attached[] = []) => {
    const t = text.trim()
    if ((!t && !pictures.length) || busy) return false
    stopped.current = false
    const files = asFiles(pictures)
    void chat.sendMessage(t ? { text: t, ...(files.length ? { files } : {}) } : { files }, { body: { chat: meta.id } })
    return true
  }
  /**
   * More from the person while a turn runs: it goes into the turn when the one answering can take it
   * there (an outside agent at once; the built-in assistant with its next command), and shows in the
   * answer where it went in. Otherwise it waits and goes as the next message.
   */
  const steer = async (text: string, pictures: Attached[] = []) => {
    const t = text.trim()
    if (!t && !pictures.length) return
    const id = `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    setQueued((q) => [...q, { id, text: t, images: pictures, waiting: true }])
    const took = await turnery
      .assistantSteer?.(meta.id, t, pictures.map((i) => i.url), locale)
      .catch(() => false)
    setQueued((q) => (took ? q.filter((x) => x.id !== id) : q.map((x) => (x.id === id ? { ...x, waiting: false } : x))))
  }
  const unqueue = (id: string) => setQueued((q) => q.filter((x) => x.id !== id || x.waiting))
  const stop = () => {
    stopped.current = true
    return chat.stop()
  }
  // The turn ended: what wasn't taken into it goes now, as one message (more pictures than one
  // message takes wait for the next), or back into the input after a Stop.
  React.useEffect(() => {
    if (busy || !queued.length || queued.some((x) => x.waiting)) return
    if (stopped.current) {
      stopped.current = false
      setQueued([])
      setDraft((d) => [d.trim(), ...queued.map((x) => x.text)].filter(Boolean).join("\n\n"))
      setImages((cur) => [...cur, ...queued.flatMap((x) => x.images)].slice(0, MAX_IMAGES))
      return
    }
    const { now, later } = nextBatch(queued)
    setQueued(later)
    send(now.map((x) => x.text).filter(Boolean).join("\n\n"), now.flatMap((x) => x.images))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, queued])
  const newChat = () => {
    if (busy) void chat.stop()
    setQueued([])
    chat.setMessages([])
    chat.clearError()
    savedCount.current = 0
    setMeta(fresh())
  }
  const open = async (id: string) => {
    if (busy || id === meta.id) return
    const record = await turnery.chatRead(id)
    if (!record) return refresh()
    setQueued([])
    chat.setMessages(record.messages)
    chat.clearError()
    savedCount.current = record.messages.length
    setMeta({ id: record.id, title: record.title, project: record.project, part: record.part, createdAt: record.createdAt })
  }
  const rename = async (title: string) => {
    const t = title.replace(/\s+/g, " ").trim()
    if (!t) return
    setMeta((m) => ({ ...m, title: t }))
    if (chat.messages.length) await turnery.chatRename(meta.id, t).catch(() => undefined)
    refresh()
  }
  const remove = async (id: string) => {
    await turnery.chatDelete(id).catch(() => undefined)
    if (id === meta.id) newChat()
    refresh()
  }

  return {
    id: meta.id,
    title: meta.title ?? (chat.messages.length ? chatTitle(chat.messages) : t("新对话", "New chat")),
    messages: chat.messages,
    status: chat.status,
    busy,
    error: chat.error,
    send,
    steer,
    queued,
    unqueue,
    stop,
    newChat,
    open,
    rename,
    remove,
    history,
    scope,
    setScope,
    draft,
    setDraft,
    images,
    setImages,
  }
}
