import type { FeatureOf, Point, SketchShape, Tree } from "../../dsl"
import { pathCurve, points, py, pyInt, ref, segment, sketchPlane, xy } from "../../build123d"

export function sketch(f: FeatureOf<"sketch">, tree: Tree): string[] {
  const regions = f.shapes.filter((s) => s.type !== "path")
  const paths = f.shapes.filter((s) => s.type === "path")
  const out: string[] = []
  // A sketch an `onto` extrusion uses keeps its plane: resolved now, while the face it sits on still exists.
  const keepPlane = tree.features.some((x) => x.op === "extrude" && x.onto && x.sketch === f.id)
  if (keepPlane) out.push(`${ref("plane", f.id)} = ${sketchPlane(f.on)}`)
  const pl = keepPlane ? ref("plane", f.id) : sketchPlane(f.on)
  if (regions.length) {
    const [first, ...rest] = regions
    const body = rest.reduce((acc, s) => `${acc} ${"cut" in s && s.cut ? "-" : "+"} ${shape2d(s)}`, shape2d(first))
    out.push(`${ref("sk", f.id)} = ${pl} * (${body})`)
  }
  // An open path: a curve for thin walls (trace), its points for ribs.
  if (paths[0]?.type === "path") out.push(`${ref("path", f.id)} = ${sketchPlane(f.on)} * (${shape2d(paths[0])})`, `${ref("plane", f.id)} = ${sketchPlane(f.on)}`, `${ref("pts", f.id)} = ${pathPointsPy(paths[0].points)}`)
  return out
}

function shape2d(s: SketchShape): string {
  const at = s.type !== "polyline" && s.type !== "path" && s.center ? `Pos(${py(s.center[0])}, ${py(s.center[1])}) * ` : ""
  switch (s.type) {
    case "rect":
      return s.r !== undefined ? `${at}RectangleRounded(${py(s.w)}, ${py(s.h)}, ${py(s.r)})` : `${at}Rectangle(${py(s.w)}, ${py(s.h)})`
    case "circle":
      return `${at}Circle(${py(s.d)} / 2)`
    case "polygon":
      return `${at}RegularPolygon(${py(s.d)} / 2, ${pyInt(s.sides)}${s.rotate !== undefined ? `, rotation=${py(s.rotate)}` : ""})`
    case "text":
      // Needs Noto Sans SC installed (or font_path=…) for the same outlines as the studio.
      // JSON.stringify escapes quotes, backslashes and line breaks: one line, a valid Python literal.
      return `${at}Text(${JSON.stringify(String(s.text))}, ${py(s.size)}, font="Noto Sans SC"${s.angle !== undefined ? `, rotation=${py(s.angle)}` : ""})`
    case "slot":
      return `${at}SlotOverall(${py(s.length)}, ${py(s.width)}${s.angle !== undefined ? `, rotation=${py(s.angle)}` : ""})`
    case "path":
      return pathCurve(s.points)
    case "polyline": {
      const pts = points(s.points)
      const segs: string[] = []
      const rounded: string[] = []
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i].to
        const next = pts[(i + 1) % pts.length]
        if (i === pts.length - 1 && !next.via && !next.spline && JSON.stringify(a) === JSON.stringify(pts[0].to)) break
        segs.push(segment(a, next))
        if (next.r !== undefined) rounded.push(`(${xy(next.to)}, ${py(next.r)})`)
      }
      const face = `make_face([${segs.join(", ")}])`
      return rounded.length ? `round_corners(${face}, [${rounded.join(", ")}])` : face
    }
  }
}

/** An open path's corner points, for the rib helper (arcs by their end points). */
function pathPointsPy(raw: Point[]): string {
  return `[${points(raw)
    .map((p) => p.to)
    .map((p) => `(${py(p[0])}, ${py(p[1])})`)
    .join(", ")}]`
}
