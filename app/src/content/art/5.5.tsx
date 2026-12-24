import { Arrow, Line, STROKE, type ChapterArt } from "jim-learn/kit/art"
import { ACCENT } from "./parts"
import { dot, iso, shadeOf, trace, type P3, type View } from "./parts/iso"

/** A mesh of quads: where its points are, and each quad's four, counterclockwise from outside. */
type Mesh = { points: P3[]; quads: number[][] }

const mean = (points: P3[]): P3 => [0, 1, 2].map((i) => points.reduce((s, p) => s + p[i], 0) / points.length) as unknown as P3
const normal = ([a, b, c, d]: P3[]): P3 => {
  const [p, q] = [
    [c[0] - a[0], c[1] - a[1], c[2] - a[2]],
    [d[0] - b[0], d[1] - b[1], d[2] - b[2]],
  ]
  return [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
}

/** The control cage of a handle: blocks 19 × 19 × 15 pushed out of one another, only their outside kept. */
const BLOCKS = [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2], [3, 2], [4, 2], [4, 1], [4, 0]]
const SIDES = [
  { to: [1, 0, 0], ring: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { to: [-1, 0, 0], ring: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { to: [0, 0, 1], ring: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { to: [0, 0, -1], ring: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
  { to: [0, -1, 0], ring: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { to: [0, 1, 0], ring: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
]
const CAGE: Mesh = (() => {
  const points: P3[] = []
  const at = new Map<string, number>()
  const point = (x: number, y: number, z: number) => {
    const key = `${x},${y},${z}`
    if (!at.has(key)) at.set(key, points.push([(x - 2.5) * 19, (y - 0.5) * 19, z * 15]) - 1)
    return at.get(key)!
  }
  const quads = BLOCKS.flatMap(([x, z]) =>
    SIDES.filter(({ to }) => to[1] || !BLOCKS.some(([a, b]) => a === x + to[0] && b === z + to[2])).map(({ ring }) => ring.map(([a, b, c]) => point(x + a, b, z + c))),
  )
  return { points, quads }
})()

/** One round of Catmull–Clark: every quad becomes four, and every point moves to a fixed average of its neighbors. */
function subdivide({ points, quads }: Mesh): Mesh {
  const out: P3[] = []
  const faces = quads.map((q) => mean(q.map((i) => points[i])))
  const edges = new Map<string, { ends: [number, number]; faces: number[]; id: number }>()
  const key = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)
  quads.forEach((q, f) => q.forEach((a, i) => {
    const b = q[(i + 1) % 4]
    const edge = edges.get(key(a, b)) ?? { ends: [a, b], faces: [], id: 0 }
    edge.faces.push(f)
    edges.set(key(a, b), edge)
  }))
  points.forEach((p, i) => {
    const around = quads.flatMap((q, f) => (q.includes(i) ? [faces[f]] : []))
    const mids = [...edges.values()].filter((e) => e.ends.includes(i)).map((e) => mean(e.ends.map((j) => points[j])))
    const n = around.length
    const [f, r] = [mean(around), mean(mids)]
    out.push([0, 1, 2].map((k) => (f[k] + 2 * r[k] + (n - 3) * p[k]) / n) as unknown as P3)
  })
  const faceAt = faces.map((f) => out.push(f) - 1)
  for (const e of edges.values()) e.id = out.push(mean([...e.ends.map((j) => points[j]), ...e.faces.map((f) => faces[f])])) - 1
  return { points: out, quads: quads.flatMap((q, f) => q.map((a, i) => [a, edges.get(key(a, q[(i + 1) % 4]))!.id, faceAt[f], edges.get(key(q[(i + 3) % 4], a))!.id])) }
}

/** A closed mesh: the quads that face the reader, the furthest first, and the outline where it turns away. */
function Solid({ at, mesh: { points, quads }, edges = "soft" }: { at: View; mesh: Mesh; edges?: "soft" | "ink" }) {
  const drawn = quads
    .map((q) => ({ q, corners: q.map((i) => points[i]) }))
    .map(({ q, corners }) => ({ q, corners, n: normal(corners), toward: dot(mean(corners), at.eye) }))
    .toSorted((a, b) => a.toward - b.toward)
  const facing = new Set(drawn.filter(({ n }) => dot(n, at.eye) > 0).flatMap(({ q }) => q.map((a, i) => `${a}-${q[(i + 1) % 4]}`)))
  return drawn
    .filter(({ n }) => dot(n, at.eye) > 0)
    .map(({ q, corners, n }) => (
      <g key={q.join()}>
        <path d={trace(at, corners, true)} fill={`color-mix(in srgb, var(--foreground) ${Math.round(shadeOf(n) * 100)}%, var(--popover))`} className="stroke-foreground" strokeOpacity={edges === "ink" ? 0.88 : 0.2} strokeWidth={STROKE.thin} strokeLinejoin="round" />
        <Line d={q.map((a, i) => (facing.has(`${q[(i + 1) % 4]}-${a}`) ? "" : trace(at, [corners[i], corners[(i + 1) % 4]]))).join("")} tone="ink" />
      </g>
    ))
}

const [caged, smooth] = [iso(80, 116, 1.12), iso(238, 116, 1.12)]
const FINE = subdivide(subdivide(CAGE))

export default {
  // push and pull a coarse cage; split again and again it closes in on a smooth form that always stays inside it
  "subd-modeling": (
    <>
      <Solid at={caged} mesh={CAGE} edges="ink" />
      <Arrow x={150} y={146} w={22} />
      <Solid at={smooth} mesh={FINE} />
      <Line d={CAGE.quads.filter((q) => dot(normal(q.map((i) => CAGE.points[i])), smooth.eye) > 0).map((q) => trace(smooth, q.map((i) => CAGE.points[i]), true)).join("")} color={ACCENT} />
    </>
  ),
} satisfies ChapterArt
