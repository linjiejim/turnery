import { t } from "@/lib/i18n"
import { NumField, PickField, PlaneNameField, type FormCtx } from "../../ui/form-fields"

export function DraftFields({ ctx }: { ctx: FormCtx }) {
  return (
    <>
      <PickField ctx={ctx} path={["faces"]} kind="face" label={t("拔模的面", "Faces to draft")} />
      <NumField ctx={ctx} path={["angle"]} label={t("拔模角（度）", "Draft angle (degrees)")} />
      <PlaneNameField ctx={ctx} path={["neutral", "plane"]} label={t("中性面", "Neutral plane")} />
      <NumField ctx={ctx} path={["neutral", "offset"]} label={t("中性面偏移", "Neutral plane offset")} optional placeholder="0" />
    </>
  )
}
