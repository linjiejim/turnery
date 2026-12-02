// One job's share of the end-to-end run (.github/workflows/ci.yml, e2e-full.yml). Run from app/:
//
//   node e2e/shard.mjs 2/6 [--grep <pattern>] [-- <options for the run, e.g. --list>]
//
// Playwright's own --shard cuts the list into consecutive runs of tests, and the long lessons sit together
// near the end of it: one half took 20 minutes while the other took 11. This lists the tests (with the
// filter given), deals them out in turn, so every file spreads evenly over the jobs, and runs the i-th
// share with --test-list.
import { execFileSync, spawnSync } from "node:child_process"
import { mkdtempSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"

const args = process.argv.slice(2)
const cut = args.includes("--") ? args.indexOf("--") : args.length
const [spec, ...filter] = args.slice(0, cut)
const extra = args.slice(cut + 1)
const m = /^(\d+)\/(\d+)$/.exec(spec ?? "")
if (!m || +m[1] < 1 || +m[1] > +m[2]) {
  console.error("usage: node e2e/shard.mjs <i>/<n> [playwright filters]")
  process.exit(2)
}
const [i, n] = [+m[1], +m[2]]
const playwright = path.join(import.meta.dirname, "../node_modules/.bin/playwright")

const report = JSON.parse(execFileSync(playwright, ["test", "--list", "--reporter=json", ...filter], { encoding: "utf8", maxBuffer: 64 << 20 }))
const tests = []
const walk = (suite, titles) => {
  for (const s of suite.specs ?? []) for (const t of s.tests) tests.push([`[${t.projectName}]`, s.file, ...titles, s.title])
  for (const child of suite.suites ?? []) walk(child, [...titles, child.title])
}
// The top-level suites are the files; below them, the describe blocks.
for (const file of report.suites ?? []) walk(file, [])

// A test list splits each line on "›", so a title with one in it would match nothing and quietly not run.
const bad = tests.filter((t) => t.slice(2).some((title) => title.includes("›")))
if (bad.length) {
  console.error(`Test titles can't contain "›" (the test list splits on it):\n${bad.map((t) => `  ${t.join(" › ")}`).join("\n")}`)
  process.exit(2)
}

const mine = tests.filter((_, k) => k % n === i - 1)
console.log(`Shard ${i} of ${n}: ${mine.length} of ${tests.length} tests.`)
if (!mine.length) process.exit(0)
const list = path.join(mkdtempSync(path.join(os.tmpdir(), "e2e-shard-")), "tests.txt")
writeFileSync(list, mine.map((t) => t.join(" › ")).join("\n") + "\n")
const run = spawnSync(playwright, ["test", "--test-list", list, ...extra], { stdio: "inherit" })
process.exit(run.status ?? 1)
