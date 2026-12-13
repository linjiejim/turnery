// Faster stand-ins for replicad's `shape.faces`, `shape.edges` and `face.center`,
// with the same results:
// - replicad compares each new face or edge with every one before it. The 2,600
//   edges of five engraved hanzi took 2 s; bucketed by hash it is 13 ms. Order is
//   kept (first time the explorer meets each), so indices still match.
// - `face.center` integrates to 1e-7 adaptively. The default rule agrees to within
//   1e-7 mm on every face we build and is 6–10 times faster.
// - `face.normalAt` isn't unit length on a curved face (normalOf says why).
// - replicad's `cast` copies the handle it's given; for a shape OpenCascade just made, `own` also frees
//   the one it came in, which otherwise keeps the whole shape alive.
import { cast, getOC, HASH_CODE_MAX, type AnyShape, type Edge, type Face, type Shape3D } from "replicad"

type V3 = [number, number, number]
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OC = any
type Native = { IsSame(other: unknown): boolean; delete(): void }

const ENUM = { face: "TopAbs_FACE", edge: "TopAbs_EDGE", solid: "TopAbs_SOLID" } as const

/** Each distinct sub-shape once, in explorer order; `keep` decides what is built for it. */
function distinct<T>(shape: { wrapped: unknown }, kind: keyof typeof ENUM, keep: (item: Native) => T): T[] {
  const oc: OC = getOC()
  const ex = new oc.TopExp_Explorer(shape.wrapped, oc.TopAbs_ShapeEnum[ENUM[kind]], oc.TopAbs_ShapeEnum.TopAbs_SHAPE)
  const out: T[] = []
  const seen = new Map<number, Native[]>()
  try {
    for (; ex.More(); ex.Next()) {
      const item: Native = ex.Current()
      const h: number = oc.ReplicadShapeHasher.HashCode(item, HASH_CODE_MAX)
      const bucket = seen.get(h)
      if (bucket?.some((s) => s.IsSame(item))) {
        item.delete()
        continue
      }
      if (bucket) bucket.push(item)
      else seen.set(h, [item])
      out.push(keep(item))
    }
  } finally {
    ex.delete()
    for (const bucket of seen.values()) bucket.forEach((s) => s.delete())
  }
  return out
}

export const facesOf = (shape: { wrapped: unknown }) => distinct(shape, "face", (f) => cast(f as never) as Face)
export const edgesOf = (shape: { wrapped: unknown }) => distinct(shape, "edge", (e) => cast(e as never) as Edge)
export const solidsOf = (shape: { wrapped: unknown }) => distinct(shape, "solid", (s) => cast(s as never) as Shape3D)
export const countOf = (shape: { wrapped: unknown }, kind: keyof typeof ENUM) => distinct(shape, kind, () => 0).length

/**
 * The faces of `faces` that have `edge` on their boundary, in order, at most `limit` of them (a seam lists its
 * one face once). Looks only at the edge in hand and the faces' boundaries, so it costs a pass over `faces`
 * instead of the area, centre and normal of every one of them that `faceInfos` works out.
 */
export function facesBordering(edge: { wrapped: unknown }, faces: Face[], limit = 3): Face[] {
  const oc: OC = getOC()
  const target = edge.wrapped as Native
  const out: Face[] = []
  for (const face of faces) {
    const ex = new oc.TopExp_Explorer(face.wrapped, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE)
    try {
      for (; ex.More(); ex.Next()) {
        const item: Native = ex.Current()
        const same = target.IsSame(item)
        item.delete()
        if (same) {
          out.push(face)
          break
        }
      }
    } finally {
      ex.delete()
    }
    if (out.length >= limit) break
  }
  return out
}

/** Two faces blending without a corner: their normals at `at` differ by under about 2.5 degrees. */
export const SMOOTH_DOT = 0.999

/**
 * Whether an edge is only the tangent line between a fillet and its neighbour (nothing to fillet or measure
 * there): it borders exactly two faces and they run on smoothly. `bordering` are the edge's faces, `at` a point on it.
 */
export function isTangentLine(bordering: Face[], at: V3): boolean {
  if (bordering.length !== 2) return false
  const [a, b] = bordering.map((f) => normalOf(f, at))
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > SMOOTH_DOT
}

/**
 * A face's outward normal, unit length, at a point on it (by default the middle of its parameter range).
 * replicad's `normalAt` is OpenCascade's BRepGProp_Face::Normal, the cross product of the surface's two
 * derivatives: as long as the radius on a cylinder or a cone (0.5 on an R0.5 fillet), so measured against
 * a fixed threshold it judges small and large curved faces differently. Zero where the surface has no
 * normal (a cone's apex).
 */
export function normalOf(face: { normalAt(at?: V3): { x: number; y: number; z: number; delete?(): void } }, at?: V3): V3 {
  const n = face.normalAt(at)
  try {
    const l = Math.hypot(n.x, n.y, n.z)
    return l > 0 ? [n.x / l, n.y / l, n.z / l] : [0, 0, 0]
  } finally {
    n.delete?.()
  }
}

/**
 * The replicad wrapper for a shape an OpenCascade call just returned, freeing the handle it came in.
 * `cast` wraps a copy of the handle, and the original, if left, keeps every face and mesh of the shape
 * in the wasm heap for good (megabytes a rebuild once a part is split).
 */
export function own<T extends AnyShape = Shape3D>(made: unknown): T {
  try {
    return cast(made as never) as T
  } finally {
    ;(made as Native).delete()
  }
}

/** Area and centroid of a face in one integration. */
export function faceProps(face: { wrapped: unknown }): { area: number; center: V3 } {
  const oc: OC = getOC()
  const props = new oc.GProp_GProps()
  oc.BRepGProp.SurfaceProperties(face.wrapped, props, false, false)
  const c = props.CentreOfMass()
  const out = { area: props.Mass() as number, center: [c.X(), c.Y(), c.Z()] as V3 }
  c.delete()
  props.delete()
  return out
}

/**
 * True when a face of `shape` has no edges at all. Merging same-domain faces (replicad's simplify, and the
 * clean-up after every boolean) turns the two halves of a revolved full circle (an O-ring) into one torus face
 * with no boundary. OCCT's mesher leaves such a face empty: nothing on screen, and the STL writer refuses the shape.
 */
function hasBareFace(shape: { wrapped: unknown }): boolean {
  const oc: OC = getOC()
  const faces = new oc.TopExp_Explorer(shape.wrapped, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE)
  try {
    for (; faces.More(); faces.Next()) {
      const face = faces.Current()
      const edges = new oc.TopExp_Explorer(face, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE)
      const bare = !edges.More()
      edges.delete()
      face.delete()
      if (bare) return true
    }
    return false
  } finally {
    faces.delete()
  }
}

/**
 * `shape` with every boundaryless face given its natural boundary (seam edges) back, so it meshes; solids
 * without such a face are kept as they are. Returns `shape` itself when nothing needed it, else a new
 * shape (and frees `shape`).
 */
export function bounded(shape: Shape3D): Shape3D {
  if (!hasBareFace(shape)) return shape
  const oc: OC = getOC()
  const fix = (solid: { wrapped: unknown }) => {
    const fixer = new oc.ShapeFix_Solid(solid.wrapped)
    const progress = new oc.Message_ProgressRange()
    fixer.Perform(progress)
    const out = own(fixer.Solid())
    progress.delete()
    fixer.delete()
    return out
  }
  const solids = solidsOf(shape)
  if (!solids.length) return shape
  let out: Shape3D
  // A lone solid is fixed whole; a compound (parts, or bodies that don't touch) is rebuilt from its solids.
  if (solids.length === 1 && (solids[0].wrapped as Native).IsSame(shape.wrapped)) out = fix(shape)
  else {
    const pieces = solids.map((s) => (hasBareFace(s) ? fix(s) : s))
    out = compoundOf(pieces)
    // The compound holds its own handles: the wrappers can go.
    pieces.forEach((p) => !solids.includes(p) && p.delete())
  }
  solids.forEach((s) => s.delete())
  shape.delete()
  return out
}

/** A compound of `shapes` that, unlike replicad's makeCompound, leaves them alive (the parts of a split body). */
export function compoundOf(shapes: { wrapped: unknown }[]): Shape3D {
  const oc: OC = getOC()
  const builder = new oc.TopoDS_Builder()
  const compound = new oc.TopoDS_Compound()
  builder.MakeCompound(compound)
  for (const s of shapes) builder.Add(compound, s.wrapped)
  builder.delete()
  return own(compound)
}
