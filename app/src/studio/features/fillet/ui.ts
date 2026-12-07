import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { lacks } from "../form"
import type { OpForm, OpUi } from "../ui"

export const fillet = {
  icon: () => "fillet",
  form: {
    fields: ["edges", "r"],
    needs: "solid",
    idBase: () => "fillet",
    start: () => ({ r: 2 }),
    missing: (d) => (lacks(d, "edges") ? t("在模型上选边", "Pick the edges on the model") : null),
    pickFirst: "edges",
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"fillet">>
