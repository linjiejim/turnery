// The eval harness without a real model: a scripted model plays two cases through runEvalCase, so the
// harness keeps running the engine's own commands and guide (and the notes path) as they change.
import { beforeAll, describe, expect, it } from "vitest"
import type { LanguageModelV4, LanguageModelV4StreamPart } from "@ai-sdk/provider"
import { MockLanguageModelV4, convertArrayToReadableStream } from "ai/test"
import { runEvalCase } from "@/desktop/core/eval-run"
import { EVALS } from "@/studio/evals"
import { initNodeKernel } from "@/studio/kernel/node"

type Step = { text?: string; tool?: [string, Record<string, unknown>] }

const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } }

/** Plays `script` one step per model call; `seen` collects the prompts it was sent. */
function scripted(script: Step[], seen: string[] = []): LanguageModelV4 {
  return new MockLanguageModelV4({
    modelId: "scripted",
    doStream: async ({ prompt }) => {
      seen.push(JSON.stringify(prompt))
      const lastUser = prompt.map((m) => m.role).lastIndexOf("user")
      const done = prompt.slice(lastUser + 1).filter((m) => m.role === "tool").length
      const step = script[Math.min(done, script.length - 1)]
      const parts: LanguageModelV4StreamPart[] = [{ type: "stream-start", warnings: [] }]
      if (step.text) parts.push({ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: step.text }, { type: "text-end", id: "t" })
      if (step.tool) parts.push({ type: "tool-call", toolCallId: `call-${done}`, toolName: step.tool[0], input: JSON.stringify(step.tool[1]) })
      parts.push({ type: "finish", usage, finishReason: { unified: step.tool ? "tool-calls" : "stop", raw: undefined } })
      return { stream: convertArrayToReadableStream(parts) }
    },
  })
}

const byId = (id: string) => EVALS.find((c) => c.id === id)!

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

describe("evals: the harness runs the built-in assistant on the engine", () => {
  it("passes a case built with the engine's commands, and records calls and usage", async () => {
    const r = await runEvalCase(byId("block-fillet"), {
      model: scripted([
        { tool: ["set_params", { set: { L: 60, W: 40, H: 20, r: 5 } }] },
        { tool: ["sketch", { id: "sk", on: { plane: "XY" }, shapes: [{ type: "rect", w: "L", h: "W" }] }] },
        { tool: ["extrude", { id: "body", sketch: "sk", distance: "H" }] },
        { tool: ["fillet", { id: "f", edges: { parallel: "Z", expect: 4 }, r: "r" }] },
        { text: "做好了。" },
      ]),
    })
    expect(r.error).toBeUndefined()
    expect(r.checks.filter((c) => !c.pass)).toEqual([])
    expect(r.pass).toBe(true)
    expect(r.log.map((l) => l.name)).toEqual(["set_params", "sketch", "extrude", "fillet"])
    expect(r.failedCalls).toBe(0)
    expect(r.steps).toHaveLength(5)
    expect(r.steps[0].inputTokens).toBe(10)
    expect(r.text).toBe("做好了。")
  }, 60_000)

  it("pins the case's notes where the person would click, and the assistant hears about them", async () => {
    const seen: string[] = []
    const r = await runEvalCase(byId("anno-hole"), {
      model: scripted(
        [
          { tool: ["get_notes", {}] },
          { tool: ["hole", { id: "h", on: { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }, at: [[25, 10]], d: 8 }] },
          { tool: ["resolve_note", { id: "n1", reply: "已开 ⌀8 通孔" }] },
          { text: "按标注开好了孔。" },
        ],
        seen,
      ),
    })
    expect(seen[0]).toContain("在这里开一个 ⌀8 的通孔")
    expect(r.log[0].text).toContain("[备注 n1]")
    expect(r.checks.filter((c) => !c.pass)).toEqual([])
    expect(r.pass).toBe(true)
  }, 60_000)

  it("fails a case whose part doesn't meet it", async () => {
    const r = await runEvalCase(byId("block-fillet"), { model: scripted([{ text: "我先不做。" }]) })
    expect(r.pass).toBe(false)
    expect(r.calls).toBe(0)
  }, 60_000)
})
