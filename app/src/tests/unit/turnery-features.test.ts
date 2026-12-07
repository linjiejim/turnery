// Turnery agent modelling, more features:
// intersect, revolve start / symmetric, spline and rounded-corner sketch points, and cutting or
// adding at an even depth along a face (`onto`).
import { beforeAll, describe, expect, it } from "vitest"
import { z } from "zod"
import { toBuild123d } from "@/studio/codegen"
import type { Feature, Point, SketchShape, Tree } from "@/studio/dsl"
import { Kernel } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"
import { agentTools } from "@/studio/tools"
import { drawRoundedRectangle, FaceFinder, getOC, importSTEP, makePlane, measureShapeVolumeProperties, type Shape3D } from "replicad"
import { coneOf } from "@/studio/kernel/cone"
import { draftFaces } from "@/studio/kernel/draft"

let k: Kernel
beforeAll(async () => {
  await initNodeKernel()
  k = new Kernel()
}, 60_000)

const build = (features: Feature[], params: Tree["params"] = {}) => k.rebuild({ params, features })
const states = (r: ReturnType<typeof build>) => r.features.map((f) => `${f.id}:${f.state}${f.message ? ` ${f.message}` : ""}`)

describe("intersect", () => {
  it("keeps only what the tool and the body share", () => {
    const r = build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 20 }] },
      { id: "box", op: "extrude", sketch: "s", distance: 20 },
      { id: "c", op: "sketch", on: { plane: "XY", offset: -10 }, shapes: [{ type: "circle", d: 20 }] },
      { id: "cyl", op: "extrude", sketch: "c", distance: 40, mode: "intersect" },
    ])
    expect(states(r)).toEqual(["s:ok", "box:ok", "c:ok", "cyl:ok"])
    expect(r.body?.volume).toBeCloseTo(Math.PI * 100 * 20, 0)
    expect(r.features[3].summary).toMatch(/^求交/)
  })

  it("says so when nothing is left, and won't pattern an intersection", () => {
    const base: Feature[] = [
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 20 }] },
      { id: "box", op: "extrude", sketch: "s", distance: 20 },
    ]
    let r = build([...base, { id: "c", op: "sketch", on: { plane: "XY", offset: 50 }, shapes: [{ type: "circle", d: 5 }] }, { id: "x", op: "extrude", sketch: "c", distance: 5, mode: "intersect" }])
    expect(r.features[3].message).toMatch(/求交后什么都没剩下/)
    r = build([
      ...base,
      { id: "c", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 15 }] },
      { id: "x", op: "extrude", sketch: "c", distance: 20, mode: "intersect" },
      { id: "p", op: "linear_pattern", features: ["x"], dir: "+X", count: 2, spacing: 5 },
    ])
    expect(r.features[4].message).toMatch(/求交的特征不能阵列或镜像/)
  })
})

describe("revolve start and symmetric", () => {
  const ring = (extra: Record<string, unknown>) =>
    build([
      { id: "s", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "rect", w: 5, h: 4, center: [7.5, 2] }] },
      { id: "r", op: "revolve", sketch: "s", axis: "Z", angle: 180, ...extra } as Feature,
    ])

  it("turns the start of a partial revolve", () => {
    const plain = ring({})
    expect(plain.body?.bbox[0][1]).toBeCloseTo(0, 3)
    expect(plain.body?.bbox[1][1]).toBeCloseTo(10, 3)
    const turned = ring({ start: 90 })
    expect(turned.body?.bbox[1][0]).toBeCloseTo(0, 3)
    expect(turned.body?.bbox[0][0]).toBeCloseTo(-10, 3)
    expect(turned.features[1].summary).toMatch(/从 90° 起/)
    const sym = ring({ symmetric: true })
    expect(sym.body?.bbox[0][0]).toBeCloseTo(0, 3)
    expect(sym.body?.bbox[0][1]).toBeCloseTo(-10, 3)
    expect(sym.body?.bbox[1][1]).toBeCloseTo(10, 3)
    expect(ring({ start: 10, symmetric: true }).features[1].message).toMatch(/start 和 symmetric 只写一个/)
  })
})

describe("revolve profiles that end on the axis", () => {
  /** A half section on the front plane turned about Z; `id` names the revolve, its sketch is `id` + "s". */
  const turn = (points: unknown[], id = "r", mode?: "cut"): Feature[] => [
    { id: `${id}s`, op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "polyline", points } as never] },
    { id, op: "revolve", sketch: `${id}s`, axis: "Z", ...(mode ? { mode } : {}) } as Feature,
  ]
  const q = 8.8 * Math.SQRT1_2

  it("takes an arc of more than 90° that comes onto the axis", () => {
    // From [6.7, −5.7] round to [0, 8.8]: about 130°, all of it at x ≥ 0.
    expect(states(build(turn([[0, -5.7], [6.7, -5.7], { to: [0, 8.8], via: [6.22, 6.22] }])))).toEqual(["rs:ok", "r:ok"])
    // An exact quarter circle onto the axis.
    expect(states(build(turn([[0, 0], [8.8, 0], { to: [0, 8.8], via: [q, q] }])))).toEqual(["rs:ok", "r:ok"])
    // A spline that comes onto the axis.
    expect(states(build(turn([[0, 0], [8.8, 0], { spline: [[q, q], [0, 8.8]] }])))).toEqual(["rs:ok", "r:ok"])
  })

  it("still refuses a profile that really crosses the axis", () => {
    const crossing = /轮廓跨过了旋转轴/
    expect(build(turn([[0, -5], [5, -5], { to: [0, 5], via: [-1, 0] }])).features[1].message).toMatch(crossing)
    expect(build(turn([[-1, 0], [5, 0], [5, 5], [-1, 5]])).features[1].message).toMatch(crossing)
  })

  it("exports a hollow ball whose dome ends on the axis as a STEP that reads back whole", async () => {
    // The float of LetPot Drop: a Ø20 ball with a magnet pocket underneath and a cavity whose dome is an
    // arc through rounded points, so its centre sits 0.1 µm off the axis and it turns into a surface of
    // revolution rather than a sphere. STEP leaves out the edge that closes the dome at the pole, and a
    // reader could only put it back where the generating circle ends: the cavity came back inside out.
    const ball = [[0, 10], { to: [4.1, -9.1209], via: [10, 0] }, [4.1, -6.7], [0, -6.7]]
    const cavity = [[0, -5.7], [6.7045, -5.7], { to: [8.8, 0], via: [8.2595, -3.0365] }, { to: [0, 8.8], via: [6.2225, 6.2225] }]
    const sphere = [[0, 8.8], { to: [0, -8.8], via: [8.8, 0] }]
    const roundTrip = async (features: Feature[]) => {
      const r = build(features)
      expect(r.features.every((f) => f.state === "ok"), states(r).join()).toBe(true)
      const back = await importSTEP((await k.exportBody("step"))!)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const oc = getOC() as any
      const check = new oc.BRepCheck_Analyzer(back.wrapped, true)
      const valid = check.IsValid() as boolean
      check.delete()
      const volume = measureShapeVolumeProperties(back).volume
      back.delete()
      return { valid, volume, built: r.body!.volume }
    }
    const halves: Feature = { id: "h", op: "split", by: { plane: "XY", offset: 0 }, parts: ["下", "上"] }
    // Drawn as a B-spline the dome is still the same arc: the volume of the cavity on its own.
    expect(build(turn(cavity)).body!.volume).toBeCloseTo(2620.04, 1)
    for (const features of [
      turn(cavity),
      [...turn(ball), ...turn(cavity, "cavity", "cut")],
      [...turn(ball), ...turn(cavity, "cavity", "cut"), halves],
      [...turn(ball), ...turn(sphere, "cavity", "cut"), halves],
    ]) {
      const { valid, volume, built } = await roundTrip(features)
      expect(valid, features.map((f) => f.id).join()).toBe(true)
      expect(volume).toBeCloseTo(built, 1)
    }
  })
})

describe("spline and rounded-corner points", () => {
  it("draws a smooth bulge and a rounded corner in a closed outline", () => {
    const plate = (points: unknown[]) =>
      build([
        { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "polyline", points } as never] },
        { id: "e", op: "extrude", sketch: "s", distance: 1 },
      ])
    const square = plate([[0, 0], [20, 0], [20, 20], [0, 20]])
    expect(square.body?.volume).toBeCloseTo(400, 3)
    const bulge = plate([[0, 0], [20, 0], { spline: [[25, 10], [20, 20]] }, [0, 20]])
    expect(states(bulge)).toEqual(["s:ok", "e:ok"])
    // Through [25, 10] square to x: the middle point is the farthest out (it used to bulge past it).
    expect(bulge.body!.bbox[1][0]).toBeCloseTo(25, 3)
    expect(k.inspect("faces", undefined, { kind: "freeform" })).toMatch(/自由曲面/)
    const round = plate([[0, 0], { to: [20, 0], r: 3 }, [20, 20], [0, 20]])
    expect(states(round)).toEqual(["s:ok", "e:ok"])
    // A corner rounded by R3 loses 9 − 9π/4 ≈ 1.93 mm².
    expect(round.body!.volume).toBeCloseTo(400 - (9 - (9 * Math.PI) / 4), 1)
  })

  it("runs through points that head back along −x without twisting between them", () => {
    // Nine points on a semicircle of R10, from +x round to −x; the outline closes along the x axis.
    // Every span used to end heading +x, so the curve kinked into an S at each point, 0.2–0.5 mm off.
    const arc = Array.from({ length: 8 }, (_, i) => {
      const a = ((i + 1) * Math.PI) / 8
      return [10 * Math.cos(a), 10 * Math.sin(a)]
    })
    const r = build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "polyline", points: [[10, 0], { spline: arc }] } as never] },
      { id: "e", op: "extrude", sketch: "s", distance: 1 },
    ])
    expect(states(r)).toEqual(["s:ok", "e:ok"])
    const edges = k.display().edges!
    let off = 0
    for (let i = 0; i < edges.length; i += 3) if (edges[i + 1] > 1e-3) off = Math.max(off, Math.abs(Math.hypot(edges[i], edges[i + 1]) - 10))
    expect(off).toBeLessThan(0.01)
    expect(r.body!.volume).toBeCloseTo(50 * Math.PI, 0)
    expect(r.body!.bbox[1][1]).toBeCloseTo(10, 2)
    expect(r.body!.bbox[0][0]).toBeCloseTo(-10, 2)
  })

  it("follows a spline in an open path (thin walls) and a sweep path", () => {
    const r = build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "path", points: [[0, 0], { spline: [[10, 5], [20, 0]] }] }] },
      { id: "w", op: "extrude", sketch: "s", distance: 5, thin: { t: 1 } },
      { id: "sw", op: "sweep", path: { on: { plane: "XZ" }, points: [[30, 0], { spline: [[35, 10], [30, 20]] }] }, profile: { type: "circle", d: 2 } },
    ])
    expect(states(r)).toEqual(["s:ok", "w:ok", "sw:ok"])
    expect(r.body!.bbox[1][1]).toBeGreaterThan(4)
  })
})

describe("sweep path points", () => {
  const sweep = (points: Point[], corner?: number) =>
    build([{ id: "sw", op: "sweep", path: { on: { plane: "XZ" }, points, ...(corner !== undefined ? { corner } : {}) }, profile: { type: "circle", d: 4 } }])

  it("passes through every spline point, not straight to the last one", () => {
    // The middle point is 15 mm off the line from start to end (X = 0): a straight
    // segment would keep the pipe within X ∈ [−2, 2].
    const r = sweep([[0, 0], { spline: [[15, 20], [0, 40]] }])
    expect(states(r)).toEqual(["sw:ok"])
    expect(r.body!.bbox[1][0]).toBeGreaterThan(15 + 1.9)
    expect(r.body!.bbox[1][2]).toBeGreaterThan(40)
  })

  it("rounds a { to, r } corner like path.corner does", () => {
    // Two 30 mm legs with an R8 bend: 2 × 22 straight + a quarter circle of R8.
    const bent = Math.PI * 4 * (2 * 22 + (Math.PI * 8) / 2)
    const r = sweep([[0, 0], { to: [0, 30], r: 8 }, [30, 30]])
    expect(states(r)).toEqual(["sw:ok"])
    expect(r.body!.volume).toBeCloseTo(bent, 0)
    expect(sweep([[0, 0], [0, 30], [30, 30]], 8).body!.volume).toBeCloseTo(bent, 0)
  })

  it("says a rounded corner needs a next segment", () => {
    expect(states(sweep([[0, 0], { to: [0, 30], r: 8 }]))[0]).toMatch(/^sw:error .*终点/)
  })
})

describe("onto: an even depth along a face", () => {
  const capWithRect = (mode: "cut" | "add") =>
    build([
      { id: "c", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 20 }] },
      { id: "cap", op: "extrude", sketch: "c", distance: 40 },
      { id: "t", op: "sketch", on: { plane: "XZ", offset: -20 }, shapes: [{ type: "rect", w: 10, h: 10, center: [0, 20] }] },
      { id: "mark", op: "extrude", sketch: "t", distance: 1, mode, direction: "reverse", onto: { of: "cap", kind: "cylinder" } },
    ])

  it("cuts into a cylinder so the floor is a cylinder 1 mm in (not a flat cut)", () => {
    const r = capWithRect("cut")
    expect(states(r)).toEqual(["c:ok", "cap:ok", "t:ok", "mark:ok"])
    expect(r.features[3].summary).toMatch(/沿圆柱面（R10）等深 1 mm/)
    expect(k.inspect("faces", undefined, { of: "mark", kind: "cylinder" })).toMatch(/R9\b/)
    expect(k.inspect("faces", undefined, { of: "mark", kind: "plane", normal: "-Y" })).toMatch(/没有面满足/)
    // Only the side the sketch faces (y < 0), not the back of the cap too.
    expect(k.inspect("faces", undefined, { of: "mark", kind: "cylinder" })).not.toMatch(/中心\([^)]*, [0-9.]+, /)
  })

  it("raises lettering off a cylinder the same height everywhere", () => {
    const r = capWithRect("add")
    expect(states(r)).toEqual(["c:ok", "cap:ok", "t:ok", "mark:ok"])
    expect(k.inspect("faces", undefined, { of: "mark", kind: "cylinder" })).toMatch(/R11\b/)
    expect(r.body?.size[1]).toBeCloseTo(21, 3)
  })

  it("goes outward into the material round a bore, and refuses other surfaces", () => {
    const r = build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 40 }] },
      { id: "b", op: "extrude", sketch: "s", distance: 20 },
      { id: "h", op: "hole", on: { plane: "XY", offset: 20 }, at: [[0, 0]], d: 10 },
      { id: "t", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "rect", w: 4, h: 4, center: [0, 10] }] },
      { id: "g", op: "extrude", sketch: "t", distance: 1, mode: "cut", direction: "both", onto: { of: "h", kind: "cylinder" } },
    ])
    expect(states(r)).toEqual(["s:ok", "b:ok", "h:ok", "t:ok", "g:ok"])
    expect(k.inspect("faces", undefined, { of: "g", kind: "cylinder" })).toMatch(/R6\b/)
    const bad = build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 20 }] },
      { id: "b", op: "extrude", sketch: "s", distance: 20 },
      { id: "f", op: "fillet", edges: { kind: "circle", extreme: "+Z" }, r: 3 },
      { id: "t", op: "sketch", on: { plane: "XZ", offset: -20 }, shapes: [{ type: "rect", w: 2, h: 2, center: [0, 19] }] },
      { id: "g", op: "extrude", sketch: "t", distance: 0.5, mode: "cut", direction: "reverse", onto: { of: "f" } },
    ])
    expect(bad.features[4].message).toMatch(/onto 只支持平面和圆柱面/)
  })
})

// replicad hands back a different kind of sketch depending on what the 2D booleans left: one outline,
// a list of regions, or a region with holes on its own (what an even number of cuts gives). The last
// has `face()` but no `faces()`, and the sketch step once called `faces()` on all of them.
describe("sketch with several cut shapes", () => {
  const slot = (x: number) => ({ type: "slot" as const, length: 30, width: 3, center: [x, 0] as [number, number], angle: 90, cut: true })
  const slotArea = 27 * 3 + Math.PI * 1.5 ** 2
  const plate = (xs: number[]) =>
    build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 179.6, h: 37.6 }, ...xs.map(slot)] },
      { id: "g", op: "extrude", sketch: "s", distance: 3 },
    ])

  const xs = (count: number) => Array.from({ length: count }, (_, i) => -76.5 + 17 * i)

  it.each([[1], [2], [3], [10]])("builds a plate with %i slots cut out of the sketch", (count) => {
    const r = plate(xs(count))
    expect(states(r)).toEqual(["s:ok", "g:ok"])
    expect(r.body?.volume).toBeCloseTo((179.6 * 37.6 - count * slotArea) * 3, 1)
  })

  it("draws every slot in the sketch's preview lines", () => {
    const lines = [0, 1, 2, 3].map((count) => {
      plate(xs(count))
      return k.display(0).sketch!.length
    })
    for (let i = 1; i < lines.length; i++) expect(lines[i]).toBeGreaterThan(lines[i - 1])
  })

  it("keeps a separate region beside the one with holes", () => {
    const r = build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 60, h: 20 }, { type: "circle", d: 6, center: [-15, 0], cut: true }, { type: "circle", d: 6, center: [15, 0], cut: true }, { type: "circle", d: 10, center: [0, 40] }] },
    ])
    expect(states(r)).toEqual(["s:ok"])
  })
})

describe("draft", () => {
  const t = Math.tan((3 * Math.PI) / 180)

  it("drafts a cylinder into a cone", () => {
    const r = build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 20 }] },
      { id: "e", op: "extrude", sketch: "s", distance: 20 },
      { id: "d", op: "draft", faces: { kind: "cylinder" }, angle: 3, neutral: { plane: "XY" } },
    ])
    expect(states(r)).toEqual(["s:ok", "e:ok", "d:ok"])
    const top = 10 - 20 * t
    expect(r.body?.volume).toBeCloseTo(((Math.PI * 20) / 3) * (100 + 10 * top + top * top), 1)
  })

  it("tilts a rounded outline's corners by the same angle as its flat sides", () => {
    const block = drawRoundedRectangle(40, 30, 5).sketchOnPlane("XY").extrude(20) as Shape3D
    const xy = makePlane("XY")
    const walls = new FaceFinder().not((f) => f.parallelTo(xy)).find(block)
    const out = draftFaces(block, walls, 3, xy)
    // Moved in by z·tan 3° all round at height z.
    const area = (z: number) => (40 - 2 * t * z) * (30 - 2 * t * z) - (4 - Math.PI) * (5 - t * z) ** 2
    const exact = (20 / 6) * (area(0) + 4 * area(10) + area(20))
    expect(measureShapeVolumeProperties(out).volume).toBeCloseTo(exact, 2)
    const sides = new FaceFinder().not((f) => f.parallelTo(xy)).find(out)
    const corners = sides.filter((f) => f.geomType === "CONE").map((f) => coneOf(f)!)
    expect(corners).toHaveLength(4)
    for (const c of corners) {
      expect((c.semiAngle * 180) / Math.PI).toBeCloseTo(3, 6)
      expect([c.r0, c.r1].sort()).toEqual([expect.closeTo(5 - 20 * t, 6), expect.closeTo(5, 6)])
    }
    for (const f of sides.filter((f) => f.geomType === "PLANE")) expect(f.normalAt().z).toBeCloseTo(Math.sin((3 * Math.PI) / 180), 6)
    for (const x of [block, out, xy, ...walls, ...sides]) x.delete()
  })

  it("says which selected face it couldn't draft", () => {
    const r = build([
      { id: "s", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "circle", d: 10, center: [20, 0] }] },
      { id: "ring", op: "revolve", sketch: "s", axis: "Z", angle: 360 },
      { id: "d", op: "draft", faces: { kind: "torus" }, angle: 3, neutral: { plane: "XY" } },
    ])
    expect(r.features[2].state).toBe("error")
    expect(r.features[2].message).toMatch(/拔模失败（BRepOffsetAPI_DraftAngle: 选中的第 1 个面拔不了模）/)
  })
})

describe("drafted extrusion of a sketch with holes or several regions", () => {
  const tan = Math.tan((3 * Math.PI) / 180) * 10
  // A ruled taper from a w × h rectangle to one moved in by `i` all round; a cone frustum for a hole.
  const prismoid = (w: number, h: number, i: number) => (10 / 6) * (w * h + (w - 2 * i) * (h - 2 * i) + 4 * (w - i) * (h - i))
  const frustum = (r: number, i: number) => ((Math.PI * 10) / 3) * (r * r + (r + i) ** 2 + r * (r + i))
  const hole = (x: number) => ({ type: "circle" as const, d: 6, center: [x, 0] as [number, number], cut: true })
  const drafted = (shapes: SketchShape[], draft: number) =>
    build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 60, h: 20 }, ...shapes] },
      { id: "e", op: "extrude", sketch: "s", distance: 10, draft },
    ])

  it.each([[1], [2], [3]])("tapers a plate with %i holes, the holes opening up as the outside closes in", (count) => {
    const r = drafted([hole(-15), hole(15), hole(0)].slice(0, count), 3)
    expect(states(r)).toEqual(["s:ok", "e:ok"])
    expect(r.body?.volume).toBeCloseTo(prismoid(60, 20, tan) - count * frustum(3, tan), 0)
  })

  it("leans the walls the other way with a negative draft", () => {
    const r = drafted([hole(0)], -3)
    expect(states(r)).toEqual(["s:ok", "e:ok"])
    expect(r.body?.volume).toBeCloseTo(prismoid(60, 20, -tan) - frustum(3, -tan), 0)
  })

  it("tapers separate regions, one of them with a hole", () => {
    const r = drafted([hole(0), { type: "circle", d: 10, center: [0, 40] }], 3)
    expect(states(r)).toEqual(["s:ok", "e:ok"])
    expect(r.body?.solids).toBe(2)
    expect(r.body?.volume).toBeCloseTo(prismoid(60, 20, tan) - frustum(3, tan) + frustum(5, -tan), 0)
  })

  it("cuts a tapered pocket with a boss left standing in it", () => {
    const r = build([
      { id: "b", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 80, h: 40 }] },
      { id: "box", op: "extrude", sketch: "b", distance: 20 },
      { id: "s", op: "sketch", on: { plane: "XY", offset: 20 }, shapes: [{ type: "rect", w: 60, h: 20 }, hole(0)] },
      { id: "e", op: "extrude", sketch: "s", distance: 10, draft: 3, mode: "cut", direction: "reverse" },
    ])
    expect(states(r)).toEqual(["b:ok", "box:ok", "s:ok", "e:ok"])
    expect(r.body?.volume).toBeCloseTo(80 * 40 * 20 - (prismoid(60, 20, tan) - frustum(3, tan)), 0)
  })

  it("tapers raised text", () => {
    const r = build([
      { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "text", text: "AB8", size: 10 }] },
      { id: "e", op: "extrude", sketch: "s", distance: 2, draft: 5 },
    ])
    expect(states(r)).toEqual(["s:ok", "e:ok"])
  })

  it("says the draft is too steep when it closes an outline or a hole before the far end", () => {
    const closes = (shapes: SketchShape[], distance: number, draft: number) =>
      build([{ id: "s", op: "sketch", on: { plane: "XY" }, shapes }, { id: "e", op: "extrude", sketch: "s", distance, draft }]).features[1].message
    expect(closes([{ type: "circle", d: 20 }], 100, 10)).toMatch(/拔模角太大：轮廓/)
    expect(closes([{ type: "circle", d: 20 }, { type: "circle", d: 4, cut: true }], 100, 10)).toMatch(/拔模角太大：轮廓/)
    expect(closes([{ type: "rect", w: 60, h: 60 }, { type: "circle", d: 4, cut: true }], 30, -10)).toMatch(/拔模角太大：孔/)
  })
})

describe("exports and the agent's tools", () => {
  it("writes the new forms as build123d", () => {
    const code = toBuild123d({
      params: {},
      features: [
        { id: "s", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "polyline", points: [[0, 0], { to: [5, 0], r: 1 }, { spline: [[6, 5], [5, 10]] }, [0, 10]] }] },
        { id: "r", op: "revolve", sketch: "s", axis: "Z", angle: 180, symmetric: true },
        { id: "c", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 8 }] },
        { id: "x", op: "extrude", sketch: "c", distance: 10, mode: "intersect" },
      ],
    })
    expect(code).toMatch(/Spline\(\(5, 0\), \(6, 5\), \(5, 10\)\)/)
    expect(code).toMatch(/\.rotate\(Axis\.Z, -\(180\) \/ 2\)/)
    expect(code).toMatch(/part = part & tool_x/)
    expect(code).toMatch(/round_corners\(make_face\(\[[^\n]*\]\), \[\(\(5, 0\), 1\)\]\)/)
    // An even-depth cut exports as the same intersection.
    const onto = toBuild123d({
      params: {},
      features: [
        { id: "c", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 20 }] },
        { id: "cap", op: "extrude", sketch: "c", distance: 40 },
        { id: "t", op: "sketch", on: { plane: "XZ", offset: -20 }, shapes: [{ type: "text", text: "A", size: 5 }] },
        { id: "m", op: "extrude", sketch: "t", distance: 1, mode: "cut", onto: { kind: "cylinder" } },
      ],
    })
    expect(onto).toMatch(/^plane_t = Plane\.XZ/m)
    expect(onto).toMatch(/^sk_t = plane_t \* /m)
    expect(onto).toMatch(/tool_m = extrude\(sk_t, amount=1000, both=True\) & onto_band\(.*\[0\], 1, cut=True, plane=plane_t\)$/m)
    expect(onto).toMatch(/side = \(plane\.origin - axis\.position\)\.dot\(plane\.z_dir\)/)
  })

  it("gives the new fields to the agent's tools", () => {
    const json = (tools: Record<string, { inputSchema: unknown }>) =>
      JSON.stringify(Object.fromEntries(Object.entries(tools).map(([k, t]) => [k, z.toJSONSchema(t.inputSchema as z.ZodType, { io: "input", unrepresentable: "any" })])))
    const tools = json(agentTools())
    for (const word of ['"intersect"', '"onto"', '"symmetric"', '"spline"', '"component"']) expect(tools).toContain(word)
  })
})
