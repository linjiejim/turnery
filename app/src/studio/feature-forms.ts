import { t } from "../lib/i18n"
import { letteringTail } from "./apply"
import { Feature, type FeatureOp, type Tree } from "./dsl"
import { freeSketch, sketchesBefore, solidBefore, toolsBefore } from "./features/form"
import { UI, type FormOp, type OpForm } from "./features/ui"
import type { BuildReport } from "./kernel/build"

/**
 * Making a feature by hand: which features the form covers, what 「＋」 offers, where a new one goes,
 * what it starts as, and what it still lacks. Each kind's part is its `form` in features/<op>/ui.ts;
 * the form itself is ui/feature-form.tsx, its fields features/<op>/form.tsx.
 */

export { clean, getIn, numText, parseNum, PLANE_FIELDS, setIn, SHAPE_FIELDS, solidBefore, type FormShape } from "./features/form"
export type { FormOp } from "./features/ui"

const formOf = (op: FormOp): OpForm => UI[op].form

/** Features the form makes and edits. The rest (sweep, rib, thread, split, import, component) only show their dimensions. */
export const FORM_OPS = (Object.keys(UI) as FeatureOp[]).filter((op): op is FormOp => "form" in UI[op])
export const hasForm = (op: FeatureOp): op is FormOp => (FORM_OPS as readonly string[]).includes(op)

/**
 * The fields each form edits, besides id / name / intent. Others a feature carries (an agent's `until`,
 * `thin`, `onto`…) are kept as they are.
 */
export const FORM_FIELDS = Object.fromEntries(FORM_OPS.map((op) => [op, formOf(op).fields])) as Record<FormOp, readonly string[]>

/** A feature being made: not every required field there yet (a fillet before its edges are picked). */
export type Draft = { id: string; op: FormOp } & Record<string, unknown>

export type MenuItem = { key: string; op: FormOp; label: string; preset?: Record<string, unknown> }
export type MenuGroup = { label: string; items: MenuItem[] }

/** 「＋」: by what the step does, each group in the order the lessons teach them. */
export const menuGroups = (): MenuGroup[] => [
  { label: t("草图", "Sketch"), items: [{ key: "sketch", op: "sketch", label: t("草图", "Sketch") }] },
  {
    label: t("加料", "Add material"),
    items: [
      { key: "extrude", op: "extrude", label: t("拉伸", "Extrude") },
      { key: "revolve", op: "revolve", label: t("旋转", "Revolve") },
      { key: "loft", op: "loft", label: t("放样", "Loft") },
    ],
  },
  {
    label: t("切除", "Remove material"),
    items: [
      { key: "cut", op: "extrude", label: t("拉伸切除", "Extruded cut"), preset: { mode: "cut", through: true } },
      { key: "hole", op: "hole", label: t("孔", "Hole") },
    ],
  },
  {
    label: t("修饰", "Finish"),
    items: [
      { key: "fillet", op: "fillet", label: t("圆角", "Fillet") },
      { key: "chamfer", op: "chamfer", label: t("倒角", "Chamfer") },
      { key: "shell", op: "shell", label: t("抽壳", "Shell") },
      { key: "draft", op: "draft", label: t("拔模", "Draft") },
    ],
  },
  {
    label: t("复制", "Copy"),
    items: [
      { key: "linear_pattern", op: "linear_pattern", label: t("线性阵列", "Linear pattern") },
      { key: "circular_pattern", op: "circular_pattern", label: t("圆周阵列", "Circular pattern") },
      { key: "mirror", op: "mirror", label: t("镜像", "Mirror") },
    ],
  },
]

/**
 * Where a new feature goes: right after `after` (the step rolled back to), else at the end, before the
 * lettering there (`applyEdit` puts it there too: text has thousands of edges, so it stays last).
 */
export function insertAt(tree: Tree, after: string | null): number {
  const i = after ? tree.features.findIndex((f) => f.id === after) : -1
  return i >= 0 ? i + 1 : letteringTail(tree)
}

/** Why this can't be made here yet, or null: what its kind `needs` before it. */
export function whyNot(tree: Tree, report: BuildReport | null, op: FormOp, at: number): string | null {
  const needs = formOf(op).needs
  if (needs === "nothing") return null
  if (needs === "free sketch") {
    if (!sketchesBefore(tree, at).length) return t("先画一个草图", "Draw a sketch first")
    return freeSketch(tree, at, true) ? null : t("先画一个新草图（前面的都用过了）", "Draw a new sketch first (the ones before are used)")
  }
  if (needs === "two sketches") return sketchesBefore(tree, at).length >= 2 ? null : t("至少要两个草图", "Needs at least two sketches")
  if (!solidBefore(tree, report, at)) return t("还没有实体", "There’s no solid yet")
  if (needs === "solid and tool" && !toolsBefore(tree, at).length) return t("先做一个加料、切除或孔", "Add material, a cut or a hole first")
  return null
}

/** The first id of its kind not taken: fillet1, fillet2… (a cut: cut1). */
export function nextId(tree: Tree, op: FormOp, preset?: Record<string, unknown>): string {
  const base = formOf(op).idBase(preset)
  const taken = new Set(tree.features.map((f) => f.id))
  let n = 1
  while (taken.has(`${base}${n}`)) n++
  return `${base}${n}`
}

/** What a new feature starts as: built straight away where it can be (selections excepted). */
export function startDraft(tree: Tree, report: BuildReport | null, item: MenuItem, at: number): Draft {
  const id = nextId(tree, item.op, item.preset)
  const solid = solidBefore(tree, report, at)
  const last = toolsBefore(tree, at).at(-1)?.id
  const base = { id, op: item.op }
  return { ...base, ...formOf(item.op).start({ tree, report, at, solid, last, preset: item.preset }) }
}

/** What the draft still lacks before it can go into the tree, in words; null when it's complete. */
export function missing(d: Draft): string | null {
  const own = formOf(d.op).missing?.(d)
  if (own) return own
  const parsed = Feature.safeParse(d)
  if (!parsed.success) return parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")
  return null
}
