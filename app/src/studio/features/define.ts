import type { z } from "zod"

/**
 * One kind of feature as the file format and the agent know it (features/<op>/meta.ts). Shared by every
 * side: the kernel, the code generator, the window and the agent's tools. Its tool's description is the
 * file's separate `doc` export, which only the tools read: kept out of what the kernel's worker loads.
 */
export type OpMeta<S extends z.ZodObject = z.ZodObject> = {
  /** Its fields: what a part file holds, and its tool's input. */
  schema: S
  /** 「拉伸」 / "Extrude". The Chinese one also names steps (「拉伸2」) and stays Chinese where names are made from it. */
  name: { zh: string; en: string }
  /** Adds or removes material through a tool body, which patterns and mirrors copy. */
  tool?: boolean
  /** Adds material: a `part` name not seen yet starts a new part with it. */
  adds?: (f: z.output<S>) => boolean
}

export const defineOp = <S extends z.ZodObject>(meta: OpMeta<S>) => meta
