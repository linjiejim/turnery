import { t } from "@/lib/i18n"
import { NumField, PickField, type FormCtx } from "../../ui/form-fields"

export function ShellFields({ ctx }: { ctx: FormCtx }) {
  return (
    <>
      <PickField ctx={ctx} path={["open"]} kind="face" label={t("开口的面", "Open faces")} />
      <NumField ctx={ctx} path={["t"]} label={t("壁厚（向内）", "Wall thickness (inward)")} />
    </>
  )
}
