import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, Num } from "../fields"

export const rib = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("rib"),
    sketch: z
      .string()
      .describe(
        ta(
          "只含一条开放的线（path）的草图，画在筋所在的平面上；线的两端可以不碰到实体，会自动延长到墙",
          "A sketch with only one open line (path), drawn on the rib's plane; the line's ends needn't touch the solid: they are extended to the walls automatically",
        ),
      ),
    t: Num.describe(ta("筋厚，在草图平面两侧各一半", "Rib thickness, half on each side of the sketch plane")),
    flip: z
      .boolean()
      .optional()
      .describe(
        ta(
          "材料长在线的另一侧（两侧都被实体围住、自动判断不明确时才用）",
          "Put the material on the other side of the line (only when both sides are enclosed by the solid and the automatic choice is unclear)",
        ),
      ),
  }),
  name: { zh: "筋", en: "Rib" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "筋（加强筋）：草图里画一条开放的线（path），在线所在的平面上长出厚 t 的筋，线的两端会自动延长到墙，材料长在被实体围住的那一侧（例如 L 形支架的三角筋）。",
  en: "Rib (stiffening rib): draw an open line (path) in a sketch; a rib of thickness t grows in the line's plane, the line's ends are extended to the walls automatically, and the material goes on the side enclosed by the solid (e.g. the triangular rib of an L bracket).",
}
