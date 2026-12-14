import { booleanSolid } from "../../kernel/boolean"
import type { AnyShape, Shape3D } from "replicad"
import type { FeatureOf } from "../../dsl"
import { ta } from "../../../lib/agent-lang"
import { sizeOf } from "../../kernel/body"
import { InputError } from "../../kernel/errors"
import { AXIS, fmt, type V3 } from "../../kernel/vec"
import type { OpKernel } from "../kernel"

export const importStep: OpKernel<FeatureOf<"import">> = {
  build(f, ctx) {
    const { n, body } = ctx
    const asset = ctx.assets.get(f.file)
    if (!asset)
      throw new InputError(
        ctx.assetsGiven
          ? ta(`没有读到「${f.file}」`, `Couldn't read “${f.file}”`)
          : ta("导入 STEP 要在项目里打开这个零件（工作台或桌面版）：这里读不到它引用的文件", "Importing STEP needs this part opened in a project (the workbench or the desktop app): the files it refers to can't be read here"),
      )
    if (!asset.shape) throw new InputError(ta(`「${f.file}」读不了：${asset.error ?? "不是能读的 STEP 文件"}`, `Can't read “${f.file}”: ${asset.error ?? "not a readable STEP file"}`))
    let shape = asset.shape.clone() as AnyShape
    for (const r of f.rotate ?? []) shape = shape.rotate(n(r.angle), [0, 0, 0], AXIS[r.axis])
    if (f.at) shape = shape.translate(f.at.map(n) as V3)
    const mode = f.mode ?? "reference"
    const summary = `${mode === "reference" ? ta("参考体", "Reference body") : mode === "add" ? ta("并入", "Added") : ta("减去", "Subtracted")} ${f.file} · ${sizeOf(shape).map(fmt).join(" × ")}`
    if (mode === "reference") return { ref: shape, summary }
    if (!body) {
      if (mode === "add") return { body: shape as Shape3D, summary }
      shape.delete()
      throw new InputError(ta("还没有实体，没有东西可以减", "No solid yet: nothing to subtract from"))
    }
    const out = booleanSolid(mode, body, shape as Shape3D)
    shape.delete()
    return { body: out, summary }
  },
}
