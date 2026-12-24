import { Line, Mark, range, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Extrude, Hatch, Lens } from "./parts"
import { flat, iso, rect, type Vertex } from "./parts/iso"

/** The lesson's housing, 110 × 72 × 32 with corners R20 and walls of 2, split at its widest, 13 up; the halves lifted apart. */
const [lower, upper] = [iso(98, 124, 0.93), iso(98, 80, 0.93)]
const PLAN = rect([-55, 55], [-36, 36], 20)
const INNER = rect([-53, 53], [-34, 34], 18)
const LIP = rect([-53.9, 53.9], [-34.9, 34.9], 18.9)

/** The joint cut open, 15 pixels to the millimeter: in from the outer face, and up from the bottom of the housing. The shadow groove is 0.8 × 0.8, the lip 0.9 × 1.4 with 0.1 beside it and 0.2 above. */
const joint = flat(230, 294, 15)
const BELOW: Vertex[] = [[0, 8], [0, 13], [1.1, 13], [1.1, 14.4], [2, 14.4], [2, 8]]
const ABOVE: Vertex[] = [[0, 20], [0, 13.8], [0.8, 13.8], [0.8, 13], [1, 13], [1, 14.6], [2, 14.6], [2, 20]]

/*
 * The lesson's cover along its length, 96 × 20 with walls of 2: outside 6° of lean, R8 shoulders, and a thumb pad 3.5
 * higher. The outside is given and stays; only what is inside changes.
 */
const bump = (x: number) => {
  const u = 1 - ((x - 10) / 20) ** 2
  return u <= 0 ? 0 : 3.5 * u * u * (3 - 2 * u)
}
const LEAN = Math.tan((6 * Math.PI) / 180)
const shoulder = (x: number, z: number, r: number, side: 1 | -1): Vertex[] => range(9).map((i) => {
  const a = (i / 8) * (Math.PI / 2)
  return [side * (x - r + r * Math.cos(a)), z - r + r * Math.sin(a)]
})
const top = (from: number, to: number, z: number, lift: (x: number) => number): Vertex[] => range(33).map((i) => {
  const x = from + ((to - from) * i) / 32
  return [x, z + lift(x)]
})
const OUTSIDE: Vertex[] = [[48, 0], ...shoulder(48 - 20 * LEAN, 20, 8, 1), ...top(37, -37, 20, bump), ...shoulder(48 - 20 * LEAN, 20, 8, -1).toReversed(), [-48, 0]]
const hollow = (draft: number, core: number): Vertex[] => {
  const x = 46 - 18 * Math.tan((draft * Math.PI) / 180) - 1
  return [[46, 0], ...shoulder(x, 18, 6, 1), ...top(37, -37, 18, (at) => core * bump(at)), ...shoulder(x, 18, 6, -1).toReversed(), [-46, 0]]
}
const COVERS = [
  { y: 82, inside: hollow(0, 0), ok: false },
  { y: 160, inside: hollow(1.5, 1), ok: true },
]

export default {
  // two open shells in place of a closed one, each pulled straight out of its mold; the lip on the lower one finds the upper one and closes the view into the gap
  "shell-split": (
    <>
      <Extrude at={lower} plane="xy" outline={PLAN} from={0} to={13} cuts={[{ outline: INNER, to: 2 }]} />
      <Extrude at={lower} plane="xy" outline={LIP} from={13} to={15} cuts={[{ outline: INNER, color: ACCENT }]} color={ACCENT} />
      <Extrude at={upper} plane="xy" outline={PLAN} from={13} to={32} />
      <Lens x={246} y={90} r={58} spot={lower(47, 28, 15)}>
        <Hatch d={joint(BELOW)} />
        <Hatch d={joint(ABOVE)} flip />
        <path d={joint(rect([1.1, 2], [13, 14.4]))} fill={ACCENT} fillOpacity={0.4} />
        <Line d={joint(BELOW, false) + joint(ABOVE, false)} tone="ink" width={STROKE.join} />
      </Lens>
    </>
  ),

  // the styled outside is not to be touched: under the thumb pad the wall was 5.5, and is cored out from inside to 2
  "styling-dfm": (
    <>
      {COVERS.map(({ y, inside, ok }) => {
        const view = flat(150, y, 2.6)
        return (
          <g key={y}>
            <Hatch d={view([...OUTSIDE, ...inside.toReversed()])} gap={5} />
            <Line d={view(inside, false)} tone="ink" />
            <Line d={view(OUTSIDE, false)} color={ACCENT} width={STROKE.subject} />
            <Mark x={294} y={y - 26} r={8} ok={ok} />
          </g>
        )
      })}
    </>
  ),
} satisfies ChapterArt
