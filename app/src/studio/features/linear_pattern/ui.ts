import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { lacks } from "../form"
import type { OpForm, OpUi } from "../ui"

export const linear_pattern = {
  icon: () => "pattern",
  form: {
    fields: ["features", "dir", "count", "spacing", "dir2", "count2", "spacing2"],
    needs: "solid and tool",
    idBase: () => "pattern",
    start: ({ last }) => ({ features: last ? [last] : [], dir: "+X", count: 3, spacing: 10 }),
    missing: (d) => (lacks(d, "features") ? t("选要复制的特征", "Choose the features to copy") : null),
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"linear_pattern">>
