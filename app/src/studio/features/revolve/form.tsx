import { Segmented } from "@/components/ui/segmented"
import { t } from "@/lib/i18n"
import { MODE } from "../form"
import { AxisField, Kept, NumField, Row, SketchField, type FormCtx } from "../../ui/form-fields"

export function RevolveFields({ ctx }: { ctx: FormCtx }) {
  const { draft: d, set } = ctx
  return (
    <>
      <SketchField ctx={ctx} />
      <AxisField ctx={ctx} path={["axis"]} label={t("绕哪根轴", "About axis")} />
      <NumField ctx={ctx} path={["angle"]} label={t("角度", "Angle")} optional placeholder="360" />
      <Row label={t("加料还是切除", "Add or remove")}>
        <Segmented size="sm" aria-label={t("加料还是切除", "Add or remove")} value={d.mode === "cut" ? "cut" : "add"} options={MODE()} onValueChange={(v) => set(["mode"], v === "add" ? undefined : v)} />
      </Row>
      {(d.start !== undefined || d.symmetric !== undefined) && <Kept names={["start", "symmetric"].filter((k) => d[k] !== undefined)} />}
    </>
  )
}
