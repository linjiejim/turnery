import type { Shape3D } from "replicad"
import { componentName, type FaceSelector, type FeatureOf } from "../../dsl"
import { designation, type FastenerSpec } from "../../fasteners"
import { MAX_COUNT } from "../../limits"
import type { Scope } from "../../expr"
import { num } from "../../expr"
import { ta } from "../../../lib/agent-lang"
import { buildComponent, hardwareOf, placeComponent, rigidOf, standardPart } from "../../kernel/assembly"
import { componentDims } from "../../kernel/assembly-dims"
import { BOUNDS, boundsOf, PARTS_OF, sizeOf } from "../../kernel/body"
import { cylinderAxis } from "../../kernel/check"
import { coneOf } from "../../kernel/cone"
import { InputError } from "../../kernel/errors"
import type { ExplodeHint } from "../../kernel/explode"
import { applyMate, applyRigid, axisAngle, FREE, type Freedom, type MateGeo, type MateKind, type Rigid } from "../../kernel/mates"
import { TOUCH } from "../../kernel/proximity"
import { DIRS, disposeInfos, faceInfos, faceShape, selectFaces, type FaceInfo } from "../../kernel/select"
import { compoundOf } from "../../kernel/topo"
import type { Dim, StepGeom } from "../../kernel/dims"
import type { Built, Part, Placement } from "../../kernel/types"
import { dot, fmt, mul, sub, type V3 } from "../../kernel/vec"
import { many } from "../../kernel/words"
import type { OpKernel } from "../kernel"

type Component = FeatureOf<"component">

/**
 * An assembly's component: a part file's final shape (built in a kernel of its own, cached) or a standard
 * part, placed by rotate / at and then by its mates; a mate onto several faces (four holes) places a copy
 * on each.
 */
export const component: OpKernel<Component> = {
  whole: true,

  build(f, ctx) {
    const { n, prev, warnings } = ctx
    if (!!f.file === !!f.standard)
      throw new InputError(
        f.file
          ? ta("file 和 standard 只写一个：放零件文件写 file，放标准件写 standard", "Write only one of file and standard: file to place a part file, standard to place a standard part")
          : ta("component 要写 file（零件文件）或 standard（标准件）", "component needs file (a part file) or standard (a standard part)"),
      )
    let built: Built
    let source: string
    let fastener: FastenerSpec | null = null
    if (f.standard) {
      fastener = { ...f.standard, length: f.standard.length !== undefined ? n(f.standard.length) : undefined }
      let des: ReturnType<typeof designation>
      try {
        des = designation(fastener)
      } catch (e) {
        throw new InputError((e as Error).message)
      }
      if (des.note) warnings.push(des.note)
      built = standardPart(fastener)
      source = ta(`标准件 ${des.name}`, `standard part ${des.name}`)
    } else {
      const got = ctx.components.get(f.file!)
      if (!got)
        throw new InputError(
          ctx.componentsGiven
            ? ta(`没有读到「${f.file}」`, `Couldn't read “${f.file}”`)
            : ta("装配要在项目里打开（工作台或桌面版）：这里读不到它引用的零件文件", "An assembly needs to be opened in a project (the workbench or the desktop app): the part files it refers to can't be read here"),
        )
      built = buildComponent(got.source, ctx.newKernel)
      // The file's own name: where it sits in the project is not part of what was built (a move keeps the step).
      source = f.file!.split(/[\\/]/).pop() ?? f.file!
    }
    const base = componentName(f)
    if (!built.parts.length) {
      warnings.push(ta(`零件「${base}」还是空的：在装配里编辑它（open_part 加 context）`, `Part “${base}” is still empty: edit it in the assembly (open_part with context)`))
      return { summary: ta(`零件「${base}」← ${source} · 还是空的`, `Part “${base}” ← ${source} · still empty`) }
    }
    if (built.failed)
      warnings.push(ta(`零件「${base}」有 ${built.failed} 个特征失败，用的是失败前的形状`, `${many(built.failed, "", "feature")} of part “${base}” failed: it uses the shape from before the failure`))
    const before: Part[] = !prev?.body ? [] : prev.parts?.length ? prev.parts.map((p) => ({ ...p, owned: false })) : [{ name: prev.mainName ?? "主体", body: prev.body, explode: [0, 0, 0], owned: false, auto: true }]
    const start: Placement = { rotate: (f.rotate ?? []).map((r) => ({ axis: r.axis, angle: n(r.angle) })), at: (f.at ?? [0, 0, 0]).map(n) as V3 }
    const placed = f.mates?.length ? mate(f, built, start, before, warnings, ctx.scope) : [{ placement: start, hint: {} as ExplodeHint }]
    const placements = placed.map((p) => p.placement)
    // Written on the component, the way it comes out wins over the one its mates give.
    const written = f.explode ? DIRS[f.explode] : undefined
    if (placements.length > MAX_COUNT) throw new InputError(ta(`贴合一次最多放 ${MAX_COUNT} 个，选中了 ${placements.length} 个面`, `One mate places at most ${MAX_COUNT} copies; ${placements.length} faces are selected`))
    // A screw or an insert bites into the material it goes in: overlap is the point, not news.
    const bites = fastener?.type === "screw" || fastener?.type === "insert"
    const added: Part[] = placements.flatMap((pl, i) =>
      built.parts.map((p) => ({
        name: `${placements.length > 1 ? `${base}#${i + 1}` : base}${p.name && built.parts.length > 1 ? `/${p.name}` : ""}`,
        body: placeComponent(p.shape, pl),
        explode: [0, 0, 0] as V3,
        owned: true,
        auto: true,
        hidden: f.hidden,
        component: f.id,
        placement: pl,
        // A sub-assembly's part keeps the box from its own file, not the one in the sub-assembly's frame.
        own: p.own ?? BOUNDS.get(p.shape),
        explodeHint: { ...placed[i].hint, ...(written ? { dir: written, axis: undefined } : {}), group: `${f.id}#${i}` },
        trail: [{ component: f.id, sub: p.name }, ...(p.trail ?? [])],
        faceColors: p.faceColors,
        ...hardwareOf({ standard: !!fastener || p.standard, bites: bites || p.bites }),
      })),
    )
    const boxes = before.map((p) => boundsOf(p.body))
    for (const a of added) {
      if (before.some((p) => p.name === a.name)) {
        added.forEach((x) => x.body.delete())
        throw new InputError(ta(`零件名「${a.name}」重复了：给 component 写不同的 name`, `Part name “${a.name}” is used twice: give the component a different name`))
      }
      if (bites || ctx.quiet) continue
      const box = boundsOf(a.body)
      for (let i = 0; i < before.length; i++) {
        // Only overlap diagnostics are needed here. Separated bounding boxes prove
        // the solids cannot touch; exact distances remain available through measure.
        if (box[0].some((lo, axis) => lo > boxes[i][1][axis] + TOUCH || box[1][axis] < boxes[i][0][axis] - TOUCH)) continue
        const p = before[i]
        // We only report intersection volume, so don't first solve the much more
        // expensive nearest-point problem (especially on nested perforated shells).
        ctx.overlaps.push({ id: f.id, a, b: p })
      }
    }
    const parts = [...before, ...added]
    const one = added.filter((a) => a.placement === placements[0])
    const all = one.length === 1 ? null : compoundOf(one.map((a) => a.body))
    const size = sizeOf(all ?? one[0].body)
    all?.delete()
    const copies = placements.length > 1 ? ` × ${placements.length}` : ""
    const mates = f.mates?.length ? ta(` · 贴合 ${f.mates.length} 条`, ` · ${many(f.mates.length, "", "mate")}`) : ""
    // Even a single component stays a named part (measure, checks and hiding go by its name).
    const body = compoundOf(parts.map((p) => p.body))
    PARTS_OF.set(body, parts.map((p) => p.body))
    const bounds = parts.map((p) => boundsOf(p.body))
    BOUNDS.set(body, [[0, 1, 2].map((k) => Math.min(...bounds.map((b) => b[0][k]))) as V3, [0, 1, 2].map((k) => Math.max(...bounds.map((b) => b[1][k]))) as V3])
    // Its dimensions, placed: worked out when first asked for, not while the assembly builds.
    let dims: Dim[] | null = null
    const geom: StepGeom = {
      op: "component",
      dims: () =>
        (dims ??= componentDims(
          f.id,
          built,
          placements.map((placement, i) => ({ name: placements.length > 1 ? `${base}#${i + 1}` : base, placement, parts: added.filter((a) => a.placement === placement) })),
          base,
        )),
    }
    return { body, parts, geom, summary: `${ta(`零件「${base}」`, `Part “${base}”`)} ← ${source} · ${size.map(fmt).join(" × ")}${copies}${mates}` }
  },
}

/** A mate as it was met: its kind, the plane or axis it went onto (in the assembly), on which part. */
type Onto = { kind: MateKind; geo: MateGeo; part: string }

/**
 * Where the mates put a component (mates.ts): one placement, or one per face the first mate onto several
 * faces picked. Faces on the component are picked in its own frame; faces on the others where they sit.
 */
function mate(f: Component, built: Built, start: Placement, before: Part[], warnings: string[], scope: Scope): { placement: Placement; hint: ExplodeHint }[] {
  const own = built.parts.length === 1 ? built.parts[0].shape : compoundOf(built.parts.map((p) => p.shape))
  // What each copy was mated onto (in the assembly), for the way it comes apart in the exploded view.
  let copies: { T: Rigid; free: Freedom; onto: Onto[] }[] = [{ T: rigidOf(start), free: FREE, onto: [] }]
  let fanned = false
  try {
    f.mates!.forEach((m, k) => {
      const what = ta(`第 ${k + 1} 条贴合`, `Mate ${k + 1}`)
      // Coplanar faces (a lid's underside around its lip) are one plane, as on the other side.
      const mine = distinctGeos(mateFaces(own, m.face, ta(`${what}的 face（这个零件上）`, `${what}'s face (on this part)`), scope))
      if (mine.length !== 1)
        throw new InputError(
          ta(
            `${what}的 face 要正好选中这个零件上的一个平面或一根轴，现在选中了 ${mine.length} 个（加 extreme、radius 或 near 缩小）`,
            `${what}'s face must select exactly one plane or one axis on this part; it selects ${mine.length} (narrow it with extreme, radius or near)`,
          ),
        )
      const target = before.find((p) => p.name === m.to.part)
      if (!target)
        throw new InputError(
          ta(
            `${what}：没有叫「${m.to.part}」的零件${before.length ? `（前面放好的有 ${before.map((p) => p.name).join("、")}）` : "（要贴合的零件写在这个 component 前面）"}`,
            `${what}: no part named “${m.to.part}”${before.length ? ` (placed before it: ${before.map((p) => p.name).join(", ")})` : " (write the part to mate to before this component)"}`,
          ),
        )
      // Faces in one plane (a rim and the posts flush with it) or holes on one axis are one target.
      const theirs = distinctGeos(mateFaces(target.body, m.to.face, ta(`${what}的 to.face（「${m.to.part}」上）`, `${what}'s to.face (on “${m.to.part}”)`), scope))
      if (theirs.length > 1 && copies.length === 1 && !fanned) {
        // A mate onto several faces: one copy per face (a screw in each of four holes).
        copies = theirs.map(() => ({ ...copies[0] }))
        fanned = true
        copies = copies.map((c, i) => ({ ...applyOne(c, m, mine[0], theirs[i], what, warnings, scope), onto: [...c.onto, { kind: m.type, geo: theirs[i], part: m.to.part }] }))
        return
      }
      copies = copies.map((c) => {
        // Several faces but one copy each: the one nearest where this copy's face is now.
        const here = applyRigid(c.T, geoPoint(mine[0]))
        const pick = theirs.length === 1 ? theirs[0] : theirs.reduce((a, b) => (dist(geoPoint(b), here) < dist(geoPoint(a), here) ? b : a))
        return { ...applyOne(c, m, mine[0], pick, what, warnings, scope), onto: [...c.onto, { kind: m.type, geo: pick, part: m.to.part }] }
      })
    })
  } finally {
    if (own !== built.parts[0].shape) own.delete()
  }
  return copies.map((c) => {
    const { axis, angle } = axisAngle(c.T.R)
    return { placement: { rotate: angle ? [{ axis, angle }] : [], at: c.T.t }, hint: explodeHintOf(c.onto) }
  })
}

function applyOne(c: { T: Rigid; free: Freedom }, m: NonNullable<Component["mates"]>[number], mine: MateGeo, theirs: MateGeo, what: string, warnings: string[], scope: Scope) {
  try {
    const r = applyMate(c.T, c.free, { kind: m.type, mine, target: theirs, offset: m.offset !== undefined ? num(m.offset, scope) : 0, flip: m.flip })
    // Once per mate ("Mate 1" alone would also start "Mate 10 …").
    const lead = ta(`${what}没有完全做到`, `${what} isn't fully met`)
    if (r.miss && !warnings.some((w) => w.startsWith(lead)))
      warnings.push(ta(`${lead}：${r.miss}。调整顺序（先同轴、再贴合），或者用 rotate 先转到大致方向`, `${lead}: ${r.miss}. Change the order (coaxial first, then contact), or first turn the part roughly into place with rotate`))
    return { T: r.T, free: r.free }
  } catch (e) {
    throw new InputError(ta(`${what}：${(e as Error).message}`, `${what}: ${(e as Error).message}`))
  }
}

/** The faces a mate names on a shape, as planes or axes. */
function mateFaces(shape: Shape3D, sel: FaceSelector, what: string, scope: Scope): MateGeo[] {
  if (sel.of) throw new InputError(ta(`${what}不能写 of：装配里的零件不记特征名，用 normal、kind、extreme、near 选`, `${what} can't use of: parts in an assembly don't keep feature names. Select with normal, kind, extreme, near`))
  const faces = faceInfos(shape, [])
  try {
    let got: FaceInfo[]
    try {
      got = selectFaces(sel, faces, scope)
    } catch (e) {
      throw new InputError(ta(`${what}：${(e as Error).message}`, `${what}: ${(e as Error).message}`))
    }
    return got.map((x) => {
      if (x.kind === "plane" && x.normal) return { kind: "plane" as const, n: x.normal, p: x.center }
      const ax = x.kind === "cylinder" ? cylinderAxis(x) : x.kind === "cone" ? coneAxis(x) : null
      if (ax) return { kind: "axis" as const, a: ax.p, d: ax.d }
      throw new InputError(ta(`${what}选中的${faceShape(x)}既不是平面，也不是圆柱面或圆锥面`, `${what} selects ${faceShape(x)}, which is neither a plane nor a cylinder or cone face`))
    })
  } finally {
    disposeInfos(faces)
  }
}

/** One of each plane (same normal, same offset) and each axis line among `gs`. */
function distinctGeos(gs: MateGeo[]): MateGeo[] {
  const same = (a: MateGeo, b: MateGeo) => {
    if (a.kind === "plane" && b.kind === "plane") return dot(a.n, b.n) > 1 - 1e-9 && Math.abs(dot(sub(b.p, a.p), a.n)) < 1e-6
    if (a.kind === "axis" && b.kind === "axis") {
      if (Math.abs(dot(a.d, b.d)) < 1 - 1e-9) return false
      const g = sub(b.a, a.a)
      return Math.hypot(...sub(g, mul(a.d, dot(g, a.d)))) < 1e-6
    }
    return false
  }
  return gs.filter((g, i) => !gs.slice(0, i).some((h) => same(g, h)))
}

/** Where a mate's plane or axis is (for picking the nearest of several). */
const geoPoint = (g: MateGeo): V3 => (g.kind === "plane" ? g.p : g.a)
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** A cone's axis (a countersink, a flat head). */
function coneAxis(f: FaceInfo): { p: V3; d: V3 } | null {
  const c = coneOf(f.face)
  return c && { p: c.a, d: c.d }
}

/**
 * Which way a part placed by mates comes out (explode.ts): along a coaxial mate's axis, signed by a
 * contact or flush across it (a screw head on the lid, a pot's rim level with it) or else by how it sits;
 * without one, away from the face of its first contact (else flush) mate.
 */
function explodeHintOf(onto: Onto[]): ExplodeHint {
  const axis = onto.find((o) => o.geo.kind === "axis")
  const planes = onto.flatMap((o) => (o.geo.kind === "plane" ? [{ ...o, n: o.geo.n }] : []))
  if (axis?.geo.kind === "axis") {
    const a = axis.geo.d
    const across = planes.find((p) => Math.abs(dot(p.n, a)) > 0.9 * Math.hypot(...a))
    return across ? { parent: axis.part, dir: mul(a, Math.sign(dot(across.n, a))) } : { parent: axis.part, axis: a }
  }
  const face = planes.find((p) => p.kind === "contact") ?? planes[0]
  return face ? { parent: face.part, dir: face.n } : {}
}
