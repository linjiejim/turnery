import { t } from "@/lib/i18n"
import { AxisField, NumField, ToolsField, type FormCtx } from "../../ui/form-fields"

export function CircularPatternFields({ ctx }: { ctx: FormCtx }) {
  return (
    <>
      <ToolsField ctx={ctx} />
      <AxisField ctx={ctx} path={["axis"]} label={t("绕哪根轴", "About axis")} />
      <div className="grid grid-cols-2 gap-3">
        <NumField ctx={ctx} path={["count"]} label={t("个数（含原来的）", "Count (with the original)")} />
        <NumField ctx={ctx} path={["angle"]} label={t("总角度", "Total angle")} optional placeholder="360" />
      </div>
    </>
  )
}
