// A lid's inner lip, made by `split`'s `lip`: a ring that runs all the way round the inside of the other part's
// opening at the cut (the cavity's outline, round the screw posts that meet the walls), `fit` in from it and
// `w` thick, `h` into that part; and a band above the cut, from the opening's outline in to the lip's inner
// face, so the lip is one piece with the lid. (A ring `fit` inside the wall above it would touch nothing.)
import { basicFaceExtrusion, makeFace, Vector, type Edge, type Face, type Shape3D, type Wire } from "replicad"
import { ta } from "../../lib/agent-lang"
import { InputError } from "./errors"
import { overlapVolume } from "./pieces"
import { countOf, faceProps, facesOf } from "./topo"

type V3 = [number, number, number]

export type LipSpec = { w: number; h: number; fit: number; chamfer: number }

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const fmt = (x: number) => String(Math.round(x * 100) / 100)

/** `a` without `b`; both are used up. */
function minus(a: Shape3D, b: Shape3D): Shape3D {
  const out = a.cut(b) as Shape3D
  a.delete()
  b.delete()
  return out
}

/** The face inside a closed planar wire, moved in by `d` (null: nothing left, or it won't offset). */
function inset(w: Wire, d: number): Face | null {
  const whole = makeFace(w.clone())
  if (d <= 1e-9) return whole
  const area = faceProps(whole).area
  whole.delete()
  // Which way is in depends on how the wire runs: the side whose face comes out smaller.
  for (const s of [-1, 1]) {
    let moved: Wire | null = null
    try {
      moved = w.clone().offset2D(s * d)
      const f = makeFace(moved)
      const a = faceProps(f).area
      if (a > 1e-9 && a < area - 1e-9) return f
      f.delete()
    } catch {
      // That side folds away.
    } finally {
      moved?.delete()
    }
  }
  return null
}

/**
 * The lid (`holder`) with its inner lip going into `other` across the cut plane (`origin`, `normal`, pointing
 * from `holder` into `other` as `into`). Throws when the cut shows no opening the lip fits in.
 */
export function addLip(holder: Shape3D, other: Shape3D, otherName: string, origin: V3, into: V3, spec: LipSpec, warnings: string[]): { body: Shape3D; openings: number } {
  const { w, h, fit, chamfer } = spec
  // The other part's faces in the cut: their holes are the openings.
  const cut = facesOf(other).filter((f) => {
    if (f.geomType !== "PLANE") return false
    const { center } = faceProps(f)
    const n = f.normalAt()
    try {
      return Math.abs(dot([n.x, n.y, n.z], into)) > 0.999 && Math.abs(dot(sub(center, origin), into)) < 1e-6
    } finally {
      n.delete?.()
    }
  })
  const holes: { wire: Wire; area: number }[] = []
  for (const f of cut) {
    for (const wire of f.innerWires()) {
      const face = makeFace(wire.clone())
      holes.push({ wire, area: faceProps(face).area })
      face.delete()
    }
  }
  cut.forEach((f) => f.delete())
  // Screw holes crossing the cut are holes too: the openings are the big ones (a cavity, or a few side by side).
  const biggest = Math.max(0, ...holes.map((x) => x.area))
  const openings = holes.filter((x) => x.area >= 0.1 * biggest)
  holes.filter((x) => !openings.includes(x)).forEach((x) => x.wire.delete())
  if (!openings.length)
    throw new InputError(
      ta(
        `切面上「${otherName}」没有开口：内止口是给盒子、外壳这类拆开后有内腔的件用的`,
        `“${otherName}” has no opening at the cut: an inner lip is for boxes and enclosures, parts with a cavity`,
      ),
    )
  // The band goes up into the lid no further than the lid goes.
  const [lo, hi] = holder.boundingBox.bounds as [V3, V3]
  let reach = 0
  for (const x of [lo[0], hi[0]]) for (const y of [lo[1], hi[1]]) for (const z of [lo[2], hi[2]]) reach = Math.max(reach, dot(sub([x, y, z], origin), mul(into, -1)))
  const band = Math.min(h, reach)
  const down = new Vector(mul(into, h))
  const up = new Vector(mul(into, -band))
  let body = holder
  const pieces: Shape3D[] = []
  try {
    for (const { wire } of openings) {
      const outer = inset(wire, fit)
      const inner = inset(wire, fit + w)
      if (!outer || !inner) {
        outer?.delete()
        inner?.delete()
        throw new InputError(
          ta(
            `开口太小，放不下 ${fmt(w)} 厚、离边 ${fmt(fit)} 的止口：把 w 或 fit 改小`,
            `The opening is too small for a lip ${fmt(w)} thick, ${fmt(fit)} in from its edge: make w or fit smaller`,
          ),
        )
      }
      let ring = minus(basicFaceExtrusion(outer, down), basicFaceExtrusion(inner, down))
      if (chamfer > 0) {
        // A lead-in on the edges at the lip's far end.
        const tip = dot(origin, into) + h
        const atTip = (e: Edge) => [e.startPoint, e.endPoint].every((p) => Math.abs(dot([p.x, p.y, p.z], into) - tip) < 1e-6)
        try {
          const done = ring.chamfer((e: Edge) => (atTip(e) ? chamfer : 0)) as Shape3D
          ring.delete()
          ring = done
        } catch {
          warnings.push(ta(`止口下沿的 ${fmt(chamfer)} 导入倒角没做成，止口照样有`, `The ${fmt(chamfer)} lead-in chamfer on the lip's edge didn't work out; the lip is there without it`))
        }
      }
      const whole = makeFace(wire.clone())
      const collar = minus(basicFaceExtrusion(whole, up), basicFaceExtrusion(inner, up))
      whole.delete()
      outer.delete()
      inner.delete()
      pieces.push(ring, collar)
      const v = overlapVolume(ring, other)
      if (v > 1e-6)
        warnings.push(
          ta(
            `内止口和「${otherName}」重叠 ${fmt(v)} mm³：开口里贴着边有东西（例如没连到墙上的柱子），把 fit 加大或让开那里`,
            `The inner lip overlaps “${otherName}” by ${fmt(v)} mm³: something stands just inside the opening (a post not joined to a wall, say); make fit bigger or move it`,
          ),
        )
      const withRing = body.fuse(ring) as Shape3D
      const next = withRing.fuse(collar) as Shape3D
      withRing.delete()
      if (body !== holder) body.delete()
      body = next
    }
  } finally {
    openings.forEach((x) => x.wire.delete())
    pieces.forEach((p) => p.delete())
    down.delete()
    up.delete()
  }
  if (countOf(body, "solid") > countOf(holder, "solid"))
    warnings.push(ta("内止口没有和零件连成一体", "The inner lip didn't join the part"))
  return { body, openings: openings.length }
}
