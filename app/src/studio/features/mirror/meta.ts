import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, Num, PlaneName } from "../fields"

export const mirror = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("mirror"),
    plane: PlaneName,
    offset: Num.optional(),
    features: z.array(z.string()).optional().describe(ta("要镜像的加料/切除/孔特征；缺省镜像整个实体", "Add / cut / hole features to mirror; by default the whole solid is mirrored")),
  }),
  name: { zh: "镜像", en: "Mirror" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "关于基准面镜像：给 features 时镜像这些特征，不给时镜像整个实体并合并。",
  en: "Mirrors about a datum plane: with features, mirrors those features; without, mirrors the whole solid and merges it.",
}
