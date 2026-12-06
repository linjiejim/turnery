import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Axis, Base, Mode, Num } from "../fields"

export const revolve = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("revolve"),
    sketch: z.string(),
    axis: Axis.describe(ta("绕过原点的这根坐标轴旋转", "Revolve about this coordinate axis through the origin")),
    angle: Num.optional().describe(ta("角度，缺省 360", "Angle; default 360")),
    start: Num.optional().describe(
      ta(
        "起始角（度）：从草图所在的位置，绕轴按右手定则先转这么多再开始旋转",
        "Start angle (degrees): from where the sketch lies, first turn this much about the axis (right-hand rule), then start revolving",
      ),
    ),
    symmetric: z.boolean().optional().describe(ta("以草图所在的位置为中线，两侧各转 angle/2", "Use the sketch's position as the midline and turn angle/2 to each side")),
    mode: Mode,
  }),
  name: { zh: "旋转", en: "Revolve" },
  tool: true,
  adds: (f) => (f.mode ?? "add") === "add",
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "把草图绕过原点的一根坐标轴旋转成回转体。轮廓只能在轴的一侧（可以贴着轴）。",
  en: "Revolves a sketch about a coordinate axis through the origin into a solid of revolution. The profile must be on one side of the axis (it may touch the axis).",
}
