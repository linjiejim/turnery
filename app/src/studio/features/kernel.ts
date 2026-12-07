// The kernel side of every kind of feature (features/<op>/kernel.ts): how it is built and what its
// dimensions are. Runs in the kernel's Web Worker and in Node: nothing here or in what it imports may
// reach the window (React, three, icons).
import type { Feature, FeatureOf, FeatureOp } from "../dsl"
import type { DimDraw, StepGeom } from "../kernel/dims"
import type { ApplyOut, OpContext } from "../kernel/types"
import { chamfer } from "./chamfer/kernel"
import { circular_pattern } from "./circular_pattern/kernel"
import { component } from "./component/kernel"
import { draft } from "./draft/kernel"
import { extrude } from "./extrude/kernel"
import { fillet } from "./fillet/kernel"
import { hole } from "./hole/kernel"
import { importStep } from "./import/kernel"
import { linear_pattern } from "./linear_pattern/kernel"
import { loft } from "./loft/kernel"
import { mirror } from "./mirror/kernel"
import { revolve } from "./revolve/kernel"
import { rib } from "./rib/kernel"
import { shell } from "./shell/kernel"
import { sketch } from "./sketch/kernel"
import { split } from "./split/kernel"
import { sweep } from "./sweep/kernel"
import { thread } from "./thread/kernel"

export type OpKernel<F extends Feature = Feature> = {
  /** Build the feature on the body before it (`ctx.body`, null before the first solid). */
  build(f: F, ctx: OpContext): ApplyOut
  /** Changes the body: after a split it runs on each part (kernel/parts.ts), and a part it names must exist. */
  body?: boolean
  /** Works on the model's parts as a whole (a split, an assembly's component): built as it is, never on one part. */
  whole?: boolean
  /** Its dimensions on the model (kernel/dims.ts), from what its build left in the step's `geom`. */
  dims?(f: F, g: StepGeom, d: DimDraw): void
  /** What a failure inside OpenCascade most likely means for it, with a fix (errors.ts `explain`). */
  failed?(raw: string): { message: string; hint?: string }
}

export const KERNELS: { [K in FeatureOp]: OpKernel<FeatureOf<K>> } = {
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

/** One kind's kernel, for code that handles any kind. */
export const kernelOf = (op: FeatureOp): OpKernel => KERNELS[op] as OpKernel
