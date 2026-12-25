import { Link } from "react-router"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { COUPON, fitOf, LINE, MOVES, PIN_SOLID, pinStrength, printed, SCREW, SHRINK, smallestFree, wallLines } from "./print-details.part"
import { DetailScene, K, type DetailState } from "./print-details.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 4.1.3 · 4.1.4 「打印：壁厚、细节和配合间隙」: walls as whole lines → thin pins → holes that come out small → a skin
 * across a counterbore → the gap per side → printed in place → the first layer → print a test piece. Played step
 * by step (docs/dev/lesson-authoring.md).
 *
 * Sources, read December 2026. Lines of about 0.45 mm (0.9, 1.35, 1.8), accuracy of 0.2, moving parts from 0.3 mm:
 * help.prusa3d.com/article/modeling-with-3d-printing-in-mind_164135. Pins under 5 mm printed as walls only, holes
 * undersized with no fixed correction, drill for a critical size: hubs.com/knowledge-base/how-design-parts-fdm-3d-printing.
 * Hinges fusing, the first layer, no supports in the gap: loftsmith.com/guides/print-in-place-hinge.
 */
const cls = "underline underline-offset-4 hover:text-foreground"
const FITS = { stuck: t("放不进去", "won't go in"), tight: t("压得进，不能动", "presses in, stays put"), free: t("滑得动", "slides"), loose: t("晃", "wobbles") }

const STEPS: StepDef<DetailState, DetailScene>[] = [
  {
    title: t("墙是一条条线铺出来的", "A wall is laid in lines"),
    label: t("壁厚", "Walls"),
    say: t(
      "FDM 的墙，是一条条塑料线挨着铺出来的。0.4 的喷嘴，一条线大约宽 0.45 mm。壁厚最好是线宽的整数倍：0.9 是两条，1.8 是四条。比一条还窄的，切片软件会直接跳过。",
      "An FDM wall is laid down in lines of plastic, side by side. From a 0.4 nozzle, one line is about 0.45 mm wide. Make walls a whole number of lines: 0.9 is two, 1.8 is four. Anything narrower than one, the slicer simply skips.",
    ),
    show: ({ c, at }) => {
      at(0.42, () => c.to("wall", 0.9, 1300))
      at(0.74, () => c.to("wall", 0.35, 1000))
      at(0.94, () => c.to("wall", 1.8, 500))
    },
    params: ({ s, c }) => {
      const { n, slit } = wallLines(s.wall)
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("壁厚", "Wall thickness")} value={Math.round(s.wall * 100) / 100} min={0.2} max={2.4} step={0.05} onChange={(wall) => c.pick({ wall })} />
          <Readout label={t("铺得下几条线", "Lines that fit")} value={n} tone={n === 0 ? "warning" : undefined} />
          <Readout label={t("中间空出", "Left empty")} value={n ? slit.toFixed(2) : "—"} unit="mm" tone={slit > 0.12 ? "warning" : "success"} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>不是整数倍也能打：现在的切片软件会把线调宽、调窄去凑，只是凑出来的地方更容易薄厚不匀。把壁厚定成 0.9、1.35、1.8，就不用它去凑。</p>
        <p>外壳一般从两条线，也就是 0.9 mm 起步；要受力，或者要装螺丝，就用三四条。</p>
      </>,
      <>
        <p>Other thicknesses print too: slicers now widen and narrow lines to make up the difference, but those places come out less even. Choose 0.9, 1.35 or 1.8, and there is nothing to make up.</p>
        <p>For a case, start from two lines, 0.9 mm; use three or four where it carries load or takes a screw.</p>
      </>,
    ),
    task: { label: t("把墙调到打不出来", "Make the wall too thin to print"), done: (s) => s.thinned },
  },
  {
    title: t("细柱子一推就断", "Thin pins snap"),
    label: t("细柱子", "Pins"),
    say: t(
      "细柱子最容易断。直径 5 mm 以下，里面往往只有一圈圈外壁，没有填充，一推就沿着某一层断开。能加粗就加粗；加不了，就留一个孔，插一根买来的金属销。",
      "Thin pins break most easily. Under 5 mm across, there is often nothing inside but rings of wall, no infill, and a push snaps them along a layer. Make them thicker if you can. If you can't, leave a hole and put in a metal pin from the shop.",
    ),
    show: ({ c, at }) => {
      at(0.12, () => c.to("pin", 3, 700, 0.5))
      at(0.34, () => c.shoveIt(1500))
      at(0.68, () => {
        c.change({ shove: 0 })
        c.to("pin", 7, 700, 0.5)
      })
      at(0.8, () => c.shoveIt(1200))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("柱子直径", "Pin diameter")} value={s.pin} min={2} max={8} step={0.5} onChange={(pin) => c.pick({ pin })} />
        <Readout label={t("抗弯强度（和 5 mm 比）", "Bending strength (vs. 5 mm)")} value={`${Math.round(pinStrength(s.pin) * 100)}%`} tone={s.pin < PIN_SOLID ? "warning" : "success"} />
      </>
    ),
    body: byLocale(
      <>
        <p>抗弯的本事和直径的三次方成正比：5 mm 减到 2.5 mm，只剩八分之一。竖着打的柱子还要再打折扣，因为一推，正好把层与层掰开。</p>
        <p>
          根部加一圈小圆角，断的机会少很多。能躺着打就躺着打，让层线顺着柱子走，这一点<Link className={cls} to="/learn/lesson/print-overhang">上一节</Link>讲过。
        </p>
      </>,
      <>
        <p>Resistance to bending goes with the cube of the diameter: from 5 mm to 2.5, an eighth is left. An upright pin loses more still, since a push pries its layers apart.</p>
        <p>
          A small fillet at the foot helps a great deal. Print it lying down if you can, so the layers run along it: see <Link className={cls} to="/learn/lesson/print-overhang">the previous lesson</Link>.
        </p>
      </>,
    ),
    terms: ["fillet"],
  },
  {
    title: t("孔会变小", "Holes come out small"),
    label: t("小孔", "Holes"),
    say: t(
      "孔打出来，常常比画的小一点，越小的孔越明显。画 3 mm 的孔，M3 螺钉多半进不去。要么画大零点几毫米，要么画小一点，打完再用钻头扩到准。",
      "Holes tend to print a little smaller than drawn, small ones most of all. Draw a 3 mm hole, and an M3 screw probably won't go in. Either draw it a few tenths larger, or draw it smaller and drill it to size afterwards.",
    ),
    show: ({ c, at }) => {
      at(0.2, () => c.insert(1300))
      at(0.6, () => c.to("hole", 3.4, 700, 0.1))
      at(0.74, () => c.insert(1300))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("画的孔径", "Hole as drawn")} value={Math.round(s.hole * 10) / 10} min={2.6} max={4} step={0.1} onChange={(hole) => c.pick({ hole })} />
        <Readout label={t("打出来大约", "Printed, about")} value={printed(s.hole).toFixed(1)} unit="mm" tone={printed(s.hole) < SCREW ? "warning" : "success"} />
        <Readout label={t("M3 螺钉", "M3 screw")} value={SCREW} unit="mm" />
      </>
    ),
    body: byLocale(
      <>
        <p>这里按小 {SHRINK} mm 画，是举例。Hubs 的指南说得很直白：小多少没有固定的数，看打印机、材料、孔的大小。所以要准的孔，都是画小再钻。</p>
        <p>横着的孔还有另一个问题：顶上那段悬空，会塌下来一点。把顶部改成尖的，像一滴水，就不用撑了。</p>
      </>,
      <>
        <p>The {SHRINK} mm here is only an example. Hubs' guide is blunt about it: there is no fixed figure, since it depends on the printer, the material and the size of the hole. That's why holes that matter are drawn small and drilled.</p>
        <p>A horizontal hole has another problem: its roof hangs in the air and sags a little. Give it a pointed top, like a teardrop, and it needs no support.</p>
      </>,
    ),
    terms: ["hole"],
  },
  {
    title: t("朝下的沉头孔：借一层薄膜", "A counterbore facing down: borrow a skin"),
    label: t("桥接", "Bridging"),
    say: t(
      "两头有支点的短距离，可以桥接过去。朝下的沉头孔，麻烦在小孔那一圈：它悬在空中，没有支点。办法是先让一层薄膜，整个搭过去，打完再用钻头捅开。",
      "A short span held at both ends can be bridged. With a counterbore facing down, the trouble is the rim of the small hole: it hangs in the air with nothing to rest on. So let one thin skin bridge all the way across, and drill it open after printing.",
    ),
    show: ({ c, at }) => at(0.66, () => c.change({ membrane: true })),
    params: ({ s, c }) => (
      <Segmented
        className="mt-2"
        size="sm"
        aria-label={t("沉头孔的顶", "The counterbore's ceiling")}
        value={s.membrane ? "skin" : "open"}
        onValueChange={(v) => c.pick({ membrane: v === "skin" })}
        options={[
          { value: "open", label: t("直接打", "As it is") },
          { value: "skin", label: t("加一层薄膜", "With a skin") },
        ]}
      />
    ),
    body: byLocale(
      <>
        <p>薄膜厚一两层就够，也就是 0.2 到 0.4 mm。它不属于最后的零件，在模型里单独做成一个特征，名字写清楚，免得别人当成画错了删掉。</p>
        <p>更省事的办法，是把零件翻过来打，让沉头朝上。翻不了，再用薄膜。</p>
      </>,
      <>
        <p>One or two layers are enough, 0.2 to 0.4 mm. The skin isn't part of the finished piece, so make it a feature of its own with a clear name, or someone will take it for a mistake and delete it.</p>
        <p>Simpler still, turn the part over so the counterbore faces up. Use the skin when you can't.</p>
      </>,
    ),
  },
  {
    title: t("间隙留在每一边", "The gap goes on every side"),
    label: t("配合间隙", "Clearance"),
    say: t(
      "两个分开打的零件要装到一起，每一边都得留间隙。留 0.1，放不进去；0.2，要用力压；0.3 到 0.5，能进能出。记住说的是每一边，直径上差的，要再乘二。",
      "Two parts printed separately need a gap on every side to go together. With 0.1, it won't go in; with 0.2, it has to be pressed; from 0.3 to 0.5, it goes in and out. Remember that's for each side: on the diameter, it's twice that.",
    ),
    show: ({ c, at }) => {
      at(0.24, () => c.insert(900))
      at(0.42, () => {
        c.change({ gap: 0.2 })
        c.insert(900)
      })
      at(0.58, () => {
        c.change({ gap: 0.4 })
        c.insert(1100)
      })
    },
    params: ({ s, c }) => {
      const how = fitOf(s.gap)
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("每边的间隙", "Gap per side")} value={Math.round(s.gap * 100) / 100} min={0} max={0.7} step={0.05} onChange={(gap) => c.pick({ gap })} />
          <Readout label={t("孔 Ø10，柱子画", "Hole Ø10, peg drawn")} value={`Ø${(10 - 2 * s.gap).toFixed(1)}`} />
          <Readout label={t("装起来", "Fit")} value={FITS[how]} tone={how === "free" ? "success" : "warning"} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>这几个数按调好的 FDM 打印机、0.4 喷嘴来说。Prusa 给自家机器的说法是，尺寸准到 0.2 mm 以内，会动的配合从 0.3 mm 起。树脂打印和工业设备可以留得更小。</p>
        <p>间隙留在哪个零件上？定一个规矩：孔按标准尺寸画，间隙都从轴这边减。规矩不统一，两边各留一次，装起来就松了。做成一个参数，全部配合一起调。</p>
      </>,
      <>
        <p>These figures are for a tuned FDM printer with a 0.4 nozzle. Prusa says of its own machines that sizes are true to within 0.2 mm, and that moving fits start at 0.3 mm. Resin and industrial printers can go smaller.</p>
        <p>Which part gives up the gap? Make a rule: draw holes at the nominal size and take the gap off the shaft. Without one, both sides leave a gap and the fit is loose. Make it a parameter, and tune every fit at once.</p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("孔 Ø10，想每边留 0.3，柱子该画多大？", "The hole is Ø10 and you want 0.3 on each side. How big is the peg?")}
        options={["Ø9.7", "Ø9.4", "Ø10.3"]}
        answer={1}
        explain={t("每边 0.3，直径上就差 0.6。画成 9.7，每边只有 0.15，压都难压进去。", "0.3 on each side is 0.6 on the diameter. At 9.7 there is only 0.15 a side, and it will hardly press in.")}
        onReveal={() => c.pick({ gap: 0.3 })}
      />
    ),
  },
  {
    title: t("铰链连着轴一起打出来", "A hinge printed in one piece"),
    label: t("一体打印", "In place"),
    say: t(
      "铰链可以连着轴一起打出来，取下来就能转。关键是中间那道缝：Prusa 建议，会动的地方从 0.3 mm 起。再小，两边的塑料就粘住了，一掰就断。缝里也别加支撑，拆不出来。",
      "A hinge can be printed with its pin in place and turn as soon as it's off the plate. It all depends on the gap: Prusa suggests starting at 0.3 mm for parts that move. Smaller, and the two sides fuse; force it and it breaks. No supports in the gap either: you'd never get them out.",
    ),
    show: ({ c, at }) => {
      at(0.14, () => c.swing(100, 1600))
      at(0.4, () => c.swing(0, 600))
      at(0.58, () => c.to("hingeGap", 0.15, 700))
      at(0.88, () => c.to("hingeGap", 0.4, 500))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("轴和孔的缝", "Gap round the pin")} value={Math.round(s.hingeGap * 100) / 100} min={0.1} max={0.6} step={0.05} onChange={(hingeGap) => c.pick({ hingeGap })} />
        <ParamSlider className="px-0" label={t("转动", "Turn")} unit="°" value={Math.round(s.angle)} min={0} max={150} onChange={(angle) => c.pick({ angle })} />
        {s.hingeGap < MOVES - 1e-6 && <Hint tone="warning">{t("缝比 0.3 小：两边挤出来的塑料碰到一起，冷下来就成了一块。", "The gap is under 0.3: plastic from both sides touches and cools into one piece.")}</Hint>}
      </>
    ),
    body: byLocale(
      <>
        <p>轴躺着打，和平台平行，像门上的铰链放倒：层线顺着轴走，不容易断。轴的下面是悬空的，把截面改成菱形或者水滴形，就不会垂到缝里去。</p>
        <p>打完先轻轻来回掰几次，把零星粘住的地方掰开。要很大的力才动，就别硬掰，缝加大 0.05 重打。</p>
      </>,
      <>
        <p>Print the pin lying down, parallel to the plate, like a door hinge on its side: the layers run along it and it's hard to break. Its underside hangs in the air, so give it a diamond or teardrop section to keep it from drooping into the gap.</p>
        <p>Work it gently back and forth first to break the odd strand. If it takes real force, stop: open the gap by 0.05 and print again.</p>
      </>,
    ),
    task: { label: t("把缝调小，看它粘死", "Close the gap until it fuses"), done: (s) => s.fused },
  },
  {
    title: t("缝够了还粘，查第一层", "Still fused? Look at the first layer"),
    label: t("第一层", "First layer"),
    say: t(
      "缝留够了还是粘，多半是第一层的事。第一层会被压扁，往两边摊开，底边的缝先粘到一起。把底边倒一个小角，或者让会动的那件离开平台一点，就躲过去了。",
      "The gap was wide enough and it still fused? That's usually the first layer. It gets squashed and spreads out, and the gap closes at the bottom. Put a small chamfer along the bottom edges, or lift the moving part a little off the plate, and you avoid it.",
    ),
    show: ({ c, at }) => at(0.64, () => c.change({ chamfer: true })),
    params: ({ s, c }) => (
      <Segmented
        className="mt-2"
        size="sm"
        aria-label={t("底边", "Bottom edge")}
        value={s.chamfer ? "chamfer" : "square"}
        onValueChange={(v) => c.pick({ chamfer: v === "chamfer" })}
        options={[
          { value: "square", label: t("直角", "Square") },
          { value: "chamfer", label: t("倒角 0.4", "0.4 chamfer") },
        ]}
      />
    ),
    body: byLocale(
      <>
        <p>它有个外号叫「象脚」。为了粘牢平台，第一层故意压得很低，所以零件最底下那一圈，总比上面宽一点。分开打的零件也会中招：底边鼓出来，插不进槽里。</p>
        <p>切片软件里有「象脚补偿」，能把第一层收窄一点。两样都用上最稳，因为别人打你的模型时，未必开了补偿。</p>
      </>,
      <>
        <p>It's nicknamed elephant's foot. To stick to the plate, the first layer is pressed down on purpose, so the very bottom of a part is always a little wider. Parts printed separately suffer too: the bulge won't go into a slot.</p>
        <p>Slicers have an elephant's foot compensation that narrows the first layer. Do both: someone else printing your model may not have it on.</p>
      </>,
    ),
    terms: ["chamfer"],
  },
  {
    title: t("打一块样块，找到自己的数", "Print a test piece and find your own number"),
    label: t("样块", "Test piece"),
    say: t(
      "最后，别只信别人给的数。每台机器、每卷材料都不一样。先打一块小样块，上面有六种间隙，看从哪一格开始转得动。那个数，才是你的。",
      "Last, don't rely only on other people's numbers. Every machine and every roll of filament is different. Print a small test piece with six gaps first, and see from which one the pegs turn. That number is yours.",
    ),
    show: ({ c, at }) => {
      at(0.3, () => c.to("eats", 0.12, 1000))
      at(0.56, () => c.to("eats", 0.42, 1300))
      at(0.86, () => c.to("eats", 0.25, 700))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("这台机器会吃掉的间隙", "Gap this printer eats up")} value={Math.round(s.eats * 100) / 100} min={0.05} max={0.55} step={0.05} onChange={(eats) => c.pick({ eats })} />
        <Readout label={t("能动的", "Free")} value={`${COUPON.filter((g) => g > s.eats + 1e-9).length} / ${COUPON.length}`} />
        <Readout label={t("你该用的间隙", "The gap to use")} value={smallestFree(s.eats)?.toFixed(1) ?? "—"} unit="mm" tone="primary" />
      </>
    ),
    body: byLocale(
      <>
        <p>
          把量到的数写进模型的参数里，以后所有配合都用它。换了材料、换了喷嘴，再打一次。Turnery 的模板里有一块现成的<Link className={cls} to="/templates">配合测试件</Link>，可以直接拿来改。
        </p>
        <p>样块要和真零件同样的方向、同样的设置来打。竖着的孔合适，横过来未必合适。</p>
      </>,
      <>
        <p>
          Put the number you find into the model as a parameter and use it for every fit. Change the filament or the nozzle, and print it again. Turnery's templates include a ready-made <Link className={cls} to="/templates">fit test piece</Link> to start from.
        </p>
        <p>Print it the same way up and with the same settings as the real part. A gap that works in an upright hole may not in a horizontal one.</p>
      </>,
    ),
  },
]

const IDEA: Idea = byLocale(
  {
    order: [
      "壁厚定成线宽的整数倍：0.4 喷嘴用 0.9、1.35、1.8",
      "细柱子先想能不能加粗到 5 mm，不行就留孔插金属销",
      "要准的孔画小一点，打完再钻；朝下的沉头孔加一层薄膜，或者把零件翻过来",
      "间隙做成一个参数，从轴这边减：会动的每边 0.3 mm 起",
      "一体打印的活动件：缝里不加支撑，底边倒小角；先打样块，再打正式的",
    ],
    prompt:
      "建一个用 FDM 打印的带盖小盒，铰链和盒子一次打出来，不用装配。0.4 喷嘴。盒子 60 × 40 × 20，盖子 60 × 40 × 6，打开平摊在平台上打印，铰链在两者中间，轴和平台平行。壁厚 1.8。把间隙做成参数 gap，默认 0.4：轴和孔之间、相邻两节铰链之间，每边都是 gap。铰链外径 8，轴直径 3，轴的下半截做成 45° 的尖底，不能有需要支撑的面。所有贴着平台、又挨着活动缝的底边，倒角 0.4。建完检查：最薄的壁、最小的缝在哪里、多大；有没有超过 45° 的悬垂；整个模型是几个分开的实体（应该是两个）。",
    check: [
      "壁厚是不是线宽的整数倍，最薄的地方在哪",
      "它说的间隙，是每边的，还是直径上的，让它说清楚",
      "盒子和盖子是不是两个分开的实体；算成一个，就是有地方连着了",
      "缝里有没有悬空的面会垂下来，切片预览里缝有没有被支撑填上",
      "这些数是起点，先打样块；材料和机器不同，gap 要跟着改",
    ],
  },
  {
    order: [
      "Make walls a whole number of lines: 0.9, 1.35 or 1.8 for a 0.4 nozzle",
      "Can a thin pin be 5 mm? If not, leave a hole for a metal one",
      "Draw critical holes small and drill them; for a counterbore facing down, add a skin or turn the part over",
      "Make the gap one parameter, taken off the shaft: from 0.3 mm a side where things move",
      "For parts printed in place, no supports in the gap and a small chamfer along the bottom; print a test piece first",
    ],
    prompt:
      "Build a small lidded box for FDM printing, with the hinge printed in place and nothing to assemble. 0.4 nozzle. The box is 60 × 40 × 20 and the lid 60 × 40 × 6, printed open and flat on the plate with the hinge between them, its pin parallel to the plate. Walls are 1.8. Make the clearance a parameter, gap, 0.4 by default: it applies on each side between pin and bore, and between neighboring knuckles. The hinge is 8 across with a 3 mm pin whose lower half comes to a 45° point, and no face may need support. Chamfer 0.4 along every bottom edge that sits on the plate beside a moving gap. Then check: where the thinnest wall and the smallest gap are, and how big; whether anything overhangs past 45°; and how many separate solids the model has (it should be two).",
    check: [
      "Are the walls a whole number of lines, and where is the thinnest place?",
      "Is the gap it reports per side or on the diameter? Have it say",
      "Are the box and the lid two separate solids? One means they touch somewhere",
      "Could any hanging face droop into the gap, and does the slicer's preview fill the gap with support?",
      "These numbers are a start: print a test piece, and change gap for your material and machine",
    ],
  },
)

const lesson: LessonDef<DetailState, DetailScene> = {
  id: "print-details",
  codes: ["4.1.3", "4.1.4"],
  title: t("壁厚、细节与配合间隙", "Walls, fine detail and clearances"),
  create: (v, emit) => new DetailScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [`壁厚取线宽的整数倍；细于 ${LINE} mm 的打不出来，细于 ${PIN_SOLID} mm 的柱子容易断`, "孔会变小，要准就画小再钻；朝下的沉头孔借一层薄膜", "间隙说的是每一边：会动的从 0.3 mm 起，最后以自己打的样块为准"],
    [`Make walls whole lines; under ${LINE} mm nothing prints, and pins under ${PIN_SOLID} mm snap easily`, "Holes come out small: draw them small and drill; bridge a counterbore that faces down with a skin", "A gap is per side: from 0.3 mm where things move, and your own test piece has the last word"],
  ),
  next: { to: "/learn/lesson/cnc-tool-access", label: t("刀具够不够得着", "Can the cutter get there?"), text: t("换成 CNC，要担心的就不一样了。", "With CNC there are different things to worry about.") },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      {K[s.step] > 1 && <SceneChip>{t(`放大 ${K[s.step]} 倍`, `Enlarged ${K[s.step]}×`)}</SceneChip>}
      {(s.step === 3 || s.step === 4) && <SceneChip>{t("剖开看", "Cut open")}</SceneChip>}
    </div>
  ),
}

export default lesson
