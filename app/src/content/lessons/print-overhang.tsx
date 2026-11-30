import { cn } from "@/lib/utils"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { BRIDGE, LIMIT, UPRIGHT_AREA } from "./print-overhang.part"
import {
  areaOf,
  bridgeTooLong,
  FULL,
  LAYER,
  LEDGE_Z,
  loadAcrossOf,
  PRESETS,
  presetOf,
  PrintScene,
  pullAcross,
  slopeTooFlat,
  tooMuchSupport,
  type PresetId,
  type PrintState,
} from "./print-overhang.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 4.1.1 · 4.1.2 「3D 打印：悬垂与摆放方向」: layers → the overhang angle → bridging → orientation →
 * layer strength → designing the supports out. Played step by step (docs/specs/2026-11-30-lesson-playback.md):
 * each step acts out its change on the T bracket, and each has a value that fails when pushed too far
 * (the first layer of the left arm in the air, a slope past 45°, a bridge past 10 mm, an orientation that
 * needs several times the support, a pull across the layers, a chamfer still too flat). 45° and 10 mm are
 * FDM rules of thumb and the lesson says so.
 */
function strengthOf(s: PrintState) {
  const k = loadAcrossOf(s)
  if (k > 0.7) return { text: t("拉力跨过层线：最弱", "Pull across the layer lines: weakest"), tone: "warning" as const }
  if (k < 0.3) return { text: t("拉力沿着层线：最强", "Pull along the layer lines: strongest"), tone: "success" as const }
  return { text: t("斜着跨层：居中", "Across the layers at an angle: in between"), tone: undefined }
}

function Legend() {
  return (
    <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      <span className="size-3 rounded-xs bg-scene-modified" />
      <span>{t("超过阈值：需要支撑", "Over the threshold: needs support")}</span>
      <span className="size-3 rounded-xs bg-scene-modified/40" />
      <span>{t("接近阈值：还能打，表面会差一些", "Near the threshold: still prints, with a rougher surface")}</span>
      <span className="h-px w-3 bg-muted-foreground" />
      <span>{t("竖线：支撑会长在这里（示意）", "Vertical lines: where supports would go (schematic)")}</span>
    </div>
  )
}

function AreaReadout({ s }: { s: PrintState }) {
  const a = areaOf(s)
  return (
    <div className="mt-3">
      <Readout label={t("需要支撑的面积", "Area needing support")} value={a} unit="mm²" tone={a === 0 ? "success" : "warning"} />
    </div>
  )
}

const PRESET_OPTIONS: { value: PresetId; label: string }[] = [
  { value: "upright", label: t("立放", "Upright") },
  { value: "flipped", label: t("倒放", "Upside down") },
  { value: "side", label: t("侧放", "On its side") },
]

const STEPS: StepDef<PrintState, PrintScene>[] = [
  {
    title: t("一层一层堆上去", "Built up layer by layer"),
    label: t("逐层堆积", "Layers"),
    say: t(
      "FDM 打印机把熔化的塑料一层层堆上去。每一层都得落在东西上：平台、上一层，或者支撑。打到左边横梁这一层，下面是空的，挤出来的线会垂下去。",
      "An FDM printer builds molten plastic up one layer at a time. Every layer has to land on something: the build plate, the layer below, or supports. At the left arm's first layer there's nothing underneath, and the extruded lines sag.",
    ),
    // The stem goes up while the rule is said; the left arm's first layer is reached on 「打到左边横梁这一层」.
    show: ({ c, at }) => {
      at(0.06, () => c.printTo(34, 6000))
      at(0.62, () => c.printTo(44, 1300))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("打印进度", "Print progress")}
          unit="mm"
          value={Math.min(s.progress, FULL)}
          min={0}
          max={FULL}
          onChange={(v) => c.setProgress(v)}
          hint={t(
            `为了看得清，层线按 ${LAYER} mm 画；实际层高常在 0.1–0.3 mm。`,
            `To make them easy to see, layer lines are drawn ${LAYER} mm apart; real layer heights are usually 0.1–0.3 mm.`,
          )}
        />
        {s.progress > LEDGE_Z && (
          <Hint tone="warning">
            {t(
              "左边横梁的第一层直接挤在空气里，没东西托着，就垂下去了。右边有斜面托着，每一层只比下一层多伸出一点。",
              "The left arm's first layer is extruded straight into the air: with nothing to hold it, it sags. On the right, a slope holds the arm up, and each layer sticks out only a little past the one below.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <p>塑料刚离开喷嘴时还是软的，要靠下面那层托住、粘牢才能定型。没东西托着，线就往下垂；后面的层再堆在垂下去的线上，底面就成了一团乱丝。</p>,
      <p>
        Plastic leaving the nozzle is still soft: it only sets where the layer below holds it and it bonds. With nothing underneath, the line sags, the next layers are stacked on the sagging lines, and the
        underside comes out a tangle.
      </p>,
    ),
    task: { label: t("自己拖一下打印进度，停在横梁那几层看看", "Drag the print progress yourself and stop at the arm's layers"), done: (s) => s.reachedLedge },
  },
  {
    title: t("悬垂角和 45° 规则", "The overhang angle and the 45° rule"),
    label: t("悬垂角", "Overhang"),
    say: t(
      "悬垂角看的是面偏离竖直方向多少：竖墙是 0°，朝下的平面是 90°。FDM 常用的经验值是 45°，右边的斜面正好在线上。再平一点，新的一层就有一大半悬空，得加支撑。",
      "The overhang angle is how far a face leans from vertical: a vertical wall is 0°, a flat face pointing down is 90°. The usual rule of thumb for FDM is 45°, and the slope on the right sits right on it. Any flatter, and most of each new layer hangs in the air: it needs support.",
    ),
    // The faces take their colours as 90° is named; the right slope leans past 45° on 「再平一点」 and comes back.
    show: ({ c, at }) => {
      at(0.34, () => c.reveal())
      at(0.72, () => c.tiltRight())
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("右边斜面的悬垂角", "Right slope's overhang")}
          unit="°"
          value={s.slopeR}
          min={30}
          max={90}
          step={5}
          onChange={(v) => c.setSlopeR(v)}
          hint={t("90° 就是平的朝下面；角度越小，斜面越陡。", "90° is a flat face pointing down; the smaller the angle, the steeper the slope.")}
        />
        <AreaReadout s={s} />
        {slopeTooFlat(s.slopeR) && (
          <Hint tone="warning">
            {s.slopeR > s.threshold + 0.5
              ? t(
                  `超过约 ${LIMIT}°：每一层伸出去的，比压在下面那层上的多，不加支撑就往下垂。${LIMIT}° 是 FDM 的经验值，能打多斜看机器和材料。`,
                  `Past about ${LIMIT}°: each layer sticks out further than it rests on the one below, and without support it sags. ${LIMIT}° is the FDM rule of thumb; how far a printer can go depends on the machine and the material.`,
                )
              : t(
                  `阈值调到了 ${s.threshold}°，检查就放过了这个斜面。可阈值只是检查用的线，打印机托不住的，照样会垂。`,
                  `With the threshold at ${s.threshold}°, the check lets this slope through. But the threshold is only the line the check draws: what the printer can't hold up still sags.`,
                )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>为什么是 45°：层高 0.2 mm、线宽 0.4 mm 时，45° 的斜面每层往外伸 0.2 mm，新线还有一半压在下面那层上。再平，压着的部分越来越少。</p>
        <p>悬垂角从竖直方向量，不是面和平台的夹角。两种量法在 45° 正好相等，换成 30° 或 60° 就对不上了。</p>
        <p>45° 是经验值，不是硬规定：越接近它，朝下的表面越粗糙。树脂打印（SLA）按设备和材料的指南来。</p>
      </>,
      <>
        <p>
          Why 45°: with a 0.2 mm layer height and a 0.4 mm line width, a 45° slope steps out 0.2 mm a layer, so half of each new line still rests on the layer below. Any flatter, and less and less of it
          does.
        </p>
        <p>The overhang angle is measured from vertical, not between the face and the build plate. The two agree at exactly 45°; at 30° or 60° they don't.</p>
        <p>45° is a rule of thumb, not a hard limit: the closer a face gets to it, the rougher it comes out. For resin printing (SLA), follow the guidelines for your printer and material.</p>
      </>,
    ),
    task: { label: t("先猜，再拖一下阈值看颜色怎么变", "Make a guess, then drag the threshold and watch the colors change"), done: (s) => s.triedThreshold },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("左边横梁平的底面，和右边 45° 的斜面，哪个需要支撑？", "Which needs support: the flat underside of the left arm, or the 45° slope on the right?")}
          options={byLocale(
            ["两个都要：悬空的地方都要撑", "只有左边平的底面", "只有右边的斜面", "都不要"],
            ["Both: anything hanging in the air needs support", "Only the flat underside on the left", "Only the slope on the right", "Neither"],
          )}
          answer={1}
          explain={t(
            "水平朝下的面悬垂角是 90°，远超 45°。右边斜面刚好 45°，在 FDM 的经验极限内，可以不加支撑。",
            "A horizontal face pointing down has a 90° overhang, far past 45°. The slope on the right is exactly 45°, within the FDM rule of thumb, so it can print without support.",
          )}
          onReveal={() => c.setSlopeR(45)}
        />
        <ParamSlider
          className="mt-3 px-0"
          label={t("悬垂阈值", "Overhang threshold")}
          unit="°"
          value={s.threshold}
          min={20}
          max={70}
          onChange={(v) => c.setThreshold(v)}
          hint={t("阈值是给检查定的线。调高了，检查放过的面打出来照样会垂。", "The threshold is the line the check draws. Raise it, and the faces it lets through still sag when printed.")}
        />
        <Legend />
      </>
    ),
  },
  {
    title: t("两头有支点：桥接", "Held at both ends: bridging"),
    label: t("桥接", "Bridging"),
    say: t(
      "两头都有支点的平面，可以「桥接」：塑料丝从一头直接拉到另一头。给左边横梁末端加一根立柱，就成了一座桥。跨度太长，中间会垂下去，常见的经验值是 10 mm 左右。",
      "A flat face held at both ends can be bridged: the strands are drawn straight across from one end to the other. Put a post under the end of the left arm, and it becomes a bridge. Too long a span sags in the middle; a common rule of thumb is about 10 mm.",
    ),
    // The post goes in as it is named; the span stretches on 「跨度太长」, and comes back under 10 mm at the end.
    show: ({ c, at }) => {
      at(0.4, () => c.addPost(8))
      at(0.62, () => c.spanTo(18))
      at(0.88, () => c.spanTo(8, 800))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("桥的跨度", "Bridge span")} unit="mm" value={s.span ?? 8} min={4} max={20} onChange={(v) => c.setSpan(v)} />
        <AreaReadout s={s} />
        {bridgeTooLong(s) && (
          <Hint tone="warning">
            {t(
              `跨度超过约 ${BRIDGE} mm：中间没东西托着的那段太长，塑料丝就往下垂。${BRIDGE} mm 是常见的经验值，能跨多远看材料和机器，长的要试打，或者加支撑。`,
              `A span past about ${BRIDGE} mm: the stretch with nothing under it is too long, and the strands sag. ${BRIDGE} mm is a common rule of thumb; how far you can bridge depends on the material and the machine, so test-print a long one or add supports.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>桥和悬臂不一样：悬臂只连着一头，伸出去的线另一头没处落脚；桥两头都有落脚的地方，线可以拉直了跨过去。所以同样是 90° 的平面，短桥不用撑，悬臂要撑。</p>
        <p>这根立柱只为演示桥接；真实设计里加不加，要看零件的用途。</p>
      </>,
      <>
        <p>
          A bridge isn't an overhang held at one end: a cantilevered line has nowhere to land at its far end, while a bridge has a landing at each end, so the line can be drawn taut across. That's why
          the same 90° flat face needs no support as a short bridge, but does as a cantilever.
        </p>
        <p>The post is only here to show bridging; whether a real design gets one depends on what the part is for.</p>
      </>,
    ),
  },
  {
    title: t("换个方向摆", "Turn the part around"),
    label: t("摆放方向", "Orientation"),
    say: t(
      "同一个零件，摆法不同，朝下的面就不同。斜着摆，好几处都要撑；倒过来放，横梁贴着平台，一处支撑也不用。",
      "Place the same part differently, and different faces point down. Tilted, it needs support in several places; upside down, the cross bar sits on the plate and needs none at all.",
    ),
    // Tilted on 「斜着摆」, then turned upside down on 「倒过来放」.
    show: ({ c, at }) => {
      at(0.34, () => c.turnTo({ rotX: 0, rotY: 30 }))
      at(0.62, () => c.turnTo(PRESETS.flipped, 1400))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("绕 Y 轴转", "Rotate about Y")} unit="°" value={s.rotY} min={-180} max={180} step={15} onChange={(v) => c.setRotation({ rotY: v })} />
        <ParamSlider className="px-0" label={t("绕 X 轴转", "Rotate about X")} unit="°" value={s.rotX} min={-180} max={180} step={15} onChange={(v) => c.setRotation({ rotX: v })} />
        <AreaReadout s={s} />
        {tooMuchSupport(s) && (
          <Hint tone="warning">
            {t(
              `这样摆，要撑的面积是立放的 ${(areaOf(s) / UPRIGHT_AREA).toFixed(1)} 倍。支撑多用料、多花时间，拆掉以后，贴着支撑的那面最粗糙。`,
              `This way, the area to support is ${(areaOf(s) / UPRIGHT_AREA).toFixed(1)}× what upright needs. Supports cost material and time, and once they're removed, the faces they touched come out roughest.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>切片时第一件事，往往就是把零件转到合适的方向。转的时候盯住朝下的面：它们决定要不要撑、撑多少。</p>
        <p>不用支撑的方向常常不止一个，这个支架倒放、侧放都行。选哪个，还要看受力，下一步讲。</p>
      </>,
      <>
        <p>Often the first thing you do in the slicer is turn the part to a good orientation. Watch the faces that point down as you turn it: they decide whether it needs support, and how much.</p>
        <p>There is often more than one orientation without supports: this bracket prints upside down or on its side. Which to pick also depends on the loads, which is the next step.</p>
      </>,
    ),
    task: {
      label: t("自己转一转，倒放之外再找一个不用支撑的方向", "Turn it yourself and find another orientation, besides upside down, that needs no support"),
      done: (s) => s.turned && areaOf(s) === 0 && presetOf(s) !== "flipped",
    },
    extra: ({ s }) =>
      s.turned && areaOf(s) === 0 && presetOf(s) !== "flipped" ? (
        <Hint>{t("找到了。下一步看看这几个方向哪个更结实。", "Found one. Next, see which of these orientations is stronger.")}</Hint>
      ) : null,
  },
  {
    title: t("层与层之间最弱", "Weakest between layers"),
    label: t("层间强度", "Layer bond"),
    say: t(
      "打印件层与层之间最弱。倒放不用支撑，可竖杆受拉时，拉力正好跨过层线，容易从两层之间裂开。侧放，层线顺着竖杆，也不用支撑。",
      "A printed part is weakest between its layers. Upside down needs no support, but when the upright is pulled, the pull runs straight across the layer lines, and it can split along one. On its side, the layers run along the upright, and it still needs no support.",
    ),
    // The crack opens on 「拉力正好跨过层线」; the part goes on its side on 「侧放」.
    show: ({ c, at }) => {
      at(0.42, () => c.pull())
      at(0.76, () => c.turnTo(PRESETS.side, 1200))
    },
    params: ({ s, c }) => {
      const st = strengthOf(s)
      return (
        <div className="mt-2 space-y-2">
          <Segmented size="sm" value={presetOf(s) ?? "flipped"} onValueChange={(id) => c.preset(id)} options={PRESET_OPTIONS} aria-label={t("摆放方向", "Orientation")} />
          <div>
            <Readout label={t("需要支撑", "Needs support")} value={areaOf(s)} unit="mm²" tone={areaOf(s) === 0 ? "success" : "warning"} />
            <Readout label={t("竖杆", "Upright")} value={st.text} tone={st.tone} />
          </div>
          {s.pulled && pullAcross(s) && (
            <Hint tone="warning">
              {t(
                "拉力跨过层线：层与层之间只靠熔合粘着，竖杆最容易从某一道层缝裂开。立放和倒放都是这样。",
                "The pull runs across the layer lines: layers are held together only where they fused, so the upright most easily splits at one of them. Upright and upside down alike.",
              )}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>
          打印件不是各个方向一样结实。同一层里的塑料是连续挤出来的，层与层之间只靠熔合粘在一起，所以沿 Z 方向拉，最容易从层缝裂开。常见测试里，Z 向的抗拉强度只有层内方向的一半左右，有时更低，取决于材料和参数。
        </p>
        <p>没有两全的方向时，通常先保证受力，宁可多加支撑。</p>
      </>,
      <>
        <p>
          A printed part is not equally strong in every direction. Within a layer, the plastic is laid down in continuous lines; between layers, it is held together only where the layers fused. So a pull
          along Z is the most likely to split the part along a layer line. In typical tests, tensile strength along Z is only about half of that within a layer, sometimes less, depending on the material
          and the print settings.
        </p>
        <p>When no orientation gives you both, strength usually comes first, even if it means more supports.</p>
      </>,
    ),
    extra: () => (
      <Predict
        question={t("倒放不用支撑。竖杆受拉时，最可能怎么坏？", "Upside down needs no support. When the upright is pulled, how is it most likely to fail?")}
        options={byLocale(
          ["沿着两层之间裂开", "竖杆被均匀拉细", "不会坏：打印件各方向一样结实"],
          ["It splits between two layers", "The upright stretches thinner all along its length", "It won't fail: printed parts are equally strong in every direction"],
        )}
        answer={0}
        explain={t(
          "倒放时层线横着穿过竖杆，拉力正好把层与层拉开。不用支撑的方向，不一定是结实的方向。",
          "Upside down, the layer lines run straight across the upright, so the pull drags the layers apart. The orientation that needs no support isn't necessarily the strong one.",
        )}
      />
    ),
    note: t(
      "侧放要求零件这一面足够平、足够稳。真实零件常常还要兼顾表面质量（贴平台的面最平）和打印时间。",
      "Printing on its side needs that face of the part to be flat and stable enough. Real parts often have to balance surface quality (the face on the build plate comes out flattest) and print time as well.",
    ),
    noteTitle: t("取舍", "Trade-offs"),
  },
  {
    title: t("在设计里就避开支撑", "Design the supports out"),
    label: t("自支撑", "Self-supporting"),
    say: t(
      "更好的办法，是在设计里就避开支撑。把平的悬空面，改成 45° 左右的斜面或倒角。左边横梁也加一道 45° 斜面，立着放就不用撑了。",
      "Better still, design the supports out: turn flat overhanging faces into slopes or chamfers of about 45°. Give the left arm a 45° slope too, and the part prints upright without support.",
    ),
    // The left underside turns into a slope on 「左边横梁也加一道 45° 斜面」.
    show: ({ c, at }) => at(0.6, () => c.chamferTo(45)),
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("左边斜面的悬垂角", "Left slope's overhang")}
          unit="°"
          value={s.slopeL}
          min={30}
          max={90}
          step={5}
          onChange={(v) => c.setSlopeL(v)}
          hint={t("90° 是原来的平底面。角度越小，斜面越陡，从竖杆上起得越低。", "90° is the original flat underside. The smaller the angle, the steeper the slope, and the lower it starts on the stem.")}
        />
        <AreaReadout s={s} />
        {slopeTooFlat(s.slopeL) && s.slopeL < 90 && (
          <Hint tone="warning">
            {t(
              `还是超过约 ${LIMIT}°：这道斜面不够陡，每一层仍然大半悬空，立放照样要撑。`,
              `Still past about ${LIMIT}°: the slope isn't steep enough, most of each layer still hangs in the air, and upright still needs support.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>斜面做到 45° 左右就够了。再陡，它从竖杆上起得更低，占掉横梁下面更多空间，也更费料。</p>
        <p>改完以后立放也不用撑了，但立放时竖杆受拉还是跨过层线。这个支架最终还是侧放最好；斜面让摆放多了一个选择。</p>
      </>,
      <>
        <p>A slope of about 45° is enough. Any steeper, and it starts lower on the stem, takes up more of the space under the arm, and uses more material.</p>
        <p>After the change, upright needs no support either, but upright, the pull on the stem still runs across the layers. This bracket is still best printed on its side; the slope just gives you one more choice.</p>
      </>,
    ),
    note: t(
      "同样的思路：横着的圆孔顶部改成尖角（泪滴形孔），大的悬空平面加斜撑。这类做法叫面向增材制造的设计（DfAM）。",
      "The same idea elsewhere: give horizontal holes a pointed top (teardrop holes), and add angled braces under large overhanging flats. These habits are called design for additive manufacturing (DfAM).",
    ),
    noteTitle: t("常见做法", "Common practice"),
    terms: ["chamfer"],
  },
]

/** 思路卡: the order, how to ask an agent for this bracket, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定打印方向（Z 朝上）：哪个面贴平台，哪些面朝下",
      "朝下的面逐个看悬垂角：FDM 按经验值 45° 左右，平的朝下面（90°）一定要处理",
      "两头有支点的短平面可以桥接，经验值 10 mm 左右；只连着一头的平面不行",
      "平的悬空面在设计里改成 45° 左右的斜面或倒角，零件自己撑得住",
      "再按受力定方向：拉力顺着层线；和「不用支撑」冲突时，先保证受力",
    ],
    prompt:
      "建一个要用 FDM 打印的 T 形支架：在前视基准面（XZ，Z 朝上）上画轮廓，沿 Y 两侧对称拉伸 24。竖杆宽 16，关于 Z 轴对称；顶上横梁长 60、厚 10，总高 50。两边横梁下面各做一道 45° 斜面：从竖杆侧面离底 18 处，斜到横梁末端的底角（离底 40），不留平的悬空面。竖杆用的时候沿自身轴线受拉。把横梁长、横梁厚、竖杆宽、拉伸深度做成参数。建完按侧放（Y 朝上，轮廓面贴平台）检查悬垂：不超过 45°、不用支撑；再告诉我你建议的打印方向和理由。",
    check: [
      "悬垂角怎么量：从竖直方向量，竖墙 0°、朝下的平面 90°。45° 时和「面与平台的夹角」正好一样，30°、60° 就差远了，让它说清量的是哪个角",
      "让它报出打印方向、哪些面朝下、最大悬垂角。有平的朝下面就不合格，除非是两头有支点、10 mm 左右以内的短桥",
      "别靠调高阈值过关：阈值只是检查用的线，超过约 45° 的面打出来照样会垂",
      "受力：竖杆受拉，拉力要顺着层线。它只按「不用支撑」选了倒放，就问它受力怎么走",
      "45° 和 10 mm 都是 FDM 的经验值；树脂打印或特别的材料，按设备和材料的指南来",
    ],
  },
  {
    order: [
      "Pick the build direction first (Z up): which face sits on the plate, and which faces point down",
      "Check the overhang angle of every face that points down: about 45° is the FDM rule of thumb, and a flat face pointing down (90°) always has to be dealt with",
      "A short flat face held at both ends can be bridged, about 10 mm as a rule of thumb; a flat face held at one end can't",
      "Turn flat overhanging faces into slopes or chamfers of about 45° in the design, so the part holds itself up",
      "Then pick the orientation for the loads: the pull along the layer lines. When that and “no supports” disagree, strength comes first",
    ],
    prompt:
      "Build a T-shaped bracket to be FDM printed: sketch the profile on the Front plane (XZ, Z up) and extrude it 24 along Y, symmetric. The stem is 16 wide, symmetric about the Z axis; the cross bar on top is 60 long and 10 thick, 50 tall overall. Under each arm, add a 45° slope from the side of the stem 18 above the bottom to the lower corner of the arm's end (40 above the bottom), so no flat face hangs in the air. In use, the stem is pulled along its own axis. Make the bar length, the bar thickness, the stem width and the extrude depth parameters. When you're done, check the overhangs printed on its side (Y up, the profile face on the plate): nothing past 45°, no supports. Then tell me which orientation you'd print it in, and why.",
    check: [
      "How the overhang angle is measured: from vertical, a vertical wall 0°, a flat face pointing down 90°. At 45° it matches “the angle to the build plate”; at 30° or 60° it doesn't, so have it say which angle it means",
      "Have it report the build direction, which faces point down and the largest overhang angle. A flat face pointing down fails, unless it's a short bridge held at both ends, within about 10 mm",
      "Don't pass by raising the threshold: it's only the line the check draws, and faces past about 45° still sag when printed",
      "Loads: the stem is pulled, and the pull should run along the layer lines. If it picked upside down only because that needs no supports, ask it how the load runs",
      "45° and 10 mm are FDM rules of thumb; for resin printing or unusual materials, follow the guidelines for the printer and the material",
    ],
  },
)

const lesson: LessonDef<PrintState, PrintScene> = {
  id: "print-overhang",
  codes: ["4.1.1", "4.1.2"],
  title: t("3D 打印：悬垂与摆放方向", "3D printing: overhangs and orientation"),
  create: (v, emit) => new PrintScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "每一层都要落在东西上：悬垂角超过约 45°（FDM 经验值）的朝下面要支撑；两头有支点的短跨可以桥接",
      "摆放方向决定哪些面朝下，转一转常能省掉支撑",
      "层与层之间最弱：让主要受力顺着层线；最好在设计时就用斜面代替平的悬空面",
    ],
    [
      "Every layer has to land on something: downward faces with an overhang of more than about 45° (an FDM rule of thumb) need support; short spans held at both ends can be bridged",
      "The orientation decides which faces point down; turning the part often saves you the supports",
      "Parts are weakest between layers, so run the main loads along the layer lines. Better still, design slopes in place of flat overhanging faces",
    ],
  ),
  overlay: ({ s }) => {
    const area = areaOf(s)
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
        <SceneChip>{t("打印方向 Z 向上", "Build direction: Z up")}</SceneChip>
        {s.showOverhang && (
          <>
            <SceneChip className={cn(area === 0 ? "text-success" : "text-warning")}>
              {t("需要支撑", "Needs support")} {area} mm²
            </SceneChip>
            {(s.step === 1 || s.threshold !== 45) && (
              <SceneChip>
                {t("阈值", "Threshold")} {s.threshold}°
              </SceneChip>
            )}
          </>
        )}
        {s.step === 4 && <SceneChip>{strengthOf(s).text}</SceneChip>}
      </div>
    )
  },
}

export default lesson
