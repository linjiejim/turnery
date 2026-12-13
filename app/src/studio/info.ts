// What a part is, as opposed to its shape: a part number, material, supplier. Saved in the part or
// assembly file (and on a component, for bought-in parts that have no file of their own), listed in the
// BOM, searched by the component library. Never part of a cache key: editing it rebuilds nothing.
import { z } from "zod"
import { ta } from "../lib/agent-lang"
import { withoutLooks } from "./appearance"

const Line = z.string().optional()

// Field names say what they are; descriptions would repeat in every tool that carries a tree (the agent's
// tool list has a size budget, agent-budget.test.ts).
export const PartInfo = z
  .object({
    title: Line,
    partNumber: Line,
    material: Line,
    supplier: Line,
    category: Line,
    tags: z.array(z.string()).optional(),
    description: z.string().optional(),
  })
  .describe(ta("零件信息（料号、材料、供应商…），不影响形状", "Part info (part number, material, supplier…); never changes the shape"))
export type PartInfo = z.infer<typeof PartInfo>

/**
 * set_info's input as the tool lists it: a loose map, since seven nullable fields would be listed again in
 * every tool list (agent-budget.test.ts). The engine checks it with `InfoPatch`.
 */
export const InfoInput = z.record(z.string(), z.union([z.string(), z.array(z.string()), z.null()]))

/** The fields to change; null removes one. Unknown names are refused, so a typo doesn't pass silently. */
export const InfoPatch = z.strictObject({
  title: z.string().nullable().optional(),
  partNumber: z.string().nullable().optional(),
  material: z.string().nullable().optional(),
  supplier: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  tags: z.array(z.string()).nullable().optional(),
  description: z.string().nullable().optional(),
})

export const INFO_FIELDS = ["title", "partNumber", "material", "supplier", "category", "tags", "description"] as const

/** A change of info: a field left out stays, null clears it (set_info). */
export type InfoChange = { [K in keyof PartInfo]?: PartInfo[K] | null }

/** Fields that carry something: blank text and empty lists count as not set. */
function clean(info: PartInfo | undefined): PartInfo | undefined {
  if (!info) return undefined
  const out: PartInfo = {}
  for (const k of INFO_FIELDS) {
    const v = info[k]
    if (k === "tags") {
      const tags = ((v as string[] | undefined) ?? []).map((s) => s.trim()).filter(Boolean)
      if (tags.length) out.tags = [...new Set(tags)]
    } else if (typeof v === "string" && v.trim()) out[k] = v.trim()
  }
  return Object.keys(out).length ? out : undefined
}

/** Field names in the agent's language (a function: the language is settled after this module may load). */
const NAMES: Record<(typeof INFO_FIELDS)[number], () => string> = {
  title: () => ta("名称", "title"),
  partNumber: () => ta("料号", "part number"),
  material: () => ta("材料", "material"),
  supplier: () => ta("供应商", "supplier"),
  category: () => ta("分类", "category"),
  tags: () => ta("标签", "tags"),
  description: () => ta("说明", "description"),
}

/** `cur` with `change` applied (undefined: nothing left set). */
export function applyInfo(cur: PartInfo | undefined, change: InfoChange): PartInfo | undefined {
  const next: Record<string, unknown> = { ...cur }
  for (const k of INFO_FIELDS) {
    const v = change[k]
    if (v === undefined) continue
    if (v === null) delete next[k]
    else next[k] = v
  }
  return clean(next as PartInfo)
}

export const hasInfo = (info: PartInfo | undefined) => clean(info) !== undefined

/** Without the info: what a part's shape depends on. Also drops it from every component in the tree. */
export function withoutInfo<T extends { features: unknown[] }>(tree: T): T {
  const { info: _i, ...rest } = tree as T & { info?: unknown }
  void _i
  return {
    ...rest,
    features: tree.features.map((f) => {
      if (!f || typeof f !== "object" || (f as { op?: string }).op !== "component" || !("info" in f)) return f
      const { info: _c, ...plain } = f as Record<string, unknown>
      void _c
      return plain
    }),
  } as T
}

/** The tree as far as building goes: no looks, no info. Keys that decide when to rebuild use this. */
export const geometryOnly = <T extends { appearance?: unknown; features: unknown[] }>(tree: T): T => withoutInfo(withoutLooks(tree))

/** Same shape: the trees differ at most in looks or info. */
export const sameShape = (a: { appearance?: unknown; features: unknown[] }, b: { appearance?: unknown; features: unknown[] }) => JSON.stringify(geometryOnly(a)) === JSON.stringify(geometryOnly(b))

type WithInfo = { info?: PartInfo; features: { id: string; op: string; info?: PartInfo }[] }

/**
 * `next` (a whole tree somebody wrote: set_tree, the window's form) with the info `prev` had where `next` says
 * nothing about it: the tree's own, and each component's by id. Info is changed with set_info, so a tree
 * that is only about shapes doesn't wipe it.
 */
export function keepInfo<T extends WithInfo>(prev: WithInfo, next: T): T {
  const was = new Map(prev.features.filter((f) => f.op === "component" && f.info).map((f) => [f.id, f.info]))
  const features = next.features.map((f) => (f.op === "component" && f.info === undefined && was.has(f.id) ? { ...f, info: was.get(f.id) } : f))
  const own = next.info === undefined && prev.info ? { info: prev.info } : {}
  if (!Object.keys(own).length && features.every((f, i) => f === next.features[i])) return next
  return { ...next, ...own, features }
}

/** 「料号 A-1、材料 PLA」: the fields that are set, for messages and the activity list. */
export function infoText(info: PartInfo | undefined): string {
  const i = clean(info)
  if (!i) return ""
  return INFO_FIELDS.filter((k) => i[k] !== undefined).map((k) => `${NAMES[k]()} ${k === "tags" ? i.tags!.join("/") : i[k]}`).join(ta("、", ", "))
}

/** The info a change touches, for a summary: 「料号、材料」. */
export function infoFieldsOf(change: InfoChange): string {
  return INFO_FIELDS.filter((k) => change[k] !== undefined).map((k) => NAMES[k]()).join(ta("、", ", "))
}

/** The BOM's three columns: a component's own info over its file's, field by field. */
export const mergedInfo = (file: PartInfo | undefined, here: PartInfo | undefined): PartInfo | undefined => clean({ ...file, ...clean(here) })

/** `o` with its info set to `info`, or without the key when there is none. */
export function withInfo<T extends object>(o: T, info: PartInfo | undefined): T {
  const { info: _i, ...rest } = o as T & { info?: unknown }
  void _i
  return (info ? { ...rest, info } : rest) as T
}
