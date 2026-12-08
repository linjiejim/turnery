// 3D-printing checks: overhang, minimum wall, bed contact.
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { initNodeKernel } from "@/studio/kernel/node"
import { memFiles } from "./mem-files"

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/work" }

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

async function part() {
  const engine = new Engine({ kernel: new DirectKernel(), files: memFiles().files })
  const run = async (name: string, input: unknown) => {
    const r = await engine.run(name, input, AGENT)
    if (name !== "check") expect(r.ok, `${name}: ${r.text}`).toBe(true)
    return r
  }
  await run("open_part", { path: "p", create: true })
  return run
}

const PRINT = [
  { id: "oh", said: "不加支撑能打", kind: "overhang" },
  { id: "bed", said: "底面贴平台", kind: "bed", min: 300 },
]

describe("turnery: printability checks", () => {
  it("a cube prints as it stands; a T needs support under its arms, and none upside down", async () => {
    const run = await part()
    await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 20 }] })
    await run("extrude", { id: "stem", sketch: "s", distance: 20 })
    let res = await run("check", { items: PRINT })
    expect(res.text).toMatch(/✓ oh[^\n]*不需要支撑/)
    expect(res.text).toMatch(/✓ bed[^\n]*贴在平台上 400 mm²/)

    // A 40 × 20 slab on top: 10 mm sticks out on either side, 2 × 10 × 20 = 400 mm² facing down.
    await run("sketch", { id: "s2", on: { plane: "XY", offset: 20 }, shapes: [{ type: "rect", w: 40, h: 20 }] })
    await run("extrude", { id: "arms", sketch: "s2", distance: 5 })
    res = await run("check", {})
    expect(res.ok).toBe(true)
    expect(res.text).toMatch(/✗ oh[^\n]*需要支撑 400 mm²（最大 90°/)

    res = await run("check", { items: [{ id: "flip", said: "倒过来打", kind: "overhang", up: "-Z" }, { id: "bed2", said: "倒过来贴平台", kind: "bed", up: "-Z" }] })
    expect(res.text).toMatch(/✓ flip[^\n]*不需要支撑/)
    expect(res.text).toMatch(/✓ bed2[^\n]*贴在平台上 800 mm²/)
  }, 60_000)

  it("a 45° chamfer under the arms prints; the limit can be made stricter", async () => {
    const run = await part()
    // The T's profile drawn on XZ with 45° undersides, pulled along Y.
    await run("sketch", { id: "s", on: { plane: "XZ" }, shapes: [{ type: "polyline", points: [[-10, 0], [10, 0], [10, 10], [20, 20], [20, 25], [-20, 25], [-20, 20], [-10, 10]] }] })
    await run("extrude", { id: "t", sketch: "s", distance: 20 })
    const res = await run("check", { items: [{ id: "oh", said: "45° 能打", kind: "overhang" }, { id: "strict", said: "只允许 30°", kind: "overhang", max: 30 }] })
    expect(res.text).toMatch(/✓ oh/)
    expect(res.text).toMatch(/✗ strict[^\n]*最大 45°/)
  }, 60_000)

  it("a 90° countersink printed mouth down needs no support; a 120° one does", async () => {
    const run = await part()
    await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 20 }] })
    await run("extrude", { id: "plate", sketch: "s", distance: 4 })
    // Flipped over (the top on the bed), the countersinks open downward: their cones are the only slopes facing down.
    // Their mesh facets tilt more than the cone (45.7° for M3); the surface itself is at 45°.
    const top = { plane: "XY", face: { normal: "+Z", extreme: "+Z" } }
    await run("hole", { id: "m3", on: top, at: [[-12, 0], [12, 0]], standard: { size: "M3", head: "csink" } })
    const FLIPPED = [{ id: "oh", said: "翻过来打不要支撑", kind: "overhang", up: "-Z" }]
    let res = await run("check", { items: FLIPPED })
    expect(res.text).toMatch(/✓ oh[^\n]*不需要支撑/)
    // A 120° countersink is a 60° overhang: still flagged.
    await run("hole", { id: "wide", on: top, at: [[0, 0]], d: 3.4, csink: { d: 9, angle: 120 } })
    res = await run("check", { items: FLIPPED })
    expect(res.text).toMatch(/✗ oh[^\n]*需要支撑[^\n]*最大 60°/)
  })

  it("says whether each part fits the printer: turned 90° if that helps, never too tall", async () => {
    const run = await part()
    await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 200, h: 40 }] })
    await run("extrude", { id: "bar", sketch: "s", distance: 30 })
    const bed = (id: string, fits: number[], more: object = {}) => ({ id, said: id, kind: "bed", fits, ...more })
    let res = await run("check", { items: [bed("roomy", [256, 256, 256]), bed("turned", [100, 256]), bed("small", [100, 150]), bed("low", [256, 256, 20]), bed("side", [256, 256, 150], { up: "+X" })] })
    expect(res.text).toMatch(/✓ roomy[^\n]*放得进 256 × 256 × 256[^\n]*贴在平台上 8000 mm²；占地 200 × 40，高 30/)
    expect(res.text).toMatch(/✓ turned[^\n]*占地 200 × 40，高 30（转 90° 放得下）/)
    expect(res.text).toMatch(/✗ small[^\n]*占地 200 × 40，高 30，放不进 100 × 150/)
    expect(res.text).toMatch(/✗ low[^\n]*高 30，放不进 256 × 256 × 20/)
    // Stood on its end, the bar is 200 tall: across the bed it's 40 × 30.
    expect(res.text).toMatch(/✗ side[^\n]*贴在平台上 1200 mm²；占地 40 × 30，高 200，放不进 256 × 256 × 150/)

    // Two parts, each printed on its own: the one that doesn't fit is named, else the largest.
    await run("split", { id: "sp", by: { plane: "YZ", offset: 50 }, parts: ["长", "短"] })
    res = await run("check", { items: [bed("both", [256, 256]), bed("one", [120, 120], { min: 10 })] })
    expect(res.text).toMatch(/✓ both[^\n]*最大的「长」占地 150 × 40，高 30/)
    expect(res.text).toMatch(/✗ one[^\n]*贴平台的面积 ≥ 10 mm²，放得进 120 × 120[^\n]*「长」占地 150 × 40，高 30，放不进 120 × 120/)
  }, 60_000)

  it("finds the thinnest wall, per part, and says which part", async () => {
    const run = await part()
    await run("set_params", { set: { t: 2 } })
    await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 30 }] })
    await run("extrude", { id: "body", sketch: "s", distance: 20 })
    await run("shell", { id: "sh", open: { normal: "+Z", extreme: "+Z" }, t: "t" })
    let res = await run("check", { items: [{ id: "wall", said: "壁不薄于 0.8", kind: "min_wall", min: 0.8 }] })
    expect(res.text).toMatch(/✓ wall[^\n]*没有比 0.8 mm 更薄的地方/)
    await run("set_params", { set: { t: 0.6 } })
    res = await run("check", {})
    expect(res.text).toMatch(/✗ wall[^\n]*最薄 0.6 mm/)

    await run("set_params", { set: { t: 2 } })
    await run("split", { id: "sp", by: { plane: "XY", offset: 10 }, parts: ["下", "上"] })
    res = await run("check", { items: [{ id: "oh", said: "上半能打", kind: "overhang", part: "上" }, { id: "nope", said: "没有的零件", kind: "bed", part: "盖" }] })
    // The upper ring stands on its own cut face: nothing hangs.
    expect(res.text).toMatch(/✓ oh/)
    expect(res.text).toMatch(/\? nope[^\n]*没有叫「盖」的零件（有：下、上）/)
  }, 60_000)
})

describe("turnery: thin walls on curved faces", () => {
  it("finds a thin wall next to a small hole", async () => {
    const run = await part()
    await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 20 }] })
    await run("extrude", { id: "body", sketch: "s", distance: 10 })
    // ⌀1.2 through the block, its side 0.3 inside the +X wall.
    await run("hole", { id: "h", on: { plane: "XY", offset: 10 }, at: [[9.1, 0]], d: 1.2, through: true })
    const res = await run("check", { items: [{ id: "wall", said: "壁不薄于 0.8", kind: "min_wall", min: 0.8 }] })
    expect(res.text).toMatch(/✗ wall[^\n]*最薄 0.3 mm/)
  }, 60_000)
})

describe("turnery: 3MF export", () => {
  it("writes one object per part, in millimetres, that unzips to a valid model", async () => {
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    await run("open_part", { path: "p", create: true })
    await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 10 }] })
    await run("extrude", { id: "e", sketch: "s", distance: 8 })
    await run("split", { id: "sp", by: { plane: "XY", offset: 4 }, parts: ["下", "上"] })
    const res = await run("export", { path: "out/p.3mf" })
    expect(res.ok, res.text).toBe(true)
    const bytes = (await mem.files.readBytes("/work/out/p.3mf"))!
    const text = new TextDecoder().decode(bytes)
    // Stored, not deflated: the XML is readable in place.
    expect(text.startsWith("PK")).toBe(true)
    for (const name of ["[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model"]) expect(text).toContain(name)
    expect(text).toContain('unit="millimeter"')
    expect(text.match(/<object /g)?.length).toBe(2)
    expect(text).toContain('name="下"')
    expect(text.match(/<item /g)?.length).toBe(2)
    // A box half: 8 corners, 12 triangles, every index inside the vertex list.
    const first = text.slice(text.indexOf("<object "), text.indexOf("</object>"))
    const nv = first.match(/<vertex /g)!.length
    expect(first.match(/<triangle /g)!.length).toBe(12)
    for (const m of first.matchAll(/v[123]="(\d+)"/g)) expect(Number(m[1])).toBeLessThan(nv)
    const zs = [...first.matchAll(/ z="([\d.-]+)"/g)].map((m) => Number(m[1]))
    expect(Math.min(...zs)).toBe(0)
    expect(Math.max(...zs)).toBe(4)
  }, 60_000)

  it("shares the vertices where faces meet, so every edge joins exactly two triangles", async () => {
    // Each face used to bring its own copy of its corners: strict 3MF checks then saw every edge
    // between two faces as an open (non-manifold) edge.
    const mem = memFiles()
    const engine = new Engine({ kernel: new DirectKernel(), files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    await run("open_part", { path: "p", create: true })
    await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 10 }] })
    await run("extrude", { id: "e", sketch: "s", distance: 8 })
    await run("sketch", { id: "c", on: { plane: "XY", offset: 8 }, shapes: [{ type: "circle", d: 6 }] })
    await run("extrude", { id: "boss", sketch: "c", distance: 5 })
    await run("sketch", { id: "b", on: { plane: "XZ" }, shapes: [{ type: "polyline", points: [[0, 10.5], { to: [0, 15.5], via: [2.5, 13] }] }] })
    await run("revolve", { id: "knob", sketch: "b", axis: "Z" })
    expect((await run("export", { path: "out/p.3mf" })).ok).toBe(true)
    const text = new TextDecoder().decode((await mem.files.readBytes("/work/out/p.3mf"))!)
    const mesh = text.slice(text.indexOf("<mesh>"), text.indexOf("</mesh>"))
    const vertices = [...mesh.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)].map((m) => `${m[1]},${m[2]},${m[3]}`)
    expect(new Set(vertices).size).toBe(vertices.length)
    const directed = new Map<string, number>()
    let triangles = 0
    for (const m of mesh.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)) {
      const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])]
      expect(new Set([a, b, c]).size, "a triangle with two corners on one vertex").toBe(3)
      for (const [p, q] of [[a, b], [b, c], [c, a]]) directed.set(`${p}>${q}`, (directed.get(`${p}>${q}`) ?? 0) + 1)
      triangles++
    }
    expect(triangles).toBeGreaterThan(100)
    // Closed and consistently wound: each edge once each way.
    for (const [edge, n] of directed) {
      expect(n, edge).toBe(1)
      expect(directed.get(edge.split(">").reverse().join(">")), `${edge} has no triangle on its other side`).toBe(1)
    }
  }, 60_000)
})
