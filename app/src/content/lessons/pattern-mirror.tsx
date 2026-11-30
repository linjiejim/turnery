import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import {
  BOLT_HOLE,
  COUNT_SHOWN,
  DIAM_SHOWN,
  HALF_X,
  MARGIN,
  PARTIAL_SHOWN,
  POLAR_SHOWN,
  PatternMirrorScene,
  SHRUNK,
  SKIP_SHOWN,
  fmt,
  linearLayout,
  polarChord,
  polarOverlap,
  polarStep,
  type PatternMirrorState,
} from "./pattern-mirror.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 1.2.5 「阵列与镜像」: copy a seed feature by a rule — linear, circular, mirror. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md): the row grows from its seed, the plate shrinks under both
 * ways of driving it, the seed grows and an instance is skipped, the ring fills in and opens up, and the
 * half bracket flips over its mirror plane. Pushed too far, holes fall off the plate, run into a slot or
 * cut the flange in two, and a mirror plane off the cut face leaves a gap or an overlap.
 */

type Ctx = { s: PatternMirrorState; c: PatternMirrorScene }

/** Why the row fails, in words: holes off the plate, or neighbours that have run into a slot. */
function LinearHint({ s }: { s: PatternMirrorState }) {
  const lay = linearLayout(s)
  const out = lay.status.slice(0, s.count).filter((st, i) => st !== "in" && i !== s.skip).length
  if (out > 0)
    return (
      <Hint tone="warning">
        {byLocale(
          <>
            有 {out} 个孔超出了板边：首尾中心距 {fmt(lay.spacing * (s.count - 1))}，比板长减去两头各 {MARGIN} 的边距（{fmt(lay.total)}）还长。真实软件里，部分在外的孔会在板边切出缺口，完全在外的什么也切不到，有的软件会直接报错。
            {s.mode === "spacing" ? "减数量或间距，或者改成总长驱动。" : ""}
          </>,
          <>
            {out === 1 ? "1 hole runs" : `${out} holes run`} past the edge: first to last is {fmt(lay.spacing * (s.count - 1))}, more than the {fmt(lay.total)} the plate leaves between its two {MARGIN} margins. In real
            software, a hole that's partly outside cuts a notch in the plate edge, one that's completely outside cuts nothing, and some packages simply report an error.
            {s.mode === "spacing" ? " Use fewer holes or a smaller spacing, or drive by total length." : ""}
          </>,
        )}
      </Hint>
    )
  if (!lay.overlap) return null
  if (s.step === 3)
    return (
      <Hint tone="warning">
        {t(
          `孔径 ${s.diameter} 不比间距 ${fmt(lay.spacing)} 小：相邻的孔之间没有壁了，连成了一条槽。改种子时，所有实例都按新孔径切，先看间距放不放得下。`,
          `A ${s.diameter} hole is no smaller than the ${fmt(lay.spacing)} spacing: there's no wall left between neighbours, and they run into a slot. Every instance is cut at the seed's new size, so check the spacing has room first.`,
        )}
      </Hint>
    )
  if (s.mode === "length")
    return (
      <Hint tone="warning">
        {t(
          "间距小于孔径，相邻的孔连成了一条槽。总长驱动守住了边界，但板短孔多时会挤在一起：这时该减数量，或者给间距设下限。",
          "The spacing is smaller than the hole diameter, so neighboring holes merge into a slot. Driving by total length kept the holes inside the plate, but on a short plate with many holes they crowd together: reduce the count, or set a minimum spacing.",
        )}
      </Hint>
    )
  return (
    <Hint tone="warning">
      {t(
        `间距 ${fmt(lay.spacing)} 不比孔径 ${s.diameter} 大：两孔之间的壁厚是间距减孔径，减到 0 就没有壁了，孔连成一条槽。`,
        `A spacing of ${fmt(lay.spacing)} is no bigger than the ${s.diameter} hole: the wall between two holes is the spacing minus the diameter, and at 0 there's no wall, so the holes run into a slot.`,
      )}
    </Hint>
  )
}

function PolarHint({ s }: { s: PatternMirrorState }) {
  const fault = polarOverlap(s)
  if (!fault) return null
  const step = fmt(polarStep(s.polarCount, s.polarAngle))
  const chord = polarChord(s).toFixed(1)
  return (
    <Hint tone="warning">
      {fault === "ring"
        ? t(
            `间隔 ${step}° 时，相邻两孔的中心只隔 ${chord} mm，不比孔径 ${BOLT_HOLE * 2} 大：孔连成一圈，法兰被切成了内外两块。孔数要和孔所在的圆一起定：圆越小，放得下的孔越少。`,
            `At ${step}° apart, neighbouring holes are only ${chord} mm center to center, no more than their ${BOLT_HOLE * 2} diameter: they join all the way round, and the flange is cut in two. Choose the count together with the circle the holes sit on: the smaller the circle, the fewer holes fit.`,
          )
        : t(
            `间隔 ${step}° 时，相邻两孔的中心只隔 ${chord} mm，不比孔径 ${BOLT_HOLE * 2} 大：孔连成了一道弧形槽。加大总角度，或者减少孔数。`,
            `At ${step}° apart, neighbouring holes are only ${chord} mm center to center, no more than their ${BOLT_HOLE * 2} diameter: they run into a curved slot. Open up the total angle, or use fewer holes.`,
          )}
    </Hint>
  )
}

function MirrorHint({ s }: { s: PatternMirrorState }) {
  const p = s.planeX
  if (p === 0 || s.mirror < 1) return null
  return (
    <Hint tone="warning">
      {p < 0
        ? t(
            `镜像面离开这一半的切面 ${-p} mm：镜像出来的一半落在 ${-2 * p} mm 外，两半之间有缝，是两个分开的实体。镜像面要正好落在切面上，这里就是右视基准面 YZ。`,
            `The mirror plane is ${-p} mm off the half's cut face: the mirrored half lands ${-2 * p} mm away, with a gap between the halves, so they're two separate bodies. The mirror plane has to sit right on the cut face, here the Right plane, YZ.`,
          )
        : t(
            `镜像面切进这一半 ${p} mm：两半叠了 ${2 * p} mm，总长变成 ${2 * HALF_X - 2 * p}，不再是 ${2 * HALF_X}。镜像面要正好落在切面上，这里就是右视基准面 YZ。`,
            `The mirror plane cuts ${p} mm into the half: the halves overlap by ${2 * p} mm, and the part is ${2 * HALF_X - 2 * p} long instead of ${2 * HALF_X}. The mirror plane has to sit right on the cut face, here the Right plane, YZ.`,
          )}
    </Hint>
  )
}

function CountSpacing({ s, c }: Ctx) {
  return (
    <div className="mt-2 space-y-2">
      <ParamSlider className="px-0" label={t("数量", "Count")} unit={t("个", "")} value={s.count} min={1} max={8} onChange={(v) => c.setCount(v)} />
      <ParamSlider className="px-0" label={t("间距", "Spacing")} value={s.spacing} min={6} max={30} onChange={(v) => c.setSpacing(v)} />
      <LinearHint s={s} />
    </div>
  )
}

function DriveParams({ s, c }: Ctx) {
  const lay = linearLayout(s)
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <span className="text-small font-medium">{t("驱动方式", "Driven by")}</span>
        <Segmented
          size="sm"
          value={s.mode}
          onValueChange={(m) => c.setMode(m)}
          options={[
            { value: "spacing", label: t("间距驱动", "Spacing") },
            { value: "length", label: t("总长驱动", "Total length") },
          ]}
        />
      </div>
      <ParamSlider className="px-0" label={t("板长", "Plate length")} value={s.plateLen} min={60} max={160} onChange={(v) => c.setPlateLen(v)} />
      <div>
        <Readout label={t("间距", "Spacing")} value={fmt(lay.spacing)} unit="mm" tone={s.mode === "length" ? "primary" : undefined} />
        <Readout label={t("首尾中心距", "First to last center")} value={fmt(lay.spacing * (s.count - 1))} unit="mm" />
      </div>
      <LinearHint s={s} />
    </div>
  )
}

function SeedParams({ s, c }: Ctx) {
  return (
    <div className="mt-2 space-y-2">
      <ParamSlider
        className="px-0"
        label={t("种子 · 孔径", "Seed · hole diameter")}
        value={s.diameter}
        min={4}
        max={24}
        onChange={(v) => c.setDiameter(v)}
        hint={t("橙色的是跟着种子重算的实例。", "The orange holes are the instances, recomputed from the seed.")}
      />
      <div className="flex items-center gap-3">
        <span className="text-small font-medium">{t("跳过实例", "Skip instance")}</span>
        <Segmented
          size="sm"
          value={s.skip === null ? "none" : "third"}
          onValueChange={(v) => c.setSkip(v === "none" ? null : SKIP_SHOWN)}
          options={[
            { value: "none", label: t("不跳过", "None") },
            { value: "third", label: t("第 3 个", "The 3rd") },
          ]}
        />
      </div>
      <LinearHint s={s} />
    </div>
  )
}

function PolarParams({ s, c }: Ctx) {
  return (
    <div className="mt-2 space-y-2">
      <ParamSlider className="px-0" label={t("数量", "Count")} unit={t("个", "")} value={s.polarCount} min={1} max={24} onChange={(v) => c.setPolarCount(v)} />
      <ParamSlider className="px-0" label={t("总角度", "Total angle")} unit="°" value={s.polarAngle} min={30} max={360} step={30} onChange={(v) => c.setPolarAngle(v)} />
      <div>
        <Readout label={t("间隔", "Spacing")} value={fmt(polarStep(s.polarCount, s.polarAngle))} unit="°" tone="primary" />
        <Readout label={t("算法", "Calculation")} value={s.polarAngle >= 360 ? `360 ÷ ${s.polarCount}` : `${s.polarAngle} ÷ ${s.polarCount - 1}`} />
      </div>
      <PolarHint s={s} />
    </div>
  )
}

function MirrorParams({ s, c }: Ctx) {
  return (
    <div className="mt-2 space-y-2">
      <ParamSlider className="px-0" label={t("凸台高度", "Boss height")} value={Math.round(s.bossH)} min={8} max={30} onChange={(v) => c.setBossH(v)} />
      <ParamSlider
        className="px-0"
        label={t("镜像面位置 X", "Mirror plane X")}
        value={s.planeX}
        min={-10}
        max={10}
        onChange={(v) => c.setPlaneX(v)}
        hint={t("0 是右视基准面 YZ，正好是这一半的切面。", "0 is the Right plane, YZ: exactly the half's cut face.")}
      />
      <MirrorHint s={s} />
    </div>
  )
}

const STEPS: StepDef<PatternMirrorState, PatternMirrorScene>[] = [
  {
    title: t("先有一个种子", "Start with a seed"),
    label: t("种子", "Seed"),
    say: t(
      "一排孔、一圈螺栓孔、左右对称的两只耳朵，都不是一个个画的：先做一个，再让软件按规则复制。被复制的这一个叫「种子」，后面的实例都引用它。",
      "A row of holes, a ring of bolt holes, a pair of symmetric lugs: none of them is drawn one at a time. You make one, and the software copies it by a rule. The one being copied is the seed, and every instance references it.",
    ),
    // Lit as 「被复制的这一个叫种子」 begins.
    show: ({ c, at }) => at(0.7, () => c.lightSeed()),
    body: byLocale(
      <p>被复制的那个特征叫「种子」，也叫源特征。后面所有的实例都引用它：种子是参数，实例是按规则算出来的结果。</p>,
      <p>The feature being copied is called the “seed”, or the source feature. Every instance that follows references it: the seed carries the parameters, and the instances are worked out from it by the rule.</p>,
    ),
    task: { label: t("自己在视图里点一下板上的孔", "Click the hole on the plate in the view yourself"), done: (s) => s.seedPicked },
    terms: ["pattern"],
  },
  {
    title: t("线性阵列：数量和间距", "Linear pattern: count and spacing"),
    label: t("线性阵列", "Linear"),
    say: t(
      "线性阵列要三样：方向、数量、间距。数量包含种子：5 个孔只有 4 个间隔，首尾中心距是 4 × 22，等于 88 mm。个数太多，孔就跑出板外。",
      "A linear pattern needs three things: a direction, a count and a spacing. The count includes the seed: 5 holes have only 4 gaps, so the first and last centers are 4 × 22 = 88 mm apart. Too many, and holes run off the plate.",
    ),
    // The row grows from 「数量包含种子」 on.
    show: ({ c, at }) => at(0.3, () => c.countTo(COUNT_SHOWN)),
    params: (ctx) => <CountSpacing {...ctx} />,
    body: byLocale(
      <p>这里方向是 X 轴，间距是相邻两个孔中心之间的距离。数量包含种子本身，所以首尾中心距是（数量 − 1）× 间距。</p>,
      <p>Here the direction is the X axis, and the spacing is the distance between the centers of neighboring holes. The count includes the seed, so first to last is (count − 1) × spacing.</p>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("数量 4、间距 20 mm，第一个和最后一个孔的中心距是多少？", "A count of 4 at 20 mm spacing: how far apart are the centers of the first and last holes?")}
        options={["80 mm", "60 mm", "20 mm"]}
        answer={1}
        explain={t(
          "数量包含种子，4 个实例只有 3 个间隔：3 × 20 = 60 mm。按 4 × 20 算，是把数量当成了间隔数。",
          "The count includes the seed, so 4 instances have only 3 gaps: 3 × 20 = 60 mm. Working it out as 4 × 20 mistakes the count for the number of gaps.",
        )}
        onReveal={() => {
          c.setCount(4)
          c.setSpacing(20)
        }}
      />
    ),
    note: t(
      "SOLIDWORKS、Fusion、Onshape 的数量都含种子。有的软件还能改成输入首尾之间的总距离，下一步就讲它。",
      "In SOLIDWORKS, Fusion and Onshape, the count includes the seed. Some packages also let you enter the total distance from the first to the last instead; that's the next step.",
    ),
    terms: ["pattern"],
  },
  {
    title: t("间距驱动还是总长驱动", "Driven by spacing, or by total length"),
    label: t("驱动方式", "Driven by"),
    say: t(
      "同样 5 个孔，两种说法：间距驱动守住孔距，总长驱动守住首尾。板从 120 缩到 80，间距驱动的最后两个孔跑出了板边；换成总长驱动，孔跟着板收拢。",
      "The same 5 holes, two ways to say it: by spacing holds the pitch, by total length holds the first and last. Shrink the plate from 120 to 80, and by spacing the last two holes run off the edge; switch to total length, and the holes close up with the plate.",
    ),
    // The plate shrinks at 「板从 120 缩到 80」, the drive switches at 「换成总长驱动」.
    show: ({ c, at }) => {
      at(0.43, () => c.plateTo(SHRUNK))
      at(0.79, () => c.driveByLength())
    },
    params: (ctx) => <DriveParams {...ctx} />,
    body: byLocale(
      <>
        <p>「间距驱动」：孔距固定。「总长驱动」：首尾两个孔之间的距离固定，间距 = 总长 ÷（数量 − 1）。</p>
        <p>这里把总长关联到板长：总长 = 板长 − 2 × {MARGIN} mm 边距。哪个量要跟着零件走，就让它驱动。</p>
      </>,
      <>
        <p>“Driven by spacing”: the hole pitch is fixed. “Driven by total length”: the distance between the first and last holes is fixed, and spacing = total length ÷ (count − 1).</p>
        <p>Here the total length is tied to the plate length: total length = plate length − 2 × {MARGIN} mm of margin. Whatever should follow the part is what should drive it.</p>
      </>,
    ),
    task: { label: t("两种方式下都自己把板长缩到 100 mm 以下", "In both modes, shrink the plate to under 100 mm yourself"), done: (s) => s.shrunkSpacing && s.shrunkLength },
    extra: ({ c }) => (
      <Predict
        question={t("间距 22 mm 的 5 个孔，板长从 120 缩到 80，会怎样？", "There are 5 holes at 22 mm spacing, and the plate shrinks from 120 to 80. What happens?")}
        options={byLocale(
          ["5 个孔自动挤进 80 mm 的板里", "孔距不变，最后两个孔跑到板边外", "阵列自动减到放得下的数量"],
          ["The 5 holes squeeze onto the 80 mm plate by themselves", "The pitch stays the same, and the last two holes end up past the plate edge", "The pattern drops to as many holes as fit"],
        )}
        answer={1}
        explain={t(
          "间距驱动只守住孔距。板变短，阵列不会自己收缩，也不会自己删实例。想让孔跟着板走，就用总长驱动，或者把间距写成板长的方程。",
          "Driving by spacing holds only the pitch. When the plate gets shorter, the pattern doesn't shrink, and it doesn't delete instances by itself. To make the holes follow the plate, drive by total length, or write the spacing as an equation of the plate length.",
        )}
        onReveal={() => c.revealShrink()}
      />
    ),
    terms: ["pattern"],
  },
  {
    title: t("改种子，实例全跟着变", "Change the seed, and every instance follows"),
    label: t("改种子", "Edit seed"),
    say: t(
      "实例引用的是种子：把种子的直径从 10 改到 14，5 个孔一起变。某个位置不要孔，就在阵列里跳过这个实例，别删掉重画。",
      "The instances reference the seed: change its diameter from 10 to 14, and all 5 holes change. If one position shouldn't have a hole, skip that instance in the pattern instead of deleting and redrawing.",
    ),
    // The seed grows at 「从 10 改到 14」, the third hole is skipped at 「跳过这个实例」.
    show: ({ c, at }) => {
      at(0.26, () => c.diameterTo(DIAM_SHOWN))
      at(0.73, () => c.setSkip(SKIP_SHOWN))
    },
    params: (ctx) => <SeedParams {...ctx} />,
    body: byLocale(
      <p>阵列出来的实例不是独立的孔，它们引用种子：要改孔的大小，就改种子。某个位置不想要孔，用阵列的「跳过实例」，而不是删掉重画。</p>,
      <p>
        The instances a pattern creates aren't independent holes: they reference the seed, so to change the hole size, change the seed. If you don't want a hole at some position, use the
        pattern's “skip instances” option instead of deleting and redrawing.
      </p>,
    ),
    task: { label: t("自己改一次种子孔的直径", "Change the seed hole's diameter yourself"), done: (s) => s.diamChanged },
  },
  {
    title: t("圆周阵列：绕轴均布", "Circular pattern: evenly spaced around an axis"),
    label: t("圆周阵列", "Circular"),
    say: t(
      "法兰的螺栓孔绕中心轴均布：整圈时，间隔是 360° 除以个数，6 个孔各隔 60°。不满一圈时，首尾落在两端，间隔是总角度除以个数减一。",
      "A flange's bolt holes are spaced evenly around its central axis. Over a full turn the spacing is 360° divided by the count: 6 holes, 60° apart. Over less than a full turn the first and last sit at the two ends, and the spacing is the total angle divided by the count minus one.",
    ),
    // The ring fills in from 「整圈时」, then opens to half a turn at 「不满一圈」.
    show: ({ c, at }) => {
      at(0.18, () => c.polarCountTo(POLAR_SHOWN))
      at(0.57, () => c.polarAngleTo(PARTIAL_SHOWN))
    },
    params: (ctx) => <PolarParams {...ctx} />,
    body: byLocale(
      <p>圆周阵列要一根轴、数量和角度。转满 360° 时，最后一个孔和第一个相邻，不重叠；不满一圈时，首尾两个孔分别落在起点和终点。</p>,
      <p>
        A circular pattern needs an axis, a count and an angle. Over a full 360°, the last hole sits next to the first, not on top of it; over less than a full turn, the first and last
        holes land on the start and the end.
      </p>,
    ),
    task: { label: t("自己把数量一直加到 24，看法兰会怎样", "Turn the count all the way up to 24 yourself and see what happens to the flange"), done: (s) => s.polarCount >= 24 },
    extra: ({ c }) => (
      <Predict
        question={t("法兰上要 6 个螺栓孔均布一整圈，相邻两孔之间是多少度？", "A flange needs 6 bolt holes evenly spaced around a full circle. How many degrees apart are neighboring holes?")}
        options={byLocale(["60°", "72°，即 360° ÷ 5", "取决于孔径"], ["60°", "72°, that is 360° ÷ 5", "It depends on the hole diameter"])}
        answer={0}
        explain={t(
          "整圈时首尾相邻，6 个孔把 360° 分成 6 份。÷ (数量 − 1) 只用于不满一圈、首尾都落在端点上的情况；整圈也这样算，第 6 个孔会落在第 1 个上。",
          "Over a full circle the last hole sits next to the first, so 6 holes divide 360° into 6 equal parts. Dividing by (count − 1) is only for less than a full turn, where the first and last holes both land on the end points; do it over a full turn, and the 6th hole lands on the 1st.",
        )}
        onReveal={() => {
          c.setPolarCount(6)
          c.setPolarAngle(360)
        }}
      />
    ),
    note: t(
      "多数软件的「等间距」都按这个规则算。如果整圈也用 ÷ (数量 − 1)，最后一个孔会和第一个重合。",
      "Most packages' “equal spacing” option follows this rule. If a full turn were also divided by (count − 1), the last hole would land on top of the first.",
    ),
    terms: ["pattern"],
  },
  {
    title: t("镜像：只建一半", "Mirror: model only half"),
    label: t("镜像", "Mirror"),
    say: t(
      "对称的零件只建一半，再关于中间的平面镜像。镜像出来的一半跟着走：这边的凸台挪一挪、加高，那边对称地跟着变。镜像面偏了，两半就对不上。",
      "A symmetric part is modeled by half, then mirrored about the plane in the middle. The mirrored half follows: move this boss and make it taller, and the other side changes to match. Put the mirror plane off center, and the halves no longer line up.",
    ),
    // The half flips over at 「镜像」, the boss moves at 「挪一挪、加高」.
    show: ({ c, at }) => {
      at(0.22, () => c.mirrorTo())
      at(0.47, () => c.moveBoss())
    },
    params: (ctx) => <MirrorParams {...ctx} />,
    body: byLocale(
      <p>左右对称的零件只建一半，再关于中间的平面镜像。镜像出来的那一半跟着种子走：改这一半，另一半自动对称地变。镜像面要正好落在这一半的切面上。</p>,
      <p>
        For a part that's symmetric left to right, model only one half, then mirror it about the middle plane. The mirrored half follows the seed: change this half, and the other half
        changes symmetrically by itself. The mirror plane has to sit right on the half's cut face.
      </p>,
    ),
    task: { label: t("自己拖凸台顶上的蓝点挪一挪，或改它的高度", "Drag the blue dot on top of the boss yourself, or change its height"), done: (s) => s.mirrorEdited },
    extra: ({ c }) => (
      <Predict
        question={t(
          "左右对称的支架已经做完，现在要把右边的凸台挪一下。哪种建法改起来最省事？",
          "A bracket that's symmetric left to right is finished, and now the boss on the right has to move. Which way of modeling it makes that change easiest?",
        )}
        options={byLocale(
          ["左右各建一遍，两边分别改", "只建一半再镜像，改建模的那一半", "直接拖动镜像出来的那一半"],
          ["Model each side separately, and change both", "Model only half, mirror it, and change the modeled half", "Drag the mirrored half directly"],
        )}
        answer={1}
        explain={t(
          "镜像出来的一侧是跟随的结果，要改就改建模的那一侧，两边一起变。各建一遍，迟早会出现只改了一边的情况。",
          "The mirrored side is a result that follows the seed: change the modeled side, and both sides change together. Model each side separately, and sooner or later only one of them gets changed.",
        )}
        onReveal={() => c.nudgeBoss()}
      />
    ),
    noteTitle: t("镜像特征和镜像实体", "Mirroring features vs. mirroring bodies"),
    note: t(
      "镜像特征只复制选中的几个特征，比如这个凸台；镜像实体把整个实体翻过去，再和原来的合并。两种都要改种子那一侧：镜像出来的一侧不能单独编辑。",
      "Mirroring features copies only the features you pick, such as this boss; mirroring a body flips the whole body over and merges it with the original. Either way, you edit the seed side: the mirrored side can't be edited on its own.",
    ),
    terms: ["mirror"],
  },
]

/** 思路卡: the plate with its row of holes, the flange with its ring, and the half bracket mirrored. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先建种子：一个孔、一个凸台，尺寸写成参数",
      "线性阵列：方向、数量（含种子）、间距；孔要跟着板走，就按总长均布",
      "圆周阵列：选中心轴，整圈时间隔是 360° 除以个数",
      "对称件只建一半，关于贴着切面的中面镜像",
      "要改就改种子或建模的那一半；某个位置不要孔，跳过这个实例",
    ],
    prompt:
      "建三个零件，Z 朝上，尺寸都做成参数。① 孔板：120×50×8，关于原点对称；顶面开一个直径 10 的通孔做种子，圆心在 Y=0、离左端 15；沿 +X 线性阵列共 5 个（含种子），按总长均布：首尾中心距等于板长减 30，不要写死间距。② 法兰：直径 100、厚 8，中心孔直径 28；在直径 68 的圆上开一个直径 9 的通孔，绕 Z 轴圆周阵列整圈 6 个，每隔 60°。③ 支架：只建 X≥0 的一半，45×50×8，左边贴着右视基准面（YZ）；上面一个外径 14、内孔 6、高出板面 16 的凸台，圆心在 (22, 8)；再关于右视基准面镜像出另一半，合成一个 90×50 的实体。建完量孔数、首尾中心距、螺栓孔的间隔和支架总长，再把孔板的板长改成 100，看孔是不是都还在板上。",
    check: [
      "孔板是不是 5 个孔、首尾中心距 90：数量含种子，5 个孔只有 4 个间隔。多出一个孔，是把数量当成了间隔数",
      "把板长改成 100：5 个孔应该都还在板上、离两端各 15。孔跑出板边，说明间距被写死成了数",
      "法兰是不是 6 个孔、每隔 60°：整圈用 360° 除以 6。按 360° 除以 5 算成 72°，第 6 个孔会和第 1 个重合，看上去只剩 5 个",
      "支架是不是一个实体、总长 90、两个凸台离 YZ 都是 22：两半中间有缝或叠在一起，是镜像面没贴着切面。以后改凸台，只改建模的那一半",
    ],
  },
  {
    order: [
      "Build the seed first: one hole, one boss, with its sizes as parameters",
      "Linear pattern: a direction, a count (seed included) and a spacing; if the holes should follow the plate, spread them over the total length",
      "Circular pattern: pick the central axis; over a full turn the spacing is 360° divided by the count",
      "Model a symmetric part by half, and mirror it about the mid-plane that sits on the cut face",
      "Make changes on the seed or the modeled half; if a position shouldn't have a hole, skip that instance",
    ],
    prompt:
      "Build three parts, Z up, with the sizes as parameters. (1) Hole plate: 120×50×8, symmetric about the origin; on the top face, a Ø10 through hole as the seed, centered at Y=0, 15 from the left end; a linear pattern along +X, 5 in all (seed included), spread over the total length: first to last center equals the plate length minus 30, don't hard-code the spacing. (2) Flange: Ø100, 8 thick, with a Ø28 center bore; a Ø9 through hole on a Ø68 circle, in a full-turn circular pattern of 6 about the Z axis, 60° apart. (3) Bracket: model only the X≥0 half, 45×50×8, its left side on the Right plane (YZ); on it a boss 14 across with a 6 hole, standing 16 above the plate, centered at (22, 8); then mirror it about the Right plane into one 90×50 body. When done, measure the hole counts, first to last center, the bolt-hole spacing and the bracket's length, then change the plate length to 100 and check every hole is still on the plate.",
    check: [
      "Does the plate have 5 holes, 90 first to last? The count includes the seed: 5 holes have only 4 gaps. An extra hole means the count was taken as the number of gaps",
      "Change the plate length to 100: all 5 holes should still be on the plate, 15 from each end. Holes off the edge mean the spacing was hard-coded",
      "Does the flange have 6 holes, 60° apart? A full turn is 360° divided by 6. Worked out as 360° divided by 5, that's 72°, and the 6th hole lands on the 1st, so only 5 show",
      "Is the bracket one body, 90 long, with both bosses 22 from YZ? A gap or an overlap between the halves means the mirror plane isn't on the cut face. Later changes to the boss go on the modeled half only",
    ],
  },
)

const lesson: LessonDef<PatternMirrorState, PatternMirrorScene> = {
  id: "pattern-mirror",
  codes: ["1.2.5"],
  title: t("阵列与镜像", "Patterns and mirrors"),
  create: (v, emit) => new PatternMirrorScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "阵列和镜像复制的是规则：改种子，所有实例跟着变",
      "间距驱动守住孔距，总长驱动守住边界；先想清楚哪个要跟着零件走",
      "圆周阵列整圈用 360° ÷ 数量，不满一圈用 总角度 ÷ (数量 − 1)；对称件只建一半再镜像",
    ],
    [
      "Patterns and mirrors copy by a rule: change the seed, and every instance follows",
      "Driving by spacing holds the pitch; driving by total length holds the boundaries. Decide first which one should follow the part",
      "A full circular pattern uses 360° ÷ count; less than a full turn uses total angle ÷ (count − 1). For a symmetric part, model half and mirror it",
    ],
  ),
  overlay: ({ s }) => {
    const lay = linearLayout(s)
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
        {s.step <= 3 && (
          <SceneChip>
            {t("孔1", "Hole1")} · Ø{s.diameter}
          </SceneChip>
        )}
        {s.step >= 1 && s.step <= 3 && (
          <SceneChip tone="primary">
            {t("线性阵列", "Linear pattern")} · {s.count} × {fmt(lay.spacing)} mm
            {s.step === 2 ? (s.mode === "spacing" ? t(" · 间距驱动", " · by spacing") : t(" · 总长驱动", " · by total length")) : ""}
            {s.skip !== null ? t(" · 跳过 1 个", " · 1 skipped") : ""}
          </SceneChip>
        )}
        {s.step === 4 && (
          <SceneChip tone="primary">
            {t("圆周阵列", "Circular pattern")} · {s.polarCount} × {fmt(polarStep(s.polarCount, s.polarAngle))}°
          </SceneChip>
        )}
        {s.step === 5 && (
          <SceneChip tone="primary">{s.planeX === 0 ? t("镜像 · 右视基准面 YZ", "Mirror · Right plane YZ") : t(`镜像 · 镜像面 X = ${s.planeX}`, `Mirror · plane at X = ${s.planeX}`)}</SceneChip>
        )}
      </div>
    )
  },
}

export default lesson
