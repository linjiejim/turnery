import * as THREE from "three"

const TAU = Math.PI * 2
/** Points per full turn when an arc is sampled. */
const PER_TURN = 64

/**
 * The outline of equal holes that run into each other, cut as one: each circle gives the arc that lies
 * outside its neighbours, from where it meets the one before to where it meets the one after (for the
 * spacings here, never inside a circle further along). An open chain (a row, part of a ring) gives one
 * loop; a closed ring gives two, `[outer, inner]`, and the plate between them falls apart.
 *
 * Neighbours must overlap (or nearly touch: a touching pair gets a hairline neck). Each arc runs clockwise
 * about its own center; for a closed ring the centers go counter-clockwise, so "left" is the inner side.
 */
export function chainLoops(centers: THREE.Vector2[], r: number, closed: boolean): THREE.Vector2[][] {
  const n = centers.length
  if (n < 2) return centers.map((c) => sample([[c, c.clone().add(new THREE.Vector2(r, 0)), c.clone().add(new THREE.Vector2(r, 0)), TAU]], r))
  // Where each neighbouring pair meets: L on the left of the way from one to the next, R on the right.
  const L: THREE.Vector2[] = []
  const R: THREE.Vector2[] = []
  for (let k = 0; k < (closed ? n : n - 1); k++) {
    const a = centers[k]
    const b = centers[(k + 1) % n]
    const u = b.clone().sub(a)
    const c = u.length()
    u.divideScalar(c || 1)
    const left = new THREE.Vector2(-u.y, u.x)
    const h = r * Math.sqrt(1 - Math.min(c / (2 * r), 0.995) ** 2)
    const m = a.clone().add(b).multiplyScalar(0.5)
    L.push(m.clone().addScaledVector(left, h))
    R.push(m.clone().addScaledVector(left, -h))
  }
  const arc = (i: number, from: THREE.Vector2, to: THREE.Vector2): Arc => [centers[i], from, to]
  if (!closed) {
    const parts: Arc[] = [arc(0, R[0], L[0])]
    for (let i = 1; i < n - 1; i++) parts.push(arc(i, L[i - 1], L[i]))
    parts.push(arc(n - 1, L[n - 2], R[n - 2]))
    for (let i = n - 2; i >= 1; i--) parts.push(arc(i, R[i], R[i - 1]))
    return [sample(parts, r)]
  }
  const inner: Arc[] = []
  const outer: Arc[] = []
  for (let i = 0; i < n; i++) inner.push(arc(i, L[(i - 1 + n) % n], L[i]))
  for (let i = n - 1; i >= 0; i--) outer.push(arc(i, R[i], R[(i - 1 + n) % n]))
  return [sample(outer, r), sample(inner, r)]
}

/** An arc on the circle about `center`, clockwise from `from`'s angle to `to`'s (or a set sweep). */
type Arc = [center: THREE.Vector2, from: THREE.Vector2, to: THREE.Vector2, sweep?: number]

function sample(arcs: Arc[], r: number) {
  const out: THREE.Vector2[] = []
  for (const [c, from, to, fixed] of arcs) {
    const a0 = Math.atan2(from.y - c.y, from.x - c.x)
    const a1 = Math.atan2(to.y - c.y, to.x - c.x)
    let sweep = fixed ?? (((a0 - a1) % TAU) + TAU) % TAU
    // A sweep that rounds to a whole turn is really none (two neighbours almost on top of each other).
    if (fixed === undefined && sweep > TAU - 1e-6) sweep = 0
    const segs = Math.max(1, Math.ceil(sweep / (TAU / PER_TURN)))
    for (let j = 0; j <= segs; j++) {
      const a = a0 - (sweep * j) / segs
      const p = new THREE.Vector2(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r)
      const last = out[out.length - 1]
      if (!last || last.distanceTo(p) > 1e-3) out.push(p)
    }
  }
  if (out.length > 2 && out[0].distanceTo(out[out.length - 1]) < 1e-3) out.pop()
  return out
}
