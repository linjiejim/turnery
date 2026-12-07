// Hints about what a step left that's unlikely to be meant: slivers (faces almost nothing in area) and
// slits or walls too thin to make.
import { measureArea, type Shape3D } from "replicad"
import { agentLang, ta } from "../../lib/agent-lang"
import { padBox, MESH_SLACK } from "./plane"
import { narrowSpot } from "./proximity"
import { facesOf, solidsOf } from "./topo"
import type { Step } from "./types"
import { fmt } from "./vec"
import { many } from "./words"

/** New faces smaller than this (mm²) are reported as slivers. */
const SLIVER_AREA = 0.01

/** Areas of the tool's own faces small enough to count as slivers. */
function toolSlivers(tool: Shape3D): number[] {
  const faces = facesOf(tool)
  try {
    return faces.map((f) => measureArea(f)).filter((a) => a < SLIVER_AREA)
  } finally {
    faces.forEach((f) => f.delete())
  }
}

/** New faces too small to be meant: two faces nearly coinciding, or a cut grazing a face. `lettering`: made from a sketch with text. */
export function slivers(step: Step, lettering: boolean): string | null {
  if (!step.body || !step.status.some((s) => s === "new")) return null
  const faces = facesOf(step.body)
  try {
    // The faces' signatures measured their areas already (the same integration).
    const areas = step.sigs.length === faces.length ? step.sigs.map((s) => s.area) : faces.map((f) => measureArea(f))
    const total = areas.reduce((a, b) => a + b, 0)
    let tiny = areas.filter((a, i) => step.status[i] === "new" && a < SLIVER_AREA && a < 1e-5 * total)
    if (!tiny.length) return null
    // Lettering: where a glyph's strokes cross (the leg of an R into its bowl) the
    // fused strokes keep a wall a few µm wide. It is the font's shape, already in
    // the tool before any boolean; only slivers the boolean made are reported.
    if (lettering) {
      const own = (step.tools ?? []).flatMap((t) => toolSlivers(t.tool))
      tiny = tiny.filter((a) => {
        const k = own.findIndex((b) => Math.abs(a - b) <= 1e-3 * b + 1e-9)
        if (k < 0) return true
        own.splice(k, 1)
        return false
      })
      if (!tiny.length) return null
    }
    return ta(
      `生成了 ${tiny.length} 个极小的面（最小 ${Math.min(...tiny).toPrecision(2)} mm²）：多半是两个面几乎重合，或者切除擦着面切过去`,
      `Made ${many(tiny.length, "", "tiny face")} (smallest ${Math.min(...tiny).toPrecision(2)} mm²): most likely two faces almost coincide, or a cut grazes a face`,
    )
  } finally {
    faces.forEach((f) => f.delete())
  }
}

/**
 * A slit or a thin wall this step left: faces of the same solid facing each other closer than a
 * 3D printer can make (proximity.ts). Skipped on big bodies (it's a hint, not worth seconds).
 */
export function narrows(step: Step): string | null {
  if (!step.body) return null
  const fresh = step.status.filter((s) => s === "new").length
  if (!fresh || fresh > 150 || step.status.length > 3000) return null
  const faces = facesOf(step.body)
  const solids = solidsOf(step.body)
  try {
    // Which solid each face is on: parts and pieces that are apart on purpose aren't compared.
    const group = faces.map(() => 0)
    if (solids.length > 1) {
      const byHash = new Map<number, number[]>()
      faces.forEach((f, i) => byHash.set(f.hashCode, [...(byHash.get(f.hashCode) ?? []), i]))
      solids.forEach((so, k) => {
        for (const sf of facesOf(so)) {
          for (const i of byHash.get(sf.hashCode) ?? []) if (faces[i].isSame(sf)) group[i] = k
          sf.delete()
        }
      })
    }
    // Boxes from the display mesh (each face's triangles, padded by more than the mesh's deflection):
    // exact boxes of spline faces took seconds per step, and this only picks which pairs to measure.
    const boxes = step.sigs.length === faces.length ? step.sigs.map((s) => (s.box ? padBox(s.box, MESH_SLACK) : null)) : undefined
    const spot = narrowSpot(faces, step.status.map((s) => s === "new"), group, undefined, boxes)
    if (!spot) return null
    const p = `(${spot.at.map((x) => fmt(x)).join(", ")})`
    if (agentLang() === "en")
      return spot.kind === "slit"
        ? `Left a narrow slit only ${fmt(spot.d)} mm wide (near ${p}): two faces facing each other this close are most likely misaligned and meant to touch. If the gap is on purpose, 3D printing usually needs at least 0.4 mm`
        : `Left a thin wall only ${fmt(spot.d)} mm thick (near ${p}): 3D printing usually needs at least 0.8 mm (two line widths), injection molding about 1 mm. If it's this thin on purpose, ignore this`
    const at = `${p} 附近`
    return spot.kind === "slit"
      ? `留下了一条只有 ${fmt(spot.d)} mm 的窄缝（${at}）：两个面对面的面隔得这么近，多半是没对齐、本来要贴上；有意留缝的话，3D 打印一般至少要 0.4 mm`
      : `留下了只有 ${fmt(spot.d)} mm 的薄壁（${at}）：3D 打印一般至少要 0.8 mm（两圈线宽），注塑约 1 mm；有意这么薄就可以不管`
  } finally {
    faces.forEach((f) => f.delete())
    solids.forEach((so) => so.delete())
  }
}
