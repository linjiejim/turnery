import { Check, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import { ClassAScene, EVEN_GAP, SAMPLES, degreeFor, liftOf, lumpOf, rowsFit, rowsFor, samplePatch, seamJoint, type ClassAState, type Joint, type Reading } from "./bezier-class-a.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.4.3 · 5.4.4 「Bezier 与 NURBS、单跨度面与升阶；Class-A 的概念与质量标准」: a single-span patch →
 * the same net read as several spans → degree elevation → smoothing the net → G2 / G3 between patches →
 * what Class-A asks for, played step by step (docs/specs/2026-11-30-lesson-playback.md). Turned too far,
 * one point pulled on a single span flips the comb at the far end, degree 2 spans jump in curvature at
 * the knots, too low a degree can't give two opposite edges their rows, a folded or unevenly spaced
 * net makes the comb rise and fall, and B's third row moved off breaks G2 at the seam.
 */
type Ctx = StepCtx<ClassAState, ClassAScene>

const READING_LABEL: Record<Reading, string> = {
  bezier: t("单跨度 · 5 阶", "1 span · degree 5"),
  cubic: t("3 跨 · 3 阶", "3 spans · degree 3"),
  quadratic: t("4 跨 · 2 阶", "4 spans · degree 2"),
}

/** The same, short enough for three options side by side in the panel. */
const SWITCH_LABEL: Record<Reading, string> = {
  bezier: t("单跨度 · 5 阶", "1 span · deg 5"),
  cubic: t("3 跨 · 3 阶", "3 spans · deg 3"),
  quadratic: t("4 跨 · 2 阶", "4 spans · deg 2"),
}

function ZebraToggle({ s, c }: Ctx) {
  return (
    <div className="mt-4 flex items-center gap-3">
      <span className="text-small font-medium">{t("显示", "Display")}</span>
      <Segmented
        size="sm"
        aria-label={t("显示", "Display")}
        value={s.zebra ? "zebra" : "shaded"}
        onValueChange={(v) => c.setZebra(v === "zebra")}
        options={[
          { value: "shaded", label: t("着色", "Shaded") },
          { value: "zebra", label: t("斑马纹", "Zebra stripes") },
        ]}
      />
    </div>
  )
}

function Structure({ degree, points, spans }: { degree: string; points: string; spans: string }) {
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2">
      <Readout label={t("阶数", "Degree")} value={degree} />
      <Readout label={t("控制点", "Control points")} value={points} />
      <Readout label={t("跨度", "Spans")} value={spans} tone="primary" />
    </div>
  )
}

function readingStructure(r: Reading) {
  if (r === "bezier") return { degree: "5 × 3", points: "6 × 4", spans: "1 × 1" }
  if (r === "cubic") return { degree: "3 × 3", points: "6 × 4", spans: "3 × 1" }
  return { degree: "2 × 3", points: "6 × 4", spans: "4 × 1" }
}

function ReadingSwitch({ s, c }: Ctx) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("读法", "Reading")}</span>
      <Segmented
        size="sm"
        aria-label={t("读法", "Reading")}
        value={s.reading}
        onValueChange={(r: Reading) => c.setReading(r)}
        options={(["bezier", "cubic", "quadratic"] as Reading[]).map((r) => ({ value: r, label: SWITCH_LABEL[r] }))}
      />
    </div>
  )
}

function JointSwitch({ value, onChange, label }: { value: Joint; onChange: (j: Joint) => void; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{label}</span>
      <Segmented size="sm" aria-label={label} value={value} onValueChange={(j: Joint) => onChange(j)} options={(["G1", "G2", "G3"] as Joint[]).map((j) => ({ value: j, label: j }))} />
    </div>
  )
}

/** Elevation step: whether the degree gives both edges their rows, and what too many points cost. */
function RowsHint({ s }: { s: ClassAState }) {
  const k = rowsFor(s.target)
  const need = degreeFor(s.target)
  if (!rowsFit(s))
    return (
      <Hint tone="warning">
        {t(
          `排数不够：两边各做 ${s.target}，要 ${2 * k} 排点；${s.deg} 阶只有 ${s.deg + 1} 排，中间那几排两边都要用，一般做不到。升到 ${need} 阶再做。`,
          `Too few rows: ${s.target} on both edges takes ${2 * k} rows of points; degree ${s.deg} has only ${s.deg + 1}, so both edges need the middle rows, which in general can't be done. Elevate to degree ${need} first.`,
        )}
      </Hint>
    )
  if (s.deg > need)
    return (
      <Hint>
        {t(
          `两边各 ${s.target} 只要 ${need} 阶。再升形状也不变，只是点更多：每个点单独拉动的量更小，要一起理顺的点更多。`,
          `${s.target} on both edges needs only degree ${need}. Going higher doesn't change the shape either, it just adds points: each one moves the surface less on its own, and there are more to keep in order.`,
        )}
      </Hint>
    )
  return null
}

/** Smoothing step: what's wrong with the row and the comb, if anything. */
function NetHint({ s }: { s: ClassAState }) {
  if (s.crowded)
    return (
      <Hint tone="warning">
        {t(
          "间距太挤：两列点靠得太近，这一排的控制网在这里折了回来，曲率梳起伏得更厉害。挤到这个程度，光靠间距就能把网弄乱。",
          "Points too crowded: the two columns are so close that this row of the net folds back there, and the comb rises and falls even more. Crowd them this much, and the spacing alone is enough to spoil the net.",
        )}
      </Hint>
    )
  if (s.folds > 0)
    return (
      <Hint tone="warning">
        {t(
          "控制网回折：这一排点本该一路往下弯，中间却忽上忽下。曲率梳跟着起伏，高光在中间抖；回折再大，梳子就会换边，面上多出拐点。",
          "The net folds back: this row should keep bending down, but it goes up and down in the middle. The comb rises and falls with it, and the highlights wobble; fold it further, and the comb flips sides, putting an inflection on the surface.",
        )}
      </Hint>
    )
  if ((s.bumps > 0 || s.inflections > 0) && s.gap !== EVEN_GAP)
    return (
      <Hint tone="warning">
        {t(
          "间距不匀：网没有回折，可点挤一处、疏一处，曲率照样忽大忽小，梳子起伏，斑马纹的宽窄跟着乱变。",
          "Uneven spacing: the net doesn't fold back, but with points crowded in one place and spread out in another, the curvature still rises and falls, the comb with it, and the zebra stripes change width erratically.",
        )}
      </Hint>
    )
  if (s.bumps > 0 || s.inflections > 0)
    return <Hint tone="warning">{t("曲率梳还在起伏：照着相邻那一排的节奏，再理一理。", "The comb still rises and falls: follow the rhythm of the neighbouring row, and keep smoothing.")}</Hint>
  return null
}

/** Seam step: why the seam on screen is only G1, if it is. */
function SeamHint({ s }: { s: ClassAState }) {
  if (seamJoint(s) !== "G1") return null
  if (s.joint === "G1")
    return (
      <Hint tone="warning">
        {t(
          "G1：B 只有前 2 排跟着 A，切线连续，曲率在接缝上跳变，斑马纹在这里拐弯。Class-A 的面之间一般至少要 G2。",
          "G1: only B's first 2 rows follow A, so the tangent is continuous but the curvature jumps at the seam, and the zebra stripes turn a corner there. Class-A generally asks for at least G2 between patches.",
        )}
      </Hint>
    )
  return (
    <Hint tone="warning">
      {t(
        "第 3 排离开了 G2 要的位置：切线还连续，接缝两边的曲率对不上了，退回 G1。G2 靠接缝两侧各 3 排点，第 3 排也得跟着 A 走。",
        "The third row has left where G2 puts it: the tangent is still continuous, but the curvature on the two sides of the seam no longer matches, and it's back to G1. G2 takes 3 rows on each side of the seam, and the third must follow A too.",
      )}
    </Hint>
  )
}

const SAMPLE_FEEDBACK = {
  dense: {
    ok: false,
    text: t(
      "高光是顺的，但它有 7 个跨度、10 × 4 个点：内部每条节点线上只有 G2，点多难改，两边的连续性也难管干净。离 Class-A 的做法还差一步。",
      "The highlights are smooth, but it has 7 spans and 10 × 4 points: every internal knot line is only G2, there are many points to adjust, and the continuity at its edges is harder to keep clean. It falls short of Class-A practice.",
    ),
  },
  smooth: {
    ok: true,
    text: t(
      "单跨度、5 × 3 阶，控制网平顺，曲率梳单调，高光宽窄匀称地变化：这块最接近 Class-A。",
      "A single span at degree 5 × 3, with a smooth net, a steady comb and highlights that change width evenly: this one is closest to Class-A.",
    ),
  },
  lumpy: {
    ok: false,
    text: t(
      "单跨度没错，可控制网有回折，高光在中间抖动：这正是前面理顺的问题。",
      "A single span is right, but the net folds back and the highlights wobble in the middle: exactly the problem smoothed out earlier.",
    ),
  },
} as const

function SampleSwitch({ s, c }: Ctx) {
  const kind = SAMPLES[s.sample]
  const p = samplePatch(kind)
  const spans = p.net.length - p.pu
  const verdict = SAMPLE_FEEDBACK[kind]
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-small font-medium">{t("样件", "Sample")}</span>
        <Segmented
          size="sm"
          aria-label={t("样件", "Sample")}
          value={String(s.sample)}
          onValueChange={(v) => c.setSample(Number(v))}
          options={SAMPLES.map((_, i) => ({ value: String(i), label: t(`样件 ${i + 1}`, `Sample ${i + 1}`) }))}
        />
      </div>
      <Structure degree={`${p.pu} × ${p.pv}`} points={`${p.net.length} × ${p.net[0].length}`} spans={`${spans} × 1`} />
      {s.named && <Hint tone={verdict.ok ? undefined : "warning"}>{verdict.text}</Hint>}
    </>
  )
}

const STEPS: StepDef<ClassAState, ClassAScene>[] = [
  {
    title: t("单跨度的 Bézier 面", "A single-span Bézier patch"),
    label: t("Bézier 面", "Bézier patch"),
    say: t(
      "这是一块微微拱起的面板，虚线是它的控制网，6 列 4 排。它是贝塞尔面：每个方向只有一个跨度，每个控制点都管着整块面。拉动一个点，整块面都跟着动；拉过头，曲率梳就会换边。",
      "This is a gently crowned panel, and the dashed lines are its control net: 6 columns by 4 rows. It's a Bézier patch: one span each way, so every control point acts on the whole patch. Pull one point and the whole patch moves; pull it too far, and the curvature comb flips sides.",
    ),
    // 「拉动一个点」 is said about two thirds of the way in.
    show: ({ c, at }) => at(0.66, () => c.wiggle()),
    params: ({ s, c }) => (
      <div className="mt-2">
        <ParamSlider
          className="px-0"
          label={t("中间一个点的高度", "Height of one middle point")}
          value={Math.round(liftOf(s.net))}
          min={-20}
          max={30}
          onChange={(v) => c.setLift(v)}
          hint={t("相对原来的位置；视图里的框是它管到的范围。", "Relative to where it was; the frame in the view is what it reaches.")}
        />
        <Structure {...readingStructure("bezier")} />
        {s.inflections > 0 && (
          <Hint tone="warning">
            {t(
              "拉过头：控制网折了回来，曲率梳翻到另一侧，面上多出一道拐点。单跨度上每个点都管着整块面，问题会出在离它很远的地方。",
              "Pulled too far: the net folds back, the comb flips to the other side, and there's an inflection on the surface. On a single span every point acts on the whole patch, so the trouble can show up far from it.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>点数 = 阶数 + 1：长度方向 6 列是 5 阶，宽度方向 4 排是 3 阶，所以是 5 × 3 阶。Bézier 面就是 NURBS 面的一个特例：每个方向只有一个跨度。</p>
        <p>单跨度的好处是面内没有节点线，处处光滑，点少而整齐；代价是没有局部修改：拖哪个点，整块面都会跟着动。</p>
      </>,
      <>
        <p>Points = degree + 1: 6 columns along the length make degree 5, 4 rows across make degree 3, so it's degree 5 × 3. A Bézier patch is a special case of a NURBS patch: one span in each direction.</p>
        <p>A single span has no knot lines inside, so it's smooth everywhere, with few, tidy points; the price is that there are no local edits: whichever point you drag, the whole patch moves.</p>
      </>,
    ),
    task: { label: t("自己上下拖一个控制点，看整块面怎么动", "Drag a control point up or down yourself and watch the whole patch"), done: (s) => s.dragged },
    extra: (ctx) => (
      <>
        <ZebraToggle {...ctx} />
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => ctx.c.resetNet()}>
          <RotateCcw />
          {t("恢复曲面", "Reset the patch")}
        </Button>
      </>
    ),
  },
  {
    title: t("同一个控制网，多个跨度", "The same net, several spans"),
    label: t("多跨度", "Spans"),
    say: t(
      "同样 6 列点，也能读成多个跨度：3 阶 3 跨，或 2 阶 4 跨。蓝线是跨度之间的节点线。3 阶在节点线上曲率连续，只是梳子的包络折一下；2 阶的曲率在这里直接跳，只剩 G1。",
      "The same 6 columns can be read as several spans: degree 3 with 3 spans, or degree 2 with 4. The blue lines are the knot lines between spans. At degree 3 the curvature is continuous across them, and only the comb's envelope kinks; at degree 2 the curvature jumps there, which is only G1.",
    ),
    show: ({ c, at }) => {
      // 「3 阶 3 跨」 early on, 「2 阶的曲率」 near the end.
      at(0.17, () => c.readingTo("cubic"))
      at(0.78, () => c.readingTo("quadratic"))
    },
    params: (ctx) => (
      <div className="mt-2">
        <ReadingSwitch {...ctx} />
        <Structure {...readingStructure(ctx.s.reading)} />
        {ctx.s.reading === "cubic" && (
          <Hint>
            {t(
              "3 阶：节点线上曲率连续（G2），曲率的变化率在这里折一下，梳子的包络拐个角。",
              "Degree 3: the curvature is continuous across the knot lines (G2), but its rate of change kinks there, and the comb's envelope turns a corner.",
            )}
          </Hint>
        )}
        {ctx.s.reading === "quadratic" && (
          <Hint tone="warning">
            {t(
              "2 阶的跨度之间只连续到 1 阶导数：节点线上切线连续，曲率跳变，斑马纹在这里拐弯。只有 G1，做外观面不够。",
              "Degree 2 spans join with only the first derivative continuous: the tangent is continuous at the knot lines but the curvature jumps, and the zebra stripes turn there. That's only G1, not enough for an appearance surface.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>跨度内部总是光滑的，问题出在节点线上。节点不重复时，跨度之间只连续到 阶数 − 1 阶导数：2 阶在节点处曲率跳变，只有 G1；3 阶曲率连续，但曲率的变化率会折，是 G2、不到 G3。</p>
        <p>单跨度的 Bézier 面没有内部节点，整块面内部处处光滑。多跨度的好处是局部修改：一个点只管它附近的几个跨度。</p>
      </>,
      <>
        <p>
          Inside a span everything is smooth; the trouble is at the knot lines. With no repeated knots, spans join with continuous derivatives only up to degree − 1: at degree 2 the curvature jumps at the knots,
          which is only G1; at degree 3 the curvature is continuous but its rate of change kinks, which is G2 and not G3.
        </p>
        <p>A single-span Bézier patch has no internal knots, so it is smooth everywhere inside. What several spans buy you is local editing: a point only acts on the few spans around it.</p>
      </>,
    ),
    task: { label: t("自己把三种读法都切一遍，盯住节点线上的曲率梳", "Switch through all three readings yourself and watch the comb at the knot lines"), done: (s) => s.readings.length === 3 },
    extra: ({ c }) => (
      <Predict
        question={t("改成 3 阶、3 个跨度，节点线上的曲率梳会怎样？", "Switch to degree 3 with 3 spans. What happens to the comb at the knot lines?")}
        options={byLocale(
          ["和单跨度一样完全光顺", "齿长连续，但包络线在节点处折一下", "齿长突然跳变"],
          ["It stays perfectly smooth, like the single span", "The tooth length is continuous, but the envelope kinks at the knots", "The tooth length jumps"],
        )}
        answer={1}
        explain={t(
          "3 阶的跨度之间曲率连续（G2），曲率的变化率不连续，梳子的包络线在节点线上出现折角。再换成 2 阶看看：那里齿长直接跳，斑马纹也跟着拐。",
          "Degree 3 spans join with continuous curvature (G2), but the rate of change of curvature isn't continuous, so the comb's envelope has a corner at each knot line. Now try degree 2: there the tooth length jumps outright, and the zebra stripes kink with it.",
        )}
        onReveal={() => c.setReading("cubic")}
      />
    ),
  },
  {
    title: t("升阶：形状不变，点变多", "Degree elevation: same shape, more points"),
    label: t("升阶", "Elevate"),
    say: t(
      "升阶：阶数加一，每个方向多一排点，曲面形状一点不变。多的点留给接缝：两条对边都做 G2 要 6 排，也就是 5 阶；都做 G3 要 8 排，7 阶。排数不够，两边就要抢同一排点。",
      "Degree elevation adds one to the degree and a row of points each way, and the surface doesn't change at all. The extra points are for the seams: G2 on two opposite edges takes 6 rows, degree 5; G3 takes 8 rows, degree 7. Too few rows, and the two edges fight over the same points.",
    ),
    show: ({ c, at }) => {
      // 「阶数加一」 right away (one degree at a time, up to 5), then 「两条对边都做 G2」.
      at(0.04, () => c.elevateTo(5))
      at(0.37, () => c.targetTo("G2"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider className="px-0" label={t("阶数（两个方向）", "Degree (both ways)")} unit="" value={s.deg} min={3} max={7} onChange={(v) => c.setDeg(v)} />
        <JointSwitch value={s.target} onChange={(j) => c.setTarget(j)} label={t("左右两边都要", "Both edges need")} />
        <div className="rounded-md bg-sunken px-3 py-2">
          <Readout label={t("控制点", "Control points")} value={`${s.deg + 1} × ${s.deg + 1}`} tone="primary" />
          <Readout label={t("和原来的面相差", "Difference from the original")} value={c.elevationError().toFixed(3)} unit="mm" tone="success" />
        </div>
        <RowsHint s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>新的点都落在旧控制网的边上（淡线是升阶前的网），所以形状一点不变：同一张曲面，换了一种写法。</p>
        <p>阶数越高，点越多，每个点单独拉动曲面的量越小：想改一处形状，要好几个点一起动、一起保持平顺。所以只升到连续性需要的阶数。</p>
        <p>反过来，降阶或减点一般只能近似，形状会变。</p>
      </>,
      <>
        <p>The new points all lie on the legs of the old net (the faint lines are the net before elevating), so the shape doesn't change at all: the same surface, written another way.</p>
        <p>
          The higher the degree, the more points, and the less each one moves the surface on its own: to change the shape in one place, several points have to move together and stay smooth. So elevate only as
          far as the continuity needs.
        </p>
        <p>The reverse, lowering the degree or removing points, is generally only an approximation: the shape changes.</p>
      </>,
    ),
    task: { label: t("自己把阶数拖到 7：点变成 8 × 8，相差还是 0", "Take the degree to 7 yourself: 8 × 8 points, and the difference is still 0"), done: (s) => s.deg === 7 },
    extra: ({ c }) => (
      <Predict
        question={t("把这块 3 × 3 阶的面升到 4 × 4 阶，曲面会怎样？", "If you elevate this degree 3 × 3 patch to 4 × 4, what happens to the surface?")}
        options={byLocale(
          ["变得更光顺", "一点不变，只是控制点变多", "稍微变形，需要重新调"],
          ["It gets smoother", "Nothing changes except that there are more control points", "It changes slightly and needs adjusting again"],
        )}
        answer={1}
        explain={t(
          "升阶只是换一种写法：同一张曲面，用更多的点来描述。看淡线：新的点都滑到了旧控制网的边上。",
          "Elevation just writes the same surface another way, with more points. Look at the faint lines: the new points have all slid onto the legs of the old net.",
        )}
        onReveal={() => {
          c.setDeg(3)
          void c.elevateOnce()
        }}
      />
    ),
  },
  {
    title: t("把控制网理顺", "Smoothing the control net"),
    label: t("控制网", "Control net"),
    say: t(
      "Class-A 的控制网本身就要好看：每排点一路同向转弯，间距均匀。这一排被弄乱了，高光在中间抖，曲率梳忽大忽小，末端还换了边。把它理顺，梳子只剩一个平滑的峰。",
      "On a Class-A surface the control net itself has to look good: each row keeps turning the same way, evenly spaced. This row has been knocked out of shape: the highlights wobble in the middle, the comb rises and falls, and near the end it flips sides. Smooth it out, and the comb is left with one smooth peak.",
    ),
    // 「把它理顺」 near the end.
    show: ({ c, at }) => at(0.78, () => c.lumpTo(0)),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider
          className="px-0"
          label={t("这一排的起伏", "Lumps in this row")}
          unit="%"
          value={Math.round(lumpOf(s.net) * 100)}
          min={0}
          max={150}
          step={5}
          onChange={(v) => c.setLumps(v / 100)}
          hint={t("100% 是原来乱的样子，0 是理顺。", "100% is how it was found, 0 is smooth.")}
        />
        <ParamSlider
          className="px-0"
          label={t("中间两列的间距", "Gap between the middle columns")}
          value={s.gap}
          min={8}
          max={56}
          onChange={(v) => c.setGap(v)}
          hint={t(`均匀时是 ${EVEN_GAP} mm。`, `Even spacing is ${EVEN_GAP} mm.`)}
        />
        <div className="rounded-md bg-sunken px-3 py-2">
          <Readout label={t("控制网回折", "Fold-backs in the net")} value={s.folds} tone={s.folds ? "warning" : "success"} />
          <Readout label={t("曲率梳拐点", "Comb inflections")} value={s.inflections} tone={s.inflections ? "warning" : "success"} />
        </div>
        <NetHint s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>回折，就是相邻三个点的转弯方向反了：这一排本该一路往下弯，中间却往上拐了一下。回折一出现，曲率梳就起伏；回折大了，梳子换边，面上多出拐点。</p>
        <p>间距也要匀：网没有回折，点挤一处、疏一处，曲率照样忽大忽小。</p>
      </>,
      <>
        <p>
          A fold-back is three neighbouring points turning the wrong way: the row should keep bending down, but in the middle it turns up. As soon as there's a fold-back, the comb rises and falls; make it bigger,
          and the comb flips sides, putting an inflection on the surface.
        </p>
        <p>The spacing has to be even too: with no fold-back at all, points crowded in one place and spread out in another still make the curvature rise and fall.</p>
      </>,
    ),
    task: {
      label: t("自己拖这一排中间的 4 个点，把它理顺：没有回折，曲率梳不换边", "Drag the 4 middle points of this row yourself until it's smooth: no fold-backs, and a comb that never flips"),
      done: (s) => s.smoothed,
    },
    extra: (ctx) => (
      <>
        <Hint>
          {t(
            "照着相邻那一排的节奏摆：中间高、两头低，每一段都比上一段再往下弯一点。",
            "Follow the rhythm of the neighbouring row: high in the middle, low at the ends, each leg bending down a little more than the one before.",
          )}
        </Hint>
        <ZebraToggle {...ctx} />
        <Button size="sm" variant="ghost" className="mt-2" onClick={() => ctx.c.resetNet()}>
          <RotateCcw />
          {t("恢复乱的那排", "Restore the lumps")}
        </Button>
      </>
    ),
  },
  {
    title: t("面与面之间：G2 和 G3", "Between patches: G2 and G3"),
    label: t("连续性", "Continuity"),
    say: t(
      "大面由几块面片拼成。接缝能连续到哪一级，靠两侧各几排点：G1 两排，G2 三排，G3 四排。看接缝上的曲率梳：G1 齿长跳变，G2 接上了但包络折一下，G3 连折角也没有。",
      "A large surface is pieced together from patches. How continuous a seam can be depends on the rows of points on each side: two for G1, three for G2, four for G3. Watch the comb at the seam: at G1 the teeth jump, at G2 they join but the envelope kinks, and at G3 even the kink is gone.",
    ),
    show: ({ c, at }) => {
      // It starts at G1; 「G2 接上了」 and 「G3 连折角」 come near the end.
      at(0.73, () => c.jointTo("G2"))
      at(0.87, () => c.jointTo("G3"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <JointSwitch value={s.joint} onChange={(j) => c.setJoint(j)} label={t("接缝", "Seam")} />
        <ParamSlider
          className="px-0"
          label={t("B 的第 3 排（离接缝）", "B's third row from the seam")}
          value={s.row3}
          min={-6}
          max={6}
          step={0.5}
          onChange={(v) => c.setRow3(v)}
          hint={t("上下挪这一排点，0 是原来的位置。", "Moves this row of points up or down; 0 is where it was.")}
        />
        <div className="rounded-md bg-sunken px-3 py-2 text-small text-muted-foreground">
          {s.joint === "G1" && t("B 的前 2 排由 A 决定：切线连续，曲率跳变。", "B's first 2 rows follow from A: tangent continuous, curvature jumps.")}
          {s.joint === "G2" && t("B 的前 3 排由 A 决定：曲率连续，曲率的变化率折一下。", "B's first 3 rows follow from A: curvature continuous, but its rate of change kinks.")}
          {s.joint === "G3" && t("B 的前 4 排由 A 决定：曲率的变化率也连续。", "B's first 4 rows follow from A: the rate of change of curvature is continuous too.")}
        </div>
        <SeamHint s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>Class-A 一般要求面片之间至少 G2，大面和主要的反光面常做到 G3。</p>
        <p>G2 和 G3 差在曲率的变化率：G2 接缝两边曲率相等，变化的快慢不同，梳子的包络在接缝上折一下；G3 连变化的快慢也一样。</p>
        <p>B 要跟着 A 走，接缝这一侧的这几排点就不能再随便动：第 3 排一动，G2 就没了。</p>
      </>,
      <>
        <p>Class-A generally asks for at least G2 between patches, and large, prominent reflective surfaces are often G3.</p>
        <p>
          G2 and G3 differ in the rate of change of curvature: at a G2 seam the curvature is equal on both sides but changes at different rates, so the comb's envelope kinks at the seam; at G3 the rates match
          too.
        </p>
        <p>For B to follow A, these rows of points on its side of the seam can't be moved freely any more: move the third row, and G2 is gone.</p>
      </>,
    ),
    task: { label: t("自己把三种连接都切一遍", "Switch through all three joins yourself"), done: (s) => s.joints.length === 3 },
    note: t(
      "Alias 的 Align 工具可以选到 G3；Rhino 的 BlendSrf 有 G3、G4 选项，MatchSrf 最高到曲率（G2）。",
      "Alias's Align tool goes up to G3; Rhino's BlendSrf offers G3 and G4, while MatchSrf goes up to curvature (G2).",
    ),
  },
  {
    title: t("Class-A：一套标准，不是文件格式", "Class-A: a standard, not a file format"),
    label: t("Class-A", "Class-A"),
    say: t(
      "Class-A 是外观面最高的一级要求，是一套标准，不是文件格式。比比三个样件：样件 1 跨度多、点多；样件 3 控制网回折，高光发抖；样件 2 单跨度，网平顺，最接近 Class-A。",
      "Class-A is the top grade of appearance surface: a standard, not a file format. Compare three samples: sample 1 has many spans and many points; sample 3's net folds back and its highlights wobble; sample 2 is a single span with a smooth net, the closest to Class-A.",
    ),
    show: ({ c, at }) => {
      // Each sample is turned to and named as the words reach it.
      at(0.43, () => c.showSample(0))
      at(0.56, () => c.showSample(2))
      at(0.73, () => c.showSample(1))
    },
    params: (ctx) => (
      <div className="mt-2">
        <SampleSwitch {...ctx} />
      </div>
    ),
    body: byLocale(
      <>
        <p>Class-A 是外观要求最高的那一级曲面：汽车外观、内饰里看得见摸得着的面，以及家电、消费电子等讲究外观的产品。没有统一标准，各主机厂和设计公司有自己的规范，要求大同小异：</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>面片：多用单跨度 Bézier 或很少的跨度。</li>
          <li>连续：面与面之间至少 G2，主要大面 G3；间隙、角度偏差按各家标准。</li>
          <li>控制网：每排单调、间距均匀，没有回折。</li>
          <li>高光：流畅，宽窄渐变，没有抖动和折点。</li>
        </ul>
        <p>它规定曲面做到什么程度、怎么做、怎么检查；数据照样用 IGES、STEP 或原生格式交付。</p>
      </>,
      <>
        <p>
          Class-A is the most demanding grade of appearance surface: car exteriors, the visible and touchable surfaces of interiors, and appliances, consumer electronics and other products where looks matter.
          There is no single standard; each carmaker and design studio has its own, and they ask for much the same things:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Patches: mostly single-span Bézier, or very few spans.</li>
          <li>Continuity: at least G2 between patches, G3 on the main surfaces; gap and angle limits per each company's standard.</li>
          <li>Control nets: each row monotonic and evenly spaced, with no fold-backs.</li>
          <li>Highlights: flowing, changing width gradually, with no wobbles or kinks.</li>
        </ul>
        <p>It sets how good the surfaces must be and how they are built and checked; the data still goes out as IGES, STEP or native files.</p>
      </>,
    ),
    task: { label: t("自己挑：哪个样件最接近 Class-A", "Pick it yourself: which sample is closest to Class-A?"), done: (s) => s.guessedRight },
    extra: ({ s, c }) => (
      <>
        <Button size="sm" variant="primary" className="mt-1" onClick={() => c.guess()}>
          <Check />
          {t("选这个", "Pick this one")}
        </Button>
        {s.guess !== null &&
          (SAMPLES[s.guess] === "smooth" ? (
            <Hint>{t("选对了。", "That's the one.")}</Hint>
          ) : (
            <Hint tone="warning">{t("不是这个，换一个样件再看看。", "Not this one; turn to another sample and look again.")}</Hint>
          ))}
      </>
    ),
    note: t("做 Class-A 常用 Autodesk Alias、ICEM Surf，以及 CATIA 里的相应模块。", "Class-A work is typically done in Autodesk Alias, ICEM Surf, and the corresponding modules in CATIA."),
    noteTitle: t("常用软件", "Typical software"),
  },
]

/** 思路卡: the order, how to ask an agent for this panel, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定面片结构：能用一块单跨度的 Bézier 面，就不拆成多个跨度",
      "在 XY 上铺控制网：沿 X 6 列（5 阶），沿 Y 4 排（3 阶），等间距排开",
      "定高度：每一排点一路同向转弯、不回折；边看曲率梳边调，梳子只留一个平滑的峰",
      "要和邻面接 G2、G3，先升阶留出排数：两条对边都 G2 至少 5 阶，都 G3 至少 7 阶",
      "最后开斑马纹，多转几个角度看高光，再核对阶数、跨度和控制点数",
    ],
    prompt:
      "做一块 160 × 100 的微拱面板外观面：长边沿 X，中心在原点，Z 朝上。用一块单跨度的 Bézier 面（每个方向只有一个跨度的 NURBS 面）：沿 X 6 列控制点（5 阶），沿 Y 4 排（3 阶），控制点在 XY 上等间距排开。控制点的高度 = 沿 X 依次 0、10、16、18、15、8，加上沿 Y 依次 0、5、6、3（单位 mm）。不要拆成多个跨度，每一排控制点都不要回折。建完报出两个方向的阶数、跨度数和控制点数，给我看控制网、斑马纹，以及沿 X 的中间截面的曲率梳。",
    check: [
      "结构：两个方向应是 5 × 3 阶、1 × 1 跨、6 × 4 个点；跨度多了，节点线上只连续到 阶数 − 1 阶",
      "控制网：每一排点的高低是不是一路同向转弯、间距均匀；有回折或疏密不匀，曲率梳就起伏，高光就抖",
      "曲率梳：沿 X 的截面只有一个平滑的峰，没有换边，没有忽大忽小",
      "说升过阶：升阶后的面应和原来完全重合，偏差是 0；说降了阶或减了点，形状就会变，让它报出最大偏差",
      "说做到了 G2、G3：先看阶数够不够（两条对边都 G2 至少 5 阶，都 G3 至少 7 阶），再让它报出接缝两侧的曲率，别只看截图",
      "Class-A 不是导出选项：它是一套质量和做法的要求，数据照样用 STEP、IGES 或原生格式交付",
    ],
  },
  {
    order: [
      "Decide the patch structure first: if one single-span Bézier patch will do, don't split it into spans",
      "Lay out the control net over XY: 6 columns along X (degree 5), 4 rows along Y (degree 3), evenly spaced",
      "Set the heights: each row keeps turning the same way, with no fold-backs; adjust while watching the curvature comb, until it has one smooth peak",
      "To join neighbours with G2 or G3, elevate first to make room: G2 on two opposite edges takes at least degree 5, G3 at least degree 7",
      "Finally turn on zebra stripes, look at the highlights from several angles, and check the degrees, spans and control points",
    ],
    prompt:
      "Make the appearance surface of a gently crowned 160 × 100 panel: long side along X, centered on the origin, Z up. Use one single-span Bézier patch (a NURBS patch with one span in each direction): 6 columns of control points along X (degree 5) and 4 rows along Y (degree 3), evenly spaced over XY. Each control point's height = 0, 10, 16, 18, 15, 8 along X, plus 0, 5, 6, 3 along Y (in mm). Don't split it into several spans, and don't let any row of control points fold back. When you're done, report the degree, number of spans and number of control points in each direction, and show me the control net, zebra stripes and the curvature comb on the middle section along X.",
    check: [
      "Structure: degree 5 × 3, 1 × 1 span, 6 × 4 points; with more spans, the knot lines are only continuous up to degree − 1",
      "Control net: does each row's height keep turning the same way, evenly spaced? With fold-backs or uneven spacing, the comb rises and falls and the highlights wobble",
      "Curvature comb: the middle section along X has one smooth peak, with no flips and no rises and falls",
      "Said to be elevated: the elevated patch should match the original exactly, a difference of 0; said to be lowered in degree or thinned out: the shape changes, so have it report the largest difference",
      "Said to be G2 or G3: first check the degree is enough (G2 on two opposite edges takes at least degree 5, G3 at least degree 7), then have it report the curvature on both sides of the seam; don't go by a screenshot",
      "Class-A isn't an export option: it's a set of requirements on quality and method, and the data still goes out as STEP, IGES or native files",
    ],
  },
)

const lesson: LessonDef<ClassAState, ClassAScene> = {
  id: "bezier-class-a",
  codes: ["5.4.3", "5.4.4"],
  title: t("Bezier 与 NURBS、单跨度面与升阶；Class-A 的概念与质量标准", "Bézier and NURBS, single-span patches and degree elevation; what Class-A means"),
  create: (v, emit) => new ClassAScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "Bézier 面 = 每个方向只有一个跨度的 NURBS 面；多跨度面在节点处只连续到 阶数 − 1 阶",
      "升阶不改形状、只加控制点，给连续性留出排数；降阶和减点只能近似",
      "Class-A 是质量和过程标准：单跨度为主、G2 / G3 连接、控制网平顺、高光干净，不是文件格式",
    ],
    [
      "A Bézier patch is a NURBS patch with one span each way; a multi-span patch is only continuous up to degree − 1 at its knots",
      "Degree elevation adds control points without changing the shape, leaving rows for continuity; lowering the degree or removing points only approximates",
      "Class-A is a quality and process standard: mostly single spans, G2 / G3 joins, smooth control nets and clean highlights. It is not a file format",
    ],
  ),
  next: {
    to: "/learn/lesson/zebra-stripes",
    label: t("斑马纹", "Zebra stripes"),
    text: t("用反光检查曲面质量，盲测找出 G2。", "Judge surfaces by their reflections, and pick out G2 in a blind test."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>{s.zebra ? t("斑马纹", "Zebra stripes") : t("着色", "Shaded")}</SceneChip>
      {s.step <= 1 && <SceneChip tone="primary">{READING_LABEL[s.step === 0 ? "bezier" : s.reading]}</SceneChip>}
      {s.step === 2 && <SceneChip tone="primary">{t(`单跨度 · ${s.deg} × ${s.deg} 阶`, `1 span · degree ${s.deg} × ${s.deg}`)}</SceneChip>}
      {s.step === 3 && <SceneChip tone="primary">{t("单跨度 · 5 × 3 阶", "1 span · degree 5 × 3")}</SceneChip>}
      {s.step === 4 && <SceneChip tone="primary">{t(`接缝 · ${seamJoint(s)}`, `Seam · ${seamJoint(s)}`)}</SceneChip>}
      {s.step === 5 && (
        <SceneChip tone="primary">
          {t("样件", "Sample")} {s.sample + 1}
        </SceneChip>
      )}
    </div>
  ),
}

export default lesson
