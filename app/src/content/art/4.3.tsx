import { Arrow, Bar, Line, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Extrude, Hatch, Shape } from "./parts"
import { arc, circle, flat, iso, rect, type Vertex } from "./parts/iso"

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

/** 4.3.4: a bracket of 40 and 30, 34 wide, folded; and what is cut for it, 2 pixels to a millimeter, the bend line on a layer of its own. */
const folded = iso(70, 116, 1.5)
const flatPart = flat(172, 124, 1.8)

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

  // the folded part, and the outline the laser gets: closed loops to cut, one dashed line to bend
  "4.3.4": (
    <>
      <Extrude at={folded} plane="xy" outline={rect([-20, 20], [-17, 17])} from={0} to={2} cuts={[{ outline: circle(4, 0, 4) }]} />
      <Extrude at={folded} plane="yz" outline={rect([-17, 17], [2, 30])} from={-20} to={-18} cuts={[{ outline: circle(0, 18, 4) }]} />
      <Arrow x={118} y={92} w={32} tone="mid" />
      <Shape d={flatPart(rect([0, 68], [0, 34])) + flatPart(circle(16, 17, 4)) + flatPart(circle(52, 17, 4))} shade={0.05} />
      <Line d={flatPart(rect([0, 68], [0, 34])) + flatPart(circle(16, 17, 4)) + flatPart(circle(52, 17, 4))} tone="ink" width={STROKE.join} />
      <Line d={flatPart([[29, -5], [29, 39]], false)} color={ACCENT} width={STROKE.subject} dash />
    </>
  ),
} satisfies ChapterArt
