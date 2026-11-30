import type * as React from "react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { ProjectionScene, misaligned, misread, viewName, type Angle, type ProjState, type SymbolKind } from "./projection.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 0.2.1 · 0.2.2 「正投影」: glass box, hidden lines, unfolding, the three rules, first vs third angle, reading
 * a sheet. Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step acts out its change;
 * leaving out the dashed lines, sliding the top view out of line and a symbol that doesn't match the layout
 * are drawn as failures; the idea card says how to ask an agent for a three-view drawing.
 */

const ANGLE_OPTIONS: { value: Angle; label: string }[] = [
  { value: "first", label: t("第一角 · GB", "First angle · GB") },
  { value: "third", label: t("第三角 · ASME", "Third angle · ASME") },
]

const SYMBOL_OPTIONS: { value: SymbolKind; label: string }[] = [
  { value: "first", label: t("第一角", "First angle") },
  { value: "third", label: t("第三角", "Third angle") },
  { value: "none", label: t("不画", "None") },
]

/**
 * The projection symbol: a truncated cone (small end on the left) and its
 * end view seen from the small end. First angle puts the circles on the
 * right of the cone, third angle on the left.
 */
function ProjectionSymbol({ angle, className }: { angle: Angle; className?: string }) {
  const cone = (x: number) => `${x},9 ${x + 20},4 ${x + 20},24 ${x},19`
  const coneX = angle === "first" ? 4 : 34
  const cx = angle === "first" ? 46 : 14
  return (
    <svg viewBox="0 0 60 28" className={cn("h-10 w-20 text-foreground", className)} aria-hidden fill="none" stroke="currentColor" strokeWidth="1.4">
      <polygon points={cone(coneX)} strokeLinejoin="round" />
      <circle cx={cx} cy="14" r="10" />
      <circle cx={cx} cy="14" r="5" />
      <g strokeWidth="0.6" strokeDasharray="5 1.5 1 1.5">
        <line x1="1" y1="14" x2="59" y2="14" />
        <line x1={cx} y1="1" x2={cx} y2="27" />
      </g>
    </svg>
  )
}

function Symbols({ angle }: { angle: Angle }) {
  const items: { a: Angle; title: string; text: string }[] = [
    {
      a: "first",
      title: t("第一角画法", "First-angle projection"),
      text: t("圆在右，圆台小头背着圆。GB 国标优先。", "Circles on the right; the cone's small end points away from them. Preferred by GB."),
    },
    {
      a: "third",
      title: t("第三角画法", "Third-angle projection"),
      text: t("圆在左，圆台小头朝着圆。ASME、多数英文教程。", "Circles on the left; the cone's small end points toward them. ASME and most English tutorials."),
    },
  ]
  return (
    <div className="mt-4 grid grid-cols-2 gap-2">
      {items.map((it) => (
        <div key={it.a} className={cn("rounded-lg border p-2.5 transition-colors duration-(--duration-fast)", angle === it.a && "border-primary bg-selected")}>
          <ProjectionSymbol angle={it.a} />
          <div className="mt-1.5 text-small font-medium">{it.title}</div>
          <div className="text-caption text-muted-foreground">{it.text}</div>
        </div>
      ))}
    </div>
  )
}

/** The symbol on the sheet, in the viewport's corner like a title block's. */
function SymbolChip({ symbol, focus }: { symbol: SymbolKind; focus: boolean }) {
  return (
    <div
      className={cn(
        "flex h-9 items-center gap-2 rounded-md border bg-popover px-2 text-small shadow-popover transition-shadow duration-(--duration-fast)",
        focus && "ring-2 ring-primary",
      )}
    >
      <span className="text-muted-foreground">{t("投影符号", "Projection symbol")}</span>
      {symbol === "none" ? <span className="text-destructive">{t("没画", "none")}</span> : <ProjectionSymbol angle={symbol} className="h-6 w-12" />}
    </div>
  )
}

/** What a reader makes of a sheet whose symbol doesn't match its layout. */
function MisreadHint({ s }: { s: ProjState }) {
  const read = misread(s)
  if (!read) return null
  return (
    <Hint tone="warning">
      {s.angle === "third"
        ? s.symbol === "none"
          ? t(
              "第三角的图没画投影符号：按国标，读的人会当成第一角来读，主视图上方的俯视图会被当成仰视图，右边的右视图会被当成左视图。用第三角画法，必须画出符号。",
              "A third-angle sheet without a symbol: under GB it is read as first angle, so the top view above the front view is taken for the bottom view, and the right view on the right for the left view. Third angle must carry the symbol.",
            )
          : t(
              "摆的是第三角，符号却是第一角：读的人按符号来读，主视图上方的俯视图会被当成仰视图，右边的右视图会被当成左视图。",
              "Laid out in third angle, with a first-angle symbol: a reader goes by the symbol, takes the top view above the front view for the bottom view, and the right view on the right for the left view.",
            )
        : t(
            "摆的是第一角，符号却是第三角：读的人按符号来读，主视图下方的俯视图会被当成仰视图，右边的左视图会被当成右视图。",
            "Laid out in first angle, with a third-angle symbol: a reader goes by the symbol, takes the top view below the front view for the bottom view, and the left view on the right for the right view.",
          )}
    </Hint>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{label}</span>
      {children}
    </div>
  )
}

const STEPS: StepDef<ProjState, ProjectionScene>[] = [
  {
    title: t("玻璃盒里的零件", "A part in a glass box"),
    label: t("玻璃盒", "Glass box"),
    say: t(
      "工程图用正投影：平行的投射线垂直打到投影面上，把零件压成平面图。国标用第一角画法，轮廓投到零件后面、下面和右边的三块面上。",
      "Drawings use orthographic projection: parallel lines strike a plane at right angles and flatten the part into a picture. GB uses first angle: the outline lands on the faces behind, below and to the right of the part.",
    ),
    // The edges slide onto the faces as 「国标用第一角画法，轮廓投到……」 is said.
    show: ({ c, at }) => at(0.56, () => c.project()),
    params: ({ s, c }) => (
      <ParamSlider className="mt-2 px-0" label={t("投影", "Projection")} unit="%" value={Math.round(s.flat * 100)} min={0} max={100} onChange={(v) => c.setFlat(v / 100)} />
    ),
    body: byLocale(
      <>
        <p>投射线互相平行，零件离投影面多远都不影响画出来的大小；和投影面平行的面，画出来就是真实的形状和大小。代价是每个视图只反映三个方向里的两个：主视图看得出长和高，看不出宽，所以要几个视图配合着看。</p>
        <p>第一角画法的要点是零件在你和投影面之间。</p>
      </>,
      <>
        <p>
          Because the projection lines are parallel, how far the part is from the plane doesn't change the size drawn, and a face parallel to the plane comes out in its true shape and size. The price is that each view
          shows only two of the three directions: the front view shows length and height, not width, so it takes several views together.
        </p>
        <p>What makes it first angle is that the part sits between you and the plane of projection.</p>
      </>,
    ),
    task: { label: t("把「投影」拖回 0，再慢慢拉满，看棱线怎么压到三块面上", "Drag “Projection” back to 0, then slowly up again, and watch the edges flatten onto the three faces"), done: (s) => s.flatTried },
  },
  {
    title: t("看不见的线画虚线", "Hidden lines are dashed"),
    label: t("虚线", "Hidden lines"),
    say: t(
      "看不见的轮廓画细虚线，看得见的画粗实线。底板的通孔从前面看被挡住了，主视图里就是两条竖直的虚线；只有俯视图正对着它，画成圆。",
      "Hidden outlines are thin dashed lines, visible ones thick solid lines. From the front, the base hides its through hole, so the front view shows two vertical dashed lines; only the top view looks down it and draws a circle.",
    ),
    // Turn to face the front view as 「从前面看」 is said.
    show: ({ c, at }) => at(0.36, () => c.xray()),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Row label={t("看不见的轮廓", "Hidden outlines")}>
          <Segmented
            size="sm"
            value={s.hidden ? "dashed" : "off"}
            onValueChange={(v) => c.setHidden(v === "dashed")}
            options={[
              { value: "dashed", label: t("画细虚线", "Thin dashed") },
              { value: "off", label: t("不画", "Left out") },
            ]}
          />
        </Row>
        {!s.hidden && (
          <Hint tone="warning">
            {t(
              "不画虚线，主视图和左视图都看不出这个孔；俯视图虽然有个圆，却看不出它打没打通。看不见的轮廓画成细虚线，就是为了交代这些。",
              "Without the dashed lines, neither the front nor the left view shows the hole; the top view has a circle, but can't say whether it goes through. Hidden outlines are drawn thin and dashed to tell you exactly that.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <p>画出虚线，一张图就能交代零件背后和内部的形状。虚线落在粗实线上时，只画粗实线。虚线一多就难读，里面复杂的零件改用剖视来表达。</p>,
      <p>
        With the dashed lines, one drawing can show the shape at the back of the part and inside it. Where a dashed line falls on a thick continuous one, only the continuous line is drawn. Too many dashes are hard to
        read, so a part with a lot inside is shown in section instead.
      </p>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("底板上的通孔，在主视图里画成什么样？", "How is the through hole in the base drawn in the front view?")}
        options={byLocale(["一个圆", "两条竖直的虚线", "不画，因为看不见"], ["A circle", "Two vertical dashed lines", "It isn't drawn, because you can't see it"])}
        answer={1}
        explain={t(
          "从前面看，孔被底板挡住。孔壁最左和最右的两条轮廓线投到主视图上，是两条竖直的细虚线；只有俯视图正对着孔，画成圆。",
          "Seen from the front, the base hides the hole. The leftmost and rightmost outlines of the hole's wall project into the front view as two vertical thin dashed lines. Only the top view looks straight down the hole, so only there is it drawn as a circle.",
        )}
        onReveal={() => c.xray()}
      />
    ),
  },
  {
    title: t("把盒子摊平", "Unfold the box"),
    label: t("展开", "Unfold"),
    say: t(
      "三块投影面不在一张纸上，所以把盒子摊平：主视图不动，另外两块绕着相交的棱翻转 90°。第一角画法里，俯视图落在主视图下方，左视图在右边。",
      "The three faces don't fit on one sheet, so the box is unfolded: the front view stays, the other two swing 90° about the edges they share with it. In first angle, the top view lands below the front view, the left view to its right.",
    ),
    // A slow unfold through 「主视图不动，另外两块……翻转 90°」, framed flat by 「俯视图落在主视图下方」.
    show: ({ c, at }) => at(0.22, () => void c.unfoldTo(1, 3000)),
    params: ({ s, c }) => (
      <ParamSlider className="mt-2 px-0" label={t("展开", "Unfold")} unit="%" value={Math.round(s.unfold * 100)} min={0} max={100} onChange={(v) => c.setUnfold(v / 100)} />
    ),
    body: byLocale(
      <p>第一角画法里，每个视图都摆在观察者的对面：从上往下看的俯视图在下方，从左往右看的左视图在右边。真正的图纸上不画投影面的边框，只留下视图本身和它们的相对位置。</p>,
      <p>
        In first angle, each view goes on the side opposite where you stand to look: the top view, looking down, goes below; the left view, looking from the left, goes on the right. A real drawing leaves out the planes'
        borders and keeps only the views and where they sit relative to each other.
      </p>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("按国标的第一角画法展开，俯视图会落在主视图的哪一边？", "Unfolded in GB's first-angle projection, where does the top view end up relative to the front view?")}
        options={byLocale(["上方", "下方", "右边"], ["Above it", "Below it", "To its right"])}
        answer={1}
        explain={t(
          "第一角画法里，俯视图投在零件下方的那块面上。这块面向下翻平，俯视图就落在主视图正下方；右边那块面上是左视图。",
          "In first-angle projection, the top view is projected onto the face below the part. Fold that face down flat and the top view lands directly below the front view; the face on the right carries the left view.",
        )}
        onReveal={() => void c.unfoldTo(1)}
      />
    ),
  },
  {
    title: t("长对正、高平齐、宽相等", "Lengths aligned, heights level, widths equal"),
    label: t("三等规律", "Alignment"),
    say: t(
      "摊平以后，主视图和俯视图长对正，主视图和左视图高平齐，俯视图和左视图宽相等。把孔往右移，主视图和俯视图一起变，左视图不变。",
      "Unfolded, front and top have their lengths aligned, front and left their heights level, top and left their widths equal. Move the hole right: the front and top views change together, the left view doesn't.",
    ),
    // One rule per clause, then the hole moves as 「把孔往右移」 is said.
    show: ({ c, at }) => {
      at(0.15, () => c.showRules(1))
      at(0.32, () => c.showRules(2))
      at(0.48, () => c.showRules(3))
      at(0.6, () => c.moveHoleTo(22))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("孔的 X 位置", "Hole X position")} value={s.holeX} min={-10} max={22} onChange={(v) => c.setHoleX(v)} />
        <ParamSlider
          className="px-0"
          label={t("俯视图左右错开", "Top view shifted sideways")}
          value={s.topShift}
          min={-20}
          max={20}
          onChange={(v) => c.setTopShift(v)}
          hint={t("视图之间的距离可以调，左右不能错开。", "The gap between views can change; sideways they must stay in line.")}
        />
        {misaligned(s) && (
          <Hint tone="warning">
            {t(
              "俯视图和主视图左右没对齐，长对正就不成立了：从主视图往下引的线对不上孔和台阶，读的人会把孔的位置读错。",
              "With the top view out of line with the front view, lengths are no longer aligned: lines carried down from the front view miss the hole and the step, and a reader gets the hole's position wrong.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>每个视图反映两个方向：主视图是长和高，俯视图是长和宽，左视图是高和宽。两个视图共有哪个方向，就在哪个方向上对齐。俯视图和左视图一个横着放、一个竖着放，宽要借一条 45° 线转过去。</p>
        <p>还要分清前后：第一角画法里，俯视图和左视图离主视图远的那一侧，是零件的前面。</p>
      </>,
      <>
        <p>
          Each view shows two directions: the front view length and height, the top view length and width, the left view height and width. Whichever direction two views share is the one they line up on. The top and left
          views hold the width one lying down and one standing up, so it's carried across with a 45° line.
        </p>
        <p>Keep front and back straight too: in first angle, the side of the top and left views farther from the front view is the part's front.</p>
      </>,
    ),
    task: { label: t("自己拖一下孔的位置，看哪几个视图跟着变", "Drag the hole yourself and watch which views change with it"), done: (s) => s.holeMoved },
    extra: ({ c }) => (
      <Predict
        question={t("把孔往右移，三个视图里哪一个不变？", "Move the hole to the right. Which of the three views doesn't change?")}
        options={byLocale(["主视图", "俯视图", "左视图"], ["Front view", "Top view", "Left view"])}
        answer={2}
        explain={t(
          "孔左右移动只改变它的 X 坐标。左视图顺着 X 方向看，看不出左右位置；主视图和俯视图都反映长度，所以一起变，这就是长对正。",
          "Moving the hole left or right changes only its X coordinate. The left view looks along X, so it can't show left-right position. The front and top views both show length, so they change together: that's “lengths aligned”.",
        )}
        onReveal={() => c.setHoleX(22)}
      />
    ),
  },
  {
    title: t("第一角与第三角", "First angle and third angle"),
    label: t("第一/三角", "1st / 3rd"),
    say: t(
      "美国的 ASME 标准用第三角画法：俯视图画在主视图上方，右视图画在右边。视图本身一样，只是摆放不同，所以图上要画投影符号来区分。",
      "The American ASME standards use third angle: the top view goes above the front view, the right view to its right. Each view is the same, only placed differently, so the sheet carries a projection symbol to tell them apart.",
    ),
    // Fold, switch, unfold: the views land in their third-angle places as they are named; the symbol goes on as it is.
    show: ({ c, at }) => {
      at(0.08, () => c.turnTo("third"))
      at(0.78, () => c.showSymbol())
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2.5">
        <Row label={t("画法", "Method")}>
          <Segmented size="sm" aria-label={t("投影画法", "Projection method")} value={s.angle} onValueChange={(a) => c.setAngle(a)} options={ANGLE_OPTIONS} />
        </Row>
        <Row label={t("图上的符号", "Symbol on the sheet")}>
          <Segmented size="sm" aria-label={t("图上的投影符号", "Projection symbol on the sheet")} value={s.symbol} onValueChange={(x) => c.setSymbol(x)} options={SYMBOL_OPTIONS} />
        </Row>
        <MisreadHint s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>国标规定优先用第一角画法，有合同约定等必要时才用第三角（GB/T 14692《技术制图 投影法》）。很多英文教程默认第三角。</p>
        <p>第三角画法里，投影面在你和零件之间，像隔着玻璃往里看，所以每个视图就摆在观察者这一侧。按国标，用第三角画法时必须画出投影符号；用第一角时常省略。</p>
      </>,
      <>
        <p>
          GB prefers first-angle projection and allows third angle only when needed, for example when a contract calls for it (GB/T 14692, Technical drawings: Projection methods). Many English tutorials default to third
          angle.
        </p>
        <p>
          In third angle, the plane of projection sits between you and the part, like looking in through glass, so each view goes on the side you look from. Under GB, the projection symbol is required with third angle and
          is often left off with first angle.
        </p>
      </>,
    ),
    task: { label: t("自己切换画法，看视图怎么换位置", "Switch the method yourself and watch the views change places"), done: (s) => s.angleTried },
    extra: ({ s }) => (
      <>
        <Symbols angle={s.angle} />
        <Hint>{t("把「图上的符号」换成「不画」或另一种，看这张图会被读成什么。", "Set “Symbol on the sheet” to “None” or the other one, and see how the sheet gets read.")}</Hint>
      </>
    ),
    note: t(
      "SOLIDWORKS 中文版在「图纸属性 › 投影类型」里选「第一视角」或「第三视角」，就是国标说的第一角、第三角画法。默认值跟着工程图模板走，出图前先确认一次。拿到外企图纸，先看投影符号。",
      "In SOLIDWORKS, choose First angle or Third angle under Sheet Properties › Type of projection. The default comes from the drawing template, so check it before you release a drawing. When a drawing comes from another company, especially one abroad, look at its projection symbol first.",
    ),
  },
  {
    title: t("认出俯视图", "Find the top view"),
    label: t("俯视图", "Top view"),
    say: t(
      "拿到一张图，先看投影符号，再找俯视图：第一角在主视图下方，第三角在上方。再核对一下：它和主视图长对正，孔画成圆。",
      "Given a drawing, read the projection symbol first, then find the top view: below the front view in first angle, above it in third. Then check it: it lines up with the front view, and the hole is a circle.",
    ),
    // The symbol first, the top view on 「第三角在上方」, its alignment on 「长对正」.
    show: ({ c, at }) => {
      at(0.1, () => c.focusSymbol())
      at(0.47, () => c.revealTop())
      at(0.72, () => c.showRules(1))
    },
    params: ({ s, c }) => (
      <div className="mt-2">
        <Row label={t("画法", "Method")}>
          <Segmented size="sm" aria-label={t("投影画法", "Projection method")} value={s.angle} onValueChange={(a) => c.setAngle(a)} options={ANGLE_OPTIONS} />
        </Row>
      </div>
    ),
    body: byLocale(
      <p>这一步视图名字先藏起来了，只能靠符号和摆放位置判断每个视图是从哪边看的。图上要是没画符号，按国标就当第一角来读。</p>,
      <p>The view names are hidden in this step, so only the symbol and the layout tell you which side each view is seen from. If a sheet has no symbol, under GB it is read as first angle.</p>,
    ),
    task: { label: t("换一种画法，名字又藏起来了：自己点出俯视图", "Switch the method and the names hide again: click the top view yourself"), done: (s) => s.foundTop },
    extra: ({ s }) => (
      <>
        {s.clicked && !s.foundTop && (
          <Hint tone="warning">
            {byLocale(
              <>
                这是{viewName(s.angle, s.clicked)}。{s.angle === "first" ? "第一角画法里，俯视图在主视图下方。" : "第三角画法里，俯视图在主视图上方。"}
              </>,
              <>
                That's the {viewName(s.angle, s.clicked).toLowerCase()}.{" "}
                {s.angle === "first" ? "In first-angle projection, the top view is below the front view." : "In third-angle projection, the top view is above the front view."}
              </>,
            )}
          </Hint>
        )}
        {s.foundTop && (
          <Hint>
            {t(
              "对。它和主视图左右对齐（长对正），反映零件的长和宽，孔在这里画成圆。",
              "Right. It lines up with the front view left to right (lengths aligned), shows the part's length and width, and draws the hole as a circle.",
            )}
          </Hint>
        )}
        <div className="mt-3 flex items-center gap-3 text-small text-muted-foreground">
          <ProjectionSymbol angle={s.angle} />
          {t("这张图的投影符号", "This drawing's projection symbol")}
        </div>
      </>
    ),
  },
]

/** 思路卡: how to ask an agent for a three-view drawing of this block, and what to check on the sheet. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定主视图：选最能看出形状的方向，这个零件从前往后看，看到 L 形",
      "定投影方法：国标用第一角，ASME 用第三角，二选一写明",
      "按方法摆视图：第一角俯视图在下、左视图在右；第三角俯视图在上、右视图在右",
      "三个视图对齐：长对正、高平齐、宽相等",
      "看不见的轮廓画细虚线，图上画投影符号",
    ],
    prompt:
      "建一个 L 形块，再出一张三视图。零件：Z 朝上，底板长 60（沿 X）、宽 40（沿 Y）、厚 12；左端立一块板，厚 12（沿 X），总高 44；底板上打一个直径 12 的竖直通孔，孔心距左端 40，在宽度正中。三视图按国标第一角画法：主视图从前往后看（沿 +Y），俯视图放在主视图正下方，左视图放在主视图右边，三个视图长对正、高平齐、宽相等。看不见的轮廓画细虚线，图上画第一角投影符号。",
    check: [
      "投影方法对不对：先看符号。第一角的符号圆在右，圆台小头背着圆；第三角圆在左，小头朝着圆",
      "视图摆得对不对：第一角俯视图在主视图下方、左视图在右边。最容易错成第三角的摆法，把右视图放到右边",
      "三个视图对齐没有：俯视图和主视图左右对齐，左视图和主视图上下对齐；错开了就对不上",
      "虚线画了没有：通孔在主视图和左视图里是两条竖直的细虚线，只有俯视图画成圆",
      "孔的位置：让它量一下孔心到左端是不是 40，别只看图",
    ],
  },
  {
    order: [
      "Pick the front view first: the direction that shows the shape best; for this part, looking from the front shows the L",
      "Pick the projection method: first angle for GB, third angle for ASME, and say which",
      "Place the views by the method: first angle puts the top view below and the left view on the right; third angle puts the top view above and the right view on the right",
      "Line the three views up: lengths aligned, heights level, widths equal",
      "Draw hidden outlines thin and dashed, and put the projection symbol on the sheet",
    ],
    prompt:
      "Build an L-shaped block, then make a three-view drawing of it. The part: Z up; a base plate 60 long (along X), 40 wide (along Y) and 12 thick; an upright plate at the left end, 12 thick (along X) and 44 high overall; a vertical through hole of diameter 12 in the base, its center 40 from the left end and midway across the width. The drawing in first-angle projection (GB): the front view looks from the front (along +Y), the top view goes directly below the front view and the left view to its right, with lengths aligned, heights level and widths equal across the three views. Draw hidden outlines as thin dashed lines, and put the first-angle projection symbol on the sheet.",
    check: [
      "Is the method right? Read the symbol first: first angle has the circles on the right, the cone's small end pointing away from them; third angle has them on the left, the small end toward them",
      "Are the views in the right places? First angle: top view below the front view, left view on its right. The usual slip is the third-angle layout, with the right view on the right",
      "Are the views in line? Top view lined up left to right with the front view, left view lined up top to bottom with it; out of line, nothing can be carried across",
      "Are the dashed lines there? The through hole is two vertical thin dashed lines in the front and left views, and a circle only in the top view",
      "The hole's position: have it measured, 40 from the left end to the center, don't go by the picture",
    ],
  },
)

const lesson: LessonDef<ProjState, ProjectionScene> = {
  id: "projection",
  codes: ["0.2.1", "0.2.2"],
  title: t("正投影：三视图与第一角、第三角", "Orthographic projection: three views, first and third angle"),
  create: (v, emit) => new ProjectionScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["正投影沿平行的投射线把零件压扁：看得见的轮廓画粗实线，看不见的画细虚线", "三视图之间：长对正、高平齐、宽相等", "国标用第一角（俯视图在下、左视图在右），ASME 用第三角（俯视图在上、右视图在右），靠投影符号分辨"],
    [
      "Orthographic projection flattens the part along parallel projection lines: visible outlines are thick continuous lines, hidden ones thin dashed lines",
      "Between the three views: lengths aligned, heights level, widths equal",
      "GB uses first angle (top view below, left view on the right); ASME uses third angle (top view above, right view on the right). The projection symbol tells you which",
    ],
  ),
  next: {
    to: "/learn/lesson/section-views",
    label: t("剖视", "Section views"),
    text: t("孔和空腔在视图里只是虚线，切开来看才清楚。", "In ordinary views, holes and cavities are only dashed lines; cut the part open to see them clearly."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap items-center gap-2">
      {/* The last step is a sheet to read: only its symbol says which method it is. */}
      {s.step <= 4 && (
        <SceneChip tone="primary">{s.angle === "first" ? t("第一角画法 · GB", "First-angle projection · GB") : t("第三角画法 · ASME", "Third-angle projection · ASME")}</SceneChip>
      )}
      {s.step === 2 && <SceneChip>{t(`展开 ${Math.round(s.unfold * 100)}%`, `Unfolded ${Math.round(s.unfold * 100)}%`)}</SceneChip>}
      {s.step >= 4 && s.symbolShown && <SymbolChip symbol={s.symbol} focus={s.symbolFocus} />}
    </div>
  ),
}

export default lesson
