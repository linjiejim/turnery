// What the window draws for one step: the mesh with each face's status and origin, the edges, the parts
// (exploded, coloured), the reference bodies, the sketch outline and the cosmetic threads.
import { ownLook, type Appearance, type Look, type PartAppearance } from "../appearance"
import { boundsOf, volumeOf } from "./body"
import { explodeVectors } from "./explode"
import { disposeInfos, faceInfos } from "./select"
import { edgesOf, facesOf } from "./topo"
import type { DisplayData, Part, Ref, Step, Thread } from "./types"
import { add, dot, mul, type V3 } from "./vec"

/** What the display reads from the kernel. */
export type DisplaySource = {
  steps: Step[]
  /** The assembly around a part edited in context: drawn like reference bodies. */
  context: Ref[]
  /** The tree's own colour and finish (an unsplit body's look). */
  appearance: PartAppearance | undefined
  lastBuilt: (i: number) => Step | null
  /** Mesh a step's body, once. */
  meshed: (s: Step) => void
  lookOf: (p: Part) => Look
  layersOf: (p: Part) => { here?: Appearance; under: Look } | null
}

/** Mesh + per-face status of one step (default: the last that built). */
export function displayOf(src: DisplaySource, index?: number): DisplayData {
  const i = index ?? src.steps.findLastIndex((s) => s.result.state === "ok")
  const step = src.steps[i]
  const empty: DisplayData = { index: i, mesh: null, groups: [], edges: null, edgeGroups: [], sketch: null, bbox: null, threads: [] }
  if (!step) return empty
  const body = step.result.state === "ok" ? step : src.lastBuilt(i)
  const out: DisplayData = { ...empty, sketch: step.sketch ? step.sketch.lines.slice() : null }
  // Assemblies only place existing solids. Mesh the requested view once, rather
  // than re-triangulating every growing prefix of the assembly during rebuild.
  if (body) src.meshed(body)
  if (body?.body && body.mesh) {
    const faces = facesOf(body.body)
    const indexByHash = new Map(faces.map((f, k) => [f.hashCode, k]))
    faces.forEach((f) => f.delete())
    const isThisStep = body === step && step.ownsBody
    out.mesh = { vertices: body.mesh.vertices.slice(), normals: body.mesh.normals.slice(), triangles: body.mesh.triangles.slice() }
    out.groups = body.mesh.faceGroups.map((g) => {
      const k = indexByHash.get(g.faceId) ?? -1
      return {
        start: g.start,
        count: g.count,
        status: isThisStep && k >= 0 ? body.status[k] : "kept",
        origin: k >= 0 ? body.origins[k] : "?",
        hash: g.faceId,
      }
    })
    out.edges = body.edges ? body.edges.lines.slice() : null
    out.edgeGroups = body.edges ? body.edges.edgeGroups.map((g) => ({ start: g.start, count: g.count, hash: g.edgeId })) : []
    const bb = boundsOf(body.body)
    out.bbox = [[...bb[0]], [...bb[1]]] as [V3, V3]
    out.threads = threadRings(src.steps, src.steps.indexOf(body), body)
    // An assembly lists its parts even when there is one: each has a row (and a colour dot) in the sidebar.
    if (body.parts && (body.parts.length > 1 || body.parts.some((p) => p.hidden || p.trail))) {
      // Which part each face and edge belongs to, for colouring, hiding and exploding parts.
      const faceToPart = new Map<number, number>()
      const faceColor = new Map<number, string>()
      const edgeToPart = new Map<number, number>()
      const boxes = body.parts.map((p) => boundsOf(p.body))
      const exploded = explodeVectors(body.parts.map((p, k) => ({ name: p.name, box: boxes[k], base: p.explode, moves: !!p.auto, hint: p.explodeHint, volume: () => volumeOf(p.body) })))
      out.parts = body.parts.map((p, n) => {
        const fs = facesOf(p.body)
        const es = edgesOf(p.body)
        fs.forEach((f, i) => {
          faceToPart.set(f.hashCode, n)
          if (p.faceColors?.[i]) faceColor.set(f.hashCode, p.faceColors[i]!)
        })
        es.forEach((e) => edgeToPart.set(e.hashCode, n))
        fs.forEach((f) => f.delete())
        es.forEach((e) => e.delete())
        const [a, b] = boxes[n]
        const where = p.trail?.[0]
        // The innermost file is the part itself: what it names inside (a split piece) comes off the end.
        const piece = p.trail?.at(-1)?.sub
        const whole = piece && p.name.endsWith(`/${piece}`) ? p.name.slice(0, -piece.length - 1) : undefined
        // Which copy of its component it is, and the way its mates (or a written `explode`) say it
        // comes out: the assembly timeline flies it in along that way (assembly-steps.ts).
        const hint = p.explodeHint
        const copy = hint?.group ? Number(hint.group.slice(hint.group.lastIndexOf("#") + 1)) : undefined
        return {
          name: p.name,
          explode: exploded[n],
          center: mul(add(a, b), 0.5),
          hidden: p.hidden,
          look: src.lookOf(p),
          ...(copy !== undefined && Number.isFinite(copy) ? { copy } : {}),
          ...(hint?.dir ? { exit: hint.dir } : hint?.axis ? { axis: hint.axis } : {}),
          ...(where ? { component: where.component, ...(where.sub ? { sub: where.sub } : {}), ...(whole ? { whole } : {}), ...src.layersOf(p) } : {}),
        }
      })
      out.groups = out.groups.map((g) => ({ ...g, part: faceToPart.get(g.hash), ...(faceColor.has(g.hash) ? { color: faceColor.get(g.hash) } : {}) }))
      out.edgeGroups = out.edgeGroups.map((g) => ({ ...g, part: edgeToPart.get(g.hash) }))
    }
  }
  if (body?.body && !out.parts) {
    const only = body.parts?.length === 1 ? body.parts[0] : null
    out.look = only ? src.lookOf(only) : { ...ownLook(src.appearance, body.mainName), source: "part" }
    // A single STEP component: its own colours on its faces.
    if (only?.faceColors) {
      const fs = facesOf(only.body)
      const colors = new Map(fs.flatMap((f, i) => (only.faceColors![i] ? [[f.hashCode, only.faceColors![i]!] as const] : [])))
      fs.forEach((f) => f.delete())
      out.groups = out.groups.map((g) => (colors.has(g.hash) ? { ...g, color: colors.get(g.hash) } : g))
    }
  }
  // The assembly around a part being edited in context draws like reference bodies.
  const refs = [...((body ?? step)?.refs ?? []), ...src.context]
  if (refs.length) {
    out.refs = refs.map((r) => ({
      id: r.id,
      name: r.name,
      mesh: { vertices: r.mesh.vertices.slice(), normals: r.mesh.normals.slice(), triangles: r.mesh.triangles.slice() },
      edges: r.edges.lines.slice(),
    }))
    // Only a reference so far: frame the view on it.
    if (!out.bbox) {
      const boxes = refs.map((r) => r.shape.boundingBox.bounds as [V3, V3])
      out.bbox = [[0, 1, 2].map((k) => Math.min(...boxes.map((b) => b[0][k]))) as V3, [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b[1][k]))) as V3]
    }
  }
  return out
}

/** Rings for the tapped holes in `step`'s body, the ones patterns and mirrors copied included. */
function threadRings(steps: Step[], upto: number, step: Step): DisplayData["threads"] {
  const tapped = new Map<string, Thread[]>()
  for (const s of steps.slice(0, upto + 1)) {
    if (s.result.state !== "ok") continue
    if (s.threads) tapped.set(s.feature.id, s.threads)
    const f = s.feature
    if (f.op === "linear_pattern" || f.op === "circular_pattern" || f.op === "mirror") {
      const copied = (f.features ?? [...tapped.keys()]).flatMap((id) => tapped.get(id) ?? [])
      if (copied.length) tapped.set(f.id, copied)
    }
  }
  if (!tapped.size || !step.body || !step.mesh) return []
  const out: DisplayData["threads"] = []
  const faces = faceInfos(step.body, step.origins)
  try {
    const groups = new Map(step.mesh.faceGroups.map((g) => [g.faceId, g]))
    for (const f of faces) {
      const t = f.kind === "cylinder" && f.radius !== undefined ? tapped.get(f.origin)?.find((x) => Math.abs(x.r - f.radius!) < 1e-4) : undefined
      const g = t && groups.get(f.face.hashCode)
      if (!t || !g) continue
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ad: any = (f.face as any)._geomAdaptor()
      try {
        const ax = ad.Cylinder().Axis()
        const lp = ax.Location()
        const dp = ax.Direction()
        const p: V3 = [lp.X(), lp.Y(), lp.Z()]
        const a: V3 = [dp.X(), dp.Y(), dp.Z()]
        // The hole's extent along its axis, from the face's own triangles.
        const v = step.mesh.vertices
        const tri = step.mesh.triangles
        let lo = Infinity
        let hi = -Infinity
        for (let k = g.start; k < g.start + g.count; k++) {
          const q: V3 = [v[tri[k] * 3], v[tri[k] * 3 + 1], v[tri[k] * 3 + 2]]
          const s = dot([q[0] - p[0], q[1] - p[1], q[2] - p[2]], a)
          lo = Math.min(lo, s)
          hi = Math.max(hi, s)
        }
        for (const s of [lo, hi]) out.push({ center: add(p, mul(a, s)), axis: a, r: t.major / 2 })
      } finally {
        ad.delete?.()
      }
    }
  } finally {
    disposeInfos(faces)
  }
  return out
}
