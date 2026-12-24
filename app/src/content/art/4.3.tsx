import { Bar, Line, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Hatch } from "./parts"
import { arc, flat, rect, type Vertex } from "./parts/iso"

/** Sheet 1.5 thick, bent 90° to an inside radius of 2; the neutral layer 0.4 of the thickness from the inside. Legs shortened to 6. */
const [T, R, KF, LEG] = [1.5, 2, 0.4, 6]
const NEUTRAL = R + KF * T
/** Bend allowance: the neutral layer's length round the bend. */
const BA = (Math.PI / 2) * NEUTRAL
const K = 12
const bent = flat(64, 132, K)
const sheet = flat(64, 160, K)
const round = (r: number) => arc(LEG, R + T, r, -90, 0)
const SECTION: Vertex[] = [[0, 0], ...round(R + T), [LEG + R + T, R + T + LEG], [LEG + R, R + T + LEG], ...round(R).toReversed().map(([u, v]): Vertex => [u, v]), [0, T]]

export default {
  // inside the bend the sheet shortens, outside it stretches; one layer keeps its length, and the flat pattern is cut to that
  "sheet-metal-bend": (
    <>
      <path d={bent([...round(R + T), ...round(R).toReversed()])} fill={ACCENT} fillOpacity={0.2} />
      <Hatch d={bent(SECTION)} />
      <Line d={bent(SECTION)} tone="ink" width={STROKE.join} />
      <Line d={bent([[0, T - KF * T], ...round(NEUTRAL), [LEG + NEUTRAL, R + T + LEG]], false)} color={ACCENT} width={STROKE.subject} />
      <Bar x={64 + LEG * K} y={160 - T * K} w={BA * K} h={T * K} r={0} color={ACCENT} tone="soft" />
      <Hatch d={sheet(rect([0, 2 * LEG + BA], [0, T]))} />
      <Line d={sheet(rect([0, 2 * LEG + BA], [0, T])) + sheet([[LEG, 0], [LEG, T]], false) + sheet([[LEG + BA, 0], [LEG + BA, T]], false)} tone="ink" width={STROKE.join} />
      <Line d={sheet([[0, T - KF * T], [2 * LEG + BA, T - KF * T]], false)} color={ACCENT} width={STROKE.subject} />
    </>
  ),
} satisfies ChapterArt
