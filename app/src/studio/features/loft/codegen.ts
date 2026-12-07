import type { FeatureOf } from "../../dsl"
import { combine, ref } from "../../build123d"

export function loft(f: FeatureOf<"loft">): string[] {
  return [`${ref("tool", f.id)} = loft([${f.sketches.map((id) => ref("sk", id)).join(", ")}], ruled=${f.ruled ? "True" : "False"})`, combine(f.id, f.mode)]
}
