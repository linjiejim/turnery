import { z } from "zod"
import { ta } from "../../lib/agent-lang"

/**
 * What the features' schemas (features/<op>/meta.ts) are built from: numbers, vectors, selectors, sketch
 * planes and the fields every feature has. dsl.ts exports them with the rest of the format.
 *
 * Conventions (also in the agent's guide): Z up, millimetres, degrees, origin at the centre of the part's
 * base. The field descriptions are in the agent's language (lib/agent-lang.ts) as it stands when this
 * module loads: they are read where that language is settled at start (the MCP server, the CLI).
 */

/** A number (mm or degrees) or a parameter expression such as "L/2+3" (rule stated once in the agent's guide). */
export const Num = z.union([z.number(), z.string()])
// Plain fixed-length arrays rather than tuples: simpler JSON Schema for every provider.
export const Vec2 = z.array(Num).length(2).describe("[x, y]")
export const Vec3 = z.array(Num).length(3).describe("[x, y, z]")
export const Axis = z.enum(["X", "Y", "Z"])
export const Dir = z.enum(["+X", "-X", "+Y", "-Y", "+Z", "-Z"])
export const SurfaceKind = z.enum(["plane", "cylinder", "cone", "sphere", "torus", "freeform"])
export const CurveKind = z.enum(["line", "circle", "freeform"])
export const PlaneName = z.enum(["XY", "XZ", "YZ"])

const AtCoord = z
  .object({ axis: Axis, value: Num })
  .describe(ta('中心落在这个坐标上，例如 { "axis": "Z", "value": "H" }', 'Its center lies at this coordinate, e.g. { "axis": "Z", "value": "H" }'))

const faceFields = {
  of: z.string().optional().describe(ta("只选这个特征生成、且现在仍存在的面（特征 id）", "Only faces this feature made that still exist (feature id)")),
  normal: Dir.optional().describe(ta("平面的外法向", "Outward normal of a planar face")),
  kind: SurfaceKind.optional(),
  extreme: Dir.optional().describe(ta('沿这个方向最靠外的面，例如 "+Z" = 最上面的面', 'The faces farthest out along this direction, e.g. "+Z" = the topmost faces')),
  at: AtCoord.optional(),
  radius: Num.optional().describe(ta("圆柱面、圆锥面（取大端）或球面的半径", "Radius of a cylindrical, conical (wide end) or spherical face")),
  near: Vec3.optional().describe(ta("只保留离这个点最近的一个", "Keep only the one closest to this point")),
}
const FaceBase = z.object(faceFields)

export const FaceSelector = z
  .object({
    ...faceFields,
    not: FaceBase.optional().describe(ta("从结果里去掉满足这些条件的面", "Remove the faces that meet these conditions from the result")),
    expect: z.number().int().positive().optional().describe(ta("预期选中几个；数量不符时报错并列出候选", "How many it should select; a different count is an error that lists the candidates")),
  })
  .describe(ta("按语义选面：所有条件同时满足。每次重建都重新解析，不依赖编号", "Selects faces by meaning: all conditions must hold. Resolved again on every rebuild; doesn't depend on numbering"))
export type FaceSelector = z.infer<typeof FaceSelector>

const edgeFields = {
  of: z.string().optional().describe(ta("只选这个特征生成的面上的边（特征 id）", "Only edges on faces this feature made (feature id)")),
  faces: FaceSelector.optional().describe(ta("只选这些面的边界边", "Only the boundary edges of these faces")),
  outer: z
    .boolean()
    .optional()
    .describe(
      ta(
        "和 faces 一起写：只要这些面的外轮廓边，不要面上孔口的边（盖面外缘倒圆角时用）",
        "Use with faces: only the outer boundary edges of these faces, not the edges of holes in them (for filleting the outer rim of a top face)",
      ),
    ),
  parallel: Axis.optional().describe(ta("平行于这个轴的直线边", "Straight edges parallel to this axis")),
  kind: CurveKind.optional(),
  extreme: Dir.optional().describe(ta('沿这个方向最靠外的边，例如 "+Z" = 最上面一圈边', 'The edges farthest out along this direction, e.g. "+Z" = the topmost loop of edges')),
  at: AtCoord.optional(),
  radius: Num.optional().describe(ta("圆弧边的半径", "Radius of an arc edge")),
  near: Vec3.optional().describe(ta("只保留离这个点最近的一条", "Keep only the one closest to this point")),
}
const EdgeBase = z.object(edgeFields)

export const EdgeSelector = z
  .object({
    ...edgeFields,
    not: EdgeBase.optional().describe(
      ta('从结果里去掉满足这些条件的边，例如 { "extreme": "+Z" } = 除了最上面一圈', 'Remove the edges that meet these conditions from the result, e.g. { "extreme": "+Z" } = all but the topmost loop'),
    ),
    expect: z.number().int().positive().optional().describe(ta("预期选中几条；数量不符时报错并列出候选", "How many it should select; a different count is an error that lists the candidates")),
  })
  .describe(ta("按语义选边：所有条件同时满足。每次重建都重新解析，不依赖编号", "Selects edges by meaning: all conditions must hold. Resolved again on every rebuild; doesn't depend on numbering"))
export type EdgeSelector = z.infer<typeof EdgeSelector>

export const PlaneRef = z
  .object({
    plane: PlaneName.describe(
      ta(
        "XY = 上视基准面（草图 x→X, y→Y，法向 +Z）；XZ = 前视基准面（x→X, y→Z，法向 -Y）；YZ = 右视基准面（x→Y, y→Z，法向 +X）",
        "XY = top datum plane (sketch x→X, y→Y, normal +Z); XZ = front datum plane (x→X, y→Z, normal -Y); YZ = right datum plane (x→Y, y→Z, normal +X)",
      ),
    ),
    offset: Num.optional().describe(ta("沿该基准面的坐标轴平移：XY 为 Z 值、XZ 为 Y 值、YZ 为 X 值", "Shift along the datum plane's axis: a Z value for XY, a Y value for XZ, an X value for YZ")),
    face: FaceSelector.optional().describe(
      ta(
        "贴在这个平面上。与 plane 平行时坐标沿用基准面，offset 从该面再算；不平行（斜面）时草图原点在这个面的中心，x 沿面内的水平方向，y 沿面往上，法向朝外",
        "Sit on this planar face. When it is parallel to plane, the coordinates stay those of the datum plane and offset counts from the face; when it isn't (an inclined face), the sketch origin is at the face's center, x runs level within the face, y runs up the face, and the normal points outward",
      ),
    ),
    tilt: z
      .object({ axis: Axis, angle: Num.describe(ta("角度，右手定则", "Angle, right-hand rule")) })
      .optional()
      .describe(ta("斜的基准面：把（平移后的）基准面绕过原点的这根坐标轴转一个角度", "Inclined datum plane: rotate the (offset) datum plane by an angle about this coordinate axis through the origin")),
  })
  .describe(ta("草图平面", "Sketch plane"))
export type PlaneRef = z.infer<typeof PlaneRef>

/** A point of a polyline or path: a corner, a three-point arc, a rounded corner, or a smooth spline. */
export const Point = z.union([
  Vec2,
  z.object({ to: Vec2, via: Vec2.describe(ta("圆弧经过的中间点", "The intermediate point the arc passes through")) }),
  z.object({ to: Vec2, r: Num.describe(ta("这个拐角倒的圆角半径", "Fillet radius of this corner")) }).describe(ta("走到 to，这个拐角倒 R 圆角", "Go to to, rounding this corner with radius r")),
  z
    .object({ spline: z.array(Vec2).min(1).describe(ta("依次光滑经过这些点，最后一个是终点", "Pass smoothly through these points in order; the last one is the end point")) })
    .describe(ta("从上一个点出发的光滑样条", "A smooth spline from the previous point")),
])
export type Point = z.infer<typeof Point>

/** The fields every feature has. */
export const Base = {
  id: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9_]*$/)
    .describe(ta('特征 id，英文，例如 "base", "pocket1"', 'Feature id, in English, e.g. "base", "pocket1"')),
  name: z.string().optional().describe(ta('中文显示名，例如 "底座拉伸"', 'Display name in the user\'s language, e.g. "Base extrude"')),
  intent: z.string().optional().describe(ta("一句话设计意图：为什么这样做", "Design intent in one sentence: why it is done this way")),
  suppressed: z.boolean().optional().describe(ta("压缩：暂时不参与重建（学习者在特征树里设置）", "Suppressed: left out of the rebuild for now (the learner sets this in the feature tree)")),
  part: z
    .string()
    .optional()
    .describe(
      ta(
        "零件名：只作用在这个零件上。加料时写一个还没有的名字，就新建一个零件（不和别的料合并）。有多个零件时不写：切除和孔作用在碰到的所有零件上，加料要正好接上一个零件",
        "Part name: acts on this part only. Adding material with a name that doesn't exist yet makes a new part (not merged with other material). Left out when there are several parts: cuts and holes act on every part they touch, and added material must join exactly one part",
      ),
    ),
}

/** How a tool body changes the solid. */
export const Mode = z
  .enum(["add", "cut", "intersect"])
  .optional()
  .describe(
    ta(
      "add = 加料（默认），cut = 切除，intersect = 求交（只留下和工具体重叠的部分）",
      "add = add material (default), cut = remove material, intersect = intersect (keep only what overlaps the tool body)",
    ),
  )
