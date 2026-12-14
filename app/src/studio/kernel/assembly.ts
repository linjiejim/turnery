// An assembly's components: each part file built in a kernel of its own (or a STEP file read, or a standard
// part made), cached by content and shared by every kernel in the thread; then placed in the assembly.
import { deserializeShape, type AnyShape, type Shape3D } from "replicad"
import { mergeLook, ownLook, type Appearance, type Look } from "../appearance"
import { componentGeometry } from "./dependencies"
import { EMPTY_TREE, type Feature, type Tree } from "../dsl"
import { ta } from "../../lib/agent-lang"
import type { FastenerSpec } from "../fasteners"
import { BOUNDS, boundsOf, MASS, VOLUMES } from "./body"
import { placeDisplay, restoreDisplay } from "./component-display"
import { InputError } from "./errors"
import { fastenerShape } from "./fastener-shapes"
import { IDENTITY, rotation, type Rigid } from "./mates"
import { mainColor, stepFaceColors } from "./step-colors"
import { contentHash, readStep } from "./step-file"
import type { Built, ComponentSource, FaceColors, Hardware, Placement, SubKernel, Trail } from "./types"
import { AXIS, mul, type V3 } from "./vec"

export const hardwareOf = (p: Hardware): Hardware => (p.standard ? { standard: true, ...(p.bites ? { bites: true } : {}) } : {})

/** Built components by content, shared by every kernel in the thread (switching parts doesn't rebuild them). */
const BUILT = new Map<string, Built>()
const MAX_BUILT = 64

/** What a component's built shape depends on: its tree, the bytes it reads, its own components. */
export function componentKey(c: ComponentSource): string {
  if (c.error) return `error:${c.error}`
  if (c.bytes !== undefined) return `step:${c.bytes ? contentHash(c.bytes) : "missing"}`
  return JSON.stringify([c.tree ? componentGeometry(c.tree) : c.tree, (c.assets ?? []).map((a) => [a.name, a.bytes ? contentHash(a.bytes) : a.error]), (c.components ?? []).map(componentKey)])
}

/** The file's own name: a failure kept with the step is the same wherever the file is, since its key doesn't say the folder (build.ts `featureKeyOf`). */
const fileName = (file: string) => file.split(/[\\/]/).pop() ?? file

/** Build a component (a part file in a kernel of its own, or a STEP file), or take it from the cache. */
export function buildComponent(src: ComponentSource, newKernel: () => SubKernel): Built {
  const key = componentKey(src)
  const hit = BUILT.get(key)
  if (hit) {
    BUILT.delete(key)
    BUILT.set(key, hit)
    return hit
  }
  if (src.error) throw new InputError(src.error)
  let built: Built
  if (src.compiled) {
    const parts: Built["parts"] = []
    try {
      for (const p of src.compiled.parts) {
        const shape = deserializeShape(p.brep) as Shape3D
        parts.push({ name: p.name, shape, own: p.own, trail: p.trail, faceColors: p.faceColors, ...hardwareOf(p) })
        if (p.display) restoreDisplay(shape, p.display)
        if (p.bounds) BOUNDS.set(shape, p.bounds)
        if (p.volume !== undefined) VOLUMES.set(shape, p.volume)
        if (p.mass) MASS.set(shape, p.mass)
      }
      built = { parts, failed: src.compiled.failed, dims: src.compiled.dims }
    } catch (e) {
      parts.forEach((p) => p.shape.delete())
      throw e
    }
  } else if (src.bytes !== undefined) {
    if (!src.bytes) throw new InputError(ta(`读不到「${fileName(src.file)}」`, `Can't read “${fileName(src.file)}”`))
    const shape = readStep(src.bytes) as Shape3D
    // Its own colours, when it has any (a vendor's board model): shown until a colour is set on it.
    let faceColors: FaceColors | undefined
    try {
      faceColors = stepFaceColors(src.bytes, shape) ?? undefined
    } catch {
      faceColors = undefined
    }
    built = { parts: [{ name: null, shape, faceColors }], failed: 0 }
  } else {
    const sub = newKernel()
    try {
      sub.setAssets(src.assets ?? [])
      sub.setComponents(src.components ?? [])
      const rep = sub.rebuild(src.tree ?? EMPTY_TREE)
      const last = sub.lastBuilt(Infinity)
      // A part just added to the assembly, nothing in it yet: a place holder, not a failure.
      if (!last?.body && !(src.tree?.features.length ?? 0)) return { parts: [], failed: 0 }
      if (!last?.body) {
        const err = rep.paramError ?? rep.features.find((x) => x.state === "error")?.message
        throw new InputError(ta(`「${fileName(src.file)}」一步都没有建成${err ? `：${err}` : ""}`, `Not a single step of “${fileName(src.file)}” built${err ? `: ${err}` : ""}`))
      }
      const failed = rep.features.filter((x) => x.state === "error").length
      const parts = last.parts && last.parts.length > 1 ? last.parts.map((p) => ({ name: p.name, shape: p.body.clone(), own: p.own ?? boundsOf(p.body), trail: p.trail, faceColors: p.faceColors, ...hardwareOf(p) })) : [{ name: null, shape: last.body.clone(), own: last.parts?.[0]?.own ?? boundsOf(last.body), trail: last.parts?.[0]?.trail, faceColors: last.parts?.[0]?.faceColors, ...hardwareOf(last.parts?.[0] ?? {}) }]
      // Only arithmetic on what the build left behind; a failure here must not cost the assembly its part.
      let dims: Built["dims"]
      try {
        dims = sub.dimensions()
      } catch {
        dims = undefined
      }
      built = { parts, failed, dims }
    } finally {
      sub.dispose()
    }
  }
  BUILT.set(key, built)
  for (const [k, b] of BUILT) {
    if (BUILT.size <= MAX_BUILT) break
    b.parts.forEach((p) => p.shape.delete())
    BUILT.delete(k)
  }
  return built
}

/** A standard part's shape (fastener-shapes.ts), built once per size. */
export function standardPart(spec: FastenerSpec): Built {
  const key = `std:${JSON.stringify(spec)}`
  const hit = BUILT.get(key)
  if (hit) return hit
  let shape: Shape3D
  try {
    shape = fastenerShape(spec)
  } catch (e) {
    throw new InputError((e as Error).message)
  }
  const built: Built = { parts: [{ name: null, shape }], failed: 0 }
  BUILT.set(key, built)
  return built
}

/** Rotate (in order, about the origin) then move: a component's place in its assembly. */
function place<T extends AnyShape>(shape: T, p: Placement): T {
  let s = shape as AnyShape
  for (const r of p.rotate) s = s.rotate(r.angle, [0, 0, 0], typeof r.axis === "string" ? AXIS[r.axis] : r.axis)
  if (p.at.some((x) => x !== 0)) s = s.translate(p.at)
  return s as T
}

/** The inverse of `place`: from the assembly back into the part's own frame. */
export function unplace<T extends AnyShape>(shape: T, p: Placement): T {
  let s = shape as AnyShape
  if (p.at.some((x) => x !== 0)) s = s.translate(mul(p.at, -1))
  for (const r of [...p.rotate].reverse()) s = s.rotate(-r.angle, [0, 0, 0], typeof r.axis === "string" ? AXIS[r.axis] : r.axis)
  return s as T
}

/** Native placement and its display travel together. Axis-aligned rotations preserve exact bounds. */
export function placeComponent(source: Shape3D, placement: Placement): Shape3D {
  const shape = place(source.clone(), placement)
  const rigid = rigidOf(placement)
  placeDisplay(source, shape, rigid)
  const volume = VOLUMES.get(source)
  if (volume !== undefined) VOLUMES.set(shape, volume)
  // Mass and counts don't change when it moves; its centre moves with it.
  const mass = MASS.get(source)
  if (mass) {
    const c = mass.center
    MASS.set(shape, { ...mass, center: [0, 1, 2].map((k) => rigid.R[k * 3] * c[0] + rigid.R[k * 3 + 1] * c[1] + rigid.R[k * 3 + 2] * c[2] + rigid.t[k]) as V3 })
  }
  const box = BOUNDS.get(source)
  if (box && rigid.R.every((v) => Math.abs(v) < 1e-10 || Math.abs(Math.abs(v) - 1) < 1e-10)) {
    const corners: V3[] = []
    for (const x of [box[0][0], box[1][0]]) for (const y of [box[0][1], box[1][1]]) for (const z of [box[0][2], box[1][2]]) {
      corners.push([0, 1, 2].map((k) => rigid.R[k * 3] * x + rigid.R[k * 3 + 1] * y + rigid.R[k * 3 + 2] * z + rigid.t[k]) as V3)
    }
    BOUNDS.set(shape, [[0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k]))) as V3, [0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k]))) as V3])
  }
  return shape
}

/** A placement as a rigid transform (mates.ts). */
export function rigidOf(p: Placement): Rigid {
  let R = IDENTITY.R
  for (const r of p.rotate) R = mulR(rotation(typeof r.axis === "string" ? AXIS[r.axis] : r.axis, (r.angle * Math.PI) / 180), R)
  return { R, t: p.at }
}

function mulR(A: number[], B: number[]) {
  const out = new Array(9).fill(0)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) out[i * 3 + j] += A[i * 3 + k] * B[k * 3 + j]
  return out
}

/**
 * Follow a part's trail from `tree` (an assembly) down to the file it comes from; nearer looks win.
 * `here`: what this assembly's component sets for the part (its name inside the component over the
 * whole component); `under`: the look from below it.
 */
export function trailLook(tree: Tree, components: Map<string, { source: ComponentSource }>, trail: Trail, i: number): { look: Look; here: Appearance; under: Look } {
  const at = trail[i]
  const f = tree.features.find((x): x is Extract<Feature, { op: "component" }> => x.op === "component" && x.id === at.component)
  if (!f) return { look: { source: "part" }, here: {}, under: { source: "part" } }
  let inner: Look
  if (f.standard) inner = { source: "standard" }
  else {
    const src = f.file ? components.get(f.file)?.source : undefined
    if (f.file && /\.(step|stp)$/i.test(f.file)) inner = { source: "step" }
    else if (!src?.tree) inner = { source: "part" }
    else if (i + 1 < trail.length) inner = trailLook(src.tree, new Map((src.components ?? []).map((c) => [c.file, { source: c }])), trail, i + 1).look
    else inner = { ...ownLook(src.tree.appearance, at.sub), source: "part" }
  }
  const here = ownLook(f.appearance, at.sub)
  return { look: { ...mergeLook(here, inner), source: inner.source }, here, under: inner }
}

/** A STEP file's own colour (the one most faces have) on a look. */
export function withFileColor(look: Look, faceColors: FaceColors | undefined): Look {
  const file = faceColors ? mainColor(faceColors) : undefined
  return file ? { ...look, fileColor: file } : look
}
