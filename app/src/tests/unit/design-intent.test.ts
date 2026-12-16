import { describe, expect, it } from "vitest"
import { DEFAULT_DIMS, HOLE, L0, layout, measure, type Scheme } from "@/content/lessons/design-intent.layout"
import { CHAPTERS } from "@/content/toc"

/** The rules lesson 1.1.5 teaches, checked as numbers: what each scheme does to the plate. */
const plate = (scheme: Scheme, length: number, more: Partial<typeof DEFAULT_DIMS> = {}) => ({ scheme, length, ...DEFAULT_DIMS, ...more, dia1: HOLE[5], dia2: HOLE[5] })
const SCHEMES: Scheme[] = ["ends", "left", "sym"]

describe("设计意图：三种标法", () => {
  it("起初画出来一模一样", () => {
    for (const s of SCHEMES) expect(layout(plate(s, L0))).toEqual({ x0: -40, x1: 40, h1: -20, h2: 20 })
  })

  it("板长改成 120：从两头量孔距变 80，从左端量孔不动，对称的孔距不变且居中", () => {
    expect(measure(plate("ends", 120))).toMatchObject({ pitch: 80, centered: true })
    expect(measure(plate("left", 120))).toMatchObject({ pitch: 40, overL: 40, overR: 80, centered: false })
    expect(measure(plate("sym", 120))).toMatchObject({ pitch: 40, overL: 60, overR: 60, centered: true })
  })

  it("装到孔距 40 的底座上，板长 120 时只有对称方案两条都满足", () => {
    const fits = SCHEMES.filter((s) => measure({ ...plate(s, 120), basePitch: 40 }).fits)
    expect(fits).toEqual(["sym"])
  })

  it("底座换成孔距 50：对称方案改一个数，另外两种要改两个", () => {
    expect(measure({ ...plate("sym", 120, { pitch: 50 }), basePitch: 50 }).fits).toBe(true)
    expect(measure({ ...plate("ends", 120, { left: 35 }), basePitch: 50 }).fits).toBe(false)
    expect(measure({ ...plate("ends", 120, { left: 35, right: 35 }), basePitch: 50 }).fits).toBe(true)
    expect(measure({ ...plate("left", 120, { pitch: 50 }), basePitch: 50 }).fits).toBe(false)
    expect(measure({ ...plate("left", 120, { left: 35, pitch: 50 }), basePitch: 50 }).fits).toBe(true)
  })

  it("换 M6 螺栓：第二个孔还是 Ø5.5 时穿不过去", () => {
    const base = { ...plate("sym", 120, { pitch: 50 }), basePitch: 50, bolt: 6 as const }
    expect(measure({ ...base, dia1: HOLE[6], dia2: HOLE[5] }).boltFit).toEqual([true, false])
    expect(measure({ ...base, dia1: HOLE[6], dia2: HOLE[6] }).fits).toBe(true)
  })

  it("一路缩短：从左端量在 62.75 以下先破边，另外两种撑到 45.5", () => {
    const firstBroken = (s: Scheme) => {
      for (let L = 160; L >= 40; L -= 0.25) {
        const m = measure(plate(s, L))
        if (m.breakout || m.clash) return L
      }
      return null
    }
    expect(firstBroken("left")).toBe(62.5)
    expect(firstBroken("ends")).toBe(45.25)
    expect(firstBroken("sym")).toBe(45.25)
    expect(measure(plate("ends", 45)).clash).toBe(true)
    expect(measure(plate("sym", 45)).breakout).toBe(true)
  })

  it("排在 1.1 章，在 1.1.4 后面，不再列为规划中", () => {
    const ch = CHAPTERS.find((c) => c.id === "1.1")!
    const codes = ch.items.map((i) => i.code)
    expect(codes).toContain("1.1.5")
    expect(codes.indexOf("1.1.5")).toBeGreaterThan(codes.indexOf("1.1.4"))
    expect(ch.planned.map((p) => p.code)).not.toContain("1.1.5")
  })
})
