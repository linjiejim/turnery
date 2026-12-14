import { booleanSolid } from "../../kernel/boolean"
import { drawRectangle, measureShapeVolumeProperties, Plane, type Shape3D } from "replicad"
import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import { InputError } from "../../kernel/errors"
import { addLip } from "../../kernel/lip"
import { frameOf } from "../../kernel/plane"
import { boundsOf } from "../../kernel/body"
import { bigLength } from "../../kernel/tool-body"
import { bounded, compoundOf } from "../../kernel/topo"
import type { Part } from "../../kernel/types"
import { add, dot, fmt, mul, sub } from "../../kernel/vec"
import type { OpKernel } from "../kernel"

/** Cut the body (or one part of it) in two by a plane: two named parts. */
export const split: OpKernel<FeatureOf<"split">> = {
  whole: true,

  build(f, ctx) {
    const { prev, warnings } = ctx
    if (!prev?.body) throw new InputError(ta("还没有实体，没有可以拆的", "No solid yet: nothing to split"))
    const parts: Part[] = prev.parts ?? [{ name: "", body: prev.body, explode: [0, 0, 0], owned: false }]
    const i = parts.length > 1 ? parts.findIndex((p) => p.name === f.of) : 0
    if (i < 0)
      throw new InputError(
        f.of
          ? ta(`没有叫「${f.of}」的零件：现在有 ${parts.map((p) => p.name).join("、")}`, `No part named “${f.of}”: there are ${parts.map((p) => p.name).join(", ")}`)
          : ta(`已经有 ${parts.length} 个零件，要用 of 指定拆哪一个`, `There are already ${parts.length} parts: use of to say which one to split`),
      )
    const [back, front] = f.parts
    if (back === front) throw new InputError(ta("两个零件要起不同的名字", "Give the two parts different names"))
    const clash = parts.filter((_, k) => k !== i).find((p) => p.name === back || p.name === front)
    if (clash) throw new InputError(ta(`已经有叫「${clash.name}」的零件了`, `There is already a part named “${clash.name}”`))
    const plane = ctx.plane(f.by)
    const target = parts[i].body
    const big = 2 * bigLength(target)
    // The half space on the normal side, as a big slab starting at the plane.
    const pl = new Plane(plane.origin, plane.x, plane.normal)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const slab = (drawRectangle(4 * big, 4 * big).sketchOnPlane(pl) as any).extrude(2 * big) as Shape3D
    pl.delete()
    let upper = bounded(booleanSolid("intersect", target, slab))
    let lower = bounded(booleanSolid("cut", target, slab))
    slab.delete()
    const vol = (x: Shape3D) => measureShapeVolumeProperties(x).volume
    const [vl, vu] = [vol(lower), vol(upper)]
    if (vl < 1e-6 || vu < 1e-6) {
      lower.delete()
      upper.delete()
      const [lo, hi] = boundsOf(target)
      const along = [lo, hi].flatMap((a) => [lo, hi].map((b) => dot([a[0], b[1], (a[2] + b[2]) / 2], plane.normal)))
      const at = dot(plane.origin, plane.normal)
      throw new InputError(
        ta(
          `切面没有碰到实体：沿切面法向的范围大约是 ${fmt(Math.min(...along))}–${fmt(Math.max(...along))}，现在切在 ${fmt(at)}`,
          `The cutting plane doesn't touch the solid: along the plane's normal the solid spans about ${fmt(Math.min(...along))}–${fmt(Math.max(...along))}; the cut is at ${fmt(at)}`,
        ),
      )
    }
    let lipped = ""
    if (f.lip) {
      // A lid's inner lip: lip.ts.
      const n = ctx.n
      const w = n(f.lip.w ?? 1.2)
      const h = n(f.lip.h ?? 3)
      const fit = n(f.lip.fit ?? 0.2)
      const chamfer = n(f.lip.chamfer ?? 0.4)
      const on = f.lip.part ?? front
      if (on !== back && on !== front) throw new InputError(ta(`lip 的 part 要写「${back}」或「${front}」`, `lip's part must be “${back}” or “${front}”`))
      if (!(w > 0) || !(h > 0)) throw new InputError(ta("止口的厚 w 和深 h 都要大于 0", "The lip's thickness w and depth h must both be over 0"))
      if (!(fit >= 0)) throw new InputError(ta("止口的间隙 fit 不能小于 0", "The lip's clearance fit can't be below 0"))
      if (!(chamfer >= 0) || chamfer >= w / 2 || chamfer >= h)
        throw new InputError(ta(`导入倒角要小于止口厚度的一半（${fmt(w / 2)}）和深度`, `The lead-in chamfer must be under half the lip's thickness (${fmt(w / 2)}) and under its depth`))
      const top = on === front
      const { body, openings } = addLip(top ? upper : lower, top ? lower : upper, top ? back : front, target, plane.origin, top ? mul(plane.normal, -1) : plane.normal, { w, h, fit, chamfer }, warnings)
      if (top) {
        upper.delete()
        upper = body
      } else {
        lower.delete()
        lower = body
      }
      lipped = ta(
        ` · ${on}带内止口（厚 ${fmt(w)}、深 ${fmt(h)}、单边 ${fmt(fit)}${openings > 1 ? `，${openings} 个开口` : ""}）`,
        ` · inner lip on ${on} (${fmt(w)} thick, ${fmt(h)} deep, ${fmt(fit)} a side${openings > 1 ? `, ${openings} openings` : ""})`,
      )
    }
    // Explode: the normal side moves off along the normal by most of the part's size across the cut.
    const [lo, hi] = boundsOf(target)
    const across = Math.abs(dot(sub(hi, lo), plane.normal))
    const d = Math.max(15, 0.6 * across)
    const base = parts[i].explode
    const next: Part[] = [
      ...parts.slice(0, i).map((p) => ({ ...p, owned: false })),
      { name: back, body: lower, explode: base, owned: true },
      { name: front, body: upper, explode: add(base, mul(plane.normal, d)), owned: true },
      ...parts.slice(i + 1).map((p) => ({ ...p, owned: false })),
    ]
    const body = compoundOf(next.map((p) => p.body))
    const [ml, mu] = lipped ? [vol(lower), vol(upper)] : [vl, vu]
    return { body, parts: next, geom: { op: "sketch", plane: frameOf(plane) }, summary: ta(`拆成 ${back}（V=${fmt(ml)}）、${front}（V=${fmt(mu)}）`, `Split into ${back} (V=${fmt(ml)}), ${front} (V=${fmt(mu)})`) + lipped }
  },
}
