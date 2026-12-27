import { TERMS } from "../src/content/terms"
import { expect, expectRendered, MODELS, test } from "./fixtures"

/** The site's other pages: each opens without errors and its one main interaction works. */
test.describe("页面", () => {
  test("/ 首页：主按钮打开一个做好的模型，也引导下载桌面版和开始第一课；自己的顶栏进学习栏目", async ({ page }) => {
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1 })).toContainText("你来定方向")
    await expectRendered(page.locator("canvas").first(), "/ hero")
    await expect(page.getByRole("link", { name: "在浏览器里试" })).toHaveAttribute("href", "/studio?template=sensor-enclosure")
    await expect(page.getByRole("link", { name: "下载桌面版" })).toHaveAttribute("href", "/desktop")
    // Outside the kit shell: no sidebar, a top bar of its own.
    await expect(page.getByRole("complementary")).toHaveCount(0)
    await expect(page.getByRole("main").getByRole("link", { name: "开始第一课" })).toHaveAttribute("href", "/learn/lesson/coordinates")
    await page.getByRole("banner").getByRole("link", { name: "学习", exact: true }).click()
    await expect(page).toHaveURL(/\/learn$/)
    await expect(page.getByRole("heading", { name: "学习", exact: true })).toBeVisible()
  })

  test("/learn/teardown 案例列表", async ({ page }) => {
    await page.goto("/learn/teardown")
    const main = page.getByRole("main")
    for (const m of MODELS) await expect(main.locator(`a[href="/learn/teardown/${m.id}"]`), `/learn/teardown links ${m.id}`).toBeVisible()
    // Thumbnails are rendered in the browser from the baked GLBs.
    await expect(main.locator(`a[href="/learn/teardown/${MODELS[0].id}"] img`)).toBeVisible()
  })

  test("未知地址显示 404，旧的 /practice 跳到学习", async ({ page }) => {
    await page.goto("/no-such-page")
    await expect(page.getByText("没有这个页面")).toBeVisible()
    await page.getByRole("link", { name: "回到首页" }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.goto("/practice")
    await expect(page).toHaveURL(/\/learn$/)
  })

  test("/learn/atlas 命令图鉴", async ({ page }) => {
    await page.goto("/learn/atlas")
    await expect(page.getByRole("heading", { name: "命令图鉴" })).toBeVisible()
    const card = page.getByRole("main").getByRole("button").filter({ has: page.locator("canvas") }).first()
    await expectRendered(card.locator("canvas"), "/atlas card")
    await card.click()
    const drawer = page.getByRole("dialog")
    await expect(drawer).toBeVisible()
    await expect(page).toHaveURL(/[?&]op=/)
    await expectRendered(drawer.locator("canvas").first(), "/atlas drawer demo")
    await drawer.getByRole("button", { name: "重放生成过程" }).click()
    await page.keyboard.press("Escape")
    await expect(drawer).toBeHidden()
  })

  test("/learn/glossary 术语表", async ({ page }) => {
    await page.goto("/learn/glossary")
    await expect(page.getByRole("heading", { name: "术语表" })).toBeVisible()
    await expect(page.getByRole("tab", { name: /^命令/ })).toHaveAttribute("aria-selected", "true")
    await expect(page.getByRole("tabpanel").getByText("SOLIDWORKS").first()).toBeVisible()
    await page.getByRole("tab", { name: /^概念/ }).click()
    await expect(page).toHaveURL(/[?&]tab=concepts/)
    await expect(page.getByRole("tabpanel").getByText(TERMS[0].name, { exact: true })).toBeVisible()
  })

  test("/templates 模板：卡片、下载分享包、在工作台打开", async ({ page }) => {
    await page.goto("/templates")
    await expect(page.getByRole("heading", { name: "模板", exact: true })).toBeVisible()
    await expect(page).toHaveTitle(/模板 · Turnery/)
    await expect(page.getByText("传感器外壳", { exact: true })).toBeVisible()
    await page.getByRole("tab", { name: /^收纳整理/ }).click()
    await expect(page).toHaveURL(/[?&]category=storage/)
    const storage = page.getByRole("tabpanel", { name: /^收纳整理/ })
    await expect(storage.getByText("网格收纳盒（Gridfinity 兼容）", { exact: true })).toBeVisible()
    await expect(page.getByText("传感器外壳", { exact: true }), "another shelf's template is off this tab").toHaveCount(0)
    await expect(page.getByRole("link", { name: "下载 .turnery" }).first()).toHaveAttribute("href", /\/templates\/[a-z-]+\.turnery$/)
    await expect(page.getByRole("link", { name: "在工作台打开" }).first()).toHaveAttribute("href", /\/studio\?template=/)
    await page.getByRole("tab", { name: /^拼装模型/ }).click()
    const kit = page.getByRole("tabpanel", { name: /^拼装模型/ }).getByRole("listitem").filter({ hasText: "雷诺 FT" })
    await expect(kit.getByRole("link", { name: "下载 .turnery" })).toHaveAttribute("href", /\/templates\/renault-ft\.turnery$/)
    await expect(kit.getByRole("link", { name: "在工作台打开" })).toHaveAttribute("href", /\/studio\?template=renault-ft$/)
  })

  test("/desktop 桌面版介绍", async ({ page }) => {
    await page.goto("/desktop")
    await expect(page.getByRole("heading", { name: "Turnery 桌面版" })).toBeVisible()
    await expect(page.getByRole("link", { name: "下载 macOS 版" })).toHaveAttribute("href", "https://github.com/linjiejim/turnery/releases/latest")
    await expect(page.getByText("claude mcp add --scope user turnery")).toBeVisible()
    await expect(page).toHaveTitle(/桌面版 · Turnery/)
  })
})
