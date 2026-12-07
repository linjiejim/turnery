import { ta } from "../../../lib/agent-lang"
import type { FeatureOf } from "../../dsl"
import { AXIS, combine, py, ref } from "../../build123d"

export function revolve(f: FeatureOf<"revolve">): string[] {
  const turn = f.symmetric ? `-(${py(f.angle ?? 360)}) / 2` : f.start !== undefined ? py(f.start) : null
  const rot = turn ? [`${ref("tool", f.id)} = ${ref("tool", f.id)}.rotate(${AXIS[f.axis]}, ${turn})  ${ta("# 起始角", "# start angle")}`] : []
  return [`${ref("tool", f.id)} = revolve(${ref("sk", f.sketch)},axis=${AXIS[f.axis]}${f.angle !== undefined ? `, revolution_arc=${py(f.angle)}` : ""})`, ...rot, combine(f.id, f.mode)]
}
