// Reference bodies (an imported board, the parts around a part edited in its assembly): where a selector
// looks when `of` names one, and finding a face or edge by its hash on them too. They are there to
// measure against and to place things on; they are never edited.
import type { Shape3D } from "replicad"
import { countOf, compoundOf } from "./topo"
import type { Ref, Step } from "./types"

/**
 * Where a selector looks: a reference body's faces when `of` names one (an imported board, the part
 * next door in an assembly), else the model's.
 */
export function facesSource(step: Step, of: string | undefined, context: Ref[]): { shape: Shape3D; origins: string[]; ref: boolean } | null {
  const ref = of ? [...(step.refs ?? []), ...context].find((r) => r.id === of || r.name === of) : undefined
  if (ref) return { shape: ref.shape as Shape3D, origins: new Array(countOf(ref.shape as Shape3D, "face")).fill(of), ref: true }
  return step.body ? { shape: step.body, origins: step.origins, ref: false } : null
}

/** The model and its reference bodies as one shape, for finding a face or edge by its hash wherever it is. */
export function withRefs<T>(step: Step, context: Ref[], fn: (shape: Shape3D) => T): T {
  const refs = [...(step.refs ?? []), ...context]
  if (!refs.length) return fn(step.body!)
  const all = compoundOf([step.body!, ...refs.map((r) => r.shape)])
  try {
    return fn(all)
  } finally {
    all.delete()
  }
}
