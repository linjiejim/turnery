// The built-in assistant, on the main-process side: a turn runs here (the key and the model request
// never reach the window), its stream goes to the window chunk by chunk, and the model settings are
// read and written here.
import { app, safeStorage, net, type IpcMain, type IpcMainInvokeEvent, type WebContents } from "electron"
import { assistantStream } from "../../../app/src/desktop/core/assistant"
import type { Engine } from "../../../app/src/desktop/core/engine"
import { languageModel, presetOf, PRESETS } from "../../../app/src/desktop/core/providers"
import type { ModelSettings } from "../../../app/src/desktop/core/protocol"
import type { ChatRecord } from "../../../app/src/desktop/core/chats"
import { deleteChat, listChats, readChat, renameChat, saveChat } from "../engine/chats"
import { currentModel, listModels, setKey, useModel, type SecretBox } from "../engine/models"
import { tm } from "./lang"
import type { AgentRunner } from "./agents"
import { signedByTeam } from "./signature"

/**
 * Keys and the GitHub sign-in are encrypted with the system's store only where that works without
 * nagging: on macOS that is a build signed by a developer team (see signature.ts). Elsewhere on macOS
 * (ad hoc builds, running from source) model keys stay in ~/.turnery/providers.json as they are (file
 * mode 600) and the GitHub sign-in lasts until Turnery quits.
 */
export function secretBox(): SecretBox {
  if ((process.platform === "darwin" && !signedByTeam(app.isPackaged)) || !safeStorage.isEncryptionAvailable()) return null
  return {
    encrypt: (text) => safeStorage.encryptString(text).toString("base64"),
    decrypt: (data) => safeStorage.decryptString(Buffer.from(data, "base64")),
  }
}

const KEY_NOTE: Record<string, string> = { env: "来自环境变量", encrypted: "已加密保存", plain: "已保存（明文，文件权限 600）", none: "", "not-needed": "" }

function settings(): ModelSettings {
  const box = secretBox()
  const { current, models } = listModels(box)
  return {
    current,
    presets: PRESETS.map((p) => {
      const m = models.find((x) => x.preset === p.id)
      const key = m?.key ?? (p.keyless ? "not-needed" : "none")
      return { id: p.id, name: p.name, defaultModel: p.model, defaultBaseURL: p.baseURL ?? "", defaultVision: p.vision, keyless: Boolean(p.keyless), model: m?.model ?? "", baseURL: m?.baseURL ?? "", vision: m?.vision ?? null, hasKey: key !== "none", keyNote: KEY_NOTE[key] }
    }),
    keysEncrypted: box !== null,
  }
}

const friendly = (error: unknown) => {
  const msg = (error as Error)?.message ?? String(error)
  if (/401|403|unauthor|invalid.*key|api key/i.test(msg)) return tm(`模型的 key 无效或没有权限。（${msg.slice(0, 160)}）`, `The model’s key is invalid or not allowed. (${msg.slice(0, 160)})`)
  if (/429|rate limit/i.test(msg)) return tm("模型服务繁忙或额度用完了，稍后再试。", "The model service is busy or out of quota. Try again later.")
  if (/ENOTFOUND|ECONNREFUSED|fetch failed|network/i.test(msg)) return tm(`连不上模型服务：检查地址和网络。（${msg.slice(0, 160)}）`, `Can’t reach the model service: check the address and your network. (${msg.slice(0, 160)})`)
  return tm(`模型服务出错了：${msg.slice(0, 240)}`, `The model service failed: ${msg.slice(0, 240)}`)
}

/** Wire the assistant's channels. `engineOf` gives the engine of the window that asks. */
export function wireAssistant(ipcMain: IpcMain, engineOf: (e: IpcMainInvokeEvent) => Engine, agents?: AgentRunner) {
  const running = new Map<string, AbortController>()
  const fetchVia: typeof fetch = (input, init) => net.fetch(input as never, init as never) as never

  ipcMain.handle("turnery:models", () => settings())
  ipcMain.handle("turnery:models-save", (_e, input: { preset: string; model?: string; baseURL?: string; vision?: boolean | null; key?: string | null }) => {
    if (!presetOf(input.preset)) return settings()
    useModel({ preset: input.preset, model: input.model ?? "", baseURL: input.baseURL ?? "", vision: input.vision ?? undefined })
    // `key` undefined: leave the stored one alone; a string (even empty) replaces it.
    if (typeof input.key === "string") setKey(input.preset, input.key, secretBox())
    return settings()
  })

  ipcMain.handle("turnery:assistant-stop", (_e, id: string) => running.get(id)?.abort())
  /**
   * What the person says while a built-in turn runs, by window and conversation: it waits for the
   * assistant's next command and goes with its result. Each resolves true once it went, false when
   * the turn ended first (the window then sends it as the next message).
   */
  const inbox = new Map<string, { text: string; resolve: (went: boolean) => void }[]>()
  let saidSeq = 0
  // More from the person while a turn runs. An outside agent takes it into the turn (agents.ts); the
  // built-in assistant gets it with its next command's result. False: the window sends it next.
  ipcMain.handle("turnery:assistant-steer", async (e, chat: unknown, text: unknown, images: unknown, lang: unknown) => {
    if (typeof chat !== "string" || !chat) return false
    const words = typeof text === "string" ? text.trim() : ""
    const pictures = Array.isArray(images) ? images.filter((x): x is string => typeof x === "string") : []
    if (agents?.active()) {
      try {
        return await agents.steer(e, chat, words, pictures, lang === "en" ? "en" : "zh")
      } catch {
        return false
      }
    }
    // A command's result carries words only: a message with pictures waits for the next turn.
    const box = inbox.get(`${e.sender.id}:${chat}`)
    if (!box || !words || pictures.length) return false
    return new Promise<boolean>((resolve) => box.push({ text: words, resolve }))
  })

  // Saved conversations. A window lists the ones held in its own project (or among loose parts).
  ipcMain.handle("turnery:chats", (e, scope: "here" | "all") => listChats(scope === "all" ? undefined : (engineOf(e).snapshot().project?.root ?? null)))
  ipcMain.handle("turnery:chat-read", (_e, id: string) => readChat(String(id)))
  ipcMain.handle("turnery:chat-save", (_e, record: ChatRecord, base: number) => {
    if (!record || typeof record !== "object" || !Array.isArray(record.messages)) return null
    return saveChat({
      id: String(record.id),
      title: String(record.title ?? "").slice(0, 80) || "新对话",
      project: typeof record.project === "string" ? record.project : null,
      part: typeof record.part === "string" ? record.part : null,
      createdAt: Number(record.createdAt) || Date.now(),
      updatedAt: Date.now(),
      messages: record.messages,
    }, Number.isInteger(base) && base >= 0 ? base : 0)
  })
  ipcMain.handle("turnery:chat-rename", (_e, id: string, title: string) => renameChat(String(id), String(title)))
  ipcMain.handle("turnery:chat-delete", (_e, id: string) => deleteChat(String(id)))

  ipcMain.handle("turnery:assistant-send", async (e, id: string, messages: unknown[], lang?: unknown, chat?: unknown) => {
    const wc: WebContents = e.sender
    const send = (chunk: unknown) => !wc.isDestroyed() && wc.send("turnery:assistant", id, chunk)
    const fail = (errorText: string) => {
      send({ type: "error", errorText })
      send(null)
    }
    // An outside agent chosen for the chat window (agents.ts) takes the turn instead.
    if (agents?.active()) {
      const stop = new AbortController()
      running.set(id, stop)
      wc.once("destroyed", () => stop.abort())
      try {
        const took = await agents.turn(e, { id, chat: typeof chat === "string" && chat ? chat : id, messages: messages as never, lang: lang === "en" ? "en" : "zh", send, signal: stop.signal })
        if (took) return void send(null)
      } catch (error) {
        return fail(tm(`没能交给 agent：${(error as Error)?.message ?? error}`, `Couldn’t hand this to the agent: ${(error as Error)?.message ?? error}`))
      } finally {
        running.delete(id)
      }
    }
    const chosen = currentModel(secretBox())
    if (!chosen) return fail(tm("还没有选模型：点对话栏上方的模型名来配置。", "No model chosen yet: click the model name above the chat to set one up."))
    const resolved = languageModel(chosen.config, chosen.key, fetchVia)
    if ("error" in resolved) return fail(resolved.error)
    const engine = engineOf(e)
    const snap = engine.snapshot()
    const part = snap.active ?? undefined
    // Relative paths (open_part parts/lid) land in the project folder, as they would for an agent started there.
    const ctx = { actor: "assistant" as const, session: `assistant-${wc.id}`, part, cwd: snap.project?.root }
    const stop = new AbortController()
    running.set(id, stop)
    wc.once("destroyed", () => stop.abort())
    const key = `${wc.id}:${typeof chat === "string" && chat ? chat : id}`
    const box: { text: string; resolve: (went: boolean) => void }[] = []
    inbox.set(key, box)
    const takeSaid = () =>
      box.splice(0).map((p) => {
        send({ type: "data-steer", id: `said-${++saidSeq}`, data: { text: p.text } })
        p.resolve(true)
        return p.text
      })
    try {
      const stream = await assistantStream({ engine, model: resolved.model, messages: messages as never, ctx, lang: lang === "en" ? "en" : "zh", vision: resolved.vision, abortSignal: stop.signal, providerOptions: resolved.providerOptions as never, onError: friendly, takeSaid })
      const reader = stream.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        send(value)
      }
      send(null)
    } catch (error) {
      if (stop.signal.aborted) send(null)
      else fail(friendly(error))
    } finally {
      for (const p of box.splice(0)) p.resolve(false)
      if (inbox.get(key) === box) inbox.delete(key)
      running.delete(id)
      // The turn is over: what it did is saved as a version.
      void engine.turnEnded()
    }
  })
}
