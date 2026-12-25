import { z } from "zod"
import { ta } from "../../lib/agent-lang"
import { Num } from "../../studio/dsl"
import { num, type Scope } from "../../studio/expr"
import { InputError } from "../../studio/kernel/errors"

const Dimension = z.strictObject({
  nominal: Num,
  deviation: z.strictObject({
    low: z.number(),
    high: z.number(),
    source: z.string().trim().min(1),
  }).optional(),
})
export const FitBudget = z.strictObject({
  unit: z.literal("mm"),
  basis: z.enum(["diameter", "per_side", "axial"]),
  space: Dimension,
  part: Dimension,
  minimum: z.number().nonnegative().optional(),
})

// Integer nanometres keep zero margins exact. Refuse finer inputs instead of
// silently rounding away interference. Leave headroom for the entire stack.
const scale = 1_000_000
function ticks(mm: number) {
  const n = Math.round(mm * scale)
  if (!Number.isSafeInteger(n) || Math.abs(n) > 1e12 || Math.abs(n / scale - mm) > 8 * Number.EPSILON * Math.abs(mm)) {
    throw new InputError(ta("尺寸和偏差按 mm 输入，最多六位小数，绝对值不超过 10⁶。", "Use mm with up to six decimal places and magnitude at most 10⁶."))
  }
  return n
}

function dimension(d: z.infer<typeof Dimension>, params: Scope) {
  const nominal = ticks(num(d.nominal, params))
  const bounds = d.deviation && { low: ticks(d.deviation.low), high: ticks(d.deviation.high), source: d.deviation.source }
  if (nominal <= 0 || (bounds && (bounds.low > bounds.high || nominal + bounds.low <= 0))) {
    throw new InputError(ta("名义和极限尺寸须为正，偏差 low 不能大于 high。", "Nominal and limit sizes must be positive, with deviation low ≤ high."))
  }
  return { nominal, bounds, expression: typeof d.nominal === "string" ? d.nominal : "" }
}

export function fitBudget(input: z.infer<typeof FitBudget>, params: Scope) {
  const space = dimension(input.space, params)
  const part = dimension(input.part, params)
  const min = input.minimum === undefined ? undefined : ticks(input.minimum)
  const nominal = space.nominal - part.nominal
  const bounds = space.bounds && part.bounds && {
    low: nominal + space.bounds.low - part.bounds.high,
    high: nominal + space.bounds.high - part.bounds.low,
  }
  const operand = (d: ReturnType<typeof dimension>) => {
    const b = d.bounds
    return `${d.expression ? d.expression + " = " : ""}${d.nominal / scale} ${b ? `[${b.low / scale}, ${b.high / scale}] (${b.source})` : ta("[偏差未知]", "[unknown deviations]")}`
  }
  const basis = { diameter: ta("直径", "diameter"), per_side: ta("单边（半径）", "per side (radii)"), axial: ta("轴向", "axial") }
  const lines = [`${basis[input.basis]} · mm · ${ta("空间", "space")} ${operand(space)} − ${ta("零件", "part")} ${operand(part)}`]
  const describe = (factor: number) => {
    const mm = (n: number) => n * factor / scale
    const values = [ta(`名义间隙 ${mm(nominal)}`, `nominal gap ${mm(nominal)}`)]
    if (min !== undefined) values.push(ta(`要求 ≥ ${mm(min)}`, `required ≥ ${mm(min)}`))
    if (bounds) {
      values.push(ta(`极限 [${mm(bounds.low)}, ${mm(bounds.high)}]`, `limits [${mm(bounds.low)}, ${mm(bounds.high)}]`))
      if (min !== undefined) values.push(ta(`最坏余量 ${mm(bounds.low - min)}`, `worst margin ${mm(bounds.low - min)}`))
    }
    return values.join(" · ") + " mm"
  }
  lines.push(describe(1))
  if (input.basis !== "axial") {
    const diameter = input.basis === "diameter"
    lines.push(ta("同轴换算", "Concentric equivalent") + ` · ${diameter ? basis.per_side : basis.diameter} · ${describe(diameter ? 0.5 : 2)}`)
  }
  if (!bounds) lines.push(ta("? 缺少偏差范围，最坏间隙和余量未知。", "? Missing deviations. Worst gap and margin unknown."))
  else if (bounds.low < 0) lines.push(ta("⚠ 最小间隙为负，存在干涉风险。", "⚠ Negative minimum gap. Interference risk."))
  else if (bounds.low === 0) lines.push(ta("⚠ 最小间隙为零，可能接触。", "⚠ Zero minimum gap. Contact possible."))
  if (bounds && min !== undefined && bounds.low < min) lines.push(ta("✗ 最坏情况低于要求。", "✗ Worst case below requirement."))
  lines.push(ta("一维预算仅依据输入，不验证几何、实物或良率。", "1D budget from inputs only. Geometry, physical fit and yield unverified."))
  return lines.join("\n")
}
