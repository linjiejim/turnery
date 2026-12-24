import { Dot, Line, Mark, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { t } from "@/lib/i18n"
import { breakpoints, clampedKnots, pointAt, sampleCurve, type Nurbs } from "@/content/lessons/nurbs-curves.nurbs"
import { ACCENT, Face } from "./parts"
import { arc, iso, poly, trace, type P3, type Vertex } from "./parts/iso"
import { Comb, Patch, type Surface } from "./parts/surface"

/** A body 96 × 72 × 30, corners R22, its top edge blended over 11: the big faces, the bands between them, the corner pieces. */
const [A, B, CORNER, BLEND, HIGH] = [48, 36, 22, 11, 30]
const layout = iso(160, 106, 1.42)
/** A stretch of the outline from above: a point on it, and the direction out of the body there. */
type Along = (t: number) => { x: number; y: number; n: readonly [number, number] }
const straight = (from: readonly [number, number], to: readonly [number, number], n: readonly [number, number]): Along => (s) => ({ x: from[0] + (to[0] - from[0]) * s, y: from[1] + (to[1] - from[1]) * s, n })
const round = (cx: number, cy: number, a: number): Along => (s) => {
  const w = ((a + 90 * s) * Math.PI) / 180
  return { x: cx + CORNER * Math.cos(w), y: cy + CORNER * Math.sin(w), n: [Math.cos(w), Math.sin(w)] }
}
const [X, Y] = [A - CORNER, B - CORNER]
/** All eight, the ones furthest from the reader first. */
const SIDES: { path: Along; corner?: boolean }[] = [
  { path: straight([X, B], [-X, B], [0, 1]) },
  { path: round(-X, Y, 90), corner: true },
  { path: straight([-A, Y], [-A, -Y], [-1, 0]) },
  { path: round(X, Y, 0), corner: true },
  { path: round(-X, -Y, 180), corner: true },
  { path: straight([A, -Y], [A, Y], [1, 0]) },
  { path: straight([-X, -B], [X, -B], [0, -1]) },
  { path: round(X, -Y, 270), corner: true },
]
const wall = (path: Along): Surface => (u, v) => {
  const { x, y } = path(u)
  return [x, y, (HIGH - BLEND) * v]
}
const band = (path: Along): Surface => (u, v) => {
  const { x, y, n } = path(u)
  const w = (v * Math.PI) / 2
  const inward = BLEND * (1 - Math.cos(w))
  return [x - n[0] * inward, y - n[1] * inward, HIGH - BLEND + BLEND * Math.sin(w)]
}
const LID: Vertex[] = [270, 0, 90, 180].flatMap((a, i) => arc([X, X, -X, -X][i], [-Y, Y, Y, -Y][i], CORNER - BLEND, a, a + 90))

/** The lesson's pillow, not a turned shape: its rim, and its height over the plan. */
const height = (x: number, y: number) => 28 - 0.0105 * (x * x + y * y) - 4e-6 * (x ** 4 + y ** 4)
const rim = (u: number): readonly [number, number] => {
  const q = Math.min(3, Math.floor(u * 4))
  const s = u * 4 - q
  const [c, d] = [[1, 0], [0, 1], [-1, 0], [0, -1]][q]
  const [across, on] = [30 * ((1 - s) ** 3 + 3 * s * (1 - s) ** 2 + 3 * 0.05 * s * s * (1 - s)), 30 * (3 * 0.95 * s * (1 - s) ** 2 + 3 * s * s * (1 - s) + s ** 3)]
  return [c * across - d * on, d * across + c * on]
}
/** Every meridian runs from the rim to the top: one whole side of the surface is shrunk to that point. */
const pole: Surface = (u, v) => {
  const [x, y] = rim(u)
  const r = 1 - v
  return [x * r, y * r, height(x * r, y * r)]
}
const [collapsed, trimmed] = [iso(82, 118, 1.62), iso(238, 118, 1.62)]
/** Where a straight line across the plan enters and leaves the rim. */
const RIM = range(96).map((i) => rim(i / 96))
const chord = (c: number, axis: 0 | 1) => {
  const cuts = RIM.flatMap((p, i) => {
    const q = RIM[(i + 1) % 96]
    return p[axis] > c !== q[axis] > c ? [p[1 - axis] + ((q[1 - axis] - p[1 - axis]) * (c - p[axis])) / (q[axis] - p[axis])] : []
  })
  return [Math.min(...cuts), Math.max(...cuts)]
}
const straightLine = (c: number, axis: 0 | 1) => {
  const [a, b] = chord(c, axis)
  return trace(trimmed, range(25).map((i): P3 => {
    const w = a + ((b - a) * i) / 24
    const [x, y] = axis ? [w, c] : [c, w]
    return [x, y, height(x, y)]
  }))
}

/** The same six points read as four spans, three, or one. */
const SIX: [number, number][] = [[-42, -14], [-30, 9], [-10, 20], [13, 20], [32, 7], [42, -14]]
const READINGS = [
  { x: 60, p: 2, name: t("4 跨", "4 spans") },
  { x: 160, p: 3, name: t("3 跨", "3 spans") },
  { x: 260, p: 5, name: t("1 跨", "1 span") },
]

export default {
  // big calm faces first, bands of transition between them, small pieces only where three bands meet
  "patch-layout": (
    <>
      {SIDES.map(({ path, corner }, i) => (
        <g key={i}>
          <Patch at={layout} f={wall(path)} cells={corner ? [4, 3] : [5, 3]} lines="soft" solid />
          <Patch at={layout} f={band(path)} cells={corner ? [4, 3] : [5, 3]} lines="soft" color={ACCENT} solid />
        </g>
      ))}
      <Face at={layout} facing="top" points={LID.map(([x, y]): P3 => [x, y, HIGH])} />
      <Line d={[-24, 0, 24].map((x) => trace(layout, [[x, -B + BLEND, HIGH], [x, B - BLEND, HIGH]])).join("") + [-12, 12].map((y) => trace(layout, [[-A + BLEND, y, HIGH], [A - BLEND, y, HIGH]])).join("")} tone="soft" />
    </>
  ),

  // a side shrunk to a point: every line runs into it, and the normal there is anyone's guess; one four-sided face trimmed to the same rim has no such point
  singularities: (
    <>
      <Patch at={collapsed} f={pole} cells={[20, 5]} closed />
      <Dot x={collapsed(0, 0, 28)[0]} y={collapsed(0, 0, 28)[1]} r={5} color={ACCENT} tone="ink" />
      <Patch at={trimmed} f={pole} cells={[40, 8]} lines={false} closed />
      <Line d={[-24, -16, -8, 0, 8, 16, 24].flatMap((c) => [straightLine(c, 0), straightLine(c, 1)]).join("")} tone="mid" />
      <Mark x={82} y={156} r={8} />
      <Mark x={238} y={156} r={8} ok />
    </>
  ),

  // read at degree 2 the comb jumps at every knot, at degree 3 it kinks there; one span of degree 5 has no knots inside at all
  "bezier-class-a": READINGS.map(({ x, p, name }) => {
    const curve: Nurbs = { pts: SIX, p, U: clampedKnots(6, p) }
    const at = ([u, v]: readonly [number, number]) => [x + u, 96 - v] as const
    return (
      <g key={p}>
        <Comb x={x} y={96} k={1} samples={sampleCurve(curve, p === 5 ? 48 : 16)} size={560} color={ACCENT} every={4} />
        <Line d={poly(SIX.map(at))} tone="mid" />
        {breakpoints(curve).slice(1, -1).map((u) => (
          <circle key={u} cx={at(pointAt(curve, u))[0]} cy={at(pointAt(curve, u))[1]} r={3} className="fill-popover stroke-foreground" strokeWidth={STROKE.thin} />
        ))}
        <Word x={x} y={148} size={14} middle>
          {name}
        </Word>
      </g>
    )
  }),
} satisfies ChapterArt
