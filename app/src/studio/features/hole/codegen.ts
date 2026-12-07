import { ta } from "../../../lib/agent-lang"
import type { FeatureOf } from "../../dsl"
import { standardHole } from "../../holes"
import { combine, py, ref, sketchPlane } from "../../build123d"

export function hole(f: FeatureOf<"hole">): string[] {
  const n = { XY: "Vector(0, 0, 1)", XZ: "Vector(0, -1, 0)", YZ: "Vector(1, 0, 0)" }[f.on.plane]
  const out = f.reverse ? `-${n}` : n
  // A standard hole is written out as the numbers the table gives.
  let std: ReturnType<typeof standardHole> | null = null
  try {
    std = f.standard ? standardHole(f.standard) : null
  } catch {
    /* the kernel reports it */
  }
  const depth = f.depth !== undefined ? py(f.depth) : std?.depth !== undefined ? String(std.depth) : "1000"
  const r = `${std ? std.d : py(f.d ?? 0)} / 2`
  const cbore = f.cbore ? { d: py(f.cbore.d), depth: py(f.cbore.depth) } : std?.cbore && { d: String(std.cbore.d), depth: String(std.cbore.depth) }
  const csink = f.csink ? { d: py(f.csink.d), angle: f.csink.angle !== undefined ? py(f.csink.angle) : "90" } : std?.csink && { d: String(std.csink.d), angle: "90" }
  let tool = `Cylinder(${r}, ${depth}, align=(Align.CENTER, Align.CENTER, Align.MAX))`
  if (cbore) tool += ` + Cylinder(${cbore.d} / 2, ${cbore.depth}, align=(Align.CENTER, Align.CENTER, Align.MAX))`
  if (csink) {
    const R = `${csink.d} / 2`
    const a = csink.angle
    tool += ` + Cone(${r}, ${R}, (${R} - ${r}) / tan(${a} / 2), align=(Align.CENTER, Align.CENTER, Align.MAX))`
  }
  const at = f.at.map(([x, y]) => `(${py(x)}, ${py(y)})`).join(", ")
  return [
    ...(std ? [`# ${std.label}${std.thread ? ta("：只钻底孔，装饰螺纹不导出", ": tap drill only; the cosmetic thread isn't exported") : ""}`] : []),
    `hole_plane = ${sketchPlane(f.on)}`,
    `${ref("tool", f.id)} = Compound([Plane(origin=hole_plane.from_local_coords(xy), z_dir=${out}) * (${tool}) for xy in [${at}]])`,
    combine(f.id, "cut"),
  ]
}
