import { describe, expect, it } from "vitest"
import { generateText } from "ai"
import { keyEnvOf, languageModel, PRESETS, presetOf } from "@/desktop/core/providers"

describe("turnery: model presets", () => {
  it("names a key variable per preset and knows every preset by id", () => {
    expect(keyEnvOf("deepseek")).toBe("TURNERY_API_KEY_DEEPSEEK")
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length)
    for (const p of PRESETS) expect(presetOf(p.id)).toBe(p)
    // Everything but Anthropic and DeepSeek's own client speaks the OpenAI format and needs an address (custom: the person's).
    for (const p of PRESETS) if (p.kind === "openai-compatible" && p.id !== "custom") expect(p.baseURL, p.id).toMatch(/^https?:\/\//)
  })

  it("says what is missing instead of making a model that cannot work", () => {
    expect(languageModel({ preset: "nope" }, "k")).toMatchObject({ error: expect.stringContaining("没有这个预设") })
    expect(languageModel({ preset: "deepseek" }, null)).toMatchObject({ error: expect.stringContaining("TURNERY_API_KEY_DEEPSEEK") })
    expect(languageModel({ preset: "openai" }, "k")).toMatchObject({ error: expect.stringContaining("模型名") })
    expect(languageModel({ preset: "custom", model: "m" }, "k")).toMatchObject({ error: expect.stringContaining("地址") })
  })

  it("resolves a model, with vision only where it is known or the person says so", () => {
    const ds = languageModel({ preset: "deepseek" }, "k")
    expect(ds).toMatchObject({ vision: false, label: "DeepSeek · deepseek-flash" })
    expect("providerOptions" in ds && ds.providerOptions).toBeTruthy()
    expect(languageModel({ preset: "anthropic" }, "k")).toMatchObject({ vision: true })
    // Another model name on the same preset: not assumed to see.
    expect(languageModel({ preset: "anthropic", model: "something-else" }, "k")).toMatchObject({ vision: false })
    expect(languageModel({ preset: "ollama", model: "qwen", vision: true }, null)).toMatchObject({ vision: true, label: "Ollama（本机） · qwen" })
  })

  it("sends a tool's pictures as pictures, after the step's results, to providers that speak the OpenAI format", async () => {
    let sent: { messages: { role: string; content: unknown }[] } | null = null
    const fetcher: typeof fetch = async (_url, init) => {
      sent = JSON.parse(String(init?.body))
      return Response.json({ id: "x", created: 1, model: "m", choices: [{ index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" }] })
    }
    const m = languageModel({ preset: "custom", model: "m", baseURL: "https://model.test/v1", vision: true }, "k", fetcher)
    if ("error" in m) throw new Error(m.error)
    const call = (toolCallId: string, toolName: string) => ({ type: "tool-call" as const, toolCallId, toolName, input: {} })
    await generateText({
      model: m.model,
      messages: [
        { role: "user", content: "看一眼" },
        { role: "assistant", content: [call("a", "look"), call("b", "measure")] },
        {
          role: "tool",
          content: [
            { type: "tool-result", toolCallId: "a", toolName: "look", output: { type: "content", value: [{ type: "text", text: "视图：等轴测" }, { type: "file", mediaType: "image/png", data: { type: "data", data: "aGk=" } }] } },
            { type: "tool-result", toolCallId: "b", toolName: "measure", output: { type: "text", value: "20 mm" } },
          ],
        },
        { role: "assistant", content: "看过了" },
        { role: "user", content: "好" },
      ],
    })
    // Nothing comes between a step's results: the picture waits for the last of them.
    expect(sent!.messages.map((x) => x.role)).toEqual(["user", "assistant", "tool", "tool", "user", "assistant", "user"])
    expect(sent!.messages[2].content).toBe("视图：等轴测")
    expect(sent!.messages[4].content).toEqual([{ type: "text", text: expect.stringContaining("不是用户发的") }, { type: "image_url", image_url: { url: "data:image/png;base64,aGk=" } }])
  })
})
