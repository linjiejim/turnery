// The window's side of every kind of feature (features/<op>/ui.ts): its icon, and whether and how the
// form (ui/feature-form.tsx) makes and edits it. The form's fields themselves are in form.tsx (forms.tsx).
import type { OpId } from "@/content/ops"
import type { FeatureOf, FeatureOp } from "../dsl"
import type { FormDraft, FormPlace } from "./form"
import { chamfer } from "./chamfer/ui"
import { circular_pattern } from "./circular_pattern/ui"
import { component } from "./component/ui"
import { draft } from "./draft/ui"
import { extrude } from "./extrude/ui"
import { fillet } from "./fillet/ui"
import { hole } from "./hole/ui"
import { importStep } from "./import/ui"
import { linear_pattern } from "./linear_pattern/ui"
import { loft } from "./loft/ui"
import { mirror } from "./mirror/ui"
import { revolve } from "./revolve/ui"
import { rib } from "./rib/ui"
import { shell } from "./shell/ui"
import { sketch } from "./sketch/ui"
import { split } from "./split/ui"
import { sweep } from "./sweep/ui"
import { thread } from "./thread/ui"

export type OpUi<F> = {
  /** Its icon in the timeline and the step panel (content/ops.ts). */
  icon: (f: F) => OpId
  /** Made and edited with the form; kinds without one only show their dimensions. */
  form?: OpForm
}

/** A new feature's place, and what it can start from there. `last`: the latest feature before it a pattern can copy. */
export type FormStart = FormPlace & { solid: boolean; last: string | undefined; preset?: Record<string, unknown> }

export type OpForm = {
  /**
   * The fields the form edits, besides id / name / intent. Others a feature carries (an agent's `until`,
   * `thin`, `onto`…) are kept as they are.
   */
  fields: readonly string[]
  /** What it needs before it in the tree: nothing, a sketch nothing uses yet, two sketches, a solid, a solid and a feature to copy. */
  needs: "nothing" | "free sketch" | "two sketches" | "solid" | "solid and tool"
  /** A new one's id: the first of `<base>1`, `<base>2`… not taken. */
  idBase: (preset?: Record<string, unknown>) => string
  /** What a new one starts as, besides its id and op: built straight away where it can be (selections excepted). */
  start: (s: FormStart) => FormDraft
  /** What it still lacks before it can go into the tree, in words; null when nothing is (the schema checks the rest). */
  missing?: (d: FormDraft) => string | null
  /** A selection to make before anything is built: its box is on from the start. */
  pickFirst?: "edges" | "faces"
}

export const UI = {
  sketch,
  extrude,
  revolve,
  fillet,
  chamfer,
  shell,
  hole,
  linear_pattern,
  circular_pattern,
  sweep,
  loft,
  draft,
  split,
  import: importStep,
  component,
  rib,
  thread,
  mirror,
} satisfies { [K in FeatureOp]: OpUi<FeatureOf<K>> }

/** The kinds the form makes and edits. */
export type FormOp = { [K in FeatureOp]: (typeof UI)[K] extends { form: OpForm } ? K : never }[FeatureOp]
