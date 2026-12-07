import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Axis, Base, Num, Vec3 } from "../fields"

export const importStep = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("import"),
    file: z
      .string()
      .min(1)
      .max(200)
      .describe(
        ta(
          "STEP 文件，相对零件文件所在的文件夹，例如 \"board.step\"。文件要在项目里（桌面版是电脑上的文件夹，网页工作台是这个浏览器里的项目）",
          "STEP file, relative to the part file's folder, e.g. \"board.step\". The file must be in the project (a folder on the computer in the desktop app, the project kept in the browser in the website's workbench)",
        ),
      ),
    mode: z
      .enum(["reference", "add", "cut"])
      .optional()
      .describe(
        ta(
          "reference = 参考体（缺省）：只显示、用来对齐和核对间隙、干涉，不并入零件也不导出；add = 并入实体；cut = 从实体里减去（按元件挖让位槽）",
          "reference = reference body (default): only shown, used for alignment and for checking clearance and interference; not merged into the part and not exported; add = merged into the solid; cut = subtracted from the solid (cuts relief pockets shaped like the component)",
        ),
      ),
    rotate: z
      .array(z.object({ axis: Axis, angle: Num }))
      .max(3)
      .optional()
      .describe(ta("依次绕过原点的坐标轴旋转，角度用度；先旋转、后平移", "Rotations about coordinate axes through the origin, in order, in degrees; rotate first, then translate")),
    at: Vec3.optional().describe(ta("平移 [x, y, z]", "Translation [x, y, z]")),
  }),
  name: { zh: "导入", en: "Import" },
  adds: (f) => f.mode === "add",
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "导入一个 STEP 文件（例如开发板、元件的官方模型）。缺省作参考体：半透明显示，用来对齐尺寸、核对间隙（check 的 clearance）和干涉（interference），不并入零件也不导出；mode=add 并入实体，mode=cut 从实体里减去（按元件挖让位槽）。用 rotate、at 摆到位置上。",
  en: "Imports a STEP file (e.g. the official model of a dev board or a component). By default it is a reference body: shown see-through, used to line up dimensions and to check clearance (check's clearance) and interference (interference); not merged into the part and not exported. mode=add merges it into the solid, mode=cut subtracts it from the solid (cuts relief pockets shaped like the component). Put it in position with rotate and at.",
}
