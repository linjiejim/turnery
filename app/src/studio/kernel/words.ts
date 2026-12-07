// Pieces of the kernel's messages, in the agent's language (lib/agent-lang.ts).
import { ta } from "../../lib/agent-lang"

/** 「3 个面」 / "3 faces": a count in the agent's language (`zh` the measure word and noun). */
export const many = (n: number, zh: string, one: string, more = `${one}s`) => ta(`${n} ${zh}`, `${n} ${n === 1 ? one : more}`)
/** Names listed in a message: 「a、b」 / "a, b". */
export const listed = (names: string[]) => names.join(ta("、", ", "))
export const noSolid = () => ta("还没有实体", "No solid yet")
export const noAxis = () => ta("读不出这个圆柱面的轴线", "Can't read this cylinder face's axis")
