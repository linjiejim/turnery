// The assistant built into the Turnery window: a tool loop over the engine's own commands.
//
// It can do exactly what an outside agent can do over MCP and nothing else: no files beyond the
// part it works on, no shell. Runs wherever the engine runs (the Electron main process, the CLI,
// a unit test); nothing here imports Electron.
import { convertToModelMessages, isStepCount, jsonSchema, streamText, tool, type LanguageModel, type ModelMessage, type ToolSet, type UIMessage } from "ai"
import { languageRule, withState } from "../../studio/prompt"
import { trimMessages } from "../../studio/trim"
import { AGENT_GUIDE, agentCommands, inputJsonSchema } from "./catalog"
import { normalizePartPath, type Engine } from "./engine"
import type { CallContext, CommandResult } from "./protocol"
import { ta } from "../../lib/agent-lang"

/** Tool calls one message from the person may lead to before the loop stops and says so. */
export const MAX_STEPS = 30

/** Commands that make no sense for the built-in assistant: the guide is its system prompt already. */
const LEFT_OUT = new Set(["guide"])

const noVision = () =>
  ta(
    `

## 这个模型看不了图
look 的结果里没有图片，只有文字。形状、位置和方向用 inspect 和 measure 确认；不要说「看起来没问题」。`,
    `

## This model can’t see images
The results of look have no pictures, only text. Confirm shapes, positions and directions with inspect and measure. Don’t say “it looks fine”.`,
  )

const referenceImages = () =>
  ta(
    `

## 参考图
用户可能附上照片、手绘草图或截图。先用一两句话说出你看到的结构（主体形状、孔、凸台、圆角、对称关系），给出你假设的尺寸（图上没有尺寸时按常见比例估计，并说明可以改参数），再开始建模。`,
    `

## Reference pictures
The person may attach photos, sketches or screenshots. First say in a sentence or two what structure you see (the main shape, holes, bosses, fillets, symmetry) and the dimensions you assume (with none on the picture, estimate from common proportions and say they can be changed as parameters), then start modeling.`,
  )

/**
 * A model that can't see images gets no pictures the person attached (the request would fail):
 * a line in their place says they were left out.
 */
export function withoutImages(messages: UIMessage[]): UIMessage[] {
  return messages.map((m) => {
    if (m.role !== "user") return m
    const n = m.parts.filter((p) => p.type === "file").length
    if (!n) return m
    const note = ta(`（附了 ${n} 张图，但这个模型看不了图）`, `(${n === 1 ? "A picture was" : `${n} pictures were`} attached, but this model can’t see images)`)
    return { ...m, parts: [...m.parts.filter((p) => p.type !== "file"), { type: "text" as const, text: note }] }
  })
}

export type AssistantRun = {
  /** The engine, or anything that runs its commands (the CLI's link to the running app). */
  engine: Pick<Engine, "run">
  model: LanguageModel
  /** The conversation so far, ending with what the person just said. */
  messages: ModelMessage[]
  /** Who the engine should take these calls from: `{ actor: "assistant", part }`. */
  ctx: CallContext
  /** The model takes images: `look` hands it the rendered views. */
  vision?: boolean
  maxSteps?: number
  abortSignal?: AbortSignal
  providerOptions?: Parameters<typeof streamText>[0]["providerOptions"]
  /** The language the person reads in: English adds a rule to the system prompt (studio/prompt.ts). */
  lang?: "zh" | "en"
  /** Each command as it finishes, in order: for a log line, a test, the CLI's output. */
  onCall?: (call: { name: string; input: unknown; result: CommandResult }) => void
  /**
   * What the person said in the chat since the last command, taken (and shown in the chat) as it
   * goes to the model: it rides on the next command's result, the way new notes do.
   */
  takeSaid?: () => string[]
  /** Commands that don't work where this assistant runs (the website has no history, library or spaces). */
  leftOut?: ReadonlySet<string>
  /** What is different where it runs, after the guide. */
  guideExtra?: string
  /** Format provider errors for the chat stream. */
  onError?: (error: unknown) => string
}

/** What the person said while the assistant worked, as it goes with a command's result. */
export function saidNote(texts: string[]) {
  const quoted = texts.map((x) => ta(`「${x}」`, `“${x}”`)).join(ta("；", "; "))
  return ta(`◆ 用户在你做的过程中又说：${quoted}。按这个调整接下来的做法。`, `◆ While you worked, the user added: ${quoted}. Adjust what you do next accordingly.`)
}

/**
 * The engine's commands as AI SDK tools. The SDK starts a step's tool calls together; the engine
 * would still run them one at a time, but in whatever order they reached it, so they queue here.
 */
export function assistantTools({ engine, ctx, vision = true, onCall, abortSignal, takeSaid, leftOut }: Pick<AssistantRun, "engine" | "ctx" | "vision" | "onCall" | "abortSignal" | "takeSaid" | "leftOut">): ToolSet {
  let queue: Promise<unknown> = Promise.resolve()
  // The part the calls are for. It starts as the one the turn was given and follows open_part: the
  // engine takes a named part over the session's, so a fixed one would keep editing the first file.
  let part = ctx.part
  const entries = agentCommands()
    .filter((spec) => !LEFT_OUT.has(spec.name) && !leftOut?.has(spec.name))
    .map((spec) => [
      spec.name,
      tool({
        description: spec.description,
        inputSchema: jsonSchema(inputJsonSchema(spec)),
        execute: (input: unknown, options?: { abortSignal?: AbortSignal }) => {
          const job = queue.then(async () => {
            // Stopped while an earlier command of the same step was running: nothing further is touched.
            if (abortSignal?.aborted || options?.abortSignal?.aborted) throw new Error(ta("已停止", "Stopped"))
            const result = await engine.run(spec.name, input, { ...ctx, part })
            const path = (input as { path?: unknown } | null)?.path
            if (spec.name === "open_part" && result.ok && typeof path === "string") part = normalizePartPath(path, ctx.cwd)
            if (result.ok && result.path && ["template", "open_package", "test_coupon"].includes(spec.name)) part = result.path
            onCall?.({ name: spec.name, input, result })
            const said = takeSaid?.() ?? []
            return said.length ? { ...result, text: `${result.text}\n\n${saidNote(said)}` } : result
          })
          queue = job.catch(() => undefined)
          return job
        },
        toModelOutput: ({ output }: { output: unknown }) => {
          const o = output as CommandResult
          const text = o?.text ?? String(output)
          if (!vision || !o?.images?.length) return { type: "text" as const, value: text }
          return {
            type: "content" as const,
            value: [
              { type: "text" as const, text },
              ...o.images.map((img) => ({ type: "file" as const, mediaType: "image/png", data: { type: "data" as const, data: img.split(",")[1] ?? img } })),
            ],
          }
        },
      } as never),
    ])
  return Object.fromEntries(entries) as ToolSet
}

/**
 * What the assistant is told about the part before it answers: the same text an outside agent gets
 * from get_state, including what the person changed since the assistant's last turn. It rides on
 * the person's message, so the system prompt and the tool list stay a stable, cacheable prefix.
 */
export async function assistantState(engine: Pick<Engine, "run">, ctx: CallContext): Promise<string> {
  const state = await engine.run("get_state", {}, ctx)
  return ta(
    `## 发这条消息时的状态\n（Turnery 自动附上，不是用户写的。之后你用工具做的改动以工具结果为准。）\n${state.text.replace(/^✗ /, "")}`,
    `## The state when this message was sent\n(Added by Turnery, not written by the user. For changes you make with tools after this, go by the tool results.)\n${state.text.replace(/^✗ /, "")}`,
  )
}

/** One turn: the model answers the last message, calling the engine's commands until it is done. */
export async function runAssistant(run: AssistantRun) {
  const { engine, model, ctx, vision = true } = run
  const state = await assistantState(engine, ctx)
  return streamText({
    model,
    system: AGENT_GUIDE + (run.guideExtra ?? "") + (vision ? referenceImages() : noVision()) + languageRule(run.lang),
    messages: withState(run.messages, state),
    tools: assistantTools({ engine, ctx, vision, onCall: run.onCall, abortSignal: run.abortSignal, takeSaid: run.takeSaid, leftOut: run.leftOut }),
    stopWhen: isStepCount(run.maxSteps ?? MAX_STEPS),
    abortSignal: run.abortSignal,
    providerOptions: run.providerOptions,
    // The chat already reports the error. The SDK's default logger dumps the raw request and response.
    onError: run.onError ? () => {} : undefined,
  })
}

/**
 * One turn for a window: the conversation as the chat UI holds it goes in, the UI message stream of
 * the answer comes out (text, reasoning, each tool call and its result). Old turns and old pictures
 * are trimmed first, as on the site.
 */
export async function assistantStream(run: Omit<AssistantRun, "messages"> & { messages: UIMessage[] }): Promise<ReadableStream<unknown>> {
  const tools = assistantTools({ engine: run.engine, ctx: run.ctx, vision: run.vision, leftOut: run.leftOut })
  const trimmed = trimMessages(run.messages)
  const messages = await convertToModelMessages(run.vision === false ? withoutImages(trimmed) : trimmed, { tools, ignoreIncompleteToolCalls: true })
  const result = await runAssistant({ ...run, messages })
  // The turn's token use rides on the answer's metadata: the window shows it under the answer.
  return result.toUIMessageStream({
    sendReasoning: true,
    onError: run.onError,
    messageMetadata: ({ part }) => (part.type === "finish" ? { usage: usageOf(part.totalUsage) } : undefined),
  }) as ReadableStream<unknown>
}

/** Tokens a turn used, as the window shows them. */
export type TurnUsage = { input: number; output: number; cached: number; reasoning: number }

export function usageOf(u: { inputTokens?: number; outputTokens?: number; inputTokenDetails?: { cacheReadTokens?: number }; outputTokenDetails?: { reasoningTokens?: number }; cachedInputTokens?: number; reasoningTokens?: number } | undefined): TurnUsage {
  return {
    input: u?.inputTokens ?? 0,
    output: u?.outputTokens ?? 0,
    cached: u?.inputTokenDetails?.cacheReadTokens ?? u?.cachedInputTokens ?? 0,
    reasoning: u?.outputTokenDetails?.reasoningTokens ?? u?.reasoningTokens ?? 0,
  }
}
