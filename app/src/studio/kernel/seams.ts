// Assembly and multi-part seam analysis: inspects how pairs of adjacent parts
// meet in 3D B-rep geometry — distinguishing unstructured plain butt joints from
// stepped lip-and-groove / rabbet joints, coaxial spigots / locating pins, and
// angled interlocks — and measures fit clearances, axial relief, aligned holes,
// bridging fasteners, and exterior seam edge treatment.
import { getOC, type AnyShape, type Face, type Shape3D } from "replicad"
import { agentLang, ta } from "../../lib/agent-lang"
import type { Check } from "../dsl"
import { openShapes, overlapVolume, Pieces, TooComplex } from "./pieces"
import { closest, TOUCH } from "./proximity"
import { disposeInfos, faceInfos, type FaceInfo } from "./select"
import { coneOf } from "./cone"
import { countOf, faceProps, normalOf } from "./topo"
import { unclosed } from "./words"

type V3 = [number, number, number]
type Box = [V3, V3]
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OC = any

/** Default max distance (mm) across which opposing faces count as part of the same seam interface. */
export const DEFAULT_SEAM_REACH = 0.6
/** Maximum faces per part for detailed face-by-face seam analysis (protects against huge vendor STEP boards). */
const MAX_PART_FACES = 400
/** Maximum exact closest() face-pair queries per part pair. */
const MAX_CLOSEST_PAIRS = 400
/** Maximum exact 2D projected overlap area queries per part pair. */
const MAX_OVERLAP_CHECKS = 80
/** Minimum projected overlap area (mm²) for two opposing planar faces to count as face-to-face mating (not edge-kissing). */
const MIN_MATE_AREA = 0.05
/** Minimum axial overlap (mm) for a male/female cylindrical engagement to count as locating. */
const MIN_CYL_ENGAGE = 0.25
/** Clearance below this (mm) is treated as nominal zero clearance (binding risk on printed/molded parts). */
const ZERO_CLEARANCE = 0.01

const fmt = (x: number) => String(Math.round(x * 100) / 100)
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
const unit = (a: V3): V3 => {
  const l = len(a)
  return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]
}

function boxGap(a: Box, b: Box): number {
  let s = 0
  for (let k = 0; k < 3; k++) {
    const d = Math.max(a[0][k] - b[1][k], b[0][k] - a[1][k], 0)
    s += d * d
  }
  return Math.sqrt(s)
}

function boxCorners(b: Box): V3[] {
  const out: V3[] = []
  for (const x of [b[0][0], b[1][0]]) for (const y of [b[0][1], b[1][1]]) for (const z of [b[0][2], b[1][2]]) out.push([x, y, z])
  return out
}

function basisFor(n: V3): [V3, V3] {
  const ref: V3 = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
  const t1 = unit(cross(n, ref))
  const t2 = cross(n, t1)
  return [t1, t2]
}

function axisLabel(n: V3): string {
  const abs = n.map(Math.abs)
  if (abs[2] > 0.985) return "Z"
  if (abs[0] > 0.985) return "X"
  if (abs[1] > 0.985) return "Y"
  return `(${n.map(fmt).join(", ")})`
}

/** The seating plane `dot(p, n) = pos` as a coordinate where n is along an axis (n = -Z at pos -10 is Z=10). */
function planeLabel(n: V3, pos: number): string {
  const k = [0, 1, 2].find((i) => Math.abs(n[i]) > 1 - 1e-6)
  return k === undefined ? `(${n.map(fmt).join(", ")})=${fmt(pos)}` : `${"XYZ"[k]}=${fmt(pos * Math.sign(n[k]))}`
}

export type SeamPart = {
  name: string
  body: Shape3D
  /** Standard hardware (screw, nut, washer, heat-set insert): not flagged for missing housing lips. */
  standard?: boolean
  /** Screw or heat-set insert that intentionally bites into its tap/insert hole (overlap with its host is expected). */
  bites?: boolean
}

export type SeamKind = "overlap" | "floating" | "butt" | "stepped" | "coaxial" | "interlock"
export type LateralConstraint = "full" | "axis" | "side" | "none"
export type EdgeTreatment = "shadow_chamfer" | "stepped_reveal" | "flush_sharp" | "unknown"
export type SeamIssueKind = "overlap" | "floating" | "plain_butt" | "butt_fasteners_only" | "zero_clearance" | "double_seat" | "partial_constraint" | "flush_sharp" | "too_complex" | "open_shell"

export type SeamIssue = {
  kind: SeamIssueKind
  severity: "error" | "warning" | "info"
  message: string
  suggestion?: string
}

export type SeamReport = {
  a: string
  b: string
  /** True when either part is standard hardware (fastener, washer, nut, insert). */
  hardware: boolean
  kind: SeamKind
  gap: number
  overlap: number
  seatingNormal: V3 | null
  seatingPos: number | null
  seatingArea: number
  lateralConstraint: LateralConstraint
  rotationLocked: boolean
  /** Minimum measured clearance (mm) on lateral planar registration walls (null if none). */
  lateralClearance: number | null
  /** Minimum measured axial clearance (mm) on stepped/lip tip faces parallel to the seating plane (null if none). */
  axialRelief: number | null
  /** True when both the primary seating plane and a stepped parallel plane touch at 0 mm (over-constrained). */
  doubleSeated: boolean
  /** Distinct coaxial male-in-female cylindrical engagements (pins, spigots, bosses). */
  cylinders: number
  /** Minimum measured radial clearance (mm) on coaxial cylindrical engagements (null if none). */
  radialClearance: number | null
  /** Maximum axial engagement depth (mm) of coaxial cylindrical engagements. */
  engageDepth: number
  /** Distinct coaxial female-to-female aligned hole pairs spanning the seam. */
  alignedHoles: number
  /** Other parts (e.g. screws or dowel pins) coaxially engaging both parts across the seam. */
  bridgedBy: string[]
  /** Number of opposing oblique/angled mating face pairs (dovetails, tapers, snap ramps). */
  angledCount: number
  /** Minimum gap (mm) between angled planar mating faces (dovetail flanks, ramps); null if none. */
  angledClearance: number | null
  /** Minimum gap (mm) between a taper pin and its seat; null if none. Seats are meant to touch: only an explicit min_clearance applies. */
  coneClearance: number | null
  edgeTreatment: EdgeTreatment
  issues: SeamIssue[]
  /** OpenCascade face hashes involved in the seam (for 3D highlighting). */
  faces: number[]
  tooComplex?: boolean
  /** Parts of the pair whose open faces leave it unsaid whether the two intersect (`overlap` is 0 then). */
  open?: string[]
  capped?: boolean
}

type CylGeo = { a: V3; d: V3; r: number; convex: boolean; tMin: number; tMax: number }
type ConeGeo = { a: V3; d: V3; semiAngle: number; convex: boolean; t0: number; t1: number; r0: number; r1: number }
type IndexedFace = {
  info: FaceInfo
  box: Box
  cyl: CylGeo | null
  cone: ConeGeo | null
}

type PartIndex = {
  part: SeamPart
  box: Box
  faces: IndexedFace[]
  tooComplex: boolean
}

/** Extract analytic cylinder axis, radius, convexity (male=true, female=false), and axial interval. */
function readCylinder(f: FaceInfo, box: Box): CylGeo | null {
  if (f.kind !== "cylinder") return null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ad: any = (f.face as any)._geomAdaptor()
  try {
    const c = ad.Cylinder()
    const ax = c.Axis()
    const loc = ax.Location()
    const dir = ax.Direction()
    const a: V3 = [loc.X(), loc.Y(), loc.Z()]
    const d = unit([dir.X(), dir.Y(), dir.Z()])
    const r: number = c.Radius()
    const base = dot(a, d)
    // Along the axis the face runs over its own v range (v is the distance along the axis from `a`): exact,
    // where the world box projected on a tilted axis claims far more (9.9 mm of a pin 0.3 mm short of its collar).
    const { uMin, uMax, vMin, vMax } = f.face.UVBounds
    const bounded = (x: number) => Number.isFinite(x) && Math.abs(x) < 1e6
    let tMin: number
    let tMax: number
    if (bounded(vMin) && bounded(vMax)) {
      tMin = base + Math.min(vMin, vMax)
      tMax = base + Math.max(vMin, vMax)
    } else {
      tMin = Infinity
      tMax = -Infinity
      for (const corner of boxCorners(box)) {
        const t = dot(corner, d)
        if (t < tMin) tMin = t
        if (t > tMax) tMax = t
      }
    }
    const uMid = bounded(uMin) && bounded(uMax) ? (uMin + uMax) / 2 : 0
    const vMid = (tMin + tMax) / 2 - base
    let convex = true
    const pt = ad.Value(uMid, vMid)
    try {
      const p: V3 = [pt.X(), pt.Y(), pt.Z()]
      const diff = sub(p, a)
      const rad = sub(diff, mul(d, dot(diff, d)))
      convex = dot(normalOf(f.face, p), rad) > 0
    } finally {
      pt.delete?.()
    }
    return { a, d, r, convex, tMin, tMax }
  } catch {
    return null
  } finally {
    ad.delete?.()
  }
}

/** A cone's axis, half-angle (cone.ts), and convexity: male (a taper pin) or female (its socket). */
function readCone(f: FaceInfo): ConeGeo | null {
  if (f.kind !== "cone") return null
  const c = coneOf(f.face)
  if (!c) return null
  try {
    const diff = sub(c.mid, c.a)
    const rad = sub(diff, mul(c.d, dot(diff, c.d)))
    return { a: c.a, d: c.d, semiAngle: c.semiAngle, convex: dot(normalOf(f.face, c.mid), rad) > 0, t0: c.t0, t1: c.t1, r0: c.r0, r1: c.r1 }
  } catch {
    return null
  }
}

function indexPart(part: SeamPart): PartIndex {
  const box = part.body.boundingBox.bounds as Box
  // Counted before listed: a vendor's board model has thousands of faces, each a surface integral to list.
  if (countOf(part.body, "face") > MAX_PART_FACES) return { part, box, faces: [], tooComplex: true }
  const raw = faceInfos(part.body, [])
  const faces: IndexedFace[] = raw.map((info) => {
    const fbox = info.face.boundingBox.bounds as Box
    return {
      info,
      box: fbox,
      cyl: info.kind === "cylinder" ? readCylinder(info, fbox) : null,
      cone: info.kind === "cone" ? readCone(info) : null,
    }
  })
  return { part, box, faces, tooComplex: false }
}

function disposeIndex(idx: PartIndex) {
  disposeInfos(idx.faces.map((f) => f.info))
}

/** 2D bounding-box overlap widths along two tangent vectors (t1, t2). */
function tangentBoxOverlap(a: Box, b: Box, t1: V3, t2: V3): [number, number] {
  const span = (box: Box, axis: V3): [number, number] => {
    let lo = Infinity
    let hi = -Infinity
    for (const c of boxCorners(box)) {
      const v = dot(c, axis)
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
    return [lo, hi]
  }
  const [au0, au1] = span(a, t1)
  const [bu0, bu1] = span(b, t1)
  const [av0, av1] = span(a, t2)
  const [bv0, bv1] = span(b, t2)
  return [Math.min(au1, bu1) - Math.max(au0, bu0), Math.min(av1, bv1) - Math.max(av0, bv0)]
}

/**
 * Exact overlapping area (mm²) of two opposing planar faces after translating `faceB` along `-normalA`
 * by `shift` so they lie on the same plane. Eliminates edge-only and corner-only contacts.
 */
function projectedOverlapArea(faceA: Face, faceB: Face, normalA: V3, shift: number): number {
  const oc: OC = getOC()
  let moved: Face | null = null
  let common: OC = null
  try {
    let bWrapped = faceB.wrapped
    if (Math.abs(shift) > 1e-6) {
      moved = faceB.clone().translate(-normalA[0] * shift, -normalA[1] * shift, -normalA[2] * shift) as Face
      bWrapped = moved.wrapped
    }
    common = new oc.BRepAlgoAPI_Common(faceA.wrapped, bWrapped)
    if (!common.IsDone()) common.Build()
    if (!common.IsDone()) return 0
    const res = common.Shape()
    try {
      const { area } = faceProps({ wrapped: res })
      return Number.isFinite(area) ? area : 0
    } finally {
      res.delete()
    }
  } catch {
    return 0
  } finally {
    common?.delete()
    moved?.delete()
  }
}

type PlanarMate = {
  fa: IndexedFace
  fb: IndexedFace
  normal: V3
  gap: number
  planePos: number
  area: number
  contact: boolean
}

type CylEngage = {
  a: V3
  d: V3
  rMale: number
  rFemale: number
  clearance: number
  engageLen: number
  faces: number[]
}

type HolePair = {
  a: V3
  d: V3
  rA: number
  rB: number
  faces: number[]
}

/** Distance between two parallel lines (a1 + t*d) and (a2 + s*d), `d` unit. */
function parallelAxisGap(a1: V3, a2: V3, d: V3): number {
  return len(cross(sub(a2, a1), d))
}

/**
 * Where cylinder `c` starts and ends along direction `d`: its axis' two end points projected on d. (Its own
 * tMin/tMax run along its own axis; for a slightly tilted one they drift with the distance from the origin.)
 */
function spanOn(c: CylGeo, d: V3): [number, number] {
  const base = dot(c.a, c.d)
  const p0 = dot(add(c.a, mul(c.d, c.tMin - base)), d)
  const p1 = dot(add(c.a, mul(c.d, c.tMax - base)), d)
  return p0 <= p1 ? [p0, p1] : [p1, p0]
}

/** Whether two faces' closest points look at each other across free space (each normal toward the other). */
function facesAcross(a: Face, b: Face, [pa, pb]: [V3, V3]): boolean {
  const u = unit(sub(pb, pa))
  return dot(normalOf(a, pa), u) > 0.5 && dot(normalOf(b, pb), u) < -0.5
}

/** How far cylinder b's axis is from cylinder a's at axial place `t` along a's axis. */
function axisDistanceAt(a: CylGeo, b: CylGeo, t: number): number {
  const p = add(a.a, mul(a.d, t - dot(a.a, a.d)))
  return len(cross(sub(p, b.a), b.d))
}

/**
 * The gap between a taper pin and its seat, when they're one fit: on one axis, the same angle, overlapping
 * at least MIN_CYL_ENGAGE along it, and their surfaces within `reach` there (else null).
 */
function coneGap(a: ConeGeo, b: ConeGeo, reach: number): number | null {
  if (Math.abs(dot(a.d, b.d)) < 0.995 || Math.abs(a.semiAngle - b.semiAngle) > 0.08 || parallelAxisGap(a.a, b.a, a.d) > reach + 0.2) return null
  // b's ends along a's axis.
  const s = dot(a.d, b.d) >= 0 ? 1 : -1
  const ends = [{ t: s * b.t0, r: b.r0 }, { t: s * b.t1, r: b.r1 }].sort((x, y) => x.t - y.t)
  const own = [{ t: a.t0, r: a.r0 }, { t: a.t1, r: a.r1 }].sort((x, y) => x.t - y.t)
  const lo = Math.max(own[0].t, ends[0].t)
  const hi = Math.min(own[1].t, ends[1].t)
  if (hi - lo < MIN_CYL_ENGAGE) return null
  const at = (e: { t: number; r: number }[], t: number) => e[0].r + ((e[1].r - e[0].r) * (t - e[0].t)) / (e[1].t - e[0].t || 1)
  // Radial difference across the slant: the distance between the surfaces. It changes linearly when the two
  // angles differ a little, so the tightest place is one end of the engagement.
  // The two axes' distance at the same place (a tilted pin is off its seat's axis more at one end).
  const across = (t: number) => {
    const [male, female] = a.convex ? [at(own, t), at(ends, t)] : [at(ends, t), at(own, t)]
    const p = add(a.a, mul(a.d, t - dot(a.a, a.d)))
    return (female - male) * Math.cos(a.semiAngle) - len(cross(sub(p, b.a), b.d))
  }
  const gap = Math.min(across(lo), across(hi))
  return gap >= -0.02 && gap <= reach ? Math.max(0, gap) : null
}

/** Deduplicate coaxial cylindrical hits into distinct axis groups. */
function groupByAxis<T extends { a: V3; d: V3 }>(items: T[], merge: (existing: T, next: T) => void): T[] {
  const out: T[] = []
  for (const item of items) {
    const hit = out.find((g) => Math.abs(dot(g.d, item.d)) > 0.995 && parallelAxisGap(g.a, item.a, g.d) < 0.15)
    if (hit) merge(hit, item)
    else out.push({ ...item })
  }
  return out
}

/**
 * Determine whether a set of blocked 2D lateral unit vectors in the seam plane locks all 2D translation
 * (positive hull covers R²), one bidirectional axis, or only one side.
 */
function classifyLateralDirs(normals: V3[], n0: V3): { constraint: LateralConstraint; rotationLocked: boolean } {
  if (!normals.length) return { constraint: "none", rotationLocked: false }
  const [t1, t2] = basisFor(n0)
  const dirs: V3[] = []
  const angles: number[] = []
  for (const n of normals) {
    const proj = sub(n, mul(n0, dot(n, n0)))
    const l = len(proj)
    if (l < 1e-6) continue
    const w = mul(proj, 1 / l)
    if (dirs.some((d) => dot(d, w) > 0.985)) continue
    dirs.push(w)
    let ang = Math.atan2(dot(w, t2), dot(w, t1))
    if (ang < 0) ang += 2 * Math.PI
    angles.push(ang)
  }
  if (!angles.length) return { constraint: "none", rotationLocked: false }
  angles.sort((a, b) => a - b)
  let maxGap = 2 * Math.PI - (angles[angles.length - 1] - angles[0])
  for (let i = 1; i < angles.length; i++) maxGap = Math.max(maxGap, angles[i] - angles[i - 1])
  if (maxGap < Math.PI - 0.05) {
    // 3+ non-collinear positive-spanning planar walls lock both XY translation and in-plane rotation.
    return { constraint: "full", rotationLocked: true }
  }
  for (let i = 0; i < dirs.length; i++) {
    for (let j = i + 1; j < dirs.length; j++) {
      if (dot(dirs[i], dirs[j]) < -0.95) {
        // Two parallel opposing walls (a channel/rail): locks 1 axis and prevents in-plane twist.
        return { constraint: "axis", rotationLocked: true }
      }
    }
  }
  return { constraint: "side", rotationLocked: false }
}

/**
 * Inspect exterior faces adjacent to the primary seating plane `dot(p, n0) = h0` to detect whether
 * the visible seam has a shadow-line chamfer/groove, a designed step, or flush sharp edges.
 */
function detectEdgeTreatment(A: PartIndex, B: PartIndex, n0: V3, h0: number, matedHashes: Set<number>): EdgeTreatment {
  const touchesSeam = (box: Box) => {
    let lo = Infinity
    let hi = -Infinity
    for (const c of boxCorners(box)) {
      const v = dot(c, n0)
      if (v < lo) lo = v
      if (v > hi) hi = v
    }
    return { lo, hi, span: hi - lo, near: lo <= h0 + 0.15 && hi >= h0 - 0.15 }
  }

  // 1. Check for chamfer / bevel / V-groove faces along the seam plane (normal 20°–70° from n0, small strip).
  let bevelA = false
  let bevelB = false
  const checkBevel = (faces: IndexedFace[]) => {
    for (const f of faces) {
      if (matedHashes.has(f.info.face.hashCode)) continue
      if (f.info.kind !== "plane" || !f.info.normal) continue
      const c = Math.abs(dot(f.info.normal, n0))
      if (c < 0.34 || c > 0.94) continue
      const t = touchesSeam(f.box)
      if (t.near && t.span <= 3.5) return true
    }
    return false
  }
  bevelA = checkBevel(A.faces)
  bevelB = checkBevel(B.faces)
  if (bevelA && bevelB) return "shadow_chamfer"

  // 2. Compare exterior side walls of A and B meeting the seam plane with matching outward normals.
  const outerWalls = (faces: IndexedFace[]) =>
    faces.filter((f) => {
      if (matedHashes.has(f.info.face.hashCode)) return false
      if (f.info.kind !== "plane" || !f.info.normal) return false
      if (Math.abs(dot(f.info.normal, n0)) > 0.15) return false
      return touchesSeam(f.box).near
    })
  const wallsA = outerWalls(A.faces)
  const wallsB = outerWalls(B.faces)
  if (!wallsA.length || !wallsB.length) return bevelA || bevelB ? "shadow_chamfer" : "unknown"

  // For each exterior normal direction shared by A and B, compare their outermost wall positions.
  const dirs: V3[] = []
  for (const w of wallsA) {
    const n = w.info.normal!
    if (!dirs.some((d) => dot(d, n) > 0.985)) dirs.push(n)
  }
  let flushCount = 0
  let stepCount = 0
  for (const dir of dirs) {
    const maxA = wallsA.filter((w) => dot(w.info.normal!, dir) > 0.985).reduce((m, w) => Math.max(m, dot(w.info.center, dir)), -Infinity)
    const maxB = wallsB.filter((w) => dot(w.info.normal!, dir) > 0.985).reduce((m, w) => Math.max(m, dot(w.info.center, dir)), -Infinity)
    if (!Number.isFinite(maxA) || !Number.isFinite(maxB)) continue
    const diff = Math.abs(maxA - maxB)
    if (diff <= 0.05) flushCount++
    else if (diff >= 0.08 && diff <= 2.5) stepCount++
  }
  if (bevelA || bevelB) return "shadow_chamfer"
  if (stepCount > 0 && stepCount >= flushCount) return "stepped_reveal"
  if (flushCount > 0) return "flush_sharp"
  return "unknown"
}

/** Whether a fastener's shank stands in a hole of the host: coaxial, reaching into it along the axis, about as wide (± reach). */
function inHole(fastener: PartIndex, host: PartIndex, reach: number): boolean {
  return fastener.faces.some((m) => {
    const c = m.cyl
    if (!c?.convex) return false
    return host.faces.some((h) => {
      // The shank in a tap hole, an insert's wall in its hole: about as wide (a screw's head over a hole isn't).
      if (!h.cyl || h.cyl.convex || Math.abs(dot(c.d, h.cyl.d)) < 0.995 || parallelAxisGap(c.a, h.cyl.a, c.d) > 0.3 || Math.abs(h.cyl.r - c.r) > reach) return false
      // Any way into the hole is a bite (a screw just started counts); MIN_CYL_ENGAGE is for locating.
      const [lo, hi] = spanOn(h.cyl, c.d)
      return Math.min(c.tMax, hi) - Math.max(c.tMin, lo) > 1e-3
    })
  })
}

/** Check whether part `C` coaxially engages cylindrical faces on both `A` and `B` (e.g. screw or dowel pin). */
function findBridges(A: PartIndex, B: PartIndex, all: PartIndex[], reach: number): string[] {
  const bridges: string[] = []
  for (const C of all) {
    if (C === A || C === B || C.tooComplex) continue
    if (boxGap(C.box, A.box) > reach || boxGap(C.box, B.box) > reach) continue
    const maleC = C.faces.filter((f) => f.cyl?.convex)
    if (!maleC.length) continue
    const engages = (target: PartIndex) =>
      maleC.some((mc) =>
        target.faces.some((tf) => {
          if (!tf.cyl || tf.cyl.convex) return false
          if (Math.abs(dot(mc.cyl!.d, tf.cyl.d)) < 0.99) return false
          if (parallelAxisGap(mc.cyl!.a, tf.cyl.a, mc.cyl!.d) > reach + 0.3) return false
          const dr = tf.cyl.r - mc.cyl!.r
          if (dr < -0.5 || dr > reach + 0.6) return false
          const [tMin, tMax] = spanOn(tf.cyl, mc.cyl!.d)
          const overlap = Math.min(mc.cyl!.tMax, tMax) - Math.max(mc.cyl!.tMin, tMin)
          return overlap > MIN_CYL_ENGAGE
        }),
      )
    if (engages(A) && engages(B)) bridges.push(C.part.name)
  }
  return bridges
}

function analyzePair(A: PartIndex, B: PartIndex, all: PartIndex[], reach: number, pieces: Pieces): SeamReport | null {
  if (boxGap(A.box, B.box) > reach) return null
  const hardware = Boolean(A.part.standard || B.part.standard)

  const base = (): SeamReport => ({
    a: A.part.name,
    b: B.part.name,
    hardware,
    kind: "floating",
    gap: 0,
    overlap: 0,
    seatingNormal: null,
    seatingPos: null,
    seatingArea: 0,
    lateralConstraint: "none",
    rotationLocked: false,
    lateralClearance: null,
    axialRelief: null,
    doubleSeated: false,
    cylinders: 0,
    radialClearance: null,
    engageDepth: 0,
    alignedHoles: 0,
    bridgedBy: [],
    angledCount: 0,
    angledClearance: null,
    coneClearance: null,
    edgeTreatment: "unknown",
    issues: [],
    faces: [],
  })

  // A part too complex to read face by face isn't measured either: the exact distance to it took 98 of 112 s
  // over an assembly with a few vendor models (analyzeSeams lists these parts instead).
  if (A.tooComplex || B.tooComplex) {
    const r = base()
    r.tooComplex = true
    r.issues.push({
      kind: "too_complex",
      severity: "info",
      message: ta(`面数超过 ${MAX_PART_FACES}，没有逐面分析`, `Over ${MAX_PART_FACES} faces; not analyzed face by face`),
    })
    return r
  }

  // 1. Interference: only the intersection volume. The exact distance between two whole parts costs far more
  // (65 of 70 s over a 46-part assembly), and the faces below tell what it would (whether they touch, how far
  // apart the facing ones are).
  let overlap: number
  try {
    overlap = overlapVolume(A.part.body, B.part.body, pieces)
  } catch (e) {
    if (e instanceof TooComplex) {
      const r = base()
      r.tooComplex = true
      r.issues.push({
        kind: "too_complex",
        severity: "info",
        message: ta(`模型太复杂，未完成接缝几何分析：${e.message}`, `Too complex to analyze seam geometry: ${e.message}`),
      })
      return r
    }
    throw e
  }

  const rep = base()
  rep.overlap = overlap

  if (overlap > 1e-6) {
    // A screw or heat-set insert bites into its tap or insert hole on purpose (a component's build doesn't report it
    // either), but only into a hole on its own axis: driven through solid wall, it's interference.
    // A screw in a heat-set insert: both bite, either may be first.
    if ((A.part.bites && inHole(A, B, reach)) || (B.part.bites && inHole(B, A, reach))) {
      rep.kind = "coaxial"
      return rep
    }
    rep.kind = "overlap"
    rep.issues.push({
      kind: "overlap",
      severity: "error",
      message: ta(`零件相交 ${fmt(overlap)} mm³（干涉）`, `Parts intersect by ${fmt(overlap)} mm³ (interference)`),
      suggestion: ta("先消除干涉并留出装配间隙（FDM 单边 0.15–0.25 mm，SLA 0.1，注塑 0.05–0.1）。", "Resolve the interference and leave assembly clearance (0.15–0.25 mm a side for FDM, 0.1 SLA, 0.05–0.1 molded)."),
    })
    return rep
  }

  const unsaid = openShapes(A.part.body, B.part.body, pieces)
  if (unsaid.length) {
    rep.open = [A.part, B.part].filter((p) => unsaid.includes(p.body)).map((p) => p.name)
    rep.issues.push({
      kind: "open_shell",
      severity: "warning",
      message: ta(`${unclosed(rep.open)}，没有查干涉`, `${unclosed(rep.open)}; interference not checked`),
      suggestion: ta("用 look 剖开看，或者换成封闭的实体再查。", "Cut it open with look to see, or replace it with a closed solid and check again."),
    })
  }

  // 2. Collect planar mating pairs, cylindrical engagements, aligned holes, and conical pairs.
  const planarMates: PlanarMate[] = []
  const rawCyls: CylEngage[] = []
  const rawHoles: HolePair[] = []
  let coneEngagements = 0
  const coneGaps: number[] = []
  const coneHashes: number[] = []
  let closestCalls = 0
  let overlapCalls = 0
  let capped = false

  for (const fa of A.faces) {
    if (boxGap(fa.box, B.box) > reach) continue
    for (const fb of B.faces) {
      if (boxGap(fa.box, fb.box) > reach) continue

      // 2a. Cylindrical pairs: male-in-female (locating) or female-to-female (aligned holes).
      if (fa.cyl && fb.cyl) {
        const ca = fa.cyl
        const cb = fb.cyl
        if (Math.abs(dot(ca.d, cb.d)) > 0.995) {
          const axGap = parallelAxisGap(ca.a, cb.a, ca.d)
          if (ca.convex !== cb.convex) {
            const rMale = ca.convex ? ca.r : cb.r
            const rFemale = ca.convex ? cb.r : ca.r
            // Both cylinders on one axis, `ca.d`.
            const [bMin, bMax] = spanOn(cb, ca.d)
            const lo = Math.max(ca.tMin, bMin)
            const hi = Math.min(ca.tMax, bMax)
            const eng = hi - lo
            // A pin off its bore's axis is tighter on one side; whether the bore's wall is there (a half-open
            // cradle), and how far apart two arcs that aren't concentric are (a pocket's outline offset 0.2 from
            // its insert's: equal radii, centres 0.28 apart), only the faces themselves tell, so measure them.
            const off = eng > 0 ? Math.max(axisDistanceAt(ca, cb, lo), axisDistanceAt(ca, cb, hi)) : axGap
            let clear = rFemale - rMale - off
            // Farther than reach even on the far side: no need to measure.
            if (off > 1e-3 && axGap <= reach + 0.2 && eng >= MIN_CYL_ENGAGE && rFemale - rMale - off <= reach) {
              if (++closestCalls > MAX_CLOSEST_PAIRS) capped = true
              else {
                const [male, female] = ca.convex ? [fa, fb] : [fb, fa]
                const c = closest(male.info.face as unknown as AnyShape, female.info.face as unknown as AnyShape)
                // Only a gap across free space is a clearance (not the distance through a thin wall to its inside).
                if (c) clear = c.d <= TOUCH || facesAcross(male.info.face, female.info.face, c.segment) ? c.d : Infinity
              }
            }
            if (axGap <= reach + 0.2 && clear >= -0.02 && clear <= reach) {
              if (eng >= MIN_CYL_ENGAGE) {
                rawCyls.push({
                  a: ca.a,
                  d: ca.d,
                  rMale,
                  rFemale,
                  clearance: Math.max(0, clear),
                  engageLen: eng,
                  faces: [fa.info.face.hashCode, fb.info.face.hashCode],
                })
              }
            }
          } else if (!ca.convex && !cb.convex) {
            // Both concave (female holes) on the same axis meeting across the seam.
            if (axGap <= 0.15) {
              const [bMin, bMax] = spanOn(cb, ca.d)
              const axialGap = Math.max(ca.tMin - bMax, bMin - ca.tMax, 0)
              if (axialGap <= reach + 1.0) {
                rawHoles.push({
                  a: ca.a,
                  d: ca.d,
                  rA: ca.r,
                  rB: cb.r,
                  faces: [fa.info.face.hashCode, fb.info.face.hashCode],
                })
              }
            }
          }
        }
        continue
      }

      // 2b. Conical male-in-female pairs (tapered seats / countersunk pins).
      if (fa.cone && fb.cone && fa.cone.convex !== fb.cone.convex) {
        const gap = coneGap(fa.cone, fb.cone, reach)
        if (gap !== null) {
          coneEngagements++
          coneGaps.push(gap)
          coneHashes.push(fa.info.face.hashCode, fb.info.face.hashCode)
        }
        continue
      }

      // 2c. Opposing planar pairs.
      if (fa.info.kind !== "plane" || fb.info.kind !== "plane" || !fa.info.normal || !fb.info.normal) continue
      const na = fa.info.normal
      const nb = fb.info.normal
      if (dot(na, nb) > -0.985) continue

      const [t1, t2] = basisFor(na)
      const [ou, ov] = tangentBoxOverlap(fa.box, fb.box, t1, t2)
      if (ou <= 0.02 || ov <= 0.02) continue

      if (++closestCalls > MAX_CLOSEST_PAIRS) {
        capped = true
        break
      }
      const c = closest(fa.info.face as unknown as AnyShape, fb.info.face as unknown as AnyShape)
      if (!c || c.d > reach) continue

      const [pa, pb] = c.segment
      if (c.d > TOUCH) {
        const u = unit(sub(pb, pa))
        if (dot(na, u) < 0.85 || dot(nb, u) > -0.85) continue
      } else {
        // Touching: ensure the two faces actually sit in the same plane (not barely touching at a tilted corner).
        if (Math.abs(dot(sub(fb.info.center, fa.info.center), na)) > 0.05) continue
      }

      if (++overlapCalls > MAX_OVERLAP_CHECKS) {
        capped = true
        break
      }
      const shift = dot(sub(pb, pa), na)
      const area = projectedOverlapArea(fa.info.face, fb.info.face, na, shift)
      if (area < MIN_MATE_AREA) continue

      planarMates.push({
        fa,
        fb,
        normal: na,
        gap: c.d <= TOUCH ? 0 : c.d,
        planePos: dot(pa, na),
        area,
        contact: c.d <= TOUCH,
      })
    }
    if (capped) break
  }

  // Group coaxial cylindrical engagements & aligned holes by axis line.
  const cyls = groupByAxis(rawCyls, (g, x) => {
    g.clearance = Math.min(g.clearance, x.clearance)
    g.engageLen = Math.max(g.engageLen, x.engageLen)
    g.faces = [...new Set([...g.faces, ...x.faces])]
  })
  const holes = groupByAxis(rawHoles, (g, x) => {
    g.rA = Math.min(g.rA, x.rA)
    g.rB = Math.min(g.rB, x.rB)
    g.faces = [...new Set([...g.faces, ...x.faces])]
  })
  // Nothing facing within reach (boxes that overlap, parts that don't meet; or contact this can't read,
  // such as a ball on a plate): not a seam. Holes on one axis alone aren't (a hose's bore ending at a
  // fitting's hole, the hose itself well clear of it).
  const gaps = [...planarMates.map((m) => m.gap), ...cyls.map((c) => c.clearance)]
  rep.gap = gaps.length ? Math.min(...gaps) : 0
  if (!coneEngagements && !gaps.length) return rep.open ? rep : null
  const bridges = findBridges(A, B, all, reach)

  rep.cylinders = cyls.length
  rep.radialClearance = cyls.length ? Math.min(...cyls.map((c) => c.clearance)) : null
  rep.engageDepth = cyls.length ? Math.max(...cyls.map((c) => c.engageLen)) : 0
  rep.alignedHoles = holes.length
  rep.bridgedBy = bridges
  rep.capped = capped || undefined

  const matedHashes = new Set<number>()
  for (const m of planarMates) {
    matedHashes.add(m.fa.info.face.hashCode)
    matedHashes.add(m.fb.info.face.hashCode)
  }
  for (const c of cyls) for (const h of c.faces) matedHashes.add(h)
  for (const h of coneHashes) matedHashes.add(h)
  rep.faces = [...matedHashes]

  // 3. Determine primary seating normal n0 and primary plane offset h0.
  const contacts = planarMates.filter((m) => m.contact)
  const planePool = contacts.length ? contacts : planarMates
  let n0: V3 | null = null
  let h0: number | null = null
  let seatingArea = 0

  if (planePool.length) {
    // Cluster planes by (normal direction, planePos) to find the dominant seating plane.
    type Cluster = { normal: V3; pos: number; area: number; contactArea: number }
    const clusters: Cluster[] = []
    for (const m of planePool) {
      const hit = clusters.find((cl) => dot(cl.normal, m.normal) > 0.985 && Math.abs(cl.pos - m.planePos) < 0.08)
      if (hit) {
        hit.area += m.area
        if (m.contact) hit.contactArea += m.area
      } else {
        clusters.push({ normal: m.normal, pos: m.planePos, area: m.area, contactArea: m.contact ? m.area : 0 })
      }
    }
    clusters.sort((x, y) => (y.contactArea - x.contactArea) || (y.area - x.area))
    n0 = clusters[0].normal
    h0 = clusters[0].pos
    seatingArea = clusters[0].contactArea || clusters[0].area
  } else if (cyls.length) {
    n0 = cyls[0].d
  }

  rep.seatingNormal = n0
  rep.seatingPos = h0
  rep.seatingArea = seatingArea

  // 4. Partition planar mates relative to n0: primary seating, stepped parallel (e.g. lip tip), lateral walls, angled interlocks.
  const primaryPairs: PlanarMate[] = []
  const steppedParallel: PlanarMate[] = []
  const lateralPairs: PlanarMate[] = []
  const angledPairs: PlanarMate[] = []

  if (n0) {
    for (const m of planarMates) {
      const align = Math.abs(dot(m.normal, n0))
      if (align >= 0.985) {
        const signedPos = dot(m.normal, n0) >= 0 ? m.planePos : -m.planePos
        if (h0 !== null && Math.abs(signedPos - h0) <= 0.08) primaryPairs.push(m)
        else steppedParallel.push(m)
      } else if (align <= 0.2) {
        lateralPairs.push(m)
      } else {
        angledPairs.push(m)
      }
    }
  }

  rep.angledCount = angledPairs.length + coneEngagements
  rep.angledClearance = angledPairs.length ? Math.min(...angledPairs.map((m) => m.gap)) : null
  rep.coneClearance = coneGaps.length ? Math.min(...coneGaps) : null
  rep.lateralClearance = lateralPairs.length ? Math.min(...lateralPairs.map((m) => m.gap)) : null

  if (steppedParallel.length) {
    const primaryHasContact = primaryPairs.some((m) => m.contact)
    const steppedHasContact = steppedParallel.some((m) => m.contact)
    const clearances = steppedParallel.map((m) => m.gap)
    rep.axialRelief = Math.min(...clearances)
    // Both primary rim and an offset parallel step touching at 0 mm simultaneously = over-constrained axial seating!
    if (primaryHasContact && steppedHasContact) rep.doubleSeated = true
  }

  // 5. Combine lateral constraint from planar walls and coaxial cylinders.
  const wallLat = n0 ? classifyLateralDirs(lateralPairs.map((m) => m.normal), n0) : { constraint: "none" as LateralConstraint, rotationLocked: false }
  if (cyls.length >= 2) {
    rep.lateralConstraint = "full"
    rep.rotationLocked = true
  } else if (cyls.length === 1) {
    rep.lateralConstraint = "full"
    rep.rotationLocked = wallLat.rotationLocked || lateralPairs.length > 0
  } else {
    rep.lateralConstraint = wallLat.constraint
    rep.rotationLocked = wallLat.rotationLocked
  }

  // 6. Exterior edge treatment along the primary seam plane.
  if (n0 && h0 !== null && !hardware) {
    rep.edgeTreatment = detectEdgeTreatment(A, B, n0, h0, matedHashes)
  }

  // 7. Classify the seam kind.
  const hasAnyContact = contacts.length > 0 || cyls.some((c) => c.clearance <= TOUCH)
  const hasInterlock = rep.angledCount > 0
  const hasStepped = lateralPairs.length > 0
  const hasCoaxial = cyls.length > 0

  if (!hasAnyContact && !hasStepped && !hasCoaxial && !hasInterlock) {
    rep.kind = "floating"
  } else if (hasInterlock) {
    rep.kind = "interlock"
  } else if (hasStepped) {
    rep.kind = "stepped"
  } else if (hasCoaxial) {
    rep.kind = "coaxial"
  } else {
    rep.kind = "butt"
  }

  // 8. Diagnose issues and formulate actionable industry-standard recommendations.
  if (rep.kind === "floating") {
    rep.issues.push({
      kind: "floating",
      severity: "warning",
      message: ta(`最小间隙 ${fmt(rep.gap)} mm，没有贴合接触面`, `Minimum gap ${fmt(rep.gap)} mm with no seating contact`),
      suggestion: ta("若是刻意避让（如主板与外壳间隙）可忽略；若应拼接，请让主贴合面贴合（gap = 0）并加定位结构。", "Ignore if this is an intentional clearance gap (e.g. board to wall); otherwise seat the mating faces (gap = 0) and add locating structure."),
    })
    return rep
  }

  // Standard fasteners (screws, nuts, washers, inserts): skip housing-lip warnings.
  if (hardware) return rep

  // A flat joint held by screws or glue is how most 3D-printed parts go together: information, not a fault.
  if (rep.kind === "butt") {
    const n = rep.alignedHoles
    const names = rep.bridgedBy
    // 「靠 4 处对准孔对齐」「靠 M3 螺钉#1、M3 螺钉#2 对齐」: spaces around numbers and Latin, none between Chinese.
    const zh = n && names.length ? `靠 ${n} 处对准孔和 ${names.join("、")} 对齐` : n ? `靠 ${n} 处对准孔对齐` : names.length ? `靠 ${names.join("、")} 对齐` : ""
    const en = [n ? `${n} aligned ${n === 1 ? "hole" : "holes"}` : "", names.length ? names.join(", ") : ""].filter(Boolean).join(" and ")
    rep.issues.push({
      kind: zh ? "butt_fasteners_only" : "plain_butt",
      severity: "info",
      message: zh
        ? ta(`平口对接，${zh}`, `Flat joint, aligned by ${en}`)
        : ta("平口对接，没有定位结构：粘接或另有东西把两件对齐时没问题", "Flat joint with nothing locating it: fine when glued, or when something else lines the parts up"),
      suggestion: ta(
        "要两件对得更准时：打两组对齐的销孔，装金属销或一段 1.75 耗材（孔比销大 0.1–0.2）；或者在空腔里加一圈内止口（不往壁里开槽，宽 ≥ 1.2、侧面留 0.2）。",
        "If the halves must line up closely: two pairs of aligned holes for metal pins or bits of 1.75 filament (holes 0.1–0.2 over the pin), or a lip standing inside the cavity (not cut into the walls; ≥ 1.2 wide, 0.2 clearance a side).",
      ),
    })
  }

  // Zero-clearance check on lateral walls or coaxial engagements.
  if (rep.lateralClearance !== null && rep.lateralClearance <= ZERO_CLEARANCE) {
    rep.issues.push({
      kind: "zero_clearance",
      severity: "warning",
      message: ta(
        `侧面配合间隙 ${fmt(rep.lateralClearance)} mm（零间隙）：公差叠加或 3D 打印胀大后易卡死装不进`,
        `Lateral fit clearance is ${fmt(rep.lateralClearance)} mm (zero clearance): tolerances or 3D-print swell will likely cause binding`,
      ),
      suggestion: ta("侧面单边留间隙：FDM 0.15–0.25 mm，SLA 0.1–0.15，注塑 0.05–0.1；导入端加 0.3–0.5 倒角。", "Leave clearance a side: 0.15–0.25 mm FDM, 0.1–0.15 SLA, 0.05–0.1 molded; add a 0.3–0.5 lead-in chamfer."),
    })
  }
  if (rep.angledClearance !== null && rep.angledClearance <= ZERO_CLEARANCE) {
    rep.issues.push({
      kind: "zero_clearance",
      severity: "warning",
      message: ta(
        `斜面配合间隙 ${fmt(rep.angledClearance)} mm（零间隙）：燕尾、斜面推不进去或卡死`,
        `Angled fit clearance is ${fmt(rep.angledClearance)} mm (zero clearance): a dovetail or ramp will bind`,
      ),
      suggestion: ta("斜面单边留间隙：FDM 0.2–0.3 mm，SLA 0.15–0.2 mm。", "Leave clearance on the angled faces: 0.2–0.3 mm FDM, 0.15–0.2 mm SLA."),
    })
  }
  if (rep.radialClearance !== null && rep.radialClearance <= ZERO_CLEARANCE) {
    rep.issues.push({
      kind: "zero_clearance",
      severity: "warning",
      message: ta(
        `圆柱配合径向间隙 ${fmt(rep.radialClearance)} mm（零间隙）：公差叠加易压不进或胀裂`,
        `Cylindrical radial clearance is ${fmt(rep.radialClearance)} mm (zero clearance): tolerances may prevent assembly or crack the boss`,
      ),
      suggestion: ta("径向单边留间隙：FDM 0.1–0.2 mm（要滑动 0.15–0.25），SLA、注塑 0.05–0.1。", "Leave radial clearance a side: 0.1–0.2 mm FDM (0.15–0.25 to slide), 0.05–0.1 SLA or molded."),
    })
  }

  // Double-seated over-constraint check on stepped / lip-and-groove joints.
  if (rep.doubleSeated) {
    rep.issues.push({
      kind: "double_seat",
      severity: "warning",
      message: ta(
        "阶梯/止口顶部与主口沿同时 0 间隙贴合（轴向过定位）：止口略高就会先顶死，导致外缝合不拢",
        "Both the outer rim and the inner step/lip tip touch at 0 mm (axial over-constraint): a slightly tall lip will bottom out and prop the outer seam open",
      ),
      suggestion: ta("止口顶部（或盲孔底）留轴向避空：FDM 0.2–0.3 mm，注塑 0.1–0.2，让外口沿先贴上。", "Leave axial relief at the lip tip (or hole bottom): 0.2–0.3 mm FDM, 0.1–0.2 molded, so the outer rims seat first."),
    })
  }

  // Partial lateral constraint check (e.g. single straight lap step still free to slide in one direction).
  if (rep.kind === "stepped" && rep.lateralConstraint !== "full") {
    rep.issues.push({
      kind: "partial_constraint",
      severity: "info",
      message: ta(
        rep.lateralConstraint === "axis"
          ? "阶梯仅约束了一个侧向轴（导槽/直搭接），沿垂直方向仍可滑动"
          : "阶梯仅约束了单侧方向，其余面内方向仍可滑移",
        rep.lateralConstraint === "axis"
          ? "Step constrains only one lateral axis (rail/slot); still free to slide along the perpendicular direction"
          : "Step constrains only one side; other in-plane directions remain free to slide",
      ),
      suggestion: ta("若需全向防错位，可改为闭合一圈止口，或在滑动方向加端挡/定位销。", "For full 2D registration, close the lip around the perimeter or add an end stop / locating pin."),
    })
  }

  // Cosmetic exterior seam tip (informational).
  if (rep.edgeTreatment === "flush_sharp") {
    rep.issues.push({
      kind: "flush_sharp",
      severity: "info",
      message: ta(
        "外观接缝为齐平锐边：实际加工/打印公差会让接缝随机凸出或凹陷（段差挂手）",
        "Exterior seam meets at flush sharp edges: manufacturing tolerances will produce uneven flush steps",
      ),
      suggestion: ta("在接缝外缘加 0.3–0.5 mm 阴影线倒角（美工线），或做 0.15–0.3 mm 单向设计台阶。", "Add a 0.3–0.5 mm shadow-line chamfer/groove on the outer seam edges, or a 0.15–0.3 mm designed one-way step."),
    })
  }

  return rep
}

/**
 * Analyze all adjacent part-to-part seams (or one named pair).
 * `reach`: max face-to-face clearance (mm) considered part of a seam (default 0.6 mm).
 * `focus`: only pairs with at least one of these parts (editing a part in its assembly: the neighbours'
 * own seams aren't this part's business). Every part still counts as a fastener bridging a pair.
 * `skipped`: filled with the parts too complex to read face by face that sit next to another (without
 * `pair`, their seams are left out; a named pair with one reports it as too complex).
 */
export function analyzeSeams(
  parts: SeamPart[],
  options: { reach?: number; pair?: [string, string]; pieces?: Pieces; focus?: string[]; skipped?: string[] } = {},
): SeamReport[] {
  if (parts.length < 2) return []
  const reach = options.reach ?? DEFAULT_SEAM_REACH
  const ownPieces = !options.pieces
  const pieces = options.pieces ?? new Pieces()
  const indexed = parts.map(indexPart)
  try {
    const out: SeamReport[] = []
    for (let i = 0; i < indexed.length; i++) {
      for (let j = i + 1; j < indexed.length; j++) {
        const a = indexed[i]
        const b = indexed[j]
        if (options.pair) {
          const [p1, p2] = options.pair
          if (!((a.part.name === p1 && b.part.name === p2) || (a.part.name === p2 && b.part.name === p1))) continue
        } else {
          if (options.focus && !options.focus.includes(a.part.name) && !options.focus.includes(b.part.name)) continue
          if (a.tooComplex || b.tooComplex) {
            if (boxGap(a.box, b.box) <= reach) for (const x of [a, b]) if (x.tooComplex && !options.skipped?.includes(x.part.name)) options.skipped?.push(x.part.name)
            continue
          }
        }
        const r = analyzePair(a, b, indexed, reach, pieces)
        if (r) out.push(r)
      }
    }
    return out
  } finally {
    indexed.forEach(disposeIndex)
    if (ownPieces) pieces.dispose()
  }
}

const KIND_ZH: Record<SeamKind, string> = {
  overlap: "干涉相交",
  floating: "未贴合间隙",
  butt: "平口对接",
  stepped: "止口/阶梯定位",
  coaxial: "圆柱/销孔定位",
  interlock: "斜面/燕尾互锁",
}

const KIND_EN: Record<SeamKind, string> = {
  overlap: "Interference",
  floating: "Unseated gap",
  butt: "Flat joint",
  stepped: "Stepped / lip-and-groove",
  coaxial: "Coaxial / pin-and-socket",
  interlock: "Angled interlock",
}

const EDGE_ZH: Record<EdgeTreatment, string> = {
  shadow_chamfer: "倒角阴影线",
  stepped_reveal: "设计台阶",
  flush_sharp: "齐平锐边",
  unknown: "",
}

const EDGE_EN: Record<EdgeTreatment, string> = {
  shadow_chamfer: "shadow-line chamfer",
  stepped_reveal: "designed step",
  flush_sharp: "flush sharp edges",
  unknown: "",
}

/** One-line technical summary of a single seam pair. */
function seamDetails(r: SeamReport): string {
  const en = agentLang() === "en"
  const bits: string[] = []
  if (r.seatingNormal) {
    const plane = r.seatingPos !== null ? planeLabel(r.seatingNormal, r.seatingPos) : axisLabel(r.seatingNormal)
    bits.push(en ? `plane ${plane}` : `贴合面 ${plane}`)
  }
  if (r.kind === "stepped" || r.kind === "interlock") {
    const lat =
      r.lateralConstraint === "full"
        ? ta("全向侧向限位", "full 2D lateral lock")
        : r.lateralConstraint === "axis"
          ? ta("单轴侧向限位", "1-axis lateral lock")
          : r.lateralConstraint === "side"
            ? ta("单侧限位", "1-side stop")
            : ""
    if (lat) bits.push(lat)
    if (r.lateralClearance !== null) bits.push(ta(`侧面间隙 ${fmt(r.lateralClearance)} mm`, `lateral clearance ${fmt(r.lateralClearance)} mm`))
    if (r.axialRelief !== null) bits.push(ta(r.doubleSeated ? "顶部避空 0 mm（过定位）" : `顶部避空 ${fmt(r.axialRelief)} mm`, r.doubleSeated ? "top relief 0 mm (double-seated)" : `top relief ${fmt(r.axialRelief)} mm`))
  }
  if (r.cylinders > 0) {
    bits.push(ta(`${r.cylinders} 处圆柱嵌套（深 ${fmt(r.engageDepth)} mm，径向间隙 ${fmt(r.radialClearance ?? 0)} mm）`, `${r.cylinders} coaxial ${r.cylinders === 1 ? "engagement" : "engagements"} (depth ${fmt(r.engageDepth)} mm, radial clearance ${fmt(r.radialClearance ?? 0)} mm)`))
  }
  if (r.angledCount > 0) bits.push(ta(`${r.angledCount} 处斜面互锁`, `${r.angledCount} angled interlock ${r.angledCount === 1 ? "pair" : "pairs"}`))
  const angled = Math.min(r.angledClearance ?? Infinity, r.coneClearance ?? Infinity)
  if (Number.isFinite(angled)) bits.push(ta(`斜面间隙 ${fmt(angled)} mm`, `angled clearance ${fmt(angled)} mm`))
  if (r.alignedHoles > 0) bits.push(ta(`${r.alignedHoles} 处对准孔`, `${r.alignedHoles} aligned ${r.alignedHoles === 1 ? "hole" : "holes"}`))
  if (r.bridgedBy.length > 0) bits.push(ta(`跨接件：${r.bridgedBy.join("、")}`, `bridged by: ${r.bridgedBy.join(", ")}`))
  const edge = en ? EDGE_EN[r.edgeTreatment] : EDGE_ZH[r.edgeTreatment]
  if (edge) bits.push(ta(`外观边：${edge}`, `outer edge: ${edge}`))
  if (r.capped) bits.push(ta("面较多，仅查了前 400 对", "many faces; checked first 400 pairs"))
  return bits.join(ta("，", ", "))
}

/** Parts left out for having too many faces, and what to check them with instead. */
const skippedLine = (skipped: string[]) =>
  ta(
    `面数超过 ${MAX_PART_FACES}、没有逐面分析的零件：${skipped.join("、")}。它们和旁边零件的贴合用 check 的 gap、interference 核对。`,
    `Over ${MAX_PART_FACES} faces, not analyzed face by face: ${skipped.join(", ")}. Check how they meet their neighbors with check's gap and interference.`,
  )

/** Listed only because open faces leave an intersection unsaid: no faces of the two were found to mate. */
const unread = (r: SeamReport) => !!r.open && !r.faces.length

/** Human/agent-readable seam review report for `inspect({ what: "seams" })`. */
export function formatSeamsReport(reports: SeamReport[], partCount: number, skipped: string[] = []): string {
  if (partCount < 2) {
    return ta(
      "只有 1 个零件，没有零件间的接缝。拆件（split）或放进装配后可用 inspect seams 审查接缝结构。",
      "Only 1 part: no seams between parts. Split the part or open an assembly to review seams with inspect seams.",
    )
  }
  if (!reports.length) {
    const none = ta(`共 ${partCount} 个零件，没有相距 ≤ ${DEFAULT_SEAM_REACH} mm 的相邻接缝。`, `${partCount} parts, no adjacent seams within ${DEFAULT_SEAM_REACH} mm.`)
    return skipped.length ? `${none}\n${skippedLine(skipped)}` : none
  }
  const en = agentLang() === "en"
  const structural = reports.filter((r) => !r.hardware)
  const hardware = reports.filter((r) => r.hardware)
  const lines: string[] = []
  lines.push(
    ta(
      `接缝审查（共 ${reports.length} 处相邻界面：${structural.length} 处结构件接缝${hardware.length ? `，${hardware.length} 处标准件接触` : ""}）：`,
      `Seam review (${reports.length} adjacent ${reports.length === 1 ? "interface" : "interfaces"}: ${structural.length} structural${hardware.length ? `, ${hardware.length} hardware` : ""}):`,
    ),
  )

  const formatOne = (r: SeamReport) => {
    const hasErr = r.issues.some((i) => i.severity === "error")
    const hasWarn = r.issues.some((i) => i.severity === "warning")
    const mark = hasErr ? "✗" : hasWarn ? "⚠" : "✓"
    // A part with too many faces wasn't read face by face: don't name a joint nobody looked at.
    const kind = r.tooComplex ? ta("未逐面分析", "Not analyzed face by face") : unread(r) ? ta("没有读出接缝", "No joint read") : en ? KIND_EN[r.kind] : KIND_ZH[r.kind]
    const details = r.tooComplex || unread(r) ? "" : seamDetails(r)
    const hwTag = r.hardware ? ta("［标准件］", " [hardware]") : ""
    const sep = en ? ": " : "："
    lines.push(`${mark} ${r.a} ↔ ${r.b}${hwTag}${sep}${kind}${details ? (en ? ` (${details})` : `（${details}）`) : ""}`)
    for (const issue of r.issues) {
      const icon = issue.severity === "error" ? "  ✗" : issue.severity === "warning" ? "  ⚠" : "  ·"
      lines.push(`${icon} ${issue.message}`)
      if (issue.suggestion) lines.push(ta(`    建议：${issue.suggestion}`, `    Suggestion: ${issue.suggestion}`))
    }
  }

  structural.forEach(formatOne)
  hardware.forEach(formatOne)

  if (skipped.length) lines.push(skippedLine(skipped))
  const badCount = reports.filter((r) => r.issues.some((i) => i.severity === "error" || i.severity === "warning")).length
  if (badCount === 0) {
    lines.push(ta("没有干涉、零间隙或止口顶死的地方。", "No interference, zero clearance or bottomed-out lips."))
  } else {
    lines.push(
      ta(
        `共 ${badCount} 处接缝需要处理或确认。核对要求可写入 check（kind: "seam"），修改后会自动重算。`,
        `${badCount} ${badCount === 1 ? "seam needs" : "seams need"} attention or confirmation. Save this as a persistent check with check (kind: "seam").`,
      ),
    )
  }
  return lines.join("\n")
}

export type SeamCheckSpec = Extract<Check, { kind: "seam" }>

/** Expected-value line for `check({ kind: "seam" })`. */
export function seamExpected(c: SeamCheckSpec): string {
  const scope = c.parts ? `${c.parts[0]} ↔ ${c.parts[1]}` : ta("所有相邻接缝", "all adjacent seams")
  const rules: string[] = []
  if (c.locate) rules.push(ta("有定位结构", "locating features"))
  if (c.min_clearance !== undefined) {
    if (c.min_clearance > 0) rules.push(ta(`配合间隙 ≥ ${fmt(c.min_clearance)} mm`, `fit clearance ≥ ${fmt(c.min_clearance)} mm`))
  } else {
    rules.push(ta("配合留间隙", "non-zero fit clearance"))
  }
  if (c.require_relief !== false) rules.push(ta("止口顶部避空", "axial tip relief"))
  return ta(`${scope}：${rules.join("、")}`, `${scope}: ${rules.join(", ")}`)
}

/**
 * Evaluate a `seam` check against the model's parts (and assembly context refs when named in `parts`).
 * `focus`: without `parts`, only the seams these parts are in (see analyzeSeams).
 */
export function evaluateSeamCheck(
  c: SeamCheckSpec,
  parts: SeamPart[],
  refs: Map<string, AnyShape>,
  pieces?: Pieces,
  focus?: string[],
): { pass: boolean; expected: string; actual: string; faces: number[]; edges: number[]; invalid?: boolean; tooComplex?: boolean; openShell?: boolean } {
  const expected = seamExpected(c)
  const tol = c.tol ?? 0.01
  const minClear = c.min_clearance
  const requireRelief = c.require_relief ?? true
  const locate = c.locate ?? false

  // Build candidate part list; if `c.parts` names a reference body (e.g. assembly context neighbor), include it.
  let pool: SeamPart[] = [...parts]
  if (c.parts) {
    const [p1, p2] = c.parts
    if (p1 === p2) throw new Error(ta(`两个零件名不能相同（都是「${p1}」）`, `Both part names can't be the same (“${p1}”)`))
    const resolve = (name: string): SeamPart => {
      const hit = pool.find((p) => p.name === name)
      if (hit) return hit
      const ref = refs.get(name)
      if (ref) return { name, body: ref as Shape3D }
      const names = [...new Set([...pool.map((p) => p.name), ...refs.keys()])]
      throw new Error(
        ta(
          `没有叫「${name}」的零件${names.length ? `（有：${names.join("、")}）` : ""}`,
          `No part named “${name}”${names.length ? ` (there are: ${names.join(", ")})` : ""}`,
        ),
      )
    }
    const a = resolve(p1)
    const b = resolve(p2)
    // Keep other parts too so bridging fasteners/dowels are still detected!
    if (!pool.some((p) => p.name === a.name)) pool.push(a)
    if (!pool.some((p) => p.name === b.name)) pool.push(b)
  } else if (pool.length < 2) {
    throw new Error(ta("只有 1 个零件，没有零件间的接缝可核对", "Only 1 part: there are no part-to-part seams to check"))
  }

  const reach = Math.max(DEFAULT_SEAM_REACH, (minClear ?? ZERO_CLEARANCE) + 0.3)
  const skipped: string[] = []
  const reports = analyzeSeams(pool, { reach, pair: c.parts as [string, string] | undefined, pieces, focus, skipped })

  if (!reports.length && skipped.length) {
    return {
      pass: false,
      invalid: true,
      tooComplex: true,
      expected,
      actual: ta(`${skipped.join("、")} 面数超过 ${MAX_PART_FACES}，没有核对接缝`, `${skipped.join(", ")}: over ${MAX_PART_FACES} faces; seams not checked`),
      faces: [],
      edges: [],
    }
  }
  if (!reports.length) {
    if (c.parts) {
      return {
        pass: false,
        expected,
        actual: ta(`「${c.parts[0]}」和「${c.parts[1]}」相距超过 ${fmt(reach)} mm，没有形成接缝`, `“${c.parts[0]}” and “${c.parts[1]}” are over ${fmt(reach)} mm apart (no seam)`),
        faces: [],
        edges: [],
      }
    }
    return {
      pass: true,
      expected,
      actual: ta("没有相距在接缝范围内的相邻零件", "no adjacent parts within seam reach"),
      faces: [],
      edges: [],
    }
  }

  const problems: string[] = []
  const hitFaces = new Set<number>()
  let anyTooComplex = false

  for (const r of reports) {
    const label = `${r.a} ↔ ${r.b}`
    const pairProblems: string[] = []

    if (r.tooComplex) {
      anyTooComplex = true
      continue
    }
    if (unread(r)) continue
    if (r.kind === "overlap") {
      pairProblems.push(ta(`相交 ${fmt(r.overlap)} mm³`, `intersecting ${fmt(r.overlap)} mm³`))
    } else if (r.hardware) {
      // Standard hardware only fails on overlap (already handled above).
      continue
    } else if (r.kind === "floating") {
      // Only fail floating when the user explicitly targeted this pair; for whole-assembly checks,
      // an intentional clearance gap (e.g. PCB inside an enclosure) shouldn't fail the seam check.
      if (c.parts) pairProblems.push(ta(`未贴合（间隙 ${fmt(r.gap)} mm）`, `not seated (gap ${fmt(r.gap)} mm)`))
    } else {
      if (r.kind === "butt" && locate) {
        pairProblems.push(
          r.alignedHoles > 0 || r.bridgedBy.length > 0
            ? ta("平口对接（只有螺孔或螺钉，没有止口或定位销）", "flat joint (screw holes or screws only, no lip or locating pins)")
            : ta("平口对接（没有定位结构）", "flat joint (nothing locating it)"),
        )
      }
      if (minClear === undefined) {
        if (r.lateralClearance !== null && r.lateralClearance <= ZERO_CLEARANCE) {
          pairProblems.push(ta(`侧面间隙 ${fmt(r.lateralClearance)} mm（零间隙）`, `lateral clearance ${fmt(r.lateralClearance)} mm (zero clearance)`))
        }
        if (r.radialClearance !== null && r.radialClearance <= ZERO_CLEARANCE) {
          pairProblems.push(ta(`径向间隙 ${fmt(r.radialClearance)} mm（零间隙）`, `radial clearance ${fmt(r.radialClearance)} mm (zero clearance)`))
        }
        if (r.angledClearance !== null && r.angledClearance <= ZERO_CLEARANCE) {
          pairProblems.push(ta(`斜面间隙 ${fmt(r.angledClearance)} mm（零间隙）`, `angled clearance ${fmt(r.angledClearance)} mm (zero clearance)`))
        }
      } else if (minClear > 0) {
        // A taper seat is meant to touch: held to a clearance only when one is asked for.
        for (const [v, zh, en] of [
          [r.angledClearance, "斜面间隙", "angled clearance"],
          [r.coneClearance, "锥面间隙", "taper clearance"],
        ] as const) {
          if (v !== null && v < minClear - tol) pairProblems.push(ta(`${zh} ${fmt(v)} mm < ${fmt(minClear)} mm`, `${en} ${fmt(v)} mm < ${fmt(minClear)} mm`))
        }
        if (r.lateralClearance !== null && r.lateralClearance < minClear - tol) {
          pairProblems.push(ta(`侧面间隙 ${fmt(r.lateralClearance)} mm < ${fmt(minClear)} mm`, `lateral clearance ${fmt(r.lateralClearance)} mm < ${fmt(minClear)} mm`))
        }
        if (r.radialClearance !== null && r.radialClearance < minClear - tol) {
          pairProblems.push(ta(`径向间隙 ${fmt(r.radialClearance)} mm < ${fmt(minClear)} mm`, `radial clearance ${fmt(r.radialClearance)} mm < ${fmt(minClear)} mm`))
        }
      }
      if (requireRelief && r.doubleSeated) {
        pairProblems.push(ta("止口顶部未留避空（过定位）", "no axial relief on lip tip (double-seated)"))
      }
    }

    if (pairProblems.length) {
      problems.push(ta(`${label}：${pairProblems.join("、")}`, `${label}: ${pairProblems.join(", ")}`))
      r.faces.forEach((h) => hitFaces.add(h))
    }
  }

  // Parts too complex to read were left out: say so, pass or fail (their interference is check interference's).
  const open = reports.filter((r) => r.open)
  const why = unclosed([...new Set(open.flatMap((r) => r.open!))])
  const pairs = open.map((r) => `${r.a} ↔ ${r.b}`).join(ta("、", ", "))
  const left =
    (skipped.length ? ta(`；没有逐面分析：${skipped.join("、")}（面数超过 ${MAX_PART_FACES}）`, `; not analyzed face by face: ${skipped.join(", ")} (over ${MAX_PART_FACES} faces)`) : "") +
    (open.length ? ta(`；没有查干涉：${pairs}（${why}）`, `; interference not checked: ${pairs} (${why})`) : "")
  if (problems.length) {
    return {
      pass: false,
      expected,
      actual: problems.join(ta("；", "; ")) + left,
      faces: [...hitFaces],
      edges: [],
    }
  }

  // Not one seam whose interference could be looked at: no pass to give.
  if (open.length && reports.every((r) => r.tooComplex || r.open)) {
    return { pass: false, invalid: true, openShell: true, expected, actual: ta(`${why}，没有查干涉`, `${why}; interference not checked`), faces: [], edges: [] }
  }

  if (anyTooComplex && reports.every((r) => r.tooComplex)) {
    return {
      pass: false,
      invalid: true,
      tooComplex: true,
      expected,
      actual: ta(`面数超过 ${MAX_PART_FACES}，未能完成接缝核对`, `over ${MAX_PART_FACES} faces; seam check skipped`),
      faces: [],
      edges: [],
    }
  }

  const en = agentLang() === "en"
  const okSummary = reports
    .filter((r) => !r.hardware && !r.tooComplex && !unread(r) && (c.parts || r.kind !== "floating"))
    .map((r) => {
      const k = en ? KIND_EN[r.kind] : KIND_ZH[r.kind]
      const clear = r.lateralClearance ?? r.radialClearance
      const cText = clear !== null ? ta(`，间隙 ${fmt(clear)} mm`, `, clearance ${fmt(clear)} mm`) : ""
      const relText = r.axialRelief !== null && !r.doubleSeated ? ta(`，避空 ${fmt(r.axialRelief)} mm`, `, relief ${fmt(r.axialRelief)} mm`) : ""
      return en ? `${r.a} ↔ ${r.b} (${k}${cText}${relText})` : `${r.a} ↔ ${r.b}（${k}${cText}${relText}）`
    })
  const actual =
    (okSummary.length ? okSummary.join(en ? "; " : "；") : ta("所有相邻接缝通过", "all adjacent seams pass")) + left
  return { pass: true, expected, actual, faces: [], edges: [] }
}
