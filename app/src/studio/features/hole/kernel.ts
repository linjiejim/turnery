import { draw, makeCompound, type Shape3D } from "replicad"
import type { FeatureOf } from "../../dsl"
import { standardHole } from "../../holes"
import { ta } from "../../../lib/agent-lang"
import { framePoint, planeOffset } from "../../kernel/dims"
import { InputError } from "../../kernel/errors"
import { frameOf } from "../../kernel/plane"
import { applyTool, bigLength } from "../../kernel/tool-body"
import { add, cross, dot, fmt, mul, unit, type V3 } from "../../kernel/vec"
import type { OpKernel } from "../kernel"

type V2 = [number, number]

export const hole: OpKernel<FeatureOf<"hole">> = {
  body: true,

  build(f, ctx) {
    const { n, body } = ctx
    if (!body) throw new InputError(ta("还没有实体，不能打孔", "No solid yet: can't make a hole"))
    const plane = ctx.plane(f.on)
    let std: ReturnType<typeof standardHole> | null = null
    try {
      std = f.standard ? standardHole(f.standard) : null
    } catch (e) {
      throw new InputError((e as Error).message)
    }
    if (!std && f.d === undefined) throw new InputError(ta("孔要么给 d（孔径），要么给 standard（标准孔）", "A hole needs either d (the diameter) or standard (a standard hole)"))
    const d = std ? std.d : n(f.d!)
    if (!(d > 0)) throw new InputError(ta("孔径必须大于 0", "The hole diameter must be greater than 0"))
    // A heat-set insert's hole is blind (insert length + 1); every other hole goes through unless told.
    const depth = f.depth !== undefined ? n(f.depth) : (std?.depth ?? bigLength(body))
    const drill = f.reverse ? plane.normal : mul(plane.normal, -1)
    const cbore = f.cbore ? { r: n(f.cbore.d) / 2, depth: n(f.cbore.depth) } : std?.cbore && { r: std.cbore.d / 2, depth: std.cbore.depth }
    const csink = f.csink ? { r: n(f.csink.d) / 2, angle: f.csink.angle !== undefined ? n(f.csink.angle) : 90 } : std?.csink && { r: std.csink.d / 2, angle: 90 }
    const template = () => holeTool(d / 2, depth, cbore, csink)
    const centers = f.at.map(([u, v]) => add(plane.origin, add(mul(plane.x, n(u)), mul(plane.y, n(v)))))
    const parts = centers.map((c) => orient(template(), drill, c))
    const tool = parts.length === 1 ? parts[0] : (makeCompound(parts) as unknown as Shape3D)
    const next = applyTool(body, tool, "cut", ctx.warnings, ctx.quiet)
    const kind = std ? std.label : `${cbore ? ta("沉头孔", "Counterbored hole") : csink ? ta("埋头孔", "Countersunk hole") : ta("孔", "Hole")} ⌀${fmt(d)}`
    return {
      body: next,
      tools: [{ tool, mode: "cut" }],
      summary: `${kind} × ${f.at.length} · ${f.depth !== undefined || std?.depth !== undefined ? ta(`深 ${fmt(depth)}`, `depth ${fmt(depth)}`) : ta("贯穿", "through all")}`,
      threads: std?.thread ? [{ r: d / 2, major: std.thread.major }] : undefined,
      geom: { op: "hole", plane: frameOf(plane), centers, r: d / 2 },
    }
  },

  dims(f, g, d) {
    if (g.op !== "hole") return
    const { n, push, line, leader, off, pitched } = d
    const { x, y } = g.plane
    const c0 = g.centers[0]
    const rim = add(c0, mul(unit(add(x, y)), g.r))
    const count = g.centers.length
    if (f.standard) {
      const std = standardHole(f.standard)
      // Without the numbers in brackets (holes.ts, either language).
      push(["standard"], "callout", 0, leader(rim, add(x, y)), { value: std.d, source: { type: "literal" }, editable: false }).text = `${count > 1 ? `${count}×` : ""}${std.label.replace(/（.*）| \(.*\)/, "")}`
    } else if (f.d !== undefined) {
      const dim = push(["d"], "diameter", f.d, leader(rim, add(x, y)), { count })
      if (f.depth !== undefined) dim.text += ` ↧${n(f.depth)}`
    }
    planeOffset(f.on, g.plane, ["on", "offset"], d)
    if (!pitched.has(f.id) && f.at[0]) {
      const [u, v] = f.at[0]
      const P = framePoint(g.plane)
      const p: V2 = [n(u), n(v)]
      if (Math.abs(p[0]) > 1e-9) push(["at", 0, 0], "linear", u, line(P(0, p[1]), P(p[0], p[1]), mul(y, 0.4 * off * Math.sign(p[1] || 1))))
      if (Math.abs(p[1]) > 1e-9) push(["at", 0, 1], "linear", v, line(P(p[0], 0), P(p[0], p[1]), mul(x, 0.4 * off * Math.sign(p[0] || 1))))
    }
  },
}

/** A hole as a revolved half-section pointing down -Z from the origin. */
function holeTool(r: number, depth: number, cbore?: { r: number; depth: number }, csink?: { r: number; angle: number }): Shape3D {
  if (!(depth > 0)) throw new InputError(ta("孔深必须大于 0", "The hole depth must be greater than 0"))
  const pts: [number, number][] = [[0, 0]]
  if (cbore) {
    if (!(cbore.r > r && cbore.depth > 0 && cbore.depth < depth)) throw new InputError(ta("沉孔直径要大于孔径，沉孔深度要小于孔深", "The counterbore diameter must be larger than the hole diameter, and the counterbore depth less than the hole depth"))
    pts.push([cbore.r, 0], [cbore.r, -cbore.depth], [r, -cbore.depth])
  } else if (csink) {
    if (!(csink.r > r)) throw new InputError(ta("埋头孔直径要大于孔径", "The countersink diameter must be larger than the hole diameter"))
    const h = (csink.r - r) / Math.tan(((csink.angle / 2) * Math.PI) / 180)
    if (!(h < depth)) throw new InputError(ta("埋头锥比孔还深", "The countersink cone is deeper than the hole"))
    pts.push([csink.r, 0], [r, -h])
  } else pts.push([r, 0])
  pts.push([r, -depth], [0, -depth])
  let pen = draw(pts[0])
  for (const p of pts.slice(1)) pen = pen.lineTo(p)
  return pen.close().sketchOnPlane("XZ").revolve([0, 0, 1], { origin: [0, 0, 0] }) as Shape3D
}

/** Turn a tool built along -Z at the origin to point along `dir`, then move it to `at`. */
function orient(shape: Shape3D, dir: V3, at: V3): Shape3D {
  const from: V3 = [0, 0, -1]
  const c = cross(from, dir)
  const s = Math.hypot(...c)
  const cosA = dot(from, dir)
  let out = shape
  if (s < 1e-9) {
    if (cosA < 0) out = out.rotate(180, [0, 0, 0], [1, 0, 0])
  } else out = out.rotate((Math.atan2(s, cosA) * 180) / Math.PI, [0, 0, 0], mul(c, 1 / s))
  return out.translate(at)
}
