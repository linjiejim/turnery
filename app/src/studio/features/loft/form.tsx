import { Segmented } from "@/components/ui/segmented"
import { t } from "@/lib/i18n"
import { MODE } from "../form"
import { ListField, Row, SwitchRow, type FormCtx } from "../../ui/form-fields"

export function LoftFields({ ctx }: { ctx: FormCtx }) {
  const { draft: d, set } = ctx
  return (
    <>
      <ListField
        ctx={ctx}
        path={["sketches"]}
        label={t("截面（按顺序连起来）", "Sections (joined in order)")}
        choices={ctx.tree.features.slice(0, ctx.at).filter((f) => f.op === "sketch")}
      />
      <SwitchRow label={t("直纹（截面之间是直的）", "Ruled (straight between sections)")} checked={Boolean(d.ruled)} onChange={(on) => set(["ruled"], on || undefined)} />
      <Row label={t("加料还是切除", "Add or remove")}>
        <Segmented size="sm" aria-label={t("加料还是切除", "Add or remove")} value={d.mode === "cut" ? "cut" : "add"} options={MODE()} onValueChange={(v) => set(["mode"], v === "add" ? undefined : v)} />
      </Row>
    </>
  )
}
