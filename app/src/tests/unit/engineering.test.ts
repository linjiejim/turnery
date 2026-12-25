import { readFileSync } from "node:fs"
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { assistantTools } from "@/desktop/core/assistant"
import type { CommandResult } from "@/desktop/core/protocol"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import { FitBudget, fitBudget } from "@/desktop/core/fit-budget"
import { memFiles } from "@/desktop/core/mem-files"
import { testCoupon } from "@/desktop/core/test-coupon"
import { withAgentLang } from "@/lib/agent-lang"
import { Tree } from "@/studio/dsl"
import { initNodeKernel } from "@/studio/kernel/node"

const limits = (low: number, high: number) => ({ low, high, source: "example only" })
const fit = {
  basis: "diameter", unit: "mm", minimum: 0.25,
  space: { nominal: "2*(journalR+fit)", deviation: limits(-0.2, 0.05) },
  part: { nominal: "2*journalR", deviation: limits(-0.05, 0.1) },
}
const budget = (input: unknown) => withAgentLang("en", () => fitBudget(FitBudget.parse(input), { journalR: 7.3, fit: 0.25 }))

describe("fit_budget", () => {
  it("subtracts opposite signed limits, including the threshold in the radial conversion", () => {
    const text = budget(fit)
    expect(text).toContain("nominal gap 0.5 · required ≥ 0.25 · limits [0.2, 0.6] · worst margin -0.05 mm")
    expect(text).toContain("nominal gap 0.25 · required ≥ 0.125 · limits [0.1, 0.3] · worst margin -0.025 mm")
    expect(text).toContain("example only")
    expect(text).toContain("✗")
  })

  it("handles biased deviations, exact contact, interference and equality without a floating-point verdict", () => {
    const test = { ...fit, basis: "axial", minimum: 0, space: { nominal: 1.3, deviation: limits(-0.2, -0.1) }, part: { nominal: 1, deviation: limits(0, 0.1) } }
    const atLimit = budget(test)
    expect(atLimit).toContain("limits [0, 0.2] · worst margin 0 mm")
    expect(atLimit).toContain("Contact possible")
    expect(atLimit).not.toMatch(/✗|Concentric/)
    const press = budget({ ...test, basis: "per_side", part: { nominal: 1.2, deviation: limits(0, 0.1) } })
    expect(press).toContain("limits [-0.2, 0]")
    expect(press).toContain("limits [-0.4, 0]")
    expect(press).toContain("Interference risk")
  })

  it("does not interpret absent deviations as zero", () => {
    const text = budget({ ...fit, part: { nominal: 14.6 } })
    expect(text).toContain("Worst gap and margin unknown")
    expect(text).not.toMatch(/limits \[|✗|✓/)
  })

  it.each([
    { unit: "inch" }, { basis: "radius" }, { minimum: -0.1 }, { minimum: 1e-8 },
    { part: { nominal: 1, deviation: limits(0.1, -0.1) } },
    { part: { nominal: 1, deviation: limits(-1, 1) } },
    { part: { nominal: 1, deviation: { low: 0, high: 1, source: " " } } },
    { part: { nominal: 1, low: 0 } }, { part: { nominal: 1, unit: "in" } },
    ...[0, -1, NaN, Infinity, "1/0", "missing", 1e20].map((nominal) => ({ part: { nominal } })),
  ])("rejects invalid input %j", (patch) => expect(() => budget({ ...fit, ...patch })).toThrow())
})

const template = (path: string) => readFileSync(new URL(`../../../../templates/${path}`, import.meta.url), "utf8")
const ctx = { actor: "agent", session: "test", cwd: "/work" } as const
let engine: Engine
beforeAll(async () => { await initNodeKernel() }, 60_000)
afterEach(() => engine?.dispose())

function project(id: string, paths: string[]) {
  const { files, disk } = memFiles()
  for (const path of paths) disk.set(`/work/${path}`, template(`${id}/${path}`))
  engine = new Engine({ kernel: new DirectKernel(), files })
  const run = (name: string, args = {}) => engine.run(name, args, ctx)
  return { files, disk, run }
}

describe("review against the current build", () => {
  it("remeasures the USB slot without writing the source or crediting a missing plug", async () => {
    const path = "enclosure.turnery.json"
    const { run, disk } = project("sensor-enclosure", [path])
    const before = disk.get("/work/" + path)
    await run("open_part", { path })
    const req = { requirement: "USB-C 能插到底", feature: "usb", params: ["usb_w"], checks: ["usb_height", "usb_pitch", "plug"], next: "核对插座和包胶" }
    const review = await run("design_review", req)
    expect(review.text).toContain("usb_w=9.5")
    expect(review.text).toMatch(/✓ CAD · usb_height.*3.6 mm/)
    expect(review.text).toMatch(/✓ CAD · usb_pitch.*5.9 mm/)
    expect(review.text).toMatch(/\?.*plug/)
    expect(review.text).toContain("未验证")
    expect(disk.get("/work/" + path)).toBe(before)
    await run("set_params", { set: { usb_h: 4 } })
    expect((await run("design_review", req)).text).toMatch(/✗ CAD · usb_height.*4 mm/)
    await run("edit_feature", { id: "usb", changes: { suppressed: true } })
    expect((await run("design_review", req)).text).not.toContain("✓")
    expect((await run("design_review", { ...req, feature: "sk_usb" })).text).toMatch(/\? CAD · usb_height/)
    expect((await run("design_review", { ...req, checks: [], feature: "missing" })).text).not.toContain("✓")
  }, 30_000)

  it("distinguishes the seated lid from the pose where the bead meets the rim", async () => {
    const path = "snap-box.turnery-asm.json"
    const { run } = project("snap-box", [path, "parts/lid.turnery.json", "parts/box.turnery.json", "snap-box.params.json"])
    await run("open_part", { path })
    const review = () => run("design_review", { requirement: "能扣入", feature: "lid", checks: ["seated", "seam"], next: "试打后测回弹" })
    const closed = await review()
    expect(closed.text).toContain("✓ CAD · seated")
    expect(closed.text).toContain("装拆路径、变形与实物表现未验证")
    await run("set_params", { set: { lift: 3 } })
    expect((await review()).text).toMatch(/✗ CAD · seated.*6.4 mm³/)
  }, 30_000)
})

it("extracts the TF-18 interface, reopens four independent parts, and follows changed shared parameters", async () => {
  const path = "tf18-turbofan.turnery-asm.json"
  const { files, disk, run } = project("tf18-turbofan", [path, "engine.params.json", "parts/fan-case.turnery.json", "parts/front-journal.turnery.json"])
  // Build just the two production components under test, in their original placements.
  const asm = Tree.parse(JSON.parse(template("tf18-turbofan/" + path)))
  asm.features = asm.features.filter((f) => ["fan_case", "front_journal"].includes(f.id))
  asm.checks = asm.checks?.filter((c) => c.id === "front_journal_fan_case")
  disk.set("/work/" + path, JSON.stringify(asm))
  await run("open_part", { path })
  expect((await run("fit_budget", fit)).text).toContain("-0.05 mm")
  const before = new Map(disk)
  const tools = assistantTools({ engine, ctx: { actor: "assistant", cwd: "/work", part: "/work/" + path } })
  const call = (name: string, input: unknown) => (tools[name] as unknown as { execute: (i: unknown) => Promise<CommandResult> }).execute(input)
  const trial = await call("test_coupon", { into: "/trial" })
  expect(trial.ok, trial.text).toBe(true)
  expect(trial.text).toContain("0.2 / 0.25 / 0.3 mm")
  for (const [file, data] of before) expect(disk.get(file)).toEqual(data)
  const plate = "/trial/coupon.turnery-asm.json"
  const report = engine.docState(plate)!.report!
  expect(report.body?.solids).toBe(4)
  expect(report.checks?.filter((c) => c.id.startsWith("hub")).map((c) => c.actual)).toEqual(["1 个 ⌀15", "1 个 ⌀15.1", "1 个 ⌀15.2"])
  expect(report.checks?.filter((c) => c.id.startsWith("mark")).map((c) => c.actual)).toEqual(["1 个 ⌀2.4", "2 个 ⌀2.4", "3 个 ⌀2.4"])
  expect((await call("check", {})).text).toContain("✓ mark3")
  expect((await call("export", { path: "/trial/plate.3mf" })).ok).toBe(true)
  expect(disk.get("/trial/plate.3mf")).toBeInstanceOf(Uint8Array)
  const frozen = disk.get("/trial/parts/hub2.turnery.json")
  const shared = JSON.parse(String(disk.get("/work/engine.params.json")))
  shared.params.fit = 0.3
  shared.params.journalR = 7.4
  await files.write("/work/engine.params.json", JSON.stringify(shared))
  await run("open_part", { path })
  expect((await run("fit_budget", fit)).text).toContain("余量 0.05 mm")
  expect((await run("test_coupon", { into: "/trial" })).ok).toBe(false)
  expect(disk.get("/trial/parts/hub2.turnery.json")).toEqual(frozen)
  const next = await run("test_coupon", { into: "/changed" })
  expect(next.ok, next.text).toBe(true)
  expect(next.text).toContain("0.25 / 0.3 / 0.35 mm")
  expect(next.text).toContain("⌀15.4")
  expect(next.text).toContain("136.4 × 34 × 10.7")
  const frame = JSON.parse(String(disk.get("/work/parts/fan-case.turnery.json")))
  frame.features.at(-1).distance = 2
  await files.write("/work/parts/fan-case.turnery.json", JSON.stringify(frame))
  await expect(testCoupon(files, "/work/" + path, asm)).rejects.toThrow(/TF-18/)
}, 120_000)
