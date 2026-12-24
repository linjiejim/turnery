import { Line, Mark, range, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Dim, hull, Rods, Shape, through } from "./parts"
import { arc, flat, iso, poly, rect, shadeOf, trace, type Facing, type P3, type Vertex, type View } from "./parts/iso"

const DEG = Math.PI / 180

/*
 * visual-thinning: the front of the lesson's 36 high router from the side. The seated reader's eye is 600 in front of
 * it and 450 above the desk; what they see of the side is what lies between two of their sight lines.
 */
const LOOK = Math.atan2(450 - 18, 600)
const SLABS = [
  { x: 92, outline: [[0, 0], [0, 36]], from: 0, to: 36, looks: 29 },
  { x: 238, outline: [[14, 0], [0, 9], [0, 30], [6, 36]], from: 9, to: 30, looks: 17 },
] satisfies { x: number; outline: Vertex[]; from: number; to: number; looks: number }[]
/** On the sight line through height `z` of the front edge, where a screen square to it and `d` in front of the foot stands. */
const toEye = (z: number, d: number): Vertex => {
  const far = d - z * Math.sin(LOOK)
  return [-far * Math.cos(LOOK), z + far * Math.sin(LOOK)]
}

/** The lesson's 120 × 80 × 64 housing with its vertical edges, top loop and bottom loop rounded; the radii in that order. */
function Housing({ at, radii: [side, top, foot] }: { at: View; radii: [number, number, number] }) {
  /** The outline at one height; a rounded edge moves it in, and its corners tighten by as much. */
  const slice = (z: number): P3[] => {
    const inset = z < foot ? foot - Math.sqrt(foot ** 2 - (foot - z) ** 2) : z > 64 - top ? top - Math.sqrt(Math.max(0, top ** 2 - (z - 64 + top) ** 2)) : 0
    return rect([inset - 60, 60 - inset], [inset - 40, 40 - inset], Math.max(0.01, side - inset)).map(([x, y]) => [x, y, z])
  }
  const between = (z0: number, z1: number) => hull(range(13).flatMap((i) => slice(z0 + ((z1 - z0) * i) / 12).map((p) => at(...p))))
  const [low, high] = [foot, 64 - top]
  /** A flat wall, between the rounded edges on either side of it. */
  const wall = (a: P3, b: P3) => trace(at, [[a[0], a[1], low], [b[0], b[1], low], [b[0], b[1], high], [a[0], a[1], high]], true)
  const face = (d: string, facing: Facing) => <Shape d={d} shade={shadeOf(facing)} line={false} />
  const flats = [wall([side - 60, -40, 0], [60 - side, -40, 0]), wall([60, side - 40, 0], [60, 40 - side, 0]), trace(at, slice(64), true)]
  return (
    <>
      <Shape d={between(0, high)} color={ACCENT} line={false} />
      <Shape d={between(high, 64)} color={ACCENT} line={false} />
      {face(flats[0], "front")}
      {face(flats[1], "side")}
      {face(flats[2], "top")}
      <Line d={flats.join("") + between(low, 64)} tone="mid" />
      <Line d={trace(at, slice(high).slice(0, 16))} tone="mid" />
      <Line d={between(0, 64)} tone="ink" width={STROKE.join} />
    </>
  )
}

/*
 * character-lines: the lesson's panel, 260 long and 140 over its crown, seen from 12° above and to the left. Its normal
 * leans back 15° at the line and turns with the crown (R350), and by the crease's 16° within a radius of 6. From
 * x = −30 to 120 the crease dies away.
 */
const panel = (() => {
  const [turn, up] = [22 * DEG, Math.atan(Math.tan(12 * DEG) * Math.cos(22 * DEG))]
  const at = (x: number, y: number, z: number): [number, number] => [
    161 + 0.97 * (x * Math.cos(turn) - y * Math.sin(turn)),
    93 - 0.97 * (x * Math.sin(turn) * Math.sin(up) + y * Math.cos(turn) * Math.sin(up) + z * Math.cos(up)),
  ]
  return at
})()
const creaseAt = (x: number) => {
  const u = Math.max(0, Math.min(1, (x + 30) / 150))
  return 16 * DEG * (1 - u * u * (3 - 2 * u))
}
/** Which way the panel faces, `s` along the section from the line: above the horizontal, towards the reader. */
const facing = (x: number, s: number) => 15 * DEG + s / 350 + Math.max(-creaseAt(x) / 2, Math.min(creaseAt(x) / 2, s / 6))
/** The panel at `x`, `s` along the section from the line. */
const onPanel = (x: number, s: number) => {
  const steps = Math.ceil(Math.abs(s)) || 1
  const [y, z] = range(steps).reduce(([y, z], i) => {
    const lean = facing(x, (s * (i + 0.5)) / steps)
    return [y + (Math.sin(lean) * s) / steps, z + (Math.cos(lean) * s) / steps]
  }, [0, 0])
  return panel(x, y, z)
}
/** Where on the section the panel faces `lean`; it faces higher the further up. */
const where = (x: number, lean: number) => {
  let [a, b] = [-70, 70]
  for (let i = 0; i < 30; i++) {
    const mid = (a + b) / 2
    if (facing(x, mid) < lean) a = mid
    else b = mid
  }
  return a
}
const xs = range(66).map((i) => i * 4 - 130)
const ss = range(36).map((i) => i * 4 - 70)
/** The lamp, 26° up and 6° across, shows where the panel faces halfway between it and the eye, 12° up: 19°, ±1.5°. */
const highlight = poly([...xs.map((x) => onPanel(x, where(x, 20.5 * DEG))), ...xs.toReversed().map((x) => onPanel(x, where(x, 17.5 * DEG)))], true)

/** The lesson's kettle from the side, 209 high, and what the hand needs in its handle: four fingers, 85. */
const KETTLE = {
  base: rect([-83, 83], [0, 14], 2),
  body: [[-80, 14], [80, 14], [65.6, 184], [-65.6, 184]],
  lid: arc(0, 0, 1, 0, 180).map(([u, v]) => [u * 65.6, 184 + v * 14]),
  knob: rect([-8, 8], [196, 209]),
  spout: [[-65, 157.6], [-78.5, 141.6], [-106.7, 170.4], [-101.6, 176.5]],
} satisfies Record<string, Vertex[]>
/** The middle of the handle's grip, 16 thick: it leaves the body at 175.5 and comes back at 61.6. */
const HANDLE: [number, number][] = [[64, 175.5], [90, 172], [122, 143.8], [122, 88], [97, 58.4], [73.6, 61.6]]

function Kettle({ x, y, k, size }: { x: number; y: number; k: number; size: number }) {
  const on = flat(x, y, k * size)
  return (
    <>
      <Rods of={[{ d: on(through(HANDLE), false), w: 16 * k * size }]} />
      <Shape d={on(KETTLE.spout)} />
      <Shape d={on(KETTLE.body)} shade={0.09} />
      <Shape d={on(KETTLE.lid)} />
      <Shape d={on(KETTLE.knob)} shade={0.44} />
      <Shape d={on(KETTLE.base)} shade={0.44} />
      {range(4).map((i) => (
        <ellipse key={i} cx={x + 99 * k * size} cy={y - 118 * k * size + (i - 1.5) * 21.25 * k} rx={9.5 * k} ry={10.3 * k} fill={ACCENT} fillOpacity={0.85} />
      ))}
    </>
  )
}

export default {
  // the same 36 seen from a chair: a straight side looks 29; tucked in below, chamfered on top, it looks 17
  "visual-thinning": SLABS.map(({ x, outline, from, to, looks }) => {
    const on = flat(x, 156, 2)
    const [low, high] = [toEye(from, 35), toEye(to, 35)]
    const screen = [low, high].map(([u, v]) => [x + 2 * u, 156 - 2 * v] as const)
    return (
      <g key={x}>
        <path d={on([[0, from], low, high, [0, to]])} fill={ACCENT} fillOpacity={0.14} />
        <Shape d={`${on([[34, 0], ...outline, [33, 36]], false)}C${x + 74} 104 ${x + 58} 128 ${x + 68} 156Z`} line={false} />
        <Line d={on([[34, 0], ...outline, [33, 36]], false)} tone="ink" width={STROKE.join} />
        <Line d={`M${x - 40} 156H${x + 72}`} />
        <Line d={on([[0, from], low], false) + on([[0, to], high], false)} color={ACCENT} />
        <Line d={on([[0, from], [0, to]], false)} color={ACCENT} width={STROKE.subject} />
        <Dim from={screen[0]} to={screen[1]} by={[-6 * Math.cos(LOOK), -6 * Math.sin(LOOK)]} color={ACCENT} size={14}>
          {looks}
        </Dim>
        <Dim from={[x + 34, 156]} to={[x + 34, 84]} by={[0.1, 0]} size={14}>
          36
        </Dim>
      </g>
    )
  }),

  // the same housing: R12 on every edge, so no edge leads; then R24, R8 and R3, vertical, top and bottom
  "fillet-hierarchy": (
    <>
      <Housing at={iso(88, 116, 0.82)} radii={[12, 12, 12]} />
      <Housing at={iso(232, 116, 0.82)} radii={[24, 8, 3]} />
    </>
  ),

  // the crease holds the lamp's reflection to a thin line; where it dies away, the light leaves it and spreads over the face
  "character-lines": (
    <>
      <Shape d={poly([...ss.map((s) => onPanel(-130, s)), ...ss.toReversed().map((s) => onPanel(130, s))], true)} />
      <Line d={poly(xs.filter((x) => x <= 120).map((x) => onPanel(x, 0)))} tone="mid" />
      <path d={highlight} fill={ACCENT} />
      <Line d={highlight} color={ACCENT} width={STROKE.join} />
    </>
  ),

  // half the size, the handle's opening halves too; the four fingers that go through it don't
  "proportion-scale": (
    <>
      <Kettle x={92} y={164} k={0.7} size={1} />
      <Kettle x={242} y={164} k={0.7} size={0.5} />
      <Mark x={174} y={30} ok />
      <Mark x={290} y={78} />
    </>
  ),
} satisfies ChapterArt
