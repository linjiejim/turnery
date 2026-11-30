import type * as React from "react"
import { CircleCheck, CircleDashed, TriangleAlert } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  analyse,
  baseView,
  candText,
  closedTrio,
  complete,
  DimensioningScene,
  has,
  holeDims,
  holeView,
  lenTimes,
  linkValue,
  MAG,
  P,
  pitchError,
  refChoice,
  stackUp,
  staleCopy,
  TOL,
  type DimState,
  type HoleDims,
  type Issue,
  type RefChoice,
  type Scheme,
} from "./dimensioning.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 3.1.3 「尺寸标注原则」: complete, no duplicates, no closed chains, chain vs baseline, the right view. Played
 * step by step (docs/specs/2026-11-30-lesson-playback.md): each step starts at its problem and fixes it;
 * a hole left unlocated, a revision that reaches only one copy, a closed chain's worst case, error piling
 * up along a chain and dimensions on hidden lines are drawn on the sheet; the idea card says how to ask an
 * agent for this drawing.
 */

const SCHEME_OPTIONS: { value: Scheme; label: string }[] = [
  { value: "chain", label: t("链式", "Chain") },
  { value: "base", label: t("基准", "Baseline") },
  { value: "pitch", label: t("孔距直标", "Spacing direct") },
]

const HOLE_OPTIONS: { value: HoleDims; label: string }[] = [
  { value: "both", label: t("孔径和孔位", "Size and place") },
  { value: "size", label: t("只标孔径", "Size only") },
  { value: "loc", label: t("只标孔位", "Place only") },
]

const REF_OPTIONS: { value: RefChoice; label: string }[] = [
  { value: "none", label: t("不设", "None") },
  { value: "L30F", label: "30" },
  { value: "L50F", label: "50" },
  { value: "L80F", label: "80" },
]

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{label}</span>
      {children}
    </div>
  )
}

/** What the checker found, one line per problem. */
function Issues({ s, c, kinds }: { s: DimState; c: DimensioningScene; kinds?: Issue["kind"][] }) {
  const an = analyse(s.dims, s.refs)
  const list = an.issues.filter((i) => !kinds || kinds.includes(i.kind))
  return (
    <div className="mt-4 rounded-lg border p-3">
      <div className="flex items-center gap-2 text-small font-medium">
        {an.clean ? <CircleCheck className="size-4 text-success" /> : <CircleDashed className="size-4 text-faint-foreground" />}
        <span className={cn(an.clean && "text-success")}>
          {an.clean
            ? t("尺寸完整、清晰、不重复", "Complete, clear, no duplicates")
            : an.complete
              ? t("尺寸齐了，但还有问题", "Every dimension is there, but problems remain")
              : t(`还缺 ${an.missing} 个尺寸`, `${an.missing} ${an.missing === 1 ? "dimension" : "dimensions"} still missing`)}
        </span>
        <span className="ml-auto text-caption tabular text-muted-foreground">{t(`已标 ${an.count} 个`, `${an.count} added`)}</span>
      </div>
      {list.length > 0 && (
        <ul className="mt-2 space-y-1.5">
          {list.map((i) => (
            <li key={i.kind + i.text} className={cn("flex gap-2 text-small", i.kind === "dup" || i.kind === "loop" ? "text-destructive" : i.kind === "bad" ? "text-warning" : "text-muted-foreground")}>
              {i.kind === "missing" ? <CircleDashed className="mt-0.5 size-3.5 shrink-0" /> : <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />}
              <span className="min-w-0 flex-1">{i.text}</span>
              {i.kind === "loop" && (
                <Button size="sm" variant="ghost" className="-my-1 h-6 shrink-0 px-1.5 text-caption" onClick={() => c.makeRef(i.ids[i.ids.length - 1])}>
                  {t("设为参考", "Make reference")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {s.note && <p className="mt-2 text-small text-muted-foreground">{s.note}</p>}
    </div>
  )
}

/** The stack-up step: the two errors that matter, the one this scheme gets wrong in the failure colour. */
function Errors({ scheme }: { scheme: Scheme }) {
  const end = stackUp(scheme).x1
  const pitch = pitchError(scheme)
  const cell = (title: string, e: number) => (
    <div className="rounded-md bg-sunken px-3 py-2">
      <div className="text-muted-foreground">{title}</div>
      <div className={cn("font-mono text-body font-medium tabular", e > TOL + 1e-6 && "text-destructive")}>±{e.toFixed(1)}</div>
    </div>
  )
  return (
    <div className="grid grid-cols-2 gap-2 text-small">
      {cell(t("右端面的误差", "Error at the right end"), end)}
      {cell(t("两孔孔距的误差", "Error in the hole spacing"), pitch)}
    </div>
  )
}

const STEPS: StepDef<DimState, DimensioningScene>[] = [
  {
    title: t("标全：每个特征都要定形、定位", "Complete: size and locate every feature"),
    label: t("定形定位", "Size, place"),
    say: t(
      "图纸是车间加工的依据。每个特征都要定形和定位：定形说它多大，定位说它在哪。孔标了直径没标位置，车间就不知道钻在哪。",
      "A drawing is what the shop makes the part from. Every feature needs a size and a location: the size says how big it is, the location says where. Give a hole's diameter but not its position, and the shop can't tell where to drill.",
    ),
    // The sizes land on 「定形说它多大」; the hole positions only after 「不知道钻在哪」, so their question stays up while it's said.
    show: ({ c, at }) => {
      at(0.42, () => c.addDims(["L30F", "Z12F"]))
      at(0.48, () => c.addDims(["D10T"]))
      at(0.93, () => c.addDims(["H1T", "H2T"]))
    },
    params: ({ s, c }) => {
      const mode = holeDims(s)
      return (
        <div className="mt-2 space-y-2">
          <Row label={t("孔", "Holes")}>
            <Segmented size="sm" aria-label={t("孔标了哪些尺寸", "What the holes are given")} value={mode as HoleDims} onValueChange={(m) => c.setHoleDims(m)} options={HOLE_OPTIONS} />
          </Row>
          {mode === "size" && (
            <Hint tone="warning">
              {t(
                "只标了孔径：孔多大知道了，孔心离左端多远没写，车间没法定位，图上就冒出「孔在哪？」。",
                "Only the diameter: how big the holes are is known, but not how far their centers are from the left end, so the shop can't place them. The sheet asks “Where are the holes?”",
              )}
            </Hint>
          )}
          {mode === "loc" && (
            <Hint tone="warning">
              {t("只标了孔位：钻在哪知道了，钻多大没写。定形尺寸少一个，零件一样做不出来。", "Only the positions: where to drill is known, but not how big. Leave out a size dimension and the part can't be made either.")}
            </Hint>
          )}
          {mode === "both" && (
            <Hint>
              {t(
                "孔径是定形尺寸，孔位是定位尺寸，两样都要。两个孔一样大，标一次「2×Ø10」就够。",
                "The diameter is a size dimension, the position a location dimension, and a hole needs both. The two holes are the same size, so one “2×Ø10” covers them.",
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>定位要有起点，叫尺寸基准。这个零件长度方向以左端面为基准，高度方向以底面为基准，宽度方向以前后对称面为基准。</p>
        <p>孔在零件的前后对称面上，宽度方向不用再标位置：俯视图里那条对称中心线已经交代了。</p>
        <p>查漏的办法：只看尺寸，不量图，能不能把零件重新画出来。哪个面的位置推不出来，就是漏了。</p>
      </>,
      <>
        <p>Locating needs a starting point, called a dimensioning datum. On this part, lengths are measured from the left end face, heights from the bottom face, and widths from the plane of symmetry between front and back.</p>
        <p>The holes lie on that plane of symmetry, so they need no location across the width: the center line of symmetry in the top view says it.</p>
        <p>To check for gaps: using only the dimensions, without measuring the picture, could you draw the part again? Any face whose position you can't work out is missing a dimension.</p>
      </>,
    ),
    task: {
      label: t("可以试试：在图上点掉一个尺寸，看哪里冒出问号；再点回来补齐", "If you like: click a dimension away, see where a question appears, then click it back"),
      done: (s) => s.did.includes(0) && complete(s, "dup", "loop"),
    },
    extra: ({ s, c }) => <Issues s={s} c={c} />,
    note: t(
      "GB/T 4458.4—2003 第 3 章：尺寸以 mm 为单位时不注单位；所注尺寸是零件最后完工的尺寸；每个尺寸一般只标一次，标在反映该结构最清晰的图形上。",
      "GB/T 4458.4—2003, chapter 3: dimensions in mm are given without the unit; the dimensions shown are those of the finished part; each dimension is normally given only once, in the view that shows that feature most clearly.",
    ),
    noteTitle: t("国标", "GB standard"),
  },
  {
    title: t("不重复：一个尺寸只标一次", "No duplicates: give each dimension once"),
    label: t("重复标注", "Duplicates"),
    say: t(
      "总长 80 在主视图和俯视图各标了一次，数值一样，看着没错。可设计改成 85 时，只改了一处，两处就对不上了。所以每个尺寸只标一次。",
      "The overall length 80 is given in both the front and the top view. The values agree, so it looks fine. But when the design changes to 85 and only one gets updated, the two disagree. So give each dimension once.",
    ),
    // The revision on 「改成 85」, the copies gone on 「只标一次」.
    show: ({ c, at }) => {
      at(0.5, () => c.reviseTo(85))
      at(0.8, () => c.dropDims(["L80T", "Z30S"]))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Row label={t("总长标几次", "Overall length given")}>
          <Segmented
            size="sm"
            aria-label={t("总长标几次", "How often the overall length is given")}
            value={lenTimes(s) as "one" | "two"}
            onValueChange={(v) => c.setLenTimes(v)}
            options={[
              { value: "one", label: t("一次 · 主视图", "Once · front") },
              { value: "two", label: t("两次 · 主、俯视图", "Twice · front, top") },
            ]}
          />
        </Row>
        <ParamSlider className="px-0" label={t("改图：总长", "Revision: overall length")} value={s.revLen} min={70} max={95} onChange={(v) => c.setRevLen(v)} />
        {staleCopy(s) ? (
          <Hint tone="warning">
            {t(
              `两处都标了，改图时只改了主视图：主视图写 ${s.revLen}，俯视图还是 80。车间不知道该信哪个，图纸自相矛盾。`,
              `It's given twice, and the revision only reached the front view: the front view says ${s.revLen}, the top view still 80. The shop can't tell which to trust; the drawing contradicts itself.`,
            )}
          </Hint>
        ) : lenTimes(s) === "two" ? (
          <Hint>{t("数值现在一样，问题出在改图的时候：拖一下「改图：总长」。", "The values agree for now; the trouble comes with a revision. Drag “Revision: overall length”.")}</Hint>
        ) : null}
      </div>
    ),
    body: byLocale(
      <>
        <p>总高 30 也标了两次：主视图和左视图各一个。删哪一个？留在最能看清这个结构的视图里：总长和总高都留在主视图，那里台阶的轮廓看得最清楚。</p>
        <p>重复和完整不矛盾：每个面的位置只需要一条路径推出来，多出来的那条不添信息，只多一处要维护的数。</p>
      </>,
      <>
        <p>
          The overall height 30 is given twice too, in the front and the left view. Which one goes? Keep the one in the view that shows the feature most clearly: both the overall length and height stay in the front view,
          where the stepped outline is clearest.
        </p>
        <p>Complete doesn't mean repeated: each face's position needs one route from the datum. A second route adds no information, only one more number to keep up to date.</p>
      </>,
    ),
    task: {
      label: t("可以试试：在俯视图里点下边线，把 80 再标一次，然后拖「改图：总长」", "If you like: click the bottom edge in the top view to give 80 again, then drag “Revision: overall length”"),
      done: (s) => s.stale,
    },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("同一个尺寸在两个视图里都标出来，最大的风险是？", "The same dimension is given in two views. What is the biggest risk?")}
          options={byLocale(
            ["看图的人会嫌啰嗦", "改图时只改了一处，两处数值就矛盾了", "违反了长对正"],
            ["The reader finds it cluttered", "A revision changes only one, and the two values contradict each other", "It breaks the rule that the front and top views align in length"],
          )}
          answer={1}
          explain={t(
            "重复尺寸本身数值没错，错在以后。两处要一起维护，漏改一处，图纸就自相矛盾。",
            "A duplicate isn't wrong today; the trouble comes later. Both have to be kept in step, and if one is missed the drawing contradicts itself.",
          )}
        />
        <Issues s={s} c={c} kinds={["dup", "missing"]} />
      </>
    ),
  },
  {
    title: t("封闭尺寸链", "Closed dimension chains"),
    label: t("封闭链", "Closed chain"),
    say: t(
      "台阶 30、右段 50、总长 80 首尾相接，围成了封闭尺寸链。各允许差 0.1 时，30 和 50 都做大，总长就是 80.2，超差了。空出一环，写成带括号的参考尺寸。",
      "Step 30, right-hand section 50 and overall length 80 join end to end into a closed dimension chain. If each may be 0.1 off and 30 and 50 both come out over, the overall length is 80.2, out of tolerance. Leave one link open, as a reference dimension in parentheses.",
    ),
    // The worst case on 「都做大」, the reference on 「带括号的参考尺寸」.
    show: ({ c, at }) => {
      at(0.55, () => c.showWorst())
      at(0.86, () => c.setRef("L50F"))
    },
    params: ({ s, c }) => {
      const ref = refChoice(s)
      return (
        <div className="mt-2 space-y-2">
          <Row label={t("参考尺寸", "Reference dimension")}>
            <Segmented size="sm" aria-label={t("哪一环写成参考尺寸", "Which link is a reference dimension")} value={ref as RefChoice} onValueChange={(v) => c.setRef(v)} options={REF_OPTIONS} />
          </Row>
          {closedTrio(s) && (
            <Hint tone="warning">
              {t(
                `三个都带 ±${TOL}：30 和 50 都合格时，总长在 79.8 到 80.2 之间，80±${TOL} 保证不了。三个公差不能同时保证，这就是封闭尺寸链的毛病。`,
                `All three carry ±${TOL}: with 30 and 50 in tolerance, the overall length lies between 79.8 and 80.2, so 80±${TOL} can't be held. The three tolerances can't all be guaranteed: that's what's wrong with a closed chain.`,
              )}
            </Hint>
          )}
          {ref && ref !== "none" && (
            <Hint>
              {t(
                `(${linkValue(ref)}) 不检验，实际会落在 ${(linkValue(ref) - 2 * TOL).toFixed(1)} 到 ${(linkValue(ref) + 2 * TOL).toFixed(1)} 之间：另两环的误差都攒到它身上。所以空出来的应该是最不要紧的那一环。`,
                `(${linkValue(ref)}) isn't inspected and will come out between ${(linkValue(ref) - 2 * TOL).toFixed(1)} and ${(linkValue(ref) + 2 * TOL).toFixed(1)}: the other two links' errors all end up in it. So the link left open should be the one that matters least.`,
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>参考尺寸写在括号里，不带公差，也不检验，只是给读图的人方便。</p>
        <p>这里空的是右段 50：台阶长 30 和总长 80 直接标出来，加工和检验都以它们为准，右段是什么样就是什么样。</p>
        <p>不只长度方向。高度方向的总高 30、底板厚 12、台阶高 18，三个都标上同样会围成一圈。</p>
      </>,
      <>
        <p>A reference dimension is written in parentheses: it has no tolerance and isn't inspected, it's only there for the reader's convenience.</p>
        <p>Here the right-hand section 50 is left open: the step length 30 and the overall length 80 are given directly, making and inspecting go by them, and the right-hand section comes out as it comes out.</p>
        <p>It's not just lengths. Give the overall height 30, the base thickness 12 and the step height 18 all together, and they close into a loop the same way.</p>
      </>,
    ),
    task: {
      label: t("可以试试：把参考尺寸换成 30 或 80，看误差攒到了哪一环", "If you like: make 30 or 80 the reference instead, and see which link the error ends up in"),
      done: (s) => s.refs.includes("L30F") || s.refs.includes("L80F"),
    },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t(`30±${TOL} 和 50±${TOL} 都合格时，总长可能是多少？`, `If 30±${TOL} and 50±${TOL} are both in tolerance, what can the overall length be?`)}
          options={byLocale(["79.9 到 80.1", "79.8 到 80.2", "正好 80"], ["79.9 to 80.1", "79.8 to 80.2", "Exactly 80"])}
          answer={1}
          explain={t(
            "两段的误差会叠加：都做到上限是 80.2，都做到下限是 79.8。总长再要求 ±0.1，就和这两个尺寸冲突了。",
            "The two errors add up: both at the upper limit give 80.2, both at the lower limit 79.8. Requiring ±0.1 on the overall length as well conflicts with those two dimensions.",
          )}
          onReveal={() => c.setRef("none")}
        />
        <Issues s={s} c={c} kinds={["loop", "missing"]} />
      </>
    ),
  },
  {
    title: t("链式与基准：误差会不会累积", "Chain versus baseline: does error accumulate?"),
    label: t("误差累积", "Stack-up"),
    say: t(
      "链式一个接一个标，误差逐环累加，右端面最多差 0.4。基准标注都从左端面量起，每处只差 0.1，可孔距要相减，反而差 0.2。哪个尺寸要配合，就直接标哪个。",
      "Chain dimensioning goes one after another, and the errors add up: the right end can be off by 0.4. Baseline dimensioning measures everything from the left end, each off by only 0.1, but the hole spacing is a difference, off by 0.2. Whatever has to fit, dimension directly.",
    ),
    // Each scheme plays its stack-up as it is named.
    show: ({ c, at }) => {
      at(0.03, () => c.playStack())
      at(0.36, () => c.setScheme("base"))
      at(0.8, () => c.setScheme("pitch"))
    },
    seconds: 14,
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2.5">
        <Row label={t("孔的位置", "Hole positions")}>
          <Segmented size="sm" aria-label={t("标注方式", "Dimensioning scheme")} value={s.scheme} onValueChange={(v) => c.setScheme(v)} options={SCHEME_OPTIONS} />
        </Row>
        <Errors scheme={s.scheme} />
        {s.scheme === "chain" && (
          <Hint tone="warning">
            {t(
              `链式：误差一环环往后传，越往右越大。总长只能写成参考尺寸 (80)，实际可能差到 ±${stackUp("chain").x1.toFixed(1)}。`,
              `Chain: each link passes its error on, so it grows to the right. The overall length can only be a reference (80), and may be off by ±${stackUp("chain").x1.toFixed(1)}.`,
            )}
          </Hint>
        )}
        {s.scheme === "base" && (
          <Hint tone="warning">
            {t(
              `基准：每个孔位都准，可孔距由 ${P.h2} − ${P.h1} 算出，两个孔位的误差相加，差到 ±${pitchError("base").toFixed(1)}。两孔要对上另一个零件的两根销，这样标就不够。`,
              `Baseline: each hole position is accurate, but the spacing is ${P.h2} − ${P.h1}, so the two positions' errors add up to ±${pitchError("base").toFixed(1)}. If the holes must line up with two pins on another part, that isn't good enough.`,
            )}
          </Hint>
        )}
        {s.scheme === "pitch" && (
          <Hint>
            {t(
              `孔 1 从左端面定位，孔距直接标 ${P.h2 - P.h1}：孔距只差 ±${TOL}；总长也直接标，右端面只差 ±${TOL}。孔 2 离左端面差到 ±${stackUp("pitch").h2.toFixed(1)}，可它不要紧。`,
              `Hole 1 from the left end, the spacing ${P.h2 - P.h1} given directly: the spacing is off by only ±${TOL}, and with the overall length given directly the right end too. Hole 2 can be ±${stackUp("pitch").h2.toFixed(1)} from the left end, but that doesn't matter.`,
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>每个尺寸都是 ±{TOL}。下面的条带把每个特征相对左端面的最大误差放大 {MAG} 倍画出来，最坏情况是每个尺寸都偏向同一边。</p>
        <p>链式每个尺寸只管相邻两个特征：相邻的距离准，离起点越远越不准。基准标注正好反过来：每个特征相对基准都准，两个特征之间的距离却要相减，误差是两个尺寸之和。</p>
        <p>所以先问哪个尺寸关系到装配：两孔要对上另一个零件的两根销，孔距就直接标出来，别让它由别的尺寸算出来。</p>
      </>,
      <>
        <p>
          Every dimension is ±{TOL}. The strip below draws each feature's worst-case error relative to the left end face, {MAG}× larger; the worst case is every dimension erring the same way.
        </p>
        <p>
          In a chain, each dimension only ties two neighbouring features: neighbours are close to right, and the farther from the start, the worse it gets. Baseline dimensioning is the other way round: each feature is
          accurate relative to the datum, but the distance between two features is a difference, and its error is the sum of two.
        </p>
        <p>So first ask which dimension matters for assembly. If the holes must line up with two pins on another part, give the hole spacing directly; don't leave it to be worked out from others.</p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("链式标注下，右端面相对左端面最多差多少？", "With chain dimensioning, how far can the right end face be off relative to the left end face?")}
        options={["±0.1", "±0.2", "±0.4"]}
        answer={2}
        explain={t(
          "从左端面走到右端面要经过 4 个尺寸，每个 ±0.1，最坏情况全都偏向一边，累积到 ±0.4。",
          "Getting from the left end face to the right takes 4 dimensions, each ±0.1. In the worst case they all err the same way and add up to ±0.4.",
        )}
        onReveal={() => c.setScheme("chain")}
      />
    ),
  },
  {
    title: t("标在最能看清的视图上", "Put it in the view that shows it best"),
    label: t("选视图", "Best view"),
    say: t(
      "这张图尺寸齐了，可有几个标在了看不见的虚线上。孔径标到投影为圆的俯视图，孔位跟过去；底板厚度标在看得见台阶的主视图。",
      "Every dimension is here, but some sit on hidden lines. The hole diameter goes to the top view, where the hole is a circle, and the positions follow; the base thickness goes in the front view, where the step shows.",
    ),
    // Each move lands as it is named.
    show: ({ c, at }) => {
      at(0.45, () => c.moveDims(["D10F"], ["D10T"]))
      at(0.6, () => c.moveDims(["H1F", "H2F"], ["H1T", "H2T"]))
      at(0.84, () => c.moveDims(["Z12S"], ["Z12F"]))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Row label={t("孔的尺寸标在", "Hole dimensions in")}>
          <Segmented
            size="sm"
            aria-label={t("孔径和孔位标在哪个视图", "Which view has the hole diameter and positions")}
            value={holeView(s)}
            onValueChange={(v) => c.setHoleView(v)}
            options={[
              { value: "top", label: t("俯视图 · 圆", "Top · circles") },
              { value: "front", label: t("主视图 · 虚线", "Front · hidden") },
            ]}
          />
        </Row>
        <Row label={t("底板厚度标在", "Base thickness in")}>
          <Segmented
            size="sm"
            aria-label={t("底板厚度标在哪个视图", "Which view has the base thickness")}
            value={baseView(s) as "front" | "side"}
            onValueChange={(v) => c.setBaseView(v)}
            options={[
              { value: "front", label: t("主视图", "Front") },
              { value: "side", label: t("左视图 · 虚线", "Left · hidden") },
            ]}
          />
        </Row>
        {holeView(s) === "front" && (
          <Hint tone="warning">
            {t(
              "孔在主视图里只是两条虚线：读的人得先想明白那是个孔，尺寸界线也只能从虚线上引出来。俯视图里孔是个圆，孔径和孔心一眼就看得出。",
              "In the front view a hole is just two dashed lines: the reader has to work out first that it's a hole, and the extension lines can only come off hidden lines. In the top view the hole is a circle, and its diameter and center are plain to see.",
            )}
          </Hint>
        )}
        {baseView(s) === "side" && (
          <Hint tone="warning">
            {t(
              "左视图里立板挡住了底板，底板的上表面只剩一条虚线。主视图里台阶的轮廓是实线，厚度标在那里最清楚。",
              "In the left view the upright hides the base, and the base's top face is just a dashed line. In the front view the step's outline is a solid line, so that's where the thickness reads most clearly.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>按国标，尺寸标在反映该结构最清晰的图形上。虚线只表示看不见的轮廓，尽量不在上面标尺寸。</p>
        <p>同一个特征的尺寸尽量集中在一个视图里：孔径和两个孔位都在俯视图，读图时不用来回找。</p>
      </>,
      <>
        <p>Under the GB standard, a dimension goes in the view that shows the feature most clearly. Hidden lines only show outlines you can't see; avoid dimensioning to them.</p>
        <p>Keep a feature's dimensions together in one view where you can: the hole diameter and both positions in the top view, so the reader doesn't have to hunt between views.</p>
      </>,
    ),
    task: {
      label: t("可以试试：在主视图里点孔的虚线，标一个孔径，看它为什么变黄；再点一次删掉", "If you like: click a hole's dashed line in the front view to add a diameter there, see why it turns amber, then click it again to delete it"),
      done: (s) => s.did.includes(4) && analyse(s.dims, s.refs).clean,
    },
    extra: ({ s, c }) => <Issues s={s} c={c} />,
    note: t(
      "同一方向的几个尺寸，小的靠里、大的靠外，尺寸线和尺寸界线就不会交叉。",
      "For several dimensions in the same direction, put the small ones inside and the big ones outside, so dimension lines and extension lines don't cross.",
    ),
    noteTitle: t("制图惯例", "Drafting practice"),
  },
]

/** 思路卡: the order to dimension this block in, how to ask an agent for the drawing, what to check on it. */
const IDEA: Idea = byLocale(
  {
    order: [
      "定尺寸基准：长度方向左端面，高度方向底面，宽度方向前后对称面",
      "每个特征定形、定位：底板、台阶、两个孔；孔要孔径，也要孔位",
      "每个尺寸只标一次，标在最能看清它的视图上：孔标在俯视图的圆上",
      "同一方向不围成封闭链：空出最不要紧的一环，要给人看就写成参考尺寸",
      "关系到装配的尺寸直接标：两孔要对上两根销，就直接标孔距",
    ],
    prompt:
      "建一个台阶块，再出一张第一角三视图并标注尺寸，单位 mm。零件：Z 朝上，底板长 80（沿 X）、宽 40（沿 Y）、厚 12；左端台阶长 30，总高 30；底板上两个直径 10 的竖直通孔，在宽度中线上，孔 1 中心距左端 45，两孔中心距 20。尺寸基准：长度方向左端面，高度方向底面，宽度方向前后对称面。标注要求：每个尺寸只标一次；总长、台阶长、总高、底板厚标在主视图；总宽、孔径 2×Ø10 和孔位标在俯视图；长度方向只标总长 80、台阶长 30、孔 1 位置 45 和孔距 20，不要再标右段 50，免得围成封闭尺寸链；不要把尺寸标在虚线上。标完列出所有尺寸和它们所在的视图。",
    check: [
      "尺寸齐不齐：只看尺寸能不能把零件重新画出来；孔要有孔径，也要有孔位",
      "有没有重复：同一个尺寸在两个视图里各标一次，数值一样也算错",
      "有没有封闭链：台阶 30、右段 50、总长 80 不能都带公差标出来；要标就把其中一个写成参考尺寸，比如 (50)",
      "孔距是不是直接标的：从左端面分别标两个孔，孔距要相减，误差翻倍",
      "标在哪：孔径和孔位在俯视图的圆上，不在主视图的虚线上；底板厚度在主视图",
      "让它列出尺寸清单，一个个和要求对，别只看截图",
    ],
  },
  {
    order: [
      "Set the datums: the left end face for lengths, the bottom face for heights, the plane of symmetry between front and back for widths",
      "Size and locate every feature: the base, the step, the two holes; a hole needs its diameter and its position",
      "Give each dimension once, in the view that shows it best: the holes on their circles in the top view",
      "No closed chains in one direction: leave the least important link open, and if it should still be seen, make it a reference dimension",
      "Give what matters for assembly directly: if the holes must line up with two pins, dimension the hole spacing",
    ],
    prompt:
      "Build a stepped block, then make a first-angle three-view drawing of it with dimensions, in mm. The part: Z up; a base 80 long (along X), 40 wide (along Y) and 12 thick; a step at the left end, 30 long, 30 high overall; two vertical through holes of diameter 10 in the base, on the width's center line, hole 1's center 45 from the left end and the two centers 20 apart. Datums: the left end face for lengths, the bottom face for heights, the plane of symmetry between front and back for widths. Dimensioning: give each dimension once; the overall length, step length, overall height and base thickness in the front view; the overall width, the hole diameter 2×Ø10 and the hole positions in the top view; along the length give only the overall length 80, the step length 30, hole 1's position 45 and the spacing 20, and don't also give the right-hand section 50, so no closed chain forms; don't dimension to hidden lines. When done, list every dimension and the view it's in.",
    check: [
      "Is it complete? From the dimensions alone, could you draw the part again? A hole needs a diameter and a position",
      "Any duplicates? The same dimension once in each of two views is wrong, even when the values agree",
      "Any closed chain? Step 30, right-hand section 50 and overall 80 can't all be given with tolerances; if all three are shown, one must be a reference, such as (50)",
      "Is the hole spacing given directly? Dimension both holes from the left end and the spacing is a difference, with twice the error",
      "Where are they? The hole diameter and positions on the circles in the top view, not on the front view's hidden lines; the base thickness in the front view",
      "Have it list the dimensions and check them one by one against the request; don't go by a screenshot",
    ],
  },
)

const lesson: LessonDef<DimState, DimensioningScene> = {
  id: "dimensioning",
  codes: ["3.1.3"],
  title: t("尺寸标注原则", "Dimensioning principles"),
  create: (v, emit) => new DimensioningScene(v, emit),
  triad: false,
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "每个特征都要定形、定位，尺寸齐全才能加工；每个尺寸只标一次，标在最能看清该结构的视图上，尽量不标在虚线上",
      "同一方向的尺寸不能首尾相接围成封闭链：空出一环，或把它标成带括号的参考尺寸",
      "基准标注误差不累积，链式标注误差逐环累加；关系到装配的功能尺寸要直接标出",
    ],
    [
      "Every feature needs size and location dimensions, and only a complete set lets the part be made. Give each dimension once, in the view that shows the feature most clearly, and avoid hidden lines",
      "Dimensions in one direction mustn't join end to end into a closed chain: leave one link open, or make it a reference dimension in parentheses",
      "Baseline dimensioning doesn't accumulate error; chain dimensioning adds it up link by link. Give functional dimensions that matter for assembly directly",
    ],
  ),
  next: {
    to: "/learn/lesson/tolerance-fits",
    label: t("尺寸公差与配合", "Dimensional tolerances and fits"),
    text: t("±0.1 只是最简单的写法，孔和轴配在一起时公差怎么定。", "±0.1 is only the simplest way to write a tolerance. How do you set the tolerances when a hole and a shaft fit together?"),
  },
  overlay: ({ s }) => {
    const an = analyse(s.dims, s.refs)
    const status = !an.complete
      ? t(`缺 ${an.missing} 个`, `${an.missing} missing`)
      : has(an, "dup")
        ? t("有重复", "Duplicates")
        : has(an, "loop")
          ? t("封闭尺寸链", "Closed dimension chain")
          : has(an, "bad")
            ? t("有尺寸标错视图", "Dimension in the wrong view")
            : t("完整", "Complete")
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
        <SceneChip>{t("第一角画法 · 单位 mm", "First-angle projection · mm")}</SceneChip>
        <SceneChip tone={an.clean ? undefined : "primary"} className={cn((has(an, "dup") || has(an, "loop")) && "text-destructive", an.clean && "text-success")}>
          {t(`尺寸 ${an.count} 个`, `${an.count} ${an.count === 1 ? "dimension" : "dimensions"}`)} · {status}
        </SceneChip>
        {s.refs.length > 0 && (
          <SceneChip>
            {t("参考尺寸", "Reference dimensions")} {s.refs.map((r) => `(${candText(r)})`).join(" ")}
          </SceneChip>
        )}
      </div>
    )
  },
}

export default lesson
