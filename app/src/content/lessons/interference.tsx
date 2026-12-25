import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { BOARD, LEDGES, LID_STOP, overlapVolume, PLACED, POSTS, reach, SPREAD, threadVolume, worstGap } from "./interference.part"
import { ClashScene, type ClashState } from "./interference.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 2.1.5 「干涉与碰撞检查」: parts can share space → the check → measuring the overlap → the ones meant to be there →
 * a minimum gap → through the whole motion → the way in. Played step by step (docs/dev/lesson-authoring.md).
 * Every number is worked out from the scene's own geometry (interference.part.ts, checked in lesson-models.test.ts).
 */
const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1)
const OPENING = LEDGES.right[0] - LEDGES.left[1]

const STEPS: StepDef<ClashState, ClashScene>[] = [
  {
    title: t("软件不会拦你", "The software won't stop you"),
    label: t("占位", "Shared space"),
    say: t(
      "在电脑里，两个零件可以占着同一块地方，软件不会拦你。这个盒子盖上盖，从外面看好好的。真做出来才发现，里面的电池和螺丝柱顶在一起，根本装不进去。",
      "On screen, two parts can sit in the same space, and nothing stops you. With its lid on, this box looks fine from outside. Only when it's made do you find the battery runs into a screw post and won't go in.",
    ),
    show: ({ c, at }) => at(0.78, () => c.check()),
    params: ({ s, c }) => (
      <Segmented
        className="mt-2"
        size="sm"
        aria-label={t("怎么看", "View")}
        value={s.checked ? "in" : "out"}
        onValueChange={(v) => c.pickChecked(v === "in")}
        options={[
          { value: "out", label: t("从外面看", "From outside") },
          { value: "in", label: t("看穿它", "See through it") },
        ]}
      />
    ),
    body: byLocale(
      <p>真实的零件会互相挡住，模型不会：它们只是坐标里的一堆面，穿过去也没有声音。所以装配做完，要专门查一遍，不能靠眼睛。</p>,
      <p>Real parts push back. Models don't: they are only faces at some coordinates, and pass through each other without a sound. So a finished assembly gets checked on purpose, not by eye.</p>,
    ),
  },
  {
    title: t("两两比一遍", "Comparing every pair"),
    label: t("查干涉", "The check"),
    say: t(
      "干涉检查，就是让软件把零件两两比一遍，找出同时占着的地方。查完，把别的都变透明，重叠的那一块标成红色。",
      "An interference check has the software compare the parts pair by pair and find the space claimed twice. Then everything else goes see-through, and the overlap is marked in red.",
    ),
    show: ({ c, at }) => at(0.5, () => c.check()),
    params: ({ s }) => (
      <div className="mt-2">
        <Readout label={t("查出来", "Found")} value={s.checked ? (reach(s.bx) > 0 ? 1 : 0) : "—"} tone={s.checked && reach(s.bx) > 0 ? "warning" : undefined} />
        <Readout label={t("重叠体积", "Overlap")} value={s.checked ? Math.round(overlapVolume(s.bx)) : "—"} unit="mm³" />
      </div>
    ),
    body: byLocale(
      <>
        <p>重叠的那一块，其实就是把两个零件取一次相交：相交是空的，就没有干涉。布尔那节讲过这个运算。</p>
        <p>零件一多，两两组合的数目涨得很快：10 个零件是 45 对，100 个是 4950 对。大装配先查一个局部，或者先排除相同的紧固件。</p>
      </>,
      <>
        <p>The red piece is simply the two parts intersected: if the intersection is empty, they don't interfere. It's the operation from the Booleans lesson.</p>
        <p>Pairs add up fast: 10 parts make 45 of them, 100 make 4950. In a large assembly, check one area first, or leave out identical fasteners.</p>
      </>,
    ),
    terms: ["boolean"],
  },
  {
    title: t("重叠多少，挪多远", "How much, and how far to move"),
    label: t("量一量", "Measure"),
    say: t(
      "找到了还不够，要量。重叠的体积，说明撞得有多厉害。往哪个方向、最少挪多远能分开，才告诉你怎么改。这里往左挪 4 mm，就分开了。",
      "Finding it isn't enough: measure it. The overlap's volume says how bad the clash is. Which way to move, and how far at least, says what to change. Here, 4 mm to the left clears it.",
    ),
    show: ({ c, at }) => at(0.7, () => c.moveTo(PLACED - 4.5, 1600)),
    params: ({ s, c }) => {
      const d = reach(s.bx)
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("电池往左挪", "Move the battery left")} value={Math.round((PLACED - s.bx) * 10) / 10} min={0} max={8} step={0.5} onChange={(v) => c.pickX(PLACED - v)} />
          <Readout label={t("重叠体积", "Overlap")} value={Math.round(overlapVolume(s.bx))} unit="mm³" tone={d > 0 ? "warning" : "success"} />
          <Readout label={d > 0 ? t("还差", "Still to go") : t("间隙", "Gap")} value={one(Math.abs(d))} unit="mm" tone={d > 0 ? "warning" : "success"} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>体积大不一定难改：两块大平面贴进去 0.1 mm，体积很大，挪一丝就好。体积小也不一定是小事，一颗螺钉的尖扎进电池，只有几立方毫米。</p>
        <p>改哪一个，也要想一想。电池是买来的，尺寸动不了；螺丝柱是自己画的，挪它，还得连盖子上的孔一起挪。</p>
      </>,
      <>
        <p>A large volume isn't always hard to fix: two big faces 0.1 mm into each other overlap a lot and need a tiny move. A small one isn't always minor: a screw's tip in a battery is only a few cubic millimeters.</p>
        <p>Think about which part to change, too. The battery is bought, so its size is fixed. The post is yours, but move it and the hole in the lid has to move with it.</p>
      </>,
    ),
    task: { label: t("把电池挪到刚好分开", "Move the battery until it just clears"), done: (s) => s.cleared },
  },
  {
    title: t("有些重叠是故意的", "Some overlaps are on purpose"),
    label: t("该有的", "Expected"),
    say: t(
      "查出来的，不全是错。螺钉的螺纹会切进塑料柱子，压进去的销子也比孔大一点，这些重叠是故意的。先把该有的划掉，剩下的才是问题。",
      "Not everything it finds is a mistake. A screw's thread cuts into its plastic post, and a pressed pin is a little bigger than its hole: those overlaps are meant to be there. Cross them off first; what's left is the problem.",
    ),
    show: ({ c, at }) => at(0.72, () => c.sort()),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented
          size="sm"
          aria-label={t("结果", "Results")}
          value={s.sorted ? "sorted" : "all"}
          onValueChange={(v) => c.pickSorted(v === "sorted")}
          options={[
            { value: "all", label: t("全部列出", "Everything") },
            { value: "sorted", label: t("划掉该有的", "Without the expected") },
          ]}
        />
        <Readout label={t("要处理的", "To deal with")} value={s.sorted ? 1 : 1 + POSTS.length} tone={s.sorted ? "primary" : "warning"} />
        <Readout label={t("每颗螺钉的螺纹", "Each screw's thread")} value={Math.round(threadVolume)} unit="mm³" />
      </div>
    ),
    body: byLocale(
      <>
        <p>怎么认出该有的：成对出现，体积都一样，位置在紧固件或者过盈配合上。四颗螺钉就该有四处，一处不多，一处不少；要是只查出三处，说明有颗螺钉没对准孔。</p>
        <p>划掉的理由要写下来，不然下一个人又会从头判断一遍。</p>
      </>,
      <>
        <p>How to recognize them: they come in sets, all the same volume, at fasteners or press fits. Four screws should give exactly four. If only three show up, one screw is missing its hole.</p>
        <p>Write down why each one is crossed off, or the next person starts from zero.</p>
      </>,
    ),
  },
  {
    title: t("不重叠，也可能装不进", "Clear isn't enough"),
    label: t("间隙", "Clearance"),
    say: t(
      "不重叠，也不等于装得进去。零件都有误差，电池还会鼓。图上留 0.1 mm，和没留差不多。所以检查时要设一个最小间隙，比它小的，也当成问题。",
      "No overlap doesn't mean it goes together. Every part is a little off, and batteries swell. A gap of 0.1 mm on screen is as good as none. So give the check a minimum clearance, and treat anything smaller as a problem too.",
    ),
    show: ({ c, at }) => at(0.62, () => c.moveTo(PLACED - 5, 1200)),
    params: ({ s, c }) => {
      const gap = Math.round(-reach(s.bx) * 10) / 10
      const worst = worstGap(gap)
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("图上的间隙", "Gap as drawn")} value={gap} min={0} max={3} step={0.1} onChange={(v) => c.pickX(PLACED - 4 - v)} />
          <Readout label={t("电池可能大", "Battery may be larger by")} value={SPREAD.battery} unit="mm" />
          <Readout label={t("柱子可能偏", "Post may be off by")} value={SPREAD.post} unit="mm" />
          <Readout label={t("最坏时还剩", "Left at worst")} value={one(worst)} unit="mm" tone={worst < 0 ? "warning" : "success"} />
          {worst < 0 && <Hint tone="warning">{t("两个误差凑到同一边，间隙就吃光了，还会顶进去。", "With both errors on the same side the gap is gone, and they push into each other.")}</Hint>}
        </>
      )
    },
    body: byLocale(
      <>
        <p>这里的 0.3 和 0.2 是举例，真做的时候，去查电池规格书和注塑、打印的公差。把两边的误差加起来，就是最少要留的间隙。</p>
        <p>电池另外还要留鼓包的空间，规格书上会写。缝隙背后的尺寸链怎么算，选修里的「缝隙与段差」专门讲。</p>
      </>,
      <>
        <p>The 0.3 and 0.2 here are examples. For a real product, look in the battery's data sheet and up the tolerances of your molding or printing. The two added together are the least gap to leave.</p>
        <p>A battery also needs room to swell, which its data sheet states. How tolerances add up across a gap is the subject of “Gap and flush” in the electives.</p>
      </>,
    ),
  },
  {
    title: t("动起来才会撞", "It only hits when it moves"),
    label: t("动起来", "In motion"),
    say: t(
      "有些碰撞，动起来才有。盖子合着的时候没问题，往后一翻，就撞上了后面的管子。所以要让它走完整个行程，边走边查，才知道到底能开多大。",
      "Some clashes only happen in motion. Closed, this lid is fine; swing it back and it hits the pipe behind. So run it through its whole travel and check along the way. Only then do you know how far it really opens.",
    ),
    show: ({ c, at }) => at(0.26, () => c.swingTo(130, 3600)),
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("盖子打开", "Lid open")} unit="°" value={Math.min(s.angle, 130)} min={0} max={130} onChange={(v) => c.pickAngle(v)} />
        <Readout label={t("最多能开", "Opens at most")} value={LID_STOP} unit="°" tone="primary" />
        {s.angle >= LID_STOP && <Hint tone="warning">{t("到这里就卡住了。只查合上和全开两个位置，中间撞没撞是看不出来的。", "It stops here. Check only closed and fully open, and you'd never see what happens in between.")}</Hint>}
      </>
    ),
    body: byLocale(
      <>
        <p>淡淡的那几片，是盖子扫过的空间，叫扫掠包络。旁边的零件只要不伸进这片空间，怎么动都不会撞。先把它画出来，再摆周围的东西，比撞了再挪省事。</p>
        <p>线缆、软管和手也要占地方。模型里往往没有画它们，记得自己留出来。</p>
      </>,
      <>
        <p>The faint copies show the space the lid sweeps through. As long as nothing nearby reaches into it, nothing can hit. Draw that space first and place things around it: easier than moving them after a clash.</p>
        <p>Cables, hoses and hands need room as well. They are often missing from the model, so leave space for them yourself.</p>
      </>,
    ),
    task: { label: t("自己找到刚碰上的角度", "Find the angle where it first touches"), done: (s) => s.swung },
  },
  {
    title: t("装好了不撞，可装不进去", "Fits once in, but can't get in"),
    label: t("装进去", "Getting in"),
    say: t(
      "还有一种更隐蔽：装好以后不干涉，可就是装不进去。电路板直着往下放，会被两边的卡边挡住。先斜着插到一边下面，再放平，就进去了。装的过程，也要走一遍。",
      "One kind is harder to spot: once in place nothing clashes, yet it can't be put there. Lowered straight down, the board lands on the ledges either side. Tilt it, slip one edge under, lay it flat, and it's in. Walk through the assembly too.",
    ),
    show: ({ c, at }) => {
      at(0.22, () => c.insert(false, 2000))
      at(0.52, () => c.insert(true, 4200))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented
          size="sm"
          aria-label={t("怎么放", "Way in")}
          value={s.tilted ? "tilt" : "flat"}
          onValueChange={(v) => c.pickWay({ tilted: v === "tilt" })}
          options={[
            { value: "flat", label: t("直着放", "Straight down") },
            { value: "tilt", label: t("斜着放", "Tilted") },
          ]}
        />
        <ParamSlider className="px-0" label={t("放到哪一步", "How far in")} unit="%" value={Math.round(s.way * 100)} min={0} max={100} onChange={(v) => c.pickWay({ way: v / 100 })} />
        <Readout label={t("板宽", "Board width")} value={BOARD.w} unit="mm" />
        <Readout label={t("开口宽", "Opening")} value={OPENING} unit="mm" tone="warning" />
      </div>
    ),
    body: byLocale(
      <>
        <p>斜着能放进去，是因为左边卡边下面多留了一截空，板子可以先往左多走一点，让右边落下来，再退回中间。这点空是设计出来的，不留就只能硬掰。</p>
        <p>还要想螺丝刀伸不伸得进来，手指捏不捏得住，维修时能不能按相反的顺序拆出来。</p>
      </>,
      <>
        <p>It goes in tilted because there is extra room under the left ledge: the board moves further left, the right side drops past, and then it slides back to the middle. That room was designed in; without it you'd have to force the board.</p>
        <p>Think as well about whether a screwdriver reaches, whether fingers can hold the part, and whether it comes out again in reverse for a repair.</p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t(`板宽 ${BOARD.w}，两条卡边之间只有 ${OPENING}。装好以后做干涉检查，会报错吗？`, `The board is ${BOARD.w} wide and the ledges are ${OPENING} apart. Once it's in, will an interference check complain?`)}
        options={byLocale(["会，板子比开口宽", "不会，板子在卡边下面，没有重叠"], ["Yes, the board is wider than the opening", "No, it sits below the ledges and overlaps nothing"])}
        answer={1}
        explain={t("干涉检查只看装好的那一刻。装的过程能不能走通，它不管，要自己走一遍。", "The check only looks at the finished position. Whether the way in works is not its business: walk it through yourself.")}
        onReveal={() => c.pickWay({ tilted: true })}
      />
    ),
    task: { label: t("斜着把板子放到底", "Tilt the board all the way in"), done: (s) => s.triedWay },
  },
]

const IDEA: Idea = byLocale(
  {
    order: [
      "先把买来的件按真实尺寸放进去，电池、电路板、接头都占好位置",
      "两两查干涉，记下每处的体积和要挪多远",
      "划掉该有的：螺纹、过盈配合、卡扣的预压，写明理由",
      "再按最小间隙查一遍：两边误差之和，加上要留的余量",
      "会动的件走完整个行程查一遍，最后按装配顺序把每个件放进去一次",
    ],
    prompt:
      "检查这个装配。第一，零件两两查干涉，列一张表：哪两个零件、重叠体积、往哪个方向最少挪多远能分开。螺钉螺纹和标明过盈的配合单独列一组，不算问题。第二，查间隙：任何两个不该接触的零件，小于 0.5 mm 的都列出来。第三，盖子绕后面的铰链从 0° 转到 120°，每 5° 查一次，告诉我第一次碰到东西是多少度、碰到了什么。第四，按装配顺序说明每个零件从哪个方向放进去，路上会不会被挡住。先只报告，不要改模型。",
    check: [
      "它报的「没有干涉」，是查了所有的零件对，还是只查了几对，让它说清楚",
      "该有的干涉数目对不对：四颗螺钉就该有四处",
      "最小间隙用的是多少，这个数从哪来",
      "运动查了哪些角度，隔多少度查一次；隔得太大，会从碰撞上跳过去",
      "剖开看一眼它说有问题的地方，确认不是量错了零件",
    ],
  },
  {
    order: [
      "Place the bought parts first, at their real size: battery, board and connectors take their space",
      "Check every pair for interference, noting the volume and how far to move",
      "Cross off the expected ones, threads, press fits and preloaded snaps, with a reason for each",
      "Check again with a minimum gap: both sides' errors added up, plus some margin",
      "Run moving parts through their whole travel, then put every part in once, in assembly order",
    ],
    prompt:
      "Check this assembly. First, test every pair of parts for interference and list them: which two parts, the overlap volume, and the direction and least distance that clears it. List screw threads and fits marked as interference fits separately; they aren't problems. Second, check clearances: list any two parts that shouldn't touch and are closer than 0.5 mm. Third, turn the lid about its rear hinge from 0° to 120°, checking every 5°, and tell me the first angle at which it touches something, and what. Fourth, for each part in assembly order, say which direction it goes in from and whether anything blocks the way. Report only; don't change the model.",
    check: [
      "Does “no interference” mean every pair was tested, or only a few? Have it say",
      "Is the number of expected overlaps right? Four screws should give four",
      "What minimum gap did it use, and where does the number come from?",
      "Which angles did it test, and how far apart? Too coarse and it steps right over a clash",
      "Cut open the places it reports, to be sure it measured the right parts",
    ],
  },
)

const lesson: LessonDef<ClashState, ClashScene> = {
  id: "interference",
  codes: ["2.1.5"],
  title: t("干涉与碰撞检查", "Interference and collision checks"),
  create: (v, emit) => new ClashScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["软件不拦零件重叠，要专门查：在哪、多大、挪多远", "先划掉该有的，再用最小间隙查一遍", "动的过程和装的过程，也都要走一遍"],
    ["Software lets parts overlap: check on purpose for where, how much, and how far to move", "Cross off the expected overlaps, then check again with a minimum gap", "Walk through the motion, and through the assembly, as well"],
  ),
  next: { to: "/learn/lesson/mechanisms", label: t("典型机构", "Common mechanisms"), text: t("零件装得进去以后，再让它们动起来。", "Once the parts go together, make them move.") },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      {s.checked && s.step < 5 && <SceneChip tone="primary">{t("检查中", "Checking")}</SceneChip>}
      {s.step === 5 && <SceneChip>{Math.min(s.angle, LID_STOP)}°</SceneChip>}
      {s.step === 6 && <SceneChip>{s.tilted ? t("斜着放", "Tilted") : t("直着放", "Straight down")}</SceneChip>}
    </div>
  ),
}

export default lesson
