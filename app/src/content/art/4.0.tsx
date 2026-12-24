import { Axes, Curve, Dot, Line, Word, type ChapterArt } from "jim-learn/kit/art"
import { DEFAULTS, unitCost } from "@/content/lessons/process-cost.model"
import { t } from "@/lib/i18n"
import { ACCENT } from "./parts"

/** Cost of one part by the lesson's own model and example figures: a silicone mold every 20 castings, a steel one for good. */
const casting = (q: number) => unitCost(DEFAULTS.urethane, q)
const molding = (q: number) => unitCost(DEFAULTS.injection, q)

const BOX = { x: 44, y: 22, w: 228, h: 122 }
/** Quantity 1 to 100,000 across and cost of one part 2.5 to 63,000 up, both logarithmic. */
const up = (cost: number) => (Math.log10(cost) - 0.4) / 4.4
const quantity = (q: number) => Math.log10(q) / 5
const EVEN = 566
const [ex, ey] = [BOX.x + BOX.w * quantity(EVEN), BOX.y + BOX.h * (1 - up(molding(EVEN)))]

export default {
  // cost of one part by quantity: a mold is absurd for one part and cheapest for thousands; it passes casting at 566
  "process-cost": (
    <>
      <Axes {...BOX} />
      <Curve {...BOX} f={(v) => up(casting(10 ** (5 * v)))} tone="mid" steps={240} />
      <Curve {...BOX} f={(v) => up(molding(10 ** (5 * v)))} color={ACCENT} steps={120} />
      <Line d={`M${ex} ${ey}V${BOX.y + BOX.h}`} color={ACCENT} dash />
      <Dot x={ex} y={ey} r={5.5} color={ACCENT} tone="ink" />
      <Word x={ex} y={160} size={14} middle color={ACCENT}>
        {EVEN}
      </Word>
      <Word x={BOX.x + BOX.w} y={88} size={13} end tone="mid">
        {t("复模", "Casting")}
      </Word>
      <Word x={BOX.x + BOX.w} y={124} size={13} end color={ACCENT}>
        {t("注塑", "Molding")}
      </Word>
      <Word x={BOX.x} y={160} size={12} middle tone="mid">
        1
      </Word>
      <Word x={BOX.x + BOX.w - 6} y={160} size={12} middle tone="mid">
        100,000
      </Word>
    </>
  ),
} satisfies ChapterArt
