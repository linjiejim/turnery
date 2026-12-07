import type { Shape3D } from "replicad"
import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import { InputError } from "../../kernel/errors"
import { sketchOn } from "../../kernel/plane"
import { regionOf } from "../../kernel/sketch"
import { applyTool } from "../../kernel/tool-body"
import { many } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const loft: OpKernel<FeatureOf<"loft">> = {
  body: true,

  build(f, ctx) {
    const sketches = f.sketches.map((id) => {
      const src = ctx.sketch(id)
      const { plane } = src
      const drawing = regionOf(src, id)
      const sk = sketchOn(drawing.clone(), plane)
      if (!("wire" in sk)) throw new InputError(ta(`放样的草图「${id}」有多个轮廓：每个截面只能是一个闭合轮廓`, `Loft sketch “${id}” has more than one profile: each section must be a single closed profile`))
      return sk
    })
    const [first, ...rest] = sketches
    const tool = (first as unknown as { loftWith: (o: unknown[], c: unknown) => Shape3D }).loftWith(rest, { ruled: f.ruled ?? false })
    const mode = f.mode ?? "add"
    const next = applyTool(ctx.body, tool, mode, ctx.warnings, ctx.quiet)
    return { body: next, tools: [{ tool, mode }], summary: ta(`${mode === "cut" ? "放样切除" : "放样"} · ${f.sketches.length} 个截面${f.ruled ? " · 直纹" : ""}`, `${mode === "cut" ? "Loft cut" : "Loft"} · ${many(f.sketches.length, "", "section")}${f.ruled ? " · ruled" : ""}`) }
  },

  failed: (raw) => ({
    message: ta(`放样失败（${raw}）`, `Loft failed (${raw})`),
    hint: ta("各截面要在不同的平行平面上，轮廓的段数和走向尽量一致。", "Each profile must be on a different parallel plane. Keep the profiles' segment counts and directions as alike as you can."),
  }),
}
