// Binary glTF 2.0 (GLB) of a part or an assembly, for animating it in Blender or showing it on a page:
// one node per part, where it sits when put together, coloured as the window draws it, with what an
// animation needs beside it. That is data, not a ready-made clip: a film sets its own pace, and a clip
// in the file would already hold the parts' motion when someone starts keying their own.
//
// glTF's own units and axes throughout, `extras` included: metres, Y up (the model is millimetres, Z up).
// Blender turns the nodes back to Z up on import but leaves extras as they are written.
//
// Made from the display (the window's meshes, on screen within 0.05 mm of the surface, with its normals),
// so nothing is meshed a second time and the explode and the steps are the window's own.
import { hexOf, linearOf, lookText, type Finish, type Look } from "./appearance"
import { planAssembly, sharedName } from "./assembly-steps"
import type { Feature } from "./dsl"
import type { DisplayData } from "./kernel/types"
import { ta } from "../lib/agent-lang"

type V3 = [number, number, number]

/** What a part's node carries (Blender: custom properties of the object). Displacements in metres, glTF's axes. */
export type GlbNodeExtras = {
  /** From where it sits to where it is at full explode: the window's explode at 100 %. */
  explode?: V3
  /** The step of the assembly timeline it goes in at, from 1. Left out for a hidden part, which the timeline leaves out too. */
  step?: number
  /** From where it sits to where it starts from in that step: it comes in along a straight line. None in step 1 (it is just there). */
  enter?: V3
  /** The assembly's component that placed it (its id). */
  component?: string
  /** Hidden in the assembly (it is in the file all the same, as in a STEP). */
  hidden?: true
}

/** One step of the assembly timeline. */
export type GlbStep = {
  step: number
  name: string
  /** How many go in. */
  count: number
  /** Their nodes. */
  nodes: number[]
  /** No straight way in is free: `enter` runs into the least there is. */
  clear?: false
}

export type GlbNode = { name: string; mesh?: number; translation: V3; extras?: GlbNodeExtras }
export type GlbMaterial = {
  name: string
  pbrMetallicRoughness: { baseColorFactor: [number, number, number, number]; metallicFactor: number; roughnessFactor: number }
  alphaMode?: "BLEND"
  doubleSided?: true
}
type Accessor = { bufferView: number; componentType: number; count: number; type: "SCALAR" | "VEC3"; min?: number[]; max?: number[] }
/** The JSON half of the file: the parts of glTF it writes. */
export type GlbJson = {
  asset: { version: "2.0"; generator: string }
  scene: 0
  scenes: [{ nodes: number[]; extras?: { steps: GlbStep[] } }]
  nodes: GlbNode[]
  meshes?: { name: string; primitives: { attributes: { POSITION: number; NORMAL: number }; indices: number; material: number }[] }[]
  materials?: GlbMaterial[]
  accessors?: Accessor[]
  bufferViews?: { buffer: 0; byteOffset: number; byteLength: number; target: number }[]
  buffers?: [{ byteLength: number }]
}

const MAGIC = 0x46546c67 // "glTF"
const JSON_CHUNK = 0x4e4f534a // "JSON"
const BIN_CHUNK = 0x004e4942 // "BIN\0"
const U16 = 5123
const U32 = 5125
const F32 = 5126
const VERTICES = 34962
const INDICES = 34963

/** To the 0.1 µm: no 0.07360000000000001 in the JSON. */
const round = (x: number) => Math.round(x * 1e7) / 1e7
/** Model → glTF: millimetres, Z up → metres, Y up. */
const toGltf = ([x, y, z]: V3): V3 => [round(x / 1000), round(z / 1000), round(-y / 1000)]

/**
 * The GLB of what the window shows; null when there is no solid. `features`: the tree's, for the
 * assembly's steps; `name`: what a body that isn't split into parts is called.
 */
export function glbOf(d: DisplayData, features: readonly Feature[], name: string): Uint8Array | null {
  if (!d.mesh || !d.bbox) return null
  const { vertices, normals, triangles } = d.mesh
  const bin = new Bin()
  const materials = new Materials()
  const meshes: NonNullable<GlbJson["meshes"]> = []
  const [lo, hi] = d.bbox
  const parts: NonNullable<DisplayData["parts"]> = d.parts ?? [{ name, look: d.look, explode: [0, 0, 0], center: [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2) as V3 }]

  // Each part's faces, by the material they are drawn with (a STEP model's faces can each have their own).
  const faces = parts.map(() => new Map<number, DisplayData["groups"]>())
  for (const g of d.groups) {
    const k = d.parts ? g.part : 0
    if (k === undefined || !g.count) continue
    const m = materials.of(parts[k].look, g.color)
    faces[k].set(m, [...(faces[k].get(m) ?? []), g])
  }

  const nodes = parts.map((p, k): GlbNode => {
    // Its own vertices, in the order its triangles first use them.
    const local = new Map<number, number>()
    const used: number[] = []
    const runs = [...faces[k]].map(([material, groups]) => {
      const index: number[] = []
      for (const g of groups)
        for (let i = g.start; i < g.start + g.count; i++) {
          const v = triangles[i]
          let n = local.get(v)
          if (n === undefined) {
            local.set(v, (n = used.length))
            used.push(v)
          }
          index.push(n)
        }
      return { material, index }
    })
    // The node sits at the middle of the part (of the solid, not of its mesh: a screw's is on its axis),
    // so that is what it turns about in Blender.
    const node: GlbNode = { name: p.name, translation: toGltf(p.center) }
    if (used.length) {
      const position = new Float32Array(used.length * 3)
      const normal = new Float32Array(used.length * 3)
      const [tx, ty, tz] = node.translation
      used.forEach((v, n) => {
        position[n * 3] = vertices[v * 3] / 1000 - tx
        position[n * 3 + 1] = vertices[v * 3 + 2] / 1000 - ty
        position[n * 3 + 2] = -vertices[v * 3 + 1] / 1000 - tz
        const [x, y, z] = [normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]
        const l = Math.hypot(x, y, z)
        // glTF wants unit normals: where the surface has none (a cone's tip), any will do.
        normal.set(l > 1e-6 ? [x / l, z / l, -y / l] : [0, 1, 0], n * 3)
      })
      const attributes = { POSITION: bin.add(position, "VEC3", VERTICES, true), NORMAL: bin.add(normal, "VEC3", VERTICES) }
      node.mesh = meshes.length
      meshes.push({
        name: p.name,
        primitives: runs.map((r) => ({ attributes, indices: bin.add(used.length < 65_535 ? new Uint16Array(r.index) : new Uint32Array(r.index), "SCALAR", INDICES), material: r.material })),
      })
    }
    const extras: GlbNodeExtras = {
      ...(parts.length > 1 ? { explode: toGltf(p.explode) } : {}),
      ...(p.component ? { component: p.component } : {}),
      ...(p.hidden ? { hidden: true as const } : {}),
    }
    if (Object.keys(extras).length) node.extras = extras
    return node
  })

  const steps = (planAssembly(features, d)?.steps ?? []).map((s, i): GlbStep => {
    for (const k of s.parts) nodes[k].extras = { ...nodes[k].extras, step: i + 1 }
    for (const f of s.flights) for (const k of f.parts) nodes[k].extras!.enter = toGltf(f.dir.map((x) => x * f.distance) as V3)
    return { step: i + 1, name: sharedName(s.names, ta("、", ", "), ta(" 等", " and others")), count: s.count, nodes: s.parts, ...(s.stuck ? { clear: false as const } : {}) }
  })

  const json: GlbJson = {
    asset: { version: "2.0", generator: "Turnery" },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, k) => k), ...(steps.length ? { extras: { steps } } : {}) }],
    nodes,
    ...(meshes.length ? { meshes, materials: materials.list, accessors: bin.accessors, bufferViews: bin.views, buffers: [{ byteLength: bin.length }] as [{ byteLength: number }] } : {}),
  }
  return pack(json, bin)
}

/** The JSON half of a GLB. */
export function glbJson(bytes: Uint8Array): GlbJson {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true)))) as GlbJson
}

/** Metal is metal (0 or 1 is what renderers expect), clear as see-through as in STEP and 3MF. */
const FINISH: Record<Finish, { metal: 0 | 1; roughness: number; alpha: number }> = {
  matte: { metal: 0, roughness: 0.62, alpha: 1 },
  metal: { metal: 1, roughness: 0.32, alpha: 1 },
  clear: { metal: 0, roughness: 0.08, alpha: 0.4 },
}

/** One material per colour and finish, shared by every part that has them: changed once in Blender, changed on all. */
class Materials {
  readonly list: GlbMaterial[] = []
  private readonly at = new Map<string, number>()

  /** The material of a face (`own`: its STEP file's colour for it), by the window's rule: what is set, else the file's, else by where the part comes from. */
  of(look: Look | undefined, own?: string) {
    const color = look?.color ?? own ?? look?.fileColor
    const source = look?.source ?? "part"
    const finish: Finish = look?.finish ?? (source === "standard" ? "metal" : "matte")
    // Nothing set: white, metal grey or a darker grey, as the window tells them apart.
    const bought = source === "step" && finish === "matte"
    const shown = hexOf(color) ?? hexOf(finish === "metal" ? "silver" : bought ? "gray" : "white")!
    const key = `${color ? "" : "unset "}${shown} ${finish}`
    let m = this.at.get(key)
    if (m === undefined) {
      this.at.set(key, (m = this.list.length))
      const { metal, roughness, alpha } = FINISH[finish]
      this.list.push({
        name: lookText({ color, ...(finish === "matte" ? {} : { finish }) }, bought ? ta("外购件", "bought-in part") : ta("未设颜色", "no color set")),
        pbrMetallicRoughness: { baseColorFactor: [...linearOf(shown), alpha], metallicFactor: metal, roughnessFactor: roughness },
        ...(alpha < 1 ? { alphaMode: "BLEND" as const, doubleSided: true as const } : {}),
      })
    }
    return m
  }
}

/** The binary half: arrays one after another, each with its accessor. */
class Bin {
  readonly accessors: Accessor[] = []
  readonly views: NonNullable<GlbJson["bufferViews"]> = []
  readonly arrays: (Float32Array | Uint16Array | Uint32Array)[] = []
  length = 0

  add(a: Float32Array | Uint16Array | Uint32Array, type: Accessor["type"], target: number, bounds = false) {
    const size = type === "VEC3" ? 3 : 1
    const accessor: Accessor = { bufferView: this.views.length, componentType: a instanceof Float32Array ? F32 : a instanceof Uint16Array ? U16 : U32, count: a.length / size, type }
    if (bounds) {
      const min = new Array<number>(size).fill(Infinity)
      const max = new Array<number>(size).fill(-Infinity)
      a.forEach((x, i) => {
        min[i % size] = Math.min(min[i % size], x)
        max[i % size] = Math.max(max[i % size], x)
      })
      Object.assign(accessor, { min, max })
    }
    this.views.push({ buffer: 0, byteOffset: this.length, byteLength: a.byteLength, target })
    this.arrays.push(a)
    this.length += padded(a.byteLength)
    return this.accessors.push(accessor) - 1
  }
}

const padded = (n: number) => Math.ceil(n / 4) * 4

/** Header, JSON chunk (padded with spaces), binary chunk (padded with zeros). */
function pack(json: GlbJson, bin: Bin): Uint8Array {
  const text = new TextEncoder().encode(JSON.stringify(json))
  const head = 20 + padded(text.length)
  const out = new Uint8Array(head + (bin.length ? 8 + bin.length : 0))
  const view = new DataView(out.buffer)
  const words = (at: number, ...w: number[]) => w.forEach((x, i) => view.setUint32(at + i * 4, x, true))
  words(0, MAGIC, 2, out.length, padded(text.length), JSON_CHUNK)
  out.fill(0x20, 20, head).set(text, 20)
  if (bin.length) {
    words(head, bin.length, BIN_CHUNK)
    bin.arrays.forEach((a, i) => out.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), head + 8 + bin.views[i].byteOffset))
  }
  return out
}
