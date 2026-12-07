import type { FeatureOf, Tree } from "../../dsl"
import { modeOf, plane, ref } from "../../build123d"

export function mirror(f: FeatureOf<"mirror">, tree: Tree): string[] {
  const about = plane({ plane: f.plane, offset: f.offset })
  if (!f.features?.length) return [`part = part + mirror(part, about=${about})`]
  return f.features.map((id) => `part = part ${modeOf(tree, id) === "cut" ? "-" : "+"} mirror(${ref("tool", id)}, about=${about})`)
}
