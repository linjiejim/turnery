import type { Slot } from "../../../app/src/desktop/core/thread-kernel"
import type { DisplayData, BuildReport } from "../../../app/src/studio/kernel/build"
import type { Tree } from "../../../app/src/studio/dsl"
import { inputsOf } from "../../../app/src/studio/kernel/dependencies"
import { resolveParams } from "../../../app/src/studio/expr"
import { sourceKey } from "./component-pool"
import { contentKey } from "./content-key"

type Frame = { display: DisplayData; owner: WeakRef<Slot>; tree: Tree; cost: number }

/** Native face hashes are usable only by the exact build that emitted them.
 * Other slots or builds may use the same buffers only for a provisional view. */
export class RecentDisplays {
  private frames = new Map<string, Frame>()
  private bytes = 0
  constructor(private budget = 256 * 1024 * 1024) {}
  get(key: string, owner?: Slot) {
    const frame = this.frames.get(key)
    if (!frame || (owner && (owner !== frame.owner.deref() || owner.lastTree !== frame.tree))) return null
    this.frames.delete(key)
    this.frames.set(key, frame)
    return frame.display
  }
  put(key: string, owner: Slot, display: DisplayData) {
    if (!owner.lastTree || !display.mesh || display.provisional) return
    const cost =
      (display.groups.length + display.edgeGroups.length) * 160 +
      [display, ...(display.refs ?? [])].reduce(
        (sum, p) => sum + (p.mesh ? p.mesh.vertices.byteLength + p.mesh.normals.byteLength + p.mesh.triangles.byteLength : 0) + (p.edges?.byteLength ?? 0),
        0,
      ) +
      (display.sketch?.byteLength ?? 0)
    this.bytes -= this.frames.get(key)?.cost ?? 0
    this.frames.delete(key)
    if (cost > this.budget) return
    this.frames.set(key, { display, owner: new WeakRef(owner), tree: owner.lastTree, cost })
    this.bytes += cost
    for (const [old, frame] of this.frames) {
      if (this.bytes <= this.budget && this.frames.size <= 12) break
      this.frames.delete(old)
      this.bytes -= frame.cost
    }
  }
}

type Pairs = NonNullable<BuildReport["interferences"]>
/** A placement depends on its own expressions and source, and for a mate on
 * earlier parts too. Unknown provenance invalidates all previous pair results. */
export function placementKeys(tree: Tree, source: Slot, display: DisplayData) {
  const keys = new Map<string, string>()
  if (!display.parts || source.context || source.assets.length) return keys
  const scope = resolveParams(tree.params)
  const sources = new Map(source.components.map((c) => [c.file, sourceKey(c)]))
  const features = new Map<string, string>()
  let prefix = ""
  for (const f of tree.features) {
    if (f.op !== "component" || (f.file && !sources.has(f.file))) return keys
    const key = contentKey([f, inputsOf(f, scope), f.file && sources.get(f.file), f.mates?.length ? prefix : null])
    features.set(f.id, key)
    prefix = contentKey([prefix, key])
  }
  for (const p of display.parts) {
    const k = p.component && features.get(p.component)
    if (k) keys.set(p.name, k)
  }
  return keys
}

export function unchangedPairs(previous: { keys: Map<string, string>; pairs: Pairs } | undefined, keys: Map<string, string>) {
  if (!previous) return []
  const unchanged = (name: string) => keys.has(name) && keys.get(name) === previous.keys.get(name)
  return previous.pairs.filter((p) => unchanged(p.a) && unchanged(p.b))
}
