import * as React from "react"
import { Bar, Dot, INK, Line, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Cylinder, Datum, Dim, Shape } from "./parts"
import { flat, iso, poly, rect, trace, type P3, type Vertex } from "./parts/iso"

type Point = readonly [number, number]

/** The parts of a cordless drill a "better" one could mean: lighter, quieter, or quicker to change bits on. */
const DRILL = {
  battery: rect([-17, 4], [-26, -18], 1.5),
  motor: rect([-16, 8], [-6.5, 6.5], 4),
  chuck: [[13, -4.5], [18, -4.5], [23, -2.2], [23, 2.2], [18, 4.5], [13, 4.5]],
} satisfies Record<string, Vertex[]>

function Drill({ at: [x, y], part, color }: { at: Point; part: keyof typeof DRILL; color?: string }) {
  const on = flat(x - 5, y - 8, 0.84)
  return (
    <>
      <Line d={on([[23, 0], [31, 0]], false)} color={part === "chuck" ? color : undefined} tone="ink" width={STROKE.join} />
      <Shape shade={0.09} d={on([[-10, -4], [1, -4], [-2, -18], [-12, -18]])} />
      <Shape shade={0.09} d={on([[8, -5.5], [13, -4], [13, 4], [8, 5.5]])} />
      {(["battery", "motor", "chuck"] as const).map((name) => (
        <Shape key={name} d={on(DRILL[name])} shade={part !== name ? 0.09 : color ? 0.2 : 0.44} color={part === name ? color : undefined} />
      ))}
    </>
  )
}

/** Three ways to hold a bit, from the side: tightened with a key, by hand, and a collar that a hex shank clicks into. */
function Chuck({ at: [x, y], kind, color }: { at: Point; kind: "key" | "hand" | "click"; color?: string }) {
  const on = flat(x - 15, y, 1)
  const across = (us: number[], r: number) => us.map((u) => on([[u, -r], [u, r]], false)).join("")
  if (kind === "click")
    return (
      <>
        <Shape d={on(rect([18, 34], [-2.8, 2.8]))} color={color} />
        <Shape d={on(rect([0, 6], [-6, 6]))} color={color} />
        <Shape d={on(rect([5, 18], [-8, 8], 2))} color={color} />
        <Line d={across([8.5, 11.5, 14.5], 8)} color={color} tone="ink" />
      </>
    )
  return (
    <>
      <Line d={on([[23, 0], [34, 0]], false)} tone="ink" width={STROKE.subject} />
      <Shape shade={0.09} d={on([[0, -9], [14, -9], [23, -4], [23, 4], [14, 9], [0, 9]])} />
      {kind === "key" ? <Line d={`${across([10, 14], 9)}${[-6, -2, 2, 6].map((v) => on([[10, v], [14, v]], false)).join("")}${on(rect([3, 6.4], [-1.7, 1.7], 1.7))}`} tone="ink" /> : <Line d={[-6, -2, 2, 6].map((v) => on([[2, v], [13, v]], false)).join("")} tone="ink" />}
    </>
  )
}

const diamond = (x: number) => poly([[x - 70, 90], [x, 16], [x + 70, 90], [x, 164]], true)

/** Which of a product's 16 problems each of five people runs into, the problems in the order they were first seen. */
const SEEN = [[0, 1, 2, 3, 4], [0, 2, 5, 6, 7], [1, 3, 5, 8, 9, 10], [0, 2, 6, 9, 11], [1, 4, 5, 8, 12]]
const cell = (person: number, problem: number) => ({ x: 41 + problem * 16.2, y: 22 + person * 28, w: 12, h: 22, r: 2.5 })

/** The brief's thermo-hygrometer: no larger than 80 × 80 × 30, and in it two AAA cells, Ø10.5 × 44.5. */
const box = iso(154, 101, 1.25)
const SIDES: P3[][] = [[[-40, 40, 0], [-40, 40, 30]], [[-40, -40, 0], [-40, 40, 0], [40, 40, 0]]]

export default {
  // two rounds of opening up and choosing: what does "a better drill" mean, then how to do that one thing
  "6.0.1": (
    <>
      {[88, 228].map((x) => (
        <React.Fragment key={x}>
          <path d={diamond(x)} fill={INK} fillOpacity={0.06} />
          <Line d={diamond(x)} width={STROKE.join} />
        </React.Fragment>
      ))}
      <Line d="M118 90H200M252 90H298" color={ACCENT} width={STROKE.subject} />
      <Dot x={158} y={90} r={5.5} tone="ink" color={ACCENT} />
      <Dot x={298} y={90} r={5.5} tone="ink" color={ACCENT} />
      <Drill at={[88, 52]} part="battery" />
      <Drill at={[88, 90]} part="chuck" color={ACCENT} />
      <Drill at={[88, 126]} part="motor" />
      <Chuck at={[228, 50]} kind="key" />
      <Chuck at={[228, 90]} kind="click" color={ACCENT} />
      <Chuck at={[228, 130]} kind="hand" />
    </>
  ),

  // a usability test of five people: the first finds five problems, the fifth meets mostly what the others had met
  "6.0.2": SEEN.map((problems, person) => (
    <g key={person}>
      <Word x={24} y={33 + person * 28} size={14} middle tone="mid">
        {person + 1}
      </Word>
      {range(16).map((problem) => {
        const first = SEEN.findIndex((s) => s.includes(problem)) === person
        return problems.includes(problem) ? <Bar key={problem} {...cell(person, problem)} tone={first ? "ink" : "mid"} color={first ? ACCENT : undefined} /> : <Bar key={problem} {...cell(person, problem)} tone="faint" />
      })}
    </g>
  )),

  // a brief says what must fit, not what it looks like: the largest size allowed, the batteries, and nothing else
  "6.0.3": (
    <>
      <Line d={SIDES.map((s) => trace(box, s)).join("")} color={ACCENT} dash />
      <Datum at={box} plane="xy" u={[-40, 40]} v={[-40, 40]} />
      {[8, -8].map((y) => (
        <Cylinder key={y} at={box} plane="yz" c={[y, 5.25]} r={5.25} from={-22.25} to={22.25} />
      ))}
      <Cylinder at={box} plane="yz" c={[-8, 5.25]} r={2} from={22.25} to={23.5} />
      <Line d={trace(box, [[-40, -40, 30], [40, -40, 30], [40, 40, 30], [-40, 40, 30]], true) + trace(box, [[-40, -40, 30], [-40, -40, 0], [40, -40, 0], [40, 40, 0], [40, 40, 30]]) + trace(box, [[40, -40, 0], [40, -40, 30]])} color={ACCENT} width={STROKE.subject} />
      <Dim from={box(-40, -40, 0)} to={box(40, -40, 0)} by={[-7, 12]} size={13}>
        80
      </Dim>
      <Dim from={box(40, -40, 0)} to={box(40, 40, 0)} by={[7, 12]} size={13}>
        80
      </Dim>
      <Dim from={box(40, 40, 0)} to={box(40, 40, 30)} by={[14, 0]} size={13}>
        30
      </Dim>
    </>
  ),
} satisfies ChapterArt
