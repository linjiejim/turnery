import { Arrow, Dot, Line, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, AXIS, Datum, Dim, Extrude, Face, Sketch } from "./parts"
import { circle, iso, L_BLOCK, lift, ray, trace, type P3, type View } from "./parts/iso"

/** Axes of a block, from where they leave it to `reach`, ringed in paper to stand clear of its edges. `turn` is how the model lies in the view. */
function Axes({ at, names, from, reach, turn = (x, y, z) => [x, y, z] }: { at: View; names: ("x" | "y" | "z")[]; from: P3; reach: P3; turn?: (...p: P3) => P3 }) {
  return names.map((name) => {
    const i = "xyz".indexOf(name)
    const on = (d: number) => turn(i === 0 ? d : 0, i === 1 ? d : 0, i === 2 ? d : 0)
    const [x, y] = at(...on(reach[i] + 9))
    return (
      <g key={name}>
        <path d={trace(at, [on(from[i]), on(reach[i])])} className="stroke-popover" strokeWidth={6.5} />
        <Arrow {...ray(at, on(from[i]), on(reach[i]))} color={AXIS[name]} width={STROKE.subject} />
        <Word x={x} y={y} size={13} middle color={AXIS[name]}>
          {name.toUpperCase()}
        </Word>
      </g>
    )
  })
}
/** Where each axis comes out of the L block, its origin in the middle of the bottom. */
const OUT: P3 = [30, 20, 12]
const stands = iso(64, 113, 1.1)
const lies = iso(230, 113, 1.1)

/** The planes through the origin, as the quarters they cut each other into, furthest first. */
const quarters = (["xy", "xz", "yz"] as const)
  .flatMap((plane) => [-1, 1].flatMap((a) => [-1, 1].map((b) => ({ plane, a, b, near: plane === "xy" ? a - b : plane === "xz" ? a + b : b - a }))))
  .toSorted((p, q) => p.near - q.near)
const FACING = { xy: "top", xz: "front", yz: "side" } as const
const origin = iso(80, 90, 0.92)
const above = iso(216, 104, 0.92)

const table = iso(35, 70, 1.75)
/** 30,20 from the origin; then 40 further along X; then 30 at 60° from there. */
const STOPS: P3[] = [[30, 20, 0], [70, 20, 0], [70 + 30 * Math.cos(Math.PI / 3), 20 + 30 * Math.sin(Math.PI / 3), 0]]
const [first, second, third] = STOPS.map((p) => table(...p))
const grid = [...range(9).map((i): P3[] => [[10 + i * 10, 0, 0], [10 + i * 10, 60, 0]]), ...range(5).map((i): P3[] => [[0, 10 + i * 10, 0], [100, 10 + i * 10, 0]])]

export default {
  // one block, its numbers unchanged: upright where Z is up, on its back where Y is
  coordinates: (
    <>
      <Axes at={stands} names={["y"]} from={OUT} reach={[52, 62, 68]} />
      <Extrude at={stands} plane="xz" outline={L_BLOCK} from={-20} to={20} />
      <Axes at={stands} names={["x", "z"]} from={OUT} reach={[52, 62, 68]} />
      <Extrude at={lies} plane="xy" outline={L_BLOCK.map(([x, z]) => [x, -z])} from={-20} to={20} />
      <Axes at={lies} names={["x", "y", "z"]} from={OUT} reach={[56, 58, 66]} turn={(x, y, z) => [x, -z, y]} />
    </>
  ),

  // the three planes every part starts with; then plane 1, 30 above the top plane, and the sketch that sits on it
  "datum-planes": (
    <>
      {quarters.map(({ plane, a, b }) => (
        <Face key={`${plane}${a}${b}`} at={origin} facing={FACING[plane]} points={[[0, 0], [a * 40, 0], [a * 40, b * 40], [0, b * 40]].map(([u, v]) => lift(plane, u, v, 0))} />
      ))}
      <Face at={above} facing="top" points={[[-40, -40, 0], [40, -40, 0], [40, 40, 0], [-40, 40, 0]]} />
      <Dim from={above(40, 40, 0)} to={above(40, 40, 30)} by={[8, 0]}>
        30
      </Dim>
      <Datum at={above} plane="xy" u={[-40, 40]} v={[-40, 40]} w={30} color={ACCENT} />
      <Sketch at={above} plane="xy" outline={circle(0, 0, 18)} w={30} />
    </>
  ),

  // on the construction plane: 30,20 from its origin (the left corner), then two points each measured from the last
  "0.1.4": (
    <>
      <Face at={table} facing="top" points={[[0, 0, 0], [100, 0, 0], [100, 60, 0], [0, 60, 0]]} />
      <Line d={grid.map((l) => trace(table, l)).join("")} tone="faint" />
      <Line d={trace(table, [[30, 0, 0], STOPS[0], [0, 20, 0]])} tone="ink" dash />
      <Arrow {...ray(table, STOPS[0], STOPS[1])} color={ACCENT} width={STROKE.subject} />
      <Arrow {...ray(table, STOPS[1], STOPS[2])} color={ACCENT} width={STROKE.subject} />
      <Dot x={first[0]} y={first[1]} r={4} tone="ink" />
      <Word x={first[0] + 7} y={first[1] - 10} size={13} middle start>
        30,20
      </Word>
      <Word x={(first[0] + second[0]) / 2 - 8} y={(first[1] + second[1]) / 2 + 12} size={13} middle color={ACCENT}>
        r40,0
      </Word>
      <Word x={third[0]} y={third[1] - 12} size={13} middle color={ACCENT}>
        {"r30<60"}
      </Word>
    </>
  ),
} satisfies ChapterArt
