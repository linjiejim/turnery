import { t } from "@/lib/i18n"
import { setMany } from "../form"
import { DirField, NumField, SwitchRow, ToolsField, type FormCtx } from "../../ui/form-fields"

export function LinearPatternFields({ ctx }: { ctx: FormCtx }) {
  const { draft: d, set } = ctx
  return (
    <>
      <ToolsField ctx={ctx} />
      <DirField ctx={ctx} path={["dir"]} label={t("方向", "Direction")} />
      <div className="grid grid-cols-2 gap-3">
        <NumField ctx={ctx} path={["count"]} label={t("个数（含原来的）", "Count (with the original)")} />
        <NumField ctx={ctx} path={["spacing"]} label={t("间距", "Spacing")} />
      </div>
      <SwitchRow
        label={t("第二个方向", "Second direction")}
        checked={d.dir2 !== undefined}
        onChange={(on) =>
          setMany(set, [
            [["dir2"], on ? (d.dir === "+Y" || d.dir === "-Y" ? "+X" : "+Y") : undefined],
            [["count2"], on ? 2 : undefined],
            [["spacing2"], on ? 10 : undefined],
          ])
        }
      />
      {d.dir2 !== undefined && (
        <>
          <DirField ctx={ctx} path={["dir2"]} label={t("第二方向", "Second direction")} />
          <div className="grid grid-cols-2 gap-3">
            <NumField ctx={ctx} path={["count2"]} label={t("个数", "Count")} />
            <NumField ctx={ctx} path={["spacing2"]} label={t("间距", "Spacing")} />
          </div>
        </>
      )}
    </>
  )
}
