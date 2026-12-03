import type * as React from "react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  BOX_BOTTOM,
  BOX_TOP,
  COLUMN,
  PerspectiveScene,
  RINGS,
  STEP,
  TOL,
  cornerTooSharp,
  distOf,
  nearCorner,
  pitchOf,
  skewOf,
  visitOf,
  type PerspState,
  type Visit,
} from "./perspective-ellipses.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 6.4.1 「透视与椭圆」: horizon = eye level → vanishing points on the horizon → how far apart they sit →
 * three-point → ellipses hung on their axis → ellipse degree vs distance from the horizon, played step
 * by step (docs/specs/2026-11-30-lesson-playback.md). Turned too far, the scene says so: a lens so wide
 * the box's nearest corner is drawn sharper than a right angle, an ellipse hung crooked on its axis, ring
 * ellipses drawn backwards.
 */
type Ctx = StepCtx<PerspState, PerspectiveScene>

const VISIT: Record<Visit, string> = {
  below: t("眼睛低于盒子：看得到底面", "Eye below the box: you see its underside"),
  through: t("视平线穿过盒子：顶面底面都看不到", "The horizon cuts through the box: neither top nor bottom shows"),
  above: t("眼睛高于盒子：看得到顶面", "Eye above the box: you see its top"),
}

function EyeSlider({ s, c, max = 250, hint }: Ctx & { max?: number; hint?: React.ReactNode }) {
  return <ParamSlider className="mt-2 px-0" label={t("眼高", "Eye height")} value={Math.round(s.eye)} min={20} max={max} onChange={(v) => c.setEye(v)} hint={hint} />
}

const STEPS: StepDef<PerspState, PerspectiveScene>[] = [
  {
    title: t("视平线就是眼睛的高度", "The horizon line is your eye height"),
    label: t("视平线", "Horizon"),
    say: t(
      "画透视，先定视平线：它就是你眼睛的高度。眼睛比盒子低，看得到底面；和盒子一样高，顶面底面都看不到；比盒子高，就看得到顶面。",
      "A perspective drawing starts with the horizon line: it is the height of your eye. With your eye below the box, you see its underside; level with it, neither top nor bottom shows; above it, you see the top.",
    ),
    // The eye goes below, level, above, as each is said.
    show: ({ c, at }) => {
      at(0.3, () => c.eyeTo(40))
      at(0.52, () => c.eyeTo(110))
      at(0.78, () => c.eyeTo(200))
    },
    params: (ctx) => {
      const { s } = ctx
      const level = Math.abs(s.eye - BOX_TOP) <= 3 ? "top" : Math.abs(s.eye - BOX_BOTTOM) <= 3 ? "bottom" : null
      return (
        <>
          <EyeSlider {...ctx} hint={t(`盒子底面 ${BOX_BOTTOM} mm，顶面 ${BOX_TOP} mm`, `Box bottom ${BOX_BOTTOM} mm, top ${BOX_TOP} mm`)} />
          {level && (
            <Hint>
              {level === "top"
                ? t("眼睛和顶面一样高：顶面缩成一条线，正好压在视平线上。", "Your eye is level with the top: the top face shrinks to a line, right on the horizon.")
                : t("眼睛和底面一样高：底面缩成一条线，正好压在视平线上。", "Your eye is level with the bottom: the bottom face shrinks to a line, right on the horizon.")}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>视平线上的每一点都和眼睛一样高。所以它跟着眼睛走，不跟着物体走：同一张图里的所有东西，共用这一条视平线。</p>
        <p>任何水平的面都一样：比眼睛低的，看得到它的上面；比眼睛高的，看得到下面；正好和眼睛一样高的，缩成一条线。</p>
      </>,
      <>
        <p>Every point on the horizon line is at the height of your eye. So it follows your eye, not the object: everything in one drawing shares the same horizon.</p>
        <p>The same goes for any horizontal surface: below your eye, you see its top; above your eye, its underside; exactly at eye height, it shrinks to a line.</p>
      </>,
    ),
    task: { label: t("可以自己拖眼高，从盒子下面、中间、上面各看一次", "If you like, drag the eye height yourself and look at the box from below, level with it, and from above"), done: (s) => s.seen.length >= 3 },
    extra: ({ s }) => (
      <div className="mt-2 flex flex-wrap gap-1.5 text-caption">
        {(["below", "through", "above"] as const).map((k) => (
          <span key={k} className={cn("rounded-sm px-1.5 py-0.5", s.seen.includes(k) ? "bg-success-subtle text-success" : "bg-muted text-muted-foreground")}>
            {k === "below" ? t("从下面", "From below") : k === "through" ? t("平视", "Level") : t("从上面", "From above")}
          </span>
        ))}
      </div>
    ),
    note: t(
      "视线水平时，视平线正好在画面中间。产品速写常把眼睛放得比物体高一点，同时看到顶面和两个侧面，信息最多。",
      "With a level gaze the horizon runs through the middle of the picture. Product sketches usually put the eye a little above the object, so the top and two sides all show: the most information in one view.",
    ),
    noteTitle: t("速写习惯", "Sketching habit"),
  },
  {
    title: t("灭点：平行线在视平线上汇聚", "Vanishing points: parallel lines meet on the horizon"),
    label: t("灭点", "Vanishing points"),
    say: t(
      "一组平行的边，在画面里汇聚到同一点，叫灭点。水平边的灭点，都在视平线上。盒子有两组水平边，就有两个灭点，这是两点透视；把一个面转到正对你，只剩一个灭点，就是一点透视。",
      "A set of parallel edges meets at one point in the picture: the vanishing point. For horizontal edges, it always lies on the horizon. The box has two sets of horizontal edges, so two vanishing points: two-point perspective. Turn one face square to you, and only one is left: one-point perspective.",
    ),
    // The lines are drawn at 「汇聚」; the box turns square at the last sentence.
    show: ({ c, at }) => {
      at(0.1, () => c.showVps())
      at(0.72, () => c.yawTo(0))
    },
    params: ({ s, c }) => {
      const one = s.yaw <= 1 || s.yaw >= 89
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("转动盒子", "Turn the box")} unit="°" value={Math.round(s.yaw)} min={0} max={90} onChange={(v) => c.setYaw(v)} />
          <div className="mt-2">
            <Readout label={t("透视", "Perspective")} value={one ? t("一点透视", "One-point") : t("两点透视", "Two-point")} tone="primary" />
          </div>
        </>
      )
    },
    body: byLocale(
      <>
        <p>为什么在视平线上：从眼睛出发，画一条和这组边平行的视线，它落在画面上的那一点就是灭点。边是水平的，这条视线也是水平的，所以它落在和眼睛一样高的地方。</p>
        <p>和画面平行的边不汇聚：一点透视里正对你的那个面，水平边和竖边在画里都保持平行。</p>
      </>,
      <>
        <p>
          Why on the horizon: from your eye, draw a line of sight parallel to that set of edges; where it meets the picture is the vanishing point. The edges are horizontal, so this line of sight is horizontal too, and it lands at
          the height of your eye.
        </p>
        <p>Edges parallel to the picture don't converge: in one-point perspective, the face square to you keeps its horizontal and vertical edges parallel in the drawing.</p>
      </>,
    ),
    task: { label: t("可以自己转盒子：转出一个两点透视，再转出一个一点透视", "If you like, turn the box yourself: find a two-point view, then a one-point view"), done: (s) => s.oneSeen && s.twoSeen },
    extra: ({ c }) => (
      <Predict
        question={t("把盒子转到一个面正对着你（0°），两组水平边会怎样？", "Turn the box so one face looks straight at you (0°). What happens to the two sets of horizontal edges?")}
        options={byLocale(
          ["两个灭点都还在，只是挪了位置", "一组汇聚到画面正中的一个灭点，另一组变成水平的平行线", "两组都不再汇聚"],
          ["Both vanishing points remain, just moved", "One set meets at a single point in the middle; the other becomes horizontal parallel lines", "Neither set converges any more"],
        )}
        answer={1}
        explain={t(
          "正对你的那个面和画面平行，它的水平边不再汇聚；伸向远处的那组边汇聚到视线正前方，就在视平线中间。这就是一点透视。",
          "The face square to you is parallel to the picture, so its horizontal edges no longer converge. The edges running away from you meet straight ahead, in the middle of the horizon. That is one-point perspective.",
        )}
        onReveal={() => c.setYaw(0)}
      />
    ),
  },
  {
    title: t("灭点太近，盒子就变形", "Vanishing points too close distort the box"),
    label: t("灭点远近", "VP spacing"),
    say: t(
      "镜头越广，眼睛就得凑得越近，两个灭点也靠得越近。靠得太近，盒子最近的角会画成锐角，看着就变形了。速写时宁可把灭点放远，常常放到纸外。",
      "The wider the lens, the closer your eye has to be, and the closer the two vanishing points come. Too close, and the box's nearest corner is drawn sharper than a right angle, and it looks distorted. In a sketch, keep the vanishing points far apart, often off the page.",
    ),
    // The lens widens through the first sentence (the corner turns sharp as the second begins), then narrows at 「放远」.
    show: ({ c, at }) => {
      at(0.16, () => c.lensTo(126, 4000))
      at(0.72, () => c.lensTo(35, 1600))
    },
    params: ({ s, c }) => {
      const corner = Math.round(nearCorner(s).angle)
      return (
        <>
          <ParamSlider
            className="mt-2 px-0"
            label={t("镜头视角", "Lens angle")}
            unit="°"
            value={Math.round(s.lens)}
            min={20}
            max={130}
            onChange={(v) => c.setLens(v)}
            hint={t(`盒子在画面里一样大：眼睛离盒子 ${Math.round(distOf(s.lens))} mm`, `The box stays the same size in the picture: your eye is ${Math.round(distOf(s.lens))} mm from it`)}
          />
          <div className="mt-2">
            <Readout label={t("最近的角", "Nearest corner")} value={corner} unit="°" tone={cornerTooSharp(s) ? "warning" : undefined} />
          </div>
          {cornerTooSharp(s) && (
            <Hint tone="warning">
              {t(
                `失败：两个灭点靠得太近，盒子最近的角在画里只有 ${corner}°，比直角还尖。眼睛凑得太近、镜头太广，看着就被拉变形了。把视角调窄，让灭点离远些。`,
                `Failed: the two vanishing points are too close, and the box's nearest corner is drawn at only ${corner}°, sharper than a right angle. The eye is too close and the lens too wide, so it looks stretched. Narrow the lens and let the vanishing points move apart.`,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>为什么拿 90° 当界线：盒子底面的一个直角，两条边分别伸向两个灭点。以两个灭点的连线为直径画一个圆，角落在圆里，画出来大于 90°；落到圆外，就小于 90°。灭点靠得越近，这个圆越小，盒子越容易出圈。</p>
        <p>这个圆总经过画面中心正上方和正下方、偏离视线 45° 的地方。出了圈的角，已经离视线中心很远了。</p>
      </>,
      <>
        <p>
          Why 90° is the line: a right angle on the box's bottom face has one edge running to each vanishing point. Draw a circle on the line between the two vanishing points as its diameter: a corner inside the circle is
          drawn wider than 90°, one outside it narrower. The closer the vanishing points, the smaller the circle, and the sooner the box falls outside it.
        </p>
        <p>The circle always passes through the points straight above and below the center of the picture, 45° off the line of sight. A corner outside it is already far from where you are looking.</p>
      </>,
    ),
    task: { label: t("可以找一找：视角调到多大，最近的角刚好是 90°", "If you like, find the lens angle at which the nearest corner is exactly 90°"), done: (s) => Math.abs(nearCorner(s).angle - 90) <= 1 },
  },
  {
    title: t("三点透视：低头看，竖线也汇聚", "Three-point perspective: look down, and verticals converge too"),
    label: t("三点透视", "Three-point"),
    say: t(
      "视线水平时，画面是竖直的，竖边在画里也是竖直的。低头看盒子，画面跟着倾斜：视平线移到画面上方，竖边朝脚下的第三个灭点汇聚。产品速写多用两点透视，竖线画成竖直。",
      "With a level gaze the picture is upright, so vertical edges stay vertical in the drawing. Look down at the box and the picture tilts with you: the horizon moves up the picture, and the verticals meet at a third vanishing point below your feet. Product sketches mostly use two-point perspective, with the verticals drawn vertical.",
    ),
    // The eye looks down at 「低头看盒子」.
    show: ({ c, at }) => at(0.3, () => c.setAim(true)),
    params: (ctx) => {
      const { s, c } = ctx
      const pitch = Math.round(pitchOf(s))
      return (
        <>
          <div className="mt-2 flex items-center gap-3">
            <span className="text-small font-medium">{t("视线", "Gaze")}</span>
            <Segmented
              size="sm"
              aria-label={t("视线", "Gaze")}
              value={s.aim ? "aim" : "level"}
              onValueChange={(v) => c.setAim(v === "aim")}
              options={[
                { value: "level", label: t("视线水平", "Straight ahead") },
                { value: "aim", label: t("看向盒子", "At the box") },
              ]}
            />
          </div>
          <EyeSlider {...ctx} />
          <div className="mt-2">
            <Readout label={t("俯仰", "Pitch")} value={pitch} unit={t("°，正数是低头", "°, positive is looking down")} tone={Math.abs(pitch) >= 10 ? "primary" : undefined} />
          </div>
          {s.aim && Math.abs(pitch) < 2 && (
            <Hint>{t("眼睛和盒子中心一样高：不用低头也不用抬头，竖线又平行了。", "Your eye is level with the box's center: no looking down or up, so the verticals are parallel again.")}</Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>低头越多，第三个灭点离画面中心越近，竖线汇聚得越明显。抬头看高楼，第三个灭点在天上。</p>
        <p>物体很大、离得很近，或者想要夸张的视角时，才用三点透视。</p>
      </>,
      <>
        <p>The further you look down, the closer the third vanishing point comes to the center of the picture, and the more the verticals converge. Look up at a tall building and the third point is in the sky.</p>
        <p>Three-point is for big objects, close-up views, or when you want a dramatic angle.</p>
      </>,
    ),
    task: {
      label: t("可以在「看向盒子」时把眼高拖到盒子下面，抬头看：第三个灭点跑到了天上", "If you like, with “At the box” on, drag the eye height below the box and look up: the third vanishing point moves into the sky"),
      done: (s) => s.aim && pitchOf(s) <= -8,
    },
  },
  {
    title: t("圆变成椭圆：短轴对准轴线", "Circles become ellipses: the minor axis lies on the axis"),
    label: t("椭圆短轴", "Minor axis"),
    say: t(
      "圆柱的端面是圆，透视里是椭圆。椭圆挂歪了，端面看着就像斜着切的。规则只有一条：椭圆的短轴和圆柱的轴线在一条线上。所以先画轴线，再把椭圆挂上去。",
      "The end of a cylinder is a circle, and in perspective it's an ellipse. Hang the ellipse crooked, and the end looks cut at a slant. There is one rule: the ellipse's minor axis lies on the cylinder's axis. So draw the axis first, then hang the ellipse on it.",
    ),
    // The axis and the true minor axes appear with the rule; the crooked ellipse swings onto them at 「挂上去」.
    show: ({ c, at }) => {
      at(0.45, () => c.reveal())
      at(0.76, () => c.skewTo(0, 2000))
    },
    params: ({ s, c }) => {
      const off = skewOf(s)
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("倾斜（0° 是立着）", "Tilt (0° is upright)")} unit="°" value={s.cylTilt} min={0} max={90} step={5} onChange={(v) => c.setCylinder(s.cylYaw, v)} />
          <ParamSlider className="px-0" label={t("椭圆偏转", "Ellipse turned off")} unit="°" value={Math.round(off)} min={-60} max={60} onChange={(v) => c.setSkew(v)} />
          {Math.abs(off) > TOL ? (
            <Hint tone="warning">
              {t(
                `失败：短轴偏离轴线 ${Math.round(Math.abs(off))}°。端面的圆和轴线垂直，它的椭圆短轴一定在轴线上；偏了，画出来就像斜着切的端面。把偏转调回 0。`,
                `Failed: the minor axis is ${Math.round(Math.abs(off))}° off the axis. The end circle is square to the axis, so its ellipse's minor axis must lie on the axis; turned off, it draws an end cut at a slant. Turn it back to 0.`,
              )}
            </Hint>
          ) : s.cylTilt === 0 ? (
            <Hint>{t("立着的圆柱，轴线是竖的，短轴也是竖的。只有这时短轴才竖直。", "An upright cylinder has a vertical axis, so its minor axis is vertical too. Only then is the minor axis vertical.")}</Hint>
          ) : null}
        </>
      )
    },
    body: byLocale(
      <>
        <p>画轮子、瓶口、旋钮，都先画轴线，再把椭圆「挂」在轴线上：短轴沿着轴线，长轴和轴线垂直。轴线伸向哪个灭点，短轴就指向哪个灭点。</p>
        <p>常见的错是把所有椭圆的短轴都画成竖直的：那只对立着的圆柱成立。车轴伸向左后方，车轮椭圆的短轴就沿着车轴；画成竖直，轮子就像歪在车轴上。</p>
      </>,
      <>
        <p>To draw a wheel, a bottle neck or a knob, draw the axis first and hang the ellipse on it: the minor axis along the axis, the major axis at right angles to it. Whichever vanishing point the axis runs to, the minor axis points to it too.</p>
        <p>
          A common mistake is to draw every ellipse with a vertical minor axis: that is only right for an upright cylinder. When an axle runs to the back left, the wheel's minor axis lies along the axle; drawn vertical, the wheel
          looks skewed on its axle.
        </p>
      </>,
    ),
    task: {
      label: t(`可以拖橙色线一端的圆点，自己把椭圆挂到轴线上；换个姿态再对一次（误差 ${TOL}° 以内）`, `If you like, drag the dot at the end of the orange line and hang the ellipse on the axis yourself; then do it again in another pose (within ${TOL}°)`),
      done: (s) => s.matched.length >= 2,
    },
    extra: ({ s, c }) => (
      <>
        <ParamSlider className="mt-4 px-0" label={t("绕竖轴转", "Turn about the vertical")} unit="°" value={s.cylYaw} min={0} max={180} step={5} onChange={(v) => c.setCylinder(v, s.cylTilt)} />
        <div className="mt-2 text-small text-muted-foreground">
          {t("已对上", "Matched")} <span className="tabular">{s.matched.length}</span> / 2
        </div>
        {s.err !== null &&
          (s.err <= TOL ? (
            <Hint>
              {t(
                `对上了，只差 ${s.err.toFixed(1)}°。蓝线是算出来的真实短轴，虚线是圆柱的轴线：两者在一条线上。`,
                `Matched, only ${s.err.toFixed(1)}° off. The blue line is the true minor axis, computed from the picture; the dashed line is the cylinder's axis. They lie on one line.`,
              )}
            </Hint>
          ) : (
            <Hint tone="warning">
              {t(`还差 ${Math.round(s.err)}°。找椭圆最窄的方向，或者想象圆柱的轴线从椭圆中心穿出去。`, `Still ${Math.round(s.err)}° off. Find the ellipse's narrowest direction, or picture the cylinder's axis coming out of its center.`)}
            </Hint>
          ))}
      </>
    ),
    note: t(
      "严格地说，视线对着轴线上的某一点时，短轴和轴线完全重合，这里转动视图就是这样。按住右键平移，把圆柱挪到画面边上，标签里会出现几度的偏差：这是广角边缘的畸变。速写时照规则画，把物体放在画面中部。",
      "Strictly, the minor axis lies exactly on the axis when your line of sight passes through a point on the axis, as it does here when you orbit. Pan with the right mouse button to move the cylinder to the edge of the picture, and the label shows a few degrees of difference: wide-angle distortion. In a sketch, follow the rule and keep the object near the middle of the picture.",
    ),
    noteTitle: t("精确地说", "Strictly speaking"),
  },
  {
    title: t("离视平线越远，椭圆越圆", "The further from the horizon, the rounder the ellipse"),
    label: t("椭圆度数", "Degree"),
    say: t(
      "立柱上套着五个一样大的圆环。离视平线越近，椭圆越扁，正好在视平线上，就缩成一条直线；离得越远，越圆。宽窄画反了，是最常见的错误。",
      "Five equal rings sit on a column. The nearer a ring is to the horizon, the flatter its ellipse, and right on the horizon it shrinks to a straight line; the further away, the rounder. Drawing them backwards is the most common mistake.",
    ),
    // Degrees show as the rule is said; at 「画反了」 the rings are drawn backwards for a moment, then right again.
    show: ({ c, at }) => {
      at(0.22, () => c.showDegrees())
      at(0.76, () => c.setFlip(true))
      at(0.97, () => c.setFlip(false))
    },
    params: (ctx) => {
      const { s, c } = ctx
      return (
        <>
          <EyeSlider {...ctx} max={240} hint={t(`圆环高度 ${RINGS.join("、")} mm`, `Rings at ${RINGS.slice(0, -1).join(", ")} and ${RINGS[RINGS.length - 1]} mm`)} />
          <div className="mt-2 flex items-center gap-3">
            <span className="text-small font-medium">{t("画法", "Drawn")}</span>
            <Segmented
              size="sm"
              aria-label={t("画法", "Drawn")}
              value={s.flip ? "flip" : "true"}
              onValueChange={(v) => c.setFlip(v === "flip")}
              options={[
                { value: "true", label: t("按透视", "In perspective") },
                { value: "flip", label: t("画反了", "Backwards") },
              ]}
            />
          </div>
          {s.flip && (
            <Hint tone="warning">
              {t(
                "失败：宽窄画反了。椭圆有多圆，看它离视平线多远，不看离你多近：离视平线最近的那圈最扁，最远的最圆。",
                "Failed: drawn backwards. How round an ellipse is depends on how far it is from the horizon, not how close it is to you: the ring nearest the horizon is the flattest, the furthest the roundest.",
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>椭圆的「度数」是这样定的：短轴 ÷ 长轴 = sin（度数），椭圆模板就按度数分档。离视平线越远，你越是从上方或下方看这个圆，度数越大。</p>
        <p>一个立着的杯子整个在视平线下面：杯底比杯口低，离视平线更远，所以杯底的椭圆比杯口的圆。</p>
      </>,
      <>
        <p>An ellipse&apos;s “degree” is defined by minor ÷ major = sin(degree), and ellipse templates are graded in degrees. The further from the horizon, the more you see the circle from above or below, and the higher the degree.</p>
        <p>An upright cup sits entirely below the horizon: its base is lower than its rim, further from the horizon, so the base&apos;s ellipse is rounder than the rim&apos;s.</p>
      </>,
    ),
    task: { label: t("可以把眼睛升到最上面那圈的高度，让它变成一条直线", "If you like, raise your eye to the top ring's height, so it becomes a straight line"), done: (s) => Math.abs(s.eye - RINGS[RINGS.length - 1]) <= 4 },
    extra: ({ c }) => (
      <Predict
        question={t("眼睛和中间那圈一样高。五个圈里，哪个看上去最圆？", "Your eye is level with the middle ring. Which of the five rings looks roundest?")}
        options={byLocale(["中间那圈，它离眼睛最近", "最上和最下的两圈", "五个一样圆，它们大小相同"], ["The middle one: it's nearest your eye", "The top and bottom ones", "All five: they're the same size"])}
        answer={1}
        explain={t(
          "中间那圈在视平线上，缩成了一条线；离视平线越远，你越是从上方或下方看它，椭圆就越圆。",
          "The middle ring is on the horizon, so it has shrunk to a line. The further a ring is from the horizon, the more you look at it from above or below, and the rounder it gets.",
        )}
        onReveal={() => {
          c.setFlip(false)
          c.setEye(COLUMN.mid)
          c.showDegrees()
        }}
      />
    ),
    note: t(
      "橙色短线是每个椭圆的短轴，它们都落在立柱的轴线上。这里的相机看向立柱中间，所以低头时竖线会稍稍汇聚。",
      "The short orange lines are each ellipse's minor axis, and they all fall on the column's axis. The camera here looks at the middle of the column, so when you look down the verticals converge slightly.",
    ),
    noteTitle: t("看短轴", "Minor axes"),
  },
]

/** Side elevation: where the eye is against the box (or the rings). */
function SideView({ s }: { s: PerspState }) {
  const y = (z: number) => 104 - z * 0.36
  const ring = s.step === STEP.rings
  return (
    <svg width={196} height={112} viewBox="0 0 196 112" className="block text-foreground" aria-label={t("侧视示意", "Side view")}>
      <line x1={4} x2={192} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity={0.3} />
      {ring ? (
        <>
          <rect x={146} y={y(COLUMN.z1)} width={26} height={y(COLUMN.z0) - y(COLUMN.z1)} className="text-muted-foreground" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeOpacity={0.4} />
          {RINGS.map((z) => (
            <line key={z} x1={142} x2={176} y1={y(z)} y2={y(z)} className="text-primary" stroke="currentColor" strokeWidth={1.5} />
          ))}
        </>
      ) : (
        <rect x={140} y={y(BOX_TOP)} width={40} height={y(BOX_BOTTOM) - y(BOX_TOP)} className="text-muted-foreground" fill="currentColor" fillOpacity={0.15} stroke="currentColor" strokeOpacity={0.5} />
      )}
      <line x1={14} x2={192} y1={y(s.eye)} y2={y(s.eye)} stroke="currentColor" strokeWidth={1.2} strokeDasharray="4 3" />
      <circle cx={14} cy={y(s.eye)} r={4.5} className="text-primary" fill="currentColor" />
      <text x={22} y={y(s.eye) - 5} fill="currentColor" className="text-caption">
        {t("视平线", "Horizon")}
      </text>
    </svg>
  )
}

function Overlay({ s }: { s: PerspState }) {
  const showSide = s.step !== STEP.cylinder
  const lens = Math.round(s.lens)
  return (
    <div className="pointer-events-none absolute left-3 top-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <SceneChip>{t(`视口就是你的眼睛 · 镜头视角 ${lens}°`, `The view is your eye · ${lens}° lens`)}</SceneChip>
        {s.step <= STEP.three && <SceneChip tone="primary">{VISIT[visitOf(s.eye)]}</SceneChip>}
      </div>
      {/* The side view needs room: on a narrow screen the view is half the height, and it would cover the drawing. */}
      {showSide && (
        <div className="w-fit rounded-lg border bg-popover p-2 shadow-popover max-lg:hidden">
          <div className="mb-1 text-caption text-muted-foreground">{t("侧面看：眼睛和物体的高度", "From the side: eye and object heights")}</div>
          <SideView s={s} />
        </div>
      )}
    </div>
  )
}

/** 思路卡: the order, how to ask an agent for reference bodies to sketch from, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定视平线：眼睛多高，它就在哪；产品速写常把眼睛放得比物体高一点，看得到顶面",
      "在视平线上定两个灭点，离得远一些，常常在纸外；盒子最近的角别画得比直角还尖",
      "竖线画成竖直（两点透视）；俯视、仰视得厉害时，才用第三个灭点",
      "画圆柱先画轴线，再把椭圆挂上去：短轴在轴线上，长轴和轴线垂直",
      "同一根轴上的几个圆：离视平线越远画得越圆，在视平线上是一条直线",
    ],
    prompt:
      "帮我建一组画透视用的参考体，Z 朝上，单位 mm。盒子：120×80×80（沿 X、Y、Z），底面在 z = 70，中心在 Z 轴上，绕 Z 转 25°。圆柱：直径 68、长 130，中心在 (-250, 0, 110)，轴线从竖直倾斜 65°，再绕 Z 转 35°。立柱：直径 60，从 z = 20 到 z = 240，轴线在 (250, 0)；在 z = 40、85、130、175、220 处各刻一圈宽 2、深 1 的槽，当作五个一样大的圆。建完导出两张透视图（png，projection 用 perspective，不要正交）：一张从前方稍高处看，方向（零件 → 眼睛）取 (0, -1, 0.3)；一张水平看，方向取 (0.4, -1, 0)。",
    check: [
      "是不是透视：盒子平行的水平边在图里要汇聚；边全都平行，那是正交视图，拿来对照透视会画错",
      "视平线在哪：它就在眼高，只有视线水平时才在画面正中；低头看，它移到画面上方",
      "灭点：两组水平边的灭点在同一条视平线上；盒子最近的角小于 90°，说明眼睛太近、视角太广",
      "圆柱端面的椭圆：短轴是不是和轴线在一条线上。短轴竖直只对立着的圆柱成立；车轴斜着，车轮椭圆的短轴就沿着车轴",
      "立柱上的圆：眼高那圈是一条直线，离视平线越远越圆。看离视平线多远，不看离你多近：视平线下的杯子，杯底比杯口圆",
    ],
  },
  {
    order: [
      "Set the horizon first: it's wherever your eye is; product sketches usually put the eye a little above the object, so the top shows",
      "Put two vanishing points on the horizon, well apart, often off the page; don't let the box's nearest corner get sharper than a right angle",
      "Draw the verticals vertical (two-point); use a third vanishing point only when looking far down or up",
      "For a cylinder, draw the axis first and hang the ellipse on it: minor axis on the axis, major axis at right angles to it",
      "Several circles on one axis: the further from the horizon, the rounder; on the horizon, a straight line",
    ],
    prompt:
      "Build me a set of reference bodies for perspective sketching, Z up, in mm. A box: 120×80×80 (along X, Y, Z), its bottom at z = 70, centered on the Z axis, turned 25° about Z. A cylinder: diameter 68, length 130, centered at (-250, 0, 110), its axis tilted 65° from vertical and then turned 35° about Z. A column: diameter 60, from z = 20 to z = 240, its axis at (250, 0); cut a groove 2 wide and 1 deep around it at z = 40, 85, 130, 175 and 220, as five equal circles. Then export two perspective pictures (png, projection perspective, not orthographic): one from a little above the front, direction (part → eye) (0, -1, 0.3); one looking level, direction (0.4, -1, 0).",
    check: [
      "Is it perspective? The box's parallel horizontal edges must converge in the picture; if they all stay parallel, it's an orthographic view, and sketching from it will mislead you",
      "Where is the horizon? At eye height; it's in the middle of the picture only with a level gaze, and moves up the picture when you look down",
      "Vanishing points: both sets of horizontal edges vanish on the same horizon; a nearest corner under 90° means the eye is too close and the lens too wide",
      "The cylinder's end ellipses: does the minor axis lie on the axis? A vertical minor axis is right only for an upright cylinder; with a slanted axle, the wheel's minor axis runs along the axle",
      "The circles on the column: the one at eye height is a straight line, and the further from the horizon, the rounder. Distance from the horizon decides it, not distance from you: for a cup below the horizon, the base is rounder than the rim",
    ],
  },
)

const lesson: LessonDef<PerspState, PerspectiveScene> = {
  id: "perspective-ellipses",
  codes: ["6.4.1"],
  title: t("透视与椭圆", "Perspective and ellipses"),
  create: (v, emit) => new PerspectiveScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "视平线就是眼高；水平边的灭点都在视平线上，竖线只在低头或抬头时才汇聚",
      "灭点放远一些：太近，盒子最近的角画得比直角还尖，看着变形",
      "椭圆的短轴和圆柱的轴线在一条线上：先画轴线，再把椭圆挂上去",
      "离视平线越远，椭圆越圆；在视平线上缩成一条直线",
    ],
    [
      "The horizon line is your eye height. Horizontal edges vanish on it; verticals converge only when you look down or up",
      "Keep the vanishing points apart: too close, and the box's nearest corner is drawn sharper than a right angle and looks distorted",
      "An ellipse's minor axis lies on the cylinder's axis: draw the axis first, then hang the ellipse on it",
      "The further from the horizon, the rounder the ellipse; on the horizon it is a straight line",
    ],
  ),
  next: {
    to: "/learn/lesson/product-lighting",
    label: t("产品摄影的灯光", "Lighting a product"),
    text: t("形体画对了，再用光把它表现清楚。", "Once the form is drawn right, light makes it read."),
  },
  overlay: ({ s }) => <Overlay s={s} />,
}

export default lesson
