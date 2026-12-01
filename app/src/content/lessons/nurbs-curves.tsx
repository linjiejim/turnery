import * as React from "react"
import { RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import type { Idea } from "@/components/play/idea-card"
import {
  CORNER_MM,
  CREST,
  EXACT_W,
  MAX_COUNT,
  MID,
  RIPPLE_MM,
  NurbsScene,
  curveOf,
  fmtW,
  gapTo,
  radiusError,
  rippleOf,
  tightest,
  valid,
  wholeCurve,
  type Degree,
  type NurbsState,
  type PullMode,
} from "./nurbs-curves.scene"
import { knotSpans, spansInfluenced } from "./nurbs-curves.nurbs"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.1.1 「NURBS 曲线：控制点、阶数、节点」: control points → local control → degree → knots →
 * edit points → weights. Played (docs/specs/2026-11-30-lesson-playback.md): each step acts its idea
 * out on the curve, and each has a value that breaks when pushed too far: too few points for local
 * control, a degree too low to be smooth, too few points for the degree, an edit point pulled into
 * ripples, a weight that crowds the bend into a corner.
 */
type Ctx = StepCtx<NurbsState, NurbsScene>

const DEGREES: Degree[] = [1, 2, 3, 5]

function DegreeSwitch({ s, c, className = "mt-4" }: Ctx & { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <span className="text-small font-medium">{t("阶数", "Degree")}</span>
      <Segmented
        size="sm"
        aria-label={t("阶数", "Degree")}
        value={String(s.degree)}
        onValueChange={(d) => c.setDegree(Number(d) as Degree)}
        options={DEGREES.map((d) => ({ value: String(d), label: t(`${d} 阶`, String(d)) }))}
      />
    </div>
  )
}

function Structure({ s }: { s: NurbsState }) {
  const spans = s.count - s.degree
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2">
      <Readout label={t("控制点", "Control points")} value={s.count} />
      <Readout label={t("阶数", "Degree")} value={s.degree} />
      <Readout label={t("跨度", "Spans")} value={Math.max(0, spans)} tone={spans >= 1 ? "primary" : "warning"} />
      <div className="mt-1 text-small text-muted-foreground">
        {t(`跨度 = 点数 − 阶数 = ${s.count} − ${s.degree} = ${spans}`, `Spans = points − degree = ${s.count} − ${s.degree} = ${spans}`)}
      </div>
    </div>
  )
}

function Reach({ s }: { s: NurbsState }) {
  if (!valid(s)) return null
  const c = curveOf(s)
  const total = knotSpans(c).length
  const cont = s.degree === 1 ? "C0" : `C${s.degree - 1}`
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2">
      {s.focus !== null && s.focus < s.count ? (
        <Readout label={t(`P${s.focus} 影响`, `P${s.focus} moves`)} value={`${spansInfluenced(c, s.focus)} / ${total}`} unit={t("个跨度", "spans")} tone="primary" />
      ) : (
        <Readout label={t("跨度", "Spans")} value={total} />
      )}
      <div className="mt-1">
        <Readout label={t("每点最多影响", "Each point moves at most")} value={s.degree + 1} unit={t("个跨度", "spans")} />
      </div>
      <div className="mt-1">
        <Readout label={t("节点处连续", "Continuity at knots")} value={cont} />
      </div>
    </div>
  )
}

function KnotVector({ s }: { s: NurbsState }) {
  if (!valid(s)) return null
  const U = curveOf(s).U
  const f = (u: number) => (u === 0 || u === 1 ? String(u) : u.toFixed(2).replace(/^0/, ""))
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2">
      <div className="text-small text-muted-foreground">{t(`节点向量（${U.length} 个 = 点数 + 阶数 + 1）`, `Knot vector (${U.length} values = points + degree + 1)`)}</div>
      <div className="mt-1 font-mono text-caption tabular break-words">{U.map(f).join("  ")}</div>
    </div>
  )
}

function ResetButton({ c }: { c: NurbsScene }) {
  return (
    <Button size="sm" variant="ghost" className="mt-2" onClick={() => c.reset()}>
      <RotateCcw />
      {t("恢复曲线", "Reset the curve")}
    </Button>
  )
}

/** The middle weight on a log scale: pushing (below 1) and pulling (above 1) get the same room, and 0.707 can be found. */
function WeightSlider({ s, c }: Ctx) {
  const id = React.useId()
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between text-small">
        <label htmlFor={id} className="font-medium">
          {t("中间点权重 w", "Middle weight w")}
        </label>
        <span className="font-mono tabular">{fmtW(s.weight)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={-130}
        max={100}
        step={1}
        value={Math.round(Math.log10(s.weight) * 100)}
        onChange={(e) => c.setWeight(10 ** (Number(e.target.value) / 100))}
        className="mt-1 block h-5 w-full cursor-pointer accent-primary"
      />
      <div className="text-caption text-muted-foreground">{t("对数刻度，0.05 到 10：往左推开，往右拉近", "Log scale, 0.05 to 10: left pushes away, right pulls in")}</div>
    </div>
  )
}

function PullParams({ s, c }: Ctx) {
  const r = rippleOf(s)
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <span className="text-small font-medium">{t("拉的是", "Pull")}</span>
        <Segmented
          size="sm"
          aria-label={t("拉的是", "Pull")}
          value={s.pullMode}
          onValueChange={(m) => c.setPull(m as PullMode, s.pull || 20)}
          options={[
            { value: "edit", label: t("中间的编辑点", "Middle edit point") },
            { value: "control", label: t("它的控制点", "Its control point") },
          ]}
        />
      </div>
      <ParamSlider className="px-0" label={t("往上拉", "Pull up")} value={Math.round(s.pull)} min={0} max={50} onChange={(v) => c.setPull(s.pullMode, v)} />
      <div className="rounded-md bg-sunken px-3 py-2">
        <Readout label={t("动了", "Moved")} value={s.moved} unit={t(`个控制点（共 ${s.count} 个）`, `of ${s.count} control points`)} tone={s.moved > 1 ? "primary" : undefined} />
        {r && (
          <div className="mt-1">
            {s.pullMode === "edit" ? (
              <Readout label={t("两侧反向凹下", "Dips the other way")} value={r.dip.toFixed(1)} unit="mm" tone={r.dip >= RIPPLE_MM ? "warning" : undefined} />
            ) : (
              <Readout label={t("离目标还差", "Short of the target by")} value={r.miss.toFixed(1)} unit="mm" />
            )}
          </div>
        )}
      </div>
      {r && s.pullMode === "edit" && r.dip >= RIPPLE_MM && (
        <Hint tone="warning">
          {t(
            `拉过头了：被拉的控制点走得比编辑点还远，两旁的反向走，曲线两侧各凹下 ${r.dip.toFixed(1)} mm，起了波纹。大改形状拖控制点；编辑点只用来让曲线经过某个确定的位置。`,
            `Pulled too far: the control point behind it travels further than the edit point, its neighbours go the other way, and the curve dips ${r.dip.toFixed(1)} mm on each side in ripples. Reshape with control points; use edit points only to make the curve pass through a set position.`,
          )}
        </Hint>
      )}
      {r && s.pullMode === "control" && (
        <Hint>
          {t(
            "拉控制点，曲线只往同一个方向动，哪儿都没有反向的起伏；代价是它不经过你想要的位置。",
            "Pull the control point, and the curve only moves one way, with no dip anywhere; the price is that it doesn't pass through the position you wanted.",
          )}
        </Hint>
      )}
    </div>
  )
}

const STEPS: StepDef<NurbsState, NurbsScene>[] = [
  {
    title: t("控制点拉着曲线走", "Control points pull the curve"),
    label: t("控制点", "Control points"),
    say: t(
      "NURBS 曲线由一串控制点决定。曲线不穿过中间的点，只被它们拉着走。两端夹紧：曲线从首点出发，到末点结束，并和控制多边形的首尾两段相切。",
      "A NURBS curve is set by a row of control points. The curve doesn't pass through the inner points; they only pull it along. The ends are clamped: the curve starts at the first point, ends at the last, and is tangent there to the first and last legs of the control polygon.",
    ),
    // An inner point pulls the curve as 「拉着走」 is said; the first point carries the start with it at 「首点」.
    show: ({ c, at }) => {
      at(0.3, () => c.liftTo(CREST, 35, true))
      at(0.6, () => c.liftTo(0, 30, true))
    },
    params: ({ s, c }) => {
      const gap = s.liftAt === CREST || s.lift === 0 ? gapTo(s, CREST) : null
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t(`P${CREST} 往上拉`, `Lift P${CREST}`)} value={s.liftAt === CREST ? Math.round(s.lift) : 0} min={0} max={50} onChange={(v) => c.setLift(CREST, v)} />
          {gap !== null && (
            <div className="rounded-md bg-sunken px-3 py-2">
              <Readout label={t(`曲线离 P${CREST} 最近`, `Closest the curve comes to P${CREST}`)} value={gap.toFixed(1)} unit="mm" tone="primary" />
            </div>
          )}
          <Hint>
            {t(
              `控制点不在曲线上：P${CREST} 拉得越高，曲线离它反而越远。想让曲线经过某个位置，拉控制点是够不着的，那是第 5 步编辑点的事。`,
              `Control points aren't on the curve: the higher P${CREST} goes, the further the curve stays from it. Pulling a control point won't make the curve pass through a position; that's what edit points in step 5 are for.`,
            )}
          </Hint>
        </>
      )
    },
    body: byLocale(
      <>
        <p>虚线连成的折线叫控制多边形。曲线总在控制点围成的范围（凸包）里，形状大致跟着控制多边形走，只是更圆顺。</p>
        <p>「夹紧」（clamped）是常用曲线的默认做法：首尾的节点各重复 阶数 + 1 次（第 4 步细说）。不夹紧的曲线，一般不经过首尾两点。</p>
      </>,
      <>
        <p>The dashed polyline joining the control points is the control polygon. The curve always stays inside the region the control points enclose (their convex hull), and roughly follows the polygon, only rounder.</p>
        <p>“Clamped” is how the usual curve is made: the first and last knots each repeat degree + 1 times (more in step 4). An unclamped curve generally doesn't pass through its first and last points.</p>
      </>,
    ),
    task: { label: t("拖一拖首点和中间的控制点，看曲线怎样跟着动", "Drag the first point and an inner control point, and watch how the curve follows"), done: (s) => s.dragged },
    extra: ({ c }) => <ResetButton c={c} />,
    note: t(
      "Rhino 用 PointsOn 显示控制点，Curve 命令按控制点画线；SOLIDWORKS 的样条曲线可以显示控制多边形。",
      "In Rhino, PointsOn shows the control points and the Curve command draws by control points; SOLIDWORKS splines can show their control polygon.",
    ),
  },
  {
    title: t("局部控制：只动 阶数 + 1 个跨度", "Local control: only degree + 1 spans move"),
    label: t("局部控制", "Local control"),
    say: t(
      "曲线由一段段跨度接成，细刻线是分界。每个控制点只管附近几个跨度，3 阶曲线最多 4 个，也就是阶数加 1。拉起中间一个点，别处纹丝不动；点太少时，就整条都动。",
      "The curve is made of spans joined end to end; the small ticks mark where they meet. Each control point only acts on the spans near it, at most 4 on a degree 3 curve: degree plus one. Lift a middle point and the rest stays put; with too few points, the whole curve moves.",
    ),
    show: ({ c, at }) => at(0.64, () => c.liftTo(MID, 30)),
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("拉起第几个点 P", "Which point P is lifted")} unit="" value={s.liftAt} min={0} max={s.count - 1} onChange={(v) => c.setLift(v, s.lift || 30)} />
        <ParamSlider className="px-0" label={t("控制点数", "Control points")} unit="" value={s.count} min={4} max={MAX_COUNT} onChange={(v) => c.setCount(v)} />
        <Reach s={s} />
        {wholeCurve(s) && (
          <Hint tone="warning">
            {t(
              `只有 ${s.count} 个点、${s.count - s.degree} 个跨度：P${s.liftAt} 一个点就管到了全部跨度，拉它整条曲线都动，局部控制没了。要能局部修形，点和跨度都得够。`,
              `Only ${s.count} points and ${s.count - s.degree} spans: P${s.liftAt} alone reaches every span, so lifting it moves the whole curve and local control is gone. To reshape locally, there have to be enough points and spans.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>控制点只在它前后 阶数 + 1 个跨度里起作用，出了这个范围，它的影响就是 0。靠近两端的点管得更少：P0 只管第 1 个跨度。</p>
        <p>点少，跨度就少，一个点也就管到了整条：7 个点的 3 阶曲线只有 4 个跨度，中间的点一拉，整条都动。</p>
      </>,
      <>
        <p>A control point only acts within the degree + 1 spans around it; outside them its effect is 0. Points near the ends reach fewer: P0 only moves the first span.</p>
        <p>Fewer points means fewer spans, until one point reaches the whole curve: a degree 3 curve with 7 points has only 4 spans, and lifting a middle point moves all of it.</p>
      </>,
    ),
    task: { label: t("自己拖一个中间的控制点，看高亮的范围", "Drag an inner control point yourself and watch the highlighted range"), done: (s) => s.draggedLocal },
    extra: ({ c }) => (
      <>
        <Predict
          question={t("这条 3 阶曲线有 7 个跨度。把中间一个控制点往上拉，会有几个跨度变形？", "This degree 3 curve has 7 spans. If you pull an inner control point up, how many spans change shape?")}
          options={byLocale(["全部 7 个", "4 个：阶数 + 1", "只有离它最近的 1 个"], ["All 7", "4: degree + 1", "Only the 1 nearest to it"])}
          answer={1}
          explain={t(
            "3 阶曲线上，控制点只在它前后共 4 个跨度里起作用。高亮的是它的影响范围；淡线是拉之前的曲线，其余部分和新曲线完全重合。",
            "On a degree 3 curve, a control point only acts on the 4 spans around it. The highlight shows that range; the faint line is the curve before the pull, and everywhere else it lies exactly on the new curve.",
          )}
          onReveal={() => c.liftTo(MID, 30)}
        />
        <ResetButton c={c} />
      </>
    ),
  },
  {
    title: t("阶数：光顺与局部的取舍", "Degree: smoothness against locality"),
    label: t("阶数", "Degree"),
    say: t(
      "阶数是每段跨度的多项式次数。升到 5 阶，曲线更顺，离控制多边形更远，但每个点管得更宽。降到 1 阶是折线，2 阶的曲率在节点处会跳；3 阶起曲率连续，所以最常用。",
      "Degree is the polynomial degree of each span. At degree 5 the curve is smoother and further from the control polygon, but each point reaches wider. Degree 1 is a polyline, and at degree 2 the curvature jumps at the knots; from degree 3 it's continuous, which is why 3 is the usual choice.",
    ),
    // Each degree as it's named: 5, 1, 2, and back to 3.
    show: ({ c, at }) => {
      at(0.17, () => c.showDegree(5))
      at(0.53, () => c.showDegree(1))
      at(0.64, () => c.showDegree(2))
      at(0.8, () => c.showDegree(3))
    },
    params: (ctx) => (
      <>
        <DegreeSwitch {...ctx} className="mt-2" />
        <Reach s={ctx.s} />
        {ctx.s.degree === 1 && (
          <Hint tone="warning">{t("1 阶只有位置连续：每个跨度是一段直线，节点处切线折断，是尖角。", "Degree 1 is only continuous in position: each span is a straight segment, and the tangent breaks at every knot into a sharp corner.")}</Hint>
        )}
        {ctx.s.degree === 2 && (
          <Hint tone="warning">
            {t(
              "2 阶切线连续，但曲率在节点处跳变：曲率梳一截一截的，有台阶。做外观曲线时，这种跳变在反光上看得出来，要用 3 阶或更高。",
              "Degree 2 keeps the tangent, but the curvature jumps at each knot: the comb comes in steps. On an appearance curve that jump shows in the reflections, so use degree 3 or more.",
            )}
          </Hint>
        )}
        {ctx.s.degree === 5 && (
          <Hint>
            {t(
              "5 阶更顺，代价是局部控制变弱：这条曲线只剩 5 个跨度，中间的点一拉就动全部 5 个。",
              "Degree 5 is smoother, at the cost of local control: this curve has only 5 spans left, and a middle point moves all 5 of them.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>1 阶是直线段，2 阶是抛物线段，3 阶最常用，外观面常用到 5 阶或更高。阶数越高，曲线上每一点由越多的控制点加权平均而来，所以越平滑，也越不肯贴近某一个点。</p>
        <p>节点不重复时，跨度之间连续到 阶数 − 1 阶导数：1 阶只有位置连续，2 阶切线连续、曲率会跳，3 阶起曲率连续。曲率梳上的台阶，就是曲率跳变的地方。</p>
      </>,
      <>
        <p>
          Degree 1 gives straight segments, degree 2 parabolic ones; degree 3 is the most common, and appearance surfaces often use degree 5 or more. The higher the degree, the more control points
          each point of the curve averages, so it is smoother and less inclined to follow any single point.
        </p>
        <p>
          With no repeated knots, spans join with continuous derivatives up to degree − 1: degree 1 is continuous only in position, degree 2 in tangent with jumps in curvature, and from degree 3
          on the curvature is continuous. A step in the comb is where the curvature jumps.
        </p>
      </>,
    ),
    task: { label: t("四种阶数都试一遍，看曲率梳和高亮范围", "Try all four degrees and watch the comb and the highlighted range"), done: (s) => DEGREES.every((d) => s.tried.includes(d)) },
    extra: (ctx) => (
      <>
        <Predict
          question={t("控制点不动，把 3 阶换成 5 阶，曲线会怎样？", "With the control points left alone, what happens when you switch from degree 3 to degree 5?")}
          options={byLocale(
            ["更贴近控制多边形", "更光顺、离控制多边形更远，每个点管得更宽", "形状不变，只是计算更精确"],
            ["It hugs the control polygon more closely", "It gets smoother and moves away from the polygon, and each point reaches further", "The shape stays the same; it's just computed more precisely"],
          )}
          answer={1}
          explain={t(
            "高阶曲线上每一点由更多控制点加权平均而来，所以更平滑，也更不肯贴近某一个点。每个点最多影响 6 个跨度；这条曲线到 5 阶只剩 5 个跨度，中间的点一拉就动全部。",
            "Each point of a higher-degree curve averages more control points, so it is smoother and less inclined to follow any single point. A point can now move up to 6 spans; at degree 5 this curve has only 5, so a middle point moves all of them.",
          )}
          onReveal={() => ctx.c.setDegree(5)}
        />
        <ParamSlider
          className="mt-3 px-0"
          label={t("梳齿长度倍数", "Comb scale")}
          unit=""
          value={ctx.s.combScale}
          min={200}
          max={2000}
          step={50}
          onChange={(v) => ctx.c.setCombScale(v)}
          hint={t("只改显示比例，不改曲线。", "Changes only how the comb is drawn, not the curve.")}
        />
      </>
    ),
  },
  {
    title: t("节点与点数", "Knots and point count"),
    label: t("节点", "Knots"),
    say: t(
      "跨度的分界叫节点，排成一串就是节点向量。跨度数等于点数减阶数，所以 3 阶至少要 4 个点。正好 4 个时只剩一个跨度，就是一条贝塞尔曲线；再少，就构不成 3 阶曲线了。",
      "The boundaries between spans are knots, and in order they make up the knot vector. Spans equal points minus degree, so degree 3 needs at least 4 points. With exactly 4 there's a single span: a Bézier curve. Any fewer, and there's no degree 3 curve.",
    ),
    // Points go one by one from 「至少要 4 个点」 down to the single span.
    show: ({ c, at }) => at(0.4, () => c.countTo(4)),
    params: (ctx) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("控制点数", "Control points")} unit="" value={ctx.s.count} min={2} max={MAX_COUNT} onChange={(v) => ctx.c.setCount(v)} />
        <DegreeSwitch {...ctx} className="mt-1" />
        <Structure s={ctx.s} />
        {!valid(ctx.s) && (
          <Hint tone="warning">
            {t(
              `${ctx.s.degree} 阶的一个跨度要 ${ctx.s.degree + 1} 个控制点，现在只有 ${ctx.s.count} 个，一个跨度都凑不出来，也就没有曲线。加点，或者降阶。`,
              `One span of degree ${ctx.s.degree} takes ${ctx.s.degree + 1} control points; with ${ctx.s.count} there isn't a single span, so there is no curve. Add points, or lower the degree.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>
          这里的节点均匀分布，两端各重复 阶数 + 1 次，曲线就被「夹」在首尾两点上。节点向量一共 点数 + 阶数 + 1 个值：10 个点的 3 阶曲线有 14 个节点、7 个跨度，别把节点数当成跨度数。
        </p>
        <p>贝塞尔曲线是只有一个跨度的特例，它的阶数总是 点数 − 1：点越多，阶数越高。所以长而复杂的曲线一般用多个跨度的 NURBS，而不是一条高阶的贝塞尔曲线。</p>
      </>,
      <>
        <p>
          Here the knots are evenly spaced, and each end repeats degree + 1 times; that is what clamps the curve to its first and last points. The knot vector holds points + degree + 1 values: a
          degree 3 curve with 10 points has 14 knots and 7 spans, so don't take the number of knots for the number of spans.
        </p>
        <p>
          A Bézier curve is the special case with a single span, and its degree is always points − 1: more points, higher degree. That's why a long, complex curve is usually a NURBS curve with
          several spans rather than one high-degree Bézier.
        </p>
      </>,
    ),
    task: { label: t("换成 2 阶，再把点数减到最少：几个点只剩 1 个跨度？", "Switch to degree 2 and cut the points to the minimum: how many leave a single span?"), done: (s) => s.degree !== 3 && s.count === s.degree + 1 },
    extra: ({ s }) => <KnotVector s={s} />,
    note: t(
      "Rhino 存的节点比这里少首尾各一个（点数 + 阶数 − 1 个），读写 IGES 等格式时自动补上或去掉；多数教材和其他软件用 点数 + 阶数 + 1 个。",
      "Rhino stores one knot fewer at each end (points + degree − 1 in all) and adds or drops them automatically when reading and writing formats such as IGES; most textbooks and other packages use points + degree + 1.",
    ),
  },
  {
    title: t("编辑点：曲线上的点", "Edit points: points on the curve"),
    label: t("编辑点", "Edit points"),
    say: t(
      "编辑点在曲线上，拖它，曲线就穿过你放的位置。代价是软件要反算控制点：两旁的控制点往反方向走，曲线两侧凹下去，起了小波纹。所以修形先拖控制点，要经过确定的位置才用编辑点。",
      "Edit points sit on the curve: drag one, and the curve passes where you put it. The price is that the control points are solved again: those beside it move the other way, and the curve dips on both sides in small ripples. So reshape with control points, and use edit points when the curve must pass through a set position.",
    ),
    show: ({ c, at }) => at(0.12, () => c.pullTo(20)),
    params: (ctx) => <PullParams {...ctx} />,
    body: byLocale(
      <>
        <p>
          Rhino 给每个控制点配一个编辑点（菱形），位置由附近节点的平均值（Greville 点）算出。拖一个编辑点时，其余编辑点都要留在原地，软件只能解一组方程，反算全部控制点：被拉的那个控制点走得比编辑点还远，两旁的交替反向，越远动得越少。
        </p>
        <p>直接拖控制点没有这个问题：一个控制点对曲线的影响从不为负，曲线只往你拉的方向动，只是不经过你放的位置。</p>
      </>,
      <>
        <p>
          Rhino gives each control point an edit point (the diamonds), placed at the average of nearby knots (a Greville point). Drag one edit point and all the others have to stay where they are,
          so the software solves a set of equations for every control point: the one behind the edit point travels further than the edit point did, and its neighbours swing the other way in
          turn, less the further away they are.
        </p>
        <p>Dragging a control point doesn't do that: its effect on the curve is never negative, so the curve only moves the way you pull, it just doesn't pass where you put the point.</p>
      </>,
    ),
    task: { label: t("自己拖一个编辑点，数数动了几个控制点", "Drag an edit point yourself and count the control points that move"), done: (s) => s.draggedEdit },
    extra: ({ c }) => (
      <>
        <Predict
          question={t("把中间一个编辑点往上拉 20 mm，控制点会怎么动？", "If you pull an inner edit point up 20 mm, how do the control points move?")}
          options={byLocale(
            ["只有对应的那一个控制点动", "附近好几个控制点一起动，离得越远动得越少", "所有控制点一起平移 20 mm"],
            ["Only its own control point moves", "Several nearby control points move, less the further away they are", "All the control points shift up 20 mm"],
          )}
          answer={1}
          explain={t(
            "其余编辑点要留在原地，只能反算一组控制点来满足。影响随距离衰减，相邻的点还会反向移动。带光环的是动过的控制点。",
            "The other edit points have to stay where they are, so a whole set of control points is solved for. The effect fades with distance, and neighbouring points move the opposite way. The control points with a ring around them are the ones that moved.",
          )}
          onReveal={() => c.pullTo(20)}
        />
        <ResetButton c={c} />
      </>
    ),
    note: t(
      "Alias 的编辑点不同：它画在跨度分界（节点）上，用来表示曲线有几个跨度；拖它时软件同样是去挪控制点。Rhino 用 EditPtOn 打开编辑点；Fusion 草图里分「控制点样条曲线」和「拟合点样条曲线」。",
      "Alias edit points are different: they sit at the span boundaries (the knots) and show how many spans a curve has; dragging one also moves control points behind the scenes. In Rhino, EditPtOn shows edit points; Fusion sketches have separate Control Point Spline and Fit Point Spline tools.",
    ),
  },
  {
    title: t("权重：NURBS 能画出真正的圆", "Weights: NURBS can draw a true circle"),
    label: t("权重", "Weights"),
    say: t(
      "NURBS 的 R 是有理：每个控制点可以带权重。权重大于 1，曲线被拉向这个点；小于 1，就被推开。2 阶、3 个点、中间权重 0.707，正好是精确的四分之一圆。权重太极端，弯就挤成了尖角。",
      "The R in NURBS means rational: each control point can carry a weight. Above 1 the curve is pulled toward the point; below 1 it's pushed away. Degree 2, three points and a middle weight of 0.707 make an exact quarter circle. Take the weight to an extreme, and the bend crowds into a near-sharp corner.",
    ),
    // Pulled at 「拉向」, pushed at 「推开」, the circle at 「0.707」, a corner at 「尖角」 and back to the circle.
    show: ({ c, at }) => {
      at(0.3, () => c.weightTo(2.5))
      at(0.44, () => c.weightTo(0.4))
      at(0.58, () => c.weightTo(EXACT_W))
      at(0.84, () => c.weightTo(8, true))
    },
    params: (ctx) => {
      const { s } = ctx
      const err = radiusError(s.weight)
      const tight = tightest(s.weight)
      return (
        <>
          <WeightSlider {...ctx} />
          <div className="mt-2 rounded-md bg-sunken px-3 py-2">
            <Readout label={t("离圆最远", "Furthest from the circle")} value={err < 0.0005 ? "0.000" : err.toFixed(3)} unit="mm" tone={err < 0.0005 ? "success" : undefined} />
            <div className="mt-1">
              <Readout label={t("最小半径", "Tightest radius")} value={tight.r.toFixed(1)} unit="mm" tone={tight.r < CORNER_MM ? "warning" : undefined} />
            </div>
          </div>
          {tight.r < CORNER_MM && (
            <Hint tone="warning">
              {s.weight > 1
                ? t(
                    `权重太大：曲线被拉到中间的控制点上，弯全挤在那一处，最小半径只剩 ${tight.r.toFixed(1)} mm（圆是 70 mm），几乎是尖角。`,
                    `Weight too big: the curve is pulled onto the middle control point and the whole bend crowds there, down to a ${tight.r.toFixed(1)} mm radius (the circle's is 70 mm): nearly a sharp corner.`,
                  )
                : t(
                    `权重太小：中间被推得几乎是直线，弯都挤到两端，最小半径只剩 ${tight.r.toFixed(1)} mm（圆是 70 mm）。`,
                    `Weight too small: the middle is pushed almost straight and the bend crowds into the two ends, down to a ${tight.r.toFixed(1)} mm radius (the circle's is 70 mm).`,
                  )}
            </Hint>
          )}
          {s.weight === EXACT_W && (
            <Hint>
              {t(
                "梳齿一样长：曲率处处相等，这就是圆。Rhino 的整圆正是 2 阶、9 个控制点，4 个角点的权重是 0.707。",
                "Every tooth is the same length: equal curvature everywhere, which is a circle. A full circle in Rhino is exactly this: degree 2, 9 control points, with a weight of 0.707 on the 4 corner points.",
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>权重全是 1 时，就是普通的多项式曲线。多项式曲线（包括贝塞尔曲线）画不出精确的圆，阶数再高也只是逼近；圆要用有理曲线。0.707 是 √2/2，也就是 cos 45°：一段圆弧的中间权重，等于它圆心角一半的余弦。</p>
        <p>权重往两头走都会坏：越大，曲线越贴向中间那个控制点，最后成了尖角；越小，中间越平，弯都挤到两端，到 0 就成了首尾两点之间的直线。</p>
      </>,
      <>
        <p>
          With every weight at 1, you have an ordinary polynomial curve. A polynomial curve (Bézier included) can't draw an exact circle; however high the degree, it only approximates one, and a
          circle needs a rational curve. 0.707 is √2/2, that is cos 45°: the middle weight of a circular arc is the cosine of half the angle it spans.
        </p>
        <p>Weights break both ways: the bigger, the closer the curve hugs the middle control point, until it is a corner; the smaller, the flatter the middle and the more the bend crowds into the ends, until at 0 it is the straight line between the end points.</p>
      </>,
    ),
    task: { label: t("把权重调开，再自己找回让曲率梳完全均匀的那个值", "Move the weight away, then find the value that makes the comb perfectly even again"), done: (s) => s.circle },
  },
]

/** 思路卡: the order, how to ask an agent for this curve and arc, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定曲线画在哪个平面上、从哪儿到哪儿、两端朝哪个方向",
      "选阶数：一般用 3 阶，曲率连续；外观面要更顺，可以用 5 阶",
      "用尽量少、分布均匀的控制点摆出形状，两端夹紧",
      "要经过某个确定的位置，再用编辑点或拟合点，别拿它大改形状",
      "圆和圆弧用真正的圆弧（2 阶有理），不用多项式样条去凑",
      "最后看曲率梳：没有多余的拐点，没有台阶",
    ],
    prompt:
      "在上视基准面（XY，Z 朝上）上画两条曲线。第一条：开放的 3 阶 NURBS 曲线，两端夹紧，节点均匀；10 个控制点（是控制点，不是曲线要经过的点）沿 X 从 −110 到 110 等距排开，Y 依次是 −15、24、40、19、−20、−40、−22、17、40、25。第二条：圆心在原点、半径 70 的四分之一圆弧，从 (70, 0) 到 (0, 70)，做成精确的圆弧：2 阶有理曲线，控制点 (70, 0)、(70, 70)、(0, 70)，中间点权重 0.707，不要用样条去逼近。画完报告每条曲线的阶数、控制点数和跨度数，并显示曲率梳。",
    check: [
      "曲线是不是只经过首尾两点：中间的控制点应该在曲线外面。曲线穿过了给的每一个点，就是把控制点当成了拟合点（曲线要经过的点）",
      "跨度数 = 控制点数 − 阶数：10 个点、3 阶是 7 个跨度。节点向量有 14 个值（点数 + 阶数 + 1），别把它当成跨度数",
      "曲率梳是不是连续：3 阶曲线不该有台阶；有台阶，就查阶数是不是成了 2 阶、节点有没有重复",
      "圆弧要量半径：离 70 的偏差应该是 0。用多项式样条做的「圆」，阶数再高也只是近似，曲率梳不会完全均匀",
      "改了阶数要重新看形状：控制点不动，从 3 阶升到 5 阶，曲线会离控制多边形更远、每个点管得更宽，不只是「更精确」",
    ],
  },
  {
    order: [
      "Decide which plane the curve is on, where it runs from and to, and which way its ends point",
      "Pick the degree: usually 3, for continuous curvature; 5 for a smoother appearance surface",
      "Lay the shape out with as few, evenly spaced control points as it takes, ends clamped",
      "Use edit or fit points only where the curve must pass through a set position, not to reshape it",
      "Make circles and arcs true arcs (rational degree 2), not polynomial splines that approximate them",
      "Check the curvature comb last: no extra inflections, no steps",
    ],
    prompt:
      "On the Top plane (XY, Z up), draw two curves. First: an open degree 3 NURBS curve, clamped at both ends, with uniform knots; 10 control points (control points, not points the curve must pass through) evenly spaced along X from −110 to 110, with Y values −15, 24, 40, 19, −20, −40, −22, 17, 40, 25 in that order. Second: a quarter arc of radius 70 centred on the origin, from (70, 0) to (0, 70), made as an exact arc: a rational degree 2 curve with control points (70, 0), (70, 70), (0, 70) and a weight of 0.707 on the middle one, not a spline that approximates it. When you're done, report each curve's degree, control point count and span count, and show the curvature combs.",
    check: [
      "Does the curve pass through only the first and last points? The inner control points should sit off it. If it runs through every point given, the control points were taken as fit points (points the curve must pass through)",
      "Spans = control points − degree: 10 points at degree 3 is 7 spans. The knot vector has 14 values (points + degree + 1); don't count those as spans",
      "Is the comb continuous? A degree 3 curve has no steps in it; if there is one, check whether the degree became 2 or a knot is repeated",
      "Measure the arc's radius: it should be off 70 by 0. A “circle” made from a polynomial spline only approximates one however high the degree, and its comb is never perfectly even",
      "Look at the shape again after changing the degree: with the control points left alone, going from degree 3 to 5 moves the curve away from the polygon and widens each point's reach; it isn't just “more precise”",
    ],
  },
)

const lesson: LessonDef<NurbsState, NurbsScene> = {
  id: "nurbs-curves",
  codes: ["5.1.1"],
  title: t("NURBS 曲线：控制点、阶数、节点", "NURBS curves: control points, degree and knots"),
  create: (v, emit) => new NurbsScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "控制点拉着曲线走，两端夹紧时曲线穿过首尾两点；编辑点在曲线上，拖它会反算好几个控制点",
      "跨度 = 点数 − 阶数，最少 阶数 + 1 个点（单跨度就是 Bézier）；每个点只影响 阶数 + 1 个跨度",
      "阶数越高越光顺、局部性越弱；权重让 NURBS 能精确表示圆",
    ],
    [
      "Control points pull the curve; with clamped ends the curve passes through the first and last points. Edit points sit on the curve, and dragging one re-solves several control points",
      "Spans = points − degree, so you need at least degree + 1 points (a single span is a Bézier curve); each point moves only degree + 1 spans",
      "A higher degree is smoother but less local; weights let NURBS represent a circle exactly",
    ],
  ),
  next: {
    to: "/learn/lesson/curve-rebuild",
    label: t("曲线质量与重建", "Curve quality and rebuilding"),
    text: t("点不是越多越好：用最少的点重建一条抖动的曲线。", "More points aren't better: rebuild a wobbly curve with as few points as it takes."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>{t("上视基准面 XY", "Top plane XY")}</SceneChip>
      {s.step < 5 ? (
        <SceneChip tone="primary">
          {valid(s)
            ? t(`${s.degree} 阶 · ${s.count} 个点 · ${s.count - s.degree} 个跨度`, `Degree ${s.degree} · ${s.count} points · ${s.count - s.degree} span${s.count - s.degree === 1 ? "" : "s"}`)
            : t(`${s.degree} 阶 · ${s.count} 个点 · 构不成曲线`, `Degree ${s.degree} · ${s.count} points · no curve`)}
        </SceneChip>
      ) : (
        <SceneChip tone="primary">{t(`2 阶有理 · w = ${fmtW(s.weight)}`, `Rational degree 2 · w = ${fmtW(s.weight)}`)}</SceneChip>
      )}
    </div>
  ),
}

export default lesson
