import type { Page } from "@playwright/test"
import { LESSONS } from "../src/content/lessons/index"
import { expect, expectRendered, test } from "./fixtures"

/**
 * Every registered lesson (src/content/lessons/index.ts): open it, go through every step, finish. A new
 * lesson is covered as soon as it is registered. Played lessons (docs/specs/2026-11-30-lesson-playback.md)
 * are stepped with the play bar to the idea card; the others, until converted, with the footer button
 * to the takeaways. No quiz either way.
 */
test.describe("互动课", () => {
  // Every step waits for a rendered frame, and on CI's software WebGL a heavy scene takes seconds per
  // frame: the 7-step gap-and-flush lesson (clipped parts rebuilt on every change) took 2.3 min there,
  // over 3 min on a busy runner.
  test.describe.configure({ timeout: 300_000 })
  LESSONS.forEach((lesson) => {
    const url = `/learn/lesson/${lesson.id}`
    test(`${url} ${lesson.title}`, async ({ page }) => {
      await page.goto(url)
      const played = page.getByRole("group", { name: "播放" })
      const steps = page.getByRole("tablist", { name: "课程步骤" }).getByRole("tab")
      // The lessons with a studio environment build it before the steps show: twice as long as the
      // others, past 10 s on a busy CI runner.
      await expect(played.or(steps.first())).toBeVisible({ timeout: 30_000 })
      if (await played.isVisible()) await walkPlayed(page, url)
      else await walkSteps(page, url)

      // Every lesson has something after it in the contents (they end with the product design cards).
      await page.getByRole("button", { name: "完成，下一节" }).click()
      // On to the next item in the contents, whatever its kind; it has its own test, so don't wait for it to load.
      await expect(page).not.toHaveURL(new RegExp(`${url}$`))
      await expect(page).toHaveURL(/\/learn\/(lesson|card|teardown)\/[^/]+$/)
    })
  })
})

/** A played lesson: 下一步 on the play bar through every step to the idea card. */
async function walkPlayed(page: Page, url: string) {
  const canvas = page.locator("canvas").first()
  const bar = page.getByRole("group", { name: "播放" })
  const total = await bar.getByRole("button", { name: /^第 \d+ 步：/ }).count()
  expect(total, "at least one step").toBeGreaterThan(0)
  for (let s = 1; s <= total; s++) {
    await expect(page.getByText(`第 ${s} 步 / 共 ${total} 步`, { exact: true })).toBeVisible()
    await expectRendered(canvas, `${url} step ${s}`)
    await bar.getByRole("button", { name: "下一步", exact: true }).click()
  }
  await expect(page.getByRole("heading", { name: "思路卡", exact: true })).toBeVisible()
  await expectRendered(canvas, `${url} idea card`)
}

/** A step-by-step lesson: the footer button through every step to the takeaways. */
async function walkSteps(page: Page, url: string) {
  const canvas = page.locator("canvas").first()
  const steps = page.getByRole("tablist", { name: "课程步骤" }).getByRole("tab")
  const total = await steps.count()
  expect(total, "at least one step plus the takeaways").toBeGreaterThan(1)
  for (let s = 1; s < total; s++) {
    await expect(page.getByText(`${s} / ${total}`, { exact: true })).toBeVisible()
    await expectRendered(canvas, `${url} step ${s}`)
    await page.getByRole("button", { name: /^(下一步|先跳过)$/ }).click()
  }
  await expect(page.getByText(`${total} / ${total}`, { exact: true })).toBeVisible()
  await expect(page.getByRole("heading", { name: "本课要点", exact: true })).toBeVisible()
  await expect(page.getByTestId("quiz")).toHaveCount(0)
  await expectRendered(canvas, `${url} takeaways`)
}
