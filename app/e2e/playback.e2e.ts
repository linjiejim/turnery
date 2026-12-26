import type { Page } from "@playwright/test"
import { expect, expectRendered, test } from "./fixtures"

/**
 * Played lessons and teardowns (docs/dev/lesson-authoring.md), on the two samples:
 * 「从草图到实体」 and the mug. Playing moves on by itself; turning the view goes on playing and the camera is the
 * learner's until handed back; touching a step's numbers pauses and says so; too far and it fails, with why; the idea
 * card ends it; reduced motion has no playing.
 */
const LESSON = "/learn/lesson/sketch-to-solid"
const MUG = "/learn/teardown/mug"
const CJK = /[㐀-鿿]/

/** What the page's narration did, in order: a clip started, a clip was said to its end. */
type Voice = { e: "playing" | "ended"; file: string }
const watchVoice = (page: Page) =>
  page.addInitScript(() => {
    const log: Voice[] = []
    Object.assign(window, { __voice: log })
    const seen = new WeakSet<HTMLMediaElement>()
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (!seen.has(this)) {
        seen.add(this)
        for (const e of ["playing", "ended"] as const) this.addEventListener(e, () => log.push({ e, file: this.currentSrc.split("/").pop()! }))
      }
      return play.call(this)
    }
  })
const voice = (page: Page) => page.evaluate(() => (window as unknown as { __voice: Voice[] }).__voice)

/** A step's clip stays on its way until it's let through, like a slow connection. */
async function holdClip(page: Page, step: string) {
  let letThrough = () => {}
  const held = new Promise<void>((r) => (letThrough = r))
  await page.route(new RegExp(`/voice/.*/${step}-[0-9a-f]+\\.zh\\.mp3$`), async (route) => {
    await held
    await route.continue().catch(() => {}) // the page may have gone on to another clip
  })
  return letThrough
}

test.describe("播放式：互动课", () => {
  test.setTimeout(120_000)

  test("播放、自动进下一步；转视角不停，调参数才暂停", async ({ page }) => {
    await page.goto(LESSON)
    const bar = page.getByRole("group", { name: "播放" })
    await expect(page.getByText("第 1 步 / 共 8 步", { exact: true })).toBeVisible({ timeout: 30_000 })
    await expectRendered(page.locator("canvas").first(), "first step")
    // Faster, then play: the first step moves on to the second by itself.
    await bar.getByRole("button", { name: /^播放速度/ }).click()
    await bar.getByRole("button", { name: /^播放速度/ }).click()
    await expect(bar.getByRole("button", { name: /^播放速度 2 倍/ })).toBeVisible()
    await page.getByRole("button", { name: "从头播放" }).click()
    await expect(bar.getByRole("button", { name: "暂停" })).toBeVisible()
    await expect(page.getByText("第 2 步 / 共 8 步", { exact: true })).toBeVisible({ timeout: 15_000 })
    // Turning the view goes on playing: the camera is the learner's until they hand it back.
    const box = (await page.locator("canvas").first().boundingBox())!
    await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.5)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.45, { steps: 8 })
    await page.mouse.up()
    const back = page.getByRole("button", { name: "回到推荐视角" })
    await expect(back).toBeVisible()
    await expect(bar.getByRole("button", { name: "暂停" })).toBeVisible()
    await back.click()
    await expect(back).toBeHidden()
    await expect(bar.getByRole("button", { name: "暂停" })).toBeVisible()
    // Reaching into a step (its numbers) pauses there, and says how to go on.
    await bar.getByRole("button", { name: "第 7 步：拉伸的选项" }).click()
    await expect(bar.getByRole("button", { name: "暂停" })).toBeVisible()
    await page.getByRole("region", { name: "调一调" }).getByRole("radio", { name: "单向" }).click()
    await expect(bar.getByRole("button", { name: "播放", exact: true })).toBeVisible()
    await expect(page.getByText("已暂停", { exact: true })).toBeVisible()
    await page.getByRole("button", { name: /^继续播放/ }).click()
    await expect(bar.getByRole("button", { name: "暂停" })).toBeVisible()
    await expect(page.getByText("已暂停", { exact: true })).toBeHidden()
  })

  test("播放条每段有短标签；字幕在播放条上方，播放时一句一句走，暂停时是整段", async ({ page }) => {
    await page.goto(LESSON)
    const bar = page.getByRole("group", { name: "播放" })
    for (const label of ["基准面", "约束", "拉伸", "参数化"]) await expect(bar.getByText(label, { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(bar.getByRole("button", { name: "关掉配音" })).toBeVisible()
    const caption = page.locator("[data-caption]")
    const whole = "建模从「画在哪儿」开始。每个零件自带原点和三个基准面；这里 Z 朝上，水平的那块是上视基准面 XY，草图就画在它上面。"
    await page.getByRole("button", { name: "从头播放" }).click()
    // Playing: one line of the step's words at a time.
    await expect
      .poll(async () => {
        const line = (await caption.textContent()) ?? ""
        return line.length > 0 && line !== whole && whole.includes(line)
      })
      .toBe(true)
    const c = (await caption.boundingBox())!
    const b = (await bar.boundingBox())!
    expect(c.y + c.height).toBeLessThanOrEqual(b.y)
    // Paused: the step's words whole, to read; the panel beside the view doesn't repeat them.
    await bar.getByRole("button", { name: "暂停" }).click()
    await bar.getByRole("button", { name: "第 1 步：先选一个平面" }).click()
    await expect(caption).toHaveText(whole)
    await expect(page.getByRole("complementary", { name: "这一步" }).getByText(whole)).toBeHidden()
  })

  test("配音：播放时念这一步的解读，可以关掉并记住", async ({ page }) => {
    await watchVoice(page)
    await page.goto(LESSON)
    const bar = page.getByRole("group", { name: "播放" })
    await expect(bar.getByRole("button", { name: "关掉配音" })).toBeVisible({ timeout: 30_000 })
    await page.getByRole("button", { name: "从头播放" }).click()
    await expect.poll(async () => (await voice(page))[0]?.file).toMatch(/^01-[0-9a-f]+\.zh\.mp3$/)
    await bar.getByRole("button", { name: "关掉配音" }).click()
    await expect(bar.getByRole("button", { name: "打开配音" })).toHaveAttribute("aria-pressed", "true")
    await page.reload()
    await expect(page.getByRole("group", { name: "播放" }).getByRole("button", { name: "打开配音" })).toBeVisible({ timeout: 30_000 })
  })

  test("English pages play the English narration", async ({ page }) => {
    await watchVoice(page)
    await page.goto(`/en${LESSON}`)
    const bar = page.getByRole("group", { name: "Playback" })
    await expect(bar.getByRole("button", { name: "Mute" })).toBeVisible({ timeout: 30_000 })
    await page.getByRole("button", { name: "Play from the start" }).click()
    await expect.poll(async () => (await voice(page))[0]?.file).toMatch(/^01-[0-9a-f]+\.en\.mp3$/)
  })

  test("调一调：拔模角太大，拉伸失败并说明为什么", async ({ page }) => {
    await page.goto(LESSON)
    const bar = page.getByRole("group", { name: "播放" })
    await bar.getByRole("button", { name: "第 7 步：拉伸的选项" }).click()
    await expect(page.getByText("第 7 步 / 共 8 步", { exact: true })).toBeVisible()
    const tune = page.getByRole("region", { name: "调一调" })
    // Taking over stops the step's demo: the direction stays where the learner puts it.
    await tune.getByRole("radio", { name: "单向" }).click()
    await tune.getByRole("textbox", { name: "拔模角数值" }).fill("45")
    await tune.getByRole("textbox", { name: "拔模角数值" }).press("Enter")
    await expect(tune.getByText("失败：侧壁每边往里收", { exact: false })).toBeVisible()
    await expect(page.getByText("拔模角太大：侧壁在顶面之前就合拢了", { exact: false })).toBeVisible()
    // Back to a draft that works.
    await tune.getByRole("textbox", { name: "拔模角数值" }).fill("3")
    await tune.getByRole("textbox", { name: "拔模角数值" }).press("Enter")
    await expect(tune.getByText("失败：", { exact: false })).toHaveCount(0)
  })

  test("思路卡：顺序、对 agent 的说法、验收，完成本课", async ({ page }) => {
    await page.goto(LESSON)
    await page.getByRole("group", { name: "播放" }).getByRole("button", { name: "思路卡" }).click()
    const card = page.getByRole("region", { name: "思路卡" })
    for (const h of ["建模顺序", "对 agent 这样说", "拿到结果验收"]) await expect(card.getByRole("heading", { name: h })).toBeVisible()
    await expect(card.getByText("建一个 60×40×20 的垫块", { exact: false })).toBeVisible()
    await expect(card.getByRole("button", { name: "复制" })).toBeVisible()
    await expect(card.getByRole("link", { name: /在工作台里做「带孔的垫块」/ })).toBeVisible()
    await card.getByRole("button", { name: "完成，下一节" }).click()
    await expect(page).not.toHaveURL(new RegExp(`${LESSON}$`))
  })

  test("减少动态效果：没有自动播放，上一步 / 下一步直接到结果", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto(LESSON)
    const bar = page.getByRole("group", { name: "播放" })
    await expect(page.getByText("第 1 步 / 共 8 步", { exact: true })).toBeVisible({ timeout: 30_000 })
    await expect(bar.getByRole("button", { name: "播放", exact: true })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "从头播放" })).toHaveCount(0)
    await bar.getByRole("button", { name: "下一步", exact: true }).click()
    await expect(page.getByText("第 2 步 / 共 8 步", { exact: true })).toBeVisible()
  })

  test("英文版：播放条、解读和思路卡都是英文", async ({ page }) => {
    await page.goto(`/en${LESSON}`)
    await expect(page.getByRole("button", { name: "Play from the start" })).toBeVisible({ timeout: 30_000 })
    // English has its own narration, so the bar offers to mute it.
    await expect(page.getByRole("group", { name: "Playback" }).getByRole("button", { name: "Mute" })).toBeVisible()
    const aside = page.getByRole("complementary", { name: "This step" })
    await expect(aside.getByText("Step 1 of 8", { exact: true })).toBeVisible()
    expect(await aside.innerText(), "the step has no Chinese left").not.toMatch(CJK)
    await page.getByRole("group", { name: "Playback" }).getByRole("button", { name: "Idea card" }).click()
    await expect(aside.getByRole("heading", { name: "Ask an agent like this" })).toBeVisible()
    expect(await aside.innerText(), "the idea card has no Chinese left").not.toMatch(CJK)
  })

  test("手机：视口在上、播放条在视口底，解读在下面", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(LESSON)
    const bar = page.getByRole("group", { name: "播放" })
    await expect(bar).toBeVisible({ timeout: 30_000 })
    const canvas = (await page.locator("canvas").first().boundingBox())!
    const barBox = (await bar.boundingBox())!
    const aside = (await page.getByRole("complementary", { name: "这一步" }).boundingBox())!
    expect(barBox.y + barBox.height).toBeLessThanOrEqual(canvas.y + canvas.height + 1)
    expect(aside.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1)
    expect(barBox.width).toBeGreaterThan(330)
    await expectRendered(page.locator("canvas").first(), "lesson on a phone")
  })
})

test.describe("播放式：配音来得慢", () => {
  test.setTimeout(120_000)
  const LOADING = "正在加载配音"

  /** The lesson open, at 2× (its first clip is 12 s). */
  const open = async (page: Page) => {
    await page.goto(LESSON)
    const bar = page.getByRole("group", { name: "播放" })
    await expect(bar.getByRole("button", { name: "关掉配音" })).toBeVisible({ timeout: 30_000 })
    await bar.getByRole("button", { name: /^播放速度/ }).click()
    await bar.getByRole("button", { name: /^播放速度/ }).click()
    return bar
  }

  test("第一步的配音晚 5 秒到：先等它，念完才进第二步", async ({ page }) => {
    await watchVoice(page)
    const letThrough = await holdClip(page, "01")
    await open(page)
    await page.getByRole("button", { name: "从头播放" }).click()
    await expect(page.getByText(LOADING)).toBeVisible()
    await expect(page.locator("[data-caption]")).toHaveText("建模从「画在哪儿」开始。")
    await page.waitForTimeout(5_000)
    letThrough()
    await expect(page.getByText(LOADING)).toBeHidden()
    await expect(page.getByText("第 2 步 / 共 8 步", { exact: true })).toBeVisible({ timeout: 20_000 })
    const first = (await voice(page)).filter((v) => v.file.startsWith("01-"))
    expect(first.map((v) => v.e), "step 1 is said to its end before step 2").toEqual(["playing", "ended"])
  })

  test("等的时候演示也不动，配音到了才一起开始", async ({ page }) => {
    const letThrough = await holdClip(page, "07")
    const bar = await open(page)
    await page.getByRole("button", { name: "从头播放" }).click()
    await bar.getByRole("button", { name: "第 7 步：拉伸的选项" }).click()
    await expect(page.getByText(LOADING)).toBeVisible()
    // Left to run, the demo has the option at 「两侧对称」 from 1.5 to 4 s into this step at 2×.
    await page.waitForTimeout(2_500)
    const mode = (name: string) => page.getByRole("region", { name: "调一调" }).getByRole("radio", { name })
    await expect(mode("单向")).toBeChecked()
    letThrough()
    await expect(page.getByText(LOADING)).toBeHidden()
    await expect(mode("两侧对称")).toBeChecked()
  })

  test("一直不来：等 8 秒就照常往下走，字幕照样一句一句换", async ({ page }) => {
    await watchVoice(page)
    await holdClip(page, "01")
    await open(page)
    await page.getByRole("button", { name: "从头播放" }).click()
    await expect(page.getByText(LOADING)).toBeVisible()
    await expect(page.getByText(LOADING)).toBeHidden({ timeout: 15_000 })
    await expect(page.getByText("第 1 步 / 共 8 步", { exact: true })).toBeVisible()
    await expect(page.locator("[data-caption]")).toHaveText(/草图就画在它上面/)
    await expect(page.getByText("第 2 步 / 共 8 步", { exact: true })).toBeVisible({ timeout: 15_000 })
    // The connection is fine for the next clip: it is heard.
    await expect.poll(async () => (await voice(page)).some((v) => v.e === "playing" && v.file.startsWith("02-"))).toBe(true)
  })

  test("等的时候可以暂停，可以跳到别的步", async ({ page }) => {
    await watchVoice(page)
    await holdClip(page, "01")
    const bar = await open(page)
    await page.getByRole("button", { name: "从头播放" }).click()
    await expect(page.getByText(LOADING)).toBeVisible()
    await bar.getByRole("button", { name: "暂停" }).click()
    await expect(page.getByText(LOADING)).toBeHidden()
    await bar.getByRole("button", { name: "播放", exact: true }).click()
    await expect(page.getByText(LOADING)).toBeVisible()
    await bar.getByRole("button", { name: /^第 5 步/ }).click()
    await expect(page.getByText(LOADING)).toBeHidden()
    await expect(bar.getByRole("button", { name: "暂停" })).toBeVisible()
    await expect.poll(async () => (await voice(page)).map((v) => v.file.slice(0, 2))).toEqual(["05"])
  })

  test("第一步的配音在按播放之前就下好；关掉配音时不下", async ({ page }) => {
    const asked: string[] = []
    page.on("request", (q) => q.url().endsWith(".mp3") && asked.push(q.url().split("/").pop()!.slice(0, 2)))
    const clip = page.waitForResponse(/\/voice\/lesson\/sketch-to-solid\/01-[0-9a-f]+\.zh\.mp3$/)
    const bar = await open(page)
    await (await clip).finished()
    expect(new Set(asked), "only the first step's").toEqual(new Set(["01"]))
    await bar.getByRole("button", { name: "关掉配音" }).click()
    asked.length = 0
    await page.reload()
    await expect(bar.getByRole("button", { name: "打开配音" })).toBeVisible({ timeout: 30_000 })
    await page.waitForLoadState("load")
    await page.waitForTimeout(6_000) // longer than the page waits to be idle
    expect(asked).toEqual([])
  })

  test("拆解也一样：第一步等配音", async ({ page }) => {
    await watchVoice(page)
    const letThrough = await holdClip(page, "01")
    await page.goto(MUG)
    const bar = page.getByRole("group", { name: "播放" })
    await expect(bar.getByRole("button", { name: "关掉配音" })).toBeVisible({ timeout: 30_000 })
    await bar.getByRole("button", { name: /^播放速度/ }).click()
    await bar.getByRole("button", { name: /^播放速度/ }).click()
    await page.getByRole("button", { name: "从头播放" }).click()
    await expect(page.getByText(LOADING)).toBeVisible()
    await page.waitForTimeout(5_000)
    letThrough()
    await expect(page.getByText("第 2 步，共 9 步")).toBeVisible({ timeout: 20_000 })
    const first = (await voice(page)).filter((v) => v.file.startsWith("01-"))
    expect(first.map((v) => v.e), "step 1 is said to its end before step 2").toEqual(["playing", "ended"])
  })
})

test.describe("播放式：拆解", () => {
  test.setTimeout(120_000)

  test("打开是成品，从头播放；每步的参数，调到失败的组合时说明为什么；最后是思路卡", async ({ page }) => {
    await page.goto(MUG)
    const bar = page.getByRole("group", { name: "播放" })
    await expect(page.getByText("第 9 步，共 9 步")).toBeVisible({ timeout: 30_000 })
    // Under the segments, the operations in the order they're built.
    for (const op of ["旋转", "抽壳", "扫掠"]) await expect(bar.getByText(op, { exact: true })).toBeVisible()
    await page.getByRole("button", { name: "从头播放" }).click()
    await expect(page.getByText("第 1 步，共 9 步")).toBeVisible()
    await bar.getByRole("button", { name: "暂停" }).click()

    // 圆角1: the base fillet down to 5; 抽壳1: the wall up to 5. The shell fails, and says why.
    await bar.getByRole("button", { name: /^第 3 步：圆角1/ }).click()
    await expect(page.getByText("第 3 步，共 9 步")).toBeVisible()
    await page.getByTestId("step-param-rb").getByRole("button", { name: /^5/ }).click()
    await expect(page.getByText("正在加载这组参数的模型")).toBeHidden({ timeout: 30_000 })
    await bar.getByRole("button", { name: /^第 4 步：抽壳1/ }).click()
    await expect(page.getByText("第 4 步，共 9 步")).toBeVisible()
    await page.getByTestId("step-param-t").getByRole("button", { name: /^5/ }).click()
    await expect(page.getByText("这组参数做到这一步就失败了")).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText("第 4 步，共 9 步")).toBeVisible()
    // A wall that works again: the step builds.
    await page.getByTestId("step-param-t").getByRole("button", { name: /^3\.5/ }).click()
    await expect(page.getByText("这组参数做到这一步就失败了")).toHaveCount(0, { timeout: 30_000 })

    await page.getByRole("group", { name: "播放" }).getByRole("button", { name: "思路卡" }).click()
    await expect(page.getByRole("heading", { name: "思路卡", exact: true })).toBeVisible()
    await expect(page.getByText("杯底圆角要明显大于壁厚", { exact: false })).toBeVisible()
  })
})
