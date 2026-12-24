// What the window asks about the model: what was clicked (a description and a selector that picks exactly
// it), selectors for a set of clicked faces or edges, what a selector picks now, and measurements.
import { makeCompound, makeVertex, measureArea, type AnyShape } from "replicad"
import type { PickInfo } from "../annotations"
import { displayName, type EdgeSelector, type FaceSelector, type Tree } from "../dsl"
import type { Scope } from "../expr"
import { agentLang, byAgentLang, ta } from "../../lib/agent-lang"
import { sizeOf, stats } from "./body"
import { InputError } from "./errors"
import { betweenName, measure, shortest, type MeasureResult, type MeasureSpec, type MeasureTarget } from "./measure"
import { relation, TooComplex } from "./pieces"
import { slopeSketch } from "./plane"
import { TOUCH } from "./proximity"
import { facesSource, withRefs } from "./refs"
import { axisDir, disposeInfos, edgeInfos, faceInfos, groupEdgeSelector, groupFaceSelector, selectEdges, selectFaces, uniqueEdgeSelector, uniqueFaceSelector, type EdgeInfo } from "./select"
import { edgesOf, facesOf, isTangentLine } from "./topo"
import type { Ref, Step } from "./types"
import { fmt, r2, type V3 } from "./vec"
import { many, unclosed } from "./words"

type Target = { kind: "face" | "edge"; hash: number; point: V3 }

const lostTarget = () => ta("要量的面或边找不到了", "The face or edge to measure can't be found anymore")

/**
 * What the learner clicked on a step's body (by mesh hash): a description,
 * a selector verified to pick exactly it, and sketch coordinates on a face.
 */
export function pickInfo(step: Step | null, target: Target, tree: Tree, scope: Scope): PickInfo | null {
  if (!step?.body) return null
  const info = pickOn(step, target, tree, scope)
  const part = info && partOf(step, target.kind, target.hash)
  return info && part ? { ...info, where: `${part} · ${info.where}` } : info
}

/** The part a face or edge of a split body belongs to. */
function partOf(step: Step, kind: "face" | "edge", hash: number): string | null {
  if (!step.parts || step.parts.length < 2) return null
  for (const p of step.parts) {
    const items = kind === "face" ? facesOf(p.body) : edgesOf(p.body)
    const hit = items.some((x) => x.hashCode === hash)
    items.forEach((x) => x.delete())
    if (hit) return p.name
  }
  return null
}

function pickOn(step: Step, target: Target, tree: Tree, scope: Scope): PickInfo | null {
  if (!step.body) return null
  const faces = faceInfos(step.body, step.origins)
  const name = (id: string) => {
    const f = tree.features.find((x) => x.id === id)
    return f ? displayName(tree, f) : id
  }
  try {
    if (target.kind === "face") {
      const face = faces.find((f) => f.face.hashCode === target.hash)
      if (!face) return null
      const n = face.normal ? axisDir(face.normal) : null
      const en = agentLang() === "en"
      const kind = byAgentLang(
        { plane: "平面", cylinder: "圆柱面", cone: "圆锥面", sphere: "球面", torus: "环面", freeform: "自由曲面" },
        { plane: "Plane", cylinder: "Cylinder", cone: "Cone", sphere: "Sphere", torus: "Torus", freeform: "Freeform surface" },
      )[face.kind]
      const facing = !n
        ? null
        : en
          ? `facing ${{ "+Z": "up", "-Z": "down", "+X": "right (+X)", "-X": "left (-X)", "+Y": "back (+Y)", "-Y": "front (-Y)" }[n]}`
          : `朝${{ "+Z": "上", "-Z": "下", "+X": "右（+X）", "-X": "左（-X）", "+Y": "后（+Y）", "-Y": "前（-Y）" }[n]}`
      const what = [kind, facing && `${facing}${n?.[1] === "Z" ? (en ? ` (${n})` : `（${n}）`) : ""}`, face.radius !== undefined && `R${fmt(face.radius)}`].filter(Boolean).join(" · ")
      const origins = face.origin && face.origin !== "?" ? [face.origin] : []
      const plane = n ? ({ Z: "XY", Y: "XZ", X: "YZ" } as const)[n[1] as "X" | "Y" | "Z"] : null
      const uv = (p: V3): [number, number] => (plane === "XY" ? [p[0], p[1]] : plane === "XZ" ? [p[0], p[2]] : [p[1], p[2]])
      return {
        kind: "face",
        hash: target.hash,
        point: target.point,
        what,
        where: origins.length ? ta(`来自「${name(origins[0])}」`, `from “${name(origins[0])}”`) : ta("来源不明", "origin unknown"),
        origins,
        facts: ta(`面积 ${fmt(measureArea(face.face))} mm²`, `Area ${fmt(measureArea(face.face))} mm²`),
        selector: uniqueFaceSelector(face, faces, scope, target.point),
        sketch:
          plane && n
            ? { plane, offset: r2(face.center["XYZ".indexOf(n[1])]), uv: uv(target.point).map(r2) as [number, number] }
            : face.kind === "plane" && face.normal
              ? slopeSketch(face.center, face.normal, target.point)
              : null,
      }
    }
    const edges = edgeInfos(step.body, faces)
    try {
      const edge = edges.find((e) => e.edge.hashCode === target.hash)
      if (!edge) return null
      const d = edge.dir ? axisDir(edge.dir) : null
      const kind = byAgentLang({ line: "直线边", circle: "圆弧边", freeform: "曲线边" }, { line: "Line edge", circle: "Arc edge", freeform: "Curve edge" })[edge.kind]
      const what = [kind, d && ta(`沿 ${d[1]} 方向`, `along ${d[1]}`), edge.radius !== undefined && `R${fmt(edge.radius)}`].filter(Boolean).join(" · ")
      const origins = [...new Set(edge.faces.map((i) => faces[i]?.origin).filter((o): o is string => !!o && o !== "?"))]
      const where =
        origins.length === 0
          ? ta("来源不明", "origin unknown")
          : origins.length === 1
            ? ta(`「${name(origins[0])}」的面相交处`, `where faces of “${name(origins[0])}” meet`)
            : ta(`在「${name(origins[0])}」和「${name(origins[1])}」的面之间`, `between faces of “${name(origins[0])}” and “${name(origins[1])}”`)
      // Tangent line between a fillet and its neighbour: drawn like an edge, but there's no corner there.
      const smooth = isTangentLine(
        edge.faces.map((i) => faces[i].face),
        edge.mid,
      )
      return {
        kind: "edge",
        hash: target.hash,
        point: target.point,
        what,
        where,
        origins,
        facts: ta(`长 ${fmt(edge.length)} mm`, `Length ${fmt(edge.length)} mm`),
        selector: uniqueEdgeSelector(edge, edges, faces, scope, target.point),
        smooth,
        sketch: null,
      }
    } finally {
      disposeInfos([], edges)
    }
  } finally {
    disposeInfos(faces)
  }
}

/**
 * A selector for exactly these clicked faces / edges of `step`'s body (the body the step after it
 * starts from: what a fillet is applied to), with what it says and picks; null when there's no plain
 * description for this set.
 */
export function selectorFor(step: Step | null, kind: "face" | "edge", hashes: number[], scope: Scope): { selector: Record<string, unknown>; count: number } | null {
  if (!step?.body || !hashes.length) return null
  const faces = faceInfos(step.body, step.origins)
  try {
    if (kind === "face") {
      const targets = faces.filter((f) => hashes.includes(f.face.hashCode))
      const sel = targets.length === hashes.length ? groupFaceSelector(targets, faces, scope) : null
      return sel ? { selector: sel, count: targets.length } : null
    }
    const edges = edgeInfos(step.body, faces)
    try {
      const targets = edges.filter((e) => hashes.includes(e.edge.hashCode))
      const sel = targets.length === hashes.length ? groupEdgeSelector(targets, edges, faces, scope) : null
      return sel ? { selector: sel, count: targets.length } : null
    } finally {
      disposeInfos([], edges)
    }
  } finally {
    disposeInfos(faces)
  }
}

/** The edges around a face of `step`'s body (clicking a face in an edge box picks its rim). */
export function faceEdges(step: Step | null, faceHash: number): number[] {
  if (!step?.body) return []
  const faces = faceInfos(step.body, step.origins)
  const edges = edgeInfos(step.body, faces)
  try {
    const face = faces.find((f) => f.face.hashCode === faceHash)
    return face ? edges.filter((e) => e.faces.includes(face.index)).map((e) => e.edge.hashCode) : []
  } finally {
    disposeInfos(faces, edges)
  }
}

/** Mesh hashes a selector picks on `step`'s body (or a reference body `of` names); null when it no longer resolves. */
export function locate(step: Step | null, kind: "face" | "edge", selector: unknown, scope: Scope, context: Ref[]): number[] | null {
  const of = kind === "face" ? (selector as FaceSelector | undefined)?.of : ((selector as EdgeSelector | undefined)?.of ?? (selector as EdgeSelector | undefined)?.faces?.of)
  const src = step ? facesSource(step, of, context) : null
  if (!src) return null
  const faces = faceInfos(src.shape, src.origins)
  try {
    if (kind === "face") return selectFaces(selector as FaceSelector, faces, scope).map((f) => f.face.hashCode)
    const edges = edgeInfos(src.shape, faces)
    try {
      return selectEdges(selector as EdgeSelector, edges, faces, scope).map((e) => e.edge.hashCode)
    } finally {
      disposeInfos([], edges)
    }
  } catch {
    return null
  } finally {
    disposeInfos(faces)
  }
}

/** Sizes of one or two clicked faces / edges (or features, parts) of `step`'s body, and how they relate. */
export function measureOn(step: Step | null, targets: MeasureSpec[], tree: Tree, context: Ref[]): MeasureResult | null {
  if (!step?.body || !targets.length) return null
  const two = targets.slice(0, 2)
  if (two.every((t) => t.kind === "face" || t.kind === "edge" || t.kind === "point"))
    return measure(step.body, step.origins, two as MeasureTarget[]) ?? withRefs(step, context, (all) => measure(all, step.origins, two as MeasureTarget[]))
  const owned: AnyShape[] = []
  try {
    const items = two.map((t) => targetShape(step, t, owned, tree, context))
    if (items.length < 2) return { items: [items[0].item], between: [], segment: null }
    // A point and a feature or part: how far the point is from it (no overlap to look for).
    if (two.some((t) => t.kind === "point")) {
      const near = shortest(items[0].shape, items[1].shape)
      return { items: items.map((x) => x.item), between: near ? [{ name: betweenName("shortest"), value: `${fmt(near.d)} mm` }] : [], segment: near?.segment ?? null }
    }
    let r: ReturnType<typeof relation>
    try {
      r = relation(items[0].shape, items[1].shape, items[0].solid && items[1].solid)
    } catch (e) {
      if (!(e instanceof TooComplex)) throw e
      return { items: items.map((x) => x.item), between: [{ name: betweenName("shortest"), value: ta(`太复杂，没有算：${e.message}`, `Too complex, not worked out: ${e.message}`) }], segment: null }
    }
    const between = [{ name: betweenName("shortest"), value: r.d <= TOUCH ? ta("0（接触）", "0 (touching)") : `${fmt(r.d)} mm` }]
    if (r.overlap > 1e-6) between.push({ name: betweenName("overlap"), value: ta(`${fmt(r.overlap)} mm³（相交）`, `${fmt(r.overlap)} mm³ (intersecting)`) })
    else if (r.open.length) {
      const why = unclosed(two.flatMap((t, i) => (t.kind === "part" && r.open.includes(items[i].shape) ? [t.name] : [])))
      between.push({ name: betweenName("overlap"), value: ta(`量不了：${why}`, `can't measure: ${why}`) })
    }
    return { items: items.map((x) => x.item), between, segment: r.segment }
  } finally {
    owned.forEach((x) => x.delete())
  }
}

/** The shape a measure target stands for; shapes made here go into `owned` to be freed. */
function targetShape(step: Step, t: MeasureSpec, owned: AnyShape[], tree: Tree, context: Ref[]): { shape: AnyShape; solid: boolean; item: MeasureResult["items"][number] } {
  const body = step.body!
  if (t.kind === "part") {
    const part = step.parts?.find((p) => p.name === t.name)
    if (part) {
      const st = stats(part.body)
      return {
        shape: part.body,
        solid: true,
        item: { kind: "part", hash: -1, what: ta(`零件「${t.name}」`, `Part “${t.name}”`), facts: [ta(`体积 ${fmt(st.volume)} mm³`, `Volume ${fmt(st.volume)} mm³`), ta(`外形 ${st.size.map(fmt).join("×")}`, `Overall size ${st.size.map(fmt).join("×")}`)] },
      }
    }
    const ref = [...(step.refs ?? []), ...context].find((r) => r.name === t.name || r.id === t.name)
    if (ref)
      return {
        shape: ref.shape,
        solid: true,
        item: { kind: "part", hash: -1, what: ta(`参考体「${ref.name}」`, `Reference body “${ref.name}”`), facts: [ta(`外形 ${sizeOf(ref.shape).map(fmt).join("×")}`, `Overall size ${sizeOf(ref.shape).map(fmt).join("×")}`)] },
      }
    const names = [...(step.parts ?? []).map((p) => p.name), ...(step.refs ?? []).map((r) => r.name), ...context.map((r) => r.name)]
    throw new InputError(
      ta(
        `没有叫「${t.name}」的零件或参考体${names.length ? `：现在有 ${names.join("、")}` : "（还没有拆件，整个模型只有一个实体）"}`,
        `No part or reference body named “${t.name}”${names.length ? `: there are ${names.join(", ")}` : " (nothing is split yet: the whole model is one solid)"}`,
      ),
    )
  }
  if (t.kind === "point") {
    const shape = makeVertex(t.at) as AnyShape
    owned.push(shape)
    return { shape, solid: false, item: measure(body, step.origins, [t])?.items[0] ?? { kind: "point", hash: -1, what: ta("点", "Point"), facts: [] } }
  }
  // A face or an edge is found by its hash, on the model or on a reference body.
  if (t.kind === "face" || t.kind === "edge")
    return withRefs(step, context, (all) => {
      const fs = faceInfos(all, step.origins)
      const es = t.kind === "edge" ? edgeInfos(all, fs) : []
      try {
        const x = t.kind === "face" ? fs.find((f) => f.face.hashCode === t.hash) : es.find((e) => e.edge.hashCode === t.hash)
        if (!x) throw new InputError(lostTarget())
        const shape = ("face" in x ? x.face : x.edge).clone() as AnyShape
        owned.push(shape)
        const res = measure(all, step.origins, [t])
        return { shape, solid: false, item: res?.items[0] ?? { kind: t.kind, hash: t.hash, what: t.kind === "face" ? ta("面", "Face") : ta("边", "Edge"), facts: [] } }
      } finally {
        disposeInfos(fs, es)
      }
    })
  const faces = faceInfos(body, step.origins)
  const edges: EdgeInfo[] = []
  try {
    if (t.kind === "feature") {
      const mine = faces.filter((f) => f.origin === t.id)
      const f = tree.features.find((x) => x.id === t.id)
      if (!f) throw new InputError(ta(`找不到特征「${t.id}」`, `Can't find feature “${t.id}”`))
      if (!mine.length)
        throw new InputError(
          ta(`「${displayName(tree, f)}」生成的面现在都不在了（被后面的特征盖掉或切掉了）`, `None of the faces “${displayName(tree, f)}” made are left (later features covered or cut them away)`),
        )
      const shape = makeCompound(mine.map((x) => x.face.clone())) as unknown as AnyShape
      owned.push(shape)
      return { shape, solid: false, item: { kind: "feature", hash: -1, what: ta(`「${displayName(tree, f)}」的面`, `Faces of “${displayName(tree, f)}”`), facts: [many(mine.length, "个面", "face")] } }
    }
    throw new InputError(lostTarget())
  } finally {
    disposeInfos(faces, edges)
  }
}
