import type { FeatureOf } from "../../dsl"
import { METRIC } from "../../holes"
import { ta } from "../../../lib/agent-lang"
import { cylinderAxis } from "../../kernel/check"
import { InputError } from "../../kernel/errors"
import { DIRS, disposeInfos, faceInfos, faceShape, isConvexCylinder, selectFaces } from "../../kernel/select"
import { cutThreads, DEPTH, type ThreadJob } from "../../kernel/thread"
import { dot, fmt } from "../../kernel/vec"
import { noAxis } from "../../kernel/words"
import type { OpKernel } from "../kernel"

/** Real threads on the selected cylinders (kernel/thread.ts): external on a shaft, internal in a bore. */
export const thread: OpKernel<FeatureOf<"thread">> = {
  body: true,

  build(f, ctx) {
    const { body, prev } = ctx
    if (!body || !prev) throw new InputError(ta("还没有实体，没有圆柱面可以做螺纹", "No solid yet: there is no cylinder face to thread"))
    const origins = prev.origins
    const n = ctx.n
    const row = f.size ? METRIC[f.size] : null
    if (!row && f.d === undefined) throw new InputError(ta("螺纹要么写 size（如 M8），要么写 d（大径）和 pitch（螺距）", "A thread needs either size (e.g. M8), or d (the major diameter) and pitch"))
    const major = row && f.d === undefined ? Number(f.size!.slice(1)) : n(f.d!)
    const pitch = f.pitch !== undefined ? n(f.pitch) : row ? row.pitch : NaN
    if (!(pitch > 0)) throw new InputError(ta("不用 size 时要写 pitch（螺距）", "Without size, write pitch"))
    if (!(major > 2 * DEPTH * pitch)) throw new InputError(ta(`螺距 ${fmt(pitch)} 对 ⌀${fmt(major)} 太粗了`, `Pitch ${fmt(pitch)} is too coarse for ⌀${fmt(major)}`))
    const clearance = f.clearance !== undefined ? n(f.clearance) : 0
    if (clearance < 0 || clearance > 0.25 * pitch) throw new InputError(ta(`clearance 要在 0 到 ${fmt(0.25 * pitch)} 之间（螺距的四分之一）`, `clearance must be between 0 and ${fmt(0.25 * pitch)} (a quarter of the pitch)`))
    const faces = faceInfos(body, origins)
    try {
      const sel = selectFaces(f.faces, faces, ctx.scope)
      const jobs: ThreadJob[] = []
      let internal: boolean | null = null
      for (const face of sel) {
        if (face.kind !== "cylinder" || face.radius === undefined) throw new InputError(ta(`螺纹只能做在圆柱面上，选中的有${faceShape(face)}`, `Threads go only on cylinder faces; the selection includes ${faceShape(face)}`))
        const ax = cylinderAxis(face)
        if (!ax) throw new InputError(noAxis())
        const inside = !isConvexCylinder(face, ax)
        if (internal !== null && internal !== inside) throw new InputError(ta("一次只能都是外螺纹（轴）或都是内螺纹（孔）", "One feature makes either all external threads (shafts) or all internal threads (holes)"))
        internal = inside
        const r = face.radius
        const depth = DEPTH * pitch
        if (!inside && r < major / 2 - depth)
          throw new InputError(
            ta(
              `圆柱 ⌀${fmt(2 * r)} 比 ${fmt(major)} 螺纹的小径（⌀${fmt(major - 2 * depth)}）还细：先把轴做成 ⌀${fmt(major)}`,
              `Cylinder ⌀${fmt(2 * r)} is thinner than the minor diameter of the ⌀${fmt(major)} thread (⌀${fmt(major - 2 * depth)}): make the shaft ⌀${fmt(major)} first`,
            ),
          )
        if (!inside && r > major / 2 + 0.4 * pitch)
          throw new InputError(
            ta(`圆柱 ⌀${fmt(2 * r)} 比螺纹大径 ⌀${fmt(major)} 粗太多：先把轴做成 ⌀${fmt(major)}`, `Cylinder ⌀${fmt(2 * r)} is much thicker than the thread's major diameter ⌀${fmt(major)}: make the shaft ⌀${fmt(major)} first`),
          )
        if (inside && r > major / 2)
          throw new InputError(
            ta(
              `孔 ⌀${fmt(2 * r)} 比螺纹大径 ⌀${fmt(major)} 还大：内螺纹的孔先打成 ⌀${fmt(major - 2 * depth)} 左右（小径），或者用 hole 的 standard（fit: tap）打攻丝底孔`,
              `Hole ⌀${fmt(2 * r)} is larger than the thread's major diameter ⌀${fmt(major)}: for an internal thread, first make the hole about ⌀${fmt(major - 2 * depth)} (the minor diameter), or drill a tap hole with hole's standard (fit: tap)`,
            ),
          )
        // Along the axis: the face's parameter range is where it starts and ends.
        const { vMin, vMax } = face.face.UVBounds
        let [t0, t1] = [vMin, vMax]
        if (f.length !== undefined) {
          const len = n(f.length)
          if (!(len > 0) || len > t1 - t0 + 1e-6) throw new InputError(ta(`螺纹长度要在 0 到 ${fmt(t1 - t0)}（圆柱面的长度）之间`, `The thread length must be between 0 and ${fmt(t1 - t0)} (the length of the cylinder face)`))
          const towards = f.from ? dot(DIRS[f.from], ax.d) : 1
          if (f.from && Math.abs(towards) < 1e-6) throw new InputError(ta(`from 要沿圆柱的轴线方向，${f.from} 和轴线垂直`, `from must point along the cylinder's axis; ${f.from} is perpendicular to the axis`))
          if (towards > 0) t0 = t1 - len
          else t1 = t0 + len
        }
        jobs.push({ p: ax.p, d: ax.d, t0, t1, major, pitch, internal: inside, clearance, left: !!f.left, faceR: r })
      }
      const next = cutThreads(body, jobs)
      const name = row && f.d === undefined && f.pitch === undefined ? f.size! : `M${fmt(major)}×${fmt(pitch)}`
      const len = jobs[0].t1 - jobs[0].t0
      return {
        body: next,
        summary: ta(
          `${name} ${internal ? "内" : "外"}螺纹${f.left ? "（左旋）" : ""} × ${jobs.length} · 长 ${fmt(len)} · 螺距 ${fmt(pitch)}${clearance ? ` · 间隙 ${fmt(clearance)}` : ""}`,
          `${name} ${internal ? "internal" : "external"} thread${f.left ? " (left-hand)" : ""} × ${jobs.length} · length ${fmt(len)} · pitch ${fmt(pitch)}${clearance ? ` · clearance ${fmt(clearance)}` : ""}`,
        ),
      }
    } finally {
      disposeInfos(faces)
    }
  },
}
