import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { LESSONS } from "@/content/lessons"

/**
 * Narration (scripts/voice/build.py): every played lesson and every teardown has a Chinese clip
 * per step, and each clip says exactly the words its step shows now. A changed `say` or `why` without a
 * rebuild fails here (the page would skip that clip). Played lessons also need their idea card.
 */
const pub = path.resolve(import.meta.dirname, "../../../public")
type Manifest = { clips: { text: string; file: string; duration: number }[] }
const manifest = (kind: string, id: string): Manifest | null => {
  const f = path.join(pub, "voice", kind, id, "manifest.zh.json")
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as Manifest) : null
}
const rebuild = (kind: string, id: string) => `rebuild: python3 scripts/voice/build.py ${kind} ${id}`

const lessons = await Promise.all(LESSONS.map(async (l) => (await l.load()).default))
const played = lessons.filter((d) => d.steps.some((s) => s.say))

describe("配音", () => {
  it("至少有一节播放式的课", () => expect(played.length).toBeGreaterThan(0))

  for (const def of played)
    it(`互动课 ${def.id}：每一步都有解读和对得上的配音，最后有思路卡`, () => {
      expect(def.idea, `${def.id}: a played lesson ends with an idea card`).toBeTruthy()
      const says = def.steps.map((s) => s.say)
      expect(says.every(Boolean), `${def.id}: every step of a played lesson has its say`).toBe(true)
      const m = manifest("lesson", def.id)
      expect(m, `${def.id}: no narration. ${rebuild("lesson", def.id)}`).toBeTruthy()
      expect(m!.clips.map((c) => c.text), `${def.id}: narration out of date. ${rebuild("lesson", def.id)}`).toEqual(says)
      for (const c of m!.clips) expect(fs.existsSync(path.join(pub, "voice", "lesson", def.id, c.file)), c.file).toBe(true)
      // 「约 N 分钟」: one play through, half a minute per step to stop and tune, a minute for the idea card.
      const meta = LESSONS.find((l) => l.id === def.id)!
      const minutes = m!.clips.reduce((a, c) => a + c.duration, 0) / 60 + def.steps.length * 0.5 + 1
      expect(Math.abs(meta.minutes - minutes), `${def.id}: minutes ${meta.minutes}, about ${Math.round(minutes)} by its narration and steps`).toBeLessThanOrEqual(1)
    })

  const index = JSON.parse(fs.readFileSync(path.join(pub, "models", "index.json"), "utf8")) as Record<string, { kind: string }>
  for (const [id, entry] of Object.entries(index).filter(([, e]) => e.kind === "part" || e.kind === "assembly"))
    it(`拆解 ${id}：每一步（特征的「为什么」、装配里每个零件的说明）都有对得上的配音`, () => {
      type Model = { kind: "part"; features: { why: string }[] } | { kind: "assembly"; parts: { note: string; order: number }[] }
      const model = JSON.parse(fs.readFileSync(path.join(pub, "models", id, "manifest.json"), "utf8")) as Model
      const words = model.kind === "assembly" ? [...model.parts].sort((a, b) => a.order - b.order).map((p) => p.note) : model.features.map((f) => f.why)
      const m = manifest("teardown", id)
      expect(m, `${id}: no narration. ${rebuild("teardown", id)}`).toBeTruthy()
      expect(m!.clips.map((c) => c.text), `${id} (${entry.kind}): narration out of date. ${rebuild("teardown", id)}`).toEqual(words)
      for (const c of m!.clips) expect(fs.existsSync(path.join(pub, "voice", "teardown", id, c.file)), c.file).toBe(true)
    })
})
