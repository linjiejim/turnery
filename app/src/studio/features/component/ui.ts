import type { FeatureOf } from "../../dsl"
import type { OpUi } from "../ui"

export const component = { icon: () => "boolean" } satisfies OpUi<FeatureOf<"component">>
