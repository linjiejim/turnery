import { Segmented } from "@/components/ui/segmented"
import { t } from "@/lib/i18n"
import { MODE, setMany } from "../form"
import { Kept, NumField, Row, SketchField, SwitchRow, type FormCtx } from "../../ui/form-fields"

export function ExtrudeFields({ ctx }: { ctx: FormCtx }) {
  const { draft: d, set } = ctx
  const cut = d.mode === "cut"
  const other = (["until", "thin", "draft", "onto"] as const).filter((k) => d[k] !== undefined)
  return (
    <>
      <SketchField ctx={ctx} />
      <Row label={t("加料还是切除", "Add or remove")}>
        <Segmented size="sm" aria-label={t("加料还是切除", "Add or remove")} value={cut ? "cut" : "add"} options={MODE()} onValueChange={(v) => set(["mode"], v === "add" ? undefined : v)} />
      </Row>
      <Row label={t("方向", "Direction")}>
        <Segmented
          size="sm"
          aria-label={t("方向", "Direction")}
          value={(d.direction as string | undefined) ?? "normal"}
          options={[
            { value: "normal", label: t("沿法向", "Along normal") },
            { value: "reverse", label: t("反向", "Reversed") },
            { value: "both", label: t("两侧", "Both sides") },
          ]}
          onValueChange={(v) => set(["direction"], v === "normal" ? undefined : v)}
        />
      </Row>
      {cut && (
        <SwitchRow
          label={t("贯穿全部", "Through all")}
          checked={Boolean(d.through)}
          onChange={(on) => setMany(set, [[["through"], on || undefined], [["distance"], on ? undefined : (d.distance ?? 10)]])}
        />
      )}
      {!d.through && d.until === undefined && <NumField ctx={ctx} path={["distance"]} label={d.direction === "both" ? t("距离（两侧加起来）", "Distance (both sides together)") : t("距离", "Distance")} />}
      {other.length > 0 && <Kept names={other} />}
    </>
  )
}
