import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, Mode } from "../fields"

export const loft = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("loft"),
    sketches: z
      .array(z.string())
      .min(2)
      .describe(
        ta(
          "按顺序连接的草图（每个只能有一个闭合轮廓，通常画在一组平行的偏移平面上）",
          "Sketches joined in order (each with exactly one closed profile, usually on a set of parallel offset planes)",
        ),
      ),
    ruled: z.boolean().optional().describe(ta("true = 截面之间用直纹面（棱角分明），缺省光滑过渡", "true = ruled surfaces between the profiles (sharp edges); default is a smooth transition")),
    mode: Mode,
  }),
  name: { zh: "放样", en: "Loft" },
  tool: true,
  adds: (f) => (f.mode ?? "add") === "add",
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "放样：在两个以上的截面草图之间生成过渡实体（例如方变圆、键帽）。截面画在平行的偏移平面上。",
  en: "Loft: makes a solid that blends between two or more profile sketches (e.g. square to round, a keycap). Draw the profiles on parallel offset planes.",
}
