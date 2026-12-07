import { measureShapeVolumeProperties } from "replicad"
import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import type { StepGeom } from "../../kernel/dims"
import { InputError } from "../../kernel/errors"
import { disposeInfos, faceInfos, selectFaces, type FaceInfo } from "../../kernel/select"
import { edgesOf } from "../../kernel/topo"
import { add, dot, fmt, mul, sub, unit, type V3 } from "../../kernel/vec"
import { many, noSolid } from "../../kernel/words"
import type { OpKernel } from "../kernel"

export const shell: OpKernel<FeatureOf<"shell">> = {
  body: true,

  build(f, ctx) {
    const { body } = ctx
    if (!body) throw new InputError(noSolid())
    const t = ctx.n(f.t)
    if (!(t > 0)) throw new InputError(ta("壁厚必须大于 0", "The wall thickness must be greater than 0"))
    const faces = faceInfos(body, ctx.prev!.origins)
    try {
      const sel = selectFaces(f.open, faces, ctx.scope)
      const list = sel.map((x) => x.face)
      const next = body.shell(t, (ff) => ff.inList(list))
      const before = measureShapeVolumeProperties(body).volume
      const after = measureShapeVolumeProperties(next).volume
      if (after > before * 0.98) throw new InputError(ta("抽壳后体积几乎没变：内核没有真正抽空，试试更小的壁厚", "The volume barely changed after the shell: the kernel didn't really hollow it out. Try a smaller wall thickness"))
      return { body: next, selected: sel.length, geom: shellGeom(sel[0]), summary: ta(`壁厚 ${fmt(t)} · 开口 ${sel.length} 个面`, `Wall ${fmt(t)} · ${many(sel.length, "", "open face")}`) }
    } finally {
      disposeInfos(faces)
    }
  },

  dims(f, g, { n, push, line, off }) {
    if (g.op !== "shell") return
    push(["t"], "linear", f.t, line(g.at, add(g.at, mul(g.inward, n(f.t))), mul(g.out, 0.6 * off)), { words: ta("壁厚 ", "Wall ") })
  },

  failed: (raw) => ({
    message: ta(`抽壳失败（${raw}）`, `Shell failed (${raw})`),
    hint: ta(
      "壁厚可能大于某处圆角半径或局部尺寸；常见修法是先抽壳再做外圆角，或减小壁厚。",
      "The wall thickness may be larger than a fillet radius or a local dimension somewhere. The usual fix: shell first and add the outer fillets after it, or reduce the wall thickness.",
    ),
  }),
}

/** The wall thickness at the opening: from the middle of its longest edge, inwards. */
function shellGeom(open: FaceInfo): StepGeom | undefined {
  const edges = edgesOf(open.face)
  try {
    const longest = edges.reduce((a, b) => (b.length > a.length ? b : a))
    const p = longest.pointAt(0.5)
    const mid: V3 = [p.x, p.y, p.z]
    p.delete?.()
    const n = open.normal ?? [0, 0, 1]
    const toward = sub(open.center, mid)
    const inward = unit(sub(toward, mul(n, dot(toward, n))))
    return { op: "shell", at: mid, inward, out: n }
  } catch {
    return undefined
  } finally {
    edges.forEach((e) => e.delete())
  }
}
