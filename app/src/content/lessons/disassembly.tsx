import { RotateCcw, Wrench } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  DisassemblyScene,
  designKey,
  FASTENER_NAME,
  fullTally,
  housingPlastics,
  mixedBin,
  ORIGINAL,
  partsFor,
  removable,
  screwdrivers,
  STEP,
  tallyOf,
  TOOL_NAME,
  type Design,
  type DisState,
  type Tally,
} from "./disassembly.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.5.6 「可拆解与回收」: take a speaker apart, count what it costs, redesign one thing at a time, sort
 * the parts. Played step by step (docs/specs/2026-11-30-lesson-playback.md): the demo strips the
 * speaker part by part, points at the glue and the fused front, then flips one redesign switch per
 * step; switched back, notes beside the parts say in red what it costs (three screwdrivers, heat and
 * prying, plastics that can't be sorted, housings nobody can identify).
 */

type Row = { key: keyof Tally | "toolsN" | "fastN"; label: string; value: (x: Tally) => string; better: (now: Tally, was: Tally) => boolean }
const ROWS: Row[] = [
  { key: "steps", label: t("拆卸步骤", "Removal steps"), value: (x) => String(x.steps), better: (a, b) => a.steps < b.steps },
  { key: "toolsN", label: t("工具", "Tools"), value: (x) => String(x.tools.length), better: (a, b) => a.tools.length < b.tools.length },
  { key: "fastN", label: t("紧固方式", "Fastening kinds"), value: (x) => String(x.fasteners.length), better: (a, b) => a.fasteners.length < b.fasteners.length },
  { key: "glued", label: t("胶接处", "Glued joints"), value: (x) => String(x.glued), better: (a, b) => a.glued < b.glued },
  { key: "mixed", label: t("分不开的混合材料", "Inseparable mixes"), value: (x) => String(x.mixed), better: (a, b) => a.mixed < b.mixed },
  { key: "marked", label: t("标了材料的塑料件", "Plastic parts marked"), value: (x) => `${x.marked} / ${x.plastics}`, better: (a, b) => a.marked > b.marked },
]

/** The running tally; from the first redesign on, beside the original's. On a phone it shrinks to chips (`max-lg`). */
function TallyPanel({ s }: { s: DisState }) {
  const now = tallyOf(s.design, s.removed)
  const was = fullTally(ORIGINAL)
  const compare = s.step >= STEP.screws
  // Only a finished strip compares fairly (half taken apart, everything looks cheaper).
  const done = removable(s.design).every((id) => s.removed.includes(id))
  if (s.step === STEP.sort) {
    // Sorting: the streams need the room; what counts now is how much ends up mixed.
    const mixed = mixedBin(s.design).length
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
        <SceneChip>{designKey(s.design) === designKey(ORIGINAL) ? t("原设计", "Original") : t("改进后", "Redesigned")}</SceneChip>
        {s.sortedDesign !== "none" && (
          <SceneChip>
            {t("进混合料", "Mixed waste")}
            <span className={cn("font-mono font-medium", mixed ? "text-destructive" : "text-success")}>{mixed}</span>
          </SceneChip>
        )}
      </div>
    )
  }
  return (
    <>
      <div className="pointer-events-none absolute left-3 top-3 flex max-w-60 flex-wrap gap-1.5 lg:hidden">
        <SceneChip>{t(`${now.steps} 步`, `${now.steps} steps`)}</SceneChip>
        <SceneChip>{t(`工具 ${now.tools.length}`, `${now.tools.length} tools`)}</SceneChip>
        <SceneChip>{t(`胶 ${now.glued}`, `${now.glued} glued`)}</SceneChip>
        <SceneChip>{t(`混材 ${now.mixed}`, `${now.mixed} mixed`)}</SceneChip>
      </div>
      <div className="pointer-events-none absolute left-3 top-3 w-72 rounded-lg border bg-popover p-3 shadow-popover max-lg:hidden">
        <div className="flex items-baseline justify-between text-small">
          <span className="font-medium">{t("拆一台要多少功夫", "What it takes to strip one")}</span>
          {compare && <span className="text-caption text-muted-foreground">{t("原设计", "Original")}</span>}
        </div>
        <div className="mt-2 space-y-1">
          {ROWS.map((r) => (
            <div key={r.key} className="flex items-baseline gap-2 text-small">
              <span className="flex-1 text-muted-foreground">{r.label}</span>
              <span className={cn("w-12 text-right font-mono font-medium tabular", compare && done && r.better(now, was) && "text-success")}>{r.value(now)}</span>
              {compare && <span className="w-12 text-right font-mono tabular text-faint-foreground">{r.value(was)}</span>}
            </div>
          ))}
        </div>
        {now.tools.length > 0 && (
          <div className="mt-2 border-t pt-2 text-caption text-muted-foreground">
            {t("工具：", "Tools: ")}
            {now.tools.map((x) => TOOL_NAME[x]).join(t("、", ", "))}
          </div>
        )}
        {now.fasteners.length > 0 && (
          <div className="text-caption text-muted-foreground">
            {t("紧固：", "Fastening: ")}
            {now.fasteners.map((x) => FASTENER_NAME[x]).join(t("、", ", "))}
          </div>
        )}
      </div>
    </>
  )
}

/** What was just clicked, or why it won't come off yet. */
function Inspector({ s, c }: { s: DisState; c: DisassemblyScene }) {
  const specs = partsFor(s.design)
  const p = specs.find((x) => x.id === s.inspected)
  const name = (id: string) => specs.find((x) => x.id === id)?.name ?? id
  return (
    <>
      {s.blocked && <Hint tone="warning">{t(`还拆不下来：先拆${s.blocked.needs.map(name).join("、")}。`, `Won't come off yet: first remove the ${s.blocked.needs.map(name).join(", ")}.`)}</Hint>}
      {p && !s.blocked && (
        <div className="mt-3 rounded-lg border p-3 text-small">
          <div className="font-medium text-body">{p.name}</div>
          <div className="mt-1 text-muted-foreground">
            {t("材料：", "Material: ")}
            {s.design.marks || !p.plastic ? p.material : t("没有标记，认不出", "unmarked, can't tell")}
          </div>
          <div className="text-muted-foreground">{p.how}</div>
          {p.tools.length > 0 && (
            <div className="text-muted-foreground">
              {t("工具：", "Tools: ")}
              {p.tools.map((x) => TOOL_NAME[x]).join(t("、", ", "))}
            </div>
          )}
          {p.id === "front" && !s.design.mono && <div className="mt-1 text-destructive">{t("软胶是注塑时熔在 PC 上的，扯不下来。", "The soft TPE was moulded onto the PC; it won't pull off.")}</div>}
        </div>
      )}
      <Button size="sm" variant="ghost" className="mt-2" disabled={s.playing || s.removed.length === 0} onClick={() => c.reassemble()}>
        <RotateCcw />
        {t("重新装上", "Put it back")}
      </Button>
    </>
  )
}

/** Try it: put it back together and watch it come apart again, counting. */
function StripAgain({ s, c }: { s: DisState; c: DisassemblyScene }) {
  return (
    <div className="mt-3">
      <Button size="sm" variant="secondary" disabled={s.playing} onClick={() => c.replay()}>
        <Wrench />
        {t("再拆一遍", "Strip it again")}
      </Button>
    </div>
  )
}

/** One redesign switch, the step's key parameter. */
const CHOICE: Record<keyof Design, { label: string; off: string; on: string }> = {
  oneScrew: { label: t("螺钉", "Screws"), off: t("三种", "Three types"), on: t("统一一种", "One type") },
  snaps: { label: t("电池、网罩、喇叭线", "Battery, grille, wires"), off: t("胶和焊锡", "Glue, solder"), on: t("卡扣和插头", "Snaps, plugs") },
  mono: { label: t("外壳", "Housings"), off: t("三种塑料", "Three plastics"), on: t("只用 PP", "PP only") },
  marks: { label: t("材料记号", "Material mark"), off: t("不标", "None"), on: ">PP<" },
}

function DesignChoice({ s, c, k }: { s: DisState; c: DisassemblyScene; k: keyof Design }) {
  const o = CHOICE[k]
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="text-small font-medium">{o.label}</span>
      <Segmented
        size="sm"
        value={s.design[k] ? "on" : "off"}
        onValueChange={(v) => c.choose({ [k]: v === "on" })}
        options={[
          { value: "off", label: o.off },
          { value: "on", label: o.on },
        ]}
        aria-label={o.label}
      />
    </div>
  )
}

const tone = (good: boolean) => (good ? "success" : "warning")

const STEPS: StepDef<DisState, DisassemblyScene>[] = [
  {
    title: t("先拆一遍", "Take it apart first"),
    label: t("拆解", "Strip"),
    say: t(
      "一台小音箱到了寿命，修理、回收都要先把它拆开。电池在后壳里面，不先开后壳就拿不出来。从背面标签开始一件件拆，面板记着几步、几种工具、几处胶。",
      "A small speaker has reached the end of its life, and repairing or recycling it starts with taking it apart. The battery sits inside the rear housing: until that's off, it won't come out. Strip it from the back label down, part by part; the panel counts the steps, the tools and the glued joints.",
    ),
    // 「拿不出来」 about two fifths in: the battery won't come; 「从背面标签开始」 a little past halfway: the strip.
    show: ({ c, at }) => {
      at(0.4, () => c.takeOff("battery"))
      removable(ORIGINAL).forEach((id, i) => at(0.57 + i * 0.055, () => c.takeOff(id)))
    },
    body: byLocale(
      <>
        <p>修理的人和回收厂都要走一遍同样的路。拆得越费劲，越可能被整个丢进粉碎机，塑料混在一起。</p>
        <p>面板数的是这几样：拆几步、几种工具、几种紧固方式、几处胶、几处分不开的材料。都是越少越好；后面每一步改一样，看它怎么降下来。</p>
      </>,
      <>
        <p>Repairers and recyclers both have to follow the same path. The harder it is, the more likely the whole thing goes into a shredder, plastics and all.</p>
        <p>The panel counts these: removal steps, tools, kinds of fastening, glued joints and materials that won't separate. Fewer is better for each; every step after this changes one thing, and you can watch the numbers drop.</p>
      </>,
    ),
    task: {
      label: t("想自己拆：点「重新装上」，再按顺序一件件点下来；先点电池试试", "To strip it yourself: “Put it back”, then click the parts off in order; try the battery first"),
      done: (s) => s.handStripped,
    },
    extra: ({ s, c }) => <Inspector s={s} c={c} />,
  },
  {
    title: t("哪里最费事", "Where it hurts"),
    label: t("难拆处", "Hot spots"),
    say: t(
      "最费事的是胶和分不开的材料。标签、电池和网罩都是胶粘的，只能撬，电池还要先加热，撬破软包可能起火。前壳是 PC 外面包了一圈 TPE 软胶，两种塑料熔在一起，分不开。",
      "The worst of it is the glue and the materials that won't separate. The label, the battery and the grille are glued, so they have to be pried off; the battery needs heat first, and a punctured pouch can catch fire. The front is PC with a band of soft TPE moulded on: the two plastics are fused and can't be separated.",
    ),
    // The glued parts turn red as they're named; the front with 「前壳」, a little before two thirds.
    show: ({ c, at }) => {
      at(0.16, () => c.reveal("glue"))
      at(0.58, () => c.reveal("all"))
    },
    body: byLocale(
      <>
        <p>包胶是在硬壳上直接注一层软胶：两种塑料在模具里熔在一起，用机械方法分不开，也很难认出是什么料。</p>
        <p>常见的误解是「都是塑料，一起回收就行」。不同塑料大多互不相容，混在一起再生，性能很差。</p>
      </>,
      <>
        <p>An overmould is soft plastic moulded straight onto the hard shell: the two fuse in the mould, no mechanical method parts them, and it's hard to even tell what they are.</p>
        <p>A common misconception is that plastic is plastic and can all be recycled together. Most plastics don't mix well, and recycled blends perform poorly.</p>
      </>,
    ),
    task: { label: t("点前壳，试着把软胶分下来", "Click the front housing and try to get the soft band off"), done: (s) => s.triedFront },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("这样的前壳到了回收厂，最可能的结局是？", "At a recycling plant, what most likely happens to this front housing?")}
          options={byLocale(
            ["分成 PC 和 TPE，各自再生", "当混合料：降级使用或者焚烧", "整件直接拿去再用"],
            ["It's split into PC and TPE and each is recycled", "It goes as mixed plastic: downcycled or burned", "It's reused as is"],
          )}
          answer={1}
          explain={t(
            "两种塑料熔在一起，分不开，也很难认。混在一起的料性能差，通常只能降级使用或者焚烧回收能量。",
            "Fused together, the two plastics can't be separated and are hard to identify. Mixed plastic performs poorly, so it's usually downcycled or burned for energy.",
          )}
          onReveal={() => c.tryRemove("front")}
        />
        <Inspector s={s} c={c} />
      </>
    ),
  },
  {
    title: t("统一螺钉", "One screw type"),
    label: t("统一螺钉", "One screw"),
    say: t(
      "螺钉有三种头：后盖是梅花，电路板是小十字，喇叭是大十字，每种都得换一把螺丝刀。统一成一种，一把螺丝刀就拆完，产线装配也省事。",
      "The screws come in three heads: Torx on the back, small Phillips on the board, larger Phillips on the driver, and each needs its own screwdriver. Make them one type, and one screwdriver takes it all apart; assembly on the line gets easier too.",
    ),
    // 「统一成一种」 at about three fifths.
    show: ({ c, at }) => at(0.6, () => c.choose({ oneScrew: true })),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <DesignChoice s={s} c={c} k="oneScrew" />
        <div>
          <Readout label={t("螺丝刀", "Screwdrivers")} value={screwdrivers(s.design).length} unit={t("把", "")} tone={tone(s.design.oneScrew)} />
          <Readout label={t("工具一共", "Tools in all")} value={fullTally(s.design).tools.length} unit={t("样", "")} />
        </div>
        {!s.design.oneScrew && (
          <Hint tone="warning">
            {t(
              "三种螺钉头，要备三把螺丝刀，拆的时候换来换去。每多一种，就多一种可能找不到的工具：手边少一把，就拆不下去。",
              "Three screw heads take three screwdrivers, swapped back and forth as you go. Each extra type is one more tool someone may not have: one missing, and the strip stops there.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>这台音箱的三种是梅花 T6、十字 PH00 和十字 PH1：后盖、电路板、喇叭各用一种。</p>
        <p>统一成十字 PH1 以后，工具从 6 样变成 4 样。剩下的撬片、热风枪和烙铁，是胶和焊锡带来的，下一步去掉。</p>
      </>,
      <>
        <p>Here the three are Torx T6, Phillips PH00 and Phillips PH1: one each for the back, the board and the driver.</p>
        <p>Made all Phillips PH1, the tools go from 6 to 4. The pry tool, heat gun and soldering iron that are left come from the glue and the solder, which go next.</p>
      </>,
    ),
    task: {
      label: t("统一螺钉以后点「再拆一遍」，数一数用了几把螺丝刀", "With one screw type, “Strip it again” and count the screwdrivers"),
      done: (s) => s.replays.some((k) => k[0] === "1"),
    },
    extra: ({ s, c }) => (
      <>
        <StripAgain s={s} c={c} />
        <Inspector s={s} c={c} />
      </>
    ),
  },
  {
    title: t("卡扣和插头代替胶和焊锡", "Snaps and plugs, not glue and solder"),
    label: t("卡扣插接", "Snaps, plugs"),
    say: t(
      "再把胶和焊锡换掉：电池放进卡扣支架，拉一下拉环就出来；喇叭线改成插头，网罩改成卡扣。不用加热，也不用烙铁，胶接从 3 处变成 0。",
      "Then replace the glue and the solder: the battery sits in a snap bracket and comes out with a pull tab; the speaker wires get a plug, and the grille snaps on. No heat, no soldering iron, and the glued joints go from 3 to 0.",
    ),
    // 「电池放进卡扣支架」 right after the opening clause.
    show: ({ c, at }) => at(0.15, () => c.choose({ snaps: true })),
    params: ({ s, c }) => {
      const x = fullTally(s.design)
      return (
        <div className="mt-2 space-y-2">
          <DesignChoice s={s} c={c} k="snaps" />
          <div>
            <Readout label={t("胶接", "Glued")} value={x.glued} unit={t("处", "")} tone={tone(x.glued === 0)} />
            <Readout label={t("步骤", "Steps")} value={x.steps} />
            <Readout label={t("工具", "Tools")} value={x.tools.length} unit={t("样", "")} />
          </div>
          {!s.design.snaps && (
            <Hint tone="warning">
              {t(
                "电池粘死了：要先加热把胶烤软再撬，撬破软包可能起火。网罩只能硬撬，常常拆坏；喇叭线焊在板上，要动烙铁。",
                "The battery is stuck down: the glue has to be heated soft before prying, and a punctured pouch can catch fire. The grille can only be pried off and often breaks; the speaker wires are soldered to the board and need an iron.",
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>背面那张胶粘、盖住螺钉的标签也去掉了：拆卸从 7 步变成 6 步，工具只剩一把螺丝刀。</p>
        <p>法规也在往这边走：欧盟电池法规（EU）2023/1542 第 11 条要求，从 2027 年 2 月起，产品里的便携式电池要能由用户用市售工具拆换，不用加热或溶剂（有例外）。生态设计法规（EU）2024/1781 也把可维修、可回收列进了可以对产品提出要求的方面。</p>
      </>,
      <>
        <p>The glued label over the screws goes too: stripping takes 6 steps instead of 7, and the only tool left is one screwdriver.</p>
        <p>
          Regulation is heading the same way: Article 11 of the EU Batteries Regulation (EU) 2023/1542 requires, from February 2027, that portable batteries in products be removable and replaceable by the user with
          commercially available tools, without heat or solvents (with exceptions). The Ecodesign for Sustainable Products Regulation (EU) 2024/1781 also lists reparability and recyclability among the product aspects it can
          set requirements for.
        </p>
      </>,
    ),
    task: {
      label: t("换成卡扣和插头，再拆一遍，看步骤和工具少了多少", "With snaps and plugs, strip it again and see how many steps and tools are gone"),
      done: (s) => s.replays.some((k) => k.startsWith("11")),
    },
    extra: ({ s, c }) => (
      <>
        <StripAgain s={s} c={c} />
        <Inspector s={s} c={c} />
      </>
    ),
    note: t(
      "法规条文有适用范围和例外，这里只说方向。做具体产品时查最新的法规文本和对应的产品规则。",
      "The regulations have scopes and exceptions; this only gives the direction. For a real product, check the current texts and the rules for that product group.",
    ),
    noteTitle: t("法规", "Regulations"),
  },
  {
    title: t("一种塑料", "One plastic"),
    label: t("单一材料", "One plastic"),
    say: t(
      "外壳用了三种塑料，前壳的 PC 和 TPE 还熔在一起，回收厂只能当混合料，降级用或者烧掉。前后壳都改成 PP，握感靠模具上的纹理，不再包软胶。",
      "The housings use three plastics, and the front's PC and TPE are fused together: a recycler can only treat it as mixed plastic, to be downcycled or burned. Make both housings PP and get the grip from a texture in the mould, with no soft overmould.",
    ),
    // 「前后壳都改成 PP」 a little past halfway.
    show: ({ c, at }) => at(0.58, () => c.choose({ mono: true })),
    params: ({ s, c }) => {
      const x = fullTally(s.design)
      return (
        <div className="mt-2 space-y-2">
          <DesignChoice s={s} c={c} k="mono" />
          <div>
            <Readout label={t("外壳塑料", "Housing plastics")} value={housingPlastics(s.design)} unit={t("种", "")} tone={tone(s.design.mono)} />
            <Readout label={t("分不开的混合材料", "Inseparable mixes")} value={x.mixed} tone={tone(x.mixed === 0)} />
          </div>
          {!s.design.mono && (
            <Hint tone="warning">
              {t(
                "PC 和 TPE 在模具里熔在一起，用机械方法分不开。混在一起再生，性能很差，通常只能降级使用，或者焚烧回收能量。",
                "The PC and TPE fused in the mould, and no mechanical method parts them. Recycled together they perform poorly, so they're usually downcycled or burned for energy.",
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <p>同一种塑料可以整块进同一条回收线。要软的手感，可以把软胶做成能拆下来的单独零件，或者用模具纹理代替。</p>,
      <p>One plastic can go whole into one recycling stream. For a soft feel, make the soft part a separate, removable piece, or use a moulded texture instead.</p>,
    ),
    extra: ({ s, c }) => (
      <>
        <Hint>{t("点一下前壳和后壳，看材料一栏。", "Click the front and rear housings and look at their material.")}</Hint>
        <Inspector s={s} c={c} />
      </>
    ),
  },
  {
    title: t("标上材料记号", "Mark the material"),
    label: t("材料记号", "Marks"),
    say: t(
      "拆下来的外壳没有记号，认不出是什么塑料，只能进混合料。在内侧刻上材料记号，尖括号里写 PP，分拣的人一看就知道它进哪一堆。",
      "Unmarked, a housing that comes off can't be told apart from other plastics, so it goes to mixed waste. Mould a material mark inside it, PP between angle brackets, and whoever sorts it knows at a glance which pile it belongs in.",
    ),
    // 「在内侧刻上」 a little before halfway.
    show: ({ c, at }) => at(0.45, () => c.choose({ marks: true })),
    params: ({ s, c }) => {
      const x = fullTally(s.design)
      return (
        <div className="mt-2 space-y-2">
          <DesignChoice s={s} c={c} k="marks" />
          <Readout label={t("标了材料的塑料件", "Plastic parts marked")} value={`${x.marked} / ${x.plastics}`} tone={tone(x.marked === x.plastics)} />
          {!s.design.marks && (
            <Hint tone="warning">
              {t(
                "没有记号，拆下来的外壳认不出是什么塑料，不能放心地混进同种塑料里，只能当混合料。",
                "Without a mark, nobody can tell which plastic a housing is, so it can't safely join a single-plastic stream and ends up as mixed waste.",
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <p>记号按 ISO 11469 刻在外壳内侧，比如 &gt;PP&lt;。尖括号里的缩写来自 ISO 1043，填料也要写出来：含 30% 矿物填料的 PP 写成 &gt;PP-MD30&lt;。</p>,
      <p>The mark follows ISO 11469 and is moulded inside the housing, such as &gt;PP&lt;. The abbreviation between the brackets comes from ISO 1043, and fillers are spelled out too: PP with 30% mineral filler is &gt;PP-MD30&lt;.</p>,
    ),
    task: {
      label: t("单一材料、标上记号以后，再拆一遍", "With one plastic and the marks, strip it again"),
      done: (s) => s.replays.some((k) => k.endsWith("11")),
    },
    extra: ({ s, c }) => (
      <>
        <StripAgain s={s} c={c} />
        <Inspector s={s} c={c} />
      </>
    ),
  },
  {
    title: t("分拣：每个零件进哪一堆", "Sorting: where each part goes"),
    label: t("分拣", "Sort"),
    say: t(
      "最后分拣。原设计里，标签、认不出的后壳、分不开的前壳，三件进了混合料；改过以后，塑料件都进同一种塑料的回收。电池永远单独收，混进粉碎线会起火。",
      "Last, the sorting. In the original, the label, the unidentifiable rear housing and the inseparable front, three parts, end up as mixed waste; after the redesign, every plastic part goes to one single-plastic stream. Batteries are always collected separately: in a shredding line they start fires.",
    ),
    // 「原设计里」 just after the opening; 「改过以后」 about halfway.
    show: ({ c, at }) => {
      at(0.1, () => c.sort("original"))
      at(0.5, () => c.sort("improved"))
    },
    params: ({ s, c }) => {
      const which = designKey(s.design) === designKey(ORIGINAL) ? "original" : "improved"
      const mixed = mixedBin(s.design).length
      return (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-small font-medium">{t("设计", "Design")}</span>
            <Segmented
              size="sm"
              value={which}
              onValueChange={(v) => c.sort(v)}
              options={[
                { value: "original", label: t("原设计", "Original") },
                { value: "improved", label: t("改进后", "Redesigned") },
              ]}
              aria-label={t("设计", "Design")}
            />
          </div>
          <Readout label={t("进混合料", "Mixed waste")} value={mixed} unit={t("件", "")} tone={tone(mixed === 0)} />
          {s.sortedDesign === "original" && (
            <Hint tone="warning">
              {t(
                "3 件进了混合料：粘着胶的标签、没有记号认不出的后壳、两种塑料分不开的前壳。",
                "3 parts end up mixed: the glued label, the unmarked rear housing nobody can identify, and the front whose two plastics won't separate.",
              )}
            </Hint>
          )}
          {s.sortedDesign === "improved" && <Hint>{t("塑料件都进了同一种塑料的回收，混合料里什么也没有。", "Every plastic part goes to one single-plastic stream; nothing is left as mixed.")}</Hint>}
        </div>
      )
    },
    body: byLocale(
      <p>混合料通常只能降级使用，或者焚烧回收能量。一个零件要进同种塑料的回收，得同时做到三件事：拆得下来、认得出来、只有一种料。</p>,
      <p>Mixed waste is usually downcycled or burned for energy. To go to a single-plastic stream, a part needs all three: it comes off, it can be identified, and it's one material.</p>,
    ),
  },
]

/** 思路卡: the order to design it in, how to ask an agent for this housing, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先按顺序拆一遍，列出步骤、工具、紧固方式、胶接和分不开的材料",
      "螺钉统一成一种，一把螺丝刀拆到底",
      "胶和焊锡换成卡扣和插头：电池进卡扣支架、带拉环，喇叭线用插头，网罩卡上",
      "外壳只用一种塑料（这里是 PP），手感靠模具纹理，不包软胶",
      "塑料件内侧刻上材料记号，比如 >PP<",
      "再拆一遍、分拣：每个零件都有去处，电池单独收",
    ],
    prompt:
      "做一个小音箱的外壳装配，要好拆、好回收。Z 朝上，外形宽 120（沿 X）、高 64（沿 Z）、厚 50（沿 Y），四角圆角 R12，正面朝 −Y。前壳和后壳都用 PP，壁厚 2，不包 TPE 软胶，握持纹理做在模具上；前壳开 92×46、圆角 R8 的喇叭口，金属网罩用卡扣卡在前壳上。后壳用 4 颗十字 PH1 螺钉固定，孔距 96×40，边上加卡扣；电路板和喇叭也用 PH1 螺钉，整机只有这一种螺钉。电池放在卡扣支架里，带拉环，用插头接线，不用胶；喇叭线用插头接到电路板，不焊。前后壳内侧都刻 >PP< 材料记号。最后给一张拆卸表：按顺序写每一步拆什么、用什么工具、什么紧固方式，并数出步骤、工具种类和胶接处。",
    check: [
      "螺钉是不是全是同一种头：三种头就要三把螺丝刀；拆卸表里工具一栏是不是只有一把螺丝刀",
      "有没有胶和焊锡：电池、网罩、喇叭线是不是不加热、不用烙铁就能拆下，电池能不能用普通工具取出",
      "顺序走不走得通：每一件要先拆的东西，表里是不是都排在它前面；开了后壳是不是就能拿到电池",
      "外壳是不是只有一种塑料：有没有把 TPE 软胶包在 PC 上这种熔在一起、分不开的组合",
      "材料记号在不在、写得对不对：>PP< 刻在内侧，有填料要写出来，比如 >PP-MD30<",
    ],
  },
  {
    order: [
      "Strip it once in order and list the steps, tools, kinds of fastening, glued joints and inseparable materials",
      "Make the screws one type, so one screwdriver does the whole strip",
      "Replace glue and solder with snaps and plugs: the battery in a snap bracket with a pull tab, the speaker wires on a plug, the grille snapped on",
      "One plastic for the housings (PP here), with the grip from a moulded texture, no soft overmould",
      "Mould a material mark inside each plastic part, such as >PP<",
      "Strip it again and sort it: every part has somewhere to go, and the battery is collected on its own",
    ],
    prompt:
      "Build an assembly for a small speaker housing that's easy to take apart and recycle. Z up; overall 120 wide (along X), 64 high (along Z) and 50 deep (along Y), corners rounded R12, front facing −Y. Make the front and rear housings both PP, 2 thick, with no TPE overmould and the grip texture in the mould; cut a 92×46 speaker opening with R8 corners in the front, and snap a metal grille onto it. Fix the rear housing with 4 Phillips PH1 screws on a 96×40 pattern, plus snaps along the edge; the board and the driver use PH1 screws too, so the whole product has one screw type. Put the battery in a snap bracket with a pull tab and a plug, no adhesive; plug the speaker wires into the board, no solder. Mould a >PP< material mark inside both housings. Finally give a removal table: in order, what comes off at each step, with which tool and what kind of fastening, and count the steps, the kinds of tool and the glued joints.",
    check: [
      "Is every screw the same head? Three heads mean three screwdrivers; does the removal table need just one screwdriver?",
      "Any glue or solder left? Do the battery, grille and speaker wires come off without heat or an iron, and does the battery come out with ordinary tools?",
      "Does the order work? Is everything that has to come off first listed before the part it blocks, and is the battery reachable once the rear housing is off?",
      "Is it one plastic? No TPE overmoulded on PC or any other fused pair that can't be separated",
      "Are the marks there and right? >PP< inside the housing, with any filler spelled out, such as >PP-MD30<",
    ],
  },
)

const lesson: LessonDef<DisState, DisassemblyScene> = {
  id: "disassembly",
  codes: ["6.5.6"],
  title: t("可拆解与回收", "Design for disassembly"),
  create: (v, emit) => new DisassemblyScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "数一数：拆几步、几种工具、几种紧固方式、几处胶、几处分不开的材料，越少越好",
      "统一螺钉，卡扣和插接代替胶和焊锡；电池要能用普通工具拆换，这也是欧盟法规的方向",
      "一个产品尽量只用一种塑料，别把不同塑料熔在一起；按 ISO 11469 标上 >PP< 这样的记号",
    ],
    [
      "Count it: steps, tools, fastening kinds, glued joints, inseparable materials. Fewer is better",
      "One screw type; snaps and connectors instead of glue and solder; a battery that ordinary tools can swap, which is where EU rules are heading",
      "Use as few plastics as you can and don't fuse different ones together; mark parts to ISO 11469, like >PP<",
    ],
  ),
  overlay: ({ s }) => <TallyPanel s={s} />,
}

export default lesson
