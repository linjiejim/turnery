// GLB exports (studio/glb.ts), on models built by the real kernel and read back by three.js's own glTF
// loader: the parts, where they are, what they are made of, and what an animation needs beside them.
import * as THREE from "three"
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js"
import { beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { planAssembly } from "@/studio/assembly-steps"
import type { Feature, Tree } from "@/studio/dsl"
import { glbJson, type GlbNodeExtras } from "@/studio/glb"
import { Kernel } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"
import { memFiles } from "./mem-files"

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/work" }
const box = (w: number, h: number, d: number, z = 0): Feature[] => [
  { id: "sk", op: "sketch", on: { plane: "XY", offset: z }, shapes: [{ type: "rect", w, h }] },
  { id: "box", op: "extrude", sketch: "sk", distance: d },
]
const comp = (id: string, name: string, file: string, at: [number, number, number], more: Record<string, unknown> = {}): Feature => ({ id, op: "component", name, file, at, ...more }) as Feature

/** A tray, a pump placed in it after the lid over it, four feet, and a spare part hidden for now. */
const TREE: Tree = {
  params: {},
  features: [
    comp("tank", "水箱", "tank.turnery.json", [0, 0, 0]),
    comp("lid", "盖板", "lid.turnery.json", [0, 0, 50], { appearance: { color: "orange", finish: "clear" } }),
    comp("pump", "水泵", "pump.turnery.json", [10, 5, 3], { appearance: { color: "silver", finish: "metal" } }),
    comp("f1", "脚垫1", "foot.turnery.json", [-40, -20, -8]),
    comp("f2", "脚垫2", "foot.turnery.json", [40, 20, -8]),
    comp("spare", "备件", "foot.turnery.json", [200, 0, 0], { hidden: true }),
  ],
}
function assembly() {
  const k = new Kernel()
  k.setComponents([
    {
      file: "tank.turnery.json",
      tree: {
        params: {},
        features: [...box(100, 60, 50), { id: "in", op: "sketch", on: { plane: "XY", offset: 3 }, shapes: [{ type: "rect", w: 94, h: 54 }] }, { id: "pocket", op: "extrude", sketch: "in", distance: 50, mode: "cut" }],
        appearance: { color: "#336699" },
      },
    },
    { file: "lid.turnery.json", tree: { params: {}, features: box(100, 60, 3) } },
    { file: "pump.turnery.json", tree: { params: {}, features: [{ id: "c", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 20 }] }, { id: "cyl", op: "extrude", sketch: "c", distance: 20 }] } },
    { file: "foot.turnery.json", tree: { params: {}, features: box(10, 10, 8) } },
  ])
  expect(k.rebuild(TREE).features.map((f) => f.state)).toEqual(TREE.features.map(() => "ok"))
  return k
}
const bytesOf = async (k: Kernel) => new Uint8Array(await (await k.exportBody("glb"))!.arrayBuffer())
const read = (bytes: Uint8Array) => new GLTFLoader().parseAsync(bytes.slice().buffer, "")

/** Model (mm, Z up) → glTF (m, Y up), written out here on its own. */
const gltf = ([x, y, z]: readonly number[]) => [x / 1000, z / 1000, -y / 1000]
const near = (a: readonly number[], b: readonly number[], digits = 6) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], digits))

describe("GLB: an assembly", () => {
  it("has a node per part, named as in the STEP, each where it sits, in metres with Y up", async () => {
    const k = assembly()
    const d = k.display()
    const { scene } = await read(await bytesOf(k))
    expect(scene.children.map((o) => o.userData.name)).toEqual(k.looks().map((l) => l.name))
    // The whole: its box, turned and scaled.
    const whole = new THREE.Box3().setFromObject(scene)
    const [a, b] = d.bbox!
    near(whole.min.toArray(), [a[0] / 1000, a[2] / 1000, -b[1] / 1000])
    near(whole.max.toArray(), [b[0] / 1000, b[2] / 1000, -a[1] / 1000])
    // Each part turns about its own middle.
    scene.children.forEach((o, i) => near(o.position.toArray(), gltf(d.parts![i].center)))
    k.dispose()
  }, 60_000)

  it("carries the window's explode, and the assembly timeline's steps with where each part comes in from", async () => {
    const k = assembly()
    const d = k.display()
    const plan = planAssembly(TREE.features, d)!
    const bytes = await bytesOf(k)
    const { nodes, scenes } = glbJson(bytes)
    const extras = nodes.map((n) => n.extras!)
    extras.forEach((e, i) => near(e.explode!, gltf(d.parts![i].explode)))
    expect(extras.some((e) => e.explode!.some((x) => x !== 0))).toBe(true)
    expect(extras.map((e) => e.component)).toEqual(["tank", "lid", "pump", "f1", "f2", "spare"])

    // The pump goes in ahead of the lid that comes before it in the file.
    expect(scenes[0].extras!.steps).toEqual([
      { step: 1, name: "水箱", count: 1, nodes: [0] },
      { step: 2, name: "水泵", count: 1, nodes: [2] },
      { step: 3, name: "盖板", count: 1, nodes: [1] },
      { step: 4, name: "脚垫", count: 2, nodes: [3, 4] },
    ])
    expect(extras.map((e) => e.step)).toEqual([1, 3, 2, 4, 4, undefined])
    expect(extras[5]).toMatchObject({ hidden: true })
    expect(extras[0].enter).toBeUndefined()
    for (const s of plan.steps) for (const f of s.flights) for (const p of f.parts) near(extras[p].enter!, gltf(f.dir.map((x) => x * f.distance)))
    // Into the tank from above: up is +Y here.
    expect(extras[2].enter![1]).toBeGreaterThan(0.03)
    expect(extras[3].enter![1]).toBeLessThan(0)

    // three.js hands them over as userData.
    const { scene } = await read(bytes)
    expect(scene.children[2].userData as GlbNodeExtras).toMatchObject({ step: 2, component: "pump", explode: extras[2].explode })
    expect((scene.userData.steps as unknown[]).length).toBe(4)
    k.dispose()
  }, 60_000)

  it("writes colours as linear, metal as metal and clear see-through, one material for parts that look the same", async () => {
    const k = assembly()
    const { scene } = await read(await bytesOf(k))
    const [tank, lid, pump, foot, foot2] = scene.children.map((o) => (o as THREE.Mesh).material as THREE.MeshStandardMaterial)
    expect(tank.color.getHexString()).toBe("336699")
    expect([tank.metalness, tank.transparent]).toEqual([0, false])
    expect(lid.color.getHexString()).toBe("f39a2b")
    expect([lid.transparent, lid.opacity]).toEqual([true, 0.4])
    expect(pump.metalness).toBe(1)
    expect(pump.name).toBe("银灰 · 金属")
    expect(foot).toBe(foot2)
    expect(foot.name).toBe("未设颜色")
    k.dispose()
  }, 60_000)

  it("keeps faces facing out, with unit normals the way they face", async () => {
    const k = assembly()
    const { scene } = await read(await bytesOf(k))
    let triangles = 0
    for (const o of scene.children) {
      const { attributes, index } = (o as THREE.Mesh).geometry
      const at = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => new THREE.Vector3().fromBufferAttribute(a, index!.getX(i))
      for (let i = 0; i < index!.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((j) => at(attributes.position, i + j))
        const face = b.sub(a).cross(c.sub(a)).normalize()
        for (let j = 0; j < 3; j++) {
          const n = at(attributes.normal, i + j)
          expect(n.length()).toBeCloseTo(1, 5)
          expect(face.dot(n)).toBeGreaterThan(0.9)
        }
        triangles++
      }
    }
    expect(triangles).toBeGreaterThan(5 * 12)
    k.dispose()
  }, 60_000)
})

describe("GLB: through export", () => {
  async function engine() {
    const mem = memFiles()
    const e = new Engine({ kernel: new DirectKernel(), files: mem.files, home: "/home/jim" })
    const run = (name: string, input: unknown) => e.run(name, input, AGENT)
    expect((await run("open_part", { path: "/work/box.turnery.json", create: true })).ok).toBe(true)
    await run("sketch", { id: "sk", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 30 }] })
    await run("extrude", { id: "ex", sketch: "sk", distance: 20 })
    return { run, ...mem }
  }

  it("writes one node for a part, two with an explode after a split, neither with steps", async () => {
    const { run, disk } = await engine()
    let res = await run("export", { format: "glb" })
    expect(res.ok, res.text).toBe(true)
    expect(res.path).toBe("/work/exports/box.glb")
    let json = glbJson(disk.get("/work/exports/box.glb") as Uint8Array)
    expect(json.nodes).toHaveLength(1)
    expect(json.nodes[0].extras).toBeUndefined()
    near(json.nodes[0].translation, [0, 0.01, 0])
    expect(res.text).not.toMatch(/explode|装配/)

    await run("split", { id: "sp", by: { plane: "XY", offset: 10 }, parts: ["底壳", "上盖"] })
    res = await run("export", { path: "two.glb" })
    json = glbJson(disk.get("/work/two.glb") as Uint8Array)
    expect(json.nodes.map((n) => n.name)).toEqual(["底壳", "上盖"])
    expect(json.nodes[0].extras!.explode).toEqual([0, 0, 0])
    expect(json.nodes[1].extras!.explode![1]).toBeGreaterThanOrEqual(0.015)
    expect(json.scenes[0].extras).toBeUndefined()
    expect(res.text).toMatch(/2 个零件节点/)
  }, 60_000)

  it("says so when a picture's options are given to another format, instead of dropping them silently", async () => {
    const { run } = await engine()
    for (const format of ["glb", "step"]) {
      const res = await run("export", { format, explode: 1, hide: ["x"] })
      expect(res.ok, res.text).toBe(true)
      expect(res.text).toMatch(/explode、hide 只对 png \/ svg 生效，这次没用上/)
    }
    expect((await run("export", { format: "step" })).text).not.toMatch(/没用上/)
    expect((await run("export", { format: "svg", explode: 1 })).text).not.toMatch(/没用上/)
  }, 60_000)
})
