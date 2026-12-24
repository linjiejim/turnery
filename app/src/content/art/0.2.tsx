import { Arrow, Line, Paper, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Chain, Cylinder, Extrude, Face, Hatch, Sketch } from "./parts"
import { arc, circle, flat, iso, L_BLOCK, rect, trace, type P3, type Vertex, type View } from "./parts/iso"

const down = (us: number[], v0: number, v1: number): Vertex[][] => us.map((u) => [[u, v0], [u, v1]])

// the reader stands on the left here, to see the three sides the views show: front, top and left
const block = iso(74, 103, 1.3, "left")
const front = flat(192.5, 82, 1.15)
const top = flat(192.5, 119, 1.15)
const left = flat(266, 82, 1.15)

/** The projection symbol: a cone lying down, and to its right the rings seen from its small end. */
const symbol = flat(279, 132, 1)
const FIRST_ANGLE = symbol([[-33, 3.5], [-18, 7], [-18, -7], [-33, -3.5]]) + symbol(circle(0, 0, 7)) + symbol(circle(0, 0, 3.5))

const cut = iso(177, 100, 1.3)
/** The far half of a hole at x = −22 between two heights, as far round as the reader sees it. */
const bore = (r: number, z0: number, z1: number): P3[] => [...arc(-22, 0, r, 45, 180).map(([x, y]): P3 => [x, y, z1]), ...arc(-22, 0, r, 180, 45).map(([x, y]): P3 => [x, y, z0])]
const SECTION: Vertex[][] = [
  [[-45, 0], [-27, 0], [-27, 22], [-31, 22], [-31, 30], [-45, 30]],
  [[-17, 0], [5, 0], [5, 18], [35, 18], [35, 0], [45, 0], [45, 30], [-13, 30], [-13, 22], [-17, 22]],
]
const section = SECTION.map((s) => trace(cut, s.map(([x, z]) => [x, 0, z] as const), true)).join("")
/** The edges of a box the reader sees. */
const boxEdges = (at: View, [x0, x1]: number[], [y0, y1]: number[], [z0, z1]: number[]) =>
  trace(at, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], true) + trace(at, [[x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]]) + trace(at, [[x1, y0, z0], [x1, y0, z1]])

const sheetFront = flat(78, 85, 0.84)
const sheetTop = flat(78, 125, 0.84)
const plate = iso(242, 111, 0.79)

export default {
  // the block's three views in first angle: the top view under the front view, the left view to its right. One hole
  // through the base is a circle from above and two dashed lines from the front and from the left
  projection: (
    <>
      <Extrude at={block} plane="xz" outline={L_BLOCK} from={-20} to={20} />
      <Sketch at={block} plane="xy" outline={circle(10, 0, 6)} w={12} />
      <Paper x={144} y={18} w={160} h={138}>
        <Line d={front(L_BLOCK) + top(rect([-30, 30], [-20, 20])) + top([[-18, -20], [-18, 20]], false) + left(rect([-20, 20], [0, 44]))} tone="ink" />
        <Line d={left([[-20, 12], [20, 12]], false)} tone="ink" dash />
        <Line d={down([4, 16], 0, 12).map((l) => front(l, false)).join("") + down([-6, 6], 0, 12).map((l) => left(l, false)).join("")} color={ACCENT} width={STROKE.join} dash />
        <Line d={top(circle(10, 0, 6))} color={ACCENT} width={STROKE.subject} />
        <Line d={FIRST_ANGLE} tone="ink" />
        <Chain d="M242 132H290M279 121V143" />
      </Paper>
    </>
  ),

  // 90 × 50 × 30, cut through the middle of its counterbored hole and of the pocket underneath, the near half taken
  // away: section lines on the solid only, none in the hole or the pocket
  "section-views": (
    <>
      <Line d={boxEdges(cut, [-45, 45], [-47, -22], [0, 30])} dash />
      <Face at={cut} points={bore(5, 0, 22)} facing="front" />
      <Face at={cut} points={[...arc(-22, 0, 9, 0, 180), ...arc(-22, 0, 5, 180, 0)].map(([x, y]) => [x, y, 22])} facing="top" />
      <Face at={cut} points={bore(9, 22, 30)} facing="front" />
      <Face at={cut} points={[[5, 0, 0], [5, 13, 0], [5, 13, 18], [5, 0, 18]]} facing="side" />
      <Face at={cut} points={[[5, 13, 0], [35, 13, 0], [35, 13, 18], [5, 13, 18]]} facing="front" />
      <Face at={cut} points={[[45, 0, 0], [45, 25, 0], [45, 25, 30], [45, 0, 30]]} facing="side" />
      <Face at={cut} points={[[-45, 0, 30], ...arc(-22, 0, 9, 180, 0).map(([x, y]): P3 => [x, y, 30]), [45, 0, 30], [45, 25, 30], [-45, 25, 30]]} facing="top" />
      <path d={section} className="fill-popover" />
      <path d={section} fill={ACCENT} fillOpacity={0.14} />
      <Hatch at={cut} d={section} color={ACCENT} gap={5} />
      <Line d={section} color={ACCENT} width={STROKE.join} />
    </>
  ),

  // a drawing read as simple shapes: the rectangle over the plate and the circle under it are one cylinder
  "0.2.4": (
    <>
      <Paper x={16} y={20} w={124} h={140}>
        <path d={sheetFront(rect([-20, 20], [20, 60])) + sheetTop(circle(0, 0, 20))} fill={ACCENT} fillOpacity={0.14} />
        <Line d={sheetFront(rect([-60, 60], [0, 20])) + sheetTop(rect([-60, 60], [-30, 30])) + [-40, 0, 40].map((x) => sheetTop(circle(x, 0, x ? 6 : 8))).join("")} tone="ink" />
        <Line d={[...down([-8, 8], 0, 60), ...down([-46, -34, 34, 46], 0, 20)].map((l) => sheetFront(l, false)).join("")} dash />
        <Line d={sheetFront([[-20, 20], [-20, 60], [20, 60], [20, 20]], false) + sheetTop(circle(0, 0, 20))} color={ACCENT} width={STROKE.join} />
        <Chain d="M78 27V157M21 125H135" />
      </Paper>
      <Arrow x={150} y={90} w={24} />
      <Block at={plate} x={[-60, 60]} y={[-30, 30]} z={[0, 20]} cuts={[-40, 0, 40].map((x) => ({ outline: circle(x, 0, x ? 6 : 8) }))} />
      <Chain d={trace(plate, [[0, 0, 20], [0, 0, 104]])} />
      <Cylinder at={plate} c={[0, 0]} r={20} bore={8} from={46} to={86} color={ACCENT} />
    </>
  ),
} satisfies ChapterArt
