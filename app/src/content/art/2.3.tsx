import { Arrow, Line, Mark, range, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Cylinder, Extrude, Sketch } from "./parts"
import { circle, iso, rect, trace, type View } from "./parts/iso"

/** Small parts that have to share two hole centers, 24 apart. */
const HOLES = [-12, 12]
const Part = ({ at, high }: { at: View; high: number }) => <Extrude at={at} plane="xy" outline={rect([-24, 24], [-13, 13])} from={0} to={high} cuts={HOLES.map((x) => ({ outline: circle(x, 0, 4) }))} />
const ROWS = [
  { y: 38, high: 9 },
  { y: 92, high: 4 },
  { y: 146, high: 9 },
]
const layout = iso(182, 90, 0.95)

const plates = [
  { x: 84, holes: [[-24, -14], [24, -14], [-24, 14], [24, 14]] },
  { x: 236, holes: [[-24, -14], [0, -14], [24, -14], [-24, 14], [0, 14], [24, 14]] },
] as const
/** A cap screw standing in its hole. */
const Screw = ({ at, x, y }: { at: View; x: number; y: number }) => (
  <>
    <Cylinder at={at} c={[x, y]} r={2.5} from={8} to={18} color={ACCENT} />
    <Extrude at={at} plane="xy" outline={circle(x, y, 4.6)} from={18} to={23} cuts={[{ outline: range(6).map((i) => [x + 2.4 * Math.cos((i * Math.PI) / 3), y + 2.4 * Math.sin((i * Math.PI) / 3)]), to: 20.5 }]} color={ACCENT} />
  </>
)

/** skeleton-model: the lesson's layout, 90 × 56 with a screw 9 from each side, and the parts that grow from it. */
const stack = iso(160, 130, 1.18)
const OUTLINE = rect([-45, 45], [-28, 28], 8)
const SCREWS = [[-36, 19], [36, 19], [-36, -19], [36, -19]] as const

export default {
  // parts that copy each other's edges hang in a chain, and one change runs down it; one layout sketch carries them all
  "2.3.1": (
    <>
      {ROWS.map(({ y, high }, i) => (
        <g key={y}>
          <Part at={iso(54, y, 0.9)} high={high} />
          {i > 0 && <Arrow x={28} y={y - 43} to={[28, y - high - 11]} />}
          <Arrow x={i === 1 ? 219 : 208} y={90 + (i - 1) * 16} to={[236, 90 + (i - 1) * 44]} color={ACCENT} />
          <Part at={iso(270, y, 0.9)} high={high} />
        </g>
      ))}
      <Mark x={98} y={90} r={8} />
      <Sketch at={layout} plane="xy" outline={rect([-24, 24], [-13, 13])} />
      {HOLES.map((x) => (
        <Sketch key={x} at={layout} plane="xy" outline={circle(x, 0, 4)} />
      ))}
      <Mark x={150} y={56} r={8} ok />
    </>
  ),

  // the screws are placed by the hole pattern: four holes become six, and so do the screws
  "2.3.3": plates.map(({ x, holes }) => {
    const at = iso(x, 90, 1.2)
    return (
      <g key={x}>
        <Block at={at} x={[-34, 34]} y={[-24, 24]} z={[0, 8]} cuts={holes.map(([u, v]) => ({ outline: circle(u, v, 3) }))} />
        {holes.toSorted((a, b) => a[0] - a[1] - (b[0] - b[1])).map(([u, v]) => (
          <Screw key={`${u}${v}`} at={at} x={u} y={v} />
        ))}
        <Word x={x} y={156} size={16} middle color={ACCENT}>
          {`× ${holes.length}`}
        </Word>
      </g>
    )
  }),

  // one layout sketch, and three parts on top of it that take their outline and their screws from it
  "skeleton-model": (
    <>
      <Sketch at={stack} plane="xy" outline={OUTLINE} />
      {SCREWS.map(([x, y]) => (
        <Sketch key={`${x}${y}`} at={stack} plane="xy" outline={circle(x, y, 3)} />
      ))}
      <Extrude at={stack} plane="xy" outline={OUTLINE} from={16} to={27} cuts={[{ outline: rect([-43, 43], [-26, 26], 6), to: 18, inside: SCREWS.map(([x, y]) => <Cylinder key={`${x}${y}`} at={stack} c={[x, y]} r={3.5} bore={1.6} from={18} to={25} />) }]} />
      <Extrude at={stack} plane="xy" outline={rect([-42, 42], [-25, 25], 5)} from={40} to={41.6} cuts={SCREWS.map(([x, y]) => ({ outline: circle(x, y, 1.8) }))} />
      <Extrude at={stack} plane="xy" outline={OUTLINE} from={57} to={61} cuts={SCREWS.map(([x, y]) => ({ outline: circle(x, y, 1.8) }))} />
      <Line d={trace(stack, [[36, -19, 0], [36, -19, 16]]) + trace(stack, [[36, -19, 25], [36, -19, 40]]) + trace(stack, [[36, -19, 41.6], [36, -19, 57]])} color={ACCENT} dash />
    </>
  ),
} satisfies ChapterArt
