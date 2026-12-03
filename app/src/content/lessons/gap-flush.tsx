import { Link } from "react-router"
import { Boxes, Dices, RotateCcw } from "lucide-react"
import { byLocale, t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { CONTRIBS, DATUM, DEFAULT_TOL, GAP0, flushOf, gapLinks, mm2, N, offTarget, seamOf, simulate, stack, TARGET, type Mode } from "./gap-flush.model"
import { CHAMFER, GapFlushScene, MAG, PICK, type GapState } from "./gap-flush.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.5.1 「缝隙与段差」: the tolerance chain behind a seam, worst case vs RSS, 1000 simulated units, the
 * link to tighten, a shorter chain, a designed step and a shadow line. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md), and each step's way of going wrong is drawn: a gap off
 * target or crooked, a nominal gap under the worst case (the cover hits the base), an assembly biased
 * to one side (RSS no longer holds), tolerances loosened, a rib with too much play, a step designed the
 * wrong way (every cover proud).
 */

const gapStack = (s: GapState) => stack(gapLinks(s.tol, s.mode).map((l) => l.tol))
const flushStack = (s: GapState) => stack([s.tol.size, s.tol.boss])
const lo = (GAP0 - TARGET).toFixed(2)
const hi = (GAP0 + TARGET).toFixed(2)

/** The unit on show: its gap (right and left) and flush. */
function unitOf(s: GapState, c: GapFlushScene) {
  const d = c.dev(s)
  const seam = seamOf(d, s)
  return { gap: seam.gap, left: seam.left, flush: flushOf(d, s) }
}

function UnitChip({ s, c }: { s: GapState; c: GapFlushScene }) {
  const u = unitOf(s, c)
  const i = c.unitIndex(s)
  const who =
    s.pick === PICK.widest
      ? t("最坏情况：缝隙最大", "Worst case: widest gap")
      : s.pick === PICK.narrowest
        ? t("最坏情况：缝隙最小", "Worst case: narrowest gap")
        : s.pick === PICK.runNarrowest
          ? t(`第 ${(i ?? 0) + 1} 台 · ${N} 台里缝隙最窄`, `Unit ${(i ?? 0) + 1} · narrowest gap of ${N}`)
          : s.pick === PICK.runProudest
            ? t(`第 ${(i ?? 0) + 1} 台 · ${N} 台里面盖最高`, `Unit ${(i ?? 0) + 1} · highest cover of ${N}`)
            : t(`第 ${s.pick + 1} 台`, `Unit ${s.pick + 1}`)
  return (
    // A phone: the chip wraps beside the view cube instead of running under it.
    <SceneChip tone="primary" className="max-lg:h-auto max-lg:min-h-7 max-lg:py-1">
      {who} · {t(`缝隙 ${u.gap.toFixed(2)}`, `gap ${u.gap.toFixed(2)}`)} · {t(`段差 ${mm2(u.flush)}`, `flush ${mm2(u.flush)}`)}
    </SceneChip>
  )
}

const HW = 276
const HH = 112

/** Histogram of the 1000 units; click a bar to see one of its units in 3D. */
function Histogram({ s, c, kind }: { s: GapState; c: GapFlushScene; kind: "gap" | "flush" }) {
  const sim = simulate(s.seed, s)
  const data = kind === "gap" ? sim.gap : sim.flush
  const [lo, hi] = kind === "gap" ? [-0.2, 1.2] : [-0.6, 0.4]
  const bins = 56
  const bw = (hi - lo) / bins
  const counts = new Array<number>(bins).fill(0)
  const first = new Array<number>(bins).fill(-1)
  data.forEach((v, i) => {
    const b = Math.max(0, Math.min(bins - 1, Math.floor((v - lo) / bw)))
    counts[b]++
    if (first[b] < 0) first[b] = i
  })
  const max = Math.max(...counts, 1)
  const x = (v: number) => 6 + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (HW - 12)
  const base = HH - 16
  const st = kind === "gap" ? gapStack(s) : flushStack(s)
  // Both analyses are centred on the drawing: an assembly biased to one side moves the units, not the lines.
  const mid = kind === "gap" ? s.nominal : -s.designStep
  const u = unitOf(s, c)
  const shown = kind === "gap" ? u.gap : u.flush
  const ticks = kind === "gap" ? [0, 0.25, 0.5, 0.75, 1] : [-0.5, -0.25, 0, 0.25]
  return (
    <svg width={HW} height={HH} viewBox={`0 0 ${HW} ${HH}`} className="pointer-events-auto block text-foreground max-lg:h-auto max-lg:w-[190px]" aria-label={kind === "gap" ? t("缝隙分布", "Gap distribution") : t("段差分布", "Flush distribution")}>
      {kind === "gap" ? (
        <>
          <rect x={x(GAP0 - TARGET)} y={4} width={x(GAP0 + TARGET) - x(GAP0 - TARGET)} height={base - 4} className="text-success" fill="currentColor" fillOpacity={0.12} />
          <rect x={x(lo)} y={4} width={x(0) - x(lo)} height={base - 4} className="text-destructive" fill="currentColor" fillOpacity={0.1} />
        </>
      ) : (
        <rect x={x(0)} y={4} width={x(hi) - x(0)} height={base - 4} className="text-warning" fill="currentColor" fillOpacity={0.12} />
      )}
      {counts.map((n, b) =>
        n ? (
          <rect
            key={b}
            x={x(lo + b * bw) + 0.5}
            y={base - (n / max) * (base - 10)}
            width={Math.max(1, x(lo + (b + 1) * bw) - x(lo + b * bw) - 1)}
            height={(n / max) * (base - 10)}
            className="cursor-pointer text-primary hover:text-foreground"
            fill="currentColor"
            fillOpacity={0.75}
            onClick={() => c.pickUnit(first[b])}
          >
            <title>{t(`${n} 台`, `${n} units`)}</title>
          </rect>
        ) : null,
      )}
      <line x1={6} x2={HW - 6} y1={base} y2={base} stroke="currentColor" strokeOpacity={0.4} />
      {[-1, 1].map((k) => (
        <g key={k}>
          <line x1={x(mid + k * st.wc)} x2={x(mid + k * st.wc)} y1={6} y2={base} stroke="currentColor" strokeDasharray="3 3" strokeWidth={1.2} />
          <line x1={x(mid + k * st.rss)} x2={x(mid + k * st.rss)} y1={6} y2={base} stroke="currentColor" strokeWidth={1.2} />
        </g>
      ))}
      {kind === "flush" && <line x1={x(0)} x2={x(0)} y1={4} y2={base} className="text-warning" stroke="currentColor" strokeWidth={1.5} />}
      <path d={`M ${x(shown)} ${base + 1} l -4 7 h 8 z`} className="text-scene-modified" fill="currentColor" />
      {ticks.map((v) => (
        <text key={v} x={x(v)} y={HH - 2} textAnchor="middle" fill="currentColor" className="text-caption tabular text-muted-foreground">
          {v === 0 ? "0" : v.toFixed(2).replace("0.", ".")}
        </text>
      ))}
    </svg>
  )
}

function Panel({ s, c }: { s: GapState; c: GapFlushScene }) {
  const kind = s.step === 5 ? "flush" : "gap"
  const sim = simulate(s.seed, s)
  const show = s.step >= 2 && s.ran
  return (
    // On a phone the card shrinks to the histogram and its count, so the seam stays in view.
    <div className="pointer-events-none absolute left-3 top-3 space-y-2 max-lg:right-24">
      <div className="flex flex-wrap gap-2">
        <UnitChip s={s} c={c} />
        <SceneChip className="max-sm:hidden">{t(`剖开螺丝处 · 接缝的偏差放大 ${MAG} 倍`, `Cut through the screws · seam deviations drawn ${MAG}× larger`)}</SceneChip>
      </div>
      {show && (
        <div className="w-fit rounded-lg border bg-popover p-3 shadow-popover max-lg:p-2">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-small">
            <span className="font-medium">{kind === "gap" ? t(`缝隙 · 装了 ${N} 台`, `Gap · ${N} units assembled`) : t(`段差 · 装了 ${N} 台`, `Flush · ${N} units assembled`)}</span>
            <span className="text-caption text-muted-foreground">mm</span>
          </div>
          <Histogram s={s} c={c} kind={kind} />
          <div className="mt-1 flex flex-wrap gap-x-3 text-caption text-muted-foreground max-lg:hidden">
            <span>{t("虚线 最坏情况", "Dashed: worst case")}</span>
            <span>{t("实线 统计 RSS", "Solid: statistical (RSS)")}</span>
            <span>{kind === "gap" ? t(`绿色 目标 ${lo}–${hi}`, `Green: target ${lo}–${hi}`) : t("橙色 面盖凸出", "Orange: cover proud")}</span>
          </div>
          <div className="mt-1 text-small tabular max-lg:text-caption">
            {kind === "gap"
              ? t(`实际 ${sim.min.toFixed(2)}–${sim.max.toFixed(2)} · 在目标内 ${sim.inTarget} 台`, `Actual ${sim.min.toFixed(2)}–${sim.max.toFixed(2)} · ${sim.inTarget} within target`)
              : t(`实际 ${mm2(sim.fmin)} 到 ${mm2(sim.fmax)} · 凸出 ${sim.proud} 台`, `Actual ${mm2(sim.fmin)} to ${mm2(sim.fmax)} · ${sim.proud} proud`)}
            {kind === "gap" && sim.clash > 0 && <span className="text-destructive">{t(` · 装不进 ${sim.clash} 台`, ` · ${sim.clash} won't go in`)}</span>}
          </div>
          <div className="text-caption text-muted-foreground max-lg:hidden">{t("点柱子，看那一台的接缝", "Click a bar to see one of its units")}</div>
        </div>
      )}
    </div>
  )
}

/** The chain: each link's ± band, its share of the variance, and the two totals. */
function Chain({ s, mode }: { s: GapState; mode: Mode }) {
  const links = gapLinks(s.tol, mode)
  const st = stack(links.map((l) => l.tol))
  const var2 = links.reduce((a, l) => a + l.tol * l.tol, 0) || 1
  // Half the bar: ±0.6 fills it. Narrow enough for the 调一调 box beside the view.
  const half = 50
  const scale = (half - 2) / 0.6
  const bar = (v: number, cls: string, dashed = false) => (
    <svg width={2 * half} height={12} className="block shrink-0 text-foreground" aria-hidden>
      <line x1={half} x2={half} y1={0} y2={12} stroke="currentColor" strokeOpacity={0.25} />
      <rect x={half - Math.min(half - 2, v * scale)} y={2} width={Math.min(2 * half - 4, 2 * v * scale)} height={8} rx={2} className={cls} fill="currentColor" fillOpacity={dashed ? 0.25 : 0.7} stroke={dashed ? "currentColor" : "none"} strokeDasharray="3 2" />
    </svg>
  )
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2 text-small">
      <div className="mb-1 text-muted-foreground">{mode === "screw" ? t("尺寸链：底壳开口 → 螺丝柱 → 孔隙 → 面盖的孔 → 面盖的边", "The chain: opening → boss → clearance → cover hole → cover edge") : t("尺寸链：底壳开口 → 定位筋 → 面盖的边", "The chain: opening → locating rib → cover edge")}</div>
      {links.map((l) => (
        <div key={l.id} className="flex items-center gap-2 py-0.5">
          <span className="w-20 shrink-0 truncate">{l.name}</span>
          {bar(l.tol, "text-primary")}
          <span className="w-11 shrink-0 text-right font-mono text-caption tabular">±{l.tol.toFixed(2)}</span>
          <span className="w-9 shrink-0 text-right text-caption tabular text-muted-foreground">{Math.round(((l.tol * l.tol) / var2) * 100)}%</span>
        </div>
      ))}
      <div className="mt-1 border-t pt-1">
        <div className="flex items-center gap-2 py-0.5">
          <span className="w-20 shrink-0">{t("最坏情况", "Worst case")}</span>
          {bar(st.wc, "text-destructive", true)}
          <span className="w-11 shrink-0 text-right font-mono text-caption tabular">±{st.wc.toFixed(2)}</span>
          <span className="w-9" />
        </div>
        <div className="flex items-center gap-2 py-0.5">
          <span className="w-20 shrink-0">{t("统计 RSS", "RSS")}</span>
          {bar(st.rss, st.rss <= TARGET + 1e-9 ? "text-success" : "text-scene-modified")}
          <span className="w-11 shrink-0 text-right font-mono text-caption tabular">±{st.rss.toFixed(2)}</span>
          <span className="w-9" />
        </div>
      </div>
      <div className="mt-1 text-caption text-muted-foreground">{t("百分比：这一环占总方差的份额（公差的平方）", "Percent: this link's share of the variance (tolerance squared)")}</div>
    </div>
  )
}

function TolSliders({ s, c }: { s: GapState; c: GapFlushScene }) {
  return (
    <div className="mt-2 space-y-0.5">
      {CONTRIBS.map((k) => (
        <ParamSlider key={k.id} className="px-0" label={`${k.name} ±`} value={s.tol[k.id]} min={0.02} max={0.4} step={0.01} onChange={(v) => c.setTol(k.id, v)} hint={k.what} />
      ))}
    </div>
  )
}

function Choice<T extends string>({ name, value, onChange, options }: { name: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{name}</span>
      <Segmented size="sm" aria-label={name} value={value} onValueChange={onChange} options={options} />
    </div>
  )
}

/** The link that owns the most variance, and its share. */
function biggest(s: GapState) {
  const links = gapLinks(s.tol, s.mode)
  const var2 = links.reduce((a, l) => a + l.tol * l.tol, 0) || 1
  const top = links.reduce((a, l) => (l.tol > a.tol ? l : a), links[0])
  return { name: top.name, share: Math.round(((top.tol * top.tol) / var2) * 100) }
}

const STEPS: StepDef<GapState, GapFlushScene>[] = [
  {
    title: t("每一台都不一样", "No two units are the same"),
    label: t("缝隙段差", "Gap & flush"),
    say: t(
      "面盖装进底壳，接缝有两个指标：缝隙是两条边的间距，段差是两个面的高低差。图纸上缝隙 0.5 mm，段差为 0；可每个尺寸都在公差里浮动，装出来每台都不一样。一边缝宽、一边缝窄，看着就像装歪了。",
      "The cover sits in the base's opening, and the seam has two measures: the gap, the distance between the edges, and the flush, the height difference between the surfaces. On the drawing the gap is 0.5 mm and the flush 0; but every dimension varies within its tolerance, so no two units come out the same. Wide on one side and narrow on the other, the cover looks crooked.",
    ),
    // 「每台都不一样」 about 60% in, 「一边缝宽」 80%.
    show: ({ c, at }) => {
      at(0.56, () => c.showUnit(3))
      at(0.68, () => c.showUnit(12))
      at(0.8, () => c.overviewTo(true))
    },
    params: ({ s, c }) => {
      const u = unitOf(s, c)
      const crooked = offTarget(u.gap) || offTarget(u.left)
      return (
        <div className="mt-2 space-y-2">
          <ParamSlider className="px-0" label={t("第几台", "Unit")} unit="" value={s.pick >= 0 ? s.pick + 1 : 1} min={1} max={N} onChange={(v) => c.showUnit(Math.round(v) - 1)} />
          <Choice
            name={t("看哪里", "View")}
            value={s.overview ? "whole" : "seam"}
            onChange={(v) => c.setOverview(v === "whole")}
            options={[
              { value: "seam", label: t("右边的接缝", "Right seam") },
              { value: "whole", label: t("整机两条缝", "Both seams") },
            ]}
          />
          {crooked && (
            <Hint tone="warning">
              {t(
                `右缝 ${u.gap.toFixed(2)}、左缝 ${u.left.toFixed(2)}，超出目标 ${lo}–${hi}：面盖整体往一边偏了，一条缝宽、一条缝窄。这比两条一样宽或一样窄更显眼。`,
                `Right gap ${u.gap.toFixed(2)}, left ${u.left.toFixed(2)}, outside the ${lo}–${hi} target: the cover has shifted to one side, one gap wide and the other narrow. That shows more than two equally wide or narrow gaps.`,
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>缝隙沿着面量，段差垂直于面量，它们来自两条不同的尺寸链：缝隙看零件在水平方向的位置和大小，段差看螺丝柱的高度和面盖的厚度。</p>
        <p>这节课的目标是缝隙 0.50 ± 0.20，都是示意值。视图剖开了螺丝处的接缝；为了看得见，接缝处的偏差画大了 4 倍，标签里是真实数值。看整机时，右缝变宽，左缝往往变窄：面盖是整体偏了一点。</p>
      </>,
      <>
        <p>The gap is measured along the surface and the flush across it, and they come from two different tolerance chains: the gap from where the parts sit side to side and how big they are, the flush from the boss height and the cover's thickness.</p>
        <p>
          The target in this lesson is a gap of 0.50 ± 0.20, all illustrative values. The view cuts through the seam at a screw; so you can see them, the deviations at the seam are drawn 4× larger, and the labels
          give the real values. In the whole-product view, when the right gap opens the left one tends to close: the cover has shifted as a whole.
        </p>
      </>,
    ),
    task: { label: t("可以再装几台，看缝隙和段差怎么变", "Assemble a few more and watch the gap and flush change"), done: (s) => s.draws >= 3 },
    extra: ({ s, c }) => (
      <>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => c.draw()}>
            <Dices />
            {t("随机装一台", "Assemble one at random")}
          </Button>
        </div>
        <div className="mt-2 text-small text-muted-foreground">
          {t("已装", "Assembled")} <span className="tabular">{s.draws}</span> {t("台", s.draws === 1 ? "unit" : "units")}
        </div>
      </>
    ),
  },
  {
    title: t("尺寸链：缝隙是一串尺寸加减出来的", "The tolerance chain: a gap is a sum of dimensions"),
    label: t("尺寸链", "Chain"),
    say: t(
      "缝隙不是一个尺寸：从底壳开口，到螺丝柱、螺丝在孔里的间隙、面盖的孔，再到面盖的边，这一串叫尺寸链。最坏情况假设每一环同时走到极限，公差直接相加，是 0.56。比名义缝隙 0.5 还大：面盖顶到底壳，装不进去。",
      "A gap is not one dimension: from the base's opening, to the screw boss, the screw's clearance in its hole, the cover's hole, and on to the cover's edge, that string is the tolerance chain. The worst case assumes every link hits its limit at once and adds the tolerances: 0.56. That's more than the 0.5 nominal gap: the cover hits the base and won't go in.",
    ),
    // 「最坏情况」 a little past halfway; 「装不进去」 at the end.
    show: ({ c, at }) => {
      at(0.56, () => c.showUnit(PICK.widest))
      at(0.84, () => c.showUnit(PICK.narrowest))
    },
    params: ({ s, c }) => {
      const wc = gapStack(s).wc
      const narrow = s.nominal - wc
      return (
        <div className="mt-2 space-y-2">
          <Choice
            name={t("最坏情况", "Worst case")}
            value={s.pick === PICK.widest ? "wide" : s.pick === PICK.narrowest ? "narrow" : ""}
            onChange={(v) => c.showWorst(v === "wide" ? 1 : -1)}
            options={[
              { value: "wide", label: t("缝隙最大", "Widest gap") },
              { value: "narrow", label: t("缝隙最小", "Narrowest gap") },
            ]}
          />
          <ParamSlider
            className="px-0"
            label={t("名义缝隙", "Nominal gap")}
            value={s.nominal}
            min={0.2}
            max={1}
            step={0.01}
            onChange={(v) => c.setNominal(v)}
            hint={t(`四环公差之和 ${wc.toFixed(2)}`, `The four tolerances add up to ${wc.toFixed(2)}`)}
          />
          {narrow < 0 ? (
            <Hint tone="warning">
              {t(
                `名义缝隙 ${s.nominal.toFixed(2)} 比四环公差之和 ${wc.toFixed(2)} 小：最坏的那台缝隙是 ${narrow.toFixed(2)}，面盖顶到底壳，装不进去。`,
                `A nominal gap of ${s.nominal.toFixed(2)} is less than the four tolerances' sum, ${wc.toFixed(2)}: the worst unit's gap is ${narrow.toFixed(2)}, so the cover hits the base and won't go in.`,
              )}
            </Hint>
          ) : (
            <Hint>
              {t(
                `最坏的那台也装得进了，可最宽的那台缝隙到了 ${(s.nominal + wc).toFixed(2)}：名义值加大，缝隙整体变宽，波动一点没少。`,
                `Now even the worst unit goes in, but the widest one has a ${(s.nominal + wc).toFixed(2)} gap: a bigger nominal widens every gap and doesn't reduce the spread at all.`,
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>画尺寸链从一个基准出发，一个零件接一个零件，走到要看的那个量：每一环是某个零件上的一个尺寸，或者两个零件之间的一个间隙。这里四环的公差是 ±0.10、±0.08、±0.08、±0.30。</p>
        <p>最坏情况的好处是：只要每个零件都在公差内，每一台都装得上。代价是太保守：为了躲开极少出现的组合，名义缝隙要留得很大，或者每个零件都要做得很准。</p>
      </>,
      <>
        <p>A tolerance chain starts at a datum and goes part by part to the quantity you care about: each link is one dimension on one part, or one clearance between two parts. Here the four links are ±0.10, ±0.08, ±0.08 and ±0.30.</p>
        <p>
          The worst case has one virtue: as long as every part is within tolerance, every unit goes together. The price is that it's very conservative: to dodge combinations that hardly ever happen, the nominal gap has
          to be large, or every part has to be made very precisely.
        </p>
      </>,
    ),
    task: { label: t("把名义缝隙调到刚好不干涉，看最宽的那台变成多少", "Set the nominal gap just big enough to clear, and see what the widest unit becomes"), done: (s) => s.nominal >= gapStack(s).wc - 1e-9 },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("四环的公差是 ±0.10、±0.08、±0.08、±0.30，名义缝隙 0.50。最坏情况下缝隙最小是多少？", "The four links are ±0.10, ±0.08, ±0.08 and ±0.30, the nominal gap 0.50. In the worst case, how small does the gap get?")}
          options={byLocale(
            ["0.20：只有最大的那一环 ±0.30 起作用", "0.16：四环平方和开方，±0.34", "−0.06：四环加起来 0.56，比缝隙本身还大"],
            ["0.20: only the biggest link, ±0.30, matters", "0.16: root sum of squares of the four, ±0.34", "−0.06: the four add up to 0.56, more than the gap itself"],
          )}
          answer={2}
          explain={t(
            "最坏情况把四环直接相加：0.10 + 0.08 + 0.08 + 0.30 = 0.56。0.50 − 0.56 = −0.06，面盖会顶到底壳，装不进去。平方和开方是统计算法，下一步再讲。",
            "Worst case adds all four: 0.10 + 0.08 + 0.08 + 0.30 = 0.56. 0.50 − 0.56 = −0.06, so the cover hits the base and won't go in. The root sum of squares is the statistical method, next step.",
          )}
          onReveal={() => c.showWorst(-1)}
        />
        <Chain s={s} mode="screw" />
      </>
    ),
    note: (
      <>
        {t("单个尺寸的公差带怎么读、孔和轴怎么配，见", "For how a single dimension's tolerance zone reads and how holes and shafts fit, see ")}
        <Link to="/learn/lesson/tolerance-fits" className="font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground">
          {t("「尺寸公差与配合」", "Dimensional tolerances and fits")}
        </Link>
        {t("。", ".")}
      </>
    ),
    noteTitle: t("先修", "Background"),
  },
  {
    title: t("装 1000 台：最坏情况与统计", "Assemble 1000: worst case versus statistics"),
    label: t("统计叠加", "RSS"),
    say: t(
      "四环同时走到极限的概率极小：误差有正有负，会抵消一部分。统计算法把公差平方相加再开方，叫 RSS，这里是正负 0.34。装 1000 台，最窄的一台也有 0.17。前提是每一环都居中，整批偏向一边，它就不准了。",
      "All four links at their limits at once is very unlikely: errors go both ways and partly cancel. The statistical method squares the tolerances, adds them and takes the root, RSS, here plus or minus 0.34. Assemble 1000, and even the narrowest has 0.17. That assumes every link is centered; if the whole batch leans one way, it's wrong.",
    ),
    // 「统计算法」 about a third in, 「最窄的一台」 two thirds.
    show: ({ c, at }) => {
      at(0.34, () => c.runAll())
      at(0.66, () => c.showUnit(PICK.runNarrowest))
    },
    params: ({ s, c }) => {
      const sim = simulate(s.seed, s)
      const st = gapStack(s)
      const centred = simulate(s.seed, { ...s, bias: 0 })
      return (
        <div className="mt-2 space-y-2">
          <ParamSlider
            className="px-0"
            label={t("装配偏向一边", "Assembly off-center")}
            value={s.bias}
            min={0}
            max={0.3}
            step={0.01}
            onChange={(v) => c.setBias(v)}
            hint={t("夹具总把面盖往右推：整批的平均缝隙变窄（示意值）", "The fixture always pushes the cover right: the whole batch's average gap narrows (illustrative)")}
          />
          {sim.clash > 0 ? (
            <Hint tone="warning">
              {t(
                `RSS 还按居中算，说缝隙在 ${(s.nominal - st.rss).toFixed(2)}–${(s.nominal + st.rss).toFixed(2)}；可整批往一边偏了 ${s.bias.toFixed(2)}，实际有 ${sim.clash} 台缝隙小于 0，装不进去。`,
                `RSS still assumes a centered process and says ${(s.nominal - st.rss).toFixed(2)}–${(s.nominal + st.rss).toFixed(2)}; but the batch has shifted ${s.bias.toFixed(2)}, and ${sim.clash} units have a gap below 0 and won't go in.`,
              )}
            </Hint>
          ) : s.bias > 0.005 ? (
            <Hint>
              {t(
                `整批偏了 ${s.bias.toFixed(2)}：在目标内的从 ${centred.inTarget} 台降到 ${sim.inTarget} 台。RSS 的两条实线没动，它不知道偏了。`,
                `The batch has shifted ${s.bias.toFixed(2)}: units within target drop from ${centred.inTarget} to ${sim.inTarget}. The two solid RSS lines haven't moved: RSS doesn't know.`,
              )}
            </Hint>
          ) : null}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>RSS 是平方和开方：√(0.10² + 0.08² + 0.08² + 0.30²) ≈ 0.34。各环的公差按 ±3σ 给时，它给出绝大多数产品（约 99.7%）落在的范围。</p>
        <p>这里让电脑真的「装」1000 台：每台的每个尺寸随机取，柱状图就是缝隙的分布；虚线是最坏情况，实线是 RSS。</p>
      </>,
      <>
        <p>RSS is the root sum of squares: √(0.10² + 0.08² + 0.08² + 0.30²) ≈ 0.34. When each tolerance is given at ±3σ, it gives the range nearly all units (about 99.7 %) fall in.</p>
        <p>Here the computer really “assembles” 1000 units, drawing every dimension of every unit at random; the histogram is the spread of the gap, the dashed lines the worst case, the solid ones RSS.</p>
      </>,
    ),
    task: { label: t("点一根靠边的柱子，看那一台", "Click a bar near the edge to see that unit"), done: (s) => s.picked },
    extra: ({ s, c }) => {
      const st = gapStack(s)
      return (
        <>
          <Predict
            question={t("最坏情况说缝隙可能小于 0。装 1000 台，有几台会小于 0？", "The worst case says the gap can go below 0. Of 1000 units, how many will?")}
            options={byLocale(["大约一半", "几十台", "几乎没有"], ["About half", "A few dozen", "Almost none"])}
            answer={2}
            explain={t(
              `四环同时走到极限的概率极小。统计范围是 ${GAP0.toFixed(2)} ± ${st.rss.toFixed(2)}，比最坏情况的 ± ${st.wc.toFixed(2)} 窄得多。`,
              `The chance of all four links hitting their limits at once is tiny. The statistical range is ${GAP0.toFixed(2)} ± ${st.rss.toFixed(2)}, far narrower than the worst case's ± ${st.wc.toFixed(2)}.`,
            )}
            onReveal={() => c.runAll()}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => c.rerun()}>
              <Boxes />
              {t("再装 1000 台", "Assemble another 1000")}
            </Button>
          </div>
          <div className="mt-3">
            <Readout label={t("最坏情况", "Worst case")} value={`±${st.wc.toFixed(2)}`} unit="mm" />
            <Readout label="RSS" value={`±${st.rss.toFixed(2)}`} unit="mm" tone="primary" />
          </div>
        </>
      )
    },
    note: t(
      "RSS 的前提：各环互相独立、接近正态分布、而且居中。环数少、加工总偏向一边时，统计结果偏乐观；有的公司会把 RSS 结果再放大约 1.5 倍留余量。",
      "RSS assumes the links are independent, roughly normal and centered. With few links, or a process that runs off-center, it is optimistic; some companies multiply the RSS result by about 1.5 for margin.",
    ),
    noteTitle: t("什么时候不准", "When it misleads"),
  },
  {
    title: t("收紧对的那一环", "Tighten the right link"),
    label: t("收紧公差", "Tighten"),
    say: t(
      "目标是缝隙 0.5 正负 0.2，现在的 RSS 是正负 0.34，超了。先收三个小环，都收到 0.02，也只降到 0.3。RSS 按平方相加，最大的一环说了算：夹具从 0.3 收到 0.1，就降到 0.18。",
      "The target is a gap of 0.5 plus or minus 0.2, and RSS is now plus or minus 0.34: too much. Tighten the three small links, all the way to 0.02, and it only drops to 0.3. RSS adds squares, so the biggest link rules: take the fixture from 0.3 to 0.1, and it drops to 0.18.",
    ),
    // 「先收三个小环」 a third in, 「夹具从」 about 70%.
    show: ({ c, at }) => {
      at(0.3, () => c.tolTo({ size: 0.02, hole: 0.02, boss: 0.02 }))
      at(0.68, () => c.tolTo({ ...DEFAULT_TOL, fixture: 0.1 }))
    },
    params: ({ s, c }) => {
      const st = gapStack(s)
      const sim = simulate(s.seed, s)
      const big = biggest(s)
      return (
        <>
          <Chain s={s} mode="screw" />
          <TolSliders s={s} c={c} />
          <Button size="sm" variant="ghost" className="mt-1" onClick={() => c.resetTol()}>
            <RotateCcw />
            {t("恢复默认公差", "Reset tolerances")}
          </Button>
          {sim.clash > 0 ? (
            <Hint tone="warning">
              {t(`放得太松：${N} 台里有 ${sim.clash} 台缝隙小于 0，面盖装不进去。`, `Too loose: ${sim.clash} of ${N} units have a gap below 0, and the cover won't go in.`)}
            </Hint>
          ) : st.rss > TARGET + 1e-9 ? (
            <Hint tone="warning">
              {t(
                `RSS 正负 ${st.rss.toFixed(2)}，还超出目标 ${TARGET.toFixed(2)}。占得最多的是「${big.name}」，${big.share}%：先收它。`,
                `RSS is ± ${st.rss.toFixed(2)}, still over the ${TARGET.toFixed(2)} target. “${big.name}” owns the most, ${big.share}%: tighten it first.`,
              )}
            </Hint>
          ) : (
            <Hint>{t(`RSS 正负 ${st.rss.toFixed(2)}，进了目标。`, `RSS is ± ${st.rss.toFixed(2)}, within target.`)}</Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>收紧公差要花钱：更好的模具、更多的检测，或者做一个装配夹具。</p>
        <p>所以先看每一环占总方差的百分比（公差的平方占多少），再决定收哪一环。±0.30 那一环的平方是 0.09，另外三环的平方加起来不到 0.03。</p>
      </>,
      <>
        <p>Tightening tolerances costs money: better tooling, more inspection, or an assembly fixture.</p>
        <p>So read each link's share of the total variance (how much its squared tolerance makes up) before you decide which to tighten. The ±0.30 link squared is 0.09; the other three squared add up to under 0.03.</p>
      </>,
    ),
    task: {
      label: t("不动夹具（留在 ±0.30），把另外三环都收到最小，看 RSS 能降到多少", "Leave the fixture at ±0.30, take the other three links to their minimum, and see how far RSS drops"),
      done: (s) => s.tol.fixture >= 0.3 - 1e-9 && s.tol.size <= 0.02 + 1e-9 && s.tol.hole <= 0.02 + 1e-9 && s.tol.boss <= 0.02 + 1e-9,
    },
  },
  {
    title: t("换个基准：缩短尺寸链", "Change the datum: shorten the chain"),
    label: t("定位基准", "Datum"),
    say: t(
      "另一个办法是缩短尺寸链。面盖边下做一根定位筋，直接靠着底壳开口的内壁；螺丝孔放大，只管压紧。链上只剩两环，公差一个没收，缝隙却稳多了。定位筋的间隙留大了，它就定不住。",
      "The other way is a shorter chain. A locating rib under the cover's edge bears right on the inside of the base's opening; the screw holes are opened up and only clamp. Two links are left: not one tolerance tightened, yet the gap is far steadier. Give the rib too much clearance, and it no longer locates.",
    ),
    // 「定位筋」 about a quarter in.
    show: ({ c, at }) => at(0.3, () => c.setMode("datum")),
    params: ({ s, c }) => {
      const st = gapStack(s)
      return (
        <div className="mt-2 space-y-2">
          <Choice
            name={t("定位", "Located")}
            value={s.mode}
            onChange={(m: Mode) => c.setMode(m)}
            options={[
              { value: "screw", label: t("螺丝孔定位", "By the screws") },
              { value: "datum", label: t("开口定位", "On the opening") },
            ]}
          />
          <ParamSlider
            className="px-0"
            label={t("定位筋间隙 ±", "Rib clearance ±")}
            value={s.tol.rib}
            min={0.02}
            max={0.3}
            step={0.01}
            onChange={(v) => {
              if (s.mode !== "datum") c.setMode("datum")
              c.setTol("rib", v)
            }}
            hint={t("定位筋和开口内壁之间留的间隙（示意值）", "The clearance between the rib and the opening wall (illustrative)")}
          />
          {s.mode === "datum" && st.rss > TARGET + 1e-9 && (
            <Hint tone="warning">
              {t(
                `定位筋间隙 ±${s.tol.rib.toFixed(2)} 太大：筋在开口里晃，定不住面盖。链上这一环又成了大头，RSS 正负 ${st.rss.toFixed(2)}，缝隙重新超出目标。`,
                `A rib clearance of ±${s.tol.rib.toFixed(2)} is too much: the rib rattles in the opening and no longer holds the cover. That link is the big one again, RSS ± ${st.rss.toFixed(2)}, and the gap is back out of target.`,
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>两个零件以同一个面为基准：面盖靠定位筋贴着底壳开口的内壁，缝隙只取决于定位筋到边的距离和定位筋的间隙。定位筋到边是同一个零件上相距很近的两处，公差小。</p>
        <p>螺丝孔比螺丝大一圈，不再参与定位。缩短尺寸链往往比收紧公差便宜：这里公差一个没收，只是换了定位的方式。</p>
      </>,
      <>
        <p>
          Both parts now work from the same surface: the cover's locating rib bears on the inside of the base's opening, so the gap depends only on the rib-to-edge distance and the rib's clearance. Rib to edge is two
          features close together on one part, so its tolerance is small.
        </p>
        <p>The screw holes are a size bigger than the screws and no longer locate anything. A shorter chain is often cheaper than tighter tolerances: here not one tolerance changed, only the way the cover is located.</p>
      </>,
    ),
    task: { label: t("把定位筋间隙放大，看缝隙什么时候又超出目标", "Open up the rib clearance and see when the gap goes out of target again"), done: (s) => s.mode === "datum" && gapStack(s).rss > TARGET + 1e-9 },
    extra: ({ s }) => (
      <>
        <Chain s={s} mode={s.mode} />
        {s.mode === "datum" && (
          <div className="mt-2 text-small text-muted-foreground">
            {t(`定位筋到边 ±${DATUM.local.toFixed(2)}，间隙 ±${s.tol.rib.toFixed(2)}：都是设计时定的数，示意值。`, `Rib to edge ±${DATUM.local.toFixed(2)}, clearance ±${s.tol.rib.toFixed(2)}: both set in the design; illustrative values.`)}
          </div>
        )}
      </>
    ),
    note: t(
      "这里的定位筋只在一侧，另一侧的缝要留出余量，吸收面盖整体尺寸的误差。常见的做法是：显眼的一侧用来定位，误差推到不显眼的一侧。",
      "The rib here is on one side only, so the opposite gap needs room to absorb the cover's overall size variation. A common choice: locate on the side people look at, and push the variation to the side they don't.",
    ),
    noteTitle: t("另一侧", "The other side"),
  },
  {
    title: t("段差：设计一个台阶，再加阴影线", "Flush: design in a step, add a shadow line"),
    label: t("设计台阶", "Designed step"),
    say: t(
      "段差在 0 上下波动：有的面盖凸出，有的凹下，凸出的边会挂手，看着翘边。干脆让面盖故意低一点，台阶比波动大，就不会反向。再在两条边上各做一个小倒角，接缝成了一条阴影线，零点几毫米的变化就不显眼了。",
      "The flush wanders either side of 0: some covers stand proud and some sit low, and a proud edge catches fingers and looks lifted. So sit the cover a little low on purpose, with a step bigger than the variation, and it never reverses. Then a small chamfer on both edges turns the seam into a shadow line, and a few tenths of a millimeter stop showing.",
    ),
    // 「故意低一点」 a little before halfway, 「小倒角」 three quarters.
    show: ({ c, at }) => {
      at(0.42, () => c.stepTo(0.2))
      at(0.76, () => c.setShadow(true))
    },
    params: ({ s, c }) => {
      const fs = flushStack(s)
      const sim = simulate(s.seed, s)
      return (
        <div className="mt-2 space-y-2">
          <ParamSlider
            className="px-0"
            label={t("设计台阶：面盖低于底壳", "Designed step: cover below the base")}
            value={s.designStep}
            min={-0.2}
            max={0.4}
            step={0.01}
            onChange={(v) => c.setDesignStep(v)}
            hint={t(`段差的波动：最坏 ±${fs.wc.toFixed(2)}，统计 ±${fs.rss.toFixed(2)}`, `Flush variation: worst case ±${fs.wc.toFixed(2)}, statistical ±${fs.rss.toFixed(2)}`)}
          />
          <Choice
            name={t("接缝的边", "Seam edges")}
            value={s.shadow ? "shadow" : "sharp"}
            onChange={(v) => c.setShadow(v === "shadow")}
            options={[
              { value: "sharp", label: t("锐边", "Sharp") },
              { value: "shadow", label: t(`${CHAMFER} 倒角阴影线`, `${CHAMFER} mm chamfer`) },
            ]}
          />
          {s.designStep < -0.005 ? (
            <Hint tone="warning">
              {t(
                `台阶反了：面盖设计得比底壳高 ${(-s.designStep).toFixed(2)}，${N} 台里 ${sim.proud} 台凸出。边缘挂手、反光，看着像翘起来。`,
                `The step goes the wrong way: the cover is designed ${(-s.designStep).toFixed(2)} above the base, and ${sim.proud} of ${N} stand proud. The edge catches fingers and light, and looks lifted.`,
              )}
            </Hint>
          ) : sim.proud > 0 ? (
            <Hint tone="warning">
              {t(
                `还有 ${sim.proud} 台面盖凸出：台阶比段差的波动小，有的台方向会反，同一批看着不一样。`,
                `${sim.proud} units still have the cover proud: the step is smaller than the flush variation, so on some units it reverses and the batch looks uneven.`,
              )}
            </Hint>
          ) : (
            <div className="text-small text-success">{t(`${N} 台全部不凸出：台阶方向一致`, `None of the ${N} is proud: the step always goes the same way`)}</div>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>段差平均为 0，恰恰意味着大约一半凸出、一半凹下。把注塑件收到 ±0.02 做到真正齐平，往往做不到，或者非常贵。</p>
        <p>台阶的大小看段差的波动：这里段差只有两环（柱高和面盖厚度），最坏 ±0.18，统计 ±0.13，台阶大过它，方向就不会反。阴影线的倒角也一样，要和缝隙的波动一起定。</p>
      </>,
      <>
        <p>An average flush of zero means roughly half proud and half low. Holding a molded part to ±0.02 for a true flush is often impossible, or very expensive.</p>
        <p>
          Size the step from the flush variation: here the flush has just two links (boss height and cover thickness), ±0.18 worst case and ±0.13 statistically, and a step bigger than that never reverses. The
          shadow-line chamfer is sized the same way, together with the gap's variation.
        </p>
      </>,
    ),
    task: {
      label: t("把台阶调小，找到刚好让 1000 台都不凸出的那个值", "Turn the step down and find the smallest one that keeps all 1000 from standing proud"),
      done: (s) => s.designStep >= 0 && s.designStep <= 0.15 && simulate(s.seed, s).proud === 0,
    },
    note: t(
      "台阶和倒角的大小要和段差、缝隙的波动一起定，这里的数都是示意。汽车的车门和翼子板、电子产品的上下壳都常用这种设计。",
      "Size the step and the chamfer together with the flush and gap variation; the numbers here are illustrative. Car doors against fenders and the halves of electronics housings use the same idea.",
    ),
    noteTitle: t("怎么定", "Sizing it"),
  },
]

/** 思路卡: the order, how to ask an agent for this housing, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定外观要求：缝隙 0.5 ± 0.2，面盖比底壳低一个设计台阶",
      "画尺寸链：从底壳开口出发，经过定位的特征，走到面盖的边；段差另算一条链",
      "按最坏情况和 RSS 各算一遍，超了就找占方差最大的那一环",
      "能缩短链就先缩短：面盖用定位筋贴着开口内壁定位，螺丝孔放大只负责压紧",
      "段差做成单向的设计台阶，台阶大于段差的波动；两条边各做一个小倒角当阴影线",
    ],
    prompt:
      "建一个两件的外壳，Z 朝上，原点在底壳底面中心。底壳外形 112×72×30（沿 X、Y、Z），侧壁厚 2，顶上是 6 厚的顶板，中间开口。面盖 100×60、厚 3，装进开口里，四周名义缝隙 0.5，所以开口是 101×61。底壳里两根螺丝柱，在 X 轴上，中心距 88；面盖用两颗螺丝固定，螺丝孔比螺丝大一圈，只负责压紧。面盖在 +X 一侧的边下做一根定位筋，贴着开口内壁定位。面盖顶面比底壳顶面低 0.2，面盖和开口的上边各做 0.3 的倒角。把缝隙、台阶、倒角做成参数 gap、step、chamfer。建完量一下四边的缝隙和面盖与底壳顶面的高差。",
    check: [
      "四边缝隙量出来是不是 0.5，面盖顶面是不是比底壳低 0.2：让它量，别只看截图",
      "台阶的方向：面盖低于底壳，不是反过来。段差名义为 0，等于让大约一半凸出、一半凹下",
      "面盖靠什么定位：定位筋贴着开口内壁、螺丝孔比螺丝大；要是靠螺丝孔定位，螺丝的间隙就进了尺寸链",
      "倒角是不是两条边都做了：面盖的上边和开口的上边",
      "让它做公差分析时，看用的是哪种：最坏情况直接相加，RSS 平方和开方。四环各 ±0.10：最坏 ±0.40，RSS ±0.20；RSS 的前提是各环独立、居中",
      "超差时先收占方差最大的那一环：一环 ±0.30、另外三环 ±0.08 到 ±0.10，三个小的收到 0，RSS 也只从 ±0.34 降到 ±0.30",
    ],
  },
  {
    order: [
      "Set the appearance target first: a 0.5 ± 0.2 gap, and the cover a designed step below the base",
      "Draw the chain: from the base's opening, through whatever locates the cover, to the cover's edge; the flush is a chain of its own",
      "Work it out by worst case and by RSS; if it's over, find the link that owns most of the variance",
      "Shorten the chain if you can: locate the cover with a rib on the opening wall, and open up the screw holes so they only clamp",
      "Make the flush a one-way designed step, bigger than the flush variation; chamfer both edges into a shadow line",
    ],
    prompt:
      "Build a two-part housing, Z up, origin at the center of the base's bottom face. The base is 112×72×30 overall (along X, Y, Z), with 2 mm side walls and a 6 mm thick top plate with an opening in it. The cover is 100×60 and 3 thick and sits in the opening with a 0.5 nominal gap all round, so the opening is 101×61. Two screw bosses in the base sit on the X axis, 88 apart; the cover is held by two screws through holes a size bigger than the screws, which only clamp. Under the cover's +X edge, a locating rib bears on the opening wall. The cover's top sits 0.2 below the base's top, and the top edges of the cover and the opening get a 0.3 chamfer. Make the gap, step and chamfer parameters gap, step and chamfer. When you're done, measure the gap on all four sides and the height difference between the cover's top and the base's.",
    check: [
      "Is the gap 0.5 on all four sides, and the cover's top 0.2 below the base's? Have it measured, don't go by a screenshot",
      "Which way does the step go: the cover below the base, not the other way round. A nominal flush of 0 means about half proud and half low",
      "What locates the cover: the rib on the opening wall, with screw holes bigger than the screws. If the screw holes locate it, the screws' clearance is in the chain",
      "Are both edges chamfered: the cover's top edge and the opening's?",
      "When you ask for a tolerance analysis, check which kind it is: worst case adds, RSS takes the root sum of squares. Four links of ±0.10: worst case ±0.40, RSS ±0.20; RSS assumes independent, centered links",
      "Out of spec? Tighten the link that owns most of the variance: with one link at ±0.30 and three at ±0.08 to ±0.10, taking the three small ones to 0 only brings RSS from ±0.34 to ±0.30",
    ],
  },
)

const lesson: LessonDef<GapState, GapFlushScene> = {
  id: "gap-flush",
  codes: ["6.5.1"],
  title: t("缝隙与段差", "Gap and flush"),
  create: (v, emit) => new GapFlushScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "缝隙和段差由一条尺寸链决定，每一环的误差都会传到接缝上",
      "最坏情况直接相加，统计（RSS）平方和开方；最大的那一环说了算，先收它",
      "缩短尺寸链（同一基准定位）往往比收紧公差便宜；设计台阶和阴影线把剩下的波动藏起来",
    ],
    [
      "Gap and flush come from a tolerance chain; every link's error reaches the seam",
      "Worst case adds tolerances, RSS adds their squares; the biggest link dominates, so tighten it first",
      "A shorter chain (locating from the same datum) is often cheaper than tighter tolerances; a designed step and a shadow line hide what variation is left",
    ],
  ),
  next: {
    to: "/learn/lesson/electronics-layout",
    label: t("电子件布局与开孔公差", "Electronics layout and opening tolerances"),
    text: t("同样的尺寸链，用来算外壳开孔要留多少余量。", "The same tolerance chain, used to size the clearance around housing openings."),
  },
  overlay: ({ s, c }) => <Panel s={s} c={c} />,
}

export default lesson
