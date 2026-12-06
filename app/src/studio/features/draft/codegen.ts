import type { FeatureOf } from "../../dsl"
import { faces, plane, py } from "../../build123d"

export function draft(f: FeatureOf<"draft">): string[] {
  return [`part = draft(${faces(f.faces)}, ${f.neutral.face ? `Plane(${faces(f.neutral.face)}[0])` : plane(f.neutral)}, ${py(f.angle)})`]
}
