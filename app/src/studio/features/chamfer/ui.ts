import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { lacks } from "../form"
import type { OpForm, OpUi } from "../ui"

export const chamfer = {
  icon: () => "chamfer",
  form: {
    fields: ["edges", "d"],
    needs: "solid",
    idBase: () => "chamfer",
    start: () => ({ d: 1 }),
    missing: (d) => (lacks(d, "edges") ? t("在模型上选边", "Pick the edges on the model") : null),
    pickFirst: "edges",
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"chamfer">>
