// The numbers and outlines the lessons compute rather than quote: what a step shows has to be true.
import { describe, expect, it } from "vitest"
import { bendRatio, corner, leftoverArea, pocketRing, POCKET, setupsFor } from "@/content/lessons/cnc-tool-access.part"
import { passes, ridge, tightCount, DIMS } from "@/content/lessons/cnc-rules-cost.scene"
import { outlines, R, relation, volumes, A } from "@/content/lessons/boolean-bodies.part"
import { BATTERY, boardCorners, boardPose, clash, LID_STOP, lidClear, OBSTACLES, overlap, overlapVolume, PLACED, reach, SEATED } from "@/content/lessons/interference.part"
import { centreDistance, contactRatio, FOUR, fourBar, freedom, gearRing, jamAngle, sliderAt, spacing, stopAngle, stroke, turnsFully } from "@/content/lessons/mechanisms.part"
import { chord, exactVolume, openEdges, torn, triangles, volume as meshVolume } from "@/content/lessons/solid-surface-mesh.part"
import { fitOf, LINE, linePositions, pinStrength, printed, smallestFree, wallLines } from "@/content/lessons/print-details.part"
import { area, circle, rect, solidFaces, walls } from "@/content/lessons/solids"
import type * as THREE from "three"

/** Volume inside a closed skin of outward-facing triangles. */
function volume(geos: THREE.BufferGeometry[]) {
  let v = 0
  for (const g of geos) {
    const p = g.getAttribute("position")
    for (let i = 0; i < p.count; i += 3) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = [0, 1, 2].flatMap((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)])
      v += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)
    }
  }
  return v / 6
}

describe("solids.ts：带型腔的棱柱块", () => {
  it("外壳是封闭的，面都朝外：体积等于外形减去型腔", () => {
    const pocket = rect(-20, 10, -10, 10, 3)
    const inner = circle(0, 0, 4)
    const bore = circle(30, 0, 5)
    const spec = {
      ring: rect(-50, 50, -30, 30),
      z0: 0,
      z1: 20,
      top: [{ id: "pocket", ring: pocket, z: 12, in: [{ id: "deep", ring: inner, z: 0, open: true }] }],
      under: [{ id: "bore", ring: bore, z: 6 }],
      side: [{ id: "side", x: -35, z: 10, r: 4, depth: 12 }],
    }
    const want = 100 * 60 * 20 - area(pocket) * 8 - area(inner) * 12 - area(bore) * 6 - area(circle(0, 0, 4)) * 12
    expect(volume(solidFaces(spec).map((f) => f.geo))).toBeCloseTo(want, 3)
  })
  it("墙的法向朝外，朝里时反过来", () => {
    const n = walls(rect(0, 10, 0, 10), 0, 5).getAttribute("normal")
    expect([n.getX(0), n.getY(0)]).toEqual([0, -1])
    const m = walls(rect(0, 10, 0, 10), 0, 5, true).getAttribute("normal")
    expect(m.getY(0)).toBeCloseTo(1)
  })
})

describe("刀具够不够得着", () => {
  const near = (ring: number[][], p: number[]) => Math.min(...ring.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])))
  it("狗骨和 T 骨都经过角点，圆角不经过", () => {
    const p: [number, number] = [POCKET.x1, POCKET.y0]
    for (const how of ["dogbone", "tbone"] as const) expect(near(corner(p, [1, 0], [0, 1], 5, how), p), how).toBeLessThan(1e-6)
    expect(near(corner(p, [1, 0], [0, 1], 5, "round"), p)).toBeCloseTo(5 * (Math.SQRT2 - 1), 1)
  })
  it("狗骨比方角多切 0.29 个半径，T 骨多切一整个半径", () => {
    const over = (how: "dogbone" | "tbone") => Math.max(...pocketRing(5, how).map(([, y]) => y)) - POCKET.y1
    expect(over("dogbone")).toBeCloseTo(5 * (1 - Math.SQRT1_2), 1)
    expect(over("tbone")).toBeCloseTo(5, 6)
    expect(Math.max(...pocketRing(5, "tbone").map(([x]) => x))).toBeCloseTo(POCKET.x1, 6)
  })
  it("型腔四角的料等于方角和圆角的面积差", () => {
    const square = (POCKET.x1 - POCKET.x0) * (POCKET.y1 - POCKET.y0)
    expect(square - area(pocketRing(6))).toBeCloseTo(4 * leftoverArea(6), 0)
  })
  it("同样深的腔，刀细一半弯 16 倍；两个孔都挪到顶面后一次装夹", () => {
    expect(bendRatio(3, 18)).toBeCloseTo(16)
    expect(bendRatio(6, 18)).toBeCloseTo(1)
    expect(setupsFor(false, false)).toHaveLength(3)
    expect(setupsFor(true, true)).toEqual(["top"])
  })
})

describe("CNC 的比例、公差与成本", () => {
  it("行距减半，棱高约剩四分之一，行数翻倍", () => {
    expect(ridge(1.5) / ridge(3)).toBeCloseTo(0.25, 1)
    expect(ridge(1) / ridge(4)).toBeCloseTo(1 / 16, 2)
    expect(passes(1.5)).toBe(2 * passes(3))
  })
  it("只标轴承孔时只有一个尺寸要单独检验", () => {
    expect([tightCount("none"), tightCount("fit"), tightCount("all")]).toEqual([0, 1, DIMS.length])
  })
})

describe("布尔与多实体", () => {
  it("四种结果的轮廓面积和体积公式对得上", () => {
    for (const off of [-10, -3, 0, 2, 9, 13]) {
      const o = outlines(off)!
      const v = volumes(off)
      const h = A.z1 - A.z0
      // 40 straight pieces to an arc: within half a percent of the circle.
      expect(area(o.aMinusB.ring) * h, `A − B at ${off}`).toBeCloseTo(v.cut, -2)
      expect(Math.abs(area(o.both.ring) * h - v.meet), `A ∩ B at ${off}`).toBeLessThan(0.005 * v.b)
      expect(v.join).toBeCloseTo(v.a + v.b - v.both)
      expect(area(o.full), "the circle").toBeCloseTo(Math.PI * R * R, -1)
    }
  })
  it("伸出一个半径时只贴着一条线，再远就分开了", () => {
    expect([relation(R - 1), relation(R), relation(R + 1)]).toEqual(["overlap", "line", "apart"])
    expect(volumes(R + 1).meet).toBe(0)
    expect(outlines(R)).toBeNull()
  })
})

describe("干涉与碰撞检查", () => {
  it("重叠的体积和它的轮廓对得上；往左挪 4 mm 正好分开", () => {
    for (const bx of [7, PLACED, 13]) expect(area(overlap(bx, 400)!) * BATTERY.h).toBeCloseTo(overlapVolume(bx), 0)
    expect(reach(PLACED)).toBe(4)
    expect(overlap(PLACED - 4)).toBeNull()
    expect(overlapVolume(PLACED - 4)).toBe(0)
  })
  it("盖子先不碰管子，开到 LID_STOP 才碰", () => {
    expect(lidClear(0)).toBeGreaterThan(0)
    expect(lidClear(LID_STOP - 1)).toBeGreaterThan(0)
    expect(LID_STOP).toBeGreaterThan(90)
    expect(LID_STOP).toBeLessThan(130)
  })
  it("斜着放一路不碰，直着放落在卡边上；到位以后不干涉", () => {
    for (let u = 0; u <= 1.0001; u += 0.01) {
      const b = boardCorners(boardPose(Math.min(1, u), true))
      OBSTACLES.forEach((o, i) => expect(clash(b, o), `tilted, at ${u.toFixed(2)}, obstacle ${i}`).toBe(false))
    }
    const under = boardCorners({ ...boardPose(1, false), z: 23 })
    expect(OBSTACLES.slice(0, 2).map((o) => clash(under, o))).toEqual([true, true])
    expect(boardPose(1, true)).toEqual(SEATED)
  })
})

describe("典型机构", () => {
  it("曲柄滑块：连杆比曲柄长才转得完，行程是半径的两倍", () => {
    expect(sliderAt(0, 18, 56)! - sliderAt(180, 18, 56)!).toBeCloseTo(stroke(18))
    expect(jamAngle(18, 56)).toBeNull()
    expect(jamAngle(18, 9)).toBeCloseTo(30)
    expect(sliderAt(31, 18, 9)).toBeNull()
  })
  it("四连杆：杆长合格就整圈有解，超过一点就有转不到的角度", () => {
    for (const crank of [10, 18, 30]) {
      const b = { ...FOUR, crank }
      expect(turnsFully(b), `crank ${crank}`).toBe(true)
      for (let a = 1; a < 360; a += 1) {
        const p = fourBar(a, b)!
        expect(Math.hypot(p.b[0] - p.a[0], p.b[1] - p.a[1])).toBeCloseTo(b.coupler)
        expect(Math.hypot(p.b[0] - b.ground, p.b[1])).toBeCloseTo(b.rocker)
      }
    }
    expect(turnsFully({ ...FOUR, crank: 31 })).toBe(false)
    expect(stopAngle({ ...FOUR, crank: 36 })).not.toBeNull()
  })
  it("齿轮：中心距对时齿不重叠，近了重叠，远了接不上", () => {
    const [z1, z2] = [18, 36]
    const inside = ([x, y]: number[], ring: number[][]) => {
      let c = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) if (ring[i][1] > y !== ring[j][1] > y && x < ((ring[j][0] - ring[i][0]) * (y - ring[i][1])) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c
      return c
    }
    const overlaps = (off: number, turn: number) => {
      const place = (ring: number[][], a: number, x: number) => ring.map(([u, v]) => [x + u * Math.cos(a) - v * Math.sin(a), u * Math.sin(a) + v * Math.cos(a)])
      const one = place(gearRing(z1), turn, 0)
      const two = place(gearRing(z2), Math.PI + Math.PI / z2 - (turn * z1) / z2, centreDistance(z1, z2) + off)
      return one.some((p) => inside(p, two)) || two.some((p) => inside(p, one))
    }
    for (let i = 0; i < 20; i++) expect(overlaps(0, (i / 20) * ((2 * Math.PI) / z1)), `turn ${i}/20 of a tooth`).toBe(false)
    expect(overlaps(-1, 0)).toBe(true)
    expect([spacing(z1, z2, -1), spacing(z1, z2, 0), spacing(z1, z2, 2)]).toEqual(["near", "ok", "far"])
    expect(contactRatio(z1, z2, centreDistance(z1, z2))).toBeGreaterThan(1.4)
  })
  it("三杆 0 个、四杆 1 个、五杆 2 个自由度", () => {
    expect([3, 4, 5].map((n) => freedom(n, n))).toEqual([0, 1, 2])
  })
})

describe("实体、曲面、网格", () => {
  it("网格是封闭的，朝外，分得越细体积越接近真的", () => {
    for (const n of [6, 12, 24, 48]) expect(openEdges(triangles(n)), `${n} pieces`).toEqual([])
    const off = (n: number) => 1 - meshVolume(triangles(n)) / exactVolume()
    expect(off(12)).toBeGreaterThan(off(24))
    expect(off(96)).toBeGreaterThan(0)
    expect(off(96)).toBeLessThan(0.005)
  })
  it("解读里说的误差：12 段 0.75 mm，48 段不到 0.05 mm；段数翻倍，误差剩四分之一", () => {
    expect(chord(12)).toBeCloseTo(0.75, 2)
    expect(chord(48)).toBeLessThan(0.05)
    expect(chord(96) / chord(48)).toBeCloseTo(0.25, 2)
  })
  it("少一个三角形就有三条边漏", () => {
    expect(openEdges(torn(triangles(24), 1))).toHaveLength(3)
    expect(openEdges(torn(triangles(24), 4)).length).toBeGreaterThan(3)
  })
})

describe("壁厚、细节与配合间隙", () => {
  it("线条铺满壁厚：0.9 两条、1.8 四条，窄于一条就没有", () => {
    expect([wallLines(0.9), wallLines(1.8)].map((w) => [w.n, Math.round(w.slit * 100)])).toEqual([[2, 0], [4, 0]])
    expect(wallLines(0.35).n).toBe(0)
    expect(linePositions(1.35)).toHaveLength(3)
    for (const wall of [0.9, 1.35, 1.8]) expect(Math.max(...linePositions(wall)) + LINE / 2).toBeCloseTo(wall / 2)
  })
  it("解读里说的配合：0.1 放不进、0.2 要压、0.3 到 0.5 滑得动", () => {
    expect([0.1, 0.2, 0.3, 0.5, 0.6].map(fitOf)).toEqual(["stuck", "tight", "free", "free", "loose"])
    expect(printed(3)).toBeLessThan(3)
    expect(printed(3.4)).toBeGreaterThan(3)
    expect(pinStrength(2.5)).toBeCloseTo(1 / 8)
    expect([0.12, 0.25, 0.42].map(smallestFree)).toEqual([0.2, 0.3, 0.5])
  })
})
