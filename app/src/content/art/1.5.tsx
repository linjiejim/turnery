import { Arrow, Bar, Box, Line, Mark, Paper, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Cylinder, Extrude } from "./parts"
import { circle, iso, rect, trace, type P3, type View } from "./parts/iso"

/** Three parts of one product, each with the board's width of 50 in it: shell, lid, and the bracket the board stands on. */
const [shell, cover, bracket] = [iso(62, 124, 0.95), iso(162, 124, 0.95), iso(260, 124, 0.95)]
const Width = ({ at, y, z }: { at: View; y: number; z: number }) => <Line d={trace(at, [[-25, y, z], [25, y, z]])} color={ACCENT} width={STROKE.subject} />

const STANDOFFS = [
  { length: 10, at: iso(161, 126, 3) },
  { length: 20, at: iso(217, 126, 3) },
  { length: 30, at: iso(273, 126, 3) },
]

/** 100 × 50 × 20 is 100 cm³; two holes of Ø20 take 6.28 each. */
const [whole, missing] = [iso(82, 76, 0.94), iso(238, 76, 0.94)]
const HOLES = [circle(-28, 0, 10), circle(28, 0, 10)]

const plate = iso(238, 92, 1.12)

export default {
  // one number kept in one place, three parts that refer to it
  "1.5.1": (
    <>
      {[62, 162, 260].map((x) => (
        <Line key={x} d={`M160 44C160 66 ${x} 52 ${x} 76`} color={ACCENT} />
      ))}
      <Box x={96} y={18} w={128} h={28} color={ACCENT} mono size={13}>
        pcb_width = 50
      </Box>
      <Block at={shell} x={[-28, 28]} y={[-18, 18]} z={[0, 16]} cuts={[{ outline: rect([-25, 25], [-15, 15]), to: 3 }]} />
      <Width at={shell} y={15} z={16} />
      <Block at={cover} x={[-28, 28]} y={[-18, 18]} z={[0, 4]} />
      <Extrude at={cover} plane="xy" outline={rect([-25, 25], [-15, 15])} from={4} to={8} />
      <Width at={cover} y={-15} z={8} />
      <Extrude at={bracket} plane="xz" outline={[[-28, 0], [28, 0], [28, 14], [25, 14], [25, 3], [-25, 3], [-25, 14], [-28, 14]]} from={-14} to={14} />
      <Width at={bracket} y={-14} z={3} />
    </>
  ),

  // one standoff, three rows in its table: only the length differs from one to the next
  "1.5.2": (
    <>
      <Paper x={16} y={34} w={104} h={112}>
        <Bar x={28} y={47} w={24} h={6} tone="mid" />
        <Word x={74} y={54} size={13} middle={false} color={ACCENT}>
          L
        </Word>
        <Bar x={94} y={47} w={16} h={6} tone="mid" />
        {STANDOFFS.map(({ length }, i) => (
          <g key={length}>
            <Line d={`M16 ${64 + i * 28}H120`} tone="soft" />
            <Bar x={28} y={75 + i * 28} w={30} h={5} />
            <Word x={70} y={78 + i * 28} size={13} start middle color={ACCENT}>
              {length}
            </Word>
            <Bar x={94} y={75 + i * 28} w={16} h={5} />
          </g>
        ))}
      </Paper>
      {STANDOFFS.map(({ length, at }) => (
        <g key={length}>
          <Cylinder at={at} c={[0, 0]} r={6} bore={2} from={0} to={length} />
          <Word x={at(0, 0, 0)[0]} y={158} size={14} middle color={ACCENT}>
            {length}
          </Word>
        </g>
      ))}
    </>
  ),

  // the volume is the model's fingerprint: with a hole forgotten the number is off, however right the model looks
  "1.5.3": (
    <>
      <Block at={whole} x={[-50, 50]} y={[-25, 25]} z={[0, 20]} cuts={HOLES.map((outline) => ({ outline }))} />
      <Block at={missing} x={[-50, 50]} y={[-25, 25]} z={[0, 20]} cuts={[{ outline: HOLES[0] }]} />
      <Line d={trace(missing, HOLES[1].map(([x, y]): P3 => [x, y, 20]), true)} color={ACCENT} width={STROKE.join} dash />
      {[
        { x: 82, volume: "87.4", ok: true },
        { x: 238, volume: "93.7", ok: false },
      ].map(({ x, volume, ok }) => (
        <g key={volume}>
          <Word x={x - 9} y={151} size={15} middle>
            {`${volume} cm³`}
          </Word>
          <Mark x={x + 38} y={151} ok={ok} />
        </g>
      ))}
    </>
  ),

  // the card's plate: numbers go in, each call is a feature, the model comes out
  "1.5.4": (
    <>
      <Paper x={16} y={38} w={134} h={104}>
        <Word x={28} y={62} size={12} mono>
          length = <tspan fill={ACCENT}>80</tspan>
        </Word>
        <Word x={28} y={90} size={12} mono>
          Box(length, …)
        </Word>
        <Word x={28} y={118} size={12} mono>
          Hole(radius=3)
        </Word>
      </Paper>
      <Arrow x={157} y={90} w={18} />
      <Block at={plate} x={[-40, 40]} y={[-20, 20]} z={[0, 8]} cuts={[-30, 30].map((x) => ({ outline: circle(x, 0, 3) }))} />
      <Line d={trace(plate, [[-40, -20, 0], [40, -20, 0]])} color={ACCENT} width={STROKE.subject} />
    </>
  ),
} satisfies ChapterArt
