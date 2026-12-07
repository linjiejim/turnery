import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { sketchesBefore } from "../form"
import type { OpForm, OpUi } from "../ui"

export const loft = {
  icon: () => "loft",
  form: {
    fields: ["sketches", "ruled", "mode"],
    needs: "two sketches",
    idBase: () => "loft",
    start: ({ tree, at }) => ({ sketches: sketchesBefore(tree, at).slice(-2).map((s) => s.id) }),
    missing: (d) => (((d.sketches as unknown[] | undefined)?.length ?? 0) < 2 ? t("至少选两个草图", "Choose at least two sketches") : null),
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"loft">>
