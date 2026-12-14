import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { PartAppearance } from "../../appearance"
import { FASTENER_TYPES, SCREW_HEADS } from "../../fasteners"
import { SCREW_SIZES } from "../../holes"
import { PartInfo } from "../../info"
import { defineOp } from "../define"
import { Axis, Base, Dir, FaceSelector, Num, Vec3 } from "../fields"

// Desktop (Turnery) only: an assembly (*.turnery-asm.json) is a tree of these, each a part file placed in it.
export const component = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("component"),
    file: z
      .string()
      .min(1)
      .max(200)
      .optional()
      .describe(
        ta(
          "零件文件（.turnery.json）、子装配（.turnery-asm.json）或外购件（.step），相对装配文件所在的文件夹；放标准件时不写，写 standard",
          "Part file (.turnery.json), subassembly (.turnery-asm.json) or purchased part (.step), relative to the assembly file's folder; leave it out for a standard part and write standard instead",
        ),
      ),
    standard: z
      .object({
        type: z
          .enum(FASTENER_TYPES)
          .describe(
            ta(
              "screw 螺钉、nut 六角螺母（ISO 4032）、washer 平垫圈（ISO 7089）、insert 热熔螺母（3D 打印件用）",
              "screw = screw, nut = hex nut (ISO 4032), washer = flat washer (ISO 7089), insert = heat-set insert (for 3D-printed parts)",
            ),
          ),
        size: z.enum(SCREW_SIZES),
        head: z
          .enum(SCREW_HEADS)
          .optional()
          .describe(
            ta(
              "螺钉头：socket 内六角圆柱头（ISO 4762，缺省）、button 内六角半圆头（ISO 7380）、flat 内六角沉头（ISO 10642）、pan 十字盘头（ISO 7045）",
              "Screw head: socket = socket head cap (ISO 4762, default), button = button head socket (ISO 7380), flat = flat head socket countersunk (ISO 10642), pan = Phillips pan head (ISO 7045)",
            ),
          ),
        length: Num.optional().describe(
          ta("螺钉长度 mm（沉头螺钉含头，其余从头的底面算）", "Screw length in mm (including the head for flat head screws; from the underside of the head for the others)"),
        ),
      })
      .optional()
      .describe(
        ta(
          "标准件：不用零件文件，按 ISO 尺寸生成，零件清单里写规格。轴线沿 Z：螺钉头的底面（支承面）在 z=0、螺杆朝 -Z（沉头螺钉头顶在 z=0），螺母、垫圈从 z=0 往上，热熔螺母顶面在 z=0 往下",
          "Standard part: no part file; made to ISO dimensions, listed by its size in the BOM. Axis along Z: the underside of the screw head (bearing face) at z=0 with the shank toward -Z (for a flat head screw, the top of the head at z=0); nuts and washers go up from z=0; a heat-set insert's top face is at z=0 and it goes down",
        ),
      ),
    rotate: z
      .array(z.object({ axis: Axis, angle: Num }))
      .max(3)
      .optional()
      .describe(ta("依次绕过原点的坐标轴旋转，角度用度；先旋转、后平移", "Rotations about coordinate axes through the origin, in order, in degrees; rotate first, then translate")),
    at: Vec3.optional().describe(ta("平移 [x, y, z]，零件自己的原点放到这里", "Translation [x, y, z]: the part's own origin goes here")),
    mates: z
      .array(
        z.object({
          type: z
            .enum(["contact", "flush", "coaxial"])
            .describe(
              ta(
                "contact = 面贴面（两个平面法向相反、贴住）；flush = 平齐（法向相同、在同一平面）；coaxial = 同轴（圆柱面或圆锥面的轴线对齐，例如螺钉进孔）",
                "contact = face to face (two planar faces with opposite normals, touching); flush = flush (same normal, in the same plane); coaxial = coaxial (the axes of cylindrical or conical faces aligned, e.g. a screw in a hole)",
              ),
            ),
          face: FaceSelector.describe(ta("这个零件上的面，按它自己文件里的坐标选（不写 of）", "A face on this part, selected in its own file's coordinates (no of)")),
          to: z.object({
            part: z.string().describe(ta("前面已经放好的零件的名字", "Name of a part placed earlier")),
            face: FaceSelector.describe(ta("那个零件上的面，按它在装配里的位置选（不写 of）", "A face on that part, selected by its position in the assembly (no of)")),
          }),
          offset: Num.optional().describe(ta("contact / flush：沿法向留出的距离，正值 = 离开", "contact / flush: distance left along the normal; positive = apart")),
          flip: z.boolean().optional().describe(ta("coaxial：零件朝向反了时写 true", "coaxial: true when the part faces the wrong way")),
        }),
      )
      .max(3)
      .optional()
      .describe(
        ta(
          "贴合摆放：先按 rotate、at 放，再按顺序一条条满足（后一条只在前面留下的自由度里移动、转动），不用自己算坐标。to.face 选中几个面（例如 4 个孔）就放几个，零件清单里数量照算",
          "Placement by mates: placed by rotate and at first, then the mates are met one by one in order (each later one only moves and turns within the freedom the earlier ones leave), so you don't compute coordinates. As many faces as to.face selects (e.g. 4 holes), that many copies are placed, and the BOM counts them",
        ),
      ),
    hidden: z.boolean().optional().describe(ta("先不显示（还在装配里，导出、核对照常）", "Hidden for now (still in the assembly; exported and checked as usual)")),
    explode: Dir.optional().describe(
      ta(
        "爆炸图里往哪个方向移开（装配坐标），代替按贴合推出的方向，例如嵌在前壁里的视窗写 \"-Y\"",
        'Which way it moves in the exploded view (assembly axes), instead of the way its mates give, e.g. "-Y" for a window insert in the front wall',
      ),
    ),
    appearance: PartAppearance.optional().describe(
      ta(
        "只在这个装配里的颜色和质感，比零件文件自己的优先；标准件、外购件（STEP）的颜色写在这里。同一个 component 放的几个一起变。parts 按零件文件拆开后的零件名（上盖、底壳）分别设，比整体的优先",
        "Color and finish in this assembly only; takes precedence over the part file's own. Colors of standard parts and purchased parts (STEP) go here. All copies placed by the same component change together. parts sets each part by the names the part file is split into (e.g. lid, base), taking precedence over the whole",
      ),
    ),
    // For bought-in parts (STEP) and standard parts, which have no file of their own to carry it; wins over the file's info.
    info: PartInfo.optional(),
  }),
  name: { zh: "零件", en: "Part" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "装配里放一个零件：file 写零件文件（.turnery.json）、子装配（.turnery-asm.json）或外购件（.step），name 是它在装配里的名字，用 rotate、at 摆到位置（先旋转后平移）。只能用在装配文件（.turnery-asm.json）里；要改零件的形状，用 open_part 打开它的文件（加 context 写装配文件，就能看着其他零件改）。",
  en: "Places a part in an assembly: file is a part file (.turnery.json), a subassembly (.turnery-asm.json) or a purchased part (.step); name is its name in the assembly; rotate and at put it in position (rotate first, then translate). Only in an assembly file (.turnery-asm.json); to change a part's shape, open its file with open_part (with context set to the assembly file, you edit it with the other parts in view).",
}
