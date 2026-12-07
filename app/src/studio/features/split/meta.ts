import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, Num, PlaneRef } from "../fields"

export const split = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("split"),
    by: PlaneRef.describe(ta("切面：写法和草图平面一样（基准面加偏移，或贴在一个平面上）", "Cutting plane: written like a sketch plane (a datum plane plus offset, or on a planar face)")),
    parts: z
      .array(z.string().min(1).max(20))
      .length(2)
      .describe(
        ta(
          "切开后两侧的零件名：先写切面法向背面一侧的，再写法向一侧的（XY 的法向是 +Z：先下后上）",
          "Names of the parts on the two sides after the split: first the side behind the plane's normal, then the side it points to (XY's normal is +Z: bottom first, then top)",
        ),
      ),
    of: z.string().optional().describe(ta("已经有多个零件时，要拆哪一个", "Which part to split when there are already several")),
    lip: z
      .object({
        part: z.string().optional().describe(ta("长在哪一件上，缺省法向那侧（XY 是上面那件）", "Which part gets it; default the normal's side (for XY, the top one)")),
        w: Num.optional().describe(ta("厚，缺省 1.2", "Thickness; default 1.2")),
        h: Num.optional().describe(ta("伸进另一件多深，缺省 3", "How far into the other part; default 3")),
        fit: Num.optional().describe(ta("离开口边的单边间隙，缺省 0.2", "Clearance a side from the opening's edge; default 0.2")),
        chamfer: Num.optional().describe(ta("末端导入倒角，缺省 0.4，0 不倒", "Lead-in chamfer at its end; default 0.4, 0 for none")),
      })
      .optional()
      .describe(ta("盖子内止口：沿另一件开口的内轮廓伸进去一整圈，绕过螺丝柱", "A lid's inner lip: a ring all the way round inside the other part's opening, round its screw posts")),
  }),
  name: { zh: "拆件", en: "Split" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "拆件：用一个平面把实体切成两个有名字的零件（例如外壳拆成底壳和上盖、太长的杆切成两段打印）。之后的特征可以写 part 只改一个零件；切除和孔不写 part 时作用在碰到的所有零件上（螺丝孔穿过两件）。",
  en: "Split: cuts the solid with a plane into two named parts (e.g. an enclosure into a base and a lid, a rod too long to print into two pieces). Later features can set part to change one part only; cuts and holes without part act on every part they touch (a screw hole through both).",
}
