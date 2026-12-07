// The form's fields for each kind of feature it makes (features/<op>/form.tsx); which kinds those are is
// `form` in their ui.ts (FormOp).
import type * as React from "react"
import type { FormCtx } from "../ui/form-fields"
import type { FormOp } from "./ui"
import { ChamferFields } from "./chamfer/form"
import { CircularPatternFields } from "./circular_pattern/form"
import { DraftFields } from "./draft/form"
import { ExtrudeFields } from "./extrude/form"
import { FilletFields } from "./fillet/form"
import { HoleFields } from "./hole/form"
import { LinearPatternFields } from "./linear_pattern/form"
import { LoftFields } from "./loft/form"
import { MirrorFields } from "./mirror/form"
import { RevolveFields } from "./revolve/form"
import { ShellFields } from "./shell/form"
import { SketchFields } from "./sketch/form"

export const FORMS: { [K in FormOp]: (props: { ctx: FormCtx }) => React.ReactNode } = {
  sketch: SketchFields,
  extrude: ExtrudeFields,
  revolve: RevolveFields,
  fillet: FilletFields,
  chamfer: ChamferFields,
  shell: ShellFields,
  hole: HoleFields,
  linear_pattern: LinearPatternFields,
  circular_pattern: CircularPatternFields,
  loft: LoftFields,
  draft: DraftFields,
  mirror: MirrorFields,
}
