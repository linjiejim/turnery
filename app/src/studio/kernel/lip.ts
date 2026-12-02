// A lid's inner lip, made by `split`'s `lip`: a ring that runs all the way round the inside of the other part's
// opening at the cut (the cavity's outline, round the screw posts that meet the walls), `fit` in from it and
// `w` thick, `h` into that part; and above the cut a 45° gusset from the opening's outline to the lip's inner
// face, so the lip is one piece with the lid. (A ring `fit` inside the wall above it would touch nothing.)
// The gusset's slope is 40° off the lip's direction and runs right up to the wall: printed upside down, a lid
// has no ledge or strip to bridge; it's short, so on a lid that narrows above the cut it stays inside, and it's
// trimmed to the whole part's outside all the same.
import { basicFaceExtrusion, cast, getOC, makeFace, measureShapeVolumeProperties, Plane, Vector, type Edge, type Face, type Shape3D, type Wire } from "replicad"
import { ta } from "../../lib/agent-lang"
import { InputError } from "./errors"
import { overlapVolume } from "./pieces"
import { countOf, faceProps, facesOf } from "./topo"

type V3 = [number, number, number]
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OC = any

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

/** Whether a closed wire is one circle (a screw hole), by its area against its length. */
function circular(w: Wire, area: number): boolean {
  if (!w.edges.every((e) => e.geomType === "CIRCLE")) return false
  const length = w.edges.reduce((sum, e) => sum + e.length, 0)
  return Math.abs((length * length) / (4 * Math.PI) - area) < 0.01 * area
}

/** The solid inside `body`'s outer skin (its inner voids filled), or null when it has none to tell apart. */
export function filledOutside(body: Shape3D): Shape3D | null {
  const oc: OC = getOC()
  const ex = new oc.TopExp_Explorer(body.wrapped, oc.TopAbs_ShapeEnum.TopAbs_SHELL, oc.TopAbs_ShapeEnum.TopAbs_SHAPE)
  let best: Shape3D | null = null
  let bestVolume = 0
  try {
    for (; ex.More(); ex.Next()) {
      const make = new oc.BRepBuilderAPI_MakeSolid(oc.TopoDS.Shell(ex.Current()))
      try {
        if (!make.IsDone()) continue
        const solid = cast(make.Solid()) as Shape3D
        const v = Math.abs(measureShapeVolumeProperties(solid).volume)
        if (v > bestVolume) {
          best?.delete()
          best = solid
          bestVolume = v
        } else solid.delete()
      } finally {
        make.delete()
      }
    }
  } finally {
    ex.delete()
  }
  if (best && measureShapeVolumeProperties(best).volume < 0) {
    const flipped = cast(best.wrapped.Reversed()) as Shape3D
    best.delete()
    best = flipped
  }
  return best
}

/** The face inside a closed planar wire, grown by `d` (null: it won't offset). */
function outset(w: Wire, d: number): Face | null {
  const whole = makeFace(w.clone())
  const area = faceProps(whole).area
  whole.delete()
  for (const s of [1, -1]) {
    let moved: Wire | null = null
    try {
      moved = w.clone().offset2D(s * d)
      const f = makeFace(moved)
      if (faceProps(f).area > area + 1e-9) return f
      f.delete()
    } catch {
      // Not this way.
    } finally {
      moved?.delete()
    }
  }
  return null
}

/** Whether edge `e` stands right over one of `w`'s edges: midpoints, projected along `dir` onto the plane through `origin`. */
function overWire(e: Edge, w: Wire, origin: V3, dir: V3): boolean {
  const m = e.pointAt(0.5)
  const p: V3 = [m.x, m.y, m.z]
  m.delete?.()
  const onCut = sub(p, mul(dir, dot(sub(p, origin), dir)))
  return w.edges.some((x) => {
    const q = x.pointAt(0.5)
    const d = Math.hypot(onCut[0] - q.x, onCut[1] - q.y, onCut[2] - q.z)
    q.delete?.()
    return d < 1e-6
  })
}

/**
 * The lid (`holder`) with its inner lip going into `other` across the cut plane (`origin`, `normal`, pointing
 * from `holder` into `other` as `into`). Throws when the cut shows no opening the lip fits in.
 */
export function addLip(holder: Shape3D, other: Shape3D, otherName: string, whole: Shape3D, origin: V3, into: V3, spec: LipSpec, warnings: string[]): { body: Shape3D; openings: number } {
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
  // Screw holes crossing the cut are holes too. The openings: the biggest hole, and any other big one that isn't
  // a plain circle (two compartments side by side); a round hole next to a cavity is a screw's.
  const biggest = Math.max(0, ...holes.map((x) => x.area))
  const openings = holes.filter((x) => x.area === biggest || (x.area >= 0.1 * biggest && !circular(x.wire, x.area)))
  holes.filter((x) => !openings.includes(x)).forEach((x) => x.wire.delete())
  if (!openings.length)
    throw new InputError(
      ta(
        `切面上「${otherName}」没有开口：内止口是给盒子、外壳这类拆开后有内腔的件用的`,
        `“${otherName}” has no opening at the cut: an inner lip is for boxes and enclosures, parts with a cavity`,
      ),
    )
  // The gusset: from the lip's inner face out to the wall at 40° (steeper than the 45° a printer manages).
  const width = fit + w
  const slope = 40
  const rise = (width / Math.tan((slope * Math.PI) / 180)) * 1.02
  const down = new Vector(mul(into, h))
  const up = new Vector(mul(into, -rise))
  const outside = filledOutside(whole)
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
      // The band reaches a little into the lid's wall (that much is buried once fused), so the slope can run
      // right up to the opening's outline and leave no flat strip.
      const grown = outset(wire, 0.3)
      let gusset = minus(basicFaceExtrusion(grown ?? makeFace(wire.clone()), up), basicFaceExtrusion(inner, up))
      grown?.delete()
      const topOrigin = sub(origin, mul(into, rise))
      const x: V3 = Math.abs(into[2]) < 0.9 ? [into[1], -into[0], 0] : [1, 0, 0]
      const topPlane = new Plane(topOrigin, x, mul(into, -1))
      const innerWire = inner.outerWire()
      const atTop = (e: Edge) => [e.startPoint, e.endPoint].every((p) => Math.abs(dot(sub([p.x, p.y, p.z], topOrigin), into)) < 1e-6)
      try {
        // Across the top, out to the outline (`width`); down the lip's inner face, `rise`: 40° off it.
        const sloped = gusset.chamfer((e: Edge) =>
          atTop(e) && overWire(e, innerWire, origin, into)
            ? // eslint-disable-next-line @typescript-eslint/no-explicit-any
              ({ distances: [width, rise * 0.999], selectedFace: (f: any) => f.inPlane(topPlane) } as any)
            : 0,
        ) as Shape3D
        gusset.delete()
        gusset = sloped
      } catch {
        warnings.push(ta("止口上方连接盖子的那圈没能做成斜面：盖子倒过来打印时那里可能要支撑", "The band joining the lip to the lid couldn't be sloped: printed upside down, the lid may need support there"))
      } finally {
        topPlane.delete()
        innerWire.delete()
      }
      if (outside) {
        const trimmed = gusset.intersect(outside) as Shape3D
        gusset.delete()
        gusset = trimmed
      }
      const collar = gusset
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
    outside?.delete()
    down.delete()
    up.delete()
  }
  if (countOf(body, "solid") > countOf(holder, "solid"))
    warnings.push(ta("内止口没有和零件连成一体", "The inner lip didn't join the part"))
  return { body, openings: openings.length }
}
