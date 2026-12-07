import type { Shape3D } from "replicad"
import type { FeatureOf } from "../../dsl"
import { MAX_COUNT } from "../../limits"
import { ta } from "../../../lib/agent-lang"
import type { StepGeom } from "../../kernel/dims"
import { InputError } from "../../kernel/errors"
import { DIRS } from "../../kernel/select"
import { centerOf, copyTools } from "../../kernel/tool-body"
import { add, fmt, mul, type V3 } from "../../kernel/vec"
import { noSolid } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const linear_pattern: OpKernel<FeatureOf<"linear_pattern">> = {
  body: true,

  build(f, ctx) {
    const { n, int, body } = ctx
    if (!body) throw new InputError(noSolid())
    const sources = f.features.flatMap((id) => ctx.tools(id))
    const moves: ((s: Shape3D) => Shape3D)[] = []
    const v = mul(DIRS[f.dir], n(f.spacing))
    const v2 = f.dir2 && f.count2 !== undefined && f.spacing2 !== undefined ? mul(DIRS[f.dir2], n(f.spacing2)) : null
    const c1 = int(f.count, 2, ta("个数", "count"))
    const c2 = v2 ? int(f.count2!, 2, ta("第二方向的个数", "count in the second direction")) : 1
    if (c1 * c2 > MAX_COUNT) throw new InputError(ta(`两个方向一共最多 ${MAX_COUNT} 个，现在是 ${c1} × ${c2}`, `At most ${MAX_COUNT} in both directions together; it is ${c1} × ${c2}`))
    for (let i = 0; i < c1; i++)
      for (let j = 0; j < c2; j++) {
        if (i === 0 && j === 0) continue
        const t = add(mul(v, i), v2 ? mul(v2, j) : [0, 0, 0])
        moves.push((s) => s.translate(t))
      }
    const summary = `×${c1}${v2 ? ` × ${c2}` : ""} · ${ta("间距", "spacing")} ${fmt(n(f.spacing))}`
    return { ...copyTools(body, sources, moves, summary, ctx.warnings, ctx.quiet), geom: { op: "pattern", seed: centerOf(sources) } as StepGeom }
  },

  dims(f, g, { n, push, line, off }) {
    if (g.op !== "pattern" || !g.seed) return
    const step = mul(DIRS[f.dir], n(f.spacing))
    const side = Math.abs(DIRS[f.dir][2]) > 0.9 ? ([1, 0, 0] as V3) : ([0, 0, 1] as V3)
    push(["spacing"], "linear", f.spacing, line(g.seed, add(g.seed, step), mul(side, 0.6 * off)), { words: ta(`${n(f.count)}× 间距 `, `${n(f.count)}× spacing `) })
  },
}
