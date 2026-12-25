import { z } from "zod"
import { ta } from "../../lib/agent-lang"
import type { Tree } from "../../studio/dsl"
import type { BuildReport } from "../../studio/kernel/build"

const text = z.string().trim().min(1)
export const Review = z.strictObject({
  requirement: text,
  feature: text,
  params: z.array(text).max(8).optional(),
  checks: z.array(text).max(8),
  next: text,
})

/** A caller selects evidence. Even an exact match on a saved check says nothing
 * about whether it covers the whole request (e.g. insertion vs. final pose). */
export function designReview(model: string, tree: Tree, report: BuildReport, input: z.infer<typeof Review>) {
  const { feature, requirement, checks, next } = input
  const lines = [ta(`要求「${requirement}」 · ${model}`, `Requirement “${requirement}” · ${model}`)]
  const step = tree.features.find((f) => f.id === feature)
  const built = report.features.find((f) => f.id === feature)
  const broken = report.features.find((f) => f.state === "error" || f.state === "skipped")
  const error = report.paramError || report.checksError || broken?.message
  if (!step || built?.state !== "ok" || !report.body || broken || error || report.checksPending) {
    lines.push(ta(`? 无法确认当前几何，检查 ${broken?.id ?? feature} 是否存在、启用并重建完成。`, `? No reliable geometry. Check that ${broken?.id ?? feature} exists, is enabled and finished building.`))
    if (error) lines.push(error)
  } else {
    lines.push(ta(`意图 · ${feature}（${step.op}）`, `Intent · ${feature} (${step.op}) `) + (step.intent || ta("未记录", "unrecorded")))
    const nominal = input.params?.map((p) => `${p}=${Object.hasOwn(report.params, p) ? report.params[p] : "?"}`)
    if (nominal?.length) lines.push(ta("名义参数 · ", "Nominal parameters · ") + nominal.join(", "))
    if (!checks.length) lines.push(ta("? 未指定几何证据", "? No geometry checks cited"))
    for (const id of new Set(checks)) {
      const found = report.checks?.filter((c) => c.id === id)
      const spec = tree.checks?.find((c) => c.id === id)
      if (!spec || found?.length !== 1) {
        lines.push(ta(`? ${id} 缺失或重复`, `? Missing or ambiguous check ${id}`))
        continue
      }
      const c = found[0]
      if (c.invalid || c.tooComplex) {
        lines.push(`? CAD · ${id} (${spec.kind}) ${ta("未测", "unmeasured")} · ${c.actual}`)
        continue
      }
      // A seam scan can succeed with no neighbours. Only a named pair tests that joint.
      const status = !c.pass ? "✗" : spec.kind === "seam" && !spec.parts ? "?" : "✓"
      lines.push(`${status} CAD · ${id} (${spec.kind}) ${ta(`目标 ${c.expected}，实测 ${c.actual}`, `target ${c.expected}, measured ${c.actual}`)}`)
    }
    const other = report.checks?.filter((c) => !checks.includes(c.id) && (!c.pass || c.invalid))
    if (other?.length) lines.push(ta("⚠ 其他未通过或未测项 · ", "⚠ Other failed or unresolved checks · ") + other.map((c) => c.id).join(", "))
    for (const f of report.features) if (f.warnings?.length) lines.push(`⚠ ${f.id} · ${f.warnings.join(" ")}`)
  }
  lines.push(ta("范围 · 仅当前姿态的指定核对。装拆路径、变形与实物表现未验证。", "Scope · Only the cited checks in this pose. Path, deflection and physical performance remain unverified."))
  lines.push(ta(`下一步 · ${next}`, `Next · ${next}`))
  return lines.join("\n")
}
