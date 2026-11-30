import { readFileSync, readdirSync } from "node:fs"
import { describe, expect, test } from "vitest"
import { cueAt, cues } from "@/components/play/cues"

/** Subtitles of played lessons and teardowns (docs/specs/2026-11-30-lesson-playback.md → 字幕). */
describe("subtitle lines", () => {
  test("Chinese: after each sentence end, a closing quote stays with its sentence", () => {
    expect(cues("先选一个平面。草图就画在它上面！")).toEqual(["先选一个平面。", "草图就画在它上面！"])
    expect(cues("它叫「上视。」然后拉伸。")).toEqual(["它叫「上视。」", "然后拉伸。"])
  })

  test("a long sentence breaks at its commas, a short one doesn't", () => {
    const long = "退出草图，用「拉伸」把轮廓沿平面的法向推出厚度，这里拉到 20 mm。"
    expect(cues(long)).toEqual(["退出草图，用「拉伸」把轮廓沿平面的法向推出厚度，", "这里拉到 20 mm。"])
    expect(cues("圆角半径 3，倒角 1。")).toEqual(["圆角半径 3，倒角 1。"])
  })

  test("English: a full stop ends a sentence before a space, not inside 3.5", () => {
    expect(cues("Draw it 3.5 mm deep. Then extrude.", true)).toEqual(["Draw it 3.5 mm deep.", "Then extrude."])
  })

  test("the line being said moves on through the clip, by length", () => {
    const lines = ["一二三四五六七八九十。", "一二。"]
    expect(cueAt(lines, 0)).toBe(0)
    expect(cueAt(lines, 0.5)).toBe(0)
    expect(cueAt(lines, 0.9)).toBe(1)
    expect(cueAt(lines, 1)).toBe(1)
    expect(cueAt(["只有一句。"], 0.7)).toBe(0)
  })

  // Every played lesson's words: nothing lost in the cut, and every line short enough for the bar.
  const dir = "src/content/lessons"
  const says = readdirSync(dir)
    .filter((f) => f.endsWith(".tsx"))
    .flatMap((f) => [...readFileSync(`${dir}/${f}`, "utf8").matchAll(/say:\s*t\(\s*"((?:[^"\\]|\\.)*)"\s*,\s*"((?:[^"\\]|\\.)*)"/g)].map((m) => ({ f, zh: m[1], en: m[2] })))
  test.each(says.map((s) => [s.f, s.zh.slice(0, 16), s] as const))("%s 「%s…」", (_f, _head, s) => {
    for (const [text, en, max] of [
      [s.zh, false, 40],
      [s.en, true, 120],
    ] as const) {
      const lines = cues(text, en)
      expect(lines.join("").replace(/\s+/g, "")).toBe(text.replace(/\s+/g, ""))
      for (const l of lines) expect(l.length, l).toBeLessThanOrEqual(max)
    }
  })
})
