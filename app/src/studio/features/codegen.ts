// The build123d side of every kind of feature (features/<op>/codegen.ts): its lines in the exported Python,
// after the comment naming it (codegen.ts).
import type { FeatureOf, FeatureOp, Tree } from "../dsl"
import { chamfer } from "./chamfer/codegen"
import { circular_pattern } from "./circular_pattern/codegen"
import { component } from "./component/codegen"
import { draft } from "./draft/codegen"
import { extrude } from "./extrude/codegen"
import { fillet } from "./fillet/codegen"
import { hole } from "./hole/codegen"
import { importStep } from "./import/codegen"
import { linear_pattern } from "./linear_pattern/codegen"
import { loft } from "./loft/codegen"
import { mirror } from "./mirror/codegen"
import { revolve } from "./revolve/codegen"
import { rib } from "./rib/codegen"
import { shell } from "./shell/codegen"
import { sketch } from "./sketch/codegen"
import { split } from "./split/codegen"
import { sweep } from "./sweep/codegen"
import { thread } from "./thread/codegen"

/** A feature's lines; `tree`: the whole tree, for what it refers to. */
export type OpCode<F> = (f: F, tree: Tree) => string[]

export const CODEGEN: { [K in FeatureOp]: OpCode<FeatureOf<K>> } = {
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
}
