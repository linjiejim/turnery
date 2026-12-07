// Run the evaluation cases (src/studio/evals.ts) against a real model, headless, when you want to
// know how a change to the tools or the agent guide plays out:
//   node --env-file=~/.config/turnery/openrouter.env node_modules/.bin/tsx scripts/studio-eval.ts [ids…] [--thinking=disabled] [--model=…]
// Each case runs the built-in assistant on the engine (src/desktop/core/eval-run.ts): the same
// commands, descriptions and guide that outside agents get over MCP. No window, so no `look`.
// Model routes (scripts/eval-models.ts): OpenRouter when OPENROUTER_API_KEY is set, else DeepSeek (DEEPSEEK_API_KEY).
import fs from "node:fs"
import { runEvalCase } from "../src/desktop/core/eval-run"
import { EVALS } from "../src/studio/evals"
import { initNodeKernel } from "../src/studio/kernel/node"
import { deepseekRoute, openrouterRoute, OPENROUTER_MODEL } from "./eval-models"

const args = process.argv.slice(2)
const flag = (k: string) => args.find((a) => a.startsWith(`--${k}=`))?.split("=")[1]
const ids = args.filter((a) => !a.startsWith("--"))
const THINKING = (flag("thinking") ?? "enabled") as "enabled" | "disabled"
const env = process.env
const route = env.OPENROUTER_API_KEY
  ? openrouterRoute(env.OPENROUTER_API_KEY, flag("model") ?? OPENROUTER_MODEL, THINKING, env.OPENROUTER_ROUTING ? JSON.parse(env.OPENROUTER_ROUTING) : undefined)
  : env.DEEPSEEK_API_KEY
    ? deepseekRoute(env.DEEPSEEK_API_KEY, flag("model") ?? env.STUDIO_MODEL ?? "deepseek-flash", THINKING)
    : null
if (!route) throw new Error("Set OPENROUTER_API_KEY or DEEPSEEK_API_KEY (node --env-file=…)")
const MODEL = `${route.label} via ${route.via}`

await initNodeKernel()
const cases = EVALS.filter((c) => !ids.length || ids.includes(c.id))
const results = []

for (const c of cases) {
  const r = await runEvalCase(c, { model: route.model, providerOptions: route.providerOptions })
  const usd = r.steps.reduce((s, st) => s + route.cost(st, st.providerMetadata), 0)
  const hosts = [...new Set(r.steps.map((st) => (st.providerMetadata?.openrouter as { provider?: string } | undefined)?.provider).filter(Boolean))]
  const input = r.steps.reduce((s, st) => s + (st.inputTokens ?? 0), 0)
  const cached = r.steps.reduce((s, st) => s + (st.cacheReadTokens ?? 0), 0)
  const hit = input ? Math.round((100 * cached) / input) : 0
  results.push({ ...r, usd, hosts, steps: r.steps.map((st) => ({ inputTokens: st.inputTokens, cacheReadTokens: st.cacheReadTokens, outputTokens: st.outputTokens })) })
  // The assistant's own requirement checks: how many it stored, whether they held, whether it caught one on the way.
  const caught = r.log.some((l) => l.name === "check" && /^✗ /m.test(l.text))
  const ownText = r.own.total ? ` · check ${r.own.pass}/${r.own.total}${caught ? " (caught)" : ""}` : r.log.some((l) => l.name === "check") ? " · check 0" : " · no check"
  console.log(`${r.pass ? "PASS" : "FAIL"} ${c.id.padEnd(14)} ${r.calls} calls (${r.failedCalls} failed) ${r.sec.toFixed(1)}s $${usd.toFixed(4)} cache ${hit}%${hosts.length ? ` · ${hosts.join(",")}` : ""}${ownText}`)
  for (const x of r.checks.filter((k) => !k.pass)) console.log(`     ✗ ${x.name}: ${x.detail}`)
  if (r.error) console.log(`     error: ${r.error}`)
}

const passed = results.filter((r) => r.pass).length
const total = results.reduce((s, r) => s + r.usd, 0)
console.log(`\n${passed}/${results.length} passed · model ${MODEL} · thinking ${THINKING} · total $${total.toFixed(4)} · median ${median(results.map((r) => r.sec)).toFixed(1)}s/case`)
fs.mkdirSync(".tmp/evals", { recursive: true })
const file = `.tmp/evals/${new Date().toISOString().replace(/[:.]/g, "-")}-${route.label}-${route.via}-${THINKING}.json`
fs.writeFileSync(file, JSON.stringify(results, null, 2))
console.log(`report: ${file}`)

function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y)
  return s.length ? s[Math.floor(s.length / 2)] : 0
}
