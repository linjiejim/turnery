import { RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { prefersReducedMotion } from "@/three/tween"
import { OFFSET_SHOWN, PROFILE, RevolveScene, WAIST, WAIST_CROSSED, crossesAxis, type RevolveState } from "./revolve.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 1.2.2 「旋转」: half profile + axis → solid of revolution. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md): the half profile is drawn from the axis out, the solid
 * grows to 360°, unwinds to 180°, the waist is pushed across the axis (no solid) and back, and the
 * profile moves off the axis into a ring. The angle, the waist and the distance to the axis can be
 * turned; a profile across the axis fails, and the idea card says how to ask an agent for this bottle.
 */

function AngleSlider({ s, c }: { s: RevolveState; c: RevolveScene }) {
  return <ParamSlider className="mt-2 px-0" label={t("旋转角度", "Revolve angle")} unit="°" value={s.angle} min={0} max={360} step={5} onChange={(v) => c.setAngle(v)} />
}

const STEPS: StepDef<RevolveState, RevolveScene>[] = [
  {
    title: t("只画一半", "Draw only half"),
    label: t("半截面", "Half profile"),
    say: t(
      "杯子、瓶子、轴这类回转体，只画一半截面：在前视基准面上，从中心线画到外轮廓。贴着中心线的那条边，就是旋转轴的位置；另一半由旋转生成。",
      "Cups, bottles, shafts: for revolved parts like these you draw only half the cross-section, on the Front plane, from the centerline out to the outer profile. The edge on the centerline is where the axis goes; the revolve makes the other half.",
    ),
    // The profile is drawn on 「从中心线画到外轮廓」, the axis named on 「旋转轴」, the other half on 「另一半」.
    show: ({ c, at }) => {
      at(0.43, () => c.drawProfile())
      at(0.72, () => c.markAxis())
      at(0.81, () => c.showOtherHalf())
    },
    params: ({ s, c }) => {
      const r = s.pts[WAIST][0]
      return (
        <ParamSlider
          className="mt-2 px-0"
          label={t("瓶腰到轴的距离", "Waist to axis")}
          value={r}
          min={2}
          max={30}
          onChange={(v) => c.setWaist(v)}
          hint={t(`半截面上量的是到轴的距离，也就是半径。转出来，瓶腰的直径是 ${2 * r} mm。`, `In a half profile you measure the distance to the axis: the radius. Revolved, the waist is ${2 * r} mm across.`)}
        />
      )
    },
    body: byLocale(
      <>
        <p>杯子、瓶子、轴、灯罩，这些回转体在 CAD 里都只画一半截面：从中心线到外轮廓。另一半由「旋转」生成。</p>
        <p>截面贴着中心线的那条边，就是旋转轴所在的位置。截面上标的尺寸是到轴的距离，也就是半径。</p>
      </>,
      <>
        <p>Cups, bottles, shafts, lampshades: for revolved parts like these, you draw only half the cross-section in CAD, from the centerline out to the outer profile. A revolve makes the other half.</p>
        <p>The edge of the profile that lies on the centerline is where the axis of revolution goes. The sizes in the profile are distances from the axis: radii.</p>
      </>,
    ),
    task: { label: t("想自己试：拖轮廓上的蓝点，改出你喜欢的瓶形", "If you like: drag the blue points on the profile into a bottle shape you like"), done: (s) => s.dragged },
    terms: ["sketch", "revolve"],
  },
  {
    title: t("绕轴转一圈", "Once around the axis"),
    label: t("旋转", "Revolve"),
    say: t(
      "旋转就是让截面绕着轴转。转过的每个角度都留下一份截面，转满 360° 就合成一个实体。截面上的每个点都转出一个圆，离轴越远，圆越大。",
      "A revolve turns the profile about the axis. Every angle it passes leaves a copy of the profile behind, and at 360° they close up into a solid. Each point of the profile traces a circle: the farther from the axis, the bigger the circle.",
    ),
    // Grows from 「转过的每个角度」 and closes about 「转满 360°」.
    show: ({ c, at }) => at(0.2, () => c.angleTo(360, 3500)),
    params: ({ s, c }) => <AngleSlider s={s} c={c} />,
    body: byLocale(
      <p>截面绕轴转过的每一个角度都会留下一条轮廓，360° 之后合成一个实体。截面上的每个顶点，都转出实体上的一条圆形边。</p>,
      <p>At every angle the profile passes through on its way around the axis, it leaves a copy of itself behind. After 360° they close up into a solid. Every corner of the profile becomes a circular edge of the solid.</p>,
    ),
    task: { label: t("想自己试：把角度拖回 0，再慢慢转到 360°", "If you like: drag the angle back to 0, then slowly up to 360°"), done: (s) => s.scrubbed },
    terms: ["revolve"],
  },
  {
    title: t("不一定转满一圈", "It needn't go all the way around"),
    label: t("角度", "Angle"),
    say: t(
      "角度也可以小于 360°。转到哪里，实体就长到哪里，起点和终点各留下一个和草图一样的平截面。门把手的半圆、扇形的风道，都是只转一部分得到的。",
      "The angle can be less than 360°. The solid reaches as far as the revolve goes, and the start and the end each leave a flat section the same shape as the sketch. The half-round of a door handle or a fan-shaped duct comes from revolving only part of the way.",
    ),
    // Unwinds to 180° on 「转到哪里，实体就长到哪里」.
    show: ({ c, at }) => at(0.17, () => c.angleTo(180, 1600)),
    params: ({ s, c }) => <AngleSlider s={s} c={c} />,
    body: byLocale(
      <p>旋转的角度可以小于 360°。门把手的半圆、扇形的风道，都是转一部分得到的。两端高亮的面，就是和草图一样的平截面。</p>,
      <p>The angle can be less than 360°. The half-round of a door handle and a fan-shaped air duct are both made by revolving only part of the way. The highlighted faces at the two ends are flat sections the same shape as the sketch.</p>,
    ),
    task: { label: t("想自己试：转一个 90° 左右的角度", "If you like: try an angle of about 90°"), done: (s) => s.triedQuarter },
    extra: ({ c }) => (
      <Predict
        question={t("把角度改成 90°，会得到什么？", "Change the angle to 90°. What do you get?")}
        options={byLocale(
          ["一个完整的实体，只是更薄", "四分之一个实体，两端各有一个平截面", "什么也得不到，旋转必须是 360°"],
          ["A complete solid, only thinner", "A quarter of the solid, with a flat section at each end", "Nothing: a revolve has to be 360°"],
        )}
        answer={1}
        explain={t(
          "旋转角度决定实体占多大的扇形，90° 是四分之一圈；起点和终点各留下一个和草图一样的平截面。",
          "The angle decides how large a wedge the solid fills, and 90° is a quarter turn. The start and the end each leave a flat section the same shape as the sketch.",
        )}
        onReveal={() => c.setAngle(90)}
      />
    ),
  },
  {
    title: t("轮廓不能越过轴", "The profile can't cross the axis"),
    label: t("越过轴", "Crossing"),
    say: t(
      "截面不能越过旋转轴。有一部分跑到轴的另一边，转起来就会和自己转出来的部分撞在一起，几何自交，实体生成不出来。旋转失败时，先看截面有没有越过轴。",
      "The profile can't cross the axis. If part of it is on the other side, it runs into what the rest of it sweeps out as it turns: the geometry self-intersects, and no solid can be made. When a revolve fails, first check whether the profile crosses the axis.",
    ),
    // The waist goes across on 「跑到轴的另一边」 and comes back on 「先看截面有没有越过轴」. With reduced motion the
    // step stays on the failure, which is what it is about.
    show: ({ c, at }) => {
      at(0.15, () => c.waistTo(WAIST_CROSSED, 1200))
      if (!prefersReducedMotion()) at(0.82, () => c.waistTo(PROFILE[WAIST][0], 900))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("瓶腰的位置 x", "Waist position x")}
          value={s.pts[WAIST][0]}
          min={-15}
          max={30}
          onChange={(v) => c.setWaist(v)}
          hint={t("旋转轴在 x = 0。小于 0，瓶腰就到了轴的另一边。", "The axis is at x = 0. Below 0, the waist is on the other side of it.")}
        />
        {crossesAxis(s) && (
          <Hint tone="warning">
            {t(
              "截面越过了旋转轴，实体生成不出来。所有软件在这里都会失败：SOLIDWORKS 提示轮廓与中心线相交，Fusion 提示自相交。",
              "The profile crosses the axis of revolution, so no solid can be made. Every package fails here: SOLIDWORKS reports that the profile intersects the centerline, Fusion reports a self-intersection.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <p>如果截面有一部分跑到了轴的另一侧，旋转时它会和自己转出来的部分撞在一起，软件会报自交错误。截面要整个放在轴的一侧，最多贴着轴。</p>,
      <p>
        If part of the profile is on the other side of the axis, it collides with the material the profile itself sweeps out as it turns, and the software reports a self-intersection error. Keep the whole profile on one side of the
        axis, touching it at most.
      </p>,
    ),
    task: { label: t("想自己试：把一个蓝点拖到旋转轴左边", "If you like: drag a blue point to the left of the axis"), done: (s) => s.triedCross },
    extra: ({ s, c }) =>
      crossesAxis(s) ? (
        <Button size="sm" variant="secondary" className="mt-2" onClick={() => c.reset()}>
          <RotateCcw />
          {t("把轮廓恢复原样", "Restore the profile")}
        </Button>
      ) : null,
  },
  {
    title: t("轴不一定贴着轮廓", "The axis needn't touch the profile"),
    label: t("离轴", "Off axis"),
    say: t(
      "旋转轴也可以离开截面一段距离。这时中间是空的，转出来是一个环，比如垫圈、轮胎、管道的弯头。截面内侧离轴多远，中间孔的半径就是多少。",
      "The axis can also sit some distance away from the profile. Then the middle stays empty and you get a ring: a washer, a tire, a pipe elbow. However far the profile's inner edge is from the axis, that is the radius of the hole.",
    ),
    // Moves off the axis on 「离开截面一段距离」; the gap is dimensioned on 「离轴多远」.
    show: ({ c, at }) => {
      at(0.07, () => c.offsetTo(OFFSET_SHOWN, 1400))
      at(0.7, () => c.markGap())
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("截面到轴的距离", "Profile to axis")}
          value={s.axisOffset}
          min={-10}
          max={30}
          onChange={(v) => c.setAxisOffset(v)}
          hint={t("0 表示截面贴着轴，转出来是实心的；负数表示轴穿进了截面。", "At 0 the profile touches the axis and the result is solid; below 0 the axis runs through the profile.")}
        />
        <AngleSlider s={s} c={c} />
        {s.axisOffset > 0 && (
          <div className="mt-2">
            <Readout label={t("中间孔的直径", "Hole diameter")} value={2 * s.axisOffset} unit="mm" tone="primary" />
          </div>
        )}
        {crossesAxis(s) && (
          <Hint tone="warning">
            {t(
              "轴穿进了截面：截面有一部分在轴的另一边，转起来会和自己转出来的部分撞在一起，实体生成不出来。截面要整个在轴的一侧。",
              "The axis runs through the profile: part of it is on the other side, and as it turns it collides with what the rest sweeps out, so no solid can be made. Keep the whole profile on one side of the axis.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <p>旋转轴也可以离开轮廓一段距离。这时中间是空的：转出来的是一个环，比如垫圈、轮胎、管道的弯头。孔的直径是这段距离的两倍。</p>,
      <p>The axis can also sit some distance away from the profile. Then the middle stays empty and you get a ring: a washer, a tire, a pipe elbow. The hole's diameter is twice that distance.</p>,
    ),
    task: { label: t("想自己试：把距离调回 0，再慢慢加到 10 mm 以上", "If you like: set the distance back to 0, then slowly past 10 mm"), done: (s) => s.triedOffset },
  },
]

/** 思路卡: this lesson's bottle, asked of an agent with its half profile, axis and sizes. */
const IDEA: Idea = byLocale(
  {
    order: [
      "Z 朝上，半截面画在前视基准面 XZ 上，竖着的 Z 轴就是中心线",
      "从中心线往外画：一条边贴着轴，外轮廓标出每处的高度和到轴的距离，也就是半径",
      "截面整个放在轴的一侧，不越过轴",
      "绕 Z 轴旋转 360°；只要一部分时把角度改小，两端是平截面",
      "中间要空，就让截面内侧离开轴，离开的距离就是孔的半径",
    ],
    prompt:
      "建一个瓶形的实心回转体，Z 朝上。在前视基准面（XZ）上画半截面：一条边贴着 Z 轴，从 Z=0 到 Z=52；外轮廓从下往上用直线依次连起这几处：Z=0 处直径 44，Z=6 处直径 48，Z=26 处收腰到直径 28，Z=44 处直径 32，Z=52 处直径 38，再用底边、顶边和贴轴的那条边封闭。半截面上画的是半径，也就是直径的一半。截面整个在 Z 轴的 +X 一侧，绕 Z 轴旋转 360°。把高度和各处直径做成参数。建完量一下外形尺寸，应该是 48×48×52。",
    check: [
      "外形是不是 48×48×52、高沿 Z：让它量出来，别只看截图。量出来 96 宽，多半是把直径当成到轴的距离画进了半截面",
      "截面是不是只画了一半，一条边贴着轴：画成完整截面再旋转，会得到重叠的实体",
      "旋转报错时，先看截面有没有越过轴：轴两侧的截面转起来会扫过同一片空间，几何自交，生成不出实体",
      "转了多少度：要一整圈就是 360°；转少了是一块扇形，两端各有一个平截面",
      "中间该是实心的：中心有个孔，说明截面内侧离开了轴",
    ],
  },
  {
    order: [
      "Z up: sketch the half profile on the Front plane, XZ, where the upright Z axis is the centerline",
      "Draw out from the centerline: one edge on the axis, the outline dimensioned with heights and distances from the axis, which are radii",
      "Keep the whole profile on one side of the axis, never across it",
      "Revolve it 360° about Z; for only part of it, use a smaller angle, and the ends are flat sections",
      "For a hollow middle, move the profile's inner edge off the axis: that distance is the hole's radius",
    ],
    prompt:
      "Build a solid, bottle-shaped revolved part, Z up. On the Front plane (XZ), sketch the half profile: one edge on the Z axis, from Z=0 to Z=52; the outline runs up in straight lines through these: Ø44 at Z=0, Ø48 at Z=6, narrowing to Ø28 at Z=26, Ø32 at Z=44 and Ø38 at Z=52, closed by the bottom edge, the top edge and the edge on the axis. The half profile is drawn with radii, half of each diameter. Keep the whole profile on the +X side of the Z axis and revolve it 360° about Z. Make the height and the diameters parameters. When done, measure the overall size: it should be 48×48×52.",
    check: [
      "Is it 48×48×52, with the height along Z? Have it measured, don't go by a screenshot. If it measures 96 wide, the diameters were probably drawn as distances from the axis",
      "Is only half the section drawn, with one edge on the axis? Revolve a complete section and you get overlapping solids",
      "If the revolve fails, first check whether the profile crosses the axis: profile on both sides of the axis sweeps through the same space, the geometry self-intersects, and there's no solid",
      "How far did it turn? A full turn is 360°; less gives a wedge with a flat section at each end",
      "The middle should be solid: a hole down the center means the profile's inner edge left the axis",
    ],
  },
)

const lesson: LessonDef<RevolveState, RevolveScene> = {
  id: "revolve",
  codes: ["1.2.2"],
  title: t("旋转：半截面绕轴转一圈", "Revolve: half a profile, once around an axis"),
  create: (v, emit) => new RevolveScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["回转体只画半截面，截面一侧贴着旋转轴", "角度小于 360° 时两端是平的截面", "轮廓越过轴线会自交失败；轴离开轮廓则得到环"],
    [
      "For a revolved part, draw only half the cross-section, with one side on the axis",
      "Below 360°, both ends are flat sections",
      "A profile that crosses the axis self-intersects and fails; an axis away from the profile gives a ring",
    ],
  ),
  next: {
    to: "/learn/teardown/mug",
    label: t("马克杯拆解", "Mug teardown"),
    text: t("看旋转、圆角、抽壳在一个真实零件里怎么配合。", "See how revolve, fillet and shell work together in a real part."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>{t("草图1 · 前视基准面", "Sketch1 · Front plane")}</SceneChip>
      {s.step >= 1 &&
        (crossesAxis(s) ? (
          <SceneChip className="text-destructive">{t("旋转 · 生成不出实体", "Revolve · no solid")}</SceneChip>
        ) : (
          <SceneChip tone="primary">{byLocale(<>旋转 {s.angle}°</>, <>Revolve {s.angle}°</>)}</SceneChip>
        ))}
    </div>
  ),
}

export default lesson
