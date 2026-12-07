// Turn whatever the kernel threw into something people (and the model) can act on.
// With replicad-opencascadejs 1.x, OCCT C++ exceptions arrive as native
// WebAssembly.Exception objects; oc.getExceptionMessage() decodes them.
import { getOC } from "replicad"
import { ExprError } from "../expr"
import { ta } from "../../lib/agent-lang"

export type KernelError = { kind: "occt" | "input" | "js"; type: string; message: string }

/** Thrown for problems in the feature definition itself (bad reference, empty selection…). */
export class InputError extends Error {}

export function describeError(err: unknown): KernelError {
  if (err instanceof InputError || err instanceof ExprError) return { kind: "input", type: "input", message: err.message }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const oc: any = getOC()
  if (typeof WebAssembly !== "undefined" && "Exception" in WebAssembly && err instanceof WebAssembly.Exception) {
    let type = "OCCT"
    let message = ""
    try {
      const decoded = oc.getExceptionMessage(err)
      if (Array.isArray(decoded)) [type, message] = decoded
      else if (decoded) message = String(decoded)
    } catch {
      /* keep defaults */
    }
    try {
      oc.decrementExceptionRefcount(err)
    } catch {
      /* not fatal */
    }
    return { kind: "occt", type, message }
  }
  if (typeof err === "number") return { kind: "occt", type: "Standard_Failure", message: ta(`内核异常 ${err}`, `Kernel exception ${err}`) }
  const e = err as Error
  return { kind: "js", type: e?.name ?? "Error", message: String(e?.message ?? err) }
}

/**
 * Plain-language explanation, with a likely fix when the kind of feature knows one for a failure inside
 * OpenCascade (`failed` in features/<op>/kernel.ts).
 */
export function explain(e: KernelError, failed?: (raw: string) => { message: string; hint?: string }): { message: string; hint?: string } {
  if (e.kind === "input") return { message: e.message }
  const raw = `${e.type}${e.message ? `: ${e.message}` : ""}`
  return failed?.(raw) ?? { message: ta(`内核报错（${raw}）`, `Kernel error (${raw})`) }
}
