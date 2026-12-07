import { draw, sketchCircle, sketchRectangle, type Shape3D } from "replicad"
import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import { InputError } from "../../kernel/errors"
import { sketchOn } from "../../kernel/plane"
import { evalPoints, penTo, type PathPoint } from "../../kernel/sketch"
import { applyTool } from "../../kernel/tool-body"
import { fmt } from "../../kernel/vec"
import type { OpKernel } from "../kernel"

export const sweep: OpKernel<FeatureOf<"sweep">> = {
  body: true,

  build(f, ctx) {
    const { n } = ctx
    const plane = ctx.plane(f.path.on)
    const pts = evalPoints(f.path.points, n)
    const corner = f.path.corner !== undefined ? n(f.path.corner) : 0
    let pen = draw(pts[0].to)
    const straight = (p: PathPoint) => !p.via && !p.spline
    pts.slice(1).forEach((p, i) => {
      const next = pts[i + 2]
      if (p.r !== undefined && !next) throw new InputError(ta("路径的终点不是拐角，不能倒圆角：r 写在中间的点上", "The path's end point isn't a corner and can't be rounded: put r on a point in between"))
      // path.corner rounds the corners between two straight segments a point doesn't round itself.
      const r = p.r ?? (corner > 0 && next && straight(p) && straight(next) ? corner : undefined)
      pen = penTo(pen, pts[i].to, { ...p, r })
    })
    const path = sketchOn(pen.done(), plane)
    const prof = f.profile
    const tool = (path as unknown as { sweepSketch: (fn: unknown) => Shape3D }).sweepSketch((pl: unknown, origin: unknown) =>
      prof.type === "circle" ? sketchCircle(n(prof.d) / 2, { plane: pl as never, origin: origin as never }) : sketchRectangle(n(prof.w), n(prof.h), { plane: pl as never, origin: origin as never }),
    )
    const mode = f.mode ?? "add"
    const next = applyTool(ctx.body, tool, mode, ctx.warnings, ctx.quiet)
    const shape = prof.type === "circle" ? `⌀${fmt(n(prof.d))}` : `${fmt(n(prof.w))}×${fmt(n(prof.h))}`
    return { body: next, tools: [{ tool, mode }], summary: ta(`${mode === "cut" ? "扫掠切除" : "扫掠"} · 截面 ${shape} · 路径 ${pts.length} 点`, `${mode === "cut" ? "Sweep cut" : "Sweep"} · profile ${shape} · path of ${pts.length} points`) }
  },

  failed: (raw) => ({
    message: ta(`扫掠失败（${raw}）`, `Sweep failed (${raw})`),
    hint: ta(
      "路径的拐弯半径要大于截面尺寸的一半，否则截面会自交；尖角拐弯用 corner 加圆角。",
      "The path's bend radius must be larger than half the profile's size, or the profile intersects itself. Round sharp bends with corner.",
    ),
  }),
}
