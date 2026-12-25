import { Link } from "react-router"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { ruleRadius, DEPTH } from "./cnc-tool-access.part"
import { DIMS, HOLE_EASY, HOLE_TYPICAL, M, passes, PLAIN, ridge, RulesScene, SLOT_RATIO, THREAD_MAX, THREAD_MIN, tightCount, wallLimits, type RulesState, type Tight } from "./cnc-rules-cost.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 4.2.3 · 4.2.4 「CNC 的比例、公差与成本」: slot depth → hole depth → walls → threads → tolerances → surface → the
 * same part redrawn. Played step by step (docs/dev/lesson-authoring.md).
 *
 * Numbers, all from Protolabs Network (Hubs), read December 2026: depth ≤ 4 × width, holes 4 × recommended and 10 ×
 * typical, walls 0.8 / 0.5 mm in metal and 1.5 / 1.0 mm in plastic, threads ≤ 3 × and little gained past 1.5 ×, 1.5 ×
 * plain below a blind thread, standard tolerance ±0.125 mm, as machined 3.2 µm: hubs.com/knowledge-base/
 * how-design-parts-cnc-machining, hubs.com/knowledge-base/reducing-cnc-machining-costs-design-tips and
 * hubs.com/guides/cnc-machining. Unstated sizes in China: GB/T 1804-2000, class m. The ridge between passes is
 * computed from the ball's circle (lesson-models.test.ts).
 */
const one = (v: number) => (Math.round(v * 10) / 10).toString()

const TIGHT: { value: Tight; label: string }[] = [
  { value: "none", label: t("都不标", "None") },
  { value: "fit", label: t("只标轴承孔", "The bore only") },
  { value: "all", label: t("全部标紧", "Everything") },
]

const STEPS: StepDef<RulesState, RulesScene>[] = [
  {
    title: t("腔深和腔宽的比例", "How deep for how wide"),
    label: t("腔深", "Pocket depth"),
    say: t(
      "刀够得着了，还要看比例。槽越深，刀伸得越长，切屑也越难排出来。经验规则：腔深别超过腔宽的四倍。10 mm 宽的槽，做到 40 mm 深就差不多到头了。",
      "The cutter gets there; now for the proportions. The deeper a slot, the longer the tool, and the harder it is to get the chips out. The rule of thumb: no deeper than four times its width. For a slot 10 mm wide, 40 mm is about the end of it.",
    ),
    show: ({ c, at }) => {
      at(0.16, () => c.to("depth", 54, 2400, 1))
      at(0.74, () => c.to("depth", 40, 1100, 1))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("槽宽", "Slot width")} value={s.w} min={6} max={20} onChange={(w) => c.pick({ w })} />
        <ParamSlider className="px-0" label={t("槽深", "Slot depth")} value={s.depth} min={5} max={56} onChange={(depth) => c.pick({ depth })} />
        <Readout label={t("深是宽的", "Depth ÷ width")} value={one(s.depth / s.w)} tone={s.depth > SLOT_RATIO * s.w ? "warning" : "success"} />
        {s.depth > SLOT_RATIO * s.w && (
          <Hint tone="warning">
            {t(
              `超过 ${SLOT_RATIO} 倍：要用加长刀，每次只能切薄薄一层。把槽开宽一点，或者从零件的另一面也切一半。`,
              `Past ${SLOT_RATIO} times: it takes an extra-long tool and very light cuts. Widen the slot, or cut half of it from the other side.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>普通立铣刀的切削刃长大约是直径的三到四倍，最顺手的切深是直径的两三倍。槽宽决定了刀最粗能用多粗，所以限制写成「深和宽的比例」，不是一个固定的深度。</p>
        <p>真要更深也做得到，只是要专门的刀，或者换更贵的机床。先问一句：这个深度是功能需要，还是顺手画出来的？</p>
      </>,
      <>
        <p>
          An ordinary end mill has cutting edges three to four times its diameter long, and is happiest cutting two to three diameters deep. The slot's width sets the thickest tool that fits, which is why the limit is a proportion, not a
          fixed depth.
        </p>
        <p>Deeper can be done, with special tools or a more expensive machine. Ask first: does the part need that depth, or did it just get drawn that way?</p>
      </>,
    ),
    task: { label: t("把槽拉到做不稳，再用改宽的办法救回来", "Push the slot too deep, then rescue it by widening"), done: (s) => s.brokeSlot && s.depth <= SLOT_RATIO * s.w },
  },
  {
    title: t("孔深和孔径的比例", "How deep for a hole's diameter"),
    label: t("孔深", "Hole depth"),
    say: t(
      "钻孔也一样看比例。孔深在直径的四倍以内最省事，十倍以内也常见，再深就要专门的深孔钻。孔径尽量用标准钻头的尺寸，孔底留着钻尖的锥形就好。",
      "Holes go by proportion too. Up to four diameters deep is easiest, up to ten is still common, and past that takes a special deep-hole drill. Use a standard drill size, and leave the cone the drill's point makes at the bottom.",
    ),
    show: ({ c, at }) => {
      at(0.3, () => c.to("hole", 50, 1600, 1))
      at(0.46, () => c.to("hole", 57, 900, 1))
      at(0.8, () => c.to("hole", 20, 1200, 1))
    },
    params: ({ s, c }) => {
      const k = s.hole / s.d
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("孔径", "Hole diameter")} value={s.d} min={3} max={12} step={0.5} onChange={(d) => c.pick({ d })} />
          <ParamSlider className="px-0" label={t("孔深", "Hole depth")} value={s.hole} min={5} max={56} onChange={(hole) => c.pick({ hole })} />
          <Readout label={t("深是直径的", "Depth ÷ diameter")} value={one(k)} tone={k <= HOLE_EASY ? "success" : k > HOLE_TYPICAL ? "warning" : undefined} />
          <Hint tone={k > HOLE_TYPICAL ? "warning" : undefined}>
            {k <= HOLE_EASY
              ? t("普通钻头一气呵成。", "An ordinary drill does it in one go.")
              : k <= HOLE_TYPICAL
                ? t("做得到，要边钻边退出来排屑，慢一些。", "It can be done, backing out now and then to clear the chips, so it's slower.")
                : t("钻头太长，容易钻偏，切屑也排不出来。能打通就打通，或者换大一号的孔。", "The drill is so long that it wanders, and chips can't get out. Go right through if you can, or use a bigger hole.")}
          </Hint>
        </>
      )
    },
    body: byLocale(
      <>
        <p>标准钻头 10 mm 以下每 0.1 mm 一档，10 mm 以上每 0.5 mm 一档。画一个 5.13 的孔，工厂得换铣刀慢慢绕着切，不如画 5.1。</p>
        <p>钻头的尖是锥形的，盲孔的底自然也是锥形。画成平底，就要再换一把刀去铲平。没有特别的需要，通孔比盲孔好：好排屑，好清洗，也好测量。</p>
      </>,
      <>
        <p>Standard drills come every 0.1 mm up to 10 mm and every 0.5 mm above. Draw a 5.13 hole and the shop has to circle it slowly with an end mill; draw 5.1 and it just drills.</p>
        <p>A drill's tip is a cone, so a blind hole ends in one. Draw a flat bottom and it takes another tool to square it off. Without a reason to stop, a through hole is better: chips fall out, and it's easy to clean and to measure.</p>
      </>,
    ),
    task: { label: t("看看多深才真的钻不动", "Find out how deep is really too deep"), done: (s) => s.brokeHole },
    terms: ["hole"],
  },
  {
    title: t("壁能做多薄", "How thin a wall can be"),
    label: t("壁厚", "Walls"),
    say: t(
      "壁太薄，刀一推它就让开，还会跟着抖，尺寸就做不准。金属件的壁，建议不薄于 0.8 mm；塑料软，又怕热，建议不薄于 1.5 mm。",
      "Too thin a wall gives way when the cutter pushes, and shakes along with it, so its size comes out wrong. In metal, keep walls to at least 0.8 mm; plastic is softer and minds the heat, so 1.5 mm.",
    ),
    show: ({ c, at }) => {
      at(0.06, () => c.to("wall", 0.4, 1700, 0.1))
      at(0.48, () => c.to("wall", 0.8, 900, 0.1))
      at(0.72, () => {
        c.show({ plastic: true })
        c.to("wall", 1.5, 1000, 0.1)
      })
    },
    params: ({ s, c }) => {
      const lim = wallLimits(s)
      return (
        <>
          <Segmented
            className="mt-2"
            size="sm"
            aria-label={t("材料", "Material")}
            value={s.plastic ? "plastic" : "metal"}
            onValueChange={(v) => c.pick({ plastic: v === "plastic" })}
            options={[
              { value: "metal", label: t("金属", "Metal") },
              { value: "plastic", label: t("塑料", "Plastic") },
            ]}
          />
          <ParamSlider className="mt-2 px-0" label={t("壁厚", "Wall thickness")} value={s.wall} min={0.3} max={4} step={0.1} onChange={(wall) => c.pick({ wall })} />
          <Readout label={t("建议不薄于", "Recommended at least")} value={lim.good} unit="mm" tone={s.wall >= lim.good ? "success" : undefined} />
          <Readout label={t("勉强能做到", "Just feasible")} value={lim.min} unit="mm" tone={s.wall < lim.min ? "warning" : undefined} />
          {s.wall < lim.good && (
            <Hint tone="warning">
              {s.wall < lim.min
                ? t("比勉强能做的还薄：壁被刀推弯，切出来厚薄不均，甚至破掉。", "Thinner than is feasible: the cutter bends the wall, and it comes out uneven or breaks through.")
                : t("能做，但每一刀都得很轻，先和工厂确认。", "It can be done, with very light cuts. Check with the shop first.")}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>高也要算进来。又高又窄的凸起同样会抖，高别超过宽的四倍；做不到，就加一条筋，或者让它靠着旁边的壁。</p>
        <p>孔和螺纹也别贴着边：孔边到外壁剩下的那一点，就是一道薄壁。</p>
      </>,
      <>
        <p>Height counts too. A tall, narrow boss shakes the same way: keep it under four times its width, or tie it to a wall or brace it with a rib.</p>
        <p>Keep holes and threads away from edges as well: what's left between a hole and the outside is a thin wall.</p>
      </>,
    ),
    task: { label: t("把壁调到顶不住", "Make the wall give way"), done: (s) => s.brokeWall },
  },
  {
    title: t("螺纹不是越长越牢", "A longer thread isn't a stronger one"),
    label: t("螺纹", "Threads"),
    say: t(
      "螺纹也不是越长越牢。咬合长度超过直径的一倍半，强度就不怎么涨了，三倍直径是上限。盲孔下面还要留一段光孔，不然丝锥顶到底，最后几圈攻不满。",
      "A longer thread isn't a stronger one. Past one and a half diameters of engagement, strength hardly grows; three diameters is the limit. Leave some plain hole below a blind thread, or the tap bottoms out and the last turns aren't full.",
    ),
    show: ({ c, at }) => {
      at(0.12, () => c.to("thread", 28, 1700, 1))
      at(0.5, () => c.to("thread", 14, 1000, 1))
      at(0.76, () => c.show({ relief: false }))
      at(0.93, () => c.show({ relief: true }))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("M6 螺纹长度", "M6 thread length")} value={s.thread} min={5} max={30} onChange={(thread) => c.pick({ thread })} />
        <Segmented
          size="sm"
          aria-label={t("螺纹下面", "Below the thread")}
          value={s.relief ? "plain" : "none"}
          onValueChange={(v) => c.pick({ relief: v === "plain" })}
          options={[
            { value: "plain", label: t(`留 ${PLAIN} mm 光孔`, `${PLAIN} mm plain`) },
            { value: "none", label: t("螺纹到底", "Thread to the bottom") },
          ]}
        />
        <div className="mt-2">
          <Readout label={t("长是直径的", "Length ÷ diameter")} value={one(s.thread / M)} tone={s.thread > THREAD_MAX || s.thread < THREAD_MIN ? "warning" : "success"} />
        </div>
        {s.thread > THREAD_MAX && <Hint tone="warning">{t("超过三倍直径：多出来的几圈几乎不受力，丝锥却更容易断在孔里。", "Past three diameters the extra turns carry almost nothing, and the tap is likelier to snap in the hole.")}</Hint>}
        {s.thread < THREAD_MIN && <Hint tone="warning">{t("不到一倍半直径：咬得太浅，先被拉坏的会是螺纹。", "Under one and a half diameters the grip is short, and the thread is what gives first.")}</Hint>}
      </>
    ),
    body: byLocale(
      <>
        <p>拧紧以后，力主要压在最上面几圈，越往下分到的越少，所以加长没有用。想更牢，换粗一号的螺钉；软材料里，镶一个钢丝螺套。</p>
        <p>螺纹尽量用 M6 或更大，再小就要用细丝锥，容易断。电子外壳里的 M3、M2.5 躲不开，长度就更要克制。</p>
      </>,
      <>
        <p>Once tightened, the load sits mostly on the first few turns, and each one below takes less, so extra length doesn't help. For more strength use a thicker screw; in soft material, add a wire thread insert.</p>
        <p>Use M6 or larger where you can: smaller ones need thin taps that break easily. Enclosures can't avoid M3 and M2.5, all the more reason to keep them short.</p>
      </>,
    ),
    terms: ["thread"],
  },
  {
    title: t("公差只标在要紧的地方", "Tight tolerances only where they matter"),
    label: t("公差", "Tolerance"),
    say: t(
      "公差越紧，切得越慢，还得一个个去量。没标的尺寸，工厂按默认公差做，多数地方够用。真正要标紧的，是装轴承、装轴销这些要配合的地方。全都标紧，只是多花钱。",
      "The tighter the tolerance, the slower the cut, and every one of them has to be measured. A size without one is made to the shop's default, which is good enough nearly everywhere. The ones to hold tight are fits: a bearing, a pin. Holding everything tight only costs more.",
    ),
    show: ({ c, at }) => {
      at(0.08, () => c.show({ tight: "all" }))
      at(0.32, () => c.show({ tight: "none" }))
      at(0.6, () => c.show({ tight: "fit" }))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented size="sm" aria-label={t("哪些尺寸标紧", "Which sizes to hold tight")} value={s.tight} onValueChange={(tight) => c.pick({ tight })} options={TIGHT} />
        <Readout label={t("要单独检验的尺寸", "Sizes to inspect one by one")} value={`${tightCount(s.tight)} / ${DIMS.length}`} tone={s.tight === "fit" ? "success" : "warning"} />
        {s.tight === "all" && <Hint tone="warning">{t("板的长宽差 0.1 mm，没有人看得出来，也不影响装配。标紧了，工厂照样要慢慢切、逐个量。", "Nobody notices a plate 0.1 mm longer, and nothing stops fitting. Hold it tight, and the shop still has to cut it slowly and measure it.")}</Hint>}
        {s.tight === "none" && <Hint tone="warning">{t("轴承和孔的松紧差百分之几毫米就不一样，默认公差管不住它。", "A few hundredths of a millimeter decide how a bearing sits, and the default tolerance is far wider than that.")}</Hint>}
      </div>
    ),
    body: byLocale(
      <>
        <p>
          默认是多少，每家不一样，下单前要看清。Hubs 不标公差时按 ±0.125 mm 做；国内图纸常写「未注公差按 GB/T 1804-m」，30 到 120 mm 之间的尺寸就是 ±0.3 mm。
        </p>
        <p>
          标公差的尺寸，尽量都从同一个基准量起。松紧配合怎么选，见<Link className="underline underline-offset-4 hover:text-foreground" to="/learn/lesson/tolerance-fits">尺寸公差与配合</Link>。
        </p>
      </>,
      <>
        <p>
          What the default is differs from shop to shop, so check before ordering. Hubs works to ±0.125 mm when nothing is stated; Chinese drawings often say “unstated tolerances to GB/T 1804-m”, which for sizes from 30 to 120 mm is ±0.3 mm.
        </p>
        <p>
          Measure the sizes you do hold tight from one datum. For choosing a loose or tight fit, see <Link className="underline underline-offset-4 hover:text-foreground" to="/learn/lesson/tolerance-fits">Tolerances and fits</Link>.
        </p>
      </>,
    ),
  },
  {
    title: t("刀纹和行距", "Tool marks and step-over"),
    label: t("表面", "Surface"),
    say: t(
      "曲面要用球头刀，一行一行扫过去，行与行之间会留下一道道小棱。行距减半，棱的高度只剩四分之一，走刀的行数却要翻倍。所以光洁的要求，也只写在看得见、要密封、要滑动的面上。",
      "A curved face is swept row by row with a ball-end cutter, and a small ridge is left between the rows. Halve the distance between them and the ridges are a quarter as high, but there are twice as many rows. So ask for a fine finish only on faces that show, seal or slide.",
    ),
    show: ({ c, at }) => {
      at(0.4, () => c.to("pitch", 3, 1100))
      at(0.6, () => c.to("pitch", 1.5, 1100))
    },
    params: ({ s, c }) => {
      const h = ridge(s.pitch) * 1000
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("行距", "Step-over")} value={s.pitch} min={0.5} max={8} step={0.5} onChange={(pitch) => c.pick({ pitch })} hint={t("球头刀直径 10 mm，画面按真实比例。", "A ball-end cutter 10 mm across, drawn to scale.")} />
          <Readout label={t("棱有多高", "Ridge height")} value={h >= 100 ? Math.round(h) : one(h)} unit="µm" />
          <Readout label={t("要走几行", "Rows")} value={passes(s.pitch)} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>图纸上常用 Ra 表示表面有多粗糙，单位是微米，数字越小越光。铣出来不另外处理，一般是 Ra 3.2；再光就要多走精加工的刀，或者磨、抛。各家加价差别很大，要问价才知道。</p>
        <p>平面用平头刀，一刀就很平，不受行距限制。所以能用平面和斜面解决的外形，别顺手做成自由曲面。</p>
      </>,
      <>
        <p>
          Drawings give roughness as Ra, in micrometers: the smaller, the smoother. As milled, without further work, it is usually Ra 3.2; smoother takes finishing passes, or grinding and polishing. What shops charge for that varies widely, so
          ask for a quote.
        </p>
        <p>A flat face is cut flat by a flat end mill, whatever the step-over. So where planes and slopes will do, don't reach for a free-form surface.</p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("行距从 4 mm 减到 1 mm，棱的高度大约变成原来的几分之几？", "Cut the step-over from 4 mm to 1 mm. The ridges become about what fraction of their height?")}
        options={byLocale(["四分之一", "八分之一", "十六分之一"], ["A quarter", "An eighth", "A sixteenth"])}
        answer={2}
        explain={t("棱高大约和行距的平方成正比：行距是原来的四分之一，高度是十六分之一，行数是四倍。", "Ridge height goes roughly with the square of the step-over: a quarter of the distance, a sixteenth of the height, four times the rows.")}
        onReveal={() => c.pick({ pitch: 1 })}
      />
    ),
  },
  {
    title: t("同一个零件，改图前后", "One part, redrawn"),
    label: t("改图", "Redraw"),
    say: t(
      "把规则合起来，看上一节的零件。原来的画法：三次装夹，内角 R2，所有尺寸都标紧。改过以后：一次装夹，内角 R7，只有要配合的尺寸标紧。功能没变，做起来省了一大截。",
      "Put the rules together on the last lesson's part. As first drawn: three setups, R2 inside corners, every size held tight. Redrawn: one setup, R7 corners, and only the fits held tight. It does the same job, for much less work.",
    ),
    show: ({ c, at }) => at(0.5, () => c.show({ after: true })),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented
          size="sm"
          aria-label={t("画法", "Drawing")}
          value={s.after ? "after" : "before"}
          onValueChange={(v) => c.pick({ after: v === "after" })}
          options={[
            { value: "before", label: t("原来的", "Before") },
            { value: "after", label: t("改过的", "After") },
          ]}
        />
        <div>
          <Readout label={t("装夹", "Setups")} value={s.after ? 1 : 3} tone={s.after ? "success" : "warning"} />
          <Readout label={t("型腔内角", "Pocket corners")} value={s.after ? "R7" : "R2"} tone={s.after ? "success" : "warning"} />
          <Readout label={t(`腔深 ${DEPTH}，至少要`, `${DEPTH} deep needs at least`)} value={`R${ruleRadius(DEPTH)}`} />
        </div>
      </div>
    ),
    body: byLocale(
      <>
        <p>编程、装夹、对刀，这些准备只做一次，摊到每一件上。Hubs 的说法是，从 1 件加到 5 件，单价大约能减半。样件贵，很正常。</p>
        <p>材料也算在工时里：不锈钢比铝难切，至少要花一倍的时间。没有特别要求，样件先用 6061 铝。</p>
        <p>
          要不要用 CNC、做多少件换别的工艺更划算，见<Link className="underline underline-offset-4 hover:text-foreground" to="/learn/lesson/process-cost">按数量选工艺</Link>。
        </p>
      </>,
      <>
        <p>Programming, clamping and setting tools are done once and shared by every part. Hubs puts it this way: going from one part to five roughly halves the unit price. A single prototype is expensive, and that's normal.</p>
        <p>Material counts in hours too: stainless steel is harder to cut than aluminum and takes at least twice as long. Without a reason not to, prototype in 6061 aluminum.</p>
        <p>
          Whether to use CNC at all, and at what quantity another process wins: see <Link className="underline underline-offset-4 hover:text-foreground" to="/learn/lesson/process-cost">Choosing a process</Link>.
        </p>
      </>,
    ),
  },
]

const IDEA: Idea = byLocale(
  {
    order: [
      "先把装夹次数和内角半径定好（上一节），再看比例",
      "型腔和槽：深不超过宽的四倍；孔：深不超过直径的四倍，最多十倍，孔径取标准钻头",
      "壁厚：金属不薄于 0.8 mm，塑料不薄于 1.5 mm；高凸台不超过宽的四倍",
      "螺纹长度在直径的一倍半到三倍之间，盲孔下面留一倍半直径的光孔",
      "最后标公差和表面：只标要配合、要密封、要滑动、看得见的地方，其余写一句「未注公差按……」",
    ],
    prompt:
      "建一块要用 CNC 铣的铝制轴承座板：90 × 60 × 16，Z 朝上，中心在原点，四个竖边倒圆 R6。中间从顶面开一个直径 26、深 7 的轴承孔，里面再打直径 18 的通孔。四角各一个直径 5.5 的通孔，孔距 70 × 42，对称布置。全部特征从顶面加工，一次装夹。检查这几条并把结果列给我：每个孔的深度不超过直径的四倍，最薄的壁不小于 0.8 mm，没有尖的竖直内角。公差只标轴承孔直径，按轴承厂给的配合来；其余尺寸不标，在技术要求里写未注公差按 GB/T 1804-m。",
    check: [
      "让它列一张表：每个型腔和孔的深、宽、比例，超过四倍的说明理由",
      "最薄的地方在哪、有多薄；孔到边的那一点也算",
      "公差标了几处，每一处都说得出为什么；说不出来的删掉",
      "盲孔螺纹下面有没有留光孔，螺纹有没有画到底",
      "这些数字是常见加工厂的经验值，不同的厂不一样，下单前拿图去问",
    ],
  },
  {
    order: [
      "Settle the setups and the inside radius first (the last lesson), then look at the proportions",
      "Pockets and slots no deeper than four times their width; holes no deeper than four diameters, ten at most, in standard drill sizes",
      "Walls at least 0.8 mm in metal and 1.5 mm in plastic; tall bosses no more than four times their width",
      "Threads between one and a half and three diameters long, with one and a half diameters of plain hole below a blind one",
      "Tolerances and finish last: only on what fits, seals, slides or shows, and one note for the rest, “unstated tolerances to …”",
    ],
    prompt:
      "Build an aluminum bearing plate to be CNC milled: 90 × 60 × 16, Z up, centered on the origin, its four upright edges filleted R6. From the top, cut a bearing bore 26 in diameter and 7 deep in the middle, with an 18 through hole inside it. Add a 5.5 through hole at each corner, on a 70 × 42 pattern, symmetric. Every feature is cut from the top, in one setup. Check these and list the results: every hole no deeper than four times its diameter, the thinnest wall at least 0.8 mm, no sharp upright inside corners. Put a tolerance only on the bore's diameter, following the bearing maker's fit; leave the other sizes without one, and add a general note that unstated tolerances follow ISO 2768-m.",
    check: [
      "Have it make a table: every pocket and hole, its depth, its width and the ratio, with a reason for any past four",
      "Where the thinnest place is, and how thin; what's left between a hole and an edge counts",
      "How many sizes carry a tolerance, and why each one does; drop those without a reason",
      "Is there plain hole left below blind threads, or is the thread drawn to the bottom?",
      "These are common shops' rules of thumb and vary from one to another: ask with the drawing before ordering",
    ],
  },
)

const lesson: LessonDef<RulesState, RulesScene> = {
  id: "cnc-rules-cost",
  codes: ["4.2.3", "4.2.4"],
  title: t("CNC 的比例、公差与成本", "CNC proportions, tolerances and cost"),
  create: (v, emit) => new RulesScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["深和宽、深和直径都有比例：四倍以内最省事", "壁别太薄，螺纹别太长：超过三倍直径的螺纹只是白做", "公差和光洁度只写在要配合、要密封、看得见的地方"],
    ["Depth goes with width, and with diameter: within four times is easiest", "Not too thin a wall, not too long a thread: past three diameters the thread is wasted", "Ask for tight tolerances and fine finishes only on what fits, seals or shows"],
  ),
  next: { to: "/learn/lesson/sheet-metal-bend", label: t("钣金：折弯与展开", "Sheet metal: bends and flat patterns"), text: t("换一种工艺：不再切料，而是把一张板折成形。", "Another process: instead of cutting stock away, fold a sheet into shape.") },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      {s.step <= 3 && <SceneChip>{t("剖开看", "Cut open")}</SceneChip>}
      {s.step === 2 && <SceneChip>{s.plastic ? t("塑料", "Plastic") : t("金属", "Metal")}</SceneChip>}
      {s.step === 5 && <SceneChip>{t(`行距 ${s.pitch}`, `Step ${s.pitch}`)}</SceneChip>}
      {s.step === 6 && <SceneChip tone={s.after ? "primary" : undefined}>{s.after ? t("改过的", "After") : t("原来的", "Before")}</SceneChip>}
    </div>
  ),
}

export default lesson
