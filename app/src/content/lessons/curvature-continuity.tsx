import { RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import { CurvatureScene, RECT, cornerFits, cornerReach, type Continuity, type CurvatureState } from "./curvature-continuity.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.1.3 · 5.1.4 · 5.1.5 「曲率梳与 G0 / G1 / G2 连续」: reading a comb → G0 → G1 → G2 → arc corners →
 * G2 blends, played step by step (docs/specs/2026-11-30-lesson-playback.md). Each step acts out its change
 * on two Bézier curves or a rounded rectangle; turned too far, a G0 joint keeps its corner, a G1 joint its
 * curvature step, a long first leg matched to G2 bends B too tightly, and corners too big for the short
 * side can't be built, and the scene says so.
 */
type Ctx = StepCtx<CurvatureState, CurvatureScene>

const fmtK = (k: number) => (Math.abs(k) < 5e-5 ? "0" : k.toFixed(4))
const fmtR = (k: number) => (Math.abs(k) < 5e-5 ? "∞" : Math.abs(1 / k).toFixed(0))
const armOf = (s: CurvatureState) => Math.round(Math.hypot(s.b[1][0] - s.b[0][0], s.b[1][1] - s.b[0][1]))

function ModeSwitch({ s, c }: Ctx) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("接点", "Joint")}</span>
      <Segmented
        size="sm"
        aria-label={t("连续性", "Continuity")}
        value={s.mode}
        onValueChange={(m: Continuity) => c.setMode(m)}
        options={[
          { value: "G0", label: t("G0 位置", "G0 position") },
          { value: "G1", label: t("G1 相切", "G1 tangent") },
          { value: "G2", label: t("G2 曲率", "G2 curvature") },
        ]}
      />
    </div>
  )
}

function JointReadout({ s }: { s: CurvatureState }) {
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2">
      <Readout label={t("切线夹角", "Angle between tangents")} value={s.angleDiff.toFixed(1)} unit="°" tone={s.angleDiff > 0.5 ? "warning" : "success"} />
      <div className="mt-1">
        <Readout label={t("κ A 末端", "κ at the end of A")} value={fmtK(s.kA)} unit={`/mm · R ${fmtR(s.kA)}`} />
      </div>
      <div className="mt-1">
        <Readout
          label={t("κ B 起点", "κ at the start of B")}
          value={fmtK(s.kB)}
          unit={`/mm · R ${fmtR(s.kB)}`}
          tone={Math.abs(s.kA - s.kB) < 2e-4 ? "success" : undefined}
        />
      </div>
    </div>
  )
}

function ArmSlider({ s, c }: Ctx) {
  return <ParamSlider className="mt-2 px-0" label={t("B 首段长度", "B's first leg")} value={armOf(s)} min={8} max={60} onChange={(v) => c.setArm(v)} />
}

function CombSlider({ s, c }: Ctx) {
  return (
    <ParamSlider
      className="px-0"
      label={t("梳齿长度倍数", "Comb scale")}
      unit=""
      value={s.combScale}
      min={100}
      max={1500}
      step={50}
      onChange={(v) => c.setCombScale(v)}
      hint={t("只改显示比例，不改曲线。", "Changes only how the comb is drawn, not the curve.")}
    />
  )
}

function RadiusSlider({ s, c }: Ctx) {
  return <ParamSlider className="px-0" label={t("圆角大小 R", "Corner size R")} value={s.radius} min={6} max={48} onChange={(v) => c.setRadius(v)} />
}

/** Corners too big for the short side: why, with the numbers on screen. */
function CornerFail({ s }: { s: CurvatureState }) {
  if (cornerFits(s.corner, s.radius)) return null
  const reach = cornerReach(s.corner, s.radius)
  return (
    <Hint tone="warning">
      {s.corner === "arc"
        ? t(
            `失败：每个圆弧角要占 R = ${reach} mm 的边长，两个角加起来 ${2 * reach} mm，超过了短边 ${RECT.h} mm。`,
            `Failed: each arc corner takes R = ${reach} mm of the side, ${2 * reach} mm for two, more than the ${RECT.h} mm short side.`,
          )
        : t(
            `失败：G2 混接从离角 1.5 R = ${reach} mm 的地方开始弯，两个角要占 ${2 * reach} mm，超过了短边 ${RECT.h} mm。同样大小的圆弧只要 ${2 * s.radius} mm${2 * s.radius <= RECT.h ? "，还放得下" : ""}。`,
            `Failed: a G2 blend starts bending 1.5 R = ${reach} mm from the corner, so two take ${2 * reach} mm, more than the ${RECT.h} mm short side. Arcs of the same size need only ${2 * s.radius} mm${2 * s.radius <= RECT.h ? ", and would still fit" : ""}.`,
          )}
    </Hint>
  )
}

function ResetButton({ c }: { c: CurvatureScene }) {
  return (
    <Button size="sm" variant="ghost" className="mt-2" onClick={() => c.reset()}>
      <RotateCcw />
      {t("恢复曲线", "Reset the curves")}
    </Button>
  )
}

const STEPS: StepDef<CurvatureState, CurvatureScene>[] = [
  {
    title: t("曲率梳怎么读", "How to read a curvature comb"),
    label: t("曲率梳", "Comb"),
    say: t(
      "曲率是半径的倒数：弯得越急，曲率越大，直线是 0。曲率梳沿曲线立一排齿，齿长和曲率成正比。控制点拉过头，梳齿换到另一侧，曲线就有了拐点。",
      "Curvature is one over the radius: the tighter the bend, the larger it is, and a straight line has none. A curvature comb stands teeth along the curve, each as long as the curvature there. Pull a control point too far and the teeth switch sides: the curve now has an inflection point.",
    ),
    // 「控制点拉过头」 is said about two thirds of the way in.
    show: ({ c, at }) => at(0.66, () => c.bendTo(-20)),
    params: (ctx) => (
      <div className="mt-2 space-y-1">
        <ParamSlider
          className="px-0"
          label={t("第 2 个控制点的高度", "Height of the 2nd control point")}
          value={Math.round(ctx.s.a[1][1])}
          min={-40}
          max={40}
          onChange={(v) => ctx.c.setBend(v)}
        />
        <CombSlider {...ctx} />
        {ctx.s.inflection && (
          <Hint>
            {t(
              "有拐点了：梳齿在这里换到曲线另一侧，曲率过零、换号。往上拖回去，拐点就没了。",
              "There's an inflection: the teeth switch to the other side of the curve here, where the curvature passes zero and changes sign. Drag it back up, and the inflection goes away.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>每根齿都垂直于曲线。连起齿尖的那条线叫包络线，它比曲线本身更能暴露起伏：曲线看着很顺，包络线上的一个小坑也会一眼看出来。</p>
        <p>拐点本身不是错，S 形的线必须有一个。错在本该一直往一边弯的轮廓上出现拐点：做成曲面，那里就凹下去一块，反光也跟着起伏。</p>
      </>,
      <>
        <p>
          Every tooth is normal to the curve. The line through their tips is the envelope, and it shows unevenness far better than the curve itself: a curve can look smooth while its envelope
          has an obvious dip.
        </p>
        <p>
          An inflection isn't wrong in itself: an S-shaped curve needs one. It's wrong on an outline meant to bend one way all along: made into a surface, it dips in there, and the reflections
          ripple with it.
        </p>
      </>,
    ),
    task: {
      label: t("自己拖 A 的控制点：先把梳齿都拖回同一侧，再拖出一个拐点", "Drag A's control points yourself: get all the teeth back on one side, then make an inflection"),
      done: (s) => s.madeInflection,
    },
    extra: ({ c }) => <ResetButton c={c} />,
    note: t(
      "Rhino 用 CurvatureGraph，SOLIDWORKS 在曲线上右键「显示曲率梳形图」，Fusion 用 Curvature Comb Analysis。",
      "In Rhino, use CurvatureGraph; in SOLIDWORKS, right-click the curve and choose “Show Curvature Comb”; in Fusion, use Curvature Comb Analysis.",
    ),
  },
  {
    title: t("G0：只是接上", "G0: just touching"),
    label: t("G0 位置", "G0 position"),
    say: t(
      "再接上曲线 B。两条线端点重合，叫 G0 位置连续，它只保证连上。接点两侧梳齿的方向不一样，这里有个折角，做成曲面就是一道棱。",
      "Now join curve B. Their ends meet: that's G0, positional continuity, and all it promises is that they touch. The teeth on either side of the joint point different ways: there's a corner here, and on a surface it becomes a crease.",
    ),
    // 「方向不一样」: B's start swings, the ends stay together.
    show: ({ c, at }) => at(0.5, () => c.swing()),
    params: ({ s, c }) => (
      <div className="mt-2">
        <ParamSlider
          className="px-0"
          label={t("B 起点的转角", "Turn at B's start")}
          unit="°"
          value={Math.round(s.turn)}
          min={-60}
          max={60}
          onChange={(v) => c.setTurn(v)}
          hint={t("B 的切线相对 A 的切线转过的角度。", "How far B's tangent turns from A's.")}
        />
        <JointReadout s={s} />
        {s.angleDiff > 0.5 ? (
          <Hint tone="warning">
            {t(
              `接点有 ${s.angleDiff.toFixed(0)}° 的折角：切线在这里突然转向。做成曲面就是一道棱，要圆滑过渡，至少要 G1。`,
              `The joint has a ${s.angleDiff.toFixed(0)}° corner: the tangent turns suddenly here. On a surface that's a crease; for a smooth transition you need at least G1.`,
            )}
          </Hint>
        ) : (
          <Hint>
            {t(
              "切线碰巧对齐了，可它还是 G0：没有相切约束，改一下 A，折角就回来了。",
              "The tangents happen to line up, but it's still G0: with no tangency constraint, change A and the corner comes back.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>G0 的两条线，软件能把它们合成一条曲线，但切线在接点处突然转向。有的设计要的就是这道棱；想要圆滑过渡的地方，就不能停在 G0。</p>
        <p>判断时别只看线：转角小到几度，线看起来已经很顺了，梳齿的方向还是会在接点处错开。</p>
      </>,
      <>
        <p>Software can join two G0 curves into one, but the tangent turns suddenly at the joint. Some designs want exactly that crease; where you want a smooth transition, G0 isn't enough.</p>
        <p>Don't judge by the line alone: at a turn of a few degrees the line already looks smooth, while the teeth still point different ways at the joint.</p>
      </>,
    ),
    task: { label: t("拖动 B 的控制点，看切线夹角怎么变", "Drag B's control points and watch the angle between the tangents change"), done: (s) => s.draggedB },
    extra: ({ c }) => <ResetButton c={c} />,
  },
  {
    title: t("G1：切线连续", "G1: tangent continuity"),
    label: t("G1 相切", "G1 tangent"),
    say: t(
      "G1 相切连续：接点和两侧的第一个控制点共线，切线方向就一致了。但 G1 不管弯得多急，两侧曲率不同，梳齿在接点一长一短。反光面上，这一跳就是一道高光折痕。",
      "G1, tangent continuity: when the joint and the first control point on each side lie on one line, the tangents agree. But G1 doesn't care how tightly each side bends: the curvatures differ, and the teeth at the joint are long on one side, short on the other. On a shiny surface, that jump is a kink in the highlight.",
    ),
    // 「共线」: B's first control point turns onto A's tangent.
    show: ({ c, at }) => at(0.22, () => c.setMode("G1")),
    params: (ctx) => (
      <div className="mt-2">
        <ModeSwitch {...ctx} />
        <ArmSlider {...ctx} />
        <JointReadout s={ctx.s} />
        {ctx.s.mode === "G1" && Math.abs(ctx.s.kA - ctx.s.kB) >= 2e-4 && (
          <Hint tone="warning">
            {t(
              "只有 G1：切线对上了，曲率没对上，梳子在接点断成台阶。首段越短，B 的起点弯得越急，台阶越高。",
              "Only G1: the tangents match, the curvatures don't, and the comb steps at the joint. The shorter the first leg, the tighter B bends at its start, and the higher the step.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>对贝塞尔曲线，端点的切线由端部的两个控制点决定。切到 G1 后，B 的第一个控制点变成方块：它被约束在切线上，只能前后滑。</p>
        <p>前后滑改的是首段长度：方向不变，接点的曲率却跟着变。三次贝塞尔的端点曲率，和首段长度的平方成反比。首段长度碰巧调到某个值，两侧曲率也会相等；但没有 G2 约束，改一下 A 就又断开了。</p>
      </>,
      <>
        <p>
          For a Bézier curve, the tangent at an end is set by the two control points at that end. Once you switch to G1, B's first control point turns into a square: it is constrained to the
          tangent line and can only slide back and forth along it.
        </p>
        <p>
          Sliding it changes the length of the first leg: the direction stays, but the curvature at the joint changes with it. A cubic Bézier's curvature at its end goes with one over the square
          of that length. At one particular length the two curvatures happen to be equal; but without a G2 constraint, change A and the step is back.
        </p>
      </>,
    ),
    task: {
      label: t("前后拖 B 的方块控制点：切线不变，看接点的曲率怎么变", "Slide B's square control point back and forth: the tangent stays, watch the curvature at the joint change"),
      done: (s) => s.slidArm,
    },
    extra: ({ c }) => (
      <>
        <Predict
          question={t("从 G0 切到 G1，接点两侧的梳齿会怎样？", "Switching from G0 to G1, what happens to the teeth on either side of the joint?")}
          options={byLocale(
            ["完全对齐，看不出接缝", "方向一致了，但长度可能跳变", "梳齿会消失"],
            ["They line up perfectly and the seam disappears", "They point the same way, but their length can jump", "The teeth disappear"],
          )}
          answer={1}
          explain={t(
            "G1 只管切线方向，不管弯曲程度。两侧曲率不同，梳齿在接点处一长一短，包络线出现台阶。反光面上，这一跳就是一道高光折痕。",
            "G1 only controls the tangent direction, not how sharply the curve bends. With different curvature on each side, the teeth at the joint are long on one side and short on the other, and the envelope has a step. On a reflective surface, that jump shows up as a kink in the highlight.",
          )}
          onReveal={() => c.replayMatch("G1")}
        />
        <ResetButton c={c} />
      </>
    ),
  },
  {
    title: t("G2：曲率也相等", "G2: equal curvature too"),
    label: t("G2 曲率", "G2 curvature"),
    say: t(
      "G2 曲率连续：在 G1 之上，两侧曲率也相等，梳齿在接点一样长，包络线接上了。这要靠端部的第三个控制点。A 一动，B 的前三个点就跟着调整，一直保持 G2。",
      "G2, curvature continuity: on top of G1, the curvature is equal on both sides too, so the teeth at the joint match and the envelope joins up. That takes the third control point from the end. When A moves, B's first three points adjust to keep it G2.",
    ),
    show: ({ c, at }) => {
      at(0.12, () => c.setMode("G2"))
      // 「A 一动」: A's third control point moves, B follows.
      at(0.72, () => c.wiggleA())
    },
    params: (ctx) => (
      <div className="mt-2">
        <ModeSwitch {...ctx} />
        <ArmSlider {...ctx} />
        <JointReadout s={ctx.s} />
        {ctx.s.kinkB && (
          <Hint tone="warning">
            {t(
              "调过头了：端点曲率 = 2/3 × 第三个点到切线的距离 ÷ 首段长度²。首段越长，第三个点就要按平方推远，才保得住相等的曲率。B 被拉出一个急弯：接点是 G2，整条线却不光顺。",
              "Too far: the curvature at an end is 2/3 × the third point's distance from the tangent ÷ the first leg's length². The longer the first leg, the further the third point has to go, by the square, to keep the curvatures equal. B gets a tight bend: the joint is G2, but the curve as a whole isn't fair.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>切到 G2 后，B 的前三个控制点由 A 驱动：第一个钉在切线上，第二个离切线多远，按 A 末端的曲率算出来。</p>
        <p>常听到的口诀「接点两侧各一个共线点约等于 G1，各两个约等于 G2」是简化说法。严格的 G2 只要求两侧曲率相等；三个点都共线，只是接点曲率为 0 的特例。</p>
        <p>再往上是 G3：曲率的变化率也连续，包络线在接点处连折角都没有。汽车外观的 Class-A 曲面追求近乎完美的高光，常用到 G3；一般产品以 G2 为基本要求。</p>
      </>,
      <>
        <p>Once you switch to G2, B's first three control points are driven by A: the first is pinned to the tangent, and how far the second sits from the tangent is worked out from the curvature at A's end.</p>
        <p>
          You'll often hear the rule of thumb “one collinear point on each side of the joint is roughly G1, two on each side is roughly G2”. That is a simplification. Strict G2 only requires
          equal curvature on both sides; having all three points in line is only the special case where the curvature at the joint is 0.
        </p>
        <p>
          One level up is G3: the rate of change of curvature is continuous too, so the envelope doesn't even have a corner at the joint. Class-A surfaces on car exteriors aim for
          near-perfect highlights and often use G3; for general products, G2 is the basic requirement.
        </p>
      </>,
    ),
    task: { label: t("拖动曲线 A 的控制点，看 B 怎么跟着保持 G2", "Drag curve A's control points and watch B follow to stay G2"), done: (s) => s.mode === "G2" && s.draggedInG2 },
    extra: ({ c }) => <ResetButton c={c} />,
    note: t(
      "Rhino 用 MatchCrv 匹配、BlendCrv 混接；SOLIDWORKS 草图里有「相等曲率」几何关系，Fusion 有曲率（Curvature）约束。",
      "In Rhino, use MatchCrv to match curves and BlendCrv to blend them; SOLIDWORKS sketches have an “Equal Curvature” relation, and Fusion has a Curvature constraint.",
    ),
  },
  {
    title: t("圆角矩形：圆弧只有 G1", "Rounded rectangles: arcs are only G1"),
    label: t("圆弧圆角", "Arc corners"),
    say: t(
      "最常见的反例是圆角矩形：直线接四分之一圆弧。直线曲率是 0，圆弧是半径的倒数，在切点一下跳上去，只有 G1。半径越小，这一跳越高。",
      "The most common counterexample is a rounded rectangle: straight lines joined by quarter circles. A line's curvature is 0 and an arc's is one over its radius, so it jumps at the tangent point: only G1. The smaller the radius, the bigger the jump.",
    ),
    // 「半径越小」.
    show: ({ c, at }) => at(0.8, () => c.radiusTo(14)),
    params: ({ s, c }) => (
      <div className="mt-2">
        <RadiusSlider s={s} c={c} />
        <CornerFail s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>Rhino 默认的圆角矩形就是 4 条直线加 4 段 1/4 圆弧。等半径的圆角也一样：截面是圆弧，和相邻面只相切，曲率从 0 一步跳到 1/R。</p>
        <p>圆角也不能无限大：每个角要占 R 的边长，两个角加起来超过短边，就做不出来了。</p>
      </>,
      <>
        <p>
          Rhino's default rounded rectangle is exactly 4 lines and 4 quarter-circle arcs. A constant-radius fillet is the same: its cross-section is an arc, only tangent to its neighbors, and the
          curvature steps from 0 straight to 1/R.
        </p>
        <p>Nor can a corner grow without limit: each takes R of the side, and once two of them add up to more than the short side, it can't be built.</p>
      </>,
    ),
    terms: ["fillet"],
  },
  {
    title: t("G2 混接：曲率慢慢升起", "G2 blends: curvature that ramps up"),
    label: t("G2 混接", "G2 blend"),
    say: t(
      "换成 G2 混接：曲率从 0 慢慢升起，再落回 0，梳子没有台阶，高光在切点也不会折一下。代价是它要从更远处开始弯，每个角占的边更长，边太短就放不下。",
      "Switch to a G2 blend: the curvature rises gradually from 0 and falls back to 0, the comb has no step, and the highlight doesn't kink at the tangent point. The price: it starts bending farther back, each corner takes more of the side, and on a short side it won't fit.",
    ),
    show: ({ c, at }) => at(0.1, () => c.cornerTo("blend")),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-small font-medium">{t("圆角", "Corner")}</span>
          <Segmented
            size="sm"
            aria-label={t("圆角类型", "Corner type")}
            value={s.corner}
            onValueChange={(k) => c.setCorner(k)}
            options={[
              { value: "arc", label: t("圆弧（G1）", "Arc (G1)") },
              { value: "blend", label: t("G2 混接", "G2 blend") },
            ]}
          />
        </div>
        <RadiusSlider s={s} c={c} />
        <CornerFail s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>这里的混接是一段五次贝塞尔：两端各有三个控制点落在直线上，所以端点曲率是 0，和直线 G2 相接。它从离角 1.5 R 的地方开始弯，曲率最高处和半径 R 的圆弧差不多；同样大小的圆弧，只从离角 R 处开始。</p>
        <p>注意 G2 混接的包络线和直线相交成一个角：它是 G2，但不是 G3。</p>
      </>,
      <>
        <p>
          The blend here is a degree-5 Bézier: three control points at each end lie on the line, so the curvature there is 0 and it meets the line with G2. It starts bending 1.5 R from the
          corner, and peaks at about the curvature of an arc of radius R; an arc of the same size starts only R from the corner.
        </p>
        <p>Notice that the G2 blend's envelope meets the line at an angle: it is G2, but not G3.</p>
      </>,
    ),
    task: {
      label: t("在圆弧和 G2 混接之间来回切换，对比切点处的梳子", "Switch between the arc and the G2 blend and compare the combs at the tangent points"),
      done: (s) => s.triedArc && s.triedBlend,
    },
    extra: (ctx) => <CombSlider {...ctx} />,
  },
]

/** 思路卡: the order, how to ask an agent for this outline, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定每个接点要几阶：要圆滑过渡的外观面，一般以 G2 为基本要求",
      "在上视基准面 XY 上，以原点为中心定出 150 × 90 的外框",
      "在每条边上留出过渡的长度：G2 混接比同样大小的圆弧占的边更长（这里从离角 1.5 R 处开始）",
      "每个角用曲率连续的混接接上两条直边：端点重合、切线一致、曲率相等",
      "最后打开曲率梳，逐个接点看：没有折角、没有台阶，整条梳子没有突起",
    ],
    prompt:
      "在上视基准面（XY，Z 朝上）上画一个外形轮廓：150 × 90 的圆角矩形，中心在原点，长边沿 X。四个角不要用圆弧圆角，用曲率连续（G2）的过渡曲线：每个角从离角 33 mm 处开始弯，最急处半径约 22 mm，和直边之间 G2 相接。把长、宽、圆角大小做成参数 W、H、R。画完显示曲率梳，并报出每个接点两侧的切线夹角和曲率。",
    check: [
      "接点两侧的梳齿方向一致、长度却一长一短：那只是 G1，不是 G2",
      "角是不是圆弧：直线接圆弧在切点只有 G1，曲率从 0 跳到 1/R；让它报出接点两侧的曲率，别只看截图",
      "说 G2，查的是两侧曲率相等，不是控制点全部共线；三点共线只是接点曲率为 0 的特例",
      "整条梳子顺不顺：接点 G2 了，首段拉得太长时，别处还会鼓出一个急弯",
      "直边还剩多长：G2 混接占的边比同样大小的圆弧长，把 R 改大时，短边上两个角会不会重叠、有没有报错",
    ],
  },
  {
    order: [
      "First decide how continuous each joint must be: for visible surfaces meant to flow, G2 is the usual baseline",
      "On the Top plane XY, centered on the origin, lay out the 150 × 90 box",
      "Leave room on each side for the transitions: a G2 blend takes more of the side than an arc of the same size (here it starts 1.5 R from the corner)",
      "Join the two sides at each corner with a curvature-continuous blend: ends meeting, tangents agreeing, curvatures equal",
      "Finally turn on the curvature comb and check each joint: no corner, no step, and no spike along the comb",
    ],
    prompt:
      "On the Top plane (XY, Z up), sketch an outline: a 150 × 90 rounded rectangle, centered on the origin, long side along X. Don't use arc fillets for the four corners; use curvature-continuous (G2) transition curves: each starts bending 33 mm from its corner, is tightest at a radius of about 22 mm, and meets the straight sides with G2. Make the length, width and corner size parameters W, H and R. When you're done, show the curvature comb and report the angle between the tangents and the curvature on both sides of each joint.",
    check: [
      "Teeth at a joint pointing the same way but long on one side and short on the other: that's only G1, not G2",
      "Are the corners arcs? A line joined to an arc is only G1 at the tangent point, the curvature jumping from 0 to 1/R; have it report the curvature on both sides of each joint, don't go by a screenshot",
      "G2 means equal curvature on both sides, not every control point in line; three points in line is only the special case of zero curvature at the joint",
      "Is the comb smooth all along? With a G2 joint and a first leg stretched too far, the curve can still bulge into a tight bend elsewhere",
      "How much straight side is left? A G2 blend takes more of the side than an arc of the same size: when R goes up, do the two corners on the short side overlap, or does it fail?",
    ],
  },
)

const lesson: LessonDef<CurvatureState, CurvatureScene> = {
  id: "curvature-continuity",
  codes: ["5.1.3", "5.1.4", "5.1.5"],
  title: t("曲率梳与 G0 / G1 / G2 连续", "Curvature combs and G0 / G1 / G2 continuity"),
  create: (v, emit) => new CurvatureScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "曲率梳：齿长 ∝ 曲率，换边是拐点，台阶是曲率跳变",
      "G0 位置、G1 切线、G2 曲率；G1 看端部 2 个控制点，G2 还要第 3 个",
      "圆弧圆角只有 G1，要光顺的高光用 G2 混接；G3 和 Class-A 再往上一级",
    ],
    [
      "Curvature comb: tooth length ∝ curvature; teeth switching sides mark an inflection point, a step marks a jump in curvature",
      "G0 is position, G1 tangent, G2 curvature. G1 depends on the 2 control points at the end, G2 on the 3rd as well",
      "Arc fillets are only G1; for smooth highlights, use a G2 blend. G3 and Class-A are one level further up",
    ],
  ),
  next: {
    to: "/learn/lesson/zebra-stripes",
    label: t("斑马纹", "Zebra stripes"),
    text: t("同样的连续性，换到曲面上用反光来看。", "The same continuity, now on surfaces and judged by their reflections."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>{t("上视基准面 XY", "Top plane XY")}</SceneChip>
      {s.step >= 1 && s.step <= 3 && (
        <SceneChip tone="primary">
          {s.mode} · {t("夹角", "angle")} {s.angleDiff.toFixed(1)}°
        </SceneChip>
      )}
      {s.step >= 4 && <SceneChip tone="primary">{s.corner === "arc" ? t("圆弧圆角 · G1", "Arc fillet · G1") : t("G2 混接", "G2 blend")}</SceneChip>}
    </div>
  ),
}

export default lesson
