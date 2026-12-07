import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, EdgeSelector, Num } from "../fields"

export const chamfer = defineOp({
  schema: z.object({ ...Base, op: z.literal("chamfer"), edges: EdgeSelector, d: Num.describe(ta("倒角距离", "Chamfer distance")) }),
  name: { zh: "倒角", en: "Chamfer" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = { zh: "对选中的边做倒角（等距）。", en: "Chamfers the selected edges (equal distance)." }
