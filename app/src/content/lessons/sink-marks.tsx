import { Link } from "react-router"
import { ArrowDownToLine, Eye, Scan, View } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import {
  BOSS_OK,
  RIB_OK,
  SinkScene,
  WALL,
  bossLevel,
  bossR,
  bossTooThick,
  isCored,
  junction,
  levelWord,
  ribLevel,
  ribTooThick,
  ribTooThin,
  type SinkFinish,
  type SinkState,
} from "./sink-marks.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.3.2 「光面会放大缺陷」: local thickness at a rib root → the sink mark it leaves on a glossy face →
 * thinner ribs → a cored boss → what the finish magnifies or hides. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md): each fix is acted out, and turned past the rules of thumb
 * (rib or boss wall over 60 % of the wall, a rib under 40 %, a solid boss) the scene says what goes wrong.
 */
const FINISH: Record<SinkFinish, string> = {
  gloss: t("高光", "High gloss"),
  matte: t("哑光", "Matte"),
  texture: t("咬花", "Textured"),
}

const linkCls = "font-medium text-foreground underline decoration-border underline-offset-4 hover:decoration-foreground"

function RibSlider({ s, c }: { s: SinkState; c: SinkScene }) {
  const rib = (s.rib / 100) * WALL
  const dj = junction(rib)
  return (
    <>
      <ParamSlider
        className="px-0"
        label={t("筋厚（占壁厚）", "Rib thickness (of the wall)")}
        unit="%"
        value={s.rib}
        min={30}
        max={100}
        step={5}
        onChange={(v) => c.setRib(v)}
        hint={t(`= ${rib.toFixed(2)} mm，壁厚 ${WALL} mm`, `= ${rib.toFixed(2)} mm; the wall is ${WALL} mm`)}
      />
      <div className="mt-2">
        <Readout label={t("根部内切圆", "Root circle")} value={`Ø${dj.toFixed(2)}`} unit="mm" />
        <Readout label={t("比壁厚多", "Thicker than wall by")} value={`${Math.round((dj / WALL - 1) * 100)}`} unit="%" tone={dj / WALL - 1 > 0.1 ? "warning" : "success"} />
      </div>
    </>
  )
}

const STEPS: StepDef<SinkState, SinkScene>[] = [
  {
    title: t("背面：筋和螺丝柱", "The back: ribs and a boss"),
    label: t("局部厚度", "Thickness"),
    say: t(
      "这是注塑外壳的一块，壁厚 2.5 mm，朝上的是外观面。背面有两条筋，和一个螺丝柱。局部有多厚，看塞得进的最大圆。平壁上，它就是壁厚；筋和壁交接的 T 字根部，圆大了 25%。",
      "This is a piece of a molded housing: the wall is 2.5 mm, and the face pointing up is the show face. On the back are two ribs and a screw boss. How thick a spot is, is the largest circle that fits in it. In the plain wall, that's the wall thickness; at the T where a rib meets the wall, the circle is 25% bigger.",
    ),
    // 「平壁上」 about 60% in; 「T 字根部」 near the end.
    show: ({ c, at }) => {
      at(0.6, () => c.showCircles(1))
      at(0.78, () => c.showCircles(2))
    },
    params: ({ s, c }) => (
      <div className="mt-2">
        <RibSlider s={s} c={c} />
      </div>
    ),
    body: byLocale(
      <>
        <p>
          壁厚 T、筋厚 t 时，根部这个圆的直径是 T + t² / (4T)：筋越厚，根部越厚，而且厚得越来越快。厚的地方最后冷却、收缩最多，会把正面往里拉。筋根倒圆角，这个圆还会再大一点：圆角是在加料。
        </p>
        <p>
          筋和螺丝柱的拔模、开模方向见
          <Link to="/learn/lesson/draft-analysis" className={linkCls}>
            「注塑：拔模与分型线」
          </Link>
          ，这一课只看厚度。
        </p>
      </>,
      <>
        <p>
          With a wall T and a rib t, the circle at the root is T + t² / (4T) across: the thicker the rib, the thicker the root, and faster and faster. Thick spots cool last and shrink the most, and they pull the
          show face inward. A fillet at the rib root makes the circle a little bigger still: a fillet adds material.
        </p>
        <p>
          Draft and pull direction for ribs and bosses are covered in{" "}
          <Link to="/learn/lesson/draft-analysis" className={linkCls}>
            Injection molding: draft and parting lines
          </Link>
          ; this lesson is only about thickness.
        </p>
      </>,
    ),
    task: { label: t("自己拖一下筋厚，看根部的圆怎么变", "Drag the rib thickness yourself and watch the circle at the root"), done: (s) => s.ribChanged },
    extra: ({ c }) => (
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="ghost" onClick={() => c.sectionView()}>
          <Scan />
          {t("看截面", "View the section")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => c.backView()}>
          <ArrowDownToLine />
          {t("看整个背面", "View the whole back")}
        </Button>
      </div>
    ),
    terms: ["rib"],
  },
  {
    title: t("正面：从倒影里找缩痕", "The front: find the sink marks in the reflections"),
    label: t("缩痕", "Sink mark"),
    say: t(
      "正面上方挂着一排平行灯管，高光面把它们映成一条条直线。CAD 里这一面是平的。注塑冷却时，厚的根部最后收缩，把还软的表面往里拉。筋和螺丝柱的正对面，倒影都折了一下，这就是缩痕。",
      "A row of parallel light tubes hangs above the front, and the glossy face mirrors them as straight lines. In CAD this face is flat. As the part cools in the mold, the thick roots shrink last and pull the still-soft surface in. Opposite each rib and the boss, the reflections kink: that's a sink mark.",
    ),
    // 「注塑冷却时」 a little before halfway; the two marks as 「筋和螺丝柱的正对面」 is said.
    show: ({ c, at }) => {
      at(0.4, () => c.mold())
      at(0.72, () => c.mark("rib"))
      at(0.82, () => c.mark("boss"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 flex items-center gap-3">
        <span className="text-small font-medium">{t("对比", "Compare")}</span>
        <Segmented
          size="sm"
          aria-label={t("对比", "Compare")}
          value={s.shrink >= 0.5 ? "molded" : "cad"}
          onValueChange={(v) => c.setShrink(v === "molded" ? 1 : 0)}
          options={[
            { value: "cad", label: t("CAD 里", "In CAD") },
            { value: "molded", label: t("注塑后", "Molded") },
          ]}
        />
      </div>
    ),
    body: byLocale(
      <>
        <p>哪里的倒影弯了，哪里的表面就不平。检查光面时，在一排灯下慢慢转动零件，让倒影扫过整个面：扫到哪里弯了，哪里就有凹陷。</p>
        <p>这里把凹陷放大了显示。真实的缩痕很浅，但在高光面上照样一眼可见。</p>
      </>,
      <>
        <p>Wherever a reflection bends, the surface isn't flat. To check a glossy face, turn the part slowly under a row of lamps so the reflections sweep across it: wherever they bend, there's a dent.</p>
        <p>The dents are exaggerated here. Real sink marks are very shallow, yet on a glossy face they still catch the eye.</p>
      </>,
    ),
    task: {
      label: t("先别看答案：在正面点出两处缩痕，筋背后一处，螺丝柱背后一处", "Before the answer: click the two sink marks on the front, one behind a rib and one behind the boss"),
      done: (s) => s.foundRib && s.foundBoss,
    },
    extra: ({ s, c }) => (
      <>
        <Predict
          key="mold"
          question={t("筋和壁一样厚、螺丝柱实心，注塑出来正面会怎样？", "Ribs as thick as the wall, a solid boss. How does the front come out of the mold?")}
          options={byLocale(
            ["完全平整，背面的东西看不出来", "筋和螺丝柱的正对面各有一道浅凹，倒影在那里弯了", "正对面会鼓起来"],
            ["Perfectly flat; nothing on the back shows", "A shallow dip opposite each rib and the boss, where the reflections bend", "It bulges out opposite them"],
          )}
          answer={1}
          explain={t(
            "厚的根部最后冷却，收缩时把还软的表面往里拉，形成浅凹。往里凹，不是往外鼓。",
            "The thick root cools last and, as it shrinks, pulls the still-soft surface in, leaving a shallow dip: in, not out.",
          )}
          onReveal={() => c.mold()}
        />
        {s.shrink >= 1 && !(s.foundRib && s.foundBoss) && s.misses > 0 && (
          <Hint tone="warning">{t("这里的倒影是直的。找灯管的倒影拐弯的地方。", "The reflections are straight here. Look for where the tubes' reflections kink.")}</Hint>
        )}
      </>
    ),
  },
  {
    title: t("把筋减薄", "Make the ribs thinner"),
    label: t("筋厚", "Rib"),
    say: t(
      "注塑设计指南常给一个经验值：筋厚取壁厚的 40% 到 60%。减到一半，根部只比壁厚多一点，倒影就直了。高光面往下限取；比 40% 还薄，筋不好充满，也太软。",
      "Molding design guides give a rule of thumb: make a rib 40 to 60% as thick as the wall. Take it down to half, and the root is barely thicker than the wall: the reflections straighten. Go to the low end behind gloss; thinner than 40%, and the rib is hard to fill and too flexible.",
    ),
    // 「减到一半」 a little before halfway.
    show: ({ c, at }) => at(0.42, () => c.ribTo(50)),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <RibSlider s={s} c={c} />
        <Readout label={t("筋背后的缩痕", "Sink behind the ribs")} value={levelWord(ribLevel(s.rib))} tone={ribLevel(s.rib) < 0.3 ? "success" : "warning"} />
        {ribTooThick(s) && (
          <Hint tone="warning">
            {t(
              `超过壁厚的 ${RIB_OK[1]}%：根部比壁厚厚出一截，最后冷却、收缩最多，正面看得出缩痕。${RIB_OK[1]}% 是经验值，深色高光面更挑剔，往下取。`,
              `Over ${RIB_OK[1]}% of the wall: the root is noticeably thicker than the wall, cools last and shrinks most, and the sink shows on the front. ${RIB_OK[1]}% is a rule of thumb; a dark glossy face is pickier, so go lower.`,
            )}
          </Hint>
        )}
        {ribTooThin(s) && (
          <Hint tone="warning">
            {t(
              `低于壁厚的 ${RIB_OK[0]}%：筋太薄，熔料流进去时凝固得早，可能充不满；筋也太软。${RIB_OK[0]}% 左右是常见的下限，也是经验值。`,
              `Under ${RIB_OK[0]}% of the wall: the rib is so thin that the melt freezes on its way in and may not fill it, and the rib is too flexible. Around ${RIB_OK[0]}% is the usual lower limit, also a rule of thumb.`,
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>40–60 % 出自 Protolabs 的注塑设计指南。这是经验值：不同塑料收缩不一样，取值也略有不同；深色、高光的外观面最挑剔，往下限取。</p>
        <p>筋薄了不够硬，就把筋加高，或者多加几条，不要加厚。</p>
      </>,
      <>
        <p>The 40–60 % comes from Protolabs' molding design guide. It's a rule of thumb: plastics shrink differently and the numbers vary a little; dark, glossy show faces are the pickiest, so go to the low end there.</p>
        <p>If a thinner rib is too weak, make it taller or add more ribs, not thicker.</p>
      </>,
    ),
    task: { label: t("把筋拖到 40% 以下，看提示怎么说", "Drag the rib under 40% and see what the warning says"), done: (s) => s.rib < RIB_OK[0] },
    terms: ["rib"],
  },
  {
    title: t("厚的地方掏空", "Core out the thick spots"),
    label: t("掏空", "Core out"),
    say: t(
      "螺丝柱是实心的，根部厚 8 mm，是壁厚的三倍多。正面这里凹得最深，减薄筋也救不了它。把中间掏空，柱壁像筋一样，取壁厚的 60% 左右。掏空以后，正面只剩一圈很浅的印子。",
      "The boss is solid: 8 mm thick at the root, more than three times the wall. The dent opposite it is the deepest, and thinner ribs can't help it. Core out the middle, and make the boss wall about 60% of the wall, like a rib. Cored out, the front keeps only a faint ring.",
    ),
    // 「把中间掏空」: turn underneath and open the hole; 「掏空以后，正面」: back to the front.
    show: ({ c, at }) => {
      at(0.5, () => {
        c.backView()
        c.coreTo(1)
      })
      at(0.8, () => c.frontView())
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("螺丝柱", "Boss")}</span>
          <Segmented
            size="sm"
            aria-label={t("螺丝柱", "Boss")}
            value={isCored(s) ? "cored" : "solid"}
            onValueChange={(v) => c.setCored(v === "cored")}
            options={[
              { value: "solid", label: t("实心", "Solid") },
              { value: "cored", label: t("掏空", "Cored") },
            ]}
          />
        </div>
        {isCored(s) && (
          <ParamSlider
            className="px-0"
            label={t("柱壁厚（占壁厚）", "Boss wall (of the wall)")}
            unit="%"
            value={s.bossWall}
            min={40}
            max={140}
            step={10}
            onChange={(v) => c.setBossWall(v)}
            hint={t(
              `= ${((s.bossWall / 100) * WALL).toFixed(2)} mm；孔 Ø5 不变，外径 Ø${(bossR(s) * 2).toFixed(0)}`,
              `= ${((s.bossWall / 100) * WALL).toFixed(2)} mm; the Ø5 hole stays, outside Ø${(bossR(s) * 2).toFixed(0)}`,
            )}
          />
        )}
        <Readout label={t("螺丝柱背后的缩痕", "Sink behind the boss")} value={levelWord(bossLevel(s))} tone={bossLevel(s) < 0.3 ? "success" : "warning"} />
        {!isCored(s) && (
          <Hint tone="warning">
            {t(
              `实心：这一块厚 ${(bossR(s) * 2).toFixed(0)} mm，是壁厚的 ${(bossR(s) * 2 / WALL).toFixed(1)} 倍，最后凝固、收缩最多。加大保压能减轻一些，根源还在。`,
              `Solid: this lump is ${(bossR(s) * 2).toFixed(0)} mm thick, ${(bossR(s) * 2 / WALL).toFixed(1)} times the wall, so it sets last and shrinks most. More packing pressure helps a little; the cause stays.`,
            )}
          </Hint>
        )}
        {bossTooThick(s) && (
          <Hint tone="warning">
            {t(
              `柱壁超过壁厚的 ${BOSS_OK}%：柱根又成了厚块，正面出一圈缩痕。${BOSS_OK}% 是经验值；要更结实，就在柱子外面加几条筋。`,
              `A boss wall over ${BOSS_OK}% of the wall: its root is a thick lump again, and a ring sinks on the front. ${BOSS_OK}% is a rule of thumb; for a stronger boss, add ribs around it.`,
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>别的厚块也一样：把实心改成均匀的薄壁，再加筋。各处壁厚接近，冷却就均匀。</p>
        <p>螺丝柱也别直接并在侧壁上，并上去又是一大块厚料；离开一点，用筋连过去。</p>
      </>,
      <>
        <p>Any other thick block is the same: turn solid into an even, thin wall plus ribs. With the thickness similar everywhere, the part cools evenly.</p>
        <p>Don't merge a boss straight into a side wall either: that makes another big lump. Stand it off a little and tie it in with a rib.</p>
      </>,
    ),
    task: { label: t("把柱壁拖到 60% 以上，看正面那一圈", "Drag the boss wall past 60% and watch the ring on the front"), done: (s) => s.triedBossWall },
    extra: ({ c }) => (
      <Button size="sm" variant="ghost" className="mt-3" onClick={() => c.backView()}>
        <ArrowDownToLine />
        {t("看背面", "View the back")}
      </Button>
    ),
  },
  {
    title: t("表面会放大，也会掩盖", "A surface can magnify, or hide"),
    label: t("外观面", "Finish"),
    say: t(
      "筋和螺丝柱改回原来的厚度，缩痕都还在。高光面像镜子，凹陷把倒影折弯，深色更显。换成哑光，倒影散开；换成咬花，同样的凹陷几乎看不出。可凹陷一点没浅，先把壁厚做匀，别指望表面遮丑。",
      "The ribs and boss are back to their original thickness, sink marks and all. A glossy face is a mirror: a dent bends the reflections, and a dark color shows it even more. Make it matte and the reflections spread; make it textured, and the same dent all but disappears. It's just as deep, though: get the wall even first, and don't count on the finish to hide it.",
    ),
    // Back to the thick ribs and the solid boss first; 「换成哑光」 about halfway, 「换成咬花」 right after.
    show: ({ c, at }) => {
      at(0.04, () => {
        c.ribTo(100)
        c.coreTo(0)
      })
      at(0.5, () => c.setFinish("matte"))
      at(0.64, () => c.setFinish("texture"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("外观面", "Show face")}</span>
          <Segmented
            size="sm"
            aria-label={t("外观面", "Show face")}
            value={s.finish}
            onValueChange={(f: SinkFinish) => c.setFinish(f)}
            options={(["gloss", "matte", "texture"] as SinkFinish[]).map((f) => ({ value: f, label: FINISH[f] }))}
          />
        </div>
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("颜色", "Color")}</span>
          <Segmented
            size="sm"
            aria-label={t("颜色", "Color")}
            value={s.dark ? "dark" : "grey"}
            onValueChange={(v) => c.setDark(v === "dark")}
            options={[
              { value: "dark", label: t("深色", "Dark") },
              { value: "grey", label: t("浅灰", "Light gray") },
            ]}
          />
        </div>
      </div>
    ),
    body: byLocale(
      <>
        <p>深色几乎没有漫反射来冲淡倒影，所以深色高光最显缩痕，筋要按下限取；浅色、咬花面宽松一些。</p>
        <p>
          咬花也不是遮丑布：它要更大的拔模角，见
          <Link to="/learn/lesson/texture-draft" className={linkCls}>
            「咬花与拔模」
          </Link>
          。保压和冷却能减轻缩痕，但先把壁厚做均匀。
        </p>
      </>,
      <>
        <p>A dark color has almost no diffuse light to wash the reflections out, so dark gloss shows sink the most and wants ribs at the low end; light colors and textured faces are more forgiving.</p>
        <p>
          Texture isn't a cover-up either: it needs more draft (see{" "}
          <Link to="/learn/lesson/texture-draft" className={linkCls}>
            Texture and draft
          </Link>
          ). Packing pressure and cooling can reduce sink, but get the wall thickness even first.
        </p>
      </>,
    ),
    task: { label: t("把颜色换成浅灰，和深色的高光比一比", "Switch the color to light gray and compare it with dark gloss"), done: (s) => s.seenLight },
    extra: ({ c }) => (
      <Predict
        key="finish"
        question={t("同样的缩痕，把外观面换成咬花，会怎样？", "Same sink marks, but the show face is textured. What happens?")}
        options={byLocale(["一样明显", "几乎看不出", "更明显"], ["Just as obvious", "Barely visible", "More obvious"])}
        answer={1}
        explain={t(
          "凹陷还在，深度一点没变；只是纹理本身就把反光打乱了，眼睛找不到一条直的倒影去比较。",
          "The dent is still there, just as deep; the texture already scrambles the reflections, so the eye has no straight reflection to compare against.",
        )}
        onReveal={() => c.setFinish("texture")}
      />
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this panel, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定主壁厚（这里 2.5 mm），外观面朝上，各处尽量一样厚",
      "加筋：筋厚取壁厚的 40–60 %，高光面取下限；要更硬就加高、加条数，不加厚",
      "螺丝柱掏空：柱壁约为壁厚的 60 %，不直接并在侧壁上，用筋连过去",
      "其他局部加厚也掏空，改成均匀的薄壁加筋",
      "最后看外观面：深色高光最挑剔；咬花能掩盖，但要更大的拔模角",
    ],
    prompt:
      "建一块注塑外壳的平板：140×84，原点在中心，壁厚 2.5，上面（+Z）是深色高光外观面，沿 Z 开模。背面（−Z）加两条沿 X 的加强筋，中心线在 y = ±16，从左端 x = −70 到 x = 30，高 9，根部厚 1.25（壁厚的 50 %），两侧各 0.5° 拔模。在 (48, 0) 加一个螺丝柱，高 9，中间掏空：孔径 5，柱壁 1.5（壁厚的 60 %），外径 8，外壁和孔各 0.5° 拔模，孔不穿透外观面。壁厚、筋厚、柱壁写成参数，筋厚和柱壁用壁厚乘比例表示。筋根和柱根不加圆角。建完量一下筋根、柱根的最厚处，告诉我比壁厚多多少。",
    check: [
      "筋厚是不是按壁厚的比例给的：50 % 是 1.25，不是和壁一样厚的 2.5",
      "螺丝柱是不是掏空的：剖开看，中间要有孔、柱壁约 1.5；孔有没有穿透到外观面上",
      "螺丝柱有没有直接并到侧壁或别的厚块上：并上去就是一大块厚料，要离开一点，用筋连过去",
      "最厚处在筋根和柱根，只比壁厚多一点（这里约 2.7）；哪里明显厚出一截，哪里背后就要掏空",
      "要更硬时，加的是筋的高度和条数，不是筋厚；筋根圆角也别随手加大，圆角是在加料",
      "缩痕别靠表面去遮：深色高光最显，咬花能掩盖但要更大的拔模角；加保压只能减轻",
    ],
  },
  {
    order: [
      "Fix the main wall first (2.5 mm here), show face up, and keep it as even as you can",
      "Ribs: 40–60 % of the wall, at the low end behind gloss; for more stiffness make them taller or add more, not thicker",
      "Core out the screw boss: a boss wall about 60 % of the wall; don't merge it into a side wall, tie it in with a rib",
      "Core out any other local thickening too: an even, thin wall plus ribs",
      "Then the show face: dark gloss is the pickiest; texture hides sink, but needs more draft",
    ],
    prompt:
      "Build a molded housing panel: 140×84 centered on the origin, a 2.5 wall, the top (+Z) a dark high-gloss show face, pulled along Z. On the back (−Z) add two ribs running along X with their center lines at y = ±16, from the left end at x = −70 to x = 30, 9 high, 1.25 thick at the root (50 % of the wall), with 0.5° of draft on each side. At (48, 0) add a screw boss 9 high, cored out: a 5 hole, a 1.5 boss wall (60 % of the wall), 8 outside, 0.5° of draft on the outside and in the hole, and the hole doesn't break through the show face. Make the wall, rib and boss wall thicknesses parameters, with the rib and boss wall written as the wall times a ratio. No fillets at the rib or boss roots. When it's built, measure the thickest spot at the rib and boss roots and tell me how much thicker than the wall they are.",
    check: [
      "Is the rib thickness a share of the wall? 50 % is 1.25, not 2.5 like the wall",
      "Is the boss cored? Cut it open: there should be a hole and a boss wall of about 1.5; does the hole break through the show face?",
      "Is the boss merged into a side wall or another thick block? That makes a big lump: stand it off and tie it in with a rib",
      "The thickest spots are the rib and boss roots, only a little over the wall (about 2.7 here); wherever it's clearly thicker, core it out from behind",
      "For stiffness, are the ribs taller or more numerous rather than thicker? And no large root fillets: a fillet adds material",
      "Is the sink being hidden by the surface? Dark gloss shows it most; texture hides it but needs more draft; more packing only reduces it",
    ],
  },
)

const lesson: LessonDef<SinkState, SinkScene> = {
  id: "sink-marks",
  codes: ["6.3.2"],
  title: t("光面会放大缺陷", "Sink marks on gloss"),
  create: (v, emit) => new SinkScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "缩痕来自厚的地方：筋根、螺丝柱、局部加厚，它们最后冷却、收缩最多，把外观面拉凹",
      "筋厚取壁厚的 40–60 %（约一半），高光面取下限；厚块掏空，让壁厚均匀",
      "高光、深色最显缩痕，哑光和咬花能掩盖；先把壁厚做对，别指望表面遮丑",
    ],
    [
      "Sink marks come from thick spots: rib roots, bosses, local thickening. They cool last, shrink most and pull the show face in",
      "Make ribs 40–60 % of the wall (about half), at the low end behind gloss; core out thick blocks so the wall stays even",
      "Gloss and dark colors show sink most, matte and texture hide it; get the wall thickness right first instead of counting on the finish",
    ],
  ),
  next: {
    to: "/learn/lesson/stiffness-ribs",
    label: t("加强筋与刚度", "Ribs and stiffness"),
    text: t("筋只能薄，那怎么让零件够硬：筋的高度、间距和走向。", "Ribs have to stay thin, so how do you make a part stiff: rib height, spacing and direction."),
  },
  overlay: ({ s, c }) => (
    <div className="pointer-events-none absolute left-3 right-36 top-3 flex flex-wrap gap-2">
      <SceneChip>
        <Eye />
        {FINISH[s.finish]}
      </SceneChip>
      <SceneChip>{t(`筋 ${s.rib}% 壁厚`, `Rib ${s.rib}% of wall`)}</SceneChip>
      <SceneChip>{isCored(s) ? t("螺丝柱掏空", "Cored boss") : t("螺丝柱实心", "Solid boss")}</SceneChip>
      {s.shrink > 0 && <SceneChip tone="primary">{t("凹陷放大显示", "Dents exaggerated")}</SceneChip>}
      <button type="button" className="pointer-events-auto" onClick={() => (s.step === 0 ? c.sectionView() : c.frontView())} title={t("回到原视角", "Back to the original view")}>
        <SceneChip>
          <View />
        </SceneChip>
      </button>
    </div>
  ),
}

export default lesson
