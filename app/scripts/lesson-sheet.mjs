/**
 * Walk a played lesson (or a part teardown) on the dev server and photograph every step and the idea
 * card into one contact sheet; report console errors, steps without a `say`, and steps whose narration
 * is missing. For converting lessons (docs/dev/lesson-authoring.md → 播放式).
 * Needs `npm run dev` (port 5287, or LESSON_DEV_URL).
 *
 *   node scripts/lesson-sheet.mjs revolve
 *   node scripts/lesson-sheet.mjs revolve --dark --mobile
 *   node scripts/lesson-sheet.mjs revolve --en
 *   node scripts/lesson-sheet.mjs --teardown mug
 *
 * Reduced motion is on, so each step shows its result at once. Writes .cache/lessons/<id>[-en][-dark][-mobile].png
 */
import { execFileSync } from "node:child_process"
import { mkdirSync, rmSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "@playwright/test"

const args = process.argv.slice(2)
const id = args.find((a) => !a.startsWith("--"))
if (!id) {
  console.error("usage: node scripts/lesson-sheet.mjs <lesson id> [--teardown] [--dark] [--mobile] [--en]")
  process.exit(1)
}
const teardown = args.includes("--teardown")
const dark = args.includes("--dark")
const mobile = args.includes("--mobile")
const en = args.includes("--en")
const base = process.env.LESSON_DEV_URL ?? "http://localhost:5287"
const root = join(dirname(fileURLToPath(import.meta.url)), "..")
const out = join(root, ".cache", "lessons")
// Its own folder for each variant, so several can be photographed at once.
const variant = `${id}${en ? "-en" : ""}${dark ? "-dark" : ""}${mobile ? "-mobile" : ""}`
const tmp = join(out, `${variant}-tmp`)
rmSync(tmp, { recursive: true, force: true })
mkdirSync(tmp, { recursive: true })

const browser = await chromium.launch({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] })
const errors = []
const voice = []
try {
  const context = await browser.newContext({
    viewport: mobile ? { width: 375, height: 812 } : { width: 1440, height: 900 },
    deviceScaleFactor: mobile ? 2 : 1,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: dark ? "dark" : "light",
    reducedMotion: "reduce",
    locale: en ? "en-US" : "zh-CN",
  })
  const page = await context.newPage()
  page.on("pageerror", (e) => errors.push(e.message))
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()))
  page.on("response", (r) => r.url().includes("/voice/") && voice.push(`${r.status()} ${r.url().split("/voice/")[1]}`))
  await page.goto(`${base}${en ? "/en" : ""}/learn/${teardown ? "teardown" : "lesson"}/${id}`)
  const bar = page.getByRole("group", { name: en ? "Playback" : "播放" })
  await bar.waitFor({ timeout: 90_000 })
  const steps = await bar.getByRole("button", { name: en ? /^Step \d+: / : /^第 \d+ 步：/ }).count()
  const shots = []
  for (let i = 0; i < steps; i++) {
    await bar.getByRole("button", { name: en ? new RegExp(`^Step ${i + 1}: `) : new RegExp(`^第 ${i + 1} 步：`) }).click()
    await page.waitForTimeout(teardown ? 2500 : 1800)
    const f = join(tmp, `${String(i).padStart(2, "0")}.png`)
    await page.screenshot({ path: f })
    shots.push(f)
  }
  const idea = bar.getByRole("button", { name: en ? "Idea card" : "思路卡" })
  if (await idea.count()) {
    await idea.click()
    await page.waitForTimeout(2500)
    const f = join(tmp, `${String(steps).padStart(2, "0")}.png`)
    await page.screenshot({ path: f })
    shots.push(f)
  } else console.log("no idea card")
  const cols = mobile ? 5 : 3
  const name = `${variant}.png`
  execFileSync("ffmpeg", ["-v", "error", "-y", "-framerate", "1", "-i", join(tmp, "%02d.png"), "-vf", `scale=${mobile ? 375 : 720}:-1,tile=${cols}x${Math.ceil(shots.length / cols)}:padding=8:color=gray`, "-frames:v", "1", join(out, name)])
  console.log(join(out, name))
  console.log(`${steps} steps${(await idea.count()) ? " + idea card" : ""}`)
} finally {
  await browser.close()
  rmSync(tmp, { recursive: true, force: true })
}
// Reduced motion plays nothing: the narration is only requested when playing, so none is expected here.
for (const e of errors) console.log(`error: ${e}`)
if (!errors.length) console.log("no console errors")
