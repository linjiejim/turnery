import type { Tree } from "@/studio/dsl"
import type { DisplayData } from "@/studio/kernel/build"
import type { Instance } from "./ui/parts-sidebar"
import { partExtOf, type DocState } from "./core/protocol"
import { besides, isAssembly } from "./core/sources"
import { t } from "@/lib/i18n"

const isStep = (file: string) => /\.(step|stp)$/i.test(file)

/**
 * Where a component's own file is, to open it: a part opens on its own or inside the assembly; a
 * sub-assembly opens as itself. A STEP reference or a standard part has no file of its own (`reason`).
 */
export function openTarget(doc: Pick<DocState, "path">, file: string): { path: string; nested: boolean; reason?: undefined } | { reason: string; path?: undefined; nested?: undefined } {
  if (!file) return { reason: t("标准件没有零件文件", "A standard part has no part file") }
  if (isStep(file)) return { reason: t("STEP 参考件没有零件文件", "A STEP reference has no part file") }
  return { path: besides(doc.path, file), nested: /\.(turnery|arbor)-asm\.json$/i.test(file) }
}

/** Face hashes are local to a kernel. Resolve an instance by component id in the current tree.
 * Older meshes may omit the id: only accept a single consistent origin across all its faces. */
export function assemblyInstances(display: DisplayData | null, tree: Tree, outdated?: ReadonlySet<string>): Instance[] {
  const origins = new Map<number, string>()
  for (const g of display?.groups ?? []) {
    if (g.part === undefined) continue
    const before = origins.get(g.part)
    if (before === undefined) origins.set(g.part, g.origin)
    else if (display?.provisional && before !== g.origin) origins.set(g.part, "")
  }
  const features = new Map(tree.features.map((f) => [f.id, f]))
  const names = new Set<string>()
  const duplicates = new Set<string>()
  if (display?.provisional) {
    for (const p of display.parts ?? []) {
      if (names.has(p.name)) duplicates.add(p.name)
      names.add(p.name)
    }
  }
  return (display?.parts ?? []).map((p, index) => {
    const origin = origins.get(index)
    const id = p.component ?? origin ?? ""
    const feature = features.get(id)
    const component = feature?.op === "component" ? feature : null
    const ambiguous = display?.provisional && (!component || component.hidden || !origin || id !== origin || duplicates.has(p.name))
    const file = !ambiguous && !component?.standard ? component?.file ?? "" : ""
    const layered = !!file && !isStep(file)
    return { name: p.name, index, id: ambiguous ? "" : id, file, look: p.look, here: p.here, under: p.under, whole: p.whole, ...(file && outdated?.has(file) ? { outdated: true } : {}), own: layered && !isAssembly(file), layered }
  })
}

/** Until the assembly is exact, only open standalone native parts. */
export function previewBlock(p: Instance) {
  if (!p.id || (p.file && !isStep(p.file) && !partExtOf(p.file))) return t("等待装配就绪", "Wait for the assembly to finish loading")
  return null
}
