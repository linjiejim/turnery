import type { z } from "zod"
import { doc as chamferDoc, chamfer } from "./chamfer/meta"
import { doc as circularPatternDoc, circular_pattern } from "./circular_pattern/meta"
import { doc as componentDoc, component } from "./component/meta"
import { doc as draftDoc, draft } from "./draft/meta"
import { doc as extrudeDoc, extrude } from "./extrude/meta"
import { doc as filletDoc, fillet } from "./fillet/meta"
import { doc as holeDoc, hole } from "./hole/meta"
import { doc as importDoc, importStep } from "./import/meta"
import { doc as linearPatternDoc, linear_pattern } from "./linear_pattern/meta"
import { doc as loftDoc, loft } from "./loft/meta"
import { doc as mirrorDoc, mirror } from "./mirror/meta"
import { doc as revolveDoc, revolve } from "./revolve/meta"
import { doc as ribDoc, rib } from "./rib/meta"
import { doc as shellDoc, shell } from "./shell/meta"
import { doc as sketchDoc, sketch } from "./sketch/meta"
import { doc as splitDoc, split } from "./split/meta"
import { doc as sweepDoc, sweep } from "./sweep/meta"
import { doc as threadDoc, thread } from "./thread/meta"
import type { OpMeta } from "./define"

/**
 * Every kind of feature, each a folder of its own: `meta.ts` (schema and names, read everywhere; the tool's
 * description, `doc`), `kernel.ts` (building it and its dimensions: the kernel, in a Worker and in Node),
 * `codegen.ts` (its build123d lines), `ui.ts` and `form.tsx` (its icon and form: the window). One registry
 * per side: META and DOCS here, features/kernel.ts, features/codegen.ts, features/ui.ts and forms.tsx, each
 * keyed by op, so a kind missing from one is a type error.
 *
 * The order here is the schema's (dsl.ts `Feature`), and so the order of the feature tools agents see.
 */
export const META = {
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

// An entry filed under another op's name would build, draw and describe one kind as another.
type Misfiled = { [K in keyof typeof META]: z.output<(typeof META)[K]["schema"]>["op"] extends K ? never : K }[keyof typeof META]
const filedByOp: [Misfiled] extends [never] ? true : false = true
void filedByOp

/** One kind's entry, without its own schema's types (for code that handles any kind). */
export const metaOf = (op: keyof typeof META): OpMeta => META[op] as unknown as OpMeta

/** Each kind's tool description (`doc` in its meta.ts): only studio/tools.ts reads these. */
export const DOCS: { [K in keyof typeof META]: { zh: string; en: string } } = {
  sketch: sketchDoc,
  extrude: extrudeDoc,
  revolve: revolveDoc,
  fillet: filletDoc,
  chamfer: chamferDoc,
  shell: shellDoc,
  hole: holeDoc,
  linear_pattern: linearPatternDoc,
  circular_pattern: circularPatternDoc,
  sweep: sweepDoc,
  loft: loftDoc,
  draft: draftDoc,
  split: splitDoc,
  import: importDoc,
  component: componentDoc,
  rib: ribDoc,
  thread: threadDoc,
  mirror: mirrorDoc,
}
