import { Line, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT } from "./parts"
import { iso, type P3 } from "./parts/iso"
import { along, Patch, Zebra, type Surface } from "./parts/surface"

/*
 * The lesson's shoulder: a top 55 long and a side 45 high, met by an edge, by a fillet of R14, or by a blend whose
 * curvature starts from nothing and goes back to it. The whole section is turned about a far axis, so that top and side
 * bulge a little, as real ones do.
 */
const [TOP, SIDE, R] = [55, 45, 14]
type Blend = "G0" | "G1" | "G2"
/** How far from the corner the blend starts. */
const REACH = { G0: 0, G1: R, G2: 1.5 * R }
const quintic = (t: number) => {
  let row = [-1.5, -0.9, -0.45, 0, 0, 0].map((x, i) => [x * R, -[0, 0, 0, 0.45, 0.9, 1.5][i] * R])
  while (row.length > 1) row = row.slice(1).map((p, i) => [row[i][0] + (p[0] - row[i][0]) * t, row[i][1] + (p[1] - row[i][1]) * t])
  return row[0]
}
/** The section from the far end of the top (0) over the corner to the foot of the side (3), a unit to each piece. */
const section = (blend: Blend, s: number): readonly [number, number] => {
  const reach = REACH[blend]
  if (s <= 1) return [-TOP + (TOP - reach) * s, 0]
  if (s >= 2) return [0, -reach - (SIDE - reach) * (s - 2)]
  if (blend === "G0") return [0, 0]
  if (blend === "G2") return quintic(s - 1) as [number, number]
  const a = ((s - 1) * Math.PI) / 2
  return [-R + R * Math.sin(a), -R + R * Math.cos(a)]
}
/** Round the axis (1, 0, −1) through a center 240 away below the corner. */
const bulge = ([x, z]: readonly [number, number], y: number): P3 => {
  const c = 240 / Math.SQRT2
  const out = (x + c + z + c) / Math.SQRT2
  const across = (x - z) / Math.SQRT2
  const a = y / 240
  return [(out * Math.cos(a) + across) / Math.SQRT2 - c, out * Math.sin(a), (out * Math.cos(a) - across) / Math.SQRT2 - c]
}
const piece = (blend: Blend, from: number): Surface => (u, v) => bulge(section(blend, from + u), 42 - 84 * v)
const SHOULDERS = [
  { blend: "G0", at: iso(77, 70, 0.78) },
  { blend: "G1", at: iso(175, 70, 0.78) },
  { blend: "G2", at: iso(273, 70, 0.78) },
] as const

/** Three ways to be curved both ways at once, 60 across, and the two directions a surface bends most and least: they agree, one of them is straight, they oppose. */
const ACROSS: ((t: number) => [number, number])[] = [(t) => [t, 0.5], (t) => [0.5, t]]
const CORNERS: ((t: number) => [number, number])[] = [(t) => [t, t], (t) => [t, 1 - t]]
const BENDS = [
  { sign: ">", x: 62, z: (x: number, y: number) => 16 - (x * x + y * y) / 70, main: ACROSS },
  { sign: "=", x: 160, z: (x: number) => 14 - (x * x) / 45, main: ACROSS },
  { sign: "<", x: 258, z: (x: number, y: number) => 3 + (x * y) / 46, main: CORNERS },
]

export default {
  // the stripes are what each shoulder really mirrors: they break at an edge, kink where a fillet starts and ends, and flow over a G2 blend
  "zebra-stripes": SHOULDERS.map(({ blend, at }) => (
    <g key={blend}>
      {(blend === "G0" ? [0, 2] : [0, 1, 2]).map((from) => (
        <g key={from}>
          <Patch at={at} f={piece(blend, from)} cells={[3, 3]} lines={false} />
          <Zebra at={at} f={piece(blend, from)} freq={6} tubes={[0.22, 1, 0]} />
        </g>
      ))}
      <Word x={at(-14, 0, 0)[0]} y={154} size={15} middle>
        {blend}
      </Word>
    </g>
  )),

  // Gaussian curvature is the product of the two main bends: a dome's is positive, a cylinder's nothing (so it rolls out flat), a saddle's negative
  "curvature-analysis": BENDS.map(({ sign, x, z, main }) => {
    const at = iso(x, 90, 0.86)
    const f: Surface = (u, v) => [60 * u - 30, 60 * v - 30, z(60 * u - 30, 60 * v - 30)]
    return (
      <g key={sign}>
        <Patch at={at} f={f} cells={[6, 6]} lines="soft" />
        <Line d={main.map((path) => along(at, f, path)).join("")} color={ACCENT} width={STROKE.subject} />
        <Word x={x} y={150} size={16} middle>
          {`K ${sign} 0`}
        </Word>
      </g>
    )
  }),
} satisfies ChapterArt
