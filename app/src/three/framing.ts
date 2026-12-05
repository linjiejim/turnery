import * as THREE from "three"

/** Closer than this to the camera is never drawn. */
const MIN_NEAR = 0.5
/** The most the far plane may be a multiple of the near one, so the depth buffer keeps its precision. */
const MAX_DEPTH_RATIO = 10000

/**
 * Near and far clipping planes for a camera `dist` away from the centre of a bounding sphere of
 * `radius`: just outside the sphere on both sides, so they follow the size of the model. A camera
 * inside the sphere gets the smallest near plane the depth precision allows.
 */
export function clipRange(dist: number, radius: number): [near: number, far: number] {
  const far = (dist + radius) * 1.01 + 1
  const near = Math.max(MIN_NEAR, far / MAX_DEPTH_RATIO, (dist - radius) * 0.99)
  return [near, far]
}

/** The interactive view's clipping planes before anything sets them: what every model up to a few metres is drawn with. */
const VIEW_NEAR = 0.5
const VIEW_FAR = 20000

/**
 * The interactive view's clipping planes, for a camera `dist` away from the centre of what it shows
 * (a sphere of `radius`): the usual 0.5 mm – 20 m, unless the scene reaches further (a car body seen
 * from across the room), when the far plane goes past it and the near one follows so the depth
 * buffer keeps the same precision.
 */
export function viewClip(dist: number, radius: number): [near: number, far: number] {
  const far = Math.max(VIEW_FAR, (dist + radius) * 1.25 + 1)
  return [Math.max(VIEW_NEAR, (far * VIEW_NEAR) / VIEW_FAR), far]
}

/**
 * How close the orbit camera may come to its target and how far it may back off, for a scene of
 * `radius` last framed from `framed` away: a few millimetres from a small part, and always well
 * past the distance that frames everything (a hard cap below it made home jump back in and the
 * wheel stop zooming out on anything over a few metres).
 */
export function zoomLimits(radius: number, framed = 0): [min: number, max: number] {
  // A close-up of something small in a bigger model (a 1 mm hole) may come in closer than the model's own limit.
  const close = framed > 0 ? Math.min(radius * 0.2, framed * 0.5) : radius * 0.2
  return [THREE.MathUtils.clamp(close, 1, 5), Math.max(6000, radius * 40, framed * 4)]
}

/**
 * The ground grid for a model reaching `reach` mm from the origin in X or Y: ±200 mm in 10 mm squares
 * for anything that fits, else squares of 1, 2 or 5 × 10ⁿ so a side has about 25 of them, and a
 * whole number of major squares (every fifth line) from the middle out.
 */
export function gridFor(reach: number): [half: number, step: number] {
  const want = Math.max(0, reach) * 1.3
  if (want <= 200) return [200, 10]
  const raw = want / 25
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!
  return [Math.ceil(want / (step * 5)) * step * 5, step]
}

/**
 * The bounds of what is drawn of `object`: `Box3.setFromObject`, but only over what is visible.
 * three.js counts hidden objects too, so a part hidden in the assembly (or by look's `hide`)
 * would still widen the picture and leave the parts that are drawn small in a corner.
 */
export function visibleBox(object: THREE.Object3D): THREE.Box3 {
  const box = new THREE.Box3()
  const one = new THREE.Box3()
  object.updateWorldMatrix(true, true)
  object.traverseVisible((o) => {
    // Like three's own expandByObject: an object with bounds of its own (instanced, batched, skinned
    // meshes) goes by those, anything else by its geometry's.
    const own = o as THREE.Object3D & { boundingBox?: THREE.Box3 | null; computeBoundingBox?: () => void }
    const geometry = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined
    let b: THREE.Box3 | null = null
    if (own.boundingBox !== undefined && own.computeBoundingBox) {
      if (!own.boundingBox) own.computeBoundingBox()
      b = own.boundingBox ?? null
    } else if (geometry) {
      if (!geometry.boundingBox) geometry.computeBoundingBox()
      b = geometry.boundingBox
    }
    if (b && !b.isEmpty()) box.union(one.copy(b).applyMatrix4(o.matrixWorld))
  })
  return box
}

/**
 * Point `camera` at `box` from direction `dir`, far enough back that the box's bounding sphere fills
 * the view with `padding` to spare, and put the clipping planes around `drawn`: the bounds of
 * everything that will be rendered (the same box, unless the picture is a close-up of one part of
 * something larger). Returns the distance to the centre of `box`.
 */
export function frameCamera(camera: THREE.PerspectiveCamera, box: THREE.Box3, dir: THREE.Vector3, padding: number, drawn: THREE.Box3 = box) {
  const sphere = box.getBoundingSphere(new THREE.Sphere())
  const vfov = THREE.MathUtils.degToRad(camera.fov)
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect)
  const dist = (sphere.radius * padding) / Math.sin(Math.min(vfov, hfov) / 2)
  camera.position.copy(sphere.center).addScaledVector(dir.clone().normalize(), dist)
  camera.lookAt(sphere.center)
  const all = (drawn.isEmpty() ? box : drawn).getBoundingSphere(new THREE.Sphere())
  if (all.radius > 0) [camera.near, camera.far] = clipRange(camera.position.distanceTo(all.center), all.radius)
  camera.updateProjectionMatrix()
  return dist
}
