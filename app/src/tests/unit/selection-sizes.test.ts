// The status bar's sizes: a selected part's own-frame size is the number its own size check gives, however
// the assembly turned it; several parts are measured together in the assembly's frame.
import { beforeAll, describe, expect, it } from "vitest"
import type { Tree } from "@/studio/dsl"
import { Kernel, compileComponent } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

const block = (w: number, h: number, d: number): Tree => ({
  params: {},
  features: [
    { id: "sk", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w, h }] },
    { id: "box", op: "extrude", sketch: "sk", distance: d },
  ],
})

const assembly: Tree = {
  params: {},
  features: [
    { op: "component", id: "flat", name: "平放", file: "block.turnery.json" },
    { op: "component", id: "turned", name: "转过", file: "block.turnery.json", rotate: [{ axis: "Z", angle: 90 }], at: [100, 0, 0] },
    { op: "component", id: "tilted", name: "斜放", file: "block.turnery.json", rotate: [{ axis: "X", angle: 30 }], at: [0, 100, 0] },
  ],
}

function built(compiled: boolean) {
  const tree = block(30, 20, 10)
  const k = new Kernel()
  k.setComponents([{ file: "block.turnery.json", tree, ...(compiled ? { compiled: compileComponent({ file: "block.turnery.json", tree }) } : {}) }])
  k.rebuild(assembly)
  return k
}

describe("sizes of the selection", () => {
  let own: [number, number, number]
  let checked: string
  beforeAll(() => {
    // The part opened alone: its size and what its own `size` check reads off.
    const alone = new Kernel()
    const rep = alone.rebuild({ ...block(30, 20, 10), checks: [{ id: "size", said: "30 by 20 by 10", kind: "size", expect: [30, 20, 10] }] })
    own = rep.body!.size
    checked = rep.checks![0].actual
    alone.dispose()
  })

  for (const compiled of [true, false]) {
    it(`gives a placed part its own file's size, ${compiled ? "from the compiled box" : "by moving it back"}`, () => {
      const k = built(compiled)
      const r = k.sizes(["平放", "转过", "斜放"])!
      const by = Object.fromEntries(r.parts.map((p) => [p.name, p]))
      expect(by["平放"].own.join(" × ")).toBe(checked)
      expect(by["转过"].own.join(" × ")).toBe(checked)
      expect(by["平放"].own).toEqual(own)
      expect(by["转过"].own).toEqual(own)
      expect(by["转过"].now).toEqual([20, 30, 10])
      expect(by["斜放"].own).toEqual(own)
      // Turned about X by 30°, the box in the assembly is taller than the part itself.
      expect(by["斜放"].now[2]).toBeGreaterThan(own[2])
      k.dispose()
    })
  }

  it("measures several parts together in the assembly's frame, in model order", () => {
    const k = built(true)
    const r = k.sizes(["转过", "平放"])!
    expect(r.parts.map((p) => p.name)).toEqual(["平放", "转过"])
    // 平放 spans x in -15..15, 转过 spans x in 90..110 (turned: 20 wide), y -15..15, z 0..10.
    expect(r.total).toEqual([125, 30, 10])
    expect(r.count).toBe(3)
    k.dispose()
  })

  it("takes the whole body when no part is named, and skips names that aren't parts", () => {
    const k = built(true)
    const whole = k.sizes([])!
    expect(whole.parts).toEqual([])
    expect(whole.total[0]).toBeGreaterThan(100)
    expect(k.sizes(["没有这个"])).toBeNull()
    k.dispose()
    // A part that isn't split: one piece, its own frame is the model's.
    const single = new Kernel()
    single.rebuild(block(30, 20, 10))
    expect(single.sizes([])!.total).toEqual(own)
    expect(single.sizes(["主体"])!.parts[0]).toMatchObject({ own, now: own })
    single.dispose()
  })

  it("leaves the assembly's shapes alone: asking twice, then measuring and showing still work", () => {
    // A standard washer is placed without any move, the case where the part's body is its own "home".
    const k = new Kernel()
    k.setComponents([])
    k.rebuild({ params: {}, features: [{ op: "component", id: "w", name: "垫圈", standard: { type: "washer", size: "M3" } }] } as Tree)
    const first = k.sizes(["垫圈"])!
    expect(k.sizes(["垫圈"])).toEqual(first)
    expect(() => k.display()).not.toThrow()
    expect(() => k.measure([{ kind: "part", name: "垫圈" }])).not.toThrow()
    k.dispose()

    const turned = built(false)
    turned.sizes(["转过", "斜放"])
    turned.sizes(["转过", "斜放"])
    expect(() => turned.display()).not.toThrow()
    expect(turned.sizes(["转过"])!.parts[0].now).toEqual([20, 30, 10])
    turned.dispose()
  })

  it("keeps a part's own file size through a sub-assembly that turned it", () => {
    const sub: Tree = { params: {}, features: [{ op: "component", id: "in", name: "里面", file: "block.turnery.json", rotate: [{ axis: "Z", angle: 90 }] }] }
    const top: Tree = { params: {}, features: [{ op: "component", id: "out", name: "外面", file: "sub.turnery-asm.json", at: [0, 0, 50] }] }
    for (const compiled of [true, false, "old"] as const) {
      // Built components are cached by content, so each variant gets a box of its own.
      const [w, h] = compiled === true ? [30, 20] : compiled === false ? [31, 21] : [32, 22]
      const tree = block(w, h, 10)
      const blockSrc = { file: "block.turnery.json", tree, ...(compiled ? { compiled: compileComponent({ file: "block.turnery.json", tree }) } : {}) }
      const inner = { file: "sub.turnery-asm.json", tree: sub, components: [blockSrc] }
      let c = compiled ? compileComponent(inner) : undefined
      // A cache entry from before `own` existed: the sub-assembly's frame is all it can give.
      if (compiled === "old" && c) c = { ...c, parts: c.parts.map(({ own: _o, ...rest }) => (void _o, rest)) }
      const k = new Kernel()
      // Compiling cached the sub-assembly's build under its key; a different key makes the old entry the one used.
      const legacy = structuredClone(sub)
      // Unused params no longer affect geometry keys. An explicit zero offset does.
      Object.assign(legacy.features[0], { at: [0, 0, 0] })
      const src = compiled === "old" ? { ...inner, tree: legacy } : inner
      k.setComponents([c ? { ...src, compiled: c } : src])
      k.rebuild(top)
      const r = k.sizes(["外面"])!
      expect(r.parts[0].now).toEqual([h, w, 10])
      expect(r.parts[0].own).toEqual(compiled === "old" ? [h, w, 10] : [w, h, 10])
      k.dispose()
    }
  })
})
