import { ArrowDown, ArrowUp, Columns2, Scissors } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import {
  COST,
  costOf,
  DEPTH,
  EJECT,
  failure,
  FEATURES,
  LIFTER,
  lifterTravel,
  mm,
  OPTIONS,
  STEP_OF,
  UndercutScene,
  works,
  type Feature,
  type Sol,
  type UndercutState,
} from "./undercuts.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 4.4.4 「倒扣、侧抽、拾件」: what an undercut is, the pull direction, then the cover's three undercuts one by
 * one (a slide for the side hole, a lifter for the inside catch, a bump-off for the lip) and the cheapest
 * mix. Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step picks its solution and
 * opens the mould; turned too far, the pull makes the box itself an undercut, a slide stays in the hole,
 * a lifter too steep to clear the catch holds the part, a stiff lip won't bump off. The idea card says
 * how to ask an agent for a cover that molds without any mechanism.
 */

const SOL_NAME: Record<Sol, string> = {
  slide: t("滑块", "Slide"),
  lifter: t("斜顶", "Lifter"),
  shutoff: t("碰穿开窗", "Shut-off"),
  pickout: t("拾件", "Pickout"),
  bumpoff: t("强脱", "Bump-off"),
  redesign: t("改设计", "Redesign"),
}

const FEATURE_NAME: Record<Feature, string> = {
  hole: t("侧孔", "Side hole"),
  catch: t("内侧卡扣", "Inside catch"),
  lip: t("唇边", "Lip"),
}

/** Why each choice works or doesn't, per feature. */
function verdict(f: Feature, sol: Sol, soft: boolean): string {
  const pickout = t(
    "一块活动镶件放进模具，跟零件一起顶出，再由人取下、放回。模具便宜，但每一模都要人手：周期长、不稳定，只适合样件和小批量。",
    "A loose insert goes into the mold, comes out with the part, and is taken off and put back by hand. The mold stays cheap, but every shot needs an operator: a long, uneven cycle, fine for prototypes and small runs only.",
  )
  if (f === "hole") {
    if (sol === "slide")
      return t(
        "滑块在开模前沿 −Y 退出，让出侧孔。模具多一套机构：更贵，周期略长，滑块的分型处还会在零件上留一圈夹线。",
        "The slide backs out along −Y before the mold opens and clears the hole. The mold gains a mechanism: it costs more, the cycle gets a little longer, and the slide's parting line leaves a witness line on the part.",
      )
    if (sol === "redesign")
      return t(
        "把孔改成通到底边的缺口：型腔和型芯在缺口里直接对碰，不要任何机构。代价是外形变了，要和造型、结构一起确认。",
        "Turn the hole into a notch that runs out to the bottom edge: cavity and core steel meet inside it, with no mechanism at all. The catch is that the shape has changed, so agree it with design and engineering.",
      )
    if (sol === "pickout") return pickout
    return t("斜顶装在型芯里、向内移动，是给内侧倒扣用的。外侧的孔用滑块更直接。", "A lifter sits in the core and moves inward: it is for undercuts on the inside. An outside hole is a job for a slide.")
  }
  if (f === "catch") {
    if (sol === "lifter")
      return t(
        "斜顶是型芯里一根斜着走的镶件：顶出时它跟着零件往上，同时向内滑开，让出卡扣。适合内侧倒扣；它要占顶出行程，模具也贵。",
        "A lifter is a core insert on an angled path: during ejection it rises with the part and slides inward at the same time, clearing the catch. It suits inside undercuts, but it takes up ejector stroke and adds mold cost.",
      )
    if (sol === "shutoff")
      return t(
        "在卡扣正上方的顶面开一个窗口，型腔的镶件从窗口伸下来，成形卡扣的上表面，开模时直接拔走。不要机构；代价是顶面多一个孔。对碰面要有拔模，Protolabs 建议至少 3°。",
        "Open a window in the top, right above the catch. Cavity steel reaches down through it to form the top of the catch and simply pulls out as the mold opens. No mechanism; the price is an extra hole in the top. The faces where the steel meets need draft: Protolabs suggests at least 3°.",
      )
    if (sol === "pickout") return pickout
    return t("滑块从外面进出，够不到壁内侧的面。", "A slide moves in and out from the outside: it can't reach a face on the inside of the wall.")
  }
  if (sol === "bumpoff")
    return soft
      ? t(
          "软料零件顶出时撑开、滑过型芯，再弹回原形。不要机构，模具最省。",
          "In a flexible material the part stretches over the core as it is ejected and springs back. No mechanism: the cheapest mold.",
        )
      : t(
          "PC、PC 合金这类硬料一般不强脱：会拉伤、发白甚至开裂。Covestro 的指南只给出约 2% 的倒扣量，而且要壁能变形、边缘倒圆。",
          "Stiff materials such as PC and PC blends are generally not bumped off: the part scuffs, whitens or even cracks. The Covestro guide allows only about 2% undercut, and only if the wall can flex and the edges are rounded.",
        )
  if (sol === "redesign")
    return t("去掉唇边，只靠卡扣固定。最便宜的倒扣，是不存在的倒扣。", "Drop the lip and let the catch do the holding. The cheapest undercut is the one that isn't there.")
  if (sol === "pickout") return pickout
  return t("唇边在内侧，滑块够不到。", "The lip is on the inside, where a slide can't reach.")
}

function Dots({ n, max = 3, warn }: { n: number; max?: number; warn?: boolean }) {
  return (
    <span className="inline-flex gap-0.5 align-middle">
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={cn("size-2 rounded-full", i < n ? (warn ? "bg-scene-modified" : "bg-foreground") : "bg-muted")} />
      ))}
    </span>
  )
}

function CostRow({ tool, cycle, label }: { tool: number; cycle: number; label?: string }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-small">
      {label && <span className="font-medium">{label}</span>}
      <span className="inline-flex items-center gap-1.5">
        <span className="text-muted-foreground">{t("模具成本", "Mold cost")}</span>
        <Dots n={tool} max={Math.max(3, tool)} />
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="text-muted-foreground">{t("周期", "Cycle time")}</span>
        <Dots n={cycle} max={Math.max(3, cycle)} warn={cycle >= 3} />
      </span>
    </div>
  )
}

function MouldButton({ s, c }: { s: UndercutState; c: UndercutScene }) {
  return (
    <Button size="sm" variant="secondary" onClick={() => c.toggleMould()}>
      <Columns2 />
      {s.open > 0 ? t("合上模具", "Close the mold") : t("打开模具", "Open the mold")}
    </Button>
  )
}

function Legend() {
  return (
    <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      <span className="size-3 rounded-xs bg-axis-x" />
      <span>{t("倒扣：沿开模方向两边都看不见", "Undercut: hidden from both directions of the pull")}</span>
      <span className="size-3 rounded-xs bg-primary" />
      <span>{t("倒扣，但已由机构或镶件成形", "Undercut, but formed by a mechanism or insert")}</span>
      <span className="size-3 rounded-xs bg-scene-model" />
      <span>{t("能直接脱模", "Releases straight off")}</span>
    </div>
  )
}

/** The slide's stroke: short of the hole's depth, its core is still in the hole. */
function Stroke({ s, c }: { s: UndercutState; c: UndercutScene }) {
  return (
    <>
      <ParamSlider
        className="mt-3 px-0"
        label={t("滑块行程", "Slide stroke")}
        value={s.stroke}
        min={0}
        max={10}
        step={0.5}
        onChange={(v) => c.setStroke(v)}
        hint={t(`孔深 ${DEPTH.hole} mm：行程一般取孔深再加 2–3 mm。`, `The hole is ${DEPTH.hole} mm deep: the stroke is usually that plus 2–3 mm.`)}
      />
      {failure(s, "hole") === "short" && (
        <Hint tone="warning">
          {t(
            `失败：滑块只退了 ${mm(s.stroke)} mm，它的型芯还插在 ${DEPTH.hole} mm 深的孔里，顶出时零件被勾住。行程至少要大于孔深，一般再留 2–3 mm 余量。`,
            `Failed: the slide backed out only ${mm(s.stroke)} mm, so its core is still in the ${DEPTH.hole} mm hole and hooks the part as it is ejected. The stroke has to be more than the hole's depth, usually with 2–3 mm to spare.`,
          )}
        </Hint>
      )}
    </>
  )
}

/** The lifter's angle: too small, and it moves in less than the catch is deep. */
function LifterAngle({ s, c }: { s: UndercutState; c: UndercutScene }) {
  const travel = mm(lifterTravel(s.lifter))
  return (
    <>
      <ParamSlider
        className="mt-3 px-0"
        label={t("斜顶角", "Lifter angle")}
        unit="°"
        value={s.lifter}
        min={2}
        max={15}
        step={0.5}
        onChange={(v) => c.setLifter(v)}
        hint={t(
          `顶出 ${EJECT} mm，斜顶向内让出 ${travel} mm；卡扣深 ${DEPTH.catch} mm。`,
          `Ejected ${EJECT} mm, the lifter moves in ${travel} mm; the catch is ${DEPTH.catch} mm deep.`,
        )}
      />
      {failure(s, "catch") === "short" && (
        <Hint tone="warning">
          {t(
            `失败：向内让出的距离是「顶出行程 × tan 斜顶角」，只有 ${travel} mm，不到卡扣的 ${DEPTH.catch} mm。斜顶还压在卡扣上面，零件取不下来。加大斜顶角，或者加长顶出行程。`,
            `Failed: the lifter moves in by ejector stroke × tan(angle), only ${travel} mm, less than the catch's ${DEPTH.catch} mm. It still sits over the catch, and the part can't come off. Use a steeper lifter or a longer ejector stroke.`,
          )}
        </Hint>
      )}
    </>
  )
}

/** Pick a solution for one feature, with its mechanism's number, the verdict and its cost. */
function Solve({ s, c, f }: { s: UndercutState; c: UndercutScene; f: Feature }) {
  const sol = s.sol[f]
  return (
    <>
      <div className="mt-3 text-small font-medium">{t(`${FEATURE_NAME[f]}怎么办`, `What to do about the ${FEATURE_NAME[f].toLowerCase()}`)}</div>
      <Segmented
        size="sm"
        className="mt-1.5"
        aria-label={FEATURE_NAME[f]}
        value={sol ?? "none"}
        onValueChange={(v) => v !== "none" && c.setSol(f, v as Sol)}
        options={OPTIONS[f].map((o) => ({ value: o, label: SOL_NAME[o] }))}
      />
      {f === "hole" && sol === "slide" && <Stroke s={s} c={c} />}
      {f === "catch" && sol === "lifter" && <LifterAngle s={s} c={c} />}
      {sol && (
        <>
          <Hint tone={works(f, sol, s.soft) ? undefined : "warning"}>{verdict(f, sol, s.soft)}</Hint>
          {works(f, sol, s.soft) && <CostRow tool={COST[sol].tool} cycle={COST[sol].cycle} />}
        </>
      )}
      <div className="mt-3">
        <MouldButton s={s} c={c} />
      </div>
    </>
  )
}

function Material({ s, c }: { s: UndercutState; c: UndercutScene }) {
  return (
    <div className="mt-3 flex items-center gap-3">
      <span className="text-small font-medium">{t("材料", "Material")}</span>
      <Segmented
        size="sm"
        aria-label={t("材料", "Material")}
        value={s.soft ? "soft" : "stiff"}
        onValueChange={(v) => c.setSoft(v === "soft")}
        options={[
          { value: "stiff", label: t("硬料 · PC、ABS", "Stiff · PC, ABS") },
          { value: "soft", label: t("软料 · PE、TPE", "Flexible · PE, TPE") },
        ]}
      />
    </div>
  )
}

/** Undercut area still unsolved: every feature before the per-feature steps, then only those handled so far. */
const totalRed = (s: UndercutState) => {
  const shown = s.step >= 2 && s.step <= 4 ? FEATURES.filter((f) => STEP_OF[f] <= s.step) : FEATURES
  return shown.reduce((a, f) => a + s.red[f], s.red.body)
}

const STEPS: StepDef<UndercutState, UndercutScene>[] = [
  {
    title: t("两边都看不见的面", "Faces neither half can see"),
    label: t("倒扣", "Undercut"),
    say: t(
      "开模时，型腔向上走，型芯向下退。每个面都得顺着其中一边看得见，成形它的钢才拔得出来。上下两边都看不见的面，就是倒扣，这里标成红色。",
      "As the mold opens, the cavity goes up and the core drops away. Every face has to be seen from one of the two sides, or the steel that formed it can't pull out. A face hidden from both above and below is an undercut, shown here in red.",
    ),
    // From above, from below: no red either way. Then the top comes off, and there it is.
    show: ({ c, at }) => {
      at(0.62, () => c.showFrom("top"))
      at(0.73, () => c.showFrom("bottom"))
      at(0.87, () => c.lookInside())
    },
    body: byLocale(
      <>
        <p>这个小盖子有三个典型的倒扣：侧壁上的接口孔、壁内侧的卡扣、开口内沿的一段唇边。</p>
        <p>倒扣和拔模不足是两回事：拔模不足是脱模困难，倒扣是根本脱不出。内侧的面大多能随型芯脱出，只有被零件自己挡住的才是倒扣。</p>
        <Legend />
      </>,
      <>
        <p>This small cover has three typical undercuts: a connector hole in a side wall, a catch on the inside of a wall, and a short lip along the inside of the opening.</p>
        <p>
          An undercut is not the same as too little draft: too little draft makes release hard, an undercut makes it impossible. Most inside faces release with the core; only those the part itself blocks
          are undercuts.
        </p>
        <Legend />
      </>,
    ),
    task: { label: t("自己从上面看一次，再从下面看一次", "Look from above once yourself, then from below"), done: (s) => s.lookedTop && s.lookedBottom },
    extra: ({ s, c }) => (
      <>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => c.look("top")}>
            <ArrowDown />
            {t("从上面看", "View from above")}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => c.look("bottom")}>
            <ArrowUp />
            {t("从下面看", "View from below")}
          </Button>
          <Button size="sm" variant={s.cutaway ? "secondary" : "ghost"} onClick={() => c.setCutaway(!s.cutaway)}>
            <Scissors />
            {s.cutaway ? t("盖回顶面", "Put the top back") : t("揭开顶面", "Lift off the top")}
          </Button>
        </div>
        {s.lookedTop && s.lookedBottom && (
          <Hint>
            {t(
              "两个方向都没看到红色：它们正是两边都看不见的面。揭开顶面，从里面才看得到。",
              "No red from either direction: these are exactly the faces neither side can see. Lift off the top and you can see them from inside.",
            )}
          </Hint>
        )}
      </>
    ),
  },
  {
    title: t("转动开模方向", "Turn the pull direction"),
    label: t("开模方向", "Pull"),
    say: t(
      "开模方向由大的形体决定。把它斜过去一点，竖直的侧壁就有一侧反着斜，也成了倒扣。这个盒子开口朝下，只能沿 Z 开模。",
      "The big shape decides the pull direction. Tilt it a little, and the vertical walls on one side lean the wrong way and become undercuts too. This box opens downward, so it can only be pulled along Z.",
    ),
    show: ({ c, at }) => {
      at(0.25, () => c.tiltTo(20))
      at(0.72, () => c.tiltTo(0))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("倾斜", "Tilt")} unit="°" value={s.tilt} min={0} max={90} step={1} onChange={(v) => c.setPull({ tilt: v })} />
        <ParamSlider
          className="px-0"
          label={t("朝向", "Heading")}
          unit="°"
          value={s.heading}
          min={-180}
          max={180}
          step={5}
          onChange={(v) => c.setPull({ heading: v })}
          hint={t("朝向 −90° 指向 −Y，也就是侧孔的轴线。", "A heading of −90° points to −Y, the axis of the side hole.")}
        />
        <div className="mt-3">
          <Readout label={t("倒扣面积", "Undercut area")} value={totalRed(s)} unit="mm²" tone={s.red.body > 0 ? "warning" : undefined} />
        </div>
        {s.red.body > 0 && (
          <Hint tone="warning">
            {t(
              "失败：开模方向一偏，盒子一侧的壁就反着斜，挡住型芯的退路，盒子本身也成了倒扣。开模方向要和侧壁平行，这里就是 Z。",
              "Failed: once the pull is off, the walls on one side lean the wrong way and block the core's way out, so the box itself becomes an undercut. The pull has to run parallel to the walls: Z here.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>主方向先由大的形体定：内腔开口朝下，型芯只能从开口退出。局部的小特征，再在这个方向下各自想办法。</p>
        <p>拔模分析也是先给定开模方向，再标出哪些面脱不出来；方向一变，结果全变。所以先定开模方向和分型线，再处理局部的倒扣。</p>
      </>,
      <>
        <p>The big shape sets the main direction first: the hollow opens downward, and the core can only leave through the opening. The small local features then each find a way within that direction.</p>
        <p>
          A draft analysis, too, starts from a given pull direction and then marks the faces that won't release; change the direction and everything changes. So settle the pull and the parting line
          first, and then deal with the local undercuts.
        </p>
      </>,
    ),
    task: { label: t("把倾斜拖到 30° 以上，看红色怎么变", "Drag the tilt past 30° and watch the red"), done: (s) => s.triedTilt },
    extra: ({ c }) => (
      <Predict
        question={t("改成沿侧孔的轴线（−Y）开模，会怎样？", "What happens if you pull along the axis of the side hole (−Y) instead?")}
        options={byLocale(
          ["侧孔解决了，其他不受影响", "侧孔解决了，但盒子本身成了倒扣", "三个倒扣都消失了"],
          ["The hole is solved and nothing else changes", "The hole is solved, but the box itself becomes an undercut", "All three undercuts disappear"],
        )}
        answer={1}
        explain={t(
          "侧孔是沿 −Y 打通的，但盒子的内腔开口朝下：从侧面拔，顶面和侧壁都挡住了型芯。为一个小孔转动整个开模方向，得不偿失。",
          "The hole runs through along −Y, but the box's hollow opens downward: pulled sideways, the top and the walls trap the core. Turning the whole mold for one small hole costs far more than it saves.",
        )}
        onReveal={() => c.pullAlongHole()}
      />
    ),
    note: t(
      "这里的侧壁按 0° 画，只为看清倒扣。实际零件所有沿开模方向的面都要拔模，见「注塑：拔模与分型线」。",
      "The walls here are drawn at 0° only so the undercuts read clearly. On a real part every face along the pull needs draft: see “Injection molding: draft and parting lines”.",
    ),
    noteTitle: t("说明", "Note"),
  },
  {
    title: t("侧孔：滑块，还是改设计", "Side hole: a slide, or a redesign"),
    label: t("滑块", "Slide"),
    say: t(
      "侧孔横着打通，沿 Z 往哪边拔，孔的上下沿都挡着。滑块在开模前先横着退出，让出侧孔。行程要比孔深多两三毫米，不够就会勾住零件。",
      "The side hole runs straight through sideways: pulled either way along Z, its top and bottom edges are in the way. A slide backs out sideways before the mold opens and clears the hole. Its stroke has to beat the hole's depth by two or three millimeters, or it hooks the part.",
    ),
    show: ({ c, at }) => {
      at(0.33, () => c.setSol("hole", "slide"))
      at(0.45, () => c.openMould())
    },
    params: ({ s, c }) => <Solve s={s} c={c} f="hole" />,
    body: byLocale(
      <>
        <p>每种办法的代价不在一处：滑块、斜顶花在模具的钢和机构上，拾件花在每一模的时间上，改设计花在外形上。</p>
        <p>滑块常靠斜导柱带动：开模时，斜导柱把滑块往外拨，行程由斜导柱的角度和长度决定。</p>
      </>,
      <>
        <p>Each solution costs you in a different place: slides and lifters in the mold's steel and mechanisms, a pickout in time on every shot, a redesign in the shape.</p>
        <p>A slide is usually driven by an angle pin: as the mold opens, the pin pushes the slide outward, and its angle and length set the stroke.</p>
      </>,
    ),
    task: {
      label: t("换成「改设计」，再打开模具：侧孔变成缺口，不要任何机构", "Switch to “Redesign” and open the mold: the hole becomes a notch, with no mechanism"),
      done: (s) => s.ran.includes("hole:redesign"),
    },
  },
  {
    title: t("内侧卡扣：斜顶或碰穿", "Inside catch: a lifter, or a shut-off"),
    label: t("斜顶", "Lifter"),
    say: t(
      "卡扣长在壁的内侧，滑块从外面够不到。斜顶装在型芯里，边顶出边向内滑开，让出卡扣。斜顶角太小，让出的距离不到卡扣深，零件就取不下来。",
      "The catch is on the inside of the wall, where a slide can't reach. A lifter sits in the core and slides inward as it rises with the ejection, clearing the catch. Make its angle too small, and it moves in less than the catch is deep: the part can't come off.",
    ),
    show: ({ c, at }) => {
      at(0.28, () => c.setSol("catch", "lifter"))
      at(0.42, () => c.openMould())
    },
    params: ({ s, c }) => <Solve s={s} c={c} f="catch" />,
    body: byLocale(
      <>
        <p>
          斜顶向内让出的距离，等于顶出行程乘以 tan 斜顶角。这里顶出 {EJECT} mm、斜顶角 {LIFTER}°，让出约 {mm(lifterTravel(LIFTER))} mm，比 {DEPTH.catch} mm 深的卡扣多一点。角度越大让得越多，但斜顶受的侧向力也越大，容易卡住、磨损，所以斜顶角一般不取太大，不够时加长顶出行程。
        </p>
        <p>碰穿开窗不要机构，代价落在外观上：顶面多一个孔。斜顶外观完整，但模具贵，还要维护。</p>
      </>,
      <>
        <p>
          How far the lifter moves in is the ejector stroke times tan(lifter angle). Here the part is ejected {EJECT} mm at {LIFTER}°, so the lifter moves in about {mm(lifterTravel(LIFTER))} mm, a little more than the {DEPTH.catch} mm catch.
          A steeper lifter moves in further, but it also takes more side load and tends to bind and wear, so the angle is usually kept modest and the ejector stroke lengthened instead.
        </p>
        <p>A shut-off through a window needs no mechanism; the cost lands on the appearance, an extra hole in the top. A lifter keeps the outside intact, but the mold costs more and needs maintenance.</p>
      </>,
    ),
    task: {
      label: t("换成「碰穿开窗」，再打开模具：看型腔的镶件怎么穿过顶面", "Switch to “Shut-off” and open the mold: watch the cavity steel reach through the top"),
      done: (s) => s.ran.includes("catch:shutoff"),
    },
  },
  {
    title: t("唇边：能不能强脱", "Lip: can it be bumped off?"),
    label: t("强脱", "Bump-off"),
    say: t(
      "开口内沿的唇边只有 1.2 mm 深，这么浅的倒扣可以试试强脱。硬料弹不开，顶出时会拉伤甚至开裂；换成软料，零件撑开、滑过型芯，再弹回来。",
      "The lip along the inside of the opening is only 1.2 mm deep, shallow enough to try a bump-off. A stiff material won't flex: ejection scuffs or even cracks it. In a flexible one, the part stretches over the core and springs back.",
    ),
    // Stiff first, and it hangs; then flexible, and it springs off.
    show: ({ c, at }) => {
      at(0.34, () => {
        c.setSol("lip", "bumpoff")
        c.openMould()
      })
      at(0.68, () => {
        c.setSoft(true)
        c.openMould()
      })
    },
    params: ({ s, c }) => (
      <>
        <Material s={s} c={c} />
        <Solve s={s} c={c} f="lip" />
      </>
    ),
    body: byLocale(
      <p>强脱靠零件自己变形：倒扣越深，要撑开得越多，所以只适合浅的倒扣。唇边要倒圆或带 30–45° 的导入斜角，零件才滑得过去；还要远离转角和筋，那里的壁太硬，撑不开。</p>,
      <p>
        A bump-off relies on the part flexing: the deeper the undercut, the more it has to stretch, so it only suits shallow ones. The lip needs a rounded or 30–45° lead-in for the part to slide over, and
        it has to stay away from corners and ribs, where the wall is too stiff to give.
      </p>,
    ),
    task: {
      label: t("换一种不靠材料的办法让唇边脱模，再打开模具", "Release the lip a way that doesn't depend on the material, then open the mold"),
      done: (s) => s.ran.includes("lip:redesign") || s.ran.includes("lip:pickout"),
    },
    note: t(
      "Covestro（原 Bayer）的指南：圆形件按 (D−d)/D 计算倒扣量，PA6、TPU 这类软料一般可到 5%，理想条件下 10%；PC、PC 合金一般不强脱，壁能变形、边缘倒圆时约 2%。具体以材料商和模具厂的意见为准。",
      "From the Covestro (formerly Bayer) guide: for round parts the undercut is (D−d)/D. Flexible resins such as unfilled PA6 and TPU can usually take 5%, up to 10% in ideal conditions; stiff PC and PC blends are generally not stripped, or about 2% if the wall can flex and the edges are rounded. Check with the material supplier and the moldmaker.",
    ),
    noteTitle: t("强脱的经验值", "Bump-off rules of thumb"),
  },
  {
    title: t("先改设计，再上机构", "Redesign first, mechanisms last"),
    label: t("改设计", "Redesign"),
    say: t(
      "三个倒扣一起算账：机构要加模具费、要维护，还拖长周期。侧孔改成通到底边的缺口，卡扣上方开窗碰穿，就不用滑块和斜顶。能在设计阶段消掉的倒扣，别留给模具。",
      "Now add up all three: mechanisms add mold cost and upkeep, and lengthen the cycle. Make the hole a notch that runs out to the bottom edge, shut off the catch through a window above it, and neither a slide nor a lifter is needed. Design out the undercuts you can before they reach the mold.",
    ),
    show: ({ c, at }) => {
      at(0.38, () => c.setSol("hole", "redesign"))
      at(0.55, () => c.setSol("catch", "shutoff"))
      at(0.72, () => c.openMould())
    },
    params: ({ s, c }) => {
      const total = costOf(s)
      return (
        <>
          {FEATURES.map((f) => (
            <div key={f} className="mt-3 flex items-center gap-3">
              <span className="w-20 shrink-0 text-small font-medium">{FEATURE_NAME[f]}</span>
              <Segmented
                size="sm"
                aria-label={FEATURE_NAME[f]}
                value={s.sol[f] ?? "none"}
                onValueChange={(v) => v !== "none" && c.setSol(f, v as Sol)}
                options={OPTIONS[f].filter((o) => works(f, o, true)).map((o) => ({ value: o, label: SOL_NAME[o] }))}
              />
            </div>
          ))}
          <Material s={s} c={c} />
          <CostRow tool={total.tool} cycle={total.cycle} label={t("合计", "Total")} />
          {s.sol.lip === "bumpoff" && !s.soft ? (
            <Hint tone="warning">{t("失败：唇边挂在型芯上。强脱要配软料，硬料就改设计或拾件。", "Failed: the lip hangs on the core. A bump-off needs a flexible material; in a stiff one, redesign it or use a pickout.")}</Hint>
          ) : (
            FEATURES.some((f) => failure(s, f)) && <Hint tone="warning">{t("还有倒扣没解决。", "An undercut is still unsolved.")}</Hint>
          )}
          <div className="mt-3">
            <MouldButton s={s} c={c} />
          </div>
        </>
      )
    },
    body: byLocale(
      <>
        <p>机构不只是模具费：还要维护，还带来隐性成本，比如废品、披锋和停机。拾件的代价在周期上，每一模都要人手；大批量时，周期和人工会吃掉省下的模具费。</p>
        <p>顺序是：能改设计就改；不行用碰穿、强脱这类不加机构的办法；再不行才上滑块、斜顶；拾件留给样件和小批量。</p>
      </>,
      <>
        <p>
          A mechanism costs more than the mold: it needs maintenance and brings hidden costs such as scrap, flash and downtime. A pickout costs you cycle time instead, with an operator on every shot; at
          volume, cycle time and labor eat up the money saved on the mold.
        </p>
        <p>The order: redesign if you can; failing that, a shut-off or a bump-off that adds no mechanism; only then slides and lifters; and pickouts for prototypes and small runs.</p>
      </>,
    ),
    task: {
      label: t("换成硬料，三个倒扣仍然都解决：模具成本不超过一格，周期不变", "Switch to a stiff material and still solve all three, with at most one dot of mold cost and no extra cycle time"),
      done: (s) => !s.soft && FEATURES.every((f) => !failure(s, f)) && costOf(s).tool <= 1 && costOf(s).cycle === 0,
    },
  },
]

/** 思路卡: the order, how to ask an agent for a cover that molds without mechanisms, what to check. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定开模方向：由大的形体定，盒子开口朝下，沿 Z",
      "按这个方向找出两边都看不见的面：侧孔、内侧卡扣、唇边",
      "每个倒扣先问能不能改设计：侧孔改成通到开口边的缺口",
      "改不了的，先用不加机构的办法：卡扣上方开窗碰穿，浅唇边配软料强脱",
      "还不行再上滑块、斜顶，并留够行程；拾件只给样件和小批量",
    ],
    prompt:
      "建一个注塑小盖子，Z 朝上，开口朝下，开模方向 +Z。外形 80×50×24（X×Y×Z），壁厚 2，底面敞开，顶面封闭，侧壁拔模 1°。三处局部特征都要不用滑块和斜顶就能脱模：① 前壁（−Y 侧）的接口做成缺口，宽 14，中心在 X=−19，从开口边一直开到 15 高；② 后壁内侧正中一个卡扣，宽 12、凸出内壁 2、高 3，下沿离开口边 2，在它正上方的顶面开一个 12×2 的窗口做碰穿，对碰面拔模 3°；③ 左壁内侧沿开口一段唇边，长 30、凸出 1.2、高 1.8，带 30–45° 的导入斜角，材料用 PE 这类软料强脱。外形、壁厚和各特征尺寸做成参数。建完以 +Z 做一次拔模分析，列出还剩哪些倒扣面。",
    check: [
      "以 +Z 做一次拔模分析，列出倒扣面：应该一个不剩；要看分析结果，别凭截图判断能不能脱模",
      "倒扣和拔模不足分开看：拔模不足是脱模困难，倒扣是根本脱不出；内侧的面大多随型芯脱出，被零件自己挡住的才是倒扣",
      "侧孔是不是做成了通到开口边的缺口，而不是封闭的孔再加滑块；大批量别用拾件，打通的孔也强脱不了",
      "卡扣正上方的顶面有没有 12×2 的碰穿窗口，对碰面有没有拔模；外观上不许开窗，就只能换斜顶，模具更贵",
      "如果用了机构，核对行程：滑块退得比孔深多两三毫米，斜顶向内让出的距离大于卡扣深",
      "唇边强脱时材料是不是软料：PC 这类硬料不强脱，要么改设计去掉唇边",
    ],
  },
  {
    order: [
      "Settle the pull first: the big shape decides it; the box opens downward, so along Z",
      "Find the faces neither side can see in that direction: the side hole, the inside catch, the lip",
      "For each undercut, ask first whether a redesign removes it: the side hole becomes a notch open to the edge",
      "Where it can't, use a solution with no mechanism: a shut-off through a window above the catch, a bump-off in a flexible material for the shallow lip",
      "Only then slides and lifters, with enough travel; pickouts only for prototypes and small runs",
    ],
    prompt:
      "Build a small injection-molded cover, Z up, open at the bottom, pulled along +Z. Outside 80×50×24 (X×Y×Z), 2 wall, open bottom, closed top, 1° draft on the side walls. All three local features must release without slides or lifters: (1) the connector in the front wall (−Y side) is a notch 14 wide, centered at X=−19, running from the open edge up to a height of 15; (2) a catch on the inside of the back wall, centered, 12 wide, standing 2 off the wall, 3 high, its lower edge 2 above the open edge, with a 12×2 window in the top right above it for a shut-off, 3° draft on the shut-off faces; (3) a lip along the open edge on the inside of the left wall, 30 long, 1.2 proud, 1.8 high, with a 30–45° lead-in, in a flexible material such as PE so it bumps off. Make the outside size, the wall and the feature sizes parameters. When you're done, run a draft analysis for +Z and list any undercut faces left.",
    check: [
      "Run a draft analysis for +Z and list the undercut faces: there should be none. Go by the analysis, not by a screenshot, to judge whether it releases",
      "Keep undercuts and too little draft apart: too little draft makes release hard, an undercut makes it impossible. Most inside faces release with the core; only those the part itself blocks are undercuts",
      "Is the side hole a notch open to the edge, not a closed hole plus a slide? At volume, no pickouts, and a hole straight through won't bump off",
      "Is there a 12×2 shut-off window in the top right above the catch, with draft on the shut-off faces? If the outside can't have a window, it takes a lifter, and a dearer mold",
      "If there is a mechanism, check its travel: the slide backs out a couple of millimeters past the hole's depth, the lifter moves in further than the catch is deep",
      "If the lip is bumped off, is the material flexible? A stiff one like PC isn't bumped off: redesign the lip away instead",
    ],
  },
)

const lesson: LessonDef<UndercutState, UndercutScene> = {
  id: "undercuts",
  codes: ["4.4.4"],
  title: t("倒扣、侧抽、拾件", "Undercuts, side actions and pickouts"),
  create: (v, emit) => new UndercutScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "倒扣是沿开模方向两边都看不见的面；主开模方向由大的形体决定，局部特征再各自解决",
      "解决办法按代价排：改设计，碰穿或强脱，滑块或斜顶，最后是拾件（周期最长，留给样件和小批量）",
      "每个机构都加模具费、维护和周期；能在设计阶段消掉的倒扣，别留给模具",
    ],
    [
      "An undercut is a face neither direction of the pull can see. The big shape sets the main pull; local features each get their own solution",
      "Rank the solutions by cost: redesign, then a shut-off or a bump-off, then slides and lifters, and last a pickout (the longest cycle, for prototypes and small runs)",
      "Every mechanism adds mold cost, maintenance and cycle time. Design out the undercuts you can before they reach the mold",
    ],
  ),
  next: {
    to: "/learn/lesson/snap-fits",
    label: t("卡扣", "Snap fits"),
    text: t("卡扣的钩子本身就是倒扣：怎么算应变，又怎么让它能脱模。", "A snap hook is an undercut by design: how to size its strain, and how to make it moldable."),
  },
  overlay: ({ s }) => {
    const total = costOf(s, s.step === 5 ? undefined : FEATURES.filter((f) => s.step >= 2 && STEP_OF[f] <= s.step))
    return (
      // Stops short of the view cube on the right: on a phone the chips wrap below each other instead of under it.
      <div className="pointer-events-none absolute left-3 right-36 top-3 flex flex-wrap gap-2">
        <SceneChip>{s.tilt === 0 ? t("开模方向 +Z", "Pull direction +Z") : t(`开模方向 倾斜 ${s.tilt}° · 朝向 ${s.heading}°`, `Pull direction tilted ${s.tilt}° · heading ${s.heading}°`)}</SceneChip>
        <SceneChip tone={totalRed(s) > 0 ? undefined : "primary"}>
          {t("倒扣面积", "Undercut area")} {totalRed(s)} mm²
        </SceneChip>
        {s.step >= 2 && (
          <SceneChip>
            {t("模具", "Mold")} +{total.tool} · {t("周期", "Cycle")} +{total.cycle}
          </SceneChip>
        )}
      </div>
    )
  },
}

export default lesson
