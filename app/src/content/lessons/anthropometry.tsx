import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { density, shareBelow, type Group, type Stat } from "./anthropometry.data"
import {
  AL,
  AnthropometryScene,
  armOf,
  breadthOf,
  coverage,
  FUNNEL,
  FUNNEL_DIMS,
  HB,
  OPEN_AVG,
  OPEN_P95,
  OPEN_SMALL,
  REACH_BIG,
  REACH_P5,
  reaches,
  reachShare,
  SIZE_NAMES,
  SLACK,
  STEP,
  strapFor,
  WINDOWS,
  type AnthroState,
  type Strategy,
} from "./anthropometry.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.2.1 「人体尺寸与百分位」: distributions, percentiles, the average shuts out half, clearance for the
 * big and reach for the small, one size / sizes / adjustable, no average person. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md): each step acts out its case, the hand, the hole, the
 * button and the strap can be turned, and sizing from the wrong end shows who is left out.
 */

const GROUP_NAME: Record<Group, string> = { f: t("女性", "Women"), m: t("男性", "Men") }
const STRATEGY_NAME: Record<Strategy, string> = { one: t("均码", "One size"), sizes: t("分码", "Sizes"), adjust: t("可调", "Adjustable") }

/** A share as a percentage that never claims 0% or 100%. */
const pc = (x: number) => (x >= 0.995 ? ">99%" : x < 0.005 ? "<1%" : `${Math.round(x * 100)}%`)

const isReach = (s: AnthroState) => s.step === STEP.reach
/** The size shown at the group's percentile: arm length in the reach step, hand breadth elsewhere. */
const sizeOf = (s: AnthroState) => (isReach(s) ? armOf(s.group, s.pct) : breadthOf(s.group, s.pct))

function GroupSwitch({ s, c }: { s: AnthroState; c: AnthropometryScene }) {
  return (
    <div className="mt-3 flex items-center gap-3">
      <span className="text-small font-medium">{t("人群", "Group")}</span>
      <Segmented
        size="sm"
        aria-label={t("人群", "Group")}
        value={s.group}
        onValueChange={(g: Group) => c.setGroup(g)}
        options={(["f", "m"] as Group[]).map((g) => ({ value: g, label: GROUP_NAME[g] }))}
      />
    </div>
  )
}

function PctSlider({ s, c }: { s: AnthroState; c: AnthropometryScene }) {
  const size = sizeOf(s).toFixed(0)
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={isReach(s) ? t("这条胳膊的百分位 P", "This arm's percentile P") : t("这只手的百分位 P", "This hand's percentile P")}
      unit=""
      value={s.pct}
      min={1}
      max={99}
      onChange={(v) => c.setPct(v)}
      hint={isReach(s) ? t(`臂长 ${size} mm`, `Arm length ${size} mm`) : t(`手宽 ${size} mm`, `Hand breadth ${size} mm`)}
    />
  )
}

/** Who this person is: the group and the percentile. */
function Person({ s, c }: { s: AnthroState; c: AnthropometryScene }) {
  return (
    <>
      <GroupSwitch s={s} c={c} />
      <PctSlider s={s} c={c} />
    </>
  )
}

// ------------------------------------------------------------------ the chart

const W = 288
const H = 150
const BASE = 118

type Dim = { stats: Record<Group, Stat>; x0: number; x1: number; ticks: number[] }
const HAND: Dim = { stats: HB, x0: 60, x1: 110, ticks: [60, 70, 80, 90, 100, 110] }
const ARM: Dim = { stats: AL, x0: 600, x1: 900, ticks: [600, 650, 700, 750, 800, 850, 900] }

function chartOf(d: Dim) {
  const px = (mm: number) => 10 + ((mm - d.x0) / (d.x1 - d.x0)) * (W - 20)
  const peak = Math.max(density(d.stats.f, d.stats.f.mean), density(d.stats.m, d.stats.m.mean))
  const py = (v: number) => BASE - (v / peak) * 92
  const at = (g: Group, x: number) => `${px(x).toFixed(1)},${py(density(d.stats[g], x)).toFixed(1)}`
  /** The curve from `from` to `to`; closed down to the axis for a filled area. */
  const curve = (g: Group, from = d.x0, to = d.x1, close = false) => {
    const a = Math.max(d.x0, from)
    const b = Math.min(d.x1, to)
    if (b <= a) return ""
    const step = (d.x1 - d.x0) / 100
    const pts: string[] = []
    for (let x = a; x < b; x += step) pts.push(at(g, x))
    pts.push(at(g, b))
    return close ? `M${px(a).toFixed(1)},${BASE} L${pts.join(" L")} L${px(b).toFixed(1)},${BASE} Z` : `M${pts.join(" L")}`
  }
  return { px, py, curve }
}

function DistChart({ s }: { s: AnthroState }) {
  const reach = isReach(s)
  const d = reach ? ARM : HAND
  const { px, py, curve } = chartOf(d)
  const X = sizeOf(s)
  const hole = s.step === STEP.average || s.step === STEP.clearance
  const marker = reach ? s.reach : hole ? s.opening : null
  // Shaded: who gets in (hands up to the opening) or who reaches (arms from the button on).
  const shade = reach ? ([s.reach, d.x1] as const) : s.step === STEP.clearance || (s.step === STEP.average && s.revealed) ? ([d.x0, s.opening] as const) : null
  const tone = (g: Group) => (g === "f" ? "text-primary" : "text-foreground")
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block text-foreground" aria-label={reach ? t("臂长分布", "Arm length distribution") : t("手宽分布", "Hand breadth distribution")}>
      {s.step === STEP.strap &&
        WINDOWS[s.strategy].map(([a, b], i) => (
          <g key={i} className="text-primary">
            <rect x={px(a)} y={18} width={px(b) - px(a)} height={BASE - 18} fill="currentColor" fillOpacity={0.1} stroke="currentColor" strokeOpacity={0.4} />
            {s.strategy === "sizes" && (
              <text x={(px(a) + px(b)) / 2} y={30} textAnchor="middle" fill="currentColor" className="text-caption font-medium">
                {SIZE_NAMES[i]}
              </text>
            )}
          </g>
        ))}
      {(["f", "m"] as Group[]).map((g) => (
        <g key={g} className={tone(g)}>
          <path d={curve(g, d.x0, d.x1, true)} fill="currentColor" fillOpacity={0.06} />
          {shade && <path d={curve(g, shade[0], shade[1], true)} fill="currentColor" fillOpacity={0.22} />}
          <path d={curve(g)} fill="none" stroke="currentColor" strokeWidth={1.5} />
        </g>
      ))}
      <line x1={10} x2={W - 10} y1={BASE} y2={BASE} stroke="currentColor" strokeOpacity={0.4} />
      {d.ticks.map((x) => (
        <g key={x} className="text-muted-foreground">
          <line x1={px(x)} x2={px(x)} y1={BASE} y2={BASE + 4} stroke="currentColor" />
          <text x={px(x)} y={BASE + 16} textAnchor="middle" fill="currentColor" className="text-caption tabular">
            {x}
          </text>
        </g>
      ))}
      {/* Below the legend; past the middle the words go on the line's left. */}
      {marker !== null && (
        <g className="text-destructive">
          <line x1={px(marker)} x2={px(marker)} y1={18} y2={BASE} stroke="currentColor" strokeWidth={1.5} strokeDasharray="4 3" />
          <text x={px(marker) + (px(marker) > W * 0.6 ? -4 : 4)} y={28} textAnchor={px(marker) > W * 0.6 ? "end" : "start"} fill="currentColor" className="text-caption">
            {reach ? t("按钮", "Button") : t("开口", "Opening")}
          </text>
        </g>
      )}
      <g className={tone(s.group)}>
        <line x1={px(X)} x2={px(X)} y1={py(density(d.stats[s.group], X))} y2={BASE} stroke="currentColor" strokeWidth={2} />
        <circle cx={px(X)} cy={py(density(d.stats[s.group], X))} r={3.5} fill="currentColor" />
      </g>
      <g className="text-caption">
        <rect x={W - 98} y={4} width={9} height={9} className="text-primary" fill="currentColor" fillOpacity={0.6} />
        <text x={W - 85} y={12.5} fill="currentColor">
          {GROUP_NAME.f}
        </text>
        <rect x={W - 42} y={4} width={9} height={9} className="text-foreground" fill="currentColor" fillOpacity={0.6} />
        <text x={W - 29} y={12.5} fill="currentColor">
          {GROUP_NAME.m}
        </text>
      </g>
    </svg>
  )
}

function Funnel({ s }: { s: AnthroState }) {
  const bar = (n: number) => Math.max(n > 0 ? 2 : 0, (n / FUNNEL[0]) * 130)
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2 text-caption text-muted-foreground">
        <span className="w-24 truncate">{t("全部", "Everyone")}</span>
        <span className="h-2 rounded-xs bg-current opacity-40" style={{ width: bar(FUNNEL[0]) }} />
        <span className="font-mono tabular">{FUNNEL[0]}</span>
      </div>
      {FUNNEL_DIMS.map((name, i) => {
        const n = FUNNEL[i + 1]
        const on = i < s.dims
        return (
          <div key={name} className={cn("flex items-center gap-2 text-caption", on ? "text-foreground" : "text-faint-foreground")}>
            <span className="w-24 truncate">
              {i + 1}. {name}
            </span>
            <span className="h-2 rounded-xs bg-current" style={{ width: on ? bar(n) : 0, opacity: on ? 0.7 : 0 }} />
            <span className="font-mono tabular">{on ? n : ""}</span>
          </div>
        )
      })}
    </div>
  )
}

/** The chart (or Daniels' count) over the view on a wide screen; `className` sets its box. */
function Panel({ s, className }: { s: AnthroState; className: string }) {
  if (s.step === STEP.crowd)
    return (
      <div className={className}>
        <div className="mb-2 flex items-baseline justify-between gap-2 text-small">
          <span className="font-medium">{t("一个个尺寸筛下来", "Filtering one dimension at a time")}</span>
          <span className="text-caption text-muted-foreground">{t("共 4063 人", "of 4063")}</span>
        </div>
        <Funnel s={s} />
        <div className="mt-2 text-caption text-muted-foreground">{t("Daniels, 1952：每个尺寸取中间 30%", "Daniels, 1952: the middle 30% on each dimension")}</div>
      </div>
    )
  const reach = isReach(s)
  return (
    <div className={className}>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-small">
        <span className="font-medium">{reach ? t("臂长的分布", "Arm length distribution") : t("手宽的分布", "Hand breadth distribution")}</span>
        <span className="text-caption text-muted-foreground">{t("单位 mm · ANSUR II", "mm · ANSUR II")}</span>
      </div>
      <DistChart s={s} />
      <div className="mt-1 text-small">
        <span className={s.group === "f" ? "text-primary" : "text-foreground"}>
          {GROUP_NAME[s.group]} P{s.pct} · {sizeOf(s).toFixed(0)} mm
        </span>
      </div>
      {(s.step === STEP.clearance || (s.step === STEP.average && s.revealed)) && (
        <div className="mt-1 text-small text-muted-foreground">
          {t("伸得进去：", "Fit through: ")}
          <span className="text-primary">
            {GROUP_NAME.f} {pc(shareBelow(HB.f, s.opening))}
          </span>
          {" · "}
          <span className="text-foreground">
            {GROUP_NAME.m} {pc(shareBelow(HB.m, s.opening))}
          </span>
        </div>
      )}
      {reach && (
        <div className="mt-1 text-small text-muted-foreground">
          {t("够得着：", "Reach it: ")}
          <span className="text-primary">
            {GROUP_NAME.f} {pc(reachShare("f", s.reach))}
          </span>
          {" · "}
          <span className="text-foreground">
            {GROUP_NAME.m} {pc(reachShare("m", s.reach))}
          </span>
        </div>
      )}
      {s.step === STEP.strap && (
        <div className="mt-1 text-small text-muted-foreground">
          {STRATEGY_NAME[s.strategy]} · {t(`合适的人 ${pc(coverage(s.strategy))}（男女各半）`, `fits ${pc(coverage(s.strategy))} (half women, half men)`)}
        </div>
      )}
    </div>
  )
}

const WIDE_PANEL = "rounded-lg border bg-popover p-3 shadow-popover max-lg:hidden"

/** A narrow screen has no room for the chart over the view: it heads 「调一调」 instead. */
function NarrowPanel({ s }: { s: AnthroState }) {
  return <Panel s={s} className="mt-2 rounded-md bg-sunken p-3 lg:hidden" />
}

const menIn = (s: AnthroState) => shareBelow(HB.m, s.opening)
const handIn = (s: AnthroState) => Math.round(breadthOf(s.group, s.pct)) <= s.opening

const STEPS: StepDef<AnthroState, AnthropometryScene>[] = [
  {
    title: t("一个尺寸是一条分布", "A dimension is a distribution"),
    label: t("百分位", "Percentile"),
    say: t(
      "同一个尺寸量一大群人，得到的是一条分布，中间多、两头少。百分位说的是位置：第 5 百分位，就是有 5% 的人比它小。女性第 5 百分位的手宽约 72 毫米，男性第 95 百分位约 96。",
      "Measure one dimension across a large group and you get a distribution: many in the middle, few at either end. A percentile is a position: the 5th percentile is the value 5% of people are smaller than. Women's 5th-percentile hand breadth is about 72 mm, men's 95th about 96.",
    ),
    // 「女性第 5 百分位」 is said a little past halfway, 「男性第 95」 near the end.
    show: ({ c, at }) => {
      at(0.58, () => c.sweepTo("f", 5))
      at(0.8, () => c.sweepTo("m", 95))
    },
    params: ({ s, c }) => (
      <>
        <NarrowPanel s={s} />
        <Person s={s} c={c} />
      </>
    ),
    body: byLocale(
      <>
        <p>P5 表示有 5% 的人比这个值小，P95 表示有 95% 的人比它小，P50 是中位数。P50 只是中间那个位置，不是「标准人」。</p>
        <p>两条曲线有一大段重叠：女性 P95 的手宽约 85 mm，比男性 P50 的 88 mm 还小一点。所以先分清用户是谁，男女分开查。</p>
        <p>曲线是手宽，量的是掌指关节处的宽度。数据来自美国陆军 2012 年的人体测量 ANSUR II，女性 1986 人，男性 4082 人。视图里的手按手宽等比例画出。</p>
      </>,
      <>
        <p>P5 means 5% of people are smaller than the value, P95 means 95% are smaller, and P50 is the median. P50 is only the middle position, not a “standard person”.</p>
        <p>The two curves overlap a lot: women's P95 hand breadth, about 85 mm, is a little under men's P50 of 88 mm. So be clear who your users are first, and look women and men up separately.</p>
        <p>
          The curves are hand breadth, measured across the knuckles. The data is ANSUR II, the U.S. Army's 2012 anthropometric survey: 1,986 women and 4,082 men. The hand in the view is drawn in
          proportion to its breadth.
        </p>
      </>,
    ),
    task: { label: t("可以拖到女性 P5 和男性 P95，比比两只手差多少", "Drag to a small woman's hand (P5) and a large man's (P95), and compare them"), done: (s) => s.seenSmall && s.seenLarge },
    note: t(
      "给中国用户设计，查 GB/T 10000-2023《中国成年人人体尺寸》：2024 年 3 月起实施，取代 1988 版，按性别和年龄段（18–70 岁）给出 P1 到 P99。不同人群的数值不一样，先弄清用户是谁，再选数据。本课用 ANSUR II 只是为了演示方法。",
      "For Chinese users, use GB/T 10000-2023, Human dimensions of Chinese adults: in force since March 2024, replacing the 1988 edition, with P1 to P99 by sex and age group (18–70). Populations differ, so first be clear who your users are, then pick the data. This lesson uses ANSUR II only to show the method.",
    ),
    noteTitle: t("中国人的数据", "Data for Chinese users"),
  },
  {
    title: t("按平均做，挡住一半人", "Design for the average, shut out half"),
    label: t("平均值", "Average"),
    say: t(
      "周转箱的手孔按「平均的男性手」开，也就是男性第 50 百分位，手宽 88 毫米。可平均的意思是一半人比它大：手比 88 宽的那一半男性，都伸不进去。",
      "The crate's hand hole is sized for the “average man's hand”: men's 50th percentile, 88 mm across. But average means half are bigger: the half of men whose hands are wider than 88 can't get in.",
    ),
    show: ({ c, at }) => {
      at(0.6, () => c.sweepTo("m", 95))
      at(0.82, () => c.reveal())
    },
    params: ({ s, c }) => (
      <>
        <NarrowPanel s={s} />
        <Person s={s} c={c} />
        {!handIn(s) && (
          <Hint tone="warning">
            {t(
              `这只手宽 ${breadthOf(s.group, s.pct).toFixed(0)} mm，比 ${s.opening} mm 的开口宽，伸不进去。开口按男性 P50 开，手比它宽的那一半男性都是这样。`,
              `This hand is ${breadthOf(s.group, s.pct).toFixed(0)} mm across, wider than the ${s.opening} mm opening: it won't go in. With the opening at men's P50, so it is for the half of men whose hands are wider.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>手宽的分布接近对称，平均值差不多就是 P50。按平均值做，等于一开始就放弃了一半人。</p>
        <p>这里只比手宽本身。实际的开口还要加余量：戴手套、手指活动都要空间。</p>
      </>,
      <>
        <p>Hand breadth is distributed almost symmetrically, so the average is about P50. Designing for the average gives up on half the people from the start.</p>
        <p>Here only the hand breadth itself counts. A real opening needs an allowance on top, for gloves and for the fingers to move.</p>
      </>,
    ),
    task: { label: t("可以拖动百分位，找到刚好伸不进去的那只手", "Drag the percentile to find the hand that just won't go in"), done: (s) => s.sawBlocked },
    extra: ({ c }) => (
      <Predict
        question={t(`开口按男性 P50 手宽做（${OPEN_AVG} mm），能伸进去的男性有多少？`, `With the opening at men's P50 hand breadth (${OPEN_AVG} mm), how many men can get their hand in?`)}
        options={byLocale(["几乎所有人", "大约一半", "大约 95%"], ["Nearly all of them", "About half", "About 95%"])}
        answer={1}
        explain={t(
          "P50 的意思就是一半人比它小、一半人比它大。手比 P50 宽的那一半男性都伸不进去；女性的手小，大多数能进。",
          "P50 means half the people are smaller and half are larger. The half of men whose hands are wider than P50 can't get in; women's hands are smaller, so most of them can.",
        )}
        onReveal={() => c.reveal()}
      />
    ),
  },
  {
    title: t("间隙按大的那一头", "Clearance: size for the big end"),
    label: t("间隙", "Clearance"),
    say: t(
      "手孔、门洞这类间隙，要让大个子也过得去，按较大那一群的第 95 百分位定。开口放到 96 毫米，95% 以上的男性都伸得进。反过来按小手开，大手就全被挡在外面。",
      "Clearances like a hand hole or a doorway have to let the big people through: size them to the larger group's 95th percentile. Open the hole to 96 mm and over 95% of men get in. Size it for small hands instead, and the big hands are all shut out.",
    ),
    show: ({ c, at }) => at(0.5, () => c.openTo(OPEN_P95)),
    params: ({ s, c }) => (
      <>
        <NarrowPanel s={s} />
        <ParamSlider className="mt-2 px-0" label={t("手孔开口", "Hand hole opening")} value={s.opening} min={60} max={110} onChange={(v) => c.setOpening(v)} />
        <div className="mt-1">
          <Readout label={t("女性伸得进", "Women in")} value={pc(shareBelow(HB.f, s.opening))} tone="primary" />
          <Readout label={t("男性伸得进", "Men in")} value={pc(menIn(s))} />
        </div>
        <Person s={s} c={c} />
        {menIn(s) < 0.9 && (
          <Hint tone="warning">
            {t(
              `开口 ${s.opening} mm，只有 ${pc(menIn(s))} 的男性伸得进：间隙按小的一头定，大手就被挡在外面。间隙要按较大那一群的 P95，这里约 ${OPEN_P95} mm。`,
              `At ${s.opening} mm only ${pc(menIn(s))} of men get in: a clearance sized from the small end shuts the big hands out. Size it to the larger group's P95, about ${OPEN_P95} mm here.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>「较大那一群」看的是你的用户：男女都用的手孔，手大的是男性，就按男性 P95。门洞的高度同理：按较高那一群的 P95 身高，再加鞋和走路起伏的余量。</p>
        <p>间隙也不是越大越好：开口越大，侧壁越弱，箱子也装得少。够用就停。剩下最极端的几个百分点，要么接受，要么换个做法。</p>
      </>,
      <>
        <p>
          “The larger group” depends on your users: for a hand hole used by women and men, the larger hands are men's, so use men's P95. A doorway's height works the same way: P95 stature of the taller
          group, plus allowances for shoes and the movement of walking.
        </p>
        <p>A clearance isn't better the bigger it gets: a larger hole weakens the wall and the crate holds less. Stop when it's enough. For the last few extreme percent, either accept them or design it another way.</p>
      </>,
    ),
    task: {
      label: t(`试试把开口调到女性 P5 的手宽 ${OPEN_SMALL} mm，看男性还剩多少伸得进`, `Try the opening at a small woman's hand breadth (P5), ${OPEN_SMALL} mm, and see how many men still get in`),
      done: (s) => s.opening <= OPEN_SMALL,
    },
  },
  {
    title: t("够得着按小的那一头", "Reach: size for the small end"),
    label: t("可达", "Reach"),
    say: t(
      "够得着的尺寸正好反过来。按钮放在大个子刚好够到的地方，小个子就够不着。要按较小那一群的第 5 百分位定，小个子够得着，大个子自然也够得着。",
      "Reach works the other way round. Put a button where a big person just reaches it, and a small person can't. Size it to the smaller group's 5th percentile: if the small reach it, the big do too.",
    ),
    // 「小个子就够不着」 a little before halfway, 「第 5 百分位」 just after.
    show: ({ c, at }) => {
      at(0.3, () => c.sweepTo("f", 5))
      at(0.56, () => c.reachTo(REACH_P5))
    },
    params: ({ s, c }) => (
      <>
        <NarrowPanel s={s} />
        <ParamSlider className="mt-2 px-0" label={t("按钮离肩", "Button from the shoulder")} value={s.reach} min={600} max={900} step={5} onChange={(v) => c.setReach(v)} />
        <div className="mt-1">
          <Readout label={t("女性够得着", "Women reach")} value={pc(reachShare("f", s.reach))} tone="primary" />
          <Readout label={t("男性够得着", "Men reach")} value={pc(reachShare("m", s.reach))} />
        </div>
        <Person s={s} c={c} />
        {reachShare("f", s.reach) < 0.9 && (
          <Hint tone="warning">
            {t(
              `按钮离肩 ${s.reach} mm，只有 ${pc(reachShare("f", s.reach))} 的女性够得着：可达按大的一头定，小个子就够不着。可达要按较小那一群的 P5，这里约 ${REACH_P5} mm。`,
              `At ${s.reach} mm from the shoulder only ${pc(reachShare("f", s.reach))} of women reach the button: reach sized from the big end leaves the small out. Size it to the smaller group's P5, about ${REACH_P5} mm here.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>按钮的距离、架子的高度、急停按钮的位置，都是「够得着」的尺寸：小个子够得到，大个子自然也够得到。按平均值放，矮小的那一半人就够不着。</p>
        <p>
          图里比的是臂长：肩峰到中指尖，手臂伸直，男性 P95 约 {REACH_BIG} mm，女性 P5 约 {REACH_P5} mm。真实的可达范围还要看坐着还是站着、身体能不能前倾、是按还是要握，后面「视线与可达范围」一课细讲。
        </p>
      </>,
      <>
        <p>How far away a button is, how high a shelf is, where an emergency stop goes: these are reach dimensions. If the small people can reach, the big ones can too. Place it by the average and the smaller half can't.</p>
        <p>
          The view compares arm length: shoulder (acromion) to the middle fingertip, arm straight; about {REACH_BIG} mm for men's P95 and {REACH_P5} mm for women's P5. Real reach also depends on
          sitting or standing, leaning or not, pressing or gripping: the lesson on sight lines and reach goes into it.
        </p>
      </>,
    ),
    task: {
      label: t("把这条胳膊拖到女性 P1，看按 P5 放的按钮还漏掉了谁", "Drag this arm to women's P1, and see who a button placed for P5 still leaves out"),
      done: (s) => s.group === "f" && s.pct <= 4 && !reaches(armOf("f", s.pct), s.reach),
    },
  },
  {
    title: t("两头受限：均码、分码、可调", "Limited at both ends: one size, sizes, adjustable"),
    label: t("两头受限", "Both ends"),
    say: t(
      "掌带这类尺寸两头都受限：比手窄就勒手，宽太多又打滑。均码只照顾中间一段人，大手戴不上。分几个码，或者做成可调，才能从女性第 5 百分位管到男性第 95。",
      "A strap across the hand is limited at both ends: narrower than the hand, it pinches; much wider, it slips. One size suits only a band in the middle, and big hands don't fit. Several sizes, or an adjustable strap, cover women's 5th percentile to men's 95th.",
    ),
    show: ({ c, at }) => {
      at(0.36, () => c.sweepTo("m", 95))
      at(0.58, () => c.showStrategy("sizes"))
      at(0.7, () => c.showStrategy("adjust"))
    },
    params: ({ s, c }) => {
      const { fit } = strapFor(s.strategy, breadthOf(s.group, s.pct))
      return (
        <>
          <NarrowPanel s={s} />
          <div className="mt-2 flex items-center gap-3">
            <span className="text-small font-medium">{t("做法", "Approach")}</span>
            <Segmented
              size="sm"
              aria-label={t("做法", "Approach")}
              value={s.strategy}
              onValueChange={(v: Strategy) => c.setStrategy(v)}
              options={(["one", "sizes", "adjust"] as Strategy[]).map((v) => ({ value: v, label: STRATEGY_NAME[v] }))}
            />
          </div>
          <div className="mt-1">
            <Readout label={t("合适的人", "Fits")} value={pc(coverage(s.strategy))} tone="primary" />
          </div>
          <Person s={s} c={c} />
          {fit !== "fits" && (
            <Hint tone="warning">
              {fit === "tight"
                ? t("掌带比这只手窄，勒手：这个尺寸管不到这么大的手。", "The strap is narrower than this hand and pinches: this size doesn't reach a hand this big.")
                : t(
                    `掌带比这只手宽出 ${SLACK} mm 以上，会打滑：这个尺寸管不到这么小的手（${SLACK} mm 是本课的示意值）。`,
                    `The strap is over ${SLACK} mm wider than this hand and slips: this size doesn't reach a hand this small (${SLACK} mm is the lesson's illustrative figure).`,
                  )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>均码：一个尺寸，只适合中间一段人。</li>
          <li>分码：S、M、L 几个尺寸，各管一段。</li>
          <li>可调：用一个机构覆盖从女性 P5 到男性 P95。</li>
        </ul>
        <p>覆盖的人越多，代价越大：多几套模具和库存，或者多一个调节机构。这里假设掌带松 {SLACK} mm 以内还能用，这个数只是示意。</p>
        <p>「从女性 P5 到男性 P95」是常说的范围。男女各半时，两头各漏掉约 2.5%，大约覆盖 95% 的人。</p>
      </>,
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>One size: a single size that suits only a band of people in the middle.</li>
          <li>Sizes: S, M and L, each covering a band.</li>
          <li>Adjustable: one mechanism that covers P5 women to P95 men.</li>
        </ul>
        <p>Covering more people costs more: extra tooling and stock, or an adjustment mechanism. The lesson assumes the strap still works up to {SLACK} mm loose; that figure is only illustrative.</p>
        <p>“P5 woman to P95 man” is the usual range. With half women and half men, about 2.5% are left out at each end, so it covers about 95% of people.</p>
      </>,
    ),
    task: { label: t("可以三种做法都换一遍，再拖百分位，看谁戴着合适", "Try all three approaches, and drag the percentile to see who it fits"), done: (s) => s.strategies.length >= 3 },
  },
  {
    title: t("没有「平均人」", "There is no average person"),
    label: t("平均人", "No average"),
    say: t(
      "1952 年，美国空军的一份报告分析了 4063 名飞行员的 10 个尺寸。每个尺寸只留中间 30% 的人，一个个筛下来，最后一个也不剩。座椅这类几个尺寸一起起作用的地方，要做成可调。",
      "In 1952, a U.S. Air Force report took 10 dimensions of 4,063 airmen. Keep only the middle 30% on each, filter one dimension at a time, and in the end not one is left. Where several dimensions act together, as in a seat, make it adjustable.",
    ),
    show: ({ c, at }) => at(0.4, () => c.playFunnel()),
    params: ({ s, c }) => (
      <>
        <NarrowPanel s={s} />
        <ParamSlider className="mt-2 px-0" label={t("加上的尺寸", "Dimensions applied")} unit="" value={s.dims} min={0} max={10} onChange={(v) => c.setDims(v)} />
        {s.dims >= 10 && (
          <Hint tone="warning">
            {t(
              "10 个尺寸都按平均做，4063 人里没有一个合适：把每个尺寸的 P50 拼起来，拼出的是一个不存在的人。",
              "With all 10 dimensions at the average, not one of the 4,063 fits: put every dimension's P50 together and you get a person who doesn't exist.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>Daniels 把每个尺寸处在中间 30% 的人算作「接近平均」，再一个尺寸一个尺寸地筛。只看身高剩 1055 人，加上胸围剩 302 人。</p>
        <p>尺寸之间只是部分相关：身高 P50 的人，手宽、臂长、腰围多半落在别的百分位。所以几个尺寸一起起作用时，做成可调，再找真人试。</p>
      </>,
      <>
        <p>Daniels counted anyone in the middle 30% on a dimension as “approximately average” on it, and filtered one dimension at a time. Stature alone left 1,055; adding chest circumference left 302.</p>
        <p>Dimensions are only partly related: someone at P50 for stature is usually at other percentiles for hand breadth, arm length or waist. So where several act together, make it adjustable and test with real people.</p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("10 个尺寸都接近平均的有多少人？", "How many men were approximately average on all 10?")}
        options={byLocale(["大约 1200 人，也就是 30%", "几十人", "一个也没有"], ["About 1,200, that is 30%", "A few dozen", "None at all"])}
        answer={2}
        explain={t(
          "每加一个尺寸就刷掉一大半：只看身高剩 1055 人，加上胸围剩 302 人，10 个都加上一个也不剩。",
          "Each dimension knocks out most of those left: stature alone leaves 1,055, adding chest circumference leaves 302, and with all 10 not one remains.",
        )}
        onReveal={() => c.playFunnel()}
      />
    ),
  },
]

/** 思路卡: the order, how to ask an agent for the crate wall, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定用户是谁，选这群人的数据：给中国成年人用，查 GB/T 10000-2023",
      "给每个和人体有关的尺寸分类：间隙、可达，还是两头受限",
      "间隙取较大那一群的 P95，可达取较小那一群的 P5，再加手套、衣服、动作的余量",
      "两头受限的，按要覆盖多少人和代价，在均码、分码、可调里选",
      "建模时把百分位值和余量分开做成参数，参数说明写上数据来源和百分位",
      "几个尺寸一起起作用的（座椅、驾驶舱），做成可调，再找真人试",
    ],
    prompt:
      "建一块带手孔的周转箱侧壁（Z 朝上）：在前视基准面（XZ）上画侧壁轮廓，宽 220（沿 X，关于原点对称）、高 130（沿 Z，底边在 Z=0），向 +Y 拉伸 5 作壁厚。手孔是长圆孔（两端半圆），高 40，中心在 X=0、Z=62，贯穿侧壁。手孔宽 W 是间隙尺寸，要让手大的人也伸得进，按用户里手大的那一群的第 95 百分位手宽定：这里用 ANSUR II 男性 P95 手宽 96，加余量 allow（先取 0，戴手套时另加），W = 96 + allow。把 W、allow 和侧壁的宽、高、厚做成参数，参数说明里写上数据来源和百分位。侧壁外缘不倒圆。建完量一下手孔宽度和侧壁外形尺寸。",
    check: [
      "手孔宽是不是 96 + allow：让它量手孔沿 X 的宽度，别只看截图",
      "开口用的是哪一头：间隙按大的那一群的 P95。按男性平均 88 开，约一半男性伸不进；按女性 P5 的 72 开，几乎所有男性都伸不进",
      "余量是不是单独一个参数，没有揉进 96 里；参数说明里有没有写数据来源和百分位",
      "数据是不是用户那群人的：给中国用户要换成 GB/T 10000-2023 里对应的值，ANSUR II 是美国陆军的数据",
      "零件上还有要够得着的尺寸（按钮距离、把手高度）时，用的是不是较小那一群的 P5，不是 P95，也不是平均值",
      "几个尺寸一起起作用时，有没有把各尺寸的 P50 拼成一个「平均人」：应该做成可调，再找真人试",
    ],
  },
  {
    order: [
      "First decide who the users are and pick that population's data: for Chinese adults, GB/T 10000-2023",
      "Sort every dimension that depends on the body: clearance, reach, or limited at both ends",
      "Clearances take P95 of the larger group, reach takes P5 of the smaller group; then add allowances for gloves, clothing and movement",
      "Where both ends limit, choose one size, sizes or adjustable by how many people it has to cover and what that costs",
      "In the model, keep the percentile value and the allowance as separate parameters, and note the data source and percentile on them",
      "Where several dimensions act together (a seat, a cockpit), make it adjustable and test with real people",
    ],
    prompt:
      "Build the side wall of a crate with a hand hole (Z up): on the Front plane (XZ), sketch the wall's outline, 220 wide along X (symmetric about the origin) and 130 high along Z (bottom edge at Z=0), and extrude it 5 toward +Y for the wall thickness. The hand hole is a slot with semicircular ends, 40 high, centered at X=0, Z=62, cut through the wall. Its width W is a clearance: the people with big hands have to get in, so size it to the 95th-percentile hand breadth of the users with the larger hands. Use ANSUR II men's P95 hand breadth, 96, plus an allowance allow (0 for now, more for gloves): W = 96 + allow. Make W, allow and the wall's width, height and thickness parameters, and note the data source and percentile on them. No rounds on the wall's outer edges. Measure the hole's width and the wall's overall size when you're done.",
    check: [
      "Is the hole 96 + allow wide? Have its width along X measured, don't go by a screenshot",
      "Which end was the opening sized from? A clearance takes P95 of the larger group. At the men's average, 88, about half of men can't get in; at women's P5, 72, nearly no man can",
      "Is the allowance its own parameter, not folded into the 96? Do the parameter notes give the data source and percentile?",
      "Is the data for your users? For Chinese users, take the matching values from GB/T 10000-2023; ANSUR II is U.S. Army data",
      "If the part also has reach dimensions (how far a button is, how high a handle is), do they use P5 of the smaller group, not P95 and not the average?",
      "Where several dimensions act together, were each one's P50 put together into an “average person”? Make it adjustable instead, and test with real people",
    ],
  },
)

const lesson: LessonDef<AnthroState, AnthropometryScene> = {
  id: "anthropometry",
  codes: ["6.2.1"],
  title: t("人体尺寸与百分位", "Body dimensions and percentiles"),
  create: (v, emit) => new AnthropometryScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "一个人体尺寸是一条分布；百分位说的是有多少人比它小，P50 是中位数，不是「标准人」",
      "间隙按较大那一群的 P95，够得着按较小那一群的 P5；两头都受限的尺寸用分码或可调",
      "没有在所有尺寸上都平均的人；给中国用户设计时查 GB/T 10000-2023",
    ],
    [
      "A body dimension is a distribution; a percentile says how many people are smaller, and P50 is the median, not a “standard person”",
      "Size clearances to P95 of the larger group and reach to P5 of the smaller group; use sizes or adjustment where both ends limit",
      "No one is average on every dimension; for Chinese users, use GB/T 10000-2023",
    ],
  ),
  next: {
    to: "/learn/lesson/grip",
    label: t("握持与把手", "Grip and handles"),
    text: t("看手的大小怎样决定把手的粗细和截面。", "See how hand size sets a handle's diameter and cross-section."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 space-y-2">
      <div className="flex gap-2">
        <SceneChip>{s.step === STEP.crowd ? t("美国空军飞行员 · 1952", "U.S. Air Force airmen · 1952") : t("ANSUR II · 美国陆军 2012", "ANSUR II · U.S. Army 2012")}</SceneChip>
      </div>
      <Panel s={s} className={cn(WIDE_PANEL, s.step === STEP.crowd ? "w-72" : "w-80")} />
    </div>
  ),
}

export default lesson
