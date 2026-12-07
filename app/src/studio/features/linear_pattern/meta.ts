import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, Dir, Num } from "../fields"

export const linear_pattern = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("linear_pattern"),
    features: z.array(z.string()).min(1).describe(ta("要复制的加料/切除/孔特征 id", "Ids of the add / cut / hole features to copy")),
    dir: Dir,
    count: Num.describe(ta("总个数（含原来那个），≥2 的整数，可以写参数", "Total count (including the original), an integer ≥ 2; may be a parameter")),
    spacing: Num,
    dir2: Dir.optional(),
    count2: Num.optional().describe(ta("第二方向的个数", "Count in the second direction")),
    spacing2: Num.optional(),
  }),
  name: { zh: "线性阵列", en: "Linear pattern" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "把加料、切除或孔特征沿方向复制成一排（可选第二方向成阵列）。",
  en: "Copies add, cut or hole features into a row along a direction (optionally a second direction, for a grid).",
}
