// The assembly timeline's plan (studio/assembly-steps.ts), on assemblies built by the real kernel:
// which order the parts go in, which go in together, and which way each one flies in.
import { beforeAll, describe, expect, it } from "vitest"
import { fromWords, howWords, stageView } from "@/studio/assembly-stage"
import { moveStep, planAssembly, reorderComponents, sharedName, type AssemblyPlan } from "@/studio/assembly-steps"
import type { Feature, Tree } from "@/studio/dsl"
import { Kernel } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

/** A box on XY, `d` tall, from z = 0. */
const box = (w: number, h: number, d: number): Feature[] => [
  { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w, h }] },
  { id: "box", op: "extrude", sketch: "sk", distance: d },
]
/** A box open at the top: walls and floor `t` thick. */
const tray = (w: number, h: number, d: number, t: number): Feature[] => [
  ...box(w, h, d),
  { id: "in", op: "sketch", on: { plane: "XY", offset: t }, shapes: [{ type: "rect", w: w - 2 * t, h: h - 2 * t }] },
  { id: "pocket", op: "extrude", sketch: "in", distance: d, mode: "cut" },
]
const lid: Feature[] = [
  ...box(100, 60, 3),
  { id: "h", op: "hole", on: { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }, at: [[30, 0]], d: 3.4, depth: 3 },
]

const PARTS = [
  { file: "tank.turnery.json", tree: { params: {}, features: tray(100, 60, 50, 3) } },
  { file: "lid.turnery.json", tree: { params: {}, features: lid } },
  { file: "pump.turnery.json", tree: { params: {}, features: box(20, 20, 20) } },
  { file: "foot.turnery.json", tree: { params: {}, features: box(10, 10, 8) } },
  { file: "cup.turnery.json", tree: { params: {}, features: box(12, 12, 6) } },
  { file: "peg.turnery.json", tree: { params: {}, features: box(6, 6, 10) } },
]

function build(features: Feature[]) {
  const k = new Kernel()
  k.setComponents(PARTS)
  const tree: Tree = { params: {}, features }
  const rep = k.rebuild(tree)
  expect(rep.features.map((f) => f.state), JSON.stringify(rep.features.map((f) => f.message))).toEqual(features.map(() => "ok"))
  const d = k.display()
  return { k, tree, d }
}
const comp = (id: string, name: string, file: string, at: [number, number, number], more: Record<string, unknown> = {}): Feature => ({ id, op: "component", name, file, at, ...more }) as Feature
const feet = [
  comp("f1", "脚垫1", "foot.turnery.json", [-40, -20, -8]),
  comp("f2", "脚垫2", "foot.turnery.json", [40, -20, -8]),
  comp("f3", "脚垫3", "foot.turnery.json", [-40, 20, -8]),
  comp("f4", "脚垫4", "foot.turnery.json", [40, 20, -8]),
]
const names = (p: AssemblyPlan) => p.steps.map((s) => `${sharedName(s.names)}${s.count > 1 ? `×${s.count}` : ""}`)
const way = (p: AssemblyPlan, name: string) => p.steps.find((s) => sharedName(s.names) === name)!.flights.map((f) => f.dir.map((x) => Math.round(x)).join(","))

describe("the order parts go in", () => {
  it("starts from the main body, puts what is inside in before the lid over it, and the feet in together from below", () => {
    const { k, tree, d } = build([
      comp("tank", "水箱", "tank.turnery.json", [0, 0, 0]),
      comp("lid", "盖板", "lid.turnery.json", [0, 0, 50]),
      comp("pump", "水泵", "pump.turnery.json", [0, 0, 3], { intent: "把水抽到上面" }),
      ...feet,
    ])
    const plan = planAssembly(tree.features, d)!
    expect(names(plan)).toEqual(["水箱", "水泵", "盖板", "脚垫×4"])
    expect(plan.reordered).toBe(true)
    const [base, pump, cover, legs] = plan.steps
    // The first step is just there; the pump went in ahead of the lid, into the tank, from above (through the opening, not the floor).
    expect(base.flights).toEqual([])
    expect(pump).toMatchObject({ ahead: "盖板", onto: { name: "水箱", inside: true }, intent: "把水抽到上面" })
    expect(way(plan, "水泵")).toEqual(["0,0,1"])
    expect(pump.flights[0].clear).toBe(true)
    // It starts clear of the tank: its bottom above the top, and a gap more.
    expect(pump.flights[0].distance).toBeGreaterThan(47 + 12)
    expect(cover).toMatchObject({ onto: { name: "水箱", inside: false } })
    expect(cover.ahead).toBeUndefined()
    expect(way(plan, "盖板")).toEqual(["0,0,1"])
    // The feet: out of the side of the tank they are nearest, from below.
    expect(legs.ids).toEqual(["f1", "f2", "f3", "f4"])
    expect(way(plan, "脚垫")).toEqual(Array(4).fill("0,0,-1"))
    expect(plan.order).toEqual(["tank", "pump", "lid", "f1", "f2", "f3", "f4"])
    k.dispose()
  })

  it("keeps the file's order when it can go together that way", () => {
    const { k, tree, d } = build([comp("tank", "水箱", "tank.turnery.json", [0, 0, 0]), comp("pump", "水泵", "pump.turnery.json", [0, 0, 3]), comp("lid", "盖板", "lid.turnery.json", [0, 0, 50])])
    const plan = planAssembly(tree.features, d)!
    expect(plan.reordered).toBe(false)
    expect(plan.steps.some((s) => s.ahead || s.stuck)).toBe(false)
    k.dispose()
  })

  it("brings a part of the same kind forward only while that gets in nobody's way", () => {
    // Cups on the tank's floor with a peg between them in the file: the second cup joins the first.
    const open = build([
      comp("tank", "水箱", "tank.turnery.json", [0, 0, 0]),
      comp("c1", "水杯1", "cup.turnery.json", [-30, 0, 3]),
      comp("peg", "立柱", "peg.turnery.json", [0, 0, 3]),
      comp("c2", "水杯2", "cup.turnery.json", [30, 0, 3]),
    ])
    const plan = planAssembly(open.tree.features, open.d)!
    expect(names(plan)).toEqual(["水箱", "水杯×2", "立柱"])
    expect(plan.order).toEqual(["tank", "c1", "c2", "peg"])
    open.k.dispose()

    // A stack of trays with a cup in each: the second tray would close over the first cup, and the
    // second cup would be in the second tray's way. Layer by layer, as the file has it.
    const stack = build([
      comp("base", "底座", "tank.turnery.json", [0, 0, -50]),
      comp("t1", "托盘1", "tank.turnery.json", [0, 0, 0]),
      comp("c1", "水杯1", "cup.turnery.json", [0, 0, 3]),
      comp("t2", "托盘2", "tank.turnery.json", [0, 0, 50]),
      comp("c2", "水杯2", "cup.turnery.json", [0, 0, 53]),
    ])
    const layers = planAssembly(stack.tree.features, stack.d)!
    expect(names(layers)).toEqual(["底座", "托盘1", "水杯1", "托盘2", "水杯2"])
    expect(layers.reordered).toBe(false)
    stack.k.dispose()
  })

  it("flies a mated screw in along its axis, through the hole it goes in", () => {
    const { k, tree, d } = build([
      comp("tank", "水箱", "tank.turnery.json", [0, 0, 0]),
      comp("lid", "盖板", "lid.turnery.json", [0, 0, 50]),
      {
        id: "screw",
        op: "component",
        name: "螺钉",
        standard: { type: "screw", size: "M3", head: "socket", length: 10 },
        mates: [
          { type: "coaxial", face: { kind: "cylinder" }, to: { part: "盖板", face: { kind: "cylinder", radius: 1.7 } } },
          { type: "contact", face: { normal: "-Z", extreme: "-Z" }, to: { part: "盖板", face: { normal: "+Z", extreme: "+Z" } } },
        ],
      } as Feature,
    ])
    expect(d.parts?.find((p) => p.component === "screw")?.exit?.map(Math.round)).toEqual([0, 0, 1])
    const plan = planAssembly(tree.features, d)!
    expect(names(plan)).toEqual(["水箱", "盖板", "螺钉"])
    const screw = plan.steps[2]
    expect(screw.kind).toBe("standard")
    expect(screw.onto).toMatchObject({ name: "盖板" })
    expect(way(plan, "螺钉")).toEqual(["0,0,1"])
    expect(screw.flights[0].clear).toBe(true)
    k.dispose()
  })
})

describe("changing the order by hand", () => {
  it("moves a step, but not past what it would have to go through, nor ahead of what it is mated to", () => {
    const { k, tree, d } = build([comp("tank", "水箱", "tank.turnery.json", [0, 0, 0]), comp("pump", "水泵", "pump.turnery.json", [0, 0, 3]), comp("lid", "盖板", "lid.turnery.json", [0, 0, 50]), ...feet])
    const plan = planAssembly(tree.features, d)!
    expect(names(plan)).toEqual(["水箱", "水泵", "盖板", "脚垫×4"])
    // The pump after the lid: it couldn't get in.
    expect(moveStep(plan, 1, 1, tree.features, d)).toEqual({ why: "blocked", part: "水泵", by: "盖板" })
    // Nothing goes ahead of the main body.
    expect(moveStep(plan, 1, -1, tree.features, d)).toEqual({ why: "first" })
    // The feet ahead of the lid: fine.
    expect(moveStep(plan, 3, -1, tree.features, d)).toEqual({ order: ["tank", "pump", "f1", "f2", "f3", "f4", "lid"] })
    k.dispose()

    const mated = build([
      comp("tank", "水箱", "tank.turnery.json", [0, 0, 0]),
      comp("lid", "盖板", "lid.turnery.json", [0, 0, 50]),
      { id: "screw", op: "component", name: "螺钉", standard: { type: "screw", size: "M3", length: 10 }, mates: [{ type: "coaxial", face: { kind: "cylinder" }, to: { part: "盖板", face: { kind: "cylinder", radius: 1.7 } } }] } as Feature,
    ])
    const p2 = planAssembly(mated.tree.features, mated.d)!
    expect(moveStep(p2, 2, -1, mated.tree.features, mated.d)).toEqual({ why: "mated", part: "螺钉", to: "盖板" })
    mated.k.dispose()
  })

  it("doesn't put a part ahead of what it rests on", () => {
    // A cup on a peg's top: moving the cup ahead of the peg would leave it in the air.
    const { k, tree, d } = build([comp("tank", "水箱", "tank.turnery.json", [0, 0, 0]), comp("peg", "立柱", "peg.turnery.json", [0, 0, 3]), comp("cup", "水杯", "cup.turnery.json", [0, 0, 13])])
    const plan = planAssembly(tree.features, d)!
    expect(plan.needs.cup).toEqual(["peg"])
    expect(moveStep(plan, 2, -1, tree.features, d)).toEqual({ why: "rests", part: "水杯", to: "立柱" })
    k.dispose()
  })

  it("writes the order back, keeping what isn't in the timeline after the part it followed", () => {
    const tree = { params: {}, features: [comp("a", "A", "x", [0, 0, 0]), comp("b", "B", "x", [0, 0, 0]), comp("h", "H", "x", [0, 0, 0], { hidden: true }), comp("c", "C", "x", [0, 0, 0])] }
    expect(reorderComponents(tree, ["a", "c", "b"]).features.map((f) => f.id)).toEqual(["a", "c", "b", "h"])
  })
})

it("names a step of several parts by what their names share", () => {
  expect(sharedName(["种植篮 1", "种植篮 2", "种植篮 13"])).toBe("种植篮")
  expect(sharedName(["水窝扣件1L", "水窝扣件1R"])).toBe("水窝扣件")
  expect(sharedName(["提水泵 A", "提水泵 B"])).toBe("提水泵")
  expect(sharedName(["Lid", "Lip"], ", ")).toBe("Lid, Lip")
  expect(sharedName(["营养仓盖板", "加水口盖板", "侧盖板"])).toBe("营养仓盖板 等")
  expect(sharedName(["螺钉"])).toBe("螺钉")
})

describe("showing a step", () => {
  it("hides what comes later and flies the step's parts in from where they start", () => {
    const { k, tree, d } = build([comp("tank", "水箱", "tank.turnery.json", [0, 0, 0]), comp("lid", "盖板", "lid.turnery.json", [0, 0, 50]), comp("pump", "水泵", "pump.turnery.json", [0, 0, 3]), ...feet])
    const plan = planAssembly(tree.features, d)!
    const index = (name: string) => d.parts!.findIndex((p) => p.name === name)
    // Step 2, the pump, as it starts: the lid and the feet aren't there yet; the pump is up above, out of the tank.
    const start = stageView(plan, d, 1, 0)
    expect([...start.hidden].sort()).toEqual(["盖板", "脚垫1", "脚垫2", "脚垫3", "脚垫4"].map(index).sort())
    expect(start.explode).toBe(0)
    const up = plan.steps[1].flights[0].distance
    expect(start.moved?.["水泵"]).toEqual([0, 0, up])
    // In place: nothing moved.
    expect(stageView(plan, d, 1, 1).moved).toBeUndefined()
    // The first step: only the tank.
    expect(stageView(plan, d, 0, 0).hidden.size).toBe(d.parts!.length - 1)
    expect(howWords(plan.steps[0])).toBe("先放好，其余零件都装在它上面")
    expect(howWords(plan.steps[1])).toBe("从上方放进「水箱」")
    expect(howWords(plan.steps[2])).toBe("从上方装到「水箱」上")
    k.dispose()
  })

  it("says where a part comes from, straight or at a slant", () => {
    expect(fromWords([0, 0, -1])).toBe("从下方")
    expect(fromWords([0, -1, 0])).toBe("从前面")
    expect(fromWords([0, -Math.SQRT1_2, Math.SQRT1_2])).toBe("从前上方斜着")
  })
})
