// Pictures the person attaches in the chat panel: which files are taken, how large they may be,
// where they show, and what the conversation is called when it begins with one.
import { afterEach, describe, expect, it, vi } from "vitest"
import type { UIMessage } from "ai"
import { draggingFiles, fitWithin, MAX_IMAGES, pictureFiles, refusedWords } from "@/desktop/attach"
import { installBridge } from "@/desktop/bridge"
import { answerBlocks, attachedId, conversationImages, modelLabel } from "@/desktop/chat-view"
import { chatTitle } from "@/desktop/core/chats"
import { presetSees, type TurneryBridge } from "@/desktop/core/protocol"
import { ipcTransport, nextBatch, type Queued } from "@/desktop/use-assistant"

const file = (name: string, type: string) => new File(["x"], name, { type })
const PNG = "data:image/png;base64,AAAA"

describe("attaching pictures", () => {
  it("takes PNG, JPEG, WebP and GIF; counts the rest", () => {
    const { images, others } = pictureFiles([file("a.png", "image/png"), file("b.jpg", "image/jpeg"), file("c.webp", "image/webp"), file("d.gif", "image/gif"), file("e.pdf", "application/pdf"), file("f.svg", "image/svg+xml")])
    expect(images.map((f) => f.name)).toEqual(["a.png", "b.jpg", "c.webp", "d.gif"])
    expect(others).toBe(2)
  })

  it("brings a large picture down to 1600 on its long side, keeping its shape", () => {
    expect(fitWithin(1200, 800)).toBeNull()
    expect(fitWithin(4032, 3024)).toEqual({ w: 1600, h: 1200 })
    expect(fitWithin(1000, 5000)).toEqual({ w: 320, h: 1600 })
  })

  it("says what wasn't taken", () => {
    expect(refusedWords(0, 0)).toBe("")
    expect(refusedWords(1, 0)).toContain("不是图片")
    expect(refusedWords(0, 2)).toContain(`最多 ${MAX_IMAGES} 张`)
  })

  it("offers to take a drop only when files are dragged", () => {
    expect(draggingFiles(["Files"])).toBe(true)
    expect(draggingFiles(["text/plain", "text/uri-list"])).toBe(false)
  })
})

describe("attached pictures in the conversation", () => {
  const messages = [
    { id: "u1", role: "user", parts: [{ type: "file", mediaType: "image/png", url: PNG, filename: "sketch.png" }, { type: "text", text: "照这个做" }] },
    {
      id: "a1",
      role: "assistant",
      parts: [
        { type: "tool-look", toolCallId: "c1", state: "output-available", input: {}, output: { ok: true, text: "", images: [PNG] } },
        { type: "data-steer", id: "steer-1", data: { text: "再加个孔", images: [PNG, PNG] } },
      ],
    },
  ] as UIMessage[]

  it("the viewer pages through the person's pictures and the views, in order", () => {
    expect(conversationImages(messages).map((i) => [i.id, i.tool])).toEqual([
      [attachedId("u1", 0), null],
      ["c1#0", "look"],
      [attachedId("a1:steer-1", 0), null],
      [attachedId("a1:steer-1", 1), null],
    ])
  })

  it("what was said during the answer is a block of its own", () => {
    expect(answerBlocks(messages[1].parts).map((b) => b.kind)).toEqual(["steps", "steer"])
  })

  it("a conversation that begins with only a picture is called so", () => {
    expect(chatTitle([{ id: "u", role: "user", parts: [{ type: "file", mediaType: "image/png", url: PNG }] }] as UIMessage[])).toBe("看图")
    expect(chatTitle(messages)).toBe("照这个做")
  })
})

describe("model names in the picker", () => {
  it("put the model before its provider, so a cut-short label still names it", () => {
    expect(modelLabel("OpenCode/DeepSeek V4.1 Flash Free")).toBe("DeepSeek V4.1 Flash Free · OpenCode")
    expect(modelLabel("OpenRouter/anthropic/claude-x")).toBe("anthropic/claude-x · OpenRouter")
    expect(modelLabel("gpt-6-astra")).toBe("gpt-6-astra")
  })
})

describe("what waited during a turn", () => {
  const q = (id: string, pictures: number): Queued => ({ id, text: id, waiting: false, images: Array.from({ length: pictures }, (_, i) => ({ id: `${id}${i}`, url: PNG, mediaType: "image/png", name: "p.png" })) })
  it("goes as one message while the pictures fit; the rest goes after the next turn", () => {
    expect(nextBatch([q("a", 1), q("b", 0), q("c", 2)]).later).toEqual([])
    const { now, later } = nextBatch([q("a", 4), q("b", 4), q("c", 0)])
    expect(now.map((x) => x.id)).toEqual(["a"])
    expect(later.map((x) => x.id)).toEqual(["b", "c"])
  })
})

describe("whether the built-in assistant's model gets pictures", () => {
  const p = { defaultModel: "claude-sonnet-5-5", defaultVision: true }
  it("as set; else the preset's own model can and another model name can't", () => {
    expect(presetSees({ ...p, vision: null, model: "" })).toBe(true)
    expect(presetSees({ ...p, vision: null, model: "claude-sonnet-5-5" })).toBe(true)
    expect(presetSees({ ...p, vision: null, model: "some-other-model" })).toBe(false)
    expect(presetSees({ ...p, vision: true, model: "some-other-model" })).toBe(true)
  })
})

describe("一轮没能开始", () => {
  afterEach(() => (installBridge(null), vi.unstubAllGlobals()))

  it("发送本身出错（比如浏览器的存储断开了）：错误交给对话显示，不会一直等着", async () => {
    vi.stubGlobal("window", {})
    installBridge({ onAssistant: () => () => {}, assistantStop: async () => {}, assistantSend: async () => Promise.reject(new Error("存储断开了")) } as unknown as TurneryBridge)
    const stream = await ipcTransport().sendMessages({ trigger: "submit-message", chatId: "c", messageId: undefined, messages: [], abortSignal: undefined })
    await expect(stream.getReader().read()).rejects.toThrow("存储断开了")
  })
})
