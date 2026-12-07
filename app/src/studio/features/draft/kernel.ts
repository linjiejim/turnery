import { makePlane, Plane, type Shape3D } from "replicad"
import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import type { StepGeom } from "../../kernel/dims"
import { InputError } from "../../kernel/errors"
import { draftFaces } from "../../kernel/draft"
import { planeFace } from "../../kernel/features2"
import { PLANES } from "../../kernel/plane"
import { disposeInfos, faceInfos, selectFaces } from "../../kernel/select"
import { cross, fmt, unit, type V3 } from "../../kernel/vec"
import { many, noSolid } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const draft: OpKernel<FeatureOf<"draft">> = {
  body: true,

  build(f, ctx) {
    const { n, body, prev } = ctx
    if (!body) throw new InputError(noSolid())
    const angle = n(f.angle)
    if (!(Math.abs(angle) > 0 && Math.abs(angle) < 45)) throw new InputError(ta("拔模角要在 0–45° 之间（常用 1–3°）", "The draft angle must be between 0 and 45° (1–3° is common)"))
    const faces = faceInfos(body, prev!.origins)
    try {
      const sel = selectFaces(f.faces, faces, ctx.scope)
      const list = sel.map((x) => x.face)
      let neutral: Plane
      if (f.neutral.face) {
        const nf = planeFace(body, prev!.origins, f.neutral.face, ctx.scope, ta("中性面", "The neutral face"))
        const x: V3 = Math.abs(nf.normal[2]) < 0.9 ? unit(cross([0, 0, 1], nf.normal)) : [1, 0, 0]
        neutral = new Plane(nf.center, x, nf.normal)
      } else {
        const origin: V3 = [0, 0, 0]
        origin[PLANES[f.neutral.plane].axis] = f.neutral.offset !== undefined ? n(f.neutral.offset) : 0
        neutral = makePlane(f.neutral.plane, origin)
      }
      let next: Shape3D
      try {
        next = draftFaces(body, list, angle, neutral)
      } finally {
        neutral.delete()
      }
      const geom: StepGeom = { op: "faces", at: sel[0].center, out: sel[0].normal ?? [0, 0, 1] }
      return { body: next, selected: sel.length, geom, summary: ta(
          `${fmt(angle)}° · ${sel.length} 个面 · 中性面 ${f.neutral.face ? "选中的面" : PLANES[f.neutral.plane].label}`,
          `${fmt(angle)}° · ${many(sel.length, "", "face")} · neutral ${f.neutral.face ? "selected face" : PLANES[f.neutral.plane].en}`,
        ),
      }
    } finally {
      disposeInfos(faces)
    }
  },

  dims(f, g, { push, leader }) {
    if (g.op !== "faces") return
    push(["angle"], "angle", f.angle, leader(g.at, g.out), { words: ta("拔模 ", "Draft ") })
  },

  failed: (raw) => ({
    message: ta(`拔模失败（${raw}）`, `Draft failed (${raw})`),
    hint: ta(
      "只有平面、圆柱面、圆锥面能拔模，选中的面要与中性面相交；拔模角太大或面上已有圆角时也会失败，先拔模再倒圆角。",
      "Only planar, cylindrical and conical faces can be drafted, and they must intersect the neutral plane. Draft also fails when the angle is too big or the faces already have fillets: draft first, then fillet.",
    ),
  }),
}
