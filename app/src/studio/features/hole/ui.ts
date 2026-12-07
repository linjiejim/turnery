import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { lacks, TOP } from "../form"
import type { OpForm, OpUi } from "../ui"

export const hole = {
  icon: () => "hole",
  form: {
    fields: ["on", "at", "d", "standard", "depth", "reverse"],
    needs: "solid",
    idBase: () => "hole",
    start: () => ({ on: { plane: "XY", face: { ...TOP } }, at: [[0, 0]], d: 5 }),
    missing: (d) => (lacks(d, "at") ? t("至少要一个孔心", "Needs at least one hole center") : null),
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"hole">>
