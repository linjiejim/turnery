import { Box, LocateFixed, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import {
  DEMO_EXT,
  FRONT_GAP,
  LEFT_OFF,
  MAX_EXT,
  MAX_WARP,
  MODEL_TOL,
  PROBLEMS,
  STEP,
  TOLS,
  TrimStitchScene,
  capFails,
  fakeSeams,
  frontTrimFailed,
  openSeams,
  rightWrongSide,
  rolled,
  type Cont,
  type CutMode,
  type Keep,
  type Problem,
  type Tool,
  type TrimState,
} from "./trim-stitch.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.2.3 「修剪、分割、缝合与封闭」: naked edges → join tolerance → extend and trim → trim →
 * match → cap → join into a solid → split or trim. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md), one repair a step: each acts out its fix, its key choice
 * can be turned, and the way it goes wrong is drawn (too little extension, the wrong side kept, a G1
 * match rolling the corner, a cap over an opening that isn't planar, a tolerance under the 0.004 mm
 * gap, a trimmed hole). The idea card says how to ask an agent to close this housing.
 */
type Ctx = StepCtx<TrimState, TrimStitchScene>

const PROBLEM_TEXT: Record<Problem, string> = {
  front: t("前壁短了 0.8 mm：上边没碰到顶面，中间是一条缝。", "The front wall is 0.8 mm short: its top edge doesn't reach the top, leaving a gap."),
  right: t("右壁太高：穿过顶面伸了出去，上边悬在空中。", "The right wall is too tall: it pokes up through the top, and its top edge hangs in the air."),
  back: t("顶面的后边差了 0.4 mm：两条边几乎重合，但没接上。", "The top's back edge is 0.4 mm short: the two edges nearly coincide, but don't meet."),
  left: t("左壁偏了 0.004 mm：肉眼看不出，可在 0.001 mm 的公差下也算一条缝。", "The left wall is 0.004 mm off: invisible, but at a 0.001 mm tolerance it still counts as a gap."),
  bottom: t("没有底面：底部一整圈都是开口。", "There's no bottom: the whole bottom is open."),
}

const TOOLS: { value: Tool; label: string }[] = [
  { value: "extend", label: t("延伸", "Extend") },
  { value: "trim", label: t("修剪", "Trim") },
  { value: "match", label: t("匹配", "Match") },
  { value: "cap", label: t("加盖", "Cap") },
]

const fmtTol = (x: number) => (x < 0.01 ? x.toFixed(3) : x < 0.1 ? x.toFixed(2) : x < 1 ? x.toFixed(1) : x.toFixed(0))

function TolSlider({ s, c }: Ctx) {
  const i = Math.max(0, TOLS.indexOf(s.tol))
  return (
    <div className="mt-2">
      <div className="flex items-center gap-2">
        <label htmlFor="trim-stitch-tol" className="flex-1 text-small font-medium">
          {t("缝合公差", "Join tolerance")}
        </label>
        <span className="font-mono text-body tabular">{fmtTol(s.tol)}</span>
        <span className="text-caption text-faint-foreground">mm</span>
      </div>
      <input
        id="trim-stitch-tol"
        type="range"
        min={0}
        max={TOLS.length - 1}
        step={1}
        value={i}
        onChange={(e) => c.setTol(TOLS[Number(e.target.value)])}
        className="mt-1 block h-5 w-full cursor-pointer accent-primary"
      />
    </div>
  )
}

function Status({ s }: { s: TrimState }) {
  const open = openSeams(s).length
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2">
      <Readout label={t("外露边缘", "Naked edges")} value={open} tone={open ? "warning" : "success"} />
      {fakeSeams(s).length > 0 && <Readout label={t("假接上", "Falsely joined")} value={fakeSeams(s).length} tone="warning" />}
    </div>
  )
}

/** A choice of two or three, with its name beside it. */
function Choice<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-3">
      <span className="text-small font-medium">{name}</span>
      <Segmented size="sm" aria-label={name} value={value} onValueChange={onChange} options={options} />
    </div>
  )
}

/**
 * 试一试 in the repair steps: put the problem back, pick a tool and click a surface in the view. A wrong
 * tool says why it doesn't fit (the original lesson's click-to-repair).
 */
function TryRepair({ s, c, p }: Ctx & { p: Problem }) {
  return (
    <>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-small font-medium">{t("工具", "Tool")}</span>
        <Segmented size="sm" aria-label={t("工具", "Tool")} value={s.tool} onValueChange={(v: Tool) => c.setTool(v)} options={TOOLS} />
      </div>
      <Button size="sm" variant="secondary" className="mt-2" onClick={() => c.reset(p)}>
        <RotateCcw />
        {t("复原这一处", "Put it back")}
      </Button>
      {s.feedback && <Hint tone={s.feedback.ok ? undefined : "warning"}>{s.feedback.text}</Hint>}
    </>
  )
}

const repairNote = (zh: string, en: string) => ({ note: t(zh, en), noteTitle: t("各软件叫法", "What each package calls it") })

const STEPS: StepDef<TrimState, TrimStitchScene>[] = [
  {
    title: t("先找出外露边缘", "First, find the naked edges"),
    label: t("外露边缘", "Naked edges"),
    say: t(
      "这六块面本该围成一个封闭的外壳。粗红线是外露边缘：只属于一块面、没和别的面接上的边。一共五处：前壁短了一截，右壁冒出了顶面，顶面后边差一点，左壁偏了 0.004 mm，还缺一块底面。",
      "These six surfaces should close up into a housing. The thick red lines are naked edges: edges on one surface only, joined to nothing. There are five: the front wall is short, the right wall pokes through the top, the top's back edge falls just short, the left wall is 0.004 mm off, and the bottom is missing.",
    ),
    // Each problem lights up as it is named.
    show: ({ c, at }) => {
      at(0.52, () => c.point("front"))
      at(0.59, () => c.point("right"))
      at(0.68, () => c.point("back"))
      at(0.77, () => c.point("left"))
      at(0.92, () => c.point("bottom"))
    },
    body: byLocale(
      <>
        <p>封闭的实体不能有外露边缘。可 0.004 mm 的缝肉眼看不出来，所以要让软件把外露边缘显示出来，不要靠看。</p>
        <p>每种问题修法不同：短了延伸再修剪，多了修剪，差一点匹配，平面洞口加盖。接下来一处一处修。</p>
      </>,
      <>
        <p>A closed solid can't have any naked edges. But a 0.004 mm gap is invisible, so have the software show the naked edges instead of looking for them.</p>
        <p>Each kind of problem has its own fix: too short, extend then trim; too long, trim; nearly there, match; a planar opening, cap. The steps that follow fix them one at a time.</p>
      </>,
    ),
    task: { label: t("想自己看：点视图里的 5 个编号，逐个看看问题出在哪", "If you like: click the 5 numbers in the view and look at each problem in turn"), done: (s) => s.inspected.length === PROBLEMS.length },
    extra: ({ s, c }) => (
      <>
        {s.inspecting ? (
          <Hint>
            {PROBLEMS.indexOf(s.inspecting) + 1} · {PROBLEM_TEXT[s.inspecting]}
          </Hint>
        ) : (
          <Hint>{t("视图里有 5 个红色编号。", "There are 5 red numbers in the view.")}</Hint>
        )}
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => c.overview()}>
            <LocateFixed />
            {t("回到全景", "Back to overview")}
          </Button>
          <Readout label={t("已看", "Seen")} value={`${s.inspected.length} / ${PROBLEMS.length}`} />
        </div>
      </>
    ),
    note: t(
      "Rhino：「显示边缘」ShowEdges 可只显示外露边缘。SOLIDWORKS：缝合曲面的「缝隙控制」列出缝隙。Fusion：缝合时列出未缝合的边。",
      "Rhino: ShowEdges can show naked edges only. SOLIDWORKS: Knit Surface lists the gaps under Gap Control. Fusion: Stitch lists the unstitched edges.",
    ),
    noteTitle: t("各软件叫法", "What each package calls it"),
  },
  {
    title: t("缝合公差", "Join tolerance"),
    label: t("公差", "Tolerance"),
    say: t(
      "缝合时，两条边离得比公差近，就算接上。公差放到 0.01 mm，左壁 0.004 mm 的缝接上了。再放到 1 mm，0.8 mm 的缝也「接上」了。可缝还在，只是被藏了起来。",
      "When joining, two edges closer than the tolerance count as one. At 0.01 mm, the left wall's 0.004 mm gap closes. At 1 mm, the 0.8 mm gap “closes” too. But the gap is still there, only hidden.",
    ),
    show: ({ c, at }) => {
      at(0.22, () => c.tolTo(MODEL_TOL))
      at(0.57, () => c.tolTo(1))
    },
    params: (ctx) => (
      <>
        <TolSlider {...ctx} />
        <Status s={ctx.s} />
        {fakeSeams(ctx.s).length > 0 && (
          <Hint tone="warning">
            {t(
              "公差太大：比 0.01 mm 宽的缝也被当成接上了，几何并没有修好。后面的圆角、布尔、抽壳会在这些缝上失败。",
              "Too large: gaps wider than 0.01 mm are counted as joined, but the geometry isn't fixed. Fillets, booleans and shells later fail on those gaps.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>组合不改几何，只记下「这两条边是同一条」。所以公差要在建模前定好、全程一致，Rhino 的毫米模板常用 0.001 mm 或 0.01 mm。</p>
        <p>放大公差不等于修好。被当成接上的缝原样留在模型里：后面的圆角、布尔、抽壳会在这里失败，导出到公差更严的软件或转成网格时也会漏。橙色虚线就是这些假接上的边。</p>
      </>,
      <>
        <p>
          Joining doesn&apos;t change the geometry; it only records that two edges are one. So the tolerance is set before you model and kept throughout; Rhino&apos;s millimetre templates usually use 0.001 mm or 0.01
          mm.
        </p>
        <p>
          A larger tolerance doesn&apos;t fix anything. A gap counted as joined stays in the model as it is: fillets, booleans and shells later fail there, and it leaks when exported to software with a tighter tolerance or
          turned into a mesh. The dashed orange lines are these false joins.
        </p>
      </>,
    ),
    task: {
      label: t("想自己试：先调一个大公差，再调回能接上 0.004 mm 的缝、又不超过 0.01 mm 的值", "If you like: try a large tolerance, then come back to one that closes the 0.004 mm gap but is no more than 0.01 mm"),
      done: (s) => s.triedLarge && s.tol >= 0.005 && s.tol <= MODEL_TOL,
    },
    extra: ({ c }) => (
      <Predict
        question={t("把公差调到 1 mm，0.8 mm 的缝也「接上」了。这块面真的封住了吗？", "At a 1 mm tolerance, the 0.8 mm gap is “joined” too. Is it really sealed?")}
        options={byLocale(
          ["封住了，可以放心用", "没有：缝还在，只是被当成接上了，下游的圆角、布尔、导出都可能出问题", "软件会自动把缝补上"],
          ["Yes, it's safe to use", "No: the gap is still there, only counted as joined; fillets, booleans and exports downstream can fail", "The software fills the gap for you"],
        )}
        answer={1}
        explain={t(
          "组合不改几何，只记下「这两条边是一条」。0.8 mm 的缝在模型里原样留着，橙色虚线就是这些假接上的边。",
          "Joining doesn't change the geometry; it only records that two edges are one. The 0.8 mm gap stays in the model; the dashed orange lines are these false joins.",
        )}
        onReveal={() => c.setTol(1)}
      />
    ),
    note: t(
      "Rhino：组合 Join，用文件的绝对公差。SOLIDWORKS：缝合曲面，「缝隙控制」里设缝合公差。Fusion：缝合 Stitch，有公差设置。",
      "Rhino: Join, using the document's absolute tolerance. SOLIDWORKS: Knit Surface, with the knitting tolerance under Gap Control. Fusion: Stitch, with a tolerance setting.",
    ),
    noteTitle: t("各软件叫法", "What each package calls it"),
  },
  {
    title: t("短了：延伸再修剪", "Too short: extend, then trim"),
    label: t("延伸", "Extend"),
    say: t(
      "前壁比顶面矮 0.8 mm，两面不相交，没有交线可剪。先把前壁延伸，穿过顶面；再用顶面修剪，它的上边就正好落在顶面上。延伸得不够，还是剪不了。",
      "The front wall stops 0.8 mm below the top: the two don't intersect, so there's nothing to trim along. Extend the wall up through the top, then trim it with the top, and its edge lands exactly on the top. Extend it too little, and there's still nothing to trim.",
    ),
    show: ({ c, at }) => {
      at(0.38, () => c.extendTo(DEMO_EXT))
      at(0.55, () => c.trimFront())
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("延伸量", "Extension")}
          value={s.ext}
          min={0}
          max={MAX_EXT}
          step={0.1}
          onChange={(v) => c.setExt(v)}
          hint={t(`延伸以后用顶面修剪。前壁差 ${FRONT_GAP} mm。`, `Extended, then trimmed with the top. The wall is ${FRONT_GAP} mm short.`)}
        />
        {frontTrimFailed(s) && (
          <Hint tone="warning">
            {t(
              `失败：只延伸了 ${s.ext} mm，比 ${FRONT_GAP} mm 的缝还短，前壁碰不到顶面。两面不相交就没有交线，修剪无从下手。`,
              `Failed: extended only ${s.ext} mm, less than the ${FRONT_GAP} mm gap, so the wall never reaches the top. Surfaces that don't intersect have no intersection to trim along.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>修剪沿两块面的交线切开。延伸多少不要紧，只要真的穿过去；修剪后的边由交线决定，也就是由顶面决定。虚线是剪掉的那一截。</p>
        <p>为什么不用匹配：前壁的上边整条都差 0.8 mm，匹配会把整条边硬拉过去，面跟着变形；延伸再修剪，前壁的形状不变。</p>
      </>,
      <>
        <p>A trim cuts along the intersection of two surfaces. How far you extend doesn&apos;t matter as long as the wall really passes through; the trimmed edge is set by the intersection, that is, by the top. The dashed line is the piece cut off.</p>
        <p>Why not match it: the front wall is 0.8 mm short along its whole edge, so a match would drag the entire edge over and bend the surface with it. Extending and trimming leaves the wall&apos;s shape as it was.</p>
      </>,
    ),
    task: {
      label: t("想自己修：点「复原这一处」，先用「修剪」点前壁，再试「延伸」「修剪」", "If you like: put it back, click the front wall with Trim first, then try Extend and Trim"),
      done: (s) => s.selfFixed.includes("front"),
    },
    extra: (ctx) => <TryRepair {...ctx} p="front" />,
    ...repairNote("Rhino：延伸曲面 ExtendSrf、修剪 Trim。SOLIDWORKS：延伸曲面、剪裁曲面。Fusion：延伸、修剪。", "Rhino: ExtendSrf, Trim. SOLIDWORKS: Extend Surface, Trim Surface. Fusion: Extend, Trim."),
  },
  {
    title: t("多了：修剪", "Too long: trim"),
    label: t("修剪", "Trim"),
    say: t(
      "右壁太高，伸出了顶面。用顶面修剪它，交线就成了它新的上边。修剪要选对留下哪一侧：留错了，剩下的就是上面那一条，下面整面敞开。",
      "The right wall is too tall and pokes through the top. Trim it with the top, and the intersection becomes its new top edge. A trim has to keep the correct piece: keep the wrong one, and all that's left is the strip above, with the whole side open below.",
    ),
    show: ({ c, at }) => at(0.22, () => c.trimRight()),
    params: ({ s, c }) => (
      <>
        <Choice<Keep>
          name={t("留下", "Keep")}
          value={s.right === "trimmed" ? s.keep : "below"}
          onChange={(k) => c.setKeep(k)}
          options={[
            { value: "below", label: t("顶面以下", "Below the top") },
            { value: "above", label: t("顶面以上", "Above the top") },
          ]}
        />
        {rightWrongSide(s) && (
          <Hint tone="warning">
            {t(
              "留错了一侧：留下的是伸出顶面的那一条，右侧整面敞开，外露边缘一下多了好几条。修剪时要指定留下（或剪掉）的是哪一块。",
              "The wrong side: what's left is the strip above the top, and the whole right side is open, with several new naked edges. A trim needs to be told which piece to keep (or to cut away).",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>修剪用另一块面（或一条曲线）当切割物，把面沿交线分成几块，再丢掉不要的那块。软件不知道你要哪一块，所以要指定：有的软件点要剪掉的那块，有的选要留下的那块。</p>
        <p>交线落在顶面上，所以剪完后右壁的上边和顶面的边正好重合，缝隙为 0，不靠公差。</p>
      </>,
      <>
        <p>
          A trim uses another surface (or a curve) as the cutter, splits the surface into pieces along the intersection, and throws away the one you don&apos;t want. The software can&apos;t know which one that is, so
          you say: some packages have you click the piece to cut away, others the piece to keep.
        </p>
        <p>The intersection lies on the top, so after the trim the wall&apos;s top edge sits exactly on the top&apos;s edge: the gap is 0, no tolerance needed.</p>
      </>,
    ),
    task: { label: t("想自己修：点「复原这一处」，选「修剪」点右壁", "If you like: put it back, then click the right wall with Trim"), done: (s) => s.selfFixed.includes("right") },
    extra: (ctx) => <TryRepair {...ctx} p="right" />,
    ...repairNote("Rhino：修剪 Trim。SOLIDWORKS：剪裁曲面。Fusion：修剪。", "Rhino: Trim. SOLIDWORKS: Trim Surface. Fusion: Trim."),
  },
  {
    title: t("差一点：匹配", "Nearly there: match"),
    label: t("匹配", "Match"),
    say: t(
      "顶面后边只差 0.4 mm，两条边几乎重合，这时用匹配。后壁不动，把顶面的边拉过去，做到位置连续，也就是 G0。这里要的是尖角，选了相切 G1，顶面就会翻卷下去。",
      "The top's back edge is only 0.4 mm short, the two edges nearly on top of each other: this calls for a match. The back wall stays put and the top's edge is pulled onto it, for position continuity, or G0. The corner here is sharp: ask for tangency, G1, and the top rolls over.",
    ),
    show: ({ c, at }) => at(0.41, () => c.match()),
    params: ({ s, c }) => (
      <>
        <Choice<Cont>
          name={t("连续性", "Continuity")}
          value={s.back === "matched" ? s.cont : "G0"}
          onChange={(v) => c.setCont(v)}
          options={[
            { value: "G0", label: t("G0 位置", "G0 position") },
            { value: "G1", label: t("G1 相切", "G1 tangent") },
          ]}
        />
        {rolled(s) && (
          <Hint tone="warning">
            {t(
              "选错了：G1 要求顶面在这条边上和后壁相切。后壁是竖直的，顶面只好在边上也转成竖直，于是翻卷下去，尖角没了，左右两条边也被带开。",
              "The wrong choice: G1 makes the top tangent to the back wall along this edge. The wall is vertical, so the top has to turn vertical at the edge too: it rolls over, the sharp corner is gone, and its edges pull away from the side walls.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>匹配改的是被匹配的那块面：只动它靠边的几排控制点，把边拉到目标边上，目标面不动。所以缝要小：差得越多，面被拉得越变形。</p>
        <p>G0 只要两条边重合；G1 还要两块面在边上相切，G2 再加上曲率一致。两块面本来就成一个角，只要 G0；想光顺过渡时，才要 G1、G2。</p>
      </>,
      <>
        <p>
          A match changes the surface being matched: it moves only the rows of control points near its edge, pulling the edge onto the target, and the target stays put. So the gap should be small: the more it is
          off, the more the surface gets dragged out of shape.
        </p>
        <p>G0 only makes the two edges meet; G1 also makes the surfaces tangent along the edge, and G2 adds matching curvature. Surfaces meant to meet at a corner need only G0; G1 and G2 are for smooth blends.</p>
      </>,
    ),
    task: { label: t("想自己修：点「复原这一处」，先用「延伸」点顶面，再试「匹配」", "If you like: put it back, click the top with Extend first, then try Match"), done: (s) => s.selfFixed.includes("back") },
    extra: (ctx) => <TryRepair {...ctx} p="back" />,
    ...repairNote("Rhino：匹配曲面 MatchSrf。", "Rhino: MatchSrf."),
  },
  {
    title: t("平面洞口：加盖", "A planar opening: cap"),
    label: t("加盖", "Cap"),
    say: t(
      "底部的洞口，四条边都在同一个平面上，可以加盖，补上一块平面。加盖只补平面洞口：哪怕一个角翘起来，也围不出平面，就盖不上。",
      "The opening at the bottom has all four edges in one plane, so it can be capped with a flat face. A cap only fills planar openings: lift even one corner, and the edges no longer bound a plane, so there's no cap.",
    ),
    show: ({ c, at }) => at(0.3, () => c.cap()),
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("右前角翘起", "Front-right corner lifted")}
          value={s.warp}
          min={0}
          max={MAX_WARP}
          step={0.1}
          onChange={(v) => c.setWarp(v)}
          hint={t("假如底边有一个角没对齐，再加盖。", "Suppose one corner of the bottom edges were off, then cap.")}
        />
        {capFails(s) && (
          <Hint tone="warning">
            {t(
              `失败：右前角高出 ${s.warp} mm，四条底边不在一个平面上，围不出一块平面。先把底边修平，比如用一个平面把四壁修剪齐；或者改用嵌面、填充曲面。`,
              `Failed: the front-right corner is ${s.warp} mm up, so the four bottom edges aren't in one plane and can't bound a flat face. Level the bottom edges first, say by trimming the walls with one plane, or use a patch or a filled surface.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>加盖用洞口的边界围出一块平面，所以边界必须在一个平面上（在公差以内）。这块平面的边和洞口的边天然重合，缝隙为 0。</p>
        <p>不在平面上的洞口，比如开在拱面上的洞，加盖补不了，要用嵌面或填充曲面去补。</p>
      </>,
      <>
        <p>A cap fills the opening with a flat face bounded by its edges, so those edges have to lie in one plane (within the tolerance). The new face&apos;s edges coincide with the opening&apos;s, so the gap is 0.</p>
        <p>An opening that isn&apos;t planar, such as a hole in a crowned surface, can&apos;t be capped; it takes a patch or a filled surface.</p>
      </>,
    ),
    task: { label: t("想自己修：点「复原这一处」，选「加盖」点一下模型", "If you like: put it back, then click the model with Cap"), done: (s) => s.selfFixed.includes("bottom") },
    extra: (ctx) => <TryRepair {...ctx} p="bottom" />,
    ...repairNote("Rhino：将平面洞加盖 Cap。SOLIDWORKS：平面（旧版叫平面区域）。Fusion：面片。", "Rhino: Cap. SOLIDWORKS: Planar Surface. Fusion: Patch."),
  },
  {
    title: t("组合成实体", "Join into a solid"),
    label: t("组合", "Join"),
    say: t(
      "所有缝都在公差以内了。组合起来，就是一个封闭的多重曲面，也就是实体，算得出体积。只要还剩一条外露边缘，它就只是一组开放的面，没有体积。",
      "Every gap is within the tolerance now. Joined, the surfaces make a closed polysurface, which is a solid, and it has a volume. With even one naked edge left, it's just a set of open surfaces, with no volume.",
    ),
    show: ({ c, at }) => at(0.16, () => c.join()),
    params: (ctx) => {
      const { s, c } = ctx
      const open = openSeams(s).length
      return (
        <>
          <TolSlider {...ctx} />
          <div className="mt-3 rounded-md bg-sunken px-3 py-2">
            <Readout label={t("外露边缘", "Naked edges")} value={open} tone={open ? "warning" : "success"} />
            <Readout label={t("体积", "Volume")} value={s.joined && !open ? (c.volume() / 1000).toFixed(1) : "–"} unit="cm³" tone="success" />
          </div>
          {open > 0 && s.tol < LEFT_OFF && (
            <Hint tone="warning">
              {t(
                `失败：公差 ${fmtTol(s.tol)} mm 比左壁那 ${LEFT_OFF} mm 的偏差还小，左壁的几条边又成了外露边缘。组合出来是开放的多重曲面，没有体积。组合要用建模时定的公差。`,
                `Failed: a ${fmtTol(s.tol)} mm tolerance is smaller than the left wall's ${LEFT_OFF} mm offset, so the left wall's edges are naked again. The join gives an open polysurface with no volume. Join at the tolerance you modelled at.`,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>封闭以后，它分得清里外：能算体积和质量，能做布尔、抽壳、加厚，也能直接转成不漏的网格去打印。</p>
        <p>开放的面没有里外之分，这些都做不了。组合以后还有外露边缘，就回去找是哪一处没修好。</p>
      </>,
      <>
        <p>Once closed, it has an inside and an outside: it has a volume and a mass, booleans, shells and thickening work on it, and it turns into a watertight mesh for printing.</p>
        <p>Open surfaces have no inside or outside, so none of that works. Naked edges left after a join mean one of the repairs isn&apos;t done: go back and find which.</p>
      </>,
    ),
    note: t(
      "Rhino 组合后，封闭的多重曲面自动当作实体，平面开口可以「将平面洞加盖」。SOLIDWORKS 缝合曲面勾选「创建实体」。Fusion 缝合时没有缝隙，就直接得到实体。",
      "In Rhino, a closed polysurface counts as a solid once joined, and Cap closes planar openings. In SOLIDWORKS, tick Create solid in Knit Surface. In Fusion, Stitch gives a solid directly when there are no gaps.",
    ),
  },
  {
    title: t("分割还是修剪", "Split or trim"),
    label: t("分割", "Split"),
    say: t(
      "分割沿曲线把顶面分成两块，两块都留着，还是封闭实体。修剪却要丢掉一块，留下一个洞，就没有体积了。这个洞不在平面上，加盖也补不了。",
      "Split cuts the top along a curve into two pieces and keeps both: it's still a closed solid. Trim throws one piece away and leaves a hole, and the volume is gone. The hole isn't planar, so a cap can't fill it either.",
    ),
    show: ({ c, at }) => {
      at(0.12, () => c.cutTo("split"))
      at(0.41, () => c.cutTo("trim"))
    },
    params: ({ s, c }) => (
      <>
        <Choice<CutMode>
          name={t("沿椭圆", "Along the ellipse")}
          value={s.cut}
          onChange={(v) => c.setCut(v)}
          options={[
            { value: "none", label: t("不动", "Nothing") },
            { value: "split", label: t("分割", "Split") },
            { value: "trim", label: t("修剪", "Trim") },
          ]}
        />
        <div className="mt-3 rounded-md bg-sunken px-3 py-2">
          <Readout label={t("体积", "Volume")} value={s.cut === "trim" ? "–" : (c.volume() / 1000).toFixed(1)} unit="cm³" tone="success" />
        </div>
        {s.cut === "split" && <Hint>{t("分成了两块面，边还接着：仍是封闭实体，体积不变。", "Two faces now, edges still joined: still a closed solid, same volume.")}</Hint>}
        {s.cut === "trim" && (
          <Hint tone="warning">
            {t(
              "顶面开了一个洞，椭圆变成外露边缘，没有体积了。洞口在拱面上，不在一个平面上，加盖补不了。",
              "The top now has a hole; the ellipse is a naked edge and there is no volume. The opening is on the crown, not in a plane, so a cap can't fill it.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>封闭与否只看有没有外露边缘。分割新加的那条边，两侧都有面；修剪后，切口那一圈边只剩一侧有面。</p>
        <p>分割常用来分出颜色、材质或按键区域。真要开洞，开完再用嵌面、填充曲面补，或者在实体上用布尔去切。</p>
      </>,
      <>
        <p>Closed or not depends only on naked edges. The edge a split adds has a face on both sides; after a trim, the edge around the cut has a face on one side only.</p>
        <p>Splits are used to mark out colours, materials or button areas. If you really want a hole, fill it afterwards with a patch or a filled surface, or cut the solid with a boolean.</p>
      </>,
    ),
    task: { label: t("想自己试：分割和修剪都试一次", "If you like: try both split and trim"), done: (s) => s.triedSplit && s.triedCutTrim },
    note: t(
      "Rhino：分割 Split、修剪 Trim、嵌面 Patch。SOLIDWORKS：分割线、剪裁曲面、填充曲面。Fusion：修剪、面片。",
      "Rhino: Split, Trim, Patch. SOLIDWORKS: Split Line, Trim Surface, Filled Surface. Fusion: Trim, Patch.",
    ),
  },
]

/** 思路卡: the order, how to ask an agent to close this housing, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先把外露边缘显示出来，逐个找出缝、重叠和洞口",
      "建模前定好缝合公差（这里 0.01 mm），全程不改",
      "短了：延伸到穿过邻面，再用邻面修剪",
      "多了：用邻面修剪，留下要的那一侧",
      "只差一点：把边匹配过去；成角的地方只要位置连续 G0",
      "平面洞口加盖，然后全部组合成实体，看外露边缘是不是 0、有没有体积",
      "要分区域就用分割，别用修剪",
    ],
    prompt:
      "把这六块曲面修成一个封闭实体。它是一个 100×60 的小外壳，Z 朝上：顶面是拱面，四角高 26、中心高 31；四面侧壁竖直，底边在 XY 平面上。缝合公差用 0.01 mm，不要为了缝上而放大公差。现在的问题：前壁上边比顶面低 0.8 mm，延伸前壁穿过顶面，再用顶面修剪；右壁高出顶面，用顶面修剪，留下顶面以下的部分；顶面后边离后壁差 0.4 mm，后壁不动，把顶面的后边匹配到后壁上边，只要位置连续 G0；左壁偏了 0.004 mm，在公差内，不用改；没有底面，底部开口在一个平面上，加盖。全部组合成一个实体，告诉我外露边缘数和体积。最后在顶面中心用一个 36×20 的椭圆分出按键区域，用分割，不要修剪。",
    check: [
      "外露边缘是不是 0：让它报出数来，别只看截图，0.004 mm 的缝看不出来",
      "缝合公差是不是还是 0.01 mm：缝合上，是修好了几何，还是放大了公差",
      "前壁是延伸再修剪的，不是靠放大公差或加盖糊上的",
      "右壁留对了一侧：顶面以上没有残片，右侧也没开口",
      "后边的尖角还在：匹配用的是位置连续 G0，顶面没被拉成相切、翻卷下去",
      "有没有体积：算不出体积，就还是开放的面",
      "按键区域是分割出来的：分完体积不变，顶面上没有洞",
    ],
  },
  {
    order: [
      "Show the naked edges first, and find each gap, overlap and opening",
      "Set the join tolerance before modelling (0.01 mm here) and keep it",
      "Too short: extend it through the neighbouring surface, then trim it with that surface",
      "Too long: trim it with the neighbouring surface, keeping the side you want",
      "Nearly there: match the edge over; where surfaces meet at a corner, position (G0) is all it needs",
      "Cap the planar opening, then join everything into a solid: no naked edges, and a volume",
      "To mark out an area, split; don't trim",
    ],
    prompt:
      "Close these six surfaces into one solid. It's a small 100×60 housing, Z up: the top is crowned, 26 high at the corners and 31 at the center; the four walls are vertical, with their bottom edges on the XY plane. Use a join tolerance of 0.01 mm, and don't raise it to make things join. The problems: the front wall's top edge is 0.8 mm below the top, so extend the front wall through the top and trim it with the top; the right wall sticks up through the top, so trim it with the top and keep the part below; the top's back edge is 0.4 mm short of the back wall, so keep the back wall and match the top's back edge onto its top edge, position (G0) only; the left wall is 0.004 mm off, which is within tolerance, so leave it; there's no bottom, and the opening is planar, so cap it. Join everything into one solid and tell me the number of naked edges and the volume. Last, mark out a button area in the middle of the top with a 36×20 ellipse: split, don't trim.",
    check: [
      "Are there 0 naked edges? Have it report the number, don't go by a screenshot: a 0.004 mm gap is invisible",
      "Is the join tolerance still 0.01 mm? Did the gaps close because the geometry was fixed, or because the tolerance was raised?",
      "Was the front wall extended and trimmed, not covered up with a larger tolerance or a cap?",
      "Was the right side kept on the right wall: no scrap above the top, and no opening on that side?",
      "Is the back corner still sharp? The match should be position (G0), not tangency that rolls the top over",
      "Does it have a volume? If none can be computed, it's still open surfaces",
      "Was the button area split off? The volume should be unchanged, with no hole in the top",
    ],
  },
)

const lesson: LessonDef<TrimState, TrimStitchScene> = {
  id: "trim-stitch",
  codes: ["5.2.3"],
  title: t("修剪、分割、缝合与封闭", "Trim, split, join and close"),
  create: (v, emit) => new TrimStitchScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "封闭实体不能有外露边缘：先把它们显示出来，逐个找出缝、重叠和洞口",
      "公差只吸收微小误差，建模前定好；放大公差只是把缝藏起来，下游会出问题",
      "短了延伸再修剪，多了修剪，差一点匹配，平面洞加盖；分割两块都留，修剪会开洞",
    ],
    [
      "A closed solid has no naked edges: show them, then find each gap, overlap and opening",
      "The tolerance only absorbs tiny errors and is set before modelling; raising it just hides gaps, and they cause trouble downstream",
      "Too short: extend and trim; too long: trim; nearly there: match; planar hole: cap. Split keeps both pieces; trim leaves a hole",
    ],
  ),
  next: {
    to: "/learn/lesson/offset-thicken",
    label: t("偏移与加厚", "Offset and thicken"),
    text: t("封好的面怎么变成有壁厚的零件。", "How closed surfaces become a part with wall thickness."),
  },
  overlay: ({ s }) => {
    const holed = s.step === STEP.split && s.cut === "trim"
    const open = openSeams(s).length + (holed ? 1 : 0)
    const closed = s.joined && open === 0
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
        <SceneChip>
          <Box />
          {closed ? t("封闭实体", "Closed solid") : t(`外露边缘 ${open}`, `Naked edges ${open}`)}
        </SceneChip>
        <SceneChip tone="primary">{t(`公差 ${fmtTol(s.tol)} mm`, `Tolerance ${fmtTol(s.tol)} mm`)}</SceneChip>
      </div>
    )
  },
}

export default lesson
