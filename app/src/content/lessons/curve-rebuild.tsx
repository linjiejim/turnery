import type { ReactNode } from "react"
import { CircleCheck, CircleDashed } from "lucide-react"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { COMB, MAX_POINTS, RebuildScene, WIGGLY, type RebuildDegree, type RebuildState } from "./curve-rebuild.scene"
import { DIGITIZED, ORIGINAL_INFLECTIONS, TOL, fewest } from "./curve-rebuild.data"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.1.2 「曲线质量与重建」: a traced curve and its comb → rebuild from few points → too many points →
 * the fewest points → fitting to a tolerance. Played step by step (docs/specs/2026-11-30-lesson-playback.md):
 * each step steps the point count (or the degree, or the tolerance) to its result, both can be turned, and
 * the two ways it goes wrong are drawn: too few points leave the tolerance band, too many (or a tolerance
 * tighter than the data) bring the inflections back.
 *
 * The numbers in `say` (46 points, 30 inflections, 3 mm at 4 points, 8 points, 0.1 mm at 30, 7 at degree 5)
 * come from the seeded data in curve-rebuild.data.ts; change the data and they change too.
 */
type Ctx = StepCtx<RebuildState, RebuildScene>

const TOLS = [1, 0.5, 0.2, 0.1]
/** About how far off the traced points are (curve-rebuild.data.ts). */
const DATA_ERROR = 0.3

function PointSlider({ s, c }: Ctx) {
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={t("重建点数", "Rebuild point count")}
      unit=""
      value={s.count}
      min={s.degree + 1}
      max={MAX_POINTS}
      onChange={(v) => c.setCount(v)}
      hint={t(`原曲线有 ${DIGITIZED} 个控制点。`, `The original curve has ${DIGITIZED} control points.`)}
    />
  )
}

function Quality({ s, tol = TOL }: { s: RebuildState; tol?: number }) {
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2">
      <Readout label={t("最大偏差", "Max deviation")} value={s.dev.toFixed(2)} unit="mm" tone={s.dev < tol ? "success" : "warning"} />
      <Readout label={t("拐点", "Inflections")} value={s.inflections} tone={s.inflections ? "warning" : "success"} />
      <div className="mt-1">
        <Readout label={t("控制点", "Control points")} value={s.count} />
        <Readout label={t("跨度", "Spans")} value={s.count - s.degree} />
      </div>
    </div>
  )
}

function DegreeSwitch({ s, c }: Ctx) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("阶数", "Degree")}</span>
      <Segmented
        size="sm"
        aria-label={t("阶数", "Degree")}
        value={String(s.degree)}
        onValueChange={(d) => c.setDegree(Number(d) as RebuildDegree)}
        options={[
          { value: "3", label: t("3 阶", "Degree 3") },
          { value: "5", label: t("5 阶", "Degree 5") },
        ]}
      />
    </div>
  )
}

function TolSwitch({ s, c }: Ctx) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("公差", "Tolerance")}</span>
      <Segmented
        size="sm"
        aria-label={t("公差", "Tolerance")}
        value={String(s.tol)}
        onValueChange={(v) => c.setTol(Number(v))}
        options={TOLS.map((x) => ({ value: String(x), label: `${x} mm` }))}
      />
    </div>
  )
}

/** Why the drawing says it failed: out of tolerance, or inflections (too many points, or a tolerance too tight). */
function Failures({ s }: { s: RebuildState }) {
  if (s.counting) return null
  const tol = s.step === 4 ? s.tol : TOL
  const spans = s.count - s.degree
  // Degree 5 is a way out only where it can be switched and has enough points (degree + 1).
  const higher = s.step >= 3 && s.degree === 3 && s.count >= 6
  return (
    <>
      {s.dev >= tol && (
        <Hint tone="warning">
          {t(
            `点太少：${s.count} 个点、${s.degree} 阶只有 ${spans} 个跨度，弯不出原曲线的形状，最大偏差 ${s.dev.toFixed(2)} mm 超出 ${tol} mm 的公差。${higher ? "加点，或者同样的点数换 5 阶试试。" : "加点。"}`,
            `Too few points: ${s.count} points at degree ${s.degree} make only ${spans} span${spans === 1 ? "" : "s"}, not enough to bend like the original, and the max deviation of ${s.dev.toFixed(2)} mm is past the ${tol} mm tolerance. ${higher ? "Add points, or try degree 5 with the same points." : "Add points."}`,
          )}
        </Hint>
      )}
      {s.inflections > 0 &&
        (s.step === 4 ? (
          <Hint tone="warning">
            {t(
              `${s.inflections} 个拐点：公差 ${s.tol} mm 比描点误差（约 ${DATA_ERROR} mm）还紧，满足它的唯一办法就是把误差也描出来。放宽公差，或者先把数据测准。`,
              `${s.inflections} inflections: a ${s.tol} mm tolerance is tighter than the error in the traced points (about ${DATA_ERROR} mm), and the only way to meet it is to trace the errors too. Loosen it, or measure the data more accurately first.`,
            )}
          </Hint>
        ) : (
          <Hint tone="warning">
            {t(
              `${s.inflections} 个拐点：点多了，曲线有余力去贴描点里的误差。偏差再小，放到反光的外壳上，高光也会扭。减点，减到曲率梳不再换边。`,
              `${s.inflections} inflections: with more points, the curve has room to follow the errors in the traced points. However small the deviation, on a glossy housing the highlight would wriggle. Take points away until the comb stops switching sides.`,
            )}
          </Hint>
        ))}
    </>
  )
}

function CombControls({ s, c }: Ctx) {
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <span className="text-small font-medium">{t("曲率梳", "Curvature comb")}</span>
        <Segmented
          size="sm"
          aria-label={t("曲率梳", "Curvature comb")}
          value={s.showComb ? "on" : "off"}
          onValueChange={(v) => c.setComb(v === "on")}
          options={[
            { value: "off", label: t("关", "Off") },
            { value: "on", label: t("开", "On") },
          ]}
        />
      </div>
      <ParamSlider
        className="px-0"
        label={t("梳齿长度", "Comb length")}
        unit="%"
        value={Math.round((s.combScale / COMB) * 100)}
        min={40}
        max={250}
        step={10}
        onChange={(v) => c.setCombScale((COMB * v) / 100)}
        hint={t("只是显示比例：调长调短，换边的地方不变。", "Only a display scale: longer or shorter, the comb switches sides in the same places.")}
      />
      {s.showComb && (
        <Hint tone="warning">
          {t(
            `${ORIGINAL_INFLECTIONS} 个拐点：曲线必须穿过每一个描点，每个点的误差它都得跟着拐一下，曲率就上下跳。设计里本来一个拐点都没有。`,
            `${ORIGINAL_INFLECTIONS} inflections: the curve has to pass through every traced point, so it turns with every point's error and the curvature jumps up and down. The design had none.`,
          )}
        </Hint>
      )}
    </div>
  )
}

function Check({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <li className={cn("flex items-center gap-2 text-small", done ? "text-success" : "text-muted-foreground")}>
      {done ? <CircleCheck className="size-4" /> : <CircleDashed className="size-4" />}
      {children}
    </li>
  )
}

function Checklist({ s, c }: Ctx) {
  const within = s.dev < TOL
  const smooth = s.inflections === 0
  const fewestNow = within && smooth && !c.canDropOne()
  return (
    <ul className="mt-3 space-y-1 rounded-md bg-sunken px-3 py-2">
      <Check done={within}>{t(`最大偏差 < ${TOL} mm`, `Max deviation < ${TOL} mm`)}</Check>
      <Check done={smooth}>{t("没有拐点（曲率梳不换边）", "No inflections (the comb never switches sides)")}</Check>
      <Check done={fewestNow}>{t("点数最少：再减一个就不行", "Fewest points: one fewer would fail")}</Check>
    </ul>
  )
}

const STEPS: StepDef<RebuildState, RebuildScene>[] = [
  {
    title: t("描出来的曲线", "A traced curve"),
    label: t("曲率梳", "Comb"),
    say: t(
      "这条曲线照着样件描了 46 个点，每个点都有零点几毫米的误差。曲线穿过了每一个点，肉眼看着很顺。打开曲率梳，梳齿来回换边 30 次，也就是 30 个拐点，设计里本来一个都没有。",
      "This curve was traced from a sample part: 46 points, each a few tenths of a millimetre off. It passes through every one of them and looks smooth to the eye. Turn on the curvature comb: the teeth switch sides 30 times, 30 inflections the design never had.",
    ),
    // 「打开曲率梳」 is said about halfway.
    show: ({ c, at }) => at(0.5, () => c.revealComb()),
    params: (ctx) => <CombControls {...ctx} />,
    body: byLocale(
      <>
        <p>曲线质量不看「顺不顺眼」，要看曲率：放在反光的外壳上，曲率的抖动就是一条扭来扭去的高光。</p>
        <p>曲率梳在曲线上每一处立一根齿，齿越长，那里弯得越急。齿从曲线的一侧换到另一侧，说明曲线从往一边弯变成往另一边弯，这一点叫拐点。梳齿多长只是显示比例，要看的是包络线顺不顺、有没有换边。</p>
      </>,
      <>
        <p>Curve quality isn't judged by eye; it's judged by curvature. On a glossy housing, wobbling curvature shows up as a highlight that wriggles.</p>
        <p>
          A curvature comb stands a tooth at every place on the curve, longer where it bends more sharply. When the teeth cross to the other side, the curve has gone from bending one way to bending
          the other: that place is an inflection. How long the teeth are is only a display scale; what you look at is whether the envelope is smooth and whether it switches sides.
        </p>
      </>,
    ),
    task: { label: t("想自己试：把梳齿调长调短，看换边的地方变不变", "If you like: make the comb longer and shorter, and see whether it switches sides in other places"), done: (s) => s.scaledComb },
    extra: ({ c }) => (
      <Predict
        question={t("这条曲线看着挺顺。打开曲率梳，会看到什么？", "This curve looks smooth. What will the curvature comb show?")}
        options={byLocale(["一条平滑的拱形", "梳齿密密麻麻、来回换边", "梳齿全部为 0"], ["A smooth arch", "A dense comb flipping from side to side", "All the teeth at zero"])}
        answer={1}
        explain={t(
          `描点的误差被曲线老老实实地穿过了，曲率跟着上下跳，梳齿换边 ${ORIGINAL_INFLECTIONS} 次。每一次换边都是一个拐点，设计里本来一个都没有。`,
          `The curve faithfully passes through every error in the traced points, so the curvature jumps up and down and the comb switches sides ${ORIGINAL_INFLECTIONS} times. Each switch is an inflection point, and the design had none.`,
        )}
        onReveal={() => c.revealComb()}
      />
    ),
  },
  {
    title: t("重建：从少点开始", "Rebuild: start with few points"),
    label: t("重建", "Rebuild"),
    say: t(
      "重建，就是按给定的点数和阶数，重新拟合一条曲线去贴原来那条。从 4 个点开始：点太少，跟不上形状，最大偏差约 3 mm，远超 0.5 mm 的公差。一个个往上加，加到 8 个点，偏差才进了公差。",
      "Rebuilding fits a new curve, with the point count and degree you give, to the original. Start with 4 points: too few to follow the shape, the deviation is about 3 mm, far past the 0.5 mm tolerance. Add them one at a time: at 8 points the deviation is back within tolerance.",
    ),
    // 「一个个往上加」 starts about three quarters in.
    show: ({ c, at }) => at(0.72, () => c.countTo(fewest(3), 1600)),
    params: (ctx) => (
      <>
        <PointSlider {...ctx} />
        <Quality s={ctx.s} />
        <Failures s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>重建出来的新曲线，节点均匀分布，控制点也排得整齐。点数减去阶数就是跨度数：4 个点、3 阶只有 1 个跨度，整条曲线只有一段，弯不出原来的形状。</p>
        <p>曲线下方是偏差图：沿曲线每一处，新曲线离原曲线多远，放大 30 倍画出来。虚线是 ±{TOL} mm 的公差带，偏差图要全部留在带子里。</p>
      </>,
      <>
        <p>
          The rebuilt curve has evenly spaced knots and neatly lined-up control points. The point count minus the degree is the span count: 4 points at degree 3 make 1 span, the whole curve in one
          piece, which can't bend like the original.
        </p>
        <p>
          Under the curve is a deviation plot: how far the new curve is from the original at each place along it, drawn 30 times larger. The dashed lines are the ±{TOL} mm tolerance band, and the
          whole plot has to stay inside it.
        </p>
      </>,
    ),
    task: {
      label: t("想自己试：把点数拖回 4，再一个个加，找到刚好进公差的点数", "If you like: drag the count back to 4, then add points one at a time and find the count that just gets within tolerance"),
      done: (s) => s.under,
    },
    note: t(
      "Rhino 的 Rebuild 填点数和阶数，按「预览」后显示最大偏差。Alias 用 Curve Edit > Rebuild Curve，或在控制面板里直接改阶数和跨度数，提示行给出新旧曲线的最大偏差。",
      "Rhino's Rebuild takes a point count and a degree, and shows the maximum deviation after you click Preview. In Alias, use Curve Edit > Rebuild Curve, or change the degree and span count directly in the Control Panel; the prompt line reports the largest deviation between old and new.",
    ),
  },
  {
    title: t("点多了会怎样", "What too many points do"),
    label: t("拐点", "Inflections"),
    say: t(
      "进了公差，再多加点好不好？偏差还会降，可曲线有了多余的自由，开始去贴描点里的误差。加到 30 个点，偏差只有 0.1 mm 左右，曲率梳却又抖起来，冒出一串拐点。",
      "Within tolerance, are more points better? The deviation keeps falling, but the curve gains spare freedom and starts following the errors in the traced points. At 30 points the deviation is about 0.1 mm, yet the comb wobbles again, with a string of inflections.",
    ),
    // 「加到 30 个点」 is said about halfway.
    show: ({ c, at }) => at(0.48, () => c.countTo(WIGGLY, 2400)),
    params: (ctx) => (
      <>
        <PointSlider {...ctx} />
        <Quality s={ctx.s} />
        <Failures s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>最大偏差只说明新曲线离原曲线有多近，说明不了它顺不顺。偏差降了、曲率梳却抖了，这条曲线反而更差。</p>
        <p>拐点也不是随点数一点点变多的：3 阶从 13 个点起，拐点时有时无；过了 20 个点，就成串地冒出来。所以每改一次点数，都要重新看一眼曲率梳。</p>
      </>,
      <>
        <p>The max deviation only says how close the new curve is to the original, not how smooth it is. A lower deviation with a wobbling comb is a worse curve, not a better one.</p>
        <p>
          Nor do inflections grow steadily with the point count: at degree 3 they come and go from 13 points on, and past 20 they appear in strings. So every time the count changes, look at the comb
          again.
        </p>
      </>,
    ),
    task: { label: t("想自己试：从 8 个点往上一个个加，找到拐点第一次冒出来的点数", "If you like: add points one at a time from 8, and find where the first inflections appear"), done: (s) => s.sawWiggle },
    extra: ({ c }) => (
      <Predict
        question={t("把点数加到 30，偏差和曲率梳会怎样？", "If you go up to 30 points, what happens to the deviation and the comb?")}
        options={byLocale(
          ["偏差更小，曲线也更顺", "偏差更小，但曲率梳又开始抖", "偏差反而变大"],
          ["The deviation drops and the curve gets smoother", "The deviation drops, but the comb starts wobbling again", "The deviation actually goes up"],
        )}
        answer={1}
        explain={t(
          "点越多，曲线越能贴住原始数据，包括里面的误差。偏差降到了零点一毫米左右，代价是一串拐点：这就是「点越多越抖」。",
          "The more points, the more closely the curve can follow the original data, errors and all. The deviation falls to about a tenth of a millimetre, at the price of a string of inflections: more points, more wiggles.",
        )}
        onReveal={() => c.setCount(WIGGLY)}
      />
    ),
  },
  {
    title: t("最少的点", "The fewest points"),
    label: t("最少点数", "Fewest points"),
    say: t(
      "好曲线的标准：在公差内，点数最少，没有多余的拐点。从 30 个点往下减，3 阶减到 8 个正好；再减到 7 个，偏差就超了。同样 7 个点换成 5 阶，又回到公差里。",
      "A good curve is within tolerance, with the fewest points and no extra inflections. Coming down from 30 points, degree 3 is right at 8; at 7 the deviation is over. Keep those 7 points at degree 5, and it is back within tolerance.",
    ),
    show: ({ c, at }) => {
      // 「往下减」 a third in, 「再减到 7 个」 past halfway, 「换成 5 阶」 three quarters in (by the clip).
      at(0.31, () => c.countTo(fewest(3), 1600))
      at(0.56, () => c.countTo(fewest(3) - 1, 300))
      at(0.74, () => c.degreeTo(5))
    },
    params: (ctx) => (
      <>
        <DegreeSwitch {...ctx} />
        <PointSlider {...ctx} />
        <Checklist {...ctx} />
        <Failures s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>点少，曲线就没有余力去抖；控制点少而整齐，以后改形也容易。所以先满足公差，再求点数最少：再减一个就超出公差，才算找到了。</p>
        <p>同样的点数，5 阶的跨度更少（跨度数 = 点数 − 阶数）：7 个点在 3 阶是 4 个跨度，在 5 阶只有 2 个。每一段更长、更「硬」，同样的点数下更光顺。</p>
      </>,
      <>
        <p>
          With few points, the curve has no room to wobble, and a small, tidy set of control points is easy to reshape later. So meet the tolerance first, then look for the fewest points: you've found
          it when one fewer leaves the tolerance.
        </p>
        <p>
          For the same number of points, degree 5 has fewer spans (spans = points − degree): 7 points make 4 spans at degree 3, only 2 at degree 5. Each span is longer and stiffer, so it is smoother
          for the same number of points.
        </p>
      </>,
    ),
    task: { label: t("想自己试：换回 3 阶，从多往少减，三项都打勾时停", "If you like: switch back to degree 3, take points away, and stop when all three are ticked"), done: (s) => s.best },
    extra: ({ s, c }) =>
      s.best ? (
        <Hint>
          {t(
            `找到了。${s.degree} 阶最少 ${c.minimum()} 个点；换另一个阶数，也找找它的最少点数。`,
            `Found it: ${c.minimum()} points is the fewest at degree ${s.degree}. Switch to the other degree and find its minimum too.`,
          )}
        </Hint>
      ) : null,
  },
  {
    title: t("按公差拟合", "Fitting to a tolerance"),
    label: t("公差拟合", "Fit to tolerance"),
    say: t(
      "另一种做法是只给公差，让软件自己定点数。公差要按数据的精度来定，这批描点的误差约 0.3 mm。公差给 0.5 mm，8 个点就够；收紧到 0.1 mm，点数涨到 30 个，曲线又在描噪声了。",
      "The other way is to give only a tolerance and let the software choose the point count. Set it from the data's accuracy: these traced points are off by about 0.3 mm. At 0.5 mm, 8 points do; tighten it to 0.1 mm and it takes 30, and the curve is tracing the noise again.",
    ),
    // 「收紧到 0.1 mm」 two thirds in.
    show: ({ c, at }) => at(0.66, () => c.tolTo(0.1)),
    params: (ctx) => (
      <>
        <TolSwitch {...ctx} />
        <DegreeSwitch {...ctx} />
        <Quality s={ctx.s} tol={ctx.s.tol} />
        <Failures s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>这里的做法是从少往多加点，直到最大偏差进了公差。Rhino 的 FitCrv 就是只给公差，还会在曲率大的地方把节点排密一些；这里简化成均匀节点。</p>
        <p>拟合公差应该比数据误差宽，比设计要求紧。公差比数据误差还紧，满足它的唯一办法就是把误差也描出来；两者冲突时，先回去把数据测准。</p>
      </>,
      <>
        <p>
          Here, points are added from few to many until the max deviation is inside the tolerance. Rhino's FitCrv takes only a tolerance too, and it also packs knots closer where the curvature is high;
          here it is simplified to evenly spaced knots.
        </p>
        <p>
          A fitting tolerance should be looser than the error in the data and tighter than the design requires. Tighter than the data, and the only way to meet it is to trace the errors too; when the
          two clash, go back and measure the data more accurately first.
        </p>
      </>,
    ),
    task: { label: t("想自己试：把公差收到 0.1 mm，再换 5 阶比一比", "If you like: tighten the tolerance to 0.1 mm, then compare degree 5"), done: (s) => s.triedTight },
    note: t(
      "Alias 的 Rebuild Curve 也有按曲率加点（Curvature）、减少跨度（Reduce Spans）等方式。Rhino 说点数，Alias 说跨度数：点数 = 跨度数 + 阶数。",
      "Alias's Rebuild Curve also offers adding points by curvature (Curvature) and removing spans (Reduce Spans), among others. Rhino talks in points, Alias in spans: points = spans + degree.",
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this rebuild, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先看原曲线：打开曲率梳数拐点，弄清描点误差有多大（这里约 0.3 mm）",
      "定公差：比数据误差宽，比设计要求紧（这里 0.5 mm）",
      "3 阶、均匀节点，从少点开始重建，一个个加，直到最大偏差进公差",
      "看曲率梳：冒出拐点，就是点太多或公差太紧，退回去",
      "再减一个点试试：超出公差了，才算最少；点数还嫌多，换 5 阶比一比",
    ],
    prompt:
      "把上视基准面 XY 上这条描出来的曲线重建一下。它是穿过 46 个描点的插值曲线，描点误差约 0.3 mm，设计上是一条没有拐点的外凸弧线。用 3 阶、均匀节点重建，两个端点不动；最大偏差小于 0.5 mm，曲率梳不能换边（一个拐点都不要），在这个前提下控制点越少越好。做完告诉我点数、跨度数和最大偏差，再减一个点试试，说明为什么不行。",
    check: [
      "最大偏差要它量出来报数，别只看两条线重不重合",
      "打开曲率梳看换边：偏差更小不等于更好，点多了会把描点误差也描出来",
      "点数是不是最少：让它再减一个，偏差应该超出公差",
      "公差不能比数据误差还紧：0.3 mm 误差的数据给 0.05 mm 公差，只能描出噪声",
      "点数和跨度数别混：跨度数 = 点数 − 阶数，3 阶 8 个点是 5 个跨度；Rhino 说点数，Alias 说跨度数",
    ],
  },
  {
    order: [
      "Look at the original first: turn on the comb, count the inflections, and find out how far off the traced points are (about 0.3 mm here)",
      "Set the tolerance: looser than the data's error, tighter than the design needs (0.5 mm here)",
      "Rebuild at degree 3 with even knots, starting with few points and adding one at a time until the max deviation is within tolerance",
      "Look at the comb: inflections mean too many points or too tight a tolerance, so go back",
      "Try one point fewer: only when that leaves the tolerance is it the fewest; still too many, compare degree 5",
    ],
    prompt:
      "Rebuild this traced curve on the Top plane (XY). It is a curve interpolated through 46 traced points that are off by about 0.3 mm, and by design it is a convex arc with no inflection. Rebuild it at degree 3 with evenly spaced knots, keeping both end points; the max deviation must be under 0.5 mm and the curvature comb must not switch sides (no inflections at all), and within that, use as few control points as possible. When you're done, tell me the point count, the span count and the max deviation, then try one point fewer and say why it doesn't work.",
    check: [
      "Have it measure and report the max deviation; don't go by whether the two curves look on top of each other",
      "Turn on the comb and look for switches: a lower deviation isn't a better curve, and more points trace the errors in the points too",
      "Is it really the fewest? Have it take one point away: the deviation should leave the tolerance",
      "The tolerance mustn't be tighter than the data: give data off by 0.3 mm a 0.05 mm tolerance, and all it can do is trace the noise",
      "Don't mix up points and spans: spans = points − degree, so 8 points at degree 3 are 5 spans; Rhino counts points, Alias counts spans",
    ],
  },
)

const lesson: LessonDef<RebuildState, RebuildScene> = {
  id: "curve-rebuild",
  codes: ["5.1.2"],
  title: t("曲线质量与重建", "Curve quality and rebuilding"),
  create: (v, emit) => new RebuildScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "好曲线：在公差内用最少的点，曲率梳不抖，没有多余的拐点",
      "点越多越贴数据，也越会把数据的误差描出来；公差别比数据精度还紧",
      "Rhino 的 Rebuild / FitCrv、Alias 的 Rebuild Curve 都要看最大偏差；Rhino 说点数，Alias 说跨度数",
    ],
    [
      "A good curve meets the tolerance with the fewest points, with a calm comb and no extra inflections",
      "More points follow the data more closely, errors included; don't set the tolerance tighter than the data's accuracy",
      "Rhino's Rebuild / FitCrv and Alias's Rebuild Curve all report a maximum deviation: check it. Rhino counts points, Alias counts spans",
    ],
  ),
  next: {
    to: "/learn/lesson/curvature-continuity",
    label: t("曲率梳与 G0 / G1 / G2 连续", "Curvature combs and G0 / G1 / G2 continuity"),
    text: t("一条曲线顺了，接下来看两条曲线怎样光顺地接起来。", "One curve is smooth; next, how two curves join smoothly."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>{t("上视基准面 XY", "Top plane XY")}</SceneChip>
      {s.step === 0 ? (
        <SceneChip tone="primary">{t(`原曲线 · ${DIGITIZED} 个点`, `Original · ${DIGITIZED} points`)}</SceneChip>
      ) : (
        <SceneChip tone="primary">
          {t(`重建 · ${s.degree} 阶 · ${s.count} 个点`, `Rebuild · degree ${s.degree} · ${s.count} points`)}
          {s.step === 4 ? t(` · 公差 ${s.tol} mm`, ` · tolerance ${s.tol} mm`) : ""}
        </SceneChip>
      )}
    </div>
  ),
}

export default lesson
