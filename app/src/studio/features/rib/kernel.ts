import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import type { StepGeom } from "../../kernel/dims"
import { InputError } from "../../kernel/errors"
import { ribTool } from "../../kernel/features2"
import { frameOf } from "../../kernel/plane"
import { applyTool, bigLength } from "../../kernel/tool-body"
import { add, fmt, mul } from "../../kernel/vec"
import type { OpKernel } from "../kernel"

export const rib: OpKernel<FeatureOf<"rib">> = {
  body: true,

  build(f, ctx) {
    const { n, body } = ctx
    if (!body) throw new InputError(ta("还没有实体，筋要长在实体上", "No solid yet: a rib grows on a solid"))
    const sk = ctx.sketch(f.sketch)
    if (sk.drawing || sk.paths.length !== 1) throw new InputError(ta("筋的草图只能有一条开放的线（path）", "A rib's sketch can have only one open line (path)"))
    const tool = ribTool(body, sk.paths[0], frameOf(sk.plane), n(f.t), 2 * bigLength(body), !!f.flip)
    const next = applyTool(body, tool, "add", ctx.warnings, ctx.quiet)
    const pts = sk.paths[0]
    const mid = pts[Math.floor(pts.length / 2)]
    const geom: StepGeom = { op: "faces", at: add(sk.plane.origin, add(mul(sk.plane.x, mid[0]), mul(sk.plane.y, mid[1]))), out: sk.plane.normal }
    return { body: next, tools: [{ tool, mode: "add" }], geom, summary: ta(`筋 厚 ${fmt(n(f.t))}`, `Rib ${fmt(n(f.t))} thick`) }
  },

  dims(f, g, { push, leader }) {
    if (g.op !== "faces") return
    push(["t"], "callout", f.t, leader(g.at, g.out), { words: ta("筋厚 ", "Rib ") })
  },
}
