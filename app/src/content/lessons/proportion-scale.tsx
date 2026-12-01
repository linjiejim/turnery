import { Hand } from "lucide-react"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import { DARK_WEIGHT, DESIGN, HAND_BREADTH, layout } from "./proportion-scale.model"
import { BIT, designHeight, knobTooBig, PRIMARY_MIN, PropScene, topHeavy, type NumKey, type PropState } from "./proportion-scale.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.1.4 「比例、体块与尺度」: an electric kettle read as masses — primary, secondary, details — then its
 * visual centre, how stable it looks, and what happens at real size next to a real hand. Played step by
 * step (docs/specs/2026-11-30-lesson-playback.md): each step acts its change out, and turned too far it
 * fails in the scene: a knob bigger than its lid, secondary masses crowding the body, a handle too small
 * for four fingers, a tall kettle wider at the top than its base, a hand-sized handle on a kettle too small.
 */

const pct = (v: number) => `${Math.round(v * 100)}%`

const SLIDERS: Record<NumKey, { label: string; min: number; max: number; step: number; unit: string }> = {
  bodyH: { label: t("壶身高度", "Body height"), min: 100, max: 260, step: 2, unit: "mm" },
  bodyD: { label: t("壶身直径", "Body diameter"), min: 110, max: 200, step: 2, unit: "mm" },
  taper: { label: t("收口（上口 / 下口）", "Taper (top / bottom)"), min: 0.6, max: 1.1, step: 0.02, unit: "" },
  baseH: { label: t("底座高度", "Base height"), min: 4, max: 70, step: 1, unit: "mm" },
  lidH: { label: t("壶盖高度", "Lid height"), min: 4, max: 70, step: 1, unit: "mm" },
  handle: { label: t("把手大小", "Handle size"), min: 0.6, max: 1.4, step: 0.05, unit: "×" },
  spout: { label: t("壶嘴大小", "Spout size"), min: 0, max: 1.8, step: 0.05, unit: "×" },
  knob: { label: t("旋钮大小", "Knob size"), min: 0.5, max: 4, step: 0.1, unit: "×" },
}

function Sliders({ s, c, keys }: { s: PropState; c: PropScene; keys: NumKey[] }) {
  return (
    <div className="mt-2">
      {keys.map((k) => {
        const d = SLIDERS[k]
        return <ParamSlider key={k} className="px-0" label={d.label} value={s[k]} min={d.min} max={d.max} step={d.step} unit={d.unit} onChange={(v) => c.setParam(k, v)} />
      })}
    </div>
  )
}

function Display({ s, c }: { s: PropState; c: PropScene }) {
  const value = s.silhouette ? "sil" : s.levels ? "levels" : "real"
  return (
    <div className="mt-3 flex items-center gap-3">
      <span className="text-small font-medium">{t("显示", "Display")}</span>
      <Segmented
        size="sm"
        aria-label={t("显示", "Display")}
        value={value}
        onValueChange={(v) => c.setDisplay(v as "levels" | "real" | "sil")}
        options={[
          { value: "levels", label: t("按层级上色", "By level") },
          { value: "real", label: t("实际颜色", "Real colours") },
          { value: "sil", label: t("只看轮廓", "Outline only") },
        ]}
      />
    </div>
  )
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <div className="mt-3 flex items-center gap-3">
      <span className="text-small font-medium">{label}</span>
      <Segmented
        size="sm"
        aria-label={label}
        value={on ? "on" : "off"}
        onValueChange={(v) => onChange(v === "on")}
        options={[
          { value: "off", label: t("关", "Off") },
          { value: "on", label: t("开", "On") },
        ]}
      />
    </div>
  )
}

function Shares({ s }: { s: PropState }) {
  return (
    <div className="mt-2 flex flex-wrap gap-y-1">
      <Readout label={t("主体", "Primary")} value={pct(s.m.share[1])} tone={s.m.share[1] >= PRIMARY_MIN ? "success" : "warning"} />
      <Readout label={t("次级", "Secondary")} value={pct(s.m.share[2])} />
      <Readout label={t("细节", "Tertiary")} value={pct(s.m.share[3])} />
    </div>
  )
}

function LevelLegend() {
  return (
    <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      <span className="size-3 rounded-xs bg-scene-model" />
      <span>{t("主体：壶身", "Primary: the body")}</span>
      <span className="size-3 rounded-xs bg-primary" />
      <span>{t("次级：底座、壶盖、把手、壶嘴", "Secondary: base, lid, handle, spout")}</span>
      <span className="size-3 rounded-xs bg-scene-modified" />
      <span>{t("细节：旋钮、开关", "Tertiary: knob, switch")}</span>
    </div>
  )
}

function HeightSlider({ s, c }: { s: PropState; c: PropScene }) {
  return <ParamSlider className="mt-2 px-0" label={t("产品高度", "Product height")} value={Math.round(s.m.height)} min={50} max={500} step={5} onChange={(v) => c.setHeight(v)} />
}

function Opening({ s }: { s: PropState }) {
  return (
    <div className="mt-2">
      <Readout label={t("把手内空", "Handle opening")} value={Math.round(s.m.opening)} unit="mm" tone={s.m.opening >= HAND_BREADTH ? "success" : "warning"} />
    </div>
  )
}

const opening = (s: PropState) => Math.round(s.m.opening)
const tip = (s: PropState) => Math.min(s.m.tipHandle, s.m.tipSpout)
const tooSmall = (s: PropState) => s.m.opening < HAND_BREADTH

const STEPS: StepDef<PropState, PropScene>[] = [
  {
    title: t("主体、次级、细节", "Primary, secondary, tertiary"),
    label: t("体块层级", "Hierarchy"),
    say: t(
      "电水壶由几块体积组成：壶身是主体，底座、壶盖、把手、壶嘴是次级，旋钮和开关是细节。眯起眼睛只看轮廓，细节没了，剩下的也该一眼认得出是水壶。认不出来，细节做得再好也救不回来。",
      "An electric kettle is a few masses: the body is the primary one, the base, lid, handle and spout are secondary, and the knob and switch are details. Squint so you see only the outline: with the details gone, it should still read as a kettle. If it doesn't, no amount of detail will save it.",
    ),
    // 「眯起眼睛只看轮廓」 comes about halfway.
    show: ({ c, at }) => at(0.5, () => c.setDisplay("sil", false)),
    params: ({ s, c }) => (
      <>
        <Display s={s} c={c} />
        {s.levels && <LevelLegend />}
        <Sliders s={s} c={c} keys={["knob"]} />
        <p className="mt-1 text-small text-muted-foreground">{t("各层级占正面轮廓的面积：", "Share of the front outline by level:")}</p>
        <Shares s={s} />
        {knobTooBig(s) && (
          <Hint tone="warning">
            {t(
              "旋钮比它所在的壶盖还大：它不再是细节，成了又一块次级体块。眯眼时它还在，抢走了壶盖和壶身的注意。细节要比它所在的体块小一号。",
              "The knob is bigger than the lid it sits on: it's no longer a detail but another secondary mass. It survives the squint and pulls attention from the lid and the body. A detail should be a size smaller than the mass it sits on.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>看造型从大到小：先主体，再次级，最后细节。主体定整体轮廓；次级体块贴在主体上、改变轮廓；细节走近了才看得清。</p>
        <p>眯眼是检查主次的老办法：它把细节抹掉，只留下大的体块。细节也有大小的上限：做到和它所在的体块一样大，它就成了又一块次级体块，层级就乱了。</p>
      </>,
      <>
        <p>Read a form from large to small: primary first, then secondary, details last. The primary mass sets the overall outline; secondary masses attach to it and change the outline; details only show up close.</p>
        <p>
          Squinting is the old way to check the hierarchy: it wipes out the details and leaves only the big masses. Details have a size limit too: make one as big as the mass it sits on, and it becomes another
          secondary mass, and the levels blur.
        </p>
      </>,
    ),
    task: { label: t("眯眼看一次：自己切到「只看轮廓」，看还认不认得出", "Squint once: switch to outline only yourself and see if it still reads"), done: (s) => s.seenSil },
  },
  {
    title: t("次级体块别抢主体", "Secondary masses mustn't compete"),
    label: t("主次", "Dominance"),
    say: t(
      "次级体块要比主体小一号。底座和壶盖做得太厚，轮廓就像三块叠在一起，显得笨重，也认不出哪块是水壶。把它们收回去，让主体明显占大头，主次就分开了。",
      "Secondary masses should be a size smaller than the primary one. Make the base and lid too thick, and the outline reads as three stacked blocks: clumsy, and you can't tell which one is the kettle. Bring them back so the body clearly dominates, and the levels separate.",
    ),
    // 「把它们收回去」 is two thirds in.
    show: ({ c, at }) => at(0.64, () => c.tweenTo({ baseH: 14, lidH: 14, bodyH: 170, handle: 1 }, 1400)),
    params: ({ s, c }) => (
      <>
        <Sliders s={s} c={c} keys={["baseH", "lidH"]} />
        <Shares s={s} />
        {s.m.share[1] < PRIMARY_MIN && (
          <Hint tone="warning">
            {t(
              `主体只占正面轮廓的 ${pct(s.m.share[1])}，不到六成：底座和壶盖抢了主体，整体显得笨重。把它们减薄，或者把壶身加高。`,
              `The body is only ${pct(s.m.share[1])} of the front outline, under 60%: the base and lid crowd it and the whole looks clumsy. Make them thinner, or the body taller.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>主体占轮廓多少可以量：把正面轮廓按层级分开，各算面积。本课拿六成做参照，这只是经验值。具体比例没有标准，因产品而异；能检查的是主次分不分得开。</p>
        <p>次级体块太大，常见的样子是底座做成一截台子、壶盖做成一顶帽子，轮廓被切成几段差不多高的块，看起来笨重。</p>
      </>,
      <>
        <p>
          How much of the outline the primary mass takes can be measured: split the front outline by level and add up the areas. This lesson uses 60% as a reference, a rule of thumb only. There's no standard ratio, and
          it varies by product; what you can check is whether the levels are clearly apart.
        </p>
        <p>Secondary masses grown too big usually look like a base turned into a plinth and a lid turned into a hat: the outline is cut into a few blocks of similar height, and it looks clumsy.</p>
      </>,
    ),
    task: {
      label: t("把底座和壶盖调厚，看主体跌到六成以下时轮廓有多笨重", "Make the base and lid thicker, and see how clumsy the outline gets once the body drops under 60%"),
      done: (s) => (s.touched & (BIT.baseH | BIT.lidH)) !== 0 && s.m.share[1] < PRIMARY_MIN,
    },
    extra: ({ s, c }) => (
      <>
        <Sliders s={s} c={c} keys={["bodyH", "bodyD", "handle"]} />
        <Display s={s} c={c} />
      </>
    ),
  },
  {
    title: t("视觉重心", "The visual centre of mass"),
    label: t("视觉重心", "Visual centre"),
    say: t(
      "把正面轮廓当成一块均匀的薄板，它的重心就是视觉重心。深色看着更重，这里按 1.5 倍算。把手加大，重心就往把手一侧偏；对面的壶嘴加大，能把它拉回来。",
      "Treat the front outline as a thin, even plate: its centre of mass is the visual centre. Dark looks heavier, so here dark parts count 1.5 times. Make the handle bigger and the centre shifts towards it; a bigger spout on the other side pulls it back.",
    ),
    show: ({ c, at }) => {
      at(0.52, () => c.tweenTo({ handle: 1.4 }, 1100))
      at(0.76, () => c.tweenTo({ spout: 1.8 }, 1100))
    },
    params: ({ s, c }) => (
      <>
        <Sliders s={s} c={c} keys={["handle", "spout"]} />
        <div className="mt-1 flex flex-wrap gap-y-1">
          <Readout label={t("偏离中线", "Off centre")} value={s.m.cx.toFixed(1)} unit="mm" tone={Math.abs(s.m.cx) <= 5 ? "success" : undefined} />
          <Readout label={t("把手内空", "Handle opening")} value={opening(s)} unit="mm" tone={tooSmall(s) ? "warning" : undefined} />
        </div>
        {tooSmall(s) && (
          <Hint tone="warning">
            {t(
              `把手内空只剩 ${opening(s)} mm，四指伸不进去。重心可以靠壶嘴、靠颜色去平衡，按手定的尺寸不能让。`,
              `The handle opening is down to ${opening(s)} mm: four fingers don't go in. Balance the centre with the spout or the colours; sizes set by the hand don't give.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>深色看起来更重：Alexander 和 Shansky 1976 年的实验里，颜色越深，人判断的重量越大。所以深色的底座和旋钮按 {DARK_WEIGHT} 倍算。这个倍数是本课的假设，不是定律。</p>
        <p>把手虽然是个环，在轮廓里也占面积，而且全在一侧。把手和壶嘴一左一右，常常放在一起考虑。</p>
      </>,
      <>
        <p>
          Dark looks heavier: in Alexander and Shansky's 1976 experiment, the darker a colour, the heavier people judged it. So the dark base and knob count {DARK_WEIGHT} times. That factor is this lesson's assumption, not a
          law.
        </p>
        <p>The handle is a loop, but it still takes up area in the outline, all on one side. Handle and spout sit on opposite sides, which is why they're often designed together.</p>
      </>,
    ),
    task: {
      label: t("调壶嘴和把手，让视觉重心离中线不超过 5 mm，把手还要放得进四指", "Adjust the spout and handle until the visual centre is within 5 mm of the centre line, with the handle still taking four fingers"),
      done: (s) => (s.touched & (BIT.handle | BIT.spout)) !== 0 && Math.abs(s.m.cx) <= 5 && !tooSmall(s),
    },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("把手加大，视觉重心会往哪里移？", "Make the handle bigger. Where does the visual centre move?")}
          options={byLocale(["往把手一侧移", "不动：把手是个空心的环，不算", "往壶嘴一侧移"], ["Towards the handle", "Nowhere: the handle is a hollow loop and doesn't count", "Towards the spout"])}
          answer={0}
          explain={t(
            "把手虽然是环，在轮廓里也占面积，而且全在一侧。重心往把手那边偏；对面的壶嘴可以把它拉回来，这也是把手和壶嘴常常一起考虑的原因。",
            "The handle is a loop, but it still takes up area in the outline, all on one side. The centre shifts towards it; the spout opposite can pull it back, which is one reason handle and spout are designed together.",
          )}
          onReveal={() => {
            c.setParam("handle", 1)
            c.tweenTo({ handle: 1.4 }, 1100)
          }}
        />
        <Toggle label={t(`深色按 ${DARK_WEIGHT} 倍算`, `Dark counts ${DARK_WEIGHT}×`)} on={s.darkHeavy} onChange={(on) => c.setFlag("darkHeavy", on)} />
        <div className="mt-2">
          <Readout label={t("重心高度", "Centre height")} value={pct(s.m.czShare)} unit={t("总高", "of total")} />
        </div>
      </>
    ),
  },
  {
    title: t("看起来稳不稳", "Does it look stable?"),
    label: t("稳定感", "Stability"),
    say: t(
      "视觉重心越低、越在底座正上方，看起来越稳。两条斜线是倾倒角，角度越大越稳。壶做高了，又上大下小，就显得头重脚轻；改成上小下大、深色底座加厚，重心就压低了。",
      "The lower the visual centre and the more squarely over the base, the steadier it looks. The two slanted lines are the tipping angles: the bigger, the steadier. Make the kettle tall and wider at the top, and it looks top-heavy; narrow it towards the top and thicken the dark base, and the centre comes down.",
    ),
    show: ({ c, at }) => {
      at(0.44, () => c.tweenTo({ bodyH: 250, bodyD: 120, taper: 1.1 }, 1200))
      at(0.72, () => c.tweenTo({ taper: 0.7, baseH: 30 }, 1100))
    },
    params: ({ s, c }) => (
      <>
        <Sliders s={s} c={c} keys={["bodyH", "taper"]} />
        <div className="mt-1 flex flex-wrap gap-y-1">
          <Readout label={t("高 / 底座直径", "Height / base")} value={(s.m.height / s.m.baseD).toFixed(2)} />
          <Readout label={t("重心高度", "Centre height")} value={pct(s.m.czShare)} />
          <Readout label={t("倾倒角", "Tipping angle")} value={tip(s).toFixed(0)} unit="°" />
        </div>
        {topHeavy(s) && (
          <Hint tone="warning">
            {t(
              "壶高过底座直径的 1.6 倍，上口又比底座还宽：轮廓悬在底座外面，看起来头重脚轻。做高的产品反过来，上小下大，深色压在底下。",
              "The kettle is over 1.6 times as tall as its base is wide, and wider at the top than the base: the outline hangs out past what it stands on, and it looks top-heavy. Tall products go the other way: narrower at the top, dark at the bottom.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>倾倒角把这块薄板立在底座上：它绕底座边缘要歪多少度，重心才会越过边缘。底座越宽、重心越低，角度越大。</p>
        <p>
          做高的产品，常用上小下大的收口和深色底座把重心拉低；有研究发现，深色放在下方会让物体看起来更稳。本课把「高」定为总高至少是底座直径的 1.6 倍，这是经验值。真实水壶稳不稳还要看实际重量和装了多少水，这里只看形。
        </p>
      </>,
      <>
        <p>The tipping angle stands this plate on its base: how far it can lean about the base's edge before its centre passes that edge. A wider base and a lower centre give bigger angles.</p>
        <p>
          For tall products, a taper that's narrower at the top and a dark base are the usual ways to bring the centre down; research has found that dark at the bottom makes objects look more stable. This lesson calls a
          kettle tall when it's at least 1.6 times as tall as its base is wide, a rule of thumb. Whether a real kettle is stable also depends on its real weight and how much water is in it; here we look only at form.
        </p>
      </>,
    ),
    task: {
      label: t("做一个高壶：总高至少是底座直径的 1.6 倍，视觉重心低于总高的 45%", "Make a tall kettle: at least 1.6 times as tall as the base is wide, with the visual centre below 45% of the height"),
      done: (s) => (s.touched & (BIT.bodyH | BIT.bodyD | BIT.taper | BIT.baseH | BIT.lidH)) !== 0 && s.m.height >= 1.6 * s.m.baseD && s.m.czShare < 0.45,
    },
    extra: ({ s, c }) => (
      <>
        <Sliders s={s} c={c} keys={["bodyD", "baseH", "lidH"]} />
        <Toggle label={t(`深色按 ${DARK_WEIGHT} 倍算`, `Dark counts ${DARK_WEIGHT}×`)} on={s.darkHeavy} onChange={(on) => c.setFlag("darkHeavy", on)} />
      </>
    ),
  },
  {
    title: t("放到真实尺寸", "At real size"),
    label: t("尺度", "Scale"),
    say: t(
      "同一个造型，5 厘米高像个调料瓶，50 厘米高就成了落地的大缸。人判断大小，靠旁边熟悉的东西，比如这只真实大小的手。所以比例要放到真实尺寸下看。",
      "The same form is a spice shaker at 5 cm and a floor-standing urn at 50 cm. People judge size from familiar things beside it, like this real-size hand. So judge proportions at real size.",
    ),
    show: ({ c, at }) => {
      at(0.06, () => c.heightTo(50, 1000))
      at(0.25, () => c.heightTo(500, 1200))
      at(0.74, () => c.heightTo(designHeight(DESIGN), 1000))
    },
    params: ({ s, c }) => (
      <>
        <HeightSlider s={s} c={c} />
        <Opening s={s} />
        {tooSmall(s) && (
          <Hint tone="warning">
            {t(
              `缩到这么小，把手内空只剩 ${opening(s)} mm，四指放不进。按人手定的尺寸不跟着产品缩放，下一步细说。`,
              `At this size the handle opening is only ${opening(s)} mm, and four fingers don't fit. Sizes set by the hand don't scale with the product; more in the next step.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>同一张图，不标尺寸、旁边也没有参照物，看不出它多大。产品图里放一只手、一只杯子，或者标出总高，就是在给尺度。</p>
        <p>旁边这只手按真实大小画：四指并拢宽 {HAND_BREADTH} mm（接近成年男性的平均掌宽，女性平均约 75–80 mm），长约 18 cm。</p>
      </>,
      <>
        <p>Without a dimension or anything familiar beside it, a picture doesn't tell you how big something is. A hand or a cup in a product shot, or the overall height written on it, is what gives it scale.</p>
        <p>The hand here is drawn at real size: {HAND_BREADTH} mm across four fingers (close to the average adult man's hand breadth; the average for women is about 75–80 mm), about 18 cm long.</p>
      </>,
    ),
    task: { label: t("把产品缩到 70 mm 以下，再放大到 400 mm 以上", "Shrink the product below 70 mm, then enlarge it above 400 mm"), done: (s) => s.seenSmall && s.seenLarge },
    extra: ({ s, c }) => <Toggle label={t("显示真实大小的手", "Show a real-size hand")} on={s.showHand} onChange={(on) => c.setFlag("showHand", on)} />,
  },
  {
    title: t("按人定的尺寸不缩放", "Sizes set by people don't scale"),
    label: t("人手尺寸", "Hand sizes"),
    say: t(
      "把手要伸进四指，内空至少一个手掌宽，约 85 mm，它不跟着产品缩放。整个壶按比例缩小，把手很快就放不进手；只让把手保持手的大小，小壶的比例又全变了。",
      "Four fingers go through the handle, so its opening needs at least a hand's breadth, about 85 mm, and that doesn't scale with the product. Scale the whole kettle down and the handle soon won't take a hand; keep just the handle at hand size, and the small kettle's proportions change completely.",
    ),
    show: ({ c, at }) => {
      at(0.2, () => c.heightTo(200, 1000))
      at(0.46, () => c.heightTo(130, 1000))
      at(0.74, () => c.setFlag("humanHandle", true))
    },
    params: ({ s, c }) => (
      <>
        <HeightSlider s={s} c={c} />
        <Toggle label={t("把手按人手定尺寸", "Handle sized by the hand")} on={s.humanHandle} onChange={(on) => c.setFlag("humanHandle", on)} />
        <Opening s={s} />
        {!s.humanHandle && tooSmall(s) && (
          <Hint tone="warning">
            {t(
              `按比例缩小，把手内空也缩到了 ${opening(s)} mm，四指放不进。`,
              `Scaled down in proportion, the handle opening has shrunk to ${opening(s)} mm too: four fingers don't fit.`,
            )}
          </Hint>
        )}
        {layout(s).handleTooBig && (
          <Hint tone="warning">
            {t(
              "把手还是手的大小，水壶却小得放不下它：比例完全变了。小尺寸的产品要换一种握法，而不是把大的缩小。",
              "The handle is still hand-sized, but the kettle is too small for it: the proportions have changed completely. A small product needs a different grip, not a scaled-down big one.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>按人定的尺寸，除了把手内空，还有旋钮和按键：它们按手指的大小来定，同样不跟着产品缩放。</p>
        <p>所以比例要在真实尺寸下判断，一个造型不能直接缩放成另一个尺寸的产品。做迷你款、加大款时，先把按人定的尺寸钉住，再重新安排比例。</p>
      </>,
      <>
        <p>Besides the handle opening, knobs and buttons are sized by people too: by the size of a finger, and they don't scale with the product either.</p>
        <p>
          So judge proportions at real size: a form can't simply be scaled into a product of another size. For a mini or a large version, pin the sizes set by people first, then work the proportions out again.
        </p>
      </>,
    ),
    task: {
      label: t("按比例缩放，找到四指刚好放得进的最小尺寸（内空 85–95 mm）", "Scaling in proportion, find the smallest size whose handle still takes four fingers (85–95 mm opening)"),
      done: (s) => (s.touched & BIT.height) !== 0 && !s.humanHandle && s.m.opening >= HAND_BREADTH && s.m.opening <= 95,
    },
  },
]

/** 思路卡: the order, how to ask an agent for this kettle, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定主体：壶身是个圆台，它决定整体轮廓",
      "再加次级体块：底座、壶盖、把手、壶嘴，每块都比主体小一号",
      "最后放细节：旋钮、开关，比它们所在的体块再小一号",
      "眯眼看正面轮廓：主体占大头，细节没了也认得出",
      "看视觉重心和倾倒角：低而居中显得稳；做高的话上小下大、深色压在底下",
      "放到真实尺寸，旁边放一只手：把手内空、旋钮按人定尺寸，不跟着整体缩放",
    ],
    prompt:
      "建一个电水壶的外形体块模型，用来推敲比例，不做内腔。Z 朝上，壶身中轴是 Z 轴，底面落在上视基准面 XY 上。从下往上：底座直径 166、高 14，深色；壶身是圆台，下口直径 160、上口直径 131、高 170；壶盖是穹顶，和壶身上口一样宽，高 14；顶上旋钮直径 16，高出壶盖 11，深色。总高 209。把手是 D 形环，放在 +X 一侧，截面约 16×22 的椭圆，内空高度至少 85 mm，让四指伸得进。壶嘴放在 −X 一侧，根部在壶身上沿往下 34 mm 处，向外上斜 40°，长约 37。尺寸都做成参数，另设一个整体缩放参数；把手内空单独一个参数，不跟着缩放。建完量总高、底座直径和把手内空，再从前视方向看一眼轮廓。",
    check: [
      "眯眼看正面轮廓：主次分不分得开、认不认得出是水壶；这一项细节救不回来",
      "旋钮、开关是不是明显比壶盖、底座小：细节做大了会抢次级体块",
      "比例的理由是不是功能、主次和真实尺寸；只说「按黄金比例 1.618」的要追问：这类偏好的实验结论并不一致，它不是设计规则",
      "改整体大小以后，把手内空是不是还有 85 mm 以上：整体缩放会把按人手定的尺寸一起缩小",
      "总高、底座直径、把手内空让它量出来，别只看渲染图",
    ],
  },
  {
    order: [
      "Start with the primary mass: the body, a truncated cone that sets the overall outline",
      "Add the secondary masses: base, lid, handle, spout, each a size smaller than the body",
      "Add the details last: knob and switch, a size smaller again than the masses they sit on",
      "Squint at the front outline: the body dominates, and with the details gone it still reads",
      "Check the visual centre and the tipping angles: low and centred looks stable; if it's tall, narrow it towards the top and keep the dark at the bottom",
      "Put it at real size next to a hand: the handle opening and the knob are sized by people and don't scale with the rest",
    ],
    prompt:
      "Build a massing model of an electric kettle's outside, for working out proportions; no inner cavity. Z up, the body's axis on Z, the bottom on the Top plane (XY). From the bottom up: a base 166 across and 14 tall, dark; the body, a truncated cone 160 across at the bottom, 131 at the top and 170 tall; a domed lid as wide as the body's top and 14 tall; a knob on top 16 across standing 11 above the lid, dark. 209 tall overall. The handle is a D-shaped loop on the +X side, an elliptical section about 16×22, with a clear opening at least 85 mm tall so four fingers go in. The spout is on the −X side, its root 34 mm below the body's rim, leaning out and up at 40°, about 37 long. Make every size a parameter, plus one overall scale; give the handle opening its own parameter that doesn't scale. When you're done, measure the overall height, the base diameter and the handle opening, and look at the outline from the front.",
    check: [
      "Squint at the front outline: are the levels clearly apart, and does it read as a kettle? No detail can fix this one",
      "Are the knob and switch clearly smaller than the lid and base? Details made too big compete with the secondary masses",
      "Are the proportions argued from function, hierarchy and real size? Question a bare “golden ratio, 1.618”: experiments on that preference are inconsistent, and it isn't a design rule",
      "After changing the overall size, is the handle opening still at least 85 mm? Scaling everything shrinks the sizes set by the hand too",
      "Have the overall height, base diameter and handle opening measured; don't go by a render",
    ],
  },
)

const lesson: LessonDef<PropState, PropScene> = {
  id: "proportion-scale",
  codes: ["6.1.4"],
  title: t("比例、体块与尺度", "Proportion, massing and scale"),
  create: (v, emit) => new PropScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "先读主体，再读次级体块，细节最后；眯眼只看轮廓时，主次应该一眼分得开",
      "视觉重心可以量：正面轮廓的形心，深色算重一些；低而居中显得稳，上小下大和深色底座能把它拉低",
      "比例要在真实尺寸下判断：按人手定的尺寸不跟着缩放，同一个造型放大缩小就不再成立",
    ],
    [
      "Read the primary mass first, then the secondary ones, details last; when you squint at the outline, the levels should separate at a glance",
      "The visual centre can be measured: the centroid of the front outline, with dark parts counting extra. Low and centred looks stable; a taper and a dark base pull it down",
      "Judge proportions at real size: sizes set by the hand don't scale, so a form scaled up or down no longer holds",
    ],
  ),
  next: {
    to: "/learn/lesson/anthropometry",
    label: t("人体尺寸与百分位", "Anthropometry and percentiles"),
    text: t("手有多大、按 P5 还是 P95 定尺寸，以及为什么「平均人」并不存在。", "How big hands are, when to design for P5 or P95, and why the “average person” doesn't exist."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>
        {s.showHand && <Hand />}
        {t(`高 ${Math.round(s.m.height)} mm`, `${Math.round(s.m.height)} mm tall`)}
      </SceneChip>
      {s.step >= 2 && s.step <= 3 && (
        <SceneChip tone="primary">
          {t(`视觉重心：${pct(s.m.czShare)} 总高 · 偏 ${s.m.cx.toFixed(1)} mm`, `Visual centre: ${pct(s.m.czShare)} of height · ${s.m.cx.toFixed(1)} mm off`)}
        </SceneChip>
      )}
      {s.step <= 1 && <SceneChip tone="primary">{t(`主体占 ${pct(s.m.share[1])}`, `Primary ${pct(s.m.share[1])}`)}</SceneChip>}
    </div>
  ),
}

export default lesson
