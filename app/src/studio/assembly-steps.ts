// The steps of an assembly's timeline (ui/assembly-timeline.tsx): the assembly put together one step at
// a time, from its main body (the file's first part) on, in the file's order, the way it can go together.
//
// - Parts made from one file (or standard parts of one size) go in together: the later ones join the
//   first, unless going in that early gets in the way of a part between them (a cup in each layer of a
//   stack goes in layer by layer).
// - Each part flies in along a straight line that passes through nothing already in place: the way its
//   mates (or a written `explode`) say it comes out, else out of the side of what is there that it is
//   nearest, else from above, else from any other side. The test runs on the meshes on screen (rays
//   from the corners and the middles of one, along the way, into the other), not on boxes, so a part
//   goes into an open box through the opening and never through a wall.
// - A part that can't get in at all (a pump placed after the lid over it) goes in ahead of what is in
//   its way, never ahead of a part it is mated to. That changes the timeline only, until the order is
//   written back to the file.
// - A part already overlapping another where it sits (a screw biting into its hole, a press fit) is
//   not stopped by that one: it couldn't come out of it either way.
//
// Plain math on the display's meshes, so it runs without the kernel, and in tests.

import { componentName, type Feature } from "./dsl"
import type { DisplayData } from "./kernel/build"

export type V3 = [number, number, number]
type Box = [V3, V3]
type Component = Extract<Feature, { op: "component" }>

/**
 * One copy going in: its parts, the way it comes from (it starts `distance` that way), whether that way
 * is clear, and `snap` when only a little of it runs into something on the way (a hook past a lip).
 */
export type Flight = { parts: number[]; dir: V3; distance: number; clear: boolean; snap?: boolean }

export type AssemblyStep = {
  /** The components put in at this step, in file order once written back. */
  ids: string[]
  /** The names of its components (the timeline calls the step by what they share: `sharedName`). */
  names: string[]
  /** How many go in (copies of every component of the step). */
  count: number
  kind: "part" | "assembly" | "step" | "standard"
  /** The display parts going in at this step. */
  parts: number[]
  /** One per copy; none for the first step (it is just there). */
  flights: Flight[]
  /** The part it goes onto (or into: `inside`). */
  onto: { name: string; inside: boolean } | null
  /** The first component's design intent: what the part is. */
  intent?: string
  /** Put in ahead of where the file has it, in front of this part (it couldn't get past it). */
  ahead?: string
  /** No way in passes clear of what is already there: it flies in its first way all the same. */
  stuck?: boolean
}

export type AssemblyPlan = {
  steps: AssemblyStep[]
  /** The components in the order they go in: the file's order when nothing moved. */
  order: string[]
  /** The order differs from the file's (a part put in ahead, or one joining an earlier one of its kind). */
  reordered: boolean
  /** What each component has to come after: what it is mated to and what it rests on (ids). */
  needs: Record<string, string[]>
}

/** Every part goes this far clear of what is there before it flies in: a share of the whole along the way… */
const GAP = 0.25
/** …and at least this (mm). */
const MIN_GAP = 12
/** Ways tried after the mates' and the nearest side: from above first (a person putting it together on a table). */
const AXES: V3[] = [
  [0, 0, 1],
  [0, -1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, 0, -1],
]
/**
 * How far rays start inside their part (mm): more than two meshes of one round surface can differ by (the
 * kernel meshes to 0.05 mm), so a pin in its hole, both round, is clear of the hole's facets.
 */
const INWARD = 0.12
/**
 * A way counts as clipping in when no more than this share of the rays run into anything: a hook past a
 * lip, a part pressed into a pocket. A lid over the part stops nearly all of them.
 */
const SNAP_SHARE = 0.04
/** A part this close above another (mm) rests on it. */
const REST = 0.6
/** Most moves the planner makes before it stops reordering (a pair that can't go in either way round). */
const MOVES_PER_UNIT = 3

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1))
const centre = (b: Box): V3 => mul(add(b[0], b[1]), 0.5)
const union = (boxes: Box[]): Box => [
  [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b[0][k]))) as V3,
  [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b[1][k]))) as V3,
]
const meets = (a: Box, b: Box, pad = 0) => [0, 1, 2].every((k) => a[0][k] <= b[1][k] + pad && b[0][k] <= a[1][k] + pad)

/** How far a box reaches along `d` (each end): its corners projected. */
function reach(b: Box, d: V3): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < 8; i++) {
    const s = d[0] * b[i & 1][0] + d[1] * b[(i >> 1) & 1][1] + d[2] * b[(i >> 2) & 1][2]
    lo = Math.min(lo, s)
    hi = Math.max(hi, s)
  }
  return [lo, hi]
}

/** Out through the side of `of` that the middle of `part` is nearest to (or furthest beyond): +Z first on a tie. */
function nearestSide(part: Box, of: Box): V3 {
  const c = centre(part)
  let best: V3 = [0, 0, 1]
  let near = Infinity
  for (const k of [2, 1, 0]) {
    for (const s of [1, -1]) {
      const left = s > 0 ? of[1][k] - c[k] : c[k] - of[0][k]
      if (left < near - 1e-6) {
        near = left
        best = [0, 0, 0]
        best[k] = s
      }
    }
  }
  return best
}

/** A cell grid over a part's triangles seen along a direction: which triangles a ray along it can meet. */
type Grid = {
  u: V3
  v: V3
  e: V3
  u0: number
  v0: number
  cell: number
  nu: number
  nv: number
  /** Triangles per cell: `items[start[c] … start[c + 1]]`. */
  start: Uint32Array
  items: Uint32Array
  /** Per triangle: its corners across the view (u, v), their depths along `e`, and its normal along `e`. */
  across: Float32Array
  depth: Float32Array
  facing: Float32Array
}

/** The display's meshes per part, with what the tests need of them, made once per display. */
class Shapes {
  readonly v: Float32Array
  private readonly n: Float32Array
  /** Per part: its triangles (vertex indices, three each). */
  private readonly tris: Uint32Array[]
  readonly boxes: (Box | null)[]
  private readonly points = new Map<number, Float32Array>()
  private readonly grids = new Map<string, Grid | null>()

  /** Rounding (mm): a little more for a bigger model. */
  readonly tol: number

  constructor(d: DisplayData) {
    const m = d.mesh!
    this.v = m.vertices
    this.n = m.normals
    const bb = d.bbox
    this.tol = 0.01 + (bb ? Math.hypot(bb[1][0] - bb[0][0], bb[1][1] - bb[0][1], bb[1][2] - bb[0][2]) : 0) * 1e-5
    const n = d.parts?.length ?? 0
    const sizes = new Array<number>(n).fill(0)
    for (const g of d.groups) if (g.part !== undefined && g.part < n) sizes[g.part] += g.count
    this.tris = sizes.map((s) => new Uint32Array(s))
    const filled = new Array<number>(n).fill(0)
    for (const g of d.groups) {
      if (g.part === undefined || g.part >= n) continue
      this.tris[g.part].set(m.triangles.subarray(g.start, g.start + g.count), filled[g.part])
      filled[g.part] += g.count
    }
    this.boxes = this.tris.map((t) => {
      if (!t.length) return null
      const lo: V3 = [Infinity, Infinity, Infinity]
      const hi: V3 = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < t.length; i++) {
        const o = t[i] * 3
        for (let k = 0; k < 3; k++) {
          const x = this.v[o + k]
          if (x < lo[k]) lo[k] = x
          if (x > hi[k]) hi[k] = x
        }
      }
      return [lo, hi] as Box
    })
  }

  /**
   * Where rays start from on a part: its corners (once per face) and the middle of each triangle, each
   * `INWARD` inside the part (against its face's normal). A point on a face that lines up with an edge of
   * another part (a box on a floor, level with the bottom of the walls) no longer sits on that edge; one
   * touching another part is just clear of it; and a round pin in a round hole, each meshed its own way,
   * is inside the hole's facets.
   */
  samples(part: number): Float32Array {
    const known = this.points.get(part)
    if (known) return known
    const t = this.tris[part]
    const seen = new Set<number>()
    const out: number[] = []
    const inward = INWARD
    const push = (x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
      const l = Math.hypot(nx, ny, nz) || 1
      out.push(x - (nx / l) * inward, y - (ny / l) * inward, z - (nz / l) * inward)
    }
    for (let i = 0; i < t.length; i++) {
      if (seen.has(t[i])) continue
      seen.add(t[i])
      const o = t[i] * 3
      push(this.v[o], this.v[o + 1], this.v[o + 2], this.n[o], this.n[o + 1], this.n[o + 2])
    }
    for (let i = 0; i < t.length; i += 3) {
      const a = t[i] * 3
      const b = t[i + 1] * 3
      const c = t[i + 2] * 3
      const mid = (k: number) => (this.v[a + k] + this.v[b + k] + this.v[c + k]) / 3
      const nor = (k: number) => this.n[a + k] + this.n[b + k] + this.n[c + k]
      push(mid(0), mid(1), mid(2), nor(0), nor(1), nor(2))
    }
    const pts = new Float32Array(out)
    this.points.set(part, pts)
    return pts
  }

  /** The grid of a part's triangles seen along `d` (the same for `-d`). */
  grid(part: number, d: V3): { grid: Grid; sign: 1 | -1 } | null {
    // One grid for a direction and its reverse: the first component that isn't zero made positive.
    const k = Math.abs(d[0]) > 1e-9 ? 0 : Math.abs(d[1]) > 1e-9 ? 1 : 2
    const sign = d[k] < 0 ? -1 : 1
    const e = mul(d, sign)
    const key = `${part}:${e.map((x) => x.toFixed(6)).join(",")}`
    if (!this.grids.has(key)) this.grids.set(key, this.makeGrid(part, e))
    const grid = this.grids.get(key)
    return grid ? { grid, sign } : null
  }

  private makeGrid(part: number, e: V3): Grid | null {
    const t = this.tris[part]
    const count = t.length / 3
    if (!count) return null
    const u = unit(cross(Math.abs(e[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e))
    const v = cross(e, u)
    const across = new Float32Array(count * 6)
    const depth = new Float32Array(count * 3)
    const facing = new Float32Array(count)
    const keep = new Uint8Array(count)
    let u0 = Infinity
    let v0 = Infinity
    let u1 = -Infinity
    let v1 = -Infinity
    for (let i = 0; i < count; i++) {
      let nx = 0
      for (let c = 0; c < 3; c++) {
        const o = t[i * 3 + c] * 3
        const x = this.v[o]
        const y = this.v[o + 1]
        const z = this.v[o + 2]
        across[i * 6 + c * 2] = x * u[0] + y * u[1] + z * u[2]
        across[i * 6 + c * 2 + 1] = x * v[0] + y * v[1] + z * v[2]
        depth[i * 3 + c] = x * e[0] + y * e[1] + z * e[2]
        nx += this.n[o] * e[0] + this.n[o + 1] * e[1] + this.n[o + 2] * e[2]
      }
      facing[i] = nx
      const [ax, ay, bx, by, cx, cy] = across.subarray(i * 6, i * 6 + 6)
      // Seen edge on (a wall along the way): no ray along the way goes into it.
      if (Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) < 1e-6) continue
      keep[i] = 1
      u0 = Math.min(u0, ax, bx, cx)
      u1 = Math.max(u1, ax, bx, cx)
      v0 = Math.min(v0, ay, by, cy)
      v1 = Math.max(v1, ay, by, cy)
    }
    if (!(u1 >= u0)) return null
    const kept = keep.reduce((a, b) => a + b, 0)
    // About two triangles to a cell, at most 1024 cells a side.
    const cell = Math.max(Math.sqrt(Math.max((u1 - u0) * (v1 - v0), 1e-6) / Math.max(kept / 2, 1)), (Math.max(u1 - u0, v1 - v0) || 1) / 1024, 1e-3)
    const nu = Math.max(1, Math.ceil((u1 - u0) / cell) + 1)
    const nv = Math.max(1, Math.ceil((v1 - v0) / cell) + 1)
    const cells = (i: number, f: (c: number) => void) => {
      const o = i * 6
      const iu0 = Math.floor((Math.min(across[o], across[o + 2], across[o + 4]) - u0) / cell)
      const iu1 = Math.floor((Math.max(across[o], across[o + 2], across[o + 4]) - u0) / cell)
      const iv0 = Math.floor((Math.min(across[o + 1], across[o + 3], across[o + 5]) - v0) / cell)
      const iv1 = Math.floor((Math.max(across[o + 1], across[o + 3], across[o + 5]) - v0) / cell)
      for (let a = iu0; a <= iu1; a++) for (let b = iv0; b <= iv1; b++) f(a * nv + b)
    }
    const start = new Uint32Array(nu * nv + 1)
    for (let i = 0; i < count; i++) if (keep[i]) cells(i, (c) => start[c + 1]++)
    for (let c = 0; c < nu * nv; c++) start[c + 1] += start[c]
    const items = new Uint32Array(start[nu * nv])
    const at = start.slice(0, nu * nv)
    for (let i = 0; i < count; i++) if (keep[i]) cells(i, (c) => (items[at[c]++] = i))
    return { u, v, e, u0, v0, cell, nu, nv, start, items, across, depth, facing }
  }
}

/**
 * What rays from `pts` along `sign · e` (as far as `far`) find in a grid's part: `overlap` when some
 * start inside it (the two overlap where they sit); else how many of the `rays` cast go into it.
 */
type Cast = { overlap: boolean; hits: number; rays: number }

function cast(g: Grid, sign: 1 | -1, pts: Float32Array, far: number, tol: number, within?: Box): Cast {
  // A face this close ahead is one it rests on (its points start `INWARD` inside it).
  const touch = INWARD + tol
  const { u, v, e, u0, v0, cell, nu, nv, start, items, across, depth, facing } = g
  let hits = 0
  let rays = 0
  let inside = 0
  for (let p = 0; p < pts.length; p += 3) {
    const x = pts[p]
    const y = pts[p + 1]
    const z = pts[p + 2]
    if (within && (x < within[0][0] || y < within[0][1] || z < within[0][2] || x > within[1][0] || y > within[1][1] || z > within[1][2])) continue
    rays++
    const pu = x * u[0] + y * u[1] + z * u[2]
    const pv = x * v[0] + y * v[1] + z * v[2]
    const a = Math.floor((pu - u0) / cell)
    const b = Math.floor((pv - v0) / cell)
    if (a < 0 || b < 0 || a >= nu || b >= nv) continue
    const pw = x * e[0] + y * e[1] + z * e[2]
    let first = Infinity
    let firstIn = false
    let hit = false
    /** On a face of theirs, moving into it (a part on a floor going down): touching, not inside. */
    let touching = false
    const c = a * nv + b
    for (let s = start[c]; s < start[c + 1]; s++) {
      const i = items[s]
      const o = i * 6
      const ax = across[o]
      const ay = across[o + 1]
      const bx = across[o + 2]
      const by = across[o + 3]
      const cx = across[o + 4]
      const cy = across[o + 5]
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
      const l1 = ((by - cy) * (pu - cx) + (cx - bx) * (pv - cy)) / den
      const l2 = ((cy - ay) * (pu - cx) + (ax - cx) * (pv - cy)) / den
      const l3 = 1 - l1 - l2
      // On an edge counts: a ray along the seam of two faces meets one of them.
      if (l1 < -1e-7 || l2 < -1e-7 || l3 < -1e-7) continue
      const t = sign * (l1 * depth[i * 3] + l2 * depth[i * 3 + 1] + l3 * depth[i * 3 + 2] - pw)
      const entering = sign * facing[i] < 0
      if (entering && t >= -tol && t <= far) hit = true
      if (entering && Math.abs(t) <= touch) touching = true
      if (t > touch && t < first) {
        first = t
        firstIn = entering
      }
    }
    // The first face ahead is one it leaves through: it starts inside. A few such points make an
    // overlap (one could be a ray slipping through a seam of the mesh).
    if (!touching && first < Infinity && !firstIn && ++inside >= 3) return { overlap: true, hits, rays }
    if (hit) hits++
  }
  return { overlap: false, hits, rays }
}

/** `turned`: its own axes in the assembly, when its component is turned (a basket tilted into its pocket). */
type Copy = { parts: number[]; box: Box; exit?: V3; axis?: V3; turned?: V3[] }
type Unit = { id: string; feature: Component; name: string; kind: string; copies: Copy[]; box: Box; parents: string[] }

/** The components of an assembly as the planner sees them: each with its copies on screen. */
function unitsOf(features: readonly Feature[], d: DisplayData, shapes: Shapes): Unit[] {
  const parts = d.parts ?? []
  const byComponent = new Map<string, Map<number, number[]>>()
  parts.forEach((p, k) => {
    if (!p.component || p.hidden || !shapes.boxes[k]) return
    const copies = byComponent.get(p.component) ?? new Map<number, number[]>()
    const c = p.copy ?? 0
    copies.set(c, [...(copies.get(c) ?? []), k])
    byComponent.set(p.component, copies)
  })
  // A mate names a part as placed: 「底壳」, 「螺钉#2」, 「外壳/上盖」.
  const ownerOf = (name: string) => parts.find((p) => p.name === name || p.name.startsWith(`${name}#`) || p.name.startsWith(`${name}/`))?.component
  return features.flatMap((f) => {
    if (f.op !== "component") return []
    const copies = byComponent.get(f.id)
    if (!copies) return []
    const turned = turnedAxes(f)
    const list: Copy[] = [...copies.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, ks]) => {
        const lead = parts[ks[0]]
        return { parts: ks, box: union(ks.map((k) => shapes.boxes[k]!)), ...(lead.exit ? { exit: lead.exit } : {}), ...(lead.axis ? { axis: lead.axis } : {}), ...(turned ? { turned } : {}) }
      })
    const parents = [...new Set((f.mates ?? []).flatMap((m) => ownerOf(m.to.part) ?? []))].filter((id) => id !== f.id)
    return [{ id: f.id, feature: f, name: componentName(f), kind: kindKey(f), copies: list, box: union(list.map((c) => c.box)), parents }]
  })
}

/**
 * A component's own Z, Y and X in the assembly when its `rotate` turns it (only numbers: a parameter
 * would need the table); none when it isn't turned (they are the assembly's own).
 */
function turnedAxes(f: Component): V3[] | undefined {
  const turns = (f.rotate ?? []).filter((r) => typeof r.angle === "number" && r.angle % 90 !== 0)
  if (!turns.length) return undefined
  const turn = (v: V3): V3 => {
    let out = v
    for (const r of f.rotate ?? []) {
      const a = ((typeof r.angle === "number" ? r.angle : 0) * Math.PI) / 180
      const c = Math.cos(a)
      const s = Math.sin(a)
      const [x, y, z] = out
      out = r.axis === "X" ? [x, c * y - s * z, s * y + c * z] : r.axis === "Y" ? [c * x + s * z, y, -s * x + c * z] : [c * x - s * y, s * x + c * y, z]
    }
    return out
  }
  return [turn([0, 0, 1]), turn([0, 1, 0]), turn([1, 0, 0])]
}

/** What counts as the same part: the same file, or a standard part of the same size. */
function kindKey(f: Component) {
  if (f.standard) return `standard:${f.standard.type}:${f.standard.size}:${f.standard.head ?? ""}:${f.standard.length ?? ""}`
  return `file:${(f.file ?? "").replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase()}`
}

function kindOf(f: Component): AssemblyStep["kind"] {
  if (f.standard) return "standard"
  if (/-asm\.json$/i.test(f.file ?? "")) return "assembly"
  if (/\.(step|stp)$/i.test(f.file ?? "")) return "step"
  return "part"
}

/**
 * The ways a copy may come from, best first, each once: its mates' (or written) way, then out of the
 * side of the whole assembly it is nearest, then from above and round. They don't depend on what is in
 * place yet, so a way that was clear stays the first clear one unless what comes in later is in it.
 */
function waysOf(c: Copy, whole: Box): V3[] {
  const out: V3[] = []
  if (c.exit) out.push(unit(c.exit))
  if (c.axis) {
    const a = unit(c.axis)
    // Out of the end on its own side of the whole first (a screw out of the top of a lid on a box).
    const s = dot(sub(centre(c.box), centre(whole)), a) < 0 ? -1 : 1
    out.push(mul(a, s), mul(a, -s))
  }
  // Turned: along its own axes first, out of its own side of the whole.
  for (const a of c.turned ?? []) {
    const s = dot(sub(centre(c.box), centre(whole)), a) < 0 ? -1 : 1
    out.push(mul(a, s), mul(a, -s))
  }
  out.push(nearestSide(c.box, whole))
  out.push(...AXES)
  return out.filter((d, i) => out.findIndex((x) => dot(x, d) > 1 - 1e-6) === i)
}

/** Plans an assembly: see the top of this file. Null when there is nothing on screen to put together. */
export function planAssembly(features: readonly Feature[], d: DisplayData | null): AssemblyPlan | null {
  if (!d?.mesh || !d.parts?.length) return null
  const shapes = shapesOf(d)
  const units = unitsOf(features, d, shapes)
  if (!units.length) return null
  const whole = union(units.map((u) => u.box))
  const tol = shapes.tol
  const fileIndex = new Map(units.map((u, i) => [u.id, i]))

  /** How far a copy starts along `d`: clear of what is there, plus a gap. */
  const distance = (c: Copy, there: Box, d: V3) => {
    const [lo, hi] = reach(whole, d)
    return Math.max(0, reach(there, d)[1] - reach(c.box, d)[0]) + Math.max(MIN_GAP, GAP * (hi - lo))
  }

  /** Where rays start from on a copy: the samples of all its parts together. */
  const copyPoints = new Map<Copy, Float32Array>()
  const pointsOf = (c: Copy) => {
    let pts = copyPoints.get(c)
    if (!pts) {
      const all = c.parts.map((g) => shapes.samples(g))
      pts = new Float32Array(all.reduce((a, x) => a + x.length, 0))
      let at = 0
      for (const x of all) {
        pts.set(x, at)
        at += x.length
      }
      copyPoints.set(c, pts)
    }
    return pts
  }

  /**
   * The parts in place that a copy flying in along `d` from `far` away goes into, each with the share of
   * the rays (its own along the way, theirs that it sweeps over) that do.
   */
  const blockers = (c: Copy, d: V3, far: number, placed: number[]): { part: number; share: number }[] => {
    const swept: Box = union([c.box, [add(c.box[0], mul(d, far)), add(c.box[1], mul(d, far))]])
    const padded: Box = [sub(swept[0], [tol, tol, tol]), add(swept[1], [tol, tol, tol])]
    const mine = c.parts.map((g) => shapes.grid(g, d))
    const pts = pointsOf(c)
    const out: { part: number; share: number }[] = []
    for (const p of placed) {
      if (!meets(shapes.boxes[p]!, swept, tol)) continue
      // Its points along the way into theirs; then theirs that it sweeps over, into it coming the other way.
      const theirs = shapes.grid(p, d)
      const ahead = theirs ? cast(theirs.grid, theirs.sign, pts, far, tol) : null
      if (ahead?.overlap) continue
      let share = ahead && ahead.rays ? ahead.hits / ahead.rays : 0
      let overlap = false
      const ps = shapes.samples(p)
      for (const m of mine) {
        if (!m) continue
        const back = cast(m.grid, m.sign === 1 ? -1 : 1, ps, far, tol, padded)
        if (back.overlap) {
          overlap = true
          break
        }
        if (back.rays) share = Math.max(share, back.hits / back.rays)
      }
      if (!overlap && (share > 0 || (ahead?.hits ?? 0) > 0)) out.push({ part: p, share })
    }
    return out
  }

  /** The way in for each copy of a unit, with what is in the way of each way that isn't clear. */
  type Route = { flight: Flight; tried: { dir: V3; by: number[] }[] }
  const ways = new Map<Copy, V3[]>()
  const waysFor = (c: Copy) => {
    let w = ways.get(c)
    if (!w) ways.set(c, (w = waysOf(c, whole)))
    return w
  }
  const fullRoute = (c: Copy, placed: number[], there: Box): Route => {
    const tried: Route["tried"] = []
    // A way it only clips in by, if no way is clear; else the one that runs into the least.
    let snap: Flight | null = null
    let least: { dir: V3; share: number } | null = null
    for (const dir of waysFor(c)) {
      const far = distance(c, there, dir)
      const by = blockers(c, dir, far, placed)
      if (!by.length) return { flight: { parts: c.parts, dir, distance: far, clear: true }, tried }
      const share = Math.max(...by.map((b) => b.share))
      if (!snap && share <= SNAP_SHARE) snap = { parts: c.parts, dir, distance: far, clear: true, snap: true }
      if (!least || share < least.share - 1e-9) least = { dir, share }
      tried.push({ dir, by: by.map((b) => b.part) })
    }
    if (snap) return { flight: snap, tried }
    // No way in: the one that runs into the least.
    const dir = least?.dir ?? waysFor(c)[0]
    return { flight: { parts: c.parts, dir, distance: distance(c, there, dir), clear: false }, tried }
  }
  /** Per unit: the routes worked out so far, with the units in place each was for (order doesn't matter). */
  const known = new Map<string, { set: Set<string>; routes: Route[] }[]>()
  const route = (u: Unit, placedUnits: Unit[]): Route[] => {
    const ids = new Set(placedUnits.map((x) => x.id))
    const mine = known.get(u.id) ?? []
    known.set(u.id, mine)
    const within = (set: Set<string>) => set.size <= ids.size && [...set].every((id) => ids.has(id))
    const same = mine.find((k) => k.set.size === ids.size && within(k.set))
    if (same) return same.routes
    if (!placedUnits.length) {
      const routes = u.copies.map((c): Route => ({ flight: { parts: c.parts, dir: waysFor(c)[0], distance: 0, clear: true }, tried: [] }))
      mine.push({ set: ids, routes })
      return routes
    }
    const placed = placedUnits.flatMap((x) => x.copies.flatMap((c) => c.parts))
    const there = union(placedUnits.map((x) => x.box))
    // Clear with fewer in place: the same ways still are, unless one of the newcomers is in them.
    const base = mine.filter((k) => within(k.set) && k.routes.every((r) => r.flight.clear)).sort((a, b) => b.set.size - a.set.size)[0]
    const extra = base ? placedUnits.filter((x) => !base.set.has(x.id)).flatMap((x) => x.copies.flatMap((c) => c.parts)) : []
    const routes = u.copies.map((c, i): Route => {
      const prev = base?.routes[i]
      if (prev) {
        const far = distance(c, there, prev.flight.dir)
        if (!blockers(c, prev.flight.dir, far, extra).length) return { flight: { ...prev.flight, distance: far }, tried: prev.tried }
      }
      return fullRoute(c, placed, there)
    })
    mine.push({ set: ids, routes })
    return routes
  }
  const clear = (u: Unit, placed: Unit[]) => route(u, placed).every((r) => r.flight.clear)

  /**
   * What a unit rests on: the units right under it (its rays straight down meet them within `REST`). It
   * never goes in ahead of them, as it never goes ahead of what it is mated to.
   */
  const rests = new Map<string, Set<string>>()
  const restsOn = (u: Unit): Set<string> => {
    let out = rests.get(u.id)
    if (out) return out
    out = new Set<string>()
    const down: V3 = [0, 0, -1]
    const below: Box = [sub(u.box[0], [0, 0, REST]), [u.box[1][0], u.box[1][1], u.box[0][2] + (u.box[1][2] - u.box[0][2]) / 2]]
    for (const w of units) {
      if (w === u || !meets(w.box, below, tol)) continue
      const hit = w.copies.some((c) =>
        c.parts.some((p) => {
          const g = shapes.grid(p, down)
          if (!g || !meets(shapes.boxes[p]!, below, tol)) return false
          return u.copies.some((mine) => {
            const r = cast(g.grid, g.sign, pointsOf(mine), REST, tol)
            return !r.overlap && r.hits > 0
          })
        }),
      )
      if (hit) out.add(w.id)
    }
    rests.set(u.id, out)
    return out
  }
  /** What has to be in place before a unit: what it is mated to and what it rests on. */
  const needs = (u: Unit) => [...u.parents, ...restsOn(u)]

  // Which unit a display part belongs to.
  const unitOfPart = new Map<number, Unit>()
  for (const u of units) for (const c of u.copies) for (const p of c.parts) unitOfPart.set(p, u)

  // 1. In the file's order, each unit that can't get in goes ahead of what is in its way.
  const order = units.slice()
  const ahead = new Map<string, string>()
  const stuck = new Set<string>()
  /** Who went ahead of whom: one never goes back ahead of a unit that went ahead of it. */
  const passed = new Set<string>()
  let moves = 0
  for (let i = 1; i < order.length; i++) {
    const u = order[i]
    const now = route(u, order.slice(0, i))
    if (now.every((r) => r.flight.clear)) continue
    // Each copy that can't get in: the latest place ahead of everything in one of its ways (the earliest
    // unit in the way of the way that asks the least). Never ahead of what it is mated to.
    const floor = Math.max(1, ...needs(u).map((id) => order.findIndex((x) => x.id === id) + 1))
    let to = i
    for (const r of now) {
      if (r.flight.clear) continue
      let best = -1
      for (const { by } of r.tried) {
        const at = Math.min(...by.map((p) => order.indexOf(unitOfPart.get(p)!)))
        const ok = at >= floor && !by.some((p) => passed.has(`${unitOfPart.get(p)!.id}>${u.id}`))
        if (ok && at > best) best = at
      }
      to = best < 0 ? -1 : Math.min(to, best)
      if (to < 0) break
    }
    // There, or further ahead if something before that is in its way as well.
    while (to >= floor && to < i && !clear(u, order.slice(0, to))) to--
    if (to >= floor && to < i && moves < MOVES_PER_UNIT * units.length) {
      const before = order[to]
      order.splice(i, 1)
      order.splice(to, 0, u)
      ahead.set(u.id, before.name)
      passed.add(`${u.id}>${before.id}`)
      moves++
      // Everything from its new place on is looked at again.
      i = to
      continue
    }
    stuck.add(u.id)
  }

  // 2. Parts of one kind go in together: a later one joins the first while that gets in nobody's way.
  const steps: Unit[][] = []
  const taken = new Set<string>()
  for (let i = 0; i < order.length; i++) {
    const u = order[i]
    if (taken.has(u.id)) continue
    taken.add(u.id)
    const step = [u]
    steps.push(step)
    if (i === 0 || stuck.has(u.id)) continue
    const before = order.slice(0, i).filter((x) => !step.includes(x))
    const placedBefore = order.slice(0, i)
    for (let j = i + 1; j < order.length; j++) {
      const v = order[j]
      if (taken.has(v.id) || v.kind !== u.kind) continue
      if (stuck.has(v.id) || !needs(v).every((id) => placedBefore.some((x) => x.id === id) || step.some((x) => x.id === id))) break
      // It goes in now: clear of what is there, and everything it passes over still gets in with it there.
      if (!clear(v, before)) break
      const between = order.slice(i + 1, j).filter((x) => !taken.has(x.id))
      const placedThen = (w: Unit) => [...order.slice(0, order.indexOf(w)).filter((x) => x !== v), v]
      if (!between.every((w) => stuck.has(w.id) || clear(w, placedThen(w)))) break
      step.push(v)
      taken.add(v.id)
      // It now sits ahead of the ones it passed: they are planned with it there.
      order.splice(j, 1)
      order.splice(i + step.length - 1, 0, v)
    }
  }

  // 3. How each step goes in, with everything before it in place.
  const done: Unit[] = []
  const out: AssemblyStep[] = steps.map((step, k) => {
    const flights = k === 0 ? [] : step.flatMap((u) => route(u, done).map((r) => r.flight))
    const there = done.length ? union(done.map((x) => x.box)) : null
    const placed = done.flatMap((x) => x.copies.flatMap((c) => c.parts))
    const lead = step[0]
    const onto = k === 0 ? null : ontoOf(lead, d, placed, shapes, there)
    done.push(...step)
    const names = step.map((u) => u.name)
    return {
      ids: step.map((u) => u.id),
      names,
      count: step.reduce((a, u) => a + u.copies.length, 0),
      kind: kindOf(lead.feature),
      parts: step.flatMap((u) => u.copies.flatMap((c) => c.parts)),
      flights,
      onto,
      ...(lead.feature.intent ? { intent: lead.feature.intent } : {}),
      ...(step.some((u) => ahead.has(u.id)) ? { ahead: ahead.get(step.find((u) => ahead.has(u.id))!.id)! } : {}),
      ...(flights.some((f) => !f.clear) ? { stuck: true } : {}),
    }
  })
  const finalOrder = steps.flat().map((u) => u.id)
  return {
    steps: out,
    order: finalOrder,
    reordered: finalOrder.some((id, i) => fileIndex.get(id) !== i),
    needs: Object.fromEntries(units.map((u) => [u.id, needs(u)])),
  }
}

/** The part a unit goes onto: the one it is mated to, else the placed part its box meets most (`inside` when its middle is in it). */
function ontoOf(u: Unit, d: DisplayData, placed: number[], shapes: Shapes, there: Box | null): AssemblyStep["onto"] {
  if (!placed.length || !there) return null
  const parts = d.parts!
  const mate = u.feature.mates?.[0]?.to.part
  const box = u.copies[0].box
  const c = centre(box)
  const inBox = (b: Box) => [0, 1, 2].every((k) => c[k] >= b[0][k] && c[k] <= b[1][k])
  const label = (k: number) => parts[k].name.split("/")[0]
  if (mate) {
    const k = placed.find((p) => parts[p].name === mate || parts[p].name.startsWith(`${mate}/`) || parts[p].name.startsWith(`${mate}#`))
    if (k !== undefined) return { name: mate, inside: inBox(shapes.boxes[k]!) }
  }
  let best = -1
  let most = -Infinity
  for (const p of placed) {
    const b = shapes.boxes[p]!
    if (!meets(b, box, 1)) continue
    const overlap = [0, 1, 2].reduce((a, k) => a * Math.max(0.1, Math.min(b[1][k], box[1][k]) - Math.max(b[0][k], box[0][k]) + 1), 1)
    if (overlap > most) {
      most = overlap
      best = p
    }
  }
  return best < 0 ? null : { name: label(best), inside: inBox(shapes.boxes[best]!) }
}

/** What a step of several parts is called: what their names share (「种植篮 1」…「种植篮 8」→「种植篮」). */
export function sharedName(names: string[], and = "、", more = " 等"): string {
  if (names.length < 2) return names[0] ?? ""
  let prefix = names[0]
  for (const n of names.slice(1)) while (!n.startsWith(prefix)) prefix = prefix.slice(0, -1)
  const trimmed = prefix.replace(/[\s\d#_\-–.]+$/u, "")
  // Only where a word ends: what is left of each is a number, a letter like L / R, or after a space (not 「Lid」「Lip」→「Li」).
  const rest = (n: string) => /^([\s\d#_\-–.(（].*|[A-Z]\d*)?$/u.test(n.slice(trimmed.length))
  if ([...trimmed].length >= 2 && names.every(rest)) return trimmed
  return names.length === 2 ? names.join(and) : `${names[0]}${more}`
}

const SHAPES = new WeakMap<DisplayData, Shapes>()
function shapesOf(d: DisplayData) {
  let s = SHAPES.get(d)
  if (!s) SHAPES.set(d, (s = new Shapes(d)))
  return s
}

/**
 * The tree with its components in `order` (the timeline's): the others (hidden, failed) stay just after
 * the one they followed in the file.
 */
export function reorderComponents<T extends { features: Feature[] }>(tree: T, order: readonly string[]): T {
  const byId = new Map(tree.features.map((f) => [f.id, f]))
  const set = new Set(order)
  const rest = new Map<string | null, Feature[]>()
  let prev: string | null = null
  for (const f of tree.features) {
    if (set.has(f.id)) prev = f.id
    else rest.set(prev, [...(rest.get(prev) ?? []), f])
  }
  const features = [...(rest.get(null) ?? [])]
  for (const id of order) {
    const f = byId.get(id)
    if (f) features.push(f, ...(rest.get(id) ?? []))
  }
  return { ...tree, features }
}

/** Why a step can't move: the first is the main body; a part comes after what it is mated to or rests on; it has to get in. */
export type MoveRefusal = { why: "first" } | { why: "mated"; part: string; to: string } | { why: "rests"; part: string; to: string } | { why: "blocked"; part: string; by: string }

/**
 * The order (to write to the file) with step `k` moved one step earlier (`by` -1) or later (+1), planned
 * again on the same display, or why it can't go there. Anything the timeline already put in ahead stays
 * where the timeline has it: moving one step writes the timeline's whole order.
 */
export function moveStep(plan: AssemblyPlan, k: number, by: -1 | 1, features: readonly Feature[], d: DisplayData | null): { order: string[] } | MoveRefusal {
  const j = k + by
  if (k <= 0 || j <= 0 || j >= plan.steps.length) return { why: "first" }
  const steps = plan.steps.map((s) => s.ids)
  ;[steps[k], steps[j]] = [steps[j], steps[k]]
  const order = steps.flat()
  const byId = new Map(features.map((f) => [f.id, f]))
  const nameOf = (id: string) => {
    const f = byId.get(id)
    return f?.op === "component" ? componentName(f) : id
  }
  // Ahead of what it is mated to (the kernel couldn't place it) or rests on, where it wasn't before.
  const was = new Map(plan.order.map((id, i) => [id, i]))
  const now = new Map(order.map((id, i) => [id, i]))
  for (const [id, needs] of Object.entries(plan.needs)) {
    for (const other of needs) {
      if (!(now.get(id)! < now.get(other)! && was.get(id)! > was.get(other)!)) continue
      const f = byId.get(id)
      const mated = f?.op === "component" && (f.mates ?? []).some((m) => m.to.part === nameOf(other) || m.to.part.startsWith(`${nameOf(other)}#`) || m.to.part.startsWith(`${nameOf(other)}/`))
      return mated ? { why: "mated", part: nameOf(id), to: nameOf(other) } : { why: "rests", part: nameOf(id), to: nameOf(other) }
    }
  }
  // Planned in the new order, a part that has to go in ahead again couldn't get in there.
  const again = planAssembly(reorderComponents({ features: [...features] }, order).features, d)
  const back = again?.steps.find((s) => s.ahead)
  if (back) return { why: "blocked", part: sharedName(back.names), by: back.ahead! }
  return { order: again?.order ?? order }
}
