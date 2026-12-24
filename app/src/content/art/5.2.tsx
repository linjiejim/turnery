import { Arrow, Dot, Line, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { offsetSection, outerSection } from "@/content/lessons/offset-thicken.section"
import { ACCENT, Block, Face, Hatch, Lens } from "./parts"
import { flat, iso, trace, type P3, type Vertex } from "./parts/iso"
import { along, Patch, type Surface } from "./parts/surface"

/** The lesson's panel, 120 × 80: its ends arched 8, its sides 6, and in the middle `rise` more than its edges ask for. Heights doubled. */
const panel = (rise: number): Surface => (u, v) => {
  const [x, y] = [2 * u - 1, 2 * v - 1]
  return [60 * x, 40 * y, 2 * (8 * (1 - y * y) + 6 * (1 - x * x) + rise * (1 - x * x) * (1 - y * y))]
}
const [byEdges, byNet] = [iso(82, 100, 0.74), iso(238, 100, 0.74)]
const EDGES = [(t: number) => [t, 0], (t: number) => [t, 1], (t: number) => [0, t], (t: number) => [1, t]] as ((t: number) => [number, number])[]
const MIDDLE = [(t: number) => [t, 0.5], (t: number) => [0.5, t]] as ((t: number) => [number, number])[]

/** Two surfaces side by side, as sections in X and Z: A a cubic, B of degree 5 with its first three rows placed by A's end so that curvature matches. */
const bezier = (points: readonly (readonly [number, number])[], t: number) => {
  let row = points.map((p) => [...p])
  while (row.length > 1) row = row.slice(1).map((p, i) => [row[i][0] + (p[0] - row[i][0]) * t, row[i][1] + (p[1] - row[i][1]) * t])
  return row[0]
}
const A = [[-66, 6], [-44, 10], [-22, 11], [0, 8]] as const
const [slope, turn] = [[3 * 22, 3 * -3], [0, 6 * -4]]
const S = 0.62
const Q1 = [(S * slope[0]) / 5, 8 + (S * slope[1]) / 5] as const
const Q2 = [2 * Q1[0], 2 * Q1[1] - 8 + (S * S * turn[1]) / 20] as const
const B = [[0, 8], Q1, Q2, [28, 3], [38, -10], [42, -30]] as const
const crown = (y: number) => 5 * (1 - (y / 45) ** 2)
const strip = (section: readonly (readonly [number, number])[]): Surface => (u, v) => {
  const [x, z] = bezier(section, u)
  const y = 45 - 90 * v
  return [x, y, z + crown(y)]
}
const joined = iso(172, 88, 1.08)

const [open, closed] = [iso(80, 104, 1.02), iso(240, 104, 1.02)]

/** The lesson's outer section, its left shoulder R1.5, and every point of it moved in by a wall of 2.5. */
const skin = outerSection(1.5, -45)
const inner = offsetSection(skin, 2.5, "in")
const body = flat(220, 134, 2)
const close = flat(474, 296, 10)
const outline = skin.map(({ p }): Vertex => [p[0], p[1]])
const inside = inner.map(({ p }): Vertex => [p[0], p[1]])

export default {
  // from its four edges alone the middle of a panel comes out where it likes; given the curves across it, it is where they are
  "surface-from-curves": (
    <>
      <Patch at={byEdges} f={panel(0)} lines="soft" />
      <Line d={MIDDLE.map((path) => along(byEdges, panel(12), path)).join("")} tone="mid" dash />
      <Line d={EDGES.map((path) => along(byEdges, panel(0), path)).join("")} color={ACCENT} width={STROKE.subject} />
      <Patch at={byNet} f={panel(12)} lines="soft" />
      <Line d={[...EDGES, ...MIDDLE].map((path) => along(byNet, panel(12), path)).join("")} color={ACCENT} width={STROKE.subject} />
    </>
  ),

  // matching with G2 takes the first three rows of B's control points: one for position, one for the tangent, one for curvature
  "surface-matching": (
    <>
      <Patch at={joined} f={strip(A)} cells={[4, 5]} lines="soft" />
      <Patch at={joined} f={strip(B)} cells={[4, 5]} lines="soft" />
      {B.map(([x, z], row) => (
        <g key={row}>
          <Line d={trace(joined, [45, 15, -15, -45].map((y): P3 => [x, y, z + crown(y) + 1]))} color={row < 3 ? ACCENT : undefined} tone="mid" width={row < 3 ? STROKE.join : STROKE.thin} />
          {[45, 15, -15, -45].map((y) => {
            const [cx, cy] = joined(x, y, z + crown(y) + 1)
            return <Dot key={y} x={cx} y={cy} r={row < 3 ? 4 : 2.5} tone={row < 3 ? "ink" : "mid"} color={row < 3 ? ACCENT : undefined} />
          })}
        </g>
      ))}
    </>
  ),

  // edges that belong to one face only are where the skin is open; with every seam closed it is a solid. The front wall is
  // 8 short and the right one 9 too tall here, to be seen: the lesson's gap is 0.8
  "trim-stitch": (
    <>
      <Face at={open} facing="side" points={[[-50, -30, 0], [-50, 30, 0], [-50, 30, 26], [-50, -30, 26]]} />
      <Face at={open} facing="front" points={[[-50, 30, 0], [50, 30, 0], [50, 30, 26], [-50, 30, 26]]} />
      <Face at={open} facing="top" points={[[-50, -30, 26], [50, -30, 26], [50, 30, 26], [-50, 30, 26]]} />
      <Face at={open} facing="front" points={[[-50, -30, 0], [50, -30, 0], [50, -30, 18], [-50, -30, 18]]} />
      <Face at={open} facing="side" points={[[50, -30, 0], [50, 30, 0], [50, 30, 35], [50, -30, 35]]} />
      <Line d={trace(open, [[-50, -30, 18], [50, -30, 18]]) + trace(open, [[-50, -30, 26], [50, -30, 26]]) + trace(open, [[50, -30, 18], [50, -30, 35], [50, 30, 35], [50, 30, 26]])} color={ACCENT} width={STROKE.subject} />
      <Arrow x={148} y={136} w={24} />
      <Block at={closed} x={[-50, 50]} y={[-30, 30]} z={[0, 26]} />
    </>
  ),

  // moved in by more than the shoulder's radius, the inner line runs past the center of the bend, turns back and crosses itself
  "offset-thicken": (
    <>
      <Line d={body(outline, false)} tone="ink" width={STROKE.subject} />
      <Line d={body(inside, false)} color={ACCENT} width={STROKE.join} />
      <Lens x={72} y={90} r={56} spot={[139, 90]}>
        <Hatch d={close([...outline, ...inside.toReversed()])} />
        <Line d={close(outline, false)} tone="ink" width={STROKE.subject} />
        <Line d={close(inside, false)} color={ACCENT} width={STROKE.subject} />
      </Lens>
    </>
  ),
} satisfies ChapterArt
