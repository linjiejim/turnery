import { Gap, Line, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Dim } from "./parts"
import { circle, flat, rect } from "./parts/iso"

/** The lesson's part from above, 80 × 40: a step at 30, holes at 45 and 65. Every dimension may be out by 0.1. */
const FEATURES = [30, 45, 65, 80]
const K = 1.5
const SCHEMES = [
  // one after the other: each feature carries the error of every dimension before it
  { x: 20, from: [0, 30, 45, 65], error: [1, 2, 3, 4], most: "±0.4" },
  // all from the left end: each carries its own
  { x: 180, from: [0, 0, 0, 0], error: [1, 1, 1, 1], most: "±0.1" },
]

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
} satisfies ChapterArt
