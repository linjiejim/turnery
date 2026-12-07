// Text the model (or a curious learner) can read about a step's body: its size, its faces and edges (a
// selector can filter them), the reference bodies, and how the parts of a multi-part model meet.
import type { Shape3D } from "replicad"
import type { Scope } from "../expr"
import { agentLang, ta } from "../../lib/agent-lang"
import { sizeOf, stats } from "./body"
import { describeError } from "./errors"
import { analyzeSeams, formatSeamsReport, type SeamPart } from "./seams"
import { describeEdge, describeFace, disposeInfos, edgeInfos, faceInfos, selectEdges, selectFaces } from "./select"
import { countOf } from "./topo"
import type { Ref, Step } from "./types"
import { fmt, type V3 } from "./vec"
import { many } from "./words"

const moreFaces = (n: number) => ta(`\n…共 ${n} 个面`, `\n…${n} faces in all`)
const moreEdges = (n: number) => ta(`\n…共 ${n} 条边`, `\n…${n} edges in all`)

/**
 * `step`: the step to read (the last that built up to it). `context`: the assembly around a part edited
 * in it, `selfName`: this part's name there.
 */
export function inspectText(step: Step | null, what: "body" | "faces" | "edges" | "seams", selector: unknown, scope: Scope, context: Ref[], selfName: string | null): string {
  if (what === "seams") {
    if (!step?.body) return ta("还没有实体。", "No solid yet.")
    const own: SeamPart[] = step.parts?.length
      ? step.parts.map((p) => ({ name: p.name, body: p.body, standard: p.standard, bites: p.bites }))
      : [{ name: selfName ?? step.mainName ?? ta("当前零件", "Current part"), body: step.body }]
    const seamParts = [...own]
    for (const r of context) {
      if (!seamParts.some((p) => p.name === r.name)) seamParts.push({ name: r.name, body: r.shape as Shape3D, standard: r.standard, bites: r.bites })
    }
    if (seamParts.length < 2) return formatSeamsReport([], seamParts.length)
    // In an assembly's context: this part's seams, not the ones its neighbours make with each other.
    const focus = context.length ? own.map((p) => p.name) : undefined
    const skipped: string[] = []
    const reports = analyzeSeams(seamParts, { focus, skipped })
    return formatSeamsReport(reports, seamParts.length, skipped)
  }
  // Reference bodies (`import`): where they are, and — with `of` naming one — their own faces and edges.
  const refs = step?.refs ?? []
  const ref = refs.find((r) => r.id === (selector as { of?: unknown } | undefined)?.of)
  if (ref && what !== "body") {
    const shape = ref.shape as Shape3D
    const faces = faceInfos(shape, new Array(countOf(shape, "face")).fill(ref.id))
    try {
      if (what === "faces") {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const list = selectFaces(selector as any, faces, scope)
        return list.slice(0, 40).map(describeFace).join("\n") + (list.length > 40 ? moreFaces(list.length) : "")
      }
      const edges = edgeInfos(shape, faces)
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const list = selectEdges(selector as any, edges, faces, scope)
        return list.slice(0, 40).map(describeEdge).join("\n") + (list.length > 40 ? moreEdges(list.length) : "")
      } finally {
        disposeInfos([], edges)
      }
    } catch (e) {
      return describeError(e).message
    } finally {
      disposeInfos(faces)
    }
  }
  const refLines = refs.map((r) => {
    const [a, b] = r.shape.boundingBox.bounds as [V3, V3]
    const size = sizeOf(r.shape)
    return ta(
      `参考体 ${r.id}（${r.name}）：包围盒 X ${fmt(a[0])}…${fmt(b[0])}，Y ${fmt(a[1])}…${fmt(b[1])}，Z ${fmt(a[2])}…${fmt(b[2])}，尺寸 ${size.map(fmt).join(" × ")} mm。它自己的面和边：inspect faces / edges 加 of: "${r.id}"`,
      `Reference body ${r.id} (${r.name}): bounding box X ${fmt(a[0])}…${fmt(b[0])}, Y ${fmt(a[1])}…${fmt(b[1])}, Z ${fmt(a[2])}…${fmt(b[2])}, size ${size.map(fmt).join(" × ")} mm. Its own faces and edges: inspect faces / edges with of: "${r.id}"`,
    )
  })
  const none = ta("还没有实体。", "No solid yet.")
  if (!step?.body) return what === "body" && refLines.length ? [none, ...refLines].join("\n") : none
  if (what === "body" && agentLang() === "en") {
    const s = stats(step.body)
    return [
      `Bounding box X ${fmt(s.bbox[0][0])}…${fmt(s.bbox[1][0])}, Y ${fmt(s.bbox[0][1])}…${fmt(s.bbox[1][1])}, Z ${fmt(s.bbox[0][2])}…${fmt(s.bbox[1][2])}`,
      `Size ${s.size.map(fmt).join(" × ")} mm, volume ${fmt(s.volume / 1000)} cm³, center of mass (${s.centerOfMass.map(fmt).join(", ")})`,
      `${many(s.solids, "", "solid")}, ${many(s.faces, "", "face")}, ${many(s.edges, "", "edge")}`,
      ...(step.parts && step.parts.length > 1
        ? [
            `Parts: ${step.parts
              .map((p) => {
                const ps = stats(p.body)
                return `${p.name} (${ps.size.map(fmt).join(" × ")} mm, Z ${fmt(ps.bbox[0][2])}…${fmt(ps.bbox[1][2])}, volume ${fmt(ps.volume / 1000)} cm³)`
              })
              .join("; ")}`,
          ]
        : []),
      ...refLines,
    ].join("\n")
  }
  if (what === "body") {
    const s = stats(step.body)
    return [
      `包围盒 X ${fmt(s.bbox[0][0])}…${fmt(s.bbox[1][0])}，Y ${fmt(s.bbox[0][1])}…${fmt(s.bbox[1][1])}，Z ${fmt(s.bbox[0][2])}…${fmt(s.bbox[1][2])}`,
      `尺寸 ${s.size.map(fmt).join(" × ")} mm，体积 ${fmt(s.volume / 1000)} cm³，质心 (${s.centerOfMass.map(fmt).join(", ")})`,
      `${s.solids} 个实体，${s.faces} 个面，${s.edges} 条边`,
      ...(step.parts && step.parts.length > 1
        ? [
            `零件：${step.parts
              .map((p) => {
                const ps = stats(p.body)
                return `${p.name}（${ps.size.map(fmt).join(" × ")} mm，Z ${fmt(ps.bbox[0][2])}…${fmt(ps.bbox[1][2])}，体积 ${fmt(ps.volume / 1000)} cm³）`
              })
              .join("；")}`,
          ]
        : []),
      ...refLines,
    ].join("\n")
  }
  const faces = faceInfos(step.body, step.origins)
  try {
    if (what === "faces") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const list = selector ? selectFaces(selector as any, faces, scope) : faces
      return list.slice(0, 40).map(describeFace).join("\n") + (list.length > 40 ? moreFaces(list.length) : "")
    }
    const edges = edgeInfos(step.body, faces)
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const list = selector ? selectEdges(selector as any, edges, faces, scope) : edges
      return list.slice(0, 40).map(describeEdge).join("\n") + (list.length > 40 ? moreEdges(list.length) : "")
    } finally {
      disposeInfos([], edges)
    }
  } catch (e) {
    return describeError(e).message
  } finally {
    disposeInfos(faces)
  }
}
