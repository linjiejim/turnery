import type { FeatureOf } from "../../dsl"
import type { OpUi } from "../ui"

export const rib = { icon: () => "rib" } satisfies OpUi<FeatureOf<"rib">>
