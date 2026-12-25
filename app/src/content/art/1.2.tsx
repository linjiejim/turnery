import { Arrow, Line, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { t } from "@/lib/i18n"
import { ACCENT, Block, Chain, Cylinder, Datum, Extrude, Hatch, Sketch, Sweep, Turned } from "./parts"
import { arc, circle, iso, poly, rect, trace, type P3, type Vertex } from "./parts/iso"
import { A, outlines, R } from "../lessons/boolean-bodies.part"

/** boolean-bodies: the lesson's slab (cut short) and round bar, both 22 high here, and what each Boolean leaves of them. */
const LEFT = -20
const [joined, notched, shared] = [iso(44, 112, 0.98), iso(148, 112, 0.98), iso(254, 112, 0.98)]
const pair = outlines(2)!
const curved = ({ ring, round }: { ring: [number, number][]; round: number[] }): Vertex[] => ring.map(([x, y], i) => [Math.max(x, LEFT), y, round.includes(i)] as const)
const BAR = circle(A.x1 + 2, 0, R)

/** The lesson's bottle, from the foot up: distance from the axis, height. */
const BOTTLE: Vertex[] = [[22, 0], [24, 6], [14, 26], [16, 44], [19, 52]]
const profile = iso(80, 129, 1.6)
const turned = iso(240, 129, 1.6)

/** The mug's outside: 72 across the foot with its R9 fillet, 84 across the rim, 96 high. */
const MUG: Vertex[] = [...arc(27.5, 9, 9, -90, -4), [42, 96]]
/** Its inside once shelled, walls 3.5. */
const HOLLOW = { r: 38.5, to: 3.5, rTo: 33 }
const mugs = [58, 151, 244].map((x) => iso(x, 136, 0.8))
/** The handle's path, the model's Bézier, from where it leaves the wall to where it comes back. */
const HANDLE: Vertex[] = range(41).map((i) => {
  const s = i / 40
  const [high, low] = [78.84, 24.84]
  const wall = (z: number) => 36 + (6 * z) / 96
  const [a, b, c, d] = [(1 - s) ** 3, 3 * s * (1 - s) ** 2, 3 * s * s * (1 - s), s ** 3]
  return [a * wall(high) + b * (wall(high) + 40) + c * (wall(low) + 40) + d * wall(low), a * high + b * (high + 3.6) + c * (low - 3.6) + d * low]
})

/** A Ø5 hole 15 deep with its drill point, 5 pixels to the millimeter, in the plate's top edge at y = 76. */
const drilled = (x: number) => `M${x - 12.5} 76V151L${x} 158L${x + 12.5} 151V76`

/** An M6 cap screw at the same scale, its head Ø10 × 6, started in the thread. */
const SCREW = "M195 18H245V48H235V100H205V48H195Z"

const flange = iso(84, 92, 1.06)
const bracket = iso(230, 100, 1.2)
const bolt = (i: number) => circle(34 * Math.cos((i * Math.PI) / 3), 34 * Math.sin((i * Math.PI) / 3), 4.5)

/** Studs across and deep, and where the brick stands. */
const BRICKS = [
  { nx: 1, ny: 1, at: iso(37, 104, 3.1) },
  { nx: 2, ny: 2, at: iso(110, 97, 3.1) },
  { nx: 4, ny: 2, at: iso(230, 86, 3.1) },
]

const rounded = iso(90, 104, 1.45)
const beveled = iso(230, 104, 1.45)

/** The keycap: 18 square at the bottom, 12.5 × 14 on top, 8 high; the second one lies on its top. */
const caps = [iso(84, 104, 4.1), iso(236, 82, 4.1)]
const half = (a: number, b: number) => rect([-a, a], [-b, b])
/** What an MX switch's stem plugs into: 4 × 1.17 both ways. */
const CROSS: Vertex[] = [[-2, -0.585], [-0.585, -0.585], [-0.585, -2], [0.585, -2], [0.585, -0.585], [2, -0.585], [2, 0.585], [0.585, 0.585], [0.585, 2], [-0.585, 2], [-0.585, 0.585], [-2, 0.585]]

const pipe = iso(88, 153, 1.25)
const loft = iso(252, 122, 1.2)
/** From −60, 20 level, up to 15, 80, and level again, both corners rounded R24. */
const PATH: Vertex[] = (() => {
  const up = (Math.atan2(60, 30) * 180) / Math.PI
  const cut = 24 * Math.tan((up * Math.PI) / 360)
  return [[60, 80], ...arc(15 + cut, 56, 24, 90, 90 + up), ...arc(-15 - cut, 44, 24, -90 + up, -90), [-60, 20]]
})()
/** A 40 square and a Ø40 circle, the same number of points round each, starting from the same corner. */
const SQUARE: Vertex[] = [[1, 0], [0, 1], [-1, 0], [0, -1]].flatMap(([a, b]) => range(16).map((i): Vertex => [20 * a - b * (2.5 * i - 20), 20 * b + a * (2.5 * i - 20)]))
const CIRCLE: Vertex[] = range(64).map((i) => {
  const a = (i / 32 - 0.25) * Math.PI
  return [20 * Math.cos(a), 20 * Math.sin(a), true]
})

/** A corner of the box cut level, 11 pixels to the millimeter, measured from where its sharp outer corner would be. */
const corner = (points: readonly Vertex[], closed = false) => poly(points.map(([u, v]) => [u * 11, v * 11] as const), closed)
const OUTER: Vertex[] = [[0, 11], ...arc(4, 4, 4, 180, 270), [11, 0]]
const ROUND: Vertex[] = [[2.5, 11], ...arc(4, 4, 1.5, 180, 270), [11, 2.5]]
const SHARP: Vertex[] = [[2.5, 11], [2.5, 2.5], [11, 2.5]]

export default {
  // half a profile on one side of the axis; every point of it goes round in a circle
  revolve: (
    <>
      <Line d={[BOTTLE[1], BOTTLE[2], BOTTLE[4]].map(([r, z]) => trace(profile, circle(0, 0, r).map(([x, y]): P3 => [x, y, z]), true)).join("")} tone="mid" dash />
      <Chain d={trace(profile, [[0, 0, -8], [0, 0, 62]])} />
      <Sketch at={profile} plane="xz" outline={[[0, 0], ...BOTTLE, [0, 52]]} />
      <Arrow x={147} y={90} w={26} />
      <Turned at={turned} profile={BOTTLE} />
    </>
  ),

  // turned solid, then hollowed, then the handle swept on
  mug: (
    <>
      <Turned at={mugs[0]} profile={MUG} />
      <Turned at={mugs[1]} profile={MUG} bore={HOLLOW} inside={ACCENT} />
      <Turned at={mugs[2]} profile={MUG} bore={HOLLOW} />
      <Sweep at={mugs[2]} plane="xz" path={HANDLE} half={[5.5, 9]} color={ACCENT} />
    </>
  ),

  // the same Ø5 hole twice: cut from a circle it is only a cylinder; as a hole feature it knows it is an M6 thread,
  // 12 deep, and which screw goes in
  "1.2.4": (
    <>
      <Hatch d={`M20 76H300V164H20Z${drilled(92)}Z${drilled(220)}Z`} />
      <Line d={`M20 76H79.5M104.5 76H205M235 76H300M20 164H300${drilled(92)}${drilled(220)}`} tone="ink" width={STROKE.join} />
      <Line d="M205 100V136H235V100" color={ACCENT} />
      <path d={SCREW} className="fill-popover" />
      <path d={SCREW} fill={ACCENT} fillOpacity={0.4} />
      <Line d={`${SCREW}M205 48H235`} color={ACCENT} width={STROKE.join} />
      <Word x={92} y={56} size={16} middle tone="mid">
        Ø5
      </Word>
      <Word x={256} y={56} size={16} start middle color={ACCENT}>
        M6
      </Word>
    </>
  ),

  // six holes 60° apart from one, and half a bracket mirrored about the plane its cut face lies on: only the seed is modeled
  "pattern-mirror": (
    <>
      <Extrude at={flange} plane="xy" outline={circle(0, 0, 50)} from={0} to={8} cuts={[{ outline: circle(0, 0, 14) }, ...range(6).map((i) => ({ outline: bolt(i) }))]} />
      <Chain d={trace(flange, circle(0, 0, 34).map(([x, y]): P3 => [x, y, 8]), true)} />
      <Sketch at={flange} plane="xy" outline={bolt(0)} w={8} />
      <Block at={bracket} x={[-45, 0]} y={[-17, 17]} z={[0, 8]} />
      <Cylinder at={bracket} c={[-22, 8]} r={7} bore={3} from={8} to={24} />
      <Datum at={bracket} plane="yz" u={[-26, 26]} v={[-10, 38]} />
      <Block at={bracket} x={[0, 45]} y={[-17, 17]} z={[0, 8]} />
      <Cylinder at={bracket} c={[22, 8]} r={7} bore={3} from={8} to={24} color={ACCENT} />
    </>
  ),

  // the number of studs drives the brick: each side is 8 × studs − 0.2, the studs 8 apart
  brick: BRICKS.map(({ nx, ny, at }) => (
    <g key={nx}>
      <Block at={at} x={[-4 * nx + 0.1, 4 * nx - 0.1]} y={[-4 * ny + 0.1, 4 * ny - 0.1]} z={[0, 9.6]} />
      {range(nx * ny)
        .map((i) => [(i % nx) * 8 - 4 * (nx - 1), 4 * (ny - 1) - Math.floor(i / nx) * 8] as const)
        .map((c) => (
          <Cylinder key={c.join()} at={at} c={c} r={2.4} from={9.6} to={11.4} color={ACCENT} />
        ))}
      <Word x={at(0, 0, 0)[0]} y={158} size={14} middle>
        {`${nx} × ${ny}`}
      </Word>
    </g>
  )),

  // one edge, R10 and 10 × 10: the fillet runs smoothly into both faces, the chamfer leaves two new edges
  "fillet-chamfer": (
    <>
      <Extrude at={rounded} plane="yz" outline={[[-15, 0], [15, 0], [15, 20], ...arc(-5, 10, 10, 90, 180)]} from={-30} to={30} side={{ start: 3, color: ACCENT }} />
      <Extrude at={beveled} plane="yz" outline={[[-15, 0], [15, 0], [15, 20], [-5, 20], [-15, 10]]} from={-30} to={30} side={{ start: 3, color: ACCENT }} />
    </>
  ),

  // R4 outside, walls 2.5: filleted first, the shell keeps the corner 2.5 thick; shelled first, the inside stays sharp and 1.9 is left
  "fillet-shell-order": [
    { x: 28, inner: ROUND, thick: "2.5", to: 2.94, word: t("先圆角", "Fillet first") },
    { x: 176, inner: SHARP, thick: "1.9", to: 2.5, word: t("先抽壳", "Shell first") },
  ].map(({ x, inner, thick, to, word }) => (
    <g key={thick} transform={`translate(${x} 28)`}>
      <Hatch d={corner([...OUTER, ...inner.toReversed()], true)} />
      <Line d={corner(OUTER) + corner(inner)} tone="ink" width={STROKE.join} />
      <Line d={corner([[1.17, 1.17], [to, to]])} color={ACCENT} width={3.5} />
      <Word x={44} y={56} size={18} color={ACCENT}>
        {thick}
      </Word>
      <Word x={80} y={96} size={14} middle>
        {word}
      </Word>
    </g>
  )),

  // a section carried along a path, and a surface between two sections: a 40 square and a Ø40 circle, 60 apart
  "sweep-loft": (
    <>
      <Sketch at={pipe} plane="xz" outline={PATH} open />
      <Sweep at={pipe} plane="xz" path={PATH.slice(0, 14)} half={7} face={ACCENT} />
      <Extrude at={loft} plane="xy" outline={SQUARE} end={CIRCLE} from={0} to={60} />
      <Line d={trace(loft, [[-20, -20, 0], [20, -20, 0], [20, 20, 0]]) + trace(loft, CIRCLE.map(([x, y]): P3 => [x, y, 60]), true)} color={ACCENT} width={STROKE.subject} />
    </>
  ),

  // outside, a loft between two sketches with a Ø11 dish; turned over, the shell (walls 1.5, so the hollow narrows with
  // the outside) and the stem, which stops 1 short of the rim
  keycap: (
    <>
      <Extrude at={caps[0]} plane="xy" outline={half(9, 9)} end={half(6.25, 7)} from={0} to={8} />
      <Line d={trace(caps[0], circle(0, 0, 5.5).map(([x, y]): P3 => [x, y, 8]), true)} tone="mid" />
      <Line d={trace(caps[0], [[-9, -9, 0], [9, -9, 0], [9, 9, 0]]) + trace(caps[0], half(6.25, 7).map(([x, y]): P3 => [x, y, 8]), true)} color={ACCENT} width={STROKE.subject} />
      <Extrude
        at={caps[1]}
        plane="xy"
        outline={half(9, 9)}
        end={half(6.25, 7)}
        from={0}
        to={-8}
        cuts={[{ outline: half(7.4, 7.45), end: half(5.3, 5.9), to: -6.1, inside: <Extrude at={caps[1]} plane="xy" outline={circle(0, 0, 2.75)} from={-6.1} to={-1} cuts={[{ outline: CROSS, to: -6.1 }]} color={ACCENT} /> }]}
      />
    </>
  ),

  // one slab, one round bar: both, the first without the second, and only what they share
  "boolean-bodies": (
    <>
      <Extrude at={joined} plane="xy" outline={curved(pair.union)} from={0} to={22} side={{ start: 2, color: ACCENT }} />
      <Line d={trace(joined, pair.both.ring.map(([x, y]) => [x, y, 22] as const))} color={ACCENT} dash />
      <Extrude at={notched} plane="xy" outline={curved(pair.aMinusB)} from={0} to={22} side={{ start: 2, color: ACCENT }} />
      <Line d={trace(notched, BAR.map(([x, y]) => [x, y, 22] as const), true)} tone="mid" dash />
      <Line d={trace(shared, rect([LEFT, A.x1], [A.y0, A.y1]).map(([x, y]) => [x, y, 0] as const), true)} tone="mid" dash />
      <Line d={trace(shared, BAR.map(([x, y]) => [x, y, 0] as const), true)} tone="mid" dash />
      <Extrude at={shared} plane="xy" outline={curved(pair.both)} from={0} to={22} color={ACCENT} />
    </>
  ),
} satisfies ChapterArt
