import type { FeatureOf } from "../../dsl"
import type { OpUi } from "../ui"

export const thread = { icon: () => "thread" } satisfies OpUi<FeatureOf<"thread">>
