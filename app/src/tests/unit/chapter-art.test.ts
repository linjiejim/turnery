// Every lesson, reading card and teardown on a chapter page has its drawing (content/art/), and none is left over.
import { expect, it, vi } from "vitest"
import { Box } from "lucide-react"
import { defineCurriculum } from "jim-learn/kit/config"
import { checkChapters } from "jim-learn/kit/testing/chapters"
import { checkArt } from "jim-learn/kit/testing/art"
import { course } from "@/components/learn/course"
import { CHAPTER_CARDS } from "@/content/chapter-cards"
import { CHAPTERS } from "@/content/toc"

it("章节页的每个条目都有示意图", async () => {
  // t() fixed the language when the module loaded, so one pass is all there is to see here
  expect(await checkArt(course, { lessons: CHAPTERS.flatMap((c) => c.items.map((i) => `${c.id}/${i.id}`)), locales: ["zh"] })).toEqual([])
})

const open = CHAPTERS.filter((c) => c.items.length)
/** The chapters with these card words, as the kit's check reads them. */
const cards = (words: typeof CHAPTER_CARDS) =>
  defineCurriculum([{ id: "s", title: "s", summary: "s", chapters: open.map((c) => ({ ...words[c.id], id: c.id, title: c.title, summary: words[c.id].line, icon: Box, lessons: c.items.map((i) => ({ slug: i.id, title: i.title, summary: i.gist, level: "入门" as const, minutes: 1 })) })) }])

it("学习页的章节卡片：每个开了课的章都有一句话、关键词和封面，都放得下", () => {
  expect(Object.keys(CHAPTER_CARDS).sort()).toEqual(open.map((c) => c.id).sort())
  expect(checkChapters(cards(CHAPTER_CARDS))).toEqual([])
})

it("英文的也放得下", async () => {
  // t() fixes the language when a module loads: load the words once more in English
  vi.resetModules()
  vi.doMock("@/lib/i18n", () => ({ t: (_zh: string, en: string) => en }))
  const { CHAPTER_CARDS: english } = await import("@/content/chapter-cards")
  vi.doUnmock("@/lib/i18n")
  expect(english["0.1"].terms).toContain("Coordinates")
  expect(checkChapters(cards(english))).toEqual([])
})
