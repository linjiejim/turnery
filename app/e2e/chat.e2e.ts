import type { Page, Route } from "@playwright/test"
import { createHash } from "node:crypto"
import { expect, test } from "./fixtures"

/**
 * The workbench's conversation: a model of the person's own, called from the page. No model answers here:
 * the provider's address is played by the test, one tool call per request, then a closing line.
 */
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST" }

type Step = { tool: [string, object] } | { text: string }
const BLOCK: Step[] = [
  { tool: ["set_params", { set: { L: 60, H: 20 } }] },
  { tool: ["sketch", { id: "sk", name: "底面", on: { plane: "XY" }, shapes: [{ type: "rect", w: "L", h: 40 }] }] },
  { tool: ["extrude", { id: "body", name: "方块", sketch: "sk", distance: "H" }] },
  { tool: ["look", { views: ["iso"] }] },
  { text: "方块做好了。" },
]

type Asked = { auth: string | null; messages: { role: string; content: unknown }[]; tools: string[]; model: string }

/** Answers chat requests to `url` with `steps`, by how many tools ran since the person last spoke. `hold`: requests to leave hanging. */
async function playModel(page: Page, url: string, steps: Step[], hold: (done: number) => boolean = () => false) {
  const asked: Asked[] = []
  await page.route(url, async (route: Route) => {
    const req = route.request()
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors })
    const body = req.postDataJSON() as { model: string; messages: Asked["messages"]; tools?: { function: { name: string } }[] }
    asked.push({ auth: await req.headerValue("authorization"), messages: body.messages, tools: (body.tools ?? []).map((x) => x.function.name), model: body.model })
    // The pictures of a look follow its result as a user message: not the person speaking.
    const spoke = body.messages.findLastIndex((m) => m.role === "user" && !JSON.stringify(m.content).includes("image_url"))
    const done = body.messages.slice(spoke + 1).filter((m) => m.role === "tool").length
    if (hold(done)) return
    const step = steps[Math.min(done, steps.length - 1)]
    const chunk = (delta: object, finish: string | null = null) => `data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", created: 1, model: body.model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`
    const said = "tool" in step ? { tool_calls: [{ index: 0, id: `call-${asked.length}`, type: "function", function: { name: step.tool[0], arguments: JSON.stringify(step.tool[1]) } }] } : { content: step.text }
    await route.fulfill({ status: 200, headers: { ...cors, "content-type": "text/event-stream" }, body: `${chunk({ role: "assistant", ...said })}${chunk({}, "tool" in step ? "tool_calls" : "stop")}data: [DONE]\n\n` })
  })
  return asked
}

const panel = (page: Page) => page.getByRole("complementary", { name: "对话和参数" })
const input = (page: Page) => panel(page).getByRole("textbox", { name: "对助手说" })

async function openChat(page: Page) {
  await page.goto("/studio")
  await panel(page).getByRole("tab", { name: "对话" }).click()
}

async function useOwnKey(page: Page, key: string) {
  await panel(page).getByRole("button", { name: "填自己的 key" }).click()
  const dialog = page.getByRole("dialog", { name: "谁来回答" })
  await dialog.getByRole("combobox", { name: "服务商" }).click()
  await page.getByRole("option", { name: /自定义/ }).click()
  await dialog.getByRole("textbox", { name: "模型名" }).fill("test-model")
  await dialog.getByRole("textbox", { name: "地址" }).fill("https://model.test/v1")
  await dialog.getByPlaceholder("粘贴 key").fill(key)
  await dialog.getByRole("switch", { name: "这个模型能看图" }).click()
  await dialog.getByRole("button", { name: "保存并使用" }).click()
  await expect(dialog).toBeHidden()
}

/** Everything this site keeps in the browser, as text; what can't be read (the browser's own key) by its kind. */
const keptText = (page: Page) =>
  page.evaluate(async () => {
    const out: string[] = [JSON.stringify(localStorage), JSON.stringify(sessionStorage)]
    const asked = <T,>(r: IDBRequest<T>) => new Promise<T>((res, rej) => ((r.onsuccess = () => res(r.result)), (r.onerror = () => rej(r.error))))
    const dump = (v: unknown): unknown => {
      if (v instanceof ArrayBuffer) return new TextDecoder().decode(v)
      if (ArrayBuffer.isView(v)) return new TextDecoder().decode(v)
      if (v instanceof CryptoKey) return `CryptoKey extractable=${v.extractable}`
      if (Array.isArray(v)) return v.map(dump)
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dump(x)]))
      return v
    }
    for (const { name } of await indexedDB.databases()) {
      const db = await asked(indexedDB.open(name!))
      for (const store of db.objectStoreNames) out.push(JSON.stringify(dump(await asked(db.transaction(store).objectStore(store).getAll()))))
      db.close()
    }
    return out.join("\n")
  })

test.describe("工作台的对话", () => {
  test.setTimeout(120_000)

  test("/studio 填自己的 key，说一句就建出零件；key 只存密文；刷新后接着聊", async ({ page }) => {
    const key = "sk-e2e-not-a-real-key"
    const asked = await playModel(page, "https://model.test/v1/chat/completions", BLOCK)
    await openChat(page)
    await useOwnKey(page, key)
    await input(page).fill("做一个 60×40×20 的方块")
    await input(page).press("Enter")
    const log = panel(page).getByRole("log")
    await expect(log.getByText("方块做好了。")).toBeVisible({ timeout: 90_000 })
    await expect(page.getByRole("navigation", { name: "特征树" }).getByText("2 个特征")).toBeVisible()

    // Straight to the provider, with the person's key; the commands a page has nothing behind aren't offered.
    expect(asked.map((a) => a.auth)).toEqual(BLOCK.map(() => `Bearer ${key}`))
    expect(asked[0].tools).toEqual(expect.arrayContaining(["sketch", "extrude", "look", "check"]))
    expect(asked[0].tools).not.toEqual(expect.arrayContaining(["request_pick"]))
    // It sees what it built: the picture goes along after `look`, as a picture.
    expect(asked.at(-1)!.messages.at(-1)).toEqual({ role: "user", content: [{ type: "text", text: expect.any(String) }, { type: "image_url", image_url: { url: expect.stringMatching(/^data:image\/png;base64,/) } }] })

    const kept = await keptText(page)
    expect(kept).toContain("方块做好了。")
    expect(kept).toContain("CryptoKey extractable=false")
    expect(kept).not.toContain(key)

    await page.reload()
    await expect(log.getByText("方块做好了。")).toBeVisible({ timeout: 90_000 })
    await input(page).fill("再看一眼")
    await input(page).press("Enter")
    await expect.poll(() => asked.at(-1)!.messages.some((m) => JSON.stringify(m.content).includes("再看一眼"))).toBe(true)
    expect(asked.at(-1)!.auth).toBe(`Bearer ${key}`)
  })

  test("/studio 做到一半：切到参数不打断；页面没了，做完的几步还在对话里；停止", async ({ page }) => {
    // The third request never answers: the turn stays under way.
    await playModel(page, "https://model.test/v1/chat/completions", BLOCK, (done) => done === 2)
    await openChat(page)
    await useOwnKey(page, "sk-e2e-not-a-real-key")
    await input(page).fill("做一个方块")
    await input(page).press("Enter")
    // The step once it is done.
    const sketched = panel(page).getByRole("log").getByRole("button", { name: /^做草图（完成）/ })
    await expect(sketched).toBeVisible({ timeout: 90_000 })
    await panel(page).getByRole("tab", { name: "参数" }).click()
    await expect(panel(page).getByRole("textbox", { name: "L" })).toHaveValue("60")
    await panel(page).getByRole("tab", { name: "对话" }).click()
    await expect(panel(page).getByRole("button", { name: "停止" })).toBeVisible()

    await page.reload()
    await expect(sketched).toBeVisible({ timeout: 90_000 })
    await expect(panel(page).getByRole("button", { name: "停止" })).toBeHidden()

    await input(page).fill("接着做")
    await input(page).press("Enter")
    await expect(panel(page).getByRole("button", { name: "停止" })).toBeVisible()
    await panel(page).getByRole("button", { name: "停止" }).click()
    await expect(panel(page).getByRole("button", { name: "停止" })).toBeHidden()
  })

  test("/studio 对话没加载出来：只在右栏里说，工作台照常", async ({ page }) => {
    await page.goto("/studio")
    await expect(panel(page).getByRole("tab", { name: "对话" })).toBeVisible({ timeout: 90_000 })
    // The site was updated since, and the file this page would load is gone (thrown rather than a 404, which the console reports).
    await page.route(/\/assets\/chat-bundle-.*\.js/, (route) => route.fulfill({ contentType: "text/javascript", body: "throw new Error('gone')" }))
    await panel(page).getByRole("tab", { name: "对话" }).click()
    await expect(panel(page).getByText("对话没加载出来。")).toBeVisible()
    await panel(page).getByRole("tab", { name: "参数" }).click()
    await expect(page.getByRole("button", { name: "新建草图" })).toBeVisible()
  })

  test("/studio 用 OpenRouter 登录：去它的页面，带着一次性的码回来，换成自己的 key", async ({ page }) => {
    const asked = await playModel(page, "https://openrouter.ai/api/v1/chat/completions", [{ text: "你好。" }])
    let sent: URLSearchParams | null = null
    // The person agrees on OpenRouter's page, which sends them back.
    await page.route("https://openrouter.ai/auth?*", async (route) => {
      sent = new URL(route.request().url()).searchParams
      const back = new URL(sent.get("callback_url")!)
      back.searchParams.set("code", "one-time")
      back.searchParams.set("state", sent.get("state")!)
      await route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(back.href)})</script>` })
    })
    await page.route("https://openrouter.ai/api/v1/auth/keys", async (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors })
      const { code, code_verifier } = route.request().postDataJSON() as { code: string; code_verifier: string }
      const right = code === "one-time" && createHash("sha256").update(code_verifier).digest("base64url") === sent?.get("code_challenge")
      await route.fulfill({ status: right ? 200 : 403, headers: { ...cors, "content-type": "application/json" }, body: JSON.stringify(right ? { key: "sk-or-e2e-not-real" } : { error: { message: "bad code" } }) })
    })
    await openChat(page)
    await panel(page).getByRole("button", { name: "用 OpenRouter 登录" }).click()
    await expect(page.getByText("已登录 OpenRouter")).toBeVisible({ timeout: 90_000 })
    // The code is off the address, and the key can't spend without end.
    expect(new URL(page.url()).search).toBe("")
    expect(sent!.get("limit")).toBe("5")
    await input(page).fill("你好")
    await input(page).press("Enter")
    await expect(panel(page).getByRole("log").getByText("你好。")).toBeVisible()
    expect(asked[0].auth).toBe("Bearer sk-or-e2e-not-real")
    expect(await keptText(page)).not.toContain("sk-or-e2e-not-real")
  })
})
