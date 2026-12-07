import type { FeatureOf } from "../../dsl"
import { combine, py, ref } from "../../build123d"

export function rib(f: FeatureOf<"rib">): string[] {
  return [`${ref("tool", f.id)} = rib(part, ${ref("plane", f.sketch)}, ${ref("pts", f.sketch)}, ${py(f.t)}${f.flip ? ", flip=True" : ""})`, combine(f.id, "add")]
}
