import * as React from "react"
import { RotateCcw } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  breakEvens,
  cheapest,
  enabled,
  oneOffEach,
  oneOffTotal,
  pairBreakEven,
  procOf,
  PROCS,
  Q_MAX,
  qty,
  RANGES,
  ruledOut,
  times,
  unitCost,
  usable,
  yuan,
  type Need,
  type ProcId,
} from "./process-cost.model"
import { ProcessScene, trouble, zl, zr, type CostState } from "./process-cost.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 4.0.1 「增材、减材、钣金成形、注塑总览：按数量选工艺」: unit cost by quantity, break-even points, and the
 * factors cost doesn't cover. Played (docs/specs/2026-11-30-lesson-playback.md): the quantity runs, the
 * mould cost drops, the part is redesigned for sheet metal, requirements cross processes out; a wrong
 * pick (a mould for one part, printing at 100,000, sheet metal with bosses, a mould in two weeks) is
 * flagged on the part and explained here.
 */

const HOW: Record<ProcId, string> = {
  fdm: t("喷头把熔化的塑料丝一层层挤出来，堆成零件", "A nozzle lays down molten filament, layer on layer"),
  sla: t("光把液态树脂逐层固化，零件倒挂在平台上长出来", "Light cures liquid resin layer by layer; the part hangs from the platform"),
  sls: t("激光把尼龙粉逐层烧结，零件埋在粉里，不用支撑", "A laser sinters nylon powder layer by layer; the part sits in powder, no supports"),
  cnc: t("刀具从整块料里铣掉不要的部分", "A cutter mills away everything that isn't the part"),
  urethane: t("先做一个母模，翻出硅胶模，再把聚氨酯浇进去", "Make a master, cast a silicone mould around it, then pour polyurethane in"),
  injection: t("熔融塑料高压注进钢模，冷却后开模顶出", "Molten plastic is injected into a steel mould, cooled, then ejected"),
  sheet: t("激光切出平板展开料，再折弯成形", "A flat blank is laser cut, then bent to shape"),
}

const CW = 300
const CH = 200
const PL = 40
const PR = 6
const PT = 6
const PB = 20
const xq = (q: number) => PL + (Math.log10(q) / 5) * (CW - PL - PR)
const yc = (c: number) => PT + (1 - Math.min(5, Math.max(0, Math.log10(c))) / 5) * (CH - PT - PB)

/** Quantities to sample a curve at: a log grid, plus every quantity up to 1,000 for the casting sawtooth (finer is under a pixel). */
const GRID = (() => {
  const set = new Set<number>()
  for (let i = 0; i <= 260; i++) set.add(Math.round(Math.pow(Q_MAX, i / 260)))
  for (let q = 1; q <= 1000; q++) set.add(q)
  return [...set].sort((a, b) => a - b)
})()

/** Unit cost against quantity, both on log scales; fills the panel's width. */
function CostChart({ s, c }: { s: CostState; c: ProcessScene }) {
  const { assume, allowSheet } = s
  const curves = React.useMemo(
    () =>
      PROCS.filter((p) => allowSheet || p.id !== "sheet").map((p) => ({
        p,
        d: GRID.map((q, i) => `${i ? "L" : "M"} ${xq(q).toFixed(1)} ${yc(unitCost(assume[p.id], q)).toFixed(1)}`).join(" "),
      })),
    [assume, allowSheet],
  )
  const breaks = React.useMemo(() => breakEvens(assume, enabled(allowSheet)), [assume, allowSheet])
  const best = cheapest(assume, s.q, enabled(allowSheet))
  return (
    <svg viewBox={`0 0 ${CW} ${CH}`} className="mt-3 block h-auto w-full text-foreground" aria-label={t("单件成本随数量变化", "Unit cost against quantity")}>
      {[1, 10, 100, 1000, 10000, 100000].map((v) => (
        <g key={v} className="text-faint-foreground">
          <line x1={PL} x2={CW - PR} y1={yc(v)} y2={yc(v)} stroke="currentColor" strokeOpacity={0.25} />
          <text x={PL - 4} y={yc(v) + 4} textAnchor="end" fill="currentColor" className="text-caption tabular">
            {v >= 1000 ? `¥${v / 1000}k` : `¥${v}`}
          </text>
          <line x1={xq(v)} x2={xq(v)} y1={PT} y2={CH - PB} stroke="currentColor" strokeOpacity={0.12} />
          <text x={xq(v)} y={CH - 6} textAnchor={v === 1 ? "start" : v === 100000 ? "end" : "middle"} fill="currentColor" className="text-caption tabular">
            {v >= 1000 ? `${v / 1000}k` : v}
          </text>
        </g>
      ))}
      {curves.map(({ p, d }) => (
        <path
          key={p.id}
          d={d}
          fill="none"
          className={cn(p.tone, "cursor-pointer")}
          stroke="currentColor"
          strokeWidth={p.id === best || p.id === s.proc ? 2.4 : 1.3}
          strokeDasharray={p.dash}
          strokeLinejoin="round"
          onClick={() => c.pick(p.id)}
        />
      ))}
      <line x1={xq(s.q)} x2={xq(s.q)} y1={PT} y2={CH - PB} stroke="currentColor" strokeDasharray="3 3" />
      {s.step >= 2 &&
        breaks.map((b) => (
          <g key={`${b.from}-${b.to}-${b.q}`}>
            <circle cx={xq(b.q)} cy={yc(unitCost(assume[b.to], b.q))} r={4} className="text-foreground" fill="none" stroke="currentColor" strokeWidth={1.5} />
            <text x={xq(b.q) + 6} y={yc(unitCost(assume[b.to], b.q)) - 6} fill="currentColor" className="text-caption tabular font-medium">
              {qty(b.q)}
            </text>
          </g>
        ))}
    </svg>
  )
}

/** Each process's unit cost at the current quantity, two columns; click one to see it made. Requirements cross some out. */
function Legend({ s, c }: { s: CostState; c: ProcessScene }) {
  const ids = enabled(s.allowSheet)
  const best = cheapest(s.assume, s.q, usable(s.allowSheet, s.needs))
  return (
    <div className="mt-2">
      <div className="grid grid-cols-2 gap-x-1 gap-y-0.5">
        {PROCS.filter((p) => ids.includes(p.id)).map((p) => {
          const out = ruledOut(p.id, s.needs) !== null
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => c.pick(p.id)}
              className={cn("flex min-w-0 items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-left text-small hover:bg-accent", p.id === s.proc && "bg-selected")}
            >
              <svg width={18} height={8} className={cn("shrink-0", p.tone)} aria-hidden>
                <line x1={1} x2={17} y1={4} y2={4} stroke="currentColor" strokeWidth={2} strokeDasharray={p.dash} />
              </svg>
              <span className={cn("min-w-0 flex-1 truncate", out && "text-faint-foreground line-through")}>{p.short}</span>
              <span className={cn("font-mono text-caption tabular", p.id === best ? "font-medium text-success" : "text-muted-foreground")}>{yuan(unitCost(s.assume[p.id], s.q))}</span>
            </button>
          )
        })}
      </div>
      <div className="mt-1 px-1.5 text-caption text-muted-foreground">
        {s.needs.length
          ? t("单件成本 · 示意价（人民币）· 划掉的是需求排除的 · 绿色是剩下的里最便宜的", "Unit cost · illustrative prices (CNY) · crossed out: ruled out by a requirement · green: cheapest of the rest")
          : t("单件成本 · 示意价（人民币）· 绿色为当前最便宜", "Unit cost · illustrative prices (CNY) · green is cheapest now")}
      </div>
    </div>
  )
}

/** Quantity on a log scale, 1 … 100,000. */
function QtySlider({ s, c }: { s: CostState; c: ProcessScene }) {
  const v = Math.round(Math.log10(s.q) * 100)
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between text-small">
        <label htmlFor="pc-qty" className="font-medium">
          {t("数量", "Quantity")}
        </label>
        <span className="font-mono tabular">{t(`${qty(s.q)} 件`, `${qty(s.q)} ${s.q === 1 ? "part" : "parts"}`)}</span>
      </div>
      <input id="pc-qty" type="range" min={0} max={500} step={1} value={v} onChange={(e) => c.setQ(Math.max(1, Math.round(Math.pow(10, Number(e.target.value) / 100))))} className="mt-1 block h-5 w-full cursor-pointer accent-primary" />
      <div className="text-caption text-muted-foreground">{t("对数刻度：每一大格是 10 倍", "Log scale: each major step is ten times more")}</div>
    </div>
  )
}

function Picker({ s, c }: { s: CostState; c: ProcessScene }) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-1.5">
      {PROCS.map((p) => (
        <Button key={p.id} size="sm" variant={p.id === s.proc ? "primary" : "secondary"} className="justify-start" onClick={() => c.pick(p.id)}>
          {p.name.split(/[（(]/)[0].trim()}
        </Button>
      ))}
    </div>
  )
}

function Assumptions({ s, c }: { s: CostState; c: ProcessScene }) {
  const a = s.assume[s.proc]
  const big = s.proc === "injection"
  const tooling = s.proc === "injection" || s.proc === "urethane"
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2">
      <div className="text-small font-medium">{t(`${procOf(s.proc).name}的假设`, `Assumptions for ${procOf(s.proc).name}`)}</div>
      <ParamSlider className="px-0" label={t("一次性费用（编程、夹具、母模）", "One-off cost (programming, fixtures, master)")} unit="¥" value={a.setup} min={RANGES.setup.min} max={RANGES.setup.max} step={RANGES.setup.step} onChange={(v) => c.setAssume(s.proc, { setup: v })} />
      {big && (
        <ParamSlider
          className="px-0"
          label={t("模具费（千元）", "Mould cost (¥ thousand)")}
          unit=""
          value={a.tool / 1000}
          min={RANGES.toolBig.min / 1000}
          max={RANGES.toolBig.max / 1000}
          step={RANGES.toolBig.step / 1000}
          onChange={(v) => c.setAssume(s.proc, { tool: v * 1000 })}
        />
      )}
      {tooling && !big && (
        <ParamSlider className="px-0" label={t("每副硅胶模", "Each silicone mould")} unit="¥" value={a.tool} min={RANGES.tool.min} max={RANGES.tool.max} step={RANGES.tool.step} onChange={(v) => c.setAssume(s.proc, { tool: v })} />
      )}
      {s.proc === "urethane" && <ParamSlider className="px-0" label={t("每副硅胶模能浇的件数", "Castings per silicone mould")} unit={t("件", "pcs")} value={a.life} min={RANGES.life.min} max={RANGES.life.max} step={RANGES.life.step} onChange={(v) => c.setAssume(s.proc, { life: v })} />}
      <ParamSlider className="px-0" label={t("每件费用（材料、机时、人工）", "Per-part cost (material, machine time, labour)")} unit="¥" value={a.part} min={RANGES.part.min} max={RANGES.part.max} step={RANGES.part.step} onChange={(v) => c.setAssume(s.proc, { part: v })} />
      <Button size="sm" variant="ghost" onClick={() => c.resetAssume()}>
        <RotateCcw />
        {t("恢复默认假设", "Reset assumptions")}
      </Button>
    </div>
  )
}

/** Why the process on screen is the wrong pick (the scene flags it on the part). */
function TroubleHint({ s }: { s: CostState }) {
  const tr = trouble(s)
  if (!tr) return null
  const name = procOf(s.proc).short
  if (tr.kind === "shape")
    return (
      <Hint tone="warning">
        {t(
          "钣金是把等厚的板切好再折弯，做不出实心的螺丝柱。要用钣金，先把零件改成等壁厚的折弯件，螺丝柱换成压铆螺母柱。",
          "Sheet metal is a sheet of one thickness, cut and bent: there's nothing to make solid bosses from. To use it, redesign the part as a bent part of one thickness, with press-in standoffs instead of bosses.",
        )}
      </Hint>
    )
  if (tr.kind === "need")
    return (
      <Hint tone="warning">
        {tr.need === "feel"
          ? t(
              `${zr(name)}这类打印只能用各自的线材、树脂或粉末，做出来的手感不像量产件。要像量产的 ABS：复模的聚氨酯能仿，注塑和 CNC 用的就是量产材料。`,
              `Printing like ${name} only uses its own filament, resin or powder, so the part doesn't feel like production. To feel like production ABS: casting's polyurethane imitates it, and moulding and CNC use production materials.`,
            )
          : t(
              "注塑要先开模，几周起，两周内交不了货。打印一两天，复模首批大约一到两周。",
              "Injection moulding needs its mould made first, several weeks, so it can't deliver within two weeks. Printing takes a day or two, first castings about one to two weeks.",
            )}
      </Hint>
    )
  const a = s.assume[s.proc]
  const best = procOf(tr.best).short
  const u = yuan(unitCost(a, s.q))
  const r = times(tr.ratio)
  // Which half of the unit cost is too much: one-off money on too few parts, or what every part costs.
  return (
    <Hint tone="warning">
      {oneOffEach(a, s.q) >= a.part
        ? t(
            `${qty(s.q)} 件用${zl(name)}：一次性费用 ${yuan(oneOffTotal(a, s.q))} 只摊在 ${qty(s.q)} 件上，每件 ${u}，是${zl(zr(best))}的 ${r} 倍。数量少，就选一次性费用低的。`,
            `${name} for ${qty(s.q)}: ${yuan(oneOffTotal(a, s.q))} of one-off cost spread over only ${qty(s.q)} ${s.q === 1 ? "part" : "parts"}, ${u} each, ${r}× ${best}. For few parts, pick a low one-off cost.`,
          )
        : t(
            `${zr(name)}每件的材料、机时和人工就要 ${yuan(a.part)}，数量再多也摊不掉；${zr(best)}这时每件只要 ${yuan(unitCost(s.assume[tr.best], s.q))}。数量大，就选每件费用低的。`,
            `${name} needs ${yuan(a.part)} of material, machine time and labour for every part, and no quantity spreads that away; ${best} costs ${yuan(unitCost(s.assume[tr.best], s.q))} each here. For many parts, pick a low per-part cost.`,
          )}
    </Hint>
  )
}

/** Where the cheapest process changes hands. */
function BreakList({ s }: { s: CostState }) {
  const breaks = breakEvens(s.assume, enabled(s.allowSheet))
  return (
    <div className="mt-2 space-y-0.5 px-1.5 text-small">
      {breaks.map((b) => (
        <div key={`${b.from}-${b.to}-${b.q}`} className="flex justify-between gap-2">
          <span className="text-muted-foreground">
            {procOf(b.from).short} → {procOf(b.to).short}
          </span>
          <span className="font-mono tabular">{t(`${qty(b.q)} 件`, `${qty(b.q)} parts`)}</span>
        </div>
      ))}
    </div>
  )
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-10 shrink-0 text-small font-medium">{label}</span>
      <Segmented size="sm" aria-label={label} value={value} onValueChange={onChange} options={options} />
    </div>
  )
}

function NeedChoice({ s, c, need }: { s: CostState; c: ProcessScene; need: Need }) {
  const on = s.needs.includes(need)
  return need === "feel" ? (
    <Choice
      label={t("手感", "Feel")}
      value={on ? "on" : "off"}
      onChange={(v) => c.setNeed("feel", v === "on")}
      options={[
        { value: "off", label: t("不限", "Any") },
        { value: "on", label: t("像量产的 ABS", "Like production ABS") },
      ]}
    />
  ) : (
    <Choice
      label={t("交期", "Due")}
      value={on ? "on" : "off"}
      onChange={(v) => c.setNeed("soon", v === "on")}
      options={[
        { value: "off", label: t("不急", "No rush") },
        { value: "on", label: t("两周内", "Within two weeks") },
      ]}
    />
  )
}

/** Casting never the cheapest: a silicone mould that lasts too few castings puts too much mould on every part. */
function castingOut(s: CostState) {
  const ids = enabled(s.allowSheet)
  return cheapest(s.assume, 1, ids) !== "urethane" && !breakEvens(s.assume, ids).some((b) => b.to === "urethane")
}

const STEPS: StepDef<CostState, ProcessScene>[] = [
  {
    title: t("同一个零件，几种做法", "One part, several ways to make it"),
    label: t("工艺", "Processes"),
    say: t(
      "同一个托盘，100 × 60 × 30 mm，有好几种做法。可以一层层打印，可以从整块料里铣出来，也可以灌进模具。用板材折也行，但只能折出等壁厚、没有螺丝柱的托盘。",
      "The same tray, 100 × 60 × 30 mm, can be made several ways. It can be printed layer by layer, milled from a solid block, or filled into a mould. Sheet bent to shape works too, but only for a tray of one thickness, without the screw bosses.",
    ),
    // Each process as it's named: printed, milled, moulded, bent.
    show: ({ c, at }) => {
      at(0.33, () => c.demo("fdm"))
      at(0.47, () => c.demo("cnc"))
      at(0.6, () => c.demo("injection"))
      at(0.7, () => c.demo("sheet"))
    },
    params: ({ s, c }) => <Picker s={s} c={c} />,
    body: byLocale(
      <>
        <p>做法大致分四类：</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>增材：一层层堆出来，比如 FDM、SLA、SLS 三种 3D 打印。</li>
          <li>减材：从整块料里铣掉多余的部分，比如 CNC。</li>
          <li>成形：把板材切好再折弯，比如钣金。</li>
          <li>灌模：把材料灌进模具的空腔，比如硅胶模的真空复模、钢模的注塑。</li>
        </ul>
      </>,
      <>
        <p>The ways to make it fall into four groups:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Additive: built up layer by layer, as in FDM, SLA and SLS 3D printing.</li>
          <li>Subtractive: everything else milled away from a solid block, as in CNC machining.</li>
          <li>Forming: sheet cut flat and bent, as in sheet metal.</li>
          <li>Moulding and casting: material filled into a cavity, as in urethane casting in a silicone mould, or injection moulding in a steel one.</li>
        </ul>
      </>,
    ),
    task: { label: t("点几种工艺，看它们各自怎么做出这个托盘", "Pick a few processes and watch each one make the tray"), done: (s) => s.seen.length >= 4 },
  },
  {
    title: t("单件成本 = 一次性费用 ÷ 数量 + 每件费用", "Unit cost = one-off cost ÷ quantity + per-part cost"),
    label: t("单件成本", "Unit cost"),
    say: t(
      "每种工艺的钱分两块：一次性的，和每做一件都要花的。单件成本，等于一次性费用除以数量，再加每件费用。只做 1 件就开模，五万元的模具全压在这一件上。数量越多摊得越薄，到 10 万件，注塑每件只要 4.5 元。",
      "Every process costs money in two parts: one-off costs, and what each part costs. Unit cost is the one-off cost divided by the quantity, plus the per-part cost. Make a mould for a single part, and the whole fifty-thousand-yuan mould sits on that one part. The more you make, the thinner it spreads: at 100,000 parts, a moulded part costs 4.5 yuan.",
    ),
    // A mould for one part (flagged), then the quantity runs to 100,000 under the same mould.
    show: ({ c, at }) => {
      at(0.48, () => c.demo("injection"))
      at(0.71, () => c.sweepQ(Q_MAX, 4000))
    },
    params: ({ s, c }) => (
      <>
        <QtySlider s={s} c={c} />
        <CostChart s={s} c={c} />
        <Legend s={s} c={c} />
        <TroubleHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>一次性费用是编程、夹具、母模、模具这些，开工前付一次；每件费用是材料、机时、人工，做一件付一次。打印几乎没有一次性费用，单价是一条平线；注塑的模具很贵，可每件只要几块钱。</p>
        <p>常见的误解是「注塑便宜，因为材料便宜」。其实材料并不便宜多少：模具这笔一次性费用被大量零件摊薄，每件的周期又短、废料少，单价才低。</p>
      </>,
      <>
        <p>One-off costs are programming, fixtures, a master pattern, a mould: paid once before work starts. Per-part costs are material, machine time and labour, paid for every part. Printing has almost no one-off cost, so its unit cost is a flat line; an injection mould is expensive, but each part costs a few yuan.</p>
        <p>A common mistake is “moulding is cheap because its material is cheap”. The material isn't much cheaper: the one-off mould cost is spread over many parts, and each part takes a short cycle with little waste. That's what makes the unit cost low.</p>
      </>,
    ),
    task: { label: t("把数量从 1 拖到 10 万，看最便宜的工艺怎么换手", "Drag the quantity from 1 to 100,000 and watch the cheapest process change hands"), done: (s) => s.winners.length >= 3 },
    extra: ({ s }) => (
      <>
        <Predict
          question={t("只做 1 件，注塑这一件要多少钱？", "Make just one. What does that single moulded part cost?")}
          options={byLocale(["和打印差不多，一两百元", "一两千元", "五万多元：整副模具都摊在这一件上"], ["About the same as printing, a couple of hundred yuan", "One or two thousand yuan", "Over fifty thousand yuan: the whole mould is on that one part"])}
          answer={2}
          explain={t(
            `按这里的假设，模具 ${yuan(s.assume.injection.tool)} 加每件 ${yuan(s.assume.injection.part)}：做 1 件就是 ${yuan(unitCost(s.assume.injection, 1))}。做 10 万件，每件只摊 ${yuan(s.assume.injection.tool / Q_MAX)}。`,
            `With these assumptions, a ${yuan(s.assume.injection.tool)} mould plus ${yuan(s.assume.injection.part)} a part: one part costs ${yuan(unitCost(s.assume.injection, 1))}. Over 100,000 parts the mould adds only ${yuan(s.assume.injection.tool / Q_MAX)} each.`,
          )}
        />
        <Hint>
          {t(
            `反过来也一样：点图例里的 FDM，再把数量拖到 10 万。它每件还是 ${yuan(s.assume.fdm.part)}，量再大也降不下来。`,
            `It works the other way too: click FDM in the legend and drag the quantity to 100,000. It still costs ${yuan(s.assume.fdm.part)} a part: no quantity brings that down.`,
          )}
        </Hint>
      </>
    ),
  },
  {
    title: t("找平衡点", "Find the break-even points"),
    label: t("平衡点", "Break-even"),
    say: t(
      "两条曲线的交点叫平衡点。比它少，选一次性费用低的；比它多，选每件费用低的。按这里的假设，复模和注塑在 566 件交叉，过了它，开模更划算。",
      "Where two curves cross is the break-even point. Below it, pick the lower one-off cost; above it, the lower per-part cost. On these assumptions, casting and moulding cross at 566 parts, and past it the mould pays off.",
    ),
    // The view follows the cheapest: casting until the crossing, the mould from 566 on.
    show: ({ c, at }) => at(0.4, () => c.sweepQ(566, 4500)),
    params: ({ s, c }) => (
      <>
        <QtySlider s={s} c={c} />
        <CostChart s={s} c={c} />
        <BreakList s={s} />
        <Legend s={s} c={c} />
        <TroubleHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>两种工艺都是「一次性 + 每件」时，平衡点可以直接算：</p>
        <p className="text-center font-mono">Q* = (F₂ − F₁) ÷ (v₁ − v₂)</p>
        <p>F 是一次性费用，v 是每件费用。比如 A 一次性 ¥2,000、每件 ¥30，B 一次性 ¥20,000、每件 ¥6：(20,000 − 2,000) ÷ (30 − 6) = 750。少于 750 件选 A，多于 750 件选 B。</p>
        <p>硅胶模每浇 20 件左右就要换一副，复模的曲线是锯齿形的，这时就逐个数量比较。图上的圆圈是最便宜的工艺换手的地方。</p>
      </>,
      <>
        <p>When both processes are “one-off + per part”, the break-even can be worked out directly:</p>
        <p className="text-center font-mono">Q* = (F₂ − F₁) ÷ (v₁ − v₂)</p>
        <p>F is the one-off cost and v the per-part cost. Say A is ¥2,000 one-off and ¥30 a part, B ¥20,000 one-off and ¥6 a part: (20,000 − 2,000) ÷ (30 − 6) = 750. Below 750 parts choose A, above it B.</p>
        <p>A silicone mould has to be replaced every 20 or so castings, so casting's curve is a sawtooth, and you compare quantity by quantity. The circles mark where the cheapest process changes hands.</p>
      </>,
    ),
    task: { label: t("把数量拖到复模和注塑的平衡点附近", "Drag the quantity to near the break-even between casting and moulding"), done: (s) => s.atBreak },
    extra: ({ s }) => {
      const be = pairBreakEven(s.assume.urethane, s.assume.injection)
      const perMould = Math.round(s.assume.urethane.tool / s.assume.urethane.life)
      const est = Math.round((s.assume.injection.tool - s.assume.urethane.setup) / (s.assume.urethane.part + s.assume.urethane.tool / s.assume.urethane.life - s.assume.injection.part))
      return s.atBreak && be !== null ? (
        <Hint>
          {t(
            `复模和注塑在约 ${qty(be)} 件交叉。用公式估：(${qty(s.assume.injection.tool)} − ${qty(s.assume.urethane.setup)}) ÷ (${s.assume.urethane.part} + ${perMould} − ${s.assume.injection.part}) ≈ ${qty(est)}，硅胶模的钱按每件摊。`,
            `Casting and moulding cross at about ${qty(be)} parts. By the formula: (${qty(s.assume.injection.tool)} − ${qty(s.assume.urethane.setup)}) ÷ (${s.assume.urethane.part} + ${perMould} − ${s.assume.injection.part}) ≈ ${qty(est)}, counting the silicone moulds per part.`,
          )}
        </Hint>
      ) : null
    },
  },
  {
    title: t("假设一变，平衡点就动", "Change an assumption, and the break-even moves"),
    label: t("报价", "Quotes"),
    say: t(
      "图上的价格都是示意值，真实报价能差好几倍。模具费从五万降到两万五，平衡点就从 566 件提前到 281 件。这时做 300 件，开模反倒更便宜。所以别背数字，拿到报价自己算。",
      "The prices here are illustrative; real quotes can differ several times over. Cut the mould from 50,000 to 25,000 yuan, and the break-even comes forward from 566 to 281 parts. At 300 parts, the mould is now the cheaper choice. So don't memorise numbers: take the quotes and work it out.",
    ),
    // 300 parts in a 50,000 mould is flagged; the cheaper mould clears it.
    show: ({ c, at }) => at(0.28, () => c.mouldTo(25000, 1800)),
    params: ({ s, c }) => {
      const be = pairBreakEven(s.assume.urethane, s.assume.injection)
      const u = s.assume.urethane
      return (
        <>
          <ParamSlider
            className="mt-2 px-0"
            label={t("注塑模具费（千元）", "Mould cost (¥ thousand)")}
            unit=""
            value={s.assume.injection.tool / 1000}
            min={RANGES.toolBig.min / 1000}
            max={RANGES.toolBig.max / 1000}
            step={RANGES.toolBig.step / 1000}
            onChange={(v) => c.setAssume("injection", { tool: v * 1000 })}
          />
          <ParamSlider className="px-0" label={t("每副硅胶模能浇的件数", "Castings per silicone mould")} unit={t("件", "pcs")} value={u.life} min={RANGES.life.min} max={RANGES.life.max} step={RANGES.life.step} onChange={(v) => c.setAssume("urethane", { life: v })} />
          <div className="mt-1 text-small">
            {t("注塑和复模的平衡点：", "Moulding–casting break-even: ")}
            <span className="font-mono font-medium tabular">{be === null ? t("10 万件内不交叉", "no crossing below 100,000") : t(`${qty(be)} 件`, `${qty(be)} parts`)}</span>
          </div>
          <CostChart s={s} c={c} />
          <Legend s={s} c={c} />
          <TroubleHint s={s} />
          {castingOut(s) && (
            <Hint tone="warning">
              {t(
                `硅胶模只能浇 ${u.life} 件，复模每件要多摊 ${yuan(u.tool / u.life)} 的模具钱，在哪个数量都不是最便宜的。`,
                `A silicone mould that lasts only ${u.life} castings adds ${yuan(u.tool / u.life)} of mould to every part: casting is never the cheapest, at any quantity.`,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>真实报价随零件大小、材料、批次、供应商和地区差得很多，同一副模具，不同的厂报价可能差几倍。所以不要背数字，要会算：拿到报价，套进公式，自己找平衡点。</p>
        <p>硅胶模能浇几件也是一个假设。它浇得越少，复模每件摊的模具钱越多，平衡点越早；少到一定程度，复模就在哪个数量都不划算了。</p>
      </>,
      <>
        <p>Real quotes vary widely with part size, material, batch, supplier and region; the same mould can be quoted several times higher by one shop than another. So don't memorise numbers, learn to work them out: take the quotes, put them in the formula, find your own break-even.</p>
        <p>How many castings a silicone mould lasts is an assumption too. The fewer, the more mould money each cast part carries and the sooner the break-even; too few, and casting doesn't pay at any quantity.</p>
      </>,
    ),
    task: {
      label: t("改假设，把注塑和复模的平衡点推到 1,000 件以上", "Change the assumptions to push the moulding–casting break-even past 1,000 parts"),
      done: (s) => (pairBreakEven(s.assume.urethane, s.assume.injection) ?? Infinity) > 1000,
    },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("注塑模具从 ¥50,000 降到 ¥25,000（比如改用铝模），和复模的平衡点会怎样？", "The mould drops from ¥50,000 to ¥25,000 (say, an aluminium tool). What happens to the break-even with casting?")}
          options={byLocale(["不变", "提前到大约一半的数量", "推后到大约两倍"], ["It doesn't move", "It comes forward to about half the quantity", "It moves back to about double"])}
          answer={1}
          explain={t(
            "平衡点 ≈ 一次性费用之差 ÷ 每件费用之差。模具费几乎就是全部的差，减半，平衡点也差不多减半。铝模便宜、做得快，但寿命比钢模短。",
            "Break-even ≈ difference in one-off cost ÷ difference in per-part cost. The mould is nearly all of that difference, so halve it and the break-even roughly halves. Aluminium tools are cheaper and quicker, but don't last as long as steel.",
          )}
          onReveal={() => c.setAssume("injection", { tool: 25000 })}
        />
        <div className="mt-3">
          <Segmented
            size="sm"
            aria-label={t("改哪种工艺的假设", "Which process to edit")}
            value={s.proc === "urethane" ? "urethane" : "injection"}
            onValueChange={(v) => c.pick(v as ProcId)}
            options={[
              { value: "injection", label: t("注塑", "Moulding") },
              { value: "urethane", label: t("真空复模", "Casting") },
            ]}
          />
        </div>
        {(s.proc === "injection" || s.proc === "urethane") && <Assumptions s={s} c={c} />}
      </>
    ),
  },
  {
    title: t("不只看钱：几何", "Beyond cost: geometry"),
    label: t("几何", "Geometry"),
    say: t(
      "成本只是一面，几何常常先把一些工艺排除掉。钣金是把等厚的板折弯，折不出螺丝柱。改成等壁厚的折弯件，螺丝柱换成压铆螺母柱，钣金就进了比赛：200 件时它最便宜。",
      "Cost is only one side; geometry often rules processes out first. Sheet metal is a sheet of one thickness, bent, and it can't make screw bosses. Redesign the tray as a bent part of one thickness, with press-in standoffs for the bosses, and sheet metal joins the race: at 200 parts it's the cheapest.",
    ),
    // Sheet metal for the part with bosses (flagged), then the redesigned part.
    show: ({ c, at }) => {
      at(0.27, () => c.demo("sheet"))
      at(0.53, () => c.redesign())
    },
    params: ({ s, c }) => (
      <>
        <div className="mt-2">
          <Segmented
            size="sm"
            aria-label={t("零件形状", "Part shape")}
            value={s.allowSheet ? "sheet" : "solid"}
            onValueChange={(v) => c.setAllowSheet(v === "sheet")}
            options={[
              { value: "solid", label: t("带螺丝柱的塑料件", "Plastic part with bosses") },
              { value: "sheet", label: t("改成钣金折弯件", "Redesigned as sheet metal") },
            ]}
          />
        </div>
        <QtySlider s={s} c={c} />
        <CostChart s={s} c={c} />
        <Legend s={s} c={c} />
        <TroubleHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>注塑要拔模、壁厚均匀、尽量没有倒扣。</li>
          <li>CNC 刀具够不着的地方做不出来，内角带刀具半径。</li>
          <li>钣金只能是等壁厚的折弯件。</li>
          <li>打印几乎什么形状都行，连内部流道都可以。</li>
        </ul>
        <p>所以选工艺和改设计是一起做的：想用哪种工艺，零件就要按它的规则来。上万件时，钣金也会改用冲压模具，单价再降一截。</p>
      </>,
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>Moulding wants draft, even walls and as few undercuts as possible.</li>
          <li>CNC can't reach everywhere, and inside corners keep the cutter's radius.</li>
          <li>Sheet metal is bent parts of one thickness.</li>
          <li>Printing makes almost any shape, internal channels included.</li>
        </ul>
        <p>So choosing a process and shaping the design go together: whichever process you want, the part has to follow its rules. At tens of thousands, sheet metal also moves to stamping dies and the unit cost drops again.</p>
      </>,
    ),
    task: { label: t("把零件切回「带螺丝柱的塑料件」，看钣金做不出哪里", "Switch the part back to “Plastic part with bosses” and see what sheet metal can't make"), done: (s) => s.sawShape },
  },
  {
    title: t("不只看钱：材料、公差、交期", "Beyond cost: material, tolerance, lead time"),
    label: t("材料交期", "Material, time"),
    say: t(
      "材料和交期也会排除工艺。比如 10 件外观样机，要手感像量产的 ABS，两周内要。FDM 最便宜，可层线和材料都不像量产件；注塑开模要几周，赶不上。复模能仿 ABS，一两周出件，正合适。",
      "Material and lead time rule processes out too. Say you need 10 appearance models that feel like production ABS, within two weeks. FDM is cheapest, but its layer lines and material don't feel like production; a mould takes weeks, too late. Casting imitates ABS and delivers in a week or two: just right.",
    ),
    // The requirements as they're named; the cheapest (FDM) and the mould are flagged in turn; casting is the pick.
    show: ({ c, at }) => {
      at(0.24, () => c.setNeed("feel", true))
      at(0.36, () => c.setNeed("soon", true))
      at(0.62, () => c.demo("injection"))
      at(0.75, () => c.demo("urethane"))
    },
    params: ({ s, c }) => (
      <>
        <div className="mt-2 space-y-2">
          <NeedChoice s={s} c={c} need="feel" />
          <NeedChoice s={s} c={c} need="soon" />
        </div>
        <QtySlider s={s} c={c} />
        <Legend s={s} c={c} />
        <TroubleHint s={s} />
      </>
    ),
    body: byLocale(
      <ul className="list-disc space-y-1 pl-5">
        <li>材料：打印只能用各自的线材、树脂、粉末；复模是聚氨酯，可以仿 ABS、PC 或橡胶；注塑和 CNC 用的是真正的量产材料，CNC 还能做金属；钣金就是金属板。</li>
        <li>公差：按 Hubs（Protolabs）的默认标准，注塑 ±0.25 mm；CNC 金属件 30–120 mm 段 ±0.15 mm；FDM ±0.5%，且不小于 ±0.5 mm；SLS ±0.3%，不小于 ±0.3 mm。要更紧都要另外加钱。</li>
        <li>交期：打印一两天；复模首批大约一到两周；注塑要先开模，几周起。</li>
      </ul>,
      <ul className="list-disc space-y-1 pl-5">
        <li>Material: each printer uses its own filament, resin or powder; casting uses polyurethanes that imitate ABS, PC or rubber; moulding and CNC use real production materials, and CNC does metals too; sheet metal is metal sheet.</li>
        <li>Tolerance: by Hubs' (Protolabs') default standards, moulding ±0.25 mm; CNC metal parts ±0.15 mm in the 30–120 mm range; FDM ±0.5 % but no tighter than ±0.5 mm; SLS ±0.3 % but no tighter than ±0.3 mm. Tighter costs extra.</li>
        <li>Lead time: printing a day or two; first castings in about one to two weeks; moulding needs the mould made first, several weeks.</li>
      </ul>,
    ),
    task: {
      label: t("打开「两周内」，把数量拖到 1,000 件，再点注塑：按钱算它最便宜，可来不及", "Turn on “Within two weeks”, drag the quantity to 1,000, then click Moulding: cheapest on cost, but too late"),
      done: (s) => s.needs.includes("soon") && s.q >= 1000 && s.proc === "injection",
    },
    note: t(
      "公差取自 Hubs 的 Manufacturing Standards（打印、CNC 按 ISO 2768、注塑、钣金）。硅胶模寿命多数复模厂给的是 15–25 件左右，随几何和材料变化。上万件时钣金也会改用冲压模具，单价再降一截。",
      "Tolerances are from Hubs' Manufacturing Standards (printing, CNC to ISO 2768, moulding, sheet metal). Most casting shops quote a silicone mould life of roughly 15–25 parts, depending on geometry and material. At tens of thousands, sheet metal also moves to stamping dies and the unit cost drops again.",
    ),
    noteTitle: t("出处", "Sources"),
  },
]

/** 思路卡: the order to decide in, how to ask an agent for this tray and its process, what to check. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先问数量：样机几件、试产几百、量产几万",
      "按材料、几何、公差、交期，先划掉做不了的工艺",
      "剩下的每种拆成一次性费用和每件费用：单件成本 = 一次性费用 ÷ 数量 + 每件费用",
      "算平衡点：一次性费用之差 ÷ 每件费用之差，看数量落在哪一段",
      "拿真实报价重算；跨过平衡点再换工艺，零件也按新工艺的规则改",
    ],
    prompt:
      "建一个小托盘：外形 100×60×30 mm，四条竖边外侧圆角 R6，壁厚和底厚都是 2.5 mm，顶面敞开。底面放在上视基准面（XY，Z 朝上），外形关于原点对称，长边沿 X。里面两个实心螺丝柱，直径 7，从底面算高 20，圆心在 X = ±32、Y = 0。长、宽、高、壁厚做成参数。建完量外形和壁厚。\n\n再按这组报价帮我选工艺，要做 500 件：FDM 每件 ¥180；真空复模一次性 ¥800，硅胶模每副 ¥800、能浇 20 件，每件 ¥50；注塑模具 ¥50,000，每件 ¥4。单件成本按「一次性费用 ÷ 数量 + 每件费用」算，硅胶模按实际要换几副算。列出 10、100、500、1,000、10,000 件时三种工艺的单件成本，写出复模和注塑的平衡点，说明 500 件该选哪种。",
    check: [
      "外形 100×60×30、壁厚 2.5 量出来；两个螺丝柱在 X = ±32，高 20",
      "算式要列出来，不只给结论。先拿一组好算的数验它：A 一次性 ¥2,000、每件 ¥30，B 一次性 ¥20,000、每件 ¥6，平衡点该是 750 件",
      "硅胶模每浇 20 件换一副，500 件要 25 副：看看是不是只算了一副，那样复模就被算得太便宜",
      "500 件时复模约 ¥92、注塑约 ¥104，该选复模；复模和注塑的平衡点约 566 件。差得多就是算错了",
      "量大时注塑便宜，是因为模具费被几万件摊薄、每件周期短；不是注塑的材料便宜",
      "最便宜的不一定能用：要 20 件外观样机、手感像量产 ABS、两周内交，该选复模；FDM 手感不像，注塑开模要几周",
    ],
  },
  {
    order: [
      "Ask the quantity first: a few prototypes, a pilot run of hundreds, or production in tens of thousands",
      "Cross out the processes material, geometry, tolerance and lead time rule out",
      "Split each of the rest into one-off and per-part cost: unit cost = one-off ÷ quantity + per part",
      "Work out the break-evens: difference in one-off cost ÷ difference in per-part cost, and see which stretch the quantity falls in",
      "Redo it with real quotes; switch processes past a break-even, and reshape the part to the new process's rules",
    ],
    prompt:
      "Build a small tray: 100×60×30 mm overall, the four vertical outside edges rounded R6, walls and floor both 2.5 mm thick, open at the top. Put the bottom on the Top plane (XY, Z up), the outline symmetric about the origin, the long side along X. Inside, two solid screw bosses, 7 in diameter and 20 high from the bottom, centred at X = ±32, Y = 0. Make length, width, height and wall thickness parameters. Measure the overall size and wall thickness when done.\n\nThen choose a process for 500 parts from these quotes: FDM ¥180 a part; urethane casting ¥800 one-off, ¥800 per silicone mould good for 20 castings, ¥50 a part; injection moulding a ¥50,000 mould, ¥4 a part. Work out unit cost as one-off ÷ quantity + per-part cost, counting every silicone mould actually needed. List the unit cost of all three at 10, 100, 500, 1,000 and 10,000 parts, give the casting–moulding break-even, and say which to choose for 500.",
    check: [
      "Overall 100×60×30 and a 2.5 wall, measured; the two bosses at X = ±32, 20 high",
      "The working is shown, not just the answer. Check it on easy numbers first: A ¥2,000 one-off and ¥30 a part, B ¥20,000 and ¥6: the break-even should be 750",
      "A silicone mould is replaced every 20 castings, so 500 parts need 25: check that it didn't count only one, which makes casting look far too cheap",
      "At 500 parts, casting about ¥92 and moulding about ¥104: casting it is; they cross at about 566. Far off from that means a mistake",
      "Moulding is cheap at volume because the mould is spread over tens of thousands of parts and each cycle is short, not because its material is cheaper",
      "The cheapest isn't always usable: 20 appearance models that feel like production ABS within two weeks means casting; FDM doesn't feel right, and a mould takes weeks",
    ],
  },
)

function Overlay({ s }: { s: CostState }) {
  const p = procOf(s.proc)
  return (
    <div className="pointer-events-none absolute left-3 top-3 max-w-[60%] space-y-2">
      <div className="w-fit rounded-lg border bg-popover px-3 py-2 shadow-popover">
        <div className={cn("text-small font-medium")}>{p.name}</div>
        <div className="text-small text-muted-foreground">{HOW[s.proc]}</div>
      </div>
      {s.step >= 1 && (
        <SceneChip>
          {t(`${qty(s.q)} 件时单价 ${yuan(unitCost(s.assume[s.proc], s.q))}`, `At ${qty(s.q)}: ${yuan(unitCost(s.assume[s.proc], s.q))} each`)}
          {s.follow && <span className="text-muted-foreground max-sm:hidden">{t(" · 视图跟着最便宜的工艺", " · the view follows the cheapest")}</span>}
        </SceneChip>
      )}
    </div>
  )
}

const lesson: LessonDef<CostState, ProcessScene> = {
  id: "process-cost",
  codes: ["4.0.1"],
  title: t("增材、减材、钣金成形、注塑总览：按数量选工艺", "Additive, subtractive, sheet metal and moulding: choosing a process by quantity"),
  create: (v, emit) => new ProcessScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "单件成本 = 一次性费用 ÷ 数量 + 每件费用；数量越大，一次性费用越不要紧",
      "平衡点 = 一次性费用之差 ÷ 每件费用之差；打印、复模、注塑大致按数量从少到多接力",
      "成本只是一面：材料、几何、公差和交期常常先把一些工艺排除掉",
    ],
    [
      "Unit cost = one-off cost ÷ quantity + per-part cost; the bigger the quantity, the less the one-off cost matters",
      "Break-even = difference in one-off cost ÷ difference in per-part cost; printing, casting and moulding roughly take over from one another as quantity grows",
      "Cost is only one side: material, geometry, tolerance and lead time often rule processes out first",
    ],
  ),
  next: {
    to: "/learn/lesson/print-overhang",
    label: t("3D 打印：悬垂与摆放方向", "3D printing: overhangs and orientation"),
    text: t("选了打印，下一步是让零件不用支撑也能打出来。", "Once you've chosen printing, the next step is a part that prints without supports."),
  },
  overlay: ({ s }) => <Overlay s={s} />,
}

export default lesson
