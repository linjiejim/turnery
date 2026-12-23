// The website's assistant: what it keeps in the browser, signing in to OpenRouter, and a turn on the
// page's own engine (a scripted provider answers over `fetch`, as a real one would).
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"
import { initNodeKernel } from "@/studio/kernel/node"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { agentCommands } from "@/desktop/core/catalog"
import type { ChatRecord } from "@/desktop/core/chats"
import { AssistantStore, memoryShelf, type Shelf } from "@/studio/web-host/assistant-store"
import { exchangeCode, isReturning, loginUrl, takeReturn } from "@/studio/web-host/openrouter-login"
import { pageFetch, WEB_LEFT_OUT, WebAssistant } from "@/studio/web-host/web-assistant"
import { memoryStore } from "@/studio/web-host/browser-files"
import { WebHost } from "@/studio/web-host/web-host"

const KEY = "sk-test-not-a-real-key"

/** Everything a shelf holds, as text: buffers as Latin-1, so a key left readable anywhere shows. */
async function dump(shelf: Shelf) {
  const seen = JSON.stringify([await shelf.all("settings"), await shelf.all("chats")], (_k, v: unknown) => {
    if (v instanceof ArrayBuffer) return String.fromCharCode(...new Uint8Array(v))
    if (v instanceof Uint8Array) return String.fromCharCode(...v)
    return v
  })
  return seen
}

const chat = (id: string, messages: number, over: Partial<ChatRecord> = {}): ChatRecord => ({
  id,
  title: "盒子",
  project: "/web/projects/盒子",
  part: null,
  createdAt: 1,
  updatedAt: 1,
  messages: Array.from({ length: messages }, (_, i) => ({ id: `m${i}`, role: "user" as const, parts: [{ type: "text" as const, text: `第 ${i} 句` }] })),
  ...over,
})

afterEach(() => vi.unstubAllGlobals())

describe("网页对话：存在浏览器里的东西", () => {
  it("key 加密后才存，下次打开还能用；库里找不到原文，加密用的钥匙也导不出来", async () => {
    const shelf = memoryShelf()
    const store = await AssistantStore.open(shelf)
    expect(store.keeps).toBe(true)
    await store.choose({ preset: "deepseek", model: "m" }, KEY)
    expect(await dump(shelf)).not.toContain(KEY)
    const wrap = (await shelf.get("settings", "wrap")) as CryptoKey
    expect(wrap.extractable).toBe(false)
    await expect(crypto.subtle.exportKey("raw", wrap)).rejects.toThrow()

    const later = await AssistantStore.open(shelf)
    expect(await later.current()).toEqual({ config: { preset: "deepseek", model: "m" }, key: KEY })
    // What the window is told says there is a key, never which.
    expect(JSON.stringify(await later.models())).not.toContain(KEY)
    expect((await later.models()).models.deepseek.hasKey).toBe(true)
  })

  it("只改模型名时 key 留着，填空的就删掉；一家的 key 挪到另一家名下打不开", async () => {
    const shelf = memoryShelf()
    const store = await AssistantStore.open(shelf)
    await store.choose({ preset: "openai", model: "a" }, KEY)
    await store.choose({ preset: "openai", model: "b" })
    expect(await store.current()).toEqual({ config: { preset: "openai", model: "b" }, key: KEY })

    const saved = (await shelf.get("settings", "models")) as { current: string; models: Record<string, object> }
    await shelf.put("settings", "models", { current: "custom", models: { custom: { ...saved.models.openai, baseURL: "https://elsewhere.example/v1" } } })
    expect((await store.current())?.key).toBeNull()

    await shelf.put("settings", "models", saved)
    await store.choose({ preset: "openai", model: "b" }, "")
    expect((await store.current())?.key).toBeNull()
    expect((await store.models()).models.openai.hasKey).toBe(false)
  })

  it("没有加密能力的页面（普通 http）什么都不写，key 只用到关掉页面", async () => {
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => a })
    const shelf = memoryShelf()
    const store = await AssistantStore.open(shelf)
    expect(store.keeps).toBe(false)
    await store.choose({ preset: "deepseek" }, KEY)
    expect((await store.current())?.key).toBe(KEY)
    expect(await shelf.all("settings")).toEqual([])
  })

  it("对话按项目列出；另一个标签页已经往下聊了，就另存一份，不覆盖", async () => {
    const store = await AssistantStore.open(memoryShelf())
    await store.saveChat(chat("c-aaaaaa", 2, { updatedAt: 5 }), 0)
    await store.saveChat(chat("c-bbbbbb", 1, { project: null, updatedAt: 9 }), 0)
    expect((await store.chats()).map((c) => c.id)).toEqual(["c-bbbbbb", "c-aaaaaa"])
    expect((await store.chats("/web/projects/盒子")).map((c) => [c.id, c.count])).toEqual([["c-aaaaaa", 2]])

    const copy = await store.saveChat(chat("c-aaaaaa", 1), 0)
    expect(copy).not.toBe("c-aaaaaa")
    expect((await store.chat("c-aaaaaa"))?.messages).toHaveLength(2)
    await store.renameChat("c-aaaaaa", "  底座  草稿 ")
    expect((await store.chat("c-aaaaaa"))?.title).toBe("底座 草稿")
    await store.deleteChat("c-aaaaaa")
    expect(await store.chat("c-aaaaaa")).toBeNull()
  })
})

describe("OpenRouter 登录", () => {
  const PENDING = "turnery:openrouter-login"
  const tab = (value: string | null) => {
    const m = new Map(value === null ? [] : [[PENDING, value]])
    return { m, getItem: (k: string) => m.get(k) ?? null, removeItem: (k: string) => void m.delete(k) }
  }

  it("去的是官方地址，带 S256 的 challenge、上限和有效期；verifier 不进地址", async () => {
    const { url, pending } = await loginUrl("https://turnery.linjiejim.com/studio")
    const u = new URL(url)
    expect(u.origin + u.pathname).toBe("https://openrouter.ai/auth")
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ callback_url: "https://turnery.linjiejim.com/studio", code_challenge_method: "S256", state: pending.state, limit: "5", expiration: "90-days" })
    expect(url).not.toContain(pending.verifier)
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pending.verifier)))
    expect(u.searchParams.get("code_challenge")).toBe(Buffer.from(digest).toString("base64url"))
  })

  it("回来只认这个标签页发起的那一次，用过就作废，地址里不留 code", () => {
    const pending = JSON.stringify({ verifier: "v", state: "s" })
    const back = new URL("https://x.test/studio?code=abc&state=s&start=flange")
    const store = tab(pending)
    expect(isReturning(back, store)).toBe(true)
    const r = takeReturn(back, store)
    expect(r?.back).toEqual({ code: "abc", verifier: "v" })
    expect(r?.url.search).toBe("?start=flange")
    expect(takeReturn(back, store)).toBeNull()

    expect(takeReturn(new URL("https://x.test/studio?code=abc&state=other"), tab(pending))?.back).toEqual({ failed: "mismatch" })
    expect(takeReturn(new URL("https://x.test/studio?error=access_denied"), tab(pending))?.back).toEqual({ failed: "denied" })
    // Someone else's link with a code in it, and coming back with the Back button.
    expect(takeReturn(back, tab(null))).toBeNull()
    expect(takeReturn(new URL("https://x.test/studio"), tab(pending))).toBeNull()
  })

  it("用 code 换 key；换不到时说出 OpenRouter 给的原因", async () => {
    const sent: unknown[] = []
    const ok = (async (u: string, init: RequestInit) => {
      sent.push([u, JSON.parse(String(init.body))])
      return Response.json({ key: KEY })
    }) as unknown as typeof fetch
    expect(await exchangeCode("abc", "v", ok)).toBe(KEY)
    expect(sent).toEqual([["https://openrouter.ai/api/v1/auth/keys", { code: "abc", code_verifier: "v", code_challenge_method: "S256" }]])
    const no = (async () => Response.json({ error: { message: "Authorization code expired" } }, { status: 403 })) as unknown as typeof fetch
    await expect(exchangeCode("abc", "v", no)).rejects.toThrow("Authorization code expired")
  })
})

type Step = { text?: string; tool?: [string, Record<string, unknown>] }

/** An OpenAI-style provider that plays `script`, one step per request. */
function provider(script: Step[]) {
  const requests: { url: string; headers: Headers; body: { messages: { role: string; content: unknown }[]; tools: { function: { name: string } }[] } }[] = []
  const answer = async (url: RequestInfo | URL, init?: RequestInit) => {
    const step = script[requests.length]
    requests.push({ url: String(url), headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) as never })
    const delta = { role: "assistant", ...(step.text ? { content: step.text } : {}), ...(step.tool ? { tool_calls: [{ index: 0, id: `call-${requests.length}`, type: "function", function: { name: step.tool[0], arguments: JSON.stringify(step.tool[1]) } }] } : {}) }
    const chunk = (d: object, finish: string | null) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: "m", choices: [{ index: 0, delta: d, finish_reason: finish }] })}\n\n`
    return new Response(chunk(delta, null) + chunk({}, step.tool ? "tool_calls" : "stop") + "data: [DONE]\n\n", { headers: { "content-type": "text/event-stream" } })
  }
  return { requests, answer }
}

describe("网页对话：一轮", () => {
  beforeAll(async () => {
    await initNodeKernel()
  }, 60_000)
  beforeEach(() => {
    const m = new Map<string, string>()
    vi.stubGlobal("localStorage", { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) })
  })

  async function page() {
    const host = await WebHost.withKernel(new DirectKernel(), memoryStore())
    await host.boot()
    const chunks: { type?: string; errorText?: string; toolName?: string; output?: { ok?: boolean; text?: string }; delta?: string }[] = []
    const store = await AssistantStore.open(memoryShelf())
    const assistant = new WebAssistant(host.engine, store, (_id, c) => c && chunks.push(c as never))
    return { host, assistant, chunks }
  }
  const say = (text: string) => [{ id: "u1", role: "user", parts: [{ type: "text", text }] }]

  it("用 OpenRouter 登录后，新 key 不会发到上次手填的地址", async () => {
    const { assistant } = await page()
    await assistant.saveModel({ preset: "openrouter", baseURL: "https://old.example/v1", key: "" })
    vi.stubGlobal("fetch", async () => Response.json({ key: KEY }))
    await assistant.finishSignIn("one-time", "verifier")
    const p = provider([{ text: "你好。" }])
    vi.stubGlobal("fetch", p.answer)
    await assistant.assistantSend("t", say("你好"), "zh")
    expect(p.requests.map((r) => r.url)).toEqual(["https://openrouter.ai/api/v1/chat/completions"])
    expect(p.requests[0].headers.get("authorization")).toBe(`Bearer ${KEY}`)
  })

  it("服务商在报错里带回 key 时，页面和日志都不显示它", async () => {
    const { assistant, chunks } = await page()
    await assistant.saveModel({ preset: "openrouter", key: KEY })
    vi.stubGlobal("fetch", async () => Response.json({ error: { message: `Invalid API key: ${KEY}` } }, { status: 401 }))
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    try {
      await assistant.assistantSend("t", say("你好"), "zh")
      expect(chunks.find((c) => c.type === "error")?.errorText).toContain("key 无效")
      expect(JSON.stringify(chunks)).not.toContain(KEY)
      expect(logged).not.toHaveBeenCalled()
    } finally {
      logged.mockRestore()
    }
  })

  it("在页面自己的引擎上建出零件，请求直接发给选的那家，带用户自己的 key", async () => {
    const { host, assistant, chunks } = await page()
    await assistant.saveModel({ preset: "custom", model: "m", baseURL: "https://model.example/v1", key: KEY })
    const p = provider([
      { tool: ["set_params", { set: { L: 80, W: 50, H: 28 } }] },
      { tool: ["sketch", { id: "sk1", name: "底面", on: { plane: "XY" }, shapes: [{ type: "rect", w: "L", h: "W" }] }] },
      { tool: ["extrude", { id: "base", name: "盒体", sketch: "sk1", distance: "H" }] },
      { text: "做好了。" },
    ])
    vi.stubGlobal("fetch", p.answer)
    await assistant.assistantSend("t1", say("做一个 80×50×28 的盒子"), "zh", "c-aaaaaa")

    expect(chunks.filter((c) => c.type === "error")).toEqual([])
    expect(chunks.filter((c) => c.type === "tool-output-available").map((c) => c.output?.ok)).toEqual([true, true, true])
    const size = host.engine.docState()?.report?.body?.bbox
    expect(size && [0, 1, 2].map((i) => Math.round(size[1][i] - size[0][i]))).toEqual([80, 50, 28])
    expect(p.requests.map((r) => r.url)).toEqual(Array(4).fill("https://model.example/v1/chat/completions"))
    expect(p.requests[0].headers.get("authorization")).toBe(`Bearer ${KEY}`)
    // A page's own user-agent header would need the provider's CORS rules to allow it (Safari, Firefox).
    expect(p.requests[0].headers.has("user-agent")).toBe(false)
    // Told where it works, and offered only what works there.
    expect(JSON.stringify(p.requests[0].body.messages[0])).toContain("在网页工作台里")
    const offered = new Set(p.requests[0].body.tools.map((x) => x.function.name))
    for (const name of WEB_LEFT_OUT) expect(offered.has(name), name).toBe(false)
    expect(offered.has("extrude")).toBe(true)
  }, 30_000)

  it("网页上去掉的命令都真有其名", () => {
    const names = new Set(agentCommands().map((c) => c.name))
    for (const name of WEB_LEFT_OUT) expect(names.has(name), name).toBe(true)
  })

  it("没选模型、没有 key、服务商不认、余额不够，都在对话里说清楚", async () => {
    const { assistant, chunks } = await page()
    const ask = async () => {
      chunks.length = 0
      await assistant.assistantSend("t", say("你好"), "zh")
      return chunks.find((c) => c.type === "error")?.errorText
    }
    expect(await ask()).toContain("还没有选模型")
    await assistant.saveModel({ preset: "openrouter" })
    expect(await ask()).toContain("还没有 key")
    await assistant.saveModel({ preset: "openrouter", key: KEY })
    vi.stubGlobal("fetch", async () => Response.json({ error: { message: "No auth credentials found" } }, { status: 401 }))
    expect(await ask()).toContain("key 无效")
    vi.stubGlobal("fetch", async () => Response.json({ error: { message: "This request requires more credits" } }, { status: 402 }))
    expect(await ask()).toContain("余额不够")
  }, 30_000)

  it("只列网页能直接连的服务商，OpenRouter 排第一、能登录", async () => {
    const { assistant } = await page()
    const { presets, kept } = await assistant.models()
    expect(presets[0]).toMatchObject({ id: "openrouter", signIn: true })
    expect(presets.map((p) => p.id)).not.toContain("zhipu")
    expect(kept).toBe("browser")
  })

  it("pageFetch 去掉 user-agent，别的头原样留着", async () => {
    let got: Headers | null = null
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => ((got = new Headers(init.headers)), new Response("")))
    await pageFetch("https://model.example", { headers: { "User-Agent": "ai/7", authorization: "Bearer x" } })
    expect([...got!.keys()]).toEqual(["authorization"])
  })
})
