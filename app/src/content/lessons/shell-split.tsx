import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { fitOf, H, LIP, SplitScene, ZW, type Preset, type ScrewSide, type SplitState } from "./shell-split.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 5.6.1 「外观件拆件与结构化」: why a hollow form is split, where the split goes so each shell releases,
 * where the parting line shows, the lip in section, its clearances, and which side the screws come from.
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step shows the way it goes wrong,
 * then lands on the right answer, and the failures are drawn: a closed shell whose core can't come out,
 * a groove left as an undercut, a line across the highlight, a plain joint you can see through, a lip with
 * no clearance or no room at the top, screw heads on the top.
 */

const mm = (v: number) => v.toFixed(2)

const extraText = (s: SplitState) =>
  s.extraLine === "both"
    ? t("两个壳都有", "On both shells")
    : s.extraLine === "top"
      ? t("上壳多一条", "One more on the top shell")
      : s.extraLine === "bottom"
        ? t("下壳多一条", "One more on the bottom shell")
        : t("没有", "None")

function HeightSlider({ s, c }: { s: SplitState; c: SplitScene }) {
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={t("分型高度", "Split height")}
      value={s.h}
      min={4}
      max={H - 4}
      step={0.5}
      onChange={(v) => c.setSplit({ h: v })}
      hint={t(`腰线（最宽处，带美工线）在 ${ZW} mm。`, `The waistline (widest section, with the groove) is at ${ZW} mm.`)}
    />
  )
}

function Legend() {
  return (
    <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      <span className="size-3 rounded-xs bg-axis-y" />
      <span>{t("拔模足够", "Enough draft")}</span>
      <span className="size-3 rounded-xs bg-scene-modified" />
      <span>{t("拔模不足 1°", "Under 1° of draft")}</span>
      <span className="size-3 rounded-xs bg-axis-x" />
      <span>{t("倒扣", "Undercut")}</span>
      <span className="h-0 w-3 border-t border-dashed border-muted-foreground" />
      <span>{t("这个壳的模具自己的分模线", "A parting line the shell's own mold needs")}</span>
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

/** The lip's fit against the common practice, and what goes wrong outside it. */
function FitHint({ s }: { s: SplitState }) {
  const f = fitOf(s)
  if (f === "stuck")
    return (
      <Hint tone="warning">
        {s.side < 0
          ? t(
              `过盈 ${mm(-s.side)} mm：公止口比上壳让出的槽还宽，上壳卡在止口上，压不下去。`,
              `${mm(-s.side)} mm of interference: the lip is wider than the recess in the top shell, which sits on the lip and won't go down.`,
            )
          : t(
              "没有间隙：名义上刚好贴着，可注塑件有公差、有变形，一叠加就顶住，上壳压不下去。侧面单边留 0.05–0.1 mm。",
              "No clearance: on paper they just touch, but molded parts have tolerances and warp, so they add up and the top shell won't go down. Leave 0.05–0.1 mm per side.",
            )}
      </Hint>
    )
  if (f === "bottomed")
    return (
      <Hint tone="warning">
        {t(
          `顶部没留空：止口比槽深高出 ${mm(-s.top)} mm，先顶到上壳，外面的口沿合不拢，留下一条缝。顶部留 0.1–0.2 mm。`,
          `No room at the top: the lip is ${mm(-s.top)} mm taller than its recess, bottoms out first, and the rims outside can't close, leaving a gap. Leave 0.1–0.2 mm at the top.`,
        )}
      </Hint>
    )
  if (f === "tight")
    return (
      <Hint tone="warning">
        {t("间隙比常见的经验值还小：公差一叠加，可能装不进，或者止口先顶住。", "Less clearance than common practice: once tolerances add up, it may not go in, or the lip may bottom out.")}
      </Hint>
    )
  if (f === "loose")
    return (
      <Hint tone="warning">
        {t(
          `间隙太大：止口定位不住，两个壳能错开 ${mm(s.side)} mm，外面出现段差，就和平口差不多了。`,
          `Too loose: the lip no longer locates, the shells can shift ${mm(s.side)} mm and show a step outside, hardly better than a plain joint.`,
        )}
      </Hint>
    )
  return null
}

const STEPS: StepDef<SplitState, SplitScene>[] = [
  {
    title: t("一体的造型，两个零件", "One form, two parts"),
    label: t("拆件", "Split"),
    say: t(
      "造型给的是一个整体，里面是空的，要装电路板。封闭的空壳没法一次注塑：型芯放进去，就拿不出来。所以拆成上壳和下壳，每个都是开口的壳，各自开模。",
      "Design hands over one whole form: hollow, with a circuit board to go inside. A closed hollow shell can't be molded in one shot: once the core is in, it can't come out. So it is split into a top and a bottom shell, each open on one side and molded on its own.",
    ),
    // 「封闭的空壳」 about a third in, 「所以拆成」 two thirds.
    show: ({ c, at }) => {
      at(0.32, () => c.reveal(true))
      at(0.66, () => c.pullApart())
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Choice
          name={t("拆件", "Split")}
          value={s.whole ? "whole" : "split"}
          onChange={(v) => c.setWhole(v === "whole")}
          options={[
            { value: "whole", label: t("一体", "One piece") },
            { value: "split", label: t("上下两个壳", "Top and bottom") },
          ]}
        />
        <ParamSlider className="px-0" label={t("拉开", "Pull apart")} value={s.explode} min={0} max={30} step={0.5} onChange={(v) => c.setExplode(v)} />
        {s.whole && (
          <Hint tone="warning">
            {t(
              "一体：里面的空腔要靠型芯撑出来，可型芯四面都被壳包住，开模时退不出来；电路板也放不进去。拆成开口的壳，型芯才能沿开模方向退出。",
              "One piece: the cavity inside has to be formed by a core, but the shell wraps the core on every side, so it can't be pulled out; nor can the board go in. Open shells let the core come out along the pull.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <p>拆成几个壳、从哪里拆，外观、模具和装配要一起定：每多一个零件，就多一副模具，也多一条缝。最常见的是上下两个壳，沿同一个方向开模、装配。</p>,
      <p>How many shells, and where to split, is decided by the looks, the molds and the assembly together: every extra part is one more mold and one more gap. Most common is a top and a bottom shell, molded and assembled along one direction.</p>,
    ),
    task: { label: t("切到「一体」，看看型芯为什么出不来", "Switch to “One piece” and see why the core can't come out"), done: (s) => s.sawWhole },
  },
  {
    title: t("分在哪：两个壳各自脱模", "Where to split: each shell has to release"),
    label: t("分型面", "Parting plane"),
    say: t(
      "两个壳各自沿 Z 开模。从口沿往外，先是朝口沿一侧脱模的面，过了最宽处就换了方向。分型面放高了，美工线整条落进下壳，凹槽成了倒扣，还多一条分模线。放在最宽的那一圈，两个壳都干净。",
      "Each shell is molded on its own, pulled along Z. Walking out from the rim, faces first release toward the rim; past the widest point they switch direction. Split too high, and the whole groove falls into the bottom shell: its recess becomes an undercut, and that shell needs one more parting line. Split on the widest section, and both shells come out clean.",
    ),
    // 「分型面放高了」 a little under halfway, 「放在最宽的那一圈」 the last sentence.
    show: ({ c, at }) => {
      at(0.46, () => c.splitTo(21))
      at(0.82, () => c.splitTo(ZW))
    },
    seconds: 12,
    params: ({ s, c }) => (
      <>
        <HeightSlider s={s} c={c} />
        <div className="mt-1">
          <Readout label={t("倒扣", "Undercut")} value={s.undercut ? t("有", "Yes") : t("无", "No")} tone={s.undercut ? "warning" : "success"} />
          <Readout label={t("多出的分模线", "Extra parting line")} value={extraText(s)} tone={s.extraLine ? "warning" : "success"} />
        </div>
        {s.undercut && (
          <Hint tone="warning">
            {t(
              `倒扣：美工线整条落在一个壳里，凹槽有一边朝着反方向，模具沿 Z 拉不出来。把分型面放回 ${ZW} mm 附近，让凹槽跨在两个壳之间。`,
              `Undercut: the whole groove sits in one shell, one side of its recess faces the wrong way, and the mold can't pull along Z. Put the split back near ${ZW} mm so the groove straddles the two shells.`,
            )}
          </Hint>
        )}
        <Legend />
      </>
    ),
    body: byLocale(
      <>
        <p>最宽处如果不在口沿上，这个壳的模具就得在最宽处再分一次模，产品上多一条线。</p>
        <p>美工线跨在分型面上时，凹槽的上下两边各归一个壳，都朝着自己的开模方向；整条落进一个壳，凹槽总有一边朝着反方向，就成了倒扣。</p>
      </>,
      <>
        <p>If the widest point isn't at a shell's rim, that shell's mold has to split again at the widest point, leaving one more line on the product.</p>
        <p>When the groove straddles the split, its upper and lower sides go to different shells, each facing its own pull. Put the whole groove in one shell, and one of its sides always faces the wrong way: an undercut.</p>
      </>,
    ),
    task: { label: t("自己拖分型高度：先放到别处看看问题，再找回干净的高度", "Drag the split height yourself: somewhere that causes trouble, then back to a clean one"), done: (s) => s.triedOff && s.foundClean },
    extra: ({ c }) => (
      <Predict
        question={t("分型面放在哪，两个壳都只有口沿这一条线？", "Where should the split go so each shell has just the one line at its rim?")}
        options={byLocale(["顶部的肩部圆角上", "腰线：最宽的那一圈", "正中间的高度"], ["On the shoulder radius at the top", "The waistline: the widest section", "Halfway up"])}
        answer={1}
        explain={t(
          "两个壳的脱模方向在最宽处翻转。分型面放在最宽处，两边的模具分型线都和口沿重合，产品上只有一条线。",
          "The release direction flips at the widest section. Split there, and both molds' parting lines coincide with the rims: one line on the product.",
        )}
        onReveal={() => c.setSplit({ h: ZW })}
      />
    ),
  },
  {
    title: t("分型线和高光", "The parting line and the highlight"),
    label: t("分型线", "Parting line"),
    say: t(
      "两个壳之间总有一条缝，常带一点错位。切过肩部的高光带，亮面被暗线切断，最显眼；放在侧面上，也看得见。藏进美工线的阴影里，就几乎看不出来。",
      "There's always a gap between two shells, often with a slight mismatch. Across the shoulder's highlight, a dark line cuts the bright band: as visible as it gets; on the side wall, it still shows. Hidden in the groove's shadow, it almost disappears.",
    ),
    show: ({ c, at }) => {
      at(0.24, () => c.showRegion("highlight"))
      at(0.55, () => c.showRegion("side"))
      at(0.72, () => c.showRegion("groove"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Choice<Preset>
          name={t("位置", "Position")}
          value={c.region(s)}
          onChange={(v) => c.preset(v)}
          options={[
            { value: "highlight", label: t("肩部高光上", "On the highlight") },
            { value: "side", label: t("侧面上", "On the side") },
            { value: "groove", label: t("美工线里", "In the groove") },
          ]}
        />
        <ParamSlider className="px-0" label={t("倾斜", "Tilt")} unit="°" value={s.tilt} min={-10} max={10} step={0.5} onChange={(v) => c.setSplit({ tilt: v })} />
        {Math.abs(s.tilt) >= 0.5 && s.undercut ? (
          <Hint tone="warning">
            {t(
              "斜着走出了美工线：分型线的两端露在侧面上，凹槽还成了倒扣。斜着走的分型线，要和最宽处、美工线一起设计。",
              "Tilted out of the groove: the ends of the line show on the side wall, and the recess becomes an undercut. A sloping split has to be designed together with the widest section and the groove.",
            )}
          </Hint>
        ) : (
          c.region(s) === "highlight" && (
            <Hint tone="warning">{t("切过高光带：亮面被一条暗线切断，从哪个角度看都很显眼。", "Across the highlight: a dark line cuts the bright band, and it shows from every angle.")}</Hint>
          )
        )}
      </div>
    ),
    body: byLocale(
      <p>缝和错位都是免不了的，能选的只有它落在哪。另一种藏法是「面刮」：让上壳外形比下壳大 0.1–0.15 mm，错位永远朝一个方向，看起来像设计好的台阶。</p>,
      <p>
        The gap and the mismatch can't be avoided; all you choose is where they fall. Another way to hide them is to make the top shell 0.1–0.15 mm larger than the bottom, so any mismatch always steps the same way and
        reads as a designed step.
      </p>,
    ),
    task: { label: t("先放到高光带上，再放回美工线里", "Put it on the highlight first, then back in the groove"), done: (s) => s.sawHighlight && s.sawGroove },
    note: t(
      "转一转视角：高光带跟着视线在肩部移动，而美工线里一直是暗的。常见的美工线约 0.5 × 0.5 mm，这里放大画了。",
      "Orbit the view: the highlight slides along the shoulder with your eye, while the groove stays dark. A typical groove is about 0.5 × 0.5 mm; it's drawn larger here.",
    ),
    noteTitle: t("看的时候", "While you look"),
  },
  {
    title: t("止口：对齐，也挡住视线", "The lip: alignment, and it blocks the view"),
    label: t("止口", "Lip"),
    say: t(
      "剖开口沿看。平口对接时，两个壳只靠螺丝定位，稍一变形就错开，缝里还能一眼看进壳里。加一圈止口：下壳内侧的凸边插进上壳，两个壳互相定位，视线也被挡住了。",
      "Cut through the rim and look. With a plain butt joint, only the screws locate the shells: any warp shows as a step, and you can see straight inside through the gap. Add a lip: a raised rim inside the bottom shell fits up into the top shell, the shells locate each other, and the line of sight is blocked.",
    ),
    // 「加一圈止口」 just past halfway.
    show: ({ c, at }) => at(0.55, () => c.showLip(true)),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Choice
          name={t("口沿", "Rim")}
          value={s.lip ? "lip" : "plain"}
          onChange={(v) => c.setLip(v === "lip")}
          options={[
            { value: "plain", label: t("平口", "Plain") },
            { value: "lip", label: t("止口", "Lip and groove") },
          ]}
        />
        <ParamSlider className="px-0" label={t("缝隙", "Gap")} value={s.explode} min={0} max={1.5} step={0.05} onChange={(v) => c.setExplode(v)} />
        {!s.lip && (
          <Hint tone="warning">
            {t(
              "平口：两个壳只靠螺丝定位，稍一变形就错开；缝里能直接看进壳里，漏光、进灰。",
              "Plain joint: only the screws locate the shells, so any warp shows as a step; and you can see inside through the gap: light leaks out, dust gets in.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <p>下壳内侧的凸边叫公止口，上壳内侧让出来的那一圈槽叫母止口。止口是用来定位、遮缝的：壳的刚度主要靠壁厚和筋，止口的配合面自己也要拔模，并不帮助脱模。</p>,
      <p>
        The raised rim inside the bottom shell is the male lip; the recess left inside the top shell is the female side. The lip is there to locate the shells and cover the gap: a shell's stiffness comes mainly from its walls
        and ribs, and the lip's fit faces need draft themselves rather than helping release.
      </p>,
    ),
    task: { label: t("平口和止口都看一遍", "Look at both the plain joint and the lip"), done: (s) => s.triedLip && s.triedPlain },
    note: t(
      "公止口一般做在较薄、或者更容易受力变形的那个壳上，放在内侧，外力压过来时被另一个壳顶住。",
      "The male lip usually goes on the thinner shell, or the one more likely to be pushed in, on the inside, so a push from outside is taken by the other shell.",
    ),
    noteTitle: t("放在哪个壳", "Which shell gets it"),
  },
  {
    title: t("止口要留间隙", "The lip needs clearance"),
    label: t("配合间隙", "Clearance"),
    say: t(
      "止口和上壳之间要留间隙：侧面单边常留 0.05 到 0.1 mm，顶部留 0.1 到 0.2 mm。侧面不留间隙，公差一叠加，上壳就压不下去。顶部不留空，止口稍高一点就先顶住，外面的口沿就合不上。",
      "Leave clearance between the lip and the top shell: commonly 0.05 to 0.1 mm per side, and 0.1 to 0.2 mm at the top. With none at the side, tolerances add up and the top shell won't go down. With none at the top, a lip a little too tall bottoms out first, and the rims outside can't close.",
    ),
    // 「侧面不留间隙」 halfway, 「顶部不留空」 three quarters in; each lands back on the usual value.
    show: ({ c, at }) => {
      at(0.5, () => c.fitTo({ side: 0 }))
      at(0.66, () => c.fitTo({ side: LIP.side }))
      at(0.74, () => c.fitTo({ top: -0.2 }))
      at(0.9, () => c.fitTo({ top: LIP.top }))
    },
    seconds: 14,
    params: ({ s, c }) => (
      <div className="mt-2">
        <ParamSlider
          className="px-0"
          label={t("侧面间隙（单边）", "Side clearance (each side)")}
          value={s.side}
          min={-0.2}
          max={0.4}
          step={0.01}
          onChange={(v) => c.setFit({ side: v })}
          hint={t("负数是过盈：公止口比槽宽。", "Negative is interference: the lip is wider than its recess.")}
        />
        <ParamSlider
          className="px-0"
          label={t("顶部避空", "Top clearance")}
          value={s.top}
          min={-0.4}
          max={0.4}
          step={0.01}
          onChange={(v) => c.setFit({ top: v })}
          hint={t("负数：止口比槽深还高。", "Negative: the lip is taller than its recess is deep.")}
        />
        <FitHint s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>常见经验：公止口宽约为壁厚的一半，高约为宽的 1–1.5 倍，配合面也要拔模。各厂标准不同。</p>
        <p>顶部留空，是让两个壳靠外面的口沿贴合，而不是靠止口顶着：这样外面的缝才合得拢。</p>
      </>,
      <>
        <p>Common practice: the male lip is about half the wall thick and 1–1.5 times as tall as it is wide, and the fit faces need draft too. Every company has its own standard.</p>
        <p>The room at the top makes the shells meet at the outer rims rather than rest on the lip: that is what lets the seam outside close.</p>
      </>,
    ),
    task: { label: t("把侧面间隙拖到 0 以下，再拖回来", "Drag the side clearance below 0, then back"), done: (s) => s.sawStuck },
  },
  {
    title: t("螺丝从哪边来", "Which side the screws come from"),
    label: t("螺丝柱", "Bosses"),
    say: t(
      "螺丝从看不见的底面打进来，穿过下壳的过孔，拧进上壳的长螺丝柱。螺丝柱、止口都沿 Z，装配方向和开模方向一致，一个直线动作就装好。从顶面打，螺丝头就露在外观面上。",
      "The screws come in from the hidden bottom face, through clearance holes in the bottom shell, into long bosses in the top shell. Bosses and lip all run along Z: assembly follows the pull direction, one straight motion. Screw from the top, and the heads end up on the cosmetic surface.",
    ),
    // The assembly first; 「从顶面打」 the last sentence, then back to the bottom.
    show: ({ c, at }) => {
      at(0.08, () => c.assemble())
      at(0.8, () => c.showScrews("top"))
      at(0.92, () => c.showScrews("bottom"))
    },
    params: ({ s, c }) => (
      <div className="mt-2">
        <Choice<ScrewSide>
          name={t("螺丝", "Screws")}
          value={s.screws}
          onChange={(v) => c.setScrews(v)}
          options={[
            { value: "bottom", label: t("从底面打", "From the bottom") },
            { value: "top", label: t("从顶面打", "From the top") },
          ]}
        />
        {s.screws === "top" && (
          <Hint tone="warning">
            {t(
              "螺丝头落在顶面的外观面上：要另加装饰盖遮住。能从底面进就从底面进。",
              "The screw heads land on the cosmetic top: they need covers added. Screw from the bottom whenever you can.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <p>从底面进，上壳只多出内部的螺丝柱，外观面保持完整。从侧面打进来的螺丝需要侧向的孔，在开模方向上又是倒扣。</p>,
      <p>From the bottom, the top shell only gains bosses inside and its cosmetic surface stays whole. Screws from the side need side holes: undercuts again, along the pull.</p>,
    ),
    task: { label: t("换成「从顶面打」，看螺丝头落在哪", "Switch to “From the top” and see where the heads end up"), done: (s) => s.triedTop },
  },
]

/** 思路卡: the order, how to ask an agent for this split, what to check in what comes back (from the old quiz). */
const IDEA: Idea = byLocale(
  {
    order: [
      "先有完整的外形实体：圆角矩形的平面，从腰线向上下拔模的侧壁，肩部和底边圆角，腰线上一圈美工线",
      "抽壳成等壁厚的空心件",
      "找最宽的那一圈：水平的分型面放在腰线上，落进美工线里",
      "用分型面把实体切成上壳、下壳两个零件",
      "下壳内侧做公止口，上壳让出槽，侧面和顶部都留间隙",
      "螺丝从底面进：上壳做螺丝柱，下壳做带过孔的套筒，都沿 Z",
      "拔模分析看两个壳，再剖开口沿看止口",
    ],
    prompt:
      "把一个外观壳体拆成上下两个壳。坐标：Z 朝上，原点在底面中心。外形：平面是 110×72 的圆角矩形，转角 R20，总高 32；最宽处是 z=13 的腰线，侧壁从腰线向上、向下各拔模 3°；顶部肩部圆角 R10，底边圆角 R5；腰线上一圈 0.5×0.5 的美工线。先抽壳，壁厚 2。在 z=13 放水平的分型面，正好落在美工线里，把实体切成上壳和下壳两个零件。下壳内侧做一圈公止口，宽 1、高 1.4，上壳让出对应的槽；侧面单边间隙 0.1，顶部避空 0.2，配合面拔模。螺丝从底面打：在 (±40, ±22) 四处，上壳做外径 6.4 的螺丝柱，一直连到顶面内侧，下壳做带过孔的套筒，都沿 Z。顶面不开孔。做完用拔模分析检查两个壳都没有倒扣，再剖开口沿量两处间隙。",
    check: [
      "分型线是不是在最宽的那一圈、在美工线里：拔模分析里两个壳都只有口沿一条分模线，没有倒扣",
      "美工线有没有整条落进一个壳：落进去，凹槽就是倒扣；分型面斜着走时，两端有没有走出美工线",
      "缝落在哪：别切过肩部的高光带。切在高光上不会显得利落，喷漆也盖不住缝",
      "止口在下壳内侧，侧面单边 0.05–0.1、顶部 0.1–0.2 的间隙有没有留：剖开量出来，别只看截图。间隙为 0 或负的装不进；顶部没留空，外面会留一条缝",
      "止口是用来定位、挡视线的，不是用来加强，也不帮助脱模：它的配合面自己也要拔模",
      "螺丝从底面进，顶面没有孔；螺丝柱、止口都沿 Z，没有侧向的孔",
    ],
  },
  {
    order: [
      "Start from the whole outer solid: a rounded-rectangle plan, walls drafted up and down from the waistline, shoulder and bottom radii, a groove around the waist",
      "Shell it into a hollow part of even wall thickness",
      "Find the widest section: a level parting plane on the waistline, inside the groove",
      "Split the solid with it into two parts, a top and a bottom shell",
      "Add the male lip inside the bottom shell and its recess in the top shell, with clearance at the side and the top",
      "Screws from the bottom: bosses in the top shell, sleeves with clearance holes in the bottom shell, all along Z",
      "Check both shells with a draft analysis, then cut through the rim to look at the lip",
    ],
    prompt:
      "Split a styled housing into a top and a bottom shell. Coordinates: Z up, origin at the center of the bottom face. Form: a 110×72 rounded-rectangle plan with R20 corners, 32 tall overall; the widest section is the waistline at z=13, and the walls are drafted 3° up and 3° down from it; a shoulder radius of R10 on top and R5 around the bottom edge; a 0.5×0.5 groove around the waistline. Shell it first, wall 2. Put a level parting plane at z=13, right inside the groove, and split the solid into two parts, a top shell and a bottom shell. Add a male lip around the inside of the bottom shell, 1 wide and 1.4 tall, with the matching recess in the top shell: 0.1 clearance per side, 0.2 at the top, fit faces drafted. Screws from the bottom at the four points (±40, ±22): bosses of 6.4 outer diameter in the top shell, running up to the inside of the top, and sleeves with clearance holes in the bottom shell, all along Z. No holes in the top face. When done, check with a draft analysis that neither shell has an undercut, then cut through the rim and measure both clearances.",
    check: [
      "Is the parting line on the widest section, inside the groove? In a draft analysis each shell has a single line at its rim and no undercut",
      "Did the whole groove end up in one shell? Then its recess is an undercut. If the split slopes, do its ends leave the groove?",
      "Where does the gap fall? Not across the shoulder's highlight: a cut there doesn't look crisp, and paint won't hide the gap",
      "Is the lip inside the bottom shell, with 0.05–0.1 per side and 0.1–0.2 at the top? Cut through and measure, don't go by a screenshot. Zero or negative won't go in; no room at the top holds the seam open",
      "The lip locates the shells and blocks the view; it doesn't add strength or help release, and its fit faces need draft themselves",
      "Do the screws come from the bottom, with no holes in the top? Do the bosses and lip all run along Z, with no side holes?",
    ],
  },
)

const lesson: LessonDef<SplitState, SplitScene> = {
  id: "shell-split",
  codes: ["5.6.1"],
  title: t("外观件拆件：分型线、止口与装配", "Splitting a styled housing: parting line, lip and assembly"),
  create: (v, emit) => new SplitScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "分型面放在最宽的那一圈：两个壳都只在口沿有一条线；放在别处，会多一条分模线，凹槽还会变成倒扣",
      "缝要藏：别切过高光，放进美工线、台阶这类阴影里",
      "止口定位、遮缝，侧面单边留 0.05–0.1 mm、顶部留 0.1–0.2 mm 并拔模；螺丝从底面进，装配方向和开模方向一致",
    ],
    [
      "Split on the widest section: each shell then has a single line at its rim. Anywhere else adds a parting line, and a groove can become an undercut",
      "Hide the gap: keep it off the highlight and put it in a shadow, such as a groove or a step",
      "A lip and groove locates the shells and hides the gap (0.05–0.1 mm per side, 0.1–0.2 mm at the top, with draft). Screws come in from the bottom, along the same direction as the pull",
    ],
  ),
  next: {
    to: "/learn/lesson/styling-dfm",
    label: t("造型件的 DFM 回检", "DFM review of a styled part"),
    text: t("拆好的外观件再过一遍拔模、壁厚、倒扣，而且不碰外观面。", "Run the split part through draft, wall thickness and undercut checks, without touching the cosmetic surface."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      <SceneChip>
        {t("分型", "Split")} z {s.h} mm{s.tilt !== 0 ? ` · ${t("倾斜", "tilt")} ${s.tilt}°` : ""}
      </SceneChip>
      {s.step === 1 && (
        <SceneChip tone={!s.undercut && !s.extraLine ? "primary" : undefined}>
          {!s.undercut && !s.extraLine ? t("两个壳都干净", "Both shells clean") : s.undercut ? t("有倒扣", "Undercut") : t("多一条分模线", "Extra parting line")}
        </SceneChip>
      )}
      {(s.step === 3 || s.step === 4) && <SceneChip>{t("剖面 · 前视", "Section · Front")}</SceneChip>}
    </div>
  ),
}

export default lesson
