import * as React from "react"
import { useChat } from "@ai-sdk/react"
import type { ChatTransport, FileUIPart, UIMessage, UIMessageChunk } from "ai"
import { trimMessages } from "@/studio/trim"
import { locale, t } from "@/lib/i18n"
import { AssistantContext } from "./assistant-context"
import { turnery } from "./bridge"
import { chatTitle, forStorage, newChatId, type ChatSummary } from "./core/chats"
import type { NewProjectPlace } from "./core/protocol"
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
export function ipcTransport(): ChatTransport<UIMessage> {
  return {
    sendMessages: async ({ messages, abortSignal, body }) => {
      const id = `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
      // The answer says how long the person waited for it: from here to its end.
      const sent = Date.now()
      let off = () => {}
      let broke: (error: unknown) => void = () => {}
      const stream = new ReadableStream<UIMessageChunk>({
        start(controller) {
          let closed = false
          const close = () => {
            if (closed) return
            closed = true
            off()
            controller.close()
          }
          broke = (error) => {
            if (closed) return
            closed = true
            off()
            controller.error(error)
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
      const { chat, place } = (body ?? {}) as { chat?: string; place?: NewProjectPlace }
      // Didn’t get as far as an answer (the browser’s storage is gone, say): shown as the turn’s error, not waited for.
      void turnery.assistantSend(id, trimMessages(messages), locale, chat, place).catch((error: unknown) => broke(error))
      return stream
    },
    reconnectToStream: async () => null,
  }
}

export type Assistant = ReturnType<typeof useAssistantState>

/**
 * The conversation, held by the window itself: it outlives switching parts, projects and panels.
 * `tab`: on the website, where a page can go away at any moment (reloaded, or dropped by a phone):
 * the name under which this tab remembers the conversation it has open, to come back with it. The
 * answer is then also saved step by step, not only when its turn ends.
 */
export function AssistantProvider({ project, part, tab, children }: { project: string | null; part: string | null; tab?: string; children: React.ReactNode }) {
  const value = useAssistantState(project, part, tab)
  return React.createElement(AssistantContext.Provider, { value }, children)
}

type Meta = { id: string; title: string | null; project: string | null; part: string | null; createdAt: number }

function tabMemory(name: string | undefined) {
  const quietly = <T,>(job: (s: Storage, key: string) => T) => {
    try {
      return name ? job(sessionStorage, name) : null
    } catch {
      return null // storage switched off
    }
  }
  return { read: () => quietly((s, key) => s.getItem(key)), keep: (id: string) => quietly((s, key) => s.setItem(key, id)), forget: () => quietly((s, key) => s.removeItem(key)) }
}

function useAssistantState(project: string | null, part: string | null, tab?: string) {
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
  /** Said on the start page: where a project made from this conversation goes. */
  const [place, setPlace] = React.useState<NewProjectPlace>({ kind: "temporary" })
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
  const hereRef = React.useRef(project)
  React.useLayoutEffect(() => {
    metaRef.current = meta
    hereRef.current = project
  })

  const { messages, status } = chat
  /** Messages in the saved copy this window started from (see chatSave). */
  const savedCount = React.useRef(0)
  /** One save after another, so an earlier one can't land on a later one. */
  const saving = React.useRef<Promise<void>>(Promise.resolve())
  /** Another window had carried conversation `of` on: ours went into a copy, `id`. */
  const copied = React.useRef<{ of: string; id: string } | null>(null)
  const save = React.useCallback((messages: UIMessage[]) => {
    let m = metaRef.current
    // Begun on the start page, and a project came of it: the conversation is that project's from now on.
    if (m.project === null && m.part === null && hereRef.current !== null) {
      const project = hereRef.current
      m = { ...m, project }
      setMeta((cur) => (cur.id === m.id ? { ...cur, project } : cur))
    }
    const title = m.title ?? chatTitle(messages)
    saving.current = saving.current
      .then(async () => {
        const as = copied.current?.of === m.id ? copied.current.id : m.id
        const id = await turnery.chatSave({ id: as, title, project: m.project, part: m.part, createdAt: m.createdAt, updatedAt: Date.now(), messages: forStorage(messages) }, savedCount.current)
        const now = metaRef.current.id
        if (now === m.id || now === as) savedCount.current = messages.length
        if (!id || id === as) return
        // The copy is now the one open here.
        copied.current = { of: m.id, id }
        setMeta((cur) => (cur.id === m.id ? { ...cur, id, title: t(`${title}（副本）`, `${title} (copy)`) } : cur))
      })
      .catch(() => undefined)
    return saving.current
  }, [])

  // Saved when a turn ends (finished, stopped or failed): the conversation survives a restart.
  // Only a turn ending counts: opening an old conversation doesn't move it to the top of the list.
  const wasBusy = React.useRef(false)
  React.useEffect(() => {
    if (status === "submitted" || status === "streaming") {
      wasBusy.current = true
      return
    }
    if (!wasBusy.current || !messages.length) return
    wasBusy.current = false
    void save(messages).then(refresh)
  }, [status, messages, refresh, save])

  // In a browser tab, also when the person has said something and after each command: what a turn has done is there when the page isn't.
  const memory = React.useMemo(() => tabMemory(tab), [tab])
  const done = messages.at(-1)?.parts.filter((p) => "state" in p && (p.state === "output-available" || p.state === "output-error")).length ?? 0
  const latest = React.useRef(messages)
  React.useLayoutEffect(() => {
    latest.current = messages
  })
  React.useEffect(() => {
    if (tab && busy && messages.length) void save(latest.current)
  }, [tab, busy, messages.length, done, save])
  React.useEffect(() => {
    if (messages.length) memory.keep(meta.id)
  }, [memory, meta.id, messages.length])
  React.useEffect(() => {
    const id = memory.read()
    if (id) void open(id)
    // Once, as the page comes up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = (text: string, pictures: Attached[] = []) => {
    const t = text.trim()
    if ((!t && !pictures.length) || busy) return false
    stopped.current = false
    const files = asFiles(pictures)
    void chat.sendMessage(t ? { text: t, ...(files.length ? { files } : {}) } : { files }, { body: { chat: meta.id, ...(project === null && part === null ? { place } : {}) } })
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
    memory.forget()
    setMeta(fresh())
  }
  /** The open project's folder is being moved: it closes and opens again, and the conversation goes along. */
  const moving = React.useRef(false)
  const whileMoving = async <R extends { root?: string } | null>(root: string, move: () => Promise<R>): Promise<R> => {
    moving.current = true
    try {
      await saving.current
      const r = await move()
      const to = r?.root
      if (to) {
        const at = (p: string | null) => (p !== null && (p === root || p.startsWith(`${root}/`)) ? `${to}${p.slice(root.length)}` : p)
        setMeta((m) => ({ ...m, project: at(m.project), part: at(m.part) }))
      }
      return r
    } finally {
      moving.current = false
      refresh()
    }
  }
  // Back on the start page: a project's conversation stays with it, and the page begins a new one.
  const from = React.useRef(project)
  React.useEffect(() => {
    const left = from.current !== null && project === null
    from.current = project
    if (left && !tab && !busy && !moving.current && metaRef.current.project !== null) newChat()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project])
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
    /** The window is on its start page: nothing is open. */
    home: project === null && part === null,
    history,
    scope,
    setScope,
    draft,
    setDraft,
    images,
    setImages,
    place,
    setPlace,
    whileMoving,
  }
}
