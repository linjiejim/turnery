import * as React from "react"
import { Box, PenLine } from "lucide-react"
import { cn } from "@/lib/utils"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import { PLANE_NAMES, SketchToSolid, draftTooBig, type LessonState } from "./sketch-to-solid.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 1.1.3 · 1.2.1 「从草图到实体」: plane → sketch → constraints → dimensions →
 * extrude → options → change a parameter. The parametric loop in one lesson, played step by step
 * (docs/specs/2026-11-30-lesson-playback.md): each step acts out its change, its sizes can be turned,
 * a draft too big for the depth fails, and the idea card says how to ask an agent for this block.
 */
const STEPS: StepDef<LessonState, SketchToSolid>[] = [
  {
    title: t("先选一个平面", "Pick a plane first"),
    label: t("基准面", "Plane"),
    say: t(
      "建模从「画在哪儿」开始。每个零件自带原点和三个基准面；这里 Z 朝上，水平的那块是上视基准面 XY，草图就画在它上面。",
      "Modeling starts with where to draw. Every part comes with an origin and three datum planes; with Z up, the flat one is the Top plane, XY, and the sketch goes on it.",
    ),
    // Beats land near their words: 「上视基准面」 is said about halfway.
    show: ({ c, at }) => at(0.55, () => c.pickPlane("XY")),
    body: byLocale(
      <>
        <p>建模从「画在哪儿」开始。每个零件都自带一个原点和三个互相垂直的基准面，后面所有的几何都以它们为参照。</p>
        <p>这里用 Z 轴朝上的约定（Onshape、Rhino、NX 都这样），所以水平的那块是上视基准面 XY。</p>
      </>,
      <>
        <p>Modeling starts with “where do I draw?” Every part comes with an origin and three mutually perpendicular datum planes, and all the geometry that follows references them.</p>
        <p>This lesson uses the Z-up convention (as Onshape, Rhino and NX do), so the horizontal one is the Top plane, XY.</p>
      </>,
    ),
    task: { label: t("点一下竖着的两块基准面，看它们叫什么", "Click the two upright planes to see what they're called"), done: (s) => s.wrongPlane !== null },
    extra: ({ s }) =>
      s.wrongPlane ? (
        <Hint tone="warning">
          {byLocale(
            <>
              这是{PLANE_NAMES[s.wrongPlane]} {s.wrongPlane}。这节课画在水平的那块上。
            </>,
            <>
              That's the {PLANE_NAMES[s.wrongPlane]} {s.wrongPlane}. This lesson draws on the flat one.
            </>,
          )}
        </Hint>
      ) : null,
    note: t(
      "SOLIDWORKS 默认 Y 轴朝上，它的「上视基准面」其实是 XZ。换软件时，先看清哪根轴朝上。",
      "SOLIDWORKS is Y-up by default, so its “Top Plane” is actually XZ. When you switch software, check which axis points up first.",
    ),
    terms: ["plane"],
  },
  {
    title: t("正对草图平面", "Face the sketch plane"),
    label: t("正视", "Face it"),
    say: t(
      "开始草图时，视图转过来正对草图平面（SOLIDWORKS 叫「正视于」）。草图里都是 2D 线条，正对着才看得准。",
      "Starting a sketch turns the view to face its plane (SOLIDWORKS calls it “Normal To”). A sketch is all 2D lines, and you judge them best face-on.",
    ),
    body: byLocale(
      <>
        <p>在平面上开始草图后，视图会转过来正对它（SOLIDWORKS 叫「正视于」，Fusion 叫 Look At）。草图里画的都是 2D 线条。</p>
        <p>看 3D 的时候可以随便转，但回到草图时，最好正对着画。</p>
      </>,
      <>
        <p>When you start a sketch on a plane, the view turns to face it squarely (SOLIDWORKS calls this “Normal To”, Fusion “Look At”). A sketch contains only 2D lines.</p>
        <p>Orbit freely while you look at the 3D model, but when you come back to the sketch, it's best to draw face-on.</p>
      </>,
    ),
    task: {
      label: t("拖动画面转开一点，再点右上角视图方块的「上」回到正对", "Drag to orbit away a little, then click “Top” on the view cube at the top right to face the sketch again"),
      done: (s) => s.backToTop,
    },
    extra: ({ s }) => (s.orbited && !s.backToTop ? <Hint>{t("好，现在点视图方块上的「上」。", "Good. Now click “Top” on the view cube.")}</Hint> : null),
    terms: ["sketch"],
  },
  {
    title: t("画一个矩形", "Draw a rectangle"),
    label: t("草图", "Sketch"),
    say: t(
      "画一个矩形：软件自动加上水平、竖直约束，所以它始终是矩形。但位置和大小还没定，还剩 4 个自由度，线是蓝的，拖得动。",
      "Draw a rectangle: the software adds horizontal and vertical constraints, so it stays a rectangle. Its position and size aren't set, 4 degrees of freedom are left, and the blue lines can still be dragged.",
    ),
    show: ({ c, at }) => at(0.5, () => c.wiggle()),
    body: byLocale(
      <>
        <p>矩形由 4 条线组成。软件会自动给它加上「水平」「竖直」约束，所以它始终是个矩形。</p>
        <p>但它的位置和大小还没定：还剩 4 个自由度，横向位置、纵向位置、宽、高。蓝色就表示「还能动」。</p>
      </>,
      <>
        <p>A rectangle is made of 4 lines. The software adds “horizontal” and “vertical” constraints to it automatically, so it always stays a rectangle.</p>
        <p>But its position and size aren't set yet. It has 4 degrees of freedom left: horizontal position, vertical position, width and height. Blue means “can still move”.</p>
      </>,
    ),
    task: { label: t("自己拖一下右上角的蓝点", "Drag the blue point at the top right yourself"), done: (s) => s.dragged },
    terms: ["sketch"],
  },
  {
    title: t("用约束固定位置", "Fix the position with a constraint"),
    label: t("约束", "Constrain"),
    say: t(
      "约束管关系，不管数值。加一条「关于原点对称」，矩形的中心就钉在原点上，自由度从 4 降到 2，只剩宽和高。",
      "Constraints set relationships, not values. Make the rectangle symmetric about the origin, and its center is pinned there: the degrees of freedom drop from 4 to 2, leaving width and height.",
    ),
    show: ({ c, at }) => at(0.35, () => c.addSymmetric()),
    body: byLocale(
      <>
        <p>约束描述的是几何之间的关系，不是具体数值。给矩形加一条「关于原点对称」，它的中心就钉在原点上了。</p>
        <p>自由度从 4 降到 2，只剩宽和高。</p>
      </>,
      <>
        <p>A constraint describes a relationship between pieces of geometry, not a value. Make the rectangle “symmetric about the origin”, and its center is pinned to the origin.</p>
        <p>The degrees of freedom drop from 4 to 2: only the width and height are left.</p>
      </>,
    ),
    extra: () => <Hint>{t("拖一下角点：现在它只能绕着原点对称地缩放。", "Drag the corner: now it can only grow and shrink about the origin.")}</Hint>,
  },
  {
    title: t("用尺寸确定大小", "Set the size with dimensions"),
    label: t("尺寸", "Dimension"),
    say: t(
      "尺寸管大小。标上宽 60、高 40，最后两个自由度也定了：自由度为 0，线条变黑，叫「完全定义」。对 agent 说需求时，要说清的就是这些数。",
      "Dimensions set sizes. Width 60 and height 40 pin the last two degrees of freedom: at 0 the lines turn black, and the sketch is “fully defined”. These are the numbers to spell out when you ask an agent.",
    ),
    show: ({ c, at }) => {
      at(0.15, () => c.addDim("w"))
      at(0.25, () => c.addDim("h"))
    },
    seconds: 9,
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("宽", "Width")} value={Math.round(s.rect.x1 - s.rect.x0)} min={10} max={110} onChange={(v) => c.setSize("w", v)} />
        <ParamSlider className="px-0" label={t("高", "Height")} value={Math.round(s.rect.y1 - s.rect.y0)} min={10} max={110} onChange={(v) => c.setSize("h", v)} />
      </>
    ),
    body: byLocale(
      <>
        <p>尺寸把剩下的自由度一个个钉死。加上宽和高，自由度变成 0，线条变黑：草图「完全定义」。</p>
        <p>尺寸数字可以直接点开改，形状会跟着变。</p>
      </>,
      <>
        <p>Dimensions pin down the remaining degrees of freedom one by one. Add the width and the height, and the degrees of freedom reach 0 and the lines turn black: the sketch is “fully defined”.</p>
        <p>Click a dimension's value to edit it, and the shape follows.</p>
      </>,
    ),
    extra: ({ s }) => (
      <>
        <Hint>
          {s.locked
            ? t("完全定义的草图拖不动：形状只由尺寸决定。想改大小，就改尺寸。", "A fully defined sketch can't be dragged: only the dimensions decide its shape. To change the size, change a dimension.")
            : t("拖一下角点试试：完全定义以后，它拖不动了。", "Try dragging the corner: once fully defined, it won't move.")}
        </Hint>
        <Legend />
      </>
    ),
  },
  {
    title: t("拉伸成实体", "Extrude it into a solid"),
    label: t("拉伸", "Extrude"),
    say: t(
      "退出草图，用「拉伸」把轮廓沿平面的法向推出厚度，这里拉到 20 mm。高亮的面，是这一步新长出来的。",
      "Leave the sketch, and Extrude pushes the profile out along the plane's normal, here to 20 mm. The highlighted faces are the ones this step made.",
    ),
    show: ({ c, at }) => at(0.3, () => c.growTo(20)),
    params: ({ s, c }) => <ParamSlider className="mt-2 px-0" label={t("深度", "Depth")} value={s.depth} min={1} max={80} onChange={(v) => c.setDepth(v)} />,
    body: byLocale(
      <>
        <p>退出草图，用「拉伸」把轮廓沿着平面的法向推出厚度。</p>
        <p>拖动蓝色箭头，或者直接输入深度。高亮的面，就是这一步新长出来的。</p>
      </>,
      <>
        <p>Exit the sketch and use Extrude to push the profile out along the plane's normal, giving it depth.</p>
        <p>Drag the blue arrow, or type in the depth. The highlighted faces are the new ones this step creates.</p>
      </>,
    ),
    extra: () => <Hint>{t("也可以直接拖视图里的蓝色箭头。", "You can also drag the blue arrow in the view.")}</Hint>,
    terms: ["extrude"],
  },
  {
    title: t("拉伸的选项", "Extrude options"),
    label: t("拉伸选项", "Options"),
    say: t(
      "同一个轮廓，选项不同，实体就不同：「两侧对称」以草图平面为中面，总深度不变；拔模角让侧壁带斜度，注塑件才脱得了模。拔模角大到侧壁在顶面之前合拢，拉伸就失败。",
      "Same profile, different options, a different solid: “Symmetric” uses the sketch plane as the mid-plane with the same total depth; a draft angle tilts the walls so a molded part releases. Tilt them until they meet before the far end, and the extrude fails.",
    ),
    show: ({ c, at }) => {
      at(0.18, () => c.setMode("symmetric"))
      at(0.45, () => {
        c.setMode("one")
        c.draftTo(6)
      })
    },
    seconds: 10,
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("方向", "Direction")}</span>
          <Segmented
            size="sm"
            value={s.mode}
            onValueChange={(m) => c.setMode(m)}
            options={[
              { value: "one", label: t("单向", "One side") },
              { value: "symmetric", label: t("两侧对称", "Symmetric") },
            ]}
          />
        </div>
        <ParamSlider className="px-0" label={t("拔模角", "Draft angle")} unit="°" value={s.draft} min={0} max={45} step={0.5} onChange={(v) => c.setDraft(v)} />
        <ParamSlider
          className="px-0"
          label={t("深度", "Depth")}
          value={s.depth}
          min={1}
          max={80}
          onChange={(v) => c.setDepth(v)}
          hint={t("深度越大，拔模角不用很大，侧壁就在顶面之前合拢了。", "The deeper it goes, the smaller the draft that makes the walls meet before the far end.")}
        />
        {draftTooBig(s) && (
          <Hint tone="warning">
            {t(
              "失败：侧壁每边往里收「深度 × tan 拔模角」，两边加起来超过了矩形的短边。减小拔模角或深度，或者把矩形做宽。",
              "Failed: each wall leans in by depth × tan(draft), and the two together are more than the rectangle's short side. Use less draft or depth, or a wider rectangle.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(<p>同一个轮廓，换个选项，长出来的实体就不一样。先猜，再看。</p>, <p>The same profile with different options gives a different solid. Guess first, then look.</p>),
    extra: ({ c }) => (
      <Predict
        question={t("方向改成「两侧对称」、深度还是 20，实体会怎样？", "Set the direction to “Symmetric” and keep the depth at 20. What happens to the solid?")}
        options={byLocale(
          ["向上、向下各长 20，总高 40", "上下各长 10，总高还是 20", "只向下长 20"],
          ["It grows 20 up and 20 down, 40 in total", "It grows 10 up and 10 down, still 20 in total", "It grows 20 downward only"],
        )}
        answer={1}
        explain={t(
          "对称拉伸以草图平面为中面，总深度不变，两边各占一半。对称零件这样建，中面正好落在基准面上，后面镜像、装配都更省事。",
          "A symmetric extrude uses the sketch plane as its mid-plane: the total depth stays the same, half on each side. Build a symmetric part this way and its mid-plane lands right on a datum plane, which makes later mirroring and assembly easier.",
        )}
        onReveal={() => {
          c.setDraft(0)
          c.setMode("symmetric")
        }}
      />
    ),
    terms: ["extrude", "draft"],
  },
  {
    title: t("改一个尺寸，下游跟着变", "Change a dimension, and what's downstream follows"),
    label: t("参数化", "Parametric"),
    say: t(
      "特征树里，拉伸1 挂在草图1 下面：拉伸用的是草图的轮廓。回去把宽改成 90，拉伸自动跟着变宽，深度和选项照旧。这就是参数化。",
      "In the feature tree, Extrude1 hangs under Sketch1: the extrude uses the sketch's profile. Change the width to 90, and the extrude widens by itself, keeping its depth and options. That is what parametric means.",
    ),
    show: ({ c, at }) => at(0.5, () => c.setSize("w", 90)),
    params: ({ s, c }) => (
      <ParamSlider className="mt-2 px-0" label={t("草图1 · 宽度", "Sketch1 · width")} value={Math.round(s.rect.x1 - s.rect.x0)} min={20} max={110} onChange={(v) => c.setSize("w", v)} />
    ),
    body: byLocale(
      <>
        <p>左上角的特征树里，拉伸1 挂在草图1 下面：拉伸用的是草图的轮廓。这叫父子关系。</p>
      </>,
      <>
        <p>In the feature tree at the top left, Extrude1 hangs under Sketch1: the extrude uses the sketch's profile. This is called a parent–child relationship.</p>
      </>,
    ),
    extra: ({ s, c }) => <WidthPredict width={Math.round(s.rect.x1 - s.rect.x0)} onReveal={(w) => c.setSize("w", w)} />,
  },
]

function Legend() {
  return (
    <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      <span className="h-0.5 w-5 rounded-full bg-primary" />
      <span>{t("蓝色：欠定义，还能动", "Blue: under-defined, can still move")}</span>
      <span className="h-0.5 w-5 rounded-full bg-foreground" />
      <span>{t("黑色：完全定义，自由度为 0", "Black: fully defined, 0 degrees of freedom")}</span>
      <span className="h-0.5 w-5 rounded-full bg-destructive" />
      <span>{t("红色：过定义，约束互相冲突（SOLIDWORKS 的配色）", "Red: over-defined, constraints in conflict (SOLIDWORKS colors)")}</span>
    </div>
  )
}

function WidthPredict({ width, onReveal }: { width: number; onReveal: (w: number) => void }) {
  const [[from, to]] = React.useState(() => [width, width >= 90 ? 60 : 90] as const)
  return (
    <Predict
      question={t(`把草图1 的宽度从 ${from} 改成 ${to}，拉伸1 会怎样？`, `Change Sketch1's width from ${from} to ${to}. What happens to Extrude1?`)}
      options={byLocale(
        ["不变，需要重新拉伸一次", "自动变宽，深度和选项保持不变", "报错，因为拉伸已经做完了"],
        ["Nothing: you have to extrude it again", "It widens on its own and keeps its depth and options", "An error, because the extrude is already done"],
      )}
      answer={1}
      explain={t(
        "改父特征，子特征按原来的规则重新计算：轮廓跟着变，深度、方向、拔模角照旧。这就是「参数化」。",
        "Change a parent feature, and its child is recomputed by its original rules: the profile follows, and the depth, direction and draft angle stay as they were. That is what “parametric” means.",
      )}
      onReveal={() => onReveal(to)}
    />
  )
}

/** 思路卡: the order, how to ask an agent for this part, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "选基准面：上视基准面 XY（Z 朝上）",
      "在上面画矩形，加「关于原点对称」",
      "标宽 60、高 40，草图完全定义",
      "拉伸 20：沿法向单向，或两侧对称",
      "要脱模再加拔模角；尺寸都写成参数，以后改一个数就行",
    ],
    prompt:
      "建一个 60×40×20 的垫块：在上视基准面（XY，Z 朝上）上画一个关于原点对称的矩形，宽 60（沿 X）、高 40（沿 Y），向 +Z 拉伸 20。把长、宽、高做成参数 L、W、H。不要圆角和倒角。建完量一下外形尺寸。",
    check: [
      "外形是不是 60×40×20：让它量出来，别只看截图",
      "原点在不在底面中心：对称约束有没有加上；把宽改成 50，两边是不是一起收",
      "往哪边长：向 +Z，还是向下、两侧对称（总高一样是 20，位置不同）",
      "改一个参数（比如 H 改成 30），模型能不能跟着重建，有没有报错",
    ],
  },
  {
    order: [
      "Pick a datum plane: the Top plane, XY (Z up)",
      "Sketch a rectangle on it, symmetric about the origin",
      "Dimension it 60 wide and 40 high: the sketch is fully defined",
      "Extrude it 20: one side along the normal, or symmetric",
      "Add draft only if it has to come out of a mold; keep the sizes as parameters so a change is one number",
    ],
    prompt:
      "Build a 60×40×20 block: on the Top plane (XY, Z up), sketch a rectangle symmetric about the origin, 60 wide along X and 40 high along Y, and extrude it 20 toward +Z. Make length, width and height parameters L, W and H. No fillets or chamfers. Measure the overall size when you're done.",
    check: [
      "Is it 60×40×20? Have it measured, don't go by a screenshot",
      "Is the origin at the center of the bottom face? Was the symmetric constraint added? Set the width to 50: do both sides move in?",
      "Which way did it grow: toward +Z, or down, or symmetric? The height is 20 either way, the position isn't",
      "Change a parameter (H to 30): does the model rebuild, without errors?",
    ],
  },
)

function SceneBadges({ s }: { s: LessonState }) {
  if (s.step >= 1 && s.step <= 4) {
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
        <div className="flex h-7 items-center gap-1.5 rounded-md border bg-popover px-2 text-small shadow-popover">
          <PenLine className="size-3.5 text-primary" />
          {byLocale(<>草图1 · {PLANE_NAMES.XY} XY</>, <>Sketch1 · {PLANE_NAMES.XY} XY</>)}
        </div>
        {s.drawn && s.step >= 2 && (
          <div
            className={cn(
              "flex h-7 items-center gap-1 rounded-md border bg-popover px-2 text-small tabular shadow-popover",
              s.dof === 0 ? "text-foreground" : "text-primary",
            )}
          >
            {s.dof === 0 ? t("完全定义", "Fully defined") : t(`自由度 ${s.dof}`, `DOF ${s.dof}`)}
          </div>
        )}
      </div>
    )
  }
  if (s.step >= 5) {
    const rows = [
      { icon: <PenLine />, name: t("草图1", "Sketch1"), current: false },
      { icon: <Box />, name: t("拉伸1", "Extrude1"), current: s.step === 5 || s.step === 6 },
    ]
    return (
      <div className="pointer-events-none absolute left-3 top-3 w-44 rounded-lg border bg-popover p-1.5 shadow-popover">
        <div className="px-2 pb-1 pt-0.5 text-caption text-faint-foreground">{t("特征树", "Feature tree")}</div>
        {rows.map((r, i) => (
          <div
            key={r.name}
            className={cn("flex h-7 items-center gap-2 rounded-sm px-2 text-small [&_svg]:size-3.5 [&_svg]:text-muted-foreground", r.current && "bg-selected")}
            style={{ paddingLeft: 8 + i * 12 }}
          >
            {r.icon}
            {r.name}
            {i === 1 && <span className="ml-auto font-mono text-caption tabular text-faint-foreground">{s.depth}</span>}
          </div>
        ))}
      </div>
    )
  }
  return null
}

const lesson: LessonDef<LessonState, SketchToSolid> = {
  id: "sketch-to-solid",
  codes: ["1.1.1", "1.1.3", "1.2.1"],
  title: t("从草图到实体", "From sketch to solid"),
  create: (v, emit) => new SketchToSolid(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["基准面是参照，草图画在平面上", "约束管关系，尺寸管大小，自由度为 0 才算完全定义", "特征引用草图：改上游，下游自动重算"],
    [
      "Datum planes are the references, and sketches are drawn on planes",
      "Constraints set relationships, dimensions set sizes, and only at 0 degrees of freedom is a sketch fully defined",
      "Features reference sketches: change something upstream, and everything downstream recomputes",
    ],
  ),
  next: {
    to: "/learn/teardown/mug",
    label: t("马克杯拆解", "Mug teardown"),
    text: t("同样的思路，换成旋转、抽壳和扫掠。", "The same approach, with revolve, shell and sweep."),
  },
  overlay: ({ s }) => <SceneBadges s={s} />,
}

export default lesson
