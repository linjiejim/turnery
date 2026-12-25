// OpenCode in the chat window, pictures sent to an outside agent, and what the person says while a
// turn runs (steering). The update shapes are the ones OpenCode 1.19.5 sent in a real run
// (2026-12-05); the steering extension is codex-acp 2.10's (`_session/steering`).
import { describe, expect, it } from "vitest"
import { readUIMessageStream, type UIMessage, type UIMessageChunk } from "ai"
import { agent, methods, ndJsonStream, type ContentBlock, type SessionUpdate } from "@agentclientprotocol/sdk"
import { AgentTurn, ownCommand } from "@/desktop/core/acp-stream"
import { AGENTS, AgentClient, earlierOf, imageOfDataUrl, imagesOf, pickOptions, steerText, withIntro, type AgentProcess, type ChatMessage } from "@/desktop/core/agents"
import { answerBlocks } from "@/desktop/chat-view"

async function message(chunks: UIMessageChunk[]): Promise<UIMessage> {
  const stream = new ReadableStream<UIMessageChunk>({
    start(c) {
      for (const x of chunks) c.enqueue(x)
      c.close()
    },
  })
  let last: UIMessage | undefined
  for await (const m of readUIMessageStream({ stream })) last = m
  return last!
}

const until = async (ok: () => boolean) => {
  for (let i = 0; i < 400 && !ok(); i++) await new Promise((r) => setTimeout(r, 5))
}

describe("OpenCode's tool calls", () => {
  it("its `turnery_<command>` calls are Turnery's commands; the arguments that come later reach the card", async () => {
    const chunks: UIMessageChunk[] = []
    const turn = new AgentTurn((c) => chunks.push(c), "turnery")
    const u = (x: SessionUpdate) => turn.update(x)
    u({ sessionUpdate: "tool_call", toolCallId: "call_1", title: "turnery_extrude", kind: "other", status: "pending", locations: [], rawInput: {} })
    u({ sessionUpdate: "tool_call_update", toolCallId: "call_1", kind: "other", status: "in_progress", title: "turnery_extrude", locations: [], rawInput: { id: "base", name: "底板", distance: "t" } })
    u({ sessionUpdate: "tool_call_update", toolCallId: "call_1", status: "completed", content: [{ type: "content", content: { type: "text", text: "✓ 底板（base）" } }], rawOutput: { output: "✓ 底板（base）", metadata: { truncated: false } } })
    u({ sessionUpdate: "tool_call", toolCallId: "call_2", title: "write", kind: "edit", status: "pending", locations: [], rawInput: {} })
    u({ sessionUpdate: "tool_call_update", toolCallId: "call_2", kind: "edit", status: "failed", title: "write", rawInput: { filePath: "/p/note.txt", content: "hello" }, rawOutput: { error: "The user rejected permission to use this specific tool call." } })
    turn.finish({ agent: { id: "opencode", session: "ses_1" } })
    const m = await message(chunks)
    expect(m.parts.map((p) => p.type)).toEqual(["tool-extrude", "tool-agent-edit"])
    expect(m.parts[0]).toMatchObject({ state: "output-available", input: { id: "base", name: "底板", distance: "t" }, output: { ok: true, text: "✓ 底板（base）" } })
    expect(m.parts[1]).toMatchObject({ input: { name: "write" }, output: { ok: false, text: expect.stringContaining("rejected") } })
  })

  it("names only its own server's tools; another server's or a built-in tool isn't Turnery's", () => {
    expect(ownCommand({ title: "turnery_open_part", rawInput: { path: "a" } }, "turnery")).toEqual({ name: "open_part", input: { path: "a" } })
    expect(ownCommand({ title: "pencil_open_part", rawInput: {} }, "turnery")).toBeNull()
    expect(ownCommand({ title: "write", rawInput: {} }, "turnery")).toBeNull()
    expect(ownCommand({ title: "turnery_Weird Title", rawInput: {} }, "turnery")).toBeNull()
  })
})

type Seen = { prompts: ContentBlock[][]; steers: ContentBlock[][]; sessions: unknown[]; resumed: unknown[]; running: boolean }

/**
 * An ACP agent in the test process. `steering`: it offers `_session/steering`; `joins`: a prompt
 * sent while one runs joins it (OpenCode 1.x). A prompt runs until `release()`.
 */
function scripted(opts: { steering?: boolean; joins?: boolean; image?: boolean; systemPrompt?: boolean; idle?: "promptRequired"; refuseSecond?: boolean; resumes?: boolean }) {
  const c2a = new TransformStream<Uint8Array, Uint8Array>()
  const a2c = new TransformStream<Uint8Array, Uint8Array>()
  const seen: Seen = { prompts: [], steers: [], sessions: [], resumed: [], running: false }
  let closing = false
  let release = () => {}
  let running: Promise<{ stopReason: "end_turn" }> | null = null
  const app = agent({ name: "fake" })
    .onRequest(methods.agent.initialize, () => ({
      protocolVersion: 1,
      agentInfo: { name: "fake", version: "1.19.5" },
      agentCapabilities: { promptCapabilities: { image: opts.image ?? true }, sessionCapabilities: { ...(opts.systemPrompt ? { systemPrompt: {} } : {}), ...(opts.resumes ? { resume: {}, close: {} } : {}) } },
      ...(opts.steering ? { _meta: { steering: { supported: true } } } : {}),
    }))
    .onRequest(methods.agent.session.new, ({ params }) => {
      seen.sessions.push(params)
      return { sessionId: "ses_1", configOptions: [] }
    })
    // As codex-acp does it: closing takes a moment, and a session being closed can't be resumed.
    .onRequest(methods.agent.session.close, async () => {
      closing = true
      await new Promise((r) => setTimeout(r, 40))
      closing = false
      return {}
    })
    .onRequest(methods.agent.session.resume, ({ params }) => {
      if (closing) throw new Error("Session ses_1 is closing")
      seen.resumed.push(params)
      return { configOptions: [] }
    })
    .onRequest(methods.agent.session.prompt, async ({ params, client: peer }) => {
      seen.prompts.push(params.prompt)
      if (running && opts.refuseSecond) throw new Error("session busy")
      if (running && opts.joins) return running
      seen.running = true
      running = new Promise((resolve) => {
        release = () => {
          seen.running = false
          running = null
          resolve({ stopReason: "end_turn" })
        }
      })
      await peer.notify(methods.client.session.update, { sessionId: "ses_1", update: { sessionUpdate: "agent_message_chunk", messageId: "m1", content: { type: "text", text: "开始做。" } } })
      return running
    })
    .onRequest("*", ({ method, params }) => {
      if (method !== "_session/steering") throw new Error(`unexpected ${method}`)
      const p = params as { prompt: ContentBlock[]; _meta?: { steering?: { idleBehavior?: string } } }
      seen.steers.push(p.prompt)
      if (!seen.running) return { outcome: p._meta?.steering?.idleBehavior === "promptRequired" ? "promptRequired" : "startedNewTurn" }
      return { outcome: "injected" }
    })
    .onNotification(methods.agent.session.cancel, () => release())
  app.connect(ndJsonStream(a2c.writable, c2a.readable))
  let killed = () => {}
  const proc: AgentProcess = { input: c2a.writable, output: a2c.readable, exited: new Promise((r) => (killed = () => r("killed"))), stderr: () => "", kill: () => killed() }
  return { proc, seen, release: () => release() }
}

const PNG = "data:image/png;base64,iVBORw0KGgo="

function start(client: AgentClient, text = "做个盒子", images: { mimeType: string; data: string }[] = []) {
  const chunks: UIMessageChunk[] = []
  const done = client.turn({ chat: "c-1", cwd: "/tmp/p", text, images, earlier: [], lang: "zh", defaults: {}, emit: (c) => chunks.push(c), card: () => {}, signal: new AbortController().signal })
  return { chunks, done }
}

describe("an agent with no instructions of its own (OpenCode)", () => {
  it("gets Turnery's instructions in front of a new session's first message only, and Turnery's MCP server with the session", async () => {
    const a = scripted({ joins: true })
    const mcp = { name: "turnery", command: "/x/node", args: ["/x/cli.mjs", "mcp"], env: [{ name: "TURNERY_HOME", value: "/tmp/h" }] }
    const client = new AgentClient(AGENTS.opencode, async () => a.proc, { version: "0", mcpServers: [mcp] })
    const one = start(client, "第一句")
    await until(() => a.seen.running)
    a.release()
    await one.done
    const two = start(client, "第二句")
    await until(() => a.seen.running)
    a.release()
    await two.done
    expect(a.seen.prompts[0][0]).toEqual({ type: "text", text: withIntro("第一句") })
    expect(a.seen.prompts[1][0]).toEqual({ type: "text", text: "第二句" })
    expect(a.seen.sessions[0]).toMatchObject({ cwd: "/tmp/p", mcpServers: [mcp] })
    client.dispose()
  })
})

describe("a conversation that gets a project (or changes to another)", () => {
  it("goes on in the same session, in the new folder", async () => {
    const a = scripted({ resumes: true, systemPrompt: true })
    const client = new AgentClient(AGENTS.codex, async () => a.proc, { version: "0" })
    const say = async (text: string, cwd: string, resume?: string) => {
      const done = client.turn({ chat: "c-1", cwd, text, images: [], earlier: resume ? [{ role: "user", text: "直径 83", session: "ses_1" }] : [], lang: "zh", defaults: {}, resume, emit: () => {}, card: () => {}, signal: new AbortController().signal })
      await until(() => a.seen.running)
      a.release()
      await done
    }
    await say("先聊聊", "/h/chats/work/c-1")
    await say("做吧", "/h/projects/cup", "ses_1")
    expect(a.seen.sessions).toHaveLength(1)
    expect(a.seen.resumed).toMatchObject([{ sessionId: "ses_1", cwd: "/h/projects/cup" }])
    // Nothing said before is told again: the session has it.
    expect(a.seen.prompts[1][0]).toEqual({ type: "text", text: "做吧" })
    client.dispose()
  })
})

describe("pictures for an outside agent", () => {
  it("go as image blocks after the text", async () => {
    const a = scripted({ systemPrompt: true })
    const client = new AgentClient(AGENTS.codex, async () => a.proc, { version: "0" })
    const t = start(client, "照这个做", [imageOfDataUrl(PNG)!])
    await until(() => a.seen.running)
    a.release()
    await t.done
    expect(a.seen.prompts[0]).toEqual([
      { type: "text", text: "照这个做" },
      { type: "image", mimeType: "image/png", data: "iVBORw0KGgo=" },
    ])
    client.dispose()
  })

  it("an agent that can't take them is told they were left out", async () => {
    const a = scripted({ systemPrompt: true, image: false })
    const client = new AgentClient(AGENTS.codex, async () => a.proc, { version: "0" })
    const t = start(client, "照这个做", [imageOfDataUrl(PNG)!])
    await until(() => a.seen.running)
    a.release()
    await t.done
    expect(a.seen.prompts[0]).toEqual([{ type: "text", text: "照这个做\n\n（用户附了 1 张图，但 Codex 在这里收不了图。）" }])
    client.dispose()
  })

  it("are read from the message's file parts; earlier ones are only named in the history", () => {
    const user = (id: string, parts: ChatMessage["parts"]): ChatMessage => ({ role: "user", parts, metadata: { id } })
    const withPic = user("u1", [{ type: "text", text: "看这张" }, { type: "file", mediaType: "image/png", url: PNG }])
    expect(imagesOf(withPic)).toEqual([{ mimeType: "image/png", data: "iVBORw0KGgo=" }])
    const answer: ChatMessage = { role: "assistant", parts: [{ type: "text", text: "好的" }, { type: "data-steer", data: { text: "再加个孔", images: [PNG] } }], metadata: { agent: { id: "codex", session: "s1" } } }
    expect(earlierOf([withPic, answer, user("u2", [{ type: "text", text: "now" }])], "codex")).toEqual([
      { role: "user", text: "看这张（附了 1 张图）" },
      { role: "assistant", text: "好的", session: "s1" },
      { role: "user", text: "再加个孔（附了 1 张图）", session: "s1" },
    ])
  })
})

describe("saying more while the agent works", () => {
  it("with the steering extension (Codex), it goes into the running turn and shows where it went in", async () => {
    const a = scripted({ steering: true, systemPrompt: true })
    const client = new AgentClient(AGENTS.codex, async () => a.proc, { version: "0" })
    const t = start(client)
    await until(() => a.seen.running && t.chunks.some((c) => c.type === "text-delta"))
    expect(await client.steer("c-1", "壁厚改成 3", [imageOfDataUrl(PNG)!])).toBe(true)
    expect(a.seen.steers[0]).toEqual([
      { type: "text", text: steerText("壁厚改成 3", "zh") },
      { type: "image", mimeType: "image/png", data: "iVBORw0KGgo=" },
    ])
    a.release()
    await t.done
    const m = await message(t.chunks)
    expect(m.parts.map((p) => p.type)).toEqual(["text", "data-steer"])
    expect(m.parts[1]).toMatchObject({ data: { text: "壁厚改成 3", images: [PNG] } })
    expect(answerBlocks(m.parts).map((b) => b.kind)).toEqual(["text", "steer"])
    client.dispose()
  })

  it("OpenCode 1.x: a second prompt joins the running turn, which ends once with both", async () => {
    const a = scripted({ joins: true })
    const client = new AgentClient(AGENTS.opencode, async () => a.proc, { version: "0" })
    const t = start(client)
    await until(() => a.seen.running)
    expect(await client.steer("c-1", "顺便倒个角")).toBe(true)
    await until(() => a.seen.prompts.length === 2)
    // Marked as an addition: also, a "/" at its start can't make it a slash command.
    expect(a.seen.prompts[1]).toEqual([{ type: "text", text: steerText("顺便倒个角", "zh") }])
    expect(steerText("/compact", "en")).toBe("(Added while you work) /compact")
    a.release()
    await t.done
    const finishes = t.chunks.filter((c) => c.type === "finish")
    expect(finishes).toHaveLength(1)
    expect(t.chunks.some((c) => c.type === "data-steer")).toBe(true)
    client.dispose()
  })

  it("with no turn running, or an agent that can't, it isn't taken: the window sends it next", async () => {
    const a = scripted({ steering: true, systemPrompt: true })
    const client = new AgentClient(AGENTS.codex, async () => a.proc, { version: "0" })
    expect(await client.steer("c-1", "还没开始")).toBe(false)
    const t = start(client)
    await until(() => a.seen.running)
    a.release()
    await t.done
    expect(await client.steer("c-1", "已经做完了")).toBe(false)
    client.dispose()

    const b = scripted({ systemPrompt: true })
    const plain = new AgentClient({ ...AGENTS.codex, steerByPrompt: false }, async () => b.proc, { version: "0" })
    const u = start(plain)
    await until(() => b.seen.running)
    expect(await plain.steer("c-1", "收不了")).toBe(false)
    b.release()
    await u.done
    plain.dispose()
  })

  it("an injection the agent turns down (the turn just ended there) isn't shown", async () => {
    const a = scripted({ steering: true, systemPrompt: true })
    const client = new AgentClient(AGENTS.codex, async () => a.proc, { version: "0" })
    const t = start(client)
    await until(() => a.seen.running)
    // The agent's turn is over, but Turnery hasn't heard yet.
    a.seen.running = false
    expect(await client.steer("c-1", "晚了一步")).toBe(false)
    a.release()
    await t.done
    expect(t.chunks.some((c) => c.type === "data-steer")).toBe(false)
    client.dispose()
  })

  it("after Stop, nothing more goes into the stopped turn: it waits for the next one", async () => {
    const a = scripted({ steering: true, systemPrompt: true })
    const client = new AgentClient(AGENTS.codex, async () => a.proc, { version: "0" })
    const stop = new AbortController()
    const chunks: UIMessageChunk[] = []
    const done = client.turn({ chat: "c-1", cwd: "/tmp/p", text: "做个盒子", earlier: [], lang: "zh", defaults: {}, emit: (c) => chunks.push(c), card: () => {}, signal: stop.signal })
    await until(() => a.seen.running)
    stop.abort()
    expect(await client.steer("c-1", "停了之后说的")).toBe(false)
    expect(a.seen.steers).toEqual([])
    await done
    client.dispose()
  })

  it("OpenCode 1.x turning the added prompt down: the note shown for it says so", async () => {
    const a = scripted({ refuseSecond: true })
    const client = new AgentClient(AGENTS.opencode, async () => a.proc, { version: "0" })
    const t = start(client)
    await until(() => a.seen.running)
    expect(await client.steer("c-1", "加一句")).toBe(true)
    await until(() => t.chunks.filter((c) => c.type === "data-steer").length === 2)
    a.release()
    await t.done
    const m = await message(t.chunks)
    expect(m.parts.find((p) => p.type === "data-steer")).toMatchObject({ data: { text: "加一句", failed: true } })
    client.dispose()
  })
})

describe("OpenCode's mode", () => {
  it("starts in build, not the person's own default agent", () => {
    const mode = { id: "mode", name: "Session Mode", type: "select" as const, currentValue: "myagent", options: [{ value: "build", name: "build" }, { value: "plan", name: "plan" }, { value: "myagent", name: "myagent" }] }
    const [o] = pickOptions(AGENTS.opencode, [mode], AGENTS.opencode.defaults)
    expect(o.value).toBe("build")
    expect(o.choices.map((c) => c.value)).toEqual(["build", "plan"])
  })
})
