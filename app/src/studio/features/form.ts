// What the features' forms (features/<op>/ui.ts, form.tsx) share: where a new feature stands in the tree
// (what's before it), and reading and writing a draft's fields. feature-forms.ts puts them together.
import { t } from "../../lib/i18n"
import { referencesOf } from "../apply"
import { TOOL_OPS, type Tree } from "../dsl"
import type { BuildReport } from "../kernel/build"

/** The fields of a sketch plane the form edits. */
export const PLANE_FIELDS = ["plane", "offset", "face", "tilt"] as const
/** Sketch shapes the form edits, with their fields. A polyline only with plain corners. */
export const SHAPE_FIELDS = {
  rect: ["w", "h", "center", "r", "cut"],
  circle: ["d", "center", "cut"],
  polygon: ["sides", "d", "center", "rotate", "cut"],
  slot: ["length", "width", "center", "angle", "cut"],
  text: ["text", "size", "center", "angle", "cut"],
  polyline: ["points", "cut"],
} as const
export type FormShape = keyof typeof SHAPE_FIELDS

/** A feature being made, as a form holds it: not every required field there yet (a fillet before its edges are picked). */
export type FormDraft = Record<string, unknown>

/** Where a new feature goes (`at`, its index in the tree) and what the tree and its last build hold before it. */
export type FormPlace = { tree: Tree; report: BuildReport | null; at: number }

/** Some feature before `at` built a solid. */
export function solidBefore(tree: Tree, report: BuildReport | null, at: number): boolean {
  return tree.features.slice(0, at).some((f, i) => f.op !== "sketch" && !f.suppressed && report?.features[i]?.state === "ok")
}

export const sketchesBefore = (tree: Tree, at: number) => tree.features.slice(0, at).filter((f) => f.op === "sketch")
export const toolsBefore = (tree: Tree, at: number) => tree.features.slice(0, at).filter((f) => TOOL_OPS.includes(f.op))

/** The latest sketch before `at` nothing uses yet; else (unless `strict`) the latest sketch. */
export function freeSketch(tree: Tree, at: number, strict = false): string | undefined {
  const used = new Set(tree.features.flatMap((f) => (f.op === "sketch" ? [] : referencesOf(f))))
  const sketches = sketchesBefore(tree, at)
  const free = [...sketches].reverse().find((s) => !used.has(s.id))?.id
  return strict ? free : (free ?? sketches.at(-1)?.id)
}

/** The top face: where a new sketch, hole or shell opening starts on a solid. */
export const TOP = { normal: "+Z", extreme: "+Z" } as const

/** Is this field of the draft still empty (missing, or an empty list)? */
export const lacks = (d: FormDraft, k: string) => d[k] === undefined || (Array.isArray(d[k]) && !(d[k] as unknown[]).length)

/** A typed number field: a plain number stays a number, anything else is an expression; empty = left out. */
export function parseNum(text: string): number | string | undefined {
  const s = text.trim()
  if (!s) return undefined
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(s) ? Number(s) : s
}

export const numText = (v: unknown) => (v === undefined || v === null ? "" : String(v))

/** Remove the keys whose value is undefined (an emptied optional field), all the way down. */
export function clean<T>(v: T): T {
  if (Array.isArray(v)) return v.map(clean) as T
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (x === undefined ? [] : [[k, clean(x)]]))) as T
  return v
}

/** Set `path` in a copy of `obj` (undefined removes it). */
export function setIn<T extends Record<string, unknown>>(obj: T, path: (string | number)[], value: unknown): T {
  if (!path.length) return value as T
  const [k, ...rest] = path
  const copy: Record<string | number, unknown> = Array.isArray(obj) ? ([...obj] as unknown as Record<number, unknown>) : { ...obj }
  const child = copy[k]
  copy[k] = rest.length ? setIn((child && typeof child === "object" ? child : typeof rest[0] === "number" ? [] : {}) as Record<string, unknown>, rest, value) : value
  if (copy[k] === undefined && !Array.isArray(copy)) delete copy[k]
  return copy as T
}

export const getIn = (obj: unknown, path: (string | number)[]): unknown => path.reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string | number, unknown>)[k] : undefined), obj)

/** Add material or cut: the choice the extrude, revolve and loft forms offer. */
export const MODE = () => [
  { value: "add", label: t("加料", "Add") },
  { value: "cut", label: t("切除", "Cut") },
]

/** Several fields set at once (each a path and its value). */
export function setMany(set: (path: (string | number)[], value: unknown) => void, changes: [(string | number)[], unknown][]) {
  for (const [p, v] of changes) set(p, v)
}
