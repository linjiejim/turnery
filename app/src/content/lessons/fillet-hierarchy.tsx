import { Eye, LocateFixed, Scan } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import type { Idea } from "@/components/play/idea-card"
import { GROUP_NAMES, HierScene, STEP_RATIO, fmt, rank, type HierState } from "./fillet-hierarchy.scene"
import type { CornerMode, EdgeGroup } from "./fillet-hierarchy.geom"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 6.1.2 「圆角的层级与角落」: three edge groups → equal radii make a sphere → one dominant radius →
 * the biggest first (a torus; the other way round a crease) → a corner blend → checking it in zebra
 * stripes. Played step by step (docs/specs/2026-11-30-lesson-playback.md): the groups are filleted one
 * after another, the corner patch turns into a sphere, a flat set of radii and a nearly-equal pair are
 * shown before a clear ranking, the top outgrows the vertical edges and creases, a blend patch closes the
 * corner, and the stripes break at the crease and run on round the blend.
 */
type Ctx = StepCtx<HierState, HierScene>

/** The slider's value on its 0.5 steps (a demo moves it through everything in between). */
const half = (v: number) => Math.round(v * 2) / 2

const RANGE: Record<EdgeGroup, { label: string; min: number; max: number }> = {
  rv: { label: t("竖边圆角", "Vertical edges"), min: 1, max: 36 },
  rt: { label: t("顶边圆角", "Top edges"), min: 1, max: 24 },
  rb: { label: t("底边圆角", "Bottom edges"), min: 0.5, max: 12 },
}

function Radius({ s, c, g }: Ctx & { g: EdgeGroup }) {
  const r = RANGE[g]
  return <ParamSlider className="px-0" label={r.label} value={half(s[g])} min={r.min} max={r.max} step={0.5} onChange={(v) => c.setRadius(g, v)} />
}

function Sliders({ s, c, only = ["rv", "rt", "rb"] }: Ctx & { only?: EdgeGroup[] }) {
  return (
    <div className="mt-2">
      {only.map((g) => (
        <Radius key={g} s={s} c={c} g={g} />
      ))}
    </div>
  )
}

function Ratio({ s }: { s: HierState }) {
  return (
    <div className="mt-2 flex flex-wrap gap-y-1">
      <Readout label={t("竖边 : 顶边", "Vertical : top")} value={(s.rv / s.rt).toFixed(1)} tone={s.rv >= STEP_RATIO * s.rt ? "success" : undefined} />
      <Readout label={t("顶边 : 底边", "Top : bottom")} value={(s.rt / s.rb).toFixed(1)} tone={s.rt >= STEP_RATIO * s.rb ? "success" : undefined} />
    </div>
  )
}

function ModeSwitch({ s, c }: Ctx) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("角落", "Corner")}</span>
      <Segmented
        size="sm"
        aria-label={t("角落", "Corner")}
        value={s.mode}
        onValueChange={(m: CornerMode) => c.setMode(m)}
        options={[
          { value: "roll", label: t("按顺序滚过去", "Roll round in order") },
          { value: "blend", label: t("角落过渡面", "Corner blend") },
        ]}
      />
    </div>
  )
}

function ZebraToggle({ s, c }: Ctx) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("显示", "Display")}</span>
      <Segmented
        size="sm"
        aria-label={t("显示", "Display")}
        value={s.zebra ? "zebra" : "shaded"}
        onValueChange={(v) => c.setZebra(v === "zebra")}
        options={[
          { value: "shaded", label: t("着色", "Shaded") },
          { value: "zebra", label: t("斑马纹", "Zebra stripes") },
        ]}
      />
    </div>
  )
}

/** A crease at the corner: the top (or bottom) fillet is bigger than the vertical one it has to go round. */
function Crease({ s, fix }: { s: HierState; fix: string }) {
  if (s.mode !== "roll" || (s.top !== "crease" && s.bottom !== "crease")) return null
  const which = s.top === "crease" ? GROUP_NAMES.rt : GROUP_NAMES.rb
  return (
    <Hint tone="warning">
      {t(
        `折痕：${which}圆角比竖边大，在角上绕不过这个弯。内核要么报错，要么把转不过去的部分剪掉，留下一道尖棱。${fix}`,
        `Crease: the ${which.toLowerCase()} fillet is bigger than the vertical one, so it can't turn the corner. The kernel either fails or trims off what can't turn, leaving a sharp edge. ${fix}`,
      )}
    </Hint>
  )
}

/** The hierarchy step: why a set of radii doesn't rank. */
function RankHint({ s }: { s: HierState }) {
  const r = rank(s)
  if (r.kind === "flat")
    return (
      <Hint tone="warning">
        {t(
          "三组一样大：三圈高光一样宽，眼睛分不出哪组是主角。先把一组定成主圆角，其余明显小一号。",
          "All three alike: three highlights of the same width, and the eye can't tell which group leads. Make one group the dominant radius and the others clearly smaller.",
        )}
      </Hint>
    )
  if (r.kind === "close")
    return (
      <Hint tone="warning">
        {t(
          `${GROUP_NAMES[r.big]}和${GROUP_NAMES[r.small]}只差一点：看着不像有意为之，像是没做准。要么做成一样大，要么明显拉开。`,
          `${GROUP_NAMES[r.big]} and ${GROUP_NAMES[r.small].toLowerCase()} are only a little apart: it doesn't look intended, it looks like a slip. Either make them equal, or pull them clearly apart.`,
        )}
      </Hint>
    )
  if (r.kind === "inverted" && r.small === "rb")
    return (
      <Hint tone="warning">
        {t(
          "底边比顶边大：底面缩小，底下露出一道缝，主次也反了。底边贴着桌面，通常最小。",
          "The bottom is bigger than the top: the footprint shrinks, a gap opens underneath, and the ranking is upside down. The bottom sits on the table and is usually the smallest.",
        )}
      </Hint>
    )
  return null
}

const STEPS: StepDef<HierState, HierScene>[] = [
  {
    title: t("三组边", "Three groups of edges"),
    label: t("三组边", "Edge groups"),
    say: t(
      "盒形产品的边，大致分三组。四条竖边，定下俯视的轮廓；顶边一圈，最常被看到、摸到；底边一圈，贴着桌面。圆角按组来定，不是一条一条地定。",
      "A box-shaped product's edges fall into about three groups. The four vertical edges set the outline seen from above; the top loop is what people see and touch most; the bottom loop sits on the table. Fillets are set group by group, not edge by edge.",
    ),
    // Each group is filleted as it is named: 「四条竖边」 at about 20%, 「顶边一圈」 40%, 「底边一圈」 60%.
    show: ({ c, at }) => {
      at(0.2, () => {
        c.focusOn("rv")
        c.radiusTo("rv", 10)
      })
      at(0.4, () => {
        c.focusOn("rt")
        c.radiusTo("rt", 4)
      })
      at(0.6, () => {
        c.focusOn("rb")
        c.radiusTo("rb", 2)
      })
      at(0.8, () => c.focusOn(null))
    },
    params: (ctx) => <Sliders {...ctx} />,
    body: byLocale(
      <>
        <p>同一组的边放进同一个圆角特征，以后改一个数，整组一起变。</p>
        <p>这节课按常见的顺序做：先倒四条竖边，再让顶边、底边各一圈绕着它们走。左上角列着顺序和半径。</p>
      </>,
      <>
        <p>Put a group's edges into one fillet feature, and later one number changes the whole group.</p>
        <p>This lesson follows the usual order: the four vertical edges first, then the top and bottom loops running round them. The order and the radii are listed at the top left.</p>
      </>,
    ),
    task: { label: t("想自己试：三组边各拖一下，看每组管哪几条边", "If you like: move each group's slider and see which edges it rounds"), done: (s) => s.touched === 7 },
    note: t("单条边的圆角怎么做、半径为什么有上限，见「圆角与倒角」一课。", "How a single fillet is made, and why its radius has a limit, is in the “Fillets and chamfers” lesson."),
    noteTitle: t("前置", "Before this"),
    terms: ["fillet"],
  },
  {
    title: t("三条边交汇：半径相等", "Three edges meet: equal radii"),
    label: t("球面角", "Sphere corner"),
    say: t(
      "每个角上，有三条边交汇：一条竖边，两条顶边。三条边都倒了圆角，角上还要一块面，把三个圆角接起来。三个半径相等时，这块面是八分之一个球。",
      "At each corner three edges meet: one vertical edge and two top edges. With all three edges rounded, the corner needs one more face to join the three fillets. When the three radii are equal, that face is one eighth of a sphere.",
    ),
    // 「三个半径相等时」 at about 70%.
    show: ({ c, at }) => at(0.7, () => c.radiiTo({ rv: 12, rt: 12, rb: 12 })),
    params: ({ s, c }) => (
      <>
        <Sliders s={s} c={c} only={["rv"]} />
        <p className="mt-1 text-caption text-muted-foreground">
          {t(`竖边和顶边一样大时，顶上的角是球面。现在顶边是 R${fmt(s.rt)}。`, `When the vertical and top edges are the same size, the top corner is a sphere. The top is R${fmt(s.rt)} now.`)}
        </p>
        <Crease s={s} fix={t("第 4 步细说。", "More on this in step 4.")} />
      </>
    ),
    body: byLocale(
      <>
        <p>高亮的就是这块角落面，它长什么样，由三个半径决定。</p>
        <p>圆角可以想成一个球沿着边滚过去。三个半径相等时，球滚到角上，同时贴住三个面，球心停在一点不动，扫出来的就是八分之一个球面。</p>
      </>,
      <>
        <p>The highlighted face is that corner patch, and its shape is decided by the three radii.</p>
        <p>Think of a fillet as a ball rolling along the edge. With all three radii equal, the ball reaches the corner touching all three faces at once; its centre stays put, and what it sweeps is one eighth of a sphere.</p>
      </>,
    ),
    task: {
      label: t("想自己试：把竖边调得比 12 大，再调得比 12 小，看角上的面怎么变", "If you like: make the vertical edges bigger than 12, then smaller, and watch the corner"),
      done: (s) => s.bent === 3,
    },
    extra: ({ c }) => (
      <Predict
        question={t("三组都用 R14，角上的那块面是什么形状？", "All three groups at R14. What shape is the corner patch?")}
        options={byLocale(
          ["一块球面：八分之一个球", "三个圆角在角上碰出一个尖点", "一块平的三角面"],
          ["A piece of a sphere: one eighth of a ball", "The three fillets meet in a sharp point", "A flat triangular face"],
        )}
        answer={0}
        explain={t(
          "圆角可以想成一个球沿着边滚过去。三个半径相等时，在角上球同时贴着三个面，球心不动，留下的就是八分之一个球面。",
          "Think of a fillet as a ball rolling along the edge. With all three radii equal, at the corner the ball touches all three faces at once and its centre stays put, leaving one eighth of a sphere.",
        )}
        onReveal={() => c.setAll(14)}
      />
    ),
  },
  {
    title: t("一个主圆角，其余让路", "One dominant radius, the rest give way"),
    label: t("层级", "Hierarchy"),
    say: t(
      "三组都是 R12，高光一样宽，看不出谁是主角。竖边只加到 R14，差得太少，像是没做准。先定一个主圆角：竖边 R24，顶边小一号 R8，底边最小 R3。",
      "All three at R12: the highlights are the same width, and nothing leads. Take the vertical edges to just R14, and it's too little, it looks like a slip. Pick one dominant radius: vertical R24, the top a size down at R8, the bottom smallest at R3.",
    ),
    // 「竖边只加到 R14」 at about 30%; 「竖边 R24，顶边…，底边…」 from about 68%, all three together.
    show: ({ c, at }) => {
      at(0.3, () => c.radiusTo("rv", 14, 700))
      at(0.68, () => c.radiiTo({ rv: 24, rt: 8, rb: 3 }, 1400))
    },
    params: ({ s, c }) => (
      <>
        <Sliders s={s} c={c} />
        <Ratio s={s} />
        <RankHint s={s} />
        <Crease s={s} fix={t("第 4 步细说。", "More on this in step 4.")} />
      </>
    ),
    body: byLocale(
      <>
        <p>圆角上的高光带，宽度和半径成正比。半径接近，高光就差不多宽，眼睛分不出哪组边是主角。两组只差一点，比一样大还别扭：要么做成一样，要么明显拉开。</p>
        <p>主圆角这里选竖边，因为它决定俯视的轮廓。底边最小，因为它贴着桌面，太大会让底面缩小、底下露出一道缝。次一级的圆角做到和主圆角一样大，甚至更大，主次就颠倒了，整体看着发软。</p>
        <p>差多少没有标准，这里按每一级至少 1.5 倍来练。黄金比例之类的固定比例也不是规则，要看的是主次分不分得开。</p>
      </>,
      <>
        <p>
          The highlight on a fillet is as wide as the radius is large. With similar radii the highlights are about as wide, and the eye can't tell which edges lead. Two groups only a little apart look worse than two
          equal ones: either make them the same, or pull them clearly apart.
        </p>
        <p>
          The dominant radius here is on the vertical edges, because they set the outline from above. The bottom is the smallest, because it sits on the table, and a big one would shrink the footprint and open a gap
          underneath. Make a lower level as big as the dominant one, or bigger, and the ranking turns upside down: the whole thing looks soft.
        </p>
        <p>There's no standard for how much smaller; here, practise with at least 1.5× between levels. A fixed ratio such as the golden ratio is no rule either: what matters is that the levels are clearly apart.</p>
      </>
    ),
    task: {
      label: t("想自己试：换一组半径，比如竖边 30，排出另一个主次分明的组合", "If you like: try another set, say vertical 30, and rank it clearly again"),
      done: (s) => s.rankedByHand,
    },
  },
  {
    title: t("半径不等：大的先做", "Unequal radii: biggest first"),
    label: t("先大后小", "Big first"),
    say: t(
      "竖边先做，顶边圆角沿着一圈边滚过去，在角上绕着竖边转弯。竖边比它大，转得过去，角上是一块圆环面。反过来，竖边 R10、顶边 R20，顶边转不过这么小的弯，软件报错，或者在角上留下折痕。",
      "The vertical edges go first; the top fillet then rolls along its loop and, at the corner, turns round the vertical fillet. The vertical one is bigger, so it can make the turn, and the corner is a piece of a torus. The other way round, vertical R10 and top R20, the top can't make such a tight turn: the software fails, or leaves a crease at the corner.",
    ),
    // 「反过来」 at about 52%: the vertical edges shrink and the top grows past them.
    show: ({ c, at }) => at(0.52, () => c.radiiTo({ rv: 10, rt: 20 }, 1400)),
    params: ({ s, c }) => (
      <>
        <Sliders s={s} c={c} only={["rv", "rt"]} />
        <Crease s={s} fix={t("把竖边改大，或者把顶边改小。", "Make the vertical one bigger, or the top one smaller.")} />
      </>
    ),
    body: byLocale(
      <>
        <p>顶边圆角在角上绕着竖边转弯，转弯的半径就是竖边的半径。顶边比它大，就像拿一个大球去绕一个小弯：球心的轨迹会自己打结。</p>
        <p>SOLIDWORKS 帮助的建议正是这样：先加大圆角，再加小圆角；几个圆角汇到一个顶点时，先做大的。</p>
      </>,
      <>
        <p>At the corner the top fillet turns round the vertical one, and the radius of that turn is the vertical radius. A bigger top fillet is like a big ball trying to go round a tight bend: the path of its centre loops back on itself.</p>
        <p>That is exactly what the SOLIDWORKS help recommends: add larger fillets before smaller ones, and when several fillets converge at a vertex, create the larger ones first.</p>
      </>,
    ),
    task: {
      label: t("想自己试：把角修回光顺，竖边调大，或者顶边调小", "If you like: make the corner smooth again, with bigger vertical edges or a smaller top"),
      done: (s) => s.fixedCrease,
    },
    extra: ({ c }) => (
      <Predict
        question={t("反过来：竖边 R10，顶边 R20。顶边绕到角上会怎样？", "The other way round: vertical R10, top R20. What happens when the top fillet reaches the corner?")}
        options={byLocale(
          ["照样光顺，只是角更圆", "绕不过比它小的弯：软件报错，或在角上留下一道折痕", "自动变成一块球面"],
          ["Still smooth, just a rounder corner", "It can't turn a bend tighter than itself: the software fails, or leaves a crease at the corner", "It turns into a sphere by itself"],
        )}
        answer={1}
        explain={t(
          "半径 20 的球要绕一个半径 10 的弯，球心的轨迹会自己打结。内核要么报错，要么把打结的部分剪掉，角上留下一道尖的折痕。",
          "A ball of radius 20 trying to go round a bend of radius 10: the path of its centre would loop back on itself. The kernel either fails or trims off the loop, leaving a sharp crease at the corner.",
        )}
        onReveal={() => c.setRadii({ rv: 10, rt: 20 })}
      />
    ),
    terms: ["fillet"],
  },
  {
    title: t("角落过渡面", "A corner blend patch"),
    label: t("角落过渡", "Corner blend"),
    say: t(
      "有时就是要顶边比竖边大，比如顶部一圈很软的大圆角。这时不靠顺序，用角落过渡：从顶点往回退一段，用一块新面，把三个圆角接起来。",
      "Sometimes the top really should be bigger than the vertical edges, say a soft, generous round all along the top. Then don't rely on order: use a corner blend, which steps back from the vertex and joins the three fillets with a new face.",
    ),
    // 「用角落过渡」 at about 52%.
    show: ({ c, at }) => at(0.52, () => c.showMode("blend")),
    params: ({ s, c }) => (
      <>
        <ModeSwitch s={s} c={c} />
        <Sliders s={s} c={c} only={["rt"]} />
        <Crease s={s} fix={t("换成角落过渡面，或者把顶边改得比竖边小。", "Switch to a corner blend, or make the top smaller than the vertical edges.")} />
      </>
    ),
    body: byLocale(
      <p>SOLIDWORKS 在圆角里叫「逆转参数」，Fusion 的圆角有 Setback 拐角类型。这里的过渡面是示意，各软件算出来的形状不完全一样。</p>,
      <p>In SOLIDWORKS it's the fillet's Setback Parameters; Fusion's fillet has a Setback corner type. The patch here is illustrative; each package computes a slightly different shape.</p>,
    ),
    task: {
      label: t("想自己试：切回「按顺序滚过去」看折痕，再切回角落过渡", "If you like: switch back to rolling round to see the crease, then back to the corner blend"),
      done: (s) => s.blendByHand,
    },
  },
  {
    title: t("用反光检查角落", "Check the corner by its reflections"),
    label: t("斑马纹", "Zebra"),
    say: t(
      "角落是高光最容易出问题的地方。打开斑马纹：折痕处，条纹断开、错位；光顺的角上，条纹能连着绕过去。",
      "Corners are where highlights go wrong most easily. Turn on zebra stripes: at a crease the stripes break and jump; on a smooth corner they carry on round it.",
    ),
    // 「打开斑马纹」 at about 31%, 「光顺的角上」 at about 69%.
    show: ({ c, at }) => {
      at(0.31, () => c.showZebra(true))
      at(0.69, () => c.showMode("blend"))
    },
    params: ({ s, c }) => (
      <>
        <ZebraToggle s={s} c={c} />
        <ModeSwitch s={s} c={c} />
        {s.zebra && s.mode === "roll" && s.top === "crease" && (
          <Hint tone="warning">{t("折痕处条纹断开、错位：这个角不光顺。换成角落过渡面，或者让竖边比顶边大。", "At the crease the stripes break and jump: this corner isn't smooth. Switch to a corner blend, or make the vertical edges bigger than the top.")}</Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>等半径的球面和圆环面，与相邻圆角只有相切（G1），条纹在边界上会拐一下；要更顺，需要曲率连续的圆角或过渡。</p>
        <p>条纹跟着视角移动。多转几个角度，让条纹扫过角落，再下结论。</p>
      </>,
      <>
        <p>A constant-radius sphere or torus is only tangent (G1) to the fillets beside it, so the stripes kink at the boundaries. For smoother still, you need curvature-continuous fillets or blends.</p>
        <p>The stripes move with the view. Turn it through a few angles so they sweep across the corner before you decide.</p>
      </>,
    ),
    task: {
      label: t("想自己试：自己切换角落的做法，在斑马纹下比较折痕和光顺的角", "If you like: switch the corner yourself and compare the crease with a smooth corner under zebra stripes"),
      done: (s) => s.zebraSeen === 3,
    },
    extra: ({ c }) => (
      <div className="mt-2 flex gap-2">
        <Button size="sm" variant="ghost" onClick={() => c.closeUp()}>
          <Scan />
          {t("看角落", "Look at the corner")}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => c.overview()}>
          <LocateFixed />
          {t("看整体", "See the whole")}
        </Button>
      </div>
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this housing, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "在上视基准面 XY 上画 120 × 80 的矩形，关于原点对称，向上拉伸 64",
      "先定层级：竖边是主圆角，顶边小一号，底边最小，每级明显拉开",
      "第一个圆角特征：四条竖边 R24",
      "第二个：顶面一圈边 R8，在角上绕着竖边的圆角走，角上是圆环面",
      "第三个：底面一圈边 R3",
      "顶边非要比竖边大时，改用角落过渡；最后开斑马纹看角落",
    ],
    prompt:
      "建一个盒形音箱外壳的外形：在上视基准面（XY，Z 朝上）上画一个关于原点对称的矩形，长 120（沿 X）、宽 80（沿 Y），向 +Z 拉伸 64。圆角分三组，做成三个独立的圆角特征，按这个顺序：先给四条竖边加 R24，再给顶面一圈边加 R8，最后给底面一圈边加 R3。三个半径做成参数 Rv、Rt、Rb，保持 Rv > Rt > Rb。建完告诉我特征树的顺序，再截一张角落的特写，能开斑马纹就开着。",
    check: [
      "特征树里是三个圆角特征，顺序是竖边、顶边、底边：大的先做",
      "半径是不是 24、8、3：一级比一级明显小，没有两组只差一点（比如 8 和 10）",
      "角上有没有报错或折痕：斑马纹在角上要连着绕过去，断开、错位就是折痕",
      "三组做成同一个半径，角上是球面，模型没错，但分不出主次；差多少也没有固定比例，黄金比例不是规则",
      "要顶边比竖边大时，看是不是用了角落过渡（逆转参数 / Setback）：竖边先做、顶边更大，会报错或留折痕",
    ],
  },
  {
    order: [
      "On the Top plane XY, sketch a 120 × 80 rectangle symmetric about the origin and extrude it 64 up",
      "Settle the ranking first: the vertical edges get the dominant radius, the top a size down, the bottom the smallest, each level clearly apart",
      "First fillet feature: the four vertical edges, R24",
      "Second: the top loop, R8, running round the vertical fillets at the corners, which become tori",
      "Third: the bottom loop, R3",
      "If the top must be bigger than the vertical edges, use a corner blend instead; finally, check the corners in zebra stripes",
    ],
    prompt:
      "Build the outer shape of a box-shaped speaker housing: on the Top plane (XY, Z up), sketch a rectangle symmetric about the origin, 120 long along X and 80 wide along Y, and extrude it 64 toward +Z. Fillet it in three groups, as three separate fillet features, in this order: first the four vertical edges at R24, then the loop of edges round the top face at R8, last the loop round the bottom face at R3. Make the three radii parameters Rv, Rt and Rb, keeping Rv > Rt > Rb. When you're done, tell me the order of the feature tree and send me a close-up of a corner, with zebra stripes on if you can.",
    check: [
      "Are there three fillet features in the tree, in the order vertical, top, bottom? The biggest goes first",
      "Are the radii 24, 8 and 3: each level clearly smaller, no two groups only a little apart (say 8 and 10)?",
      "Any failure or crease at a corner? Zebra stripes should carry on round it; broken, shifted stripes mean a crease",
      "One radius on all three groups makes a spherical corner: the model isn't wrong, but nothing leads. There's no fixed ratio either; the golden ratio is no rule",
      "If the top has to be bigger than the vertical edges, was a corner blend used (Setback)? With the vertical edges first and a bigger top, it fails or creases",
    ],
  },
)

const lesson: LessonDef<HierState, HierScene> = {
  id: "fillet-hierarchy",
  codes: ["6.1.2"],
  title: t("圆角的层级与角落", "Fillet hierarchy and corners"),
  create: (v, emit) => new HierScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "先定一个主圆角（盒形产品常是竖边），其余明显小一号，底边通常最小",
      "三个半径相等，角上是球面；不等时让被绕的那个更大、先做，角上是圆环面",
      "顺序或半径不对，角上会报错或留折痕；必须反过来时用角落过渡（逆转参数 / Setback），再用斑马纹检查",
    ],
    [
      "Pick one dominant radius (often the vertical edges on a box-shaped product), make the others clearly smaller, and usually the bottom edges smallest",
      "Three equal radii make a spherical corner; with unequal ones, the fillet being turned round must be bigger and done first, and the corner becomes a torus",
      "Wrong order or radii give a failure or a crease at the corner; when it has to be the other way round, use a corner blend (Setback), then check it with zebra stripes",
    ],
  ),
  next: {
    to: "/learn/lesson/zebra-stripes",
    label: t("斑马纹：用反光看曲面质量", "Zebra stripes: judging surfaces by their reflections"),
    text: t("G0、G1、G2 在条纹里各是什么样，以及圆角和曲率连续的混接差在哪。", "What G0, G1 and G2 look like in the stripes, and how a fillet differs from a curvature-continuous blend."),
  },
  overlay: ({ s }) => <Order s={s} />,
}

function Order({ s }: { s: HierState }) {
  const items: { n: string; name: string; r: number; bad: boolean }[] = [
    { n: "1", name: t("竖边", "Vertical"), r: s.rv, bad: false },
    { n: "2", name: t("顶边", "Top"), r: s.rt, bad: s.mode === "roll" && s.top === "crease" },
    { n: "3", name: t("底边", "Bottom"), r: s.rb, bad: s.mode === "roll" && s.bottom === "crease" },
  ]
  return (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-col items-start gap-1.5">
      <SceneChip>
        {s.zebra ? <Eye /> : null}
        {t("圆角顺序", "Fillet order")}
        {s.mode === "blend" && <span className="text-muted-foreground"> · {t("角落过渡", "corner blend")}</span>}
      </SceneChip>
      {items.map((it) => (
        <SceneChip key={it.n} className={cn(it.bad && "text-destructive")}>
          <span className="text-muted-foreground">{it.n}</span>
          {it.name} R{fmt(it.r)}
          {it.bad && <span>· {t("比竖边大，转不过去", "bigger than the vertical, can't turn")}</span>}
        </SceneChip>
      ))}
    </div>
  )
}

export default lesson
