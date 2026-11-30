import { Layers } from "lucide-react"
import { Segmented } from "@/components/ui/segmented"
import { Switch } from "@/components/ui/switch"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { HALF_L, foldEndY, minRadiusTowards, shoulderR, type Dir } from "./offset-thicken.section"
import { CLEAN_CUT, OffsetScene, fails, folds, shoulderWall, type OffsetState } from "./offset-thicken.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.2.4 「偏移与加厚」: offset → the radius of curvature → the swallowtail → inward or outward → shells →
 * three fixes. Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step thickens, slides
 * the section, flips the direction or tries a fix, and the wall can be turned at any time. A wall past
 * the smallest radius on the side it goes to (the left shoulder inward, the groove outward) crosses
 * itself, drawn in the section and labelled in the scene.
 *
 * The numbers in `say` (R 1.5 at the front, 5 mm groove, 2.5 mm wall) come from offset-thicken.section.ts.
 */
type Ctx = StepCtx<OffsetState, OffsetScene>

const f1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1)

function Thickness({ s, c }: Ctx) {
  return <ParamSlider className="mt-2 px-0" label={t("壁厚 d", "Wall thickness d")} value={s.d} min={0.2} max={8} step={0.1} onChange={(v) => c.setD(v)} />
}

/** Why the thicken fails, when it does. */
function FoldHint({ s }: { s: OffsetState }) {
  if (!fails(s)) return null
  const R = f1(minRadiusTowards(s.r0, s.dir))
  const d = f1(s.d)
  return (
    <Hint tone="warning">
      {s.dir === "in"
        ? t(
            `失败：壁厚 ${d} mm 大于左肩最紧处的半径 ${R} mm。朝圆心偏移，半径成了 ${R} − ${d}，小于 0：内表面在那里折回来、自己交叉，加厚做不出来。`,
            `Failed: the ${d} mm wall is more than the ${R} mm radius at the tightest point of the left shoulder. Towards the centre the radius becomes ${R} − ${d}, below 0: the inside folds back and crosses itself there, and the thicken can't be built.`,
          )
        : t(
            `失败：壁厚 ${d} mm 大于凹槽的半径 ${R} mm。凹槽的圆心在外面，向外偏移正朝着它，半径成了负数，偏出来的面自己交叉。`,
            `Failed: the ${d} mm wall is more than the groove's ${R} mm radius. The groove's centre is outside, so an outward offset heads straight for it, the radius goes negative, and the offset crosses itself.`,
          )}
    </Hint>
  )
}

function Status({ s }: { s: OffsetState }) {
  const rmin = minRadiusTowards(s.r0, s.dir)
  const sep = s.separate && s.dir === "in"
  const bad = fails(s)
  return (
    <>
      <div className="mt-3 rounded-md bg-sunken px-3 py-2">
        <Readout label={t("偏移侧最小 R", "Smallest R on the offset side")} value={f1(rmin)} unit="mm" />
        <Readout label="d / R" value={(s.d / rmin).toFixed(2)} tone={bad ? "warning" : "success"} />
        {!bad && (
          <div className="mt-1 text-small">
            {sep
              ? t("内表面单独构建：不再是等距面，但能成实体。", "Inside built on its own: no longer an exact offset, but it makes a valid solid.")
              : t("d 小于 R：可以加厚。", "d is smaller than R: the thicken works.")}
          </div>
        )}
      </div>
      <FoldHint s={s} />
    </>
  )
}

function DirSwitch({ s, c }: Ctx) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("方向", "Direction")}</span>
      <Segmented
        size="sm"
        aria-label={t("偏移方向", "Offset direction")}
        value={s.dir}
        onValueChange={(d: Dir) => c.setDir(d)}
        options={[
          { value: "in", label: t("向内", "Inward") },
          { value: "out", label: t("向外", "Outward") },
        ]}
      />
    </div>
  )
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: string }) {
  return (
    <label className="mt-3 flex items-center gap-2 text-small">
      <Switch checked={checked} onCheckedChange={onChange} />
      {children}
    </label>
  )
}

/** 燕尾: the section can slide along the body; this section's shoulder against the wall. */
function SectionParams({ s, c }: Ctx) {
  const R = shoulderR(s.r0, s.cut)
  const len = s.dir === "in" ? Math.max(0, foldEndY(s.r0, s.d) + HALF_L) : 0
  const knot = s.dir === "in" && R < s.d
  return (
    <>
      <ParamSlider
        className="mt-2 px-0"
        label={t("剖切位置 Y", "Section position Y")}
        value={s.cut}
        min={-HALF_L}
        max={HALF_L - 10}
        step={1}
        onChange={(v) => c.setCut(v)}
        hint={t(`前端 Y = −${HALF_L}，肩部最紧。`, `The front is Y = −${HALF_L}, where the shoulder is tightest.`)}
      />
      <Thickness s={s} c={c} />
      <div className="mt-3 rounded-md bg-sunken px-3 py-2">
        <Readout label={t("此剖面肩部 R", "Shoulder R at this section")} value={f1(R)} unit="mm" tone={knot ? "warning" : "success"} />
        <Readout label={t("打结的长度", "Length that knots")} value={f1(len)} unit={`/ ${2 * HALF_L} mm`} />
      </div>
      {knot ? (
        <Hint tone="warning">
          {t(
            `这个剖面自交：肩部半径 ${f1(R)} mm 小于壁厚 ${f1(s.d)} mm。往后挪，到半径大过壁厚的地方，环就没了；但前面那一段照样打结，整张面还是加厚不了。`,
            `This section crosses itself: the shoulder's ${f1(R)} mm radius is less than the ${f1(s.d)} mm wall. Slide back to where the radius beats the wall and the loop goes, but the part in front still knots, so the surface as a whole still can't be thickened.`,
          )}
        </Hint>
      ) : (
        folds(s) && (
          <Hint>
            {t(
              `这个剖面不打结，可前面还有 ${f1(len)} mm 长的一段会翻折，加厚照样失败。`,
              `This section is clean, but ${f1(len)} mm in front of it still folds over, so the thicken still fails.`,
            )}
          </Hint>
        )
      )}
    </>
  )
}

const STEPS: StepDef<OffsetState, OffsetScene>[] = [
  {
    title: t("偏移：沿法向走同样远", "Offset: every point moves the same distance along its normal"),
    label: t("偏移", "Offset"),
    say: t(
      "外观面只是一层皮，零件还要壁厚。加厚，就是把面上每个点沿法向挪同样的距离，得到内表面，再和外表面封成实体。",
      "A styling surface is only a skin, and the part needs a wall. Thickening moves every point the same distance along its normal to make the inside surface, then closes the two into a solid.",
    ),
    // 「沿法向挪同样的距离」 starts a little before halfway (by the clip).
    show: ({ c, at }) => at(0.47, () => c.thickenTo(1)),
    params: (ctx) => (
      <>
        <Thickness {...ctx} />
        <Status s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>前端剖面上的细线是法向，每根一样长。粗线是外表面，蓝线是偏移出来的内表面，两条线之间填色的就是壁。</p>
        <p>加厚、抽壳和曲面偏移，底下都是这一个运算：加厚从一张面出发，抽壳从实体的所有面出发。</p>
      </>,
      <>
        <p>The thin lines on the section at the front are the normals, all the same length. The heavy line is the outside surface, the blue line the offset inside, and the filled band between them is the wall.</p>
        <p>Thicken, shell and surface offset all rest on this one operation: thicken starts from a single surface, shell from every face of a solid.</p>
      </>,
    ),
    task: { label: t("想自己试：拖动内表面上的圆点，改变壁厚", "If you like: drag the dot on the inside curve to change the wall thickness"), done: (s) => s.dragged },
    terms: ["thicken", "shell"],
  },
  {
    title: t("曲率半径决定能偏多远", "The radius of curvature sets how far you can offset"),
    label: t("曲率半径", "Radius"),
    say: t(
      "圆弧朝圆心那边偏移，半径就少一个壁厚；背着圆心偏，半径变大。所以要看偏移那一侧最小的半径。左肩前端只有 1.5 mm，壁厚加到 2.5 mm，那里就打结了。",
      "Offset an arc towards its centre and its radius shrinks by the wall; away from the centre, it grows. So watch the smallest radius on the side you offset to. The left shoulder is only 1.5 mm at the front: at a 2.5 mm wall, it ties a knot.",
    ),
    // 「壁厚加到 2.5 mm」 starts about three quarters in (by the clip).
    show: ({ c, at }) => at(0.77, () => c.thickenTo(2.5)),
    params: (ctx) => (
      <>
        <Thickness {...ctx} />
        <Status s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>写成式子：朝圆心偏，半径变成 R − d；背着圆心偏，变成 R + d。R − d 小于 0，点沿法向走过了圆心，偏移就倒着走了。</p>
        <p>剖面上标出了每段圆弧的半径，灰色的是背着圆心的弧，偏多少都没事。向内偏时左肩最紧，而且越往前越紧。直线和平面的曲率是 0，偏多远都不会打结。</p>
      </>,
      <>
        <p>As formulas: towards the centre, the radius becomes R − d; away from it, R + d. When R − d drops below 0, the points travel past the centre along their normals and the offset runs backwards.</p>
        <p>
          The section is labelled with every arc's radius; the grey ones curve away from the offset and never mind how far it goes. Offsetting inward, the left shoulder is the tightest, and tighter still towards
          the front. Lines and planes have zero curvature: they never knot, however far you offset.
        </p>
      </>,
    ),
    task: { label: t("想自己试：把壁厚加到左肩打结", "If you like: thicken the wall until the left shoulder ties a knot"), done: (s) => s.sawFold },
    extra: ({ c }) => (
      <Predict
        question={t("壁厚从 1 mm 加到 2.5 mm，左肩（R 1.5）的内侧会怎样？", "You take the wall from 1 mm to 2.5 mm. What happens inside the left shoulder (R 1.5)?")}
        options={byLocale(
          ["内侧圆角变成 R 0，成了尖角就完事", "偏移在那里折回来、自己打结，加厚做不出来", "内表面整体往下平移，没有变化"],
          ["The inside fillet becomes R 0, a sharp corner, and that's that", "The offset doubles back and crosses itself there, so the thicken can't be built", "The inside surface just moves down as a whole, nothing else changes"],
        )}
        answer={1}
        explain={t(
          "R − d 成了负数：点沿法向走过了圆心，偏移曲线倒着走了一段，和两边交叉成一个小环。曲面偏移出来的面会自己穿过自己。",
          "R − d has gone negative: the points travel past the centre along their normals, so the offset runs backwards for a stretch and crosses the curve on either side, making a small loop. The offset surface passes through itself.",
        )}
        onReveal={() => c.thickenTo(2.5, 900, true)}
      />
    ),
  },
  {
    title: t("燕尾：自交的小环", "The swallowtail: a loop that crosses itself"),
    label: t("自交", "Self-intersection"),
    say: t(
      "放大左肩看：内侧曲线走过了圆心，掉头和自己交叉，绕出一个小环，形状像燕尾。肩部越往后越松，把剖面往后挪，到半径大过壁厚的地方，环就没了。",
      "Close up on the left shoulder: past the centre, the inside curve turns back and crosses itself, a small loop shaped like a swallowtail. The shoulder loosens towards the back: slide the section back to where the radius beats the wall, and the loop is gone.",
    ),
    // 「把剖面往后挪」 two thirds in; the loop goes during 「到半径大过壁厚的地方」 (by the clip).
    show: ({ c, at }) => at(0.68, () => c.cutTo(CLEAN_CUT, 3000)),
    params: (ctx) => <SectionParams {...ctx} />,
    body: byLocale(
      <>
        <p>红色小环是多出来、方向反了的那一段。偏移距离正好等于半径时，这段圆弧缩成一个点，内侧成了尖角；再大，就倒过来绕出环。</p>
        <p>曲面上的红带是偏移会翻折的地方，只占前面一段。剖面上看不到环，不等于整张面都没事。</p>
      </>,
      <>
        <p>The red loop is the extra piece that runs the wrong way. When the offset equals the radius exactly, the arc shrinks to a point and the inside gets a sharp corner; any further, and it turns back into a loop.</p>
        <p>The red band on the surface is where the offset folds over, only along the front part. No loop in one section doesn't mean the whole surface is fine.</p>
      </>,
    ),
    task: { label: t("想自己试：壁厚加到 3 mm，再往后找一个不打结的剖面", "If you like: take the wall to 3 mm, then find a section further back without a knot"), done: (s) => s.foundClean },
    note: t(
      "曲线偏移时，Rhino 的 Offset 会在曲率半径等于偏移距离的地方自动剪掉小环；曲面偏移（OffsetSrf）、加厚和抽壳不会替你修，结果要么自交，要么直接报错。",
      "When you offset a curve, Rhino's Offset trims the loop where the radius of curvature equals the offset distance. Surface offsets (OffsetSrf), thicken and shell don't repair it for you: the result either intersects itself or the command fails.",
    ),
    noteTitle: t("曲线和曲面不一样", "Curves and surfaces differ"),
  },
  {
    title: t("向内还是向外", "Inward or outward"),
    label: t("偏移方向", "Direction"),
    say: t(
      "同样 3 mm 的壁，向内在左肩打结；换成向外，情况反过来。凸的肩部背着圆心偏，半径变大，没事。中间凹槽半径 5 mm，圆心在外面，壁厚一过 5 mm，凹槽就打结。",
      "With the same 3 mm wall, inward knots at the left shoulder; switch to outward and it turns around. The convex shoulders offset away from their centres and grow: fine. The 5 mm groove in the middle has its centre outside, and past a 5 mm wall it knots.",
    ),
    show: ({ c, at }) => {
      // 「换成向外」 a fifth in, 「壁厚一过 5 mm」 at four fifths (by the clip).
      at(0.21, () => c.dirTo("out"))
      at(0.8, () => c.thickenTo(7, 1200))
    },
    params: (ctx) => (
      <>
        <DirSwitch {...ctx} />
        <Thickness {...ctx} />
        <Status s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>规则只有一条：朝偏移方向看，那一侧（曲率中心所在的一侧）的最小曲率半径，必须大于偏移距离。向内要看凸圆角，向外要看凹处。</p>
        <p>方向还决定外观面落在哪儿。向外加厚，设计好的那张面就成了内表面，零件外形也大出一圈壁厚。外观面一般向内加厚，让它留在外面。</p>
      </>,
      <>
        <p>
          There is only one rule: on the side you offset towards (the side the centre of curvature is on), the smallest radius of curvature must be larger than the offset distance. Inward, watch the convex
          fillets; outward, the concave spots.
        </p>
        <p>
          The direction also decides where the styling surface ends up. Thicken outward and the surface you designed becomes the inside, and the part grows by a wall all round. A styling surface is usually
          thickened inward, so it stays on the outside.
        </p>
      </>,
    ),
    task: { label: t("想自己试：切到向外，找到凹槽开始打结的壁厚", "If you like: switch to outward and find the wall at which the groove starts to knot"), done: (s) => s.outFold },
    extra: () => <Hint>{t("圆点往外表面上方拖，也会切到向外。", "Dragging the dot above the outside surface switches to outward too.")}</Hint>,
  },
  {
    title: t("抽壳失败是同一个原因", "Shells fail for the same reason"),
    label: t("抽壳", "Shell"),
    say: t(
      "抽壳就是把实体的面都向内偏移一个壁厚，外圆角比壁厚小，一样会失败。所以抽壳、加厚之前，先查最小曲率半径：红色是一定失败的地方，橙色是内侧圆角会很小的地方。",
      "A shell offsets every face of the solid inward by the wall, so an outside fillet smaller than the wall fails it too. Before you shell or thicken, check the minimum radius of curvature: red is where it must fail, orange where the inside fillet comes out tiny.",
    ),
    // 「先查最小曲率半径」 is said a little past halfway (by the clip).
    show: ({ c, at }) => at(0.55, () => c.analysisTo(true)),
    params: ({ s, c }) => (
      <>
        <Toggle checked={s.analysis} onChange={(v) => c.setAnalysis(v)}>
          {t("最小半径检查", "Minimum radius check")}
        </Toggle>
        <Thickness s={s} c={c} />
        <Status s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>外圆角 R 比壁厚 t 小，内侧就是 R − t &lt; 0。「先圆角，还是先抽壳」里抽壳失败，就是这个原因。</p>
        <p>检查分两档：红色是半径小于壁厚，偏移一定失败；橙色是半径小于 1.5 倍壁厚，能偏出来，但偏完内侧圆角会很小。</p>
      </>,
      <>
        <p>Where an outside fillet R is smaller than the wall t, the inside becomes R − t &lt; 0. That's why the shell failed in “Fillet first, or shell first?”.</p>
        <p>The check has two levels: red where the radius is smaller than the wall and the offset must fail; orange where it's under 1.5 times the wall, so it offsets, but the inside fillet comes out very small.</p>
      </>,
    ),
    task: { label: t("想自己试：找到刚好不出红色的最厚壁厚", "If you like: find the thickest wall that shows no red"), done: (s) => s.checked },
    note: t(
      "Rhino 用曲率分析（CurvatureAnalysis）的最小半径样式，官方建议把红色设为偏移距离、蓝色设为 1.5 倍；SOLIDWORKS 在「工具 > 评估 > 检查」里勾「最小曲率半径」，抽壳失败时也会提示壁厚大于最小曲率半径。等半径的普通圆角有时内核能特殊处理，样条面和自由曲面最容易出问题。",
      "In Rhino, use CurvatureAnalysis with the Min radius style; McNeel suggests setting red to the offset distance and blue to 1.5 times that. In SOLIDWORKS, Tools > Evaluate > Check has a Minimum radius of curvature option, and a failed shell warns that the thickness is larger than the minimum radius of curvature. Kernels can sometimes handle a plain constant-radius fillet specially; splines and free-form surfaces are where it bites.",
    ),
    noteTitle: t("各软件怎么查", "How to check in each package"),
    terms: ["shell"],
  },
  {
    title: t("三种修法", "Three fixes"),
    label: t("修法", "Fixes"),
    say: t(
      "壁厚要 2.5 mm，左肩 1.5 mm 太紧，有三条路。把外侧肩部半径做大，大过壁厚；或者把壁厚减薄；或者内表面单独构建，外观一点不改，代价是转角处稍厚。",
      "The wall must be 2.5 mm, and the 1.5 mm left shoulder is too tight. Three ways out: make the outside shoulder radius larger than the wall; make the wall thinner; or build the inside on its own, the look unchanged, at the cost of a slightly thicker corner.",
    ),
    show: ({ c, at }) => {
      // Each fix as it is named (by the clip): a larger shoulder, a thinner wall, then the inside on its own.
      at(0.31, () => c.r0To(3))
      at(0.52, () => {
        c.r0To(1.5)
        c.thickenTo(1.4)
      })
      at(0.63, () => {
        c.separateTo(true)
        c.thickenTo(2.5)
      })
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("外表面肩部最小半径", "Smallest shoulder radius outside")} value={s.r0} min={0.5} max={8} step={0.1} onChange={(v) => c.setR0(v)} />
        <Thickness s={s} c={c} />
        <Toggle checked={s.separate} onChange={(v) => c.setSeparate(v)}>
          {t("内表面单独构建", "Build the inside on its own")}
        </Toggle>
        <Status s={s} />
        {s.separate && (
          <div className="mt-2 rounded-md bg-sunken px-3 py-2">
            <Readout label={t("肩部转角处的壁厚", "Wall at the shoulder corner")} value={f1(shoulderWall(s))} unit="mm" />
            <Readout label={t("比壁厚多", "Over the wall")} value={f1(shoulderWall(s) - s.d)} unit="mm" />
          </div>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>1. 外侧肩部半径做大：外观会变软，要和设计商量。</p>
        <p>2. 壁厚减薄：要结构、注塑或打印工艺允许。</p>
        <p>3. 内表面单独构建：先偏移不带圆角的主面，内侧再自己倒一个小圆角。内外不再同心，转角处会厚一点（2.5 mm 的壁，前端转角约 2.9 mm），但它是合法的实体。注塑件讲究壁厚均匀，厚出多少要量一下。</p>
        <p>放大加厚的公差、让命令勉强通过，不算修好：自交的面留在模型里，后面的圆角、拔模和出图都会出问题。</p>
      </>,
      <>
        <p>1. Make the outside shoulder radius larger. The look gets softer, so agree it with the designer.</p>
        <p>2. Make the wall thinner, if the structure and the moulding or printing process allow it.</p>
        <p>
          3. Build the inside on its own: offset the main faces without their fillets, then give the inside its own small fillet. Inside and outside are no longer concentric and the corner gets a little
          thicker (about 2.9 mm at the front corner for a 2.5 mm wall), but the solid is valid. Moulded parts want an even wall, so measure how much thicker it gets.
        </p>
        <p>Loosening the thicken tolerance until the command goes through isn't a fix: the self-intersecting surface stays in the model, and the fillets, draft and drawings after it will suffer.</p>
      </>,
    ),
    task: {
      label: t("想自己试：关掉「内表面单独构建」，只调肩部半径，让 2.5 mm 的壁加厚成功", "If you like: turn off “Build the inside on its own” and make a 2.5 mm wall work by the shoulder radius alone"),
      done: (s) => s.d >= 2.45 && !s.separate && !folds(s),
    },
  },
]

/** 思路卡: the order, how to ask an agent for this wall, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定加厚方向：外观面向内加厚，设计好的面留在外面",
      "查偏移那一侧的最小曲率半径：向内看凸圆角，向外看凹处",
      "最小半径大于壁厚才能加厚，最好有 1.5 倍",
      "不够就改：外侧圆角做大、壁厚减薄，或者内表面单独构建",
      "建完剖开看：内侧有没有自交，转角处的壁厚差多少",
    ],
    prompt:
      "建一个 2.5 mm 壁厚的外壳。外观面：在前视基准面 XZ 上（Z 朝上）画折线 (-42, 0) → (-42, 22) → (-18, 28) → (0, 19) → (18, 28) → (42, 22) → (42, 0)，沿 Y 两侧对称拉伸 90 成曲面。转角倒圆：两个拱顶 R20，中间凹槽 R5，右肩 R10，左肩用变半径圆角，从 Y = -45 处的 R1.5 线性渐变到 Y = 45 处的 R3.3。然后向内（朝材料一侧）加厚 2.5 mm，外表面保持不动。加厚前先告诉我向内一侧的最小曲率半径。左肩比壁厚小，不要硬加厚，也不要放大公差凑过去：先偏移不带圆角的主面，内侧转角另外倒圆，能同心的用外侧半径减（凹处加）壁厚，左肩不够减的地方用 R0.5。建完在 Y = -45、0、45 三处剖开，查有没有自交，量左肩转角处的壁厚。",
    check: [
      "加厚方向：外表面是不是还是原来那张外观面，外形有没有大出一圈 2.5",
      "最小曲率半径：让它报出偏移一侧的最小值。向内看凸圆角（这里左肩前端 R1.5），向外看凹处（凹槽 R5），都要大于壁厚",
      "剖开看转角：内侧有没有打结、翻折的小环，只看外观看不出来。肩部最前端最紧，那里一定要剖",
      "有没有靠放大公差凑过去：命令成功了，面也可能自交，跑一次自相交检查",
      "内表面单独构建时：量转角处的壁厚（这里约 2.9 mm），和 2.5 差多少",
    ],
  },
  {
    order: [
      "Decide the direction first: thicken a styling surface inward, so the designed surface stays outside",
      "Check the smallest radius of curvature on the side you offset to: inward, the convex fillets; outward, the concave spots",
      "Thicken only where the smallest radius beats the wall, ideally by 1.5 times",
      "Short of that, change something: a larger outside fillet, a thinner wall, or an inside built on its own",
      "Cut it open afterwards: does the inside cross itself anywhere, and how far off is the wall at the corners?",
    ],
    prompt:
      "Build a shell with a 2.5 mm wall. The styling surface: on the Front plane XZ (Z up), draw the polyline (-42, 0) → (-42, 22) → (-18, 28) → (0, 19) → (18, 28) → (42, 22) → (42, 0) and extrude it 90 symmetrically along Y into a surface. Round the corners: R20 on both crowns, R5 in the groove in the middle, R10 on the right shoulder, and a variable-radius fillet on the left shoulder going linearly from R1.5 at Y = -45 to R3.3 at Y = 45. Then thicken it 2.5 mm inward (towards the material), keeping the outside surface where it is. Before thickening, tell me the smallest radius of curvature on the inward side. The left shoulder is tighter than the wall: don't force the thicken and don't loosen the tolerance to get it through. Offset the main faces without their fillets, then round the inside corners on their own: concentric where possible (the outside radius minus the wall, plus it at concave spots), R0.5 where the left shoulder is too small for that. When done, cut sections at Y = -45, 0 and 45, check for self-intersections, and measure the wall at the left shoulder corner.",
    check: [
      "Direction: is the outside still the original styling surface, or has the part grown by 2.5 all round?",
      "Minimum radius: have it report the smallest radius on the side it offsets to. Inward, the convex fillets (here the left shoulder, R1.5 at the front); outward, the concave spots (the R5 groove). Both must beat the wall",
      "Cut the corners open: is there a knot or a folded loop inside? You can't see it from outside. The shoulder is tightest at the very front, so cut there for sure",
      "Was the tolerance loosened to get it through? A command that succeeds can still leave a surface that crosses itself: run a self-intersection check",
      "With the inside built on its own: measure the wall at the corner (about 2.9 mm here) against the 2.5",
    ],
  },
)

const lesson: LessonDef<OffsetState, OffsetScene> = {
  id: "offset-thicken",
  codes: ["5.2.4"],
  title: t("偏移与加厚", "Offset and thicken"),
  create: (v, emit) => new OffsetScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "偏移是每个点沿法向走同样的距离；朝曲率中心偏，半径变成 R − d",
      "偏移方向一侧的最小曲率半径必须大于偏移距离，否则自交；抽壳失败也是这个原因",
      "修法：外侧半径做大、壁厚减薄，或内表面单独构建；动手前先用最小半径分析查一遍",
    ],
    [
      "An offset moves every point the same distance along its normal; offset towards the centre of curvature and the radius becomes R − d",
      "The smallest radius on the side you offset towards must exceed the offset distance, or the offset intersects itself; failed shells fail for the same reason",
      "Fixes: a larger radius outside, a thinner wall, or an inside built on its own. Check with a minimum-radius analysis before you start",
    ],
  ),
  next: {
    to: "/learn/lesson/fillet-shell-order",
    label: t("先圆角，还是先抽壳", "Fillet first, or shell first?"),
    text: t("同一个道理落到实体上：特征顺序决定内侧圆角是 R − t，还是根本做不出来。", "The same rule on a solid: the feature order decides whether the inside fillet is R − t or can't be built at all."),
  },
  overlay: ({ s }) => {
    const bad = fails(s)
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
        <SceneChip>
          <Layers />
          {t(`壁厚 ${f1(s.d)} mm · ${s.dir === "in" ? "向内" : "向外"}`, `Wall ${f1(s.d)} mm · ${s.dir === "in" ? "inward" : "outward"}`)}
        </SceneChip>
        <SceneChip tone={bad ? undefined : "primary"} className={bad ? "text-destructive" : undefined}>
          {bad ? t("加厚失败：自交", "Thicken fails: self-intersection") : t("可以加厚", "Thicken works")}
        </SceneChip>
      </div>
    )
  },
}

export default lesson
