import { ta } from "../../../lib/agent-lang"
import type { FeatureOf } from "../../dsl"
import { py, sketchPlane } from "../../build123d"

export function split(f: FeatureOf<"split">): string[] {
  const [back, front] = f.parts
  return [
    `split_plane = ${sketchPlane(f.by)}`,
    `parts = {${JSON.stringify(back)}: split(part, bisect_by=split_plane, keep=Keep.BOTTOM), ${JSON.stringify(front)}: split(part, bisect_by=split_plane, keep=Keep.TOP)}`,
    ...(f.lip
      ? (() => {
          const on = f.lip.part ?? front
          const other = on === front ? back : front
          const into = on === front ? "-split_plane.z_dir" : "split_plane.z_dir"
          const arg = (v: number | string | undefined, d: number) => (v === undefined ? String(d) : py(v))
          return [
            ta("# 盖子内止口（split 的 lip）", "# The lid's inner lip (split's lip)"),
            `parts[${JSON.stringify(on)}] = inner_lip(parts[${JSON.stringify(on)}], parts[${JSON.stringify(other)}], part, split_plane, ${into}, ${arg(f.lip.w, 1.2)}, ${arg(f.lip.h, 3)}, ${arg(f.lip.fit, 0.2)}, ${arg(f.lip.chamfer, 0.4)})`,
          ]
        })()
      : []),
    "part = Compound(list(parts.values()))",
  ]
}
