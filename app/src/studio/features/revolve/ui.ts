import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { freeSketch, lacks } from "../form"
import type { OpForm, OpUi } from "../ui"

export const revolve = {
  icon: () => "revolve",
  form: {
    fields: ["sketch", "axis", "angle", "mode"],
    needs: "free sketch",
    idBase: () => "revolve",
    start: ({ tree, at }) => ({ sketch: freeSketch(tree, at), axis: "Z" }),
    missing: (d) => (lacks(d, "sketch") ? t("选一个草图", "Choose a sketch") : null),
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"revolve">>
