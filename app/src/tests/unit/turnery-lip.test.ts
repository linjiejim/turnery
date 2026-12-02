// split's `lip`: a lid's inner lip in one step (docs/specs/2026-12-01-turnery-assembly-seams.md).
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import type { Tree } from "@/studio/dsl"
import { Kernel } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"
import { analyzeSeams } from "@/studio/kernel/seams"
import { solidsOf } from "@/studio/kernel/topo"
import { memFiles } from "./mem-files"

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/work" }

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const corners = [["L/2-inset", "W/2-inset"], ["-(L/2-inset)", "W/2-inset"], ["L/2-inset", "-(W/2-inset)"], ["-(L/2-inset)", "-(W/2-inset)"]]

/** A printed box: 60 × 40 × 24, 2 mm walls, four corner screw posts joined to the walls, split at zs. */
function box(lip: Record<string, unknown> | undefined, extra: { solid?: boolean; holes?: boolean } = {}): Tree {
  return {
    params: { L: 60, W: 40, H: 24, t: 2, r: 4, zs: 16, inset: 5, fit: 0.2 },
    features: [
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: "L", h: "W", r: "r" }] },
      { id: "body", op: "extrude", sketch: "s", distance: "H" },
      ...(extra.solid
        ? []
        : ([
            { id: "sc", op: "sketch", on: { plane: "XY", offset: "t" }, shapes: [{ type: "rect", w: "L-2*t", h: "W-2*t", r: "r-t" }] },
            { id: "cav", op: "extrude", sketch: "sc", distance: "H-2*t", mode: "cut" },
            { id: "sp", op: "sketch", on: { plane: "XY", offset: "t" }, shapes: corners.map((c) => ({ type: "circle", d: 8, center: c })) },
            { id: "posts", op: "extrude", sketch: "sp", until: "next" },
          ] as Tree["features"])),
      // Screw holes through the posts before the split: they cross the cut, and mustn't get a lip of their own.
      ...(extra.holes ? ([{ id: "h", op: "hole", on: { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }, at: corners, d: 3.4, depth: 20 }] as Tree["features"]) : []),
      { id: "parting", op: "split", by: { plane: "XY", offset: "zs" }, parts: ["底盒", "盖子"], ...(lip ? { lip } : {}) },
    ],
  }
}

const parts = (k: Kernel) => (k as unknown as { lastBuilt(i: number): { parts: { name: string; body: never }[] } }).lastBuilt(Infinity).parts

describe("turnery: a lid's inner lip from split", () => {
  it("runs a ring all the way round the base's opening and its screw posts, joined to the lid, with the clearance asked for", () => {
    const k = new Kernel()
    try {
      const rep = k.rebuild({ ...box({ fit: "fit" }), checks: [{ id: "lip", said: "盖子要盖得上（FDM 单边 0.15）", kind: "seam", parts: ["底盒", "盖子"], min_clearance: 0.15 }] })
      const split = rep.features.at(-1)!
      expect(split.state, split.message).toBe("ok")
      expect(split.summary).toMatch(/盖子带内止口（厚 1.2、深 3、单边 0.2）/)
      // No step note: not a slit next to the wall, not a part in pieces.
      expect(split.warnings ?? []).toEqual([])
      const [base, lid] = parts(k)
      expect(solidsOf(base.body).length).toBe(1)
      expect(solidsOf(lid.body).length).toBe(1)
      const [seam] = analyzeSeams(parts(k))
      expect(seam.kind).toBe("stepped")
      expect(seam.lateralConstraint).toBe("full")
      expect(seam.lateralClearance).toBeCloseTo(0.2, 2)
      // Round the four posts: arcs 0.2 off them.
      expect(seam.cylinders).toBe(4)
      expect(seam.radialClearance).toBeCloseTo(0.2, 2)
      expect(rep.checks?.[0].pass).toBe(true)
      // Without clearance the lip binds: the seam check says so.
      const tight = k.rebuild({ ...box({ fit: "fit" }), params: { ...box(undefined).params, fit: 0 }, checks: [{ id: "lip", said: "盖子要盖得上（FDM 单边 0.15）", kind: "seam", parts: ["底盒", "盖子"], min_clearance: 0.15 }] })
      expect(tight.checks?.[0].pass).toBe(false)
      expect(tight.checks?.[0].actual).toMatch(/侧面间隙 0 mm < 0\.15 mm/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("leaves holes that cross the cut alone, and can go on the lower part instead", () => {
    const k = new Kernel()
    try {
      const holes = k.rebuild(box({}, { holes: true }))
      expect(holes.features.at(-1)!.summary).not.toMatch(/个开口/)
      const plain = k.rebuild(box({}))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const vol = (r: any) => r.body.volume as number
      // The holes take material out of the lid; plugging them would have put it back.
      expect(vol(holes)).toBeLessThan(vol(plain))
      const below = k.rebuild(box({ part: "底盒" }))
      expect(below.features.at(-1)!.summary).toMatch(/底盒带内止口/)
      expect(parts(k).every((p) => solidsOf(p.body).length === 1)).toBe(true)
      expect(analyzeSeams(parts(k))[0].kind).toBe("stepped")
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("says why when there's no opening, or the lead-in can't fit", () => {
    const k = new Kernel()
    try {
      expect(k.rebuild(box({}, { solid: true })).features.at(-1)!.message).toMatch(/没有开口/)
      expect(k.rebuild(box({ chamfer: 0.8 })).features.at(-1)!.message).toMatch(/导入倒角要小于止口厚度的一半/)
      expect(k.rebuild(box({ part: "侧板" })).features.at(-1)!.message).toMatch(/lip 的 part 要写「底盒」或「盖子」/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("says so when material added to a named part doesn't join it", async () => {
    const mem = memFiles()
    const kernel = new DirectKernel()
    const engine = new Engine({ kernel, files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    try {
      await run("open_part", { path: "p", create: true })
      await run("set_tree", { tree: box(undefined) })
      // A block inside the lid's cavity, touching nothing of it.
      await run("sketch", { id: "sf", on: { plane: "XY", offset: 18 }, shapes: [{ type: "rect", w: 10, h: 10 }] })
      const loose = await run("extrude", { id: "loose", sketch: "sf", distance: 2, part: "盖子" })
      expect(loose.text).toMatch(/没接上/)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)
})
