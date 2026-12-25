import { Arrow, Bar, Dot, Gap, Line, range, Rows, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Chain, Dim, Hatch, Shape } from "./parts"
import { circle, flat, iso, rect, type Vertex } from "./parts/iso"

/** The lesson's part from above, 80 × 40: a step at 30, holes at 45 and 65. Every dimension may be out by 0.1. */
const FEATURES = [30, 45, 65, 80]
const K = 1.5
const SCHEMES = [
  // one after the other: each feature carries the error of every dimension before it
  { x: 20, from: [0, 30, 45, 65], error: [1, 2, 3, 4], most: "±0.4" },
  // all from the left end: each carries its own
  { x: 180, from: [0, 0, 0, 0], error: [1, 1, 1, 1], most: "±0.1" },
]

/** 3.1.1: an A3 sheet, 420 × 297, half a pixel to a millimeter: 25 to bind on the left, 5 on the other sides. */
const sheet = flat(55, 164, 0.5)

/** 3.1.2: a block 40 × 28 × 24 with a hole Ø12 through it, from the front and cut open. */
const model = iso(78, 104, 1.5)
const front = flat(214, 74, 1.5)
const cut = flat(214, 162, 1.5)
const LEFT: Vertex[] = rect([-20, -6], [0, 24])
const RIGHT: Vertex[] = rect([6, 20], [0, 24])

/** 3.1.4: a cover screwed to a base, cut open; the numbers run to the list. */
const joint = flat(92, 150, 1.2)

export default {
  // the same positions dimensioned in a chain and from one end; the bands are how far each may be out, 30 times enlarged
  dimensioning: SCHEMES.map(({ x, from, error, most }) => {
    const view = flat(x, 142, K)
    return (
      <g key={x}>
        <path d={view(rect([0, 80], [0, 40]))} className="fill-popover" />
        <Line d={view(rect([0, 80], [0, 40])) + view([[30, 0], [30, 40]], false) + view(circle(45, 20, 5)) + view(circle(65, 20, 5))} tone="ink" />
        {FEATURES.map((to, i) => (
          <g key={to}>
            <Gap x={x + to * K - error[i] * 3} y={82} w={error[i] * 6} h={60} color={ACCENT} />
            <Dim from={[x + from[i] * K, 82]} to={[x + to * K, 82]} by={[0, from[1] ? -14 : -14 * (i + 1)]} />
          </g>
        ))}
        <Word x={x + 60} y={158} size={15} middle color={ACCENT}>
          {most}
        </Word>
      </g>
    )
  }),

  // the sheet, its border with room to bind, and the title block in the lower right corner
  "3.1.1": (
    <>
      <Shape d={sheet(rect([0, 420], [0, 297]))} shade={0.02} />
      <Line d={sheet(rect([25, 415], [5, 292]))} tone="ink" width={STROKE.subject} />
      <Bar x={55 + 235 * 0.5} y={164 - 61 * 0.5} w={90} h={28} r={0} color={ACCENT} tone="soft" />
      <Line d={sheet(rect([235, 415], [5, 61])) + sheet([[300, 5], [300, 61]], false) + sheet([[360, 5], [360, 61]], false) + sheet([[235, 33], [300, 33]], false) + sheet([[360, 33], [415, 33]], false)} color={ACCENT} width={STROKE.join} />
      <Line d={sheet(rect([80, 200], [150, 230])) + sheet(circle(140, 190, 18)) + sheet(rect([250, 340], [150, 230]))} tone="mid" />
    </>
  ),

  // a model gives any view you ask for; two are enough here: the front, and one cut open instead of hidden lines
  "3.1.2": (
    <>
      <Block at={model} x={[-20, 20]} y={[-14, 14]} z={[0, 24]} cuts={[{ outline: circle(0, 0, 6) }]} />
      <Arrow x={134} y={90} w={30} tone="mid" />
      <Line d={front(rect([-20, 20], [0, 24]))} tone="ink" width={STROKE.join} />
      <Line d={front([[-6, 0], [-6, 24]], false) + front([[6, 0], [6, 24]], false)} tone="mid" dash />
      <Chain d={front([[0, -4], [0, 28]], false) + cut([[0, -4], [0, 28]], false)} />
      <Hatch d={cut(LEFT) + cut(RIGHT)} color={ACCENT} />
      <Line d={cut(LEFT) + cut(RIGHT) + cut([[-6, 24], [6, 24]], false) + cut([[-6, 0], [6, 0]], false)} color={ACCENT} width={STROKE.join} />
    </>
  ),

  // every kind of part has one number, and the number finds its line in the list
  "3.1.4": (
    <>
      <Shape d={joint(rect([-55, 55], [0, 40]))} shade={0.09} line={false} />
      <Hatch d={joint(rect([-55, 55], [0, 40]))} />
      <Hatch d={joint(rect([-55, 55], [40, 56]))} flip />
      <Line d={joint(rect([-55, 55], [0, 40])) + joint(rect([-55, 55], [40, 56]))} tone="ink" width={STROKE.join} />
      <Shape d={joint(rect([-6, 6], [16, 56]))} shade={0.44} />
      <Shape d={joint(rect([-12, 12], [56, 68]))} shade={0.44} />
      {[
        { n: 3, y: 40, from: [98, 72] },
        { n: 2, y: 82, from: [142, 92] },
        { n: 1, y: 124, from: [142, 128] },
      ].map(({ n, y, from }) => (
        <g key={n}>
          <Line d={`M${from[0]} ${from[1]}L188 ${y}`} color={ACCENT} />
          <Dot x={from[0]} y={from[1]} r={2.5} color={ACCENT} tone="ink" />
          <circle cx={200} cy={y} r={12} className="fill-popover" stroke={ACCENT} strokeWidth={STROKE.join} />
          <Word x={200} y={y} size={13} middle color={ACCENT}>
            {n}
          </Word>
        </g>
      ))}
      {range(3).map((i) => (
        <Rows key={i} x={226} y={32 + i * 42} w={[68, 48]} gap={12} h={5} tone="soft" />
      ))}
    </>
  ),
} satisfies ChapterArt
