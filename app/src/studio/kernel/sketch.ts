// What the features made from sketches share: points worked out, outlines drawn, and a sketch's regions.
import type { AnyShape, Drawing, draw } from "replicad"
import type { Point } from "../dsl"
import { ta } from "../../lib/agent-lang"
import { InputError } from "./errors"
import { splineBeziers } from "./features2"
import type { SketchData } from "./types"

export type V2 = [number, number]
export type PathPoint = { to: V2; via?: V2; r?: number; spline?: V2[] }

/**
 * The face or faces a sketch covers. `sketchOnPlane` returns one of three kinds of sketch, and they
 * don't share a name for this: a single outline (Sketch) and a list of regions (Sketches) have
 * `faces()`; a region with holes on its own (CompoundSketch) only has `face()`. Which one comes
 * back depends on what the 2D booleans left: with holes cut one after another it alternates between
 * the last two.
 */
export function sketchFaces(sk: unknown): AnyShape {
  const s = sk as { faces?: () => AnyShape; face?: () => AnyShape }
  if (typeof s.faces === "function") return s.faces()
  if (typeof s.face === "function") return s.face()
  throw new Error("sketch has neither faces() nor face()")
}

/** Sketch points with numbers worked out: a corner (rounded by r), an arc through `via`, or a spline ending at `to`. */
export function evalPoints(points: Point[], n: (v: number | string) => number): PathPoint[] {
  const v2 = (p: (number | string)[]): V2 => [n(p[0]), n(p[1])]
  return points.map((p) => {
    if (Array.isArray(p)) return { to: v2(p) }
    if ("spline" in p) {
      const sp = p.spline.map(v2)
      return { to: sp[sp.length - 1], spline: sp }
    }
    if ("via" in p) return { to: v2(p.to), via: v2(p.via) }
    return { to: v2(p.to), r: n(p.r) }
  })
}

/**
 * One point of a sketch outline or a sweep path, drawn from where the pen is (`from`): a line, a
 * three-point arc or a smooth spline through each point, then the corner rounded by `r`.
 */
export function penTo(pen: ReturnType<typeof draw>, from: V2, p: PathPoint): ReturnType<typeof draw> {
  if (p.via) pen = pen.threePointsArcTo(p.to, p.via)
  // The same curve as an open path's spline (splinePoints), span by span.
  else if (p.spline) for (const [, c1, c2, end] of splineBeziers([from, ...p.spline])) pen = pen.cubicBezierCurveTo(end, c1, c2)
  else pen = pen.lineTo(p.to)
  if (p.r === undefined) return pen
  if (!(p.r > 0)) throw new InputError(ta("拐角圆角半径必须大于 0", "The corner radius must be greater than 0"))
  return pen.customCorner(p.r)
}

/** A sketch's closed regions, for features that need an area. */
export function regionOf(sk: SketchData, id: string): Drawing {
  if (!sk.drawing) throw new InputError(ta(`草图「${id}」只有开放的线：开放的线只能做薄壁拉伸（thin）或筋（rib）`, `Sketch “${id}” has only open lines: open lines work only for a thin extrude (thin) or a rib (rib)`))
  return sk.drawing
}
