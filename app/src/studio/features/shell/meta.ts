import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, FaceSelector, Num } from "../fields"

export const shell = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("shell"),
    open: FaceSelector.describe(ta("要去掉（开口）的面", "Faces to remove (the openings)")),
    t: Num.describe(ta("壁厚，向内", "Wall thickness, inward")),
  }),
  name: { zh: "抽壳", en: "Shell" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "抽壳：去掉 open 选中的面作为开口，向内留壁厚 t。注意抽壳前的外圆角半径要大于壁厚，内侧才有圆角。",
  en: "Shell: removes the faces open selects, as openings, and leaves a wall of thickness t inward. Note: outside fillets made before the shell need a radius larger than the wall thickness, or the inside gets no rounded corners.",
}
