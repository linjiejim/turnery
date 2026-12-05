// How the conversation panel lays out one answer: which parts become rows, which thinking pieces
// join into one, what a tool row says, how the token count reads, which links point at files here.
// No React here, so it can be tested on its own.
import type { UIMessage } from "ai"
import { isEn, t } from "@/lib/i18n"
import type { AgentNotice, PermissionCard, SteerNote } from "./core/acp-stream"
import type { TurnUsage } from "./core/assistant"

export type ToolPart = {
  type: string
  toolCallId?: string
  state?: string
  input?: Record<string, unknown>
  output?: { ok?: boolean; text?: string; images?: string[]; imagesDropped?: number }
  errorText?: string
}

/** A step of the work: a tool call or a stretch of thinking. Steps in a row sit close together. */
export type StepItem = { kind: "tool"; key: string; part: ToolPart } | { kind: "reasoning"; key: string; text: string; streaming: boolean }

/** What an answer shows, top to bottom. */
export type AnswerBlock =
  | { kind: "text"; key: string; text: string; streaming: boolean }
  | { kind: "steps"; key: string; items: StepItem[] }
  | { kind: "permission"; key: string; id: string; card: PermissionCard }
  | { kind: "notice"; key: string; notice: AgentNotice }
  | { kind: "steer"; key: string; id: string; note: SteerNote }

type Part = UIMessage["parts"][number]

/** Parts that show nothing: they don't split the thinking on either side of them. */
const empty = (p: Part) => p.type === "step-start" || ((p.type === "text" || p.type === "reasoning") && !p.text.trim())

/**
 * The answer's parts as blocks: tool calls and thinking that follow each other become one block of
 * steps, and pieces of thinking with nothing shown between them become one piece.
 */
export function answerBlocks(parts: UIMessage["parts"]): AnswerBlock[] {
  const out: AnswerBlock[] = []
  const steps = (key: string) => {
    const last = out.at(-1)
    if (last?.kind === "steps") return last.items
    const items: StepItem[] = []
    out.push({ kind: "steps", key, items })
    return items
  }
  parts.forEach((p, i) => {
    const key = String(i)
    if (empty(p)) return
    if (p.type === "reasoning") {
      const items = steps(key)
      const last = items.at(-1)
      if (last?.kind === "reasoning") {
        last.text = `${last.text}\n\n${p.text.trim()}`
        last.streaming = p.state === "streaming"
      } else items.push({ kind: "reasoning", key, text: p.text.trim(), streaming: p.state === "streaming" })
      return
    }
    if (p.type.startsWith("tool-")) return void steps(key).push({ kind: "tool", key, part: p as ToolPart })
    if (p.type === "text") return void out.push({ kind: "text", key, text: p.text, streaming: p.state === "streaming" })
    if (p.type === "data-permission") return void out.push({ kind: "permission", key, id: (p as { id?: string }).id ?? "", card: (p as { data: PermissionCard }).data })
    if (p.type === "data-notice") return void out.push({ kind: "notice", key, notice: (p as { data: AgentNotice }).data })
    if (p.type === "data-steer") return void out.push({ kind: "steer", key, id: (p as { id?: string }).id ?? key, note: (p as { data: SteerNote }).data })
  })
  return out
}

/**
 * A model's name in the narrow picker: OpenCode writes "Provider/Model", which a cut-short label
 * would show only the provider of. The model goes first: "Model · Provider".
 */
export function modelLabel(name: string) {
  const at = name.indexOf("/")
  return at > 0 && at < name.length - 1 ? `${name.slice(at + 1)} · ${name.slice(0, at)}` : name
}

/** What a tool row says: running or not, worked or not, the line in the row and the rest when opened. */
export function toolSummary(part: ToolPart) {
  const name = part.type.slice("tool-".length)
  const done = part.state === "output-available" || part.state === "output-error" || part.state === "output-denied"
  const ok = part.state === "output-available" && part.output?.ok !== false
  const text = (part.errorText ?? part.output?.text ?? "").trim()
  const line = (text.split("\n").find((l) => l.trim()) ?? "").replace(/^[✓✗⚠]\s*/, "").trim()
  const input = part.input ?? {}
  const target = typeof input.name === "string" ? input.name : typeof input.id === "string" ? input.id : ""
  // An outside agent's own tools carry only their title (the target); Turnery's commands their arguments.
  const args = !name.startsWith("agent-") && Object.keys(input).length ? JSON.stringify(input, null, 2) : ""
  return { name, done, ok, line, text, target, args: args.length > ARGS_MAX ? `${args.slice(0, ARGS_MAX)}…` : args }
}

const ARGS_MAX = 4000

/** A picture's id in the viewer: two looks at an unchanged model give the same picture, not the same id. */
export const imageId = (part: ToolPart, index: number) => `${part.toolCallId ?? part.type}#${index}`

/** A picture the person attached, in the viewer: its message (or the steer note it came with) and its place there. */
export const attachedId = (owner: string, index: number) => `${owner}@${index}`

/** The pictures attached to a user message (file parts). */
export function attachedImages(m: UIMessage) {
  return m.parts.flatMap((p) => (p.type === "file" && p.mediaType?.startsWith("image/") ? [{ url: p.url, name: p.filename ?? "" }] : []))
}

/**
 * Every picture in the conversation, in order: the viewer pages through them. `tool`: the command
 * that made it; null: the person attached it.
 */
export function conversationImages(messages: UIMessage[]) {
  const out: { id: string; src: string; tool: string | null; index: number; count: number }[] = []
  for (const m of messages) {
    if (m.role === "user") {
      const pics = attachedImages(m)
      pics.forEach((p, index) => out.push({ id: attachedId(m.id, index), src: p.url, tool: null, index, count: pics.length }))
      continue
    }
    if (m.role !== "assistant") continue
    for (const p of m.parts) {
      if (p.type === "data-steer") {
        const note = (p as { id?: string; data: SteerNote }).data
        const pics = note?.images ?? []
        pics.forEach((src, index) => out.push({ id: attachedId(`${m.id}:${(p as { id?: string }).id ?? ""}`, index), src, tool: null, index, count: pics.length }))
        continue
      }
      if (!p.type.startsWith("tool-")) continue
      const images = (p as ToolPart).output?.images ?? []
      images.forEach((src, index) => out.push({ id: imageId(p as ToolPart, index), src, tool: p.type.slice("tool-".length), index, count: images.length }))
    }
  }
  return out
}

/** 980 · 1.2k · 251k · 2.5M · 25M */
export function tokenCount(n: number) {
  if (n < 1000) return String(n)
  if (n < 10_000) return `${trim1(n / 1000)}k`
  if (n < 999_500) return `${Math.round(n / 1000)}k`
  if (n < 10_000_000) return `${trim1(n / 1_000_000)}M`
  return `${Math.round(n / 1_000_000)}M`
}
const trim1 = (x: number) => x.toFixed(1).replace(/\.0$/, "")

/** How long a turn took: 不到 1 秒 · 45 秒 · 1 分 23 秒 · 1 小时 5 分 (<1s · 45s · 1m 23s · 1h 5m). */
export function durationWords(ms: number) {
  const s = Math.round(ms / 1000)
  if (s < 1) return t("不到 1 秒", "<1s")
  if (s < 60) return t(`${s} 秒`, `${s}s`)
  const m = Math.floor(s / 60)
  if (m < 60) return t(`${m} 分 ${s % 60} 秒`, `${m}m ${s % 60}s`)
  return t(`${Math.floor(m / 60)} 小时 ${m % 60} 分`, `${Math.floor(m / 60)}h ${m % 60}m`)
}

/**
 * The line under an answer: the turn's tokens and how long it took, and what hovering it says.
 * Null when neither was recorded (answers saved before the time was kept have tokens only).
 */
export function usageWords(u: TurnUsage | undefined, durationMs?: number) {
  const full = (n: number) => n.toLocaleString("en-US")
  const parts: { line: string; detail: string }[] = []
  if (u && (u.input || u.output)) {
    const share = u.input ? Math.round((u.cached / u.input) * 100) : 0
    const cached = u.cached ? t(`，其中缓存 ${full(u.cached)}（${share}%）`, `, ${full(u.cached)} of them cached (${share}%)`) : ""
    const reasoning = u.reasoning ? t(`，其中推理 ${full(u.reasoning)}`, `, ${full(u.reasoning)} of them reasoning`) : ""
    parts.push({
      line: t(`输入 ${tokenCount(u.input)} · 输出 ${tokenCount(u.output)}`, `${tokenCount(u.input)} in · ${tokenCount(u.output)} out`),
      detail: t(
        `这一轮每次调用模型加起来的 tokens（每次都带上整段对话，所以输入会很大）。输入 ${full(u.input)}${cached}；输出 ${full(u.output)}${reasoning}。`,
        `Tokens summed over every model call in this turn (each call sends the whole conversation, so the input adds up). Input ${full(u.input)}${cached}; output ${full(u.output)}${reasoning}.`,
      ),
    })
  }
  if (typeof durationMs === "number" && Number.isFinite(durationMs) && durationMs >= 0) {
    const took = durationWords(durationMs)
    parts.push({ line: took, detail: t(`从发出到答完用了 ${took}。`, `From sending to the end of the answer: ${took}.`) })
  }
  if (!parts.length) return null
  return { line: parts.map((p) => p.line).join(" · "), detail: parts.map((p) => p.detail).join(isEn ? " " : "") }
}

/**
 * The end of a turn as the window receives it, with how long the turn took since the message was
 * sent (an agent starting up included): it rides on the answer's metadata and is saved with it.
 */
export function withDuration<C extends { type: string }>(chunk: C, durationMs: number): C {
  if (chunk.type !== "finish") return chunk
  const meta = (chunk as { messageMetadata?: unknown }).messageMetadata
  return { ...chunk, messageMetadata: { ...(meta && typeof meta === "object" ? meta : {}), durationMs } }
}

/**
 * What the strip over the input sends when the person asks the agent to deal with their open notes:
 * each note's id and words (the agent answers with resolve_note by id), and the file they're on.
 */
export function notesRequest(notes: { id: string; text: string }[], file: string) {
  const clip = (s: string) => {
    const one = s.replace(/\s+/g, " ").trim()
    return one.length > 60 ? `${one.slice(0, 59)}…` : one
  }
  const zh = notes.map((n) => `${n.id}「${clip(n.text) || "只标了位置"}」`).join("、")
  const en = notes.map((n) => `${n.id} “${clip(n.text) || "location only"}”`).join(", ")
  return t(
    `按「${file}」上未处理的 ${notes.length} 条备注改：${zh}。先用 get_notes 看位置和详情，改完逐条回复并标为已处理。`,
    `Work through the ${notes.length === 1 ? "open note" : `${notes.length} open notes`} on “${file}”: ${en}. Read where they are with get_notes first, then reply to each and mark it resolved.`,
  )
}
