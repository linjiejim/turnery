import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import type { StepGeom } from "../../kernel/dims"
import { InputError } from "../../kernel/errors"
import { disposeInfos, edgeInfos, faceInfos, outward, selectEdges } from "../../kernel/select"
import { fmt } from "../../kernel/vec"
import { many, noSolid } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const fillet: OpKernel<FeatureOf<"fillet">> = {
  body: true,

  build(f, ctx) {
    const { body } = ctx
    if (!body) throw new InputError(noSolid())
    const size = ctx.n(f.r)
    if (!(size > 0)) throw new InputError(ta("半径必须大于 0", "The radius must be greater than 0"))
    const faces = faceInfos(body, ctx.prev!.origins)
    const edges = edgeInfos(body, faces)
    try {
      const sel = selectEdges(f.edges, edges, faces, ctx.scope)
      const list = sel.map((e) => e.edge)
      const next = body.fillet(size, (e) => e.inList(list))
      const first = sel[0]
      const geom: StepGeom = { op: "edges", at: first.mid, out: outward(first, faces), count: sel.length }
      return { body: next, selected: sel.length, geom, summary: `R${fmt(size)} · ${many(sel.length, "条边", "edge")}` }
    } finally {
      disposeInfos(faces, edges)
    }
  },

  dims(f, g, { push, leader }) {
    if (g.op !== "edges") return
    push(["r"], "radius", f.r, leader(g.at, g.out), { count: g.count })
  },

  failed: (raw) => ({
    message: ta(`内核没能做出这个圆角（${raw}）`, `The kernel couldn't make this fillet (${raw})`),
    hint: ta(
      "多半是半径太大：圆角不能大于相邻面的宽度或壁厚。先试小一点的半径，或少选几条边。",
      "Most likely the radius is too big: a fillet can't be larger than the width of a neighboring face or the wall thickness. Try a smaller radius first, or select fewer edges.",
    ),
  }),
}
