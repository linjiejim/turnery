// A lid's inner lip, made by `split`'s `lip`: a ring that runs all the way round the inside of the other part's
// opening at the cut (the cavity's outline, round the screw posts that meet the walls), `fit` in from it and
// `w` thick, `h` into that part; and above the cut a band from the opening's outline to the lip's inner face, so
// the lip is one piece with the lid. (A ring `fit` inside the wall above it would touch nothing.)
// The band's inner face slopes 40° off the lip's direction right up to the wall: printed upside down, a lid has
// no ledge or strip to bridge. Whatever of the band would stand outside the part (a lid that narrows above the
// cut) is left off; that goes by what touches the lip, not by a sealed outside, so a vented box keeps its band.
import { booleanSolid } from "./boolean"
import { basicFaceExtrusion, drawRectangle, makeCompound, makeFace, measureShapeVolumeProperties, Plane, Vector, type Edge, type Face, type Shape3D, type Sketch, type Wire } from "replicad"
import { ta } from "../../lib/agent-lang"
import { InputError } from "./errors"
import { overlapVolume } from "./pieces"
import { closest, TOUCH } from "./proximity"
import { countOf, faceProps, facesOf, normalOf, solidsOf } from "./topo"

type V3 = [number, number, number]

export type LipSpec = { w: number; h: number; fit: number; chamfer: number }

const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const fmt = (x: number) => String(Math.round(x * 100) / 100)

/** `a` without `b`; both are used up. */
function minus(a: Shape3D, b: Shape3D): Shape3D {
  const out = booleanSolid("cut", a, b)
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

/** Round holes up to this across are a screw's or a pin's (an M5 heat-set insert is ⌀6.4, an M6 clearance hole ⌀6.6). */
const SCREW_D = 8

/** Whether a closed wire is a screw or pin hole: one circle (by its area against its length), no wider than SCREW_D. */
function screwHole(w: Wire, area: number): boolean {
  if (area > Math.PI * (SCREW_D / 2) ** 2 || !w.edges.every((e) => e.geomType === "CIRCLE")) return false
  const length = w.edges.reduce((sum, e) => sum + e.length, 0)
  return Math.abs((length * length) / (4 * Math.PI) - area) < 0.01 * area
}

/** Whether a hole runs straight through to the outside one way or the other: a bore or a pass-through, not a compartment. */
function throughHole(w: Wire, whole: Shape3D, into: V3, reach: number): boolean {
  for (const s of [1, -1]) {
    const face = makeFace(w.clone())
    const v = new Vector(mul(into, s * reach))
    const prism = basicFaceExtrusion(face, v)
    face.delete()
    v.delete()
    const hit = overlapVolume(prism, whole)
    prism.delete()
    if (hit < 1e-3) return true
  }
  return false
}

/** A plane through `origin` facing along `n`, with some x direction square to it. */
function planeAt(origin: V3, n: V3): Plane {
  const x: V3 = Math.abs(n[2]) < 0.9 ? [n[1], -n[0], 0] : [1, 0, 0]
  return new Plane(origin, x, n)
}

/** The solids of a shape bigger than a crumb; the shape is used up. */
function chunks(shape: Shape3D): Shape3D[] {
  const out = solidsOf(shape).filter((s) => {
    const keep = measureShapeVolumeProperties(s).volume > 1e-3
    if (!keep) s.delete()
    return keep
  })
  shape.delete()
  return out
}

/**
 * Whether the band, where it fills space in the lid's wall just outside the opening, closes off a way out: a side
 * vent just above the cut. Space in the wall that's walled in (the room a base-only screw post leaves) is fine.
 */
function blocksSideOpening(band: Shape3D[], wire: Wire, grown: Face, whole: Shape3D, origin: V3, up: Vector, reach: number): boolean {
  const zone = minus(basicFaceExtrusion(grown, up), basicFaceExtrusion(makeFace(wire.clone()), up))
  const inWall = band.flatMap((b) => chunks(booleanSolid("intersect", b, zone)))
  zone.delete()
  if (!inWall.length) return false
  // Round the outside of the zone, at the band's height: the air round the part (the biggest piece) and anything walled in.
  const plane = planeAt(origin, [-up.x, -up.y, -up.z].map((c) => c / up.Length) as V3)
  const sheet = drawRectangle(4 * reach, 4 * reach).sketchOnPlane(plane) as Sketch
  const big = sheet.face()
  const slab = minus(minus(basicFaceExtrusion(big, up), basicFaceExtrusion(grown, up)), whole.clone())
  big.delete()
  sheet.delete()
  plane.delete()
  const around = chunks(slab)
  const size = (x: Shape3D) => {
    const b = x.boundingBox
    const d = Math.hypot(b.width, b.height, b.depth)
    b.delete()
    return d
  }
  const air = around.reduce<Shape3D | null>((best, x) => (!best || size(x) > size(best) ? x : best), null)
  const blocked = !!air && inWall.some((x) => (closest(x, air)?.d ?? Infinity) < TOUCH)
  inWall.forEach((x) => x.delete())
  around.forEach((x) => x.delete())
  return blocked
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
    return Math.abs(dot(normalOf(f), into)) > 0.999 && Math.abs(dot(sub(center, origin), into)) < 1e-6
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
  // Screw holes crossing the cut are holes too. The openings: the biggest hole, and any other big one that isn't a
  // screw's or a pin's (small and round) and doesn't run straight out of the part (a bore): compartments, round or not.
  const bb = whole.boundingBox
  const reach = Math.hypot(bb.width, bb.height, bb.depth) + Math.hypot(...sub(bb.center as V3, origin))
  bb.delete()
  const biggest = Math.max(0, ...holes.map((x) => x.area))
  const openings = holes.filter(
    (x) => x.area === biggest || (x.area >= 0.1 * biggest && !screwHole(x.wire, x.area) && !throughHole(x.wire, whole, into, reach)),
  )
  holes.filter((x) => !openings.includes(x)).forEach((x) => x.wire.delete())
  if (!openings.length)
    throw new InputError(
      ta(
        `切面上「${otherName}」没有开口：内止口是给盒子、外壳这类拆开后有内腔的件用的；开口要被墙整圈围住，穿过切面的侧壁开口（USB 口之类）放到拆件之后再开`,
        `“${otherName}” has no opening at the cut: an inner lip is for boxes and enclosures, parts with a cavity. The opening has to be walled all round: cut side openings that cross the parting plane (a USB port, say) after the split`,
      ),
    )
  // The gusset: from the lip's inner face out to the wall at 40° (steeper than the 45° a printer manages).
  const width = fit + w
  const slope = 40
  const rise = (width / Math.tan((slope * Math.PI) / 180)) * 1.02
  const down = new Vector(mul(into, h))
  const up = new Vector(mul(into, -rise))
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
      const grown = outset(wire, 0.3) ?? makeFace(wire.clone())
      let gusset = minus(basicFaceExtrusion(grown, up), basicFaceExtrusion(inner, up))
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
      // Of the band, what's outside the part is the bit in the cavity, which touches the lip, and whatever pokes
      // out through a lid that narrows above the cut, which doesn't: that goes.
      const stray = booleanSolid("cut", gusset, whole)
      const kept: Shape3D[] = []
      const loose = solidsOf(stray).filter((s) => {
        const c = closest(s, ring)
        if (c && c.d < TOUCH) kept.push(s)
        return !(c && c.d < TOUCH)
      })
      stray.delete()
      if (blocksSideOpening(kept, wire, grown, whole, origin, up, reach))
        warnings.push(
          ta(
            `止口上方连到盖子内壁的那圈（离切面 ${fmt(rise)} 以内）挡住了盖子侧壁上的开口：把开口挪到离切面 ${fmt(rise)} 以上，或者拆件之后再开、连那圈一起切穿`,
            `The band joining the lip to the lid (up to ${fmt(rise)} from the cut) closes off an opening in the lid's side wall: move the opening more than ${fmt(rise)} from the cut, or cut it after the split, through the band as well`,
          ),
        )
      kept.forEach((s) => s.delete())
      grown.delete()
      if (loose.length) {
        const away = makeCompound(loose) as Shape3D
        const trimmed = booleanSolid("cut", gusset, away)
        loose.forEach((s) => s.delete())
        away.delete()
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
      const withRing = booleanSolid("add", body, ring)
      const next = booleanSolid("add", withRing, collar)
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
