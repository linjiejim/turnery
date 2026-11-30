import * as THREE from "three"

/**
 * A small quad-mesh toolkit for 「SubD 推拉造型」: a control cage (quads, closed), push-pull edits
 * (extrude a face, move a face along its normal), Catmull–Clark subdivision with infinitely sharp
 * creases (DeRose, Kass & Truong 1998), and the bookkeeping to show the limit surface: which cage
 * face every child face came from, crease-aware normals, and extraordinary (star) vertices.
 *
 * Faces are vertex index loops, counter-clockwise seen from outside. Subdivision keeps vertex
 * indices: cage vertex i is still vertex i at every level, moving towards its limit position.
 */
export type Mesh = { v: THREE.Vector3[]; f: number[][]; crease: Set<string> }

export const ek = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`)

export function cloneMesh(m: Mesh): Mesh {
  return { v: m.v.map((p) => p.clone()), f: m.f.map((f) => [...f]), crease: new Set(m.crease) }
}

/** An axis-aligned box from min to max corner. */
export function box(min: THREE.Vector3, max: THREE.Vector3): Mesh {
  const v: THREE.Vector3[] = []
  for (let i = 0; i < 8; i++) v.push(new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z))
  const f = [
    [0, 2, 3, 1], // −z
    [4, 5, 7, 6], // +z
    [0, 1, 5, 4], // −y
    [2, 6, 7, 3], // +y
    [0, 4, 6, 2], // −x
    [1, 3, 7, 5], // +x
  ]
  return { v, f, crease: new Set() }
}

export function faceCentre(m: Mesh, fi: number) {
  const c = new THREE.Vector3()
  for (const i of m.f[fi]) c.add(m.v[i])
  return c.divideScalar(m.f[fi].length)
}

/** Newell normal (unit) of a face. */
export function faceNormal(m: Mesh, fi: number) {
  const n = new THREE.Vector3()
  const f = m.f[fi]
  for (let i = 0; i < f.length; i++) {
    const a = m.v[f[i]]
    const b = m.v[f[(i + 1) % f.length]]
    n.x += (a.y - b.y) * (a.z + b.z)
    n.y += (a.z - b.z) * (a.x + b.x)
    n.z += (a.x - b.x) * (a.y + b.y)
  }
  return n.normalize()
}

/** Push a face out by d: the face moves, four new side faces join it to where it was. The face keeps its index. */
export function extrude(m: Mesh, fi: number, d: number): Mesh {
  const out = cloneMesh(m)
  const n = faceNormal(m, fi)
  const loop = m.f[fi]
  const moved = loop.map((i) => {
    out.v.push(m.v[i].clone().addScaledVector(n, d))
    return out.v.length - 1
  })
  out.f[fi] = moved
  for (let i = 0; i < loop.length; i++) {
    const j = (i + 1) % loop.length
    out.f.push([loop[i], loop[j], moved[j], moved[i]])
    // A crease on the face's rim moves up with the face.
    if (m.crease.has(ek(loop[i], loop[j]))) {
      out.crease.delete(ek(loop[i], loop[j]))
      out.crease.add(ek(moved[i], moved[j]))
    }
  }
  return out
}

/** Move a face's vertices along its normal. */
export function moveFace(m: Mesh, fi: number, d: number): Mesh {
  const out = cloneMesh(m)
  const n = faceNormal(m, fi)
  for (const i of m.f[fi]) out.v[i].addScaledVector(n, d)
  return out
}

/** The face whose normal is closest to `dir` among those whose centre is nearest `near`. */
export function findFace(m: Mesh, near: THREE.Vector3, dir: THREE.Vector3) {
  let best = -1
  let score = Infinity
  m.f.forEach((_, fi) => {
    if (faceNormal(m, fi).dot(dir) < 0.9) return
    const d = faceCentre(m, fi).distanceTo(near)
    if (d < score) {
      score = d
      best = fi
    }
  })
  return best
}

type Edge = { a: number; b: number; faces: number[] }

export function edgesOf(m: Mesh) {
  const map = new Map<string, Edge>()
  m.f.forEach((f, fi) => {
    for (let i = 0; i < f.length; i++) {
      const a = f[i]
      const b = f[(i + 1) % f.length]
      const k = ek(a, b)
      const e = map.get(k)
      if (e) e.faces.push(fi)
      else map.set(k, { a, b, faces: [fi] })
    }
  })
  return map
}

/** Number of edges at each vertex. */
export function valences(m: Mesh) {
  const val = new Array(m.v.length).fill(0)
  for (const e of edgesOf(m).values()) {
    val[e.a]++
    val[e.b]++
  }
  return val
}

/** One Catmull–Clark step. `origin` says which cage face each face came from; the children inherit it. */
export function subdivide(m: Mesh, origin: number[]): { mesh: Mesh; origin: number[] } {
  const edges = edgesOf(m)
  const nv = m.v.length
  const fp = m.f.map((f) => {
    const c = new THREE.Vector3()
    for (const i of f) c.add(m.v[i])
    return c.divideScalar(f.length)
  })
  const eIndex = new Map<string, number>()
  const ep: THREE.Vector3[] = []
  const sharp = (k: string, e: Edge) => m.crease.has(k) || e.faces.length < 2
  for (const [k, e] of edges) {
    eIndex.set(k, nv + ep.length)
    const p = m.v[e.a].clone().add(m.v[e.b])
    if (sharp(k, e)) ep.push(p.multiplyScalar(0.5))
    else ep.push(p.add(fp[e.faces[0]]).add(fp[e.faces[1]]).multiplyScalar(0.25))
  }
  // Per-vertex neighbourhoods.
  const vEdges: Edge[][] = m.v.map(() => [])
  const vFaces: number[][] = m.v.map(() => [])
  for (const e of edges.values()) {
    vEdges[e.a].push(e)
    vEdges[e.b].push(e)
  }
  m.f.forEach((f, fi) => f.forEach((i) => vFaces[i].push(fi)))
  const vp = m.v.map((p, i) => {
    const es = vEdges[i]
    const creased = es.filter((e) => sharp(ek(e.a, e.b), e))
    if (creased.length >= 3) return p.clone()
    if (creased.length === 2) {
      const o = creased.map((e) => m.v[e.a === i ? e.b : e.a])
      return p.clone().multiplyScalar(6).add(o[0]).add(o[1]).multiplyScalar(1 / 8)
    }
    const n = es.length
    const F = new THREE.Vector3()
    for (const fi of vFaces[i]) F.add(fp[fi])
    F.divideScalar(vFaces[i].length)
    const R = new THREE.Vector3()
    for (const e of es) R.add(m.v[e.a]).add(m.v[e.b])
    R.divideScalar(2 * n)
    return F.add(R.multiplyScalar(2)).addScaledVector(p, n - 3).divideScalar(n)
  })
  const v = [...vp, ...ep, ...fp]
  const f: number[][] = []
  const og: number[] = []
  m.f.forEach((face, fi) => {
    const c = nv + ep.length + fi
    for (let i = 0; i < face.length; i++) {
      const a = face[i]
      const next = face[(i + 1) % face.length]
      const prev = face[(i - 1 + face.length) % face.length]
      f.push([a, eIndex.get(ek(a, next))!, c, eIndex.get(ek(prev, a))!])
      og.push(origin[fi])
    }
  })
  const crease = new Set<string>()
  for (const k of m.crease) {
    const e = edges.get(k)
    if (!e) continue
    const mid = eIndex.get(k)!
    crease.add(ek(e.a, mid))
    crease.add(ek(mid, e.b))
  }
  return { mesh: { v, f, crease }, origin: og }
}

/**
 * `levels` Catmull–Clark steps. `origin`: the cage face every face came from. `patch`: the NURBS patch it
 * would go to: one per cage quad, and one per corner of a triangle or n-gon (it can't be one four-sided patch).
 */
export function subdivideN(m: Mesh, levels: number) {
  let cur = { mesh: m, origin: m.f.map((_, i) => i), patch: m.f.map((_, i) => i) }
  for (let i = 0; i < levels; i++) {
    const next = subdivide(cur.mesh, cur.origin)
    const patch: number[] = []
    cur.mesh.f.forEach((f, fi) => f.forEach(() => patch.push(i === 0 && f.length !== 4 ? m.f.length + patch.length : cur.patch[fi])))
    cur = { ...next, patch }
  }
  return cur
}

/**
 * Star points: cage vertices whose valence isn't 4, and the centre of every face that isn't a quad (after
 * one subdivision it is a vertex with as many edges as the face has sides). `at` is where each one is on
 * `levels` levels of subdivision (the indices carry over, see the top of this file).
 */
export function starPoints(cage: Mesh, sub: Mesh, levels: number) {
  const val = valences(cage)
  const out: { p: THREE.Vector3; valence: number }[] = []
  val.forEach((n, i) => n !== 4 && out.push({ p: sub.v[i], valence: n }))
  const ne = edgesOf(cage).size
  cage.f.forEach((f, fi) => {
    if (f.length === 4) return
    out.push({ p: levels > 0 ? sub.v[cage.v.length + ne + fi] : faceCentre(cage, fi), valence: f.length })
  })
  return out
}

/**
 * Triangles with normals smoothed across ordinary edges and split along creases (`allSharp`: flat
 * faces, for the cage itself). Colours per face if given. Returns the cage face of every triangle.
 */
export function meshGeometry(m: Mesh, origin: number[], opts: { allSharp?: boolean; color?: (cageFace: number) => THREE.Color } = {}) {
  const fn = m.f.map((_, fi) => faceNormal(m, fi))
  // Corner ids: one per (face, vertex); corners joined across smooth edges share a normal.
  const base: number[] = []
  let count = 0
  for (const f of m.f) {
    base.push(count)
    count += f.length
  }
  const parent = Array.from({ length: count }, (_, i) => i)
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])))
  const cornerOf = (fi: number, vi: number) => base[fi] + m.f[fi].indexOf(vi)
  if (!opts.allSharp)
    for (const [k, e] of edgesOf(m)) {
      if (e.faces.length !== 2 || m.crease.has(k)) continue
      const [f1, f2] = e.faces
      for (const vi of [e.a, e.b]) {
        const r1 = find(cornerOf(f1, vi))
        const r2 = find(cornerOf(f2, vi))
        if (r1 !== r2) parent[r1] = r2
      }
    }
  const acc = Array.from({ length: count }, () => new THREE.Vector3())
  m.f.forEach((f, fi) => f.forEach((_, i) => acc[find(base[fi] + i)].add(fn[fi])))
  const pos: number[] = []
  const nor: number[] = []
  const col: number[] = []
  const triFace: number[] = []
  m.f.forEach((f, fi) => {
    const c = opts.color?.(origin[fi])
    for (let i = 1; i < f.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        const p = m.v[f[k]]
        const n = acc[find(base[fi] + k)].clone().normalize()
        pos.push(p.x, p.y, p.z)
        nor.push(n.x, n.y, n.z)
        if (c) col.push(c.r, c.g, c.b)
      }
      triFace.push(origin[fi])
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3))
  if (opts.color) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3))
  return { geometry: g, triFace }
}

/** Edges of the subdivided mesh that separate children of different cage faces: the NURBS patch boundaries. */
export function patchBoundaries(m: Mesh, origin: number[]) {
  const out: number[] = []
  for (const e of edgesOf(m).values()) {
    if (e.faces.length === 2 && origin[e.faces[0]] === origin[e.faces[1]]) continue
    const a = m.v[e.a]
    const b = m.v[e.b]
    out.push(a.x, a.y, a.z, b.x, b.y, b.z)
  }
  return out
}


/** The starting block: 16 × 16 × 14, the example handle's left foot. */
export const startBlock = () => box(new THREE.Vector3(-28, -8, 0), new THREE.Vector3(-12, 8, 14))

const UP = new THREE.Vector3(0, 0, 1)
const RIGHT = new THREE.Vector3(1, 0, 0)

/** The example handle, a pull at a time: the face near `near` facing `dir`, pulled out by `d`. */
export const HANDLE_PULLS = [
  { near: new THREE.Vector3(-20, 0, 14), dir: UP, d: 16 },
  { near: new THREE.Vector3(-12, 0, 22), dir: RIGHT, d: 12 },
  { near: new THREE.Vector3(0, 0, 22), dir: RIGHT, d: 12 },
  { near: new THREE.Vector3(12, 0, 22), dir: RIGHT, d: 16 },
  { near: new THREE.Vector3(20, 0, 14), dir: UP.clone().negate(), d: 14 },
]

/** The block with its first n pulls made. */
export function handleAfter(n: number): Mesh {
  let m = startBlock()
  for (const p of HANDLE_PULLS.slice(0, n)) m = extrude(m, findFace(m, p.near, p.dir), p.d)
  return m
}

/** The example handle: the block pushed up, across in three segments and down into an arch, 56 × 16 × 30. */
export function presetHandle(): { mesh: Mesh; extrusions: number } {
  return { mesh: handleAfter(HANDLE_PULLS.length), extrusions: HANDLE_PULLS.length }
}

let handle: Mesh | null = null
const theHandle = () => (handle ??= presetHandle().mesh)

/** The arch: its top and its underside (it is 16 thick). */
export const ARCH = { top: 30, under: 14 }

export type Feet = "none" | "support" | "crease"
export type Top = "quad" | "tri" | "ngon"

/**
 * The example handle as the lesson shows it: the arch's two middle top faces moved down by `press`
 * (a dip), its top re-cut (`top`: one of those quads into two triangles, or both into one hexagon), and
 * its feet's bottom edges held (`feet`: creased, or by support loops `support` from the edge).
 */
export function exampleCage(o: { press: number; top: Top; feet: Feet; support: number }): Mesh {
  const h = theHandle()
  let m = cloneMesh(h)
  if (o.top !== "quad") {
    const a = findFace(h, new THREE.Vector3(-6, 0, ARCH.top), UP)
    const b = findFace(h, new THREE.Vector3(6, 0, ARCH.top), UP)
    if (o.top === "tri") {
      const [p, q, r, s] = m.f[a]
      m.f[a] = [p, q, r]
      m.f.push([p, r, s])
    } else {
      m.f[a] = merged(m.f[a], m.f[b])
      m.f.splice(b, 1)
    }
  }
  if (o.press) for (const p of m.v) if (p.z > ARCH.top - 0.01 && Math.abs(p.x) < 12.01) p.z -= o.press
  if (o.feet === "crease") m = creaseFeet(m)
  if (o.feet === "support") m = supportFeet(m, o.support)
  return m
}

/** Two faces sharing an edge as one face: f1 runs u → v along it and f2 runs v → u; the edge goes. */
function merged(f1: number[], f2: number[]) {
  const i = f1.findIndex((u, k) => {
    const v = f1[(k + 1) % f1.length]
    const j = f2.indexOf(v)
    return j >= 0 && f2[(j + 1) % f2.length] === u
  })
  const u = f1[i]
  const a = [...f1.slice(i + 1), ...f1.slice(0, i + 1)] // v … u
  const j = f2.indexOf(u)
  const b = [...f2.slice(j), ...f2.slice(0, j)] // u … v
  return [...a, ...b.slice(1, -1)]
}

const onGround = (p: THREE.Vector3) => p.z < 1e-3

/** Crease every edge lying on the ground: the rim of each foot. */
function creaseFeet(m: Mesh): Mesh {
  const out = cloneMesh(m)
  for (const [k, e] of edgesOf(m)) if (onGround(m.v[e.a]) && onGround(m.v[e.b])) out.crease.add(k)
  return out
}

/**
 * Support loops round each foot's rim, `s` from the edge on both sides: the bottom face inset by s, and
 * the walls cut s above the ground. The closer they are, the tighter the edge rounds over.
 */
function supportFeet(m: Mesh, s: number): Mesh {
  const out = cloneMesh(m)
  const bottoms = m.f.flatMap((f, fi) => (f.every((i) => onGround(m.v[i])) ? [fi] : []))
  const walls = m.f.flatMap((f, fi) => (f.length === 4 && f.filter((i) => onGround(m.v[i])).length === 2 ? [fi] : []))
  for (const fi of bottoms) {
    const f = m.f[fi]
    const inner = f.map((i, k) => {
      const p = m.v[i]
      const next = m.v[f[(k + 1) % f.length]].clone().sub(p).normalize()
      const prev = m.v[f[(k - 1 + f.length) % f.length]].clone().sub(p).normalize()
      out.v.push(p.clone().addScaledVector(next, s).addScaledVector(prev, s))
      return out.v.length - 1
    })
    out.f[fi] = inner
    f.forEach((a, k) => out.f.push([a, f[(k + 1) % f.length], inner[(k + 1) % f.length], inner[k]]))
  }
  // A cut point on each wall edge rising from the ground, shared by the two walls beside it.
  const cut = new Map<string, number>()
  const cutOn = (ground: number, top: number) => {
    const k = ek(ground, top)
    let i = cut.get(k)
    if (i === undefined) {
      out.v.push(m.v[ground].clone().add(m.v[top].clone().sub(m.v[ground]).setLength(s)))
      i = out.v.length - 1
      cut.set(k, i)
    }
    return i
  }
  for (const fi of walls) {
    const f = m.f[fi]
    // Rotate to [A, B, C, D]: A on the ground with B above it, D on the ground with C above it.
    const r = f.findIndex((i, k) => onGround(m.v[i]) && !onGround(m.v[f[(k + 1) % 4]]))
    const [A, B, C, D] = [0, 1, 2, 3].map((k) => f[(r + k) % 4])
    const X = cutOn(A, B)
    const Y = cutOn(D, C)
    out.f[fi] = [A, X, Y, D]
    out.f.push([X, B, C, Y])
  }
  return out
}

/**
 * The arch's thickness in the middle with its top pressed down by `press`: the limit surface's top
 * minus its underside at x = 0, on the side where the two meet first. At 0 the surface goes through itself.
 */
export function archThickness(press: number) {
  const h = theHandle()
  const at = (x: number, z: number) => h.v.findIndex((p) => p.distanceTo(new THREE.Vector3(x, -8, z)) < 1e-3)
  const { mesh } = subdivideN(exampleCage({ press, top: "quad", feet: "none", support: 0 }), 3)
  return mesh.v[at(0, ARCH.top)].z - mesh.v[at(0, ARCH.under)].z
}
