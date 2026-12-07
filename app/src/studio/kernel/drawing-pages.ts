// An assembly's drawing pages after its first: one per component file, each drawn from its file as if it
// were open (built again in a kernel of its own), the last few kept.
import { componentName, EMPTY_TREE, type Tree } from "../dsl"
import { ta } from "../../lib/agent-lang"
import { buildComponent, componentKey } from "./assembly"
import { boundsOf } from "./body"
import { assemblyDisplay } from "./component-display"
import { DrawingJob, MESH_DRAWING_TRIANGLES, type DrawingData, type DrawingPage, type ViewName } from "./drawing"
import { suppressedOf } from "./suppressed"
import { compoundOf } from "./topo"
import type { ComponentSource, Part, SubKernel } from "./types"
import type { V3 } from "./vec"

/** Between the files of a page's id: a part inside a sub-assembly is reached through it. */
export const PAGE_SEP = "\n"
const isAssemblyFile = (file: string) => /\.(turnery|arbor)-asm\.json$/i.test(file)
const sourcesOf = (list: ComponentSource[] = []) => new Map(list.map((c) => [c.file, { source: c, key: componentKey(c) }]))

/**
 * An assembly's pages after its first: one per distinct component file (the same content placed from
 * two folders is one), sub-assemblies' parts too, in the order they first come. `parts`: what the
 * assembly placed (copies made by a mate onto several faces count); inside a sub-assembly each
 * feature counts once per copy of the sub-assembly.
 */
export function drawingPages(tree: Tree, components: Map<string, { source: ComponentSource; key: string }>, parts: Part[]): DrawingPage[] {
  const pages = new Map<string, DrawingPage>()
  const walk = (t: Tree, comps: Map<string, { source: ComponentSource; key: string }>, path: string[], times: number, placed: Part[] | null) => {
    // Inside a sub-assembly (nothing placed to count): a suppressed component, or one under a suppressed step, isn't in it.
    const off = placed ? null : suppressedOf(t)
    for (const f of t.features) {
      if (f.op !== "component" || !f.file || off?.has(f.id)) continue
      const got = comps.get(f.file)
      if (!got || got.source.error) continue
      const copies = placed ? new Set(placed.filter((p) => p.component === f.id).map((p) => p.explodeHint?.group ?? f.id)).size : 1
      if (!copies) continue
      const kind = got.source.bytes !== undefined ? "step" : isAssemblyFile(f.file) ? "assembly" : "part"
      const page = pages.get(got.key)
      if (page) page.count += copies * times
      else pages.set(got.key, { id: [...path, f.file].join(PAGE_SEP), name: componentName(f), count: copies * times, kind })
      if (kind === "assembly" && got.source.tree) walk(got.source.tree, sourcesOf(got.source.components), [...path, f.file], copies * times, null)
    }
  }
  walk(tree, components, [], 1, parts)
  return [...pages.values()]
}

/** Component pages being drawn, by content: each holds the kernel its part was built in. */
export type Pages = Map<string, { job: DrawingJob | null; dispose: () => void }>
const MAX_PAGES = 4

/**
 * A component's page: the drawing of its file as if it were open, its own dimensions with it (built
 * again in a kernel of its own: a component's build keeps only its shape). A STEP file's: its views
 * and overall size.
 */
export function pageDrawing(pages: Pages, components: Map<string, { source: ComponentSource; key: string }>, path: string[], names: ViewName[], newKernel: () => SubKernel): DrawingData | null {
  let comps = components
  let got: { source: ComponentSource; key: string } | undefined
  for (const file of path) {
    got = comps.get(file)
    if (!got) return null
    comps = sourcesOf(got.source.components)
  }
  if (!got || got.source.error) return null
  const { source, key } = got
  let page = pages.get(key)
  if (page) {
    pages.delete(key)
    pages.set(key, page)
  } else {
    page = source.bytes !== undefined ? stepPage(source, newKernel) : partPage(source, newKernel)
    pages.set(key, page)
    for (const [k, p] of pages) {
      if (pages.size <= MAX_PAGES) break
      p.dispose()
      pages.delete(k)
    }
  }
  return page.job?.data(names) ?? null
}

function partPage(source: ComponentSource, newKernel: () => SubKernel): { job: DrawingJob | null; dispose: () => void } {
  const sub = newKernel()
  try {
    sub.setAssets(source.assets ?? [])
    sub.setComponents(source.components ?? [])
    sub.rebuild(source.tree ?? EMPTY_TREE)
    return { job: sub.drawingJob()?.job ?? null, dispose: () => sub.dispose() }
  } catch (e) {
    sub.dispose()
    throw e
  }
}

function stepPage(source: ComponentSource, newKernel: () => SubKernel): { job: DrawingJob | null; dispose: () => void } {
  const built = buildComponent(source, newKernel)
  if (!built.parts.length) return { job: null, dispose: () => {} }
  // Its own compound: the cache may drop (and free) the built shapes while this page is still open.
  const body = compoundOf(built.parts.map((p) => p.shape))
  const display = assemblyDisplay(built.parts.map((p) => p.shape))
  const big = display.mesh.triangles.length / 3 > MESH_DRAWING_TRIANGLES
  const box = built.parts.map((p) => boundsOf(p.shape))
  const bounds: [V3, V3] = [[0, 1, 2].map((k) => Math.min(...box.map((b) => b[0][k]))) as V3, [0, 1, 2].map((k) => Math.max(...box.map((b) => b[1][k]))) as V3]
  const note = ta("外购件（STEP）：只标外形尺寸", "Bought-in part (STEP): overall size only")
  return { job: new DrawingJob({ body, bounds, dims: [], note, mesh: big ? display : undefined, overview: true }), dispose: () => body.delete() }
}
