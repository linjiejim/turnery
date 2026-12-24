import { Arrow, Dot, Line, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Chain, Cylinder, Datum, Dim, Extrude, Hatch, Sketch } from "./parts"
import { arc, circle, flat, iso, rect, trace, type P3, type Vertex } from "./parts/iso"

const drawn = iso(80, 86, 1.05)
const pulled = iso(230, 98, 1.1)

/** A rectangle's four corners before anything holds them, and as the constraints leave it: 60 × 40. */
const LOOSE: Vertex[] = [[-31, -17], [24, -23], [33, 19], [-23, 24]]
const BOX = rect([-30, 30], [-20, 20])
const SKETCHES = [
  { x: 52, points: LOOSE, free: 8, color: ACCENT },
  { x: 148, points: BOX, free: 4, color: ACCENT },
  { x: 242, points: BOX, free: 0 },
]

/** Half an outline by its corners, each rounded by its radius, from the center line round and back to it. */
const PROFILE: Vertex[] = [[0, 0], ...arc(30, 8, 8, -90, 0), ...arc(30, 16, 8, 0, 90), ...arc(26, 30, 6, 270, 180), ...arc(12, 46, 8, 0, 90), [0, 54]]
/** The same outline moved 5 inwards: outside corners lose 5 of their radius, the inside corner gains it. */
const OFFSET: Vertex[] = [[0, 5], ...arc(30, 8, 3, -90, 0), ...arc(30, 16, 3, 0, 90), ...arc(26, 30, 11, 270, 180), ...arc(12, 46, 3, 0, 90), [0, 49]]
const mirrored = (half: Vertex[]): Vertex[] => half.map(([u, v]) => [-u, v])
const bracket = flat(160, 160, 2.6)

/** The cover plate made 40 longer, drawn from the middle of the base it bolts to: where its ends and its holes go. */
const PLATES = [
  { y: 35, ends: [-40, 80], holes: [-20, 60], dims: [[-40, -20], [60, 80]] },
  { y: 90, ends: [-40, 80], holes: [-20, 20], dims: [[-40, -20], [-20, 20]] },
  { y: 145, ends: [-60, 60], holes: [-20, 20], dims: [[-20, 20]] },
] as const
function Plate({ x, y, ends, holes }: { x: number; y: number; ends: readonly [number, number]; holes: readonly [number, number] }) {
  const view = flat(x, y, 0.95)
  return (
    <>
      <path d={view(rect(ends, [-20, 20]))} className="fill-popover" />
      <Line d={view(rect(ends, [-20, 20])) + holes.map((h) => view(circle(h, 0, 4))).join("")} tone="ink" />
    </>
  )
}

/** The teardown's gear: module 1.5, 18 teeth, 8 wide, 20° pressure angle, its flanks the involute of the base circle. */
const [M, Z, ANGLE] = [1.5, 18, Math.PI / 9]
const PITCH = (M * Z) / 2
const [BASE, TIP, ROOT] = [PITCH * Math.cos(ANGLE), PITCH + M, PITCH - 1.25 * M]
const inv = (a: number) => Math.tan(a) - a
const FLANK = range(8).map((i) => {
  const r = BASE + ((TIP - BASE) * i) / 7
  return [r, Math.PI / (2 * Z) + inv(ANGLE) - inv(Math.acos(BASE / r))] as const
})
const polar = (r: number, a: number, curved?: boolean): Vertex => [r * Math.cos(a), r * Math.sin(a), curved]
const tooth = (turn: number): Vertex[] => [
  polar(ROOT, turn - FLANK[0][1]),
  ...FLANK.map(([r, a], i) => polar(r, turn - a, i < 7)),
  ...FLANK.toReversed().map(([r, a], i) => polar(r, turn + a, i < 7)),
  polar(ROOT, turn + FLANK[0][1]),
]
const blank = iso(84, 104, 3.5)
const gear = iso(236, 104, 3.5)

const tray = flat(160, 128, 3.2)

export default {
  // a 60 × 40 rectangle on the top plane, pulled 20 up along the plane's normal
  "sketch-to-solid": (
    <>
      <Datum at={drawn} plane="xy" u={[-40, 40]} v={[-30, 30]} />
      <Sketch at={drawn} plane="xy" outline={BOX} />
      <Dim from={drawn(-30, -20, 0)} to={drawn(30, -20, 0)} by={[-13, 7.5]} color={ACCENT}>
        60
      </Dim>
      <Dim from={drawn(30, -20, 0)} to={drawn(30, 20, 0)} by={[13, 7.5]} color={ACCENT}>
        40
      </Dim>
      <Arrow x={149} y={90} w={22} />
      <Block at={pulled} x={[-30, 30]} y={[-20, 20]} z={[0, 20]} />
      <Line d={trace(pulled, [[-30, -20, 0], [30, -20, 0], [30, 20, 0]])} color={ACCENT} width={STROKE.subject} />
      <Dim from={pulled(30, 20, 0)} to={pulled(30, 20, 20)} by={[7, 0]}>
        20
      </Dim>
    </>
  ),

  // free corners, a rectangle that can still move and grow, and one that can't: under-defined is blue, fully defined black
  "constraints-dof": (
    <>
      {SKETCHES.map(({ x, points, free, color }) => (
        <g key={x}>
          <Line d={flat(x, 66, 1.05)(points)} color={color} tone="ink" width={STROKE.subject} />
          {points.map(([u, v]) => (
            <Dot key={`${u}${v}`} x={x + u * 1.05} y={66 - v * 1.05} r={3.5} tone="ink" color={color} />
          ))}
          <Word x={x} y={146} size={24} middle color={color}>
            {free}
          </Word>
        </g>
      ))}
      <Dim from={[210.5, 87]} to={[273.5, 87]} by={[0, 14]}>
        60
      </Dim>
      <Dim from={[273.5, 87]} to={[273.5, 45]} by={[10, 0]}>
        40
      </Dim>
      <Arrow x={88} y={146} w={24} />
      <Arrow x={183} y={146} w={24} />
    </>
  ),

  // half an outline drawn beside a construction line: the other half is its mirror, the inner line its offset
  "1.1.4": (
    <>
      <Line d={bracket(mirrored(PROFILE), false)} tone="mid" width={STROKE.subject} />
      <Line d={bracket(OFFSET, false) + bracket(mirrored(OFFSET), false)} tone="mid" />
      <Chain d="M160 13V167" />
      <Line d={bracket(PROFILE, false)} color={ACCENT} width={STROKE.subject} />
    </>
  ),

  // one cover plate dimensioned three ways, then made 40 longer. The base's bolts stay 40 apart (the chain lines): only the
  // plate with its holes 40 apart about its middle still fits and sits centered
  "design-intent": (
    <>
      <Plate x={54} y={90} ends={[-40, 40]} holes={[-20, 20]} />
      {PLATES.map(({ y, ends, holes, dims }) => (
        <g key={y}>
          <Arrow x={98} y={90 + (y - 90) * 0.12} to={[ends[0] < -50 ? 161 : 180, y]} width={STROKE.thin} />
          <Plate x={228} y={y} ends={ends} holes={holes} />
          {dims.map(([a, b]) => (
            <Line key={a} d={`M${228 + a * 0.95} ${y}H${228 + b * 0.95}M${228 + a * 0.95} ${y - 5}v10M${228 + b * 0.95} ${y - 5}v10`} color={ACCENT} width={STROKE.join} />
          ))}
        </g>
      ))}
      <Chain d="M209 10V170M247 10V170" />
    </>
  ),

  // the root cylinder and one tooth, its flanks between the root and tip circles; then the tooth 18 times round, and the bore
  gear: (
    <>
      <Cylinder at={blank} c={[0, 0]} r={ROOT} from={0} to={8} />
      <Chain d={trace(blank, circle(0, 0, PITCH).map(([x, y]): P3 => [x, y, 8]), true)} />
      <Line d={trace(blank, circle(0, 0, TIP).map(([x, y]): P3 => [x, y, 8]), true)} tone="soft" />
      <Extrude at={blank} plane="xy" outline={tooth(-Math.PI / 4)} from={0} to={8} color={ACCENT} />
      <Extrude at={gear} plane="xy" outline={range(Z).flatMap((i) => tooth(-Math.PI / 4 + (i * 2 * Math.PI) / Z))} from={0} to={8} cuts={[{ outline: circle(0, 0, 5.5) }]} />
    </>
  ),

  // a box in section, 60 wide with walls of 3: the inside is a formula of the two, so it follows them
  "1.1.6": (
    <>
      <Hatch d={tray([[-30, 0], [30, 0], [30, 30], [27, 30], [27, 3], [-27, 3], [-27, 30], [-30, 30]])} />
      <Line d={tray([[-30, 0], [30, 0], [30, 30], [27, 30], [27, 3], [-27, 3], [-27, 30], [-30, 30]])} tone="ink" width={STROKE.join} />
      <Dim from={[73.6, 90]} to={[246.4, 90]} by={[0, -14]} color={ACCENT} size={13}>
        Width - 2 * Wall
      </Dim>
      <Dim from={[64, 128]} to={[256, 128]} by={[0, 14]} size={13}>
        Width
      </Dim>
      <Word x={251} y={18} size={13} middle>
        Wall
      </Word>
      <Line d="M251.2 25V30" />
    </>
  ),
} satisfies ChapterArt
