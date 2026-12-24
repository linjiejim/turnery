import { INK, Line, range, STRENGTH, STROKE, type Tone } from "jim-learn/kit/art"
import { dot, poly, shadeOf, trace, type P3, type View } from "./iso"

/*
 * Curved surfaces and curvature for the chapter drawings. A surface is its formula, `f(u, v)` in millimeters with u and
 * v from 0 to 1, so its lines, its shading and the stripes it reflects are the real ones. It is seen from both sides.
 */

export type Surface = (u: number, v: number) => P3

const mix = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
const unit = (a: P3): P3 => {
  const n = Math.hypot(...a) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}

/** The surface's normal, on the side with u × v. */
export function normalAt(f: Surface, u: number, v: number): P3 {
  const e = 1e-3
  const step = (du: number, dv: number) => f(Math.min(1, Math.max(0, u + du)), Math.min(1, Math.max(0, v + dv)))
  const [a, b, c, d] = [step(e, 0), step(-e, 0), step(0, e), step(0, -e)]
  const [p, q] = [
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    [c[0] - d[0], c[1] - d[1], c[2] - d[2]],
  ]
  return unit([p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]])
}

/** A line on a surface, from its path in u and v. */
export const along = (at: View, f: Surface, path: Path, steps = 32) => trace(at, range(steps + 1).map((i) => f(...path(i / steps))))

type PatchProps = { at: View; f: Surface; /** How many cells across u and v: the isoparametric lines between them are drawn. */ cells?: readonly [number, number]; color?: string; /** The isoparametric lines. */ lines?: Tone | false; edge?: string; /** The skin of a solid, u × v pointing out of it: edges on its far side are left out. */ solid?: boolean; /** u comes round to where it started: there is no edge there. */ closed?: boolean }

/** A surface with its isoparametric lines, each cell in the shade its slope gives it; the furthest cells first. */
export function Patch({ at, f, cells: [nu, nv] = [6, 6], color, lines = "mid", edge, solid, closed }: PatchProps) {
  const cells = range(nu * nv)
    .map((i) => {
      const [u, v] = [(i % nu) / nu, Math.floor(i / nu) / nv]
      const [du, dv] = [1 / nu, 1 / nv]
      const side = (from: readonly [number, number], to: readonly [number, number]) => range(4).map((k) => f(from[0] + ((to[0] - from[0]) * k) / 4, from[1] + ((to[1] - from[1]) * k) / 4))
      const corners = [[u, v], [u + du, v], [u + du, v + dv], [u, v + dv]] as const
      return { d: trace(at, corners.flatMap((c, k) => side(c, corners[(k + 1) % 4])), true), shade: shadeOf(normalAt(f, u + du / 2, v + dv / 2)), toward: dot(f(u + du / 2, v + dv / 2), at.eye) }
    })
    .toSorted((a, b) => a.toward - b.toward)
  // opaque, so that nearer cells hide further ones, and one path to a cell: a surface has many
  const fill = (shade: number) => `color-mix(in srgb, ${color ?? INK} ${Math.round(shade * (color ? 200 : 100))}%, var(--popover))`
  return (
    <>
      {cells.map(({ d, shade }, i) => (
        <path key={i} d={d} fill={fill(shade)} stroke={lines ? (color ?? INK) : fill(shade)} strokeOpacity={lines ? STRENGTH[lines] : 1} strokeWidth={lines ? STROKE.thin : 0.6} strokeLinejoin="round" />
      ))}
      <Limb at={at} f={f} />
      <Line d={EDGES.slice(closed ? 2 : 0).map((path) => (solid ? seen(at, f, path, 72) : along(at, f, path, closed ? 96 : 32))).join("")} color={edge} tone="ink" width={edge ? STROKE.subject : STROKE.thin} />
    </>
  )
}

type Path = (t: number) => readonly [u: number, v: number]
const EDGES: Path[] = [(t) => [0, t], (t) => [1, t], (t) => [t, 0], (t) => [t, 1]]

/** The parts of a line on a solid's skin that are on the near side. */
export function seen(at: View, f: Surface, path: Path, steps = 48) {
  const runs: P3[][] = [[]]
  for (const i of range(steps + 1)) {
    const [u, v] = path(i / steps)
    if (dot(normalAt(f, u, v), at.eye) > 0) runs[runs.length - 1].push(f(u, v))
    else runs.push([])
  }
  return runs.map((run) => (run.length > 1 ? trace(at, run) : "")).join("")
}

/** Where a value over the surface crosses zero, as pieces of line, and the area where it is positive. */
function level(f: Surface, value: (u: number, v: number) => number, n: number) {
  const grid = range((n + 1) * (n + 1)).map((i) => {
    const [u, v] = [(i % (n + 1)) / n, Math.floor(i / (n + 1)) / n]
    return { p: f(u, v), k: value(u, v) }
  })
  const lines: [P3, P3][] = []
  const areas: P3[][] = []
  for (const i of range(n * n)) {
    const o = (i % n) + Math.floor(i / n) * (n + 1)
    const quad = [grid[o], grid[o + 1], grid[o + n + 2], grid[o + n + 1]]
    const inside: P3[] = []
    const cross: P3[] = []
    quad.forEach((a, k) => {
      const b = quad[(k + 1) % 4]
      if (a.k > 0) inside.push(a.p)
      if (a.k > 0 !== b.k > 0) {
        const p = mix(a.p, b.p, a.k / (a.k - b.k))
        inside.push(p)
        cross.push(p)
      }
    })
    if (inside.length > 2) areas.push(inside)
    if (cross.length === 2) lines.push([cross[0], cross[1]])
  }
  return { lines, areas }
}

/** The outline of a surface that turns away from the reader. */
function Limb({ at, f }: { at: View; f: Surface }) {
  const { lines } = level(f, (u, v) => dot(normalAt(f, u, v), at.eye), 24)
  const d = lines.map((l) => trace(at, l)).join("")
  return d && <Line d={d} tone="ink" />
}

/**
 * Zebra stripes, by the lessons' own formula (patch-layout.surf.ts): rows of light tubes lying square to `along`, mirrored
 * in the surface and seen from `distance` millimeters away. Which stripe a point shows depends on its normal, so stripes
 * break where two faces meet at an edge, kink where only the tangent carries on, and flow where the curvature does too.
 */
export function Zebra({ at, f, freq = 9, distance = 300, tubes = [0.3, 1, 0.25], color = INK, n = 36 }: { at: View; f: Surface; freq?: number; distance?: number; tubes?: P3; color?: string; /** How finely the stripes are followed. */ n?: number }) {
  const eye = unit(at.eye)
  const across = unit(tubes)
  const { areas } = level(
    f,
    (u, v) => {
      const p = f(u, v)
      const look = unit([p[0] - eye[0] * distance, p[1] - eye[1] * distance, p[2] - eye[2] * distance])
      const m = normalAt(f, u, v)
      const k = 2 * dot(look, m)
      const mirrored: P3 = [look[0] - k * m[0], look[1] - k * m[1], look[2] - k * m[2]]
      return Math.cos(2 * Math.PI * freq * Math.asin(Math.max(-1, Math.min(1, dot(mirrored, across)))))
    },
    n,
  )
  // each piece carries a hair of its own color, or the seams between them would show
  return <path d={areas.map((a) => trace(at, a, true)).join("")} fill={color} stroke={color} strokeWidth={0.4} opacity={0.82} />
}

/** A point of a plane curve, as the curve lessons' own samplers give it: where, the left normal, the signed curvature. */
export type Sampled = { p: readonly [number, number]; normal: readonly [number, number]; k: number }

/** A plane curve from its curvature along the way, starting at `from` heading `heading` radians: what a comb is drawn from, turned back into a curve. */
export function fromCurvature(bend: (s: number) => number, length: number, from: readonly [number, number], heading: number, steps = 60): Sampled[] {
  const out: Sampled[] = []
  let [x, y, a] = [...from, heading]
  const ds = length / steps
  for (const i of range(steps + 1)) {
    const k = bend(i * ds)
    out.push({ p: [x, y], normal: [-Math.sin(a), Math.cos(a)], k })
    const middle = a + (k * ds) / 2
    x += Math.cos(middle) * ds
    y += Math.sin(middle) * ds
    a += k * ds
  }
  return out
}

/**
 * A curve and its curvature comb: at each sample a tooth square to it on the outside of the bend, `size` millimeters long
 * for a curvature of 1. `x`, `y`, `k` place it as `flat` does. A step in the envelope is a jump in curvature.
 */
export function Comb({ x, y, k, samples, size, color, every = 1, tone = "ink" }: { x: number; y: number; k: number; samples: readonly Sampled[]; size: number; color: string; /** Draw every nth tooth. */ every?: number; tone?: Tone }) {
  const on = (u: number, v: number) => [Math.round((x + u * k) * 100) / 100, Math.round((y - v * k) * 100) / 100] as const
  const tips = samples.map(({ p, normal, k: bend }) => on(p[0] - normal[0] * bend * size, p[1] - normal[1] * bend * size))
  const roots = samples.map(({ p }) => on(p[0], p[1]))
  return (
    <>
      <path d={roots.map((root, i) => (i % every ? "" : poly([root, tips[i]]))).join("")} fill="none" stroke={color} strokeOpacity={0.45} strokeWidth={1} />
      <Line d={poly(tips)} color={color} width={STROKE.thin} />
      <Line d={poly(roots)} tone={tone} width={STROKE.subject} />
    </>
  )
}
