// The person's edits in a row (typing one parameter after another while the first still builds): the
// ones a newer edit already waits behind change the tree but aren't built; the newest builds them all.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import { memFiles } from "@/desktop/core/mem-files"
import type { CallContext } from "@/desktop/core/protocol"
import { initNodeKernel } from "@/studio/kernel/node"

const PART = "/work/box.turnery.json"
const AGENT: CallContext = { actor: "agent", session: "a", cwd: "/work", part: PART }
const USER: CallContext = { actor: "user", part: PART }

/** A kernel that counts the trees it builds, and says when it starts one. */
class CountingKernel extends DirectKernel {
  built: number[] = []
  onStart?: () => void
  override async rebuild(...args: Parameters<DirectKernel["rebuild"]>) {
    this.built.push(Number(args[0].params.W))
    this.onStart?.()
    return super.rebuild(...args)
  }
}

async function box() {
  const kernel = new CountingKernel()
  const engine = new Engine({ kernel, files: memFiles().files })
  const run = (name: string, input: unknown, ctx = AGENT) => engine.run(name, input, ctx)
  expect((await run("open_part", { path: "box", create: true })).ok).toBe(true)
  await run("set_params", { set: { L: 80, W: 50, H: 30 } })
  await run("sketch", { id: "sk", on: { plane: "XY" }, shapes: [{ type: "rect", w: "L", h: "W" }] })
  await run("extrude", { id: "ex", sketch: "sk", distance: "H" })
  kernel.built = []
  return { engine, kernel, run }
}

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

describe("engine: the person's edits in a row", () => {
  it("builds the one running and the newest, not the ones in between", async () => {
    const { engine, kernel, run } = await box()
    // The first starts building; the next three come while it does.
    const started = new Promise<void>((resolve) => (kernel.onStart = resolve))
    const first = engine.run("set_params", { set: { W: 51 } }, USER)
    await started
    kernel.onStart = undefined
    const results = await Promise.all([first, ...[52, 53, 54].map((W) => engine.run("set_params", { set: { W } }, USER))])
    expect(results.every((r) => r.ok)).toBe(true)
    expect(kernel.built).toEqual([51, 54])
    // Every edit is in the file and undo; the model is the newest one.
    expect(engine.docState()!.tree.params.W).toBe(54)
    expect((await run("inspect", { what: "body" })).text).toContain("80 × 54 × 30")
    expect(engine.docState()!.changes.filter((c) => c.actor === "user")).toHaveLength(4)
    await engine.run("undo", {}, USER)
    expect(engine.docState()!.tree.params.W).toBe(53)
    expect((await run("inspect", { what: "body" })).text).toContain("80 × 53 × 30")
  }, 60_000)

  it("still builds every edit made one at a time, and an agent's edits always", async () => {
    const { engine, kernel, run } = await box()
    await engine.run("set_params", { set: { W: 41 } }, USER)
    await engine.run("set_params", { set: { W: 42 } }, USER)
    await Promise.all([run("set_params", { set: { W: 43 } }), run("set_params", { set: { W: 44 } })])
    expect(kernel.built).toEqual([41, 42, 43, 44])
  }, 60_000)

  it("builds only the newest of edits that all came before any built", async () => {
    const { engine, kernel } = await box()
    await Promise.all([61, 62, 63].map((W) => engine.run("set_params", { set: { W } }, USER)))
    expect(kernel.built).toEqual([63])
  }, 60_000)

  it("calls an edit being built a rebuild, not an opening", async () => {
    const { engine } = await box()
    const seen: (boolean | undefined)[] = []
    engine.on((e) => {
      if (e.type === "snapshot" && e.snapshot.loading) seen.push(e.snapshot.loading.rebuild)
    })
    await engine.run("set_params", { set: { W: 60 } }, USER)
    expect(seen.length).toBeGreaterThan(0)
    expect(seen.every((r) => r === true)).toBe(true)
  }, 60_000)
})
