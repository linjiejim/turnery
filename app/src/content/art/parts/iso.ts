import { STRENGTH } from "jim-learn/kit/art"
/*
 * Isometric geometry behind the chapter drawings' solids (./index.tsx): the projection, outlines to extrude, and which
 * walls of a solid the reader sees.
 *
 * Coordinates are the course's: millimeters, X to the right, Y away from the reader, Z up.
 */

export type P3 = readonly [number, number, number]
/** A point of an outline. With `true` after it, the outline leaves that point along a curve: no edge is drawn there. */
export type Vertex = readonly [u: number, v: number, curved?: boolean]
/** The plane an outline is sketched on. What is left over (Z, Y or X) is the direction it is extruded in. */
export type Plane = "xy" | "xz" | "yz"
/** From millimeters to the canvas, with the direction the reader looks from. */
export type View = ((x: number, y: number, z: number) => [number, number]) & { k: number; eye: P3 }

const round = (n: number) => Math.round(n * 100) / 100
const COS30 = Math.cos(Math.PI / 6)

/**
 * The isometric view: `x0`, `y0` is where the model's origin lands, `k` how many pixels a millimeter takes along any of
 * the three axes. The reader stands at +X, −Y, +Z, so a solid shows its right, front and top; `from` "left" stands at
 * −X instead, for what has to show its left side.
 */
export function iso(x0: number, y0: number, k = 1, from: "right" | "left" = "right"): View {
  const side = from === "right" ? 1 : -1
  const at = (x: number, y: number, z: number): [number, number] => [round(x0 + (x + side * y) * COS30 * k), round(y0 + ((side * x - y) / 2 - z) * k)]
  return Object.assign(at, { k, eye: [side, -1, 1] as const })
}

/** SVG path data through points on the canvas. */
export const poly = (points: readonly (readonly [number, number])[], closed = false) => `M${points.map((p) => p.join(" ")).join("L")}${closed ? "Z" : ""}`

/** A flat view: path data for an outline in millimeters, up being up. `x`, `y` is where its zero lands on the canvas. */
export const flat = (x: number, y: number, k: number) => (points: readonly Vertex[], closed = true) => poly(points.map(([u, v]) => [round(x + u * k), round(y - v * k)] as const), closed)

/** SVG path data through points of the model, for the kit's `Line`. */
export const trace = (at: View, points: readonly P3[], closed = false) => poly(points.map((p) => at(...p)), closed)

/** From one point of the model to another, for the kit's `Arrow`: `<Arrow {...ray(at, a, b)} />`. */
export function ray(at: View, from: P3, to: P3) {
  const [x, y] = at(...from)
  return { x, y, to: at(...to) }
}

/** A point `w` off a sketch plane. */
export const lift = (plane: Plane, u: number, v: number, w: number): P3 => (plane === "xy" ? [u, v, w] : plane === "xz" ? [u, w, v] : [w, u, v])

/** Part of a circle, from angle `a` to angle `b` in degrees. */
export function arc(u: number, v: number, r: number, a: number, b: number): Vertex[] {
  const n = Math.max(6, Math.ceil(Math.abs(b - a) / 6))
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = ((a + ((b - a) * i) / n) * Math.PI) / 180
    return [u + r * Math.cos(t), v + r * Math.sin(t), i < n] as const
  })
}

export const circle = (u: number, v: number, r: number): Vertex[] => arc(u, v, r, 0, 360).slice(0, -1)

/** A rectangle between two ranges, its corners rounded by `r`. */
export function rect([u0, u1]: readonly [number, number], [v0, v1]: readonly [number, number], r = 0): Vertex[] {
  if (!r) return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]
  return [...arc(u1 - r, v0 + r, r, -90, 0), ...arc(u1 - r, v1 - r, r, 0, 90), ...arc(u0 + r, v1 - r, r, 90, 180), ...arc(u0 + r, v0 + r, r, 180, 270)]
}

/** The L-shaped block of the space and drawings chapters, seen from the front (X, Z): 60 long, 44 high, 12 thick; it is 40 deep. */
export const L_BLOCK: Vertex[] = [[-30, 0], [30, 0], [30, 12], [-18, 12], [-18, 44], [-30, 44]]

/*
 * Shading. The three faces an isometric block shows take three of the kit's greys (faint, soft and mid); a wall that
 * leans takes its share of each. A round wall has no side of its own, only what it turns to the reader: all of it that
 * isn't top is front.
 */
const GREY = { top: STRENGTH.faint, front: STRENGTH.soft, side: STRENGTH.mid }
export type Facing = keyof typeof GREY

export const shadeOf = (n: P3 | Facing, round = false) => {
  if (typeof n === "string") return GREY[n]
  const [x, y, z] = n.map((c) => c * c)
  return (x * (round ? GREY.front : GREY.side) + y * GREY.front + z * GREY.top) / (x + y + z)
}

const minus = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: P3): P3 => {
  const n = Math.hypot(...a) || 1
  return [a[0] / n, a[1] / n, a[2] / n]
}
const DEG = Math.PI / 180

/** One wall the reader sees: its area, its shade, its sharp edges, and the faint lines where it runs smoothly into the next. */
export type Wall = { area: string; shade: number; edges: string; tangents: string; /** The point of the outline it starts at. */ start: number }

/**
 * The walls between two outlines of the same number of points, `near` being the end the reader sees, those furthest
 * from the reader first. `inward` for the walls of a hole.
 */
export function walls(at: View, plane: Plane, near: Vertex[], wNear: number, far: Vertex[], wFar: number, inward = false): Wall[] {
  const n = near.length
  const next = (i: number) => (i + 1) % n
  const area = near.reduce((sum, [u, v], i) => sum + u * near[next(i)][1] - near[next(i)][0] * v, 0)
  const out = (area > 0 ? 1 : -1) * (inward ? -1 : 1)
  const P = near.map(([u, v]) => lift(plane, u, v, wNear))
  const Q = far.map(([u, v]) => lift(plane, u, v, wFar))

  const faces = near.map(([u, v, curved], i) => {
    const j = next(i)
    const [du, dv] = Math.hypot(near[j][0] - u, near[j][1] - v) > 1e-6 ? [near[j][0] - u, near[j][1] - v] : [far[j][0] - far[i][0], far[j][1] - far[i][1]]
    const outward = lift(plane, dv * out, -du * out, 0)
    const across = unit(cross(minus(Q[j], P[i]), minus(Q[i], P[j])))
    const normal: P3 = dot(across, outward) < 0 ? [-across[0], -across[1], -across[2]] : across
    return { normal, curved: !!(curved || far[i][2]), seen: dot(normal, at.eye) > 1e-6 }
  })
  /** How sharply the walls meet at point i, in degrees. */
  const turn = (i: number) => Math.acos(Math.min(1, dot(faces[(i + n - 1) % n].normal, faces[i].normal))) / DEG
  /** Whether wall i carries on the curve of the wall before it. */
  const joined = (i: number) => {
    const before = faces[(i + n - 1) % n]
    return before.seen && faces[i].seen && before.curved && faces[i].curved && turn(i) < 25
  }

  const runs = faces
    .flatMap((face, start) => {
      if (!face.seen || joined(start)) return []
      const run = [start]
      while (run.length < n && joined(next(run[run.length - 1]))) run.push(next(run[run.length - 1]))
      const points = [...run, next(run[run.length - 1])]
      return [{ run, points, toward: points.reduce((s, i) => s + dot(P[i], at.eye), 0) / points.length }]
    })
    .toSorted((a, b) => a.toward - b.toward)
  // an edge two walls share goes with the one painted last, which would cover half of it
  const last = new Map(runs.flatMap(({ points }, wall) => [points[0], points[points.length - 1]].map((i) => [i, wall] as const)))

  return runs.map(({ run, points }, wall) => {
    const sides = [points[0], points[points.length - 1]].filter((i) => last.get(i) === wall)
    const smooth = (i: number) => faces[(i + n - 1) % n].seen && faces[i].seen && turn(i) < 12
    const side = (i: number) => trace(at, [P[i], Q[i]])
    const mean = [0, 1, 2].map((axis) => Math.sqrt(run.reduce((s, i) => s + faces[i].normal[axis] ** 2, 0)))
    return {
      area: trace(at, [...points.map((i) => P[i]), ...points.map((i) => Q[i]).reverse()], true),
      shade: shadeOf([mean[0], mean[1], mean[2]], faces[run[0]].curved),
      edges: [trace(at, points.map((i) => Q[i])), ...sides.filter((i) => !smooth(i)).map(side)].join(""),
      tangents: sides.filter(smooth).map(side).join(""),
      start: run[0],
    }
  })
}

/** A circle seen from above is an ellipse √1.5 of its size wide and √0.5 high: a point of it, `t` degrees clockwise from the right. */
const WIDE = Math.sqrt(1.5)
const HIGH = Math.sqrt(0.5)
const onRing = ([cx, cy]: readonly [number, number], r: number, t: number): [number, number] => [round(cx + r * WIDE * Math.cos(t * DEG)), round(cy + r * HIGH * Math.sin(t * DEG))]
const ringArc = (c: readonly [number, number], r: number, a: number, b: number) => {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / 5))
  return Array.from({ length: n + 1 }, (_, i) => onRing(c, r, a + ((b - a) * i) / n))
}

export type Lathe = { walls: Wall[]; rim: string; bore?: { wall: string; floor: string; edge: string; shade: number } }

/**
 * A profile turned about a vertical axis through x, y: the walls seen from outside, lowest first (from above, nothing
 * lower can hide what is higher), and the rim on top. `profile` runs up the outside as (distance from the axis, height).
 */
export function lathe(at: View, [x, y]: readonly [number, number], profile: Vertex[], bore?: { r: number; to: number; rTo?: number }): Lathe {
  const center = (z: number) => at(x, y, z)
  const size = (r: number) => r * at.k
  const n = profile.length
  /**
   * Where a wall turns out of sight, as the angle on its ring. The outline of a turned wall is where its normal is
   * square to the line of sight: sin t = (dr/dz) · √0.5. At 90° all of it faces away, at −90° all of it is seen.
   */
  const limit = ([r0, z0]: Vertex, [r1, z1]: Vertex) => {
    const s = z1 === z0 ? Math.sign(r1 - r0) : ((r1 - r0) / (z1 - z0)) * HIGH
    return Math.asin(Math.max(-1, Math.min(1, s))) / DEG
  }
  const segments = profile.slice(0, -1).map((p, i) => {
    const q = profile[i + 1]
    const [dr, dz] = [q[0] - p[0], q[1] - p[1]]
    return { t: limit(p, q), curved: !!p[2], out: dz / (Math.hypot(dr, dz) || 1), lean: Math.atan2(dr, dz) / DEG }
  })
  const joined = (i: number) => i > 0 && segments[i].curved && segments[i - 1].curved && Math.abs(segments[i].lean - segments[i - 1].lean) < 25

  const out: Wall[] = []
  segments.forEach((first, start) => {
    if (joined(start)) return
    let end = start
    while (end + 1 < n - 1 && joined(end + 1)) end++
    const run = segments.slice(start, end + 1)
    const before = segments[start - 1]
    const below = out[out.length - 1]
    /** The ring this wall stands on, as far round as `t` leaves it in sight. */
    const foot = (t: number) => (t < 90 ? poly(ringArc(center(profile[start][1]), size(profile[start][0]), t, 180 - t)) : "")
    // where the wall below shows more of that ring, this one may still bulge out over it
    if (below && before.t < first.t) below.edges += foot(before.t)
    if (run.every((s) => s.t >= 90)) return

    const smooth = !!before && Math.abs(before.lean - first.lean) < 12
    const limits = [first.t, ...run.slice(1).map((s, i) => (s.t + run[i].t) / 2), run[run.length - 1].t]
    // where the wall curls under, or lies back so far that all of it shows, it has no outline
    const from = Math.max(0, limits.findIndex((t) => t < 90) - 1)
    const to = limits.findIndex((t, i) => i > from && t <= -90)
    const stations = limits.slice(from, to < 0 ? undefined : to + 1).map((t, i) => ({ r: profile[start + from + i][0], z: profile[start + from + i][1], t }))
    // the outline swings round fast near those places, so it is followed in quarter steps
    const limb = stations.flatMap((s, i) => {
      const q = stations[i + 1]
      return q ? [0, 0.25, 0.5, 0.75].map((k) => ({ r: s.r + (q.r - s.r) * k, z: s.z + (q.z - s.z) * k, t: s.t + (q.t - s.t) * k })) : [s]
    })
    const right = limb.map(({ r, z, t }) => onRing(center(z), size(r), t))
    const left = limb.map(({ r, z, t }) => onRing(center(z), size(r), 180 - t))
    const [low, high] = [limb[0], limb[limb.length - 1]]
    const [rEnd, zEnd] = profile[end + 1]
    const front = [...ringArc(center(low.z), size(low.r), low.t, 180 - low.t), ...left]
    const upright = run.reduce((s, w) => s + w.out ** 2, 0) / run.length
    out.push({
      // up to the ring on top; where the wall lies back, that ring is a hole in it
      area: to < 0 ? poly([...front, ...ringArc(center(high.z), size(high.r), 180 - high.t, high.t), ...right.toReversed()], true) : poly([...front, ...right.toReversed()], true) + poly(ringArc(center(zEnd), size(rEnd), 0, 360), true),
      shade: shadeOf([0, Math.sqrt(upright), Math.sqrt(1 - upright)]),
      edges: poly(left) + poly(right) + (smooth ? "" : foot(first.t)),
      tangents: smooth ? foot(first.t) : "",
      start,
    })
  })

  const [r, z] = profile[n - 1]
  const ring = (r: number, z: number) => (r > 0 ? poly(ringArc(center(z), size(r), 0, 360), true) : "")
  if (!bore) return { walls: out, rim: ring(r, z) }
  const rTo = bore.rTo ?? bore.r
  const t = limit([rTo, bore.to], [bore.r, z])
  return {
    walls: out,
    rim: ring(r, z) + ring(bore.r, z),
    bore: {
      wall: poly([...ringArc(center(z), size(bore.r), 180 - t, 360 + t), ...ringArc(center(bore.to), size(rTo), 360 + t, 180 - t)], true),
      floor: ring(rTo, bore.to),
      edge: poly(ringArc(center(bore.to), size(rTo), 180 - t, 360 + t)),
      shade: shadeOf("front"),
    },
  }
}

export type Tube = { body: string; edges: string; shade: number; ends: { d: string; seen: boolean; shade: number }[] }

/**
 * A round or oval section carried along a path sketched on a plane, always square to it. `half` is the section's
 * half-size within the path's plane and across it. The outline runs where the surface turns out of sight.
 */
export function tube(at: View, plane: Plane, path: Vertex[], w: number, [a, b]: readonly [number, number]): Tube {
  const across = lift(plane, 0, 0, 1)
  const stations = path.map(([u, v], i) => {
    const [p, q] = [path[Math.max(0, i - 1)], path[Math.min(path.length - 1, i + 1)]]
    const len = Math.hypot(q[0] - p[0], q[1] - p[1])
    const along: Vertex = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]
    return { o: lift(plane, u, v, w), along: lift(plane, along[0], along[1], 0), in: lift(plane, -along[1], along[0], 0) }
  })
  type Station = (typeof stations)[number]
  const point = (s: Station, c: number, d: number): P3 => [s.o[0] + a * c * s.in[0] + b * d * across[0], s.o[1] + a * c * s.in[1] + b * d * across[1], s.o[2] + a * c * s.in[2] + b * d * across[2]]
  const limb = (s: Station, side: number) => {
    const [c, d] = [dot(at.eye, across) / b, -dot(at.eye, s.in) / a]
    const len = Math.hypot(c, d) * side
    return at(...point(s, c / len, d / len))
  }
  /** On the inside of a tight bend the outline would run back on itself for a moment: those points are left out. */
  const [left, right] = [1, -1].map((side) =>
    stations.reduce<[number, number][]>((kept, s, i) => {
      const [p, q] = [limb(s, side), kept[kept.length - 1]]
      const [a, b] = [stations[Math.max(0, i - 1)], s].map((t) => at(...t.o))
      if (!q || (p[0] - q[0]) * (b[0] - a[0]) + (p[1] - q[1]) * (b[1] - a[1]) > 0) kept.push(p)
      return kept
    }, []),
  )
  const ends = [stations[0], stations[stations.length - 1]].map((s, i) => ({
    d: poly(Array.from({ length: 48 }, (_, j) => at(...point(s, Math.cos((j * Math.PI) / 24), Math.sin((j * Math.PI) / 24)))), true),
    seen: dot(s.along, at.eye) * (i ? 1 : -1) > 0,
    shade: shadeOf(s.along),
  }))
  const sum = stations.reduce<P3>((t, s) => [t[0] + s.in[0] ** 2 + across[0] ** 2, t[1] + s.in[1] ** 2 + across[1] ** 2, t[2] + s.in[2] ** 2 + across[2] ** 2], [0, 0, 0])
  return {
    body: poly([...left, ...right.toReversed()], true),
    edges: poly(left) + poly(right),
    shade: shadeOf([Math.sqrt(sum[0]), Math.sqrt(sum[1]), Math.sqrt(sum[2])], true),
    ends,
  }
}
