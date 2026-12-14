import { booleanSolid } from "../../kernel/boolean"
import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import { InputError } from "../../kernel/errors"
import { PLANES } from "../../kernel/plane"
import { copyTools } from "../../kernel/tool-body"
import { fmt, type V3 } from "../../kernel/vec"
import { many, noSolid } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const mirror: OpKernel<FeatureOf<"mirror">> = {
  body: true,

  build(f, ctx) {
    const { n, body } = ctx
    if (!body) throw new InputError(noSolid())
    const off = f.offset !== undefined ? n(f.offset) : 0
    const origin: V3 = [0, 0, 0]
    origin[PLANES[f.plane].axis] = off
    const label = ta(`关于${PLANES[f.plane].label}${off ? `偏移 ${fmt(off)}` : ""}`, `about the ${PLANES[f.plane].en}${off ? ` offset ${fmt(off)}` : ""}`)
    if (!f.features?.length) {
      const mirrored = body.clone().mirror(f.plane, origin)
      const next = booleanSolid("add", body, mirrored)
      mirrored.delete()
      return { body: next, summary: ta(`镜像整个实体 · ${label}`, `Mirror the whole solid · ${label}`) }
    }
    const sources = f.features.flatMap((id) => ctx.tools(id))
    return copyTools(body, sources, [(s) => s.mirror(f.plane, origin)], ta(`镜像 ${f.features.length} 个特征 · ${label}`, `Mirror ${many(f.features.length, "", "feature")} · ${label}`), ctx.warnings, ctx.quiet)
  },
}
