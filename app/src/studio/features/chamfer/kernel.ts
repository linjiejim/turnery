import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import type { StepGeom } from "../../kernel/dims"
import { InputError } from "../../kernel/errors"
import { disposeInfos, edgeInfos, faceInfos, outward, selectEdges } from "../../kernel/select"
import { fmt } from "../../kernel/vec"
import { many, noSolid } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const chamfer: OpKernel<FeatureOf<"chamfer">> = {
  body: true,

  build(f, ctx) {
    const { body } = ctx
    if (!body) throw new InputError(noSolid())
    const size = ctx.n(f.d)
    if (!(size > 0)) throw new InputError(ta("距离必须大于 0", "The distance must be greater than 0"))
    const faces = faceInfos(body, ctx.prev!.origins)
    const edges = edgeInfos(body, faces)
    try {
      const sel = selectEdges(f.edges, edges, faces, ctx.scope)
      const list = sel.map((e) => e.edge)
      const next = body.chamfer(size, (e) => e.inList(list))
      const first = sel[0]
      const geom: StepGeom = { op: "edges", at: first.mid, out: outward(first, faces), count: sel.length }
      return { body: next, selected: sel.length, geom, summary: `C${fmt(size)} · ${many(sel.length, "条边", "edge")}` }
    } finally {
      disposeInfos(faces, edges)
    }
  },

  dims(f, g, { push, leader }) {
    if (g.op !== "edges") return
    push(["d"], "chamfer", f.d, leader(g.at, g.out), { count: g.count })
  },

  failed: (raw) => ({
    message: ta(`内核没能做出这个倒角（${raw}）`, `The kernel couldn't make this chamfer (${raw})`),
    hint: ta("倒角距离可能超过了相邻面的宽度，试小一点。", "The chamfer distance may be larger than the width of a neighboring face. Try a smaller one."),
  }),
}
