import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { SCREW_SIZES } from "../../holes"
import { defineOp } from "../define"
import { Base, Num, PlaneRef, Vec2 } from "../fields"

export const hole = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("hole"),
    on: PlaneRef.describe(ta("孔口所在平面，孔沿法向的反方向钻进去", "The plane the hole opens on; the hole is drilled opposite to its normal")),
    at: z.array(Vec2).min(1).describe(ta("孔中心，草图坐标", "Hole centers, in sketch coordinates")),
    d: Num.optional().describe(ta("孔径；用 standard 时不填", "Hole diameter; leave it out with standard")),
    standard: z
      .object({
        size: z.enum(SCREW_SIZES).describe(ta("公制螺纹规格", "Metric thread size")),
        fit: z
          .enum(["clearance", "close", "tap", "insert"])
          .optional()
          .describe(
            ta(
              "clearance = 普通过孔（缺省），close = 精配过孔，tap = 螺纹孔：钻攻丝底孔并标出装饰螺纹，insert = 热熔螺母孔（3D 打印件用：按常见标准款开孔，深度缺省为螺母长 + 1）",
              "clearance = normal clearance hole (default), close = close-fit clearance hole, tap = tapped hole: drills the tap drill and marks a cosmetic thread, insert = heat-set insert hole (for 3D-printed parts: sized for a common standard insert; depth defaults to the insert length + 1)",
            ),
          ),
        head: z
          .enum(["cbore", "csink"])
          .optional()
          .describe(
            ta(
              "过孔加沉头：cbore = 内六角圆柱头螺钉的沉孔，csink = 沉头螺钉的锥口",
              "Adds a head recess to the clearance hole: cbore = counterbore for a socket head cap screw, csink = countersink for a flat head screw",
            ),
          ),
      })
      .optional()
      .describe(
        ta(
          "标准孔：按 ISO 公制螺钉自动定孔径、沉孔和螺纹，不用自己查表",
          "Standard hole: sets the diameter, the counterbore or countersink and the thread from ISO metric screws, so you don't look up tables yourself",
        ),
      ),
    depth: Num.optional().describe(ta("孔深，缺省贯穿", "Hole depth; default through all")),
    cbore: z.object({ d: Num, depth: Num }).optional().describe(ta("沉头孔（柱形沉孔）", "Counterbore (cylindrical recess)")),
    csink: z.object({ d: Num, angle: Num.optional() }).optional().describe(ta("埋头孔（锥形，缺省 90°）", "Countersink (conical; default 90°)")),
    reverse: z.boolean().optional().describe(ta("沿法向钻（反过来）", "Drill along the normal (reversed)")),
  }),
  name: { zh: "孔", en: "Hole" },
  tool: true,
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "在平面上打孔（简单孔 / 沉头孔 / 埋头孔），孔沿平面法向的反方向钻入；reverse=true 反过来。",
  en: "Makes holes in a plane (simple / counterbore / countersink), drilled opposite to the plane's normal; reverse=true drills the other way.",
}
