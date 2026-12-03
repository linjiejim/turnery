import fs from "node:fs"
import path from "node:path"
import { afterAll, describe, expect, it, vi } from "vitest"
import { LESSONS } from "@/content/lessons"

/**
 * Narration (scripts/voice/build.py): every lesson and every teardown has a clip per step in Chinese and
 * in English, and each clip says exactly the words its step shows now in that language. A changed `say`
 * or `why` (or its English) without a rebuild fails here (the page would skip that clip).
 *
 * Rebuilding takes the maintainer's MiniMax key, which a pull request from a fork doesn't have. CI sets
 * TURNERY_VOICE_CHECK=warn for those: narration that is missing or out of date becomes a warning on the
 * run, and a maintainer rebuilds it before merging (CONTRIBUTING.md).
 */
const pub = path.resolve(import.meta.dirname, "../../../public")
type Manifest = { clips: { text: string; file: string; duration: number }[] }
const manifest = (kind: string, id: string, lang = "zh"): Manifest | null => {
  const f = path.join(pub, "voice", kind, id, `manifest.${lang}.json`)
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as Manifest) : null
}
const rebuild = (kind: string, id: string, lang = "zh") => `rebuild: python3 scripts/voice/build.py ${lang === "zh" ? "" : `--lang ${lang} `}${kind} ${id}`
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
function narrationProblems(kind: string, id: string, words: string[], m: Manifest | null, label = id, lang = "zh"): string[] {
  if (!m) return [`${label}: no narration. ${rebuild(kind, id, lang)}`]
  const texts = m.clips.map((c) => c.text)
  if (JSON.stringify(texts) !== JSON.stringify(words)) return [`${label}: narration out of date. ${rebuild(kind, id, lang)}`]
  return m.clips.filter((c) => !fs.existsSync(path.join(pub, "voice", kind, id, c.file))).map((c) => `${label}: ${c.file} is missing. ${rebuild(kind, id, lang)}`)
}

const lessons = await Promise.all(LESSONS.map(async (l) => (await l.load()).default))
const index = JSON.parse(fs.readFileSync(path.join(pub, "models", "index.json"), "utf8")) as Record<string, { kind: string }>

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

  for (const [id, entry] of Object.entries(index).filter(([, e]) => e.kind === "part" || e.kind === "assembly"))
    it(`拆解 ${id}：每一步（特征的「为什么」、装配里每个零件的说明）都有对得上的配音`, () => {
      type Model = { kind: "part"; features: { why: string }[] } | { kind: "assembly"; parts: { note: string; order: number }[] }
      const model = JSON.parse(fs.readFileSync(path.join(pub, "models", id, "manifest.json"), "utf8")) as Model
      const words = model.kind === "assembly" ? [...model.parts].sort((a, b) => a.order - b.order).map((p) => p.note) : model.features.map((f) => f.why)
      settle(narrationProblems("teardown", id, words, manifest("teardown", id), `${id} (${entry.kind})`))
    })
})

// The English pages' words, through the same modules build.py reads them with (scripts/voice/words.ts),
// loaded afresh in English.
const before = process.env.TURNERY_LANG
process.env.TURNERY_LANG = "en"
vi.resetModules()
const { voiceWords } = await import("../../../scripts/voice/words")
const english = await voiceWords(pub)
if (before === undefined) delete process.env.TURNERY_LANG
else process.env.TURNERY_LANG = before
afterAll(() => {
  vi.resetModules()
})

describe("narration in English", () => {
  it("covers every played lesson and teardown the Chinese does", () => {
    expect(Object.keys(english).sort()).toEqual([...lessons.map((d) => `lesson/${d.id}`), ...Object.keys(index).filter((id) => ["part", "assembly"].includes(index[id].kind)).map((id) => `teardown/${id}`)].sort())
  })
  for (const [key, words] of Object.entries(english)) {
    const [kind, id] = key.split("/")
    it(`${key}: a clip per step that says the English words`, () => {
      expect(words.every((w) => w && !/[\u3400-\u9fff]/.test(w)), `${key}: every step has English words`).toBe(true)
      settle(narrationProblems(kind, id, words, manifest(kind, id, "en"), key, "en"))
    })
  }
})
