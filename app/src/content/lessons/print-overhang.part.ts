import * as THREE from "three"

/**
 * The lesson part and its print analysis: a T-shaped bracket (a stem with a
 * cross bar on top), drawn as an XZ profile extruded 24 mm along Y. Each arm's
 * underside runs from the stem to the arm's end at a given overhang angle:
 * 90° is flat, 45° is a chamfer (the right arm's), steeper starts lower on the
 * stem. The bridge step puts a post under the left arm instead, which leaves a
 * flat span between the stem and the post.
 *
 * `place` puts the part on the build plate for an orientation and measures,
 * per triangle, the overhang angle against the build direction (+Z): 0° for
 * a vertical wall, 90° for a flat face looking straight down.
 */
export const DEPTH = 24
/** The arms' underside (flat) and their reach past the stem, mm. */
export const ARM_Z = 40
const STEM = 8
const END = 30
export const REACH = END - STEM
/** Overhang to ignore when comparing with the threshold, so an exact 45° face counts as printable. */
const EPS = 0.5
/** The FDM rule of thumb for overhangs, degrees (a rule of thumb: machines and materials differ). */
export const LIMIT = 45
/** A common rule of thumb for the longest bridge an FDM printer spans without support, mm. */
export const BRIDGE = 10
/** Support area upright with a flat left arm: its underside, 22 × 24. */
export const UPRIGHT_AREA = REACH * DEPTH

export type Orientation = {
  rotX: number
  rotY: number
  /** Overhang angle of each arm's underside, degrees (90 = flat). */
  slopeL: number
  slopeR: number
  /** A post under the left arm's end, leaving this span (mm) from the stem; null = none. */
  span: number | null
}

/** Where an arm's underside meets the stem: flat at 90°, 22 lower at 45°, lower still when steeper. */
export function slopeFoot(deg: number) {
  if (deg >= 89.9) return ARM_Z
  return Math.max(0.5, ARM_Z - REACH / Math.tan(THREE.MathUtils.degToRad(deg)))
}

export function profile(o: Pick<Orientation, "slopeL" | "slopeR" | "span">): [number, number][] {
  const left: [number, number][] =
    o.span !== null
      ? [
          [-END, 0],
          [-STEM - o.span, 0],
          [-STEM - o.span, ARM_Z],
          [-STEM, ARM_Z],
        ]
      : [
          [-END, ARM_Z],
          [-STEM, slopeFoot(o.slopeL)],
        ]
  return [[-STEM, 0], [STEM, 0], [STEM, slopeFoot(o.slopeR)], [END, ARM_Z], [END, 50], [-END, 50], ...left]
}

export type Placed = {
  geo: THREE.BufferGeometry
  /** Part frame (profile in XZ, stem along +Z) → build plate. */
  matrix: THREE.Matrix4
  /** Per triangle: overhang angle in degrees (negative for faces looking up), and whether it lies on the plate. */
  alpha: number[]
  onPlate: boolean[]
  /** Per triangle: part of the bridge (the flat underside between the stem and the post). */
  bridge: boolean[]
  areas: number[]
  height: number
  span: number | null
  /** |cos| between the stem axis and the build direction: 1 = load straight across the layers. */
  loadAcross: number
}

let cache: { key: string; placed: Placed } | null = null

/** Place the part for an orientation (memoised: the scene and the panel ask for the same one). */
export function place(o: Orientation): Placed {
  const key = `${o.rotX}|${o.rotY}|${o.slopeL}|${o.slopeR}|${o.span}`
  if (cache?.key === key) return cache.placed

  const shape = new THREE.Shape(profile(o).map(([x, z]) => new THREE.Vector2(x, z)))
  let geo: THREE.BufferGeometry = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false })
  if (geo.index) geo = geo.toNonIndexed()
  // Profile y → world z; extrusion along world y, centred.
  const toPart = new THREE.Matrix4().makeRotationX(Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(0, DEPTH / 2, 0))
  geo.applyMatrix4(toPart)

  // The bridge, found in the part frame: flat, facing down, at the arm's height, between the stem and the post.
  const pos = geo.getAttribute("position")
  const bridge: boolean[] = []
  const a = new THREE.Vector3()
  const bb = new THREE.Vector3()
  const c = new THREE.Vector3()
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i)
    bb.fromBufferAttribute(pos, i + 1)
    c.fromBufferAttribute(pos, i + 2)
    const flat = [a, bb, c].every((v) => Math.abs(v.z - ARM_Z) < 0.01 && v.x <= -STEM + 0.01 && o.span !== null && v.x >= -STEM - o.span - 0.01)
    const down = bb.clone().sub(a).cross(c.clone().sub(a)).z < 0
    bridge.push(flat && down)
  }

  const rot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(o.rotX), THREE.MathUtils.degToRad(o.rotY), 0, "XYZ"))
  geo.applyMatrix4(rot)
  geo.computeBoundingBox()
  const b = geo.boundingBox!
  const shift = new THREE.Matrix4().makeTranslation(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z)
  geo.applyMatrix4(shift)
  geo.computeVertexNormals()
  geo.userData.shared = true

  const alpha: number[] = []
  const onPlate: boolean[] = []
  const areas: number[] = []
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i)
    bb.fromBufferAttribute(pos, i + 1)
    c.fromBufferAttribute(pos, i + 2)
    const n = bb.clone().sub(a).cross(c.clone().sub(a))
    areas.push(n.length() / 2)
    n.normalize()
    alpha.push(THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(-n.z, -1, 1))))
    onPlate.push(Math.max(a.z, bb.z, c.z) < 0.01)
  }

  const matrix = shift.clone().multiply(rot)
  const stem = new THREE.Vector3(0, 0, 1).applyMatrix4(rot)
  const placed: Placed = { geo, matrix, alpha, onPlate, bridge, areas, height: b.max.z - b.min.z, span: o.span, loadAcross: Math.abs(stem.z) }
  cache?.placed.geo.dispose()
  cache = { key, placed }
  return placed
}

/** A short bridge is spanned without support; a long one sags in the middle. */
export const bridged = (p: Placed, i: number) => p.bridge[i] && p.span !== null && p.span <= BRIDGE

export const needsSupport = (p: Placed, i: number, threshold: number) => !p.onPlate[i] && p.alpha[i] > threshold + EPS && !bridged(p, i)

/** Area of the faces that need support, mm². */
export function supportArea(o: Orientation, threshold: number) {
  const p = place(o)
  let sum = 0
  for (let i = 0; i < p.alpha.length; i++) if (needsSupport(p, i, threshold)) sum += p.areas[i]
  return Math.round(sum)
}
