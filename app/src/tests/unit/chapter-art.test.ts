// Every lesson, reading card and teardown on a chapter page has its drawing (content/art/), and none is left over.
import { expect, it } from "vitest"
import { checkArt } from "jim-learn/kit/testing/art"
import { course } from "@/components/learn/course"
import { CHAPTERS } from "@/content/toc"

it("章节页的每个条目都有示意图", async () => {
  // t() fixed the language when the module loaded, so one pass is all there is to see here
  expect(await checkArt(course, { lessons: CHAPTERS.flatMap((c) => c.items.map((i) => `${c.id}/${i.id}`)), locales: ["zh"] })).toEqual([])
})
