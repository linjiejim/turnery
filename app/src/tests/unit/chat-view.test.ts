import path from "node:path"
import { describe, expect, it } from "vitest"
import type { UIMessage } from "ai"
import { answerBlocks, conversationImages, durationWords, notesRequest, tokenCount, toolSummary, usageWords, withDuration } from "@/desktop/chat-view"
import { codeFile, localFile } from "@/lib/file-links"
import { turnUsage } from "@/desktop/core/acp-stream"
import { revealTarget } from "@/desktop/core/reveal"

const parts = (list: unknown[]) => list as UIMessage["parts"]
const tool = (name: string, extra: Record<string, unknown> = {}) => ({ type: `tool-${name}`, toolCallId: name, state: "output-available", input: {}, output: { ok: true, text: "✓ done" }, ...extra })

describe("an answer's blocks", () => {
  it("join thinking with nothing shown between it into one piece", () => {
    const blocks = answerBlocks(
      parts([
        { type: "step-start" },
        { type: "reasoning", text: "**Plan**\n\nopen the part", state: "done" },
        { type: "text", text: "  " },
        { type: "reasoning", text: "", state: "done" },
        { type: "step-start" },
        { type: "reasoning", text: "**Check**\n\nlook at the bed", state: "done" },
        tool("open_part"),
        { type: "reasoning", text: "then export", state: "streaming" },
        { type: "text", text: "Done.", state: "done" },
      ]),
    )
    expect(blocks.map((b) => b.kind)).toEqual(["steps", "text"])
    const steps = blocks[0].kind === "steps" ? blocks[0].items : []
    expect(steps.map((s) => s.kind)).toEqual(["reasoning", "tool", "reasoning"])
    expect(steps[0]).toMatchObject({ kind: "reasoning", text: "**Plan**\n\nopen the part\n\n**Check**\n\nlook at the bed", streaming: false })
    expect(steps[2]).toMatchObject({ kind: "reasoning", text: "then export", streaming: true })
  })

  it("keep tool calls in a row together, and text, permission cards and notices on their own", () => {
    const blocks = answerBlocks(
      parts([
        tool("open_part"),
        tool("inspect"),
        { type: "text", text: "Opened.", state: "done" },
        tool("agent-edit"),
        { type: "data-permission", id: "p1", data: { title: "Edit", kind: "edit", detail: "", options: [] } },
        tool("check"),
        { type: "data-notice", id: "n1", data: { kind: "approval-elsewhere", active: false } },
      ]),
    )
    expect(blocks.map((b) => (b.kind === "steps" ? `steps×${b.items.length}` : b.kind))).toEqual(["steps×2", "text", "steps×1", "permission", "steps×1", "notice"])
  })
})

describe("a tool row", () => {
  it("shows the first line of the result, without the ✓, and the rest when opened", () => {
    const s = toolSummary(tool("inspect", { input: { what: "seams" }, output: { ok: true, text: "\n✓ Seam review (19 adjacent interfaces):\n- lid ↔ case: lip" } }))
    expect(s).toMatchObject({ name: "inspect", done: true, ok: true, line: "Seam review (19 adjacent interfaces):", target: "" })
    expect(s.text).toContain("lid ↔ case")
    expect(s.args).toBe('{\n  "what": "seams"\n}')
  })

  it("is running, failed or refused by its state", () => {
    expect(toolSummary(tool("extrude", { state: "input-available", output: undefined }))).toMatchObject({ done: false, ok: false, line: "" })
    expect(toolSummary(tool("extrude", { state: "output-error", errorText: "✗ Sketch “base” not found" }))).toMatchObject({ done: true, ok: false, line: "Sketch “base” not found" })
    expect(toolSummary(tool("extrude", { output: { ok: false, text: "✗ Too thin" } }))).toMatchObject({ done: true, ok: false })
    expect(toolSummary(tool("agent-execute", { state: "output-denied", output: undefined }))).toMatchObject({ done: true, ok: false })
  })

  it("names its target, and an outside agent's tool has no arguments to show", () => {
    expect(toolSummary(tool("extrude", { input: { name: "琴箱", depth: 4 } }))).toMatchObject({ target: "琴箱" })
    expect(toolSummary(tool("agent-execute", { input: { name: "npm test" } }))).toMatchObject({ target: "npm test", args: "" })
    expect(toolSummary(tool("set_tree", { input: { tree: "x".repeat(5000) } })).args).toHaveLength(4001)
  })
})

describe("pictures in the conversation", () => {
  it("are listed in order, with the call they came from", () => {
    const messages = [
      { id: "u", role: "user", parts: [{ type: "text", text: "look" }] },
      { id: "a", role: "assistant", parts: parts([tool("look", { toolCallId: "t1", output: { ok: true, text: "", images: ["data:a", "data:b"] } }), tool("check")]) },
      { id: "b", role: "assistant", parts: parts([tool("look", { toolCallId: "t2", output: { ok: true, text: "", imagesDropped: 2 } }), tool("look", { toolCallId: "t3", output: { ok: true, text: "", images: ["data:c"] } })]) },
    ] as UIMessage[]
    expect(conversationImages(messages)).toEqual([
      { id: "t1#0", src: "data:a", tool: "look", index: 0, count: 2 },
      { id: "t1#1", src: "data:b", tool: "look", index: 1, count: 2 },
      { id: "t3#0", src: "data:c", tool: "look", index: 0, count: 1 },
    ])
  })

  it("keep apart two looks that gave the same picture", () => {
    const same = (id: string) => ({ ...tool("look"), toolCallId: id, output: { ok: true, text: "", images: ["data:same"] } })
    const images = conversationImages([{ id: "a", role: "assistant", parts: parts([same("c1"), same("c2")]) }] as UIMessage[])
    expect(images.map((i) => i.id)).toEqual(["c1#0", "c2#0"])
  })
})

describe("the token line", () => {
  it("writes big counts in k and M", () => {
    expect([0, 980, 1000, 1234, 9_999, 10_000, 251_400, 999_499, 999_500, 2_511_234, 25_100_000].map(tokenCount)).toEqual(["0", "980", "1k", "1.2k", "10k", "10k", "251k", "999k", "1M", "2.5M", "25M"])
  })

  it("shows input and output, with the cached share and exact counts on hover", () => {
    const w = usageWords({ input: 2_511_234, cached: 2_460_880, output: 20_123, reasoning: 12_000 })
    expect(w?.line).toBe("输入 2.5M · 输出 20k")
    expect(w?.detail).toContain("2,511,234")
    expect(w?.detail).toContain("2,460,880（98%）")
    expect(w?.detail).toContain("推理 12,000")
    expect(usageWords({ input: 0, cached: 0, output: 0, reasoning: 0 })).toBeNull()
  })

  it("says how long the turn took, in minutes and seconds (seconds alone under a minute)", () => {
    expect([0, 400, 999, 1_000, 12_400, 59_499, 59_500, 60_000, 83_000, 3_599_000, 3_600_000, 3_900_000].map(durationWords)).toEqual([
      "不到 1 秒",
      "不到 1 秒",
      "1 秒",
      "1 秒",
      "12 秒",
      "59 秒",
      "1 分 0 秒",
      "1 分 0 秒",
      "1 分 23 秒",
      "59 分 59 秒",
      "1 小时 0 分",
      "1 小时 5 分",
    ])
  })

  it("puts the time after the tokens; either one alone when the other wasn't recorded", () => {
    const u = { input: 251_400, cached: 230_000, output: 4_120, reasoning: 0 }
    const w = usageWords(u, 83_000)
    expect(w?.line).toBe("输入 251k · 输出 4.1k · 1 分 23 秒")
    expect(w?.detail).toContain("251,400")
    expect(w?.detail).toContain("用了 1 分 23 秒")
    // Saved before the time was kept: tokens only, as before.
    expect(usageWords(u)?.line).toBe("输入 251k · 输出 4.1k")
    // The agent reported no tokens: the time alone.
    expect(usageWords(undefined, 12_400)?.line).toBe("12 秒")
    expect(usageWords({ input: 0, cached: 0, output: 0, reasoning: 0 }, 5_000)?.line).toBe("5 秒")
    expect(usageWords(undefined)).toBeNull()
    expect(usageWords(undefined, Number.NaN)).toBeNull()
  })

  it("the end of the turn carries its time next to what the answer already had; other chunks pass as they are", () => {
    const finish = { type: "finish", messageMetadata: { usage: { input: 1, output: 2, cached: 0, reasoning: 0 }, agent: { id: "codex", session: "s1" } } }
    expect(withDuration(finish, 83_000)).toEqual({ type: "finish", messageMetadata: { ...finish.messageMetadata, durationMs: 83_000 } })
    expect(withDuration({ type: "finish" }, 900)).toEqual({ type: "finish", messageMetadata: { durationMs: 900 } })
    const text = { type: "text-delta", id: "t1", delta: "hi" }
    expect(withDuration(text, 900)).toBe(text)
  })

  it("counts Codex's input as uncached + cache read + cache write (codex-acp reports them apart)", () => {
    expect(turnUsage({ usage: { totalTokens: 2_531_357, inputTokens: 50_354, cachedReadTokens: 2_460_880, cachedWriteTokens: 0, outputTokens: 20_123, thoughtTokens: 12_000 } })).toEqual({ input: 2_511_234, cached: 2_460_880, output: 20_123, reasoning: 12_000 })
    expect(turnUsage({ usage: { inputTokens: 100, cachedReadTokens: 50, cachedWriteTokens: 25, outputTokens: 1 } })).toMatchObject({ input: 175, cached: 50 })
  })
})

describe("links to files", () => {
  it("are paths on this computer", () => {
    expect(localFile("/Users/me/piano/exports/piano-print-bed.3mf")).toBe("/Users/me/piano/exports/piano-print-bed.3mf")
    expect(localFile("/Users/me/My%20Parts/box.turnery.json:12")).toBe("/Users/me/My Parts/box.turnery.json")
    expect(localFile("/Users/me/box.ts#L12-L20")).toBe("/Users/me/box.ts")
    expect(localFile("~/Turnery/box.3mf")).toBe("~/Turnery/box.3mf")
    expect(localFile("file:///Users/me/My%20Parts/box.3mf")).toBe("/Users/me/My Parts/box.3mf")
    expect(localFile("file:///C:/Users/me/box.3mf")).toBe("C:/Users/me/box.3mf")
    expect(localFile("C:\\Users\\me\\box.3mf")).toBe("C:\\Users\\me\\box.3mf")
    // Relative to the project: the main process puts it there.
    expect(localFile("exports/piano%20bed.3mf")).toBe("exports/piano bed.3mf")
    expect(localFile("../parts/底壳.turnery.json:12")).toBe("../parts/底壳.turnery.json")
    expect(localFile("box.turnery.json:12")).toBe("box.turnery.json")
  })

  it("aren't web pages, site pages or anchors", () => {
    for (const href of ["https://turnery.app", "//cdn.example.com/x.js", "exports", "notes#part-2", "page?x=1.3mf", "javascript:alert(1).js", "www.example.com", "v1.2", "mailto:me@box.com", "/lesson/extrude", "/en/lesson/extrude", "#pin-2", "#term-draft", "mailto:a@b.c", "", undefined, "/"]) expect(localFile(href)).toBeNull()
  })

  it("include inline code that is a whole path", () => {
    expect(codeFile("/Users/me/piano/exports/piano.3mf")).toBe("/Users/me/piano/exports/piano.3mf")
    expect(codeFile("~/Turnery/box.3mf")).toBe("~/Turnery/box.3mf")
    expect(codeFile("/Users/me/My Parts/box.3mf")).toBe("/Users/me/My Parts/box.3mf")
    for (const code of ["/mm", "/2", "a/b/c", "npm run check", "/Users/me\n/x", "/usr/bin/env python", "/opt/homebrew/bin/codex exec -m x"]) expect(codeFile(code)).toBeNull()
  })
})

describe("showing a linked file in its folder", () => {
  const files = new Set(["/Users/me", "/Users/me/piano", "/Users/me/piano/exports", "/Users/me/piano/exports/bed.3mf", "/Users/me/piano/bed.turnery-asm.json"])
  const at = { home: "/Users/me", root: "/Users/me/piano", exists: (p: string) => files.has(p), resolve: path.posix.resolve, dirname: path.posix.dirname }

  it("selects the file itself when it's there", () => {
    expect(revealTarget("/Users/me/piano/exports/bed.3mf", at)).toBe("/Users/me/piano/exports/bed.3mf")
    expect(revealTarget("~/piano/exports/bed.3mf", at)).toBe("/Users/me/piano/exports/bed.3mf")
    expect(revealTarget("bed.turnery-asm.json", at)).toBe("/Users/me/piano/bed.turnery-asm.json")
    expect(revealTarget("exports/../bed.turnery-asm.json", at)).toBe("/Users/me/piano/bed.turnery-asm.json")
  })

  it("falls back to the nearest folder that is, never the disk itself", () => {
    expect(revealTarget("/Users/me/piano/exports/old/bed.3mf", at)).toBe("/Users/me/piano/exports")
    expect(revealTarget("/Volumes/gone/x.3mf", at)).toBeNull()
    expect(revealTarget("bed.3mf", { ...at, root: null })).toBeNull()
    expect(revealTarget("  ", at)).toBeNull()
  })
})

describe("sending the open notes to the agent", () => {
  it("names the file and each note by id, one line per note's words", () => {
    const text = notesRequest([{ id: "n1", text: "壁厚改成 3" }, { id: "n4", text: "  这里\n加圆角  " }, { id: "n5", text: "" }], "盒子")
    expect(text).toBe("按「盒子」上未处理的 3 条备注改：n1「壁厚改成 3」、n4「这里 加圆角」、n5「只标了位置」。先用 get_notes 看位置和详情，改完逐条回复并标为已处理。")
  })
  it("cuts a long note short: the agent reads the whole one with get_notes", () => {
    const text = notesRequest([{ id: "n2", text: "长".repeat(100) }], "盒子")
    expect(text).toContain(`n2「${"长".repeat(59)}…」`)
  })
})
