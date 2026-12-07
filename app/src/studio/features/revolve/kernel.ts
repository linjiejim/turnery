import type { Shape3D } from "replicad"
import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import { InputError } from "../../kernel/errors"
import { frameOf, sketchOn } from "../../kernel/plane"
import { axisSide, polesAtCurveEnds, reach } from "../../kernel/revolve-profile"
import { regionOf } from "../../kernel/sketch"
import { applyTool, mergeOverlaps } from "../../kernel/tool-body"
import { AXIS, fmt } from "../../kernel/vec"
import type { OpKernel } from "../kernel"

export const revolve: OpKernel<FeatureOf<"revolve">> = {
  body: true,

  build(f, ctx) {
    const { n, body, warnings } = ctx
    const sk = ctx.sketch(f.sketch)
    const { plane } = sk
    let drawing = regionOf(sk, f.sketch)
    const axis = AXIS[f.axis]
    const angle = f.angle !== undefined ? n(f.angle) : 360
    if (!(angle > 0 && angle <= 360)) throw new InputError(ta("旋转角度要在 0–360° 之间", "The revolve angle must be between 0 and 360°"))
    // The profile may touch the axis but not cross it.
    const side = axisSide(plane, axis)
    if (side) {
      const [lo, hi] = reach(drawing, side)
      if (lo < -1e-6 && hi > 1e-6) throw new InputError(ta("轮廓跨过了旋转轴：旋转体只画轴一侧的半截面", "The profile crosses the revolve axis: for a revolve, draw only the half section on one side of the axis"))
      drawing = polesAtCurveEnds(drawing, side)
    }
    const mode = f.mode ?? "add"
    if (f.symmetric && f.start !== undefined) throw new InputError(ta("start 和 symmetric 只写一个", "Write only one of start and symmetric"))
    const start = f.symmetric ? -angle / 2 : f.start !== undefined ? n(f.start) : 0
    let tool = mergeOverlaps(sketchOn(drawing.clone(), plane).revolve(axis, { origin: [0, 0, 0], angle }) as Shape3D)
    if (start) tool = tool.rotate(start, [0, 0, 0], axis)
    const next = applyTool(body, tool, mode, warnings, ctx.quiet)
    const from = f.symmetric ? ta(" · 两侧对称", " · symmetric") : start ? ta(` · 从 ${fmt(start)}° 起`, ` · from ${fmt(start)}°`) : ""
    return {
      body: next,
      tools: [{ tool, mode }],
      geom: { op: "revolve", plane: frameOf(plane) },
      summary: ta(
        `${mode === "cut" ? "旋转切除" : mode === "intersect" ? "旋转求交" : "旋转"} ${fmt(angle)}°${from} · 绕 ${f.axis} 轴`,
        `${mode === "cut" ? "Revolve cut" : mode === "intersect" ? "Revolve intersect" : "Revolve"} ${fmt(angle)}°${from} · about the ${f.axis} axis`,
      ),
    }
  },

  dims(f, g, { n, push, leader }) {
    if (g.op !== "revolve") return
    if (f.angle !== undefined && n(f.angle) < 360 - 1e-9) push(["angle"], "angle", f.angle, leader(g.plane.origin, g.plane.normal))
  },

  failed: (raw) => ({
    message: ta(`旋转失败（${raw}）`, `Revolve failed (${raw})`),
    hint: ta(
      "检查草图是否闭合、是否自相交；旋转时轮廓不能跨过旋转轴，旋转轴也要在草图平面里（绕 Z 轴转，草图画在前视 XZ 或右视 YZ 基准面上）。",
      "Check that the sketch is closed and doesn't cross itself. For a revolve, the profile must not cross the axis, and the axis must lie in the sketch's plane (to revolve about Z, sketch on the front XZ or right YZ plane).",
    ),
  }),
}
