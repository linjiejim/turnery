import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Axis, Base, Num } from "../fields"

export const circular_pattern = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("circular_pattern"),
    features: z.array(z.string()).min(1),
    axis: Axis.describe(ta("绕过原点的这根轴", "About this axis through the origin")),
    count: Num.describe(ta("总个数（含原来那个），≥2 的整数，可以写参数", "Total count (including the original), an integer ≥ 2; may be a parameter")),
    angle: Num.optional().describe(ta("总角度，缺省 360（等分整圈）", "Total angle; default 360 (evenly around the full circle)")),
  }),
  name: { zh: "圆周阵列", en: "Circular pattern" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "把加料、切除或孔特征绕过原点的坐标轴等分复制一圈（或指定总角度）。",
  en: "Copies add, cut or hole features evenly around a coordinate axis through the origin, over a full circle (or a given total angle).",
}
