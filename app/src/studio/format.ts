// Which revision of the file format a part or assembly file needs, so a Turnery that is too old says so
// instead of failing on the schema, or worse, reading the file, dropping what it doesn't know and
// saving it back without it. docs/dev/file-format.md says how to add to the format.
//
// - Everything the format had when this was introduced is revision 1 (format-baseline.json lists it,
//   path by path). Every op, field and option added after it goes into SINCE with a new revision and
//   the first release that reads it; format.test.ts fails while something new is missing there.
// - A file using only revision-1 things carries no header and opens in any version. A file using
//   something newer is saved with `"turnery": { "format": n, "app": "x.y.z" }` at the top, and a
//   version that only reads up to n − 1 refuses it with a message naming x.y.z, and never writes it.
import { z } from "zod"
import { ta } from "../lib/agent-lang"
import { EdgeSelector, FaceSelector, PlaneRef, Tree } from "./dsl"
import { PartInfo } from "./info"

/**
 * Path (as `shapePaths` names it) → the format revision that added it and the first release that reads it.
 * One table for the whole format rather than a part of each feature's folder: paths also name selectors,
 * checks and the tree's own fields, and one revision usually adds to several of them.
 */
export const SINCE: Record<string, { rev: number; app: string }> = {
  "checks[]<kind=bed>.fits": { rev: 2, app: "0.22.0" },
  // Part info (info.ts): a part number, material, supplier on a part, an assembly or a component.
  info: { rev: 3, app: "0.23.0" },
  "features[]<op=component>.info": { rev: 3, app: "0.23.0" },
  ...Object.fromEntries(["title", "partNumber", "material", "supplier", "category", "tags", "description"].map((k) => [`#PartInfo.${k}`, { rev: 3, app: "0.23.0" }])),
}

/** The newest revision this build reads and writes. */
export const FORMAT = Math.max(1, ...Object.values(SINCE).map((s) => s.rev))

/** The header's key at the top of a file. */
export const HEADER = "turnery"

export type FormatHeader = { format: number; app?: string }

type Json = Record<string, unknown>
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v)

/** The header of a parsed file, if it has one. */
export function headerOf(raw: unknown): FormatHeader | null {
  const h = isObject(raw) ? raw[HEADER] : undefined
  if (!isObject(h)) return null
  const format = typeof h.format === "number" && Number.isInteger(h.format) && h.format >= 1 ? h.format : null
  if (format === null) return null
  return { format, ...(typeof h.app === "string" && /^\d+\.\d+\.\d+$/.test(h.app) ? { app: h.app } : {}) }
}

/**
 * Why this build can't read the file (it needs a newer format), or null when it can. Said to whoever
 * opened it: the person in the window or the agent.
 */
export function newerFormat(raw: unknown): string | null {
  const h = headerOf(raw)
  if (!h || h.format <= FORMAT) return null
  const app = h.app ?? ta("更新的版本", "a newer version")
  return ta(
    `这个文件要 Turnery ${app} 或更新的版本才能打开（文件格式第 ${h.format} 版，这个版本只认到第 ${FORMAT} 版）。更新 Turnery 后再打开；网页工作台 turnery.linjiejim.com/studio 总是最新版。这个版本不会改动这个文件。`,
    `This file needs Turnery ${app} or later (file format ${h.format}; this version reads up to ${FORMAT}). Update Turnery and open it again; the web workbench at turnery.linjiejim.com/studio is always the latest. This version leaves the file as it is.`,
  )
}

/** The file without its header, for the schema (which doesn't know it). */
export function withoutHeader(raw: unknown): unknown {
  if (!isObject(raw) || !(HEADER in raw)) return raw
  const { [HEADER]: _h, ...rest } = raw
  void _h
  return rest
}

// ---------------------------------------------------------------- paths

/**
 * Every place a file can say something, named like `features[]<op=extrude>.distance` (a field),
 * `features[]<op=thread>` (a kind of feature) or `features[]<op=import>.mode=cut` (an option).
 * A selector is described once, under its own name (`#FaceSelector.normal`), wherever it is used.
 */
export function shapePaths(schema: unknown): string[] {
  const out = new Set<string>()
  walkShape(schema, "", out, { defs: defsOf(schema), seen: new Set() })
  return [...out].sort()
}

/** The paths a parsed file uses (the same names as `shapePaths`). */
export function usedPaths(schema: unknown, value: unknown): string[] {
  const out = new Set<string>()
  walkValue(schema, value, "", out, defsOf(schema))
  return [...out].sort()
}

type Defs = Record<string, unknown>
const defsOf = (schema: unknown): Defs => (isObject(schema) && isObject(schema.$defs) ? schema.$defs : {})
const refName = (node: Json) => (typeof node.$ref === "string" ? node.$ref.replace(/^#\/\$defs\//, "") : null)

const join = (path: string, key: string) => (path ? `${path}.${key}` : key)

/** The property every branch of a union fixes to a constant (`op`, `type`, `kind`), if there is one. */
function discriminator(branches: unknown[]): string | null {
  const first = branches[0]
  if (!isObject(first) || !isObject(first.properties)) return null
  for (const key of Object.keys(first.properties)) {
    if (branches.every((b) => isObject(b) && isObject(b.properties) && isObject(b.properties[key]) && (b.properties[key] as Json).const !== undefined)) return key
  }
  return null
}

const constOf = (branch: Json, key: string) => String(((branch.properties as Json)[key] as Json).const)

function walkShape(node: unknown, path: string, out: Set<string>, ctx: { defs: Defs; seen: Set<string> }) {
  if (!isObject(node)) return
  const ref = refName(node)
  if (ref !== null) {
    if (ctx.seen.has(ref)) return
    ctx.seen.add(ref)
    walkShape(ctx.defs[ref], `#${ref}`, out, ctx)
    return
  }
  const branches = (node.oneOf ?? node.anyOf) as unknown[] | undefined
  if (Array.isArray(branches)) {
    const d = discriminator(branches)
    for (const b of branches) {
      if (d && isObject(b)) {
        const label = `${path}<${d}=${constOf(b, d)}>`
        out.add(label)
        walkShape(b, label, out, ctx)
      } else walkShape(b, path, out, ctx)
    }
  }
  if (Array.isArray(node.enum)) for (const v of node.enum) out.add(`${path}=${String(v)}`)
  if (node.const !== undefined && path && !path.endsWith(">")) out.add(`${path}=${String(node.const)}`)
  if (isObject(node.properties)) {
    for (const [k, child] of Object.entries(node.properties)) {
      out.add(join(path, k))
      walkShape(child, join(path, k), out, ctx)
    }
  }
  if (isObject(node.additionalProperties)) walkShape(node.additionalProperties, `${path}{}`, out, ctx)
  if (Array.isArray(node.prefixItems)) node.prefixItems.forEach((item, i) => walkShape(item, `${path}[${i}]`, out, ctx))
  if (Array.isArray(node.items)) node.items.forEach((item, i) => walkShape(item, `${path}[${i}]`, out, ctx))
  else if (isObject(node.items)) walkShape(node.items, `${path}[]`, out, ctx)
}

const typeOf = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : Number.isInteger(v) ? "integer" : typeof v)
const fits = (branch: unknown, v: unknown) => {
  if (!isObject(branch) || branch.type === undefined) return true
  const types = Array.isArray(branch.type) ? branch.type : [branch.type]
  const t = typeOf(v)
  return types.includes(t) || (t === "integer" && types.includes("number"))
}

function walkValue(node: unknown, value: unknown, path: string, out: Set<string>, defs: Defs) {
  if (!isObject(node) || value === undefined) return
  const ref = refName(node)
  if (ref !== null) return walkValue(defs[ref], value, `#${ref}`, out, defs)
  const branches = (node.oneOf ?? node.anyOf) as unknown[] | undefined
  if (Array.isArray(branches)) {
    const d = discriminator(branches)
    if (d) {
      const tag = isObject(value) ? value[d] : undefined
      const b = branches.find((x) => isObject(x) && constOf(x, d) === String(tag))
      if (isObject(b)) {
        const label = `${path}<${d}=${constOf(b, d)}>`
        out.add(label)
        walkValue(b, value, label, out, defs)
      }
    } else for (const b of branches) if (fits(b, value)) walkValue(b, value, path, out, defs)
  }
  if (Array.isArray(node.enum) && node.enum.includes(value as never)) out.add(`${path}=${String(value)}`)
  if (node.const !== undefined && node.const === value && path && !path.endsWith(">")) out.add(`${path}=${String(value)}`)
  if (isObject(value) && (isObject(node.properties) || isObject(node.additionalProperties))) {
    const props = isObject(node.properties) ? node.properties : {}
    for (const [k, v] of Object.entries(value)) {
      if (k in props) {
        out.add(join(path, k))
        walkValue(props[k], v, join(path, k), out, defs)
      } else if (isObject(node.additionalProperties)) walkValue(node.additionalProperties, v, `${path}{}`, out, defs)
    }
  }
  if (Array.isArray(value)) {
    const tuple = Array.isArray(node.prefixItems) ? node.prefixItems : Array.isArray(node.items) ? node.items : null
    if (tuple) value.forEach((v, i) => walkValue(tuple[i], v, `${path}[${i}]`, out, defs))
    else if (isObject(node.items)) for (const v of value) walkValue(node.items, v, `${path}[]`, out, defs)
  }
}

// ---------------------------------------------------------------- writing

let treeSchema: unknown = null
/**
 * The part and assembly schema as JSON Schema: the map `shapePaths` and `usedPaths` walk. The selectors
 * go under `$defs`, so a field added to one is one new path, not one per place a selector is used.
 */
export function treeJsonSchema() {
  if (!treeSchema) {
    const shared = z.registry<{ id: string }>()
    shared.add(PlaneRef, { id: "PlaneRef" }).add(EdgeSelector, { id: "EdgeSelector" }).add(FaceSelector, { id: "FaceSelector" }).add(PartInfo, { id: "PartInfo" })
    treeSchema = z.toJSONSchema(Tree, { io: "input", unrepresentable: "any", metadata: shared })
  }
  return treeSchema
}

/** The header a file with this tree needs: null while it uses only revision-1 things. */
export function headerFor(tree: Tree, since = SINCE): FormatHeader | null {
  if (!Object.keys(since).length) return null
  let best: { rev: number; app: string } | null = null
  for (const p of usedPaths(treeJsonSchema(), tree)) {
    const s = since[p]
    if (s && (!best || s.rev > best.rev)) best = s
  }
  return best && best.rev > 1 ? { format: best.rev, app: best.app } : null
}

/** A part or assembly file's text, with the header when it needs one. */
export function treeFileText(tree: Tree) {
  const header = headerFor(tree)
  return `${JSON.stringify(header ? { [HEADER]: header, ...tree } : tree, null, 2)}\n`
}
