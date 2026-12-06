import { Segmented } from "@/components/ui/segmented"
import { Select } from "@/components/ui/select"
import { t } from "@/lib/i18n"
import { SCREW_SIZES } from "../../holes"
import { clean, setMany } from "../form"
import { Kept, NumField, PlaneField, PointsField, Row, SwitchRow, type FormCtx } from "../../ui/form-fields"

export function HoleFields({ ctx }: { ctx: FormCtx }) {
  const { draft: d, set } = ctx
  return (
    <>
      <PlaneField ctx={ctx} path={["on"]} label={t("孔口在哪个面上", "Where the hole opens")} />
      <PointsField ctx={ctx} path={["at"]} label={t("孔心（草图坐标）", "Hole centers (sketch coordinates)")} min={1} />
      <HoleSize ctx={ctx} />
      <NumField ctx={ctx} path={["depth"]} label={t("深度", "Depth")} optional placeholder={t("贯穿", "Through")} />
      <SwitchRow label={t("反过来钻（沿法向）", "Drill the other way (along the normal)")} checked={Boolean(d.reverse)} onChange={(on) => set(["reverse"], on || undefined)} />
      {(d.cbore !== undefined || d.csink !== undefined) && <Kept names={["cbore", "csink"].filter((k) => d[k] !== undefined)} />}
    </>
  )
}

const FITS = () => [
  { value: "clearance", label: t("过孔", "Clearance") },
  { value: "close", label: t("精配过孔", "Close fit") },
  { value: "tap", label: t("螺纹孔", "Tapped") },
  { value: "insert", label: t("热熔螺母孔", "Heat-set insert") },
]

/** A plain diameter, or a standard hole for a metric screw. */
function HoleSize({ ctx }: { ctx: FormCtx }) {
  const std = ctx.draft.standard as { size: string; fit?: string; head?: string } | undefined
  return (
    <div className="space-y-3">
      <Row label={t("孔径", "Size")}>
        <Segmented
          size="sm"
          aria-label={t("孔径", "Size")}
          value={std ? "standard" : "d"}
          options={[
            { value: "d", label: t("直径", "Diameter") },
            { value: "standard", label: t("标准螺钉孔", "Screw hole") },
          ]}
          onValueChange={(v) => setMany(ctx.set, v === "standard" ? [[["d"], undefined], [["standard"], { size: "M3" }]] : [[["standard"], undefined], [["d"], 5]])}
        />
      </Row>
      {std ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <Row label={t("螺钉规格", "Screw size")}>
              <Select aria-label={t("螺钉规格", "Screw size")} value={std.size} options={SCREW_SIZES.map((x) => ({ value: x, label: x }))} onValueChange={(v) => ctx.set(["standard"], { ...std, size: v })} />
            </Row>
            <Row label={t("用途", "Fit")}>
              <Select aria-label={t("用途", "Fit")} value={std.fit ?? "clearance"} options={FITS()} onValueChange={(v) => ctx.set(["standard"], clean({ ...std, fit: v === "clearance" ? undefined : v, head: v === "clearance" || v === "close" ? std.head : undefined }))} />
            </Row>
          </div>
          {(std.fit ?? "clearance") !== "tap" && std.fit !== "insert" && (
            <Row label={t("沉头", "Head recess")}>
              <Segmented
                size="sm"
                aria-label={t("沉头", "Head recess")}
                value={std.head ?? "none"}
                options={[
                  { value: "none", label: t("没有", "None") },
                  { value: "cbore", label: t("沉孔", "Counterbore") },
                  { value: "csink", label: t("埋头", "Countersink") },
                ]}
                onValueChange={(v) => ctx.set(["standard"], clean({ ...std, head: v === "none" ? undefined : v }))}
              />
            </Row>
          )}
        </>
      ) : (
        <NumField ctx={ctx} path={["d"]} label={t("直径", "Diameter")} />
      )}
    </div>
  )
}
