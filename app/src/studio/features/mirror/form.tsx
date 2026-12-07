import { t } from "@/lib/i18n"
import { NumField, PlaneNameField, ToolsField, type FormCtx } from "../../ui/form-fields"

export function MirrorFields({ ctx }: { ctx: FormCtx }) {
  return (
    <>
      <PlaneNameField ctx={ctx} path={["plane"]} label={t("关于哪个基准面", "About which plane")} />
      <NumField ctx={ctx} path={["offset"]} label={t("基准面偏移", "Plane offset")} optional placeholder="0" />
      <ToolsField ctx={ctx} optional />
    </>
  )
}
