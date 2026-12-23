// A chat window's turns with the built-in assistant, wherever the engine runs (the app's main
// process, the website's page): start one, stop it, put in a word while it works, and say in the
// person's language what went wrong with the model's service.
import type { UIMessage } from "ai"
import { assistantStream, type AssistantRun } from "./assistant"
import type { Engine } from "./engine"
import type { ResolvedModel } from "./providers"

/** The string in the language of whoever shows it: the menus' in the app, the page's on the site. */
export type Say = (zh: string, en: string) => string

/** Why the model's service failed, as the chat shows it. */
export function modelError(error: unknown, say: Say, apiKey?: string | null): string {
  const e = error as { message?: string; statusCode?: number } | null
  // A provider can echo the rejected key. Remove it before truncating the message.
  const raw = e?.message ?? String(error)
  const msg = apiKey ? raw.replaceAll(apiKey, "••••") : raw
  const status = e?.statusCode
  const detail = msg.slice(0, 160)
  if (status === 402 || /\b402\b|insufficient.{0,20}(credit|balance|quota)|余额/i.test(msg)) return say(`模型服务的余额不够了，充值后再试。（${detail}）`, `Your balance with the model service has run out. Top up and try again. (${detail})`)
  if (status === 401 || status === 403 || /401|403|unauthor|invalid.*key|api key/i.test(msg)) return say(`模型的 key 无效或没有权限。（${detail}）`, `The model’s key is invalid or not allowed. (${detail})`)
  if (status === 429 || /429|rate limit/i.test(msg)) return say("模型服务繁忙或额度用完了，稍后再试。", "The model service is busy or out of quota. Try again later.")
  // The last three are how Chrome, Safari and Firefox word a request that never got an answer.
  if (/ENOTFOUND|ECONNREFUSED|fetch failed|network|failed to fetch|load failed/i.test(msg)) return say(`连不上模型服务：检查地址和网络。（${detail}）`, `Can’t reach the model service: check the address and your network. (${detail})`)
  return say(`模型服务出错了：${msg.slice(0, 240)}`, `The model service failed: ${msg.slice(0, 240)}`)
}

type Said = { text: string; resolve: (went: boolean) => void }

export type BuiltinTurn = {
  /** The turn's id: `stop` takes it. */
  id: string
  /** The conversation (in one window): `steer` takes it. */
  chat: string
  messages: UIMessage[]
  engine: Engine
  /** Names the caller to the engine, for as long as the window lives. */
  session: string
  model: ResolvedModel
  /** Only for redacting provider errors, never sent to the window. */
  apiKey: string | null
  lang: "zh" | "en"
  /** Each chunk of the answer's UI message stream; `null` ends it. */
  send: (chunk: unknown) => void
} & Pick<AssistantRun, "leftOut" | "guideExtra">

export class AssistantTurns {
  private running = new Map<string, AbortController>()
  /**
   * What the person says while a turn runs, by conversation: it waits for the assistant's next
   * command and goes with its result. Each resolves true once it went, false when the turn ended
   * first (the window then sends it as the next message).
   */
  private inbox = new Map<string, Said[]>()
  private saidSeq = 0
  private readonly say: Say

  constructor(say: Say) {
    this.say = say
  }

  /** A turn begins (this one's or an outside agent's): `stop(id)` ends it. */
  begin(id: string): AbortController {
    const stop = new AbortController()
    this.running.set(id, stop)
    return stop
  }

  end(id: string) {
    this.running.delete(id)
  }

  stop(id: string) {
    this.running.get(id)?.abort()
  }

  stopAll() {
    for (const stop of this.running.values()) stop.abort()
  }

  /** More from the person while the conversation's turn runs. False: send it as the next message. */
  steer(chat: string, text: string): Promise<boolean> {
    const box = this.inbox.get(chat)
    if (!box || !text) return Promise.resolve(false)
    return new Promise((resolve) => box.push({ text, resolve }))
  }

  /** One turn of the built-in assistant. Never rejects: what goes wrong is in the stream. */
  async run(turn: BuiltinTurn, stop = this.begin(turn.id)): Promise<void> {
    const { id, chat, engine, model, send } = turn
    const snap = engine.snapshot()
    // Relative paths (open_part parts/lid) land in the project folder, as they would for an agent started there.
    const ctx = { actor: "assistant" as const, session: turn.session, part: snap.active ?? undefined, cwd: snap.project?.root }
    const box: Said[] = []
    this.inbox.set(chat, box)
    const takeSaid = () =>
      box.splice(0).map((p) => {
        send({ type: "data-steer", id: `said-${++this.saidSeq}`, data: { text: p.text } })
        p.resolve(true)
        return p.text
      })
    const onError = (error: unknown) => modelError(error, this.say, turn.apiKey)
    try {
      const stream = await assistantStream({
        engine,
        model: model.model,
        messages: turn.messages,
        ctx,
        lang: turn.lang,
        vision: model.vision,
        abortSignal: stop.signal,
        providerOptions: model.providerOptions as never,
        leftOut: turn.leftOut,
        guideExtra: turn.guideExtra,
        onError,
        takeSaid,
      })
      const reader = stream.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        send(value)
      }
    } catch (error) {
      if (!stop.signal.aborted) send({ type: "error", errorText: onError(error) })
    } finally {
      send(null)
      for (const p of box.splice(0)) p.resolve(false)
      if (this.inbox.get(chat) === box) this.inbox.delete(chat)
      this.end(id)
      // The turn is over: what it did is saved as a version (where there is a history).
      void engine.turnEnded()
    }
  }
}
