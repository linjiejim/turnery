import { t } from "@/lib/i18n"
import { NumField, PickField, type FormCtx } from "../../ui/form-fields"

export function FilletFields({ ctx }: { ctx: FormCtx }) {
  return (
    <>
      <PickField ctx={ctx} path={["edges"]} kind="edge" label={t("倒哪些边", "Which edges")} />
      <NumField ctx={ctx} path={["r"]} label={t("半径", "Radius")} />
    </>
  )
}
