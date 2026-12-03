import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { LESSONS } from "@/content/lessons"

/**
 * Narration (scripts/voice/build.py): every lesson and every teardown has a Chinese clip
 * per step, and each clip says exactly the words its step shows now. A changed `say` or `why` without a
 * rebuild fails here (the page would skip that clip).
 *
 * Rebuilding takes the maintainer's MiniMax key, which a pull request from a fork doesn't have. CI sets
 * TURNERY_VOICE_CHECK=warn for those: narration that is missing or out of date becomes a warning on the
 * run, and a maintainer rebuilds it before merging (CONTRIBUTING.md).
 */
const pub = path.resolve(import.meta.dirname, "../../../public")
type Manifest = { clips: { text: string; file: string; duration: number }[] }
const manifest = (kind: string, id: string): Manifest | null => {
  const f = path.join(pub, "voice", kind, id, "manifest.zh.json")
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as Manifest) : null
}
const rebuild = (kind: string, id: string) => `rebuild: python3 scripts/voice/build.py ${kind} ${id}`
const lenient = process.env.TURNERY_VOICE_CHECK === "warn"

/** Narration problems fail the test, or with TURNERY_VOICE_CHECK=warn become a GitHub warning. Returns true when there are none. */
function settle(problems: string[]): boolean {
  if (problems.length && lenient) {
    for (const p of problems) process.stdout.write(`::warning title=Narration needs a rebuild::${p}\n`)
    return false
  }
  expect(problems).toEqual([])
  return true
}

/** What is wrong with a clip list for these words: missing, out of date, or a file not there. */
function narrationProblems(kind: string, id: string, words: string[], m: Manifest | null, label = id): string[] {
  if (!m) return [`${label}: no narration. ${rebuild(kind, id)}`]
  const texts = m.clips.map((c) => c.text)
  if (JSON.stringify(texts) !== JSON.stringify(words)) return [`${label}: narration out of date. ${rebuild(kind, id)}`]
  return m.clips.filter((c) => !fs.existsSync(path.join(pub, "voice", kind, id, c.file))).map((c) => `${label}: ${c.file} is missing. ${rebuild(kind, id)}`)
}

const lessons = await Promise.all(LESSONS.map(async (l) => (await l.load()).default))

describe("配音", () => {
  for (const def of lessons)
    it(`互动课 ${def.id}：每一步都有解读和对得上的配音`, () => {
      const says = def.steps.map((s) => s.say)
      expect(says.every(Boolean), `${def.id}: every step has its say`).toBe(true)
      const m = manifest("lesson", def.id)
      if (!settle(narrationProblems("lesson", def.id, says, m))) return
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
      settle(narrationProblems("teardown", id, words, manifest("teardown", id), `${id} (${entry.kind})`))
    })
})
