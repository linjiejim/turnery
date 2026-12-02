// split's `lip`: a lid's inner lip in one step (docs/specs/2026-12-01-turnery-assembly-seams.md).
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import type { Tree } from "@/studio/dsl"
import { toBuild123d } from "@/studio/codegen"
import { Kernel } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"
import { cast, getOC, makeCylinder, measureShapeVolumeProperties, type Shape3D } from "replicad"
import { overlapVolume } from "@/studio/kernel/pieces"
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

/** The solid inside a sealed body's outer skin (its cavity filled): what "outside the part" means for a closed box. */
function filledOutside(body: Shape3D): Shape3D {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc: any = getOC()
  const ex = new oc.TopExp_Explorer(body.wrapped, oc.TopAbs_ShapeEnum.TopAbs_SHELL, oc.TopAbs_ShapeEnum.TopAbs_SHAPE)
  let best: Shape3D | null = null
  for (; ex.More(); ex.Next()) {
    const current = ex.Current()
    const shell = oc.TopoDS.Shell(current)
    const make = new oc.BRepBuilderAPI_MakeSolid(shell)
    const solid = cast(make.Solid()) as Shape3D
    ;[current, shell, make].forEach((x) => x.delete())
    if (!best || Math.abs(measureShapeVolumeProperties(solid).volume) > Math.abs(measureShapeVolumeProperties(best).volume)) {
      best?.delete()
      best = solid
    } else solid.delete()
  }
  ex.delete()
  if (measureShapeVolumeProperties(best!).volume < 0) {
    const flipped = cast(best!.wrapped.Reversed()) as Shape3D
    best!.delete()
    return flipped
  }
  return best!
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

  it("prints upside down without a ledge, however deep the lid is", () => {
    const k = new Kernel()
    try {
      // The lid's cavity (10) is deeper than the lip (3): what joins the lip to the wall is a 45° slope, not a shelf.
      const tree = box({})
      const deep: Tree = { ...tree, params: { ...tree.params, zs: 12 }, checks: [{ id: "oh", said: "盖子翻过来打不要支撑", kind: "overhang", up: "-Z", part: "盖子" }] }
      const rep = k.rebuild(deep)
      expect(rep.features.at(-1)!.state).toBe("ok")
      expect(rep.checks?.[0].pass, rep.checks?.[0].actual).toBe(true)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("keeps a lid that narrows above the cut the same outside", () => {
    const k = new Kernel()
    try {
      // Sides drafted 40° inward, 2 mm walls: anything straight up from the cut would come out through them.
      const features: Tree["features"] = [
        { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 60, h: 40 }] },
        { id: "body", op: "extrude", sketch: "s", distance: 12, draft: 40 },
        { id: "sc", op: "sketch", on: { plane: "XY", offset: 2 }, shapes: [{ type: "rect", w: 52.6, h: 32.6 }] },
        { id: "cav", op: "extrude", sketch: "sc", distance: 8, draft: 40, mode: "cut" },
      ]
      k.rebuild({ params: {}, features })
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const whole = filledOutside((k as any).lastBuilt(Infinity).body)
      const rep = k.rebuild({ params: {}, features: [...features, { id: "parting", op: "split", by: { plane: "XY", offset: 4 }, parts: ["底盒", "盖子"], lip: {} }] })
      expect(rep.features.at(-1)!.state, rep.features.at(-1)!.message).toBe("ok")
      // Whatever of the lid lies outside the whole part's outside: none (the lip hangs inside the cavity).
      const stray = (parts(k)[1].body as unknown as Shape3D).cut(whole)
      expect(measureShapeVolumeProperties(stray).volume).toBeLessThan(1e-3)
      stray.delete()
      whole.delete()
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("doesn't put a lip in a round screw bore next to a small cavity", () => {
    const k = new Kernel()
    try {
      // A 16 × 12 cavity, one post on a short wall with a ⌀5.5 bore through it: the bore is 15 % of the opening.
      const rep = k.rebuild({
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 16 }] },
          { id: "body", op: "extrude", sketch: "s", distance: 20 },
          { id: "sc", op: "sketch", on: { plane: "XY", offset: 2 }, shapes: [{ type: "rect", w: 16, h: 12 }] },
          { id: "cav", op: "extrude", sketch: "sc", distance: 16, mode: "cut" },
          { id: "sp", op: "sketch", on: { plane: "XY", offset: 2 }, shapes: [{ type: "circle", d: 8, center: [-6, 0] }] },
          { id: "post", op: "extrude", sketch: "sp", until: "next" },
          { id: "bore", op: "hole", on: { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }, at: [[-6, 0]], d: 5.5, depth: 30 },
          { id: "parting", op: "split", by: { plane: "XY", offset: 12 }, parts: ["底盒", "盖子"], lip: { w: 1, h: 2 } },
        ],
      })
      expect(rep.features.at(-1)!.state, rep.features.at(-1)!.message).toBe("ok")
      // Inside the bore, just below the cut: nothing of the lid.
      const probe = makeCylinder(2.6, 2, [-6, 0, 10], [0, 0, 1])
      expect(overlapVolume(parts(k)[1].body, probe)).toBeLessThan(1e-6)
      probe.delete()
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("keeps the lip joined on a box with a vent cut before the split", () => {
    const k = new Kernel()
    try {
      // The vent joins the cavity to the outside: there's no sealed outside to go by.
      const tree = box({})
      const vented: Tree = {
        ...tree,
        features: [
          ...tree.features.slice(0, -1),
          { id: "sv", op: "sketch", on: { plane: "XY", offset: "H" }, shapes: [{ type: "rect", w: 30, h: 3 }] },
          { id: "vent", op: "extrude", sketch: "sv", distance: "t", direction: "reverse", mode: "cut" },
          tree.features.at(-1)!,
        ],
      }
      const split = k.rebuild(vented).features.at(-1)!
      expect(split.state, split.message).toBe("ok")
      expect(split.warnings ?? []).toEqual([])
      expect(solidsOf(parts(k)[1].body).length).toBe(1)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("joins each lip to its own lid when one split cuts two separate bodies", () => {
    const k = new Kernel()
    try {
      // A small box and a bigger solid block beside it, from one sketch.
      const rep = k.rebuild({
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 30, h: 20, center: [-30, 0] }, { type: "rect", w: 50, h: 40, center: [20, 0] }] },
          { id: "body", op: "extrude", sketch: "s", distance: 20 },
          { id: "sc", op: "sketch", on: { plane: "XY", offset: 2 }, shapes: [{ type: "rect", w: 26, h: 16, center: [-30, 0] }] },
          { id: "cav", op: "extrude", sketch: "sc", distance: 16, mode: "cut" },
          { id: "parting", op: "split", by: { plane: "XY", offset: 14 }, parts: ["底盒", "盖子"], lip: {} },
        ],
      })
      const split = rep.features.at(-1)!
      expect(split.state, split.message).toBe("ok")
      expect(split.warnings ?? []).toEqual([])
      // The small box's lid and the block's top: two, as before the lip.
      expect(solidsOf(parts(k)[1].body).length).toBe(2)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("puts a lip in every round compartment, not just the biggest", () => {
    const k = new Kernel()
    try {
      const rep = k.rebuild({
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 24, r: 4 }] },
          { id: "body", op: "extrude", sketch: "s", distance: 20 },
          { id: "sc", op: "sketch", on: { plane: "XY", offset: 2 }, shapes: [{ type: "circle", d: 16, center: [-9, 0] }, { type: "circle", d: 12, center: [10, 0] }] },
          { id: "cav", op: "extrude", sketch: "sc", distance: 16, mode: "cut" },
          { id: "parting", op: "split", by: { plane: "XY", offset: 14 }, parts: ["底盒", "盖子"], lip: {} },
        ],
      })
      const split = rep.features.at(-1)!
      expect(split.state, split.message).toBe("ok")
      expect(split.summary).toMatch(/2 个开口/)
      // Just inside the ⌀12 compartment's wall, below the cut: the lip.
      const probe = makeCylinder(0.3, 1, [10 + 6 - 0.2 - 0.6, 0, 12], [0, 0, 1])
      expect(overlapVolume(parts(k)[1].body, probe)).toBeGreaterThan(0.2)
      probe.delete()
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("leaves a bore that runs out of the part alone, however big", () => {
    const k = new Kernel()
    try {
      // An M8 clearance hole (⌀9) through the top next to a 24 × 24 cavity: 11 % of it, round, but a bore.
      const rep = k.rebuild({
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 30 }] },
          { id: "body", op: "extrude", sketch: "s", distance: 20 },
          { id: "sc", op: "sketch", on: { plane: "XY", offset: 2 }, shapes: [{ type: "rect", w: 24, h: 24, center: [-5, 0] }] },
          { id: "cav", op: "extrude", sketch: "sc", distance: 16, mode: "cut" },
          { id: "bore", op: "hole", on: { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }, at: [[13.5, 0]], d: 9, depth: 30 },
          { id: "parting", op: "split", by: { plane: "XY", offset: 12 }, parts: ["底盒", "盖子"], lip: {} },
        ],
      })
      const split = rep.features.at(-1)!
      expect(split.state, split.message).toBe("ok")
      expect(split.summary).not.toMatch(/个开口/)
      const probe = makeCylinder(3.5, 2, [13.5, 0, 9], [0, 0, 1])
      expect(overlapVolume(parts(k)[1].body, probe)).toBeLessThan(1e-6)
      probe.delete()
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("says so when the band closes off a side vent just above the cut, and not for walled-in room", () => {
    const k = new Kernel()
    try {
      const tree = box({})
      const before = tree.features.slice(0, -1)
      const split = tree.features.at(-1)!
      // A 1.2 high slot through the lid's side wall, 0.15 above the cut: the band runs right behind it.
      const slot: Tree["features"] = [
        { id: "sv", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "rect", w: 10, h: 1.2, center: [0, 16.75] }] },
        { id: "vent", op: "extrude", sketch: "sv", distance: 30, mode: "cut" },
      ]
      const vented = k.rebuild({ ...tree, features: [...before, ...slot, split] }).features.at(-1)!
      expect(vented.state, vented.message).toBe("ok")
      expect((vented.warnings ?? []).join("\n")).toMatch(/挡住了盖子侧壁上的开口：把开口挪到离切面 1\.7 以上/)
      // Posts only in the base: the band runs round where they'd be, in room the lid's wall closes in. No note.
      const short = before.map((f) => (f.id === "posts" ? { id: "posts", op: "extrude", sketch: "sp", distance: "zs-t" } : f)) as Tree["features"]
      const walled = k.rebuild({ ...tree, features: [...short, split] }).features.at(-1)!
      expect(walled.state, walled.message).toBe("ok")
      expect(walled.warnings ?? []).toEqual([])
      expect(solidsOf(parts(k)[1].body).length).toBe(1)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("exports the lip to build123d, not a flat joint", () => {
    // Run against build123d 0.13 by hand: the exported lid and base come out at the kernel's volumes, one solid each.
    const code = toBuild123d(box({ fit: "fit" }))
    expect(code).toMatch(/def inner_lip\(holder, other, whole, plane, into, w, h, fit, lead\):/)
    expect(code).toContain(`parts["盖子"] = inner_lip(parts["盖子"], parts["底盒"], part, split_plane, -split_plane.z_dir, 1.2, 3, fit, 0.4)`)
    expect(toBuild123d(box({ part: "底盒", w: 1.5 }))).toContain(`parts["底盒"] = inner_lip(parts["底盒"], parts["盖子"], part, split_plane, split_plane.z_dir, 1.5, 3, 0.2, 0.4)`)
    // fit 0 is the opening's own outline, as in the kernel (offsetting by 0 doesn't make a smaller face).
    expect(code).toMatch(/if smaller and d <= 1e-9:\n\s+return Face\(wire\)/)
    // A parameter can't take the helper's name.
    const named = toBuild123d({ ...box({}), params: { ...box({}).params, inner_lip: 2 } })
    expect(named).not.toMatch(/^inner_lip = /m)
    expect(named).toMatch(/inner_lip.*不能用作 Python 变量名|inner_lip.*can't be a Python variable name/)
    // Without a lip the name is free.
    expect(toBuild123d({ ...box(undefined), params: { ...box(undefined).params, inner_lip: 2 } })).toMatch(/^inner_lip = 2/m)
  })

  it("says why when there's no opening, or the lead-in can't fit", () => {
    const k = new Kernel()
    try {
      expect(k.rebuild(box({}, { solid: true })).features.at(-1)!.message).toMatch(/没有开口/)
      // A USB slot through the wall across the cut opens the cavity to the outside: no walled opening left.
      const tree = box({})
      const slot: Tree = {
        ...tree,
        features: [
          ...tree.features.slice(0, -1),
          { id: "su", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "rect", w: 9, h: 4, center: [0, 16] }] },
          { id: "usb", op: "extrude", sketch: "su", distance: 30, mode: "cut" },
          tree.features.at(-1)!,
        ],
      }
      expect(k.rebuild(slot).features.at(-1)!.message).toMatch(/没有开口.*放到拆件之后再开/)
      expect(k.rebuild(box({ chamfer: 0.8 })).features.at(-1)!.message).toMatch(/导入倒角要小于止口厚度的一半/)
      expect(k.rebuild(box({ part: "侧板" })).features.at(-1)!.message).toMatch(/lip 的 part 要写「底盒」或「盖子」/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("reads a 0.15 clearance back as 0.15, not 0.2", async () => {
    const mem = memFiles()
    const kernel = new DirectKernel()
    const engine = new Engine({ kernel, files: mem.files })
    try {
      await engine.run("open_part", { path: "p", create: true }, AGENT)
      const set = await engine.run("set_params", { set: { fit: 0.15, lip_w: 1.25 } }, AGENT)
      expect(set.text).toMatch(/fit=0\.15/)
      expect(set.text).toMatch(/lip_w=1\.25/)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  })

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
