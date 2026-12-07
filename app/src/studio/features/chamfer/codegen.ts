import type { FeatureOf } from "../../dsl"
import { edges, py } from "../../build123d"

export function chamfer(f: FeatureOf<"chamfer">): string[] {
  return [`part = chamfer(${edges(f.edges)}, length=${py(f.d)})`]
}
