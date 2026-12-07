// Assembly & multi-part seam analysis and checks:
// plain butt joint detection, lip-and-groove clearance & axial top relief, coaxial spigots & locating
// pins, standard hardware bridging, in-context assembly inspection, and bilingual output.
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { DirectKernel } from "@/desktop/core/direct-kernel"
import { Engine } from "@/desktop/core/engine"
import type { CallContext } from "@/desktop/core/protocol"
import { setAgentLang } from "@/lib/agent-lang"
import type { Tree } from "@/studio/dsl"
import { compileComponent, Kernel } from "@/studio/kernel/build"
import { initNodeKernel } from "@/studio/kernel/node"
import { analyzeSeams } from "@/studio/kernel/seams"
import { renameInAssembly } from "@/desktop/core/rename"
import { memFiles } from "./mem-files"

const AGENT: CallContext = { actor: "agent", session: "s1", cwd: "/work" }
const CJK = /[　-〿㐀-䶿一-鿿＀-￯]/

beforeAll(async () => {
  await initNodeKernel()
}, 60_000)

afterAll(() => setAgentLang("zh"))

async function partSession() {
  const mem = memFiles()
  const kernel = new DirectKernel()
  const engine = new Engine({ kernel, files: mem.files })
  const run = async (name: string, input: unknown) => engine.run(name, input, AGENT)
  const open = await run("open_part", { path: "p", create: true })
  expect(open.ok, open.text).toBe(true)
  return { engine, kernel, mem, run }
}

/**
 * Parametric two-part rectangular enclosure with a stepped lip-and-groove seam:
 * - Outer dimensions L × W × H, wall thickness t, split at z = zs.
 * - Male lip inside the bottom shell of thickness `lipW` and height `lipH`.
 * - Female recess inside the top shell with lateral clearance `sideClear` and top axial relief `topRelief`.
 * - Optional outer seam shadow-line chamfer `shadow`.
 */
function lipEnclosureTree(opts: { sideClear: number; topRelief: number; lipH?: number; shadow?: number }): Tree {
  const L = 60
  const W = 40
  const H = 24
  const t = 3
  const zs = 14
  const lipW = 1.4
  const lipH = opts.lipH ?? 1.5
  const { sideClear, topRelief, shadow = 0 } = opts
  // Bottom inner cavity: (L - 2t) × (W - 2t).
  // Male lip sits on the inner rim of the bottom shell: outer (L - 2t + 2*lipW), inner (L - 2t), z from zs to zs + lipH.
  // Female recess cut into the top shell from z = zs upward by (lipH + topRelief):
  // inner opening width = L - 2t + 2*(lipW + sideClear).
  const lipOuterL = L - 2 * t + 2 * lipW
  const lipOuterW = W - 2 * t + 2 * lipW
  const grooveL = lipOuterL + 2 * sideClear
  const grooveW = lipOuterW + 2 * sideClear
  const cavityL = L - 2 * t
  const cavityW = W - 2 * t

  const features: Tree["features"] = [
    { id: "sk_body", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: L, h: W }] },
    { id: "body", op: "extrude", sketch: "sk_body", distance: H },
    { id: "sk_cav", op: "sketch", on: { plane: "XY", offset: t }, shapes: [{ type: "rect", w: cavityL, h: cavityW }] },
    { id: "cav", op: "extrude", sketch: "sk_cav", distance: H - 2 * t, mode: "cut" },
    { id: "sp", op: "split", by: { plane: "XY", offset: zs }, parts: ["底壳", "上盖"] },
    // Cut the female groove in the lid (starting at z = zs going +Z).
    { id: "sk_groove", op: "sketch", on: { plane: "XY", offset: zs }, shapes: [{ type: "rect", w: grooveL, h: grooveW }] },
    { id: "groove", op: "extrude", sketch: "sk_groove", distance: lipH + topRelief, mode: "cut", part: "上盖" },
    // Add the male lip ring on the bottom shell (hollow rect from cavity to lipOuter, z = zs to zs + lipH).
    {
      id: "sk_lip",
      op: "sketch",
      on: { plane: "XY", offset: zs },
      shapes: [
        { type: "rect", w: lipOuterL, h: lipOuterW },
        { type: "rect", w: cavityL, h: cavityW, cut: true },
      ],
    },
    { id: "lip", op: "extrude", sketch: "sk_lip", distance: lipH, part: "底壳" },
  ]
  if (shadow > 0) {
    features.push(
      { id: "ch_bot", op: "chamfer", edges: { faces: { normal: "+Z", at: { axis: "Z", value: zs } }, outer: true }, d: shadow, part: "底壳" },
      { id: "ch_top", op: "chamfer", edges: { faces: { normal: "-Z", at: { axis: "Z", value: zs } }, outer: true }, d: shadow, part: "上盖" },
    )
  }
  return { params: {}, features }
}

describe("turnery: assembly & multi-part seam review", () => {
  it("reads a split box as a flat joint, fine unless locating features are asked for", async () => {
    const { engine, kernel, run } = await partSession()
    try {
      await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 50, h: 30 }] })
      await run("extrude", { id: "b", sketch: "s", distance: 20 })
      await run("sketch", { id: "sc", on: { plane: "XY", offset: 2 }, shapes: [{ type: "rect", w: 46, h: 26 }] })
      await run("extrude", { id: "c", sketch: "sc", distance: 16, mode: "cut" })
      await run("split", { id: "sp", by: { plane: "XY", offset: 12 }, parts: ["底壳", "上盖"] })

      const ins = await run("inspect", { what: "seams" })
      expect(ins.ok, ins.text).toBe(true)
      // Most printed parts go together like this (screws or glue): information, not a warning.
      expect(ins.text).toMatch(/✓ 底壳 ↔ 上盖：平口对接/)
      expect(ins.text).toMatch(/平口对接，没有定位结构/)
      expect(ins.text).toMatch(/齐平锐边/)
      const plain = await run("check", { items: [{ id: "seam", said: "接缝", kind: "seam" }] })
      expect(plain.text).toMatch(/✓ seam/)

      // Asked for locating features, it fails and points at the seam.
      const chk = await run("check", { items: [{ id: "seam", said: "接缝要有定位结构", kind: "seam", locate: true }] })
      expect(chk.ok).toBe(true)
      expect(chk.text).toMatch(/✗ seam[^\n]*平口对接（没有定位结构）/)
      const row = engine.docState()!.report!.checks![0]
      expect(row.pass).toBe(false)
      expect(row.faces.length).toBeGreaterThanOrEqual(2)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)

  it("reads the shipped sensor-enclosure example as a flat joint lined up by its 4 screw holes", async () => {
    const raw = readFileSync(resolve(__dirname, "../../../../templates/sensor-enclosure/enclosure.turnery.json"), "utf8")
    const tree = JSON.parse(raw) as Tree
    const k = new Kernel()
    try {
      const rep = k.rebuild(tree)
      expect(rep.features.every((f) => f.state === "ok")).toBe(true)
      expect(rep.checks?.every((c) => c.pass)).toBe(true)
      const text = k.inspect("seams")
      expect(text).toMatch(/✓ 底壳 ↔ 上盖：平口对接/)
      expect(text).toMatch(/靠 4 处对准孔对齐/)
      expect(text).toMatch(/没有干涉、零间隙或止口顶死的地方/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("passes a proper lip-and-groove enclosure with lateral clearance, top relief, and shadow-line chamfer", async () => {
    const { engine, kernel, run } = await partSession()
    try {
      const tree = lipEnclosureTree({ sideClear: 0.15, topRelief: 0.2, shadow: 0.4 })
      const set = await run("set_tree", { tree })
      expect(set.ok, set.text).toBe(true)

      const ins = await run("inspect", { what: "seams" })
      expect(ins.ok, ins.text).toBe(true)
      expect(ins.text).toMatch(/✓ 底壳 ↔ 上盖：止口\/阶梯定位/)
      expect(ins.text).toMatch(/全向侧向限位/)
      expect(ins.text).toMatch(/侧面间隙 0\.15 mm/)
      expect(ins.text).toMatch(/顶部避空 0\.2 mm/)
      expect(ins.text).toMatch(/倒角阴影线/)

      const chk = await run("check", {
        items: [{ id: "lip", said: "止口 FDM 间隙 0.15 且顶部避空", kind: "seam", parts: ["底壳", "上盖"], min_clearance: 0.15 }],
      })
      expect(chk.text).toMatch(/✓ lip/)

      // Tighter clearance requirement (0.25 mm) fails with actual 0.15 mm reported.
      const strict = await run("check", {
        items: [{ id: "lip", said: "至少 0.25", kind: "seam", parts: ["底壳", "上盖"], min_clearance: 0.25 }],
      })
      expect(strict.text).toMatch(/✗ lip[^\n]*侧面间隙 0\.15 mm < 0\.25 mm/)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)

  it("catches zero-clearance binding AND double-seated lip tips on a zero-clearance lip-and-groove", async () => {
    const { engine, kernel, run } = await partSession()
    try {
      const tree = lipEnclosureTree({ sideClear: 0, topRelief: 0 })
      const set = await run("set_tree", { tree })
      expect(set.ok, set.text).toBe(true)

      const ins = await run("inspect", { what: "seams" })
      expect(ins.text).toMatch(/⚠ 底壳 ↔ 上盖：止口\/阶梯定位/)
      expect(ins.text).toMatch(/侧面配合间隙 0 mm/)
      expect(ins.text).toMatch(/轴向过定位/)

      const chk = await run("check", { items: [{ id: "lip", said: "止口不能卡死", kind: "seam" }] })
      expect(chk.text).toMatch(/✗ lip[^\n]*侧面间隙 0 mm/)
      expect(chk.text).toMatch(/止口顶部未留避空/)

      // Allowing 0 clearance and skipping top relief explicitly passes.
      const relaxed = await run("check", {
        items: [{ id: "lip", said: "名义零间隙", kind: "seam", min_clearance: 0, require_relief: false }],
      })
      expect(relaxed.text).toMatch(/✓ lip/)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)

  it("catches bottomed-out / double-seated lip when lateral clearance is good but top relief is 0", async () => {
    const { engine, kernel, run } = await partSession()
    try {
      const tree = lipEnclosureTree({ sideClear: 0.15, topRelief: 0 })
      const set = await run("set_tree", { tree })
      expect(set.ok, set.text).toBe(true)

      const chk = await run("check", { items: [{ id: "lip", said: "止口顶部留避空", kind: "seam", min_clearance: 0.1 }] })
      expect(chk.text).toMatch(/✗ lip[^\n]*止口顶部未留避空/)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)

  it("recognizes cylindrical spigot & dual locating pins with radial clearance, and flags 0-clearance pins", async () => {
    const k = new Kernel()
    try {
      // Base plate with two locating pins (⌀4, height 4) + top plate with two blind holes (⌀4.4 = 0.2 radial clearance, depth 4.3 = 0.3 bottom relief).
      const pinsTree = (clear: number): Tree => ({
        params: {},
        features: [
          { id: "s1", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 20 }] },
          { id: "base", op: "extrude", sketch: "s1", distance: 6, part: "底板" },
          {
            id: "sp",
            op: "sketch",
            on: { plane: "XY", offset: 6 },
            shapes: [
              { type: "circle", d: 4, center: [-10, 0] },
              { type: "circle", d: 4, center: [10, 0] },
            ],
          },
          { id: "pins", op: "extrude", sketch: "sp", distance: 4, part: "底板" },
          { id: "s2", op: "sketch", on: { plane: "XY", offset: 6 }, shapes: [{ type: "rect", w: 40, h: 20 }] },
          { id: "top", op: "extrude", sketch: "s2", distance: 8, part: "顶板" },
          { id: "h", op: "hole", on: { plane: "XY", offset: 6 }, at: [[-10, 0], [10, 0]], d: 4 + 2 * clear, depth: 4.3, reverse: true, part: "顶板" },
        ],
      })

      const repGood = k.rebuild({ ...pinsTree(0.2), checks: [{ id: "pin", said: "双定位销间隙 0.2", kind: "seam", min_clearance: 0.15 }] })
      expect(repGood.features.every((f) => f.state === "ok")).toBe(true)
      expect(repGood.checks?.[0].pass).toBe(true)
      const insGood = k.inspect("seams")
      expect(insGood).toMatch(/✓ 底板 ↔ 顶板：圆柱\/销孔定位/)
      expect(insGood).toMatch(/2 处圆柱嵌套/)
      expect(insGood).toMatch(/径向间隙 0\.2 mm/)

      const repZero = k.rebuild({ ...pinsTree(0), checks: [{ id: "pin", said: "双定位销留间隙", kind: "seam" }] })
      expect(repZero.checks?.[0].pass).toBe(false)
      expect(repZero.checks?.[0].actual).toMatch(/径向间隙 0 mm/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("handles multi-file assemblies with standard screws (bridging, no false hardware flags) and in-context editing", async () => {
    const mem = memFiles()
    const kernel = new DirectKernel()
    const engine = new Engine({ kernel, files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    try {
      // Two plates joined by 2 M3 socket screws (plain butt between plates, screws biting into tap holes in base).
      const basePart: Tree = {
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 20 }] },
          { id: "e", op: "extrude", sketch: "s", distance: 10 },
          { id: "h", op: "hole", on: { plane: "XY", offset: 10 }, at: [[-12, 0], [12, 0]], standard: { size: "M3", fit: "tap" }, depth: 8 },
        ],
      }
      const lidPart: Tree = {
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 20 }] },
          { id: "e", op: "extrude", sketch: "s", distance: 4 },
          { id: "h", op: "hole", on: { plane: "XY", offset: 4 }, at: [[-12, 0], [12, 0]], standard: { size: "M3", fit: "clearance" } },
        ],
      }
      await mem.files.write("/work/parts/base.turnery.json", JSON.stringify(basePart))
      await mem.files.write("/work/parts/lid.turnery.json", JSON.stringify(lidPart))
      await run("open_part", { path: "box.turnery-asm.json", create: true })
      await run("component", { id: "c_base", name: "底座", file: "parts/base.turnery.json" })
      await run("component", { id: "c_lid", name: "盖板", file: "parts/lid.turnery.json", at: [0, 0, 10] })
      await run("component", {
        id: "c_screw",
        name: "M3 螺钉",
        standard: { type: "screw", size: "M3", head: "socket", length: 10 },
        mates: [
          { type: "coaxial", face: { kind: "cylinder" }, to: { part: "盖板", face: { kind: "cylinder" } } },
          { type: "contact", face: { normal: "-Z", extreme: "+Z" }, to: { part: "盖板", face: { normal: "+Z", extreme: "+Z" } } },
        ],
      })

      const ins = await run("inspect", { what: "seams" })
      expect(ins.ok, ins.text).toBe(true)
      // Structural seam is flagged as plain butt bridged by the two M3 screws.
      expect(ins.text).toMatch(/✓ 底座 ↔ 盖板：平口对接/)
      expect(ins.text).toMatch(/跨接件：M3 螺钉#1、M3 螺钉#2/)
      // Standard screws are marked [hardware] and do NOT produce false warnings/errors.
      expect(ins.text).toMatch(/✓ 底座 ↔ M3 螺钉#1［标准件］/)
      expect(ins.text).toMatch(/✓ 盖板 ↔ M3 螺钉#1［标准件］/)

      // In-context editing: open lid inside the assembly and run inspect seams against its neighbors.
      const ctxOpen = await run("open_part", { path: "parts/lid.turnery.json", context: "box.turnery-asm.json" })
      expect(ctxOpen.ok, ctxOpen.text).toBe(true)
      const ctxIns = await run("inspect", { what: "seams" })
      expect(ctxIns.ok, ctxIns.text).toBe(true)
      expect(ctxIns.text).toMatch(/✓ 盖板 ↔ 底座：平口对接/)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)

  it("keeps screws standard hardware inside a sub-assembly, built or compiled by a worker", async () => {
    const plate = (h: number, fit: "tap" | "clearance"): Tree => ({
      params: {},
      features: [
        { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 20 }] },
        { id: "e", op: "extrude", sketch: "s", distance: h },
        { id: "h", op: "hole", on: { plane: "XY", offset: h }, at: [[-12, 0], [12, 0]], standard: { size: "M3", fit }, ...(fit === "tap" ? { depth: 8 } : {}) },
      ],
    })
    const box: Tree = {
      params: {},
      features: [
        { id: "c_base", op: "component", name: "底座", file: "base.turnery.json" },
        { id: "c_lid", op: "component", name: "盖板", file: "lid.turnery.json", at: [0, 0, 10] },
        {
          id: "c_screw",
          op: "component",
          name: "螺钉",
          standard: { type: "screw", size: "M3", head: "socket", length: 10 },
          mates: [
            { type: "coaxial", face: { kind: "cylinder" }, to: { part: "盖板", face: { kind: "cylinder" } } },
            { type: "contact", face: { normal: "-Z", extreme: "+Z" }, to: { part: "盖板", face: { normal: "+Z", extreme: "+Z" } } },
          ],
        },
      ],
    }
    const sub = { file: "box.turnery-asm.json", tree: box, components: [{ file: "base.turnery.json", tree: plate(10, "tap") }, { file: "lid.turnery.json", tree: plate(4, "clearance") }] }
    const top: Tree = { params: {}, features: [{ id: "c_box", op: "component", name: "盒子", file: "box.turnery-asm.json" }] }
    // The desktop app's part workers hand sub-assemblies over compiled: the flags must survive that too.
    const compiled = compileComponent(sub)
    expect(compiled.parts.filter((p) => p.standard && p.bites).map((p) => p.name)).toEqual(["螺钉#1", "螺钉#2"])
    for (const source of [sub, { ...sub, compiled }]) {
      const k = new Kernel()
      try {
        k.setComponents([source])
        expect(k.rebuild(top).features.every((f) => f.state === "ok")).toBe(true)
        const text = k.inspect("seams")
        expect(text).toMatch(/✓ 盒子\/底座 ↔ 盒子\/螺钉#1［标准件］/)
        expect(text).not.toMatch(/干涉相交/)
      } finally {
        k.dispose()
      }
    }
  }, 60_000)

  it("reads a taper pin seated in its taper socket as a cone fit, not a plain butt joint", () => {
    const k = new Kernel()
    try {
      // A frustum (⌀10 → ⌀8 over 10 mm) revolved into a block and cut out of it: the two cones coincide.
      const frustum = { type: "polyline" as const, points: [[0, 0], [5, 0], [4, 10], [0, 10]] as [number, number][] }
      const rep = k.rebuild({
        params: {},
        features: [
          { id: "sb", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 30, h: 30 }] },
          { id: "block", op: "extrude", sketch: "sb", distance: 10, part: "底座" },
          { id: "sc", op: "sketch", on: { plane: "XZ" }, shapes: [frustum] },
          { id: "socket", op: "revolve", sketch: "sc", axis: "Z", mode: "cut", part: "底座" },
          { id: "sp", op: "sketch", on: { plane: "XZ" }, shapes: [frustum] },
          { id: "pin", op: "revolve", sketch: "sp", axis: "Z", part: "锥销" },
        ],
      })
      expect(rep.features.every((f) => f.state === "ok")).toBe(true)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const [r] = analyzeSeams((k as any).lastBuilt(Infinity).parts)
      expect(r.kind).toBe("interlock")
      expect(r.angledCount).toBe(1)
      expect(r.issues).toEqual([])
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("leaves a part with too many faces out, names it, and doesn't guess its joint", () => {
    const k = new Kernel()
    try {
      // A perforated plate (21 × 20 holes: over 400 faces) under a plain one.
      const at: [number, number][] = []
      for (let i = 0; i < 21; i++) for (let j = 0; j < 20; j++) at.push([-50 + i * 5, -47.5 + j * 5])
      const rep = k.rebuild({
        params: {},
        features: [
          { id: "s1", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 110, h: 105 }] },
          { id: "plate", op: "extrude", sketch: "s1", distance: 3, part: "孔板" },
          { id: "h", op: "hole", on: { plane: "XY", offset: 3 }, at, d: 2, part: "孔板" },
          { id: "s2", op: "sketch", on: { plane: "XY", offset: 3 }, shapes: [{ type: "rect", w: 110, h: 105 }] },
          { id: "lid", op: "extrude", sketch: "s2", distance: 3, part: "盖板" },
        ],
        checks: [{ id: "seam", said: "接缝", kind: "seam" }],
      })
      expect(rep.features.every((f) => f.state === "ok")).toBe(true)
      const text = k.inspect("seams")
      expect(text).toMatch(/没有相距 ≤ 0\.6 mm 的相邻接缝/)
      expect(text).toMatch(/没有逐面分析的零件：孔板/)
      expect(text).not.toMatch(/平口对接/)
      expect(rep.checks?.[0]).toMatchObject({ pass: false, invalid: true, tooComplex: true })
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("in an assembly's context, checks only the seams of the part being edited", async () => {
    const mem = memFiles()
    const kernel = new DirectKernel()
    const engine = new Engine({ kernel, files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    const holes: [number, number][] = [[-20, -12], [20, -12], [20, 12], [-20, 12]]
    try {
      // A tray with four bosses, a board screwed flat onto them, and a lid with a lip (0.15 mm a side).
      const tray: Tree = {
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 60, h: 40 }] },
          { id: "e", op: "extrude", sketch: "s", distance: 20 },
          { id: "sc", op: "sketch", on: { plane: "XY", offset: 2 }, shapes: [{ type: "rect", w: 56, h: 36 }] },
          { id: "c", op: "extrude", sketch: "sc", distance: 18, mode: "cut" },
          { id: "sb", op: "sketch", on: { plane: "XY", offset: 2 }, shapes: holes.map((center) => ({ type: "circle" as const, d: 6, center })) },
          { id: "boss", op: "extrude", sketch: "sb", distance: 4 },
          { id: "h", op: "hole", on: { plane: "XY", offset: 6 }, at: holes, d: 2.5, depth: 4 },
        ],
      }
      const board: Tree = {
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 50, h: 30 }] },
          { id: "e", op: "extrude", sketch: "s", distance: 1.6 },
          { id: "h", op: "hole", on: { plane: "XY", offset: 1.6 }, at: holes, d: 3.2 },
        ],
      }
      const lid: Tree = {
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 60, h: 40 }] },
          { id: "e", op: "extrude", sketch: "s", distance: 2 },
          { id: "sl", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 55.7, h: 35.7 }, { type: "rect", w: 52, h: 32, cut: true }] },
          { id: "lip", op: "extrude", sketch: "sl", distance: 1.5, direction: "reverse" },
        ],
      }
      await mem.files.write("/work/tray.turnery.json", JSON.stringify(tray))
      await mem.files.write("/work/board.turnery.json", JSON.stringify(board))
      await mem.files.write("/work/lid.turnery.json", JSON.stringify(lid))
      await run("open_part", { path: "box.turnery-asm.json", create: true })
      await run("component", { id: "c_tray", name: "底盒", file: "tray.turnery.json" })
      await run("component", { id: "c_board", name: "电路板", file: "board.turnery.json", at: [0, 0, 6] })
      await run("component", { id: "c_lid", name: "盖子", file: "lid.turnery.json", at: [0, 0, 20] })
      // The whole assembly, every seam to be located: the board sits flat on its bosses, so it fails.
      const all = await run("check", { items: [{ id: "seam", said: "接缝", kind: "seam", min_clearance: 0.1, locate: true }] })
      expect(all.text).toMatch(/✗ seam[^\n]*底盒 ↔ 电路板/)

      const ctx = await run("open_part", { path: "lid.turnery.json", context: "box.turnery-asm.json" })
      expect(ctx.ok, ctx.text).toBe(true)
      const ins = await run("inspect", { what: "seams" })
      expect(ins.text).toMatch(/✓ 盖子 ↔ 底盒：止口\/阶梯定位/)
      expect(ins.text).not.toMatch(/电路板/)
      const chk = await run("check", { items: [{ id: "seam", said: "盖子的止口", kind: "seam", min_clearance: 0.1, locate: true }] })
      expect(chk.text).toMatch(/✓ seam/)
      // Naming two neighbours still checks exactly that pair.
      const named = await run("check", { items: [{ id: "seam", said: "板子", kind: "seam", parts: ["底盒", "电路板"], locate: true }] })
      expect(named.text).toMatch(/✗ seam[^\n]*平口对接/)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)

  it("speaks clean English with zero Chinese characters when agent language is en", async () => {
    setAgentLang("en")
    const { engine, kernel, run } = await partSession()
    try {
      await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 30 }] })
      await run("extrude", { id: "b", sketch: "s", distance: 16 })
      await run("split", { id: "sp", by: { plane: "XY", offset: 8 }, parts: ["Base", "Lid"] })

      const ins = await run("inspect", { what: "seams" })
      expect(ins.ok, ins.text).toBe(true)
      expect(ins.text).not.toMatch(CJK)
      expect(ins.text).toMatch(/✓ Base ↔ Lid: Flat joint/)

      const chk = await run("check", { items: [{ id: "seam", said: "structured seam", kind: "seam", locate: true }] })
      expect(chk.text).not.toMatch(CJK)
      expect(chk.text).toMatch(/✗ seam/)

      // Also verify a passing stepped joint in English has zero CJK characters.
      const tree = lipEnclosureTree({ sideClear: 0.15, topRelief: 0.2, shadow: 0.4 })
      // Rename parts to English for strict zero-CJK assertion.
      const enTree = JSON.parse(JSON.stringify(tree).replace(/底壳/g, "Base").replace(/上盖/g, "Lid")) as Tree
      await run("set_tree", { tree: enTree })
      const ins2 = await run("inspect", { what: "seams" })
      expect(ins2.text).not.toMatch(CJK)
      expect(ins2.text).toMatch(/✓ Base ↔ Lid: Stepped \/ lip-and-groove/)
      const chk2 = await run("check", { items: [{ id: "seam", said: "lip clearance 0.15", kind: "seam", min_clearance: 0.15 }] })
      expect(chk2.text).not.toMatch(CJK)
      expect(chk2.text).toMatch(/✓ seam/)
    } finally {
      setAgentLang("zh")
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)

  it("reports single-part message cleanly and detects overlapping parts as interference", async () => {
    const { engine, kernel, run } = await partSession()
    try {
      await run("sketch", { id: "s", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 20 }] })
      await run("extrude", { id: "b", sketch: "s", distance: 10, part: "A" })
      const single = await run("inspect", { what: "seams" })
      expect(single.text).toMatch(/只有 1 个零件/)

      // Add an overlapping second part B.
      await run("sketch", { id: "s2", on: { plane: "XY", offset: 5 }, shapes: [{ type: "rect", w: 20, h: 20 }] })
      await run("extrude", { id: "b2", sketch: "s2", distance: 10, part: "B" })
      const ins = await run("inspect", { what: "seams" })
      expect(ins.text).toMatch(/✗ A ↔ B：干涉相交/)
      const chk = await run("check", { items: [{ id: "seam", said: "无干涉", kind: "seam" }] })
      expect(chk.text).toMatch(/✗ seam[^\n]*相交/)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)

  it("exposes structured analysis via analyzeSeams for direct geometric assertions", () => {
    const k = new Kernel()
    try {
      const tree = lipEnclosureTree({ sideClear: 0.15, topRelief: 0.2, shadow: 0.4 })
      k.rebuild(tree)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const parts = (k as any).lastBuilt(Infinity).parts
      const [rep] = analyzeSeams(parts)
      expect(rep.kind).toBe("stepped")
      expect(rep.lateralConstraint).toBe("full")
      expect(rep.rotationLocked).toBe(true)
      expect(rep.lateralClearance).toBeCloseTo(0.15, 2)
      expect(rep.axialRelief).toBeCloseTo(0.2, 2)
      expect(rep.doubleSeated).toBe(false)
      expect(rep.edgeTreatment).toBe("shadow_chamfer")
      expect(rep.issues).toEqual([])
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("detects cylindrical spigot collar, partial 1D rabbet, designed step reveal, and angled dovetail interlock", () => {
    const k = new Kernel()
    try {
      // 1. Cylindrical spigot collar (barrel + cap with 0.15 mm radial clearance & 0.2 mm axial relief).
      const spigotTree: Tree = {
        params: {},
        features: [
          { id: "s1", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 14 }] },
          { id: "barrel", op: "extrude", sketch: "s1", distance: 20, part: "笔杆" },
          { id: "s2", op: "sketch", on: { plane: "XY", offset: 20 }, shapes: [{ type: "circle", d: 10 }] },
          { id: "spigot", op: "extrude", sketch: "s2", distance: 6, part: "笔杆" },
          {
            id: "s3",
            op: "sketch",
            on: { plane: "XY", offset: 20 },
            shapes: [
              { type: "circle", d: 14 },
              { type: "circle", d: 10.3, cut: true },
            ],
          },
          { id: "cap_wall", op: "extrude", sketch: "s3", distance: 6.2, part: "笔帽" },
          { id: "s4", op: "sketch", on: { plane: "XY", offset: 26.2 }, shapes: [{ type: "circle", d: 14 }] },
          { id: "cap_top", op: "extrude", sketch: "s4", distance: 4, part: "笔帽" },
        ],
      }
      const rSpigot = k.rebuild({ ...spigotTree, checks: [{ id: "sp", said: "止口套接间隙 0.15", kind: "seam", min_clearance: 0.15 }] })
      expect(rSpigot.features.every((f) => f.state === "ok")).toBe(true)
      expect(rSpigot.checks?.[0].pass).toBe(true)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const [spRep] = analyzeSeams((k as any).lastBuilt(Infinity).parts)
      expect(spRep.kind).toBe("coaxial")
      expect(spRep.cylinders).toBe(1)
      expect(spRep.radialClearance).toBeCloseTo(0.15, 2)
      expect(spRep.engageDepth).toBeCloseTo(6, 1)
      expect(spRep.axialRelief).toBeCloseTo(0.2, 2)
      expect(spRep.doubleSeated).toBe(false)

      // 2. One-sided rabbet (single straight step) + designed exterior step reveal (top 0.3 mm inset per side).
      const rabbetTree: Tree = {
        params: {},
        features: [
          // Base: 30×20×8 with a 2 mm tall back ledge along y ∈ [6, 10].
          { id: "sb", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 30, h: 20 }] },
          { id: "base", op: "extrude", sketch: "sb", distance: 8, part: "下件" },
          { id: "sl", op: "sketch", on: { plane: "XY", offset: 8 }, shapes: [{ type: "rect", w: 30, h: 4, center: [0, 8] }] },
          { id: "ledge", op: "extrude", sketch: "sl", distance: 2, part: "下件" },
          // Top: sits on z=8 for y ∈ [-9.7, 5.8] (0.2 mm clearance from ledge at y=6), overhangs ledge at z=10.2 (0.2 mm relief).
          { id: "st", op: "sketch", on: { plane: "XY", offset: 8 }, shapes: [{ type: "rect", w: 29.4, h: 15.5, center: [0, -1.95] }] },
          { id: "top1", op: "extrude", sketch: "st", distance: 6, part: "上件" },
          { id: "st2", op: "sketch", on: { plane: "XY", offset: 10.2 }, shapes: [{ type: "rect", w: 29.4, h: 4.5, center: [0, 7.45] }] },
          { id: "top2", op: "extrude", sketch: "st2", distance: 3.8, part: "上件" },
        ],
      }
      const rRabbet = k.rebuild(rabbetTree)
      expect(rRabbet.features.every((f) => f.state === "ok")).toBe(true)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const [rabRep] = analyzeSeams((k as any).lastBuilt(Infinity).parts)
      expect(rabRep.kind).toBe("stepped")
      expect(rabRep.lateralConstraint).toBe("side")
      expect(rabRep.lateralClearance).toBeCloseTo(0.2, 2)
      expect(rabRep.axialRelief).toBeCloseTo(0.2, 2)
      expect(rabRep.edgeTreatment).toBe("stepped_reveal")
      expect(rabRep.issues.some((i) => i.kind === "partial_constraint")).toBe(true)

      // 3. Angled dovetail interlock (60° flanks with 0.2 mm clearance).
      // Male dovetail tongue along Y on part A (XZ profile), matching groove on part B.
      const dovetailTree: Tree = {
        params: {},
        features: [
          {
            id: "sa",
            op: "sketch",
            on: { plane: "XZ" },
            shapes: [
              {
                type: "polyline",
                points: [
                  [-15, 0],
                  [15, 0],
                  [15, 8],
                  [4, 8],
                  [6, 12],
                  [-6, 12],
                  [-4, 8],
                  [-15, 8],
                ],
              },
            ],
          },
          { id: "a", op: "extrude", sketch: "sa", distance: 20, part: "燕尾公" },
          {
            id: "sb",
            op: "sketch",
            on: { plane: "XZ" },
            shapes: [
              {
                type: "polyline",
                points: [
                  [-15, 8],
                  [-4.25, 8],
                  [-6.35, 12.2],
                  [6.35, 12.2],
                  [4.25, 8],
                  [15, 8],
                  [15, 18],
                  [-15, 18],
                ],
              },
            ],
          },
          { id: "b", op: "extrude", sketch: "sb", distance: 20, part: "燕尾母" },
        ],
      }
      const rDove = k.rebuild({ ...dovetailTree, checks: [{ id: "dt", said: "燕尾互锁", kind: "seam" }] })
      expect(rDove.features.every((f) => f.state === "ok")).toBe(true)
      expect(rDove.checks?.[0].pass).toBe(true)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const [dtRep] = analyzeSeams((k as any).lastBuilt(Infinity).parts)
      expect(dtRep.kind).toBe("interlock")
      expect(dtRep.angledCount).toBeGreaterThanOrEqual(2)
      expect(dtRep.axialRelief).toBeCloseTo(0.2, 2)
    } finally {
      k.dispose()
    }
  }, 60_000)
})

describe("turnery: seam review measures what it claims", () => {
  const parts = (k: Kernel) => (k as unknown as { lastBuilt(i: number): { parts: { name: string; body: never }[] } }).lastBuilt(Infinity).parts
  /** A square block; `part` names it (leave it out for a single-part file). */
  const plate = (id: string, z: number, h: number, part?: string, size = 40): Tree["features"] => [
    { id: `s_${id}`, op: "sketch", on: { plane: "XY", offset: z }, shapes: [{ type: "rect", w: size, h: size }] },
    { id, op: "extrude", sketch: `s_${id}`, distance: h, ...(part ? { part } : {}) },
  ]

  it("passes a screw only into a hole on its axis, not driven through solid", async () => {
    const mem = memFiles()
    const kernel = new DirectKernel()
    const engine = new Engine({ kernel, files: mem.files })
    const run = (name: string, input: unknown) => engine.run(name, input, AGENT)
    try {
      await mem.files.write("/work/block.turnery.json", JSON.stringify({ params: {}, features: plate("b", 0, 10, undefined, 20) }))
      await run("open_part", { path: "a.turnery-asm.json", create: true })
      await run("component", { id: "c_block", name: "方块", file: "block.turnery.json" })
      await run("component", { id: "c_screw", name: "螺钉", standard: { type: "screw", size: "M3", head: "socket", length: 10 }, at: [0, 0, 10] })
      const ins = await run("inspect", { what: "seams" })
      expect(ins.text).toMatch(/✗ 方块 ↔ 螺钉［标准件］：干涉相交/)
      const chk = await run("check", { items: [{ id: "seam", said: "接缝", kind: "seam" }] })
      expect(chk.text).toMatch(/✗ seam[^\n]*相交/)
    } finally {
      engine.dispose()
      kernel.dispose()
    }
  }, 60_000)

  it("holds dovetail flanks and taper seats to the clearance asked for", () => {
    const k = new Kernel()
    try {
      const dovetail: Tree = {
        params: {},
        features: [
          { id: "sa", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "polyline", points: [[-15, 0], [15, 0], [15, 8], [4, 8], [6, 12], [-6, 12], [-4, 8], [-15, 8]] }] },
          { id: "a", op: "extrude", sketch: "sa", distance: 20, part: "燕尾公" },
          { id: "sb", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "polyline", points: [[-15, 8], [-4.25, 8], [-6.35, 12.2], [6.35, 12.2], [4.25, 8], [15, 8], [15, 18], [-15, 18]] }] },
          { id: "b", op: "extrude", sketch: "sb", distance: 20, part: "燕尾母" },
        ],
      }
      const r = k.rebuild({ ...dovetail, checks: [{ id: "dt", said: "燕尾留 0.4", kind: "seam", min_clearance: 0.4 }] })
      expect(r.checks?.[0].pass).toBe(false)
      expect(r.checks?.[0].actual).toMatch(/斜面间隙 0\.\d+ mm < 0\.4 mm/)
      // A taper seat touches: fine by default, short of an explicit clearance.
      const frustum = { type: "polyline" as const, points: [[0, 0], [5, 0], [4, 10], [0, 10]] as [number, number][] }
      const taper: Tree = {
        params: {},
        features: [
          ...plate("block", 0, 10, "底座", 30),
          { id: "sc", op: "sketch", on: { plane: "XZ" }, shapes: [frustum] },
          { id: "socket", op: "revolve", sketch: "sc", axis: "Z", mode: "cut", part: "底座" },
          { id: "sp", op: "sketch", on: { plane: "XZ" }, shapes: [frustum] },
          { id: "pin", op: "revolve", sketch: "sp", axis: "Z", part: "锥销" },
        ],
      }
      const plain = k.rebuild({ ...taper, checks: [{ id: "t", said: "锥销", kind: "seam" }] })
      expect(plain.checks?.[0].pass).toBe(true)
      const strict = k.rebuild({ ...taper, checks: [{ id: "t", said: "锥销留 0.15", kind: "seam", min_clearance: 0.15 }] })
      expect(strict.checks?.[0].actual).toMatch(/锥面间隙 0 mm < 0\.15 mm/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("takes a pin's offset from its bore's axis off the radial clearance", () => {
    const k = new Kernel()
    try {
      // ⌀10 pin 0.18 off the axis of a ⌀10.4 bore: 0.2 on one side, 0.02 on the other.
      const r = k.rebuild({
        params: {},
        features: [
          ...plate("base", 0, 5, "底板"),
          { id: "sp", op: "sketch", on: { plane: "XY", offset: 5 }, shapes: [{ type: "circle", d: 10, center: [0.18, 0] }] },
          { id: "pin", op: "extrude", sketch: "sp", distance: 5, part: "底板" },
          ...plate("top", 5, 8, "顶板"),
          { id: "h", op: "hole", on: { plane: "XY", offset: 5 }, at: [[0, 0]], d: 10.4, depth: 5.3, reverse: true, part: "顶板" },
        ],
        checks: [{ id: "pin", said: "销孔留 0.15", kind: "seam", min_clearance: 0.15 }],
      })
      expect(r.features.every((f) => f.state === "ok")).toBe(true)
      expect(r.checks?.[0].pass).toBe(false)
      expect(analyzeSeams(parts(k))[0].radialClearance).toBeCloseTo(0.02, 2)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("measures a small pin off its bore's axis as closely as a big one", () => {
    const k = new Kernel()
    try {
      // ⌀0.8 pin 0.03 off the axis of a ⌀1 bore: 0.13 on one side, 0.07 on the other.
      const r = k.rebuild({
        params: {},
        features: [
          ...plate("base", 0, 5, "底板"),
          { id: "sp", op: "sketch", on: { plane: "XY", offset: 5 }, shapes: [{ type: "circle", d: 0.8, center: [0.03, 0] }] },
          { id: "pin", op: "extrude", sketch: "sp", distance: 5, part: "底板" },
          ...plate("top", 5, 8, "顶板"),
          { id: "h", op: "hole", on: { plane: "XY", offset: 5 }, at: [[0, 0]], d: 1, depth: 5.3, reverse: true, part: "顶板" },
        ],
      })
      expect(r.features.every((f) => f.state === "ok")).toBe(true)
      expect(analyzeSeams(parts(k))[0].radialClearance).toBeCloseTo(0.07, 2)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("doesn't count a tilted pin that stops short of its collar as engaged", () => {
    const k = new Kernel()
    try {
      const pin: Tree = { params: {}, features: [{ id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "circle", d: 10 }] }, { id: "e", op: "extrude", sketch: "s", distance: 10 }] }
      const collar: Tree = {
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY", offset: 10.3 }, shapes: [{ type: "circle", d: 20 }, { type: "circle", d: 10.4, cut: true }] },
          { id: "e", op: "extrude", sketch: "s", distance: 10 },
        ],
      }
      k.setComponents([
        { file: "pin.turnery.json", tree: pin },
        { file: "collar.turnery.json", tree: collar },
      ])
      const tilt = [{ axis: "X" as const, angle: 45 }]
      k.rebuild({
        params: {},
        features: [
          { id: "p", op: "component", name: "销", file: "pin.turnery.json", rotate: tilt },
          { id: "c", op: "component", name: "套", file: "collar.turnery.json", rotate: tilt },
        ],
      })
      expect(analyzeSeams(parts(k)).filter((r) => r.cylinders > 0)).toEqual([])
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("names a seam on a part's underside by where it is, and says which parts it couldn't read", () => {
    const k = new Kernel()
    try {
      // The upper block comes first: its seating face looks down (-Z) at z = 10.
      k.rebuild({ params: {}, features: [...plate("up", 10, 10, "上块"), ...plate("down", 0, 10, "下块")] })
      expect(k.inspect("seams")).toMatch(/贴合面 Z=10[，)）]/)
      // A plate with over 400 faces next to a pair that passes: the check passes and names what it left out.
      const at: [number, number][] = []
      for (let i = 0; i < 21; i++) for (let j = 0; j < 20; j++) at.push([-50 + i * 5, -47.5 + j * 5])
      const r = k.rebuild({
        params: {},
        features: [
          { id: "s1", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 110, h: 105 }] },
          { id: "plate", op: "extrude", sketch: "s1", distance: 3, part: "孔板" },
          { id: "h", op: "hole", on: { plane: "XY", offset: 3 }, at, d: 2, part: "孔板" },
          ...plate("lid", 3, 3, "盖板", 110),
          ...plate("cube", 6, 5, "方块", 10),
        ],
        checks: [{ id: "seam", said: "接缝", kind: "seam" }],
      })
      expect(r.checks?.[0].pass).toBe(true)
      expect(r.checks?.[0].actual).toMatch(/没有逐面分析：孔板/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("lets a screw bite into a heat-set insert or a tap hole whichever comes first, however shallow", () => {
    const k = new Kernel()
    try {
      const plate = (std: { size: "M3"; fit: "insert" | "tap" }): Tree => ({
        params: {},
        features: [
          { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 20 }] },
          { id: "e", op: "extrude", sketch: "s", distance: 10 },
          { id: "h", op: "hole", on: { plane: "XY", offset: 10 }, at: [[0, 0]], standard: std, depth: 8 },
        ],
      })
      k.setComponents([
        { file: "insert-plate.turnery.json", tree: plate({ size: "M3", fit: "insert" }) },
        { file: "tap-plate.turnery.json", tree: plate({ size: "M3", fit: "tap" }) },
      ])
      // The insert placed before the screw that goes into it.
      k.rebuild({
        params: {},
        features: [
          { id: "p", op: "component", name: "板", file: "insert-plate.turnery.json" },
          { id: "i", op: "component", name: "热熔螺母", standard: { type: "insert", size: "M3" }, at: [0, 0, 10] },
          { id: "sc", op: "component", name: "螺钉", standard: { type: "screw", size: "M3", head: "socket", length: 6 }, at: [0, 0, 10] },
        ],
      })
      expect(k.inspect("seams")).not.toMatch(/干涉相交/)
      // A screw just started, 0.2 mm into its tap hole.
      k.rebuild({
        params: {},
        features: [
          { id: "p", op: "component", name: "板", file: "tap-plate.turnery.json" },
          { id: "sc", op: "component", name: "螺钉", standard: { type: "screw", size: "M3", head: "socket", length: 10 }, at: [0, 0, 19.8] },
        ],
      })
      expect(k.inspect("seams")).not.toMatch(/干涉相交/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("takes a taper's tightest place, not its middle", () => {
    const k = new Kernel()
    try {
      // Pin ⌀10 → ⌀8 in a seat ⌀10.08 → ⌀8.88: 0.04 at the wide end, 0.44 at the narrow one.
      const r = k.rebuild({
        params: {},
        features: [
          ...plate("block", 0, 10, "底座", 30),
          { id: "sc", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "polyline", points: [[0, 0], [5.04, 0], [4.44, 10], [0, 10]] }] },
          { id: "socket", op: "revolve", sketch: "sc", axis: "Z", mode: "cut", part: "底座" },
          { id: "sp", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "polyline", points: [[0, 0], [5, 0], [4, 10], [0, 10]] }] },
          { id: "pin", op: "revolve", sketch: "sp", axis: "Z", part: "锥销" },
        ],
        checks: [{ id: "t", said: "锥销留 0.15", kind: "seam", min_clearance: 0.15 }],
      })
      expect(r.checks?.[0].pass).toBe(false)
      expect(r.checks?.[0].actual).toMatch(/锥面间隙 0\.04 mm/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("measures a slightly tilted pin the same wherever the assembly sits", () => {
    const k = new Kernel()
    try {
      k.setComponents([
        {
          file: "seat.turnery.json",
          tree: { params: {}, features: [...plate("b", 0, 10, undefined), { id: "h", op: "hole", on: { plane: "XY", offset: 10 }, at: [[0, 0]], d: 10.4, depth: 10 }] } as Tree,
        },
        { file: "pin.turnery.json", tree: { params: {}, features: [{ id: "s", op: "sketch", on: { plane: "XY", offset: 2 }, shapes: [{ type: "circle", d: 10 }] }, { id: "e", op: "extrude", sketch: "s", distance: 10 }] } },
      ])
      const clearance = (at: [number, number, number]) => {
        k.rebuild({
          params: {},
          features: [
            { id: "s", op: "component", name: "座", file: "seat.turnery.json", at },
            { id: "p", op: "component", name: "销", file: "pin.turnery.json", rotate: [{ axis: "X", angle: 1 }], at },
          ],
        })
        return analyzeSeams(parts(k))[0]?.radialClearance
      }
      const here = clearance([0, 0, 0])
      expect(here).toBeLessThan(0.1)
      expect(clearance([0, 260, 0])).toBeCloseTo(here!, 2)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("measures a shaft off-centre in an open cradle by the faces, not the full axis offset", () => {
    const k = new Kernel()
    try {
      // A ⌀10 shaft 0.19 above the axis of a ⌀10.4 half-round cradle: at least 0.2 from its wall everywhere.
      const r = k.rebuild({
        params: {},
        features: [
          ...plate("block", 0, 10, "托", 20),
          { id: "sc", op: "sketch", on: { plane: "YZ" }, shapes: [{ type: "circle", d: 10.4, center: [0, 10] }] },
          { id: "cradle", op: "extrude", sketch: "sc", distance: 15, direction: "both", mode: "cut", part: "托" },
          { id: "ss", op: "sketch", on: { plane: "YZ" }, shapes: [{ type: "circle", d: 10, center: [0, 10.19] }] },
          { id: "shaft", op: "extrude", sketch: "ss", distance: 12, direction: "both", part: "轴" },
        ],
        checks: [{ id: "c", said: "轴在托里留 0.15", kind: "seam", parts: ["托", "轴"], min_clearance: 0.15 }],
      })
      expect(r.features.every((f) => f.state === "ok")).toBe(true)
      expect(analyzeSeams(parts(k))[0].radialClearance).toBeCloseTo(0.2, 1)
      expect(r.checks?.[0].pass).toBe(true)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("names a tilted seating plane by its normal, not as an axis coordinate", () => {
    const k = new Kernel()
    try {
      const block = (z: number): Tree => ({ params: {}, features: [{ id: "s", op: "sketch", on: { plane: "XY", offset: z }, shapes: [{ type: "rect", w: 20, h: 20 }] }, { id: "e", op: "extrude", sketch: "s", distance: 10 }] })
      k.setComponents([
        { file: "up.turnery.json", tree: block(10) },
        { file: "down.turnery.json", tree: block(0) },
      ])
      const tilt = [{ axis: "X" as const, angle: 5 }]
      k.rebuild({
        params: {},
        features: [
          { id: "u", op: "component", name: "上块", file: "up.turnery.json", rotate: tilt },
          { id: "d", op: "component", name: "下块", file: "down.turnery.json", rotate: tilt },
        ],
      })
      const text = k.inspect("seams")
      expect(text).toMatch(/贴合面 \(/)
      expect(text).not.toMatch(/贴合面 Z=/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("doesn't excuse a screw's head pressed into a plate over its tap hole", () => {
    const k = new Kernel()
    try {
      k.setComponents([
        {
          file: "tap-plate.turnery.json",
          tree: {
            params: {},
            features: [
              { id: "s", op: "sketch", on: { plane: "XY" }, shapes: [{ type: "rect", w: 20, h: 20 }] },
              { id: "e", op: "extrude", sketch: "s", distance: 10 },
              { id: "h", op: "hole", on: { plane: "XY", offset: 10 }, at: [[0, 0]], standard: { size: "M3", fit: "tap" }, depth: 8 },
            ],
          },
        },
      ])
      // Upside down: the head (3 tall) hangs below z = 12.8, 0.2 into the plate; the shank points up, away from the hole.
      k.rebuild({
        params: {},
        features: [
          { id: "p", op: "component", name: "板", file: "tap-plate.turnery.json" },
          { id: "sc", op: "component", name: "螺钉", standard: { type: "screw", size: "M3", head: "socket", length: 10 }, rotate: [{ axis: "X", angle: 180 }], at: [0, 0, 12.8] },
        ],
      })
      expect(k.inspect("seams")).toMatch(/✗ 板 ↔ 螺钉［标准件］：干涉相交/)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("keeps a slightly tilted taper's fit, measuring the offset at each end", () => {
    const k = new Kernel()
    try {
      // Pin ⌀10 → ⌀8 in a seat ⌀10.12 → ⌀9.12, tilted 2.5° about its wide end: about 0.06 at both ends.
      const revolve = (pts: number[][], cut: boolean): Tree["features"] => [
        { id: "s", op: "sketch", on: { plane: "XZ" }, shapes: [{ type: "polyline", points: pts as [number, number][] }] },
        { id: "r", op: "revolve", sketch: "s", axis: "Z", ...(cut ? { mode: "cut" as const } : {}) },
      ]
      k.setComponents([
        { file: "seat.turnery.json", tree: { params: {}, features: [...plate("b", 0, 10, undefined, 30), ...revolve([[0, 0], [5.06, 0], [4.56, 10], [0, 10]], true)] } as Tree },
        { file: "pin.turnery.json", tree: { params: {}, features: revolve([[0, 0], [5, 0], [4, 10], [0, 10]], false) } },
      ])
      const r = k.rebuild({
        params: {},
        features: [
          { id: "s", op: "component", name: "座", file: "seat.turnery.json" },
          { id: "p", op: "component", name: "锥销", file: "pin.turnery.json", rotate: [{ axis: "X", angle: 2.5 }] },
        ],
        checks: [{ id: "t", said: "锥销留 0.04", kind: "seam", parts: ["座", "锥销"], min_clearance: 0.04 }],
      })
      expect(r.checks?.[0].pass).toBe(true)
      expect(analyzeSeams(parts(k))[0].coneClearance).toBeCloseTo(0.06, 1)
    } finally {
      k.dispose()
    }
  }, 60_000)

  it("renames the parts a seam check names along with their component", () => {
    const tree: Tree = {
      params: {},
      features: [{ id: "c", op: "component", name: "盒子", file: "box.turnery.json" }],
      checks: [{ id: "seam", said: "接缝", kind: "seam", parts: ["盒子/底壳", "盒子/上盖"] }],
    }
    const out = renameInAssembly(tree, "盒子", "外壳", (f) => ({ ...f, name: "外壳" }))
    expect(out.checks?.[0]).toMatchObject({ parts: ["外壳/底壳", "外壳/上盖"] })
  })
})
