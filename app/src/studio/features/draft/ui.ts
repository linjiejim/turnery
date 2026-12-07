import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { lacks } from "../form"
import type { OpForm, OpUi } from "../ui"

export const draft = {
  icon: () => "draft",
  form: {
    fields: ["faces", "angle", "neutral"],
    needs: "solid",
    idBase: () => "draft",
    start: () => ({ angle: 3, neutral: { plane: "XY" } }),
    missing: (d) => (lacks(d, "faces") ? t("在模型上选要拔模的面", "Pick the faces to draft on the model") : null),
    pickFirst: "faces",
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"draft">>
