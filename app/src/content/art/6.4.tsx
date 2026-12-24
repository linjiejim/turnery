import * as React from "react"
import { Bar, Dot, INK, Line, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Chain, hull, Shape } from "./parts"
import { circle, iso, poly, rect, trace, type P3, type View } from "./parts/iso"

const DEG = Math.PI / 180
const round = (n: number) => Math.round(n * 100) / 100

/** A picture taken from `from` millimeters in front of the origin and `eye` high, looking level; `k` pixels to a millimeter at the origin. */
const seen = (x0: number, y0: number, k: number, from: number, eye: number) => (x: number, y: number, z: number) => [round(x0 + (k * from * x) / (from + y)), round(y0 - (k * from * (z - eye)) / (from + y))] as const

/** The lesson's five heights on one axis, 45 apart, seen from 320 away at the height of the middle one. */
const column = seen(88, 90, 0.72, 320, 130)
const RINGS = [40, 85, 130, 175, 220]
const ring = (z: number) => circle(0, 0, 58).map(([x, y]) => column(x, y, z))
/** An ellipse's degree: how far above or below it the eye is, as an angle. */
const degree = (z: number) => Math.round(Math.atan(Math.abs(z - 130) / 320) / DEG)

/** The lesson's cylinder, Ø68 × 130, tilted 65° from upright and turned 35°, the eye level with its middle. */
const rod = seen(226, 90, 1.02, 480, 0)
const AXIS: P3 = [Math.sin(65 * DEG) * Math.sin(35 * DEG), -Math.sin(65 * DEG) * Math.cos(35 * DEG), Math.cos(65 * DEG)]
/** Two directions square to the axis: level, and up along the end's face. */
const LEVEL: P3 = [Math.cos(35 * DEG), Math.sin(35 * DEG), 0]
const FACE: P3 = [-Math.cos(65 * DEG) * Math.sin(35 * DEG), Math.cos(65 * DEG) * Math.cos(35 * DEG), Math.sin(65 * DEG)]
const onRod = (along: number, u = 0, v = 0) => rod(...([0, 1, 2].map((i) => AXIS[i] * along + LEVEL[i] * u + FACE[i] * v) as [number, number, number]))
const end = (along: number) => circle(0, 0, 34).map(([u, v]) => onRod(along, u, v))
/** The middle of the end and a point further out on the axis: the line through them crosses the end's outline at the ellipse's narrow way. */
const [middle, ahead] = [onRod(65), onRod(200)]
const line = Math.atan2(ahead[1] - middle[1], ahead[0] - middle[0])
const across = (p: readonly [number, number]) => (p[0] - middle[0]) * Math.sin(line) - (p[1] - middle[1]) * Math.cos(line)
const narrow = end(65).filter((p, i, all) => across(p) * across(all[(i + 1) % all.length]) <= 0)

/** The lamps where the lesson puts them: degrees from the camera (to its right), degrees up, and how strong. The key is 3 times the fill, between 2:1 and 4:1. */
const LAMPS = [
  { name: "key", from: 50, up: 40, light: 1.2 },
  { name: "fill", from: -45, up: 15, light: 0.4 },
  { name: "rim", from: -145, up: 15, light: 1.8 },
]
const light = (lamps: typeof LAMPS, facing: number) => lamps.reduce((sum, l) => sum + l.light * Math.max(0, Math.cos(l.up * DEG) * Math.cos((facing - l.from) * DEG)), 0)

/** How light an upright cylinder is across its width, by the angle it faces, counted from the reader to the right. */
const Shades = ({ id, at }: { id: string; at: (facing: number) => number }) => (
  <linearGradient id={id}>
    {range(41).map((i) => (
      <stop key={i} offset={i / 40} stopColor="var(--scene-model)" stopOpacity={round(Math.min(1, at(Math.asin(i / 20 - 1) / DEG)))} />
    ))}
  </linearGradient>
)

/** A cylinder before a dark backdrop under some lamps, its shade at every point from the angle it faces them at (Lambert). */
function Lit({ x, y, lamps }: { x: number; y: number; lamps: typeof LAMPS }) {
  const id = React.useId()
  const side = `M${x - 27} ${y}v50A27 6 0 0 0 ${x + 27} ${y + 50}V${y}Z`
  return (
    <>
      <Shades id={id} at={(facing) => light(lamps, facing)} />
      <rect x={x - 42} y={y - 15} width={84} height={82} rx={9} fill="var(--scene-edge)" />
      <path d={side} fill={`url(#${id})`} />
      <ellipse cx={x} cy={y} rx={27} ry={6} fill="var(--scene-edge)" />
      <ellipse cx={x} cy={y} rx={27} ry={6} fill="var(--scene-model)" fillOpacity={round(Math.min(1, lamps.reduce((sum, l) => sum + l.light * Math.sin(l.up * DEG), 0)))} />
    </>
  )
}

/** The set from above: the camera below, each lamp where it stands around the product, the newest in color. */
function Plan({ x, y, lamps }: { x: number; y: number; lamps: typeof LAMPS }) {
  return (
    <>
      {lamps.map(({ name, from }, i) => {
        const at = (r: number, off = 0) => [round(x + r * Math.sin(from * DEG) + off * Math.cos(from * DEG)), round(y + r * Math.cos(from * DEG) - off * Math.sin(from * DEG))] as const
        const color = i === lamps.length - 1 ? ACCENT : undefined
        return (
          <React.Fragment key={name}>
            <path d={poly([at(26), at(7, 8), at(7, -8)], true)} fill={color ?? INK} fillOpacity={color ? 0.28 : 0.09} />
            <Dot x={at(26)[0]} y={at(26)[1]} r={5} tone={color ? "ink" : "mid"} color={color} />
          </React.Fragment>
        )
      })}
      <circle cx={x} cy={y} r={9} className="fill-popover" stroke={INK} strokeOpacity={0.88} strokeWidth={STROKE.thin} />
      <Bar x={x - 6} y={y + 27} w={12} h={8} r={2} tone="mid" />
      <Bar x={x - 2.5} y={y + 23} w={5} h={5} r={1} tone="mid" />
    </>
  )
}

/*
 * 6.4.3: a sketch of a box and a cylinder. The light comes from the upper left, a little in front: the reader stands at
 * 45° to X and −Y, the lamp 60° to their left and 62° up. Paper and pencil keep their greys in either theme.
 */
/** How far a shadow falls for each millimeter of height. */
const FALL = [Math.cos(105 * DEG), Math.sin(-105 * DEG)].map((c) => -c / Math.tan(62 * DEG))
const [boxAt, canAt] = [iso(80, 116, 1), iso(230, 124, 1)]
const BOX = rect([-36, 36], [-32, 32]).map(([x, y]) => [x, y] as const)
const CAN = circle(0, 0, 31).map(([x, y]) => [x, y] as const)
const [BOX_HIGH, CAN_HIGH] = [54, 74]
/** A solid's outline, and its shadow on the ground, pushed away from the light by as much as it is high. */
const outline = (at: View, plan: (readonly [number, number])[], high: number) => hull(plan.flatMap(([x, y]) => [at(x, y, 0), at(x, y, high)]))
const shadow = (at: View, plan: (readonly [number, number])[], high: number) => hull(plan.flatMap(([x, y]) => [at(x, y, 0), at(x + FALL[0] * high, y + FALL[1] * high, 0)]))
const level = (at: View, plan: (readonly [number, number])[], z: number, closed = false) => trace(at, plan.map(([x, y]): P3 => [x, y, z]), closed)
/** Of a circle's points, those on the side the reader sees. */
const near = [...CAN.slice(CAN.length * 0.625), ...CAN.slice(0, CAN.length * 0.125 + 1)]
/** Lit by the light; a highlight halfway between it and the eye; and on the far side, what the ground sends back. */
const shade = (facing: number) => 0.1 + 0.72 * Math.max(0, Math.cos((facing + 60) * DEG)) + 0.3 * Math.exp(-(((facing + 30) / 11) ** 2)) + 0.42 * Math.max(0, Math.cos((facing - 122) * DEG))
function Can() {
  const id = React.useId()
  const d = outline(canAt, CAN, CAN_HIGH)
  return (
    <>
      <Shades id={id} at={shade} />
      <path d={d} fill="var(--scene-edge)" />
      <path d={d} fill={`url(#${id})`} />
    </>
  )
}
/** A pencil line. */
const Pencil = ({ d, width }: { d: string; width: number }) => <path d={d} fill="none" stroke="var(--scene-edge)" strokeWidth={width} strokeLinecap="round" />
const Tint = ({ d, light }: { d: string; light: number }) => (
  <>
    <path d={d} fill="var(--scene-edge)" />
    <path d={d} fill="var(--scene-model)" fillOpacity={light} />
  </>
)

export default {
  // five equal rings on one axis: a line at eye level, rounder the further from it; and a circle's narrow way lies along the axis it is on
  "perspective-ellipses": (
    <>
      <Line d="M16 90H160" tone="ink" dash />
      <Chain d={`M88 16V164`} />
      {RINGS.map((z) => (
        <React.Fragment key={z}>
          {z !== 130 && <Shape d={poly(ring(z), true)} color={ACCENT} shade={0.09} line={false} />}
          <Line d={poly(ring(z), true)} color={ACCENT} width={STROKE.subject} />
          <Word x={136} y={column(0, 0, z)[1] - (z === 130 ? 9 : 0)} size={12} middle start>
            {`${degree(z)}°`}
          </Word>
        </React.Fragment>
      ))}
      <Shape d={hull([...end(-65), ...end(65)])} />
      <Shape d={poly(end(65), true)} color={ACCENT} shade={0.09} />
      <Chain d={poly([onRod(-105), onRod(130)])} />
      <Line d={poly(narrow)} color={ACCENT} width={3.5} />
    </>
  ),

  // the same cylinder three times: the key alone, then the fill at a third of it, then the rim from behind the dark side
  "product-lighting": range(3).map((i) => (
    <g key={i}>
      <Plan x={62 + 98 * i} y={42} lamps={LAMPS.slice(0, i + 1)} />
      <Lit x={62 + 98 * i} y={98} lamps={LAMPS.slice(0, i + 1)} />
    </g>
  )),

  // three weights of line: the outline heaviest, the edges between faces, the parting line lightest. The box has one value to a face;
  // the cylinder is darkest inside its shadow side, not at its edge
  "6.4.3": (
    <>
      <path d={shadow(boxAt, BOX, BOX_HIGH) + shadow(canAt, CAN, CAN_HIGH)} fill="var(--scene-edge)" fillOpacity={0.4} />
      <Tint d={outline(boxAt, BOX, BOX_HIGH)} light={0.68} />
      <Tint d={trace(boxAt, [[36, -32, 0], [36, 32, 0], [36, 32, BOX_HIGH], [36, -32, BOX_HIGH]], true)} light={0.25} />
      <Tint d={level(boxAt, BOX, BOX_HIGH, true)} light={1} />
      <Pencil d={level(boxAt, BOX.slice(0, 3), 34)} width={0.75} />
      <Pencil d={level(boxAt, BOX.slice(0, 3), BOX_HIGH) + trace(boxAt, [[36, -32, 0], [36, -32, BOX_HIGH]])} width={1.75} />
      <Can />
      <Tint d={level(canAt, CAN, CAN_HIGH, true)} light={1} />
      <Pencil d={level(canAt, near, 54)} width={0.75} />
      <Pencil d={level(canAt, near, CAN_HIGH)} width={1.75} />
      <Line d={outline(boxAt, BOX, BOX_HIGH) + outline(canAt, CAN, CAN_HIGH)} color={ACCENT} width={4} />
    </>
  ),
} satisfies ChapterArt
