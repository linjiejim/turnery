// The kernel thread's side of the channel: it asks for a garbage collection once it's been quiet a while,
// and not between requests that come one after another.
import { beforeAll, describe, expect, it } from "vitest"
import type { KernelReply, KernelRequest } from "@/desktop/core/kernel-protocol"
import { serveKernel } from "@/desktop/core/kernel-serve"
import type { CompiledComponent } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const tree = (W: number) => ({
  params: { W },
  features: [
    { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: "W", h: 20 }] },
    { id: "e", op: "extrude", sketch: "s", distance: 10 },
  ],
})
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

it("transfers a fresh set of display buffers even on a component cache hit", async () => {
  let send: (req: KernelRequest) => void = () => {}
  const replies: CompiledComponent[] = []
  const counts: number[] = []
  serveKernel({
    post(m, transfer = []) {
      if (!("id" in m) || !m.ok) return
      counts.push(transfer.length)
      replies.push(structuredClone(m.result as CompiledComponent, { transfer }))
    },
    listen: (on) => (send = on),
  }, { ready: Promise.resolve() })
  for (const id of [1, 2]) {
    await send({ id, op: "compileComponent", args: [{ file: "slab", tree: tree(37) }] } as KernelRequest)
  }
  expect(counts).toEqual([4, 4])
  expect(replies[0].parts[0].display?.mesh.vertices.length).toBeGreaterThan(0)
  expect(replies[1].parts[0].display).toEqual(replies[0].parts[0].display)
})

describe("kernel thread: garbage collection", () => {
  it("collects once after requests in a row, when they're all answered and it's been quiet", async () => {
    let send: (req: KernelRequest) => void = () => {}
    const replies: KernelReply[] = []
    let collected = 0
    serveKernel({ post: (m) => replies.push(m), listen: (on) => (send = on) }, { ready: Promise.resolve(), collect: () => collected++ })
    const answered = (n: number) => replies.filter((m) => "id" in m).length >= n
    for (const [i, W] of [40, 41, 42].entries()) send({ id: i + 1, op: "rebuild", args: [tree(W)] } as KernelRequest)
    while (!answered(3)) await wait(10)
    expect(collected).toBe(0)
    await wait(400)
    expect(collected).toBe(1)
    // Nothing more to do: no more collections.
    await wait(400)
    expect(collected).toBe(1)
  }, 30_000)
})
