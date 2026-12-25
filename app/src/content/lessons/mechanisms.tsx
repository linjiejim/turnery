import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { centreDistance, contactRatio, FOUR, freedom, jamAngle, MODULE, rackTravel, spacing, stroke, turnsFully } from "./mechanisms.part"
import { barsOf, HINGE_MAX, MechScene, TRAVEL, type MechState } from "./mechanisms.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 2.2.2 「典型机构」: hinge → slide → slider-crank → four-bar → gear pair → rack → counting what is left. Played
 * step by step (docs/dev/lesson-authoring.md). Positions come from the links' lengths and the gears' involutes;
 * Grashof's rule, the contact ratio and 3(n − 1) − 2j are the textbook formulas (mechanisms.part.ts, checked in
 * lesson-models.test.ts). The 2:1 rule for slides: igus.com/company/linear-guides-the-2-1-rule-ca.
 */
type Ctx = StepCtx<MechState, MechScene>
const one = (v: number) => (Math.round(v * 10) / 10).toString()

const Turn = ({ s, c, label = t("转动", "Turn"), max = 360 }: Ctx & { label?: string; max?: number }) => (
  <ParamSlider className="mt-2 px-0" label={label} unit="°" value={Math.round(s.turn)} min={0} max={max} onChange={(turn) => c.pick({ turn })} />
)

const Limit = ({ s, c }: Ctx) => (
  <Segmented
    size="sm"
    aria-label={t("限位", "Stop")}
    value={s.limited ? "on" : "off"}
    onValueChange={(v) => c.pick({ limited: v === "on" })}
    options={[
      { value: "on", label: t("设了限位", "With a stop") },
      { value: "off", label: t("没设限位", "No stop") },
    ]}
  />
)

const STEPS: StepDef<MechState, MechScene>[] = [
  {
    title: t("铰链：只留一个转动", "Hinge: one turn left"),
    label: t("铰链", "Hinge"),
    say: t(
      "机构就是一组零件，配合去掉多余的自由度，只留下想要的动作。铰链留一个转动：轴线同心，端面贴合。别忘了设限位，不然在模型里，它会直接转进旁边的零件。",
      "A mechanism is a set of parts whose mates take away every freedom but the motion you want. A hinge keeps one turn: axes concentric, end faces touching. Set its stop too, or on screen it turns straight into the part next to it.",
    ),
    show: ({ c, at }) => {
      at(0.2, () => c.turnTo(HINGE_MAX, 2200))
      at(0.76, () => {
        c.free(false)
        c.turnTo(146, 1100)
      })
    },
    params: (ctx) => (
      <>
        <Turn {...ctx} max={160} />
        <Limit {...ctx} />
        <div className="mt-2">
          <Readout label={t("限位", "Stop at")} value={ctx.s.limited ? HINGE_MAX : t("没有", "none")} unit={ctx.s.limited ? "°" : undefined} tone={ctx.s.limited ? "success" : "warning"} />
        </div>
      </>
    ),
    body: byLocale(
      <>
        <p>六个自由度里，同心去掉四个：两个方向的移动，两个方向的歪斜。端面贴合再去掉沿轴的移动，只剩绕轴转。这笔账怎么算，「零件的 6 个自由度与配合」那节讲过。</p>
        <p>限位不是配合，是给剩下的那个动作定一个范围。真实零件上，它对应一个挡块、一个台阶，要真的做出来。</p>
      </>,
      <>
        <p>
          Of the six freedoms, concentric takes four: sliding in two directions and tipping in two. The end faces take the slide along the axis, and only the turn is left. The lesson on six degrees of freedom goes through this count.
        </p>
        <p>A stop isn't a mate; it gives the remaining motion a range. On the real part it is a lug or a step, and someone has to design it.</p>
      </>,
    ),
  },
  {
    title: t("滑块：只留一个移动", "Slide: one direction left"),
    label: t("滑块", "Slide"),
    say: t(
      "滑块留一个移动：底面贴着导轨，两侧也被夹住，转不了，也歪不了，只能顺着走。同样要给它一个行程，不然它会滑出导轨，还停在半空。",
      "A slide keeps one direction: its bottom rests on the rail and its sides are held, so it can't turn or tip, only run along. Give it a travel as well, or it slides off the rail and hangs in the air.",
    ),
    show: ({ c, at }) => {
      at(0.18, () => c.slideTo(TRAVEL, 1800))
      at(0.66, () => {
        c.free(false)
        c.slideTo(92, 1300)
      })
    },
    params: (ctx) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("位置", "Position")} value={Math.round(ctx.s.slide)} min={0} max={95} onChange={(slide) => ctx.c.pick({ slide })} />
        <Limit {...ctx} />
        <div className="mt-2">
          <Readout label={t("行程", "Travel")} value={ctx.s.limited ? TRAVEL : t("没有", "none")} unit={ctx.s.limited ? "mm" : undefined} tone={ctx.s.limited ? "success" : "warning"} />
        </div>
      </>
    ),
    body: byLocale(
      <p>滑块还怕歪着卡住，像推一个很宽的抽屉只推一边。滑动轴承厂商 igus 的经验是 2:1：推它的地方，离导轨不要超过两个导向点间距的两倍。够不到，就把滑块加长，或者把推的位置挪近。</p>,
      <p>A slide can also cock and jam, like a wide drawer pushed at one end. The bearing maker igus uses a 2:1 rule: push no further from the rail than twice the distance between the two points that guide it. If that won't do, make the slide longer or push closer in.</p>,
    ),
    task: { label: t("去掉限位，把它推出导轨", "Take the stop away and push it off the rail"), done: (s) => s.ranThrough },
  },
  {
    title: t("曲柄滑块：转动变来回", "Slider-crank: turning into back and forth"),
    label: t("曲柄滑块", "Crank"),
    say: t(
      "想把转动变成来回移动，用曲柄滑块。电机带着曲柄转一圈，滑块走一个来回，行程是曲柄半径的两倍。连杆要比曲柄长，不然转到一半就卡住了。",
      "To turn rotation into back and forth, use a slider-crank. The motor turns the crank once and the slider goes out and back, its stroke twice the crank's radius. The rod has to be longer than the crank, or it jams partway round.",
    ),
    show: ({ c, at }) => {
      at(0.12, () => c.turnTo(400, 5200))
      at(0.74, () => {
        c.change({ turn: 0 })
        c.to("rod", 14, 500)
        c.turnTo(90, 1700)
      })
    },
    params: (ctx) => {
      const { s, c } = ctx
      const jam = jamAngle(s.r, s.rod)
      return (
        <>
          <Turn {...ctx} label={t("曲柄角度", "Crank angle")} />
          <ParamSlider className="px-0" label={t("曲柄半径", "Crank radius")} value={s.r} min={8} max={26} onChange={(r) => c.pick({ r })} />
          <ParamSlider className="px-0" label={t("连杆长", "Rod length")} value={s.rod} min={12} max={70} onChange={(rod) => c.pick({ rod })} />
          <Readout label={t("行程", "Stroke")} value={jam === null ? stroke(s.r) : t("转不满一圈", "never completes")} unit={jam === null ? "mm" : undefined} tone={jam === null ? "success" : "warning"} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>压缩机、缝纫机、内燃机里都是它。连杆越长，滑块走得越均匀；太短，一头快、一头慢，侧面还会被用力往旁边推。实际常取曲柄的三倍以上。</p>
        <p>滑块在最远和最近的两个位置，曲柄和连杆正好成一条线，叫死点。从滑块这边推，推不动；从曲柄这边转，没有问题。</p>
      </>,
      <>
        <p>Compressors, sewing machines and engines all use it. The longer the rod, the more even the slider's motion; too short, it is quick at one end and slow at the other, and pushes hard against its sides. Three times the crank or more is usual.</p>
        <p>At the far and near ends, crank and rod line up: the dead points. Pushing on the slider there moves nothing; turning the crank does.</p>
      </>,
    ),
    task: { label: t("把连杆缩短到转不动", "Shorten the rod until it jams"), done: (s) => s.jammed },
  },
  {
    title: t("四连杆：杆长决定怎么动", "Four-bar: the lengths decide"),
    label: t("四连杆", "Four-bar"),
    say: t(
      "四根杆首尾相连，就是四连杆，雨刮器、平行灯臂都用它。曲柄能不能转整圈，看杆长：最短加最长，不能超过另外两根的和。超过了，它就只能来回摆。",
      "Four bars joined in a loop make a four-bar linkage: wipers and parallel lamp arms use it. Whether the crank turns all the way round depends on the lengths: shortest plus longest must not exceed the other two together. Past that, it only rocks.",
    ),
    show: ({ c, at }) => {
      at(0.14, () => c.turnTo(420, 4400))
      at(0.74, () => {
        c.change({ turn: 90 })
        c.to("crank", 36, 600)
      })
      at(0.84, () => c.turnTo(330, 1500))
    },
    params: (ctx) => {
      const { s, c } = ctx
      const b = barsOf(s)
      const all = [b.ground, b.crank, b.coupler, b.rocker].sort((p, q) => p - q)
      return (
        <>
          <Turn {...ctx} label={t("曲柄角度", "Crank angle")} />
          <ParamSlider className="px-0" label={t("曲柄长", "Crank length")} value={Math.round(s.crank)} min={10} max={40} onChange={(crank) => c.pick({ crank })} />
          <Readout label={t("最短加最长", "Shortest + longest")} value={one(all[0] + all[3])} tone={turnsFully(b) ? "success" : "warning"} />
          <Readout label={t("另外两根", "The other two")} value={one(all[1] + all[2])} />
          <Readout label={t("曲柄", "Crank")} value={turnsFully(b) ? t("能转整圈", "Goes all the way round") : t("只能摆动", "Only rocks")} tone={turnsFully(b) ? "success" : "warning"} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>
          另外三根是：机架 {FOUR.ground}、连杆 {FOUR.coupler}、摇杆 {FOUR.rocker}。这条规则叫格拉晓夫条件，还要求最短的那根正好是曲柄。虚线是摇杆末端走过的路。
        </p>
        <p>设计时常常反过来：先定末端要走到哪几个位置，再去凑杆长。先用一张草图画线段来试，比直接建零件快得多。</p>
      </>,
      <>
        <p>
          The other three: ground {FOUR.ground}, coupler {FOUR.coupler}, rocker {FOUR.rocker}. The rule is Grashof's condition, and it also needs the shortest bar to be the crank. The dashed line is the path of the rocker's end.
        </p>
        <p>Design usually runs the other way: decide where the end has to go, then look for lengths that take it there. Try it with lines in one sketch first; it is far quicker than building parts.</p>
      </>,
    ),
    task: { label: t("找到曲柄刚好转不了整圈的长度", "Find the length where the crank stops going round"), done: (s) => s.rocked },
  },
  {
    title: t("齿轮：齿数比和中心距", "Gears: teeth and center distance"),
    label: t("齿轮", "Gears"),
    say: t(
      "齿轮按齿数比传动：小的 18 齿，大的 36 齿，小的转两圈，大的转一圈，方向相反。两根轴的距离，由模数和齿数定死。近了，齿会顶进齿里；远了，就打滑。",
      "Gears turn in proportion to their teeth: with 18 on the small one and 36 on the large, two turns of the small make one of the large, the other way. The distance between the shafts is fixed by the module and the teeth. Too close, tooth runs into tooth; too far, it slips.",
    ),
    show: ({ c, at }) => {
      at(0.08, () => c.turnTo(360, 4600))
      at(0.68, () => c.to("off", -1.2, 700))
      at(0.8, () => c.to("off", 2, 900))
      at(0.94, () => c.to("off", 0, 500))
    },
    params: ({ s, c }) => {
      const d = centreDistance(s.z1, s.z2) + s.off
      const how = spacing(s.z1, s.z2, s.off)
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("小齿轮转", "Small gear turns")} unit="°" value={Math.round(s.turn)} min={0} max={720} step={5} onChange={(turn) => c.pick({ turn })} />
          <ParamSlider className="px-0" label={t("大齿轮齿数", "Large gear's teeth")} unit="" value={s.z2} min={18} max={45} onChange={(z2) => c.pick({ z2 })} />
          <ParamSlider className="px-0" label={t("中心距差多少", "Center distance off by")} value={s.off} min={-2} max={4} step={0.1} onChange={(off) => c.pick({ off })} />
          <Readout label={t("该有的中心距", "Right distance")} value={centreDistance(s.z1, s.z2)} unit="mm" />
          <Readout label={t("传动比", "Ratio")} value={`1 : ${(s.z2 / s.z1).toFixed(2)}`} />
          <Readout label={t("同时啮合的齿", "Teeth in contact")} value={how === "near" ? "—" : contactRatio(s.z1, s.z2, d).toFixed(2)} tone={how === "ok" ? "success" : "warning"} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>
          模数是齿的大小，这对齿轮是 {MODULE}。两个齿轮模数一样才咬得上。分度圆直径 = 模数 × 齿数，中心距就是两个分度圆半径之和，所以图上两个虚线圆正好相切，像两个轮子贴着滚。
        </p>
        <p>「同时啮合的齿」要大于 1：前一对齿松开之前，后一对已经接上，才转得平稳。小齿轮别少于 17 齿，再少，齿根会被削细。</p>
        <p>在装配里不用去管齿怎么碰：加一个齿轮配合，填上齿数比就行，中心距自己核对。</p>
      </>,
      <>
        <p>
          The module is the size of the teeth, {MODULE} for this pair, and both gears need the same one to mesh. A pitch circle's diameter is module × teeth, and the center distance is the two radii added, so the dashed circles just touch, like
          two wheels rolling on each other.
        </p>
        <p>“Teeth in contact” has to stay above 1: the next pair must take over before the last lets go, or the drive isn't smooth. Keep the small gear at 17 teeth or more; below that, its roots get cut thin.</p>
        <p>In an assembly you needn't model the contact: add a gear mate, enter the ratio, and check the center distance yourself.</p>
      </>,
    ),
    task: { label: t("把中心距调错，看看会怎样", "Get the center distance wrong and see"), done: (s) => s.misplaced },
  },
  {
    title: t("齿轮齿条：转动变直线", "Rack and pinion: turning into a line"),
    label: t("齿条", "Rack"),
    say: t(
      "把大齿轮摊平，就是齿条，转动变成直线移动。小齿轮转一圈，齿条走的距离，等于它分度圆的周长。汽车的转向、电动平移门，用的就是它。",
      "Flatten the large gear and you have a rack: turning becomes a straight line. One turn of the pinion moves the rack by the length of its pitch circle. Car steering and sliding gates work this way.",
    ),
    show: ({ c, at }) => at(0.14, () => c.turnTo(360, 5600)),
    params: (ctx) => (
      <>
        <Turn {...ctx} label={t("小齿轮转", "Pinion turns")} />
        <ParamSlider className="px-0" label={t("齿数", "Teeth")} unit="" value={ctx.s.z1} min={17} max={24} onChange={(z1) => ctx.c.pick({ z1 })} />
        <Readout label={t("转一圈走", "One turn moves")} value={one(rackTravel(ctx.s.z1))} unit="mm" />
        <Readout label={t("现在走了", "Moved so far")} value={one((rackTravel(ctx.s.z1) * ctx.s.turn) / 360)} unit="mm" tone="primary" />
      </>
    ),
    body: byLocale(
      <>
        <p>走得快，精度就粗：一圈走 113 mm，电机转偏 1°，位置就差 0.3 mm。要走得慢、推得有力，改用丝杠：转一圈，螺母只走一个导程，常见的是 2 到 10 mm。</p>
        <p>丝杠在装配里也是一种配合，叫螺旋或螺纹配合，填「转一圈走多少」就行。</p>
      </>,
      <>
        <p>Fast also means coarse: at 113 mm a turn, a motor 1° out leaves the rack 0.3 mm out. To go slowly and push hard, use a lead screw: one turn moves the nut by one lead, commonly 2 to 10 mm.</p>
        <p>A lead screw is a mate too, called a screw mate: enter how far it moves per turn.</p>
      </>,
    ),
  },
  {
    title: t("数一数还剩几个自由度", "Count what is left"),
    label: t("自由度", "Freedom"),
    say: t(
      "最后，数一数还剩几个自由度。剩一个，一个电机就能带动。剩零个，是搭死的架子，动不了。剩两个，只管住一处，另一处还会乱晃。模型动不了，或者乱动，先来数这个。",
      "Last, count the freedoms that are left. With one, a single motor drives it. With none, it's a rigid frame. With two, hold one place and another still flops about. When a model won't move, or moves wildly, count this first.",
    ),
    show: ({ c, at }) => {
      at(0.1, () => c.turnTo(330, 2300))
      at(0.38, () => c.change({ bars: 3 }))
      at(0.56, () => {
        c.change({ bars: 5, loose: 0 })
        c.to("loose", 30, 700)
      })
      at(0.66, () => c.to("loose", -34, 1200))
      at(0.8, () => c.to("loose", 20, 1200))
    },
    params: ({ s, c }) => {
      const pins = s.bars
      const n = freedom(s.bars, pins)
      return (
        <div className="mt-2 space-y-2">
          <Segmented
            size="sm"
            aria-label={t("几根杆", "How many bars")}
            value={String(s.bars)}
            onValueChange={(v) => c.pick({ bars: Number(v) as MechState["bars"] })}
            options={[3, 4, 5].map((n) => ({ value: String(n), label: t(`${n} 根杆`, `${n} bars`) }))}
          />
          {s.bars === 4 && <Turn s={s} c={c} label={t("转动曲柄", "Turn the crank")} />}
          {s.bars === 5 && <ParamSlider className="px-0" label={t("推右边那根", "Push the right-hand bar")} unit="°" value={Math.round(s.loose)} min={-38} max={30} onChange={(loose) => c.pick({ loose })} />}
          <Readout label={`3 × (${s.bars} − 1) − 2 × ${pins}`} value={n} tone={n === 1 ? "success" : "warning"} />
          {s.bars === 5 && <Hint tone="warning">{t("曲柄（蓝色）停着没动，后面三根照样能晃。想管住它，得再加一个电机，或者加一根杆。", "The crank (blue) stands still and the other three still move. To control them, add a second motor or another bar.")}</Hint>}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>平面里一根杆有 3 个自由度，固定的那根不算；每个销子去掉 2 个。五根杆不一定是错，有的机械臂就用它，配两个电机。</p>
        <p>这个算法数的是「应该」剩几个。真实装配里，几根轴只要稍微不平行，算出来能动的，也会卡死。</p>
      </>,
      <>
        <p>In a plane each bar has 3 freedoms, not counting the fixed one, and each pin takes 2. Five bars aren't necessarily wrong: some robot arms use them, with two motors.</p>
        <p>The count says how many there should be. In a real assembly, pins only slightly out of parallel can lock a linkage that ought to move.</p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("在四连杆上，再用一根杆把两个活动的销子连起来，会怎样？", "Take a four-bar and add one more bar between its two moving pins. What happens?")}
        options={byLocale(["动得更稳", "什么都不变", "锁死了，再也转不动"], ["It moves more steadily", "Nothing changes", "It locks and won't turn"])}
        answer={1}
        explain={t("那两个销子之间本来就有一根连杆，距离早就固定了，再加一根只是重复。算式会算出 0，它却照样能动：这就是多余的约束。要是新加的杆长度差一点点，装不进去，或者硬装进去就卡住。", "Those two pins already have the coupler between them, so their distance is fixed and another bar only repeats it. The formula says 0, yet it still moves: a redundant constraint. If the new bar is slightly the wrong length, it won't go in, or it jams.")}
        onReveal={() => c.pick({ bars: 4 })}
      />
    ),
  },
]

const IDEA: Idea = byLocale(
  {
    order: [
      "先说清要什么动作：转还是移，多大范围，由谁带动",
      "用一张布局草图画出杆和轴心，拖一拖，杆长合适了再建零件",
      "零件上的孔距、轴距，都引用这张草图",
      "一个动作一组配合：铰链是同心加贴合，滑块是两组贴合，齿轮和齿条另加传动比",
      "给每个动作设限位，数一数自由度，再走完全程查碰撞",
    ],
    prompt:
      "建一个四连杆演示件，放在上视基准面，Z 朝上。先画一张布局草图：机架两轴心相距 60，在 X 轴上，左边的在原点；曲柄长 18，连杆 50，摇杆 40，曲柄和 X 轴成 60°。四个长度做成参数，并检查最短加最长不超过另外两根之和。每根杆宽 11、厚 5、两端圆头，销孔直径 4，相邻两根杆上下错开 0.4，别互相穿过。用布局草图定孔距。装配里，每个销子用一组同心加端面贴合。告诉我装好后还剩几个自由度（应该是一个），再把曲柄转一圈，每 10° 查一次干涉。",
    check: [
      "剩下的自由度是不是你要的个数：要一个动作，就该剩一个",
      "孔距是不是引用布局草图，改杆长时两边的孔一起动",
      "曲柄真能转满一圈，还是只试了几个角度",
      "上下错开没有，转起来杆和杆、杆和销子会不会撞",
      "齿轮：两个模数一样，中心距 = 模数 × 齿数之和 ÷ 2，转向相反",
    ],
  },
  {
    order: [
      "Say what motion you want first: turning or sliding, how far, and what drives it",
      "Draw the bars and pivots in one layout sketch and drag them; build parts only once the lengths work",
      "Take every hole spacing and shaft distance in the parts from that sketch",
      "One set of mates for each motion: a hinge is concentric plus coincident, a slide two pairs of faces, gears and racks add a ratio",
      "Give every motion a stop, count the freedoms, then run the full travel and check for collisions",
    ],
    prompt:
      "Build a demonstration four-bar linkage on the Top plane, Z up. Start with one layout sketch: the two ground pivots 60 apart on the X axis, the left one at the origin; crank 18, coupler 50, rocker 40, the crank at 60° to X. Make the four lengths parameters and check that shortest plus longest doesn't exceed the other two together. Each bar is 11 wide and 5 thick with round ends and 4 mm pin holes; stack neighboring bars 0.4 apart so they don't pass through each other. Take the hole spacing from the layout sketch. In the assembly, mate each pin with one concentric and one coincident. Tell me how many degrees of freedom are left (it should be one), then turn the crank a full circle and check for interference every 10°.",
    check: [
      "Is the number of freedoms left what you wanted? One motion means one",
      "Do the hole spacings come from the layout sketch, so both ends move when a length changes?",
      "Does the crank really go all the way round, or were only a few angles tried?",
      "Are the bars stacked clear of each other, and of the pins, as it turns?",
      "Gears: same module, center distance = module × total teeth ÷ 2, turning opposite ways",
    ],
  },
)

const lesson: LessonDef<MechState, MechScene> = {
  id: "mechanisms",
  codes: ["2.2.2"],
  title: t("典型机构", "Common mechanisms"),
  create: (v, emit) => new MechScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["铰链留一个转动，滑块留一个移动，都要设限位", "转动变来回用曲柄滑块，变直线用齿条，变快慢用齿轮；能不能转整圈看杆长", "剩一个自由度才听一个电机的话：动不了或乱动，先数自由度"],
    ["A hinge keeps one turn, a slide one direction, and both need a stop", "A slider-crank for back and forth, a rack for a line, gears for speed; bar lengths decide whether a crank goes round", "One freedom left is what one motor can drive: if it won't move, or flops, count first"],
  ),
  next: { to: "/learn/lesson/skeleton-model", label: t("骨架模型与主模型", "Skeleton and master models"), text: t("一张布局草图管住所有零件，机构也从它开始。", "One layout sketch in charge of every part, mechanisms included.") },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      {s.step === 4 && (
        <SceneChip>
          {s.z1} : {s.z2}
        </SceneChip>
      )}
      {s.step === 6 && (
        <SceneChip tone={s.bars === 4 ? "primary" : undefined}>
          {t("自由度", "Freedoms")} {freedom(s.bars, s.bars)}
        </SceneChip>
      )}
    </div>
  ),
}

export default lesson
