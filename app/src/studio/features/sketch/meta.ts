import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, Num, PlaneRef, Point, Vec2 } from "../fields"

const Center = Vec2.optional().describe(ta("中心，草图坐标，缺省 [0, 0]", "Center, in sketch coordinates; default [0, 0]"))
const Cut = z.boolean().optional().describe(ta("从本草图前面的图形里挖掉（做出内孔）", "Cut out of the shapes before it in this sketch (to make an inner hole)"))

export const SketchShape = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("rect"),
    w: Num.describe(ta("宽（草图 x 方向）", "Width (sketch x direction)")),
    h: Num.describe(ta("高（草图 y 方向）", "Height (sketch y direction)")),
    center: Center,
    r: Num.optional().describe(ta("四角圆角半径", "Fillet radius of the four corners")),
    cut: Cut,
  }),
  z.object({ type: z.literal("circle"), d: Num.describe(ta("直径", "Diameter")), center: Center, cut: Cut }),
  z.object({
    type: z.literal("polygon"),
    sides: Num.describe(ta("边数（≥3 的整数，可以写参数）", "Number of sides (an integer ≥ 3; may be a parameter)")),
    d: Num.describe(ta("外接圆直径", "Circumscribed circle diameter")),
    center: Center,
    rotate: Num.optional(),
    cut: Cut,
  }),
  z.object({
    type: z.literal("slot"),
    length: Num.describe(ta("总长（两端圆弧外缘之间）", "Overall length (between the outer ends of the two arcs)")),
    width: Num.describe(ta("宽 = 两端圆弧直径", "Width = diameter of the end arcs")),
    center: Center,
    angle: Num.optional().describe(ta("相对草图 x 轴的角度", "Angle from the sketch x axis")),
    cut: Cut,
  }),
  z.object({
    type: z.literal("text"),
    text: z
      .string()
      .min(1)
      .max(60)
      .describe(ta("文字内容（常用汉字、英文、数字和常用符号；\\n 换行）", "The text (common Chinese characters, English letters, digits and common symbols; \\n for a new line)")),
    size: Num.describe(ta("字号 mm：汉字高度约等于它，大写字母约 0.73 倍", "Font size in mm: a Chinese character is about this tall, a capital letter about 0.73 times")),
    center: Vec2.optional().describe(ta("文字外框的中心，草图坐标，缺省 [0, 0]", "Center of the text's bounding box, in sketch coordinates; default [0, 0]")),
    angle: Num.optional().describe(ta("相对草图 x 轴旋转的角度", "Rotation from the sketch x axis")),
    cut: Cut,
  }),
  z.object({
    type: z.literal("path"),
    points: z
      .array(Point)
      .min(2)
      .describe(ta("开放的线，依次连接，不自动闭合；只能用于薄壁拉伸（thin）和筋（rib）", "An open line: joined in order, not closed automatically; only for thin extrusions (thin) and ribs (rib)")),
  }),
  z.object({
    type: z.literal("polyline"),
    points: z
      .array(Point)
      .min(2)
      .describe(
        ta(
          "依次连接并自动闭合；{to, via} 表示三点圆弧，{to, r} 是倒圆角的拐角，{spline: [...]} 是光滑样条",
          "Joined in order and closed automatically; {to, via} is a three-point arc, {to, r} a rounded corner, {spline: [...]} a smooth spline",
        ),
      ),
    cut: Cut,
  }),
])
export type SketchShape = z.infer<typeof SketchShape>

export const sketch = defineOp({
  schema: z.object({ ...Base, op: z.literal("sketch"), on: PlaneRef, shapes: z.array(SketchShape).min(1) }),
  name: { zh: "草图", en: "Sketch" },
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "在基准面（或贴在某个平面上）画一个闭合草图，可以由多个图形组合，cut=true 的图形挖掉前面的图形；图形也可以是文字（刻字、凸字）。草图本身不改变实体。",
  en: "Draws a closed sketch on a datum plane (or on a planar face). It can combine several shapes; a shape with cut=true cuts out of the shapes before it; a shape can also be text (engraved or embossed). A sketch doesn't change the solid by itself.",
}
