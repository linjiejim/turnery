import type { FeatureOf } from "../../dsl"
import { combine, points, py, ref, segment, sketchPlane, xy } from "../../build123d"

export function sweep(f: FeatureOf<"sweep">): string[] {
  const pts = points(f.path.points)
  const pl = sketchPlane(f.path.on)
  const straight = pts.every((p) => !p.via && !p.spline)
  const wire =
    straight && f.path.corner !== undefined
      ? `FilletPolyline(${pts.map((p) => xy(p.to)).join(", ")}, radius=${py(f.path.corner)})`
      : `Wire([${pts
          .slice(1)
          .map((p, i) => segment(pts[i].to, p))
          .join(", ")}])`
  const prof = f.profile.type === "circle" ? `Circle(${py(f.profile.d)} / 2)` : `Rectangle(${py(f.profile.w)}, ${py(f.profile.h)})`
  return [
    `${ref("path", f.id)} = ${pl} * ${wire}`,
    `t0 = ${ref("path", f.id)} % 0`,
    `${ref("prof", f.id)} = Plane(origin=${ref("path", f.id)} @ 0, x_dir=t0.cross(${pl}.z_dir), z_dir=-t0) * ${prof}`,
    `${ref("tool", f.id)} = sweep(${ref("prof", f.id)}, path=${ref("path", f.id)})`,
    combine(f.id, f.mode),
  ]
}
