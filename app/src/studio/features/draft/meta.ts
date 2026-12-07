import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, FaceSelector, Num, PlaneName } from "../fields"

export const draft = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("draft"),
    faces: FaceSelector.describe(ta("要加拔模角的面（通常是侧壁）", "Faces to draft (usually side walls)")),
    angle: Num.describe(ta("拔模角，度；正值让侧壁朝开模方向向内收", "Draft angle in degrees; a positive value tapers the side walls inward toward the pull direction")),
    neutral: z
      .object({
        plane: PlaneName,
        offset: Num.optional(),
        face: FaceSelector.optional().describe(
          ta(
            "用这个平面作中性面（例如不在基准面上的分型面）；写了它时 plane、offset 不用",
            "Use this planar face as the neutral plane (e.g. a parting face not on a datum plane); with it, plane and offset aren't used",
          ),
        ),
      })
      .describe(ta("中性面：这里的尺寸保持不变，通常是分型面或底面", "Neutral plane: dimensions here stay the same; usually the parting plane or the bottom face")),
  }),
  name: { zh: "拔模", en: "Draft" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "拔模：给侧壁加脱模斜度（注塑件常用 1–3°），中性面上的尺寸不变。先拔模、后倒圆角。",
  en: "Draft: adds a release taper to side walls (1–3° is common for injection-molded parts); dimensions on the neutral plane stay the same. Draft first, fillet after.",
}
