// Run after npm run build. Use the bundled example and an isolated profile, with no visible window.
import { mkdtemp } from "node:fs/promises"
import { createRequire } from "node:module"
import { tmpdir } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import electron from "electron"

const require = createRequire(new URL("../../app/package.json", import.meta.url))
const { _electron } = require("playwright")
const expect = require("@playwright/test").expect.configure({ timeout: 15_000 })
const home = await mkdtemp(path.join(tmpdir(), "turnery-window-"))
const app = await _electron.launch({
  executablePath: electron,
  args: [fileURLToPath(new URL("../", import.meta.url)), "--headless", "--lang=en-US", `--user-data-dir=${path.join(home, "profile")}`],
  env: { ...process.env, TURNERY_HOME: home },
})

try {
  const page = await app.firstWindow()
  page.setDefaultTimeout(30_000)
  const errors = []
  page.on("pageerror", (error) => errors.push(error.message))
  const html = page.locator("html")
  const settings = page.locator("footer").getByRole("button", { name: /^(Settings|设置)$/ })
  const language = page.getByRole("radiogroup", { name: /Language/ })
  await settings.click()
  await expect(language.getByRole("radio", { name: "System" })).toBeChecked()
  await page.getByRole("radio", { name: "Dark" }).click()
  await page.getByRole("button", { name: "Teal" }).click()
  await language.getByRole("radio", { name: "中文" }).click()
  await expect(html).toHaveAttribute("lang", "zh-CN")
  await expect(html).toHaveClass(/dark/)
  await expect(html).toHaveAttribute("data-accent", "teal")
  await settings.click()
  await language.getByRole("radio", { name: "跟随系统" }).click()
  await expect(html).toHaveAttribute("lang", "en")

  await page.getByRole("button", { name: /See an example first/ }).click()
  await expect(page.getByTestId("model-viewport")).toHaveAttribute("data-geometry-state", "ready", { timeout: 30_000 })
  await page.getByRole("separator", { name: "Resize right panel" }).press("Home")
  const tabs = page.getByRole("tablist", { name: "Right panel" })
  await expect(tabs.getByRole("tab")).toHaveCount(5)
  await page.getByRole("navigation", { name: "Feature tree" }).getByRole("listitem").first().getByRole("button").first().click()
  await expect(tabs.getByRole("tab")).toHaveCount(6)
  const details = tabs.getByRole("tab", { name: "Details" })
  await expect(details).toHaveAttribute("aria-selected", "true")
  await details.press("ArrowRight")
  await expect(tabs.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true")
  await tabs.getByRole("tab", { name: "Parameters" }).hover()
  await expect(page.getByRole("tooltip", { name: "Parameters" })).toBeVisible()

  // At the minimum window width the left panel can squeeze the right below its normal minimum.
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(980, 700))
  await page.getByRole("separator", { name: "Resize left panel" }).press("End")
  await expect(settings).toBeInViewport({ ratio: 1 })
  for (const tab of await tabs.getByRole("tab").all()) await expect(tab).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole("button", { name: /Hide right panel/ })).toBeInViewport({ ratio: 1 })

  await page.getByRole("button", { name: /Back to start/ }).click()
  await page.getByRole("button", { name: /See all/ }).click()
  await page.getByRole("button", { name: /^Snap-lid box/ }).first().click()
  await expect(page.getByTestId("model-viewport")).toHaveAttribute("data-geometry-state", "ready", { timeout: 30_000 })
  await page.getByRole("button", { name: "Part", exact: true }).first().click()
  await page.getByRole("menuitem", { name: /From the library/ }).click()
  const library = page.getByRole("dialog", { name: "Add from the component library" })
  const screw = library.getByRole("button", { name: /^Screws/ })
  await expect(screw).toBeVisible()
  const height = await library.evaluate((el) => el.offsetHeight)
  const row = await screw.evaluate((el) => el.offsetTop)
  await screw.click()
  await expect(library.getByRole("button", { name: /Add Screw/i })).toBeVisible()
  expect(await library.evaluate((el) => el.offsetHeight)).toBe(height)
  expect(await screw.evaluate((el) => el.offsetTop)).toBe(row)
  await library.getByRole("textbox", { name: "Search components" }).fill("no-such-component")
  await expect(library.getByText(/Nothing matches/)).toBeVisible()
  expect(await library.evaluate((el) => el.offsetHeight)).toBe(height)
  expect(errors).toEqual([])
  console.log("Window settings, language, tabs, narrow layout and component library passed.")
} finally {
  await app.close()
}
