import { z } from "zod"
import { agentLang, type AgentLang } from "../lib/agent-lang"
import { Check, EdgeSelector, FaceSelector, Num, type FeatureOp } from "./dsl"
import { DOCS, META } from "./features"

/**
 * The modelling tools agents call: one per kind of feature (its description: `doc` in features/<op>/meta.ts),
 * parameters, edits, requirement checks and inspection. The command table (desktop/core/catalog.ts) lists
 * them for MCP, the command line and the built-in assistant; the engine runs them (apply.ts).
 *
 * Built once per language: `agentTools(lang)`. The descriptions written here follow that language; the
 * field descriptions that come from dsl.ts are in the language the process started in.
 */

type Say = (zh: string, en: string) => string
const sayIn =
  (lang: AgentLang): Say =>
  (zh, en) =>
    lang === "en" ? en : zh

export type ToolSpec = { description: string; inputSchema: z.ZodObject }

/**
 * Feature tools listed after the general ones (edit_feature … inspect) rather than with the other
 * features. The order is part of what agents see (and of their prompt caches), so it stays put.
 */
const LISTED_LAST: FeatureOp[] = ["import", "component", "thread"]

/** Every tool, its descriptions in one language, in the order agents see them. */
function build(lang: AgentLang): Record<string, ToolSpec> {
  const s = sayIn(lang)

  const AFTER = z.string().optional().describe(s("插到这个特征后面；缺省加在最后", "Insert after this feature; by default it goes at the end"))

  const featureTool = (op: FeatureOp): ToolSpec => {
    const { op: _op, ...shape } = META[op].schema.shape as Record<string, z.ZodType>
    void _op
    return { description: s(DOCS[op].zh, DOCS[op].en), inputSchema: z.object({ ...shape, after: AFTER }) }
  }
  const ops = Object.keys(META) as FeatureOp[]
  const features = (which: FeatureOp[]) => Object.fromEntries(which.map((op) => [op, featureTool(op)]))

  return {
    set_params: {
      description: s(
        "新建、修改或删除命名参数。值可以是数字或引用其他参数的表达式（如 \"L-2*t\"）。关键尺寸都应该做成参数，特征里用参数名引用。零件用了共享参数文件（share_params）时，共享参数文件里已有的名字会写回那个文件；shared: true 把这次 set 的参数都写进共享文件。",
        "Creates, changes or deletes named parameters. A value can be a number or an expression that refers to other parameters (e.g. \"L-2*t\"). Make every key dimension a parameter and refer to it by name in features. When the part uses a shared parameter file (share_params), names already in that file are written back to it; shared: true writes all the parameters in this set into the shared file.",
      ),
      inputSchema: z.object({
        set: z.record(z.string(), Num).optional().describe(s("要新建或修改的参数", "Parameters to create or change")),
        remove: z.array(z.string()).optional().describe(s("要删除的参数名", "Names of the parameters to delete")),
        notes: z
          .record(z.string(), z.string())
          .optional()
          .describe(
            s(
              '参数说明，给学习者看：每个新参数一句短中文，说清是什么尺寸、沿哪个方向，如 { "L": "总长，沿 X", "t": "壁厚" }',
              'Parameter notes, for the learner: one short sentence per new parameter, in the learner\'s language, saying what dimension it is and along which direction, e.g. { "L": "overall length, along X", "t": "wall thickness" }',
            ),
          ),
        shared: z
          .boolean()
          .optional()
          .describe(s("写进共享参数文件（零件要先用 share_params 指定共享参数文件）", "Write into the shared parameter file (the part must first name one with share_params)")),
      }),
    },
    ...features(ops.filter((op) => !LISTED_LAST.includes(op))),
    edit_feature: {
      description: s(
        "修改已有特征的字段（只写要改的字段，嵌套对象整体替换）。修复失败的特征时优先用它，不要再加一个新特征。",
        "Changes fields of an existing feature (write only the fields to change; nested objects are replaced as a whole). Use it first to fix a failed feature; don't add another feature.",
      ),
      inputSchema: z.object({
        id: z.string(),
        changes: z
          .record(z.string(), z.unknown())
          .describe(
            s(
              "要改的字段，例如 { \"r\": 3 } 或 { \"edges\": { \"parallel\": \"Z\" } }；写 null 删掉一个字段，例如 { \"thin\": null }",
              "Fields to change, e.g. { \"r\": 3 } or { \"edges\": { \"parallel\": \"Z\" } }; null removes a field, e.g. { \"thin\": null }",
            ),
          ),
      }),
    },
    delete_feature: {
      description: s(
        "删除一个特征。如果后面有特征引用它，会报错并列出这些特征；cascade=true 时一起删除。",
        "Deletes a feature. If later features refer to it, this is an error that lists them; with cascade=true they are deleted too.",
      ),
      inputSchema: z.object({ id: z.string(), cascade: z.boolean().optional() }),
    },
    check: {
      description: s(
        "核对学习者提出的数值要求：每项由内核实际量出来，返回 ✓ / ✗，之后每次重建都会自动重算。学习者的话里有具体数值时，建模结束前必须调用一次。size 只量整个零件的外形（包围盒）；某一部分的尺寸（筋的高度、立板的厚度、孔距）用 distance 选两个面，或 thickness 选壁的一侧，选择器加 of、normal，正好选中要量的那个面。",
        "Checks the numeric requirements the learner stated: the kernel actually measures each item and returns ✓ / ✗, and re-measures it on every rebuild after that. When the learner's words contain specific numbers, you must call it once before you finish modeling. size measures only the whole part's overall size (bounding box); for the size of one portion (a rib's height, an upright's thickness, a hole spacing), use distance with two faces, or thickness with one side of the wall, adding of and normal to the selector so it selects exactly the face to measure.",
      ),
      inputSchema: z.object({
        items: z
          .array(Check)
          .max(20)
          .optional()
          .describe(s("要核对的项；期望值只写学习者给的数字，不写参数名", "Items to check; expected values are only the numbers the learner gave, never parameter names")),
        remove: z.array(z.string()).optional().describe(s("学习者不再要求的项的 id", "Ids of the items the learner no longer requires")),
      }),
    },
    inspect: {
      description: s(
        "查看当前模型：tree = 特征树和每步结果；body = 包围盒、体积、质心；faces / edges = 列出面或边（可用选择器过滤），用来确认选择器会选中什么；seams = 审查多零件或装配的接缝结构（查平口对接、止口/销孔定位、配合间隙、顶部避空和外观边）。",
        "Inspects the current model: tree = the feature tree and each step's result; body = bounding box, volume, center of mass; faces / edges = lists faces or edges (a selector can filter them), to confirm what a selector will select; seams = audits mating seams between parts or in an assembly (plain butt joints, lip/pin registration, fit clearances, axial relief and outer seam edges).",
      ),
      inputSchema: z.object({
        what: z.enum(["tree", "body", "faces", "edges", "seams"]),
        faces: FaceSelector.optional().describe(s("what=faces 时的过滤条件", "Filter for what=faces")),
        edges: EdgeSelector.optional().describe(s("what=edges 时的过滤条件", "Filter for what=edges")),
      }),
    },
    ...features(LISTED_LAST),
  }
}

const built: Partial<Record<AgentLang, ReturnType<typeof build>>> = {}

/** The modelling tools, described in `lang` (default: the agent's language now). */
export const agentTools = (lang: AgentLang = agentLang()) => (built[lang] ??= build(lang))

/** What a tool call returns to the agent. */
export type ToolOutput = {
  ok: boolean
  text: string
  /** look: PNG data URLs. Dropped from older turns before they reach the model. */
  images?: string[]
}
