// Drafting faces of a solid, for the draft feature and tapered extrusions.
import { asDir, getOC, isShape3D, makePln, type AnyShape, type Face, type Plane, type Shape3D } from "replicad"
import { own } from "./topo"
import { ta } from "../../lib/agent-lang"

/**
 * `body` with each of `faces` tilted by `angle`° where it crosses `neutral`; a positive angle takes
 * material away on the side the plane's normal points to. Faces that meet a drafted one smoothly (the
 * rounded corners of a rounded outline) are drafted with it.
 *
 * Not replicad's `draft`: that passes Flag=false to BRepOffsetAPI_DraftAngle.Add, which stops the
 * draft spreading to smooth neighbours, so a cylinder fails and a rounded corner comes out at the
 * wrong angle (4.24° for 3°); and it never asks OpenCascade whether the draft worked.
 */
export function draftFaces(body: Shape3D, faces: Face[], angle: number, neutral: Plane): Shape3D {
  const oc = getOC()
  const builder = new oc.BRepOffsetAPI_DraftAngle(body.wrapped)
  const dir = asDir(neutral.zDir)
  const pln = makePln(neutral.origin, neutral.zDir)
  try {
    faces.forEach((f, i) => {
      builder.Add(f.wrapped, dir, (angle * Math.PI) / 180, pln, true)
      if (!builder.AddDone()) throw failure(ta(`选中的第 ${i + 1} 个面拔不了模`, `selected face ${i + 1} can't be drafted`))
    })
    builder.Build()
    if (!builder.IsDone()) throw failure(ta("拔模后的面没能接回一个实体", "the drafted faces couldn't be joined back into a solid"))
    const out = own<AnyShape>(builder.ModifiedShape(body.wrapped))
    if (!isShape3D(out)) {
      out.delete()
      throw failure(ta("拔模后不是实体", "the result isn't a solid"))
    }
    return out
  } finally {
    builder.delete()
    dir.delete()
    pln.delete()
  }
}

/** Reads in a feature's "failed" message like the errors OpenCascade throws: the class, then what went wrong. */
function failure(message: string) {
  const e = new Error(message)
  e.name = "BRepOffsetAPI_DraftAngle"
  return e
}
