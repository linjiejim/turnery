// What the engine says about saved versions: the line a version is saved under, how a version differs
// from the model now, and which files a version's model needs. Pure: no files, no clock.
import { displayName, type Feature, type Tree } from "../../studio/dsl"
import { ta } from "../../lib/agent-lang"
import { besides } from "./sources"

/** A version's line stays about this long; what doesn't fit is counted instead. */
export const MESSAGE_LIMIT = 200

/**
 * One line from what changed since the last version: per file, 「fan：参数 W 40 → 45；加了圆角1」, the files
 * after one another. Over the limit: the first ones, then 「等 N 处」 for the rest.
 */
export function versionMessage(changes: Map<string, string[]>, limit = MESSAGE_LIMIT): string {
  const sep = ta("；", "; ")
  const items = [...changes].map(([name, list]) => `${name}${ta("：", ": ")}${[...new Set(list)].join(sep)}`)
  const all = items.join(sep)
  if (all.length <= limit) return all
  const kept: string[] = []
  let length = 0
  for (const item of items) {
    if (length + item.length > limit && kept.length) break
    kept.push(item.length > limit ? `${item.slice(0, limit - 1)}…` : item)
    length += item.length + sep.length
  }
  const left = items.length - kept.length
  return left > 0 ? ta(`${kept.join(sep)}${sep}等 ${left} 处`, `${kept.join(sep)}${sep}and ${left} more`) : kept.join(sep)
}

const keysOf = (a: Feature, b: Feature) => {
  const out: string[] = []
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (JSON.stringify((a as Record<string, unknown>)[k]) !== JSON.stringify((b as Record<string, unknown>)[k])) out.push(k)
  }
  return out
}

/** Parameter by parameter, how two tables differ; `shared`: they are a shared parameter file's. */
export function paramsDiff(then: Record<string, number | string>, now: Record<string, number | string>, shared = false): string[] {
  const out: string[] = []
  for (const k of new Set([...Object.keys(then), ...Object.keys(now)])) {
    const a = then[k]
    const b = now[k]
    if (a === b) continue
    const zh = shared ? "共享参数" : "参数"
    const en = shared ? "shared parameter" : "parameter"
    if (a === undefined) out.push(ta(`${zh} ${k}：那一版没有，现在是 ${b}`, `${en} ${k}: not in that version, now ${b}`))
    else if (b === undefined) out.push(ta(`${zh} ${k}：那一版是 ${a}，现在没有了`, `${en} ${k}: ${a} in that version, gone now`))
    else out.push(ta(`${zh} ${k}：那一版 ${a}，现在 ${b}`, `${en} ${k}: ${a} in that version, ${b} now`))
  }
  return out
}

/**
 * How the model of a version differs from the one now, as a list: parameters, then steps (matched by
 * id, named by their names). Faces aren't compared: they can't be matched across two builds.
 */
export function versionDiff(then: Tree, now: Tree): string[] {
  const out = paramsDiff(then.params, now.params)
  const was = new Map(then.features.map((f) => [f.id, f]))
  const is = new Map(now.features.map((f) => [f.id, f]))
  for (const f of then.features) {
    if (!is.has(f.id)) out.push(ta(`「${displayName(then, f)}」（${f.id}）：现在没有了`, `“${displayName(then, f)}” (${f.id}): gone now`))
  }
  for (const f of now.features) {
    const old = was.get(f.id)
    if (!old) out.push(ta(`「${displayName(now, f)}」（${f.id}）：那一版没有`, `“${displayName(now, f)}” (${f.id}): not in that version`))
    else {
      const keys = keysOf(old, f).filter((k) => k !== "intent")
      if (keys.length) out.push(ta(`「${displayName(now, f)}」（${f.id}）的 ${keys.join("、")} 不同`, `${keys.join(", ")} of “${displayName(now, f)}” (${f.id}) differ`))
    }
  }
  const order = (t: Tree, other: Map<string, Feature>) => t.features.map((f) => f.id).filter((id) => other.has(id))
  if (order(then, is).join() !== order(now, was).join()) out.push(ta("步骤的顺序不同", "the order of the steps differs"))
  return out
}

/** The files a model reads, as absolute paths: its shared parameters, the parts it places, the files it imports. */
export function dependencies(tree: Tree, own: string): string[] {
  const out = new Set<string>()
  if (tree.uses) out.add(besides(own, tree.uses))
  for (const f of tree.features) {
    const file = (f as { file?: unknown }).file
    if ((f.op === "component" || f.op === "import") && typeof file === "string" && file.trim()) out.add(besides(own, file))
  }
  return [...out]
}
