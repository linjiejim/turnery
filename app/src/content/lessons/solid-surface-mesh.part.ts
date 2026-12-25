import type { V2 } from "@/three/geom"

/**
 * 0.3.1 「实体、曲面、网格」: one knob, as exact revolved faces and as triangles. The profile is [radius, height] pairs,
 * outside going up. Triangles are plain lists of points, so their volume and their open edges can be counted.
 */
export const KNOB = { r: 22, h: 26, fillet: 9, bore: 5, floor: 8 }

const fillet = (n: number): V2[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((Math.PI / 2) * i) / n
    return [KNOB.r - KNOB.fillet + KNOB.fillet * Math.cos(a), KNOB.h - KNOB.fillet + KNOB.fillet * Math.sin(a)] as V2
  })

/** Foot, side and fillet up to the bore's rim, then down the bore and across its floor. */
export const outside = (bore: number, n = 24): V2[] => [[0, 0], [KNOB.r, 0], ...fillet(n), [bore, KNOB.h]]
export const inside = (bore: number): V2[] => [[bore, KNOB.h], [bore, KNOB.floor], [0, KNOB.floor]]

export type P = [number, number, number]
export type Tri = { p: [P, P, P]; bore: boolean }

/** The knob as triangles, `n` round the circle and a matching number up the fillet. */
export function triangles(n: number, bore = KNOB.bore): Tri[] {
  const rows = Math.max(2, Math.round(n / 8))
  const out = outside(bore, rows)
  const all = [...out, ...inside(bore).slice(1)]
  const at = ([r, z]: V2, j: number): P => {
    const a = (2 * Math.PI * (j % n)) / n
    return [r * Math.cos(a), r * Math.sin(a), z]
  }
  const tris: Tri[] = []
  for (let i = 0; i + 1 < all.length; i++) {
    const [a, b] = [all[i], all[i + 1]]
    const isBore = i >= out.length - 1
    for (let j = 0; j < n; j++) {
      const q = [at(a, j), at(a, j + 1), at(b, j + 1), at(b, j)]
      if (a[0] > 1e-9) tris.push({ p: [q[0], q[1], q[2]], bore: isBore })
      if (b[0] > 1e-9) tris.push({ p: [q[0], q[2], q[3]], bore: isBore })
      // At the axis two corners fall together and one triangle is left.
      if (a[0] <= 1e-9 && b[0] > 1e-9) tris[tris.length - 1] = { p: [q[0], q[2], q[3]], bore: isBore }
    }
  }
  return tris
}

export const volume = (tris: Tri[]) =>
  tris.reduce((s, { p: [a, b, c] }) => s + a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]), 0) / 6

/** Exact volume of the turned knob: the profile's rings, summed finely. */
export function exactVolume(bore = KNOB.bore) {
  const p = outside(bore, 2000)
  let v = 0
  for (let i = 0; i + 1 < p.length; i++) v += (Math.PI / 3) * (p[i + 1][1] - p[i][1]) * (p[i][0] ** 2 + p[i][0] * p[i + 1][0] + p[i + 1][0] ** 2)
  return v - Math.PI * bore * bore * (KNOB.h - KNOB.floor)
}

/** Middle of a straight piece to the true circle: how far the mesh cuts the corner. */
export const chord = (n: number, r = KNOB.r) => r * (1 - Math.cos(Math.PI / n))

/** Edges that belong to one triangle only. A closed (watertight) mesh has none. */
export function openEdges(tris: Tri[]): [P, P][] {
  const key = (p: P) => p.map((v) => Math.round(v * 1e4)).join()
  const seen = new Map<string, { n: number; e: [P, P] }>()
  for (const { p } of tris)
    for (let i = 0; i < 3; i++) {
      const [a, b] = [p[i], p[(i + 1) % 3]]
      const k = [key(a), key(b)].sort().join("|")
      const s = seen.get(k)
      if (s) s.n++
      else seen.set(k, { n: 1, e: [a, b] })
    }
  return [...seen.values()].filter((s) => s.n === 1).map((s) => s.e)
}

/** The hole in the last step: this many triangles gone from the front of the side wall. */
export function torn(tris: Tri[], count: number) {
  const front = tris
    .map((t, i) => ({ i, t, y: (t.p[0][1] + t.p[1][1] + t.p[2][1]) / 3, z: (t.p[0][2] + t.p[1][2] + t.p[2][2]) / 3, x: Math.abs((t.p[0][0] + t.p[1][0] + t.p[2][0]) / 3 - 5) }))
    .filter((q) => !q.t.bore && q.z > 3 && q.y < 0)
    .sort((a, b) => a.x + Math.abs(a.z - 10) * 0.6 - (b.x + Math.abs(b.z - 10) * 0.6))
    .slice(0, count)
    .map((q) => q.i)
  return tris.filter((_, i) => !front.includes(i))
}
