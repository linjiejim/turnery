import type { Tree } from "../dsl"
import { namesIn, resolveParams, type Scope } from "../expr"
import { geometryOnly } from "../info"

/**
 * Every number in the DSL is a literal or a complete expression. Walk nested
 * selectors, paths and arrays too. A name or label that happens to parse as
 * an expression can only add dependencies. Resolved values include transitive
 * dependencies (changing pitch also changes a radius defined in terms of it).
 */
export function inputsOf(value: unknown, scope: Scope) {
  const found = new Map<string, number>()
  function visit(x: unknown) {
    if (Array.isArray(x)) x.forEach(visit)
    else if (x && typeof x === "object") Object.values(x).forEach(visit)
    else if (typeof x === "string") {
      if (Object.hasOwn(scope, x)) found.set(x, scope[x])
      else if (/[+\-*/^()"',]/.test(x) || x.trim() !== x) {
        try {
          for (const name of namesIn(x)) if (Object.hasOwn(scope, name)) found.set(name, scope[name])
        } catch {
          /* A label or malformed expression cannot evaluate against any scope. */
        }
      }
    }
  }
  visit(value)
  return Object.fromEntries(found)
}

/** Only component construction may ignore unused parameters. The editor still
 * sees every parameter, and validation and previews keep their full keys. */
export function componentGeometry(tree: Tree) {
  const geometry = geometryOnly(tree)
  if (!geometry.features.length) return geometry
  try {
    return { ...geometry, params: inputsOf(geometry.features, resolveParams(tree.params)) }
  } catch {
    return geometry
  }
}
