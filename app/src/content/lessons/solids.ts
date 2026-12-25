import * as THREE from "three"
import type { V2 } from "@/three/geom"
import { face } from "@/three/build"
import type { MaterialKit, SurfaceRole } from "@/three/materials"

/**
 * Prismatic solids with pockets, for the lessons whose parts are cut out of a block (CNC, Booleans,
 * skeletons…): a closed skin made face by face, so each face can be painted on its own and a section
 * plane shows it filled. Outlines are closed loops, counter-clockwise, the first point not repeated.
 */
export type Ring = V2[]

/** Rectangle, optionally with rounded corners. Starts at the lower left, so edge 0 is the front one. */
export function rect(x0: number, x1: number, y0: number, y1: number, r = 0, seg = 10): Ring {
  if (r <= 1e-6) return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
  const q = Math.min(r, (x1 - x0) / 2 - 1e-3, (y1 - y0) / 2 - 1e-3)
  const out: Ring = []
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + ((Math.PI / 2) * i) / seg
      out.push([cx + q * Math.cos(a), cy + q * Math.sin(a)])
    }
  }
  corner(x1 - q, y0 + q, -Math.PI / 2)
  corner(x1 - q, y1 - q, 0)
  corner(x0 + q, y1 - q, Math.PI / 2)
  corner(x0 + q, y0 + q, Math.PI)
  return out
}

export function circle(cx: number, cy: number, r: number, seg = 48): Ring {
  return Array.from({ length: seg }, (_, i) => {
    const a = (2 * Math.PI * i) / seg
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as V2
  })
}

/** Twice the signed area is positive for a counter-clockwise loop. */
export function area(ring: Ring) {
  let s = 0
  for (let i = 0; i < ring.length; i++) {
    const [x0, y0] = ring[i]
    const [x1, y1] = ring[(i + 1) % ring.length]
    s += x0 * y1 - x1 * y0
  }
  return s / 2
}

const SMOOTH = Math.cos((35 * Math.PI) / 180)

/** Upright walls over a loop from z0 to z1, facing out (or into the hole with `inward`). Shallow corners shade smooth. `skip`: edges left open. */
export function walls(ring: Ring, z0: number, z1: number, inward = false, skip: number[] = []): THREE.BufferGeometry {
  const n = ring.length
  const nrm = ring.map((p, i) => {
    const q = ring[(i + 1) % n]
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]]
    const l = Math.hypot(dx, dy) || 1
    return [dy / l, -dx / l] as V2
  })
  const at = (i: number, k: number): V2 => {
    const a = nrm[i]
    const b = nrm[(i + (k ? 1 : n - 1)) % n]
    if (a[0] * b[0] + a[1] * b[1] < SMOOTH) return a
    const [x, y] = [a[0] + b[0], a[1] + b[1]]
    const l = Math.hypot(x, y)
    return [x / l, y / l]
  }
  const pos: number[] = []
  const nor: number[] = []
  const s = inward ? -1 : 1
  for (let i = 0; i < n; i++) {
    if (skip.includes(i)) continue
    const p = ring[i]
    const q = ring[(i + 1) % n]
    const a = at(i, 0)
    const b = at(i, 1)
    const v = [[p, z0, a], [q, z0, b], [q, z1, b], [p, z0, a], [q, z1, b], [p, z1, a]] as [V2, number, V2][]
    for (const [pt, z, m] of inward ? [v[0], v[2], v[1], v[3], v[5], v[4]] : v) {
      pos.push(pt[0], pt[1], z)
      nor.push(m[0] * s, m[1] * s, 0)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
  return g
}

const vec = (r: Ring) => r.map(([x, y]) => new THREE.Vector2(x, y))

/** A flat face at height z with holes in it, facing up or down. */
export function plate(ring: Ring, holes: Ring[], z: number, up = true): THREE.BufferGeometry {
  const shape = new THREE.Shape(vec(ring))
  shape.holes = holes.map((h) => new THREE.Path(vec(h)))
  const g = new THREE.ShapeGeometry(shape).toNonIndexed()
  g.translate(0, 0, z)
  if (!up) {
    const p = g.getAttribute("position")
    const m = g.getAttribute("normal")
    for (let i = 0; i < p.count; i += 3) {
      const [x, y] = [p.getX(i + 1), p.getY(i + 1)]
      p.setXY(i + 1, p.getX(i + 2), p.getY(i + 2))
      p.setXY(i + 2, x, y)
    }
    for (let i = 0; i < m.count; i++) m.setXYZ(i, 0, 0, -1)
  }
  return g
}

/** A pocket from its parent's face down to z; `open`: no floor (it comes out at z, in the bottom face or in a pocket from below); `in`: deeper pockets in its floor. */
export type Pocket = { id: string; ring: Ring; z: number; open?: boolean; in?: Pocket[] }
/** A round blind hole in the front face (edge 0 of the outline), along +Y. */
export type SideHole = { id: string; x: number; z: number; r: number; depth: number }
export type SolidSpec = { ring: Ring; z0: number; z1: number; top?: Pocket[]; under?: Pocket[]; side?: SideHole[] }
export type SolidFace = { id: string; geo: THREE.BufferGeometry }

/** Every face of the solid, named: "outer", "top", "bottom", and each pocket's id (its walls and floor share it). */
export function solidFaces(s: SolidSpec): SolidFace[] {
  const out: SolidFace[] = []
  const through: Ring[] = []
  const dig = (p: Pocket, from: number) => {
    out.push({ id: p.id, geo: walls(p.ring, p.z, from, true) })
    if (p.open) {
      if (p.z <= s.z0 + 1e-6) through.push(p.ring)
    } else out.push({ id: p.id, geo: plate(p.ring, (p.in ?? []).map((q) => q.ring), p.z) })
    for (const q of p.in ?? []) dig(q, p.z)
  }
  for (const p of s.top ?? []) dig(p, s.z1)
  out.push({ id: "top", geo: plate(s.ring, (s.top ?? []).map((p) => p.ring), s.z1) })
  for (const u of s.under ?? []) {
    out.push({ id: u.id, geo: walls(u.ring, s.z0, u.z, true) })
    // a hole from above may come out in the floor of a pocket from below
    out.push({ id: u.id, geo: plate(u.ring, (u.in ?? []).map((q) => q.ring), u.z, false) })
  }
  out.push({ id: "bottom", geo: plate(s.ring, [...through, ...(s.under ?? []).map((u) => u.ring)], s.z0, false) })
  const side = s.side ?? []
  out.push({ id: "outer", geo: walls(s.ring, s.z0, s.z1, false, side.length ? [0] : []) })
  if (side.length) {
    const [a, b] = [s.ring[0], s.ring[1]]
    const y = a[1]
    // XZ drawn as XY, then stood up: x stays, y → z, facing −Y.
    const up = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, -1, y, 0, 1, 0, 0, 0, 0, 0, 1)
    out.push({ id: "outer", geo: plate(rect(a[0], b[0], s.z0, s.z1), side.map((h) => circle(h.x, h.z, h.r)), 0).applyMatrix4(up) })
    for (const h of side) {
      out.push({ id: h.id, geo: walls(circle(h.x, h.z, h.r), -h.depth, 0, true).applyMatrix4(up) })
      out.push({ id: h.id, geo: plate(circle(h.x, h.z, h.r), [], -h.depth).applyMatrix4(up) })
    }
  }
  return out
}

/** The solid as face meshes, `role` choosing each face's look by its id (null: left out). */
export function solid(spec: SolidSpec, kit: MaterialKit, role: (id: string) => SurfaceRole | null = () => "model"): THREE.Group {
  const g = new THREE.Group()
  for (const f of solidFaces(spec)) {
    const r = role(f.id)
    if (r) g.add(face(f.geo, kit, { role: r, feature: f.id }))
    else f.geo.dispose()
  }
  return g
}

/** A plain prism over an outline. */
export const prism = (ring: Ring, z0: number, z1: number, kit: MaterialKit, role: SurfaceRole = "model", holes: Pocket[] = []) => solid({ ring, z0, z1, top: holes }, kit, () => role)

/** Straight box from corner to corner. */
export const boxOf = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, kit: MaterialKit, role: SurfaceRole = "model") => prism(rect(x0, x1, y0, y1), z0, z1, kit, role)
