import * as THREE from "three"
import { LineSegments2 } from "three/addons/lines/LineSegments2.js"
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js"
import type { LineMaterial } from "three/addons/lines/LineMaterial.js"
import { t as tr } from "@/lib/i18n"
import { face, label, line } from "@/three/build"
import { VIEW_DIRS, type Viewer } from "@/three/viewer"
import { cap, circle, FRONT, rect, walls, WORLD } from "./coordinates.solid"
import { LessonScene } from "./scene"

/**
 * 3.1.3 「尺寸标注原则」: a stepped block with two through holes, drawn as a
 * first-angle three-view drawing (front top-left, top view below it, left
 * view to its right) on the XZ plane and seen head-on. The learner clicks
 * edges, circles and centre lines to add a dimension in that view, and
 * clicks a dimension again to remove it.
 *
 * Played (docs/specs/2026-11-30-lesson-playback.md): each step enters at its problem (dimensions
 * missing, duplicated, closed into a chain, chained so errors add up, in the wrong view) and the demo
 * methods below fix it. What goes wrong is drawn on the sheet: a question at a feature nobody sized or
 * located, a revision that changed only one copy, the worst case of a closed chain, the error a scheme
 * piles up, a dimension sitting on hidden lines.
 *
 * The checker treats each direction as a graph: the nodes are the planes a
 * dimension can start or end on (left face, step, hole 1, hole 2, right face
 * along X…), the dimensions are edges. Fully defined = every node connected
 * to the datum; the same pair twice = a duplicate; a cycle = a closed
 * dimension chain. Dimensions given in a view where the feature is hidden
 * are flagged against the GB/T 4458.4 rule 3.4 (标注在反映该结构最清晰的图形上).
 */
export type ViewKey = "front" | "top" | "side"
type Axis = "x" | "z" | "y" | "d"
type Pt = [number, number]

export type DimId =
  | "L80F"
  | "L80T"
  | "L30F"
  | "L30T"
  | "L50F"
  | "H1F"
  | "H2F"
  | "H1T"
  | "H2T"
  | "C1T"
  | "C2T"
  | "C3T"
  | "Z30F"
  | "Z30S"
  | "Z12F"
  | "Z12S"
  | "Z18F"
  | "W40T"
  | "W40S"
  | "D10T"
  | "D10F"

/** How the hole positions are dimensioned: one after another, all from the left end, or hole 1 from the left end and the spacing directly. */
export type Scheme = "chain" | "base" | "pitch"
/** Completeness step: what the holes are given (their size, their location, both). */
export type HoleDims = "both" | "size" | "loc"
/** Closed-chain step: which length of the chain is a reference dimension. */
export type RefChoice = "none" | "L30F" | "L50F" | "L80F"

export type DimState = {
  step: number
  dims: DimId[]
  /** Reference dimensions: shown in parentheses, left out of every check. */
  refs: DimId[]
  scheme: Scheme
  /** Duplicates step: the overall length after a revision. A copy in another view, if there is one, still says 80. */
  revLen: number
  /** Closed-chain step: its worst case is spelled out on the sheet. */
  worst: boolean
  playedChain: boolean
  playedBase: boolean
  /** Steps in which the learner added or removed a dimension in the drawing themselves. */
  did: number[]
  /** The learner revised the length with a duplicate still on the sheet. */
  stale: boolean
  /** Text of the last thing that can't take a dimension (the symmetry line, hidden hole lines). */
  note: string | null
}

// ------------------------------------------------------------------ the part (mm)

/** Stepped block: base 80 × 40 × 12, upright on the left 30 long and 30 high, two Ø10 through holes in the base. */
export const P = { len: 80, wid: 40, hgt: 30, base: 12, step: 30, h1: 45, h2: 65, r: 5 } as const
/** Gap between views. */
const G = 40
/** Drawing (u, w) of each view. First angle: top view below the front view, left view to its right. */
const topW = (y: number) => -G - (P.wid / 2 - y)
const sideU = (y: number) => P.len + G + (P.wid / 2 - y)
const TOP = { w0: topW(-P.wid / 2), w1: topW(P.wid / 2), wc: topW(0) }
const SIDE = { u0: sideU(P.wid / 2), u1: sideU(-P.wid / 2), uc: sideU(0) }

const NODES: Record<Exclude<Axis, "d">, { datum: string; nodes: string[] }> = {
  x: { datum: "x0", nodes: ["x0", "xs", "h1", "h2", "x1"] },
  z: { datum: "z0", nodes: ["z0", "zb", "zt"] },
  y: { datum: "y0", nodes: ["y0", "y1"] },
}
const NODE_VALUE: Record<string, number> = { x0: 0, xs: P.step, h1: P.h1, h2: P.h2, x1: P.len, z0: 0, zb: P.base, zt: P.hgt, y0: -P.wid / 2, y1: P.wid / 2 }
const NODE_NAME: Record<string, string> = {
  xs: tr("台阶的位置", "step position"),
  h1: tr("孔 1 的位置", "hole 1 position"),
  h2: tr("孔 2 的位置", "hole 2 position"),
  x1: tr("总长", "overall length"),
  zb: tr("底板厚度", "base thickness"),
  zt: tr("总高", "overall height"),
  y1: tr("总宽", "overall width"),
}
export const VIEW_NAME: Record<ViewKey, string> = { front: tr("主视图", "front view"), top: tr("俯视图", "top view"), side: tr("左视图", "left view") }

type Cand = { id: DimId; view: ViewKey; axis: Axis; a: string; b: string; text: string; bad?: string }

const CANDS: Cand[] = [
  { id: "L80F", view: "front", axis: "x", a: "x0", b: "x1", text: "80" },
  { id: "L80T", view: "top", axis: "x", a: "x0", b: "x1", text: "80" },
  { id: "L30F", view: "front", axis: "x", a: "x0", b: "xs", text: "30" },
  { id: "L30T", view: "top", axis: "x", a: "x0", b: "xs", text: "30" },
  { id: "L50F", view: "front", axis: "x", a: "xs", b: "x1", text: "50" },
  {
    id: "H1F",
    view: "front",
    axis: "x",
    a: "x0",
    b: "h1",
    text: "45",
    bad: tr("孔 1 的位置标在了主视图的虚线孔上，应标在俯视图里孔的圆心", "Hole 1's position is dimensioned to the hidden hole in the front view; dimension it to the hole's center in the top view"),
  },
  {
    id: "H2F",
    view: "front",
    axis: "x",
    a: "x0",
    b: "h2",
    text: "65",
    bad: tr("孔 2 的位置标在了主视图的虚线孔上，应标在俯视图里孔的圆心", "Hole 2's position is dimensioned to the hidden hole in the front view; dimension it to the hole's center in the top view"),
  },
  { id: "H1T", view: "top", axis: "x", a: "x0", b: "h1", text: "45" },
  { id: "H2T", view: "top", axis: "x", a: "x0", b: "h2", text: "65" },
  { id: "C1T", view: "top", axis: "x", a: "xs", b: "h1", text: "15" },
  { id: "C2T", view: "top", axis: "x", a: "h1", b: "h2", text: "20" },
  { id: "C3T", view: "top", axis: "x", a: "h2", b: "x1", text: "15" },
  { id: "Z30F", view: "front", axis: "z", a: "z0", b: "zt", text: "30" },
  { id: "Z30S", view: "side", axis: "z", a: "z0", b: "zt", text: "30" },
  { id: "Z12F", view: "front", axis: "z", a: "z0", b: "zb", text: "12" },
  {
    id: "Z12S",
    view: "side",
    axis: "z",
    a: "z0",
    b: "zb",
    text: "12",
    bad: tr("底板厚度标在了左视图的虚线上，应标在主视图，那里台阶看得见", "The base thickness is on a hidden line in the left view; put it in the front view, where the step is visible"),
  },
  { id: "Z18F", view: "front", axis: "z", a: "zb", b: "zt", text: "18" },
  { id: "W40T", view: "top", axis: "y", a: "y0", b: "y1", text: "40" },
  { id: "W40S", view: "side", axis: "y", a: "y0", b: "y1", text: "40" },
  { id: "D10T", view: "top", axis: "d", a: "", b: "", text: "2×Ø10" },
  {
    id: "D10F",
    view: "front",
    axis: "d",
    a: "",
    b: "",
    text: "2×Ø10",
    bad: tr("孔径标在了主视图的虚线上，应标在俯视图里投影为圆的地方", "The hole diameter is on hidden lines in the front view; put it in the top view, where the hole appears as a circle"),
  },
]
const CAND = Object.fromEntries(CANDS.map((c) => [c.id, c])) as Record<DimId, Cand>

/** One fully defined, clean scheme. */
export const CLEAN: DimId[] = ["L80F", "L30F", "H1T", "H2T", "Z30F", "Z12F", "W40T", "D10T"]
/** Where each step starts (by index): its problem, which the step then fixes. The stack-up step (3) starts from SCHEMES.chain. */
const START: DimId[][] = [
  ["L80F", "Z30F", "W40T"],
  [...CLEAN, "L80T", "Z30S"],
  [...CLEAN, "L50F"],
  [],
  ["L80F", "L30F", "H1F", "H2F", "Z30F", "Z12S", "W40T", "D10F"],
]
const OTHERS: DimId[] = ["Z30F", "Z12F", "W40T", "D10T"]
/**
 * The three ways of placing the holes along X. `links` reach the step, hole 1, hole 2 and the right end
 * in turn; `reach[j]` lists the links whose error ends up in feature j's position (relative to the left end).
 */
export const SCHEMES: Record<Scheme, { dims: DimId[]; refs: DimId[]; links: DimId[]; reach: number[][] }> = {
  chain: { dims: [...OTHERS, "L30T", "C1T", "C2T", "C3T", "L80T"], refs: ["L80T"], links: ["L30T", "C1T", "C2T", "C3T"], reach: [[0], [0, 1], [0, 1, 2], [0, 1, 2, 3]] },
  base: { dims: [...OTHERS, "L30T", "H1T", "H2T", "L80T"], refs: [], links: ["L30T", "H1T", "H2T", "L80T"], reach: [[0], [1], [2], [3]] },
  pitch: { dims: [...OTHERS, "L30T", "H1T", "C2T", "L80T"], refs: [], links: ["L30T", "H1T", "C2T", "L80T"], reach: [[0], [1], [1, 2], [3]] },
}
/** Features along X the stack-up follows. */
const STACK_NODES = ["xs", "h1", "h2", "x1"] as const
export const TOL = 0.1
/** Exaggeration of the error bands in the stack-up strip. */
export const MAG = 20
/** The closed chain: step, right-hand section, overall length. */
const TRIO: DimId[] = ["L30F", "L50F", "L80F"]

// ------------------------------------------------------------------ checking

export type Flag = "dup" | "loop" | "bad"
export type Issue = { kind: "missing" | "dup" | "loop" | "bad"; text: string; ids: DimId[] }
export type Analysis = {
  issues: Issue[]
  flags: Partial<Record<DimId, Flag>>
  missing: number
  /** The nodes nobody has located yet ("d" for the hole diameter). */
  missingNodes: string[]
  count: number
  complete: boolean
  clean: boolean
}

export function analyse(dims: DimId[], refs: DimId[]): Analysis {
  const active = dims.filter((d) => !refs.includes(d)).map((d) => CAND[d])
  const issues: Issue[] = []
  const flags: Partial<Record<DimId, Flag>> = {}
  const missingNodes: string[] = []
  const missingNames: string[] = []

  for (const axis of ["x", "z", "y"] as const) {
    const { datum, nodes } = NODES[axis]
    const mine = active.filter((c) => c.axis === axis)
    // Duplicates: the same pair of planes dimensioned more than once.
    const byPair = new Map<string, Cand[]>()
    for (const c of mine) {
      const k = [c.a, c.b].sort().join("|")
      byPair.set(k, [...(byPair.get(k) ?? []), c])
    }
    const unique: Cand[] = []
    for (const list of byPair.values()) {
      unique.push(list[0])
      if (list.length > 1) {
        for (const c of list) flags[c.id] = "dup"
        issues.push({
          kind: "dup",
          text: tr(
            `「${list[0].text}」标了 ${list.length} 次：${list.map((c) => VIEW_NAME[c.view]).join("和")}`,
            `“${list[0].text}” is given ${list.length} times: in the ${list.map((c) => VIEW_NAME[c.view]).join(" and the ")}`,
          ),
          ids: list.map((c) => c.id),
        })
      }
    }
    // Spanning forest; an edge between two nodes already connected closes a chain.
    const parent = new Map(nodes.map((n) => [n, n]))
    const find = (n: string): string => (parent.get(n) === n ? n : find(parent.get(n)!))
    const tree: Cand[] = []
    for (const c of unique) {
      const ra = find(c.a)
      const rb = find(c.b)
      if (ra !== rb) {
        parent.set(ra, rb)
        tree.push(c)
        continue
      }
      const path = treePath(tree, c.a, c.b)
      const loop = [...path, c]
      for (const l of loop) if (!flags[l.id]) flags[l.id] = "loop"
      issues.push({
        kind: "loop",
        text: tr(
          `${loop.map((l) => l.text).sort((x, y) => Number(x) - Number(y)).join("、")} 首尾相接，围成了封闭尺寸链`,
          `${loop.map((l) => l.text).sort((x, y) => Number(x) - Number(y)).join(", ")} join end to end into a closed dimension chain`,
        ),
        ids: loop.map((l) => l.id),
      })
    }
    for (const n of nodes) {
      if (find(n) !== find(datum)) {
        missingNodes.push(n)
        missingNames.push(NODE_NAME[n])
      }
    }
  }

  const holes = active.filter((c) => c.axis === "d")
  if (holes.length === 0) {
    missingNodes.push("d")
    missingNames.push(tr("孔径", "hole diameter"))
  }
  if (holes.length > 1) {
    for (const c of holes) flags[c.id] = "dup"
    issues.push({
      kind: "dup",
      text: tr(
        `孔径标了 ${holes.length} 次：${holes.map((c) => VIEW_NAME[c.view]).join("和")}`,
        `The hole diameter is given ${holes.length} times: in the ${holes.map((c) => VIEW_NAME[c.view]).join(" and the ")}`,
      ),
      ids: holes.map((c) => c.id),
    })
  }
  if (missingNames.length) issues.unshift({ kind: "missing", text: tr(`还没定：${missingNames.join("、")}`, `Not defined yet: ${missingNames.join(", ")}`), ids: [] })

  for (const c of active) {
    if (!c.bad) continue
    if (!flags[c.id]) flags[c.id] = "bad"
    issues.push({ kind: "bad", text: c.bad, ids: [c.id] })
  }
  const has = (k: Issue["kind"]) => issues.some((i) => i.kind === k)
  const missing = missingNodes.length
  const complete = missing === 0
  return { issues, flags, missing, missingNodes, count: active.length, complete, clean: complete && !has("dup") && !has("loop") && !has("bad") }
}

/** Dimensions on the tree path from a to b. */
function treePath(tree: Cand[], a: string, b: string): Cand[] {
  const prev = new Map<string, { node: string; via: Cand }>()
  const seen = new Set([a])
  const queue = [a]
  while (queue.length) {
    const n = queue.shift()!
    if (n === b) break
    for (const c of tree) {
      const o = c.a === n ? c.b : c.b === n ? c.a : null
      if (!o || seen.has(o)) continue
      seen.add(o)
      prev.set(o, { node: n, via: c })
      queue.push(o)
    }
  }
  const out: Cand[] = []
  for (let n = b; n !== a && prev.has(n); n = prev.get(n)!.node) out.unshift(prev.get(n)!.via)
  return out
}

export const has = (an: Analysis, kind: Issue["kind"]) => an.issues.some((i) => i.kind === kind)

/** Fully defined, and free of the given kinds of problem. */
export function complete(s: DimState, ...without: Issue["kind"][]) {
  const an = analyse(s.dims, s.refs)
  return an.complete && without.every((k) => !has(an, k))
}
export const candText = (id: DimId) => CAND[id].text

const active = (s: DimState, id: DimId) => s.dims.includes(id) && !s.refs.includes(id)

/** What a dimension says on the sheet: a revised length, a stale copy, a tolerance, parentheses for a reference. */
export function dimText(id: DimId, s: DimState) {
  const c = CAND[id]
  // The front view's 80 is the one revised; a copy in the top view is updated only when it's the only one.
  const text = id === "L80F" || (id === "L80T" && !s.dims.includes("L80F")) ? String(s.revLen) : c.text
  if (s.refs.includes(id)) return `(${text})`
  // The closed chain: the lengths in the front view carry their tolerance.
  if (s.step === 2 && c.view === "front" && c.axis === "x") return `${text}±${TOL}`
  return text
}

/** Completeness step: what the holes are given; "" when neither their size nor their location. */
export function holeDims(s: DimState): HoleDims | "" {
  const an = analyse(s.dims, s.refs)
  const size = !an.missingNodes.includes("d")
  const loc = !an.missingNodes.includes("h1") && !an.missingNodes.includes("h2")
  return size && loc ? "both" : size ? "size" : loc ? "loc" : ""
}

/** Duplicates step: the overall length given once (front view) or twice (front and top). */
export function lenTimes(s: DimState): "one" | "two" | "" {
  const f = active(s, "L80F")
  const tv = active(s, "L80T")
  return f && tv ? "two" : f ? "one" : ""
}

/** Duplicates step: the design changed the length, and a copy in another view still says 80. */
export const staleCopy = (s: DimState) => lenTimes(s) === "two" && s.revLen !== P.len

/** Closed-chain step: which length is a reference; "none" when all three are given with tolerances. */
export function refChoice(s: DimState): RefChoice | "" {
  if (!TRIO.every((d) => s.dims.includes(d))) return ""
  const refs = TRIO.filter((d) => s.refs.includes(d))
  return refs.length === 0 ? "none" : refs.length === 1 ? (refs[0] as RefChoice) : ""
}

/** 30, 50 and 80 all given, with tolerances: a closed chain. */
export const closedTrio = (s: DimState) => refChoice(s) === "none"

/** The nominal value of a dimension. */
export const linkValue = (id: DimId) => Number(CAND[id].text)

/** Best-view step: where the holes' dimensions are (the circles in the top view, or hidden lines in the front view). */
export const holeView = (s: DimState): "top" | "front" => (["D10F", "H1F", "H2F"] as DimId[]).some((d) => s.dims.includes(d)) ? "front" : "top"

/** Best-view step: where the base thickness is. */
export const baseView = (s: DimState): "front" | "side" | "" => (s.dims.includes("Z12S") ? "side" : s.dims.includes("Z12F") ? "front" : "")

/** Worst-case error of each X feature relative to the left face, for a scheme. */
export function stackUp(scheme: Scheme): Record<(typeof STACK_NODES)[number], number> {
  const r = SCHEMES[scheme].reach
  return { xs: r[0].length * TOL, h1: r[1].length * TOL, h2: r[2].length * TOL, x1: r[3].length * TOL }
}

/** Worst-case error of the hole spacing: the links that reach one hole and not the other. */
export function pitchError(scheme: Scheme) {
  const [a, b] = [SCHEMES[scheme].reach[1], SCHEMES[scheme].reach[2]]
  return [...a.filter((i) => !b.includes(i)), ...b.filter((i) => !a.includes(i))].length * TOL
}

// ------------------------------------------------------------------ the drawing

/** Something in the drawing that can be clicked: a line, a circle's outline, or a hole's centre (the area around it). */
type Target = { cand: DimId | null; view: ViewKey; seg?: [Pt, Pt]; circle?: { c: Pt; r: number }; centre?: { c: Pt; r: number }; note?: string }

const TARGETS: Target[] = [
  // Front view.
  { view: "front", cand: "L80F", seg: [[0, 0], [P.len, 0]] },
  { view: "front", cand: "L30F", seg: [[0, P.hgt], [P.step, P.hgt]] },
  { view: "front", cand: "L50F", seg: [[P.step, P.base], [P.len, P.base]] },
  { view: "front", cand: "Z30F", seg: [[0, 0], [0, P.hgt]] },
  { view: "front", cand: "Z18F", seg: [[P.step, P.base], [P.step, P.hgt]] },
  { view: "front", cand: "Z12F", seg: [[P.len, 0], [P.len, P.base]] },
  ...[P.h1, P.h2].flatMap((x) => [-P.r, P.r].map((d): Target => ({ view: "front", cand: "D10F", seg: [[x + d, 0], [x + d, P.base]] }))),
  { view: "front", cand: "H1F", seg: [[P.h1, -3], [P.h1, P.base + 3]] },
  { view: "front", cand: "H2F", seg: [[P.h2, -3], [P.h2, P.base + 3]] },
  // Top view.
  { view: "top", cand: "L80T", seg: [[0, TOP.w1], [P.len, TOP.w1]] },
  { view: "top", cand: "L80T", seg: [[0, TOP.w0], [P.len, TOP.w0]] },
  { view: "top", cand: "W40T", seg: [[0, TOP.w0], [0, TOP.w1]] },
  { view: "top", cand: "W40T", seg: [[P.len, TOP.w0], [P.len, TOP.w1]] },
  { view: "top", cand: "L30T", seg: [[P.step, TOP.w0], [P.step, TOP.w1]] },
  { view: "top", cand: "D10T", circle: { c: [P.h1, TOP.wc], r: P.r } },
  { view: "top", cand: "D10T", circle: { c: [P.h2, TOP.wc], r: P.r } },
  { view: "top", cand: "H1T", centre: { c: [P.h1, TOP.wc], r: P.r * 0.5 } },
  { view: "top", cand: "H2T", centre: { c: [P.h2, TOP.wc], r: P.r * 0.5 } },
  { view: "top", cand: "H1T", seg: [[P.h1, TOP.wc - P.r - 3], [P.h1, TOP.wc - P.r]] },
  { view: "top", cand: "H2T", seg: [[P.h2, TOP.wc - P.r - 3], [P.h2, TOP.wc - P.r]] },
  { view: "top", cand: "H1T", seg: [[P.h1, TOP.wc + P.r], [P.h1, TOP.wc + P.r + 3]] },
  { view: "top", cand: "H2T", seg: [[P.h2, TOP.wc + P.r], [P.h2, TOP.wc + P.r + 3]] },
  {
    view: "top",
    cand: null,
    seg: [[-4, TOP.wc], [P.len + 4, TOP.wc]],
    note: tr("对称中心线：孔在零件的对称面上，宽度方向不用再标位置", "Center line of symmetry: the holes lie on the part's plane of symmetry, so they need no location dimension across the width"),
  },
  // Left view.
  { view: "side", cand: "Z30S", seg: [[SIDE.u0, 0], [SIDE.u0, P.hgt]] },
  { view: "side", cand: "Z30S", seg: [[SIDE.u1, 0], [SIDE.u1, P.hgt]] },
  { view: "side", cand: "W40S", seg: [[SIDE.u0, P.hgt], [SIDE.u1, P.hgt]] },
  { view: "side", cand: "W40S", seg: [[SIDE.u0, 0], [SIDE.u1, 0]] },
  { view: "side", cand: "Z12S", seg: [[SIDE.u0, P.base], [SIDE.u1, P.base]] },
  ...[-P.r, P.r].map(
    (d): Target => ({
      view: "side",
      cand: null,
      seg: [[SIDE.uc + d, 0], [SIDE.uc + d, P.base]],
      note: tr("孔在左视图里只是虚线，孔径和孔的位置都标在俯视图", "In the left view the holes are only hidden lines; dimension their diameter and position in the top view"),
    }),
  ),
]

/** Where an extension line starts for a node in a view (the outermost visible point of that plane). */
function anchor(view: ViewKey, node: string): Pt {
  const v = NODE_VALUE[node]
  if (view === "front") {
    if (node[0] === "x" || node[0] === "h") return [v, node === "x1" ? P.base : node === "h1" || node === "h2" ? P.base + 3 : P.hgt]
    return [node === "zt" ? P.step : P.len, v]
  }
  if (view === "top") {
    if (node[0] === "x" || node[0] === "h") return [v, node === "h1" || node === "h2" ? TOP.wc - P.r - 3 : TOP.w0]
    return [0, topW(v)]
  }
  if (node[0] === "z") return [SIDE.u1, v]
  return [sideU(v), P.hgt]
}

/** Which way a view's dimensions in a direction are stacked: along u or w, from where, and outwards by how much. */
function lane(view: ViewKey, axis: Axis): { horizontal: boolean; at: number; out: number } {
  if (axis === "x") return view === "front" ? { horizontal: true, at: P.hgt + 10, out: 8 } : { horizontal: true, at: TOP.w0 - 10, out: -8 }
  if (axis === "z") return view === "front" ? { horizontal: false, at: P.len + 10, out: 8 } : { horizontal: false, at: SIDE.u1 + 10, out: 8 }
  return view === "top" ? { horizontal: false, at: -10, out: -8 } : { horizontal: true, at: P.hgt + 10, out: 8 }
}

/**
 * A question at each feature nobody has sized or located yet, in the free space next to it. The two hole
 * positions share one when both are missing (they're close together).
 */
const ASK: Record<string, { text: string; at: Pt; center: [number, number] }> = {
  xs: { text: tr("台阶多长？", "Step length?"), at: [P.step / 2, P.hgt / 2], center: [0.5, 0.5] },
  zb: { text: tr("底板多厚？", "Base thickness?"), at: [P.len, -4], center: [1, 0] },
  zt: { text: tr("多高？", "Height?"), at: [-4, P.hgt / 2], center: [1, 0.5] },
  x1: { text: tr("多长？", "Length?"), at: [P.len / 2 - 8, -4], center: [0.5, 0] },
  y1: { text: tr("多宽？", "Width?"), at: [-4, TOP.wc], center: [1, 0.5] },
  holes: { text: tr("孔在哪？", "Where are the holes?"), at: [(P.h1 + P.h2) / 2, TOP.wc + P.r + 4], center: [0.5, 1] },
  h1: { text: tr("孔 1 在哪？", "Hole 1 where?"), at: [P.h1 - 2, TOP.wc + P.r + 4], center: [1, 1] },
  h2: { text: tr("孔 2 在哪？", "Hole 2 where?"), at: [P.h2 + 2, TOP.wc + P.r + 4], center: [0, 1] },
  d: { text: tr("孔多大？", "Hole size?"), at: [(P.h1 + P.h2) / 2, TOP.wc - P.r - 4], center: [0.5, 0] },
}

/** A failure on the sheet: the whole class list (label()'s own would keep it on one line), wrapping sooner on a narrow screen. */
const FAIL = "rounded-xs border border-destructive bg-popover px-1.5 py-px font-sans text-caption text-destructive w-max max-w-40 lg:max-w-60"
/** A dimension in the wrong view: unclear rather than wrong, in the checker's warning tone. */
const WARN = "rounded-xs border border-warning bg-popover px-1.5 py-px font-sans text-caption text-warning w-max max-w-40 lg:max-w-60"

const v3 = (p: Pt, d = 0) => new THREE.Vector3(p[0], d, p[1])
const STRIP = TOP.w0 - 60

export class DimensioningScene extends LessonScene<DimState> {
  private drawing = new THREE.Group()
  private dimsGroup = new THREE.Group()
  private hoverGroup = new THREE.Group()
  private strip = new THREE.Group()
  private notes = new THREE.Group()
  private iso = new THREE.Group()
  private hover: number | null = null
  private down: { x: number; y: number } | null = null
  private stackT = 0
  private stackSeq = 0
  private lastLive: DimId | null = null
  /** Dimensions the demo just put on the sheet: in the accent colour for a moment, so the eye finds them. */
  private fresh = new Set<DimId>()
  private freshToken = 0
  /** Bumped on every enter(): a tween of the step before must not write into this one. */
  private gen = 0

  constructor(v: Viewer, emit: (s: DimState) => void) {
    super(v, emit, initial())
    v.showGrid(false)
    this.own(() => v.showGrid(true))
    // A drawing is flat: pan and zoom, but don't tip it over.
    v.controls.enableRotate = false
    this.own(() => (v.controls.enableRotate = true))
    this.buildDrawing()
    this.buildIso()
    this.root.add(this.drawing, this.dimsGroup, this.hoverGroup, this.strip, this.notes, this.iso)

    const el = v.renderer.domElement
    const onDown = (e: PointerEvent) => {
      this.down = e.button === 0 ? { x: e.clientX, y: e.clientY } : null
    }
    const onUp = (e: PointerEvent) => {
      const d = this.down
      this.down = null
      if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) <= 4) this.onClick(e)
    }
    const onMove = (e: PointerEvent) => this.onHover(e)
    const onLeave = () => this.setHover(null)
    el.addEventListener("pointerdown", onDown)
    el.addEventListener("pointerup", onUp)
    el.addEventListener("pointermove", onMove)
    el.addEventListener("pointerleave", onLeave)
    this.own(() => el.removeEventListener("pointerdown", onDown))
    this.own(() => el.removeEventListener("pointerup", onUp))
    this.own(() => el.removeEventListener("pointermove", onMove))
    this.own(() => el.removeEventListener("pointerleave", onLeave))
    this.own(() => (el.style.cursor = ""))
  }

  /** The step's starting point (its problem), rebuilt from scratch: the lesson is played, so it can jump back as well as on. */
  enter(step: number) {
    this.gen++
    this.stackSeq++
    for (const tag of ["stack", "rev", "fresh"]) this.v.tweens.cancel(tag)
    this.hover = null
    this.fresh.clear()
    this.stackT = 0
    const s = this.state
    this.set({
      ...initial(),
      step,
      dims: step === 3 ? [...SCHEMES.chain.dims] : [...START[step]],
      refs: step === 3 ? [...SCHEMES.chain.refs] : [],
      // What the learner did themselves stays done.
      playedChain: s.playedChain,
      playedBase: s.playedBase,
      did: s.did,
      stale: s.stale,
    })
    this.fitDrawing(step)
  }

  // ------------------------------------------------------------ played (the demo)

  /** Put dimensions on the sheet (those already there stay), lit for a moment. */
  addDims(ids: DimId[]) {
    const s = this.state
    const add = ids.filter((d) => !s.dims.includes(d))
    if (!add.length) return
    this.light(add)
    this.set({ dims: [...s.dims, ...add], note: null })
  }

  /** Take dimensions off the sheet. */
  dropDims(ids: DimId[]) {
    const s = this.state
    this.set({ dims: s.dims.filter((d) => !ids.includes(d)), refs: s.refs.filter((d) => !ids.includes(d)), note: null })
  }

  /** Move dimensions to another view: each `from[i]` on the sheet becomes `to[i]`. */
  moveDims(from: DimId[], to: DimId[]) {
    const s = this.state
    const dims = [...new Set(s.dims.map((d) => (from.includes(d) ? to[from.indexOf(d)] : d)))]
    this.light(to.filter((d) => dims.includes(d) && !s.dims.includes(d)))
    this.set({ dims, note: null })
  }

  /** The design changes the overall length: only the front view's figure is updated. */
  reviseTo(len: number, ms = 900) {
    const g = this.gen
    const from = this.state.revLen
    this.v.tweens.run(
      ms,
      (k) => {
        const v = Math.round(from + (len - from) * k)
        if (g === this.gen && v !== this.state.revLen) this.set({ revLen: v })
      },
      { tag: "rev" },
    )
  }

  /** Spell out the closed chain's worst case on the sheet. */
  showWorst() {
    this.set({ worst: true })
  }

  /** Animate the error of each feature building up link by link. */
  playStack() {
    const seq = ++this.stackSeq
    const g = this.gen
    const scheme = this.state.scheme
    this.stackT = 0
    this.renderStrip()
    this.v.tweens
      .run(
        2600,
        (k) => {
          if (g !== this.gen) return
          this.stackT = k * STACK_NODES.length
          this.renderStrip()
          if (this.liveLink() !== this.lastLive) this.renderDims()
        },
        { tag: "stack" },
      )
      .then(() => {
        if (seq !== this.stackSeq || g !== this.gen) return
        this.stackT = STACK_NODES.length
        if (scheme === "chain") this.set({ playedChain: true })
        else if (scheme === "base") this.set({ playedBase: true })
        else this.render()
      })
  }

  private light(ids: DimId[]) {
    if (!ids.length) return
    for (const id of ids) this.fresh.add(id)
    const g = this.gen
    const token = ++this.freshToken
    void this.v.tweens.run(1400, () => {}, { tag: "fresh" }).then(() => {
      if (g !== this.gen || token !== this.freshToken) return
      this.fresh.clear()
      this.renderDims()
    })
  }

  // ------------------------------------------------------------ actions (the panel, the learner)

  toggle(id: DimId) {
    const s = this.state
    const did = s.did.includes(s.step) ? s.did : [...s.did, s.step]
    if (s.dims.includes(id)) this.set({ dims: s.dims.filter((d) => d !== id), refs: s.refs.filter((d) => d !== id), note: null, did })
    else this.set({ dims: [...s.dims, id], note: null, did })
  }

  /** Turn a dimension into a reference dimension: (50). */
  makeRef(id: DimId) {
    const s = this.state
    if (!s.dims.includes(id) || s.refs.includes(id)) return
    this.set({ refs: [...s.refs, id] })
  }

  /** Completeness step: give the holes their size, their location, or both. */
  setHoleDims(mode: HoleDims) {
    const s = this.state
    const holes: DimId[] = ["D10T", "D10F", "H1T", "H1F", "H2T", "H2F", "C1T", "C2T", "C3T"]
    const add: DimId[] = mode === "size" ? ["D10T"] : mode === "loc" ? ["H1T", "H2T"] : ["D10T", "H1T", "H2T"]
    this.set({ dims: [...s.dims.filter((d) => !holes.includes(d)), ...add], refs: s.refs.filter((d) => !holes.includes(d)), note: null })
  }

  /** Duplicates step: the overall length once (front view) or twice (front and top). */
  setLenTimes(times: "one" | "two") {
    const s = this.state
    const dims: DimId[] = s.dims.filter((d) => d !== "L80T")
    if (!dims.includes("L80F")) dims.push("L80F")
    if (times === "two") dims.push("L80T")
    this.set({ dims, refs: s.refs.filter((d) => d !== "L80F" && d !== "L80T"), stale: s.stale || (times === "two" && s.revLen !== P.len) })
  }

  /** Duplicates step, the learner's revision: a demo still changing it stops. */
  setRevLen(len: number) {
    this.v.tweens.cancel("rev")
    const revLen = clamp(Math.round(len), 70, 95)
    const s = this.state
    this.set({ revLen, stale: s.stale || (revLen !== P.len && lenTimes(s) === "two") })
  }

  /** Closed-chain step: which length is a reference ("none": all three with tolerances, a closed chain). */
  setRef(choice: RefChoice) {
    const s = this.state
    const dims = [...s.dims]
    for (const d of TRIO) if (!dims.includes(d)) dims.push(d)
    const refs = [...s.refs.filter((d) => !TRIO.includes(d)), ...(choice === "none" ? [] : [choice])]
    this.set({ dims, refs, worst: s.worst || choice === "none", note: null })
  }

  /** Stack-up step: dimension the holes one way or another, and watch the error build up. */
  setScheme(scheme: Scheme) {
    this.set({ scheme, dims: [...SCHEMES[scheme].dims], refs: [...SCHEMES[scheme].refs] })
    this.playStack()
  }

  /** Best-view step: the holes' diameter and positions in the top view (circles) or the front view (hidden lines). */
  setHoleView(view: "top" | "front") {
    const pairs: [DimId, DimId][] = [
      ["D10T", "D10F"],
      ["H1T", "H1F"],
      ["H2T", "H2F"],
    ]
    const s = this.state
    const dims = s.dims.map((d) => pairs.find((p) => p[view === "top" ? 1 : 0] === d)?.[view === "top" ? 0 : 1] ?? d)
    this.set({ dims: [...new Set(dims)], note: null })
  }

  /** Best-view step: the base thickness in the front view, or on the left view's hidden line. */
  setBaseView(view: "front" | "side") {
    const s = this.state
    this.set({ dims: [...s.dims.filter((d) => d !== "Z12F" && d !== "Z12S"), view === "front" ? "Z12F" : "Z12S"], note: null })
  }

  // ------------------------------------------------------------ input

  private toDrawing(e: PointerEvent): Pt | null {
    const hit = this.v.rayOnPlane(e, new THREE.Plane(new THREE.Vector3(0, 1, 0), 0))
    return hit ? [hit.x, hit.z] : null
  }

  /** The target nearest the pointer, within a few pixels. */
  private targetAt(e: PointerEvent): number | null {
    const p = this.toDrawing(e)
    if (!p) return null
    const v = this.v
    const dist = Math.abs(v.camera.position.y)
    const perPx = (2 * dist * Math.tan(THREE.MathUtils.degToRad(v.camera.fov / 2))) / v.size.h
    const tol = 7 * perPx
    let best: number | null = null
    let bestD = tol
    TARGETS.forEach((t, i) => {
      let d: number
      if (t.seg) d = segDist(p, t.seg[0], t.seg[1])
      else if (t.circle) d = Math.abs(Math.hypot(p[0] - t.circle.c[0], p[1] - t.circle.c[1]) - t.circle.r)
      else d = Math.max(0, Math.hypot(p[0] - t.centre!.c[0], p[1] - t.centre!.c[1]) - t.centre!.r)
      // The symmetry line runs through both holes: it loses every tie.
      const bias = t.cand ? 0 : perPx
      if (d + bias < bestD) {
        bestD = d + bias
        best = i
      }
    })
    return best
  }

  private onHover(e: PointerEvent) {
    if (e.buttons) return
    this.setHover(this.targetAt(e))
  }

  private setHover(i: number | null) {
    if (i === this.hover) return
    this.hover = i
    this.v.renderer.domElement.style.cursor = i !== null && TARGETS[i].cand ? "pointer" : ""
    this.renderHover()
  }

  private onClick(e: PointerEvent) {
    const i = this.targetAt(e)
    if (i === null) return
    const t = TARGETS[i]
    if (!t.cand) {
      this.set({ note: t.note ?? null })
      return
    }
    this.toggle(t.cand)
  }

  /**
   * Frame the sheet head-on: the box's width and height, not its bounding sphere, set the distance. The
   * subtitles and the play bar float over the view's bottom edge, so the sheet sits in what's above them.
   * The stack-up step takes in the strip under the top view; on a narrow screen it frames only the top
   * view and the strip (the whole sheet would crowd the error labels together), and the chips over the
   * view's top edge, a bigger share of a short view, get their own margin.
   */
  private fitDrawing(step: number) {
    const v = this.v
    const narrow = v.size.w < 640
    const focus = narrow && step === 3
    const u0 = -34
    const u1 = focus ? P.len + 34 : SIDE.u1 + 30
    const w0 = step === 3 ? STRIP - 22 : TOP.w0 - 40
    const w1 = focus ? TOP.w1 + 10 : P.hgt + 52
    this.iso.visible = !focus
    const top = narrow ? 40 : 0
    const bottom = narrow ? 64 : 120
    const avail = Math.max(0.5, 1 - (top + bottom) / v.size.h)
    const tanV = Math.tan(THREE.MathUtils.degToRad(v.camera.fov / 2))
    const dist = Math.max((u1 - u0) / 2 / (tanV * v.camera.aspect), (w1 - w0) / 2 / (tanV * avail)) * 1.04
    const perPx = (2 * dist * tanV) / v.size.h
    const target = new THREE.Vector3((u0 + u1) / 2, 0, (w0 + w1) / 2 - ((bottom - top) * perPx) / 2)
    v.flyTo(target.clone().addScaledVector(VIEW_DIRS.front, dist), target, 800)
  }

  // ------------------------------------------------------------ build

  private buildDrawing() {
    const kit = this.v.kit
    const vis: [Pt, Pt][] = []
    const hid: [Pt, Pt][] = []
    const ctr: [Pt, Pt][] = []
    const loop = (pts: Pt[]) => pts.forEach((p, i) => vis.push([p, pts[(i + 1) % pts.length]]))
    // Front view: the stepped outline, the holes as hidden lines, their axes.
    loop([[0, 0], [P.len, 0], [P.len, P.base], [P.step, P.base], [P.step, P.hgt], [0, P.hgt]])
    for (const x of [P.h1, P.h2]) {
      hid.push([[x - P.r, 0], [x - P.r, P.base]], [[x + P.r, 0], [x + P.r, P.base]])
      ctr.push([[x, -3], [x, P.base + 3]])
    }
    // Top view: outline, the step's edge, the two circles, centre lines.
    loop([[0, TOP.w0], [P.len, TOP.w0], [P.len, TOP.w1], [0, TOP.w1]])
    vis.push([[P.step, TOP.w0], [P.step, TOP.w1]])
    for (const x of [P.h1, P.h2]) {
      loop(circle(x, TOP.wc, P.r, 48) as Pt[])
      ctr.push([[x, TOP.wc - P.r - 3], [x, TOP.wc + P.r + 3]])
    }
    ctr.push([[-4, TOP.wc], [P.len + 4, TOP.wc]])
    // Left view: the upright hides everything behind it.
    loop([[SIDE.u0, 0], [SIDE.u1, 0], [SIDE.u1, P.hgt], [SIDE.u0, P.hgt]])
    hid.push([[SIDE.u0, P.base], [SIDE.u1, P.base]])
    for (const d of [-P.r, P.r]) hid.push([[SIDE.uc + d, 0], [SIDE.uc + d, P.base]])
    ctr.push([[SIDE.uc, -3], [SIDE.uc, P.hgt + 3]])

    this.drawing.add(segments(vis, kit.sketchDefined), segments(hid, kit.construction), segments(ctr.flatMap(dashDot), kit.dimension))
    const name = (text: string, p: Pt) => {
      const l = label(text, v3(p), "border-transparent bg-transparent font-sans text-faint-foreground")
      l.center.set(0, 1)
      return l
    }
    this.drawing.add(name(tr("主视图", "Front view"), [-30, P.hgt + 34]), name(tr("俯视图", "Top view"), [-30, TOP.w1 + 4]), name(tr("左视图", "Left view"), [SIDE.u0, P.hgt + 34]))
  }

  /** A small shaded model in the empty corner, like the axonometric view on a real drawing. */
  private buildIso() {
    const kit = this.v.kit
    const g = new THREE.Group()
    const profile: [number, number][] = [[0, 0], [P.len, 0], [P.len, P.base], [P.step, P.base], [P.step, P.hgt], [0, P.hgt]]
    const holes = [P.h1, P.h2].map((x) => circle(x, 0, P.r))
    const add = (geo: THREE.BufferGeometry, smooth = false) => g.add(face(geo, kit, { feature: "part", edges: smooth ? 40 : 30 }))
    add(cap(profile, [], P.wid / 2, FRONT, true))
    add(cap(profile, [], -P.wid / 2, FRONT, false))
    add(walls(profile, -P.wid / 2, P.wid / 2, FRONT, { skip: [0, 2] }))
    add(cap(rect(0, -P.wid / 2, P.len, P.wid / 2), holes, 0, WORLD, false))
    add(cap(rect(P.step, -P.wid / 2, P.len, P.wid / 2), holes, P.base, WORLD, true))
    for (const h of holes) add(walls(h, 0, P.base, WORLD, { inward: true, smooth: true }), true)
    g.position.set(-P.len / 2, 0, -P.hgt / 2)
    // Turn the part so the camera (looking along +Y) sees it from the usual iso corner.
    const back = VIEW_DIRS.iso.clone()
    const right = new THREE.Vector3(0, 0, 1).cross(back).normalize()
    const up = back.clone().cross(right)
    const from = new THREE.Matrix4().makeBasis(right, up, back)
    const to = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0))
    this.iso.quaternion.setFromRotationMatrix(to.multiply(from.invert()))
    this.iso.scale.setScalar(0.5)
    this.iso.position.set(SIDE.uc - 2, -60, TOP.wc - 8)
    this.iso.add(g)
  }

  protected render() {
    this.renderDims()
    this.renderHover()
    this.renderStrip()
    this.renderNotes()
  }

  private renderDims() {
    const s = this.state
    const an = analyse(s.dims, s.refs)
    this.lastLive = this.liveLink()
    this.clear(this.dimsGroup)
    // Pack each view's dimensions in one direction into rows: small inside, big outside.
    const groups = new Map<string, Cand[]>()
    for (const id of s.dims) {
      const c = CAND[id]
      if (c.axis === "d") continue
      const k = `${c.view}|${c.axis}`
      groups.set(k, [...(groups.get(k) ?? []), c])
    }
    const live = this.liveLink()
    for (const list of groups.values()) {
      const rows: [number, number][][] = []
      const span = (c: Cand) => [NODE_VALUE[c.a], NODE_VALUE[c.b]].sort((a, b) => a - b) as [number, number]
      for (const c of [...list].sort((a, b) => span(a)[1] - span(a)[0] - (span(b)[1] - span(b)[0]))) {
        const [lo, hi] = span(c)
        let row = rows.findIndex((r) => r.every(([a, b]) => hi <= a + 0.01 || lo >= b - 0.01))
        if (row < 0) row = rows.push([]) - 1
        rows[row].push([lo, hi])
        const ln = lane(c.view, c.axis)
        this.dimsGroup.add(this.dim(c, anchor(c.view, c.a), anchor(c.view, c.b), ln.horizontal, ln.at + row * ln.out, an.flags[c.id], live === c.id || this.fresh.has(c.id)))
      }
    }
    if (s.dims.includes("D10T")) this.dimsGroup.add(this.leader(an.flags.D10T, this.fresh.has("D10T")))
    if (s.dims.includes("D10F")) {
      const c = CAND.D10F
      this.dimsGroup.add(this.dim(c, [P.h1 - P.r, 0], [P.h1 + P.r, 0], true, -10, an.flags.D10F, this.fresh.has("D10F")))
    }
    this.v.invalidate()
  }

  /** The chain link being added right now in the stack-up animation. */
  private liveLink(): DimId | null {
    const s = this.state
    if (s.step !== 3 || this.stackT <= 0 || this.stackT >= STACK_NODES.length) return null
    return SCHEMES[s.scheme].links[Math.floor(this.stackT)]
  }

  /** A linear dimension between two anchor points, measured along u (horizontal) or w. */
  private dim(c: Cand, a: Pt, b: Pt, horizontal: boolean, at: number, flag: Flag | undefined, live: boolean) {
    const kit = this.v.kit
    const g = new THREE.Group()
    const mat = live ? kit.sketch : kit.dimension
    const along = (p: Pt) => (horizontal ? p[1] : p[0])
    const put = (p: Pt, q: number): Pt => (horizontal ? [p[0], q] : [q, p[1]])
    const d = 0.1
    for (const p of [a, b]) {
      const sign = Math.sign(at - along(p)) || 1
      g.add(line([v3(put(p, along(p) + sign * 1.5), -d), v3(put(p, at + sign * 2.5), -d)], kit.dimension))
    }
    const A = put(a, at)
    const B = put(b, at)
    g.add(line([v3(A, -d), v3(B, -d)], mat))
    const len = Math.hypot(B[0] - A[0], B[1] - A[1])
    const dir: Pt = [(B[0] - A[0]) / len, (B[1] - A[1]) / len]
    const nrm: Pt = [-dir[1], dir[0]]
    const t = Math.min(3, len / 4)
    for (const [P0, s] of [[A, 1], [B, -1]] as const) {
      const back: Pt = [P0[0] + dir[0] * t * s, P0[1] + dir[1] * t * s]
      g.add(line([v3([back[0] + nrm[0] * t * 0.35, back[1] + nrm[1] * t * 0.35], -d), v3(P0, -d), v3([back[0] - nrm[0] * t * 0.35, back[1] - nrm[1] * t * 0.35], -d)], mat))
    }
    g.add(this.dimLabel(c, [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], flag, live))
    return g
  }

  /** 2×Ø10 on a leader from the right-hand circle of the top view. */
  private leader(flag: Flag | undefined, live: boolean) {
    const kit = this.v.kit
    const mat = live ? kit.sketch : kit.dimension
    const g = new THREE.Group()
    const c: Pt = [P.h2, TOP.wc]
    const a = -Math.PI / 4
    const p0: Pt = [c[0] + Math.cos(a) * P.r, c[1] + Math.sin(a) * P.r]
    const p1: Pt = [c[0] + Math.cos(a) * (P.r + 13), c[1] + Math.sin(a) * (P.r + 13)]
    const p2: Pt = [p1[0] + 12, p1[1]]
    g.add(line([v3(p0, -0.1), v3(p1, -0.1), v3(p2, -0.1)], mat))
    const t = 2.6
    const dir: Pt = [Math.cos(a), Math.sin(a)]
    const nrm: Pt = [-dir[1], dir[0]]
    const back: Pt = [p0[0] + dir[0] * t, p0[1] + dir[1] * t]
    g.add(line([v3([back[0] + nrm[0] * t * 0.35, back[1] + nrm[1] * t * 0.35], -0.1), v3(p0, -0.1), v3([back[0] - nrm[0] * t * 0.35, back[1] - nrm[1] * t * 0.35], -0.1)], mat))
    const l = this.dimLabel(CAND.D10T, [p1[0] + 6, p1[1] + 2.5], flag, live)
    g.add(l)
    return g
  }

  private dimLabel(c: Cand, at: Pt, flag: Flag | undefined, live: boolean) {
    const ref = this.state.refs.includes(c.id)
    const tone = flag === "dup" || flag === "loop" ? "border-destructive text-destructive" : flag === "bad" ? "border-warning text-warning" : live ? "border-primary text-primary" : ""
    const l = label(dimText(c.id, this.state), v3(at, -0.3), `interactive cursor-pointer hover:border-primary ${tone}`)
    l.element.title = ref ? tr("参考尺寸 · 点击删除", "Reference dimension · click to delete") : tr("点击删除这个尺寸", "Click to delete this dimension")
    l.element.addEventListener("pointerdown", (e) => e.stopPropagation())
    l.element.addEventListener("click", () => this.toggle(c.id))
    return l
  }

  /** The element under the pointer, and a dashed preview of the dimension a click would add. */
  private renderHover() {
    const kit = this.v.kit
    this.clear(this.hoverGroup)
    const i = this.hover
    if (i === null) return this.v.invalidate()
    const t = TARGETS[i]
    const hl = (pts: Pt[]) => this.hoverGroup.add(line(pts.map((p) => v3(p, -0.2)), kit.sketch))
    if (t.seg) hl(t.seg)
    if (t.circle) hl([...(circle(t.circle.c[0], t.circle.c[1], t.circle.r, 48) as Pt[]), [t.circle.c[0] + t.circle.r, t.circle.c[1]]])
    if (t.centre) {
      const [x, w] = t.centre.c
      const e = P.r + 3
      hl([[x, w - e], [x, w + e]])
      hl([[x - e, w], [x + e, w]])
    }
    const tip = (text: string, p: Pt) => {
      const l = label(text, v3(p, -0.4), "pointer-events-none border-primary font-sans text-primary")
      l.center.set(0.5, 1.6)
      return l
    }
    const round = t.circle ?? t.centre
    const mid: Pt = t.seg ? [(t.seg[0][0] + t.seg[1][0]) / 2, Math.max(t.seg[0][1], t.seg[1][1])] : [round!.c[0], round!.c[1] + P.r]
    if (!t.cand) this.hoverGroup.add(tip(tr("这里不标尺寸", "No dimension here"), mid))
    else {
      const on = this.state.dims.includes(t.cand)
      this.hoverGroup.add(tip(on ? tr(`删除 ${CAND[t.cand].text}`, `Delete ${CAND[t.cand].text}`) : tr(`标注 ${CAND[t.cand].text} · ${VIEW_NAME[t.view]}`, `Add ${CAND[t.cand].text} · ${VIEW_NAME[t.view]}`), mid))
    }
    this.v.invalidate()
  }

  /** Stack-up step: each feature's worst-case position error, exaggerated, building up as the animation runs; then what goes wrong. */
  private renderStrip() {
    const s = this.state
    const kit = this.v.kit
    this.clear(this.strip)
    if (s.step !== 3) return this.v.invalidate()
    const t = this.stackT
    const w = STRIP
    const { reach } = SCHEMES[s.scheme]
    this.strip.add(line([v3([0, w]), v3([P.len, w])], kit.dimension))
    this.strip.add(line([v3([0, w - 6]), v3([0, w + 6])], kit.sketchDefined))
    const title = label(tr(`位置误差 · 放大 ${MAG} 倍`, `Position error · shown ${MAG}× larger`), v3([-30, w + 15]), "border-transparent bg-transparent font-sans text-muted-foreground")
    title.center.set(0, 1)
    const datum = label(tr("基准", "Datum"), v3([-2, w]), "border-transparent bg-transparent font-sans text-faint-foreground")
    datum.center.set(1, 0.5)
    this.strip.add(title, datum)
    STACK_NODES.forEach((n, j) => {
      // Link i reaches feature j once the animation has passed it.
      let e = 0
      for (const i of reach[j]) e += TOL * clamp(t - i, 0, 1)
      const x = NODE_VALUE[n]
      this.strip.add(line([v3([x, w - 4]), v3([x, w + 4])], kit.dimension))
      if (e <= 1e-4) return
      const half = e * MAG
      const geo = new THREE.BufferGeometry().setFromPoints([v3([x - half, w - 4], 0.05), v3([x + half, w - 4], 0.05), v3([x + half, w + 4], 0.05), v3([x - half, w + 4], 0.05)])
      geo.setIndex([0, 2, 1, 0, 3, 2])
      this.strip.add(new THREE.Mesh(geo, kit.planeHover))
      this.strip.add(line([v3([x - half, w - 4], -0.05), v3([x + half, w - 4], -0.05), v3([x + half, w + 4], -0.05), v3([x - half, w + 4], -0.05), v3([x - half, w - 4], -0.05)], kit.sketchThin))
      const tenths = Math.abs(e * 10 - Math.round(e * 10)) < 1e-6
      const l = label(`±${e.toFixed(tenths ? 1 : 2)}`, v3([x, w + 5]), "border-transparent bg-transparent text-primary")
      l.center.set(0.5, 1)
      this.strip.add(l)
    })
    // Played to the end: what this scheme gets wrong, under the strip.
    if (t >= STACK_NODES.length) {
      const fail = (text: string, at: Pt, cx: number) => {
        const l = label(text, v3(at, -0.5))
        l.element.className = FAIL
        l.center.set(cx, 0)
        this.strip.add(l)
      }
      const end = stackUp(s.scheme).x1
      const pitch = pitchError(s.scheme)
      if (end > TOL + 1e-6) fail(tr(`逐环累加：右端面差到 ±${end.toFixed(1)}`, `Adding up link by link: the right end is off by up to ±${end.toFixed(1)}`), [P.len, w - 9], 1)
      if (pitch > TOL + 1e-6) fail(tr(`孔距 = 65 − 45：差到 ±${pitch.toFixed(1)}`, `Hole spacing = 65 − 45: off by up to ±${pitch.toFixed(1)}`), [(P.h1 + P.h2) / 2, w - 9], 0.5)
    }
    this.v.invalidate()
  }

  /** What goes wrong, drawn where it happens: questions at what nobody sized or located, and each step's failure. */
  private renderNotes() {
    const s = this.state
    this.clear(this.notes)
    const put = (text: string, at: Pt, center: [number, number], tone = FAIL) => {
      const l = label(text, v3(at, -0.5))
      l.element.className = tone
      l.center.set(...center)
      this.notes.add(l)
    }
    const miss = new Set(analyse(s.dims, s.refs).missingNodes)
    const asks = [...miss].filter((n) => n in ASK && n !== "h1" && n !== "h2")
    if (miss.has("h1") && miss.has("h2")) asks.push("holes")
    else if (miss.has("h1")) asks.push("h1")
    else if (miss.has("h2")) asks.push("h2")
    for (const n of asks) put(ASK[n].text, ASK[n].at, ASK[n].center)

    // Between the front and the top view: the stale copy, the closed chain's worst case.
    const gap: Pt = [P.len / 2, -20]
    if (s.step === 1 && staleCopy(s)) put(tr(`改图漏改一处：${s.revLen} 还是 80？`, `Revised in one place only: ${s.revLen} or 80?`), gap, [0.5, 0.5])
    if (s.step === 2 && s.worst && closedTrio(s)) {
      const hi = (linkValue("L30F") + linkValue("L50F") + 2 * TOL).toFixed(1)
      put(tr(`30、50 都做大 0.1，总长就是 ${hi}：超出 80±${TOL}`, `30 and 50 both 0.1 over: the overall length is ${hi}, outside 80±${TOL}`), gap, [0.5, 0.5])
    }
    // Dimensions on hidden lines, by the lines.
    if (s.step === 4) {
      if (holeView(s) === "front") put(tr("孔在主视图里是虚线：尺寸别标在这里", "The holes are hidden lines here: don't dimension them"), [(P.h1 + P.h2) / 2, -24], [0.5, 0.5], WARN)
      if (baseView(s) === "side") put(tr("底板厚度落在了虚线上", "The base thickness sits on a hidden line"), [SIDE.uc, -12], [0.5, 0.5], WARN)
    }
    this.v.invalidate()
  }
}

const initial = (): DimState => ({
  step: 0,
  dims: [...START[0]],
  refs: [],
  scheme: "chain",
  revLen: P.len,
  worst: false,
  playedChain: false,
  playedBase: false,
  did: [],
  stale: false,
  note: null,
})

// ------------------------------------------------------------------ helpers

function segments(segs: [Pt, Pt][], mat: LineMaterial) {
  const geo = new LineSegmentsGeometry()
  geo.setPositions(segs.flatMap(([a, b]) => [a[0], 0, a[1], b[0], 0, b[1]]))
  const l = new LineSegments2(geo, mat)
  l.computeLineDistances()
  l.raycast = () => {}
  return l
}

/** A thin chain line (点画线) as short dashes and dots: long dash, gap, dot, gap. */
function dashDot([a, b]: [Pt, Pt]): [Pt, Pt][] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1])
  const d: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]
  const at = (t: number): Pt => [a[0] + d[0] * t, a[1] + d[1] * t]
  const out: [Pt, Pt][] = []
  const pattern = [7, 1.4, 0.8, 1.4]
  let t = 0
  let i = 0
  while (t < len) {
    const step = pattern[i % 4]
    if (i % 2 === 0) out.push([at(t), at(Math.min(len, t + step))])
    t += step
    i++
  }
  return out
}

function segDist(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const k = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy), 0, 1)
  return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k)
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
