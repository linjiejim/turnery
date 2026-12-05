// How the assembly timeline (ui/assembly-timeline.tsx) shows a step: the view with the parts up to it,
// its own on their way in, and how it goes in, in words.
import { t } from "@/lib/i18n"
import { sharedName, type AssemblyPlan, type AssemblyStep, type V3 } from "./assembly-steps"
import type { DisplayData } from "./kernel/build"
import type { PartsView } from "./scene"

/**
 * The view showing steps 0 … `at`: the later ones hidden, the parts of step `at` on their way in (`k` 0:
 * where they start, 1: in place), nothing pulled apart.
 */
export function stageView(plan: AssemblyPlan, d: DisplayData, at: number, k: number): PartsView {
  const shown = new Set(plan.steps.slice(0, at + 1).flatMap((s) => s.parts))
  const hidden = new Set<number>()
  d.parts?.forEach((_, i) => {
    if (!shown.has(i)) hidden.add(i)
  })
  const moved: Record<string, V3> = {}
  const left = 1 - easeOut(k)
  if (left > 0)
    for (const f of plan.steps[at]?.flights ?? []) {
      for (const p of f.parts) {
        const name = d.parts?.[p]?.name
        if (name) moved[name] = [f.dir[0] * f.distance * left, f.dir[1] * f.distance * left, f.dir[2] * f.distance * left]
      }
    }
  return { explode: 0, hidden, ...(Object.keys(moved).length ? { moved } : {}) }
}

/** Fast, then settling into place. */
const easeOut = (k: number) => 1 - (1 - k) ** 3

/** Where a step comes from, in words: 「从上方」, or at a slant 「从前上方」. */
export function fromWords(dir: V3): string {
  const k = dir.findIndex((x) => Math.abs(x) > 0.99)
  if (k >= 0) {
    const up = dir[k] > 0
    return [up ? t("从右边", "From the right") : t("从左边", "From the left"), up ? t("从后面", "From the back") : t("从前面", "From the front"), up ? t("从上方", "From above") : t("从下方", "From below")][k]
  }
  // At a slant: the sides it leans towards, as 「左」「前」「上」 make 「左前上方」.
  const [x, y, z] = dir
  const zh = [x > 0.3 ? "右" : x < -0.3 ? "左" : "", y > 0.3 ? "后" : y < -0.3 ? "前" : "", z > 0.3 ? "上" : z < -0.3 ? "下" : ""].join("")
  const en = [z > 0.3 ? "above" : z < -0.3 ? "below" : "", y > 0.3 ? "the back" : y < -0.3 ? "the front" : "", x > 0.3 ? "the right" : x < -0.3 ? "the left" : ""].filter(Boolean)
  return t(`从${zh}方斜着`, `At a slant from ${en.join(" and ")}`)
}

/** How a step goes in, in words: 「从上方放进「水箱」」. */
export function howWords(s: AssemblyStep): string {
  if (!s.flights.length) return t("先放好，其余零件都装在它上面", "Goes first: everything else goes onto it")
  const ways = [...new Set(s.flights.map((f) => fromWords(f.dir)))]
  const from = ways.length === 1 ? ways[0] : t("各沿自己的方向", "Each its own way")
  if (!s.onto) return t(`${from}装上`, from)
  // Only a little of it runs into something on the way: a hook past a lip, pressed into a pocket.
  if (s.flights.every((f) => f.snap)) return t(`${from}卡进「${s.onto.name}」`, `${from}, clipping into “${s.onto.name}”`)
  return s.onto.inside ? t(`${from}放进「${s.onto.name}」`, `${from} into “${s.onto.name}”`) : t(`${from}装到「${s.onto.name}」上`, `${from} onto “${s.onto.name}”`)
}


/** What a step is called: what its parts' names share (「种植篮 1」…「种植篮 8」→「种植篮」). */
export function stepName(s: AssemblyStep): string {
  return sharedName(s.names, t("、", ", "), t(" 等", " and others"))
}
