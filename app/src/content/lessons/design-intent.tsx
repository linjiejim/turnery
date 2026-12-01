import type * as React from "react"
import { PenLine } from "lucide-react"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { learnPath } from "@/lib/learn-paths"
import { DIMS, L0, fmt, type DimId, type Scheme } from "./design-intent.layout"
import { DesignIntentScene, MOUNTED_LENGTH, NEW_PITCH, lengthRange, measureOf, withBase, type IntentState } from "./design-intent.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 1.1.5 「设计意图入门」: the same cover plate dimensioned three ways, then
 * changed the way real parts get changed. Design intent is what should
 * follow and what should stay put; the part's function decides it.
 *
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): the three schemes, the length
 * changed in each, the plate bolted onto a base where only the symmetric scheme fits and sits
 * centered, a new base that costs two edits or one, the bolts swapped with the holes tied or not,
 * and the length pushed until a hole breaks out. Each wrong scheme is drawn failing (bolts that miss
 * their holes, a plate off to one side, a hole too small, a hole through the end).
 */
type Ctx = StepCtx<IntentState, DesignIntentScene>

const SCHEMES: { value: Scheme; label: string }[] = [
  { value: "ends", label: t("从两头量", "From both ends") },
  { value: "left", label: t("从左端量", "From the left") },
  { value: "sym", label: t("关于中心对称", "Symmetric") },
]
const schemeName = (s: Scheme) => SCHEMES.find((x) => x.value === s)!.label

/** Where each scheme puts its numbers. */
const SCHEME_DIMS: Record<Scheme, string> = byLocale(
  {
    ends: "板长 80；左孔到左端 20，右孔到右端 20。原点在左端。孔距没有标，括号里是算出来的参考值。",
    left: "板长 80；左孔到左端 20，两孔孔距 40。原点在左端。",
    sym: "板长 80；两孔孔距 40，关于板的中心对称。原点在中心。",
  },
  {
    ends: "Length 80; the left hole 20 from the left end, the right hole 20 from the right end. The origin is at the left end. The pitch isn't dimensioned: the value in brackets is worked out, for reference.",
    left: "Length 80; the left hole 20 from the left end, and the holes 40 apart. The origin is at the left end.",
    sym: "Length 80; the holes 40 apart, symmetric about the plate's center. The origin is at the center.",
  },
)

/** How each scheme behaves when the length changes. */
const SCHEME_TEXT: Record<Scheme, string> = byLocale(
  {
    ends: "孔跟着两端走：孔到端面一直是 20，孔距跟着板长变。适合孔要压住两端的零件，比如压条。",
    left: "孔不动，板只往右长：左孔到左端一直是 20，孔距一直是 40。适合左端要顶着别的零件的情况。",
    sym: "孔距一直是 40，两头各长一半，两个孔始终在板的正中间。",
  },
  {
    ends: "The holes follow the ends: each stays 20 from its end, and the pitch changes with the length. Right for a part whose holes have to hold down its ends, like a clamping strip.",
    left: "The holes stay put and the plate grows only to the right: the left hole stays 20 from the left end, and the pitch stays 40. Right when the left end has to butt against another part.",
    sym: "The pitch stays 40, each end grows by half, and the holes always sit in the middle of the plate.",
  },
)

const DIM_LABEL: Record<DimId, string> = byLocale(
  { length: "板长", left: "左孔到左端", right: "右孔到右端", pitch: "孔距" },
  { length: "Length", left: "Left hole to left end", right: "Right hole to right end", pitch: "Pitch" },
)
const DIM_RANGE: Record<Exclude<DimId, "length">, [number, number]> = { left: [5, 60], right: [5, 60], pitch: [20, 80] }

function SchemePicker({ s, c, className = "mt-2" }: Ctx & { className?: string }) {
  return <Segmented className={className} size="sm" value={s.scheme} onValueChange={(v) => c.setScheme(v)} options={SCHEMES} aria-label={t("标法", "Dimensioning scheme")} />
}

function LengthSlider({ s, c, hint, className = "mt-2 px-0" }: Ctx & { hint?: string; className?: string }) {
  const [min, max] = lengthRange(s.step)
  return <ParamSlider className={className} label={t("板长", "Length")} value={s.length} min={min} max={max} onChange={(v) => c.setLength(v)} hint={hint} />
}

/** Hole pitch and how far the plate reaches past the holes on each side, against what the base asks for. */
function Mounting({ s }: { s: IntentState }) {
  const m = measureOf(s)
  const pitchOk = Math.abs(m.pitch - s.basePitch) < 0.01
  return (
    <div className="mt-3 flex flex-wrap gap-y-1">
      <Readout label={t(`孔距（底座 ${s.basePitch}）`, `Pitch (base ${s.basePitch})`)} value={fmt(m.pitch)} unit="mm" tone={pitchOk ? "success" : "warning"} />
      <Readout label={t("左边伸出", "Reaches left")} value={fmt(m.overL)} unit="mm" tone={m.centered ? "success" : "warning"} />
      <Readout label={t("右边伸出", "Reaches right")} value={fmt(m.overR)} unit="mm" tone={m.centered ? "success" : "warning"} />
    </div>
  )
}

/** A hole through the end, or two holes run together: what happened, and why this scheme gets there. */
function brokenText(s: IntentState): string | null {
  const m = measureOf(s)
  if (m.clash)
    return s.scheme === "ends"
      ? t(
          "两个孔撞到一起了：孔距小于一个孔径。从两头量时孔距是板长减去两个边距，板一短，两个孔就挤到一起。",
          "The two holes run into each other: they're less than one hole diameter apart. Measured from both ends, the pitch is the length minus the two end distances, so a shorter plate squeezes the holes together.",
        )
      : t("两个孔撞到一起了：孔距小于一个孔径。", "The two holes run into each other: they're less than one hole diameter apart.")
  if (!m.breakout) return null
  if (s.scheme === "left")
    return t(
      `孔破边了：从左端量时，右孔离左端一直是 ${fmt(s.left + s.pitch)}。板再短，孔离右端就不到半个孔径，切穿了端面。`,
      `A hole breaks out: measured from the left end, the right hole always sits ${fmt(s.left + s.pitch)} from that end. Any shorter, and it's less than half a diameter from the right end, so it cuts through the end face.`,
    )
  if (s.scheme === "sym")
    return t(
      "孔破边了：对称时孔离板端是（板长 − 孔距）÷ 2，不到半个孔径就切穿端面，两个孔同时破。",
      "The holes break out: symmetric, each sits (length − pitch) ÷ 2 from its end, and once that's under half a diameter both cut through their end faces at once.",
    )
  return t("孔破边了：孔离板端不到半个孔径，切穿了端面。", "A hole breaks out: it's less than half a diameter from the end, so it cuts through the end face.")
}

/** On the base: why it doesn't go on (bolts miss, a hole too small, the plate off to one side), or null when it fits. */
function mountProblem(s: IntentState): string | null {
  const m = measureOf(s)
  const broken = brokenText(s)
  if (broken) return broken
  if (!m.boltFit[0] || !m.boltFit[1]) {
    if (s.dia1 < s.bolt || s.dia2 < s.bolt)
      return t(
        `第二个孔还是 Ø${fmt(s.dia2)}，M${s.bolt} 螺栓穿不过去。两个尺寸各管各的，改了一个，另一个不会知道。`,
        `The second hole is still Ø${fmt(s.dia2)}, so the M${s.bolt} bolt won't go through. Two separate dimensions don't know about each other: change one, and the other stays as it was.`,
      )
    const why =
      s.scheme === "ends"
        ? t("从两头量时孔距没有标，它是板长减去两个边距算出来的：板长一变，它就跟着变。", "Measured from both ends, the pitch isn't dimensioned: it's the length minus the two end distances, so it changes whenever the length does.")
        : ""
    return t(
      `装不上：孔距是 ${fmt(m.pitch)}，底座的螺孔相距 ${s.basePitch}，螺栓对不上孔。${why}`,
      `It won't go on: the pitch is ${fmt(m.pitch)} and the base's tapped holes are ${s.basePitch} apart, so the bolts miss the holes. ${why}`,
    )
  }
  if (!m.centered) {
    const why = s.scheme === "left" ? t("从左端量时，孔的位置从左端算起，不会自己回到中间。", "Measured from the left end, the holes are placed from that end and won't come back to the middle on their own.") : ""
    return t(
      `孔对上了，但盖板偏到一边：左边伸出 ${fmt(m.overL)}，右边伸出 ${fmt(m.overR)}。${why}`,
      `The holes line up, but the plate sits off to one side: it reaches ${fmt(m.overL)} to the left and ${fmt(m.overR)} to the right. ${why}`,
    )
  }
  return null
}

function MountHint({ s, ok }: { s: IntentState; ok?: React.ReactNode }) {
  const problem = mountProblem(s)
  if (problem) return <Hint tone="warning">{problem}</Hint>
  return ok ? <Hint>{ok}</Hint> : null
}

/** A labelled choice on one line (the hole step's two switches). */
function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="w-12 shrink-0 text-small font-medium">{label}</span>
      {children}
    </div>
  )
}

const STEPS: StepDef<IntentState, DesignIntentScene>[] = [
  {
    title: t("同一块盖板，三种标法", "One cover plate, three ways to dimension it"),
    label: t("标法", "Schemes"),
    say: t(
      "这块盖板 80 × 40，厚 5 mm，两个孔拧 M5 螺栓。它可以从两头量、从左端量，或者关于中心对称：画出来一模一样，草图都是完全定义。区别只在改尺寸的时候，哪里跟着走，哪里不动。",
      "This cover plate is 80 × 40 and 5 mm thick, with two holes for M5 bolts. It can be dimensioned from both ends, from the left end, or symmetric about its center: all three draw the same plate, and each sketch is fully defined. They differ only when a dimension changes: what follows, and what stays put.",
    ),
    // The schemes are named at about 40% and 50%: each is shown as it's said.
    show: ({ c, at }) => {
      at(0.4, () => c.showScheme("left"))
      at(0.48, () => c.showScheme("sym"))
    },
    params: (ctx) => (
      <>
        <SchemePicker {...ctx} />
        <p className="mt-2 text-small text-muted-foreground">{SCHEME_DIMS[ctx.s.scheme]}</p>
      </>
    ),
    body: byLocale(
      <>
        <p>两个 Ø5.5 的孔用来拧 M5 螺栓。三种标法画出来一模一样，区别只在改尺寸的时候。</p>
        <p>你希望它怎么变，就是设计意图。尺寸标在哪，就是把它写成规则。</p>
      </>,
      <>
        <p>The two Ø5.5 holes take M5 bolts. The three schemes draw the same plate; they differ only when a dimension changes.</p>
        <p>How you want it to change is the design intent. Where you put the dimensions writes it down as rules.</p>
      </>,
    ),
    task: { label: t("想自己看：切换三种标法，看尺寸和原点各在哪", "If you like: switch through the three schemes and see where the dimensions and the origin go"), done: (s) => s.seen.length === 3 },
    note: t(
      "上一节「几何约束与自由度」最后一步在一个矩形上看过同样的事。这一节换成一个要装到别处去的零件：意图要从它装在哪里推出来。",
      "The last step of “Geometric constraints and degrees of freedom” showed the same thing on a rectangle. This lesson uses a part that mounts on something else, so the intent has to come from where it goes.",
    ),
    noteTitle: t("接上一节", "From the last lesson"),
    terms: ["sketch"],
  },
  {
    title: t("改板长：意图露出来", "Change the length: the intent shows"),
    label: t("改尺寸", "Change"),
    say: t(
      "板长从 80 改成 120。从两头量，孔跟着两端走，孔距变成 80；从左端量，孔不动，板只往右长；对称的，孔距还是 40，两头各长 20。同一个改动，三种结果。",
      "Change the length from 80 to 120. Measured from both ends, the holes move out with the ends and the pitch becomes 80; from the left end, the holes stay put and the plate grows only to the right; symmetric, the pitch stays 40 and each end grows by 20. One change, three results.",
    ),
    // Each scheme grows as it's named: 「从两头量」 at about 15%, 「从左端量」 40%, 「对称的」 60%.
    show: ({ c, at }) => {
      at(0.14, () => c.lengthTo(MOUNTED_LENGTH))
      at(0.39, () => {
        c.showScheme("left", L0)
        c.lengthTo(MOUNTED_LENGTH)
      })
      at(0.57, () => {
        c.showScheme("sym", L0)
        c.lengthTo(MOUNTED_LENGTH)
      })
    },
    params: (ctx) => (
      <>
        <SchemePicker {...ctx} />
        <p className="mt-2 text-small text-muted-foreground">{SCHEME_TEXT[ctx.s.scheme]}</p>
        <LengthSlider {...ctx} hint={t("虚线是改之前的样子。也可以拖板右端的圆点。", "The dashed outline is the plate before the change. You can also drag the dot at the plate's right end.")} />
      </>
    ),
    body: byLocale(
      <p>改的是同一个数，三种标法给出三种结果。哪种对，要看这个零件要什么，下一步就看它装在哪。</p>,
      <p>The same number changes, and the three schemes give three results. Which one is right depends on what the part needs: the next step looks at what it mounts on.</p>,
    ),
    task: { label: t("想自己试：三种标法下各改一次板长", "If you like: change the length once in each of the three schemes"), done: (s) => s.tried.length === 3 },
    extra: (ctx) => (
      <>
        <Predict
          question={t("板长改成 120，哪种标法下两个孔还在板的正中间？", "At a length of 120, which scheme keeps both holes in the middle of the plate?")}
          options={SCHEMES.map((x) => x.label)}
          answer={2}
          explain={t(
            "对称约束让两孔的中点一直落在板的中心，加长的 40 平分到两头。从两头量时，孔跟着两端往外走，孔距从 40 变成 80；从左端量时，孔不动，多出的 40 全加在右边。",
            "The symmetric constraint keeps the holes' midpoint on the plate's center, so the extra 40 is split between the two ends. Measured from both ends, the holes move out with the ends and the pitch goes from 40 to 80; measured from the left end, the holes stay put and all 40 goes on the right.",
          )}
          onReveal={() => ctx.c.reveal("sym", L0, MOUNTED_LENGTH)}
        />
        <div className="mt-2 text-small text-muted-foreground">
          {t("已试：", "Tried: ")}
          {ctx.s.tried.length ? ctx.s.tried.map(schemeName).join(t("、", ", ")) : t("无", "none")}
        </div>
      </>
    ),
  },
  {
    title: t("意图从哪来：看它装在哪", "Where intent comes from: what the part mounts on"),
    label: t("装配关系", "Where it fits"),
    say: t(
      "盖板拧在底座上，底座的两个螺孔相距 40：孔距必须是 40，盖板还要居中。板长 120 时，从两头量的孔对不上，从左端量的偏到一边，只有对称的两条都满足。",
      "The cover is bolted onto a base whose two tapped holes are 40 apart: the pitch must be 40, and the cover must sit centered. At a length of 120, measured from both ends the holes miss, measured from the left end the plate sits off to one side, and only the symmetric scheme meets both.",
    ),
    // It starts measured from both ends (the bolts miss); 「从左端量」 at about 70%, 「只有对称」 at about 85%.
    show: ({ c, at }) => {
      at(0.68, () => c.showScheme("left"))
      at(0.8, () => c.showScheme("sym"))
    },
    params: (ctx) => (
      <>
        <SchemePicker {...ctx} />
        <LengthSlider {...ctx} />
        <Mounting s={ctx.s} />
        <MountHint
          s={ctx.s}
          ok={t(
            "孔距来自底座，所以把它直接标成一个尺寸；居中来自装配要求，所以用对称约束。两条要求，正好对应两条尺寸关系。",
            "The pitch comes from the base, so it's written as a dimension of its own; centering comes from how the part is mounted, so it's a symmetric constraint. Two requirements, two relationships in the sketch.",
          )}
        />
      </>
    ),
    body: byLocale(
      <p>盖板用两颗 M5 螺栓拧在底座上，底座的两个螺孔相距 40。这定下了两条要求：孔距必须是 40，不然螺栓穿不过去；盖板要在底座上居中，两边伸出一样长。</p>,
      <p>The cover plate is bolted onto a base with two M5 bolts, and the base's tapped holes are 40 apart. That sets two requirements: the pitch has to be 40, or the bolts won't go through; and the plate should sit centered on the base, reaching equally far each way.</p>,
    ),
    task: {
      label: t("想自己试：换回「从两头量」，拖板长，找出它装得上的那个长度", "If you like: go back to “From both ends”, drag the length, and find the one length where it goes on"),
      done: (s) => s.scheme === "ends" && measureOf(s).fits,
    },
    extra: ({ s }) =>
      s.scheme === "ends" && measureOf(s).fits ? (
        <Hint>
          {t(
            "只有板长 80 时装得上：孔距是算出来的，板长一变它就变。这块板的孔距要直接标出来。",
            "It goes on only at 80: the pitch is worked out, so it changes with the length. On this plate the pitch has to be a dimension of its own.",
          )}
        </Hint>
      ) : null,
    note: t(
      "直接决定零件能不能装上、能不能用的尺寸叫功能尺寸，比如这里的孔距。它们要从基准直接标出来，不要靠别的尺寸算出来。",
      "Dimensions that decide whether the part fits and works are called functional dimensions, like the pitch here. Give them directly from a datum; don't leave them to be worked out from other dimensions.",
    ),
    noteTitle: t("功能尺寸", "Functional dimensions"),
  },
  {
    title: t("要改的数，就该是一个尺寸", "A number that will change should be one dimension"),
    label: t("驱动尺寸", "Driving dim"),
    say: t(
      "底座换了，螺孔改成相距 50。从左端量，要改孔距，还要算出左孔到左端是 35，改两个数；对称的只改孔距一个数。以后会变的数，本身就该是一个尺寸。",
      "The base changes, and its tapped holes are now 50 apart. Measured from the left end, you change the pitch and also work out that the left hole is now 35 from the left end: two numbers. Symmetric, only the pitch changes: one number. A number that will change should be a dimension of its own.",
    ),
    // 「要改孔距」 at about 28%, 「算出左孔」 35%; 「对称的」 60%, 「只改孔距」 65%.
    show: ({ c, at }) => {
      at(0.25, () => c.dimTo("pitch", NEW_PITCH))
      at(0.33, () => c.dimTo("left", (MOUNTED_LENGTH - NEW_PITCH) / 2))
      at(0.57, () => c.showScheme("sym"))
      at(0.63, () => c.dimTo("pitch", NEW_PITCH))
    },
    seconds: 12,
    params: ({ s, c }) => (
      <>
        <div className="mt-2">
          {DIMS[s.scheme].map((id) =>
            id === "length" ? (
              <LengthSlider key={id} s={s} c={c} className="px-0" />
            ) : (
              <ParamSlider key={id} className="px-0" label={DIM_LABEL[id]} value={s[id]} min={DIM_RANGE[id][0]} max={DIM_RANGE[id][1]} onChange={(v) => c.setDim(id, v)} active={s.edited.includes(id)} />
            ),
          )}
        </div>
        <Mounting s={s} />
        <div className="mt-2 text-small text-muted-foreground">{byLocale(<>改了 {s.edited.length} 个尺寸</>, <>{s.edited.length === 1 ? "1 dimension" : `${s.edited.length} dimensions`} changed</>)}</div>
        <MountHint
          s={s}
          ok={
            s.scheme === "sym" && s.edited.length <= 1
              ? t("只改了孔距一个数。孔距会跟着底座变，所以它本来就该是一个尺寸。", "Only the pitch changed: one number. The pitch changes with the base, so it should be a dimension of its own.")
              : t(
                  `对上了，但改了 ${s.edited.length} 个数，还得先算：(${s.length} − ${NEW_PITCH}) ÷ 2 = ${fmt((s.length - NEW_PITCH) / 2)}。换到「关于中心对称」，只要改孔距。`,
                  `It lines up, but it took ${s.edited.length} changes and some arithmetic first: (${s.length} − ${NEW_PITCH}) ÷ 2 = ${fmt((s.length - NEW_PITCH) / 2)}. In “Symmetric”, only the pitch needs to change.`,
                )
          }
        />
      </>
    ),
    body: byLocale(
      <p>底座换了型号，螺孔改成相距 50，盖板得跟着改：孔要对上新底座，盖板仍然居中。下面记着改了几个数。</p>,
      <p>The base has changed to a model whose tapped holes are 50 apart, so the cover plate has to change too: the holes must meet the new base, and the plate must stay centered. The count shows how many numbers changed.</p>,
    ),
    task: {
      label: t("想自己试：换成「从两头量」，改尺寸让孔对上、也居中，数一数改了几个数", "If you like: switch to “From both ends”, edit it until the holes line up and the plate is centered, and count the changes"),
      done: (s) => s.scheme === "ends" && measureOf(s).fits,
    },
    extra: (ctx) => <SchemePicker {...ctx} className="mt-3" />,
    note: t(
      "以后可能要改的数，最好本身就是一个尺寸。要是它只能由别的尺寸算出来，每次改都得重算一遍，还容易漏掉一个。",
      "A number that may change later should be a dimension of its own. If it can only be worked out from other dimensions, every change means redoing the arithmetic, and it's easy to miss one.",
    ),
    noteTitle: t("经验", "Rule of thumb"),
  },
  {
    title: t("关系也是意图：两个孔一样大", "Relations are intent too: two holes the same size"),
    label: t("相等", "Equal"),
    say: t(
      "两个孔装同一种螺栓，就该一样大。螺栓换成 M6，孔改成 Ø6.6：各标各的，只改了第一个孔，第二个还是 Ø5.5，螺栓穿不过去；加上相等约束，改一个，另一个就跟着变。",
      "Both holes take the same bolt, so they should be the same size. Switch to M6 bolts, and the hole becomes Ø6.6: with each sized on its own, only the first one changes, the second stays Ø5.5, and the bolt won't go through. Tie them with an equal constraint, change one, and the other follows.",
    ),
    // 「只改了第一个孔」 at about 45%; 「加上相等约束」 75%, 「改一个」 85%.
    show: ({ c, at }) => {
      at(0.44, () => c.boltTo(6))
      at(0.73, () => c.setEqual(true))
      at(0.82, () => c.boltTo(6))
    },
    params: ({ s, c }) => (
      <>
        <Choice label={t("孔径", "Holes")}>
          <Segmented
            size="sm"
            value={s.equal ? "equal" : "apart"}
            onValueChange={(v) => c.setEqual(v === "equal")}
            options={[
              { value: "apart", label: t("各标各的", "Each its own") },
              { value: "equal", label: t("相等", "Equal") },
            ]}
            aria-label={t("孔径的标法", "How the hole sizes are given")}
          />
        </Choice>
        <Choice label={t("螺栓", "Bolts")}>
          <Segmented
            size="sm"
            value={s.bolt === 6 ? "6" : "5"}
            onValueChange={(v) => c.setBolt(v === "6" ? 6 : 5)}
            options={[
              { value: "5", label: "M5" },
              { value: "6", label: "M6" },
            ]}
            aria-label={t("螺栓规格", "Bolt size")}
          />
        </Choice>
        <div className="mt-3 flex flex-wrap gap-y-1">
          <Readout label={t("第一个孔", "Hole 1")} value={`Ø${fmt(s.dia1)}`} />
          <Readout label={t("第二个孔", "Hole 2")} value={`Ø${fmt(s.dia2)}`} tone={measureOf(s).boltFit[1] ? undefined : "warning"} />
        </div>
        <MountHint s={s} ok={s.bolt === 6 && s.equal ? t("「相等」把两个孔绑在一起：改一个，另一个跟着变。", "“Equal” ties the two holes together: change one and the other follows.") : null} />
      </>
    ),
    body: byLocale(
      <p>可以各标一个 Ø5.5，也可以只标一个，另一个加「相等」约束。换螺栓时改的是第一个孔的尺寸，看第二个孔怎样。</p>,
      <p>You can give each hole its own Ø5.5, or dimension one and tie the other to it with an “equal” constraint. Changing the bolt edits the first hole; watch the second.</p>,
    ),
    task: {
      label: t("想自己试：先「各标各的」换成 M6，再「相等」换成 M6，比一比第二个孔", "If you like: switch to M6 with “Each its own”, then again with “Equal”, and compare the second hole"),
      done: (s) => s.swapped,
    },
    note: t(
      "把两个孔放进同一个孔特征，或者做一个孔再阵列，效果一样：只有一个直径可改。M5、M6 的通孔按 GB/T 5277（ISO 273）的中等装配取 Ø5.5、Ø6.6。",
      "Putting both holes in one hole feature, or making one hole and patterning it, does the same: there's only one diameter to change. The M5 and M6 clearance holes are the medium series of ISO 273 (GB/T 5277): Ø5.5 and Ø6.6.",
    ),
    noteTitle: t("别的做法", "Other ways"),
    terms: ["hole", "pattern"],
  },
  {
    title: t("把尺寸拉到头", "Push the dimension to its limits"),
    label: t("拉到头", "Limits"),
    say: t(
      "标完尺寸，把它往大往小拉一拉，看在哪里坏。从左端量，右孔离左端一直是 60，板长短到 62，右孔就切穿了端面；对称的孔跟着板一起缩，要短到 45 左右才出问题。",
      "Once it's dimensioned, push it bigger and smaller and see where it breaks. Measured from the left end, the right hole stays 60 from that end, so at a length of 62 it cuts through the end face; in the symmetric scheme the holes move in with the plate, and nothing breaks until about 45.",
    ),
    // 「板长短到 62」 at about 47%, 「对称的」 at about 70%: the same 60 long plate, symmetric, is whole.
    show: ({ c, at }) => {
      at(0.44, () => c.lengthTo(60))
      at(0.66, () => c.showScheme("sym"))
    },
    params: (ctx) => {
      const broken = brokenText(ctx.s)
      return (
        <>
          <SchemePicker {...ctx} />
          <LengthSlider {...ctx} hint={t("板长能从 40 拉到 160。", "The length goes from 40 to 160.")} />
          {broken && <Hint tone="warning">{broken}</Hint>}
        </>
      )
    },
    body: byLocale(
      <p>标完尺寸，把关键尺寸往大、往小各改一次，看模型在哪里坏。坏之前的那一段，就是这套标法能用的范围。</p>,
      <p>Once it's dimensioned, push the key dimensions bigger and smaller and see where the model breaks. The range before it breaks is where the scheme works.</p>,
    ),
    task: { label: t("想自己试：把板长拖到最短和最长各一次", "If you like: drag the length to its shortest and its longest"), done: (s) => s.flexMin && s.flexMax },
    extra: (ctx) => (
      <>
        <Predict
          question={t("板长一路缩短，哪种标法最先出问题？", "As the length keeps shrinking, which scheme breaks first?")}
          options={SCHEMES.map((x) => x.label)}
          answer={1}
          explain={t(
            "从左端量时，右孔离左端一直是 60，板短到 62.75 右孔就破边。另外两种的孔跟着板一起缩，要短到 45.5 才出问题：从两头量是两孔撞在一起，对称方案是两个孔同时破边。",
            "Measured from the left end, the right hole always sits 60 from that end, so it breaks out once the plate is shorter than 62.75. In the other two the holes move in with the plate, and nothing breaks until 45.5: from both ends the holes run into each other, and in the symmetric scheme both holes break out at once.",
          )}
          onReveal={() => ctx.c.reveal("left", L0, 60)}
        />
        {ctx.s.flexMin && ctx.s.flexMax && (
          <Hint>
            {t(
              "每种标法都有坏的时候，区别在坏在哪里、离常用的尺寸有多远。把能用的范围写进参数说明，下一个改模型的人就不会踩上去。",
              "Every scheme breaks somewhere; what differs is where, and how far that is from the sizes you'll actually use. Write the working range into the parameter's description, and the next person to change the model won't walk into it.",
            )}
          </Hint>
        )}
      </>
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this plate, what to check in what comes back (the old quiz's misconceptions included). */
const IDEA: Idea = byLocale(
  {
    order: [
      "先从装配推出意图：孔距跟着底座，是 40；盖板在底座上居中；两个孔装同一种螺栓，一样大",
      "在上视基准面 XY 上画 80 × 40 的矩形，关于原点对称：原点就是板的中心",
      "向 +Z 拉伸 5，成板",
      "在顶面打两个 Ø5.5 通孔，在 X 轴上关于原点对称，孔距 40 直接标出来",
      "两个孔用同一个孔特征（或一个孔加阵列），只留一个孔径；板长、孔距、孔径做成参数",
      "把参数往大往小改一改，看孔会不会跑偏、破边",
    ],
    prompt:
      "建一块盖板，用两颗 M5 螺栓拧在底座上，底座的两个螺孔相距 40。在上视基准面（XY，Z 朝上）上画一个关于原点对称的矩形，长 80（沿 X）、宽 40（沿 Y），向 +Z 拉伸 5。在顶面打两个 Ø5.5 的通孔，圆心在 (−P/2, 0) 和 (P/2, 0)。把板长、孔距、孔径做成参数 L = 80、P = 40、D = 5.5：孔距直接用 P，不要用板长减去孔到板端的距离去算；两个孔用同一个孔特征，或者一个孔加阵列，只有一个孔径 D。建完先量孔距和两个孔各自到板端的距离；再依次把 L 改成 120、P 改成 50、D 改成 6.6，每改一次都重新量一遍，报给我。",
    check: [
      "孔距是不是 40：让它量出来，别只看截图",
      "L 改成 120 以后，孔距还是 40，两个孔离各自板端一样远（各 40）。孔跟着板端往外走，说明孔距是用板长减边距算出来的；板只往一边长，说明孔从一端量起。两种装到底座上都会对不上或偏到一边",
      "完全定义不等于意图对：同一个形状有好几种完全定义的标法，看的是改尺寸时哪里跟着走、哪里不动",
      "D 改成 6.6，两个孔都要变。只变了一个，说明两个孔各标各的，换螺栓时会漏改",
      "往小改到头：孔距 40、孔径 5.5 时，L 短到 45 左右孔就破边。能用的范围写进参数说明",
    ],
  },
  {
    order: [
      "Work the intent out from the assembly first: the pitch follows the base, 40; the cover sits centered on the base; both holes take the same bolt, so they're the same size",
      "On the Top plane, XY, sketch an 80 × 40 rectangle symmetric about the origin: the origin is the plate's center",
      "Extrude it 5 toward +Z into a plate",
      "In the top face, add two Ø5.5 through holes on the X axis, symmetric about the origin, with the 40 pitch dimensioned directly",
      "Make both holes one hole feature (or one hole and a pattern), so there's one diameter; make the length, pitch and diameter parameters",
      "Push the parameters bigger and smaller, and watch whether the holes drift or break out",
    ],
    prompt:
      "Build a cover plate that bolts onto a base with two M5 bolts; the base's two tapped holes are 40 apart. On the Top plane (XY, Z up), sketch a rectangle symmetric about the origin, 80 long along X and 40 wide along Y, and extrude it 5 toward +Z. In the top face, add two Ø5.5 through holes centered at (−P/2, 0) and (P/2, 0). Make the length, pitch and hole diameter parameters L = 80, P = 40, D = 5.5: use P for the pitch directly, don't work it out from the length minus the holes' distances to the ends; make both holes one hole feature, or one hole and a pattern, with a single diameter D. When it's built, measure the pitch and each hole's distance to its end of the plate; then change L to 120, P to 50 and D to 6.6 in turn, measure again after each change, and report back.",
    check: [
      "Is the pitch 40? Have it measured, don't go by a screenshot",
      "With L at 120, the pitch is still 40 and each hole is the same distance from its end (40 each). Holes that move out with the ends mean the pitch was worked out from the length minus the end distances; a plate that grows to one side only means the holes were placed from one end. Either way it misses the base or sits off to one side",
      "Fully defined isn't the same as the right intent: one shape can be fully defined in several ways, and what matters is what follows and what stays put when a dimension changes",
      "With D at 6.6, both holes must change. If only one did, the holes were sized separately, and a bolt change will miss one",
      "Push it down: with a pitch of 40 and Ø5.5 holes, the holes break out once L is down to about 45. Write the working range into the parameter's description",
    ],
  },
)

const lesson: LessonDef<IntentState, DesignIntentScene> = {
  id: "design-intent",
  codes: ["1.1.5"],
  title: t("设计意图入门", "Design intent"),
  create: (v, emit) => new DesignIntentScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "完全定义只说明形状定死了；设计意图说的是改的时候怎样变：哪里跟着走，哪里不动",
      "尺寸从功能来：要和别的零件对上的数（比如孔距）直接标出来，以后要改的数最好本身就是一个尺寸",
      "对称、相等这些关系也是意图；标完把关键尺寸往大往小改一改，看它在哪里坏",
    ],
    [
      "Fully defined only means the shape is fixed; design intent is how it changes: what follows and what stays put",
      "Dimensions come from function: numbers that must match another part (like a hole pitch) are given directly, and a number that may change should be a dimension of its own",
      "Relationships such as symmetric and equal are intent too; once it's dimensioned, push the key dimensions bigger and smaller to see where it breaks",
    ],
  ),
  next: {
    to: learnPath.card("1.1.6"),
    label: t("参数与方程", "Parameters and equations"),
    text: t("给关键尺寸起名字，用公式把别的尺寸绑在它上面。", "Name the key dimensions, and tie the others to them with equations."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
      <SceneChip>
        <PenLine className="text-primary" />
        {t("盖板 · ", "Cover plate · ")}
        {s.step === 4 ? (s.equal ? t("孔径相等", "Equal holes") : t("孔径各标各的", "Holes sized apart")) : schemeName(s.scheme)}
      </SceneChip>
      <StatusChip s={s} />
    </div>
  ),
}

function StatusChip({ s }: { s: IntentState }) {
  const m = measureOf(s)
  if (m.clash) return <SceneChip className="text-destructive">{t("两孔相交", "Holes overlap")}</SceneChip>
  if (m.breakout) return <SceneChip className="text-destructive">{t("孔破边", "Hole breaks out")}</SceneChip>
  if (!withBase(s.step)) return <SceneChip>{t("完全定义", "Fully defined")}</SceneChip>
  if (m.fits) return <SceneChip>{t("装得上 · 居中", "Fits · centered")}</SceneChip>
  if (!m.boltFit[0] || !m.boltFit[1]) return <SceneChip className="text-destructive">{t("螺栓穿不过", "Bolts won't go in")}</SceneChip>
  return <SceneChip className="text-warning">{t("没有居中", "Not centered")}</SceneChip>
}

export default lesson
