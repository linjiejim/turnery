import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  CHART,
  CORDS,
  DEFAULTS,
  fillOf,
  fillTone,
  flexLeaks,
  leaksOf,
  lidBow,
  liftOf,
  minSqueeze,
  overSqueezed,
  pct,
  SealsScene,
  squeezeOf,
  squeezeTone,
  stuckOf,
  tooFull,
  type Cord,
  type IpId,
  type SealState,
  type Tone,
} from "./seals.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.5.3 「密封与 O 形圈」: squeeze, gland fill, room for swell, a plastic lid between screws, IP codes.
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step acts out its change on the
 * cut-open box, and turned too far the scene shows how the seal fails (a groove too deep leaks, too
 * shallow or too narrow holds the lid up, too full has no room to swell, too few screws bow the lid).
 */

const toneText = (tone: Tone) => (tone === "good" ? "text-success" : tone === "warn" ? "text-warning" : "text-destructive")
const toneRead = (tone: Tone) => (tone === "good" ? "success" : "warning") as "success" | "warning"

/** A horizontal gauge: the recommended band in green, the current value as a tick. */
function Gauge({ title, value, lo, hi, band, warnTo, tone }: { title: string; value: number; lo: number; hi: number; band: [number, number]; warnTo?: number; tone: Tone }) {
  const W = 248
  const x = (v: number) => 4 + ((Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo)) * (W - 8)
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between text-small">
        <span className="text-muted-foreground">{title}</span>
        <span className={cn("font-mono font-medium tabular", toneText(tone))}>{value.toFixed(1)}%</span>
      </div>
      <svg width={W} height={30} viewBox={`0 0 ${W} 30`} className="block text-foreground" aria-hidden>
        <rect x={4} y={6} width={W - 8} height={8} rx={2} fill="currentColor" fillOpacity={0.08} />
        {warnTo !== undefined && <rect x={x(warnTo)} y={6} width={x(hi) - x(warnTo)} height={8} className="text-destructive" fill="currentColor" fillOpacity={0.25} />}
        <rect x={x(band[0])} y={6} width={x(band[1]) - x(band[0])} height={8} className="text-success" fill="currentColor" fillOpacity={0.35} />
        <line x1={x(value)} x2={x(value)} y1={2} y2={18} stroke="currentColor" strokeWidth={2} className={toneText(tone)} />
        {[band[0], band[1]].map((b) => (
          <text key={b} x={x(b)} y={28} textAnchor="middle" fill="currentColor" className="text-caption text-muted-foreground tabular">
            {b}
          </text>
        ))}
      </svg>
    </div>
  )
}

const IP_TEXT: Record<IpId, { zh: string; en: string }> = {
  IPX4: { zh: "第二位 4：任何方向溅水，不能有有害影响", en: "Second digit 4: splashing water from any direction does no harm" },
  IPX7: { zh: "第二位 7：短时浸水。试验时最低点在水下 1 m，泡 30 min", en: "Second digit 7: temporary immersion. Tested with the lowest point 1 m under water for 30 min" },
  IPX8: { zh: "第二位 8：持续浸水。条件由厂家和用户约定，要比 7 更严", en: "Second digit 8: continuous immersion, under conditions agreed between maker and user, harsher than for 7" },
  IP6X: { zh: "第一位 6：完全防尘。粉尘箱试验后里面不能有灰", en: "First digit 6: dust-tight. No dust inside after the dust-chamber test" },
}

/** On a phone the panels would cover the cut-open groove: there they shrink to chips (`max-lg`). */
function SealPanel({ s }: { s: SealState }) {
  if (s.step === 5) {
    const [a, b] = s.ip === "IP6X" ? ["6", "X"] : ["X", s.ip.slice(3)]
    return (
      <>
        <SceneChip className="pointer-events-none absolute left-3 top-3 font-mono lg:hidden">{s.ip}</SceneChip>
        <div className="pointer-events-none absolute left-3 top-3 w-72 rounded-lg border bg-popover p-3 shadow-popover max-lg:hidden">
          <div className="text-small font-medium">{t("IP 代码（IEC 60529）", "IP code (IEC 60529)")}</div>
          <div className="mt-2 flex items-baseline gap-1 font-mono text-title">
            <span>IP</span>
            <span className={cn(a !== "X" && "text-primary")}>{a}</span>
            <span className={cn(b !== "X" && "text-primary")}>{b}</span>
          </div>
          <div className="mt-1 space-y-0.5 text-caption text-muted-foreground">
            <div>{t("第一位：固体和灰尘，0–6", "1st digit: solids and dust, 0–6")}</div>
            <div>{t("第二位：水，0–9", "2nd digit: water, 0–9")}</div>
          </div>
          <p className="mt-2 text-small">{byLocale(IP_TEXT[s.ip].zh, IP_TEXT[s.ip].en)}</p>
          <p className="mt-1 text-caption text-muted-foreground">{t("X：这一项没有给出，不等于 0。", "X: not stated, which isn't the same as 0.")}</p>
        </div>
      </>
    )
  }
  const d = s.cord
  const flex = s.step === 4
  // Between screws the lid can bow clear of the ring: no squeeze at all there, not a negative one.
  const sq = flex ? Math.max(0, minSqueeze(d, s.depth, s.screws, s.lidT)) : squeezeOf(d, s.depth)
  const sqTone: Tone = flex ? (s.cord - s.depth - lidBow(s.screws, s.lidT) < 0.2 ? "bad" : pct(sq) >= 20 ? "good" : "warn") : squeezeTone(d, s.depth)
  const fill = fillOf(d, s.depth, s.width, s.swell)
  const chart = CHART[d]
  return (
    <div className="pointer-events-none absolute left-3 top-3 space-y-2">
      <div className="flex flex-wrap gap-2 max-lg:max-w-56">
        <SceneChip>{t(`O 形圈线径 ${d.toFixed(2)} mm`, `O-ring cord ${d.toFixed(2)} mm`)}</SceneChip>
        {s.step <= 3 && <SceneChip>{t("剖视", "Section")}</SceneChip>}
        <SceneChip className="lg:hidden">
          {flex ? t("螺钉间压缩率", "Squeeze between screws") : t("压缩率", "Squeeze")}
          <span className={cn("font-mono font-medium", toneText(sqTone))}>{pct(sq).toFixed(1)}%</span>
        </SceneChip>
        <SceneChip className="lg:hidden">
          {t("填充率", "Fill")}
          <span className={cn("font-mono font-medium", toneText(fillTone(fill)))}>{pct(fill).toFixed(1)}%</span>
        </SceneChip>
      </div>
      <div className="w-72 rounded-lg border bg-popover p-3 shadow-popover max-lg:hidden">
        <div className="flex items-baseline justify-between text-small">
          <span className="font-medium">{t("静态端面密封", "Static face seal")}</span>
          <span className="text-caption text-muted-foreground">{t("Parker 手册", "Parker handbook")}</span>
        </div>
        <Gauge title={flex ? t("压缩率 · 螺钉之间最小", "Squeeze · lowest, between screws") : t("压缩率", "Squeeze")} value={pct(sq)} lo={0} hi={50} band={[20, 30]} tone={sqTone} />
        <Gauge title={s.swell > 0 ? t(`填充率 · 涨大 ${s.swell}% 后`, `Gland fill · after ${s.swell}% swell`) : t("填充率", "Gland fill")} value={pct(fill)} lo={40} hi={110} band={[60, 85]} warnTo={90} tone={fillTone(fill)} />
        <div className="mt-1 text-caption text-muted-foreground">
          {t(
            `设计表：槽深 ${chart.depth[0].toFixed(2)}–${chart.depth[1].toFixed(2)}，槽宽 ${chart.width[0].toFixed(2)}–${chart.width[1].toFixed(2)}`,
            `Chart: depth ${chart.depth[0].toFixed(2)}–${chart.depth[1].toFixed(2)}, width ${chart.width[0].toFixed(2)}–${chart.width[1].toFixed(2)}`,
          )}
        </div>
      </div>
    </div>
  )
}

const CORD_OPTS = CORDS.map((c) => ({ value: String(c), label: c.toFixed(2) }))

function GrooveSliders({ s, c, depth = true, width = true }: { s: SealState; c: SealsScene; depth?: boolean; width?: boolean }) {
  return (
    <div className="mt-3 space-y-1">
      {depth && <ParamSlider className="px-0" label={t("槽深", "Groove depth")} value={s.depth} min={1} max={5} step={0.05} onChange={(v) => c.setDepth(v)} />}
      {width && <ParamSlider className="px-0" label={t("槽宽", "Groove width")} value={s.width} min={2} max={8} step={0.05} onChange={(v) => c.setWidth(v)} />}
    </div>
  )
}

function SqueezeReadouts({ s, fill = false }: { s: SealState; fill?: boolean }) {
  const sqTone = toneRead(squeezeTone(s.cord, s.depth))
  return (
    <div className="mt-2">
      {fill && <Readout label={t("填充率", "Fill")} value={pct(fillOf(s.cord, s.depth, s.width)).toFixed(1)} unit="%" tone={toneRead(fillTone(fillOf(s.cord, s.depth, s.width)))} />}
      {!fill && <Readout label={t("压缩量", "Squeeze")} value={(s.cord - s.depth).toFixed(2)} unit="mm" tone={sqTone} />}
      <Readout label={t("压缩率", "Squeeze")} value={pct(squeezeOf(s.cord, s.depth)).toFixed(1)} unit="%" tone={sqTone} />
    </div>
  )
}

/** Why a groove the ring doesn't fit is a failure (steps 2–4). */
const STUCK_WHY = t(
  "圈的截面比槽还大，填充率超过 100%。橡胶压不小，盖子就停在半空；用螺钉硬拧，要么塑料壳裂，要么圈被挤进缝里啃坏。",
  "The ring's section is bigger than the groove's: over 100% fill. Rubber won't get smaller, so the lid stops short. Force it down with the screws and either the plastic cracks or the ring is squeezed into the gap and bitten.",
)

const STEPS: StepDef<SealState, SealsScene>[] = [
  {
    title: t("圈被压扁才密封", "A seal works by being squashed"),
    label: t("O 形圈", "O-ring"),
    say: t(
      "剖开一个带盖的圆盒：法兰上开一圈槽，O 形圈放在槽里。盖子压下来，把圈压扁。橡胶总想弹回原形，就一直顶着盖子和槽底，液体过不去。",
      "Here is a round box with a lid, cut in half: a groove runs round the flange, and the O-ring sits in it. The lid comes down and squashes the ring. Rubber keeps trying to spring back, so it keeps pushing on the lid and the groove bottom, and the fluid can't get past.",
    ),
    // 「盖子压下来」 a little before halfway.
    show: ({ c, at }) => at(0.38, () => c.closeLid()),
    params: ({ s, c }) => {
      const squeeze = Math.max(0, s.cord - s.depth - liftOf(s))
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("盖子离法兰", "Lid above flange")} value={liftOf(s)} min={0} max={6} step={0.1} onChange={(v) => c.setLift(v)} />
          <Readout label={t("圈被压扁", "Ring squashed by")} value={squeeze.toFixed(2)} unit="mm" tone={squeeze > 0 ? "success" : undefined} />
          {squeeze === 0 && <Hint>{t("圈还没被压扁：盖子要压到让圈变形，才挡得住液体。", "The ring isn't squashed yet: the lid has to deform it before it keeps fluid out.")}</Hint>}
        </>
      )
    },
    body: byLocale(
      <p>压扁的圈和盖子、槽底各贴出一条窄窄的接触带，这就是两条密封线。里面有压力时，圈被推向槽的外壁，贴得更紧。</p>,
      <p>The squashed ring presses a narrow band against the lid and another against the groove bottom: those are the two seal lines. With pressure inside, the ring is pushed against the groove's outer wall and seals even harder.</p>,
    ),
    task: { label: t("自己拖一下盖子的高度，看圈怎么被压扁", "Drag the lid's height yourself and watch the ring squash"), done: (s) => s.movedLid },
    terms: ["revolve"],
  },
  {
    title: t("压缩率：压多少", "Squeeze: how much"),
    label: t("压缩率", "Squeeze"),
    say: t(
      "压缩率，是线径减去槽深，再除以线径。槽挖得太深，圈只是碰到盖子，压缩量不到 0.2 mm，很快就失去回弹，开始漏水。端面密封常用的经验值是 20% 到 30%，3.53 mm 的圈，槽深约 2.65 mm。",
      "Squeeze is the cord diameter minus the groove depth, divided by the cord. Dig the groove too deep and the ring only touches the lid: squeezed by under 0.2 mm, it soon loses its spring and starts to leak. A common rule of thumb for face seals is 20 to 30%: for a 3.53 mm ring, a groove about 2.65 mm deep.",
    ),
    // 「槽挖得太深」 about a fifth in; 「经验值」 at about two thirds.
    show: ({ c, at }) => {
      at(0.22, () => c.depthTo(3.4))
      at(0.7, () => c.depthTo(DEFAULTS[3.53].depth))
    },
    params: ({ s, c }) => (
      <div className="mt-2">
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("线径", "Cord")}</span>
          <Segmented size="sm" value={String(s.cord)} onValueChange={(v) => c.setCord(Number(v) as Cord)} options={CORD_OPTS} aria-label={t("线径", "Cord diameter")} />
        </div>
        <GrooveSliders s={s} c={c} width={false} />
        <SqueezeReadouts s={s} />
        {stuckOf(s) ? (
          <Hint tone="warning">{t("槽太浅：", "Too shallow: ")}{STUCK_WHY}</Hint>
        ) : leaksOf(s) ? (
          <Hint tone="warning">
            {t(
              "压缩量不到约 0.2 mm：手册说几乎所有橡胶很快就完全永久变形，不再回弹，液体就从这里过去了。",
              "Squeezed by under about 0.2 mm: the handbook says almost every elastomer soon takes a complete set and stops pushing back, and the fluid gets past.",
            )}
          </Hint>
        ) : overSqueezed(s) ? (
          <Hint tone="warning">{t("压缩率超过 30%：橡胶应力大、老化快，合盖也更费力。", "Over 30% squeeze: the rubber is highly stressed and ages faster, and the lid takes more force to close.")}</Hint>
        ) : null}
      </div>
    ),
    body: byLocale(
      <>
        <p>盖子直接压在法兰上时，槽深就决定了压缩率。20–30% 出自 Parker《O 形圈手册》的端面密封设计表：3.53 mm 线径配 2.57–2.72 mm 槽深。</p>
        <p>反过来，压得太重，橡胶应力大、老化快，合盖也费力；槽浅到圈的截面放不进去，盖子就合不上了。</p>
      </>,
      <>
        <p>When the lid comes down on the flange itself, the groove depth sets the squeeze. The 20–30% comes from the face seal design chart in Parker's O-Ring Handbook: a 3.53 mm cord in a 2.57–2.72 mm deep groove.</p>
        <p>The other way round, squeeze much harder and the rubber is highly stressed, ages faster and takes more force to close; make the groove so shallow that the ring's section doesn't fit, and the lid won't close at all.</p>
      </>,
    ),
    task: { label: t("把槽深调到漏水，再调回 20–30%", "Set the groove deep enough to leak, then back to 20–30%"), done: (s) => s.sawLeak && s.tunedSqueeze },
    extra: ({ c }) => (
      <Predict
        question={t("槽深做到 3.40 mm，圈还碰得到盖子。会怎样？", "Make the groove 3.40 mm deep. The ring still touches the lid. What happens?")}
        options={byLocale(
          ["能密封，碰到就行", "新的时候勉强贴着，很快就漏", "压得太紧，盖子合不上"],
          ["It seals: touching is enough", "It barely touches when new and soon leaks", "It's too tight and the lid won't close"],
        )}
        answer={1}
        explain={t(
          "只压了 0.13 mm。手册说压缩量不到约 0.2 mm 时，几乎所有橡胶很快就完全永久变形，不再回弹，液体就从这里过去了。",
          "It's squeezed by only 0.13 mm. The handbook says that below about 0.2 mm almost every elastomer soon takes a complete compression set and stops pushing back, and the fluid gets past.",
        )}
        onReveal={() => c.replayClose({ depth: 3.4 })}
      />
    ),
    note: t(
      "槽在 CAD 里通常是一次旋转切除或沿路径的扫描切除。把线径、槽深、槽宽做成参数，换圈时一起改。",
      "In CAD the groove is usually one revolved cut, or a swept cut along a path. Make cord, depth and width parameters so they change together when you change the ring.",
    ),
    noteTitle: t("建模", "Modelling"),
    terms: ["cut", "sweep"],
  },
  {
    title: t("填充率：给橡胶留地方", "Gland fill: room for the rubber"),
    label: t("填充率", "Gland fill"),
    say: t(
      "橡胶几乎压不缩，压扁了只会变宽，所以槽要比圈宽。填充率是圈的截面积除以槽的截面积。槽太窄，圈没地方去，盖子就压不下来。经验值是 60% 到 85%。",
      "Rubber hardly compresses: squashed, it only gets wider, so the groove must be wider than the ring. Gland fill is the ring's cross-section over the groove's. Make the groove too narrow and the ring has nowhere to go: the lid won't come down. The rule of thumb is 60 to 85%.",
    ),
    // 「槽太窄」 a little past halfway; 「经验值」 near the end.
    show: ({ c, at }) => {
      at(0.52, () => c.widthTo(3.6))
      at(0.8, () => c.widthTo(DEFAULTS[3.53].width))
    },
    params: ({ s, c }) => {
      const fill = pct(fillOf(s.cord, s.depth, s.width))
      return (
        <div className="mt-2">
          <GrooveSliders s={s} c={c} depth={false} />
          <SqueezeReadouts s={s} fill />
          {stuckOf(s) ? (
            <Hint tone="warning">{STUCK_WHY}</Hint>
          ) : tooFull(s) ? (
            <Hint tone="warning">{t("空隙不到 10%：公差、受热膨胀、溶胀一来，圈就没地方去。", "Under 10% void: tolerances, heat or swell, and the ring has nowhere to go.")}</Hint>
          ) : fill < 60 ? (
            <Hint>{t("槽太宽也不好：占法兰的地方，圈在槽里没有依靠，装配时容易跑偏。", "Too wide isn't good either: it takes up flange space, and the ring has nothing to rest against, so it wanders during assembly.")}</Hint>
          ) : null}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>手册建议填充率 60–85%，最好约 75%；任何密封槽都至少留 10% 的空隙，给公差、受热膨胀和溶胀留地方。</p>
        <p>槽也不是越宽越好：占法兰的地方，圈在槽里没有依靠，装配时容易跑偏。槽深同时影响压缩率和填充率，两个要一起满足。</p>
      </>,
      <>
        <p>The handbook recommends 60–85% fill, ideally about 75%, and says every seal groove needs at least 10% empty space, for tolerances, thermal expansion and swell.</p>
        <p>Wider isn't always better: a wide groove takes up flange space, and the ring has nothing to rest against, so it wanders during assembly. The depth sets both the squeeze and the fill, and both have to be right.</p>
      </>,
    ),
    task: { label: t("把槽调窄到盖子合不上，再调回 60–85%", "Narrow the groove until the lid won't close, then back to 60–85%"), done: (s) => s.sawStuck && s.tunedFill },
    extra: ({ c }) => (
      <Predict
        question={t("把槽宽改成 3.60 mm，比压扁的圈还窄。盖子能合上吗？", "Make the groove 3.60 mm wide, narrower than the squashed ring. Will the lid close?")}
        options={byLocale(
          ["能，橡胶会被压缩", "合不上：圈没地方去，把盖子顶住", "能合上，而且密封更好"],
          ["Yes, the rubber compresses", "No: the ring has nowhere to go and holds the lid up", "Yes, and it seals better"],
        )}
        answer={1}
        explain={STUCK_WHY}
        onReveal={() => c.replayClose({ width: 3.6 })}
      />
    ),
  },
  {
    title: t("受热和溶胀：留余量", "Heat and swell: leave a margin"),
    label: t("受热溶胀", "Swell"),
    say: t(
      "橡胶受热膨胀得比大多数塑料和金属都多，碰到不合适的油或溶剂还会溶胀。这个槽填到了 95%，圈涨大 10% 就装不下，把盖子顶开，挤进缝里被啃坏。把槽放宽，填充率留在 85% 以内，涨大以后还有地方。",
      "Heated, rubber expands more than most plastics and metals, and the wrong oil or solvent makes it swell too. This groove is 95% full: grown 10%, the ring no longer fits, pushes the lid open and gets squeezed into the gap and bitten. Widen the groove to keep the fill within 85%, and there's still room after it grows.",
    ),
    // 「圈涨大 10%」 a little before halfway; 「把槽放宽」 at about three quarters.
    show: ({ c, at }) => {
      at(0.4, () => c.swellTo(10))
      at(0.72, () => c.widthTo(DEFAULTS[3.53].width))
    },
    params: ({ s, c }) => (
      <div className="mt-2">
        <ParamSlider className="px-0" label={t("胶圈涨大", "Ring swell")} unit="%" value={s.swell} min={0} max={15} step={0.5} onChange={(v) => c.setSwell(v)} />
        <GrooveSliders s={s} c={c} depth={false} />
        <div className="mt-2">
          <Readout label={t("设计填充率", "Design fill")} value={pct(fillOf(s.cord, s.depth, s.width)).toFixed(1)} unit="%" tone={toneRead(fillTone(fillOf(s.cord, s.depth, s.width)))} />
          <Readout label={t("涨大后", "Swollen")} value={pct(fillOf(s.cord, s.depth, s.width, s.swell)).toFixed(1)} unit="%" tone={toneRead(fillTone(fillOf(s.cord, s.depth, s.width, s.swell)))} />
        </div>
        {stuckOf(s) ? (
          <Hint tone="warning">
            {t("涨大以后超过 100%：圈把盖子顶开，挤进缝里被啃坏。把槽放宽，让设计填充率回到 85% 以内。", "Over 100% once swollen: the ring pushes the lid open and is squeezed into the gap and bitten. Widen the groove to bring the design fill back within 85%.")}
          </Hint>
        ) : tooFull(s) ? (
          <Hint tone="warning">{t("空隙不到 10%：再热一点、再涨一点，圈就没地方去了。", "Under 10% void: a little more heat or swell, and the ring has nowhere left to go.")}</Hint>
        ) : null}
      </div>
    ),
    body: byLocale(
      <>
        <p>这就是填充率上限留在 85% 的原因：85% 的槽，圈涨大 10% 以后约 94%，还装得下。手册里甚至有圈受热把钢制槽撑破的例子。</p>
        <p>涨多少取决于橡胶和它碰到的液体，所以选圈的材料时，要看它和这种液体合不合得来。</p>
      </>,
      <>
        <p>That is why the fill stops at 85%: a groove 85% full is about 94% full once the ring grows 10%, and it still fits. The handbook even mentions rings that burst a steel gland when heated.</p>
        <p>How much it grows depends on the rubber and the fluid it meets, so when you pick the ring's material, check that it gets on with that fluid.</p>
      </>,
    ),
    task: { label: t("自己拖一下胶圈涨大，看填充率怎么跟着涨", "Drag the ring swell yourself and watch the fill rise with it"), done: (s) => s.triedSwell },
    extra: ({ c }) => (
      <Predict
        question={t("这个槽的填充率是 95%。圈受热、溶胀后涨大 10%，会怎样？", "This groove is 95% full. Heat and swell make the ring 10% bigger. What happens?")}
        options={byLocale(["没影响，盖子压着它", "超过 100%：顶开盖子，挤进缝里", "圈会自己变细"], ["Nothing: the lid holds it down", "It goes over 100%: the lid is pushed open and rubber squeezes into the gap", "The ring gets thinner by itself"])}
        answer={1}
        explain={t("95% × 1.1 ≈ 104%，槽装不下了。设计时按 60–85% 做，涨大以后还有地方。", "95% × 1.1 ≈ 104%, more than the groove holds. Design for 60–85% and there's still room after it swells.")}
        onReveal={() => c.replaySwell()}
      />
    ),
  },
  {
    title: t("塑料盖会在螺钉之间拱起", "A plastic lid bows between screws"),
    label: t("螺钉间距", "Screw spacing"),
    say: t(
      "前面都当盖子是刚性的。塑料盖被一圈胶圈顶着，在两颗螺钉之间会拱起，那里压得最轻，漏水常从这里开始。加螺钉、加厚盖子或加筋，让最弱的地方也压够。",
      "So far the lid was rigid. A plastic lid, pushed up by the ring all the way round, bows between two screws: the squeeze is lightest there, and that's where leaks often start. Add screws, thicken the lid or add ribs, so even the weakest spot is squeezed enough.",
    ),
    // 「加螺钉」 at about two thirds.
    show: ({ c, at }) => at(0.7, () => c.screwsTo(6)),
    params: ({ s, c }) => (
      <div className="mt-2">
        <ParamSlider className="px-0" label={t("螺钉数", "Screws")} unit="" value={s.screws} min={3} max={8} onChange={(v) => c.setFlex({ screws: v })} />
        <ParamSlider className="px-0" label={t("盖子厚度", "Lid thickness")} value={s.lidT} min={2} max={5} step={0.1} onChange={(v) => c.setFlex({ lidT: v })} />
        <div className="mt-2">
          <Readout label={t("螺钉间拱起", "Bow between screws")} value={lidBow(s.screws, s.lidT).toFixed(2)} unit="mm" />
          <Readout
            label={t("最小压缩率", "Lowest squeeze")}
            value={Math.max(0, pct(minSqueeze(s.cord, s.depth, s.screws, s.lidT))).toFixed(1)}
            unit="%"
            tone={pct(minSqueeze(s.cord, s.depth, s.screws, s.lidT)) >= 20 ? "success" : "warning"}
          />
        </div>
        {flexLeaks(s) && (
          <Hint tone="warning">
            {t(
              "螺钉之间压缩量不到约 0.2 mm：盖子拱起来，几乎没压着圈，这里先漏。加螺钉、加厚盖子或加筋。",
              "Squeezed by under about 0.2 mm between the screws: the lid bows up and barely presses on the ring, so it leaks there first. Add screws, thicken the lid or add ribs.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <p>所以压缩率要按一圈里最弱的地方查，不能只看螺钉旁边。筋能让盖子变硬，又不用整块加厚。</p>,
      <p>So check the squeeze at the weakest spot round the ring, not next to a screw. Ribs stiffen the lid without thickening all of it.</p>,
    ),
    task: { label: t("螺钉减回 4 颗，只加厚盖子，让螺钉之间也压够 20%", "Back to 4 screws: make the lid thicker until the squeeze between them reaches 20%"), done: (s) => s.flexOk },
    note: t(
      "拱起量用简化模型估算：和螺钉间距的四次方成正比，和盖厚的三次方成反比（像一块板）。数值只是示意，真实产品要做有限元分析或实测。",
      "The bow comes from a simplified model: proportional to the screw spacing to the fourth power and inversely to the lid thickness cubed, like a plate. The numbers are illustrative; for a real product use FEA or measure it.",
    ),
    noteTitle: t("简化", "Simplified"),
  },
  {
    title: t("IP 等级：靠测试证明", "IP ratings: proven by test"),
    label: t("IP 等级", "IP rating"),
    say: t(
      "防水防尘的能力用 IP 等级表示，第一位数字管灰尘，第二位管水。第二位是 4，挡得住溅水；是 7，能短时泡在水里。等级不是算出来的，要拿样机按标准去测。最好用老化、跌落过的样机。",
      "How well an enclosure keeps out dust and water is given as an IP rating: the first digit is for dust, the second for water. A second digit of 4 holds off splashing; 7 survives a short time under water. A rating isn't calculated: you test prototypes to the standard, ideally ones that have been aged and dropped.",
    ),
    // 「第一位数字管灰尘」, 「是 4」, 「是 7」.
    show: ({ c, at }) => {
      at(0.18, () => c.showIp("IP6X"))
      at(0.36, () => c.showIp("IPX4"))
      at(0.5, () => c.showIp("IPX7"))
    },
    params: ({ s, c }) => (
      <Segmented
        className="mt-2"
        size="sm"
        value={s.ip}
        onValueChange={(v) => c.setIp(v)}
        options={(["IPX4", "IPX7", "IPX8", "IP6X"] as const).map((value) => ({ value, label: value }))}
        aria-label={t("IP 等级", "IP rating")}
      />
    ),
    body: byLocale(
      <>
        <p>产品页上的 IP67、IP68 来自国际标准 IEC 60529：第一位数字 0–6，管灰尘和异物；第二位 0–9，管水。没给出的一位写 X，不等于 0。</p>
        <p>前面这些计算让设计一开始就站得住，但不能代替试验。</p>
      </>,
      <>
        <p>The IP67 or IP68 on a product page comes from the international standard IEC 60529: the first digit, 0–6, is about dust and objects; the second, 0–9, about water. A digit that isn't stated is written X, which isn't the same as 0.</p>
        <p>The calculations above make a design that should pass; they don't replace the test.</p>
      </>,
    ),
    task: { label: t("自己点几个等级，看各测什么", "Pick a few ratings yourself and see what each one tests"), done: (s) => s.ipSeen.length >= 3 },
  },
]

/** 思路卡: the order, how to ask an agent for this box, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "旋转出带法兰的盒体，盖子直接压在法兰上（端面密封）",
      "在法兰顶面旋转切除一圈矩形槽，O 形圈靠着槽的外壁",
      "按线径定槽深：压缩率约 20–30%，压缩量不少于约 0.2 mm",
      "按截面积定槽宽：填充率约 60–85%，涨大以后也装得下",
      "按螺钉之间最弱的地方检查压缩率：不够就加螺钉、加厚盖子或加筋",
      "线径、槽深、槽宽做成参数，换圈时一起改；IP 等级最后靠样机测试",
    ],
    prompt:
      "建一个带端面密封的圆盒，Z 朝上。盒体：在前视基准面（XZ）上画半截面，绕 Z 轴旋转；外径 68、高 16，中间的内腔直径 36、深 13（底厚 3），顶上留出宽 16 的环形法兰。密封槽：在法兰顶面旋转切除一圈矩形槽，槽外壁直径 56、槽宽 4.7、槽深 2.65，配线径 3.53 mm 的 O 形圈（压缩率约 25%，填充率约 79%）。盖子：直径 68、厚 2.5 的圆板，直接压在法兰上，用 6 颗螺钉固定，孔位均布在直径 62 的圆上，避开密封槽。把线径、槽深、槽宽、盖厚、螺钉数做成参数。建完量出槽深和槽宽，并算出压缩率和填充率。",
    check: [
      "槽深、槽宽要量出来再算一遍：压缩率在 20–30%，填充率在 60–85%",
      "槽是不是挖得太深：压缩量不到约 0.2 mm，新的时候碰得到盖子，很快就漏",
      "槽是不是太窄、太浅：填充率接近或超过 100%，盖子合不上；至少留 10% 空隙给公差、受热和溶胀",
      "换了线径，槽深、槽宽有没有跟着改：换粗圈不改槽，填充率可能超过 100%",
      "螺钉之间压得够不够：塑料盖在那里拱起，压缩率最低。不够就加螺钉、加厚盖子或加筋，挖深槽只会更糟；拱起量要做有限元分析或实测",
      "IP 等级要拿样机按标准测，模型和计算只能说明设计站得住",
    ],
  },
  {
    order: [
      "Revolve a box with a flange; the lid comes down on the flange itself (a face seal)",
      "Revolve-cut a rectangular groove round the top of the flange, the O-ring against its outer wall",
      "Set the depth from the cord: about 20–30% squeeze, and never less than about 0.2 mm",
      "Set the width from the areas: about 60–85% fill, so it still fits once it grows",
      "Check the squeeze at the weakest spot, between screws: if it's short, add screws, a thicker lid or ribs",
      "Make cord, depth and width parameters that change together; the IP rating comes from testing prototypes",
    ],
    prompt:
      "Build a round box with a face seal, Z up. The body: sketch the half section on the Front plane (XZ) and revolve it about Z; 68 across and 16 high, with a cavity 36 across and 13 deep (a 3 mm floor), leaving a ring-shaped flange 16 wide on top. The seal groove: revolve-cut a rectangular groove into the top of the flange, its outer wall 56 across, 4.7 wide and 2.65 deep, for an O-ring with a 3.53 mm cord (about 25% squeeze, about 79% fill). The lid: a disc 68 across and 2.5 thick that comes down on the flange itself, held by 6 screws evenly spaced on a 62 mm circle, clear of the groove. Make cord, groove depth, groove width, lid thickness and screw count parameters. When you're done, measure the groove's depth and width and work out the squeeze and the fill.",
    check: [
      "Measure the groove's depth and width and work it out again: squeeze 20–30%, fill 60–85%",
      "Is the groove too deep? Under about 0.2 mm of squeeze it touches the lid when new and soon leaks",
      "Is it too narrow or too shallow? Near or over 100% fill the lid won't close; leave at least 10% for tolerances, heat and swell",
      "Did depth and width change with the cord? A thicker ring in the same groove can push the fill over 100%",
      "Is it squeezed enough between screws? A plastic lid bows there and the squeeze is lowest. Add screws, a thicker lid or ribs; a deeper groove only makes it worse. Check the bow with FEA or a test",
      "An IP rating comes from testing prototypes to the standard; the model and the sums only show the design should hold",
    ],
  },
)

const lesson: LessonDef<SealState, SealsScene> = {
  id: "seals",
  codes: ["6.5.3"],
  title: t("密封与 O 形圈", "Seals and O-ring grooves"),
  create: (v, emit) => new SealsScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "压缩率 =（线径 − 槽深）÷ 线径：静态端面密封约 20–30%，压缩量不少于约 0.2 mm",
      "填充率 = 圈截面 ÷ 槽截面：60–85%，至少留 10% 空隙给公差、受热和溶胀",
      "塑料盖在螺钉之间会拱起，按最弱处检查压缩率；IP 等级（IEC 60529）要靠测试证明",
    ],
    [
      "Squeeze = (cord − groove depth) ÷ cord: about 20–30% for a static face seal, and never less than about 0.2 mm",
      "Gland fill = ring section ÷ groove section: 60–85%, leaving at least 10% for tolerances, heat and swell",
      "A plastic lid bows between screws, so check the squeeze at the weakest spot; an IP rating (IEC 60529) is proven by test",
    ],
  ),
  next: {
    to: "/learn/lesson/living-hinge",
    label: t("活动铰链", "Living hinges"),
    text: t("盒子和盖子能不能是同一个零件？", "Can a box and its lid be one part?"),
  },
  overlay: ({ s }) => <SealPanel s={s} />,
}

export default lesson
