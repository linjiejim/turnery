import { Bar, Line, Mark, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Hatch, Shape } from "./parts"
import { arc, circle, flat, rect, type Vertex } from "./parts/iso"
import { LINE, linePositions } from "../lessons/print-details.part"

/** The lesson's bracket from the front, printed 2 mm at a time: stem 16 wide, arms from 40 to 50 up reaching 30 out, the right one on a 45° slope. */
const K = 2.6
const [X, Y] = [160, 154]
const LAYERS = range(25).map((i) => {
  const z = i * 2
  // the first layer of the flat arm is the sagging one, drawn apart
  return { z, left: z > 40 ? -30 : -8, right: z >= 40 ? 30 : Math.max(8, z - 8) }
})

/** print-details: walls of two and four lines, 46 pixels to a millimeter; and a hinge seen end on, its pin 1.4 across the radius and 0.4 clear of the knuckle, 16 to a millimeter. */
const WALLS = [{ t: 0.9, y: 52 }, { t: 1.8, y: 118 }]
const hinge = flat(232, 88, 16)
const KNUCKLE: Vertex[] = [...arc(0, 0, 4, -90, 200), [-6.5, -1.4], [-6.5, -4]]

export default {
  // every layer needs something under it: a flat arm starts in the air and sags, one that grows out at 45° always rests on the last
  "print-overhang": (
    <>
      <Line d="M36 156H284" tone="ink" width={STROKE.join} />
      {LAYERS.map(({ z, left, right }) => (
        <Bar key={z} x={X + left * K} y={Y - (z + 2) * K + 0.4} w={(right - left) * K} h={2 * K - 0.8} r={2} tone="mid" />
      ))}
      <path d={`M${X - 8 * K} ${Y - 41 * K}C${X - 14 * K} ${Y - 41 * K} ${X - 18 * K} ${Y - 35 * K} ${X - 30 * K} ${Y - 36 * K}`} fill="none" stroke={ACCENT} strokeWidth={4.4} strokeLinecap="round" />
      <Word x={96} y={100} size={14} middle>
        90°
      </Word>
      <Mark x={122} y={100} />
      <Word x={222} y={112} size={14} middle>
        45°
      </Word>
      <Mark x={248} y={112} ok />
    </>
  ),

  // a wall is whole lines side by side; a hinge printed in one piece turns as long as the gap round its pin stays open
  "print-details": (
    <>
      {WALLS.map(({ t, y }) =>
        linePositions(t).map((at) => <Bar key={`${t}${at}`} x={26} y={y + at * 46 - (LINE * 46) / 2 + 1} w={92} h={LINE * 46 - 2} r={9} tone="mid" />),
      )}
      <Shape d={hinge(KNUCKLE) + hinge(circle(0, 0, 1.8))} shade={0.09} line={false} />
      <Hatch d={hinge(KNUCKLE) + hinge(circle(0, 0, 1.8))} />
      <Line d={hinge(KNUCKLE) + hinge(circle(0, 0, 1.8))} tone="ink" width={STROKE.join} />
      <path d={hinge(circle(0, 0, 1.8)) + hinge(circle(0, 0, 1.4))} fillRule="evenodd" fill={ACCENT} fillOpacity={0.9} />
      <Shape d={hinge(circle(0, 0, 1.4))} shade={0.44} />
      <Line d={hinge(rect([-6.5, 5], [-4.12, -4.12]), false)} tone="ink" width={STROKE.join} />
    </>
  ),
} satisfies ChapterArt
