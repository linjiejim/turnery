import type { FeatureOf } from "../../dsl"
import type { OpUi } from "../ui"

export const importStep = { icon: () => "boolean" } satisfies OpUi<FeatureOf<"import">>
