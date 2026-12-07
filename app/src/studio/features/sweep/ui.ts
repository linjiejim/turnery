import type { FeatureOf } from "../../dsl"
import type { OpUi } from "../ui"

export const sweep = { icon: () => "sweep" } satisfies OpUi<FeatureOf<"sweep">>
