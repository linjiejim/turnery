import { ta } from "../../lib/agent-lang"
import type { Check, Feature, Tree } from "../../studio/dsl"
import { num, resolveParams } from "../../studio/expr"
import { treeFileText } from "../../studio/format"
import { InputError } from "../../studio/kernel/errors"
import type { Files } from "./engine"
import { memFiles } from "./mem-files"
import { buildPackage } from "./package"
import { besides, gather } from "./sources"

const unsupported = () => new InputError(ta(
  "需要 TF-18 装配的原生前轴颈、轮毂和贯通轴承孔，且共用 fit 和 journalR。接口已改动或超出试片范围。",
  "Requires the TF-18 assembly with its native front journal, hub and through bore sharing fit and journalR. Interface modified or outside coupon range.",
))

/** Freeze the actual mating features in a self-contained project. Only the bore
 * gets a different fit. In particular the keyway of the one journal stays fixed. */
export async function testCoupon(files: Files, path: string, assembly: Tree) {
  const uses = assembly.uses
  const pair = assembly.features.filter((f) => f.id === "fan_case" || f.id === "front_journal")
  if (!uses || pair.length !== 2 || pair.some((f) => f.op !== "component" || f.suppressed || !f.file)) throw unsupported()
  const { components } = await gather(files, path, { ...assembly, features: pair })
  const source = (id: string) => {
    const f = pair.find((item) => item.id === id)
    if (f?.op !== "component" || !f.file) throw unsupported()
    const tree = components.find((c) => c.file === f.file)?.tree
    if (!tree?.uses || besides(besides(path, f.file), tree.uses) !== besides(path, uses)) throw unsupported()
    return tree
  }
  const frame = source("fan_case")
  const shaft = source("front_journal")
  const [profile, hub] = frame.features
  const [sketch, cut] = frame.features.slice(-2)
  const [land, turn, key, slot] = shaft.features
  if (
    profile?.op !== "sketch" || profile.id !== "hub_sk" || profile.on.plane !== "XZ" ||
    hub?.op !== "revolve" || hub.sketch !== profile.id || hub.axis !== "Z" ||
    sketch?.op !== "sketch" || sketch.id !== "bearing_sk" || sketch.shapes.length !== 1 ||
    sketch.on.plane !== "XY" || sketch.on.face || sketch.on.tilt ||
    cut?.op !== "extrude" || cut.sketch !== sketch.id || cut.mode !== "cut" ||
    cut.direction || cut.onto || cut.draft || cut.thin || cut.until || cut.distance === undefined ||
    shaft.features.length !== 4 || land?.op !== "sketch" || land.id !== "land_sk" ||
    turn?.op !== "revolve" || turn.axis !== "Z" || turn.sketch !== land.id ||
    key?.op !== "sketch" || slot?.op !== "extrude" || slot.mode !== "cut" || slot.sketch !== key.id ||
    [profile, hub, sketch, cut, ...shaft.features].some((f) => f.suppressed)
  ) throw unsupported()

  const bore = sketch.shapes[0]
  const p = resolveParams(frame.params)
  const q = resolveParams(shaft.params)
  const { journalR, fit } = p
  const start = num(sketch.on.offset ?? 0, p)
  // The keyed journal needs material outside its four corners. Keep the
  // largest trial clear of the marks and cut through the 10 mm hub.
  const socket = key.shapes[0]
  if (
    bore.type !== "circle" || typeof bore.d !== "string" || bore.center?.some((v) => num(v, p) !== 0) ||
    start > 0 || start + num(cut.distance, p) < 10 ||
    socket?.type !== "rect" || Math.hypot(num(socket.w, q), num(socket.h, q)) / 2 + 0.8 > journalR ||
    !(fit >= 0.05 && Math.abs(fit - Number(fit.toFixed(6))) <= 1e-12 && journalR + fit + 0.05 <= 12 - 1.2 - 0.8) ||
    fit !== q.fit || journalR !== q.journalR
  ) throw unsupported()

  const disk = memFiles().files
  const features: Feature[] = []
  const checks: Check[] = []
  const write = async (id: string, name: string, x: number, tree: Tree) => {
    const file = `parts/${id}.turnery.json`
    await disk.write(`/trial/${file}`, treeFileText(tree))
    features.push({ op: "component", id, name, file, at: [x, 0, 0] })
  }
  const values = [-0.05, 0, 0.05].map((delta) => Number((fit + delta).toFixed(6)))
  for (const [i, value] of values.entries()) {
    const n = i + 1
    const id = `hub${n}`
    const x = (i - 1) * 40
    const d = num(bore.d, { ...p, fit: value })
    if (Math.abs(d - 2 * (journalR + value)) > 1e-8) throw unsupported()
    // Through dots survive slicing and remain countable from either side.
    const dots: Feature = {
      id: "dots", name: ta(`${n} 点标记`, `${n} dots`), op: "sketch", on: { plane: "XY", offset: -1 },
      shapes: Array.from({ length: n }, (_, j) => ({ type: "circle", center: [4 * (j - i / 2), 12], d: 2.4 })),
    }
    // Keep the source fit in every other expression, including the hub profile.
    const trialSketch: Feature = { ...sketch, shapes: [{ ...bore, d: bore.d.replace(/\bfit\b/g, "trialFit") }] }
    await write(id, `${n} · fit ${value} mm`, x, {
      params: { ...p, trialFit: value }, appearance: frame.appearance,
      features: [profile, hub, trialSketch, cut, dots, { id: "mark", op: "extrude", sketch: "dots", mode: "cut", through: true }],
    })
    checks.push(
      { id, kind: "holes", said: ta(`${n} 点轴承孔径`, `Bore at mark ${n}`), faces: { kind: "cylinder", at: { axis: "X", value: x }, radius: d / 2 }, count: 1, d, tol: 0.0001 },
      { id: `mark${n}`, kind: "holes", said: ta(`${n} 点标记`, `Mark ${n}`), faces: { kind: "cylinder", of: id, radius: 1.2 }, count: n, d: 2.4 },
    )
  }
  await write("journal", ta("前轴颈", "Front journal"), 72, { params: q, features: shaft.features, appearance: shaft.appearance, checks: shaft.checks })
  checks.push(
    { id: "size", kind: "size", said: ta("整版外形", "Plate envelope"), expect: [129 + journalR, 34, 10.7] },
    { id: "bed", kind: "bed", said: ta("贴床总面积", "Total bed contact"), up: "+Z", min: 3 },
    { id: "wall", kind: "min_wall", said: ta("最小壁厚", "Minimum wall"), min: 0.8 },
    { id: "over", kind: "overhang", said: ta("向下悬垂面", "Overhangs"), up: "+Z" },
  )
  const entry = "/trial/coupon.turnery-asm.json"
  await disk.write(entry, treeFileText({ params: {}, features, checks }))
  const title = ta("TF-18 前轴颈试片", "TF-18 front journal trial")
  const { bytes } = await buildPackage(disk, entry, { title })
  return { bytes, title, values }
}
