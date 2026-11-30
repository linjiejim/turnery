import { ArrowDown, ArrowUp, CircleCheck, CircleX, Scissors } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import {
  aShort,
  CREASE,
  DfmScene,
  FIX,
  MIN_DRAFT,
  noneFixed,
  OUTER_DRAFT,
  overCored,
  PAD,
  passes,
  PL_MAX,
  plOff,
  reversed,
  T_OK,
  WALL,
  type Check,
  type DfmState,
} from "./styling-dfm.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 5.6.2 「造型件的 DFM 回检」: a styled cover comes in; draft, wall thickness and undercuts are checked
 * and fixed without touching the Class-A surface. Played step by step (docs/specs/2026-11-30-lesson-playback.md):
 * each fix is acted out, and turned too far it fails in the scene: Class-A walls short of draft, inner
 * draft the wrong way, the pad cored out too deep, the parting line off the character line.
 */
const CHECK_NAME: Record<Check, string> = {
  draft: t("拔模", "Draft"),
  thick: t("壁厚", "Wall thickness"),
  undercut: t("倒扣", "Undercuts"),
}

function DraftLegend() {
  return (
    <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      <span className="size-3 rounded-xs bg-axis-y" />
      <span>{t(`拔模 ≥ ${MIN_DRAFT}°`, `Draft ≥ ${MIN_DRAFT}°`)}</span>
      <span className="size-3 rounded-xs bg-scene-modified" />
      <span>{t(`拔模不足 ${MIN_DRAFT}°`, `Under ${MIN_DRAFT}° of draft`)}</span>
      <span className="size-3 rounded-xs bg-axis-x" />
      <span>{t("倒扣：反着开模方向", "Undercut: against the pull")}</span>
    </div>
  )
}

function ThickLegend() {
  return (
    <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      <span className="size-3 rounded-xs bg-primary" />
      <span>{t(`偏薄：小于 ${T_OK[0]} mm`, `Thin: under ${T_OK[0]} mm`)}</span>
      <span className="size-3 rounded-xs bg-axis-y" />
      <span>{t(`正常：主壁 ${WALL} mm 左右`, `Normal: around the ${WALL} mm main wall`)}</span>
      <span className="size-3 rounded-xs bg-scene-modified" />
      <span>{t("偏厚", "Thick")}</span>
      <span className="size-3 rounded-xs bg-axis-x" />
      <span>{t("过厚：缩痕、变形的风险", "Too thick: risk of sink and warp")}</span>
    </div>
  )
}

function Status({ ok }: { ok: boolean }) {
  return ok ? <CircleCheck className="text-success" /> : <CircleX className="text-warning" />
}

const STEPS: StepDef<DfmState, DfmScene>[] = [
  {
    title: t("造型交过来了", "The styled part arrives"),
    label: t("A 面", "Class A"),
    say: t(
      "这是手持设备的上盖，外面这层蓝色是造型给的 A 面。内侧是结构快速抽出来的壳。接下来查三项：拔模、壁厚、倒扣。规则只有一条：A 面不能动，要改就改在内侧或模具上。",
      "This is the top cover of a handheld; the blue outer layer is the Class-A surface from design. The inside is a quick shell from engineering. Three checks come next: draft, wall thickness and undercuts. There is one rule: the Class-A surface can't change, so every fix goes on the inside or into the mold.",
    ),
    // 「内侧是结构……」: turn underneath; 「规则只有一条」: back to the outside.
    show: ({ c, at }) => {
      at(0.28, () => c.peek(true))
      at(0.6, () => c.peek(false))
    },
    body: byLocale(
      <>
        <p>A 面上有这些造型：底边一圈内收、一条清晰的腰线、{OUTER_DRAFT}° 的斜壁、肩部圆角，顶上鼓起一个拇指位。每一处都会在后面的检查里出现。</p>
        <p>A 面是看得见、摸得着的外观面，比例和高光都是造型反复调过的。改它就要回到造型重新评审，所以回检先在内侧和模具上想办法；内侧解决不了的，再拿着分析结果回去商量。</p>
      </>,
      <>
        <p>
          The Class-A surface carries these shapes: a tuck-under around the bottom edge, a crisp character line, walls drafted {OUTER_DRAFT}°, a shoulder radius, and a raised thumb pad on top. Each of them
          comes up in the checks that follow.
        </p>
        <p>
          The Class-A surface is the one people see and touch, and design has tuned its proportions and highlights over many rounds. Changing it means going back to design for another review, so a DFM review
          looks for fixes on the inside and in the mold first; what the inside can't solve goes back to design with the analysis in hand.
        </p>
      </>,
    ),
    task: { label: t("自己转到底下，看一眼内侧", "Orbit underneath yourself and take a look at the inside"), done: (s) => s.lookedInside },
    extra: ({ c }) => (
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => c.lookInside()}>
          <ArrowUp />
          {t("看内侧", "View the inside")}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => c.lookOutside()}>
          <ArrowDown />
          {t("看外面", "View the outside")}
        </Button>
      </div>
    ),
  },
  {
    title: t("检查一：拔模", "Check 1: draft"),
    label: t("拔模", "Draft"),
    say: t(
      "拔模分析按开模方向上色。外壁有 6° 斜度，是绿的；内壁竖直抽出来，0°，是橙色。外面不能动，就给内壁加 1.5° 拔模，越往开口越宽。斜反了，型芯就拔不出来。",
      "Draft analysis colors by the pull direction. The outer walls have 6° and show green; the inner walls were shelled straight, 0°, and show orange. The outside can't change, so the inner walls get 1.5° of draft, widening toward the opening. Lean them the wrong way, and the core can't come out.",
    ),
    // 「给内壁加 1.5° 拔模」 is said a little past halfway.
    show: ({ c, at }) => at(0.56, () => c.draftInTo(FIX.draftIn)),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider className="px-0" label={t("内壁拔模", "Inner wall draft")} unit="°" value={s.draftIn} min={-2} max={3} step={0.25} onChange={(v) => c.setDraftIn(v)} />
        <ParamSlider
          className="px-0"
          label={t("外壁拔模（A 面）", "Outer wall draft (Class A)")}
          unit="°"
          value={s.outerDraft}
          min={0}
          max={8}
          step={0.5}
          onChange={(v) => c.setOuterDraft(v)}
          hint={t(`造型给的是 ${OUTER_DRAFT}°。调低只是看看：A 面要是拔模不够，会怎样。`, `Design gave ${OUTER_DRAFT}°. Turn it down only to see what happens when the Class-A surface lacks draft.`)}
        />
        {reversed(s) && (
          <Hint tone="warning">
            {t(
              "拔模反了：内腔越往开口越窄，零件冷却收缩时抱紧型芯，型芯退不出来。把内壁拔模调回正的。",
              "Draft the wrong way: the hollow narrows toward the opening, the part shrinks onto the core as it cools, and the core can't back out. Turn the inner draft back to positive.",
            )}
          </Hint>
        )}
        {aShort(s) && (
          <Hint tone="warning">
            {t(
              "A 面拔模不足：外壁由型腔成形，内侧加多少拔模都帮不上。这种问题只能拿着分析结果，回去和造型商量改 A 面。",
              "The Class-A walls lack draft: the cavity forms them, so no amount of draft inside helps. This one can only go back to design, with the analysis in hand, to change the Class-A surface.",
            )}
          </Hint>
        )}
        {s.lowCount > 0 && !aShort(s) && !reversed(s) && (
          <Hint tone="warning">
            {t(`还有橙色：低于 ${MIN_DRAFT}° 的面开模时一路贴着钢面摩擦，可能拉伤、顶不出来。`, `Still orange: faces under ${MIN_DRAFT}° rub against the steel all the way out, and can scuff or stick.`)}
          </Hint>
        )}
        <DraftLegend />
      </div>
    ),
    body: byLocale(
      <>
        <p>型腔向上，成形外面；型芯向下，成形里面。内壁由型芯成形，拔模加在内侧就够了：外观完全不变，壁厚只在顶部那一段多一点。</p>
        <p>拔模不够，别指望加大顶出力硬顶出来：会拉伤、顶白，甚至把零件顶变形。底边那一圈红色是倒扣，留到第三项。</p>
      </>,
      <>
        <p>
          The cavity goes up and forms the outside; the core goes down and forms the inside. The core forms the inner walls, so draft added there is enough: the outside doesn't change at all, and the wall gets a
          little thicker only toward the top.
        </p>
        <p>Don't count on pushing harder with the ejectors when draft is short: that scuffs or whitens the part, or even deforms it. The red band around the bottom edge is an undercut: that's check three.</p>
      </>,
    ),
    task: { label: t("把内壁拔模拖到负值，看哪里变红", "Drag the inner draft below zero and see what turns red"), done: (s) => s.triedReverse },
    extra: ({ c }) => (
      <Predict
        question={t("外面不能动，内壁的拔模往哪边斜？", "The outside can't change. Which way should the inner walls slope?")}
        options={byLocale(
          ["上窄下宽：开口一侧最宽", "上宽下窄：顶上最宽", "不用斜，脱模剂能解决"],
          ["Narrower at the top, widest at the opening", "Wider at the top, narrowest at the opening", "No slope needed: mold release will handle it"],
        )}
        answer={0}
        explain={t(
          "型芯向下退出，内腔就要越往开口越宽。内壁往里收一点，壁厚只在顶部多一点点，外观完全不变。",
          "The core leaves downward, so the hollow must widen toward the opening. Leaning the inner walls in a little adds a hair of thickness near the top and leaves the outside untouched.",
        )}
        onReveal={() => c.setDraftIn(FIX.draftIn)}
      />
    ),
    note: t(
      "拔模阈值这里取 1°，是经验值。Protolabs 建议竖直面至少 0.5°，多数情况 2°；咬花面要更大。以供应商的 DFM 报告为准。",
      "The threshold here is 1°, a rule of thumb. Protolabs recommends at least 0.5° on vertical faces and 2° in most cases, more on textured faces. Go by your supplier's DFM report.",
    ),
    noteTitle: t("阈值", "Threshold"),
    terms: ["draft"],
  },
  {
    title: t("检查二：壁厚", "Check 2: wall thickness"),
    label: t("壁厚", "Wall"),
    say: t(
      "拇指位外面鼓起 3.5 mm，里面却是平的，这一块厚到 5.5 mm。厚处最后冷却、收缩最多，会在拇指放的地方拉出缩痕。从内侧掏空，壁厚回到 2 mm。掏得太深，顶上就太薄，可能充不满，也不结实。",
      "The thumb pad rises 3.5 mm on the outside while the inside stays flat: that patch is 5.5 mm thick. Thick areas cool last and shrink the most, pulling a sink mark right where the thumb rests. Core it out from the inside, and the wall is back to 2 mm. Core it too deep, and the top gets so thin it may not fill, and it's weak.",
    ),
    // 「从内侧掏空」 comes about 60% of the way in.
    show: ({ c, at }) => at(0.58, () => c.coreTo(FIX.core)),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider
          className="px-0"
          label={t("从内侧掏空", "Cored out from inside")}
          value={s.core}
          min={0}
          max={5}
          step={0.5}
          onChange={(v) => c.setCore(v)}
          hint={t(`拇指位鼓起 ${PAD.h} mm：掏空同样的深度，壁厚处处是 ${WALL} mm。`, `The pad rises ${PAD.h} mm: core out the same depth, and the wall is ${WALL} mm everywhere.`)}
        />
        <div>
          <Readout label={t("最厚", "Thickest")} value={s.tMax.toFixed(1)} unit="mm" tone={s.tMax > T_OK[1] ? "warning" : "success"} />
          <Readout label={t("最薄", "Thinnest")} value={s.tMin.toFixed(1)} unit="mm" tone={s.tMin < T_OK[0] ? "warning" : "success"} />
        </div>
        {overCored(s) && (
          <Hint tone="warning">
            {t(
              `掏得太深：拇指位顶上只剩 ${s.tMin.toFixed(1)} mm。太薄的地方熔料流得慢、凝固得早，可能充不满，也不结实。这里取 ${T_OK[0]} mm 为下限，是经验值，以材料和供应商的建议为准。`,
              `Cored too deep: only ${s.tMin.toFixed(1)} mm is left on top of the pad. Melt flows slowly through a thin spot and freezes early, so it may not fill, and it's weak. The floor here is ${T_OK[0]} mm, a rule of thumb: go by the material and your supplier.`,
            )}
          </Hint>
        )}
        <ThickLegend />
      </div>
    ),
    body: byLocale(
      <>
        <p>壁厚要处处均匀。造型上的凸起从内侧掏空，让内表面跟着外形走；需要刚度就加筋，不要加厚。</p>
        <p>厚的地方还拖长冷却时间：整个零件要等最厚的那一块凝固才能顶出。</p>
      </>,
      <>
        <p>Wall thickness should be even everywhere. Core styling bumps out from the inside so the inner surface follows the form; if you need stiffness, add ribs rather than thickness.</p>
        <p>A thick spot also stretches the cooling time: the whole part waits for its thickest patch to set before it can be ejected.</p>
      </>,
    ),
    task: { label: t("把掏空深度拖到 4.5 mm 以上，看顶上剩多薄", "Drag the coring past 4.5 mm and see how thin the top gets"), done: (s) => s.triedOvercore },
    extra: ({ s, c }) => (
      <Button size="sm" variant={s.section ? "secondary" : "ghost"} className="mt-3" onClick={() => c.setSection(!s.section)}>
        <Scissors />
        {s.section ? t("取消剖切", "Remove the section") : t("剖开看", "Cut it open")}
      </Button>
    ),
    note: t(
      "壁厚算法是简化的：每个点到对面表面最近点的距离。真实软件还会用球法或射线法，结果在圆角和转角处略有不同。",
      "The thickness here is simplified: each point's distance to the nearest point of the opposite surface. Real tools also offer sphere or ray methods, which differ a little at fillets and corners.",
    ),
    noteTitle: t("说明", "Note"),
  },
  {
    title: t("检查三：倒扣", "Check 3: undercuts"),
    label: t("倒扣", "Undercut"),
    say: t(
      "底边一圈内收，让零件显得轻薄。分型线在底边时，型腔要向上拔，内收的面却朝下，被零件自己挡住，成了倒扣。把分型线移到腰线上，这一圈改由型芯成形，倒扣就没了。移过了头，腰线以上的斜壁又成了倒扣。",
      "The tuck-under around the bottom edge makes the part look slimmer. With the parting line on the bottom edge, the cavity pulls upward, but the tucked faces point down, blocked by the part itself: an undercut. Move the parting line up to the character line, and that band is formed by the core: no undercut. Go past it, and the wall above the crease becomes an undercut instead.",
    ),
    // 「把分型线移到腰线上」 is said about halfway.
    show: ({ c, at }) => at(0.5, () => c.plTo(FIX.pl)),
    params: ({ s, c }) => {
      const off = plOff(s)
      return (
        <div className="mt-2 space-y-2">
          <ParamSlider
            className="px-0"
            label={t("分型线高度", "Parting line height")}
            value={s.pl}
            min={0}
            max={PL_MAX}
            step={0.5}
            onChange={(v) => c.setPl(v)}
            hint={t(`从底边量起。腰线在 ${CREASE} mm 高处，是外形最宽的地方。`, `Measured from the bottom edge. The character line is ${CREASE} mm up, where the outside is widest.`)}
          />
          <Readout label={t("倒扣", "Undercut")} value={s.underCount > 0 ? t("有", "Yes") : t("无", "None")} tone={s.underCount > 0 ? "warning" : "success"} />
          {off === "low" && (
            <Hint tone="warning">
              {t(
                "分型线低于腰线：它上面那段内收归型腔，面却朝下，型腔向上拔时被勾住。",
                "Parting line below the crease: the tucked band above it goes with the cavity but faces down, so it hooks the cavity as it pulls up.",
              )}
            </Hint>
          )}
          {off === "high" && (
            <Hint tone="warning">
              {t(
                "分型线高于腰线：它下面那段斜壁归型芯，面却朝上，型芯向下退时被勾住。分型线要走在最宽处，这里就是腰线。",
                "Parting line above the crease: the drafted wall below it goes with the core but faces up, so it hooks the core as it drops away. The parting line belongs at the widest section, here the character line.",
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>不用改造型，也不用滑块：分型线放在腰线上，下面那一圈朝下，正好跟型芯走；分型线还刚好落在这条棱上，看不出来。</p>
        <p>一整圈滑块也能做出内收，但模具贵得多；加大拔模解决不了倒扣，方向不对，角度再大也是勾住的。</p>
      </>,
      <>
        <p>
          No restyling and no slides: with the parting line on the character line, the band below it faces down, exactly right for the core, and the line sits on the crease, where nobody will see it.
        </p>
        <p>Slides all the way around could mold the tuck-under too, but the mold costs far more. More draft can't cure an undercut: facing the wrong way, it hooks at any angle.</p>
      </>,
    ),
    task: { label: t("把分型线拖到腰线以上，看哪里又变红", "Drag the parting line above the crease and see what turns red"), done: (s) => s.triedPlHigh },
    note: t(
      "这样型芯一侧要多出一圈钢包住内收的那一段，分型面不再是平的底面，模具结构要和模具厂确认。",
      "The core side now needs a ring of steel around the tucked band, and the parting surface is no longer the flat bottom: confirm the mold layout with the moldmaker.",
    ),
    noteTitle: t("模具上的代价", "The cost in the mold"),
  },
  {
    title: t("复检：三项全绿", "Re-check: all three green"),
    label: t("复检", "Re-check"),
    say: t(
      "三处修改都在内侧或模具上，A 面一处没动。改一处可能牵动别的项：分型线一动，哪些面归型芯也跟着变。所以三项逐个重跑，全部通过才算完。",
      "All three fixes are on the inside or in the mold; the Class-A surface hasn't changed anywhere. One fix can move another check: shift the parting line, and which faces go with the core changes too. So run all three again, and it's done only when they all pass.",
    ),
    // 「分型线一动」: the undercut check with the parting line; 「三项逐个重跑」: through the other two, ending on draft.
    show: ({ c, at }) => {
      at(0.42, () => c.showCheck("undercut"))
      at(0.7, () => c.showCheck("thick"))
      at(0.86, () => c.showCheck("draft"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-3">
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("检查", "Check")}</span>
          <Segmented
            size="sm"
            aria-label={t("检查", "Check")}
            value={s.check}
            onValueChange={(v: Check) => c.setCheck(v)}
            options={(Object.keys(CHECK_NAME) as Check[]).map((k) => ({ value: k, label: CHECK_NAME[k] }))}
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("对比", "Compare")}</span>
          <Segmented
            size="sm"
            aria-label={t("对比", "Compare")}
            value={noneFixed(s) ? "before" : "after"}
            onValueChange={(v) => c.setFixed(v === "after")}
            options={[
              { value: "before", label: t("改前", "Before") },
              { value: "after", label: t("改后", "After") },
            ]}
          />
        </div>
        {!Object.values(passes(s)).every(Boolean) && <Hint tone="warning">{t("还有没通过的项：看左上角哪一项是叉。", "Something still fails: see which check has a cross at the top left.")}</Hint>}
        {s.check === "thick" ? <ThickLegend /> : <DraftLegend />}
      </div>
    ),
    body: byLocale(
      <>
        <table className="w-full text-small">
          <thead className="text-muted-foreground">
            <tr className="text-left">
              <th className="pb-1 font-medium">检查</th>
              <th className="pb-1 font-medium">改前</th>
              <th className="pb-1 font-medium">改在哪</th>
            </tr>
          </thead>
          <tbody className="align-top">
            <tr className="border-t">
              <td className="py-1.5 pr-2">拔模</td>
              <td className="py-1.5 pr-2">内壁 0°</td>
              <td className="py-1.5">内壁加 {FIX.draftIn}°</td>
            </tr>
            <tr className="border-t">
              <td className="py-1.5 pr-2">壁厚</td>
              <td className="py-1.5 pr-2">拇指位 {WALL + PAD.h} mm</td>
              <td className="py-1.5">从内侧掏空</td>
            </tr>
            <tr className="border-t">
              <td className="py-1.5 pr-2">倒扣</td>
              <td className="py-1.5 pr-2">底边内收</td>
              <td className="py-1.5">分型线移到腰线</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-3">三项之外，外观件还要看模具在 A 面上留下什么：顶针一般装在型芯一侧，顶痕留在内侧；浇口会留痕，位置要避开 A 面上显眼的地方，和模具厂一起定。</p>
      </>,
      <>
        <table className="w-full text-small">
          <thead className="text-muted-foreground">
            <tr className="text-left">
              <th className="pb-1 font-medium">Check</th>
              <th className="pb-1 font-medium">Before</th>
              <th className="pb-1 font-medium">Fix</th>
            </tr>
          </thead>
          <tbody className="align-top">
            <tr className="border-t">
              <td className="py-1.5 pr-2">Draft</td>
              <td className="py-1.5 pr-2">Inner walls 0°</td>
              <td className="py-1.5">{FIX.draftIn}° on the inner walls</td>
            </tr>
            <tr className="border-t">
              <td className="py-1.5 pr-2">Wall thickness</td>
              <td className="py-1.5 pr-2">Thumb pad {WALL + PAD.h} mm</td>
              <td className="py-1.5">Cored out from inside</td>
            </tr>
            <tr className="border-t">
              <td className="py-1.5 pr-2">Undercuts</td>
              <td className="py-1.5 pr-2">Tuck-under</td>
              <td className="py-1.5">Parting line on the character line</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-3">
          Beyond the three checks, a cosmetic part needs a look at what the mold leaves on the Class-A surface: ejector pins usually sit on the core side, so their marks stay inside; the gate leaves a mark too,
          so place it away from visible spots on the Class-A surface, together with the moldmaker.
        </p>
      </>,
    ),
    task: {
      label: t("三项检查各切一遍，再切到「改前」对比", "Switch through all three checks, then compare with “Before”"),
      done: (s) => s.ranAll.draft && s.ranAll.thick && s.ranAll.undercut && s.sawBefore,
    },
  },
]

/** 思路卡: the order, how to ask an agent for this cover, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定开模方向（这里沿 Z），分清 A 面和内侧：A 面不动",
      "拔模：内壁加拔模，越往开口越宽；A 面自己拔模不够，回去找造型",
      "壁厚：外形上的凸起从内侧掏空，让壁厚跟着外形走",
      "倒扣：分型线放在最宽处的棱线上，这里是腰线",
      "三项全部重跑一遍，再确认 A 面没有变",
    ],
    prompt:
      "建一个手持设备的上盖，底部开口，沿 +Z 开模。外表面是 A 面，按下面做，之后的修改都不许动它：平面 96×60、四角 R18，高 20；底边以上 4 mm 是一条腰线，腰线以下向内收 1 mm；腰线以上外壁拔模 6°；顶面和侧壁之间 R8；顶面一个拇指位，约 40×26 的椭圆，中心偏 +X 10，鼓起 3.5。内侧：主壁厚 2；内壁拔模 1.5°，越往开口越宽；拇指位从内侧掏空同样的形状，壁厚处处在 1.2 到 3 之间。分型线放在腰线上，不用滑块。建完跑拔模（不小于 1°）、壁厚、倒扣三项检查，告诉我最厚、最薄的壁厚。",
    check: [
      "A 面有没有被动过：外形尺寸、腰线高度、外壁 6° 都要和要求一样，修改只能在内侧",
      "内壁拔模的方向：越往开口越宽。量一下开口处和顶部的内腔宽度，开口处要更宽",
      "拇指位背面掏空了没有：剖开看，最厚不超过 3；也别掏过头，顶上不能薄到 1.2 以下",
      "分型线在哪：要在腰线上。在底边，内收那一圈是倒扣；放到腰线以上，斜壁又成倒扣",
      "倒扣是不是靠加大拔模或一整圈滑块「解决」的：拔模解决不了倒扣，滑块能做但贵得多",
    ],
  },
  {
    order: [
      "Fix the pull direction first (Z here) and tell the Class-A surface from the inside: the Class-A surface stays",
      "Draft: draft the inner walls so they widen toward the opening; if the Class-A surface itself lacks draft, go back to design",
      "Wall thickness: core styling bumps out from the inside so the wall follows the form",
      "Undercuts: put the parting line on the crease at the widest section, here the character line",
      "Run all three checks again, then confirm the Class-A surface hasn't changed",
    ],
    prompt:
      "Build the top cover of a handheld, open at the bottom and pulled along +Z. The outside is the Class-A surface; build it as follows and don't touch it in any later change: plan 96×60 with R18 corners, 20 high; a character line 4 mm above the bottom edge, with the band below it tucked in 1 mm; 6° of draft on the walls above it; R8 between the top and the walls; a thumb pad on top, an ellipse about 40×26 centered 10 toward +X, rising 3.5. The inside: a 2 main wall; 1.5° of draft on the inner walls, widening toward the opening; the thumb pad cored out from inside with the same shape, so the wall stays between 1.2 and 3 everywhere. Put the parting line on the character line, with no slides. When it's built, run the draft (at least 1°), wall thickness and undercut checks, and tell me the thickest and thinnest wall.",
    check: [
      "Was the Class-A surface touched? The overall size, the character line's height and the 6° walls must match the request; changes go on the inside only",
      "Which way does the inner draft lean? It should widen toward the opening: measure the hollow's width at the opening and at the top, and the opening should be wider",
      "Is the thumb pad cored out from behind? Cut it open: the thickest wall is no more than 3, and it isn't cored so far that the top drops under 1.2",
      "Where is the parting line? On the character line. On the bottom edge, the tucked band is an undercut; above the crease, the drafted wall becomes one",
      "Was an undercut “fixed” with more draft or a slide all the way round? Draft can't cure an undercut, and slides work but cost far more",
    ],
  },
)

const lesson: LessonDef<DfmState, DfmScene> = {
  id: "styling-dfm",
  codes: ["5.6.2"],
  title: t("造型件的 DFM 回检", "DFM review of a styled part"),
  create: (v, emit) => new DfmScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "造型件的 DFM 回检看三项：拔模、壁厚、倒扣；A 面是给定的，修改放在内侧和模具上",
      "内壁加拔模，开口一侧最宽；外形上的凸起从内侧掏空，壁厚跟着外形走",
      "外观造成的倒扣先看分型线：移到最宽处的棱线上，倒扣消失，分型线也藏住了",
    ],
    [
      "A DFM review of a styled part checks three things: draft, wall thickness and undercuts. The Class-A surface is given: fixes go on the inside and into the mold",
      "Draft the inner walls so the opening is widest; core out styling bumps from the inside so the wall follows the form",
      "For an undercut the styling creates, look at the parting line first: on the crease at the widest section, the undercut disappears and the line hides",
    ],
  ),
  next: {
    to: "/learn/lesson/draft-analysis",
    label: t("注塑：拔模与分型线", "Injection molding: draft and parting lines"),
    text: t("回到基础：拔模角、纹理和分型线的规则。", "Back to the basics: the rules for draft angles, textures and parting lines."),
  },
  overlay: ({ s }) => {
    const p = passes(s)
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
        {s.outerDraft === OUTER_DRAFT ? (
          <SceneChip tone="primary">{t("A 面未改动", "Class-A surface unchanged")}</SceneChip>
        ) : (
          <SceneChip>{t(`假设 A 面 ${s.outerDraft}°`, `What if: Class A at ${s.outerDraft}°`)}</SceneChip>
        )}
        {s.step >= 1 &&
          (Object.keys(CHECK_NAME) as Check[]).map((k) => (
            <SceneChip key={k} className={cn(s.check === k && "ring-1 ring-ring")}>
              <Status ok={p[k]} />
              {CHECK_NAME[k]}
            </SceneChip>
          ))}
      </div>
    )
  },
}

export default lesson
