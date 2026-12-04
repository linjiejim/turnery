// Engineering drawings: first-angle views (front, top, left, optional
// isometric) by OpenCascade's hidden-line removal, hidden lines only where no
// visible line already is, centre lines for holes and shafts, and the model's
// own dimensions (kernel/dims.ts) projected into the view that shows each one
// best. All in each view's 2D coordinates (mm); the sheet is laid out (scale,
// where each dimension goes, what doesn't fit) in the UI (studio/drawing-layout.ts).
//
// The views are worked out one at a time (`DrawingJob.view`), so the sheet can
// ask for them one by one and show how far along it is.
import { makeProjectedEdges, ProjectionCamera, type Edge, type Shape3D } from "replicad"
import type { Dim } from "./dims"
import { hiddenLines } from "./hlr"
import { meshEdges, type EdgeMesh, type Mesh } from "./mesh"
import { compoundOf, facesOf } from "./topo"

type V3 = [number, number, number]
type V2 = [number, number]

export type ViewName = "front" | "top" | "left" | "iso"
/** The three views a dimension can go in, and the order the sheet asks for them. */
export const PRINCIPAL: ViewName[] = ["front", "top", "left"]

/** Viewer direction (from the part towards the eye) and the paper's right. */
export const VIEWS: Record<ViewName, { dir: V3; x: V3; label: string }> = {
  front: { dir: [0, -1, 0], x: [1, 0, 0], label: "主视图" },
  top: { dir: [0, 0, 1], x: [1, 0, 0], label: "俯视图" },
  left: { dir: [-1, 0, 0], x: [0, -1, 0], label: "左视图" },
  iso: { dir: [1, -1, 1], x: [1, 1, 0], label: "轴测图" },
}

export type DimGeom2 = { type: "line"; a: V2; b: V2; offset: V2 } | { type: "leader"; at: V2; dir: V2 } | { type: "circle"; c: V2; r: number }

export type SheetDim = {
  /** With the parameter name (「L = 80」) and without (「80」), for the 显示参数名 switch. */
  text: string
  plain: string
  geom: DimGeom2
  /** Which to keep when not all fit, higher first: an overall size 4, a parameter 3, a factor 2, a plain number 1. */
  priority?: number
  /** The whole thing's length, width or height: drawn outermost. */
  overall?: boolean
  /** Other views it reads true in, best first: where it goes when its own view has no room for it. */
  alt?: { view: ViewName; geom: DimGeom2 }[]
}

export type SheetView = {
  name: ViewName
  /** Segment pairs [u0, v0, u1, v1, …]. */
  visible: number[]
  hidden: number[]
  centre: number[]
  bbox: [V2, V2]
  dims: SheetDim[]
}

/**
 * A page after an assembly's first: one per part (or sub-assembly, or STEP) file it places, by the
 * file name its `component` features write. `count`: how many it places.
 */
export type DrawingPage = { id: string; name: string; count: number; kind: "part" | "assembly" | "step" }

export type DrawingData = {
  views: SheetView[]
  size: V3
  note?: string
  /** The open model is an assembly: these views are its overall views, and these its other pages. */
  pages?: DrawingPage[]
}

/** Which page (a component's file; none: the open model) and which of its views (none: all). */
export type DrawingRequest = { page?: string; views?: ViewName[] }

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}
const fmt = (x: number) => String(Math.round(x * 100) / 100)

/** Model point → view coordinates (u right, v up). */
export function project(p: V3, view: ViewName): V2 {
  const { dir, x } = frame(view)
  const y = cross(dir, x)
  return [dot(p, x), dot(p, y)]
}

function frame(view: ViewName) {
  const v = VIEWS[view]
  return { dir: unit(v.dir), x: unit(v.x) }
}

/**
 * Above this many triangles the views come from the mesh (kernel/hlr.ts): OpenCascade's exact
 * hidden-line removal takes minutes there (an assembly of 179 parts, 217 000 triangles: 4 min for
 * three views), the mesh's well under a second a view.
 */
export const MESH_DRAWING_TRIANGLES = 40_000

/** What a drawing is made from. */
export type DrawingSource = {
  body: Shape3D
  /** The body's bounding box (an assembly's is known without asking OpenCascade again: 1.2 s for 125 parts). */
  bounds?: [V3, V3]
  dims: Dim[]
  note?: string
  /** Views from the mesh instead of exact hidden-line removal. */
  mesh?: { mesh: Mesh; edges: EdgeMesh | null }
  /**
   * An assembly's overall views: outlines only, no hidden lines and no centre lines (each part's own
   * page has them), from a coarser depth picture, and its overall size as the only dimensions.
   */
  overview?: boolean
}

/**
 * A drawing worked out view by view, each kept once made. The dimensions are shared out between the
 * views up front (that needs no geometry), so a view comes with its own.
 */
export class DrawingJob {
  readonly size: V3
  readonly note?: string
  private readonly src: DrawingSource
  private readonly made = new Map<ViewName, SheetView>()
  private readonly placed = new Map<ViewName, SheetDim[]>()
  /** The words already on the sheet (an overall size that says the same is left out). */
  private readonly said = new Set<string>()
  private axes: Axis[] | null = null

  constructor(src: DrawingSource) {
    this.src = src
    this.note = src.note
    const [lo, hi] = src.bounds ?? (src.body.boundingBox.bounds as [V3, V3])
    this.size = sub(hi, lo)
    // Each dimension in the one view that shows it truest (the others it reads true in kept for when
    // that one is full); the same words only once.
    for (const d of src.overview ? [] : src.dims) {
      if (d.source.type === "derived") continue
      const ranked = bestViews(d)
      const plain = plainText(d)
      if (!ranked.length || this.said.has(plain)) continue
      this.said.add(plain)
      const [best, ...others] = ranked
      const dim = toView(d, best, plain)
      if (others.length) dim.alt = others.map((view) => ({ view, geom: toView(d, view, plain).geom }))
      this.placed.set(best, [...(this.placed.get(best) ?? []), dim])
    }
  }

  /** One view: its lines, centre lines and dimensions. */
  view(name: ViewName): SheetView {
    const known = this.made.get(name)
    if (known) return known
    const { dir, x } = frame(name)
    const { body, mesh, overview } = this.src
    let vis: number[]
    let hid: number[]
    if (mesh) [vis, hid] = meshView(mesh.mesh, mesh.edges, dir, x, { hidden: !overview, px: overview ? OVERVIEW_PX : MESH_VIEW_PX })
    else {
      const cam = new ProjectionCamera([0, 0, 0], dir, x)
      const { visible, hidden } = makeProjectedEdges(body, cam)
      cam.delete()
      vis = segments(visible)
      hid = overview ? (hidden.forEach((e) => e.delete()), []) : segments(hidden)
    }
    hid = dedupe(hid, vis)
    const box = bounds(vis)
    const centre = name === "iso" || overview ? [] : centreLines((this.axes ??= cylinderAxes(body)), name, box)
    const view: SheetView = { name, visible: vis, hidden: hid, centre, bbox: box, dims: [...(this.placed.get(name) ?? []), ...this.overall(name, box)] }
    this.made.set(name, view)
    return view
  }

  /** The views asked for (all: front, top, left and, `withIso`, the isometric). */
  data(names: ViewName[]): DrawingData {
    return { views: names.map((n) => this.view(n)), size: this.size, ...(this.note ? { note: this.note } : {}) }
  }

  /**
   * Overall size, measured on the view as drawn: length under the front view, height beside it, width
   * beside the top view; left out when a dimension already says the same number (a disc's ⌀120 is its length).
   */
  private overall(name: ViewName, box: [V2, V2]): SheetDim[] {
    const out: SheetDim[] = []
    const [[u0, v0], [u1, v1]] = box
    const pad = 0.08 * Math.max(u1 - u0, v1 - v0)
    const add = (size: number, a: V2, b: V2, offset: V2) => {
      // Measured on drawn lines, where curves are chords: from a mesh, to a tenth (1621, not 1620.98); exact
      // edges discretized, a tenth only when that close to one (1460 for a car standing on its wheels, not
      // 1459.98), else as exact as it is (a 6.35 mm plate stays 6.35).
      const tenth = Math.round(size * 10) / 10
      const x = this.src.mesh || Math.abs(size - tenth) <= 0.03 ? tenth : size
      // Already said by one of the part's own dimensions (6.35 stays 6.35, not a second 「6.4」): compared as numbers.
      const said = [...this.said].some((p) => {
        const n = Number(p.replace(/^[⌀R]/, ""))
        return Number.isFinite(n) && Math.abs(n - size) <= 0.051
      })
      if (x < 1e-6 || said) return
      out.push({ text: fmt(x), plain: fmt(x), geom: { type: "line", a, b, offset }, priority: 4, overall: true })
    }
    if (name === "front") {
      add(u1 - u0, [u0, v0], [u1, v0], [0, -2 * pad])
      add(v1 - v0, [u0, v0], [u0, v1], [-2 * pad, 0])
    }
    if (name === "top") add(v1 - v0, [u1, v0], [u1, v1], [2 * pad, 0])
    return out
  }
}

/**
 * The drawing's views: visible and hidden lines (in each view's u, v) by exact hidden-line removal,
 * or, given the body's mesh, from the mesh.
 */
export function makeDrawing(body: Shape3D, _origins: string[], dims: Dim[], withIso: boolean, note?: string, mesh?: { mesh: Mesh; edges: EdgeMesh | null }): DrawingData {
  const job = new DrawingJob({ body, dims, note, mesh })
  return job.data(withIso ? [...PRINCIPAL, "iso"] : PRINCIPAL)
}

/** Mesh points per pixel of the depth picture a view is judged on: its longer side. */
const MESH_VIEW_PX = 2400
/**
 * An assembly's overall views are drawn small (1:5 … 1:50): 1600 px on the longer side is still under
 * a fifth of a millimetre on paper, and a third quicker than 2400.
 */
const OVERVIEW_PX = 1600

/**
 * One view from the mesh: looking along −`dir`, `x` to the right, as the exact views (u = p · x,
 * v = p · (dir × x)). Visible and hidden lines as segment pairs [u0, v0, u1, v1, …].
 */
export function meshView(mesh: Mesh, edges: EdgeMesh | null, dir: V3, x: V3, opts: { hidden?: boolean; px?: number } = {}): [number[], number[]] {
  const y = cross(dir, x)
  const v = mesh.vertices
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, w1 = -Infinity
  for (let i = 0; i < v.length; i += 3) {
    const p: V3 = [v[i], v[i + 1], v[i + 2]]
    const u = dot(p, x)
    const w = dot(p, y)
    const d = dot(p, dir)
    if (u < u0) u0 = u
    if (u > u1) u1 = u
    if (w < v0) v0 = w
    if (w > v1) v1 = w
    if (d > w1) w1 = d
  }
  if (!Number.isFinite(u0)) return [[], []]
  const cu = (u0 + u1) / 2
  const cv = (v0 + v1) / 2
  const halfW = Math.max(1e-3, (u1 - u0) / 2) * 1.02
  const halfH = Math.max(1e-3, (v1 - v0) / 2) * 1.02
  const back = w1 + 1
  // World → eye (column-major): rows x, y, dir, the eye stood in front of everything along `dir`.
  const view = [x[0], y[0], dir[0], 0, x[1], y[1], dir[1], 0, x[2], y[2], dir[2], 0, -cu, -cv, -back, 1]
  const long = Math.max(halfW, halfH)
  const px = opts.px ?? MESH_VIEW_PX
  const W = Math.max(16, Math.round((px * halfW) / long))
  const H = Math.max(16, Math.round((px * halfH) / long))
  const faces = new Int32Array(mesh.triangles.length / 3).fill(-1)
  for (const g of mesh.faceGroups) faces.fill(g.faceId, g.start / 3, (g.start + g.count) / 3)
  const res = hiddenLines([{ id: 0, vertices: v, index: mesh.triangles, edges: edges?.lines ?? new Float32Array(), faces }], { view, width: W, height: H, projection: { ortho: true, halfW, halfH } }, { hidden: opts.hidden ?? true })
  const flat = (lines: typeof res.visible) => {
    const out: number[] = []
    for (const l of lines) out.push(l.a[0] * halfW + cu, l.a[1] * halfH + cv, l.b[0] * halfW + cu, l.b[1] * halfH + cv)
    return out
  }
  return [flat(res.visible), flat(res.hidden)]
}

/** Projected HLR edges as segment pairs (they lie in the view plane, z = 0). */
function segments(edges: Edge[]): number[] {
  if (!edges.length) return []
  const comp = compoundOf(edges)
  const lines = meshEdges(comp, 0.02).lines
  comp.delete()
  edges.forEach((e) => e.delete())
  const out: number[] = []
  for (let i = 0; i < lines.length; i += 6) out.push(lines[i], lines[i + 1], lines[i + 3], lines[i + 4])
  return out
}

/** Hidden segments that lie on a visible one are dropped (HLR repeats outlines as hidden). */
function dedupe(hidden: number[], visible: number[], tol = 0.02): number[] {
  if (!hidden.length) return hidden
  const cell = 2
  const grid = new Map<string, number[]>()
  const key = (u: number, v: number) => `${Math.floor(u / cell)},${Math.floor(v / cell)}`
  for (let i = 0; i < visible.length; i += 4) {
    const [u0, v0, u1, v1] = visible.slice(i, i + 4)
    const n = Math.max(1, Math.ceil(Math.hypot(u1 - u0, v1 - v0) / cell))
    for (let k = 0; k <= n; k++) {
      const kk = key(u0 + ((u1 - u0) * k) / n, v0 + ((v1 - v0) * k) / n)
      const list = grid.get(kk) ?? []
      if (!list.includes(i)) list.push(i)
      grid.set(kk, list)
    }
  }
  const near = (u: number, v: number) => {
    for (let du = -1; du <= 1; du++)
      for (let dv = -1; dv <= 1; dv++)
        for (const i of grid.get(`${Math.floor(u / cell) + du},${Math.floor(v / cell) + dv}`) ?? []) {
          const [u0, v0, u1, v1] = visible.slice(i, i + 4)
          const L2 = (u1 - u0) ** 2 + (v1 - v0) ** 2
          const t = L2 ? Math.max(0, Math.min(1, ((u - u0) * (u1 - u0) + (v - v0) * (v1 - v0)) / L2)) : 0
          if (Math.hypot(u - (u0 + t * (u1 - u0)), v - (v0 + t * (v1 - v0))) < tol) return true
        }
    return false
  }
  const out: number[] = []
  for (let i = 0; i < hidden.length; i += 4) {
    const [u0, v0, u1, v1] = hidden.slice(i, i + 4)
    if (near(u0, v0) && near(u1, v1) && near((u0 + u1) / 2, (v0 + v1) / 2)) continue
    out.push(u0, v0, u1, v1)
  }
  return out
}

function bounds(segs: number[]): [V2, V2] {
  let [a, b, c, d] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < segs.length; i += 2) {
    a = Math.min(a, segs[i])
    b = Math.min(b, segs[i + 1])
    c = Math.max(c, segs[i])
    d = Math.max(d, segs[i + 1])
  }
  return Number.isFinite(a) ? [[a, b], [c, d]] : [[0, 0], [1, 1]]
}

/** A hole's or a shaft's axis: through `p` along `d`, radius `r`, from `lo` to `hi` along `d`. */
type Axis = { p: V3; d: V3; r: number; lo: number; hi: number }

/**
 * Every cylindrical face's axis (coaxial faces give one). Only the faces' types are asked for, not
 * their areas and centres (select.ts's faceInfos integrates every face: the slow part of a drawing).
 */
function cylinderAxes(body: Shape3D): Axis[] {
  const axes: Axis[] = []
  const faces = facesOf(body)
  try {
    for (const face of faces) {
      if (face.geomType !== "CYLINDRE") continue
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ad: any = (face as any)._geomAdaptor()
      try {
        const c = ad.Cylinder()
        const ax = c.Axis()
        const loc = ax.Location()
        const di = ax.Direction()
        const p: V3 = [loc.X(), loc.Y(), loc.Z()]
        const d = unit([di.X(), di.Y(), di.Z()])
        const box = face.boundingBox
        const [a, b] = box.bounds as [V3, V3]
        box.delete()
        const span = [a, b].flatMap((u) => [a, b].map((w) => dot(sub([u[0], w[1], (u[2] + w[2]) / 2], p), d)))
        const same = axes.find((x) => Math.abs(Math.abs(dot(x.d, d)) - 1) < 1e-6 && Math.hypot(...cross(sub(p, x.p), x.d)) < 1e-4)
        const lo = Math.min(...span)
        const hi = Math.max(...span)
        if (same) {
          same.r = Math.max(same.r, c.Radius())
          same.lo = Math.min(same.lo, lo)
          same.hi = Math.max(same.hi, hi)
        } else axes.push({ p, d, r: c.Radius(), lo, hi })
      } catch {
        /* not a plain cylinder */
      } finally {
        ad.delete?.()
      }
    }
  } finally {
    faces.forEach((f) => f.delete())
  }
  return axes
}

/** Centre lines in a view: a cross where it looks down an axis, the axis itself where it looks across. */
function centreLines(axes: Axis[], view: ViewName, box: [V2, V2]): number[] {
  const { dir } = frame(view)
  const out: number[] = []
  const ext = Math.max(1.5, 0.02 * Math.max(box[1][0] - box[0][0], box[1][1] - box[0][1]))
  for (const a of axes) {
    const along = Math.abs(dot(a.d, dir))
    if (along > 0.999) {
      const [u, v] = project(a.p, view)
      const L = a.r + ext
      out.push(u - L, v, u + L, v, u, v - L, u, v + L)
    } else if (along < 1e-3) {
      const p0 = project([a.p[0] + a.d[0] * a.lo, a.p[1] + a.d[1] * a.lo, a.p[2] + a.d[2] * a.lo], view)
      const p1 = project([a.p[0] + a.d[0] * a.hi, a.p[1] + a.d[1] * a.hi, a.p[2] + a.d[2] * a.hi], view)
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1
      const e: V2 = [((p1[0] - p0[0]) / len) * ext, ((p1[1] - p0[1]) / len) * ext]
      out.push(p0[0] - e[0], p0[1] - e[1], p1[0] + e[0], p1[1] + e[1])
    }
  }
  return out
}

/**
 * The views a dimension reads true in, truest first: a length across the line of sight (its offset
 * across it too, ideally), a circle face on. Only a length gets more than one: it reads the same in
 * every view it lies square to, while a leader's point may be out of sight in another.
 */
function bestViews(d: Dim): ViewName[] {
  const g = d.geom
  const score = (view: ViewName) => {
    const { dir } = frame(view)
    if (g.type === "line") {
      const ab = unit(sub(g.b, g.a))
      const off = Math.hypot(...g.offset) > 1e-9 ? Math.abs(dot(unit(g.offset), dir)) : 0
      return Math.abs(dot(ab, dir)) + 0.5 * off
    }
    if (g.type === "circle") return 1 - Math.abs(dot(unit(g.normal), dir))
    return Math.abs(dot(unit(g.dir), dir))
  }
  const ranked = PRINCIPAL.map((view, i) => ({ view, s: score(view), i }))
    .filter((x) => x.s < 0.3)
    .sort((a, b) => a.s - b.s || a.i - b.i)
  if (!ranked.length) return []
  // Its offset only says which side it'd rather be on: any view it lies square to will do.
  const square = (view: ViewName) => g.type === "line" && Math.abs(dot(unit(sub(g.b, g.a)), frame(view).dir)) < 1e-6
  const best = ranked[0].view
  return [best, ...PRINCIPAL.filter((v) => v !== best && square(v)).sort((a, b) => score(a) - score(b))]
}

/** The words on a drawing: the value with its sign, no parameter name (「⌀8」「R4」「6×⌀8 均布」). */
function plainText(d: Dim): string {
  if (d.kind === "linear") {
    // The words dims.ts puts before a number, in either language (English ones never followed by "= ", a parameter's name).
    const words = d.text.match(/^(壁厚 |偏移 |长 |宽 |\d+× 间距 |(?:Wall|Offset|Length|Width|\d+× spacing) (?!= ))/)?.[1] ?? ""
    return `${words}${fmt(d.value)}`
  }
  return d.text.replace(/（[^）]*）/g, "").replace(/^[A-Za-z_]\w*\/?\d* = /, "").trim()
}

function toView(d: Dim, view: ViewName, plain: string): SheetDim {
  const g = d.geom
  const p = (x: V3) => project(x, view)
  const base = { text: d.text, plain, priority: d.priority }
  if (g.type === "line") {
    const a = p(g.a)
    const b = p(g.b)
    const o0 = p([0, 0, 0])
    const o = p(g.offset)
    return { ...base, geom: { type: "line", a, b, offset: [o[0] - o0[0], o[1] - o0[1]] } }
  }
  if (g.type === "circle") return { ...base, geom: { type: "circle", c: p(g.center), r: g.r } }
  const at = p(g.at)
  const e = p([g.at[0] + g.dir[0], g.at[1] + g.dir[1], g.at[2] + g.dir[2]])
  return { ...base, geom: { type: "leader", at, dir: [e[0] - at[0], e[1] - at[1]] } }
}
