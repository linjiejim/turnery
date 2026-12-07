import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, EdgeSelector, Num } from "../fields"

export const fillet = defineOp({
  schema: z.object({ ...Base, op: z.literal("fillet"), edges: EdgeSelector, r: Num.describe(ta("圆角半径", "Fillet radius")) }),
  name: { zh: "圆角", en: "Fillet" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "对选中的边做圆角。用语义选择器选边；半径不能大于相邻面的宽度或壁厚。外观圆角通常放在最后。",
  en: "Fillets the selected edges. Select the edges with semantic selectors; the radius can't be larger than the width of the adjacent faces or the wall thickness. Cosmetic fillets usually go last.",
}
