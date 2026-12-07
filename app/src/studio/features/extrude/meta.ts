import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, FaceSelector, Mode, Num } from "../fields"

export const extrude = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("extrude"),
    sketch: z.string().describe(ta("草图特征 id", "Sketch feature id")),
    distance: Num.optional().describe(ta("拉伸距离；用 until 或 through 时不写", "Extrude distance; leave it out with until or through")),
    mode: Mode,
    direction: z
      .enum(["normal", "reverse", "both"])
      .optional()
      .describe(ta("normal = 沿草图法向（默认），reverse = 反向，both = 两侧对称", "normal = along the sketch normal (default), reverse = the opposite way, both = symmetric on both sides")),
    through: z.boolean().optional().describe(ta("切除时贯穿全部（不写 distance）", "For a cut: through all (no distance)")),
    until: z
      .union([
        z
          .literal("next")
          .describe(
            ta(
              "成形到下一面：加料时一直长到碰到实体为止，切除时切到这段材料穿出为止",
              "Up to next: when adding, grow until it hits the solid; when cutting, cut until it comes out of this stretch of material",
            ),
          ),
        z.object({
          face: FaceSelector.describe(ta("成形到这个面（要正好选中一个）", "Up to this face (must select exactly one)")),
          offset: Num.optional().describe(ta("停在离这个面多远的地方，正值 = 还没到", "Stop this far from the face; positive = short of it")),
        }),
      ])
      .optional()
      .describe(
        ta(
          "成形到：设计意图是「到那个面为止」，不用自己算距离（不写 distance）。不需要就不要写这个字段",
          "Up to: the design intent is “as far as that face”, without computing the distance yourself (no distance). Leave this field out if you don't need it",
        ),
      ),
    thin: z
      .object({
        t: Num.describe(ta("壁厚", "Wall thickness")),
        side: z
          .enum(["center", "inside", "outside"])
          .optional()
          .describe(
            ta(
              "厚度加在线的哪一侧：center = 两侧各一半（缺省）；inside = 向里（封闭轮廓向内，开放的线向拐弯的那一侧）",
              "Which side of the line the thickness goes on: center = half on each side (default); inside = inward (into a closed profile; for an open line, toward the side it turns to)",
            ),
          ),
      })
      .optional()
      .describe(
        ta(
          "薄壁拉伸：只沿着轮廓线长出一圈等厚的壁；草图可以是开放的线（path）。普通的实心拉伸不要写这个字段",
          "Thin extrusion: grows only a wall of even thickness along the profile; the sketch may be an open line (path). Leave this field out for an ordinary solid extrusion",
        ),
      ),
    draft: Num.optional().describe(
      ta(
        "拔模角（度）：正值让侧壁沿拉伸方向向内收，一步拉出锥形凸台或带斜度的槽。不需要斜度就不要写",
        "Draft angle (degrees): a positive value tapers the side walls inward along the extrude direction, giving a tapered boss or a sloped slot in one step. Leave it out if you don't need a taper",
      ),
    ),
    onto: FaceSelector.optional().describe(
      ta(
        "沿这个面（平面或圆柱面，正好选中一个）的法向等深：草图沿草图法向投影到面上，切除时从面往里切 distance 深，加料时从面往外长 distance 高。圆柱面上刻字、凸字用它，各处深度一样。不需要就不要写",
        "Constant depth along the normal of this face (planar or cylindrical, exactly one selected): the sketch is projected onto the face along the sketch normal; a cut goes distance deep into the face, added material grows distance out from it. Use it for engraved and embossed text on a cylindrical face, so the depth is the same everywhere. Leave it out if you don't need it",
      ),
    ),
  }),
  name: { zh: "拉伸", en: "Extrude" },
  tool: true,
  adds: (f) => (f.mode ?? "add") === "add",
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "把草图沿法向拉伸成实体：mode=add 加料、mode=cut 切除；direction=both 两侧对称（distance 是两侧加起来的总长）；through=true 切除贯穿；until 成形到下一面或某个面（柱子要长到上面的板时用 until: \"next\"，不要自己算距离）；thin 薄壁（等厚的壁，开放的线 path 也能用）；draft 拔模角（锥形凸台、带斜度的槽）。",
  en: "Extrudes a sketch along its normal into a solid: mode=add adds material, mode=cut removes it; direction=both is symmetric on both sides (distance is the total of both sides); through=true cuts through all; until goes up to the next face or a given face (for a post that must reach the plate above, use until: \"next\"; don't compute the distance yourself); thin makes a thin wall (even thickness; works with an open line path too); draft sets a draft angle (tapered bosses, sloped slots).",
}
