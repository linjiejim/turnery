import { ta } from "../../../lib/agent-lang"
import type { FeatureOf } from "../../dsl"

export function component(f: FeatureOf<"component">): string[] {
  return [
    ta(
      `# 装配里的零件 ${f.file}：装配不能导出成 build123d 代码，请分别导出每个零件`,
      `# Part ${f.file} in the assembly: an assembly can't be exported as build123d code; export each part separately`,
    ),
  ]
}
