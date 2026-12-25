import { Arrow, Line, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Cylinder, Extrude, Hatch, Lens, Shape, Turn } from "./parts"
import { overlap, PLACED, POST_R, POSTS } from "../lessons/interference.part"
import { arc, circle, flat, iso, ray, rect, type Vertex } from "./parts/iso"

/** The thermometer, 68 × 52 with corners of R10 and walls of 1.8: its bottom, its board and its cover, lifted apart. */
const [bottom, board, cover] = [iso(70, 130, 0.95), iso(70, 91, 0.95), iso(70, 52, 0.95)]
const BODY = rect([-34, 34], [-26, 26], 10)
const INSIDE = rect([-32.2, 32.2], [-24.2, 24.2], 8.2)
const BOSSES = [[-26, 18], [26, 18], [-26, -18], [26, -18]] as const
/** The same stack cut open at one screw: across from its axis, and up from the bottom of the case. */
const stack = flat(232, 139, 6)
const BOTTOM: Vertex[][] = [
  [[-14, 0], [-1.2, 0], [-1.2, 10.8], [-3, 10.8], [-3, 1.8], [-14, 1.8]],
  [[1.2, 0], [7.8, 0], [7.8, 11], [6, 11], [6, 1.8], [3, 1.8], [3, 10.8], [1.2, 10.8]],
]
const COVER: Vertex[] = [[-14, 16.2], [-3, 16.2], [-3, 12], [-0.9, 12], [-0.9, 16.2], [0.9, 16.2], [0.9, 12], [3, 12], [3, 16.2], [6, 16.2], [6, 11], [7.8, 11], [7.8, 18], [-14, 18]]
const FOOT: Vertex[] = [[-4, -1.8], [4, -1.8], [4, 0], [2.1, 0], [2.1, -1.5], [-2.1, -1.5], [-2.1, 0], [-4, 0]]
const SCREW: Vertex[] = [[-1.9, -1.4], [1.9, -1.4], [1.9, 0], [1, 0], [1, 15], [-1, 15], [-1, 0], [-1.9, 0]]

const [free, held] = [iso(84, 96, 1.3), iso(232, 96, 1.3)]
/** The outline of a swing arm, its pin at the origin. */
const ARM: Vertex[] = [...arc(0, 0, 10, 90, 270), [38, -10], [38, 10]]

/** The hinge seen from behind the box: five knuckles of R3 on one axis, 0.4 apart, odd ones the lid's; along the axis from its middle. */
const hinge = iso(90, 84, 2.75)
const KNUCKLES = range(5).map((i) => [-24 + i * 9.68, -24 + i * 9.68 + 9.28] as const)
/** The box from the front, its lid turned up about the axis behind the back wall. */
const opened = iso(250, 108, 1)
const lid = (points: Vertex[], turn: number): Vertex[] => {
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)]
  return points.map(([y, z]) => [23 + (y - 23) * c + (z - 25) * s, 25 - (y - 23) * s + (z - 25) * c])
}

/** interference: the lesson's box from above, 2.4 pixels to a millimeter. */
const plan = flat(160, 90, 2.4)

export default {
  // the case lifted apart the way it comes apart, and one screw from below holding bottom, board and cover together
  enclosure: (
    <>
      <Extrude
        at={bottom}
        plane="xy"
        outline={BODY}
        from={0}
        to={11}
        cuts={[{ outline: INSIDE, to: 1.8, inside: BOSSES.map(([x, y]) => <Cylinder key={`${x}${y}`} at={bottom} c={[x, y]} r={3} bore={1.2} from={1.8} to={10.8} />) }]}
      />
      <Extrude at={board} plane="xy" outline={rect([-31, 31], [-23, 23], 8)} from={0} to={1.2} cuts={BOSSES.map(([x, y]) => ({ outline: circle(x, y, 1.6) }))} />
      <Block at={board} x={[-20, 20]} y={[-14, 14]} z={[1.2, 4.2]} />
      <Extrude at={cover} plane="xy" outline={BODY} from={0} to={7} cuts={[{ outline: rect([-20, 20], [-14, 14], 2), to: 4 }]} />
      <Lens x={236} y={90} r={68} spot={bottom(26, 18, 11)}>
        <Hatch d={BOTTOM.map((p) => stack(p)).join("")} />
        <Hatch d={stack(COVER)} flip />
        <path d={stack(rect([-14, 4.4], [10.8, 12])) + stack(FOOT)} className="fill-foreground" fillOpacity={0.44} />
        <Line d={BOTTOM.map((p) => stack(p)).join("") + stack(COVER) + stack(rect([-14, 4.4], [10.8, 12])) + stack(FOOT)} tone="ink" />
        <path d={stack(SCREW)} className="fill-popover" />
        <path d={stack(SCREW)} fill={ACCENT} fillOpacity={0.4} />
        <Line d={stack(SCREW)} color={ACCENT} width={STROKE.join} />
      </Lens>
    </>
  ),

  // a free part moves along three axes and turns about them; on its pin and flat on the base, only one turn is left
  "assembly-dof": (
    <>
      <Arrow {...ray(free, [0, 10, 4], [0, 58, 4])} color={ACCENT} />
      <Turn at={free} c={[0, 38, 4]} axis="y" r={10} from={265} to={545} />
      <Cylinder at={free} c={[0, 0]} r={5} from={-16} to={0} />
      <Extrude at={free} plane="xy" outline={ARM} from={0} to={9} />
      <Arrow {...ray(free, [38, 0, 4], [74, 0, 4])} color={ACCENT} />
      <Turn at={free} c={[56, 0, 4]} axis="x" r={10} from={-5} to={275} />
      <Arrow {...ray(free, [0, 0, 9], [0, 0, 54])} color={ACCENT} />
      <Turn at={free} c={[0, 0, 34]} axis="z" r={12} from={175} to={455} />
      <Block at={held} x={[-24, 24]} y={[-24, 24]} z={[-20, 0]} />
      <Extrude at={held} plane="xy" outline={ARM} from={0} to={9} />
      <Turn at={held} c={[0, 0, 24]} axis="z" r={20} from={175} to={455} />
      <Word x={28} y={150} size={24} middle color={ACCENT}>
        6
      </Word>
      <Word x={292} y={150} size={24} middle color={ACCENT}>
        1
      </Word>
    </>
  ),

  // box and lid take turns along one axis, the pin goes through all five last; what is left is the lid turning about it
  hinge_box: (
    <>
      <Block at={hinge} x={[-30, 30]} y={[3, 5]} z={[-14, 0]} />
      <Block at={hinge} x={[-30, 30]} y={[3, 5]} z={[0.4, 8]} />
      {KNUCKLES.map(([a, b], i) => (
        <g key={a}>
          <Block at={hinge} x={[a, b]} y={[0, 3]} z={i % 2 ? [0, 3] : [-3, 0]} />
          <Cylinder at={hinge} plane="yz" c={[0, 0]} r={3} bore={1.1} from={a} to={b} />
        </g>
      ))}
      <Cylinder at={hinge} plane="yz" c={[0, 0]} r={1} from={24} to={44} color={ACCENT} />
      <Block at={opened} x={[-30, 30]} y={[-20, 20]} z={[0, 25]} cuts={[{ outline: rect([-28, 28], [-18, 18]), to: 2 }]} />
      <Extrude at={opened} plane="yz" outline={lid(rect([-20, 20], [25, 33]), 75)} from={-30} to={30} />
      <Turn at={opened} c={[34, 23, 25]} axis="x" r={34} from={178} to={112} />
    </>
  ),

  // the box from above: its battery reaches into a screw post, and what both claim is found and marked
  interference: (
    <>
      <Shape d={plan(rect([-50, 50], [-32, 32], 5))} shade={0.09} line={false} />
      <Line d={plan(rect([-50, 50], [-32, 32], 5)) + plan(rect([-47.5, 47.5], [-29.5, 29.5], 2.5))} tone="ink" width={STROKE.join} />
      {POSTS.map(([x, y]) => (
        <Line key={`${x}${y}`} d={plan(circle(x, y, POST_R)) + plan(circle(x, y, 1.25))} tone="ink" />
      ))}
      <Shape d={plan(rect([PLACED - 20, PLACED + 20], [-25, 1], 1.5))} shade={0.2} />
      <Line d={plan(circle(...POSTS[0], POST_R))} tone="ink" />
      <path d={plan(overlap(PLACED)!)} fill={ACCENT} fillOpacity={0.9} />
    </>
  ),
} satisfies ChapterArt
