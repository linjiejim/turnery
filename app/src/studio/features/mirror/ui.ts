import type { FeatureOf } from "../../dsl"
import type { OpForm, OpUi } from "../ui"

export const mirror = {
  icon: () => "mirror",
  form: {
    fields: ["plane", "offset", "features"],
    needs: "solid",
    idBase: () => "mirror",
    start: ({ last }) => ({ plane: "YZ", ...(last ? { features: [last] } : {}) }),
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"mirror">>
