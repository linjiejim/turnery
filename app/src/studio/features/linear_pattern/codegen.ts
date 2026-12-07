import type { FeatureOf, Tree } from "../../dsl"
import { DIR_VEC, modeOf, py, pyInt, ref } from "../../build123d"

export function linear_pattern(f: FeatureOf<"linear_pattern">, tree: Tree): string[] {
  const v = `Vector${DIR_VEC[f.dir]} * ${py(f.spacing)}`
  const v2 = f.dir2 && f.count2 !== undefined && f.spacing2 !== undefined ? `Vector${DIR_VEC[f.dir2]} * ${py(f.spacing2)}` : null
  const rng = v2 ? `for i in range(${pyInt(f.count)}) for j in range(${pyInt(f.count2!)}) if i or j` : `for i in range(1, ${pyInt(f.count)})`
  const move = v2 ? `Pos(${v} * i + ${v2} * j)` : `Pos(${v} * i)`
  return f.features.map((id) => `for copy in [${move} * ${ref("tool", id)} ${rng}]:\n    part = part ${modeOf(tree, id) === "cut" ? "-" : "+"} copy`)
}
