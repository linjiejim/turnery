import fs from "node:fs"
import path from "node:path"
import { LESSONS } from "../src/content/lessons/index"
import { CARDS } from "../src/content/cards/index"
import { expect, MODELS, test } from "./fixtures"

/**
 * The learning section (docs/specs/2026-11-30-learn-section.md): the contents on the left, chapters,
 * the full-screen lesson's drawer, ⌘K, the phone drawer, and every address from before it moving on.
 */
const contents = (page: import("@playwright/test").Page) => page.getByRole("complementary").getByRole("navigation", { name: "目录" })
// (The contents' own module can't be imported here: Node wants import attributes on its JSON. Unit tests check its order.)
const STAGE_TITLES = ["空间与读图", "参数化零件", "装配与图纸", "为制造而设计", "曲线曲面与造型", "产品设计"]

test.describe("学习栏目", () => {
  test("顶栏只剩学习、工作台、桌面版；学习栏目里「学习」是当前项", async ({ page }) => {
    await page.goto("/learn/1.2")
    const nav = page.getByRole("banner").getByRole("link")
    await expect(nav.filter({ hasText: /^(学习|工作台|桌面版)$/ })).toHaveCount(3)
    await expect(page.getByRole("banner").getByRole("link", { name: "学习", exact: true })).toHaveAttribute("aria-current", "page")
    for (const gone of ["学习路径", "案例拆解", "工具图鉴", "术语表"]) await expect(page.getByRole("banner").getByRole("link", { name: gone })).toHaveCount(0)
  })

  test("/learn：从这里开始、四类人群、主线四阶段和两个选修方向；目录列出每个阶段和章", async ({ page }) => {
    await page.goto("/learn")
    await expect(page.getByRole("heading", { name: "学习", exact: true })).toBeVisible()
    await expect(page.getByRole("heading", { name: "从这里开始" })).toBeVisible()
    await expect(page.getByRole("heading", { name: "按你的背景挑起点" })).toBeVisible()
    const main = page.getByRole("main")
    for (const title of STAGE_TITLES) await expect(main.getByRole("heading", { name: title, exact: true })).toBeVisible()
    const chapterLinks = await main.locator('a[href^="/learn/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")!).filter((h) => /^\/learn\/\d+\.\d+$/.test(h)))
    expect(chapterLinks, "every chapter, once").toHaveLength(31)
    expect(new Set(chapterLinks).size).toBe(31)
    // The contents: a row per stage; the main line's first stage is open by default.
    const toc = contents(page)
    for (const title of STAGE_TITLES) await expect(toc.getByRole("button", { name: new RegExp(title) })).toBeVisible()
    await expect(toc.locator('a[href="/learn/0.1"]')).toBeVisible()
    // A stage folds and unfolds, and stays as left.
    const parts = toc.getByRole("button", { name: /参数化零件/ })
    await expect(parts).toHaveAttribute("aria-expanded", "false")
    await parts.click()
    await expect(toc.locator(`a[href="/learn/1.2"]`)).toBeVisible()
    await page.reload()
    await expect(contents(page).locator(`a[href="/learn/1.2"]`)).toBeVisible()
  })

  test("每一章列出它能打开的每一项；目录里当前章展开，学完的打勾", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("arbor:progress", JSON.stringify({ done: ["0.1.1", "0.1.2"] })))
    await page.goto("/learn")
    await expect(page.getByRole("heading", { name: "学习", exact: true })).toBeVisible()
    const chapters = await page.getByRole("main").locator('a[href^="/learn/"]').evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!).filter((h) => /^\/learn\/\d+\.\d+$/.test(h)))])
    expect(chapters).toHaveLength(31)
    // Every lesson, card and teardown is on its chapter's page, and in the contents under it.
    const listed: string[] = []
    for (const to of chapters) {
      await page.goto(to)
      await expect(page.getByRole("navigation", { name: "所在位置" })).toBeVisible()
      const items = await page.getByRole("main").locator("ol a").evaluateAll((as) => as.map((a) => a.getAttribute("href")!))
      if (!items.length) await expect(page.getByText("这一章还在写")).toBeVisible()
      for (const href of items) await expect(contents(page).locator(`a[href="${href}"]`), `contents list ${href} on ${to}`).toBeAttached()
      listed.push(...items)
    }
    expect(new Set(listed).size, "each item once").toBe(listed.length)
    expect(listed.sort()).toEqual(
      [...LESSONS.map((l) => `/learn/lesson/${l.id}`), ...CARDS.map((c) => `/learn/card/${c.code}`), ...MODELS.map((m) => `/learn/teardown/${m.id}`)].sort(),
    )
    await page.goto("/learn/0.1")
    await expect(contents(page).locator('a[href="/learn/lesson/coordinates"]').getByLabel("已完成")).toBeVisible()
    await expect(contents(page).locator('a[href="/learn/lesson/datum-planes"]').getByLabel("已完成")).toHaveCount(0)
  })

  test("还在写的话题在章节页里收起；图鉴的规划中话题链到这里并展开", async ({ page }) => {
    await page.goto("/learn/1.2#1.2.3")
    const topic = page.locator('[id="1.2.3"]')
    await expect(topic).toBeVisible()
    await expect(topic).toContainText("布尔与多实体")
    // An old link to an outline code goes on to its chapter.
    await page.goto("/learn#4.2.2")
    await expect(page).toHaveURL(/\/learn\/4\.2#4\.2\.2$/)
    await expect(page.locator('[id="4.2.2"]')).toBeVisible()
  })

  test("互动课留在学习栏目里：目录在旁边、可收起且记住；「返回」回到所在章", async ({ page }) => {
    await page.goto("/learn/lesson/revolve")
    // 1440 wide: the contents start open beside the lesson, the lesson marked.
    await expect(contents(page).locator('a[href="/learn/lesson/revolve"]')).toHaveAttribute("aria-current", "page")
    await page.getByRole("button", { name: "收起目录" }).click()
    await expect(contents(page)).toHaveCount(0)
    // Remembered on the next lesson, and after a reload.
    await page.goto("/learn/teardown/mug")
    await expect(page.getByRole("button", { name: "展开目录" })).toBeVisible()
    await expect(contents(page)).toHaveCount(0)
    await page.getByRole("button", { name: "展开目录" }).click()
    await expect(contents(page).locator('a[href="/learn/teardown/mug"]')).toHaveAttribute("aria-current", "page")
    // A lesson picked in the contents opens in place.
    await contents(page).locator('a[href="/learn/lesson/revolve"]').click()
    await expect(page).toHaveURL(/\/learn\/lesson\/revolve$/)
    await expect(contents(page)).toBeVisible()
    await page.getByRole("button", { name: "返回「基础特征」" }).click()
    await expect(page).toHaveURL(/\/learn\/1\.2$/)
  })

  test("图文卡在目录里，面包屑到章，上一节、下一节按目录顺序", async ({ page }) => {
    await page.goto("/learn/card/1.2.4")
    await expect(contents(page).locator('a[href="/learn/card/1.2.4"]')).toHaveAttribute("aria-current", "page")
    await expect(page.getByRole("navigation", { name: "所在位置" }).getByRole("link", { name: "基础特征" })).toHaveAttribute("href", "/learn/1.2")
    await expect(page.getByRole("link", { name: /^上一节/ })).toHaveAttribute("href", "/learn/teardown/mug")
    await expect(page.getByRole("link", { name: /^下一节/ })).toHaveAttribute("href", "/learn/lesson/pattern-mirror")
  })

  test("⌘K 搜得到课、命令（别的软件里的叫法也行）和术语", async ({ page }) => {
    await page.goto("/learn")
    await expect(page.getByRole("heading", { name: "学习", exact: true })).toBeVisible()
    await page.keyboard.press("ControlOrMeta+k")
    const palette = page.getByRole("dialog", { name: "搜索" })
    const input = palette.getByRole("combobox")
    await input.fill("先圆角")
    await expect(palette.getByRole("option", { name: /先圆角，还是先抽壳/ })).toBeVisible()
    await input.fill("凸台")
    await expect(palette.getByRole("option", { name: /拉伸/ }).first()).toBeVisible()
    await input.fill("拓扑命名")
    await expect(palette.getByRole("option").first()).toBeVisible()
    await input.fill("马克杯")
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/learn\/teardown\/mug$/)
    // From a teardown too, once it has rendered.
    await expect(page.getByRole("button", { name: /^(收起|展开)目录$/ })).toBeVisible()
    await page.keyboard.press("ControlOrMeta+k")
    await expect(page.getByRole("dialog", { name: "搜索" })).toBeVisible()
    await page.getByRole("dialog", { name: "搜索" }).getByRole("combobox").fill("术语表")
    await page.keyboard.press("Enter")
    await expect(page).toHaveURL(/\/learn\/glossary$/)
  })

  test("手机上目录收进抽屉，点一项后关上", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto("/learn/1.1")
    await expect(page.getByRole("complementary")).toBeHidden()
    await page.getByRole("button", { name: "目录" }).click()
    const drawer = page.getByRole("dialog", { name: "目录" })
    await drawer.locator('a[href="/learn/lesson/constraints-dof"]').click()
    await expect(page).toHaveURL(/\/learn\/lesson\/constraints-dof$/)
    await expect(drawer).toBeHidden()
  })
})

test.describe("旧地址", () => {
  for (const [from, to] of [
    ["/lesson/revolve?quiz=1", "/learn/lesson/revolve?quiz=1"],
    ["/card/1.1.4", "/learn/card/1.1.4"],
    ["/teardown", "/learn/teardown"],
    ["/teardown/mug", "/learn/teardown/mug"],
    ["/atlas?op=extrude", "/learn/atlas?op=extrude"],
    ["/glossary?tab=concepts#tnp", "/learn/glossary?tab=concepts#tnp"],
    ["/en/lesson/revolve", "/en/learn/lesson/revolve"],
    ["/en/glossary", "/en/learn/glossary"],
  ])
    test(`${from} → ${to}`, async ({ page }) => {
      await page.goto(from)
      // The address changes once the new page's code is in (the atlas brings three.js): slow on a busy runner.
      await expect(page).toHaveURL(new RegExp(`${to.replace(/[?.]/g, "\\$&")}$`), { timeout: 30_000 })
    })

  // The build's copies (scripts/prerender.mjs): only after `npm run build`, which CI runs before the tests.
  const dist = path.resolve(import.meta.dirname, "../dist")
  test("预渲染：旧地址是新页面的副本，canonical 指向新地址，sitemap 里没有旧地址", () => {
    test.skip(!fs.existsSync(path.join(dist, "sitemap.xml")), "dist/ was built without the prerender step")
    // What the server sends for an address: {path}/index.html (docs/deploy.md, try_files).
    const page = (p: string) => fs.readFileSync(path.join(dist, p, "index.html"), "utf8")
    expect(page("lesson/revolve")).toContain('<link rel="canonical" href="https://turnery.linjiejim.com/learn/lesson/revolve" />')
    expect(page("lesson/revolve")).toContain("<title>旋转：半截面绕轴转一圈 · Turnery</title>")
    expect(page("en/atlas")).toContain('<link rel="canonical" href="https://turnery.linjiejim.com/en/learn/atlas" />')
    expect(page("learn/1.2")).toContain("<title>基础特征 · 学习 · Turnery</title>")
    expect(page("en/learn/1.2")).toContain("<title>Basic features · Learn · Turnery</title>")
    const sitemap = fs.readFileSync(path.join(dist, "sitemap.xml"), "utf8")
    expect(sitemap).toContain("/learn/lesson/revolve</loc>")
    expect(sitemap).toContain("/en/learn/1.2</loc>")
    expect(sitemap).not.toMatch(/\.com(\/en)?\/(lesson|card|teardown|atlas|glossary)\b/)
  })
})
