// Pieces of the kernel's messages, in the agent's language (lib/agent-lang.ts).
import { ta } from "../../lib/agent-lang"

/** 「3 个面」 / "3 faces": a count in the agent's language (`zh` the measure word and noun). */
export const many = (n: number, zh: string, one: string, more = `${one}s`) => ta(`${n} ${zh}`, `${n} ${n === 1 ? one : more}`)
/** Names listed in a message: 「a、b」 / "a, b". */
export const listed = (names: string[]) => names.join(ta("、", ", "))
/** 「a」「b」 / “a”, “b”: names in quotes, past a few only how many there are. */
export function quoted(names: string[], max = 4) {
  const some = names.slice(0, max)
  const more = names.length - some.length
  return ta(some.map((n) => `「${n}」`).join("") + (more ? `等 ${names.length} 个零件` : ""), some.map((n) => `“${n}”`).join(", ") + (more ? ` and ${more} more` : ""))
}
/** Why an overlap can't be told: the faces of these parts close no solid. */
export const unclosed = (names: string[]) => ta(`${quoted(names)}没有封闭的实体`, `${quoted(names)} ${names.length === 1 ? "has" : "have"} no closed solid`)
export const noSolid = () => ta("还没有实体", "No solid yet")
export const noAxis = () => ta("读不出这个圆柱面的轴线", "Can't read this cylinder face's axis")
