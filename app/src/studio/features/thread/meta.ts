import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { SCREW_SIZES } from "../../holes"
import { defineOp } from "../define"
import { Base, Dir, FaceSelector, Num } from "../fields"

export const thread = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("thread"),
    faces: FaceSelector.describe(
      ta(
        "要做螺纹的圆柱面：轴的外圆是外螺纹，孔壁是内螺纹；可以一次选几个一样大的孔",
        "Cylindrical faces to thread: a shaft's outside gets an external thread, a hole wall an internal thread; you can select several holes of the same size at once",
      ),
    ),
    size: z.enum(SCREW_SIZES).optional().describe(ta("公制粗牙螺纹，按它定大径和螺距", "Metric coarse thread; sets the major diameter and pitch")),
    d: Num.optional().describe(ta("不用 size 时：螺纹大径", "Without size: the major diameter")),
    pitch: Num.optional().describe(ta("螺距；用 size 时缺省是粗牙螺距", "Pitch; with size, defaults to the coarse pitch")),
    length: Num.optional().describe(ta("螺纹长度，缺省整个圆柱面", "Thread length; default the whole cylindrical face")),
    from: Dir.optional().describe(ta('写了 length 时从圆柱面的哪一端量起，例如 "+Z" = 从上端往下', 'With length: which end of the cylindrical face to measure from, e.g. "+Z" = from the top end down')),
    clearance: Num.optional().describe(
      ta(
        "打印用的间隙（mm，缺省 0）：外螺纹做细、内螺纹做大这么多；FDM 打印常用 0.1–0.2",
        "Clearance for printing (mm, default 0): external threads are made this much thinner, internal ones this much larger; 0.1–0.2 is common for FDM printing",
      ),
    ),
    left: z.boolean().optional().describe(ta("左旋", "Left-handed")),
  }),
  name: { zh: "螺纹", en: "Thread" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "螺纹：在圆柱面上做出真实的螺纹几何（ISO 公制 60° 牙型），轴的外圆做外螺纹，孔壁做内螺纹（孔一般先打成攻丝底孔或小径）。用于 3D 打印的螺纹盖、瓶口、M8 以上的螺栓螺母；小螺丝孔用 hole 的 standard（fit: tap 标装饰螺纹）或热熔螺母更合适。螺纹面很多，放在最后。",
  en: "Thread: makes real thread geometry on a cylindrical face (ISO metric 60° profile): an external thread on a shaft's outside, an internal thread on a hole wall (usually make the hole the tap drill or the minor diameter first). For 3D-printed screw caps, bottle necks, and bolts and nuts from M8 up; for small screw holes, hole's standard (fit: tap marks a cosmetic thread) or a heat-set insert suits better. Threads have many faces: put them last.",
}
