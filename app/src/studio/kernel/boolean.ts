import { getOC, isShape3D, type AnyShape, type Shape3D } from "replicad"
import { ta } from "../../lib/agent-lang"
import { own } from "./topo"

/**
 * The two-shape OCCT constructors already perform the boolean. In particular,
 * rebuilding the whole operation on an array repeats all its intersections.
 * Keep the same-domain cleanup and angular tolerance of replicad's solid ops.
 * The thread builder uses the empty constructor and sets options before Build.
 */
export function booleanSolid(mode: "add" | "cut" | "intersect", a: Shape3D, b: Shape3D, simplify = true): Shape3D {
  const oc = getOC()
  const Operation = mode === "add" ? oc.BRepAlgoAPI_Fuse : mode === "cut" ? oc.BRepAlgoAPI_Cut : oc.BRepAlgoAPI_Common
  const op = new Operation(a.wrapped, b.wrapped)
  try {
    if (!op.IsDone()) op.Build()
    if (simplify) op.SimplifyResult(true, true, 0.001)
    const result = own<AnyShape>(op.Shape())
    if (isShape3D(result)) return result
    result.delete()
    throw new Error(ta("布尔运算的结果不是实体", "Boolean result is not a solid"))
  } finally {
    op.delete()
  }
}
