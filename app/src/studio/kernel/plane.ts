// Sketch planes: a datum plane (offset, tilted) or a planar face of the body, worked out into a frame.
import { Plane } from "replicad"
import type { PickInfo } from "../annotations"
import type { PlaneRef } from "../dsl"
import { num, type Scope } from "../expr"
import { ta } from "../../lib/agent-lang"
import { boundsOf } from "./body"
import type { Frame } from "./dims"
import { InputError } from "./errors"
import type { FaceSig } from "./mesh"
import { facesSource } from "./refs"
import { disposeInfos, faceInfos, faceShape, selectFaces } from "./select"
import type { PlaneName, Ref, ResolvedPlane, Step } from "./types"
import { add, AXIS, cross, dot, fmt, mul, r2, rotate, sub, unit, type V3 } from "./vec"

export const PLANES: Record<PlaneName, { normal: V3; x: V3; y: V3; axis: 0 | 1 | 2; label: string; en: string }> = {
  XY: { normal: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0], axis: 2, label: "上视基准面", en: "Top plane" },
  XZ: { normal: [0, -1, 0], x: [1, 0, 0], y: [0, 0, 1], axis: 1, label: "前视基准面", en: "Front plane" },
  YZ: { normal: [1, 0, 0], x: [0, 1, 0], y: [0, 0, 1], axis: 0, label: "右视基准面", en: "Right plane" },
}
/** A datum plane's name in the agent's language. */
export const planeLabel = (p: PlaneName) => ta(PLANES[p].label, PLANES[p].en)

export const frameOf = (p: ResolvedPlane): Frame => ({ origin: p.origin, x: p.x, y: p.y, normal: p.normal })

/** Put a drawing (or blueprint) on a resolved plane, optionally moved to `origin`. */
export function sketchOn<T>(d: { sketchOnPlane(p: Plane): T }, p: ResolvedPlane, origin: V3 = p.origin): T {
  const pl = new Plane(origin, p.x, p.normal)
  try {
    return d.sketchOnPlane(pl)
  } finally {
    pl.delete()
  }
}

/** More than the display mesh strays from the exact surface (it is meshed to 0.05 mm). */
export const MESH_SLACK = 0.1
/** Further than any mesh of a body strays from it (with room to spare): see `resolvePlane`. */
const MESH_SPREAD = 0.5

/**
 * Where a body surely reaches, from its faces' mesh boxes (their points lie on it): its exact box is this
 * one, grown by at most the mesh's slack. Null when a face has no box.
 */
function meshBounds(sigs: FaceSig[]): [V3, V3] | null {
  if (!sigs.length || sigs.some((s) => !s.box)) return null
  const lo: V3 = [Infinity, Infinity, Infinity]
  const hi: V3 = [-Infinity, -Infinity, -Infinity]
  for (const s of sigs)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], s.box![0][k])
      hi[k] = Math.max(hi[k], s.box![1][k])
    }
  return [lo, hi]
}
export const padBox = (b: [V3, V3], d: number): [V3, V3] => [[b[0][0] - d, b[0][1] - d, b[0][2] - d], [b[1][0] + d, b[1][1] + d, b[1][2] + d]]

/** A sketch plane worked out on the body of `prev` (or the reference body `ref.face.of` names). */
export function resolvePlane(ref: PlaneRef, prev: Step | null, scope: Scope, context: Ref[]): ResolvedPlane {
  const P = PLANES[ref.plane]
  let coord = ref.offset !== undefined ? num(ref.offset, scope) : 0
  let label = ref.offset !== undefined && coord !== 0 ? ta(`${P.label}偏移 ${fmt(coord)}`, `${P.en} offset ${fmt(coord)}`) : planeLabel(ref.plane)
  let flipped = false
  if (ref.face) {
    const src = prev ? facesSource(prev, ref.face.of, context) : null
    if (!src) throw new InputError(ta("还没有实体，草图不能贴在面上", "No solid yet: the sketch can't go on a face"))
    const faces = faceInfos(src.shape, src.origins)
    try {
      const sel = selectFaces(ref.face, faces, scope)
      if (sel.some((x) => x.kind !== "plane" || !x.normal)) throw new InputError(ta("选中的面不是平面，草图贴不上去", "The selected face isn't planar: the sketch can't go on it"))
      // An inclined face: the sketch lies on it, centred on it, x level, y up the slope.
      if (sel.some((x) => Math.abs(dot(x.normal!, P.normal)) < 0.9999)) {
        if (sel.length > 1) throw new InputError(ta("斜面只能选一个：加 near 或 expect: 1", "Select only one inclined face: add near or expect: 1"))
        if (ref.tilt) throw new InputError(ta("贴在斜面上时不用 tilt", "Don't use tilt on an inclined face"))
        const f = sel[0]
        const fr = faceFrame(f.center, f.normal!)
        return { name: ref.plane, origin: add(fr.origin, mul(fr.normal, coord)), x: fr.x, y: fr.y, normal: fr.normal, label: ta(`斜面（${faceShape(f)}）`, `Inclined face (${faceShape(f)})`), custom: true }
      }
      const coords = new Set(sel.map((x) => r2(x.center[P.axis])))
      if (coords.size > 1) throw new InputError(ta("选中的面不在同一高度，加 near 或 expect 只选一个", "The selected faces aren't at the same height: add near or expect to select only one"))
      coord += sel[0].center[P.axis]
      flipped = dot(sel[0].normal!, P.normal) < 0
      label = ta(`面（${faceShape(sel[0])}）`, `Face (${faceShape(sel[0])})`)
    } finally {
      disposeInfos(faces)
    }
  }
  // A datum plane flush with the body's far side (the back, the bottom…) is seen from outside that side too.
  // The exact box of a big body takes a second: only worked out when the plane is near a side of the box
  // its mesh spans (the exact one is that, grown by less than MESH_SPREAD).
  const inner = prev?.body && !ref.face && !ref.tilt ? meshBounds(prev.sigs) : null
  const nearSide = !inner || (coord > inner[1][P.axis] - 1e-3 && coord < inner[1][P.axis] + MESH_SPREAD) || (coord < inner[0][P.axis] + 1e-3 && coord > inner[0][P.axis] - MESH_SPREAD)
  if (!ref.face && !ref.tilt && prev?.body && nearSide) {
    // Cached per body: every sketch on it asks.
    const [lo, hi] = boundsOf(prev.body).map((b) => b[P.axis])
    const outward = Math.abs(coord - hi) < 1e-3 ? 1 : Math.abs(coord - lo) < 1e-3 ? -1 : 0
    flipped = outward !== 0 && outward !== Math.sign(P.normal[P.axis])
  }
  const origin: V3 = [0, 0, 0]
  origin[P.axis] = coord
  if (ref.tilt) {
    const k = AXIS[ref.tilt.axis]
    const a = num(ref.tilt.angle, scope)
    const turn = (v: V3) => rotate(v, k, a)
    return { name: ref.plane, origin: turn(origin), x: turn(P.x), y: turn(P.y), normal: turn(P.normal), label: ta(`${label} · 绕 ${ref.tilt.axis} 转 ${fmt(a)}°`, `${label} · turned ${fmt(a)}° about ${ref.tilt.axis}`), custom: true }
  }
  return { name: ref.plane, origin, x: P.x, y: P.y, normal: P.normal, label, flipped }
}

/**
 * The sketch frame of an inclined plane face, the one rule `on.face` and
 * annotations share: origin at the face's centre, x level (Z × n; X when the
 * face is nearly flat, made square to n), y = n × x, up the slope.
 */
export function faceFrame(center: V3, n: V3): Frame {
  const normal = unit(n)
  const x = Math.abs(normal[2]) < 0.999 ? unit(cross([0, 0, 1], normal)) : unit(sub([1, 0, 0], mul(normal, normal[0])))
  return { origin: center, x, y: cross(normal, x), normal }
}

/** A click on an inclined face, in that face's own sketch coordinates. */
export function slopeSketch(center: V3, n: V3, p: V3): PickInfo["sketch"] {
  const fr = faceFrame(center, n)
  const d = sub(p, fr.origin)
  const r = (v: V3) => v.map(r2) as V3
  return { plane: "XY", offset: 0, uv: [r2(dot(d, fr.x)), r2(dot(d, fr.y))], face: { origin: r(fr.origin), x: r(fr.x), y: r(fr.y), normal: r(fr.normal) } }
}
