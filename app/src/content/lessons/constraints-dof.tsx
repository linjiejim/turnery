import type * as React from "react"
import { PenLine, RotateCcw, X } from "lucide-react"
import { cn } from "@/lib/utils"
import { IconButton } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import {
  ConstraintsDofScene,
  FULL,
  HEIGHT,
  TOP_CONFLICT,
  WIDTH,
  consName,
  dropped,
  type Anchor,
  type ConsId,
  type DofState,
  type HeightBy,
  type Scheme,
} from "./constraints-dof.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 1.1.2 · 1.1.3 「几何约束与自由度」: DOF counting, geometric vs dimensional constraints, fully /
 * over-defined, and design intent. The DOF, the redundant and the conflicting constraints all come
 * from FreeCAD's solver. Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step
 * puts its constraints on as they are named, and each one constraint too many is drawn: a redundant
 * one in yellow, a conflict in red with no solution.
 */
type Ctx = StepCtx<DofState, ConstraintsDofScene>

function SolverState({ s }: { s: DofState }) {
  if (s.solver === "loading") return <Hint>{t("正在载入求解器…", "Loading the solver…")}</Hint>
  if (s.solver === "failed") return <Hint tone="warning">{t("求解器没有载入，刷新页面再试一次。", "The solver didn't load. Reload the page and try again.")}</Hint>
  return null
}

function Legend() {
  return (
    <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      <span className="h-0.5 w-5 rounded-full bg-primary" />
      <span>{t("蓝色：欠定义，还能动", "Blue: under-defined, can still move")}</span>
      <span className="h-0.5 w-5 rounded-full bg-foreground" />
      <span>{t("黑色：完全定义，自由度为 0", "Black: fully defined, 0 degrees of freedom")}</span>
      <span className="h-2 w-5 rounded-xs bg-warning" />
      <span>{t("黄色标签：多余的约束", "Yellow tags: redundant constraints")}</span>
      <span className="h-2 w-5 rounded-xs bg-destructive" />
      <span>{t("红色标签：互相冲突的约束", "Red tags: constraints that conflict with each other")}</span>
    </div>
  )
}

/** A label and its choices on one line (wrapping on a narrow panel). */
function Choice({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{label}</span>
      {children}
    </div>
  )
}

// ------------------------------------------------------------ step 1: geometric constraints

const GEO_BOXES: ConsId[] = ["h", "v", "par", "perp", "vr"]
const BOX_LABEL: Partial<Record<ConsId, string>> = byLocale(
  { h: "下边水平", v: "左边竖直", par: "上下平行", perp: "右边垂直", vr: "右边竖直" },
  { h: "Bottom horizontal", v: "Left vertical", par: "Top ∥ bottom", perp: "Right ⊥ bottom", vr: "Right vertical" },
)

function GeoBoxes({ s, c }: Ctx) {
  return (
    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
      {GEO_BOXES.map((id) => (
        <label key={id} className={cn("flex items-center gap-2 text-small", s.flagged.includes(id) && "text-warning")}>
          <Checkbox checked={s.cons.includes(id)} onCheckedChange={(on) => c.toggle(id, on === true)} />
          {BOX_LABEL[id]}
        </label>
      ))}
    </div>
  )
}

// ------------------------------------------------------------ step 3: dimensions

function heightBy(s: DofState): HeightBy {
  const ht = s.cons.includes("ht")
  const eq = s.cons.includes("eq")
  return ht && eq ? "both" : ht ? "ht" : eq ? "eq" : "none"
}

function HeightHint({ s }: { s: DofState }) {
  if (s.status === "conflict")
    return (
      <Hint tone="warning">
        {t(
          `过定义，冲突：「左边 = 下边」要高等于宽 ${s.dimW}，「高 ${HEIGHT}」要高是 ${HEIGHT}。两条管的是同一个自由度，又说得不一样，草图无解。只留一条。`,
          `Over-defined, conflicting: “left = bottom” wants the height to equal the width, ${s.dimW}, and “height ${HEIGHT}” wants ${HEIGHT}. Both settle the same degree of freedom and disagree, so the sketch has no solution. Keep one.`,
        )}
      </Hint>
    )
  if (s.status === "redundant")
    return (
      <Hint tone="warning">
        {t(
          `过定义，多余：宽正好是 ${HEIGHT}，两条说的是同一件事，形状没变，自由度还是 0。可宽度一改，它就成了冲突。只留一条。`,
          `Over-defined, redundant: the width is exactly ${HEIGHT}, so both say the same thing. The shape didn't change and the DOF is still 0, but change the width and it becomes a conflict. Keep one.`,
        )}
      </Hint>
    )
  if (heightBy(s) === "eq") return <Hint>{t("用「相等」代替了高度尺寸：左边跟着下边，得到一个正方形。", "“Equal” took the place of the height dimension: the left side follows the bottom, giving a square.")}</Hint>
  return null
}

// ------------------------------------------------------------ step 4: over-defined

function OverHint({ s }: { s: DofState }) {
  const gone = dropped(s)
  if (s.status === "conflict")
    return (
      <Hint tone="warning">
        {t(
          "过定义，冲突：标红的约束互相矛盾，草图没有解。删掉标红的任意一条都能解开，但删哪条，决定留下哪个设计意图。SOLIDWORKS 把这种状态叫「过定义」，FreeCAD 叫「冲突约束」。",
          "Over-defined, conflicting: the constraints marked in red contradict each other, so the sketch has no solution. Deleting any one of the red ones fixes it, but which one you delete decides which design intent survives. SOLIDWORKS calls this state “Over Defined”; FreeCAD calls it “conflicting constraints”.",
        )}
      </Hint>
    )
  if (s.status === "redundant")
    return (
      <Hint tone="warning">
        {t(
          `过定义，多余：「上边 ${s.dimTop}」和已有约束说的是同一件事。形状没变，自由度还是 0，但这条是多余的（FreeCAD 叫「冗余约束」，SOLIDWORKS 同样报过定义）。以后改宽度，它就变成冲突。`,
          `Over-defined, redundant: “top ${s.dimTop}” says the same thing as constraints you already have. The shape didn't change and the DOF is still 0, but this one is redundant (FreeCAD calls it a “redundant constraint”; SOLIDWORKS reports Over Defined here too). Change the width later and it turns into a conflict.`,
        )}
      </Hint>
    )
  if (s.cons.includes("top") && gone.length === 1 && s.dof === 0) {
    if (gone[0] === "w")
      return (
        <Hint>
          {t(
            `删掉了「宽 ${WIDTH}」：「上边 ${s.dimTop}」留下，下边跟着它，矩形变成 ${s.dimTop} 宽。`,
            `“Width ${WIDTH}” was deleted: “top ${s.dimTop}” stays, the bottom follows it, and the rectangle is now ${s.dimTop} wide.`,
          )}
        </Hint>
      )
    if (gone[0] === "v")
      return (
        <Hint>
          {t(
            `删掉了「左边竖直」：宽 ${WIDTH} 和上边 ${s.dimTop} 都留下，左边只好斜过去，变成梯形。`,
            `“Left vertical” was deleted: width ${WIDTH} and top ${s.dimTop} both stay, so the left side has to lean, and it becomes a trapezoid.`,
          )}
        </Hint>
      )
    return (
      <Hint>
        {t("草图又能解了，但形状变了：被删掉的那条不再起作用。删哪一条，决定留下哪个设计意图。", "The sketch solves again, but the shape has changed: the one you deleted no longer applies. Which one you delete decides which design intent survives.")}
      </Hint>
    )
  }
  return null
}

/** Step 4's constraints: the flagged ones in colour, each one deleted or put back. */
function ConstraintList({ s, c }: Ctx) {
  const rows: ConsId[] = [...FULL, "top"]
  return (
    <div className="mt-4 rounded-lg border p-1.5">
      <div className="px-2 pb-1 pt-0.5 text-caption text-faint-foreground">{t("草图1 的约束", "Constraints in Sketch1")}</div>
      {rows.map((id) => {
        const on = s.cons.includes(id)
        const bad = s.flagged.includes(id)
        return (
          <div
            key={id}
            className={cn(
              "flex h-8 items-center gap-2 rounded-sm pl-2 text-small",
              !on && "text-faint-foreground line-through",
              bad && (s.status === "conflict" ? "bg-destructive-subtle text-destructive" : "bg-warning-subtle text-warning"),
            )}
          >
            <span className="min-w-0 flex-1 truncate">{consName(id, s)}</span>
            {on ? (
              <IconButton label={t("删除约束", "Delete constraint")} size="icon-sm" onClick={() => c.remove(id)}>
                <X />
              </IconButton>
            ) : (
              <IconButton label={t("加回来", "Put it back")} size="icon-sm" onClick={() => (id === "top" ? c.setTop(s.dimTop) : c.toggle(id, true))}>
                <RotateCcw />
              </IconButton>
            )}
          </div>
        )
      })}
    </div>
  )
}

// ------------------------------------------------------------ step 5: design intent

const SCHEMES: { value: Scheme; label: string }[] = [
  { value: "corner", label: t("角点定位", "By corner") },
  { value: "sym", label: t("关于原点对称", "Symmetric") },
  { value: "ratio", label: t("高随宽变", "Ratio") },
]

const SCHEME_TEXT: Record<Scheme, string> = byLocale(
  {
    corner: "左下角用两个尺寸定在原点左下方 30、20 处，再标宽和高。改宽度，矩形只往右长，左边不动。适合左边要贴着别的零件的情况。",
    sym: "对角两点关于原点对称，再标宽和高。改宽度，左右各长一半，中心一直在原点。对称零件这样画，后面镜像、装配都以原点为基准。",
    ratio: "角点和宽度同第一种，但高不标数值，用方程绑在宽上：高 = 宽 × 2/3。改宽度，往右、往上一起长，比例不变。软件里叫「方程式」或「用户参数」。",
  },
  {
    corner:
      "Two dimensions place the lower-left corner 30 to the left of and 20 below the origin; then the width and height are dimensioned. Change the width and the rectangle grows only to the right, while the left side stays put. Good for when the left side has to sit against another part.",
    sym: "Two opposite corners are symmetric about the origin; then the width and height are dimensioned. Change the width and each side grows by half, with the center always at the origin. Draw a symmetric part this way, and later mirrors and assembly can all use the origin as their reference.",
    ratio:
      "The corner and the width are set as in the first scheme, but the height gets no value: an equation ties it to the width, height = width × 2/3. Change the width and the rectangle grows right and up together, keeping its proportions. CAD packages call this “equations” or “user parameters”.",
  },
)

const STEPS: StepDef<DofState, ConstraintsDofScene>[] = [
  {
    title: t("自由度：草图还能怎么动", "Degrees of freedom: how the sketch can still move"),
    label: t("自由度", "DOF"),
    say: t(
      "草图里的每个点，在平面上能横着动，也能竖着动，就是 2 个自由度。这个四边形有 4 个角点，还没有任何约束，一共 8 个自由度：拖哪个角，形状就跟着变。",
      "Every point in a sketch can move across and up or down in its plane: 2 degrees of freedom. This quadrilateral has 4 corners and no constraints yet, so 8 degrees of freedom in all: drag any corner and the shape follows.",
    ),
    // 「拖哪个角」 comes near the end.
    show: ({ c, at }) => at(0.78, () => c.tug(2, [16, 12], 1400)),
    body: byLocale(
      <p>左上角的自由度不是写死的，是 FreeCAD 的草图求解器 planegcs 实时算出来的；后面哪条约束多余、哪几条冲突，也是它判断的。</p>,
      <p>The DOF at the top left isn't hard-coded: planegcs, FreeCAD's sketch solver, computes it live, and it is also what tells, later on, which constraint is redundant and which conflict.</p>,
    ),
    task: { label: t("想自己试：拖一个蓝色角点，把四边形改个样子", "If you like: drag a blue corner to change the quadrilateral's shape"), done: (s) => s.draggedOn.includes(0) },
    extra: ({ s }) => (
      <>
        <SolverState s={s} />
        {s.solver === "ready" && s.loadMs != null && (
          <div className="mt-3">
            <Readout label={t("求解器载入", "Solver load time")} value={s.loadMs} unit="ms" />
          </div>
        )}
        <Predict
          question={t("一条两端都没有约束的线段，有几个自由度？", "How many degrees of freedom does a line segment have when neither end is constrained?")}
          options={byLocale(["2 个：它只能平移", "3 个：位置加角度", "4 个：两个端点各 2 个"], ["2: it can only translate", "3: position plus angle", "4: 2 for each endpoint"])}
          answer={2}
          explain={t(
            "线段由两个端点决定，每个 2 个，共 4 个；换个说法是位置 2 个、角度 1 个、长度 1 个。4 条互不相连的线有 16 个自由度，首尾相连的 4 处「重合」各消掉 2 个，所以这里剩 8 个。",
            "A segment is set by its two endpoints, 2 each, so 4 in all; put another way, 2 for position, 1 for angle and 1 for length. Four unconnected lines have 16 degrees of freedom. Joining them end to end takes 4 “coincident” constraints, each removing 2, so 8 are left here.",
          )}
        />
      </>
    ),
    terms: ["sketch"],
  },
  {
    title: t("几何约束：先定关系", "Geometric constraints: relationships first"),
    label: t("几何约束", "Relations"),
    say: t(
      "几何约束只管关系，不带数值。每加一条，求解器就把形状挪到满足它的位置，自由度减 1：下边水平，左边竖直，上下平行，右边垂直。四条加完它一定是矩形，还剩位置和大小 4 个自由度；再加「右边竖直」就多余了。",
      "Geometric constraints set relationships and carry no values. Each time you add one, the solver moves the shape to satisfy it, and the degrees of freedom drop by 1: bottom horizontal, left vertical, top parallel to bottom, right perpendicular. With all four it must be a rectangle, with 4 degrees of freedom left for position and size; add “right vertical” now and it is redundant.",
    ),
    // Each constraint goes on as it is named; the rectangle is tugged on 「还剩」, and 「右边竖直」 goes on last.
    show: ({ c, at }) => {
      at(0.4, () => c.toggle("h"))
      at(0.45, () => c.toggle("v"))
      at(0.49, () => c.toggle("par"))
      at(0.53, () => c.toggle("perp"))
      at(0.66, () => c.tug(2, [14, 10], 1300))
      at(0.83, () => c.toggle("vr"))
    },
    seconds: 12,
    params: ({ s, c }) => (
      <>
        <GeoBoxes s={s} c={c} />
        {s.status === "redundant" && (
          <Hint tone="warning">
            {t(
              "过定义，多余：下边水平、右边又垂直于下边，右边就已经竖直了。「右边竖直」和「右边垂直」说的是同一件事，形状没变，软件却会报过定义。留一条就够。",
              "Over-defined, redundant: with the bottom horizontal and the right side perpendicular to it, the right side is already vertical. “Right vertical” and “right ⊥ bottom” say the same thing; the shape doesn't change, but the software reports the sketch as over-defined. Keep one.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <p>同一个矩形可以用不同的几条凑出来：去掉「右边垂直」、换成「右边竖直」，它还是矩形，自由度一样剩 4。要紧的不是用哪几条，而是每个自由度只交给一条。</p>,
      <p>
        The same rectangle can come from different sets: take off “right ⊥ bottom” and put on “right vertical”, and it is still a rectangle with 4 degrees of freedom left. What matters isn't which ones you use, but that
        each degree of freedom is settled by only one.
      </p>,
    ),
    task: { label: t("想自己试：拖一下角点，看矩形还能怎么变", "If you like: drag a corner and see how the rectangle can still change"), done: (s) => s.draggedOn.includes(1) },
    extra: ({ s }) => <SolverState s={s} />,
    note: t(
      "画矩形时，软件通常会自动加上水平、竖直这类约束。这里一条条加，是为了看清每条各消掉 1 个自由度。",
      "When you draw a rectangle, the software usually adds constraints such as horizontal and vertical for you. Here they go on one at a time, to see that each one removes 1 degree of freedom.",
    ),
  },
  {
    title: t("定位：挂到原点", "Position: anchor it to the origin"),
    label: t("定位", "Position"),
    say: t(
      "位置也要约束。把左下角和原点重合，横向、纵向 2 个自由度一起消掉，只剩宽和高。草图从此有了锚点；不挂到原点或已有几何上，草图永远是欠定义，改模型时可能被拖跑。",
      "Position needs constraining too. Make the lower-left corner coincident with the origin, and the 2 degrees of freedom across and up or down go at once, leaving width and height. Now the sketch has an anchor; tied to neither the origin nor other geometry, a sketch is always under-defined, and can get dragged away when the model changes.",
    ),
    // 「和原点重合」 early, the tug on 「只剩宽和高」.
    show: ({ c, at }) => {
      at(0.13, () => c.anchor("org"))
      at(0.4, () => c.tug(2, [14, 10], 1300))
    },
    params: ({ s, c }) => (
      <Choice label={t("定位", "Position")}>
        <Segmented
          size="sm"
          aria-label={t("定位", "Position")}
          value={(s.cons.includes("org") ? "org" : s.cons.includes("sym") ? "sym" : "none") as Anchor}
          onValueChange={(a) => c.anchor(a)}
          options={[
            { value: "none", label: t("不定位", "Free") },
            { value: "org", label: t("左下角在原点", "Corner on origin") },
            { value: "sym", label: t("关于原点对称", "Symmetric") },
          ]}
        />
      </Choice>
    ),
    body: byLocale(
      <p>除了把角点重合到原点，也可以让对角两点关于原点对称：同样消掉 2 个自由度，矩形的中心落在原点上。挂在哪儿，决定以后改大小时哪里不动。</p>,
      <p>Instead of putting a corner on the origin, you can make two opposite corners symmetric about it: that also removes 2 degrees of freedom, and puts the rectangle's center on the origin. Where it hangs decides what stays put when the size changes later.</p>,
    ),
    task: { label: t("想自己试：拖一下右上角，再拖一下左下角", "If you like: drag the top right corner, then the lower left one"), done: (s) => s.draggedOn.includes(2) },
    extra: ({ s }) =>
      s.cons.includes("org") ? (
        <Hint>{t("左下角拖不动了，它钉在原点上。其他角点还能动，但只能改宽和高。", "The lower-left corner won't drag any more: it's pinned to the origin. The other corners can still move, but only to change the width and height.")}</Hint>
      ) : null,
    note: t(
      "没挂到原点或其他已有几何上的草图，永远是欠定义：在 SOLIDWORKS 里一直是蓝色，改模型时它可能被拖跑。",
      "A sketch that isn't tied to the origin or to other existing geometry is always under-defined: in SOLIDWORKS it stays blue, and it can get dragged out of place when the model changes.",
    ),
  },
  {
    title: t("尺寸：定大小", "Dimensions: set the size"),
    label: t("尺寸", "Dimensions"),
    say: t(
      "剩下的宽和高交给尺寸：宽 60，高 40。自由度到 0，线条变黑，草图完全定义，拖也拖不动。高也可以换成「左边等于下边」，但两条不能同时加，它们管的是同一个自由度。",
      "The width and height that are left go to dimensions: width 60, height 40. The DOF reaches 0, the lines turn black, and the sketch is fully defined: it won't drag. The height could be “left equals bottom” instead, but not both at once: they settle the same degree of freedom.",
    ),
    // 「宽 60」「高 40」 come early; the corner is tugged and won't move on 「拖也拖不动」.
    show: ({ c, at }) => {
      at(0.12, () => c.setDimW(WIDTH))
      at(0.19, () => c.heightBy("ht"))
      at(0.46, () => c.tug(2))
    },
    params: ({ s, c }) => (
      <>
        <Choice label={t("高由谁定", "Height set by")}>
          <Segmented
            size="sm"
            aria-label={t("高由谁定", "Height set by")}
            value={heightBy(s)}
            onValueChange={(x) => c.heightBy(x)}
            options={[
              { value: "ht", label: t(`高 ${HEIGHT}`, `Height ${HEIGHT}`) },
              { value: "eq", label: t("左边 = 下边", "Left = bottom") },
              { value: "both", label: t("两条都加", "Both") },
            ]}
          />
        </Choice>
        <ParamSlider className="mt-2 px-0" label={t("宽", "Width")} value={s.dimW} min={30} max={90} onChange={(v) => c.setDimW(v)} />
        <HeightHint s={s} />
      </>
    ),
    body: byLocale(
      <p>完全定义要同时满足两条：自由度为 0，而且没有多余或冲突的约束。所以「两条都加」时自由度也算 0，却不是完全定义。</p>,
      <p>Fully defined takes two things at once: 0 degrees of freedom, and no redundant or conflicting constraints. So with “Both”, the DOF counts as 0 too, but the sketch isn't fully defined.</p>,
    ),
    task: { label: t("想自己试：拖一下角点，看完全定义的草图还动不动", "If you like: drag a corner and see whether a fully defined sketch still moves"), done: (s) => s.locked },
    extra: ({ s }) => (
      <>
        {s.locked && s.dof === 0 && s.status === "ok" && (
          <Hint>{t("完全定义的草图拖不动：形状只由约束和尺寸决定。想改大小，就改尺寸。", "A fully defined sketch can't be dragged: only the constraints and dimensions decide its shape. To change the size, change a dimension.")}</Hint>
        )}
        <Legend />
      </>
    ),
  },
  {
    title: t("过定义：多一条就矛盾", "Over-defined: one constraint too many"),
    label: t("过定义", "Over-defined"),
    say: t(
      "完全定义以后再加约束，就是过定义。再标一个上边 60，和已有约束说的是同一件事，是多余的；标成 70，就和下边 60 互相矛盾，求解失败。删掉一条才能解开，删哪一条，就留下哪个设计意图。",
      "Add a constraint to a fully defined sketch and it is over-defined. Dimension the top as 60 and it says what the others already say: redundant. Make it 70 and it contradicts the bottom's 60, so the solve fails. Deleting one resolves it, and the one you delete decides which design intent survives.",
    ),
    // 「上边 60」 then 「标成 70」; on 「删掉一条」 the width goes, and the top's 70 wins.
    show: ({ c, at }) => {
      at(0.22, () => c.setTop(WIDTH))
      at(0.45, () => c.setTop(TOP_CONFLICT))
      at(0.7, () => c.dropOne("w"))
    },
    seconds: 12,
    params: ({ s, c }) => {
      const gone = dropped(s)
      return (
        <>
          <ParamSlider
            className="mt-2 px-0"
            label={t("上边尺寸", "Top dimension")}
            value={s.dimTop}
            min={30}
            max={100}
            onChange={(v) => c.setTop(v)}
            hint={t(`等于宽 ${WIDTH} 是多余，其他值都冲突。`, `Equal to the width, ${WIDTH}, it's redundant; any other value conflicts.`)}
          />
          <Choice label={t("删掉一条", "Delete one")}>
            <Segmented
              size="sm"
              aria-label={t("删掉一条", "Delete one")}
              value={gone.length === 0 ? "none" : gone.length === 1 ? gone[0] : "many"}
              onValueChange={(x) => c.dropOne(x === "none" ? null : (x as ConsId))}
              options={[
                { value: "none", label: t("不删", "None") },
                { value: "w", label: t(`宽 ${WIDTH}`, `Width ${WIDTH}`) },
                { value: "v", label: t("左边竖直", "Left vertical") },
              ]}
            />
          </Choice>
          <OverHint s={s} />
        </>
      )
    },
    body: byLocale(
      <p>多余的约束不改形状，看着无害，但它把同一个自由度定了两次：以后改其中一个数，两条说法不一致，就成了冲突。冲突时求解器会列出卷进去的那一组约束，要解开，就从这一组里删。</p>,
      <p>
        A redundant constraint doesn't change the shape and looks harmless, but it settles the same degree of freedom twice: change one of the numbers later and the two disagree, which is a conflict. In a conflict the solver
        lists the group of constraints involved, and that group is where you delete one to resolve it.
      </p>,
    ),
    task: {
      label: t("想自己试：换一条标红的约束删掉，看留下的形状有什么不同", "If you like: delete a different red constraint and see how the shape that's left differs"),
      done: (s) => s.status === "ok" && s.dof === 0 && s.cons.includes("top") && dropped(s).length === 1 && dropped(s)[0] !== "w",
    },
    extra: (ctx) => (
      <>
        <Predict
          question={t(`草图已经完全定义，再加一个「上边 = ${TOP_CONFLICT}」，会怎样？`, `The sketch is already fully defined. What happens if you add “top = ${TOP_CONFLICT}”?`)}
          options={byLocale(
            [`上边变成 ${TOP_CONFLICT}，下边也跟着变成 ${TOP_CONFLICT}`, "求解失败：软件报过定义，列出互相冲突的约束", `上边 ${TOP_CONFLICT}、下边 ${WIDTH}，变成梯形`],
            [
              `The top becomes ${TOP_CONFLICT}, and the bottom follows to ${TOP_CONFLICT}`,
              "The solve fails: the software reports the sketch as over-defined and lists the conflicting constraints",
              `Top ${TOP_CONFLICT} and bottom ${WIDTH}: it turns into a trapezoid`,
            ],
          )}
          answer={1}
          explain={t(
            `下边已经是 ${WIDTH}，上边又必须和它平行、两侧竖直垂直，上边只能是 ${WIDTH}。${TOP_CONFLICT} 和这些约束矛盾，求解器解不出来，就把卷进冲突的约束全部列出来。`,
            `The bottom is already ${WIDTH}, and the top has to be parallel to it, with the sides vertical and perpendicular, so the top can only be ${WIDTH}. ${TOP_CONFLICT} contradicts those constraints. The solver can't find a solution, so it lists every constraint involved in the conflict.`,
          )}
          onReveal={() => {
            ctx.c.dropOne(null)
            ctx.c.setTop(TOP_CONFLICT)
          }}
        />
        <ConstraintList {...ctx} />
      </>
    ),
  },
  {
    title: t("设计意图：一个形状，三种约束", "Design intent: one shape, three ways to constrain it"),
    label: t("设计意图", "Intent"),
    say: t(
      "同一个 60 × 40 的矩形，有三种完全定义的方案，区别出在改尺寸的时候。角点定位，变宽只往右长；关于原点对称，左右各长一半；高随宽变，按比例一起长。选哪种，看改尺寸时你希望哪里不动。",
      "One 60 × 40 rectangle, three fully defined ways to constrain it, and the difference shows when a dimension changes. Located by its corner, it widens only to the right; symmetric about the origin, half each way; height following width, both grow in proportion. Choose by what should stay put when it changes.",
    ),
    // Each scheme widens to 90 as it is named.
    show: ({ c, at }) => {
      at(0.39, () => c.showScheme("corner"))
      at(0.52, () => c.showScheme("sym"))
      at(0.66, () => c.showScheme("ratio"))
    },
    seconds: 12,
    params: ({ s, c }) => (
      <>
        <Segmented className="mt-2" size="sm" value={s.scheme} onValueChange={(v) => c.setScheme(v)} options={SCHEMES} aria-label={t("约束方案", "Constraint scheme")} />
        <ParamSlider className="mt-2 px-0" label={t("宽度", "Width")} value={s.width} min={40} max={100} onChange={(v) => c.setWidth(v)} hint={t("虚线是改之前的矩形。", "The dashed outline is the rectangle before the change.")} />
        <p className="mt-2 text-small text-muted-foreground">{SCHEME_TEXT[s.scheme]}</p>
      </>
    ),
    body: byLocale(
      <p>第三种的高没有标数值，而是用方程绑在宽上。这也是一条约束：它消掉高这个自由度，同时把「比例不变」这个意图写进了草图。</p>,
      <p>The third scheme gives the height no value; an equation ties it to the width. That is a constraint too: it removes the height's degree of freedom and writes “keep the proportions” into the sketch.</p>,
    ),
    task: { label: t("想自己试：在三种方案下各改一次宽度", "If you like: change the width once in each of the three schemes"), done: (s) => s.tried.length === 3 },
    extra: ({ s }) => (
      <div className="text-small text-muted-foreground">
        {t("已试：", "Tried: ")}
        {s.tried.length ? s.tried.map((id) => SCHEMES.find((x) => x.value === id)?.label).join(t("、", ", ")) : t("无", "none")}
      </div>
    ),
    note: t(
      "三种都对，选哪种取决于这个尺寸改的时候你希望哪里不动。把这个想清楚再加约束，就是「设计意图」。",
      "All three are correct. Which to choose depends on what you want to stay put when this dimension changes. Thinking that through before you add constraints is “design intent”.",
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this sketch, what to check in what comes back (the old quiz's misconceptions included). */
const IDEA: Idea = byLocale(
  {
    order: [
      "在上视基准面 XY 上画矩形：四条首尾相连的线",
      "先加几何约束：下边水平、左边竖直、上下平行、右边垂直，自由度剩 4",
      "再定位：左下角和原点重合（要居中就用关于原点对称），剩 2",
      "最后标尺寸：宽 60、高 40，自由度 0，完全定义",
      "每个自由度只交给一条约束，不重复标；先想好改尺寸时哪里不动，再选约束方案",
    ],
    prompt:
      "在上视基准面（XY，Z 朝上）上画一个 60×40 的矩形草图：下边水平，左边竖直，左下角和原点重合，宽 60 沿 +X，高 40 沿 +Y。宽和高做成参数 W、H。草图要完全定义：自由度为 0，没有多余或冲突的约束，不要再给上边、左边重复标尺寸。以后改宽度时，左边贴着原点不动，只往 +X 长。画完列出全部约束，并报一下自由度。",
    check: [
      "自由度是不是 0，有没有多余或冲突的约束：让它报出来，别只看截图里线条的颜色",
      "有没有为了「保险」多标的尺寸：上边 60 和宽 60 重复，形状不变，却是过定义；以后改宽度就成了冲突，要删掉",
      "自由度数得对不对：点 2 个、线段 4 个、圆 3 个（圆心 2 个加半径 1 个）；只定了圆心的圆，大小还是自由的",
      "把宽改成 80 看往哪边长：左边不动才对；要始终居中的对称零件，应该用关于原点对称，而不是左下角定位",
      "报过定义时它删了哪一条：删「宽」和删「左边竖直」都能解开，留下的形状却不一样",
    ],
  },
  {
    order: [
      "Sketch a rectangle on the Top plane, XY: four lines joined end to end",
      "Geometric constraints first: bottom horizontal, left vertical, top parallel to bottom, right perpendicular; 4 degrees of freedom left",
      "Then position: the lower-left corner coincident with the origin (symmetric about the origin to keep it centered); 2 left",
      "Dimensions last: width 60, height 40; 0 left, fully defined",
      "One constraint per degree of freedom, nothing dimensioned twice; decide what stays put when a size changes before choosing the scheme",
    ],
    prompt:
      "On the Top plane (XY, Z up), sketch a 60×40 rectangle: bottom side horizontal, left side vertical, lower-left corner coincident with the origin, 60 wide along +X and 40 high along +Y. Make the width and height parameters W and H. The sketch must be fully defined: 0 degrees of freedom, no redundant or conflicting constraints, and no second dimension on the top or left side. When the width changes later, the left side stays on the origin and the rectangle grows toward +X. When you're done, list every constraint and report the degrees of freedom.",
    check: [
      "Is the DOF 0, and is any constraint redundant or conflicting? Have it reported; don't go by the line colors in a screenshot",
      "Any dimension added “to be safe”? Top 60 repeats width 60: the shape doesn't change, but the sketch is over-defined, and changing the width later turns it into a conflict. Delete it",
      "Are the degrees of freedom counted right? A point has 2, a segment 4, a circle 3 (2 for the center, 1 for the radius); a circle with only its center fixed can still change size",
      "Set the width to 80: which way does it grow? The left side should stay put; a symmetric part that must stay centered should be symmetric about the origin, not located by its corner",
      "If it reported over-defined, which constraint did it delete? Deleting the width or the left vertical both resolve it, but leave different shapes",
    ],
  },
)

const lesson: LessonDef<DofState, ConstraintsDofScene> = {
  id: "constraints-dof",
  codes: ["1.1.2", "1.1.3"],
  title: t("几何约束与自由度", "Geometric constraints and degrees of freedom"),
  create: (v, emit) => new ConstraintsDofScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "自由度就是草图还能怎么动：点 2 个、线段 4 个、圆 3 个，每条约束消掉一部分",
      "几何约束管关系，尺寸约束管数值；自由度为 0 且没有多余约束，才算完全定义",
      "过定义分多余和冲突；同一个形状有多种约束方案，按「改的时候哪里不动」来选",
    ],
    [
      "Degrees of freedom are the ways a sketch can still move: 2 for a point, 4 for a line segment, 3 for a circle, and each constraint removes some",
      "Geometric constraints set relationships, dimensional constraints set values; a sketch is fully defined only at 0 degrees of freedom with no redundant constraints",
      "Over-defined means redundant or conflicting; one shape can be constrained several ways, so choose by “what stays put when it changes”",
    ],
  ),
  next: {
    to: "/learn/lesson/sketch-to-solid",
    label: t("从草图到实体", "From sketch to solid"),
    text: t("把完全定义的草图拉伸成实体，再改一个尺寸看下游怎么跟着变。", "Extrude a fully defined sketch into a solid, then change a dimension and watch what's downstream follow."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
      <SceneChip>
        <PenLine className="text-primary" />
        {t("草图1 · 上视基准面 XY", "Sketch1 · Top plane XY")}
      </SceneChip>
      <DofChip s={s} />
    </div>
  ),
}

function DofChip({ s }: { s: DofState }) {
  if (s.solver === "loading") return <SceneChip className="text-muted-foreground">{t("求解器载入中", "Loading solver")}</SceneChip>
  if (s.solver === "failed") return <SceneChip className="text-destructive">{t("求解器没载入", "Solver didn't load")}</SceneChip>
  if (s.status === "conflict") return <SceneChip className="text-destructive">{t("过定义 · 冲突", "Over-defined · conflicting")}</SceneChip>
  if (s.status === "redundant") return <SceneChip className="text-warning">{t("过定义 · 多余", "Over-defined · redundant")}</SceneChip>
  if (s.dof === 0) return <SceneChip>{t("完全定义", "Fully defined")}</SceneChip>
  return <SceneChip tone="primary">{byLocale(<>自由度 {s.dof}</>, <>DOF {s.dof}</>)}</SceneChip>
}

export default lesson
