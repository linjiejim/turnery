import { CARDS } from "../src/content/cards/index"
import { expect, test } from "./fixtures"

/** Every registered 图文卡: opens, shows its sections, takeaways and sources, and 「读完了」 is there to press (no quiz). */
test.describe("图文卡", () => {
  for (const c of CARDS) {
    test(`/learn/card/${c.code}`, async ({ page }) => {
      await page.goto(`/learn/card/${c.code}`)
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
      await expect(page.getByRole("heading", { name: "参考来源" })).toBeVisible()
      await expect(page.getByRole("heading", { name: "要点", exact: true })).toBeVisible()
      await expect(page.getByTestId("quiz")).toHaveCount(0)
      await expect(page.getByRole("button", { name: /^读完了(，下一节)?$/ })).toBeEnabled()
    })
  }
})
