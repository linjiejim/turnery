import { t } from "../../../lib/i18n"
import type { FeatureOf } from "../../dsl"
import { freeSketch, lacks } from "../form"
import type { OpForm, OpUi } from "../ui"

export const extrude = {
  // A cut extrude reads as a cut.
  icon: (f) => (f.mode === "cut" ? "cut" : "extrude"),
  form: {
    fields: ["sketch", "distance", "mode", "direction", "through"],
    needs: "free sketch",
    idBase: (preset) => (preset?.mode === "cut" ? "cut" : "extrude"),
    start: ({ tree, at, preset }) => ({ sketch: freeSketch(tree, at), ...(preset?.mode === "cut" ? { mode: "cut", through: true } : { distance: 10 }) }),
    missing: (d) =>
      lacks(d, "sketch")
        ? t("选一个草图", "Choose a sketch")
        : d.distance === undefined && !d.through && d.until === undefined
          ? t("写拉伸距离，或者选贯穿", "Give a distance, or choose through all")
          : null,
  } satisfies OpForm,
} satisfies OpUi<FeatureOf<"extrude">>
