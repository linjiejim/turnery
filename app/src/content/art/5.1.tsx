import { Dot, INK, Line, STROKE, Word, type ChapterArt } from "jim-learn/kit/art"
import { ORIGINAL_SAMPLES, rebuild } from "@/content/lessons/curve-rebuild.data"
import { breakpoints, clampedKnots, influence, pointAt, sampleCurve, type Nurbs } from "@/content/lessons/nurbs-curves.nurbs"
import { ACCENT } from "./parts"
import { poly } from "./parts/iso"
import { Comb, fromCurvature } from "./parts/surface"

/** A cubic through ten control points, and the same with the fifth one raised by 46. */
const BASE: [number, number][] = [[-112, -34], [-100, -4], [-78, 18], [-50, 26], [-18, 24], [14, 26], [46, 24], [76, 14], [98, -6], [112, -34]]
const PULLED = 4
const cubic = (pts: [number, number][]): Nurbs => ({ pts, p: 3, U: clampedKnots(pts.length, 3) })
const before = cubic(BASE)
const after = cubic(BASE.map(([x, y], i) => (i === PULLED ? [x, y + 46] : [x, y])))
const [from, to] = influence(after, PULLED)
const on = ([x, y]: readonly [number, number]) => [Math.round((160 + x * 1.2) * 100) / 100, Math.round((114 - y * 1.2) * 100) / 100] as const
const piece = (c: Nurbs, a: number, b: number) => poly(sampleCurve(c, 16, a, b).map((q) => on(q.p)))

/** Without the first and last stretch, where the fit of the ends drowns the rest of the comb. */
const INNER = [16, -16] as const

/** Two curves joined at 0, 0: the first bends once in 110, and three ways to go on from it. */
const FIRST = 1 / 110
const JOINTS = [
  { name: "G0", x: 64, kink: 0.6, bend: () => 1 / 46 },
  { name: "G1", x: 162, kink: 0, bend: () => 1 / 46 },
  { name: "G2", x: 256, kink: 0, bend: (s: number) => FIRST + (1 / 36 - FIRST) * Math.sin(((s / 50) * Math.PI) / 2) ** 2 },
]

export default {
  // one control point is pulled up: only the four spans around it follow, the rest of the curve lies where it lay
  "nurbs-curves": (
    <>
      <Line d={poly(after.pts.map((p) => on(p)))} tone="mid" />
      <Line d={piece(before, from, to)} tone="mid" width={STROKE.join} dash />
      <Line d={piece(after, 0, from) + piece(after, to, 1)} tone="ink" width={STROKE.subject} />
      <Line d={piece(after, from, to)} color={ACCENT} width={STROKE.subject + 0.5} />
      {breakpoints(after).slice(1, -1).map((u) => {
        const [x, y] = on(pointAt(after, u))
        return <circle key={u} cx={x} cy={y} r={2.6} className="fill-popover" stroke={u >= from && u <= to ? ACCENT : INK} strokeWidth={STROKE.thin} />
      })}
      <Line d={poly([on(BASE[PULLED]), on(after.pts[PULLED])])} color={ACCENT} dash />
      <circle cx={on(BASE[PULLED])[0]} cy={on(BASE[PULLED])[1]} r={3.5} className="fill-popover" stroke={ACCENT} strokeWidth={STROKE.thin} />
      {after.pts.map((p, i) => (
        <Dot key={i} x={on(p)[0]} y={on(p)[1]} r={i === PULLED ? 5 : 3} tone={i === PULLED ? "ink" : "mid"} color={i === PULLED ? ACCENT : undefined} />
      ))}
    </>
  ),

  // the lesson's own data: through all 46 traced points the comb is all jitter; rebuilt with 8 it is smooth, and within 0.5 mm
  "curve-rebuild": (
    <>
      <Comb x={176} y={86} k={0.98} samples={ORIGINAL_SAMPLES.slice(...INNER)} size={460} color={ACCENT} every={3} />
      <Comb x={176} y={166} k={0.98} samples={rebuild(8, 3).samples.slice(6, -6)} size={460} color={ACCENT} every={3} />
      <Word x={34} y={58} size={18} middle>
        46
      </Word>
      <Word x={34} y={138} size={18} middle>
        8
      </Word>
    </>
  ),

  // the comb at a joint: a corner breaks it, a common tangent leaves a step in it, equal curvature carries it across
  "curvature-continuity": JOINTS.map(({ name, x, kink, bend }) => {
    const first = fromCurvature(() => -FIRST, 48, [-48, -6], 0.42)
    const joint = first[first.length - 1]
    const heading = Math.atan2(-joint.normal[0], joint.normal[1])
    const second = fromCurvature((s) => -bend(s), 50, joint.p, heading - kink)
    return (
      <g key={name}>
        <Comb x={x} y={90} k={0.9} samples={first} size={800} color={ACCENT} every={5} />
        <Comb x={x} y={90} k={0.9} samples={second} size={800} color={ACCENT} every={5} />
        <Dot x={x + joint.p[0] * 0.9} y={90 - joint.p[1] * 0.9} r={4} tone="ink" />
        <Word x={x} y={150} size={16} middle>
          {name}
        </Word>
      </g>
    )
  }),
} satisfies ChapterArt
