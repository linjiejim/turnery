import type { FeatureOf, Tree } from "../../dsl"
import { modeOf, py, pyInt, ref } from "../../build123d"

export function circular_pattern(f: FeatureOf<"circular_pattern">, tree: Tree): string[] {
  const total = f.angle !== undefined ? py(f.angle) : "360"
  const c = pyInt(f.count)
  const step = f.angle === undefined || Number(f.angle) >= 360 ? `360 / ${c}` : `${total} / (${c} - 1)`
  const rot = { X: "Rot(X=a)", Y: "Rot(Y=a)", Z: "Rot(Z=a)" }[f.axis]
  return f.features.map((id) => `for a in [${step} * i for i in range(1, ${c})]:\n    part = part ${modeOf(tree, id) === "cut" ? "-" : "+"} ${rot} * ${ref("tool", id)}`)
}
