import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { lacks, TOP } from "../form"
import type { OpForm, OpUi } from "../ui"

export const shell = {
  icon: () => "shell",
  form: {
    fields: ["open", "t"],
    needs: "solid",
    idBase: () => "shell",
    start: () => ({ open: { ...TOP }, t: 2 }),
    missing: (d) => (lacks(d, "open") ? t("在模型上选开口的面", "Pick the open faces on the model") : null),
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"shell">>
