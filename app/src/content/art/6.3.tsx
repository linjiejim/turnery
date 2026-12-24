import * as React from "react"
import { Arrow, Line, range, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT, Extrude, Hatch, Shape } from "./parts"
import { circle, iso, poly, trace, type P3, type Vertex } from "./parts/iso"

const DEG = Math.PI / 180
const round = (n: number) => Math.round(n * 100) / 100

/** What a surface of some roughness sends back of a ray that comes in at 45°, by the angle it leaves at (GGX). */
const leaves = (alpha: number) => (angle: number) => {
  const h = ((angle - 45) / 2) * DEG
  const spread = alpha ** 2 / (Math.cos(h) ** 2 * (alpha ** 2 - 1) + 1) ** 2
  const shadow = (a: number) => (2 * Math.cos(a * DEG)) / (Math.cos(a * DEG) + Math.sqrt(alpha ** 2 + (1 - alpha ** 2) * Math.cos(a * DEG) ** 2))
  return spread * shadow(45) * shadow(angle)
}
/** The same light for every surface, so every lobe has the same area: the wider it spreads, the shorter it is. */
const lobe = (x: number, y: number, alpha: number) => {
  const light = leaves(alpha)
  const angles = range(179).map((i) => i - 89)
  const all = angles.reduce((sum, a) => sum + light(a) * DEG, 0)
  return poly([[x, y], ...angles.map((a) => [round(x + 41 * Math.sqrt(light(a) / all) * Math.sin(a * DEG)), round(y - 41 * Math.sqrt(light(a) / all) * Math.cos(a * DEG))] as const)], true)
}
/** A surface with slopes of about `alpha` up and down, always the same bumps. */
const bumps = (x: number, y: number, alpha: number) => poly(range(23).map((i) => [x + (i - 11) * 4, round(y + 4 * alpha * 1.4 * Math.sin(i * 2.3 + Math.sin(i * 1.7) * 2))] as const))

/** Dark plastic with a light strip in it, 14 wide where the plastic is a mirror. The blur follows from the roughness, 40 pixels to a radian. */
function Reflection({ x, y, alpha }: { x: number; y: number; alpha: number }) {
  const id = React.useId()
  const blur = 80 * alpha
  /** The Gaussian's running total. */
  const under = (v: number) => 1 / (1 + Math.exp((-1.7 * v) / Math.max(0.1, blur)))
  return (
    <>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x - 50} y1={0} x2={x + 50} y2={0} gradientTransform={`rotate(24 ${x} ${y})`}>
        {range(101).map((i) => (
          <stop key={i} offset={i / 100} stopColor="var(--scene-model)" stopOpacity={round(under(i - 43) - under(i - 57))} />
        ))}
      </linearGradient>
      <rect x={x - 42} y={y - 25} width={84} height={50} rx={9} fill="var(--scene-model-dark)" />
      <rect x={x - 42} y={y - 25} width={84} height={50} rx={9} fill={`url(#${id})`} />
    </>
  )
}

/*
 * sink-marks: a wall 2.5 thick with a rib under it, cut through. Over a root thicker than the wall the show face sinks:
 * how much follows from the lesson's rule, drawn 3 times as deep as the lesson does, which exaggerates it too.
 */
const WALL = 2.5
/** The largest circle that fits where a rib joins the wall. */
const root = (rib: number) => (WALL ** 2 + rib ** 2 / 4) / WALL
const sink = (rib: number, y: number) => ((0.36 * Math.max(0, root(rib) / WALL - 1.04)) / 0.21) * Math.exp(-((y / (0.55 * (WALL + rib))) ** 2))
const across = range(57).map((i) => i / 4 - 7)

function Panel({ x, rib }: { x: number; rib: number }) {
  const at = iso(x, 90, 7)
  const outline: Vertex[] = [[-7, -WALL], [-rib / 2, -WALL], [-rib / 2, -8], [rib / 2, -8], [rib / 2, -WALL], [7, -WALL], ...across.toReversed().map((y): Vertex => [y, -sink(rib, y), true])]
  /** A tube along Y, high above: where the face tips, its reflection moves sideways by twice the slope. */
  const tube = (u: number): P3[] => across.map((y) => [u + 5.5 * (sink(rib, y + 0.05) - sink(rib, y - 0.05)) * 10, y, -sink(rib, y)])
  return (
    <>
      <Extrude at={at} plane="yz" outline={outline} from={-4.5} to={4.5} />
      <Hatch at={at} plane="yz" gap={0.9} d={trace(at, outline.map(([y, z]): P3 => [4.5, y, z]), true)} />
      <Line d={[-3.2, -1.6, 0, 1.6, 3.2].map((u) => trace(at, tube(u))).join("")} color={ACCENT} width={STROKE.subject} />
      <Shape shade={0.09} d={trace(at, circle(0, -root(rib) / 2 - sink(rib, 0), root(rib) / 2).map(([y, z]): P3 => [4.5, y, z]), true)} />
    </>
  )
}

/*
 * texture-draft: the lesson's section, the texture a wave 0.05 deep every 2.475, everything across drawn 10 times as
 * wide as it is. The wall leans back by its draft; the steel has the same wave and has been pulled up by 0.8.
 */
const PULL = 0.8
const wall = (draft: number, z: number) => 10 * (0.025 * Math.sin((2 * Math.PI * z) / 2.475 + 0.6) - z * Math.tan(draft * DEG))
const heights = range(75).map((i) => (i * 3.7) / 74)

function Wave({ x, draft }: { x: number; draft: number }) {
  const id = React.useId()
  const middle = wall(draft, 1.85)
  const on = (u: number, z: number) => [round(x + 36 * (u - middle)), round(157 - 36 * z)] as const
  const plastic = heights.map((z) => on(wall(draft, z), z))
  const steel = heights.map((z) => on(wall(draft, z - PULL), z))
  const scraped = heights.map((z) => on(Math.min(wall(draft, z), wall(draft, z - PULL)), z))
  const [left, right, top] = [x - 66, x + 66, plastic[plastic.length - 1][1]]
  return (
    <>
      <clipPath id={id}>
        <rect x={left} y={top} width={132} height={157 - top} rx={6} />
      </clipPath>
      <g clipPath={`url(#${id})`}>
        <Shape d={poly([[left, 157], ...plastic, [left, top]], true)} line={false} />
        <Hatch d={poly([[right, 157], ...steel, [right, top]], true)} />
        <path d={poly([...plastic, ...scraped.toReversed()], true)} fill={ACCENT} />
        <Line d={poly(plastic)} tone="ink" width={STROKE.join} />
        <Line d={poly(steel)} tone="ink" />
      </g>
      <path d={`M${x + 50} 74V44`} className="stroke-popover" strokeWidth={12} strokeLinecap="round" />
      <Arrow x={x + 50} y={76} to={[x + 50, 42]} tone="ink" />
      <Word x={x - 40} y={140} size={16} middle>
        {`${draft}°`}
      </Word>
    </>
  )
}

export default {
  // the rougher the surface, the wider the same light spreads, and the reflection of a strip lamp with it: roughness 0.04, 0.3, 0.6
  "materials-finishes": [0.04, 0.3, 0.6].map((roughness, i) => {
    const [x, alpha] = [62 + 98 * i, roughness ** 2]
    return (
      <g key={roughness}>
        <Arrow x={x - 40} y={46} to={[x - 1, 85]} />
        {i === 0 ? <Arrow x={x} y={86} to={[x + 42, 44]} color={ACCENT} width={STROKE.subject} /> : <Shape d={lobe(x, 86, alpha)} color={ACCENT} />}
        <Line d={bumps(x, 88, alpha)} tone="ink" width={STROKE.join} />
        <Reflection x={x} y={133} alpha={alpha} />
      </g>
    )
  }),

  // a rib as thick as the wall makes its root 25% thicker: the face sinks over it and the lamps' reflections bend. Half as thick, they run straight
  "sink-marks": (
    <>
      <Panel x={88} rib={2.5} />
      <Panel x={232} rib={1.25} />
    </>
  ),

  // a texture 50 µm deep: at 1.5° of draft the steel drags over every bump on its way up; at 4° it comes away clean
  "texture-draft": (
    <>
      <Wave x={86} draft={1.5} />
      <Wave x={234} draft={4} />
    </>
  ),
} satisfies ChapterArt
