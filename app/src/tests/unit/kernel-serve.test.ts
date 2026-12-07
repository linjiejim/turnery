// The kernel thread's side of the channel: it asks for a garbage collection once it's been quiet a while,
// and not between requests that come one after another.
import { beforeAll, describe, expect, it } from "vitest"
import type { KernelReply, KernelRequest } from "@/desktop/core/kernel-protocol"
import { serveKernel } from "@/desktop/core/kernel-serve"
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
