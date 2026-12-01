import type * as React from "react"
import { Dices, Hammer } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  EXAG,
  FIT_NAME,
  fitOf,
  HOLES,
  IT,
  IT7_BY_SIZE,
  mm,
  NOMINAL,
  SHAFTS,
  size,
  ToleranceFitsScene,
  type FitState,
  type HoleId,
  type Pair,
  type ShaftId,
  type System,
} from "./tolerance-fits.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 3.2.1 「尺寸公差与配合」: tolerance bands, fundamental deviations, the three kinds of fit, hole basis
 * vs shaft basis. Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step acts out its
 * change on a Ø20 hole and shaft, its classes and actual sizes can be turned, and what goes wrong is
 * drawn: a hole out of its zone, a shaft class thicker than the hole, a pair that won't go in by hand.
 */

const opts = <T extends string>(ids: readonly T[]) => ids.map((value) => ({ value, label: value }))
const GRADES = opts(["H6", "H7", "H8", "H9"] as const)
const LETTERS = opts(["f7", "g6", "h6", "k6", "n6", "p6", "s6"] as const)
const BASIS_SHAFT = opts(["g6", "h6", "k6", "n6", "p6"] as const)
const BASIS_HOLE = opts(["G7", "H7", "K7", "N7", "P7"] as const)
const PAIRS: { value: Pair; label: string }[] = [
  { value: "mid", label: t("带的中间", "Band middles") },
  { value: "loose", label: t("最松", "Loosest") },
  { value: "tight", label: t("最紧", "Tightest") },
]
const SYSTEMS: { value: System; label: string }[] = [
  { value: "hole", label: t("基孔制 · 孔 H7", "Hole basis · hole H7") },
  { value: "shaft", label: t("基轴制 · 轴 h6", "Shaft basis · shaft h6") },
]

/** µm → "0.018" (mm, no sign). */
const abs3 = (um: number) => (Math.abs(um) / 1000).toFixed(3)

const W = 252
const TOP = 14
const BOTTOM = 196
const LO = -50
const HI = 60
const y = (um: number) => TOP + ((HI - um) / (HI - LO)) * (BOTTOM - TOP)

/** 公差带图: the zero line is the nominal size; each band spans from its lower to its upper deviation (µm). */
function BandDiagram({ s }: { s: FitState }) {
  const [ES, EI] = HOLES[s.hole]
  const [es, ei] = SHAFTS[s.shaft]
  const showShaft = s.step > 0
  const actual = s.pair !== "mid"
  const band = (x: number, hi: number, lo: number, name: string, tone: "hole" | "shaft", mark: number | null) => (
    <g>
      <rect
        x={x}
        y={y(hi)}
        width={52}
        height={Math.max(1, y(lo) - y(hi))}
        className={tone === "hole" ? "text-primary" : "text-foreground"}
        fill="currentColor"
        fillOpacity={tone === "hole" ? 0.16 : 0.1}
        stroke="currentColor"
        strokeWidth={1.2}
      />
      <text x={tone === "hole" ? x - 4 : x + 56} y={y(hi) + 4} textAnchor={tone === "hole" ? "end" : "start"} fill="currentColor" className="text-caption tabular">
        {hi > 0 ? `+${hi}` : hi}
      </text>
      <text x={tone === "hole" ? x - 4 : x + 56} y={y(lo) + 4} textAnchor={tone === "hole" ? "end" : "start"} fill="currentColor" className="text-caption tabular">
        {lo > 0 ? `+${lo}` : lo}
      </text>
      {mark !== null && <line x1={x - 3} x2={x + 55} y1={y(mark)} y2={y(mark)} stroke="currentColor" strokeWidth={2} />}
      <text x={x + 26} y={BOTTOM + 16} textAnchor="middle" fill="currentColor" className="text-caption font-medium">
        {name}
      </text>
    </g>
  )
  return (
    <svg viewBox={`0 0 ${W} ${BOTTOM + 22}`} className="block h-auto w-full text-foreground" aria-label={t("公差带图", "Tolerance zone diagram")}>
      {[-40, -20, 20, 40].map((t) => (
        <g key={t} className="text-faint-foreground">
          <line x1={30} x2={34} y1={y(t)} y2={y(t)} stroke="currentColor" />
          <text x={27} y={y(t) + 4} textAnchor="end" fill="currentColor" className="text-caption tabular">
            {t > 0 ? `+${t}` : t}
          </text>
        </g>
      ))}
      <line x1={34} x2={34} y1={TOP} y2={BOTTOM} stroke="currentColor" strokeOpacity={0.25} />
      <line x1={34} x2={W - 4} y1={y(0)} y2={y(0)} stroke="currentColor" strokeWidth={1.2} />
      <text x={27} y={y(0) + 4} textAnchor="end" fill="currentColor" className="text-caption">
        0
      </text>
      <text x={38} y={y(0) + 15} fill="currentColor" className="text-caption text-muted-foreground">
        {t("零线", "Zero line")}
      </text>
      {band(76, ES, EI, t(`孔 ${s.hole}`, `Hole ${s.hole}`), "hole", actual ? s.dHole : null)}
      {showShaft && band(160, es, ei, t(`轴 ${s.shaft}`, `Shaft ${s.shaft}`), "shaft", actual && s.step > 0 ? s.dShaft : null)}
    </svg>
  )
}

/** The step's verdict in one line: in or out of tolerance, the shaft's range, or the fit. */
function Verdict({ s }: { s: FitState }) {
  const [ES, EI] = HOLES[s.hole]
  const out = s.dHole > ES || s.dHole < EI
  if (s.step === 0) {
    return (
      <span className={out ? "text-destructive" : "text-success"}>
        {t(`实际孔径 Ø${size(s.dHole)}`, `Actual hole Ø${size(s.dHole)}`)} · {out ? t("超差，不合格", "out of tolerance, rejected") : t("在公差带内，合格", "inside the tolerance zone, accepted")}
      </span>
    )
  }
  if (s.step === 1) {
    return (
      <span className="text-muted-foreground">
        {t(`轴 ${s.shaft}：Ø${size(SHAFTS[s.shaft][1])} ~ Ø${size(SHAFTS[s.shaft][0])}`, `Shaft ${s.shaft}: Ø${size(SHAFTS[s.shaft][1])} to Ø${size(SHAFTS[s.shaft][0])}`)}
      </span>
    )
  }
  const kind = fitOf(s.hole, s.shaft).kind
  return (
    <span className={cn("font-medium", kind === "clearance" ? "text-success" : kind === "interference" ? "text-destructive" : "text-warning")}>
      {s.hole}/{s.shaft} · {FIT_NAME[kind]}
    </span>
  )
}

/** 公差带图 with its verdict, the limits of the fit, and the pair shown. */
function DiagramCard({ s, className }: { s: FitState; className?: string }) {
  const f = fitOf(s.hole, s.shaft)
  return (
    <div className={className}>
      <div className="mb-1 flex items-baseline justify-between text-small">
        <span className="font-medium">{t("公差带图", "Tolerance zone diagram")}</span>
        <span className="text-caption text-muted-foreground">{t("单位 µm", "in µm")}</span>
      </div>
      <div className="max-w-64">
        <BandDiagram s={s} />
      </div>
      <div className="mt-1 space-y-0.5 text-small">
        <div>
          <Verdict s={s} />
        </div>
        {s.step >= 2 && (
          <div className="font-mono text-caption tabular text-muted-foreground">
            {f.kind === "interference" ? `Ymin ${mm(f.maxClear)}  Ymax ${mm(f.minClear)}` : f.kind === "clearance" ? `Xmax ${mm(f.maxClear)}  Xmin ${mm(f.minClear)}` : `Xmax ${mm(f.maxClear)}  Ymax ${mm(f.minClear)}`}
          </div>
        )}
        {s.step >= 2 && s.pair !== "mid" && (
          <div className="text-caption text-muted-foreground">
            {t("这一对：", "This pair: ")}
            {s.dHole - s.dShaft > 0
              ? t(`间隙 ${mm(s.dHole - s.dShaft)}`, `clearance ${mm(s.dHole - s.dShaft)}`)
              : s.dHole === s.dShaft
                ? t("间隙为 0，刚好贴合", "zero clearance, just touching")
                : t(`过盈 ${mm(s.dHole - s.dShaft)}`, `interference ${mm(s.dHole - s.dShaft)}`)}
          </div>
        )}
      </div>
    </div>
  )
}

/** Over the view: the diagram on a wide screen; on a narrow one just the verdict (the diagram is in 「调一调」). */
function FitPanel({ s }: { s: FitState }) {
  return (
    <div className="pointer-events-none absolute left-3 top-3 space-y-2">
      <div className="flex gap-2 max-lg:hidden">
        <SceneChip>{t(`Ø${NOMINAL} · 尺寸段 18–30 mm`, `Ø${NOMINAL} · size range 18–30 mm`)}</SceneChip>
        <SceneChip>{t(`3D 里直径偏差放大 ${EXAG} 倍`, `Diameter deviations shown ${EXAG}× larger in 3D`)}</SceneChip>
      </div>
      <DiagramCard s={s} className="w-72 rounded-lg border bg-popover p-3 shadow-popover max-lg:hidden" />
      <SceneChip className="lg:hidden">
        <Verdict s={s} />
      </SceneChip>
    </div>
  )
}

/** A narrow screen has no room for the diagram over the view: it heads 「调一调」 instead. */
function NarrowDiagram({ s }: { s: FitState }) {
  return <DiagramCard s={s} className="mt-2 rounded-md bg-sunken p-3 lg:hidden" />
}

/** A labelled control in 「调一调」. */
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 space-y-1.5">
      <div className="text-small font-medium">{label}</div>
      {children}
    </div>
  )
}

/** Step 1: the hole out of its zone, which way, and what a looser grade would have said. */
function ZoneHint({ s }: { s: FitState }) {
  const [ES, EI] = HOLES[s.hole]
  if (s.dHole >= EI && s.dHole <= ES) return null
  if (s.dHole < EI) {
    return (
      <Hint tone="warning">
        {t(
          `超差：孔做小了 ${abs3(EI - s.dHole)} mm。孔小了还能再扩一刀，返修以后可能合格。`,
          `Out of tolerance: the hole is ${abs3(EI - s.dHole)} mm too small. A small hole can still be opened up, and may pass after rework.`,
        )}
      </Hint>
    )
  }
  const looser = GRADES.map((g) => g.value).find((g) => HOLES[g][0] >= s.dHole)
  return (
    <Hint tone="warning">
      {t(
        `超差：孔做大了 ${abs3(s.dHole - ES)} mm。切掉的材料补不回来，这个孔一般只能报废。`,
        `Out of tolerance: the hole is ${abs3(s.dHole - ES)} mm too big. Metal cut away can't be put back, so the hole is usually scrapped.`,
      )}
      {looser &&
        t(
          `同一个孔按 ${looser} 就算合格：公差定得越严，同样的加工水平，废品越多。`,
          ` By ${looser} the same hole would pass: the tighter the tolerance, the more scrap from the same machining.`,
        )}
    </Hint>
  )
}

/** Step 2: what the chosen shaft class does with an H7 hole. */
function ShaftHint({ s }: { s: FitState }) {
  const [ES, EI] = HOLES[s.hole]
  const [es, ei] = SHAFTS[s.shaft]
  const kind = fitOf(s.hole, s.shaft).kind
  if (kind === "interference") {
    return (
      <Hint tone="warning">
        {t(
          `${s.shaft} 的轴最小也有 Ø${size(ei)}，比 ${s.hole} 孔最大的 Ø${size(ES)} 还粗：任取一对都推不进去，只能压入。`,
          `A ${s.shaft} shaft is at least Ø${size(ei)}, thicker than the largest ${s.hole} hole, Ø${size(ES)}: no pair goes in by hand, every one has to be pressed.`,
        )}
      </Hint>
    )
  }
  if (kind === "transition") {
    return (
      <Hint>
        {t(`${s.shaft} 的带和孔的带有重叠：有的一对推得进去，有的推不进，这叫过渡配合。`, `The ${s.shaft} band overlaps the hole's: some pairs push in, some don't. That's a transition fit.`)}
      </Hint>
    )
  }
  return (
    <Hint>
      {t(`${s.shaft} 的轴最大 Ø${size(es)}，不超过孔最小的 Ø${size(EI)}：任取一对都推得进去。`, `A ${s.shaft} shaft is at most Ø${size(es)}, no bigger than the smallest hole, Ø${size(EI)}: every pair pushes in.`)}
    </Hint>
  )
}

/** Steps 3 and 5: why the shaft stopped at the hole. */
function StuckHint({ s }: { s: FitState }) {
  const gap = s.dHole - s.dShaft
  if (!s.blocked || s.pressed || gap >= 0) return null
  return (
    <Hint tone="warning">
      {t(
        `推不进去：这一对的轴比孔大 ${abs3(gap)} mm。过盈要用压力机压入，或者把带孔的零件加热胀大再装（热装）。`,
        `It won't go in: in this pair the shaft is ${abs3(gap)} mm bigger than the hole. An interference fit is pressed in, or the part with the hole is heated until it expands and then fitted (a shrink fit).`,
      )}
    </Hint>
  )
}

/** Step 4: both parts are good, and the pair still won't go in. */
function TransitionHint({ s }: { s: FitState }) {
  const gap = s.dHole - s.dShaft
  if (gap >= 0 || s.pressed) return null
  return (
    <Hint tone="warning">
      {t(
        `两件都在公差带里，都合格，装起来却过盈 ${abs3(gap)} mm：过渡配合就是这样。一般轻敲装入；不许敲的地方，就选 H7/h6、H7/g6 这类间隙配合，代价是定位没那么准。`,
        `Both parts are inside their zones, both good, and together they interfere by ${abs3(gap)} mm: that's a transition fit. Usually it's tapped in; where tapping isn't allowed, pick a clearance fit such as H7/h6 or H7/g6, and accept less accurate location.`,
      )}
    </Hint>
  )
}

/** Pressing in, and what a loose shaft does once it's home. */
function Assemble({ s, c }: { s: FitState; c: ToleranceFitsScene }) {
  const free = s.dHole - s.dShaft >= 0
  return (
    <>
      {!free && !s.pressed && (
        <div className="mt-3">
          <Button size="sm" variant="secondary" onClick={() => c.press()}>
            <Hammer />
            {t("压入", "Press in")}
          </Button>
        </div>
      )}
      {s.insert >= 1 && free && (
        <Hint>
          {s.dHole > s.dShaft
            ? t("有间隙，轴一推就进去，还能在孔里晃。间隙越大晃得越厉害。", "There's clearance: the shaft slides in with a push and can rock in the hole. The more clearance, the more it rocks.")
            : t("间隙为 0：推得进去，但不会晃，这是 H7/h6 这类定位配合最紧的情况。", "Zero clearance: it pushes in but doesn't rock. This is the tightest case of a locational fit such as H7/h6.")}
        </Hint>
      )}
    </>
  )
}

const STEPS: StepDef<FitState, ToleranceFitsScene>[] = [
  {
    title: t("公差：允许的变动范围", "Tolerance: the permitted range of variation"),
    label: t("公差", "Tolerance"),
    say: t(
      "没有哪台机床能把孔正好做成 20 mm。图上写 Ø20H7，孔径在 20.000 到 20.021 mm 之间都算合格。这个允许变动的范围就是公差，做到范围外就是超差，零件不合格。",
      "No machine can make a hole exactly 20 mm. Ø20H7 on a drawing means any diameter from 20.000 to 20.021 mm passes. That permitted range is the tolerance; outside it, the hole is out of tolerance and rejected.",
    ),
    // The hole's actual size runs to the bottom of its zone at 「20.000」, to the top at 「20.021」, and out at 「超差」.
    show: ({ c, at }) => {
      at(0.33, () => c.sweepHole(1))
      at(0.45, () => c.sweepHole(20))
      at(0.8, () => c.sweepHole(27))
    },
    params: ({ s, c }) => (
      <>
        <NarrowDiagram s={s} />
        <ParamSlider
          className="mt-2 px-0"
          label={t("孔实际做到", "The hole came out at")}
          unit="µm"
          value={s.dHole}
          min={-10}
          max={60}
          onChange={(v) => c.setActualHole(v)}
          hint={t(`偏差 ${s.dHole} µm，即 Ø${size(s.dHole)}`, `A deviation of ${s.dHole} µm, so Ø${size(s.dHole)}`)}
        />
        <Field label={t("公差等级", "Tolerance grade")}>
          <Segmented size="sm" aria-label={t("孔的公差等级", "Hole tolerance grade")} value={s.hole} onValueChange={(v) => c.setHole(v as HoleId)} options={GRADES} />
        </Field>
        <ZoneHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>20 是公称尺寸。实际尺寸允许偏离它的上限叫上极限偏差（孔记作 ES），下限叫下极限偏差（EI），两者之差就是公差。左上角的公差带图以公称尺寸为零线，把这个范围画成一条带。</p>
        <p>H7 里的 7 是标准公差等级 IT7。常见的误解是数字越大越精密，其实正相反：数字越大，带越宽，越好加工。同一个等级，零件越大，公差也越大。</p>
        <p>公差不是越严越好：带收窄一级，同样的加工水平就会多出废品，成本跟着上去。严公差只给配合、定位真正需要的尺寸。</p>
      </>,
      <>
        <p>
          20 is the nominal size. The upper limit on how far the actual size may deviate from it is the upper limit deviation (written ES for a hole); the lower limit is the lower limit deviation (EI). The difference
          between them is the tolerance. The tolerance zone diagram at the top left takes the nominal size as its zero line and draws this range as a band.
        </p>
        <p>
          The 7 in H7 is the standard tolerance grade IT7. A common misreading is that a bigger number means more precise; it's the other way round: the bigger the number, the wider the band, and the easier to make.
          Within one grade, the bigger the part, the bigger the tolerance.
        </p>
        <p>Tighter isn't better: narrow the band by a grade, and the same machining makes more scrap and costs more. Keep tight tolerances for the sizes a fit or a location really needs.</p>
      </>,
    ),
    task: { label: t("想自己试：把孔径拖到公差带外，再换一个公差等级", "If you like: drag the hole size out of its zone, then switch to another grade"), done: (s) => s.sawOut && s.grades.length >= 2 },
    extra: () => (
      <div className="mt-3 rounded-md bg-sunken px-3 py-2 text-small">
        <div className="text-muted-foreground">{t("18–30 mm 的标准公差（µm）", "Standard tolerances for 18–30 mm (µm)")}</div>
        <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-caption tabular">
          {[5, 6, 7, 8, 9].map((g) => (
            <span key={g}>
              IT{g} {IT[g]}
            </span>
          ))}
        </div>
        <div className="mt-1.5 text-muted-foreground">{t("同是 IT7，零件越大公差越大：", "Same grade IT7, but the bigger the part, the bigger the tolerance:")}</div>
        <div className="mt-1 flex flex-wrap gap-x-3 font-mono text-caption tabular">
          {IT7_BY_SIZE.map(([r, v]) => (
            <span key={r} className={cn(r === "18–30" && "text-primary")}>
              {r} mm: {v}
            </span>
          ))}
        </div>
      </div>
    ),
    note: t(
      "数值取自 GB/T 1800.1—2020 和 GB/T 1800.2—2020（对应 ISO 286-1、286-2：2010），单位 µm。旧国标把公称尺寸叫「基本尺寸」。",
      "Values from GB/T 1800.1—2020 and GB/T 1800.2—2020 (equivalent to ISO 286-1 and 286-2:2010), in µm. Older Chinese standards called the nominal size the “basic size”.",
    ),
    noteTitle: t("出处", "Source"),
  },
  {
    title: t("基本偏差：字母管位置", "Fundamental deviation: the letter sets the position"),
    label: t("基本偏差", "Deviation"),
    say: t(
      "数字管公差带有多宽，字母管带放在哪，这叫基本偏差。孔用大写字母，轴用小写。g 的带在零线下面，轴比 20 小；h 正好贴着零线。k、p 在零线上面，p6 的轴已经比孔还粗。",
      "The number sets how wide the band is, and the letter where it sits: the fundamental deviation. Holes take capital letters, shafts lowercase. A g band lies below the zero line, so the shaft is under 20; h sits right on it. k and p lie above it, and a p6 shaft is already thicker than the hole.",
    ),
    show: ({ c, at }) => {
      at(0.6, () => c.showFit("H7", "h6"))
      at(0.73, () => c.showFit("H7", "k6"))
      at(0.83, () => c.showFit("H7", "p6"))
    },
    params: ({ s, c }) => (
      <>
        <NarrowDiagram s={s} />
        <Field label={t("轴的公差带", "Shaft tolerance class")}>
          <Segmented size="sm" aria-label={t("轴的公差带", "Shaft tolerance class")} value={s.shaft} onValueChange={(v) => c.setShaft(v as ShaftId)} options={LETTERS} />
        </Field>
        <ShaftHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>轴的 a 到 g，整条带在零线下面，轴比公称尺寸小；h 的上偏差为 0，正好贴着零线；js 跨在零线两边；k 到 zc 在零线上面，轴比公称尺寸大。孔的字母正好反过来，H 的下偏差为 0。</p>
        <p>基本偏差是离零线近的那个极限偏差，另一个由公差等级推出来。比如 Ø20g6：上偏差 −7 µm 是基本偏差，下偏差 = −7 − 13（IT6）= −20 µm。</p>
      </>,
      <>
        <p>
          For shafts, a to g put the whole band below the zero line, so the shaft is smaller than nominal; h has an upper deviation of 0 and sits right on the zero line; js straddles it; k to zc lie above it, so the shaft
          is larger than nominal. Hole letters work the other way round: H has a lower deviation of 0.
        </p>
        <p>
          The fundamental deviation is the limit deviation nearer the zero line; the other follows from the grade. For Ø20g6, the upper deviation −7 µm is the fundamental deviation, and the lower is −7 − 13 (IT6) = −20 µm.
        </p>
      </>,
    ),
    task: { label: t("想自己试：换 4 个不同的轴，看公差带怎么移动", "If you like: try 4 different shafts and watch the band move"), done: (s) => s.letters.length >= 4 },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("轴 p6 和公称尺寸 Ø20 比，是大还是小？", "Is a p6 shaft bigger or smaller than the nominal Ø20?")}
          options={byLocale(["比 Ø20 小", "比 Ø20 大", "正好跨着 Ø20"], ["Smaller than Ø20", "Bigger than Ø20", "It straddles Ø20"])}
          answer={1}
          explain={t(
            "p 在 k 之后，公差带整个在零线上方：p6 的轴是 Ø20.022 到 Ø20.035，比 Ø20 大。配上 H7 的孔，它就比孔还粗。",
            "p comes after k, so the band lies entirely above the zero line: a p6 shaft is Ø20.022 to Ø20.035, bigger than Ø20. Paired with an H7 hole, it is even bigger than the hole.",
          )}
          onReveal={() => c.setShaft("p6")}
        />
        <div className="mt-3 text-small text-muted-foreground">
          {t("已试", "Tried")} <span className="tabular">{s.letters.length}</span>
          {t(" 个：", ": ")}
          {s.letters.join(t("、", ", ")) || t("还没有", "none yet")}
        </div>
      </>
    ),
  },
  {
    title: t("间隙、过渡、过盈", "Clearance, transition, interference"),
    label: t("三种配合", "Fit types"),
    say: t(
      "孔带和轴带一比，配合就定了。孔带整个在轴带上面，是间隙配合，一推就进去。两条带重叠，是过渡配合。孔带在下面，是过盈配合：轴比孔大，手推不进，要压进去。",
      "Compare the hole's band with the shaft's, and the fit follows. Hole band entirely above the shaft's: a clearance fit, it pushes right in. Bands overlapping: a transition fit. Hole band below: an interference fit. The shaft is bigger than the hole, won't go in by hand, and has to be pressed.",
    ),
    // g6 drops in; k6 overlaps; p6 stops at the hole, then the press pushes it home.
    show: ({ c, at }) => {
      at(0.36, () => c.dropIn())
      at(0.49, () => c.showFit("H7", "k6"))
      at(0.64, () => c.showFit("H7", "p6"))
      at(0.8, () => c.dropIn())
      at(0.9, () => c.press(false))
    },
    params: ({ s, c }) => (
      <>
        <NarrowDiagram s={s} />
        <Field label={t("轴的公差带", "Shaft tolerance class")}>
          <Segmented size="sm" aria-label={t("轴的公差带", "Shaft tolerance class")} value={s.shaft} onValueChange={(v) => c.setShaft(v as ShaftId)} options={LETTERS} />
        </Field>
        <Field label={t("从两条带里取哪一对", "Which pair from the two bands")}>
          <Segmented size="sm" aria-label={t("取哪一对零件", "Which pair of parts")} value={s.pair} onValueChange={(v) => c.setPair(v)} options={PAIRS} />
        </Field>
        <StuckHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>
          判断配合只看两个极端。最大的孔配最小的轴，得到最大间隙 Xmax；最小的孔配最大的轴，得到最小间隙 Xmin，是负数时就是最大过盈 Ymax。两头都是间隙，才是间隙配合；两头都是过盈，才是过盈配合。
        </p>
        <p>过盈压进去以后，轴和孔靠弹性变形互相抱紧，不加键也能传递一定的扭矩，拆下来就难了。</p>
      </>,
      <>
        <p>
          Two extremes decide the fit. The largest hole with the smallest shaft gives the maximum clearance Xmax; the smallest hole with the largest shaft gives the minimum clearance Xmin, or, when negative, the maximum
          interference Ymax. Only when both ends have clearance is it a clearance fit; only when both interfere is it an interference fit.
        </p>
        <p>Once pressed in, the shaft and hole grip each other through elastic deformation. The joint can transmit some torque without a key, but it's hard to take apart.</p>
      </>,
    ),
    task: {
      label: t("想自己试：三种配合各装一次，拖轴顶上的蓝点往下推，推不动就压入", "If you like: assemble each of the three fits once. Drag the blue dot on top of the shaft down, and press it in if it won't go"),
      done: (s) => s.fits.length >= 3,
    },
    extra: ({ s, c }) => (
      <>
        <Assemble s={s} c={c} />
        <div className="mt-3 flex flex-wrap gap-1.5 text-caption">
          {(["clearance", "transition", "interference"] as const).map((k) => (
            <span key={k} className={cn("rounded-sm px-1.5 py-0.5", s.fits.includes(k) ? "bg-success-subtle text-success" : "bg-muted text-muted-foreground")}>
              {FIT_NAME[k]}
            </span>
          ))}
        </div>
      </>
    ),
    note: t(
      "常用的基孔制配合和典型用途：H8/f7 精密转动；H7/g6 滑动，能转能移、定位准；H7/h6 定位间隙，装拆方便；H7/k6、H7/n6 过渡，精确定位；H7/p6 过盈定位，要压入；H7/s6 中等压入，传递扭矩。",
      "Common hole-basis fits and typical uses: H8/f7 close running; H7/g6 sliding, free to turn and slide with accurate location; H7/h6 locational clearance, easy to assemble and take apart; H7/k6 and H7/n6 transition, for accurate location; H7/p6 locational interference, pressed in; H7/s6 medium drive, transmits torque.",
    ),
    noteTitle: t("怎么选", "Choosing a fit"),
  },
  {
    title: t("过渡配合：抽到哪对算哪对", "Transition fits: it depends on the pair you get"),
    label: t("过渡配合", "Transition"),
    say: t(
      "孔 H7 配轴 k6，两条带有一段重叠。同一批合格的零件里随手拿一对，可能一推就进，也可能轴比孔大，推不进去。所以过渡配合用在要定位准、又要拆得开的地方。",
      "Hole H7 with shaft k6: the two bands overlap. Pick any pair of good parts from one batch, and it may push right in, or the shaft may be bigger than the hole and stick. So transition fits go where location must be accurate but the parts must still come apart.",
    ),
    // Two good pairs from the batch: one with clearance, one with interference.
    show: ({ c, at }) => {
      at(0.38, () => c.showPair(17, 5))
      at(0.53, () => c.showPair(4, 13))
    },
    params: ({ s, c }) => {
      const [ES, EI] = HOLES[s.hole]
      const [es, ei] = SHAFTS[s.shaft]
      return (
        <>
          <NarrowDiagram s={s} />
          <ParamSlider
            className="mt-2 px-0"
            label={t(`孔 ${s.hole} 实际做到`, `Hole ${s.hole} came out at`)}
            unit="µm"
            value={Math.round(s.dHole)}
            min={EI}
            max={ES}
            onChange={(v) => c.setActual("hole", v)}
            hint={t(`Ø${size(s.dHole)}，在公差带里`, `Ø${size(s.dHole)}, inside its zone`)}
          />
          <ParamSlider
            className="px-0"
            label={t(`轴 ${s.shaft} 实际做到`, `Shaft ${s.shaft} came out at`)}
            unit="µm"
            value={Math.round(s.dShaft)}
            min={ei}
            max={es}
            onChange={(v) => c.setActual("shaft", v)}
            hint={t(`Ø${size(s.dShaft)}，在公差带里`, `Ø${size(s.dShaft)}, inside its zone`)}
          />
          <TransitionHint s={s} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>Ø20 的 H7/k6，最大间隙 0.019，最大过盈 0.015。选过渡配合，两头都得能接受：间隙那头定位要够准，过盈那头要装得进去。</p>
        <p>典型用法是齿轮、带轮装在轴上：装的时候用木槌轻敲，扭矩靠键传，不靠过盈。</p>
      </>,
      <>
        <p>For Ø20, H7/k6 gives up to 0.019 of clearance and up to 0.015 of interference. Choosing a transition fit means accepting both ends: the loose end must still locate well enough, the tight end must still go together.</p>
        <p>The typical use is a gear or pulley on a shaft: it goes on with light taps of a mallet, and a key carries the torque, not the interference.</p>
      </>,
    ),
    task: {
      label: t("想自己试：多抽几对，既抽到有间隙的，也抽到有过盈的", "If you like: draw pairs until you've had one with clearance and one with interference"),
      done: (s) => s.samples.some((x) => x > 0) && s.samples.some((x) => x < 0),
    },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("从合格的 H7 孔和 k6 轴里各随手拿一个，装起来会怎样？", "Take any in-tolerance H7 hole and any in-tolerance k6 shaft. What happens when you fit them together?")}
          options={byLocale(["一定有间隙", "一定有过盈", "可能有间隙，也可能有过盈"], ["There's always clearance", "There's always interference", "There may be clearance, or there may be interference"])}
          answer={2}
          explain={t(
            "孔在 20.000–20.021 之间，轴在 20.002–20.015 之间。大孔配小轴有间隙，最多 0.019；小孔配大轴有过盈，最多 0.015。",
            "The hole is between 20.000 and 20.021, the shaft between 20.002 and 20.015. A large hole with a small shaft gives clearance, up to 0.019; a small hole with a large shaft gives interference, up to 0.015.",
          )}
          onReveal={() => c.sample()}
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => c.sample()}>
            <Dices />
            {t("随机取一对", "Draw a random pair")}
          </Button>
        </div>
        <Assemble s={s} c={c} />
        <SampleStrip samples={s.samples} />
      </>
    ),
  },
  {
    title: t("基孔制与基轴制", "Hole-basis and shaft-basis systems"),
    label: t("基孔制", "Hole basis"),
    say: t(
      "基孔制：孔一律用 H，换轴的字母来调松紧。基轴制反过来，轴一律用 h，换孔的字母。孔 H7 配轴 g6，和孔 G7 配轴 h6，间隙一模一样。国标优先用基孔制，孔的刀具和量规能少备几套。",
      "Hole basis: every hole is H, and the shaft's letter sets the fit. Shaft basis is the other way round: every shaft is h, and the hole's letter changes. Hole H7 with shaft g6 and hole G7 with shaft h6 have exactly the same clearance. GB prefers hole basis: fewer tools and gauges to keep for holes.",
    ),
    // H7/g6 slides in; switched to shaft basis, G7/h6 slides in just the same.
    show: ({ c, at }) => {
      at(0.1, () => c.dropIn())
      at(0.25, () => c.showFit("G7", "h6", "shaft"))
      at(0.58, () => c.dropIn())
    },
    params: ({ s, c }) => {
      const f = fitOf(s.hole, s.shaft)
      return (
        <>
          <NarrowDiagram s={s} />
          <Field label={t("配合制", "Fit system")}>
            <Segmented size="sm" aria-label={t("配合制", "Fit system")} value={s.system} onValueChange={(v) => c.setSystem(v)} options={SYSTEMS} />
          </Field>
          {s.system === "hole" ? (
            <Field label={t("轴的公差带（孔固定 H7）", "Shaft class (hole stays H7)")}>
              <Segmented size="sm" aria-label={t("轴的公差带", "Shaft tolerance class")} value={s.shaft} onValueChange={(v) => c.setShaft(v as ShaftId)} options={BASIS_SHAFT} />
            </Field>
          ) : (
            <Field label={t("孔的公差带（轴固定 h6）", "Hole class (shaft stays h6)")}>
              <Segmented size="sm" aria-label={t("孔的公差带", "Hole tolerance class")} value={s.hole} onValueChange={(v) => c.setHole(v as HoleId)} options={BASIS_HOLE} />
            </Field>
          )}
          <div className="mt-3">
            <Readout label={f.kind === "interference" ? "Ymin" : "Xmax"} value={mm(f.maxClear)} unit="mm" />
            <Readout label={f.kind === "clearance" ? "Xmin" : "Ymax"} value={mm(f.minClear)} unit="mm" />
          </div>
          <StuckHint s={s} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>为什么优先基孔制：孔要靠钻头、铰刀、拉刀这些定尺寸刀具加工，用塞规检验；孔都用 H，一个尺寸只备一套刀具和量规。轴车一刀磨一刀，什么尺寸都好做。</p>
        <p>基轴制用在轴不便加工的时候：直接用冷拉光轴，或者一根轴上要装好几个松紧不同的零件。滚动轴承外圈和座孔的配合也按基轴制。</p>
        <p>常见的误解是基孔制更紧。其实配合制只是组织方式：同名的两种配合，比如 H7/k6 和 K7/h6，间隙和过盈都一样。</p>
      </>,
      <>
        <p>
          Why hole basis first: holes are made with fixed-size tools such as drills, reamers and broaches, and checked with plug gauges; if every hole is H, each size needs only one set of tools and gauges. A shaft is
          simply turned and ground, which can hit any size.
        </p>
        <p>
          Shaft basis is for when the shaft is awkward to machine: cold-drawn bar used as it comes, or one shaft that carries several parts with different fits. The fit between a rolling bearing's outer ring and its
          housing bore is also shaft basis.
        </p>
        <p>A common misreading is that hole basis is tighter. The system only organizes the fits: two fits with matching letters, such as H7/k6 and K7/h6, have the same clearance and interference.</p>
      </>,
    ),
    task: { label: t("想自己试：切到基轴制，找出和 H7/k6 松紧一样的配合", "If you like: switch to shaft basis and find the fit as tight as H7/k6"), done: (s) => s.pairs.includes("K7/h6") },
    extra: ({ s, c }) => (
      <>
        {s.pairs.includes("K7/h6") && (
          <Hint>
            {t(
              "K7/h6 和 H7/k6 一样：最大间隙 0.019，最大过盈 0.015。标准特意让同名的两种配合松紧相同，G7/h6 对 H7/g6、P7/h6 对 H7/p6 也一样。",
              "K7/h6 matches H7/k6: up to 0.019 of clearance, up to 0.015 of interference. The standard deliberately makes two fits with matching letters equally tight; G7/h6 and H7/g6, P7/h6 and H7/p6 pair up the same way.",
            )}
          </Hint>
        )}
        <Assemble s={s} c={c} />
      </>
    ),
    note: t(
      "装配图上把配合写成分数：Ø20H7/g6，分子是孔，分母是轴。零件图上只写各自的一半：孔 Ø20H7，轴 Ø20g6；也可以直接写极限偏差，比如孔的上偏差 +0.021、下偏差 0。",
      "On an assembly drawing a fit is written as a fraction, Ø20H7/g6: the hole above the line, the shaft below. Each part drawing shows only its own half: the hole Ø20H7, the shaft Ø20g6. You can also write the limit deviations directly, for example an upper deviation of +0.021 and a lower deviation of 0 for the hole.",
    ),
    noteTitle: t("图上怎么标", "On the drawing"),
  },
]

/** 思路卡: the order, how to ask an agent for this hole and shaft, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定公称尺寸：孔和轴都是 Ø20，模型按 Ø20 建",
      "按用途选配合：要能转能滑、定位准，选滑动配合",
      "优先基孔制：孔用 H7，换轴的字母调松紧，这里轴用 g6",
      "查极限偏差（Ø20 在 18–30 mm 段）：孔 +0.021 / 0，轴 −0.007 / −0.020",
      "算两头：最大间隙 0.041，最小间隙 0.007，两头都是间隙，是间隙配合",
      "标注：装配图写 Ø20H7/g6，零件图上孔写 Ø20H7、轴写 Ø20g6",
    ],
    prompt:
      "建一个孔轴配合的小装配，单位 mm，Z 朝上。底座：60×40×24 的长方块，底面中心在原点，正中一个沿 Z 的 Ø20 通孔。轴：Ø20、长 52 的圆柱，和孔同轴，底面和底座底面齐平。配合用基孔制的滑动配合 Ø20H7/g6：孔 Ø20.000–20.021，轴 Ø19.980–19.993，间隙 0.007–0.041。孔和轴都按公称尺寸 Ø20 建模，孔径、轴径做成参数 D_hole、D_shaft，在参数说明里写上配合代号和上下极限尺寸，不要把几何直接改成极限尺寸。建完量一下孔径和轴径，确认轴和孔同轴。",
    check: [
      "大小写别写反：大写是孔、小写是轴；Ø20H7/g6 分数线上面是孔",
      "极限偏差按 18–30 mm 这一段查：同是 IT7，Ø20 是 0.021，Ø40 就是 0.025。让它把数列出来，对照 GB/T 1800.2 或 ISO 286-2 核一遍",
      "数字越大越松，不是越精密：H7 的带 0.021，比 H8 的 0.033 窄，更难加工",
      "让它算出最大、最小间隙：H7/g6 应是 0.007–0.041。H7/k6 是过渡配合，可能有间隙也可能有过盈，不能说成「一定装得进」",
      "按公称尺寸建模时孔、轴一样大，量出来间隙为 0 是正常的；真正的间隙由配合代号决定，不在几何里",
      "零件要 3D 打印的话，打印的尺寸误差远大于 0.021，H7/g6 这类代号管不住，要在模型里直接留间隙，再试打",
    ],
  },
  {
    order: [
      "Settle the nominal size: hole and shaft are both Ø20, and the model is built at Ø20",
      "Choose the fit for the job: to turn and slide with accurate location, a sliding fit",
      "Prefer hole basis: the hole is H7, and the shaft's letter sets the fit; here the shaft is g6",
      "Look up the limit deviations (Ø20 is in the 18–30 mm range): hole +0.021 / 0, shaft −0.007 / −0.020",
      "Work out both ends: maximum clearance 0.041, minimum 0.007; clearance at both ends makes a clearance fit",
      "Annotate: Ø20H7/g6 on the assembly drawing; Ø20H7 on the hole's part drawing and Ø20g6 on the shaft's",
    ],
    prompt:
      "Build a small hole-and-shaft assembly in mm, Z up. Base: a 60×40×24 block with the center of its bottom face at the origin and a Ø20 through hole along Z in the middle. Shaft: a Ø20 cylinder, 52 long, coaxial with the hole, its bottom flush with the base's bottom. The fit is the hole-basis sliding fit Ø20H7/g6: hole Ø20.000–20.021, shaft Ø19.980–19.993, clearance 0.007–0.041. Model both hole and shaft at the nominal Ø20, make the diameters parameters D_hole and D_shaft, and put the fit and its limit sizes in the parameter notes; don't change the geometry to the limit sizes. When done, measure both diameters and confirm the shaft is coaxial with the hole.",
    check: [
      "Capitals and lowercase the right way round: capitals for holes, lowercase for shafts; in Ø20H7/g6 the hole is above the line",
      "Limit deviations looked up for the 18–30 mm range: IT7 is 0.021 at Ø20 but 0.025 at Ø40. Have it list the numbers, and check them against GB/T 1800.2 or ISO 286-2",
      "A bigger number is looser, not more precise: H7's band of 0.021 is narrower than H8's 0.033, and harder to make",
      "Have it work out the maximum and minimum clearance: 0.007–0.041 for H7/g6. H7/k6 is a transition fit, with clearance or interference, never “always goes in”",
      "Modeled at nominal size, hole and shaft are the same diameter, so a measured clearance of 0 is expected; the real clearance comes from the fit, not the geometry",
      "If the parts are 3D printed, print error is far larger than 0.021, and a fit like H7/g6 can't control it: leave the clearance in the model itself and print a test",
    ],
  },
)

const lesson: LessonDef<FitState, ToleranceFitsScene> = {
  id: "tolerance-fits",
  codes: ["3.2.1"],
  title: t("尺寸公差与配合", "Dimensional tolerances and fits"),
  create: (v, emit) => new ToleranceFitsScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "公差 = 上极限偏差 − 下极限偏差；公差等级（IT 后的数字）管带宽，字母（基本偏差）管带的位置",
      "孔带在轴带上方是间隙配合，在下方是过盈配合，重叠是过渡配合；看最大、最小间隙或过盈来判断",
      "优先用基孔制：孔一律 H，换轴的字母得到不同松紧；H7/g6 滑动、H7/h6 定位、H7/k6 过渡、H7/p6 压入",
    ],
    [
      "Tolerance = upper limit deviation − lower limit deviation. The tolerance grade (the number after IT) sets the band's width; the letter (the fundamental deviation) sets its position",
      "Hole band above the shaft band: clearance fit; below it: interference fit; overlapping: transition fit. Judge by the maximum and minimum clearance or interference",
      "Prefer hole basis: every hole H, and change the shaft's letter for a looser or tighter fit. H7/g6 sliding, H7/h6 locating, H7/k6 transition, H7/p6 press fit",
    ],
  ),
  next: {
    to: "/learn/lesson/gdt-basics",
    label: t("GD&T 入门", "Introduction to GD&T"),
    text: t("尺寸公差只管大小，形状、方向、位置要靠几何公差。", "A size tolerance only controls size; form, orientation and location take geometric tolerances."),
  },
  overlay: ({ s }) => <FitPanel s={s} />,
}

/** Each random pair as a dot: right of zero has clearance, left has interference. */
function SampleStrip({ samples }: { samples: number[] }) {
  if (!samples.length) return null
  const x = (um: number) => 8 + ((um + 20) / 40) * 224
  return (
    <div className="mt-4">
      <div className="text-small text-muted-foreground">{t(`抽到的 ${samples.length} 对`, `${samples.length} ${samples.length === 1 ? "pair" : "pairs"} drawn`)}</div>
      <svg width={240} height={44} viewBox="0 0 240 44" className="mt-1 block text-foreground" aria-label={t("抽样结果", "Pairs drawn")}>
        <line x1={8} x2={232} y1={22} y2={22} stroke="currentColor" strokeOpacity={0.25} />
        <line x1={x(0)} x2={x(0)} y1={8} y2={30} stroke="currentColor" />
        {samples.map((v, i) => (
          <circle key={i} cx={x(v)} cy={22} r={4} className={v > 0 ? "text-success" : "text-destructive"} fill="currentColor" fillOpacity={0.75} />
        ))}
        <text x={x(-10)} y={42} textAnchor="middle" fill="currentColor" className="text-caption text-muted-foreground">
          {t("过盈", "Interference")}
        </text>
        <text x={x(10)} y={42} textAnchor="middle" fill="currentColor" className="text-caption text-muted-foreground">
          {t("间隙", "Clearance")}
        </text>
      </svg>
    </div>
  )
}

export default lesson
