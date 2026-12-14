import { booleanSolid } from "../../kernel/boolean"
import { Blueprints, CompoundBlueprint, Drawing, drawRectangle, makeCompound, makeCylinder, measureShapeVolumeProperties, Plane, type Blueprint, type Shape3D } from "replicad"
import type { FaceSelector, FeatureOf } from "../../dsl"
import type { Scope } from "../../expr"
import { ta } from "../../../lib/agent-lang"
import { cylinderAxis } from "../../kernel/check"
import { InputError } from "../../kernel/errors"
import { planeFace, tapered, thinProfile, untilNext } from "../../kernel/features2"
import { frameOf, sketchOn } from "../../kernel/plane"
import { disposeInfos, faceInfos, isConvexCylinder, selectFaces } from "../../kernel/select"
import { regionOf } from "../../kernel/sketch"
import { applyTool, bigLength, mergeOverlaps } from "../../kernel/tool-body"
import { compoundOf, solidsOf } from "../../kernel/topo"
import type { ResolvedPlane } from "../../kernel/types"
import { add, cross, dot, fmt, mul, sub, unit, type V3 } from "../../kernel/vec"
import { noAxis } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const extrude: OpKernel<FeatureOf<"extrude">> = {
  body: true,

  build(f, ctx) {
    const { n, body, prev, warnings } = ctx
    const sk = ctx.sketch(f.sketch)
    const { plane } = sk
    const mode = f.mode ?? "add"
    const ways = [f.distance !== undefined, !!f.through, !!f.until].filter(Boolean).length
    if (ways !== 1) throw new InputError(ta("拉伸的 distance、until、through 正好写一个", "Write exactly one of the extrude's distance, until, through"))
    const profile = f.thin ? thinProfile(sk.drawing, sk.paths, n(f.thin.t), f.thin.side ?? "center") : regionOf(sk, f.sketch)
    let origin = plane.origin
    let dir = plane.normal
    if (f.direction === "reverse") dir = mul(plane.normal, -1)
    let tool: Shape3D
    let how: string
    if (f.through) {
      if (mode !== "cut") throw new InputError(ta("「贯穿」只用于切除", "“Through all” is only for cuts"))
      if (f.draft) throw new InputError(ta("贯穿切除不能带拔模角", "A through-all cut can't have a draft angle"))
      const d = 2 * bigLength(body)
      origin = add(plane.origin, mul(plane.normal, -d / 2))
      dir = plane.normal
      tool = mergeOverlaps(sketchOn(profile.clone(), plane, origin).extrude(d, { extrusionDirection: dir }) as Shape3D)
      how = ta("贯穿", "through all")
    } else if (f.until) {
      if (mode === "intersect") throw new InputError(ta("求交不能和成形到（until）一起用", "Intersect can't be used with up to (until)"))
      if (f.direction === "both") throw new InputError(ta("两侧对称（both）不能和成形到（until）一起用", "Symmetric (both) can't be used with up to (until)"))
      if (f.draft) throw new InputError(ta("成形到不能带拔模角：先成形到，再用拔模特征", "Up to can't have a draft angle: extrude up to first, then add a draft feature"))
      if (!body || !prev) throw new InputError(ta("还没有实体，没有可以成形到的面", "No solid yet: there is no face to extrude up to"))
      if (f.until === "next") {
        const long = mergeOverlaps(sketchOn(profile.clone(), plane, origin).extrude(2 * bigLength(body), { extrusionDirection: dir }) as Shape3D)
        const got = untilNext(long, body, origin, dir, mode)
        long.delete()
        tool = got.tool
        how = ta(`成形到下一面（实际 ${fmt(got.length)} mm）`, `up to next (actually ${fmt(got.length)} mm)`)
      } else {
        const target = planeFace(body, prev.origins, f.until.face, ctx.scope, ta("成形到的面", "The up-to face"))
        const offset = f.until.offset !== undefined ? n(f.until.offset) : 0
        if (Math.abs(Math.abs(dot(target.normal, dir)) - 1) < 1e-6) {
          const d = dot(sub(target.center, origin), dir) - offset
          if (!(d > 1e-6)) throw new InputError(ta("这个面在草图的另一侧：换个方向（direction: reverse），或者选别的面", "This face is on the other side of the sketch: flip the direction (direction: reverse), or select another face"))
          tool = mergeOverlaps(sketchOn(profile.clone(), plane, origin).extrude(d, { extrusionDirection: dir }) as Shape3D)
          how = ta(`成形到面（${fmt(d)} mm）`, `up to face (${fmt(d)} mm)`)
        } else {
          if (offset) throw new InputError(ta("成形到斜面时不能带 offset", "Up to an inclined face can't have an offset"))
          const faces = faceInfos(body, prev.origins)
          try {
            const face = selectFaces(f.until.face, faces, ctx.scope)[0]
            const skt = sketchOn(profile.clone(), plane, origin)
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            if (!("extrudeUntil" in (skt as any))) throw new InputError(ta("成形到斜面只支持一个闭合轮廓", "Up to an inclined face supports only one closed profile"))
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            tool = (skt as any).extrudeUntil(face.face, { extrusionDirection: dir }) as Shape3D
          } catch (e) {
            if (e instanceof InputError) throw e
            throw new InputError(ta("这个面挡不住整个轮廓：选一个能盖住整个草图的面", "This face doesn't cover the whole profile: select a face that covers the whole sketch"))
          } finally {
            disposeInfos(faces)
          }
          how = ta("成形到斜面", "up to inclined face")
        }
      }
    } else {
      const d = n(f.distance!)
      if (!(d > 0)) throw new InputError(ta("拉伸距离必须大于 0", "The extrude distance must be greater than 0"))
      if (f.direction === "both") origin = add(origin, mul(plane.normal, -d / 2))
      if (f.draft !== undefined && n(f.draft) !== 0) {
        const angle = n(f.draft)
        if (f.direction === "both") throw new InputError(ta("两侧对称（both）不能带拔模角", "Symmetric (both) can't have a draft angle"))
        tool = taperedExtrude(profile, angle, d, plane, origin, dir)
      } else tool = mergeOverlaps(sketchOn(profile.clone(), plane, origin).extrude(d, { extrusionDirection: dir }) as Shape3D)
      how = ta(
        `${f.direction === "both" ? "两侧对称 " : f.direction === "reverse" ? "反向 " : ""}${fmt(d)} mm${f.draft ? ` · 拔模 ${fmt(n(f.draft))}°` : ""}`,
        `${f.direction === "both" ? "symmetric " : f.direction === "reverse" ? "reversed " : ""}${fmt(d)} mm${f.draft ? ` · draft ${fmt(n(f.draft))}°` : ""}`,
      )
    }
    if (f.onto) {
      if (f.through || f.until || f.draft) throw new InputError(ta("onto（沿面等深）只和 distance 一起用，不能带 through、until、draft", "onto (same depth along a face) goes only with distance, not with through, until, draft"))
      if (mode === "intersect") throw new InputError(ta("onto 用于切除或加料", "onto is for cutting or adding material"))
      if (!body || !prev) throw new InputError(ta("还没有实体，没有面可以贴", "No solid yet: there is no face to follow"))
      tool.delete()
      const long = mergeOverlaps(sketchOn(profile.clone(), plane, add(plane.origin, mul(plane.normal, -bigLength(body)))).extrude(2 * bigLength(body), { extrusionDirection: plane.normal }) as Shape3D)
      const band = bandOf(body, prev.origins, f.onto, n(f.distance!), mode, ctx.scope)
      tool = booleanSolid("intersect", long, band.shape)
      long.delete()
      band.shape.delete()
      // Projected straight through, the sketch also lands on the far side of a cylinder: keep the side it faces.
      if (band.axis) {
        const side = dot(sub(plane.origin, band.axis.p), plane.normal)
        if (Math.abs(side) > 1e-6) {
          const near = solidsOf(tool).filter((x) => {
            const [a, b] = x.boundingBox.bounds as [V3, V3]
            return dot(sub(mul(add(a, b), 0.5), band.axis!.p), plane.normal) * side > 0
          })
          if (!near.length) throw new InputError(ta("草图投影不到这个圆柱面上：把草图挪到面的正前方", "The sketch doesn't project onto this cylinder face: move the sketch to directly in front of the face"))
          const kept = compoundOf(near)
          tool.delete()
          tool = kept
        }
      }
      if (measureShapeVolumeProperties(tool).volume < 1e-9) throw new InputError(ta("草图投影不到选中的面上：把草图挪到面的正前方", "The sketch doesn't project onto the selected face: move the sketch to directly in front of the face"))
      how = ta(`沿${band.what}等深 ${fmt(n(f.distance!))} mm`, `${fmt(n(f.distance!))} mm deep along the ${band.what}`)
    }
    const next = applyTool(body, tool, mode, warnings, ctx.quiet)
    const box = profile.boundingBox.bounds as [[number, number], [number, number]]
    return {
      body: next,
      tools: [{ tool, mode }],
      geom: f.through ? undefined : { op: "extrude", plane: frameOf(plane), start: origin, dir, box: [box[0], box[1]] },
      summary: ta(
        `${f.thin ? `薄壁 ${fmt(n(f.thin.t))} · ` : ""}${mode === "cut" ? "切除" : mode === "intersect" ? "求交" : "加料"} ${how}`,
        `${f.thin ? `Thin ${fmt(n(f.thin.t))} · ` : ""}${mode === "cut" ? "Cut" : mode === "intersect" ? "Intersect" : "Add"} ${how}`,
      ),
    }
  },

  dims(f, g, { n, push, line, leader, off }) {
    if (g.op !== "extrude") return
    const { x, y } = g.plane
    const [lo, hi] = g.box
    const a = add(g.start, add(mul(x, hi[0]), mul(y, lo[1])))
    if (f.distance !== undefined) push(["distance"], "linear", f.distance, line(a, add(a, mul(g.dir, n(f.distance))), mul(unit(sub(x, y)), off)))
    const corner = add(g.start, add(mul(x, lo[0]), mul(y, hi[1])))
    if (f.thin) push(["thin", "t"], "callout", f.thin.t, leader(corner, sub(y, x)), { words: ta("壁厚 ", "Wall ") })
    if (f.draft !== undefined) push(["draft"], "angle", f.draft, leader(add(corner, mul(g.dir, 0.5 * off)), sub(y, x)), { words: ta("拔模 ", "Draft ") })
  },

  failed: (raw) => ({
    message: ta(`拉伸失败（${raw}）`, `Extrude failed (${raw})`),
    hint: ta(
      "检查草图是否闭合、是否自相交；旋转时轮廓不能跨过旋转轴，旋转轴也要在草图平面里（绕 Z 轴转，草图画在前视 XZ 或右视 YZ 基准面上）。",
      "Check that the sketch is closed and doesn't cross itself. For a revolve, the profile must not cross the axis, and the axis must lie in the sketch's plane (to revolve about Z, sketch on the front XZ or right YZ plane).",
    ),
  }),
}

type Loftable = { loftWith(others: unknown[], config: { ruled: boolean }): Shape3D }

/**
 * An extrusion `d` long with its walls drafted by `angle`. OpenCascade's draft gives up on a solid
 * with a hole or on several solids at once, so each region's outline and each of its holes is
 * drafted on its own, the holes the other way so they open up as the outside closes in (as a
 * moulded part's would), and the holes are then cut out. An outline the draft can't take is lofted
 * to a mitred offset of itself instead: mitred, so straight edges keep sharp corners.
 */
function taperedExtrude(profile: Drawing, angle: number, d: number, plane: ResolvedPlane, origin: V3, dir: V3): Shape3D {
  const shape = (profile as unknown as { innerShape: Blueprint | Blueprints | CompoundBlueprint | null }).innerShape
  const pieces = !shape ? [] : shape instanceof Blueprints ? shape.blueprints : [shape]
  const far = add(origin, mul(dir, d))
  const wall = (bp: Blueprint, a: number, what: string) => {
    const outline = new Drawing(bp)
    const inset = d * Math.tan((a * Math.PI) / 180)
    // The outline at the far end. Asked for up front when the walls close in: the draft happily
    // runs them past each other into a solid that crosses itself.
    const farEnd = () => {
      let end: Drawing | null = null
      try {
        end = outline.offset(-inset, { lineJoinType: "miter" })
      } catch {
        // checked below
      }
      const one = (end as unknown as { innerShape: unknown } | null)?.innerShape
      // Moved in by `inset` all round, it is at least 2 × inset narrower both ways. A circle moved
      // in past its centre comes back as a circle of the leftover radius, which this catches.
      const span = (x: Drawing) => {
        const [lo, hi] = x.boundingBox.bounds
        return [hi[0] - lo[0], hi[1] - lo[1]]
      }
      const shrunk = () => span(end!).every((w, i) => w <= span(outline)[i] - 2 * inset + 1e-6)
      if (!one || one instanceof Blueprints || one instanceof CompoundBlueprint || !shrunk())
        throw new InputError(
          ta(
            `拔模角太大：${what}在拉伸的另一头收没了或断成了几块，减小拔模角或拉伸距离`,
            `Draft angle too big: the ${what} shrinks to nothing or breaks into pieces at the far end of the extrusion. Reduce the draft angle or the extrude distance`,
          ),
        )
      return end!
    }
    const end = inset > 0 ? farEnd() : null
    return tapered(
      () => sketchOn(outline.clone(), plane, origin).extrude(d, { extrusionDirection: dir }) as Shape3D,
      () => sketchOn(outline.clone() as unknown as { sketchOnPlane(p: Plane): Loftable }, plane, origin).loftWith([sketchOn(end ?? farEnd(), plane, far)], { ruled: true }),
      origin,
      plane.x,
      dir,
      a,
    )
  }
  const solids = pieces.map((p) => {
    const [outer, ...holes] = p instanceof CompoundBlueprint ? p.blueprints : [p]
    let solid = wall(outer as Blueprint, angle, ta("轮廓", "outline"))
    for (const h of holes) {
      const tool = wall(h as Blueprint, -angle, ta("孔", "hole"))
      const next = booleanSolid("cut", solid, tool)
      solid.delete()
      tool.delete()
      solid = next
    }
    return solid
  })
  if (!solids.length) throw new InputError(ta("草图里没有能拉伸的面", "The sketch has no region to extrude"))
  return solids.length === 1 ? solids[0] : mergeOverlaps(makeCompound(solids) as unknown as Shape3D)
}

/**
 * The layer `depth` thick under (cut) or over (add) one planar or cylindrical face: cutting a projected
 * sketch with it gives the same depth everywhere on the face (text on a cap, a groove round a shaft).
 */
function bandOf(body: Shape3D, origins: string[], sel: FaceSelector, depth: number, mode: "add" | "cut", scope: Scope): { shape: Shape3D; what: string; axis?: { p: V3; d: V3 } } {
  if (!(depth > 0)) throw new InputError(ta("深度（distance）必须大于 0", "The depth (distance) must be greater than 0"))
  const faces = faceInfos(body, origins)
  try {
    const got = selectFaces(sel, faces, scope)
    if (got.length !== 1) throw new InputError(ta(`onto 要正好选中一个面，现在选中了 ${got.length} 个`, `onto must select exactly one face; it selects ${got.length}`))
    const f = got[0]
    const big = 2 * bigLength(body)
    if (f.kind === "plane" && f.normal) {
      // Outward normal: a cut goes in against it, an addition out along it.
      const dir = mode === "cut" ? mul(f.normal, -1) : f.normal
      const x: V3 = Math.abs(f.normal[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]
      const xd = cross(f.normal, x)
      const pl = new Plane(f.center, xd, dir)
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return { shape: (drawRectangle(2 * big, 2 * big).sketchOnPlane(pl) as any).extrude(depth) as Shape3D, what: ta("平面", "plane") }
      } finally {
        pl.delete()
      }
    }
    if (f.kind === "cylinder" && f.radius !== undefined) {
      const ax = cylinderAxis(f)
      if (!ax) throw new InputError(noAxis())
      // Convex (a shaft, a cap) or concave (a bore): which way is into the material.
      const convex = isConvexCylinder(f, ax)
      const r = f.radius
      const [inner, outer] = (mode === "cut") === convex ? [r - depth, r] : [r, r + depth]
      if (inner <= 1e-6) throw new InputError(ta(`深度 ${fmt(depth)} 超过了圆柱面的半径 R${fmt(r)}`, `Depth ${fmt(depth)} is more than the cylinder face's radius R${fmt(r)}`))
      const base = add(ax.p, mul(ax.d, -big))
      const cyl = (rad: number) => makeCylinder(rad, 2 * big, base, ax.d) as unknown as Shape3D
      const o = cyl(outer)
      const i = cyl(inner)
      const shape = booleanSolid("cut", o, i)
      o.delete()
      i.delete()
      return { shape, what: ta(`圆柱面（R${fmt(r)}）`, `cylinder face (R${fmt(r)})`), axis: { p: ax.p, d: ax.d } }
    }
    throw new InputError(ta("onto 只支持平面和圆柱面", "onto supports only planes and cylinder faces"))
  } finally {
    disposeInfos(faces)
  }
}
