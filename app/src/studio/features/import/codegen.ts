import { ta } from "../../../lib/agent-lang"
import type { FeatureOf } from "../../dsl"
import { combine, py, ref } from "../../build123d"

export function importStep(f: FeatureOf<"import">): string[] {
  const v = ref("tool", f.id)
  const out = [`${v} = import_step(${JSON.stringify(f.file)})  ${ta("# 相对零件文件所在的文件夹", "# relative to the part file's folder")}`]
  for (const r of f.rotate ?? []) out.push(`${v} = ${v}.rotate(Axis.${r.axis}, ${py(r.angle)})`)
  if (f.at) out.push(`${v} = ${v}.translate((${f.at.map(py).join(", ")}))`)
  const mode = f.mode ?? "reference"
  if (mode === "reference") return [...out, ta(`# 参考体：只用来对齐和核对间隙，不并入零件`, `# Reference body: only for alignment and clearance checks, not merged into the part`)]
  return [...out, combine(f.id, mode)]
}
