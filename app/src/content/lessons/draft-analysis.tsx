import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import { BOSS_WALL_MAX, DraftScene, MIN_SMOOTH, MIN_TEXTURE, PART, sinks, type DraftState, type Parting } from "./draft-analysis.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 4.4.1 · 4.4.2 · 4.4.3 「注塑：拔模与分型线」: pull direction → draft analysis → draft angle → texture →
 * parting line → undercut → wall thickness, played step by step (docs/specs/2026-11-30-lesson-playback.md).
 * Each step acts out its change on a small moulded cover; turned too far, the draft goes the wrong way,
 * a textured face runs short of draft, the parting line slides up the wall, the side window holds the
 * mould shut, or the boss grows thick enough to sink the top face, and the scene says so.
 */

function Legend({ window }: { window?: boolean }) {
  const rows = [
    { cls: "bg-axis-y", text: t("正拔模：随型腔向上脱出", "Positive draft: releases upward with the cavity") },
    { cls: "bg-primary", text: t("负拔模：随型芯向下脱出", "Negative draft: releases downward with the core") },
    { cls: "bg-scene-modified", text: t("拔模不足：低于最小角度", "Too little draft: below the minimum angle") },
    {
      cls: "bg-axis-x",
      text: window
        ? t("倒扣：两半模具都脱不出", "Undercut: neither mold half can release it")
        : t("倒扣：反着开模方向倾斜", "Undercut: slopes against the pull direction"),
    },
  ]
  return (
    <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      {rows.map((r) => (
        <div key={r.cls} className="contents">
          <span className={`size-3 rounded-xs ${r.cls}`} />
          <span>{r.text}</span>
        </div>
      ))}
    </div>
  )
}

function OpenSlider({ s, c }: { s: DraftState; c: DraftScene }) {
  return <ParamSlider className="px-0" label={t("开模", "Open")} unit="%" value={Math.round(s.open * 100)} min={0} max={100} step={5} onChange={(v) => c.setOpen(v)} />
}

function DraftSlider({ s, c, min = 0 }: { s: DraftState; c: DraftScene; min?: number }) {
  return (
    <ParamSlider
      className="px-0"
      label={t("拔模角", "Draft angle")}
      unit="°"
      value={s.draft}
      min={min}
      max={5}
      step={0.25}
      onChange={(v) => c.setDraft(v)}
      hint={
        min < 0
          ? t("侧壁、凸台、筋、孔一起按这个角度拔模；负值是拔模方向选反了。", "Side walls, bosses, ribs and holes all get this draft; a negative value is draft in the wrong direction.")
          : t("侧壁、凸台、筋、孔一起按这个角度拔模。", "Side walls, bosses, ribs and holes all get this draft angle.")
      }
    />
  )
}

function Choice<T extends string>({ name, value, onChange, options }: { name: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{name}</span>
      <Segmented size="sm" aria-label={name} value={value} onValueChange={(v) => onChange(v as T)} options={options} />
    </div>
  )
}

const STEPS: StepDef<DraftState, DraftScene>[] = [
  {
    title: t("两半模具，一个方向", "Two mold halves, one direction"),
    label: t("开模方向", "Pull direction"),
    say: t(
      "注塑件在两半钢模之间成形：型腔成形外表面，型芯成形内表面。冷却后两半沿一条直线分开，这就是开模方向，每个面都要顺着它脱出来。",
      "A molded part takes shape between two steel mold halves: the cavity forms the outside, the core forms the inside. Once it cools, the halves part along one straight line, the pull direction, and every face has to release along it.",
    ),
    // 「冷却后两半沿一条直线分开」 is said about halfway.
    show: ({ c, at }) => at(0.5, () => c.openTo(1)),
    params: ({ s, c }) => (
      <div className="mt-2">
        <OpenSlider s={s} c={c} />
      </div>
    ),
    body: byLocale(
      <>
        <p>型腔装在定模上，型芯装在动模上。这个小盖子开口朝下：型腔向上拔，型芯向下退，零件再被顶出。</p>
        <p>开模方向一定，每个面归哪一半也就定了：从上往下看得见的面归型腔，从下往上看得见的归型芯。两边都看不见的面，两半都带不走它。</p>
      </>,
      <>
        <p>The cavity sits in the fixed half, the core in the moving half. This small cover opens downward: the cavity pulls off upward, the core drops away downward, and then the part is ejected.</p>
        <p>
          Once the pull direction is set, so is which half each face belongs to: faces you can see looking down belong to the cavity, faces you can see looking up belong to the core. A face neither can see
          can't be carried off by either half.
        </p>
      </>,
    ),
    task: { label: t("拖「开模」，看型腔和型芯各往哪边走", "Drag “Open” and watch which way the cavity and the core go"), done: (s) => s.opened },
    terms: ["draft"],
  },
  {
    title: t("拔模分析", "Draft analysis"),
    label: t("拔模分析", "Analysis"),
    say: t(
      "拔模分析按每个面和开模方向的夹角上色。侧壁现在是竖直的，开模时一路贴着钢面摩擦，显示成橙色。朝下的内表面是负拔模，跟着型芯走，不算错。",
      "Draft analysis colors every face by its angle to the pull direction. The side walls are vertical for now: they'd rub against the steel all the way out, so they show orange. The faces inside point down: that's negative draft, released by the core, and not an error.",
    ),
    show: ({ c, at }) => {
      at(0.08, () => c.showAnalysis())
      // 「朝下的内表面」: turn underneath, into the box.
      at(0.66, () => c.lookBelow())
    },
    body: byLocale(
      <>
        <p>竖直面开模时全程贴着钢面：表面拉伤，零件还可能卡在模具里顶不出来。</p>
        <p>分析只认一个开模方向，按每个面的法向和它的夹角分四种颜色。正、负拔模都没问题，只要角度够、各归各的那一半。要改的是橙色和红色。</p>
        <Legend />
      </>,
      <>
        <p>A vertical face stays against the steel the whole way out: the surface gets scuffed, and the part can stick in the mold and fail to eject.</p>
        <p>
          The analysis takes one pull direction and sorts each face into four colors by the angle between its normal and that direction. Positive and negative draft are both fine, as long as the angle is
          enough and each face goes with its own half. Orange and red are what you need to fix.
        </p>
        <Legend />
      </>,
    ),
    task: { label: t("自己转一转视图，从下面看看盒子里面：凸台、筋和内壁", "Orbit the view yourself and look inside the box from below: the boss, the rib and the inner walls"), done: (s) => s.sawInside },
    terms: ["draft"],
  },
  {
    title: t("加上拔模角", "Add draft"),
    label: t("拔模角", "Draft angle"),
    say: t(
      "给侧壁一个小斜度，开模一瞬间零件就和钢面脱开：外壁上窄下宽，内腔越往开口越宽。拔模角是 0，或者方向反了，零件就会拉伤、卡在模具里。",
      "Give the walls a slight taper, and the part breaks free of the steel the moment the mold opens: the outer walls narrow toward the top, the inside widens toward the opening. With zero draft, or draft the wrong way, the part gets scuffed or stuck in the mold.",
    ),
    show: ({ c, at }) => at(0.15, () => c.draftTo(2)),
    params: ({ s, c }) => (
      <div className="mt-2">
        <DraftSlider s={s} c={c} min={-3} />
        {s.draft < 0 && s.hasUnder && (
          <Hint tone="warning">
            {t(
              "倒拔模：拔模方向反了，外壁上宽下窄，型腔被勾住；内腔口小里大，型芯也退不出。把拔模角调回正的。",
              "Undercut: the draft goes the wrong way. The outer walls widen upward and hook the cavity; the inside narrows toward the opening, so the core can't come out either. Turn the draft back to positive.",
            )}
          </Hint>
        )}
        {s.hasLow && !(s.draft < 0 && s.hasUnder) && (
          <Hint tone="warning">
            {t(
              `拔模不足：低于 ${MIN_SMOOTH}° 的面开模时一路摩擦，可能拉伤、顶不出来。`,
              `Too little draft: faces under ${MIN_SMOOTH}° rub all the way out, and can scuff or stick.`,
            )}
          </Hint>
        )}
        <Legend />
      </div>
    ),
    body: byLocale(
      <>
        <p>
          Protolabs 的建议：竖直面最少 0.5°，多数情况 2°；经验上每 25 mm 深约 1°。这个盒子深 {PART.h} mm，分析阈值取 {MIN_SMOOTH}°。这些都是经验值，各家不同，以供应商的 DFM 报告为准。
        </p>
        <p>拔模的方向跟着脱模的那一半走：外壁跟型腔向上，所以上窄；内腔跟型芯向下，所以越往开口越宽；凸台和筋根部厚、端部薄，孔口大、孔底小。</p>
      </>,
      <>
        <p>
          Protolabs recommends at least 0.5° on vertical faces and 2° in most cases; a rule of thumb is about 1° per 25 mm of depth. This box is {PART.h} mm deep, so the analysis threshold here is{" "}
          {MIN_SMOOTH}°. These are rules of thumb that vary from supplier to supplier: go by your supplier's DFM report.
        </p>
        <p>
          Draft follows the half a face leaves with: the outer walls go up with the cavity, so they narrow toward the top; the inside goes down with the core, so it widens toward the opening; bosses and ribs
          are thick at the root and thin at the tip, and holes are wider at the mouth than at the bottom.
        </p>
      </>,
    ),
    task: { label: t("把拔模角拖到负值，看看方向反了是什么颜色", "Drag the draft below zero and see what color the wrong direction turns"), done: (s) => s.triedReverse },
    extra: ({ c }) => (
      <Predict
        question={t("型腔要向上拔出，盒子外侧壁应该怎么斜？", "The cavity pulls off upward. Which way should the box's outer walls slope?")}
        options={byLocale(
          ["上窄下宽", "上宽下窄", "竖直就行，脱模剂会解决"],
          ["Narrower at the top, wider at the bottom", "Wider at the top, narrower at the bottom", "Vertical is fine; mold release will take care of it"],
        )}
        answer={0}
        explain={t(
          "外壁跟着型腔向上走，所以越往上越窄；内腔跟着型芯向下走，所以越往开口越宽。",
          "The outer walls leave upward with the cavity, so they get narrower toward the top. The inside leaves downward with the core, so it gets wider toward the opening.",
        )}
        onReveal={() => c.setDraft(2)}
      />
    ),
    terms: ["draft"],
  },
  {
    title: t("纹理要更大的拔模", "Textures need more draft"),
    label: t("纹理", "Texture"),
    say: t(
      "外观面常做咬花纹理，凹凸会在开模时刮过钢面，所以要更大的拔模。2° 对光面够了，换成轻纹理，外壁就变橙，要加到 3° 以上。",
      "Cosmetic faces are often textured, and the texture scrapes along the steel as the mold opens, so it needs more draft. 2° is plenty for a smooth face; switch to a light texture and the outer walls turn orange, until the draft reaches 3°.",
    ),
    show: ({ c, at }) => {
      // 「换成轻纹理」, then 「加到 3° 以上」.
      at(0.6, () => c.textureTo(true))
      at(0.82, () => c.draftTo(MIN_TEXTURE))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Choice
          name={t("外观面", "Cosmetic faces")}
          value={s.texture ? "tex" : "smooth"}
          onChange={(v) => c.setTexture(v === "tex")}
          options={[
            { value: "smooth", label: t(`光面 · ${MIN_SMOOTH}°`, `Smooth · ${MIN_SMOOTH}°`) },
            { value: "tex", label: t(`轻纹理 · ${MIN_TEXTURE}°`, `Light texture · ${MIN_TEXTURE}°`) },
          ]}
        />
        <DraftSlider s={s} c={c} />
        {s.texture && s.hasLow && s.draft >= MIN_SMOOTH && (
          <Hint tone="warning">
            {byLocale(
              <>外壁变成了橙色：{s.draft}° 对光面够了，对纹理不够，纹理的凹凸会刮伤，甚至把零件卡住。</>,
              <>The outer walls turned orange: {s.draft}° is enough for a smooth face but not for a texture, whose peaks scrape and can even hold the part.</>,
            )}
          </Hint>
        )}
        {s.hasLow && s.draft < MIN_SMOOTH && <Hint tone="warning">{t(`低于 ${MIN_SMOOTH}°，光面也不够了。`, `Under ${MIN_SMOOTH}°, even a smooth face falls short.`)}</Hint>}
        <Legend />
      </div>
    ),
    body: byLocale(
      <>
        <p>纹理越深，要的拔模越大：Protolabs 对轻纹理（PM-T1、PM-T2）要求至少 3°。这也是经验值，具体看纹理供应商的要求。</p>
        <p>只有外观面（型腔侧）带纹理，内部结构还按光面算，所以变橙的只有外壁。</p>
      </>,
      <>
        <p>The deeper the texture, the more draft it needs: Protolabs asks for at least 3° on light textures (PM-T1, PM-T2). That's a rule of thumb too; go by the texture supplier's requirement.</p>
        <p>Only the cosmetic faces (the cavity side) are textured. The features inside still count as smooth, so only the outer walls turn orange.</p>
      </>,
    ),
    task: { label: t("轻纹理配 2°，看哪些面变橙；再加到 3°", "Pair a light texture with 2°, see which faces turn orange, then raise it to 3°"), done: (s) => s.sawTextureLow && s.texture && !s.hasLow },
  },
  {
    title: t("分型线", "Parting line"),
    label: t("分型线", "Parting line"),
    say: t(
      "两半模具在零件上的交界线叫分型线。它要走在正负拔模的分界上，这里是盒口外沿。放高了，下面一段外壁归了型芯，就成了倒扣。",
      "The line on the part where the two halves meet is the parting line. It has to run where positive draft meets negative draft: here, the outer edge of the rim. Put it higher, and the strip of outer wall below it belongs to the core: an undercut.",
    ),
    show: ({ c, at }) => {
      at(0.2, () => c.showPartingLine())
      // 「这里是盒口外沿」: the halves part there.
      at(0.5, () => c.openTo(1))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Choice<Parting>
          name={t("分型线", "Parting line")}
          value={s.parting}
          onChange={(v) => c.setParting(v)}
          options={[
            { value: "rim", label: t("盒口外沿", "Rim edge") },
            { value: "mid", label: t("外壁半高", "Half way up") },
            { value: "top", label: t("顶面外沿", "Top edge") },
          ]}
        />
        <OpenSlider s={s} c={c} />
        {s.parting !== "rim" && (
          <Hint tone="warning">
            {t(
              "分型线以下的外壁归了型芯。它上窄下宽，型芯往下退时被它勾住：这一段成了倒扣，模具开不了。",
              "The outer wall below the parting line now belongs to the core. It narrows upward, so it hooks the core as the core drops away: that strip is an undercut, and the mold won't open.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>这里外壁全在型腔里，内腔全在型芯里，盒口底面是两半钢模贴合的封胶面。分型线会在零件上留下一圈细痕，所以通常放在不显眼的边上。</p>
        <p>分型线不得不走在侧壁中间时，上下两段要各自朝自己那一半拔模：上段上窄，下段下窄。</p>
      </>,
      <>
        <p>
          Here the outer walls are entirely in the cavity and the inside entirely on the core, and the underside of the rim is the shut-off, where the two steel halves seal against each other. The parting
          line leaves a thin witness line around the part, so it usually goes on an edge where it won't be noticed.
        </p>
        <p>When a parting line has to run across the middle of a wall, each side of it is drafted toward its own half: the part above narrows upward, the part below narrows downward.</p>
      </>,
    ),
    task: { label: t("把分型线放到外壁半高，再拖「开模」", "Move the parting line half way up the wall, then drag “Open”"), done: (s) => s.triedParting && s.stuck },
  },
  {
    title: t("倒扣：侧面的窗口", "Undercut: a window in the side"),
    label: t("倒扣", "Undercut"),
    say: t(
      "侧壁开一个窗口，填住它的那块钢，向上被上沿勾住，向下被下沿挡住，两半都脱不出：这就是倒扣。加一个滑块先往外抽，才开得了模。",
      "Cut a window in a side wall, and the steel filling it catches on the top edge going up, and on the bottom edge going down: neither half can release it. That's an undercut. A slide that backs out sideways first lets the mold open.",
    ),
    show: ({ c, at }) => {
      // 「两半都脱不出」: the mould tries and stops; 「加一个滑块」: it opens.
      at(0.46, () => c.openTo(1))
      at(0.72, () => c.addSlide())
      at(0.8, () => c.openTo(1))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Choice
          name={t("窗口", "Window")}
          value={s.slider ? "slide" : "none"}
          onChange={(v) => c.setSlider(v === "slide")}
          options={[
            { value: "none", label: t("不加滑块", "No slide") },
            { value: "slide", label: t("加滑块", "Add a slide") },
          ]}
        />
        <OpenSlider s={s} c={c} />
        {s.stuck && <Hint tone="warning">{t("型腔拔不动：窗口里的钢被零件勾住了。加滑块，或者改设计。", "The cavity won't come off: the part has hooked the steel in the window. Add a slide, or change the design.")}</Hint>}
        <Legend window />
      </div>
    ),
    body: byLocale(
      <>
        <p>滑块（侧抽）在开模前沿 +X 先退出来，让出窗口，两半再分开。滑块让模具更贵、周期更长；能改设计就先改，比如把窗口改成从顶面通下来的缺口。</p>
      </>,
      <>
        <p>
          The slide (side action) backs out along +X before the mold opens, clearing the window, and then the halves separate. Slides make the mold more expensive and the cycle longer, so change the design
          first if you can, for example by turning the window into a notch that runs down from the top face.
        </p>
      </>,
    ),
    task: { label: t("先不加滑块拖「开模」，再加上滑块开一次", "Drag “Open” without a slide, then add one and open it again"), done: (s) => s.openedSlider },
    note: t(
      "侧抽只能在垂直于开模方向的平面里运动，还要能从外侧分型线够到。轻微倒扣有时可以强脱（零件变形后弹回），能不能用看材料和供应商。",
      "A side action can only move in a plane perpendicular to the pull direction, and it has to reach the feature from the parting line on the outside. A slight undercut can sometimes be stripped (bumped off: the part flexes and springs back); whether that works depends on the material and the supplier.",
    ),
    noteTitle: t("工艺说明", "Process note"),
  },
  {
    title: t("壁厚要均匀", "Keep the wall thickness uniform"),
    label: t("壁厚", "Wall thickness"),
    say: t(
      "剖开看壁厚。厚的地方最后凝固、收缩最多，会把表面拉出凹坑，叫缩痕。所以螺丝柱做成空心，壁厚不超过主壁的 60%，加强靠筋，不靠加厚。",
      "Cut it open and look at the walls. Thick spots solidify last and shrink the most, pulling a dent into the surface: a sink mark. So the screw boss is hollow, its wall no more than 60% of the main wall, and strength comes from ribs, not thickness.",
    ),
    show: ({ c, at }) => {
      // 「厚的地方」: a solid boss sinks the top; 「所以螺丝柱做成空心」: hollow again.
      at(0.16, () => c.bossTo(true))
      at(0.48, () => c.bossTo(false))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Choice
          name={t("凸台", "Boss")}
          value={s.solidBoss ? "solid" : "hollow"}
          onChange={(v) => c.setSolidBoss(v === "solid")}
          options={[
            { value: "hollow", label: t("空心柱 + 筋", "Hollow + rib") },
            { value: "solid", label: t("实心粗柱", "Thick solid") },
          ]}
        />
        {!s.solidBoss && <ParamSlider className="px-0" label={t("凸台壁厚", "Boss wall")} value={s.bossWall} min={1} max={3} step={0.25} onChange={(v) => c.setBossWall(v)} />}
        <div>
          <Readout label={t("主壁", "Main wall")} value={PART.t} unit="mm" />
          <Readout
            label={s.solidBoss ? t("凸台实心直径", "Solid boss diameter") : t("凸台壁", "Boss wall")}
            value={s.solidBoss ? "13" : s.bossWall}
            unit="mm"
            tone={sinks(s) ? "warning" : "success"}
          />
        </div>
        {sinks(s) && (
          <Hint tone="warning">
            {s.solidBoss
              ? t("实心柱是一大坨厚料，最后冷却、收缩最多，正对着它的顶面会凹下去。", "A solid boss is one thick lump: it cools last and shrinks the most, and the top face right above it sinks.")
              : t(
                  `凸台壁超过 ${BOSS_WALL_MAX} mm，是主壁的 60% 以上：根部那一圈厚料容易在顶面拉出缩痕。`,
                  `A boss wall over ${BOSS_WALL_MAX} mm is more than 60% of the main wall: the thick ring at its root is likely to pull a sink mark into the top face.`,
                )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>
          这里外壁 {PART.t} mm；筋根部 1.5 mm，凸台壁 1.5 mm，都是主壁的 60%，在 40–60% 这条经验范围的上限。常用塑料的推荐壁厚大致在 1–3.5 mm（Protolabs：ABS 1.14–3.56 mm），具体看材料和零件大小。
        </p>
        <p>塑料从表面开始冷却，厚的地方最后凝固，除了缩痕还会翘曲。所以要结实就加筋，不把壁加厚。</p>
      </>,
      <>
        <p>
          Here the outer wall is {PART.t} mm; the rib is 1.5 mm at its root and the boss wall 1.5 mm, both 60% of the main wall, at the top of the 40–60% rule of thumb. The recommended wall for common
          plastics is roughly 1–3.5 mm (Protolabs: 1.14–3.56 mm for ABS), depending on the material and the size of the part.
        </p>
        <p>Plastic cools from the surface inward, and thick areas solidify last: besides sink marks they warp. So for strength, add ribs rather than thicken the walls.</p>
      </>,
    ),
    task: { label: t("比较空心柱和实心粗柱", "Compare a hollow boss with a thick solid one"), done: (s) => s.triedSolid && s.triedHollow },
    terms: ["shell", "rib"],
  },
]

/** 思路卡: the order, how to ask an agent for this cover, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "定开模方向 +Z：盒口朝下，外表面归型腔，内表面归型芯",
      "拉伸 80×56×25 的实心块，四个侧面拔模 2°，上窄下宽",
      "去掉底面抽壳，壁厚 2.5：内壁自动带上同样的拔模",
      "加空心螺丝柱和筋，壁厚取主壁的 60%，也各自拔模",
      "分型线放在盒口外沿；侧面开孔这类倒扣，先改设计，改不了再加滑块",
      "跑一遍拔模分析：没有拔模不足的面，也没有倒扣",
    ],
    prompt:
      "建一个注塑小盖子，开模方向 +Z，开口朝下（朝 −Z）。盒口处外形 80×56（X×Y，关于原点对称），高 25。先拉伸实心块，四个侧面拔模 2°（上窄下宽），再去掉底面抽壳，壁厚 2.5，顶面封闭。里面从顶板往下挂一根空心螺丝柱：中心 X=−18、Y=0，外径 6、孔径 3，柱端离盒口 9。从 −X 内壁到螺丝柱加一条筋，从顶板往下高 8.5、根部厚 1.5。螺丝柱、筋和孔也拔模 2°：根部厚、端部薄，孔口大、孔底小。分型线放在盒口外沿，侧面不开孔。把壁厚、拔模角做成参数 T、DRAFT。建完量外形和壁厚，再按开模方向 +Z、最小 1° 逐个面检查拔模，告诉我有没有拔模不足或倒扣的面。",
    check: [
      "外形和壁厚：盒口处 80×56、高 25、壁厚 2.5，让它量出来，别只看截图",
      "拔模方向：外壁上窄下宽，顶面比盒口小一圈；内腔越往开口越宽。反过来就是倒拔模，脱不了模",
      "每个侧面都有拔模，包括内壁、螺丝柱、筋和孔，不只是外壁",
      "内壁显示「负拔模」不是错：它们朝下，跟着型芯走。要改的是低于最小角度的面，和两半都脱不出的倒扣",
      "外观面要做纹理，拔模就加到 3° 以上；分型线在盒口外沿，不在侧壁中间",
      "螺丝柱空心、壁厚不超过主壁的 60%。表面有凹坑是缩痕，要让壁厚均匀，不是把柱子做实或把外壁加厚",
    ],
  },
  {
    order: [
      "Set the pull direction to +Z: opening down, the outside on the cavity, the inside on the core",
      "Extrude an 80×56×25 solid block and draft its four sides 2°, narrower at the top",
      "Shell it with the bottom face removed, 2.5 thick: the inner walls take the same draft",
      "Add a hollow screw boss and a rib, their walls 60% of the main wall, each drafted too",
      "Put the parting line on the rim's outer edge; for undercuts such as side openings, change the design first, and only then add a slide",
      "Run a draft analysis: no face short of draft, and no undercuts",
    ],
    prompt:
      "Build a small injection-molded cover with the pull direction +Z, opening downward (toward −Z). At the rim it's 80×56 (X×Y, symmetric about the origin) and it's 25 tall. Extrude a solid block first and draft its four sides 2° (narrower at the top), then shell it with the bottom face removed, 2.5 thick, keeping the top closed. Inside, hang a hollow screw boss down from the top: centered at X=−18, Y=0, 6 outer diameter, 3 hole diameter, its tip 9 above the rim. Add a rib from the −X inner wall to the boss, 8.5 tall down from the top, 1.5 thick at its root. Draft the boss, the rib and the hole 2° as well: thick at the root and thin at the tip, the hole wider at its mouth. Put the parting line on the outer edge of the rim, with no openings in the sides. Make the wall thickness and the draft angle parameters T and DRAFT. When you're done, measure the outside and the wall thickness, then check the draft of every face against pull direction +Z with a 1° minimum, and tell me whether any face is short of draft or undercut.",
    check: [
      "Outside and walls: 80×56 at the rim, 25 tall, 2.5 walls. Have them measured, don't go by a screenshot",
      "Draft direction: the outer walls narrow toward the top, so the top is smaller than the rim; the inside widens toward the opening. The other way round is an undercut, and the part won't release",
      "Every side face has draft, the inner walls, boss, rib and hole as well as the outer walls",
      "Inner walls showing “negative draft” are not an error: they face down and go with the core. What needs fixing is faces below the minimum angle, and undercuts neither half can release",
      "If the cosmetic faces get a texture, raise their draft to 3° or more; the parting line is on the rim's edge, not across a wall",
      "The boss is hollow, its wall no more than 60% of the main wall. Dents in the surface are sink marks: even out the walls, don't make the boss solid or the outer wall thicker",
    ],
  },
)

const lesson: LessonDef<DraftState, DraftScene> = {
  id: "draft-analysis",
  codes: ["4.4.1", "4.4.2", "4.4.3"],
  title: t("注塑：拔模与分型线", "Injection molding: draft and parting lines"),
  create: (v, emit) => new DraftScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "先定开模方向：型腔成形外表面，型芯成形内表面，所有面都要朝自己那一半拔模",
      "光面至少 0.5°、通常 2°，轻纹理至少 3°；具体数值以供应商的 DFM 报告为准",
      "分型线在正负拔模的分界上；侧孔这类倒扣要靠滑块，能改设计先改设计；壁厚保持均匀",
    ],
    [
      "Set the pull direction first: the cavity forms the outside, the core forms the inside, and every face needs draft toward its own half",
      "Smooth faces need at least 0.5°, usually 2°; light textures at least 3°. Go by your supplier's DFM report for the actual numbers",
      "The parting line runs where positive draft meets negative draft. Undercuts such as side holes need slides, so change the design first if you can. Keep wall thickness uniform",
    ],
  ),
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      <SceneChip>{t("开模方向 +Z", "Pull direction +Z")}</SceneChip>
      {s.step >= 1 && s.step <= 5 && (
        <SceneChip tone="primary">
          {t("拔模", "Draft")} {s.draft}° · {s.texture ? t("轻纹理", "Light texture") : t("光面", "Smooth")}
        </SceneChip>
      )}
      {s.section && <SceneChip>{t("剖面 · 前视", "Section · Front")}</SceneChip>}
    </div>
  ),
}

export default lesson
