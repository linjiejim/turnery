import { Dices, MoveUp } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { CourseLink } from "@/components/text-link"
import type { Idea } from "@/components/play/idea-card"
import {
  antOk,
  BATCH,
  batchFails,
  battDist,
  battOk,
  BAY,
  ElectronicsLayoutScene,
  fits,
  HOLE_PLAY,
  holeOk,
  KEEP_OUT,
  marginOf,
  MAX_CELL,
  need,
  OVERMOLD,
  PLUG,
  rss,
  shellFits,
  SWELL,
  swollen,
  worstCase,
  type ElecState,
  type TolKey,
} from "./electronics-layout.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.5.5 「电子件布局与开孔公差」: place the board, keep metal off the antenna, room for a swelling cell,
 * size the USB-C opening for the overmold and then by a tolerance stack, worst case and root-sum-square.
 * Played step by step (docs/dev/lesson-authoring.md): each step can be pushed until it breaks,
 * and the break is drawn: screws standing on holes that miss their bosses, a board turned round on
 * symmetric bosses, a cell or a screw in the antenna keep-out, a swollen cell lifting the board, a plug
 * caught on the wall, the worst unit (and a few of a thousand) that won't seat.
 */

const TOL_LABEL: Record<TolKey, string> = {
  pcbHole: t("板子定位（孔比螺钉大）", "Board location (hole bigger than screw)"),
  placement: t("插座贴片偏差", "Receptacle placement on the board"),
  housing: t("外壳开孔位置", "Opening position in the housing"),
  boss: t("螺柱高度和板厚", "Boss height and board thickness"),
}
const TOL_AXIS: Record<TolKey, string> = {
  pcbHole: t("左右", "sideways"),
  placement: t("左右、上下", "both ways"),
  housing: t("左右、上下", "both ways"),
  boss: t("上下", "up–down"),
}

const mm = (v: number) => v.toFixed(2)

/** The opening seen straight on: the overmold at nominal, and the zone it can land in at worst case. */
function OpeningDiagram({ s }: { s: ElecState }) {
  const W = 248
  const H = 150
  const k = 13
  const cx = W / 2
  const cy = H / 2
  const stack = s.step >= 4
  const wc = worstCase(s.tol)
  const ok = fits(s.open.w, s.open.h, stack ? wc.y : 0, stack ? wc.z : 0)
  const rect = (w: number, h: number, dy = 0, dz = 0) => ({ x: cx + (dy - w / 2) * k, y: cy - (dz + h / 2) * k, width: w * k, height: h * k })
  const env = rect(OVERMOLD.w + 2 * wc.y, OVERMOLD.h + 2 * wc.z)
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block text-foreground max-lg:h-auto max-lg:w-[180px]" aria-label={t("开孔和插头包胶", "Opening and plug overmold")}>
      <rect x={0} y={0} width={W} height={H} fill="currentColor" fillOpacity={0.06} />
      <rect {...rect(s.open.w, s.open.h)} rx={Math.min(1.6, s.open.h / 2) * k} className="text-background" fill="currentColor" />
      <rect {...rect(s.open.w, s.open.h)} rx={Math.min(1.6, s.open.h / 2) * k} className="text-muted-foreground" fill="none" stroke="currentColor" />
      <rect {...rect(OVERMOLD.w, OVERMOLD.h)} rx={1.6 * k} fill="none" stroke="currentColor" strokeWidth={1.2} />
      <rect {...rect(PLUG.w, PLUG.h)} rx={(PLUG.h / 2) * k} fill="currentColor" fillOpacity={0.25} />
      {stack && <rect {...env} rx={1.6 * k} fill="none" strokeDasharray="4 3" strokeWidth={1.5} stroke="currentColor" className={ok ? "text-success" : "text-destructive"} />}
      <text x={6} y={14} fill="currentColor" className="text-caption text-muted-foreground">
        {t(`开孔 ${mm(s.open.w)} × ${mm(s.open.h)}`, `Opening ${mm(s.open.w)} × ${mm(s.open.h)}`)}
      </text>
      <text x={6} y={H - 6} fill="currentColor" className="text-caption text-muted-foreground max-lg:hidden">
        {stack ? t("虚线：最坏情况下包胶可能到的范围", "Dashed: where the overmold can land, worst case") : t("实线：包胶最大 12.35 × 6.5", "Outline: overmold max 12.35 × 6.5")}
      </text>
    </svg>
  )
}

function ElecPanel({ s }: { s: ElecState }) {
  if (s.step === 0) {
    const [text, bad]: [string, boolean] = !s.placed
      ? [t("板子落到四个螺柱上", "The board goes onto four bosses"), false]
      : s.symBoss
        ? [t("螺柱对称：板子装反了也装得上", "Symmetric bosses: it fits the wrong way round"), true]
        : !holeOk(s)
          ? [t(`孔距差 ${mm(s.holeErr)} mm：螺钉拧不进`, `Holes ${mm(s.holeErr)} mm off: screws won't go in`), true]
          : [t("板子装上了", "Board on its bosses"), false]
    return <SceneChip className={cn("pointer-events-none absolute left-3 top-3", bad && "text-destructive")}>{text}</SceneChip>
  }
  if (s.step === 1)
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2 max-lg:right-24">
        <SceneChip className="max-sm:hidden">{t("俯视 · 电路板半透明", "Top view · board see-through")}</SceneChip>
        <SceneChip className={antOk(s) ? "text-success" : "text-destructive"}>
          {antOk(s) ? t("净空区里没有金属", "No metal in the keep-out") : battOk(s.batt) ? t("螺钉在天线净空区里", "Screws in the keep-out") : t("电池在天线净空区里", "Battery in the keep-out")}
        </SceneChip>
      </div>
    )
  if (s.step === 2) {
    const sw = swollen({ cellT: s.cellT, aged: 1 })
    const ok = sw <= BAY + 1e-9
    return (
      <div className="pointer-events-none absolute left-3 top-3 w-72 rounded-lg border bg-popover p-3 shadow-popover max-lg:w-56 max-lg:p-2">
        <div className="text-small font-medium max-lg:hidden">{t("电池仓（侧视，去掉前壁）", "Battery bay (side view, front wall removed)")}</div>
        <div className="mt-2 space-y-1 text-small max-lg:mt-0">
          <Row k={t("电池仓高度", "Bay height")} v={`${BAY.toFixed(1)} mm`} />
          <Row k={t("新电池厚度", "New cell")} v={`${s.cellT.toFixed(1)} mm`} />
          <Row k={t(`鼓包 ${SWELL * 100}% 后`, `After ${SWELL * 100}% swell`)} v={`${sw.toFixed(2)} mm`} tone={ok ? "text-success" : "text-destructive"} />
        </div>
      </div>
    )
  }
  const wc = worstCase(s.tol)
  const st = rss(s.tol)
  const fails = s.step === 5 ? batchFails(s.open, s.tol) : 0
  return (
    <div className="pointer-events-none absolute left-3 top-3 w-72 rounded-lg border bg-popover p-3 shadow-popover max-lg:w-auto max-lg:p-2">
      <div className="mb-2 flex items-baseline justify-between text-small max-lg:hidden">
        <span className="font-medium">{t("USB-C 开孔（正视）", "USB-C opening (head on)")}</span>
        <span className="text-caption text-muted-foreground">mm</span>
      </div>
      <OpeningDiagram s={s} />
      {s.step >= 4 && (
        <div className="mt-2 space-y-1 text-small max-lg:hidden">
          <Row k={t("最坏情况需要", "Worst case needs")} v={`${mm(OVERMOLD.w + 2 * wc.y)} × ${mm(OVERMOLD.h + 2 * wc.z)}`} />
          <Row k={t("平方和估算", "Root-sum-square")} v={`${mm(OVERMOLD.w + 2 * st.y)} × ${mm(OVERMOLD.h + 2 * st.z)}`} />
        </div>
      )}
      {s.step === 5 && (
        <div className="mt-1 space-y-1 text-small max-lg:text-caption">
          <Row k={t(`抽 ${BATCH} 台`, `${BATCH} units`)} v={t(`${fails} 台插不到底`, `${fails} won't seat`)} tone={fails ? "text-destructive" : "text-success"} />
          {s.samples > 0 && <Row k={t(`手动插了 ${s.samples} 台`, `${s.samples} tried by hand`)} v={t(`${s.fails} 台插不到底`, `${s.fails} won't seat`)} tone={s.fails ? "text-destructive" : "text-success"} />}
        </div>
      )}
    </div>
  )
}

function Row({ k, v, tone }: { k: string; v: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-muted-foreground">{k}</span>
      <span className={cn("font-mono tabular", tone)}>{v}</span>
    </div>
  )
}

function Choice<T extends string>({ name, value, onChange, options }: { name: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-small font-medium">{name}</span>
      <Segmented size="sm" aria-label={name} value={value} onValueChange={onChange} options={options} />
    </div>
  )
}

function OpeningSliders({ s, c }: { s: ElecState; c: ElectronicsLayoutScene }) {
  return (
    <>
      <ParamSlider className="px-0" label={t("开孔宽", "Opening width")} value={s.open.w} min={8} max={16} step={0.05} onChange={(v) => c.setOpen({ w: v })} />
      <ParamSlider className="px-0" label={t("开孔高", "Opening height")} value={s.open.h} min={2.6} max={10} step={0.05} onChange={(v) => c.setOpen({ h: v })} />
    </>
  )
}

/** The clearance per side all round the overmold. */
function MarginSlider({ s, c }: { s: ElecState; c: ElectronicsLayoutScene }) {
  const wc = worstCase(s.tol)
  return (
    <ParamSlider
      className="px-0"
      label={t("开孔每边余量", "Clearance per side")}
      value={marginOf(s.open)}
      min={0}
      max={1}
      step={0.01}
      onChange={(v) => c.setMargin(v)}
      hint={t(`开孔 = 包胶 12.35 × 6.5，每边再加这么多。最坏偏差：左右 ${mm(wc.y)}，上下 ${mm(wc.z)}。`, `Opening = overmold 12.35 × 6.5 plus this on every side. Worst offset: ${mm(wc.y)} sideways, ${mm(wc.z)} up–down.`)}
    />
  )
}

function TolSliders({ s, c }: { s: ElecState; c: ElectronicsLayoutScene }) {
  const wc = worstCase(s.tol)
  return (
    <div className="mt-4">
      <div className="text-small font-medium text-muted-foreground">{t("四项偏差（示意值）", "The four contributions (illustrative)")}</div>
      <div className="mt-1 space-y-1">
        {(Object.keys(s.tol) as TolKey[]).map((k) => (
          <ParamSlider key={k} className="px-0" label={`${TOL_LABEL[k]} · ${TOL_AXIS[k]}`} unit="±" value={s.tol[k]} min={0} max={0.4} step={0.01} onChange={(v) => c.setTol(k, v)} />
        ))}
      </div>
      <Readout label={t("最坏偏差", "Worst offset")} value={`${mm(wc.y)} / ${mm(wc.z)}`} unit={t("左右 / 上下 mm", "side / up mm")} />
    </div>
  )
}

/** The worst unit, and whether it seats through this opening. */
function WorstHint({ s }: { s: ElecState }) {
  const wc = worstCase(s.tol)
  if (fits(s.open.w, s.open.h, wc.y, wc.z)) return null
  return (
    <Hint tone="warning">
      {t(
        `每边只留 ${mm(marginOf(s.open))} mm，最坏的一台偏 ${mm(Math.max(wc.y, wc.z))} mm：包胶顶到开孔边，插不到底。每边余量至少要等于最坏偏差。`,
        `Only ${mm(marginOf(s.open))} mm a side, and the worst unit is ${mm(Math.max(wc.y, wc.z))} mm off: the overmold catches the edge and the plug can't seat. The clearance must be at least the worst offset.`,
      )}
    </Hint>
  )
}

const STEPS: StepDef<ElecState, ElectronicsLayoutScene>[] = [
  {
    title: t("板子先落到螺柱上", "The board sits on its bosses"),
    label: t("螺柱定位", "Bosses"),
    say: t(
      "电路板靠四个螺柱定位。板孔间距和螺柱间距差得太多，螺钉就拧不进去。板子装稳了，接口、按键、LED 的位置也就定了，外壳的开孔都跟着它走。",
      "The board is located by four bosses. If the holes and the bosses are spaced too differently, the screws won't go in. Once the board is down, the connector, button and LED are fixed, and every opening in the housing follows them.",
    ),
    // The board drops at once; 「差得太多」 about a fifth in, 「装稳了」 halfway.
    show: ({ c, at }) => {
      at(0.03, () => c.dropPcb())
      at(0.2, () => c.holeErrTo(1.2))
      at(0.5, () => c.holeErrTo(0))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider
          className="px-0"
          label={t("孔距误差", "Hole spacing error")}
          value={s.holeErr}
          min={0}
          max={1.5}
          step={0.05}
          onChange={(v) => c.setHoleErr(v)}
          hint={t(
            `板孔比螺钉大一圈，两头各能让 ${HOLE_PLAY} mm（示意值），合起来吸收 ${(2 * HOLE_PLAY).toFixed(1)} mm。`,
            `Each hole is a little bigger than its screw, giving ${HOLE_PLAY} mm at either end (illustrative), ${(2 * HOLE_PLAY).toFixed(1)} mm together.`,
          )}
        />
        <Choice
          name={t("螺柱", "Bosses")}
          value={s.symBoss ? "sym" : "asym"}
          onChange={(v) => c.setSymBoss(v === "sym")}
          options={[
            { value: "asym", label: t("不对称", "Asymmetric") },
            { value: "sym", label: t("对称", "Symmetric") },
          ]}
        />
        {!holeOk(s) && (
          <Hint tone="warning">
            {t(
              `孔距差 ${mm(s.holeErr)} mm，超过了孔里的余量 ${(2 * HOLE_PLAY).toFixed(1)} mm：一头对上，另一头的孔就落在螺柱边上，螺钉拧不进去。`,
              `The hole spacing is ${mm(s.holeErr)} mm off, more than the ${(2 * HOLE_PLAY).toFixed(1)} mm the holes allow: line up one end, and the other end's holes sit off their bosses, so the screws won't go in.`,
            )}
          </Hint>
        )}
        {s.symBoss && (
          <Hint tone="warning">
            {t(
              "螺柱对称：板子转 180° 孔也对得上，产线上就可能装反，USB-C 跑到没有开孔的那一头。把螺柱做成不对称，或加一根定位销。",
              "Symmetric bosses: turned 180°, the holes still line up, so the line can fit it backwards and the USB-C ends up at the end with no opening. Make the bosses asymmetric, or add a locating pin.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>外壳里的东西要和电子工程师一起排。螺柱的位置最好直接用电路板导出的板框和安装孔，不要两边各画一遍。电路板是怎么一层层画出来的，见 Ohmwork 的<CourseLink course="ohmwork" path="/learn/design/pcb-basics">PCB 基础</CourseLink>。</p>
        <p>孔距差一点时，板子靠孔里的余量挪着也能凑上；可余量用掉了，后面 USB 开孔的公差就更紧（第 5 步的「板子定位」就是这一项）。</p>
        <p>螺柱做成不对称，或者加一根定位销，板子就只能朝一个方向装进去，产线上不会装反。</p>
      </>,
      <>
        <p>What goes inside the housing is laid out together with the electronics engineer. Take the boss positions straight from the board outline and mounting holes exported from the board design, rather than drawing them twice. How a board is drawn, layer by layer: <CourseLink course="ohmwork" path="/learn/design/pcb-basics">PCB basics</CourseLink> in Ohmwork.</p>
        <p>When the spacing is a little off, the board can still be shifted into place within the holes' play; but that play is then used up, and the USB opening's tolerances get tighter (step 5's “board location” is this very term).</p>
        <p>Make the bosses asymmetric, or add a locating pin, and the board only goes in one way round, so the line can't fit it backwards.</p>
      </>,
    ),
    task: { label: t("试试自己装：点「拿下来」，再把板子拖到四个螺柱上方", "Fit it yourself: click “Take it off”, then drag the board over the four bosses"), done: (s) => s.placedByHand },
    extra: ({ s, c }) => (
      <Button size="sm" variant="secondary" className="mt-3" disabled={!s.placed} onClick={() => c.liftBoard()}>
        <MoveUp />
        {t("拿下来", "Take it off")}
      </Button>
    ),
  },
  {
    title: t("天线要留净空", "Keep metal away from the antenna"),
    label: t("天线净空", "Keep-out"),
    say: t(
      "天线怕金属，四周要留净空，这里按模组厂指南留 15 mm。电池的铝塑膜也是金属，压进净空区，信号就变差。所以电池挪到另一头，天线那端用塑料筋托，不用螺钉。",
      "Antennas hate metal and need clear space around them: here 15 mm, as the module maker's guide asks. A pouch cell's foil is metal too, and inside the keep-out it weakens the signal. So the battery moves to the other end, and a plastic rib, not a screw, holds up the antenna end.",
    ),
    // 「所以电池挪到另一头」 about two thirds in.
    show: ({ c, at }) => at(0.64, () => c.battTo(8)),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider className="px-0" label={t("电池离天线", "Battery to antenna")} value={battDist(s.batt)} min={0} max={36} step={0.5} onChange={(v) => c.setBattDist(v)} />
        <Choice
          name={t("天线那端", "Antenna end")}
          value={s.antSupport}
          onChange={(v) => c.setAntSupport(v)}
          options={[
            { value: "rib", label: t("塑料筋托", "Plastic rib") },
            { value: "screw", label: t("螺柱加螺钉", "Screws") },
          ]}
        />
        {!battOk(s.batt) && (
          <Hint tone="warning">
            {t(
              `电池离天线只有 ${battDist(s.batt)} mm，铝塑膜在净空区里：天线被挡住，调谐也会偏，距离和信号都变差。至少 ${KEEP_OUT} mm，以模组厂的指南为准。`,
              `The cell is only ${battDist(s.batt)} mm from the antenna, its foil inside the keep-out: the antenna is blocked and detuned, and range and signal suffer. At least ${KEEP_OUT} mm; follow the module maker's guide.`,
            )}
          </Hint>
        )}
        {s.antSupport === "screw" && (
          <Hint tone="warning">
            {t("金属螺钉离天线太近，一样会影响天线。天线那端用塑料筋托住，螺柱放到净空区外。", "Metal screws this close affect the antenna just the same. Hold that end up with a plastic rib, and keep the bosses outside the keep-out.")}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>Espressif（乐鑫）的模组硬件设计指南建议：板载天线四周至少留 15 mm 不放金属，装进外壳以后也一样。电池的铝塑膜、USB 的金属壳、金属螺钉都算。</p>
        <p>软包电池外面看着是塑料膜，里面有一层铝箔。金属离天线太近，会挡住信号，也会让天线的调谐偏掉，传输距离和信号强度都会变差。天线怎么工作、为什么要留净空，见 Ohmwork 的<CourseLink course="ohmwork" path="/learn/rf/antennas">天线</CourseLink>。</p>
      </>,
      <>
        <p>Espressif's hardware design guidelines for its modules ask for at least 15 mm of clearance from metal all round an on-board antenna, and that still applies once it's inside the housing. A pouch cell's foil, the USB shell and metal screws all count.</p>
        <p>A pouch cell looks wrapped in plastic, but the laminate has an aluminum foil layer. Metal too close to the antenna blocks it and detunes it, and both range and signal strength suffer. How an antenna works, and why it needs that room: <CourseLink course="ohmwork" path="/learn/rf/antennas">Antennas</CourseLink> in Ohmwork.</p>
      </>,
    ),
    task: { label: t("自己拖电池上的圆点，把它挪出天线净空区", "Drag the dot on the battery yourself, out of the antenna keep-out"), done: (s) => s.battMoved && battOk(s.batt) },
    note: t(
      "不同模组、不同天线的净空要求不一样，以模组厂的设计指南为准。外壳上的金属漆、金属装饰件也要算进去。",
      "Different modules and antennas need different clearances: follow the module maker's guide. Metallic paint and metal trim on the housing count too.",
    ),
    noteTitle: t("以模组厂为准", "Check the module maker"),
  },
  {
    title: t("电池会鼓，要留地方", "Batteries swell: leave room"),
    label: t("鼓包余量", "Swell room"),
    say: t(
      "软包电池用久了会鼓，经验值是厚度涨百分之八到十，这里按百分之十算。电池仓高 6.4 mm，5.9 的新电池鼓了就顶起电路板。按鼓包后的厚度选，最厚 5.8 mm。",
      "Pouch cells swell with age: 8 to 10% more thickness is the usual rule of thumb, and 10% is used here. The bay is 6.4 mm, so a new 5.9 mm cell lifts the board once it swells. Choose by the swollen thickness: 5.8 mm at most.",
    ),
    // 「鼓了就顶起电路板」 a little past halfway, 「最厚 5.8」 at the end.
    show: ({ c, at }) => {
      at(0.55, () => c.age(1))
      at(0.85, () => c.cellTo(MAX_CELL))
    },
    params: ({ s, c }) => {
      const sw = swollen({ cellT: s.cellT, aged: 1 })
      return (
        <div className="mt-2 space-y-2">
          <ParamSlider className="px-0" label={t("电池厚度（新）", "Cell thickness (new)")} value={s.cellT} min={4} max={6.4} step={0.1} onChange={(v) => c.setCellT(v)} hint={t("越厚容量越大", "Thicker means more capacity")} />
          <Choice
            name={t("电池", "Cell")}
            value={s.aged > 0.5 ? "aged" : "new"}
            onChange={(v) => c.setAged(v === "aged" ? 1 : 0)}
            options={[
              { value: "new", label: t("新的", "New") },
              { value: "aged", label: t(`鼓 ${SWELL * 100}% 后`, `Swollen ${SWELL * 100}%`) },
            ]}
          />
          {sw > BAY + 1e-9 && (
            <Hint tone="warning">
              {t(
                `${s.cellT.toFixed(1)} mm 的电池鼓 ${SWELL * 100}% 后是 ${sw.toFixed(2)} mm，比 ${BAY.toFixed(1)} mm 的电池仓高：顶起电路板、撑开盖子，严重时压坏屏幕或电路。`,
                `A ${s.cellT.toFixed(1)} mm cell swollen ${SWELL * 100}% is ${sw.toFixed(2)} mm, more than the ${BAY.toFixed(1)} mm bay: it lifts the board and forces the lid, and at worst cracks a display or the board.`,
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>「8–10%」常说的是约 500 次循环以后，具体数要问电池厂，按它给的鼓包上限留。要用多大容量的电池，见 Ohmwork 的<CourseLink course="ohmwork" path="/learn/power/batteries">电池与充电</CourseLink>。</p>
        <p>软包电池是软的，但不能靠挤压塞进去：挤压电池既危险，又会顶坏压着的零件。电池也别贴着硬的尖角和螺柱放。</p>
      </>,
      <>
        <p>The “8–10%” usually refers to about 500 cycles; ask the cell maker for the real figure and leave room for the swelling limit it gives. How much capacity you need: <CourseLink course="ohmwork" path="/learn/power/batteries">Batteries and charging</CourseLink> in Ohmwork.</p>
        <p>A pouch cell is soft, but don't count on squeezing it in: squeezing a cell is dangerous and damages whatever it presses on. Keep it away from hard corners and bosses too.</p>
      </>,
    ),
    task: {
      label: t("自己挑一块尽量厚、鼓了也放得下的电池（5.4 mm 以上）", "Pick the thickest cell yourself that still fits once swollen (5.4 mm or more)"),
      done: (s) => s.pickedCell !== null && s.pickedCell >= 5.4 - 1e-9 && s.pickedCell * (1 + SWELL) <= BAY + 1e-9,
    },
    extra: ({ c }) => (
      <Predict
        question={t("电池仓高 6.4 mm，新电池 5.9 mm，还剩 0.5 mm。两年后呢？", "The bay is 6.4 mm and the new cell 5.9 mm, leaving 0.5 mm. Two years on?")}
        options={byLocale(["没问题，还有余量", "鼓 10% 到约 6.5 mm，顶起电路板", "电池会越用越薄"], ["Fine, there's room to spare", "It swells 10% to about 6.5 mm and lifts the board", "Cells get thinner with use"])}
        answer={1}
        explain={t("5.9 × 1.1 ≈ 6.5 mm，比 6.4 mm 的电池仓还高。新的时候看着有余量，鼓包以后就没有了。", "5.9 × 1.1 ≈ 6.5 mm, more than the 6.4 mm bay. It looks roomy when new; once it swells, it isn't.")}
        onReveal={() => {
          c.setCellT(5.9)
          c.setAged(0)
          c.age(1)
        }}
      />
    ),
  },
  {
    title: t("插头的外壳也要进去", "The plug's overmold has to fit too"),
    label: t("插头包胶", "Overmold"),
    say: t(
      "USB-C 插头的金属头后面，还有一圈塑料包胶，规范限定它最大 12.35 × 6.5 mm。插座缩在墙里，开孔只按插座开，包胶就顶在墙上，插不到底。开孔要按包胶开。",
      "Behind a USB-C plug's metal shell is a plastic overmold, which the spec limits to 12.35 × 6.5 mm at most. The receptacle sits back inside the wall: cut the opening for the receptacle, and the overmold hits the wall before the plug seats. Cut it for the overmold.",
    ),
    // 「只按插座开，包胶就顶在墙上」 a little past halfway, 「按包胶开」 at the end; a breath after the words, so the plug is seen seated.
    show: ({ c, at }) => {
      at(0.55, () => c.insert())
      at(0.8, () => c.marginTo(0.15, () => c.insert()))
    },
    seconds: 20.5,
    params: ({ s, c }) => (
      <div className="mt-2 space-y-1">
        <OpeningSliders s={s} c={c} />
        {!shellFits(s.open, { y: 0, z: 0 }) ? (
          <Hint tone="warning">{t("开孔比金属头 8.25 × 2.4 还小：插头根本进不去。", "The opening is smaller than the 8.25 × 2.4 shell: the plug won't go in at all.")}</Hint>
        ) : (
          !fits(s.open.w, s.open.h, 0, 0) && (
            <Hint tone="warning">
              {t(
                `开孔 ${mm(s.open.w)} × ${mm(s.open.h)} 比包胶小：包胶顶在墙上，插头差一截插不到底，触点接触不全，线一碰就掉。开孔至少要放得进 12.35 × 6.5 的包胶。`,
                `An opening of ${mm(s.open.w)} × ${mm(s.open.h)} is smaller than the overmold: it hits the wall, the plug stops short, the contacts barely mate and the cable falls out at a touch. The opening must take a 12.35 × 6.5 overmold.`,
              )}
            </Hint>
          )
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>USB-C 插头前面是 6.65 mm 长的金属头，后面是塑料包胶。USB-IF 的规范只限定包胶的最大尺寸，各家线材的包胶大小不一，开孔要按最大的留。</p>
        <p>插到底时，包胶差不多要贴到插座口。要么把插座顶到外表面，让包胶不用进墙；要么让开孔放得进包胶。</p>
      </>,
      <>
        <p>A USB-C plug is a 6.65 mm long metal shell with a molded plastic body behind it, the overmold. The USB-IF specification only limits the overmold's maximum size, and cables vary within it, so size the opening for the biggest.</p>
        <p>Fully plugged in, the overmold comes almost up to the receptacle's mouth. Either bring the receptacle out to the surface, so the overmold needn't enter the wall, or make the opening big enough for the overmold.</p>
      </>,
    ),
    task: { label: t("自己调开孔，让最大的包胶也插得到底", "Set the opening yourself until the biggest overmold seats"), done: (s) => s.fitNominal },
    extra: ({ c }) => (
      <Predict
        question={t("开孔 9 × 3.2 mm，金属头 8.25 × 2.4 穿得过去。插得到底吗？", "The opening is 9 × 3.2 mm, so the 8.25 × 2.4 shell passes. Will the plug seat?")}
        options={byLocale(["能，金属头进去就行", "不能：包胶顶在墙上，插不到底", "能，只是会晃"], ["Yes, the shell gets in", "No: the overmold hits the wall before it seats", "Yes, but it wobbles"])}
        answer={1}
        explain={t(
          "插座口缩在墙后，金属头还没插到底，包胶就碰到墙了。触点接触不全，线一碰就掉。",
          "The receptacle sits behind the wall, so the overmold meets the wall before the shell is all the way in. The contacts barely mate and the cable falls out at a touch.",
        )}
        onReveal={() => c.setOpen({ w: 9, h: 3.2 })}
      />
    ),
    note: t(
      "包胶尺寸见 USB-IF《USB Type-C Connectors and Cable Assemblies Compliance Document》附录 B（Rev 1.2）。规范会更新，设计前查最新版。这里插座缩进墙内的距离是示意。",
      "Overmold limits: USB-IF, USB Type-C Connectors and Cable Assemblies Compliance Document, Appendix B (Rev 1.2). Specs get revised, so check the current one. How far the receptacle sits back here is illustrative.",
    ),
    noteTitle: t("出处", "Source"),
  },
  {
    title: t("公差叠加：最坏情况", "Tolerance stack: the worst case"),
    label: t("公差叠加", "Tolerance stack"),
    say: t(
      "插座不会正好在开孔中间：板子能挪，贴片有偏差，开孔位置也有公差。最坏情况是各项偏向同一边，按这里的示意值，加起来左右、上下各偏 0.35 mm。开孔每边至少要比包胶大这么多。",
      "The receptacle never sits exactly in the middle of the opening: the board can shift, the receptacle is placed with some error, and the opening's position has a tolerance. Worst case, they all push the same way: with the illustrative values here, 0.35 mm each way. The opening must be at least that much bigger than the overmold on every side.",
    ),
    // 「最坏情况」 a little before halfway, 「每边至少」 at the end.
    show: ({ c, at }) => {
      at(0.42, () => c.insertWorst())
      at(0.8, () => c.marginTo(0.35, () => c.insertWorst()))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-1">
        <MarginSlider s={s} c={c} />
        <WorstHint s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>四项偏差里，板子在孔里挪只影响左右，螺柱高度和板厚只影响上下，贴片和开孔位置两个方向都有。所以左右、上下分开叠。</p>
        <p>最坏情况：各项同时偏向一边，直接相加。这样留出来的开孔，每一台都插得进。</p>
      </>,
      <>
        <p>Of the four, the board shifting in its holes acts only sideways, boss height and board thickness only up–down, and placement and the opening's position both ways. So the two directions are stacked separately.</p>
        <p>Worst case: all of them push the same way at once, so add them. An opening sized this way takes the plug on every single unit.</p>
      </>,
    ),
    task: { label: t("自己调余量或四项偏差，让最坏的一台也插到底", "Turn the clearance or the four contributions until even the worst unit seats"), done: (s) => s.worstOk },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("开孔 12.65 × 6.8 mm，比包胶每边大 0.15 mm。最坏的一台插得进吗？", "The opening is 12.65 × 6.8 mm, 0.15 mm per side bigger than the overmold. Will the worst unit take the plug?")}
          options={byLocale(["插得进，名义上有余量", "插不进：最坏情况偏 0.35 mm，比余量大", "全看运气"], ["Yes, there's nominal clearance", "No: worst case it's 0.35 mm off, more than the clearance", "Pure luck"])}
          answer={1}
          explain={t(
            "左右：板子定位 0.15 + 贴片 0.10 + 外壳 0.10 = 0.35 mm；上下也是 0.35。偏向一边时，包胶就顶到了开孔边。",
            "Sideways: board 0.15 + placement 0.10 + housing 0.10 = 0.35 mm; up–down it's 0.35 too. Pushed to one side, the overmold catches the edge of the opening.",
          )}
          onReveal={() => c.setMargin(0.15)}
        />
        <TolSliders s={s} c={c} />
      </>
    ),
    note: t(
      "这里的各项公差是示意值，真实数值看板厂、贴片厂和模厂的能力。插头本身（金属头 ±0.03 mm）由插座导正，这里不计。",
      "The tolerances here are illustrative; real values come from your board house, assembler and molder. The plug itself (shell ±0.03 mm) is centered by the receptacle and isn't counted.",
    ),
    noteTitle: t("示意数值", "Illustrative numbers"),
  },
  {
    title: t("平方和：省一点，担一点风险", "Root-sum-square: leaner, a little risk"),
    label: t("平方和", "RSS"),
    say: t(
      "各项同时偏到头的机会很小。按平方和估算，每边只要留 0.21 mm，缝更小更好看。代价是偶尔有一台偏到边上，插不到底。",
      "All of them hitting their limits at once is unlikely. A root-sum-square estimate asks for only 0.21 mm a side, a tighter, neater gap. The price: now and then a unit lands off to one side and the plug won't seat.",
    ),
    // 「按平方和估算」 about a quarter in, 「偶尔有一台」 two thirds in.
    show: ({ c, at }) => {
      at(0.3, () => c.marginTo(0.21))
      at(0.68, () => c.insertWorst())
    },
    params: ({ s, c }) => {
      const m = marginOf(s.open)
      const worst = need(worstCase(s.tol))
      const lean = need(rss(s.tol))
      const fails = batchFails(s.open, s.tol)
      return (
        <div className="mt-2 space-y-2">
          <Choice
            name={t("余量按", "Clearance by")}
            value={m === worst ? "worst" : m === lean ? "rss" : ""}
            onChange={(v) => c.setMargin(v === "worst" ? worst : lean)}
            options={[
              { value: "worst", label: t(`最坏情况 ${mm(worst)}`, `Worst case ${mm(worst)}`) },
              { value: "rss", label: t(`平方和 ${mm(lean)}`, `RSS ${mm(lean)}`) },
            ]}
          />
          <MarginSlider s={s} c={c} />
          <Readout label={t(`抽 ${BATCH} 台`, `${BATCH} units`)} value={fails} unit={t("台插不到底", "won't seat")} tone={fails ? "warning" : "success"} />
          {m < lean - 1e-9 ? (
            <Hint tone="warning">
              {t(
                `余量比平方和还小：抽 ${BATCH} 台，有 ${fails} 台插不到底。`,
                `Less clearance than root-sum-square: of ${BATCH} units, ${fails} won't take the plug.`,
              )}
            </Hint>
          ) : m > worst + 0.5 ? (
            <Hint>{t("开孔太大也不好：缝隙难看，进灰进水也更容易。按最坏情况再留一点就够。", "Too big isn't good either: the gap looks sloppy and lets in dust and water. Worst case plus a little is enough.")}</Hint>
          ) : null}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>平方和是统计估算：把各项当成互相独立的随机偏差，合起来约等于各项平方和再开方。四项各 ±0.1 mm 都作用在同一方向时，最坏情况是 0.4，平方和只有 √4 × 0.1 = 0.2。</p>
        <p>这里抽样时，假设各项偏差呈正态分布、公差是 3 倍标准差，这是常用的假设，真实分布要看工厂的数据。量大、能接受少量不良时用平方和；每一台都必须插得进，就按最坏情况。</p>
      </>,
      <>
        <p>Root-sum-square is a statistical estimate: treat each contribution as an independent random error, and together they come to about the square root of the sum of their squares. Four errors of ±0.1 mm acting the same way: worst case 0.4, root-sum-square only √4 × 0.1 = 0.2.</p>
        <p>The sampling here assumes each error is normal with its tolerance at 3 standard deviations, the usual assumption; the real spread comes from the factory's data. Use root-sum-square for volume when a few rejects are acceptable; when every unit must take the plug, use the worst case.</p>
      </>,
    ),
    task: { label: t("随机插几台：余量按平方和留时，看看会不会有一台卡住", "Try a few random units: with the clearance by root-sum-square, does one get stuck?"), done: (s) => s.samples >= 5 },
    extra: ({ s, c }) => (
      <>
        <Button size="sm" variant="secondary" className="mt-3" onClick={() => c.insertSample()}>
          <Dices />
          {t("随机插一台", "Try a random unit")}
        </Button>
        <TolSliders s={s} c={c} />
      </>
    ),
    note: t(
      "抽样用的分布和各项数值都是示意；插不到底的台数会随真实的偏差分布变。",
      "The distribution and the values sampled here are illustrative; how many units won't seat depends on the real spread of the errors.",
    ),
    noteTitle: t("示意数值", "Illustrative numbers"),
  },
]

/** 思路卡: the order, how to ask an agent for this layout, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先和电子工程师定板子：外形、安装孔，接口、按键、LED、天线在板上的位置",
      "按板子的安装孔放螺柱，坐标直接用板子的数据；螺柱不对称，板子装不反",
      "天线放在一端，周围 15 mm 不放金属（以模组厂指南为准）：电池挪到另一头，那端用塑料筋托",
      "电池仓按鼓包后的厚度留：新电池厚 × 1.1 不超过仓高（10% 是经验值，问电池厂）",
      "USB-C 开孔按插头包胶的最大尺寸 12.35 × 6.5 开，每边再加公差叠加的余量",
      "余量按最坏情况相加；用平方和更省，但要接受少量插不到底",
    ],
    prompt:
      "建一个电子盒的下壳。坐标：Z 朝上，原点在底面中心。外形 80×44×16，底厚 1.6，壁厚 1.6，顶面开口。里面放一块 74×38×1 的电路板，板底离壳底面 8，用 4 个螺柱托住：螺柱中心在 (−12, ±16) 和 (32, ±16)，外径 5.2，从底板内面长到 z=8，和板子的安装孔一一对应，坐标就用这几个数。板子 −X 端是天线（x 从 −37 到 −31），x<−16 的范围里不放金属：那一端用一条塑料筋托住（x 从 −34 到 −32，y 从 −8 到 8，高到 z=8），不用螺柱和螺钉。电池 32×24，放在 x≥0 的一侧；电池仓高 6.4（底板内面到板底），按鼓包 10% 算，新电池最厚 5.8。+X 墙上开 USB-C 孔：中心 y=0、z=10.63（对准插座），尺寸 = 插头包胶最大 12.35×6.5 加每边 0.35 的公差余量，即 13.05×7.2，转角 R1.6。把孔宽、孔高、每边余量、电池仓高做成参数。建完量一下开孔尺寸、开孔中心和四个螺柱的坐标。",
    check: [
      "螺柱和板孔是不是一一对上：量四个螺柱的中心，和板子的安装孔坐标比，差不能超过孔里的余量",
      "螺柱是不是不对称（或有定位销）：板子转 180° 还装得上，产线上就会装反",
      "天线一端 15 mm 内有没有金属：电池离天线只有 5 mm 时，铝塑膜会挡住天线、让调谐偏掉；螺钉和金属装饰也算",
      "电池仓是不是按鼓包后的厚度留的：仓高 6.0 时，按 10% 算最厚选约 5.4 的电池（5.4 × 1.1 ≈ 5.94），不是 6.0；软包也不能靠挤压塞进去",
      "USB-C 开孔是不是按插头包胶开的，不是按插座本体或金属头开的：放进 12.35 × 6.5 的包胶，还要插得到底",
      "每边余量够不够最坏情况：四项各 ±0.1 都作用在同一方向，最坏情况要 0.4，不是取最大的 0.1；平方和的 0.2 要接受少量不良",
    ],
  },
  {
    order: [
      "Settle the board with the electronics engineer first: its outline, mounting holes, and where the connector, button, LED and antenna sit on it",
      "Put the bosses under the board's mounting holes, using the board's own coordinates; make them asymmetric so the board can't go in backwards",
      "Antenna at one end with no metal within 15 mm (follow the module maker's guide): the battery at the other end, a plastic rib under the antenna end",
      "Size the battery bay for the swollen cell: new thickness × 1.1 no more than the bay (10% is a rule of thumb; ask the cell maker)",
      "Cut the USB-C opening for the plug overmold's maximum, 12.35 × 6.5, plus a clearance per side for the tolerance stack",
      "Stack the clearance worst case; root-sum-square is leaner, but accepts a few units the plug won't seat in",
    ],
    prompt:
      "Build the bottom shell of a small electronics enclosure. Coordinates: Z up, origin at the center of the bottom face. Outside 80×44×16, floor 1.6, walls 1.6, open at the top. Inside goes a 74×38×1 circuit board whose underside is 8 above the bottom face, carried by 4 bosses: centers at (−12, ±16) and (32, ±16), 5.2 outer diameter, rising from the inside of the floor to z=8, one under each of the board's mounting holes, using exactly these coordinates. The board's −X end is the antenna (x from −37 to −31): no metal where x<−16, so that end rests on a plastic rib (x from −34 to −32, y from −8 to 8, up to z=8), with no boss or screw. The 32×24 battery goes on the x≥0 side; the bay is 6.4 high (inside of the floor to the board's underside), so allowing 10% swell the new cell is at most 5.8 thick. In the +X wall cut the USB-C opening: centered at y=0, z=10.63 (on the receptacle), sized as the plug overmold's maximum 12.35×6.5 plus 0.35 clearance per side, so 13.05×7.2, with R1.6 corners. Make the opening width and height, the clearance per side and the bay height parameters. When done, measure the opening's size and center and the four bosses' coordinates.",
    check: [
      "Do the bosses meet the board's holes one for one? Measure the four boss centers against the hole coordinates: no more off than the holes' play",
      "Are the bosses asymmetric (or is there a locating pin)? If the board still fits turned 180°, the line will fit it backwards",
      "Any metal within 15 mm of the antenna end? A battery 5 mm away blocks and detunes the antenna with its foil; screws and metal trim count too",
      "Is the bay sized for the swollen cell? With a 6.0 bay and 10% swell, the thickest cell is about 5.4 (5.4 × 1.1 ≈ 5.94), not 6.0; and a pouch cell mustn't be squeezed in",
      "Is the USB-C opening cut for the plug overmold, not the receptacle body or the metal shell? A 12.35 × 6.5 overmold has to go in and the plug seat",
      "Is the clearance per side enough for the worst case? Four errors of ±0.1 acting the same way need 0.4, not the largest single 0.1; root-sum-square's 0.2 accepts a few rejects",
    ],
  },
)

const lesson: LessonDef<ElecState, ElectronicsLayoutScene> = {
  id: "electronics-layout",
  codes: ["6.5.5"],
  title: t("电子件布局与开孔公差", "PCB layout and opening tolerances"),
  create: (v, emit) => new ElectronicsLayoutScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "先定接口、按键、LED、天线在板上的位置，外壳的开孔跟着定；天线周围不放金属（Espressif 建议至少 15 mm，以模组厂为准）",
      "电池仓按鼓包后的厚度留（常说 8–10%，问电池厂），别让电池顶着尖角和螺柱",
      "USB-C 开孔 ≥ 包胶最大尺寸（12.35 × 6.5）+ 两边各一份公差叠加：最坏情况相加，平方和更省但有风险",
    ],
    [
      "Fix where the connector, button, LED and antenna sit on the board first; the housing openings follow. No metal near the antenna (Espressif suggests at least 15 mm; follow your module maker)",
      "Size the battery bay for the swollen cell (8–10% is the usual figure; ask the cell maker), and keep the cell off sharp corners and bosses",
      "USB-C opening ≥ overmold maximum (12.35 × 6.5) plus the tolerance stack on each side: worst case adds them; root-sum-square is leaner but riskier",
    ],
  ),
  next: {
    to: "/learn/lesson/disassembly",
    label: t("可拆解与回收", "Design for disassembly"),
    text: t("装得进去以后，还要拆得开、分得清。", "Once it goes together, it also has to come apart and sort cleanly."),
  },
  overlay: ({ s }) => <ElecPanel s={s} />,
}

export default lesson
