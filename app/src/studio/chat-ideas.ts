import { t } from "@/lib/i18n"

/**
 * What to say first in the site's chat, for an empty part: a click puts it in the input. Requests from the
 * evaluation set (evals.ts: flange, mug, plate-holes) that a small model builds reliably, so a first try ends
 * in a part. A new one goes through the evaluation first.
 */
export const BUILD_IDEAS = [
  t("做一个法兰盘：外径 120、厚 10 的圆盘，中心 ⌀40 通孔，在 ⌀90 的圆周上均布 6 个 ⌀8 通孔。", "Make a flange: a disc 120 across and 10 thick, a ⌀40 through hole in the center, and six ⌀8 through holes evenly spaced on a ⌀90 circle."),
  t("做一个杯子：外径 80、高 100，壁厚 3，杯口开口，杯底外缘 R5 圆角。", "Make a cup: 80 across, 100 high, 3 mm walls, open at the top, with an R5 round on the bottom edge."),
  t("做一块 100×60×5 的安装板，四角各一个 ⌀6 的通孔，孔中心离两条边各 8 mm。", "Make a 100×60×5 mounting plate with a ⌀6 through hole in each corner, centered 8 mm from both edges."),
]
