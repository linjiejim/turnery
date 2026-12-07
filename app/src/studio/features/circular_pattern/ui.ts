import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { lacks } from "../form"
import type { OpForm, OpUi } from "../ui"

export const circular_pattern = {
  icon: () => "pattern",
  form: {
    fields: ["features", "axis", "count", "angle"],
    needs: "solid and tool",
    idBase: () => "ring",
    start: ({ last }) => ({ features: last ? [last] : [], axis: "Z", count: 6 }),
    missing: (d) => (lacks(d, "features") ? t("选要复制的特征", "Choose the features to copy") : null),
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"circular_pattern">>
