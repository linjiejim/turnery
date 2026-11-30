import { LESSONS } from "../src/content/lessons/index"
import { expect, expectRendered, test } from "./fixtures"

/**
 * Every registered lesson (src/content/lessons/index.ts): open it, walk every
 * step with the footer button, answer the quiz, finish. A new lesson is covered
 * as soon as it is registered.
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
      const canvas = page.locator("canvas").first()
      const steps = page.getByRole("tablist", { name: "课程步骤" }).getByRole("tab")
      // The lessons with a studio environment build it before the steps show: twice as long as the
      // others, past 10 s on a busy CI runner.
      await expect(steps.first()).toBeVisible({ timeout: 30_000 })
      const total = await steps.count()
      expect(total, "at least one step plus the quiz").toBeGreaterThan(1)

      for (let s = 1; s < total; s++) {
        await expect(page.getByText(`${s} / ${total}`, { exact: true })).toBeVisible()
        await expectRendered(canvas, `${url} step ${s}`)
        await page.getByRole("button", { name: /^(下一步|先跳过)$/ }).click()
      }

      await expect(page.getByText(`${total} / ${total}`, { exact: true })).toBeVisible()
      await expect(page.getByRole("heading", { name: "小测" })).toBeVisible()
      // Pick the first option of each question; answered questions disable their options.
      const open = page.getByTestId("quiz").locator("button:enabled")
      for (let guard = 0; (await open.count()) > 0; guard++) {
        expect(guard, "quiz keeps offering options").toBeLessThan(20)
        await open.first().click()
      }
      await expect(page.getByText(/答对 \d+ \/ \d+/)).toBeVisible()
      await expect(page.getByText("本课要点")).toBeVisible()
      await expectRendered(canvas, `${url} quiz`)

      // Every lesson has something after it in the contents (they end with the product design cards).
      const finish = page.getByRole("button", { name: "完成，下一节" })
      await expect(finish).toBeEnabled()
      await finish.click()
      // On to the next item in the contents, whatever its kind; it has its own test, so don't wait for it to load.
      await expect(page).not.toHaveURL(new RegExp(`${url}$`))
      await expect(page).toHaveURL(/\/learn\/(lesson|card|teardown)\/[^/]+$/)
    })
  })
})
