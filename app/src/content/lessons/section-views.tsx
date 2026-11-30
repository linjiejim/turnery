import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { CAVITY_ONLY, cutsThrough, holeWidths, OFF, offCenter, SectionViewsScene, showsNothing, type Hatch, type Region, type SectionState } from "./section-views.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 0.2.3 「剖视」: a draggable section plane, the cut shape, hatching, and where to cut. Played step by
 * step (docs/specs/2026-11-30-lesson-playback.md): the hidden cavity, the plane sliding in, a cut off
 * the hole's center reading a chord, hatching that sweeps in, and a cut through the cavity only with its
 * symbol. Each wrong choice is drawn (a chord, hatching in the hollows, a cut through solid only).
 */

const REGION_TEXT: Record<Region, string> = {
  solid: t("这里是实体，要画剖面线。", "This is solid material, so it gets hatching."),
  hole: t("这是孔，空的，不画剖面线。", "This is the hole. It's empty, so no hatching."),
  cavity: t("这是空腔，空的，不画剖面线。", "This is the cavity. It's empty, so no hatching."),
}

function cutText(d: number) {
  const c = cutsThrough(d)
  if (!c.part) return t("没切到零件", "Misses the part")
  const parts = [c.hole ? t("通孔", "through hole") : c.counterbore ? t("沉孔", "counterbore") : null, c.cavity ? t("空腔", "cavity") : null].filter(Boolean)
  return parts.length ? t(`剖到：${parts.join("、")}`, `Cuts the ${parts.join(" and the ")}`) : t("只剖到实体", "Cuts solid material only")
}

function CutSlider({ s, c }: { s: SectionState; c: SectionViewsScene }) {
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={t("剖切平面位置 y", "Cutting plane position y")}
      value={s.cut}
      min={-32}
      max={32}
      onChange={(v) => c.setCut(v)}
      hint={t("零件前后方向从 −25 到 25，孔和空腔的中心在 y = 0。", "Front to back, the part runs from −25 to 25; the hole and the cavity are centered on y = 0.")}
    />
  )
}

/** Step 3's failure in words: a cut off the hole's center. */
function offCenterHint(d: number) {
  const off = offCenter(d)
  if (!off) return null
  const a = Math.abs(d)
  if (!cutsThrough(d).part) return t("剖切平面在零件外面，什么也没切到。", "The cutting plane is outside the part: nothing is cut.")
  if (off.kind === "chord")
    return t(
      `偏离孔的中心 ${a} mm，平面切到的是孔的一条弦：剖面上孔宽只有 ${off.width.toFixed(1)}，实际是 Ø10。弦总比直径短，对准中心线才量得准。`,
      `${a} mm off the hole's center, the plane cuts a chord of the hole: the section shows it ${off.width.toFixed(1)} wide, not Ø10. A chord is always shorter than the diameter; only on the center line does it measure true.`,
    )
  if (off.kind === "counterbore")
    return t(
      `偏离孔的中心 ${a} mm，已经超过通孔的半径 5：剖面只切到沉孔，通孔在剖面上看不见了。`,
      `${a} mm off the hole's center is more than the through hole's radius of 5: the section cuts only the counterbore, and the through hole doesn't show.`,
    )
  return t(`偏离孔的中心 ${a} mm，超过沉孔的半径 9：孔完全没切到。`, `${a} mm off the hole's center is more than the counterbore's radius of 9: the hole isn't cut at all.`)
}

const STEPS: StepDef<SectionState, SectionViewsScene>[] = [
  {
    title: t("外面看不出里面", "You can't see inside from outside"),
    label: t("看不见", "Hidden"),
    say: t(
      "这个零件里藏着两处空的地方：左边是一个沉孔，右边是一个从底面挖进去的空腔，从上面看不到它。在普通视图里，它只能画成虚线，和外轮廓叠在一起，很难读。",
      "This part hides two hollow places: a counterbored hole on the left, and on the right a cavity cut in from the bottom face, which you can't see from above. In an ordinary view it can only be drawn as dashed lines over the outline, which is hard to read.",
    ),
    // 「从底面挖进去」 is said about a third of the way in, 「在普通视图里」 at about 60%.
    show: ({ c, at }) => {
      at(0.33, () => c.look("below"))
      at(0.6, () => c.look("front"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 flex items-center gap-3">
        <span className="text-small font-medium">{t("看不见的轮廓", "Hidden outlines")}</span>
        <Segmented
          size="sm"
          aria-label={t("看不见的轮廓", "Hidden outlines")}
          value={s.hidden ? "dashed" : "off"}
          onValueChange={(v) => c.setHidden(v === "dashed")}
          options={[
            { value: "off", label: t("不画", "Hide") },
            { value: "dashed", label: t("画成虚线", "Dashed") },
          ]}
        />
      </div>
    ),
    body: byLocale(
      <p>从上面、前面都看不到空腔。在普通视图里，它只能画成一堆虚线，和外轮廓叠在一起；零件里面的东西一多，虚线就读不清了。</p>,
      <p>You can't see the cavity from the top or the front. In an ordinary view it can only be drawn as dashed lines over the outline, and once there's more inside, the dashes can't be read.</p>,
    ),
    task: { label: t("想自己找：拖动画面转到下面，看那个空腔", "If you like: orbit around underneath and find the cavity yourself"), done: (s) => s.sawBelow },
    extra: ({ s }) =>
      s.sawBelow ? <Hint>{t("空腔从底面开口，深 18 mm。换个办法：把零件切开看。", "The cavity opens from the bottom face and is 18 mm deep. There's a better way to show it: cut the part open.")}</Hint> : null,
  },
  {
    title: t("用平面切开", "Cut it with a plane"),
    label: t("剖切面", "Cut plane"),
    say: t(
      "剖视的做法：假想用一个平面把零件切开，拿走挡在前面的那部分，看剩下的。平面切到实体的地方就是剖面；切过孔的时候，剖面在孔那里断开。",
      "A section view: imagine cutting the part with a plane, take away the piece in front, and look at what's left. Where the plane cuts solid material is the section; where it passes through the hole, the section breaks apart.",
    ),
    // The plane comes in as 「把零件切开」 is said, and reaches the hole on 「切过孔的时候」.
    show: ({ c, at }) => {
      at(0.12, () => c.slideTo(-15, 1500))
      at(0.7, () => c.slideTo(OFF, 1200))
    },
    params: ({ s, c }) => (
      <>
        <CutSlider s={s} c={c} />
        <Hint tone={cutsThrough(s.cut).part ? undefined : "warning"}>
          {cutsThrough(s.cut).part ? cutText(s.cut) : t("没切到零件：剖切平面在零件外面，剖面是空的。", "Misses the part: the cutting plane is outside it, so the section is empty.")}
        </Hint>
      </>
    ),
    body: byLocale(
      <p>剖视的做法：假想用一个平面把零件切开，拿走挡在前面的那部分，再看剩下的。平面切到实体的地方，就是剖面。</p>,
      <p>Here's how a section view works: imagine cutting the part with a plane, take away the piece in front, and look at what's left. Where the plane cuts through solid material is the section.</p>,
    ),
    task: { label: t("想自己试：拖剖切平面右上角的蓝点，推进推出", "If you like: drag the blue dot at the plane's top right corner in and out"), done: (s) => s.moved },
    extra: ({ c }) => (
      <Predict
        question={t("剖切平面切过孔的时候，剖面是什么形状？", "When the cutting plane passes through the hole, what shape is the section?")}
        options={byLocale(
          ["一个完整的矩形", "在孔的位置断成左右两块，缺口是台阶形", "一个圆环"],
          ["One complete rectangle", "Two pieces, split left and right at the hole, with a stepped gap between them", "A ring"],
        )}
        answer={1}
        explain={t(
          "孔是通的，剖面在孔的位置断成两块；上段沉孔更宽，所以缺口是台阶形。右边那块底下还缺了一块，那是空腔。",
          "The hole goes right through, so the section splits into two pieces there. The counterbore at the top is wider, so the gap is stepped. The right-hand piece is also missing a chunk at the bottom: that's the cavity.",
        )}
        onReveal={() => c.slideTo(0)}
      />
    ),
  },
  {
    title: t("剖在中心线上", "Cut on the center line"),
    label: t("中心线", "Centre line"),
    say: t(
      "平面离孔的中心还差 3 mm，切到的只是孔的一条弦：孔看起来只有 8 mm 宽，比 Ø10 窄。剖切平面要放在孔的中心线上，或零件的对称面上，量出来才是真实大小。",
      "The plane is still 3 mm off the hole's center, so it only cuts a chord: the hole looks just 8 mm wide, narrower than its Ø10. Put the cutting plane on the hole's center line, or on the part's plane of symmetry, and what you measure is the true size.",
    ),
    // 「放在孔的中心线上」 at about 60%.
    show: ({ c, at }) => at(0.6, () => c.slideTo(0, 1000)),
    params: ({ s, c }) => {
      const w = holeWidths(s.cut)
      const warn = offCenterHint(s.cut)
      return (
        <>
          <CutSlider s={s} c={c} />
          <div className="mt-2">
            <Readout label={t("剖面上的孔宽", "Hole width in the section")} value={w.hole ? w.hole.toFixed(1) : "—"} unit="mm" tone={s.cut === 0 ? "success" : "warning"} />
            <Readout label={t("沉孔宽", "Counterbore width")} value={w.counterbore ? w.counterbore.toFixed(1) : "—"} unit="mm" tone={s.cut === 0 ? "success" : "warning"} />
          </div>
          <p className="mt-1 text-small text-muted-foreground">{t("实际：通孔 Ø10，沉孔 Ø18 × 8 深。", "Actual size: through hole Ø10, counterbore Ø18 × 8 deep.")}</p>
          {warn && <Hint tone="warning">{warn}</Hint>}
        </>
      )
    },
    body: byLocale(
      <>
        <p>剖切平面偏离孔的中心，剖面切到的只是孔的一条弦，看起来就比实际窄，量出来不是真实直径。</p>
        <p>所以剖切平面一般放在孔的中心线上，或者零件的对称面上。</p>
      </>,
      <>
        <p>If the cutting plane is off the hole's center, the section only cuts a chord of the hole. The hole looks narrower than it really is, and what you measure isn't the true diameter.</p>
        <p>So the cutting plane usually goes through the hole's center line, or through the part's plane of symmetry.</p>
      </>,
    ),
    task: { label: t("想自己试：把平面拖偏几毫米，看孔宽读数怎么变", "If you like: drag the plane a few millimeters off and watch the hole width"), done: (s) => s.triedOff },
    terms: ["hole"],
  },
  {
    title: t("剖面线", "Hatching"),
    label: t("剖面线", "Hatching"),
    say: t(
      "剖到的实体要画剖面线：金属零件用间隔相等的细实线，一般和主要轮廓或对称线成 45°。孔和空腔是空的，不画剖面线，读图的人一眼就知道哪里是实心的。",
      "Cut solid material gets hatching: for metal parts, thin continuous lines evenly spaced, usually at 45° to the main outline or the line of symmetry. Holes and cavities are empty and get none, so a reader sees at a glance what is solid.",
    ),
    // The hatching sweeps in at the start; the hollows are named on 「孔和空腔是空的」.
    show: ({ c, at }) => {
      at(0.08, () => c.growHatch())
      at(0.58, () => c.markHollow())
    },
    params: ({ s, c }) => (
      <>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-small font-medium">{t("剖面线", "Hatching")}</span>
          <Segmented
            size="sm"
            aria-label={t("剖面线", "Hatching")}
            value={s.hatch}
            onValueChange={(v: Hatch) => c.setHatch(v)}
            options={[
              { value: "off", label: t("不画", "None") },
              { value: "solid", label: t("只画实体", "Solid only") },
              { value: "all", label: t("孔里也画", "Hollows too") },
            ]}
          />
        </div>
        {s.hatch === "all" && (
          <Hint tone="warning">
            {t(
              "错：剖面线画进了孔和空腔，读图的人会以为那里是实心的。剖面线只画在切到的实体上。",
              "Wrong: hatching inside the hole and the cavity makes a reader take them for solid. Hatching goes only on the solid material that was cut.",
            )}
          </Hint>
        )}
        {s.hatch === "off" && (
          <Hint>{t("没有剖面线，切到的实体和空的地方只靠轮廓线分，读图要多想一步。", "Without hatching, only the outlines tell cut solid from empty space, and the reader has to work it out.")}</Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>工程图里，剖到的实体要画剖面线。金属零件的剖面线用细实线，间隔相等，一般与剖面区域的主要轮廓或对称线成 45°；同一个零件在所有剖视图里，剖面线的方向和间隔都一样。</p>
        <p>孔和空腔是空的，剖面线不能画进去。读图的人一眼就知道哪里是实心的。</p>
      </>,
      <>
        <p>
          In an engineering drawing, solid material that has been cut gets hatching. For metal parts, hatching is thin continuous lines, evenly spaced, usually at 45° to the main outline or the line of symmetry of the cut
          area. A part has the same hatching direction and spacing in every section view.
        </p>
        <p>Holes and cavities are empty, so hatching must stay out of them. That way the reader sees at a glance what is solid.</p>
      </>,
    ),
    task: { label: t("想自己试：在剖面上分别点一下孔和空腔", "If you like: in the section, click the hole and then the cavity"), done: (s) => s.foundHole && s.foundCavity },
    extra: ({ s }) => (
      <>
        {s.region && <Hint tone={s.region === "solid" ? "warning" : undefined}>{REGION_TEXT[s.region]}</Hint>}
        {s.foundHole && s.foundCavity && <Hint>{t("两处空的地方都找到了。剖面线只画在实体上。", "You found both hollow areas. Hatching goes only on solid material.")}</Hint>}
      </>
    ),
    note: t(
      "剖面线的规定见 GB/T 4457.5-2013《机械制图 剖面区域的表示法》。两个零件剖在一起时，相邻零件的剖面线方向相反或间隔不同，用来区分零件。非金属材料另有剖面符号。旧版 GB/T 4457.5-1984 写的是「与水平成 45°」，现行版改为以主要轮廓或对称线为准。",
      "Hatching is specified in GB/T 4457.5-2013 (Mechanical drawings: representation of areas on cuts and sections). Where two parts are cut together, adjacent parts get hatching in opposite directions or at a different spacing, so you can tell them apart. Non-metallic materials have their own section symbols. The older GB/T 4457.5-1984 said “at 45° to the horizontal”; the current edition takes the main outline or the line of symmetry as the reference instead.",
    ),
    noteTitle: t("国标约定", "GB conventions"),
  },
  {
    title: t("剖在哪，就表达哪", "Where you cut is what you show"),
    label: t("剖切位置", "Where to cut"),
    say: t(
      "剖在哪，就表达哪。想表达空腔有多深，又不想被沉孔打断，就把平面移到只穿过空腔的地方。平面不在对称面上时，图上要用剖切符号和字母标出它的位置。",
      "Where you cut is what you show. To show how deep the cavity is without the counterbore breaking it up, move the plane to where it passes through the cavity only. When the plane isn't on a plane of symmetry, the drawing marks its position with the cutting-plane symbol and a letter.",
    ),
    // 「移到只穿过空腔的地方」 at about 40%, the symbol on 「剖切符号和字母」.
    show: ({ c, at }) => {
      at(0.38, () => c.slideTo(CAVITY_ONLY, 1200))
      at(0.76, () => c.markSymbol())
    },
    params: ({ s, c }) => {
      const nothing = showsNothing(s.cut)
      return (
        <>
          <CutSlider s={s} c={c} />
          {nothing === "solid" ? (
            <Hint tone="warning">
              {t(
                "只剖到实体：平面离中心超过 13，孔和空腔都没切到，剖面是一块完整的矩形。这张剖视图什么也没表达。",
                "Solid only: more than 13 from the center, the plane misses both the hole and the cavity, and the section is one plain rectangle. This section view shows nothing.",
              )}
            </Hint>
          ) : nothing === "missed" ? (
            <Hint tone="warning">{t("剖切平面在零件外面，什么也没切到。", "The cutting plane is outside the part: nothing is cut.")}</Hint>
          ) : (
            <Hint>{cutText(s.cut)}</Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>同一个零件，剖切平面放在哪，剖视图就表达什么。想表达空腔的深度，又不想被沉孔打断，就把平面放在只穿过空腔的位置。</p>
        <p>图纸上用剖切符号（两端的粗短画和箭头）加字母标出剖切位置，剖视图上方写「A–A」。剖切平面过零件的对称面、视图又按投影关系摆放时，这些标注可以省略。</p>
      </>,
      <>
        <p>
          For the same part, where you put the cutting plane decides what the section view shows. To show the cavity's depth without the counterbore breaking it up, put the plane where it passes through the cavity only.
        </p>
        <p>
          On a drawing, the position of the cut is marked with the cutting-plane symbol (short thick strokes at the ends, with arrows) and a letter, and the section view is labeled “A–A” above it. When the cutting plane
          passes through the part's plane of symmetry and the view sits in its projected position, these labels may be left off.
        </p>
      </>,
    ),
    task: {
      label: t("想自己试：把平面移到另一侧（y 为负），同样只切到空腔", "If you like: move the plane to the other side (negative y) so it again cuts the cavity only"),
      done: (s) => s.cut <= -9 && s.cut > -13,
    },
    extra: ({ s }) =>
      s.cut <= -9 && s.cut > -13 ? <Hint>{t("剖面和另一侧一模一样：这个零件前后对称。", "The section is the same as on the other side: the part is symmetric front to back.")}</Hint> : null,
  },
]

/** 思路卡: the order, how to ask an agent for this part and its sections, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "上视基准面 XY 上画 90×50 的矩形，关于原点对称，向 +Z 拉伸 30",
      "顶面打沉孔：中心在 x = −22、y = 0，通孔 Ø10 打穿，沉孔 Ø18、深 8",
      "底面挖空腔：x 从 5 到 35，y 方向关于原点对称、宽 26，深 18，不打穿",
      "剖切平面平行于前视基准面 XZ，先放在 y = 0：孔的中心线，也是零件的对称面",
      "要单独看空腔，把平面移到 y = 11 左右，只穿过空腔",
    ],
    prompt:
      "建一个带沉孔和底部空腔的块：在上视基准面（XY，Z 朝上）上画关于原点对称的矩形，长 90（沿 X）、宽 50（沿 Y），向 +Z 拉伸 30。在顶面 x = −22、y = 0 处打一个沉孔：通孔 Ø10 打穿，沉孔 Ø18、深 8。在底面挖一个空腔：沿 X 从 5 到 35，沿 Y 关于原点对称、宽 26，深 18，不打穿顶面。建完用剖视检查内部：剖切平面平行于前视基准面 XZ，先放在 y = 0（过孔的中心线），量剖面上的通孔宽、沉孔宽和沉孔深、空腔深；再把平面移到 y = 11，只切到空腔，量空腔深和它顶上剩下的壁厚。把每次的剖切位置和量到的数一起报给我。",
    check: [
      "剖切位置要报出来：平行于哪个基准面、在哪。偏离孔的中心 3 mm，Ø10 的孔在剖面上只有 8 mm 宽，别据此把孔改小",
      "y = 0 的剖面：通孔宽 10，沉孔宽 18、深 8，空腔深 18，顶上剩 12。让它量出来，别看截图估",
      "剖面上孔和空腔的位置应该是空的；那里要是实心的，多半是孔或空腔没切成",
      "出工程图时：剖面线只画在切到的实体上，孔和空腔里不画；金属用间隔相等的 45° 细实线，同一零件各剖视图的方向和间隔一致",
      "剖切平面不在对称面上（比如 y = 11）时，图上要有剖切符号和字母，剖视图上写 A–A",
    ],
  },
  {
    order: [
      "On the Top plane, XY, sketch a 90×50 rectangle symmetric about the origin and extrude it 30 toward +Z",
      "Counterbore the top: centered at x = −22, y = 0, a Ø10 through hole with a Ø18 counterbore 8 deep",
      "Pocket the bottom: x from 5 to 35, 26 wide in y and symmetric about the origin, 18 deep, not through",
      "Put the cutting plane parallel to the Front plane, XZ, at y = 0 first: the hole's center line and the part's plane of symmetry",
      "To show the cavity on its own, move the plane to about y = 11, where it passes through the cavity only",
    ],
    prompt:
      "Build a block with a counterbored hole and a pocket underneath: on the Top plane (XY, Z up), sketch a rectangle symmetric about the origin, 90 long along X and 50 wide along Y, and extrude it 30 toward +Z. At x = −22, y = 0 on the top face, add a counterbored hole: a Ø10 through hole, with a Ø18 counterbore 8 deep. In the bottom face, cut a pocket from x = 5 to x = 35, 26 wide along Y and symmetric about the origin, 18 deep, not through the top. Then check the inside with section views: put the cutting plane parallel to the Front plane (XZ), first at y = 0 (through the hole's center line), and measure the through hole's width, the counterbore's width and depth, and the pocket's depth in the section; then move the plane to y = 11, where it cuts the pocket only, and measure the pocket's depth and the wall left above it. Report each cut's position along with what you measured.",
    check: [
      "Have it say where it cut: parallel to which datum plane, and where. 3 mm off the center, a Ø10 hole shows only 8 mm wide in the section; don't shrink the hole because of it",
      "The section at y = 0: through hole 10 wide, counterbore 18 wide and 8 deep, pocket 18 deep, 12 left above it. Have it measured, don't estimate from a screenshot",
      "In the section, the hole and the pocket should be empty; if they're solid there, the hole or the pocket most likely failed to cut",
      "On a drawing: hatching goes only on the cut solid, never inside the hole or the pocket; for metal, evenly spaced thin lines at 45°, with the same direction and spacing in every section of the part",
      "When the cutting plane isn't on a plane of symmetry (y = 11, say), the drawing needs the cutting-plane symbol and a letter, and the section view is titled A–A",
    ],
  },
)

const lesson: LessonDef<SectionState, SectionViewsScene> = {
  id: "section-views",
  codes: ["0.2.3"],
  title: t("剖视：把零件切开看", "Section views: cutting a part open"),
  create: (v, emit) => new SectionViewsScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["剖视：假想切开零件，拿走前面那部分，看剩下的", "剖到的实体画 45° 细实线剖面线，孔和空腔不画", "剖切平面一般过孔的中心线或对称面：剖在哪，就表达哪"],
    [
      "A section view: imagine cutting the part open, take away the front piece, and look at what's left",
      "Cut solid material gets hatching in thin continuous lines at 45°; holes and cavities get none",
      "The cutting plane usually passes through a hole's center line or a plane of symmetry: where you cut is what you show",
    ],
  ),
  overlay: ({ s }) =>
    s.step >= 1 ? (
      <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
        <SceneChip tone="primary">{t(`剖切平面 y = ${s.cut}`, `Cutting plane y = ${s.cut}`)}</SceneChip>
        <SceneChip>{cutText(s.cut)}</SceneChip>
      </div>
    ) : null,
}

export default lesson
