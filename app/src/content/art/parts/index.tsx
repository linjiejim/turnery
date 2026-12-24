import * as React from "react"
import { Bar, INK, Line, Mark, STRENGTH, STROKE, Word, type Tone } from "jim-learn/kit/art"
import { arc, circle, lathe, lift, poly, rect, shadeOf, trace, tube, walls, type Facing, type P3, type Plane, type Vertex, type View, type Wall } from "./iso"

/*
 * What this course's chapter drawings are made of, beside the kit's parts (jim-learn/kit/art): solids drawn as an
 * isometric line drawing from their real size, and the marks of an engineering drawing. Every solid takes `at`, the
 * view it stands in: `const at = iso(160, 120, 1.5)` (./iso.ts). Later solids are painted over earlier ones, so what is
 * further away comes first.
 */

/** The one color that speaks: what the 3D scenes use for the feature being taught. */
export const ACCENT = "var(--scene-highlight)"

/** The axes' colors, the same in all CAD software. Only on axes, where the lesson names them. */
export const AXIS = { x: "var(--axis-x)", y: "var(--axis-y)", z: "var(--axis-z)" }

/** An opaque area in its shade. In color it is twice as strong, so that the feature stands out from the greys. */
const Fill = ({ d, shade, color }: { d: string; shade: number; color?: string }) => (
  <>
    <path d={d} fillRule="evenodd" className="fill-popover" />
    <path d={d} fillRule="evenodd" fill={color ?? INK} fillOpacity={color ? shade * 2 : shade} />
  </>
)

const Edge = ({ d }: { d: string }) => d !== "" && <Line d={d} tone="ink" />
/** Where a wall runs smoothly into the next: there is no edge there, only a change of curvature. */
const Tangent = ({ d }: { d: string }) => d !== "" && <Line d={d} tone="soft" />

/** A flat piece of a solid by its corners, for a shape no other part makes. `facing` gives its shade. */
export function Face({ at, points, facing, color }: { at: View; points: readonly P3[]; facing: Facing | P3; color?: string }) {
  const d = trace(at, points, true)
  return (
    <>
      <Fill d={d} shade={shadeOf(facing)} color={color} />
      <Edge d={d} />
    </>
  )
}

/** A hole or a pocket in the end of a solid that faces the reader. */
export type Cut = {
  outline: Vertex[]
  /** Where its floor is, along the direction of the extrusion. Without it, the hole goes through. */
  to?: number
  /** The outline it has there, point for point, when it narrows. */
  end?: Vertex[]
  color?: string
  /** What stands in it, drawn before the walls in front hide it. */
  inside?: React.ReactNode
}

type Solid = { at: View; color?: string }

/**
 * An outline sketched on a plane, extruded `from` … `to` along what is left over. With `end`, the outline it has at
 * `to`, point for point, it is a loft or has draft. `face` colors only the end the reader sees, `side` only the wall
 * that starts at that point of the outline.
 */
export function Extrude({ at, plane, outline, end = outline, from, to, cuts = [], color, face = color, side }: Solid & { plane: Plane; outline: Vertex[]; end?: Vertex[]; from: number; to: number; cuts?: Cut[]; face?: string; side?: { start: number; color: string } }) {
  const axis = lift(plane, 0, 0, 1)
  const toward = axis[0] * at.eye[0] + axis[1] * at.eye[1] + axis[2] * at.eye[2] > 0
  const [near, wNear, far, wFar] = toward === to > from ? [end, to, outline, from] : [outline, from, end, to]
  const loop = (o: Vertex[], w: number) => trace(at, o.map(([u, v]) => lift(plane, u, v, w)), true)
  const cap = loop(near, wNear) + cuts.map((c) => loop(c.outline, wNear)).join("")
  return (
    <>
      {cuts.map((c, i) => (
        <React.Fragment key={i}>
          {c.to !== undefined && <Fill d={loop(c.end ?? c.outline, c.to)} shade={shadeOf(axis)} color={c.color} />}
          <Walls walls={walls(at, plane, c.outline, wNear, c.end ?? c.outline, c.to ?? wFar, true)} color={c.color} />
          {c.inside}
        </React.Fragment>
      ))}
      <Outside of={cuts.map((c) => loop(c.outline, wNear)).join("")}>
        <Walls walls={walls(at, plane, near, wNear, far, wFar)} color={color} side={side} />
      </Outside>
      <Fill d={cap} shade={shadeOf(axis)} color={face} />
      <Edge d={cap} />
    </>
  )
}

/** Keeps what it holds out of an area: walls on the far side of an outline would otherwise show through the holes in it. */
function Outside({ of, children }: { of: string; children: React.ReactNode }) {
  const id = React.useId()
  if (!of) return children
  return (
    <>
      <clipPath id={id}>
        <path clipRule="evenodd" d={`M-999 -999H1999V1999H-999Z${of}`} />
      </clipPath>
      <g clipPath={`url(#${id})`}>{children}</g>
    </>
  )
}

const Walls = ({ walls, color, side }: { walls: Wall[]; color?: string; side?: { start: number; color: string } }) =>
  walls.map((w, i) => (
    <React.Fragment key={i}>
      <Fill d={w.area} shade={w.shade} color={side?.start === w.start ? side.color : color} />
      <Tangent d={w.tangents} />
      <Edge d={w.edges} />
    </React.Fragment>
  ))

/** Two numbers: from and to, or a point on a plane. */
type Pair = readonly [number, number]

/** A box between two values on each axis. */
export const Block = ({ x, y, z, ...rest }: Solid & { x: Pair; y: Pair; z: Pair; cuts?: Cut[]; face?: string }) => <Extrude plane="xy" outline={rect(x, y)} from={z[0]} to={z[1]} {...rest} />

/** A round bar, or with `bore` a tube, standing on a plane: `c` its center there, `from` … `to` its ends. */
export const Cylinder = ({ plane = "xy", c, r, bore, ...rest }: Solid & { plane?: Plane; c: Pair; r: number; bore?: number; from: number; to: number; face?: string }) => (
  <Extrude plane={plane} outline={circle(c[0], c[1], r)} cuts={bore ? [{ outline: circle(c[0], c[1], bore) }] : undefined} {...rest} />
)

/**
 * A profile turned about the vertical axis through `c`: `profile` runs up its outside as [radius, height]. `bore`
 * hollows it from the top, `r` wide at the rim, down to `to`.
 */
export function Turned({ at, c = [0, 0], profile, bore, color, inside }: Solid & { c?: Pair; profile: Vertex[]; bore?: { r: number; to: number; rTo?: number }; /** Colors the hollow alone. */ inside?: string }) {
  const solid = lathe(at, c, profile, bore)
  return (
    <>
      {solid.bore && (
        <>
          <Fill d={solid.bore.floor} shade={shadeOf("top")} color={inside ?? color} />
          <Fill d={solid.bore.wall} shade={solid.bore.shade} color={inside ?? color} />
          <Edge d={solid.bore.edge} />
        </>
      )}
      <Walls walls={solid.walls} color={color} />
      {solid.rim && <Fill d={solid.rim} shade={shadeOf("top")} color={color} />}
      <Edge d={solid.rim} />
    </>
  )
}

/** A section swept along a path sketched on a plane, `w` off it: `half` is a round section's radius, or an oval's half-size in the path's plane and across it. */
export function Sweep({ at, plane, path, w = 0, half, color, face = color }: Solid & { plane: Plane; path: Vertex[]; w?: number; half: number | Pair; face?: string }) {
  const t = tube(at, plane, path, w, typeof half === "number" ? [half, half] : half)
  const end = (e: (typeof t.ends)[number], i: number) => (
    <React.Fragment key={i}>
      <Fill d={e.d} shade={e.seen ? e.shade : t.shade} color={e.seen ? face : color} />
      <Edge d={e.d} />
    </React.Fragment>
  )
  return (
    <>
      {t.ends.filter((e) => !e.seen).map(end)}
      <Fill d={t.body} shade={t.shade} color={color} />
      <Edge d={t.edges} />
      {t.ends.filter((e) => e.seen).map(end)}
    </>
  )
}

/** A datum plane, or a sheet to draw on: see-through, like the lessons'. */
export function Datum({ at, plane, u, v, w = 0, color }: Solid & { plane: Plane; u: Pair; v: Pair; w?: number }) {
  const d = trace(at, rect(u, v).map(([a, b]) => lift(plane, a, b, w)), true)
  return (
    <>
      <path d={d} fill={color ?? INK} fillOpacity={color ? 0.14 : 0.06} />
      <Line d={d} color={color} tone="mid" />
    </>
  )
}

/** An outline drawn on a plane: a sketch, a profile, a hole's edge. */
export function Sketch({ at, plane, outline, w = 0, color = ACCENT, open }: Solid & { plane: Plane; outline: Vertex[]; w?: number; /** A path, not a closed profile. */ open?: boolean }) {
  const d = trace(at, outline.map(([u, v]) => lift(plane, u, v, w)), !open)
  return (
    <>
      {!open && <path d={d} fill={color} fillOpacity={0.14} />}
      <Line d={d} color={color} tone="ink" width={STROKE.subject} />
    </>
  )
}

/** The thin chain line of a drawing: an axis, a line of symmetry. */
export const Chain = ({ d, color = INK }: { d: string; color?: string }) => <path d={d} fill="none" stroke={color} strokeOpacity={color === INK ? 0.6 : 1} strokeWidth={STROKE.thin} strokeDasharray="10 3 2 3" />

/** Section lines: what a cut went through is solid here. Leave them out of holes. On the canvas, or with `at` on a plane of the model. */
export function Hatch({ d, gap = 7, flip, color = INK, at, plane = "xz" }: { d: string; gap?: number; /** Lean the other way, for the part next to it. */ flip?: boolean; color?: string; at?: View; plane?: Plane }) {
  const id = React.useId()
  const [o, u, v] = at ? [at(0, 0, 0), at(...lift(plane, 1, 0, 0)), at(...lift(plane, 0, 1, 0))] : [[0, 0], [1, 0], [0, -1]]
  const onto = [u[0] - o[0], u[1] - o[1], v[0] - o[0], v[1] - o[1], o[0], o[1]].join(" ")
  return (
    <>
      <pattern id={id} width={gap} height={gap} patternUnits="userSpaceOnUse" patternTransform={`matrix(${onto}) rotate(${flip ? 45 : -45})`}>
        <path d={`M0 0V${gap}`} stroke={color} strokeOpacity={color === INK ? STRENGTH.mid : 0.8} strokeWidth={(2 * STROKE.thin) / (at?.k ?? 1)} />
      </pattern>
      <path d={d} fillRule="evenodd" fill={`url(#${id})`} />
    </>
  )
}

/** A dimension between two points of the canvas, its line moved off them `by` so much. */
export function Dim({ from, to, by, color = INK, size = 12, children }: { from: Pair; to: Pair; by: Pair; color?: string; size?: number; children?: React.ReactNode }) {
  const far = Math.hypot(...by)
  const out = [by[0] / far, by[1] / far]
  const [a, b] = [from, to].map((p) => [p[0] + by[0], p[1] + by[1]] as const)
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
  const head = ([x, y]: Pair, way: number) => poly([-0.35, 0, 0.35].map((s) => (s ? [x + way * 6 * Math.cos(angle + s), y + way * 6 * Math.sin(angle + s)] : [x, y])))
  const reach = [from, to].map((p) => poly([[p[0] + out[0] * 2, p[1] + out[1] * 2], [p[0] + by[0] + out[0] * 4, p[1] + by[1] + out[1] * 4]])).join("")
  return (
    <>
      <Line d={reach} color={color} tone="soft" />
      <Line d={poly([a, b]) + head(a, 1) + head(b, -1)} color={color} tone="ink" />
      {children && (
        <Word x={(a[0] + b[0]) / 2 + out[0] * size} y={(a[1] + b[1]) / 2 + out[1] * size} size={size} middle color={color === INK ? undefined : color}>
          {children}
        </Word>
      )}
    </>
  )
}

/** One feature in the tree. `level` hangs it under the one above; `off` is rolled back or lost, drawn as an empty place. */
export type Feature = { w: number; level?: number; color?: string; off?: boolean; mark?: "ok" | "bad" }

/** A feature tree, 16 pixels to a feature: its icon and its name. */
export function Tree({ x, y, rows }: { x: number; y: number; rows: Feature[] }) {
  return rows.map(({ w, level = 0, color, off, mark }, i) => {
    const [left, top] = [x + level * 12, y + i * 16]
    return (
      <React.Fragment key={i}>
        {level > 0 && <Line d={`M${left - 8} ${top - 5}V${top + 5}H${left - 3}`} tone="soft" />}
        {off ? <Line d={`M${left + 0.5} ${top + 0.5}h9v9h-9ZM${left + 16} ${top + 5}h${w}`} tone="mid" dash /> : <Bar x={left} y={top} w={10} h={10} r={2.5} tone={color ? "ink" : "mid"} color={color} />}
        {!off && <Bar x={left + 16} y={top + 2.5} w={w} h={5} tone={color ? "mid" : "soft"} color={color} />}
        {mark && <Mark x={left + 16 + w + 12} y={top + 5} r={5.5} ok={mark === "ok"} />}
      </React.Fragment>
    )
  })
}

/** A round magnifier: what it holds is cut to the circle, and a thin line runs to the spot it enlarges. */
export function Lens({ x, y, r, spot, children }: { x: number; y: number; r: number; spot?: Pair; children: React.ReactNode }) {
  const id = React.useId()
  const far = spot ? Math.hypot(x - spot[0], y - spot[1]) : 1
  return (
    <>
      {spot && <Line d={poly([spot, [x + ((spot[0] - x) * r) / far, y + ((spot[1] - y) * r) / far]])} tone="mid" />}
      <clipPath id={id}>
        <circle cx={x} cy={y} r={r} />
      </clipPath>
      <circle cx={x} cy={y} r={r} className="fill-popover" />
      <g clipPath={`url(#${id})`}>{children}</g>
      <circle cx={x} cy={y} r={r} fill="none" stroke={INK} strokeOpacity={STRENGTH.mid} strokeWidth={STROKE.thin} />
    </>
  )
}

/** Turning about an axis through `c`: an arc of radius `r` from angle `from` to `to`, its head at `to`. Angles are counterclockwise about the axis, from the next axis round (X, Y, Z, X …). */
export function Turn({ at, c, axis, r, from, to, color = ACCENT, tone = "ink", width = STROKE.join }: { at: View; c: P3; axis: "x" | "y" | "z"; r: number; from: number; to: number; color?: string; tone?: Tone; width?: number }) {
  const on = ([u, v]: Vertex) => at(...((axis === "z" ? [c[0] + u, c[1] + v, c[2]] : axis === "x" ? [c[0], c[1] + u, c[2] + v] : [c[0] + v, c[1], c[2] + u]) as [number, number, number]))
  const points = arc(0, 0, r, from, to).map(on)
  const [tip, back] = [points[points.length - 1], points[points.length - 2]]
  const angle = Math.atan2(tip[1] - back[1], tip[0] - back[0])
  const wing = (s: number) => [tip[0] - 7 * Math.cos(angle + s), tip[1] - 7 * Math.sin(angle + s)] as const
  return <Line d={poly(points) + poly([wing(-0.6), tip, wing(0.6)])} color={color} tone={tone} width={width} />
}

/** A flat shape seen square on: a section, a side view. It is opaque and hides what is behind it. */
export const Shape = ({ d, shade = STRENGTH.soft, color, line = true }: { d: string; /** One of the kit's greys (STRENGTH), or between two. */ shade?: number; color?: string; line?: boolean }) => (
  <>
    <Fill d={d} shade={shade} color={color} />
    {line && <Line d={d} color={color} tone="ink" />}
  </>
)

/** Round bars seen from the side, each along its path and `w` wide, run together into one thing: a hand, a figure, a grip. */
export function Rods({ of, shade = STRENGTH.soft, color = INK }: { of: { d: string; w: number }[]; shade?: number; color?: string }) {
  const bars = (grow: number, props: React.SVGProps<SVGPathElement>) => of.map(({ d, w }) => <path key={d} d={d} fill="none" strokeWidth={w + grow} strokeLinecap="round" strokeLinejoin="round" {...props} />)
  return (
    <>
      <g opacity={color === INK ? 0.88 : 1}>{bars(STROKE.thin, { stroke: color })}</g>
      {bars(-STROKE.thin, { className: "stroke-popover" })}
      <g opacity={color === INK ? shade : shade * 2}>{bars(-STROKE.thin, { stroke: color })}</g>
    </>
  )
}

/** The outline around points of the canvas, as path data. A solid that is nowhere hollow shows exactly this of itself, in any view. */
export function hull(points: readonly (readonly [number, number])[]) {
  type Point = readonly [number, number]
  const sorted = points.toSorted((a, b) => a[0] - b[0] || a[1] - b[1])
  const turn = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const half = (list: Point[]) =>
    list.reduce<Point[]>((kept, p) => {
      while (kept.length > 1 && turn(kept[kept.length - 2], kept[kept.length - 1], p) <= 0) kept.pop()
      kept.push(p)
      return kept
    }, [])
  return poly([...half(sorted).slice(0, -1), ...half(sorted.toReversed()).slice(0, -1)], true)
}

/** A smooth curve through points, 8 steps from each to the next (Catmull–Rom). A point is as many numbers as it takes. */
export function through<P extends readonly number[]>(points: readonly P[]): P[] {
  const last = points.length - 1
  const at = (i: number) => points[Math.max(0, Math.min(last, i))]
  return Array.from({ length: last * 8 + 1 }, (_, n) => {
    const i = Math.min(last - 1, Math.floor(n / 8))
    const s = n / 8 - i
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
    return b.map((v, k) => 0.5 * (2 * v + (c[k] - a[k]) * s + (2 * a[k] - 5 * v + 4 * c[k] - d[k]) * s * s + (3 * v - a[k] - 3 * c[k] + d[k]) * s ** 3)) as unknown as P
  })
}
