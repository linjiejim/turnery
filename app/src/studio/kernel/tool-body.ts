// Tool bodies: what extrusions, revolves, holes, sweeps and lofts make, applied to the body (add, cut,
// intersect) and copied by patterns and mirrors.
import { getOC, makeCompound, measureShapeVolumeProperties, type Shape3D } from "replicad"
import { MAX_COUNT } from "../limits"
import { ta } from "../../lib/agent-lang"
import { looseBoundsOf, volumeOf } from "./body"
import { booleanSolid } from "./boolean"
import { InputError } from "./errors"
import { closest, TOUCH } from "./proximity"
import { countOf, own, solidsOf } from "./topo"
import type { Tool } from "./types"
import { fmt, type V3 } from "./vec"

/**
 * Longer than the body is across, with room: through-all cuts, slabs and projections reach past it. Only
 * "long enough" counts, so the quick loose box does: the optimal one was a good share of a rebuild.
 */
export function bigLength(body: Shape3D | null) {
  const box = body ? looseBoundsOf(body.wrapped) : null
  if (!box) return 1000
  const [a, b] = box
  return 2 * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + 10
}

/** `quiet`: preparing a component, where nobody reads the diagnostics. */
export function applyTool(body: Shape3D | null, tool: Shape3D, mode: "add" | "cut" | "intersect", warnings: string[], quiet = false): Shape3D {
  if (mode === "intersect") {
    if (!body) throw new InputError(ta("还没有实体，不能求交", "No solid yet: can't intersect"))
    const next = booleanSolid("intersect", body, tool)
    const v = measureShapeVolumeProperties(next).volume
    if (v < 1e-9) {
      next.delete()
      throw new InputError(ta("求交后什么都没剩下：工具体和实体不重叠", "Nothing is left after the intersect: the tool body and the solid don't overlap"))
    }
    return next
  }
  if (mode === "cut") {
    if (!body) throw new InputError(ta("还没有实体，不能切除", "No solid yet: can't cut"))
    const before = quiet ? 0 : volumeOf(body)
    const next = booleanSolid("cut", body, tool)
    const after = quiet ? 0 : volumeOf(next)
    if (!quiet && Math.abs(before - after) < 1e-6 * Math.max(1, before)) warnings.push(ta("切除没有碰到实体，模型没有变化", "The cut doesn't touch the solid: the model didn't change"))
    return next
  }
  // Booleans already unify same-domain faces; the first solid needs it too,
  // or an extruded circle keeps two half-cylinders and two half-arcs per rim.
  const solidsBefore = body && !quiet ? countOf(body, "solid") : 0
  const next = body ? booleanSolid("add", body, tool) : unified(tool)
  if (body && !quiet) {
    const before = volumeOf(body)
    const after = volumeOf(next)
    if (Math.abs(after - before) < 1e-6 * Math.max(1, before)) warnings.push(ta("加的料完全在原实体里面，模型没有变化", "The added material is entirely inside the solid: the model didn't change"))
  }
  const solids = countOf(next, "solid")
  if (body && !quiet && solids > solidsBefore) {
    // Apart, or touching only along an edge or at a point (sharing a face would have merged them).
    const c = closest(tool, body)
    warnings.push(
      c && c.d > TOUCH
        ? ta(`新加的料离已有实体 ${fmt(c.d)} mm，没接上：现在是 ${solids} 个不相连的实体`, `The new material is ${fmt(c.d)} mm from the existing solid and doesn't join it: there are now ${solids} separate solids`)
        : ta(
            `新加的料只碰到已有实体的边或点，没有共用的面：合并后还是 ${solids} 个不相连的实体`,
            `The new material touches the existing solid only along an edge or at a point, with no shared face: after merging there are still ${solids} separate solids`,
          ),
    )
  } else if (solids > 1) warnings.push(ta(`现在是 ${solids} 个不相连的实体`, `There are now ${solids} separate solids`))
  return next
}

function unified(tool: Shape3D): Shape3D {
  const copy = tool.clone()
  const out = copy.simplify()
  copy.delete()
  return out
}

/** Counts may be expressions; they must land on a whole number, and not one that would freeze the tab. */
export function count(v: number, min: number, what: string): number {
  const r = Math.round(v)
  if (Math.abs(v - r) > 1e-6 || r < min) throw new InputError(ta(`${what}要是不小于 ${min} 的整数，现在是 ${fmt(v)}`, `The ${what} must be a whole number no less than ${min}; it is ${fmt(v)}`))
  if (r > MAX_COUNT) throw new InputError(ta(`${what}最多 ${MAX_COUNT}，现在是 ${r}`, `The ${what} can be at most ${MAX_COUNT}; it is ${r}`))
  return r
}

/** Patterns and mirrors: each source tool moved by every move, applied in the source's own mode. */
export function copyTools(body: Shape3D, sources: Tool[], moves: ((s: Shape3D) => Shape3D)[], summary: string, warnings: string[], quiet: boolean) {
  // A pattern of a pattern (or of a many-hole feature) multiplies: count the bodies this step makes.
  const made = sources.reduce((n, s) => n + countOf(s.tool, "solid"), 0) * moves.length
  if (made > MAX_COUNT) throw new InputError(ta(`这一步要复制出 ${made} 个实体，最多 ${MAX_COUNT} 个`, `This step would copy out ${made} solids; at most ${MAX_COUNT}`))
  if (sources.some((s) => s.mode === "intersect")) throw new InputError(ta("求交的特征不能阵列或镜像", "An intersect feature can't be patterned or mirrored"))
  let cur = body
  const tools: Tool[] = []
  for (const { tool, mode } of sources) {
    const copies = moves.map((m) => m(tool.clone()))
    const comp = makeCompound(copies) as unknown as Shape3D
    const next = applyTool(cur, comp, mode, warnings, quiet)
    if (cur !== body) cur.delete()
    cur = next
    tools.push({ tool: comp, mode })
  }
  return { body: cur, tools, summary }
}

/** Middle of the first tool a pattern copies. */
export function centerOf(tools: Tool[]): V3 | null {
  if (!tools.length) return null
  const [a, b] = tools[0].tool.boundingBox.bounds as [V3, V3]
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]
}

/**
 * A sketch may hold regions that overlap (a text's strokes): its extrusion is
 * then several solids crossing each other, which a boolean can't take as a
 * tool. Fuse them; separate ones come out as separate solids of the compound.
 */
export function mergeOverlaps(shape: Shape3D): Shape3D {
  const solids = solidsOf(shape)
  const boxes = solids.map((s) => s.boundingBox.bounds as [V3, V3])
  const meet = (a: [V3, V3], b: [V3, V3]) => [0, 1, 2].every((k) => a[0][k] <= b[1][k] + 1e-9 && b[0][k] <= a[1][k] + 1e-9)
  const crossing = boxes.some((a, i) => boxes.some((b, j) => j > i && meet(a, b)))
  if (!crossing) {
    solids.forEach((s) => s.delete())
    return shape
  }
  // One fuse with every other solid as a tool: five hanzi take 0.27 s instead of
  // 1.4 s fused pair by pair, and the wasm heap grows a quarter as much. No
  // same-domain clean-up: on these polyline walls it loses whole strokes (偶 kept
  // a quarter of its area). The body's own boolean cleans up afterwards.
  const oc = getOC() as unknown as OCFuse
  const args = new oc.NCollection_List_TopoDS_Shape()
  const tools = new oc.NCollection_List_TopoDS_Shape()
  const progress = new oc.Message_ProgressRange()
  const fuse = new oc.BRepAlgoAPI_Fuse()
  try {
    args.Append(solids[0].wrapped)
    for (const s of solids.slice(1)) tools.Append(s.wrapped)
    fuse.SetArguments(args)
    fuse.SetTools(tools)
    fuse.Build(progress)
    if (!fuse.IsDone()) throw new Error(ta("重叠的笔画没能合并", "Couldn't merge the overlapping strokes"))
    return own(fuse.Shape())
  } finally {
    for (const x of [fuse, progress, args, tools, ...solids, shape]) x.delete()
  }
}

type OCList = { Append(s: unknown): unknown; delete(): void }
type OCFuse = {
  NCollection_List_TopoDS_Shape: new () => OCList
  Message_ProgressRange: new () => { delete(): void }
  BRepAlgoAPI_Fuse: new () => { SetArguments(l: OCList): void; SetTools(l: OCList): void; Build(p: unknown): void; IsDone(): boolean; Shape(): unknown; delete(): void }
}
