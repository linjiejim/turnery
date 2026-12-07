import type { FeatureOf } from "../../dsl"
import { edges, py } from "../../build123d"

export function fillet(f: FeatureOf<"fillet">): string[] {
  return [`part = fillet(${edges(f.edges)}, radius=${py(f.r)})`]
}
