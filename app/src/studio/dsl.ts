import { t } from "../lib/i18n"
import { ta } from "../lib/agent-lang"
import { z } from "zod"
import { PartAppearance } from "./appearance"
import { PartInfo } from "./info"
import { META, metaOf } from "./features"
import { Dir, EdgeSelector, FaceSelector, Num } from "./features/fields"

/**
 * The studio's model: a parameter table plus an ordered feature tree, as plain
 * JSON. The AI edits it only through tools whose inputs are these schemas; the
 * kernel rebuilds it deterministically. Each kind of feature is defined in its
 * own folder (features/<op>/meta.ts); the pieces they share are in features/fields.ts.
 *
 * Conventions (also in the agent's guide): Z up, millimetres, degrees, origin
 * at the centre of the part's base.
 *
 * The field descriptions are in the agent's language (lib/agent-lang.ts) as it stands when this
 * module loads: they are read where that language is settled at start (the MCP server, the CLI).
 */

export { Axis, CurveKind, Dir, EdgeSelector, FaceSelector, Num, PlaneName, PlaneRef, Point, SurfaceKind, Vec2, Vec3 } from "./features/fields"
export { SketchShape } from "./features/sketch/meta"

type Schemas = (typeof META)[keyof typeof META]["schema"]
export const Feature = z.discriminatedUnion("op", Object.values(META).map((m) => m.schema) as [Schemas, ...Schemas[]])

export type Feature = z.infer<typeof Feature>
export type FeatureOp = Feature["op"]
/** One kind of feature: `FeatureOf<"extrude">`. */
export type FeatureOf<K extends FeatureOp> = Extract<Feature, { op: K }>

const Said = z.string().describe(ta("学习者的原话片段，如「壁厚 2」", "A snippet of the learner's own words, as they wrote them, e.g. “wall thickness 2”"))
const Pick = z
  .object({ face: FaceSelector.optional(), edge: EdgeSelector.optional() })
  .describe(ta("量哪里：一个面（face）或一条边（edge），选择器要正好选中一个", "Where to measure: a face (face) or an edge (edge); the selector must select exactly one"))
const Where = z
  .object({
    face: FaceSelector.optional(),
    edge: EdgeSelector.optional(),
    feature: z.string().optional().describe(ta("这个特征生成和修改的、现在仍存在的所有面（特征 id）", "All faces this feature made or modified that still exist (feature id)")),
    part: z.string().optional().describe(ta("零件名，或参考体（import 的 id 或名字）", "Part name, or a reference body (the import's id or name)")),
  })
  .describe(ta("一处：face 或 edge（选择器正好选中一个）、feature 或 part，写一个", "One place: face or edge (the selector selects exactly one), feature or part; write one of them"))
const CheckBase = {
  id: z.string().describe(ta("短英文 id，如 size、wall、holes；同 id 会覆盖原来那一项", "Short English id, e.g. size, wall, holes; the same id replaces the earlier item")),
  said: Said,
  tol: z.number().positive().optional().describe(ta("容差，缺省长度 0.01 mm、角度 0.05°", "Tolerance; default 0.01 mm for lengths, 0.05° for angles")),
}

const PrintPart = z.string().optional().describe(ta("只看这个零件（名字）；不写就每个零件都看", "Only this part (name); without it, every part is checked"))

/** A requirement the learner stated, measured by the kernel on every rebuild (expected values are plain numbers). */
export const Check = z.discriminatedUnion("kind", [
  z.object({
    ...CheckBase,
    kind: z.literal("size"),
    expect: z.array(z.number()).length(3).describe(ta("沿 X、Y、Z 的外形尺寸", "Overall size along X, Y, Z")),
    axes: z.enum(["xyz", "any"]).optional().describe(ta("any = 不管方向，排序后比较", "any = ignore orientation, compare sorted")),
  }),
  z.object({ ...CheckBase, kind: z.literal("thickness"), faces: FaceSelector.describe(ta("壁的一侧的面（平面）", "A face on one side of the wall (planar)")), expect: z.number() }),
  z.object({
    ...CheckBase,
    kind: z.literal("holes"),
    faces: FaceSelector.describe(ta("孔壁的圆柱面，例如 { kind: \"cylinder\", of: \"h1\" }", "Cylindrical faces of the hole walls, e.g. { kind: \"cylinder\", of: \"h1\" }")),
    count: z.number().int().positive(),
    d: z.number().optional().describe(ta("孔径", "Hole diameter")),
    thread: z.string().optional().describe(ta("螺纹规格，如 M4：按攻丝底孔核对", "Thread size, e.g. M4: checked against the tap drill")),
  }),
  z.object({ ...CheckBase, kind: z.literal("distance"), a: Pick, b: Pick, expect: z.number() }),
  z.object({
    ...CheckBase,
    kind: z.literal("pcd"),
    faces: FaceSelector.describe(ta("各个孔的圆柱面", "The cylindrical faces of the holes")),
    count: z.number().int().positive(),
    expect: z.number().describe(ta("节圆直径", "Pitch circle diameter")),
    axis: z.enum(["X", "Y", "Z"]).optional(),
  }),
  z.object({ ...CheckBase, kind: z.literal("angle"), a: FaceSelector, b: FaceSelector, expect: z.number() }),
  z.object({ ...CheckBase, kind: z.literal("volume"), min: z.number().optional(), max: z.number().optional() }),
  // Against a reference body brought in with `import` (desktop app): fit around a board, a part to mate with.
  z.object({
    ...CheckBase,
    kind: z.literal("clearance"),
    ref: z.string().describe(ta("参考体的特征 id（import），或一个零件的名字", "The reference body's feature id (import), or a part's name")),
    min: z.number().describe(ta("和它之间最小的间隙，mm", "Minimum clearance to it, mm")),
  }),
  z.object({
    ...CheckBase,
    kind: z.literal("interference"),
    ref: z.string().describe(ta("参考体的特征 id（import），或一个零件的名字：其余部分不能和它相交", "The reference body's feature id (import), or a part's name: nothing else may intersect it")),
  }),
  z.object({
    ...CheckBase,
    kind: z.literal("position"),
    at: Pick,
    axis: z.enum(["X", "Y", "Z"]).optional().describe(ta("只核对这一个坐标；不写时核对 [x, y, z]", "Check only this coordinate; without it, check [x, y, z]")),
    expect: z.union([z.number(), z.array(z.number()).length(3)]).describe(ta("写了 axis 时是一个数，没写时是 [x, y, z]", "One number with axis, [x, y, z] without")),
  }),
  z.object({
    ...CheckBase,
    kind: z.literal("gap"),
    a: Where,
    b: Where,
    min: z.number().optional().describe(ta("至少隔这么远（相交就不过）", "At least this far apart (intersecting fails)")),
    max: z.number().optional().describe(ta("最多隔这么远；0 = 必须贴上", "At most this far apart; 0 = must touch")),
  }),
  // 3D printing: can it be printed as modelled, without support, with walls a nozzle can lay down?
  z.object({
    ...CheckBase,
    kind: z.literal("overhang"),
    max: z.number().optional().describe(ta("允许的悬垂角（度），缺省 45：竖直的墙是 0，水平朝下的面是 90", "Allowed overhang angle (degrees), default 45: a vertical wall is 0, a horizontal downward face 90")),
    up: Dir.optional().describe(ta("打印时朝上的方向，缺省 +Z；上盖要翻过来打就写 -Z", "The direction that points up when printing; default +Z; write -Z for a lid printed upside down")),
    area: z.number().optional().describe(ta("允许需要支撑的面积 mm²，缺省 1", "Area allowed to need support, mm²; default 1")),
    part: PrintPart,
  }),
  z.object({
    ...CheckBase,
    kind: z.literal("min_wall"),
    min: z.number().positive().describe(ta("壁最薄允许多少 mm（0.4 喷嘴一般写 0.8）", "Thinnest wall allowed, mm (usually 0.8 for a 0.4 nozzle)")),
    part: PrintPart,
  }),
  z.object({
    ...CheckBase,
    kind: z.literal("bed"),
    up: Dir.optional().describe(ta("打印时朝上的方向，缺省 +Z", "The direction that points up when printing; default +Z")),
    min: z.number().optional().describe(ta("贴在打印平台上的面积至少多少 mm²；不写就只报告", "Minimum area on the print bed, mm²; without it, only reported")),
    fits: z
      .array(z.number().positive())
      .min(2)
      .max(3)
      .optional()
      .describe(
        ta(
          "打印机的范围 [宽, 深] 或 [宽, 深, 高] mm，如 [256, 256, 256]：每个零件按打印朝向量，占地可转 90°",
          "The printer's range, [width, depth] or [width, depth, height] in mm, e.g. [256, 256, 256]: each part as it prints, its footprint may turn 90°",
        ),
      ),
    part: PrintPart,
  }),
  // Assembly / multi-part seams: interference, zero-clearance fits and bottomed-out lips; locating features only when asked (`locate`).
  z.object({
    ...CheckBase,
    kind: z.literal("seam"),
    parts: z.array(z.string()).length(2).optional().describe(ta("只查这两件", "Only these two")),
    min_clearance: z.number().nonnegative().optional().describe(ta("最小间隙 mm；0 允许零间隙", "Min clearance mm; 0 allows zero")),
    require_relief: z.boolean().optional().describe(ta("顶部避空，缺省 true", "Tip relief; default true")),
    locate: z.boolean().optional().describe(ta("要求有定位结构", "Require locating features")),
  }),
])

export type Check = z.infer<typeof Check>

export const Tree = z.object({
  /** Desktop (Turnery): a shared parameter file (*.params.json) next to the part; its parameters win over the part's own. */
  uses: z.string().min(1).max(200).optional(),
  params: z.record(z.string(), Num),
  /** One line per parameter for people (「总长，沿 X」); never used in calculations. */
  paramNotes: z.record(z.string(), z.string()).optional(),
  features: z.array(Feature),
  /** The learner's numeric requirements, re-measured on every rebuild. */
  checks: z.array(Check).optional(),
  /** Colour and finish: the whole part, and per part after a split. Never changes the geometry. */
  appearance: PartAppearance.optional(),
  /** What the part is (part number, material, supplier…): for people, the BOM and the library. Never changes the geometry. */
  info: PartInfo.optional(),
})
export type Tree = z.infer<typeof Tree>

export const EMPTY_TREE: Tree = { params: {}, features: [] }

/** Chinese op names as used across the site (ops.ts): each feature's `name.zh` (features/<op>/meta.ts). */
export const OP_NAMES = Object.fromEntries(Object.entries(META).map(([op, m]) => [op, m.name.zh])) as Record<FeatureOp, string>

/**
 * A kind of feature, named in the interface's language. OP_NAMES stays Chinese: the kernel and the
 * agent's messages use it, and names like 「拉伸2」 are made from it.
 */
export const opLabel = (op: FeatureOp) => t(META[op].name.zh, META[op].name.en)

/** A kind of feature, named in the agent's language (a description in what the agent reads; never a name). */
export const opAgentName = (op: FeatureOp) => ta(META[op].name.zh, META[op].name.en)

/** Display name: the model's own name, else 「拉伸2」 style numbering. */
export function displayName(tree: Tree, f: Feature) {
  if (f.name) return f.name
  const same = tree.features.filter((x) => x.op === f.op)
  return `${OP_NAMES[f.op]}${same.indexOf(f) + 1}`
}

/** Features that add or remove material through a tool body (patternable): `tool` in their meta. */
export const TOOL_OPS = (Object.keys(META) as FeatureOp[]).filter((op) => metaOf(op).tool)

/** Does `f` add material (so a part name not seen yet starts a new part with it)? */
export const addsMaterial = (f: Feature) => metaOf(f.op).adds?.(f as never) ?? false

/**
 * The name a component shows as (and its parts are called): its `name`, else the file's name without the ending.
 * Stays Chinese in both languages: it is a name, which mates (`to.part`), checks and notes saved in files refer to.
 */
export function componentName(f: { name?: string; file?: string; standard?: { type: string; size: string } }) {
  if (f.name) return f.name
  if (!f.file) return f.standard ? `${f.standard.size} ${{ screw: "螺钉", nut: "螺母", washer: "垫圈", insert: "热熔螺母" }[f.standard.type] ?? ""}`.trim() : "零件"
  return (f.file.split(/[\\/]/).pop() ?? f.file).replace(/\.((turnery|arbor)-asm\.json|(turnery|arbor)\.json|json|step|stp)$/i, "")
}
