// Real thread geometry: ISO metric basic profile (60°), external on a shaft or internal in a bore.
//
// OpenCascade's booleans go wrong when a helical face lies on the cylinder it meets (the tutorial way:
// sweep the groove's profile, cut it from the shaft): the result loses the whole shaft or keeps it whole.
// Where a helical face crosses a cylinder or a plane they are right. So:
//
// 1. A threaded rod: one tooth's axial section (flanks at 30° to the radius, the crest flat) swept along
//    a helix, fused with a core cylinder at the root radius, cut to length by two planes. The tooth reaches
//    a little inside the core, so the core crosses its flanks instead of touching its base; its crest is
//    made by the sweep, not cut by a cylinder. Its sides are a handful of faces whatever the number of
//    turns, and each flank is a straight line swept along a helix, which meshes into a few thousand
//    triangles. The rod's volume is known exactly, so a boolean that came out wrong anyway is caught;
//    then the rod is its cross-section twisted along the axis: no boolean at all, the same shape, but
//    faces curved both ways that mesh into ten times the triangles (with the flanks as many straight
//    chords, a 60 mm jar's thread exported as a 400 MB STL).
// 2. A ring: that rod with a core taken out (external), or a tube with the rod taken out (internal).
//    These booleans don't meet the helical faces.
// 3. The body gives up the same ring-shaped space (plain coaxial cylinders) and takes the ring in, glued
//    on faces that coincide exactly.
import { assembleWire, draw, genericSweep, getOC, makeCompound, makeCylinder, makeHelix, measureShapeVolumeProperties, twistExtrude, type Shape3D } from "replicad"
import { InputError } from "./errors"
import { own } from "./topo"
import { ta } from "../../lib/agent-lang"

type V3 = [number, number, number]

/** Thread depth of the ISO basic profile, as a share of the pitch: 5/8 of the 60° triangle's height. */
export const DEPTH = (5 / 8) * (Math.sqrt(3) / 2)

/** One thread to make: on the cylinder with axis `p` + t·`d`, from `t0` to `t1` along it. */
export type ThreadJob = {
  p: V3
  d: V3
  t0: number
  t1: number
  /** Nominal (major) diameter, and the pitch. */
  major: number
  pitch: number
  internal: boolean
  /** Radial allowance for printing: an external thread made this much thinner, an internal one this much wider. */
  clearance: number
  left: boolean
  /** Radius of the selected cylinder (the shaft's, or the bore's). */
  faceR: number
}

const cyl = (r: number, z0: number, z1: number) => makeCylinder(r, z1 - z0, [0, 0, z0], [0, 0, 1]) as unknown as Shape3D

// The basic profile around the axis: the root flat spans P/4 (90° of a turn), each flank 5P/16 (112.5°),
// the crest P/8 (45°). In a cross-section a flank is a spiral, its radius growing evenly with the angle.
const ROOT_TURN = 1 / 4
const FLANK_TURN = 5 / 16

/** The area of a threaded rod's cross-section (outer radius `R`): its volume per mm of length, exactly. */
function rodArea(R: number, P: number) {
  const r = R - DEPTH * P
  const root = 2 * Math.PI * ROOT_TURN
  const flank = 2 * Math.PI * FLANK_TURN
  return 0.5 * (r * r * root + (2 * flank * (r * r + r * R + R * R)) / 3 + R * R * (2 * Math.PI - root - 2 * flank))
}

/**
 * A threaded rod of outer radius `R` along +Z from 0 to `L`, the groove centred on +X at z = 0: right
 * hand unless `left`. Swept when the kernel gets that right (checked by its volume), else twisted.
 */
function rod(R: number, P: number, L: number, left: boolean): Shape3D {
  const r = swept(R, P, L) ?? twisted(R, P, L)
  if (!left) return r
  // A mirror through a plane holding the axis turns the helix the other way.
  const m = r.mirror("YZ", [0, 0, 0]) as Shape3D
  r.delete()
  return m
}

/** The rod from one tooth swept along a helix; null when the booleans came out wrong. */
function swept(R: number, P: number, L: number): Shape3D | null {
  const rRoot = R - DEPTH * P
  // The tooth in the XZ half-plane: 3P/4 wide at the root (the root flat is the other P/4), P/8 at the
  // crest. Inside the root it goes on by `inside` at the same 30°, still clear of the next turn (< P wide).
  const inside = 0.1 * P
  const wIn = (3 * P) / 4 + 2 * inside * Math.tan(Math.PI / 6)
  const wOut = P / 8
  // Centred on z = P/2 (mod P) where it crosses +X, so the groove is at z = 0; a turn and a half past each
  // end, which the planes then cut off.
  const z0 = -1.5 * P
  const z1 = L + 1.5 * P
  const made: { delete(): void }[] = []
  const keep = <T extends { delete(): void }>(x: T) => (made.push(x), x)
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tooth: any = draw([rRoot - inside, -wIn / 2]).lineTo([R, -wOut / 2]).lineTo([R, wOut / 2]).lineTo([rRoot - inside, wIn / 2]).close()
    const section = keep(tooth.sketchOnPlane("XZ").wire.translate([0, 0, z0]))
    const helix = keep(makeHelix(P, z1 - z0, R, [0, 0, z0], [0, 0, 1]))
    // Frenet's frame along a helix moves with it rigidly: the section keeps its place in the axial plane.
    const coil = keep(genericSweep(section, keep(assembleWire([helix])), { frenet: true }) as Shape3D)
    // The core runs past both ends of the coil: its end planes cutting through the coil's turns is what
    // made the fuse go wrong. The two planes of `length` then cut both at once.
    const whole = keep(bop("fuse", keep(cyl(rRoot, z0 - P, z1 + P)), coil))
    const r = bop("common", whole, keep(cyl(R + 1, 0, L)))
    if (valid(r) && Math.abs(vol(r) - rodArea(R, P) * L) < 1e-4 * rodArea(R, P) * L) return r
    r.delete()
    return null
  } catch {
    return null
  } finally {
    made.forEach((x) => x.delete())
  }
}

/**
 * The rod as its cross-section twisted along the axis, a full turn per pitch: no boolean, so always
 * right, but its faces are curved both ways and mesh into ten times the triangles.
 */
function twisted(R: number, P: number, L: number): Shape3D {
  const rRoot = R - DEPTH * P
  const rad = (turns: number) => 2 * Math.PI * turns
  const at = (r: number, a: number): [number, number] => [r * Math.cos(a), r * Math.sin(a)]
  const a1 = rad(ROOT_TURN / 2)
  const a2 = a1 + rad(FLANK_TURN)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pen: any = draw(at(rRoot, -a1)).threePointsArcTo(at(rRoot, a1), at(rRoot, 0))
  // A flank's spiral as four cubic pieces, each matching the spiral's direction at both ends.
  const flank = (r0: number, r1: number, b0: number, b1: number, n = 4) => {
    const point = (t: number) => at(r0 + t * (r1 - r0), b0 + t * (b1 - b0))
    const slope = (t: number): [number, number] => {
      const r = r0 + t * (r1 - r0)
      const a = b0 + t * (b1 - b0)
      const dr = (r1 - r0) / n
      const da = (b1 - b0) / n
      return [dr * Math.cos(a) - r * da * Math.sin(a), dr * Math.sin(a) + r * da * Math.cos(a)]
    }
    for (let k = 1; k <= n; k++) {
      const p0 = point((k - 1) / n)
      const p1 = point(k / n)
      const d0 = slope((k - 1) / n)
      const d1 = slope(k / n)
      pen = pen.cubicBezierCurveTo(p1, [p0[0] + d0[0] / 3, p0[1] + d0[1] / 3], [p1[0] - d1[0] / 3, p1[1] - d1[1] / 3])
    }
  }
  flank(rRoot, R, a1, a2)
  pen = pen.threePointsArcTo(at(R, 2 * Math.PI - a2), at(R, Math.PI))
  flank(R, rRoot, 2 * Math.PI - a2, 2 * Math.PI - a1)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sk: any = pen.close().sketchOnPlane("XY", [0, 0, 0])
  return twistExtrude(sk.wire, (360 * L) / P, [0, 0, 0], [0, 0, L]) as Shape3D
}

/** OpenCascade's boolean, with the glue option for shapes that only share faces (much faster on these). */
function bop(kind: "cut" | "fuse" | "common", a: Shape3D, b: Shape3D, glue = false): Shape3D {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc: any = getOC()
  const args = new oc.NCollection_List_TopoDS_Shape()
  const tools = new oc.NCollection_List_TopoDS_Shape()
  const op = kind === "cut" ? new oc.BRepAlgoAPI_Cut() : kind === "fuse" ? new oc.BRepAlgoAPI_Fuse() : new oc.BRepAlgoAPI_Common()
  const progress = new oc.Message_ProgressRange()
  try {
    args.Append(a.wrapped)
    tools.Append(b.wrapped)
    op.SetArguments(args)
    op.SetTools(tools)
    if (glue) op.SetGlue(oc.BOPAlgo_GlueEnum.BOPAlgo_GlueShift)
    op.Build(progress)
    if (!op.IsDone()) throw new InputError(ta("螺纹没能并进实体（内核的布尔运算失败）", "Couldn't merge the thread into the solid (the kernel's boolean failed)"))
    return own(op.Shape())
  } finally {
    for (const x of [op, progress, args, tools]) x.delete()
  }
}

function valid(s: Shape3D) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc: any = getOC()
  const a = new oc.BRepCheck_Analyzer(s.wrapped, true)
  try {
    return a.IsValid() as boolean
  } finally {
    a.delete()
  }
}

/** Rotate +Z onto `d`, then move the origin to `at`. */
function place(s: Shape3D, d: V3, at: V3): Shape3D {
  const c: V3 = [-d[1], d[0], 0]
  const sin = Math.hypot(...c)
  let out = s
  if (sin > 1e-9) out = out.rotate((Math.atan2(sin, d[2]) * 180) / Math.PI, [0, 0, 0], [c[0] / sin, c[1] / sin, 0])
  else if (d[2] < 0) out = out.rotate(180, [0, 0, 0], [1, 0, 0])
  return out.translate(at)
}

/**
 * A crest (external) or root (internal) exactly on the selected cylinder is the same surface as the body's
 * face where the thread ends, and OpenCascade's fuse then loses the whole part: move it a tenth of a micron
 * (`sign`: in or out), far below anything a printer or a measurement sees.
 */
function off(r: number, face: number, sign: 1 | -1) {
  return Math.abs(r - face) < 1e-6 ? r + sign * 1e-4 : r
}

/**
 * The ring that carries the thread, along +Z from 0 to L, and the radius of the space the body gives up
 * for it (from `inner` to `outer`): the ring fills that space exactly where it isn't thread or groove.
 */
function ring(job: ThreadJob, L: number): { ring: Shape3D; inner: number; outer: number } {
  const R = job.major / 2
  const P = job.pitch
  const depth = DEPTH * P
  if (!job.internal) {
    const Rt = off(R - job.clearance, job.faceR, -1)
    const core = Rt - depth - 0.25 * P
    if (core <= 0.05 * R) throw new InputError(ta(`螺距 ${P} 对 ⌀${job.major} 太粗了：螺纹会切到轴心`, `Pitch ${P} is too coarse for ⌀${job.major}: the thread would cut into the core`))
    const r = rod(Rt, P, L, job.left)
    const c = cyl(core, -1, L + 1)
    const out = bop("cut", r, c)
    r.delete()
    c.delete()
    return { ring: out, inner: core, outer: R + 0.5 * P }
  }
  const Rs = off(R + job.clearance, job.faceR + depth, 1)
  const outer = Rs + 0.25 * P
  const t = cyl(outer, 0, L)
  const space = rod(Rs, P, L, job.left)
  const out = bop("cut", t, space)
  t.delete()
  space.delete()
  return { ring: out, inner: 0, outer }
}

const vol = (s: Shape3D) => measureShapeVolumeProperties(s).volume
const fmt = (x: number) => String(Math.round(x * 100) / 100)

/** A ring from radius `a` to `b`, 0 to L along +Z. */
function annulus(a: number, b: number, L: number): Shape3D {
  const o = cyl(b, 0, L)
  if (a <= 0) return o
  const i = cyl(a, -1, L + 1)
  const out = bop("cut", o, i)
  o.delete()
  i.delete()
  return out
}

/**
 * The ring the thread replaces has to be solid material in the body, and a shaft's thread needs room
 * around it: else replacing it would add material outside the part (a thin tube's wall grows) or fill a
 * slot across the thread. Refuse instead, saying where.
 */
function checkRoom(body: Shape3D, job: ThreadJob, inner: number, outer: number) {
  const L = job.t1 - job.t0
  const at: V3 = [job.p[0] + job.d[0] * job.t0, job.p[1] + job.d[1] * job.t0, job.p[2] + job.d[2] * job.t0]
  const needed = place(annulus(job.internal ? job.faceR : inner, job.internal ? outer : job.faceR, L), job.d, at)
  try {
    const missing = bop("cut", needed, body)
    const gone = vol(missing)
    missing.delete()
    if (gone > 1e-3 * vol(needed) + 1e-6) {
      throw new InputError(
        job.internal
          ? ta(
              `内螺纹要用到孔外 ⌀${fmt(2 * job.faceR)}–⌀${fmt(2 * outer)} 这一圈，这里的料不完整（孔壁太薄或有缺口，缺 ${fmt(gone)} mm³）：孔周围至少要留 ${fmt(outer - job.faceR)} mm 实心`,
              `The internal thread needs the ring ⌀${fmt(2 * job.faceR)}–⌀${fmt(2 * outer)} around the hole, and the material there is incomplete (the hole wall is too thin or has a gap; ${fmt(gone)} mm³ missing): leave at least ${fmt(outer - job.faceR)} mm solid around the hole`,
            )
          : ta(
              `外螺纹要用到 ⌀${fmt(2 * inner)}–⌀${fmt(2 * job.faceR)} 这一圈，这里的料不完整（轴是空心的、太薄，或有槽，缺 ${fmt(gone)} mm³）`,
              `The external thread needs the ring ⌀${fmt(2 * inner)}–⌀${fmt(2 * job.faceR)}, and the material there is incomplete (the shaft is hollow, too thin, or slotted; ${fmt(gone)} mm³ missing)`,
            ),
      )
    }
  } finally {
    needed.delete()
  }
  if (job.internal) return
  // Around a shaft's thread the groove's cutter reaches out to `outer`: nothing else may be there.
  const around = place(annulus(job.faceR + 1e-3, outer, L), job.d, at)
  try {
    const hit = bop("cut", around, body)
    const extra = vol(around) - vol(hit)
    hit.delete()
    if (extra > 1e-6 + 1e-3 * vol(around))
      throw new InputError(
        ta(
          `外螺纹外面 ${fmt(outer - job.faceR)} mm 以内还有别的料（台阶、凸台，${fmt(extra)} mm³）：用 length + from 只做没挡着的那一段`,
          `There is other material within ${fmt(outer - job.faceR)} mm outside the external thread (a step or a boss, ${fmt(extra)} mm³): use length + from to thread only the unobstructed stretch`,
        ),
      )
  } finally {
    around.delete()
  }
}

/** Put real threads into `body` (each job one cylinder); the same size is built once and copied. */
export function cutThreads(body: Shape3D, jobs: ThreadJob[]): Shape3D {
  const made = new Map<string, { ring: Shape3D; inner: number; outer: number }>()
  const rings: Shape3D[] = []
  const spaces: Shape3D[] = []
  try {
    for (const job of jobs) {
      const L = job.t1 - job.t0
      const key = JSON.stringify([job.major, job.pitch, job.internal, job.clearance, job.left, Math.round(L * 1e6)])
      let r = made.get(key)
      if (!r) made.set(key, (r = ring(job, L)))
      checkRoom(body, job, r.inner, r.outer)
      const at: V3 = [job.p[0] + job.d[0] * job.t0, job.p[1] + job.d[1] * job.t0, job.p[2] + job.d[2] * job.t0]
      rings.push(place(r.ring.clone(), job.d, at))
      const space = r.inner > 0 ? bop("cut", cyl(r.outer, 0, L), cyl(r.inner, -1, L + 1)) : cyl(r.outer, 0, L)
      spaces.push(place(space, job.d, at))
    }
    const space = spaces.length === 1 ? spaces[0] : (makeCompound(spaces) as unknown as Shape3D)
    const tool = rings.length === 1 ? rings[0] : (makeCompound(rings) as unknown as Shape3D)
    const cleared = bop("cut", body, space)
    const out = bop("fuse", cleared, tool, true)
    cleared.delete()
    if (space !== spaces[0]) space.delete()
    if (tool !== rings[0]) tool.delete()
    if (!valid(out)) {
      out.delete()
      throw new InputError(ta("螺纹并进实体后形状不完整（内核的布尔运算没算对）：换一个长度、螺距或间隙试试", "The shape is incomplete after merging the thread (the kernel's boolean went wrong): try another length, pitch or clearance"))
    }
    return out
  } finally {
    for (const r of made.values()) r.ring.delete()
    rings.forEach((x) => x.delete())
    spaces.forEach((x) => x.delete())
  }
}
