// Draws templates/<id>/preview.png for the templates: the entry (part or assembly) opened in Turnery,
// pictured from the same isometric direction, light theme, 1200 × 900, the model filling the frame.
//
//   cd desktop && node scripts/build.mjs          # first, so dist/ has the current app
//   node scripts/template-previews.mjs            # every templates/*/template.json
//   node scripts/template-previews.mjs knob       # only these template ids
//
// How: for each template, a copy of its folder (so the app's caches never land in templates/) is opened
// in Electron through Playwright, always with --headless (no window, no Dock icon) and its own
// TURNERY_HOME in a temporary folder, so it neither touches ~/.turnery nor talks to a Turnery you
// have open. Once the viewport has presented the model, the engine's own `export` (format png, the
// same picture as the window's 「导出视图」: the parts in their colours on white, no grid or UI, cropped
// to the model) is asked for over the app's local HTTP port. The home is new, so no saved theme: the
// light colour scheme Playwright emulates is what the window uses. Pillow (python3) then fits it into
// 1200 × 900 and stores it with a palette of at most 256 colours, which keeps each file small.
//
// Needs desktop/node_modules (Electron), app/node_modules (Playwright) and python3 with Pillow.
import { execFileSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const repo = path.resolve(desktop, "..")
const templates = path.join(repo, "templates")
const WIDTH = 1200
const HEIGHT = 900
/** Space left round the model, in pixels of the final picture. */
const MARGIN = 36

const { _electron: electron } = await import(pathToFileURL(path.join(repo, "app/node_modules/@playwright/test/index.mjs")).href)
const electronBin = path.join(desktop, "node_modules/electron/dist", readFileSync(path.join(desktop, "node_modules/electron/path.txt"), "utf8").trim())
if (!existsSync(path.join(desktop, "dist/main.mjs"))) throw new Error("desktop/dist is missing: run `node scripts/build.mjs` in desktop/ first")

const wanted = process.argv.slice(2)
const ids = readdirSync(templates)
  .filter((id) => existsSync(path.join(templates, id, "template.json")))
  .filter((id) => !wanted.length || wanted.includes(id))
for (const id of wanted) if (!ids.includes(id)) throw new Error(`no templates/${id}/template.json`)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** The app's engine over its local port (see desktop/src/engine/rpc.ts), once it has written engine.json. */
async function engineIn(home) {
  const file = path.join(home, "engine.json")
  for (let i = 0; i < 600 && !existsSync(file); i++) await sleep(100)
  const { port, token } = JSON.parse(readFileSync(file, "utf8"))
  return async (command, input, ctx) => {
    const res = await fetch(`http://127.0.0.1:${port}/call`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ command, input, ctx: { session: "template-previews", ...ctx } }),
    })
    const out = await res.json()
    if (!out.ok) throw new Error(`${command}: ${out.text ?? JSON.stringify(out)}`)
    return out
  }
}

async function preview(id) {
  const meta = JSON.parse(readFileSync(path.join(templates, id, "template.json"), "utf8"))
  const tmp = mkdtempSync(path.join(os.tmpdir(), `turnery-previews-${id}-`))
  const home = path.join(tmp, "home")
  const project = path.join(tmp, id)
  cpSync(path.join(templates, id), project, { recursive: true, filter: (p) => !/(^|\/)(preview\.png|\.turnery|exports)$/.test(p) })
  // No update checks and no first-run example in this throwaway home.
  mkdirSync(home)
  writeFileSync(path.join(home, "settings.json"), `${JSON.stringify({ autoUpdate: false, exampleShown: true })}\n`)
  const entry = path.join(project, meta.entry)
  const env = { ...process.env, TURNERY_HOME: home }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    executablePath: electronBin,
    cwd: desktop,
    args: [".", "--headless", "--lang=zh-CN", "--open", entry],
    env,
    colorScheme: "light",
    timeout: 60_000,
  })
  try {
    const page = await app.firstWindow()
    await page.waitForSelector('[data-testid="model-viewport"][data-geometry-state="ready"][data-presented="true"]', { state: "attached", timeout: 300_000 })
    const call = await engineIn(home)
    const raw = path.join(tmp, "raw.png")
    await call("export", { path: raw, format: "png", view: "iso", background: "white" }, { cwd: project, part: entry })
    const out = path.join(templates, id, "preview.png")
    fit(raw, out)
    console.log(`${id}: ${path.relative(repo, out)} (${(statSync(out).size / 1024).toFixed(0)} KB)`)
  } finally {
    await app.close().catch(() => {})
    rmSync(tmp, { recursive: true, force: true })
  }
}

/** Fit the cropped picture into WIDTH × HEIGHT on white, then store it with a palette (Pillow). */
function fit(src, dst) {
  const py = `
import sys
from PIL import Image
src, dst, W, H, M = sys.argv[1], sys.argv[2], *map(int, sys.argv[3:6])
im = Image.open(src).convert("RGB")
s = min((W - 2 * M) / im.width, (H - 2 * M) / im.height)
im = im.resize((max(1, round(im.width * s)), max(1, round(im.height * s))), Image.LANCZOS)
out = Image.new("RGB", (W, H), "white")
out.paste(im, ((W - im.width) // 2, (H - im.height) // 2))
out.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE).save(dst, optimize=True)
`
  execFileSync("python3", ["-I", "-c", py, src, dst, String(WIDTH), String(HEIGHT), String(MARGIN)], { stdio: "inherit" })
}

for (const id of ids) await preview(id)
