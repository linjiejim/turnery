import type { FeatureOf } from "../../dsl"
import type { OpUi } from "../ui"

export const split = { icon: () => "cut" } satisfies OpUi<FeatureOf<"split">>
