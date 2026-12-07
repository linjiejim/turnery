import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { lacks, TOP } from "../form"
import type { OpForm, OpUi } from "../ui"

export const sketch = {
  icon: () => "sketch",
  form: {
    fields: ["on", "shapes"],
    needs: "nothing",
    idBase: () => "sketch",
    start: ({ solid }) => (solid ? { on: { plane: "XY", face: { ...TOP } }, shapes: [{ type: "circle", d: 10 }] } : { on: { plane: "XY" }, shapes: [{ type: "rect", w: 40, h: 30 }] }),
    missing: (d) => (lacks(d, "shapes") ? t("至少要一个图形", "Needs at least one shape") : null),
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"sketch">>
