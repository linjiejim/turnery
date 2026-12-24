import { Arrow, Dot, Line, Mark, Paper, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Extrude, Face, Hatch, Lens, Tree, type Feature } from "./parts"
import { arc, circle, flat, iso, rect, trace, type P3, type Vertex } from "./parts/iso"

/** The lesson's part, 80 × 50 × 30 with R8 on the top front edge: its section (Y, Z), the edges round the top moved in by `d` for the chamfer. */
const section = (d: number): Vertex[] => [[-25 + d, 0], [25, 0], [25, 30 - d], ...arc(-17, 22, 8 - d, 90, 180)]
const part = iso(222, 106, 1.25)
/** From a row of the tree to a face of the part. */
const lead = (row: number, to: P3) => {
  const [x, y] = part(...to)
  return `M112 ${63 + row * 16}C132 ${63 + row * 16} 134 ${y} ${x} ${y}`
}

/** The box of both teardowns, 60 × 40 × 30: R4 outside, walls of 2.5, seen from outside and at one corner from above. */
const [before, after] = [iso(57, 102, 0.93), iso(163, 102, 0.93)]
const box = (r: number, wall = 0) => rect([-30 + wall, 30 - wall], [-20 + wall, 20 - wall], r)
const corner = flat(294, 116, 8.2)
const OUTSIDE: Vertex[] = [[-12, 0], ...arc(-4, 4, 4, -90, 0), [0, 12]]
const ROUND: Vertex[] = [[-12, 2.5], ...arc(-4, 4, 1.5, -90, 0), [-2.5, 12]]
const SHARP: Vertex[] = [[-12, 2.5], [-2.5, 2.5], [-2.5, 12]]
const Corner = ({ inside, made }: { inside: Vertex[]; made: Vertex[] }) => (
  <Lens x={265} y={86} r={39} spot={after(28, -18, 30)}>
    <Hatch d={corner([...OUTSIDE, ...inside.toReversed()])} />
    <Line d={corner(OUTSIDE, false) + corner(inside, false)} tone="ink" width={STROKE.join} />
    <Line d={corner(made, false)} color={ACCENT} width={3.5} />
  </Lens>
)

/** A tree after a change upstream, and once the first failure in it is repaired. */
const BROKEN: Feature[] = [{ w: 40, mark: "ok" }, { w: 28, level: 1, mark: "ok" }, { w: 44, mark: "bad" }, { w: 26, level: 1, mark: "bad" }, { w: 34, level: 1, mark: "bad" }, { w: 38, mark: "bad" }]
const REPAIRED = BROKEN.map((row, i): Feature => ({ ...row, mark: "ok", color: i === 2 ? ACCENT : undefined }))

/** A plate 30 wide whose holes are both measured from its left end, 20 and 60 in, at three lengths. */
const LENGTHS = [
  { length: 60, at: iso(27, 66, 0.85) },
  { length: 80, at: iso(108, 66, 0.85) },
  { length: 120, at: iso(204, 66, 0.85) },
]
const strip = (length: number): Vertex[] => (length > 60 ? rect([0, length], [-15, 15]) : [[0, -15], [60, -15], ...arc(60, 0, 5, 270, 90), [60, 15], [0, 15]])

export default {
  // every feature in the list made some of the faces; the fillet made the rounded one, the chamfer after it grew on its edge
  "feature-tree": (
    <>
      <Tree x={24} y={58} rows={[{ w: 52 }, { w: 34, level: 1 }, { w: 48, color: ACCENT }, { w: 40, level: 1 }]} />
      <Extrude at={part} plane="yz" outline={section(0)} from={-40} to={35} side={{ start: 3, color: ACCENT }} />
      <Extrude at={part} plane="yz" outline={section(0)} end={section(5)} from={35} to={40} />
      <Face at={part} facing="front" points={circle(-14, 6, 7).map(([x, y]): P3 => [x, y, 30])} />
      <Line d={lead(1, [-14, 6, 30])} tone="soft" />
      <Line d={lead(2, [-10, -22.7, 27.7])} color={ACCENT} />
    </>
  ),

  // A: the solid block is filleted, then shelled; the shell moves the fillet inwards too, and the inside corner is round, R1.5
  box_fillet_first: (
    <>
      <Extrude at={before} plane="xy" outline={box(4)} from={0} to={30} side={{ start: 0, color: ACCENT }} />
      <Arrow x={102} y={106} w={18} />
      <Extrude at={after} plane="xy" outline={box(4)} from={0} to={30} cuts={[{ outline: box(1.5, 2.5), to: 2.5 }]} />
      <Corner inside={ROUND} made={ROUND} />
    </>
  ),

  // B: the block is shelled, then filleted; the fillet only takes the outside, and the inside corner stays sharp
  box_shell_first: (
    <>
      <Extrude at={before} plane="xy" outline={box(0)} from={0} to={30} cuts={[{ outline: box(0, 2.5), to: 2.5 }]} />
      <Arrow x={102} y={106} w={18} />
      <Extrude at={after} plane="xy" outline={box(4)} from={0} to={30} cuts={[{ outline: box(0, 2.5), to: 2.5 }]} side={{ start: 0, color: ACCENT }} />
      <Corner inside={SHARP} made={OUTSIDE} />
    </>
  ),

  // failures run downstream: roll back to under the first one, repair that, and the ones after it clear by themselves
  "1.3.5": (
    <>
      {[
        { x: 16, rows: BROKEN },
        { x: 176, rows: REPAIRED },
      ].map(({ x, rows }) => (
        <Paper key={x} x={x} y={26} w={128} h={128}>
          <Tree x={x + 18} y={43} rows={rows} />
        </Paper>
      ))}
      <Line d="M24 88H136" color={ACCENT} width={STROKE.subject} />
      <Dot x={136} y={88} r={4.5} color={ACCENT} tone="ink" />
      <Arrow x={149} y={90} w={20} />
    </>
  ),

  // push a key length to both ends: at 60 the second hole breaks out, at 120 it sits in the middle
  "1.3.6": LENGTHS.map(({ length, at }) => (
    <g key={length}>
      <Extrude at={at} plane="xy" outline={strip(length)} from={0} to={7} cuts={(length > 60 ? [20, 60] : [20]).map((x) => ({ outline: circle(x, 0, 5) }))} />
      <Line d={trace(at, [[0, 0, 7], [60, 0, 7]])} color={ACCENT} width={STROKE.join} />
      <Word x={at(length / 2, 0, 0)[0] - 8} y={152} size={14} middle color={ACCENT}>
        {length}
      </Word>
      <Mark x={at(length / 2, 0, 0)[0] + 16} y={152} ok={length === 80} />
    </g>
  )),
} satisfies ChapterArt
