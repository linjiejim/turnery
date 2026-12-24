import { Bar, Line, Mark, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT } from "./parts"

/** The lesson's bracket from the front, printed 2 mm at a time: stem 16 wide, arms from 40 to 50 up reaching 30 out, the right one on a 45° slope. */
const K = 2.6
const [X, Y] = [160, 154]
const LAYERS = range(25).map((i) => {
  const z = i * 2
  // the first layer of the flat arm is the sagging one, drawn apart
  return { z, left: z > 40 ? -30 : -8, right: z >= 40 ? 30 : Math.max(8, z - 8) }
})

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
} satisfies ChapterArt
