import * as React from "react"
import { Arrow, Bar, Dot, INK, Line, Mark, range, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Dim, Hatch, Shape } from "./parts"
import { arc, flat, poly, rect, type Vertex } from "./parts/iso"

/** 6.6.1: a hand vacuum standing on its nozzle, and the grip at its top; 1.6 pixels to a unit. */
const BODY: Vertex[] = [[2, 0], [28, 0], [28, 4], [23, 12], [29, 24], [29, 48], ...arc(20, 48, 9, 0, 90), ...arc(10, 48, 9, 90, 180), [1, 24], [7, 12], [2, 4]]
const GRIP = [rect([12, 50], [46, 88], 14), rect([22, 41], [58, 79], 8)]
const vacuum = (x: number) => flat(x - 40, 158, 1.6)
/** Both in one piece, its outline drawn around the whole. */
function Vacuum({ x, shade, color }: { x: number; shade: number; color?: string }) {
  const on = vacuum(x)
  const parts = [GRIP.map((o) => on(o)).join(""), on(BODY)]
  const each = (props: React.SVGProps<SVGPathElement>) => parts.map((d) => <path key={d} d={d} fillRule="evenodd" {...props} />)
  return (
    <>
      <g opacity={color ? 1 : 0.88}>{each({ fill: "none", stroke: color ?? INK, strokeWidth: color ? 2 * STROKE.subject : 2 * STROKE.thin })}</g>
      {each({ className: "fill-popover" })}
      <g opacity={shade}>{each({ fill: color ?? INK })}</g>
    </>
  )
}
const FOAM = [[5, 27], [12, 31], [22, 28], [26, 34], [4, 37], [25, 45], [7, 47], [15, 51], [23, 54], [15, 6], [9, 3], [22, 3], [14, 20], [20, 21], [15, 64], [17, 74], [24, 83], [34, 82], [44, 78], [46, 68], [44, 58], [36, 51], [30, 53]]

/** What marks a center of gravity: a circle in quarters, two of them filled. */
const Center = ({ x, y, r }: { x: number; y: number; r: number }) => (
  <>
    <circle cx={x} cy={y} r={r} className="fill-popover" stroke={ACCENT} strokeWidth={STROKE.join} />
    <path d={`M${x} ${y}V${y - r}A${r} ${r} 0 0 1 ${x + r} ${y}ZM${x} ${y}V${y + r}A${r} ${r} 0 0 1 ${x - r} ${y}Z`} fill={ACCENT} />
  </>
)

/** 6.6.2: the small-parts cylinder in section, Ø31.7 inside, its floor sloping from 25.4 to 57.1 deep, 1.85 pixels to a millimeter. */
const [WIDE, SHALLOW, DEEP] = [31.7, 25.4, 57.1]
const tester = (x: number) => flat(x, 47, 1.85)
const WALL: Vertex[] = [[-WIDE / 2, 0], [-WIDE / 2, -SHALLOW], [WIDE / 2, -DEEP], [WIDE / 2, 0], [WIDE / 2 + 4, 0], [WIDE / 2 + 4, -DEEP - 5], [-WIDE / 2 - 4, -DEEP - 5], [-WIDE / 2 - 4, 0]]
/** A point of the rim. */
const tip = (x: number, u: number) => [x + 1.85 * u, 47] as const
/** A toy brick `w` wide and `h` high with `n` studs, its lower left corner at `u`, `v`, turned by `turn` degrees. */
const brick = ([u, v]: readonly [number, number], turn: number, w: number, h: number, n: number): Vertex[] => {
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)]
  const pitch = w / n
  const studs = range(n).flatMap((i): [number, number][] => {
    const middle = w - pitch * (i + 0.5)
    return [[middle + 0.3 * pitch, h], [middle + 0.3 * pitch, h + 2.6], [middle - 0.3 * pitch, h + 2.6], [middle - 0.3 * pitch, h]]
  })
  return ([[0, 0], [w, 0], [w, h], ...studs, [0, h]] as [number, number][]).map(([a, b]) => [u + a * c - b * s, v + a * s + b * c])
}

/** 6.6.3: a carton in section, the product in it held at both ends only; `squeeze` is how far the landing has pushed it into the pulp below. */
function Carton({ x, y, squeeze }: { x: number; y: number; squeeze: number }) {
  const [left, w, h] = [x - 63, 126, 102]
  const board = `M${left} ${y}h${w}v${h}h-${w}ZM${left + 6} ${y + 6}v${h - 12}h${w - 12}v-${h - 12}Z`
  const product = y + 33 + squeeze
  /** Molded pulp at one end: ribs between the carton at `b` and the product at `a`. */
  const ribs = (u: number, a: number, b: number) => poly([[u - 3, a], ...range(3).flatMap((i) => [[u + 12 * i, a], [u + 12 * i + 3, b], [u + 12 * i + 8, b], [u + 12 * i + 11, a]] as const), [u + 38, a]])
  return (
    <>
      <Shape d={board} />
      <Shape d={`M${left + 27} ${product}h${w - 54}a4 4 0 0 1 4 4v28a4 4 0 0 1 -4 4h-${w - 54}a4 4 0 0 1 -4 -4v-28a4 4 0 0 1 4 -4Z`} />
      <Bar x={x - 15} y={product + 10} w={30} h={16} r={2} tone="mid" />
      {[left + 11, left + w - 46].map((u) => (
        <Line key={u} d={ribs(u, y + 30, y + 8.5) + ribs(u, product + 39, y + h - 8.5)} color={ACCENT} width={STROKE.subject} />
      ))}
    </>
  )
}

export default {
  // three prototypes of one hand vacuum, each true in one thing only: how it sits in the hand (foam, with a weight where
  // the center of gravity will be), how it looks (a painted shell), how it works (its insides, in any box they fit)
  "6.6.1": (
    <>
      <Vacuum x={56} shade={0.2} />
      {FOAM.map(([u, v]) => (
        <Dot key={`${u} ${v}`} x={16 + 1.6 * u} y={158 - 1.6 * v} r={1.3} tone="mid" />
      ))}
      <Center x={40} y={96} r={9} />
      <Vacuum x={154} shade={0} color={ACCENT} />
      <Line d={vacuum(154)([[1, 24], [29, 24]], false) + vacuum(154)([[1, 40], [29, 40]], false) + [44, 48, 52].map((v) => vacuum(154)([[9, v], [21, v]], false)).join("") + vacuum(154)([[5, 30], [25, 36]], false)} color={ACCENT} />
      <Line d="M214 72L206 54M302 72L310 54" tone="mid" width={STROKE.join} />
      <Shape d="M214 72H302V160H214Z" shade={0.09} />
      <Line d="M240 116C240 100 256 104 258 92M262 128C270 128 268 116 275 116" color={ACCENT} />
      <circle cx={240} cy={133} r={17} fill={ACCENT} fillOpacity={0.4} stroke={ACCENT} strokeWidth={STROKE.join} />
      <Dot x={240} y={133} r={4} tone="ink" color={ACCENT} />
      {[0, 1].map((i) => (
        <Shape key={i} d={poly(rect([266 + 14 * i, 277 + 14 * i], [110, 150], 3).map(([u, v]) => [u, v] as const), true)} color={ACCENT} />
      ))}
      <Shape d="M224 82H292V97H224Z" color={ACCENT} />
      <Line d="M230 87H242V92H230ZM250 86V93M256 86V93M262 86V93M272 87H285" color={ACCENT} />
    </>
  ),

  // a small part, for a child under three, is one that goes all the way into this cylinder, whichever way it is turned
  "6.6.2": (
    <>
      {[88, 232].map((x) => (
        <g key={x}>
          <Shape d={tester(x)(WALL)} shade={0.09} line={false} />
          <Hatch d={tester(x)(WALL)} />
          <Line d={tester(x)(WALL)} tone="ink" />
        </g>
      ))}
      <Shape d={tester(88)(brick([-5, -SHALLOW - 10.85], -45, 16, 10, 2))} color={ACCENT} />
      <Shape d={tester(232)(brick([-13, -SHALLOW - 2.85], -12.4, 22, 41, 3))} color={ACCENT} />
      <Dim from={tip(88, -WIDE / 2)} to={tip(88, WIDE / 2)} by={[0, -11]} size={14}>
        Ø31.7
      </Dim>
      <Mark x={140} y={50} r={8} />
      <Mark x={284} y={50} r={8} ok />
    </>
  ),

  // the same carton falling and landing: the pulp gives way, so the product stops slowly and never meets the carton
  "6.6.3": (
    <>
      <Carton x={87} y={18} squeeze={0} />
      <Carton x={233} y={57} squeeze={11} />
      <Arrow x={87} y={129} to={[87, 154]} tone="ink" />
      <Line d="M16 160H304" tone="ink" width={STROKE.join} />
    </>
  ),
} satisfies ChapterArt
