import { Arrow, Line, Mark, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Block, Cylinder, Dim, Extrude, Hatch, Lens, Sketch } from "./parts"
import { flat, iso, poly, rect, trace, type Vertex, type View } from "./parts/iso"
import { Patch, seen, type Surface } from "./parts/surface"

/** A box with its opening down, in the mold that shapes its outside, drawn 24 up. `lean` is how much its walls lean in, over 48 of height. */
const LIFT = 24
const cup = (x: number, lean: number) => ({
  outside: [[x - 44, 146], [x - 44 + lean, 98], [x + 44 - lean, 98], [x + 44, 146]] as const,
  inside: [[x + 36, 146], [x + 36 - lean, 106], [x - 36 + lean, 106], [x - 36, 146]] as const,
})
const DRAFTS = [
  { x: 86, lean: 0 },
  { x: 234, lean: 48 * Math.tan((10 * Math.PI) / 180) },
]

/** Snap arms 2 thick, bent 1.4 out of the way: strain at the root is 1.5 · t · y / L². */
const ARMS = [
  { x: 72, length: 12 },
  { x: 236, length: 24 },
]
const strain = (length: number) => (1.5 * 2 * 1.4) / length ** 2
const MM = 5

const [solid, finished, close] = [iso(61, 100, 0.86), iso(170, 100, 0.86), iso(297, 216, 5)]
const CASE = rect([-34, 34], [-26, 26], 10)
/** The outside leans in 1° towards the bottom, which is 11 down from the parting face. */
const FLOOR = rect([-33.8, 33.8], [-25.8, 25.8], 9.8)
const BOSSES = [[-26, 18], [26, 18], [-26, -18], [26, -18]] as const
/** A screw boss and the two ribs that tie it to the walls next to it, 60% of their thickness. */
function Boss({ at, x, y }: { at: View; x: number; y: number }) {
  const rib = (key: string, xs: [number, number], ys: [number, number]) => <Block key={key} at={at} x={xs} y={ys} z={[1.8, 7]} color={ACCENT} />
  const across = rib("x", x < 0 ? [-32.2, x] : [x + 2.9, 32.2], [y - 0.55, y + 0.55])
  const along = rib("y", [x - 0.55, x + 0.55], y > 0 ? [y, 24.2] : [-24.2, y - 2.9])
  return (
    <>
      {x < 0 && across}
      {y > 0 && along}
      <Cylinder at={at} c={[x, y]} r={3} bore={1.2} from={1.8} to={10.8} />
      {x > 0 && across}
      {y < 0 && along}
    </>
  )
}
const Bottom = ({ at, bosses = BOSSES }: { at: View; bosses?: readonly (readonly [number, number])[] }) => (
  <Extrude at={at} plane="xy" outline={FLOOR} end={CASE} from={0} to={11} cuts={[{ outline: rect([-32.2, 32.2], [-24.2, 24.2], 8.2), to: 1.8, inside: bosses.map(([x, y]) => <Boss key={`${x}${y}`} at={at} x={x} y={y} />) }]} />
)

/*
 * The mouse, 112 × 62 × 36, through the teardown's own points: half its outline from above, front to back, and the height
 * of its spine along the length. Across the length the top is an arc that drops 26 over 40, rounded R8 into the side.
 */
const through = (points: readonly (readonly [number, number])[], t: number): [number, number] => {
  const s = t * (points.length - 3)
  const i = Math.min(points.length - 4, Math.floor(s))
  const k = s - i
  const [a, b, c, d] = points.slice(i, i + 4)
  const at = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * k + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k ** 3)
  return [at(0), at(1)]
}
const PLAN = [[-17, -53], [0, -56], [17, -53], [25.5, -40], [28, -18], [30.5, 8], [30, 30], [22, 49], [0, 56], [-22, 49]] as const
const SPINE = [[-88, 4], [-64, 17], [-40, 26.5], [-12, 33.5], [12, 36], [36, 31], [64, 15], [92, -4]] as const
const spine = (y: number) => {
  let [low, high] = [0, 1]
  for (const _ of range(24)) if (through(SPINE, (low + high) / 2)[0] < y) low = (low + high) / 2; else high = (low + high) / 2
  return through(SPINE, low)[1]
}
const ARC = (40 ** 2 + 26 ** 2) / 52
const mouse: Surface = (u, v) => {
  const [w, y] = through(PLAN, v)
  const height = spine(y) - ARC
  const crown = (x: number) => height + Math.sqrt(ARC * ARC - x * x)
  const side = u < 0.5 ? -1 : 1
  const s = 1 - Math.abs(2 * u - 1)
  const r = Math.min(8, w * 0.6)
  const top = crown(w)
  if (s < 0.35) return [side * w, y, ((top - r) * s) / 0.35]
  if (s > 0.6) return [(side * (w - r) * (1 - s)) / 0.4, y, crown(((w - r) * (1 - s)) / 0.4)]
  const k = (s - 0.35) / 0.25
  return [side * (w - r * k * k), y, (1 - k) ** 2 * (top - r) + 2 * k * (1 - k) * top + k * k * crown(w - r)]
}
const [sketched, shaped] = [iso(84, 106, 0.9), iso(236, 106, 0.9)]
const OUTLINE: Vertex[] = [...range(40).map((i) => through(PLAN, i / 40)), ...range(40).map((i): Vertex => [-through(PLAN, 1 - i / 40)[0], through(PLAN, 1 - i / 40)[1]])]
/** How far back on the mouse a seam is, for a place across it: 6 in front of the middle, bowed 6 more towards the front. */
const back = (y: number) => range(100).findIndex((i) => through(PLAN, i / 100)[1] > y) / 100
const seam = (u: number) => back(-6 - 6 * (mouse(u, 0.45)[0] / 40) ** 2)

export default {
  // the mold a little way up: along straight walls it rubs all the way, along leaning ones it is clear at once (drawn at 10°; parts take 1 to 2)
  "draft-analysis": DRAFTS.map(({ x, lean }) => {
    const { outside, inside } = cup(x, lean)
    const pocket = outside.map(([a, b]) => [a, b - LIFT] as const)
    const mold = poly([[x - 66, 46], [x + 66, 46], [x + 66, 146 - LIFT], ...pocket.toReversed(), [x - 66, 146 - LIFT]], true)
    return (
      <g key={x}>
        <Hatch d={mold} gap={9} flip />
        <Line d={mold} tone="mid" />
        <path d={poly([...outside, ...inside], true)} className="fill-popover" />
        <path d={poly([...outside, ...inside], true)} className="fill-foreground" fillOpacity={0.2} />
        <Line d={poly([...outside, ...inside], true)} tone="ink" width={STROKE.join} />
        {!lean && <Line d={poly([outside[1], [x - 44, 146 - LIFT]]) + poly([outside[2], [x + 44, 146 - LIFT]])} color={ACCENT} width={4} />}
        <Arrow x={x} y={40} to={[x, 20]} />
        <Mark x={x} y={132} r={8} ok={lean > 0} />
      </g>
    )
  }),

  // the mold pulls up, the core pulls down, and the side hole is in the way of both: a slide has to leave sideways first
  undercuts: (
    <>
      {["M44 18H222V48H74V106H44Z", "M44 164V134H81V83H187V134H222V164Z"].map((d) => (
        <g key={d}>
          <Hatch d={d} gap={9} flip />
          <Line d={d} tone="mid" />
        </g>
      ))}
      {["M74 62H194V84H187V69H81V120H74Z", "M187 101H194V120H187Z"].map((d) => (
        <g key={d}>
          <path d={d} className="fill-popover" />
          <path d={d} className="fill-foreground" fillOpacity={0.2} />
          <Line d={d} tone="ink" width={STROKE.join} />
        </g>
      ))}
      <path d="M208 85H216V62H256V120H216V100H208Z" fill={ACCENT} fillOpacity={0.4} />
      <Line d="M208 85H216V62H256V120H216V100H208Z" color={ACCENT} width={STROKE.join} />
      <Arrow x={264} y={91} w={34} color={ACCENT} width={STROKE.subject} />
      <Arrow x={29} y={76} to={[29, 44]} />
      <Arrow x={29} y={106} to={[29, 138]} />
    </>
  ),

  // the block leans 1° before it is shelled, so inside and outside both come out of the mold; bosses stand clear, tied to the walls by ribs
  enclosure_bottom: (
    <>
      <Extrude at={solid} plane="xy" outline={FLOOR} end={CASE} from={0} to={11} />
      <Arrow x={106} y={122} w={18} />
      <Bottom at={finished} />
      <Lens x={262} y={74} r={42} spot={finished(-22, 18, 11)}>
        <Bottom at={close} bosses={[BOSSES[0]]} />
      </Lens>
    </>
  ),

  // the same bend asked of two arms: twice as long, a quarter of the strain. The wedge is the strain along the arm, all of it at the root
  "snap-fits": ARMS.map(({ x, length }) => {
    const bend = (z: number) => (1.4 * (3 * length * z * z - z ** 3)) / (2 * length ** 3)
    const view = flat(x, 148, MM)
    const side = (off: number) => range(13).map((i): Vertex => [off - bend((length * i) / 12), (length * i) / 12])
    const lean = 1.4
    const arm: Vertex[] = [...side(1), [2.4 - lean, length], [2.4 - lean, length + 0.6], [1 - lean, length + 2.6], [-1 - lean, length + 2.6], ...side(-1).toReversed()]
    const wedge = strain(length) * 1600
    return (
      <g key={length}>
        <Line d={view([[1, 0], [1, length], [2.4, length], [2.4, length + 0.6], [1, length + 2.6], [-1, length + 2.6], [-1, 0]], false)} tone="mid" dash />
        <path d={`M${x + 12} 148h${wedge}L${x + 12} ${148 - length * MM}Z`} fill={ACCENT} fillOpacity={0.4} />
        <path d={view(arm)} className="fill-popover" />
        <path d={view(arm)} className="fill-foreground" fillOpacity={0.2} />
        <Line d={view(arm)} tone="ink" width={STROKE.join} />
        <Line d={`M${x - 46} 148H${x + 62}`} tone="ink" width={STROKE.join} />
        <Dim from={[x - 8, 148]} to={[x - 8, 148 - length * MM]} by={[-24, 0]}>
          {length}
        </Dim>
        <Word x={x + 20 + wedge} y={134} size={15} start middle color={ACCENT}>
          {`${(strain(length) * 100).toFixed(1)}%`}
        </Word>
      </g>
    )
  }),

  // the outline from above and the spine from the side come first; the surface follows both, and only then the seams cut it in three
  mouse_shell: (
    <>
      <Sketch at={sketched} plane="xy" outline={OUTLINE} />
      <Sketch at={sketched} plane="yz" outline={range(29).map((i): Vertex => [-56 + i * 4, spine(-56 + i * 4)])} open />
      <Line d={[-56, 56].map((y) => trace(sketched, [[0, y, 0], [0, y, spine(y)]])).join("")} dash />
      <Arrow x={148} y={140} w={24} />
      <Patch at={shaped} f={mouse} cells={[10, 9]} lines="soft" solid />
      <Line d={seen(shaped, mouse, (k) => [k, seam(k)]) + seen(shaped, mouse, (k) => [0.5, k * seam(0.5)])} color={ACCENT} width={STROKE.subject} />
    </>
  ),
} satisfies ChapterArt
