import type { Shape3D } from "replicad"
import type { FeatureOf } from "../../dsl"
import type { DimSource } from "../../dim-source"
import { dimSource } from "../../dim-source"
import { ta } from "../../../lib/agent-lang"
import type { StepGeom } from "../../kernel/dims"
import { InputError } from "../../kernel/errors"
import { centerOf, copyTools } from "../../kernel/tool-body"
import { AXIS, dot, fmt, mul, sub } from "../../kernel/vec"
import { noSolid } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const circular_pattern: OpKernel<FeatureOf<"circular_pattern">> = {
  body: true,

  build(f, ctx) {
    const { n, int, body } = ctx
    if (!body) throw new InputError(noSolid())
    const sources = f.features.flatMap((id) => ctx.tools(id))
    const moves: ((s: Shape3D) => Shape3D)[] = []
    const total = f.angle !== undefined ? n(f.angle) : 360
    const c = int(f.count, 2, ta("个数", "count"))
    const stepA = total >= 360 - 1e-9 ? 360 / c : total / (c - 1)
    for (let i = 1; i < c; i++) moves.push((s) => s.rotate(stepA * i, [0, 0, 0], AXIS[f.axis]))
    const summary = `×${c} · ${fmt(total)}° · ${ta(`绕 ${f.axis} 轴`, `about the ${f.axis} axis`)}`
    return { ...copyTools(body, sources, moves, summary, ctx.warnings, ctx.quiet), geom: { op: "pattern", seed: centerOf(sources) } as StepGeom }
  },

  dims(f, g, { tree, scope, geoms, n, push, leader }) {
    if (g.op !== "pattern") return
    const axis = AXIS[f.axis]
    const seedHole = f.features.map((id) => tree.features.find((x) => x.id === id)).find((x) => x?.op === "hole")
    const hg = seedHole ? geoms.get(seedHole.id) : undefined
    const seed = hg?.op === "hole" ? hg.centers[0] : g.seed
    if (seed) {
      const foot = mul(axis, dot(seed, axis))
      const r = Math.hypot(...sub(seed, foot))
      if (r > 1e-9 && seedHole?.op === "hole" && hg?.op === "hole") {
        // The pitch circle: whichever coordinate of the seed hole carries the radius.
        const [u, v] = seedHole.at[0]
        const [pu, pv] = [n(u), n(v)]
        const k = Math.abs(pu) >= Math.abs(pv) ? 0 : 1
        const raw = k === 0 ? u : v
        const src = dimSource(raw, scope)
        const value = 2 * r
        const source: DimSource =
          src.type === "factor" && Math.abs(Math.abs(2 * src.k) - 1) < 1e-9
            ? { type: "param", name: src.name }
            : src.type === "param"
              ? { type: "factor", name: src.name, k: 2, expr: `2×${src.name}` }
              : src
        // Editable through its parameter only: the field holds a radius, the label a diameter.
        const last = push(["pcd"], "diameter", 0, { type: "circle", center: foot, normal: axis, r }, { value, source, editable: source.type === "param" || source.type === "factor" })
        const pcd = ta("节圆直径", "Pitch circle diameter")
        last.label = source.type === "param" ? (tree.paramNotes?.[source.name] ?? pcd) : pcd
      }
      const cnt = push(["count"], "count", f.count, leader(foot, axis), { words: "", count: 1 })
      cnt.text = `${n(f.count)}× ${ta("均布", "equally spaced")}${cnt.source.type === "param" ? `（${(cnt.source as { name: string }).name}）` : ""}`
    }
  },
}
