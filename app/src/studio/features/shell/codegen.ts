import type { FeatureOf } from "../../dsl"
import { faces, py } from "../../build123d"

export function shell(f: FeatureOf<"shell">): string[] {
  return [`part = offset(part, amount=-${py(f.t)}, openings=${faces(f.open)})`]
}
