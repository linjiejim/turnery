import { ta } from "../../../lib/agent-lang"
import type { FeatureOf, Tree } from "../../dsl"
import { combine, faces, py, ref } from "../../build123d"

export function extrude(f: FeatureOf<"extrude">, tree: Tree): string[] {
  const src = tree.features.find((x) => x.id === f.sketch)
  const open = src?.op === "sketch" && src.shapes.every((s) => s.type === "path")
  let sk = ref("sk", f.sketch)
  const out: string[] = []
  if (f.thin) {
    const t = py(f.thin.t)
    const side = f.thin.side ?? "center"
    if (open) {
      out.push(
        ta(
          `# 薄壁：沿开放的线长出厚 ${t} 的壁${side === "center" ? "" : "（build123d 的 trace 是两侧各一半，偏向一侧时位置会差半个壁厚）"}`,
          `# Thin wall: a wall ${t} thick along the open line${side === "center" ? "" : " (build123d's trace puts half on each side; with the wall on one side, the position is off by half the wall thickness)"}`,
        ),
      )
      out.push(`${ref("thin", f.id)} = trace(${ref("path", f.sketch)}, line_width=${t})`)
    } else {
      const [a, b] = side === "center" ? [`${t} / 2`, `${t} / 2`] : side === "inside" ? ["0", t] : [t, "0"]
      out.push(`${ref("thin", f.id)} = offset(${sk}, amount=${a}, kind=Kind.INTERSECTION) - offset(${sk}, amount=-${b}, kind=Kind.INTERSECTION)`)
    }
    sk = ref("thin", f.id)
  }
  const taper = f.draft !== undefined ? `, taper=${py(f.draft)}` : ""
  if (f.through) return [...out, `${ref("tool", f.id)} = extrude(${sk}, amount=1000, both=True)`, combine(f.id, "cut")]
  if (f.until === "next") return [...out, `${ref("tool", f.id)} = extrude(${sk}, until=Until.NEXT, target=part${f.direction === "reverse" ? `, dir=-${sk}.faces()[0].normal_at()` : ""})`, combine(f.id, f.mode)]
  if (f.until) {
    const off = f.until.offset !== undefined ? `.offset(-(${py(f.until.offset)}))` : ""
    return [
      ...out,
      ta("# 成形到面：拉得足够长，再用那个面所在的平面切掉多出来的部分", "# Up to face: extrude far enough, then cut off the excess with the plane of that face"),
      `${ref("limit", f.id)} = Plane(${faces(f.until.face)}[0])${off}`,
      `${ref("tool", f.id)} = split(extrude(${sk}, amount=1000${f.direction === "reverse" ? `, dir=-${sk}.faces()[0].normal_at()` : ""}), bisect_by=${ref("limit", f.id)}, keep=Keep.BOTTOM)`,
      combine(f.id, f.mode),
    ]
  }
  const d = py(f.distance ?? 0)
  if (f.onto)
    return [
      ...out,
      ta(
        "# 沿面等深：草图投影到面上，和面下（切除）或面上（加料）这一层求交",
        "# Constant depth along a face: project the sketch onto the face and intersect it with the layer under (cut) or over (add) the face",
      ),
      `${ref("tool", f.id)} = extrude(${sk}, amount=1000, both=True) & onto_band(${faces(f.onto)}[0], ${d}, cut=${f.mode === "cut" ? "True" : "False"}, plane=${ref("plane", f.sketch)})`,
      combine(f.id, f.mode),
    ]
  const opts = f.direction === "both" ? `amount=${d} / 2, both=True` : f.direction === "reverse" ? `amount=${d}, dir=-${sk}.faces()[0].normal_at()` : `amount=${d}`
  return [...out, `${ref("tool", f.id)} = extrude(${sk}, ${opts}${taper})`, combine(f.id, f.mode)]
}
