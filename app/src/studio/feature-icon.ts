import type { OpId } from "@/content/ops"
import type { Feature } from "./dsl"
import { UI, type OpUi } from "./features/ui"

/** The icon each kind of step shows (timeline, step panel): `icon` in features/<op>/ui.ts; a cut extrude reads as a cut. */
export function iconOf(f: Feature): OpId {
  return (UI[f.op] as OpUi<Feature>).icon(f)
}
