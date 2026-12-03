// The exploded view (kernel/explode.ts): parts come apart along their mates, carried by what they sit on.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext, LookRequest } from "@/desktop/core/protocol"
import type { Tree } from "@/studio/dsl"
import { Kernel } from "@/studio/kernel/build"
import { explodeVectors, GAP, MIN_GAP, type Box, type ExplodeHint, type ExplodePart, type V3 } from "@/studio/kernel/explode"
import { initNodeKernel } from "@/studio/kernel/node"
import { memFiles } from "./mem-files"

const part = (name: string, box: Box, hint?: ExplodeHint, volume?: number): ExplodePart => ({
  name,
  box,
  base: [0, 0, 0],
  moves: true,
  hint,
  volume: () => volume ?? (box[1][0] - box[0][0]) * (box[1][1] - box[0][1]) * (box[1][2] - box[0][2]),
})
const round = (v: V3) => v.map((x) => Math.round(x * 1000) / 1000 + 0)
const UP: V3 = [0, 0, 1]

describe("explode directions as box math", () => {
  // A 240 × 110 × 100 tank, a 3 mm lid inside its rim, a pot hanging through the lid, a cap on the lid.
  const tank = part("tank", [[-120, -55, 0], [120, 55, 100]])
  const lid = part("lid", [[-118, -53, 97], [118, 53, 100]], { parent: "tank", dir: UP })
  const height = 103 // the pot's rim stands 3 above the lid
  const gap = Math.max(MIN_GAP, GAP * height)

  it("lifts a lid off its ledge by what it takes to clear the rim plus the gap; the tank stays", () => {
    const [t, l] = explodeVectors([tank, lid, part("pot", [[-25, -25, 43], [25, 25, 103]], { parent: "lid", dir: UP })])
    expect(t).toEqual([0, 0, 0])
    expect(round(l)).toEqual(round([0, 0, 3 + gap]))
  })

  it("carries a pot with the lid and then clears the lid: it rises further than the lid", () => {
    const pot = part("pot", [[-25, -25, 43], [25, 25, 103]], { parent: "lid", dir: UP })
    const [, l, p] = explodeVectors([tank, lid, pot])
    expect(round(p)).toEqual(round([0, 0, l[2] + (100 - 43) + gap]))
  })

  it("takes a coaxial pot with nothing across its axis out of the top: it can't go down through the tank", () => {
    // Against the lid alone it sticks out further below; against the lid on the tank, only above.
    const pot = part("pot", [[-25, -25, 43], [25, 25, 103]], { parent: "lid", axis: [0, 0, -1] })
    const [, , p] = explodeVectors([tank, lid, pot])
    expect(p[2]).toBeGreaterThan(0)
    expect(Math.abs(p[0]) + Math.abs(p[1])).toBe(0)
  })

  it("moves copies of one component apart, each from its own place, and the parts of one copy as one", () => {
    const pots = [-80, 0, 80].map((x, i) => part(`pot#${i + 1}`, [[x - 25, -25, 43], [x + 25, 25, 103]], { parent: "lid", dir: UP, group: `pots#${i}` }))
    const out = explodeVectors([tank, lid, ...pots])
    expect(new Set(out.slice(2).map((v) => JSON.stringify(round(v)))).size).toBe(1)
    // A subassembly (a pot with a sponge in it) goes along its mate as one: the pot as a lone pot would, and
    // the sponge, which has no mate of its own, out of the pot's nearest side, the top, on top of that.
    const sponge = part("pot#4/sponge", [[-10, -10, 60], [10, 10, 100]], { parent: "lid", dir: UP, group: "pots#3" })
    const shell = part("pot#4/shell", [[-25, -25, 43], [25, 25, 103]], { parent: "lid", dir: UP, group: "pots#3" })
    const [, , a, b] = explodeVectors([tank, lid, sponge, shell])
    const alone = explodeVectors([tank, lid, part("pot", [[-25, -25, 43], [25, 25, 103]], { parent: "lid", dir: UP })])[2]
    expect(b).toEqual(alone)
    expect(round(a)).toEqual(round([0, 0, b[2] + (103 - 60) + Math.max(MIN_GAP, GAP * 60)]))
  })

  it("takes apart the pieces of a lone component with no mates (a STEP model): its biggest piece stays", () => {
    const step = (name: string, box: Box) => part(name, box, { group: "model#0" })
    const [base, cover, knob] = explodeVectors([step("model/base", [[0, 0, 0], [100, 60, 20]]), step("model/cover", [[0, 0, 20], [100, 60, 23]]), step("model/knob", [[40, -5, 5], [50, 0, 15]])])
    expect(base).toEqual([0, 0, 0])
    expect(cover[2]).toBeGreaterThan(0)
    expect(cover[0] + cover[1]).toBe(0)
    expect(knob[1]).toBeLessThan(0)
    expect(knob[0] + knob[2]).toBe(0)
  })

  it("sends a part with no mates out through the nearest side of the biggest part, not off on a diagonal", () => {
    // A window insert in the front wall, near the right-hand end.
    const insert = part("insert", [[92, -55, 15], [100, -51.4, 85]])
    const [, v] = explodeVectors([tank, insert])
    expect(v[1]).toBeLessThan(0)
    expect(v[0]).toBe(0)
    expect(v[2]).toBe(0)
    // Clear of the front wall (3.6 mm) plus the gap across the tank's depth.
    expect(v[1]).toBeCloseTo(-(3.6 + Math.max(MIN_GAP, GAP * 110)), 6)
  })

  it("goes the way written on the component, with what it is mated to", () => {
    const insert = part("insert", [[92, -55, 15], [100, -51.4, 85]], { parent: "tank", dir: [0, 0, 1] })
    const [, v] = explodeVectors([tank, insert])
    // Up out of the wall it sits in: from its bottom (15) to the tank's top (100), plus the gap.
    expect(round(v)).toEqual(round([0, 0, 85 + Math.max(MIN_GAP, GAP * 100)]))
  })

  it("keeps a split's own explode and adds the carry to it", () => {
    const lower: ExplodePart = { ...part("base", [[0, 0, 0], [10, 10, 5]]), moves: false }
    const upper: ExplodePart = { ...part("top", [[0, 0, 5], [10, 10, 10]]), moves: false, base: [0, 0, 8] }
    const knob = part("knob", [[4, 4, 10], [6, 6, 12]], { parent: "top", dir: UP })
    const [a, b, c] = explodeVectors([lower, upper, knob])
    expect(a).toEqual([0, 0, 0])
    expect(b).toEqual([0, 0, 8])
    expect(c[2]).toBeCloseTo(8 + MIN_GAP, 6)
  })
})

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const prism = (id: string, w: number, h: number, d: number, z = 0): Tree["features"] => [
  { id: `${id}s`, op: "sketch", on: { plane: "XY", offset: z }, shapes: [{ type: "rect", w, h }] },
  { id, op: "extrude", sketch: `${id}s`, distance: d },
]

/** A box open at the top, a lid on its rim with two holes, a pin in each, a plate on the front. */
function enclosure(extra: Tree["features"] = []) {
  const k = new Kernel()
  k.setComponents([
    { file: "box.turnery.json", tree: { params: {}, features: [...prism("e", 80, 50, 30), { id: "sh", op: "shell", open: { normal: "+Z", extreme: "+Z" }, t: 2 }] } },
    {
      file: "lid.turnery.json",
      tree: { params: {}, features: [...prism("e", 80, 50, 3), { id: "h", op: "hole", on: { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }, at: [[20, 0], [-20, 0]], d: 4 }] },
    },
    // A shank ⌀3.8 × 15 with a ⌀7 × 2 head on top.
    {
      file: "pin.turnery.json",
      tree: {
        params: {},
        features: [
          { id: "ss", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 3.8 }] },
          { id: "s", op: "extrude", sketch: "ss", distance: 15 },
          { id: "hs", op: "sketch", on: { plane: "XY", offset: 15 }, shapes: [{ type: "circle", d: 7 }] },
          { id: "h", op: "extrude", sketch: "hs", distance: 2 },
        ],
      },
    },
    { file: "plate.turnery.json", tree: { params: {}, features: prism("e", 10, 1, 10) } },
  ])
  const tree: Tree = {
    params: {},
    features: [
      { id: "box", op: "component", name: "Box", file: "box.turnery.json" },
      { id: "lid", op: "component", name: "Lid", file: "lid.turnery.json", mates: [{ type: "contact", face: { normal: "-Z" }, to: { part: "Box", face: { normal: "+Z", extreme: "+Z" } } }] },
      // Head down on the lid: out the way the head faces.
      {
        id: "pin",
        op: "component",
        name: "Pin",
        file: "pin.turnery.json",
        mates: [
          { type: "coaxial", face: { kind: "cylinder", radius: 1.9 }, to: { part: "Lid", face: { kind: "cylinder", radius: 2, near: [20, 0, 31] } } },
          { type: "contact", face: { normal: "-Z", at: { axis: "Z", value: 15 } }, to: { part: "Lid", face: { normal: "+Z", extreme: "+Z" } } },
        ],
      },
      // On its axis only, its head held 7 above the lid by `at`: out of the end that sticks out of the lid on the box.
      {
        id: "peg",
        op: "component",
        name: "Peg",
        file: "pin.turnery.json",
        at: [0, 0, 25],
        mates: [{ type: "coaxial", face: { kind: "cylinder", radius: 1.9 }, to: { part: "Lid", face: { kind: "cylinder", radius: 2, near: [-20, 0, 31] } } }],
      },
      // No mates: on the outside of the front wall.
      { id: "plate", op: "component", name: "Plate", file: "plate.turnery.json", at: [20, -25.5, 10] },
      ...extra,
    ],
  }
  const rep = k.rebuild(tree)
  expect(rep.features.map((f) => [f.id, f.state, f.message ?? ""])).toEqual(tree.features.map((f) => [f.id, "ok", ""]))
  const d = k.display()
  const at = Object.fromEntries(d.parts!.map((p) => [p.name, p.explode]))
  k.dispose()
  return at
}

const along = (v: V3, axis: 0 | 1 | 2) => {
  const off = v.filter((_, i) => i !== axis).reduce((s, x) => s + Math.abs(x), 0)
  return off < 1e-6 ? v[axis] : NaN
}

describe("explode directions in an assembly", () => {
  it("lifts the lid straight up, the pins further up with it, and the plate out of the front", () => {
    const at = enclosure()
    expect(at.Box).toEqual([0, 0, 0])
    const lid = along(at.Lid, 2)
    expect(lid).toBeGreaterThan(0)
    // Pin: coaxial plus its head on the lid. Peg: coaxial only, standing in the hole from above.
    expect(along(at.Pin, 2)).toBeGreaterThan(lid)
    expect(along(at.Peg, 2)).toBeGreaterThan(lid)
    // The pin clears the lid it went through (15 mm shank in a 3 mm lid) on top of the lid's own move.
    expect(along(at.Pin, 2) - lid).toBeGreaterThan(15)
    expect(along(at.Plate, 1)).toBeLessThan(0)
  }, 120_000)

  it("goes the way written as explode on the component", () => {
    const at = enclosure([{ id: "tag", op: "component", name: "Tag", file: "plate.turnery.json", at: [-20, -25.5, 10], explode: "+X" }])
    expect(along(at.Tag, 0)).toBeGreaterThan(0)
    expect(along(at.Plate, 1)).toBeLessThan(0)
  }, 120_000)
})

describe("look pulls parts apart like export and the window", () => {
  it("hands the window the same explode as export, says so, and adds no close-up of the parts put together", async () => {
    const mem = memFiles()
    const looks: LookRequest[] = []
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files, screen: () => ({ look: async (req) => (looks.push(req), ["data:image/png;base64,"]) }) })
    const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/work" }
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    const shell: Tree = { params: {}, features: [...prism("e", 40, 30, 20), { id: "sp", op: "split", by: { plane: "XY", offset: 12 }, parts: ["底壳", "上盖"] }] }
    await mem.files.write("/work/shell.turnery.json", JSON.stringify(shell))
    expect((await run("open_part", { path: "shell.turnery.json" })).ok).toBe(true)
    // The split is the last (and a big) change; still no close-up while the parts are apart.
    const look = await run("look", { views: ["iso"], explode: 0.5 })
    expect(look.ok, look.text).toBe(true)
    expect(look.text).toMatch(/爆炸 50%/)
    expect(looks.at(-1)).toMatchObject({ explode: 0.5 })
    expect(looks.at(-1)!.shots).toHaveLength(1)
    const png = await run("export", { path: "out.png", explode: 0.5 })
    expect(png.ok, png.text).toBe(true)
    expect(looks.at(-1)!.figure).toMatchObject({ explode: 0.5 })
    // Put together: nothing about explode goes to the window.
    await run("look", { views: ["iso"] })
    expect(looks.at(-1)!.explode).toBeUndefined()
  }, 120_000)
})
