import { PenLine } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import { learnPath } from "@/lib/learn-paths"
import { DIMS, HOLE, L0, PITCH0, fmt, type DimId, type Scheme } from "./design-intent.layout"
import { DesignIntentScene, MOUNTED_LENGTH, NEW_PITCH, lengthRange, measureOf, withBase, type IntentState } from "./design-intent.scene"
import type { LessonDef, StepCtx } from "./types"

/**
 * 1.1.5 「设计意图入门」: the same cover plate dimensioned three ways, then
 * changed the way real parts get changed. Design intent is what should
 * follow and what should stay put; the part's function decides it.
 */
type Ctx = StepCtx<IntentState, DesignIntentScene>

const SCHEMES: { value: Scheme; label: string }[] = [
  { value: "ends", label: t("从两头量", "From both ends") },
  { value: "left", label: t("从左端量", "From the left end") },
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

function SchemePicker({ s, c }: Ctx) {
  return <Segmented className="mt-3" size="sm" value={s.scheme} onValueChange={(v) => c.setScheme(v)} options={SCHEMES} aria-label={t("标法", "Dimensioning scheme")} />
}

function LengthSlider({ s, c, hint }: Ctx & { hint?: string }) {
  const [min, max] = lengthRange(s.step)
  return <ParamSlider className="mt-3 px-0" label={t("板长", "Length")} value={s.length} min={min} max={max} onChange={(v) => c.setLength(v)} hint={hint} />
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

function Broken({ s }: { s: IntentState }) {
  const m = measureOf(s)
  if (m.clash) return <Hint tone="warning">{t("两个孔撞到一起了：孔距小于一个孔径。", "The two holes run into each other: they're less than one hole diameter apart.")}</Hint>
  if (m.breakout) return <Hint tone="warning">{t("孔破边了：孔离板端不到半个孔径，切穿了端面。", "A hole breaks out: it's less than half a diameter from the end, so it cuts through the end face.")}</Hint>
  return null
}

const lesson: LessonDef<IntentState, DesignIntentScene> = {
  id: "design-intent",
  codes: ["1.1.5"],
  title: t("设计意图入门", "Design intent"),
  create: (v, emit) => new DesignIntentScene(v, emit),
  steps: [
    {
      title: t("同一块盖板，三种标法", "One cover plate, three ways to dimension it"),
      body: byLocale(
        <>
          <p>这块盖板 80 × 40 × 5，两个 Ø5.5 的孔用来拧 M5 螺栓。</p>
          <p>下面三种标法画出来一模一样，草图都是完全定义。区别只在改尺寸的时候：哪里跟着走，哪里不动。</p>
          <p>你希望它怎么变，就是设计意图。尺寸标在哪，就是把它写成规则。</p>
        </>,
        <>
          <p>This cover plate is 80 × 40 × 5, with two Ø5.5 holes for M5 bolts.</p>
          <p>The three schemes below draw exactly the same plate, and each sketch is fully defined. They differ only when a dimension changes: what follows, and what stays put.</p>
          <p>How you want it to change is the design intent. Where you put the dimensions writes it down as rules.</p>
        </>,
      ),
      task: { label: t("切换三种标法，看尺寸标在哪", "Switch through the three schemes and see where the dimensions go"), done: (s) => s.seen.length === 3 },
      extra: (ctx) => (
        <>
          <SchemePicker {...ctx} />
          <p className="mt-3 text-body">{SCHEME_DIMS[ctx.s.scheme]}</p>
        </>
      ),
      note: t(
        "上一节「几何约束与自由度」最后一步在一个矩形上看过同样的事。这一节换成一个要装到别处去的零件：意图要从它装在哪里推出来。",
        "The last step of “Geometric constraints and degrees of freedom” showed the same thing on a rectangle. This lesson uses a part that mounts on something else, so the intent has to come from where it goes.",
      ),
      noteTitle: t("接上一节", "From the last lesson"),
      terms: ["sketch"],
    },
    {
      title: t("改板长：意图露出来", "Change the length: the intent shows"),
      body: byLocale(
        <>
          <p>把板长从 80 改成别的值，三种标法会给出三种结果。虚线是改之前的样子。</p>
          <p>可以拖滑杆，也可以直接拖板右端的圆点。</p>
        </>,
        <>
          <p>Change the length from 80 to something else, and the three schemes give three different results. The dashed outline is the plate before the change.</p>
          <p>Use the slider, or drag the dot at the plate's right end.</p>
        </>,
      ),
      task: { label: t("三种标法下各改一次板长", "Change the length once in each of the three schemes"), done: (s) => s.tried.length === 3 },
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
            onReveal={() => ctx.c.reveal("sym", MOUNTED_LENGTH)}
          />
          <SchemePicker {...ctx} />
          <p className="mt-3 text-body">{SCHEME_TEXT[ctx.s.scheme]}</p>
          <LengthSlider {...ctx} />
          <div className="mt-2 text-small text-muted-foreground">
            {t("已试：", "Tried: ")}
            {ctx.s.tried.length ? ctx.s.tried.map(schemeName).join(t("、", ", ")) : t("无", "none")}
          </div>
        </>
      ),
    },
    {
      title: t("意图从哪来：看它装在哪", "Where intent comes from: what the part mounts on"),
      body: byLocale(
        <>
          <p>盖板用两颗 M5 螺栓拧在底座上，底座的两个螺孔相距 40。这定下了两条要求：孔距必须是 40，不然螺栓穿不过去；盖板要在底座上居中，两边伸出一样长。</p>
          <p>板长已经改成 120。哪种标法两条都满足？</p>
        </>,
        <>
          <p>The cover plate is bolted onto a base with two M5 bolts, and the base's tapped holes are 40 apart. That sets two requirements: the pitch has to be 40, or the bolts won't go through; and the plate should sit centered on the base, reaching equally far each way.</p>
          <p>The length is now 120. Which scheme meets both?</p>
        </>,
      ),
      task: {
        label: t("选一种标法，让板长不是 80 时孔对得上、也居中", "Pick a scheme where, at a length other than 80, the holes line up and the plate stays centered"),
        done: (s) => withBase(s.step) && s.basePitch === PITCH0 && s.length !== L0 && measureOf(s).fits,
      },
      extra: (ctx) => (
        <>
          <SchemePicker {...ctx} />
          <LengthSlider {...ctx} />
          <Mounting s={ctx.s} />
          {measureOf(ctx.s).fits && ctx.s.length !== L0 && (
            <Hint>
              {t(
                "孔距来自底座，所以把它直接标成一个尺寸；居中来自装配要求，所以用对称约束。两条要求，正好对应两条尺寸关系。",
                "The pitch comes from the base, so it's written as a dimension of its own; centering comes from how the part is mounted, so it's a symmetric constraint. Two requirements, two relationships in the sketch.",
              )}
            </Hint>
          )}
        </>
      ),
      note: t(
        "直接决定零件能不能装上、能不能用的尺寸叫功能尺寸，比如这里的孔距。它们要从基准直接标出来，不要靠别的尺寸算出来。",
        "Dimensions that decide whether the part fits and works are called functional dimensions, like the pitch here. Give them directly from a datum; don't leave them to be worked out from other dimensions.",
      ),
      noteTitle: t("功能尺寸", "Functional dimensions"),
    },
    {
      title: t("要改的数，就该是一个尺寸", "A number that will change should be one dimension"),
      body: byLocale(
        <>
          <p>底座换了型号，螺孔改成相距 50，盖板得跟着改。</p>
          <p>用当前这种标法，改它自己的尺寸：让孔对上新底座，盖板仍然居中。下面记着改了几个数。</p>
        </>,
        <>
          <p>The base has changed to a model whose tapped holes are 50 apart, so the cover plate has to change too.</p>
          <p>In the current scheme, edit its own dimensions so the holes meet the new base and the plate stays centered. The count below shows how many numbers you changed.</p>
        </>,
      ),
      task: { label: t(`让孔对上孔距 ${NEW_PITCH} 的底座，并且居中`, `Line the holes up with the ${NEW_PITCH} mm base, with the plate centered`), done: (s) => s.basePitch === NEW_PITCH && measureOf(s).fits },
      extra: (ctx) => {
        const { s, c } = ctx
        const done = measureOf(s).fits
        return (
          <>
            <SchemePicker {...ctx} />
            {DIMS[s.scheme].map((id) =>
              id === "length" ? (
                <LengthSlider key={id} {...ctx} />
              ) : (
                <ParamSlider key={id} className="mt-3 px-0" label={DIM_LABEL[id]} value={s[id]} min={DIM_RANGE[id][0]} max={DIM_RANGE[id][1]} onChange={(v) => c.setDim(id, v)} active={s.edited.includes(id)} />
              ),
            )}
            <Mounting s={s} />
            <div className="mt-2 text-small text-muted-foreground">{byLocale(<>改了 {s.edited.length} 个尺寸</>, <>{s.edited.length === 1 ? "1 dimension" : `${s.edited.length} dimensions`} changed</>)}</div>
            {done && (
              <Hint>
                {s.scheme === "sym" && s.edited.length <= 1
                  ? t("只改了孔距一个数。孔距会跟着底座变，所以它本来就该是一个尺寸。", "Only the pitch changed: one number. The pitch changes with the base, so it should be a dimension of its own.")
                  : t(
                      `对上了，但改了 ${s.edited.length} 个数，还得先算：(${s.length} − ${NEW_PITCH}) ÷ 2 = ${fmt((s.length - NEW_PITCH) / 2)}。换到「关于中心对称」再试一次，只要改孔距。`,
                      `It lines up, but it took ${s.edited.length} changes and some arithmetic first: (${s.length} − ${NEW_PITCH}) ÷ 2 = ${fmt((s.length - NEW_PITCH) / 2)}. Try again in “Symmetric”: only the pitch needs to change.`,
                    )}
              </Hint>
            )}
          </>
        )
      },
      note: t(
        "以后可能要改的数，最好本身就是一个尺寸。要是它只能由别的尺寸算出来，每次改都得重算一遍，还容易漏掉一个。",
        "A number that may change later should be a dimension of its own. If it can only be worked out from other dimensions, every change means redoing the arithmetic, and it's easy to miss one.",
      ),
      noteTitle: t("经验", "Rule of thumb"),
    },
    {
      title: t("关系也是意图：两个孔一样大", "Relations are intent too: two holes the same size"),
      body: byLocale(
        <>
          <p>两个孔装的是同一种螺栓，它们应该一样大。这也是一条意图。</p>
          <p>可以各标一个 Ø5.5，也可以只标一个，另一个加「相等」约束。现在螺栓要换成 M6，通孔改成 Ø6.6。改的是第一个孔的尺寸，看第二个孔怎样。</p>
        </>,
        <>
          <p>Both holes take the same bolt, so they should be the same size. That's an intent too.</p>
          <p>You can give each its own Ø5.5, or dimension one and tie the other to it with an “equal” constraint. Now the bolts change to M6, so the clearance hole becomes Ø6.6. The edit goes on the first hole; watch the second.</p>
        </>,
      ),
      task: { label: t("在「相等」下把螺栓换成 M6", "Switch to M6 bolts with “Equal” on"), done: (s) => s.swapped },
      extra: ({ s, c }) => {
        const m = measureOf(s)
        return (
          <>
            <Segmented
              className="mt-3"
              size="sm"
              value={s.equal ? "equal" : "apart"}
              onValueChange={(v) => c.setEqual(v === "equal")}
              options={[
                { value: "apart", label: t("各标各的", "Each its own") },
                { value: "equal", label: t("相等", "Equal") },
              ]}
              aria-label={t("孔径的标法", "How the hole sizes are given")}
            />
            <div className="mt-3">
              <Button size="sm" variant="secondary" onClick={() => c.swapBolt()}>
                {s.bolt === 5 ? t("换成 M6", "Switch to M6") : t("换回 M5", "Back to M5")}
              </Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-y-1">
              <Readout label={t("第一个孔", "Hole 1")} value={`Ø${fmt(s.dia1)}`} />
              <Readout label={t("第二个孔", "Hole 2")} value={`Ø${fmt(s.dia2)}`} tone={m.boltFit[1] ? undefined : "warning"} />
            </div>
            {s.bolt === 6 &&
              (s.equal ? (
                <Hint>{t("「相等」把两个孔绑在一起：改一个，另一个跟着变。", "“Equal” ties the two holes together: change one and the other follows.")}</Hint>
              ) : (
                <Hint tone="warning">
                  {t(
                    `第二个孔还是 Ø${fmt(HOLE[5])}，M6 螺栓穿不过去。两个尺寸各管各的，改了一个，另一个不会知道。`,
                    `The second hole is still Ø${fmt(HOLE[5])}, so the M6 bolt won't go through. Two separate dimensions don't know about each other: change one, and the other stays as it was.`,
                  )}
                </Hint>
              ))}
          </>
        )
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
      body: byLocale(
        <>
          <p>标完尺寸，把关键尺寸往大、往小各改一次，看模型在哪里坏。坏之前的那一段，就是这套标法能用的范围。</p>
          <p>板长现在能从 40 拖到 160。</p>
        </>,
        <>
          <p>Once it's dimensioned, push the key dimensions bigger and smaller and see where the model breaks. The range before it breaks is where the scheme works.</p>
          <p>The length now goes from 40 to 160.</p>
        </>,
      ),
      task: { label: t("把板长拖到最短和最长各一次", "Drag the length to its shortest and its longest"), done: (s) => s.flexMin && s.flexMax },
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
            onReveal={() => ctx.c.reveal("left", 60)}
          />
          <SchemePicker {...ctx} />
          <LengthSlider {...ctx} />
          <Broken s={ctx.s} />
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
  ],
  quiz: [
    {
      q: t("下面哪一句最接近「设计意图」？", "Which of these comes closest to “design intent”?"),
      options: byLocale(
        ["草图完全定义，没有蓝色的线", "改尺寸时，模型按你希望的方式变：该跟着走的跟着走，该不动的不动", "尽量多用几何约束，少标尺寸"],
        ["The sketch is fully defined, with no blue lines left", "When a dimension changes, the model changes the way you meant: what should follow follows, and what should stay put stays", "Use as many geometric constraints and as few dimensions as possible"],
      ),
      answer: 1,
      explain: t(
        "完全定义只说明形状定死了。同一个形状可以有好几种完全定义的标法，改的时候表现完全不同。约束和尺寸都是表达意图的工具，用哪种要看你希望它怎么变。",
        "Fully defined only means the shape is fixed. One shape can be fully defined in several ways that behave completely differently when something changes. Constraints and dimensions are both tools for writing down intent; which to use depends on how you want it to change.",
      ),
    },
    {
      q: t(
        "一块盖板要拧在电路板的两个安装孔上，电路板的孔距是定的。盖板草图里最该直接标出来的是哪个尺寸？",
        "A cover screws onto a circuit board's two mounting holes, and the board's hole pitch is fixed. Which dimension should the cover's sketch give directly?",
      ),
      options: byLocale(["每个孔到盖板边的距离", "两个孔之间的孔距", "盖板的总长"], ["Each hole's distance from the cover's edge", "The pitch between the two holes", "The cover's overall length"]),
      answer: 1,
      explain: t(
        "孔距由电路板决定，是功能尺寸，直接标出来，改板长、改边距都不会动它。只标孔到边的距离，孔距就成了算出来的数，盖板一改它就跟着变，孔就对不上了。",
        "The pitch is set by the board, so it's a functional dimension: give it directly, and changing the length or the edge distances won't touch it. Give only the distances to the edges, and the pitch becomes a derived number that changes whenever the cover does, so the holes stop lining up.",
      ),
    },
    {
      q: t("两个孔装同一种螺钉，以后可能换规格。孔径怎么标最好？", "Two holes take the same screw, and the screw size may change later. What's the best way to give the hole sizes?"),
      options: byLocale(
        ["两个孔各标一个直径", "标一个直径，另一个用「相等」约束，或者放进同一个孔特征", "先不标直径，拉伸切除时再定"],
        ["Give each hole its own diameter", "Give one diameter and tie the other with “equal”, or put both in one hole feature", "Leave the diameters out for now and decide when cutting"],
      ),
      answer: 1,
      explain: t(
        "「一样大」是一条关系，用相等约束或同一个特征来表达，改一处两个孔一起变。各标各的，改了一个另一个不会跟着；不标直径，草图就是欠定义，孔多大没有依据。",
        "“The same size” is a relationship: express it with an equal constraint or a single feature, and one edit changes both holes. With separate dimensions, changing one leaves the other behind; with no diameter, the sketch is under-defined and nothing says how big the holes are.",
      ),
    },
  ],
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
