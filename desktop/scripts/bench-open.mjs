// Run against a production build. Only opens new projects in the run's isolated folder.
// node scripts/bench-open.mjs <output folder> [path to desktop] [template IDs...]
// TURNERY_BENCH_SETTLED=1 measures just opens, including the working set
// 5–10 seconds after checks. Use a fresh output folder for each repetition.
// TURNERY_BENCH_COLD_ONLY=1 skips the second launch. TURNERY_BENCH_STEP
// points to a fixed STEP to avoid comparing two differently exported assets.
import { createRequire } from "node:module"
import { cp, mkdir, readFile, writeFile, stat } from "node:fs/promises"
import { loadavg } from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
const root = fileURLToPath(new URL("../..", import.meta.url))
const require = createRequire(path.join(root, "app/package.json"))
const { _electron } = require("playwright")
const dir = path.resolve(process.argv[2])
const desktop = path.resolve(process.argv[3] ?? path.join(root, "desktop"))
const ids = process.argv.slice(4)
const settled = process.env.TURNERY_BENCH_SETTLED === "1"
const home = path.join(dir, "home")
await mkdir(dir, { recursive: true })
const seed = path.join(dir, "start.turnery.json")
await writeFile(
  seed,
  JSON.stringify({
    params: {},
    features: [
      { id: "base", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 10, h: 10 }] },
      { id: "solid", op: "extrude", sketch: "base", distance: 5 },
    ],
  }),
  { flag: "wx" },
)
const rows = []
const files = new Map()
const executablePath = createRequire(path.join(root, "desktop/package.json"))("electron")
for (const pass of process.env.TURNERY_BENCH_COLD_ONLY ? ["cold"] : ["cold", "warm"]) {
  const app = await _electron.launch({
    executablePath,
    args: [desktop, "--lang=zh-CN", "--headless", "--user-data-dir=" + path.join(dir, pass), "--open", seed],
    env: { ...process.env, TURNERY_PROFILE: "1", TURNERY_HOME: home },
    timeout: 60000,
  })
  app.process().stderr.on("data", (b) => {
    for (const line of b.toString().split("\n")) if (/^(COMPONENT|REBUILD|CACHE|PROFILE) /.test(line)) console.log(line)
  })
  try {
    const page = await app.firstWindow()
    page.on("pageerror", (e) => console.error(e))
    await page.locator('[data-geometry-state="ready"][data-presented="true"]').waitFor({ timeout: 60000 })
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 880))
    await page.waitForTimeout(500)
    async function run(id, target, cmd = "open_part", input = { path: target }) {
      const loadStart = loadavg()
      console.log(pass, id, loadStart)
      const samples = []
      const started = performance.now()
      let collecting = false
      const sample = async () => {
        if (collecting) return
        collecting = true
        try {
          const metrics = await app.evaluate(({ app }) =>
            app.getAppMetrics().reduce(
              (s, m) => [
                s[0] + m.cpu.percentCPUUsage,
                s[1] + m.memory.workingSetSize / 1024,
                s[2] + (m.type === "GPU" ? m.memory.workingSetSize / 1024 : 0),
              ],
              [0, 0, 0],
            ),
          )
          samples.push([...metrics, performance.now() - started])
        } catch {
        } finally {
          collecting = false
        }
      }
      const interval = setInterval(sample, settled ? 100 : 250)
      let result
      try {
        result = await page.evaluate(
          async ({ target, cmd, input }) => {
            const w = window.turnery
            const view = () => document.querySelector('[data-testid="model-viewport"]')
            const t0 = performance.now(),
              ms = () => Math.round(performance.now() - t0)
            const stages = {},
              states = []
            let first,
              ready,
              checks,
              done = false,
              changed = cmd !== "set_params"
            const stop = w.subscribe((e) => {
              if (e.type === "snapshot" && e.snapshot.loading?.path === target) {
                const key = e.snapshot.loading.progress?.stage
                if (key) stages[key] ??= ms()
              }
              if (e.type === "doc" && e.doc?.path === target && e.doc.report && !e.doc.report.checksPending) checks = ms()
            })
            const poll = () => {
              const v = view()
              if (v?.dataset.document !== target) return
              if (v.dataset.presented !== "true") {
                changed = true
                return
              }
              if (!changed) return
              const state = v.dataset.geometryState
              if (state === "loading") return
              first ??= ms()
              if (state !== states.at(-1)?.[0]) states.push([state, ms()])
              if (state === "ready" && done) ready ??= ms()
            }
            const observer = new MutationObserver((records) => {
              if (records.some((r) => r.attributeName === "data-presented" && r.oldValue === "false")) changed = true
              poll()
            })
            observer.observe(document.body, {
              subtree: true,
              attributes: true,
              attributeOldValue: true,
              attributeFilter: ["data-presented", "data-geometry-state", "data-document"],
            })
            const r = await w.call(cmd, input)
            const returned = ms()
            if (!r.ok) throw Error(r.text.slice(0, 300))
            done = true
            do {
              await new Promise((resolve) => requestAnimationFrame(resolve))
              poll()
              if ((cmd === "set_params" && !changed && ms() - returned > 5000) || ms() > 600000)
                throw Error("No render " + JSON.stringify([target, view()?.dataset]))
            } while (ready === undefined)
            let doc
            do {
              doc = (await w.state()).doc
              if (!doc?.report?.checksPending) break
              await new Promise((resolve) => setTimeout(resolve, 50))
            } while (ms() < 900000)
            stop()
            observer.disconnect()
            const report = doc.report
            if (!report || report.checksError || report.checksPending || report.paramError || report.features.some((f) => f.state === "error"))
              throw Error("Build/check failed: " + JSON.stringify(report?.checksError))
            return {
              first,
              ready,
              returned,
              checks: checks ?? ms(),
              states,
              stages,
              build: Math.round(report.ms),
              kept: report.kept,
              volume: report.body?.volume,
              body: report.body,
              overlap: report.interferences?.filter((p) => p.volume > 1e-6).length,
              failed: report.checks?.filter((c) => !c.pass).length,
            }
          },
          { target, cmd, input },
        )
        if (settled) {
          const end = performance.now() - started
          await page.waitForTimeout(10000)
          const rss = samples.filter((s) => s[3] >= end + 5000 && s[3] <= end + 10000).map((s) => s[1]).sort((a, b) => a - b)
          if (rss.length < 10) throw Error("Not enough samples to measure idle memory")
          const peakUntil = ms => Math.round(Math.max(0, ...samples.filter((s) => s[3] <= ms).map((s) => s[1]))) || null
          result.loadStart = loadStart[0]
          result.idleSamples = rss.length
          result.idleRSS = Math.round(rss[Math.floor(rss.length / 2)])
          result.peakOpenRSS = peakUntil(end)
          result.peakReadyRSS = peakUntil(result.ready)
        }
      } finally {
        clearInterval(interval)
      }
      const peaks = [0, 1, 2].map((i) => Math.round(Math.max(0, ...samples.map((s) => s[i]))))
      const row = { pass, id, ...result, peakCPU: peaks[0], peakRSS: peaks[1], gpuProcessRSS: peaks[2], load: loadavg()[0] }
      console.log(JSON.stringify(row))
      rows.push(row)
      await writeFile(path.join(dir, "results.json"), JSON.stringify(rows, null, 2))
      await page.waitForTimeout(400)
    }
    if (pass === "cold") {
      for (const id of ids.length ? ids : ["cable-chain", "tf18-turbofan", "falcon9-display", "shell", "step"]) {
        const into = path.join(dir, id)
        if (id === "shell") {
          const source = path.join(root, "templates/roadster-2")
          const target = path.join(into, "parts/shell.turnery.json")
          await mkdir(path.dirname(target), { recursive: true })
          const tree = JSON.parse(await readFile(path.join(source, "parts/shell.turnery.json"), "utf8"))
          tree.params.bevel = tree.features.at(-1).d
          tree.features.at(-1).d = "bevel"
          await writeFile(target, JSON.stringify(tree))
          await cp(path.join(source, tree.uses.replace("../", "")), path.join(into, "kit.params.json"))
          files.set(id, target)
          await run(id, target)
          if (!settled) for (const bevel of [0.32, 0.31, 0.33]) await run("bevel-" + bevel, target, "set_params", { set: { bevel } })
        } else if (id === "step") {
          await mkdir(into)
          const file = path.join(into, "assembly.turnery-asm.json")
          const step = path.join(into, "vendor.step")
          const source = files.get("tf18-turbofan")
          if (!source) throw Error("Run tf18-turbofan before STEP")
          await run("switch-to-export", source)
          if (process.env.TURNERY_BENCH_STEP) await cp(process.env.TURNERY_BENCH_STEP, step)
          else {
            const result = await page.evaluate((p) => window.turnery.call("export", { path: p }), step)
            if (!result.ok) throw Error(result.text)
          }
          console.log("STEP bytes", (await stat(step)).size)
          await writeFile(file, JSON.stringify({ params: {}, features: [{ id: "vendor", op: "component", file: "vendor.step" }] }))
          files.set(id, file)
          await run(id, file)
        } else {
          const { entry } = JSON.parse(await readFile(path.join(root, "templates", id, "template.json"), "utf8"))
          const file = path.join(into, entry)
          files.set(id, file)
          await run(id, file, "template", { id, into })
          if (!settled && id === "tf18-turbofan") {
            await page.screenshot({ path: path.join(dir, "tf18.png") })
            await run("rotate", file, "set_params", { set: { lp: 37 } })
            await run("axisH", file, "set_params", { set: { axisH: 67 } })
            const part = path.join(into, "parts/stand.turnery.json")
            await run("in-context", part, "open_part", { path: part, context: file })
          }
        }
      }
    } else {
      for (const [id, file] of files) await run(id, file)
      const recent = [...files.entries()].slice(-2)
      if (!settled && recent.length === 2) for (let i = 0; i < 3; i++) for (const [id, file] of recent) await run("switch-" + id, file)
    }
  } finally {
    await app.close()
  }
}
