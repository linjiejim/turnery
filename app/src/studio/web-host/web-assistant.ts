// The website's assistant: the desktop app's built-in one (the same commands, the same guide), run in
// the page on the page's own engine. Requests go from the browser straight to the provider the person
// chose, with their own key: the site has no server, and nothing passes through anyone else.
// Loaded when the chat opens (web-host.ts), so the workbench itself doesn't wait for the model SDKs.
import type { UIMessage } from "ai"
import { AssistantTurns } from "@/desktop/core/assistant-turn"
import type { Engine } from "@/desktop/core/engine"
import { languageModel, presetOf, PRESETS } from "@/desktop/core/providers"
import type { ModelSettings, TurneryBridge } from "@/desktop/core/protocol"
import { ta } from "@/lib/agent-lang"
import { t } from "@/lib/i18n"
import { AssistantStore } from "./assistant-store"
import { exchangeCode, startLogin } from "./openrouter-login"

/**
 * Providers a page can't call: Zhipu's API sends no CORS headers, and Ollama refuses pages from other
 * sites until told otherwise (it can still be set up as a custom address).
 */
const NOT_FROM_A_PAGE = new Set(["zhipu", "ollama"])
/** The one that needs no key pasted comes first. */
const WEB_PRESETS = PRESETS.filter((p) => !NOT_FROM_A_PAGE.has(p.id)).sort((a, b) => Number(b.id === "openrouter") - Number(a.id === "openrouter"))

/** Commands with nothing behind them in a page: no window to point in, no history, library or spaces. */
export const WEB_LEFT_OUT: ReadonlySet<string> = new Set(["request_pick", "show", "get_notes", "resolve_note", "history", "restore_version", "library_search", "library_insert", "library_save", "space_list", "space_projects", "space_open", "space_sync", "list_projects"])

const guideExtra = () =>
  ta(
    `

## 在网页工作台里
- 这是 Turnery 网站的工作台，不是桌面版：项目和文件都存在用户这个浏览器里，项目是一个文件夹，路径相对当前项目写（parts/盖.turnery.json）。
- 这里没有 request_pick、show、备注、版本历史、元件库和共享空间，指南里讲到它们的地方跳过。要用户指出位置时，请他说是哪个面、哪条边。
- export 写出的文件留在项目里，用户看不到下载。用户要文件时，告诉他点顶栏的「导出」。
- 用户在页面上的改动（拖参数、改特征、换文件）在下一条消息的状态里。`,
    `

## In the website’s workbench
- This is the Turnery website’s workbench, not the desktop app: projects and files are kept in the user’s browser. A project is a folder; write paths relative to the current project (parts/lid.turnery.json).
- There is no request_pick, show, notes, version history, component library or shared spaces here: skip what the guide says about them. To have the user point at something, ask which face or edge they mean.
- Files export writes stay in the project; the user doesn’t get a download. When they want a file, tell them to use “Export” in the top bar.
- What the user changed on the page (dragging parameters, editing features, switching files) is in the state that comes with their next message.`,
  )

/**
 * The AI SDK names itself in a `user-agent` header. Safari and Firefox send that as a header of the
 * page's own, which the provider's CORS rules then have to allow, and most don't: left out.
 */
export const pageFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers)
  headers.delete("user-agent")
  return fetch(input, { ...init, headers })
}

/** Anthropic answers a page only when it says it means to call from one. */
const FROM_A_PAGE = { "anthropic-dangerous-direct-browser-access": "true" }

type Bridged = Required<Pick<TurneryBridge, "models" | "saveModel" | "assistantSend" | "assistantSteer" | "chats" | "chatRead" | "chatSave" | "chatRename" | "chatDelete" | "signIn">>

export class WebAssistant implements Bridged {
  private readonly turns = new AssistantTurns(t)
  private readonly engine: Engine
  private readonly store: AssistantStore
  private readonly emit: (id: string, chunk: unknown) => void

  constructor(engine: Engine, store: AssistantStore, emit: (id: string, chunk: unknown) => void) {
    this.engine = engine
    this.store = store
    this.emit = emit
  }

  static async open(engine: Engine, emit: (id: string, chunk: unknown) => void) {
    return new WebAssistant(engine, await AssistantStore.open(), emit)
  }

  // ------------------------------------------------------------------ models

  models = async (): Promise<ModelSettings> => {
    const { current, models } = await this.store.models()
    return {
      current: current && WEB_PRESETS.some((p) => p.id === current) ? current : null,
      presets: WEB_PRESETS.map((p) => {
        const m = models[p.id]
        const hasKey = Boolean(m?.hasKey)
        return {
          id: p.id,
          name: p.name,
          defaultModel: p.model,
          defaultBaseURL: p.baseURL ?? "",
          defaultVision: p.vision,
          keyless: Boolean(p.keyless),
          model: m?.model ?? "",
          baseURL: m?.baseURL ?? "",
          vision: m?.vision ?? null,
          hasKey,
          keyNote: "",
          signIn: p.id === "openrouter" && Boolean(globalThis.crypto?.subtle),
        }
      }),
      keysEncrypted: this.store.keeps,
      kept: this.store.keeps ? "browser" : "page",
    }
  }

  saveModel: TurneryBridge["saveModel"] = async ({ preset, model, baseURL, vision, key }) => {
    if (presetOf(preset)) await this.store.choose({ preset, model: model || undefined, baseURL: baseURL || undefined, vision: vision ?? undefined }, key)
    return this.models()
  }

  signIn = async (preset: string) => {
    if (preset === "openrouter") await startLogin()
  }

  /** Back from OpenRouter with a code: keep the key it stands for, and answer with that model from now on. */
  async finishSignIn(code: string, verifier: string) {
    const key = await exchangeCode(code, verifier)
    const { models } = await this.store.models()
    // The new key belongs to OpenRouter, never to a proxy set up for an earlier key.
    const { model, vision } = models.openrouter ?? {}
    await this.store.choose({ preset: "openrouter", model, vision }, key)
  }

  // ------------------------------------------------------------------- turns

  assistantSend: TurneryBridge["assistantSend"] = async (id, messages, lang, chat) => {
    const send = (chunk: unknown) => this.emit(id, chunk)
    const over = () => {
      send(null)
      this.turns.end(id)
    }
    const fail = (errorText: string) => {
      send({ type: "error", errorText })
      over()
    }
    // Under way from here on, so Stop works while the key is being read.
    const stop = this.turns.begin(id)
    const chosen = await this.store.current()
    if (!chosen) return fail(t("还没有选模型：点输入框下面的模型名来配置。", "No model chosen yet: click the model name under the input to set one up."))
    const preset = presetOf(chosen.config.preset)
    if (preset && !preset.keyless && !chosen.key) return fail(t(`${preset.name} 还没有 key：点输入框下面的模型名来填。`, `${preset.name} has no key yet: click the model name under the input to enter it.`))
    const model = languageModel(chosen.config, chosen.key, pageFetch, preset?.kind === "anthropic" ? FROM_A_PAGE : undefined)
    if ("error" in model) return fail(model.error)
    if (stop.signal.aborted) return over()
    await this.turns.run({ id, chat: chat ?? id, messages: messages as UIMessage[], engine: this.engine, session: "assistant-web", model, apiKey: chosen.key, lang: lang ?? "zh", send, leftOut: WEB_LEFT_OUT, guideExtra: guideExtra() }, stop)
  }

  stop(id: string) {
    this.turns.stop(id)
  }

  assistantSteer: NonNullable<TurneryBridge["assistantSteer"]> = async (chat, text, images) => (images.length ? false : this.turns.steer(chat, text.trim()))

  dispose() {
    this.turns.stopAll()
  }

  // ------------------------------------------------------------------- chats

  chats: TurneryBridge["chats"] = (scope) => this.store.chats(scope === "all" ? undefined : (this.engine.snapshot().project?.root ?? null))
  chatRead: TurneryBridge["chatRead"] = (id) => this.store.chat(id)
  chatSave: TurneryBridge["chatSave"] = (record, base) => this.store.saveChat({ ...record, title: record.title.slice(0, 80) || t("新对话", "New chat"), updatedAt: Date.now() }, base)
  chatRename: TurneryBridge["chatRename"] = (id, title) => this.store.renameChat(id, title)
  chatDelete: TurneryBridge["chatDelete"] = (id) => this.store.deleteChat(id)
}
