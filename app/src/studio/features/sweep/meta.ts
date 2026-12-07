import { z } from "zod"
import { ta } from "../../../lib/agent-lang"
import { defineOp } from "../define"
import { Base, Mode, Num, PlaneRef, Point } from "../fields"

export const sweep = defineOp({
  schema: z.object({
    ...Base,
    op: z.literal("sweep"),
    path: z
      .object({
        on: PlaneRef.describe(ta("路径所在的平面", "The plane the path lies on")),
        points: z
          .array(Point)
          .min(2)
          .describe(ta("路径点（不闭合）；{to, via} 是三点圆弧，{spline: [...]} 是光滑样条", "Path points (not closed); {to, via} is a three-point arc, {spline: [...]} a smooth spline")),
        corner: Num.optional().describe(
          ta("直线拐角处自动倒的圆角半径（路径不能有尖角，否则截面会自交）", "Radius rounded automatically into straight corners (the path can't have sharp corners, or the profile self-intersects)"),
        ),
      })
      .describe(ta("扫掠路径", "Sweep path")),
    profile: z
      .discriminatedUnion("type", [
        z.object({ type: z.literal("circle"), d: Num }),
        z.object({ type: z.literal("rect"), w: Num.describe(ta("在路径平面内的宽", "Width in the path's plane")), h: Num.describe(ta("垂直于路径平面的高", "Height perpendicular to the path's plane")) }),
      ])
      .describe(ta("截面：放在路径起点、垂直于路径", "Profile: placed at the start of the path, perpendicular to it")),
    mode: Mode,
  }),
  name: { zh: "扫掠", en: "Sweep" },
  tool: true,
  adds: (f) => (f.mode ?? "add") === "add",
})

/** The tool's description: what an agent reads about this kind of feature (tools.ts). */
export const doc = {
  zh: "扫掠：圆形或矩形截面沿一条平面路径走一遍（把手、管子、线槽）。路径拐弯要圆滑，拐弯半径要大于截面半宽。",
  en: "Sweep: runs a circular or rectangular profile along a planar path (handles, pipes, cable channels). Bends in the path must be smooth, with a bend radius larger than half the profile's width.",
}
