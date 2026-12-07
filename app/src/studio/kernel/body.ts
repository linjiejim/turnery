// What's known about a committed body, worked out once per shape: its faces' hashes, box, volume, mass
// and the stats a report shows. Committed bodies are immutable. Weak caches retain no OCCT handles and
// expire with their JS wrappers, including when a tree prefix is invalidated.
import { getOC, measureShapeVolumeProperties, type AnyShape, type Shape3D } from "replicad"
import { countOf, facesOf } from "./topo"
import { r2, type V3 } from "./vec"
import type { BodyStats, Mass } from "./types"

export const FACE_IDS = new WeakMap<AnyShape, number[]>()
export function faceIds(body: AnyShape): number[] {
  let ids = FACE_IDS.get(body)
  if (!ids) {
    const faces = facesOf(body)
    ids = faces.map((f) => f.hashCode)
    faces.forEach((f) => f.delete())
    FACE_IDS.set(body, ids)
  }
  return ids
}

/**
 * A box around the shape, larger rather than smaller (tolerances, mesh deflection); null when empty. Quick:
 * from the triangulation where there is one, and never the optimal box that `boundsOf` measures (a good
 * share of a rebuild on a part with many faces). For "big enough", not for a size anyone reads.
 */
export function looseBoundsOf(raw: unknown): [V3, V3] | null {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc: any = getOC()
  const box = new oc.Bnd_Box()
  try {
    oc.BRepBndLib.Add(raw, box, true)
    if (box.IsVoid()) return null
    const lo = box.CornerMin()
    const hi = box.CornerMax()
    const out: [V3, V3] = [
      [lo.X(), lo.Y(), lo.Z()],
      [hi.X(), hi.Y(), hi.Z()],
    ]
    lo.delete()
    hi.delete()
    return out
  } finally {
    box.delete()
  }
}

export const BOUNDS = new WeakMap<AnyShape, [V3, V3]>()
export const STATS = new WeakMap<Shape3D, BodyStats>()
export const VOLUMES = new WeakMap<Shape3D, number>()
/** One integration gives the volume and the centre of mass: the body's stats then don't integrate it again. */
export function volumeOf(body: Shape3D): number {
  return VOLUMES.get(body) ?? massOf(body).volume
}
export function boundsOf(body: AnyShape): [V3, V3] {
  let bounds = BOUNDS.get(body)
  if (!bounds) {
    const box = body.boundingBox
    bounds = box.bounds as [V3, V3]
    box.delete()
    BOUNDS.set(body, bounds)
  }
  return bounds
}

export const MASS = new WeakMap<AnyShape, Mass>()
/** An assembly step's body: the compound of these part bodies (its mass is theirs added up). */
export const PARTS_OF = new WeakMap<AnyShape, Shape3D[]>()

/**
 * A body's mass properties. An assembly's add up its parts', and a placed component's come with it from
 * its worker (moved with it): integrating a vendor's 546-solid board twice took 9 s of every rebuild.
 */
export function massOf(body: Shape3D): Mass {
  const cached = MASS.get(body)
  if (cached) return cached
  let out: Mass | null = null
  const parts = PARTS_OF.get(body)
  if (parts?.length) {
    const ms = parts.map(massOf)
    const volume = ms.reduce((v, m) => v + m.volume, 0)
    if (volume > 0) {
      const center = [0, 1, 2].map((k) => ms.reduce((c, m) => c + m.volume * m.center[k], 0) / volume) as V3
      out = { volume, center, solids: ms.reduce((n, m) => n + m.solids, 0), faces: ms.reduce((n, m) => n + m.faces, 0), edges: ms.reduce((n, m) => n + m.edges, 0) }
    }
  }
  if (!out) {
    const props = measureShapeVolumeProperties(body)
    const c = props.centerOfMass as unknown as V3
    out = { volume: props.volume, center: [c[0], c[1], c[2]], solids: countOf(body, "solid"), faces: countOf(body, "face"), edges: countOf(body, "edge") }
    props.delete?.()
  }
  MASS.set(body, out)
  VOLUMES.set(body, out.volume)
  return out
}

export function stats(body: Shape3D): BodyStats {
  const cached = STATS.get(body)
  if (cached) return cached
  const [a, b] = boundsOf(body)
  const m = massOf(body)
  const c = m.center
  const out: BodyStats = {
    bbox: [[r2(a[0]), r2(a[1]), r2(a[2])], [r2(b[0]), r2(b[1]), r2(b[2])]],
    size: [r2(b[0] - a[0]), r2(b[1] - a[1]), r2(b[2] - a[2])],
    volume: r2(m.volume),
    centerOfMass: [r2(c[0]), r2(c[1]), r2(c[2])],
    faces: m.faces,
    edges: m.edges,
    solids: m.solids,
  }
  STATS.set(body, out)
  return out
}

export function sizeOf(shape: AnyShape): V3 {
  const [a, b] = boundsOf(shape)
  return [r2(b[0] - a[0]), r2(b[1] - a[1]), r2(b[2] - a[2])]
}
