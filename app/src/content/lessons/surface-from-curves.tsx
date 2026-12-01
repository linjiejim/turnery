import { Layers, RotateCcw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import {
  ERR,
  METHODS,
  ORDERS,
  STEP,
  SurfaceFromCurvesScene,
  TIP,
  deviationOf,
  edgeOpen,
  edgePole,
  fmt,
  loftTrouble,
  rippled,
  type Method,
  type OrderName,
  type SfcState,
} from "./surface-from-curves.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 5.2.1 「由曲线生成曲面」: one crowned panel built five ways; which results listen to the middle curve;
 * reading a curve set to pick the command; edge curves need a closed loop; loft order and direction;
 * too many measured sections. Played step by step (docs/specs/2026-11-30-lesson-playback.md): the methods
 * take turns, the crown rises and edge curves stays put, the curve sets get their commands, a corner opens
 * and an edge shrinks to a point, the loft folds, twists and comes clean, nine sections ripple.
 * Pushed too far: a method that skips curves strays from the intent, a command that doesn't fit its curves
 * builds nothing, a gap at a corner leaves no surface, an edge at length 0 leaves a singular point, a
 * reversed section twists the loft, and close sections with measurement errors ripple the stripes.
 */

const SHORT: Record<Method, string> = {
  loft: t("放样", "Loft"),
  sweep1: t("单轨", "Sweep1"),
  sweep2: t("双轨", "Sweep2"),
  network: t("网线", "Network"),
  edge: t("边缘", "Edges"),
}

const FULL: Record<Method, string> = {
  loft: t("放样", "Loft"),
  sweep1: t("单轨扫掠", "Sweep along one rail"),
  sweep2: t("双轨扫掠", "Sweep along two rails"),
  network: t("网线", "Curve network"),
  edge: t("边缘曲线", "Edge curves"),
}

function methodNote(m: Method, dev: number) {
  const d = dev.toFixed(1)
  switch (m) {
    case "loft":
      return t(
        "放样：结构线落在三条截面上。截面之间的形状靠插值，两条长边没有曲线管着，这里碰巧吻合。",
        "Loft: the structure lines sit on the three sections. Between them the shape comes from interpolation; nothing holds the long edges, and here they happen to fit.",
      )
    case "sweep1":
      return t(
        `单轨扫掠：中间截面沿中线走，形状处处一样。两端本该矮一些，结果四个角离设计意图 ${d} mm。`,
        `Sweep along one rail: the middle section travels along the spine and keeps its shape everywhere. The ends should be lower, so the four corners end up ${d} mm off the intent.`,
      )
    case "sweep2":
      return t(
        "双轨扫掠：两条轨道管住两条长边，三条截面管住形状，和设计意图吻合。",
        "Sweep along two rails: the rails hold the long edges and the three sections hold the shape. It matches the intent.",
      )
    case "network":
      return t(
        "网线：两个方向的六条曲线全用上，结构线顺着输入曲线走，和设计意图吻合。",
        "Curve network: all six curves in both directions are used, and the structure lines follow them. It matches the intent.",
      )
    case "edge":
      return t(
        `边缘曲线：只用四条边。中间只是四条边的混合，比设计意图低了 ${d} mm。`,
        `Edge curves: only the four edges are used. The middle is just a blend of the edges, ${d} mm lower than the intent.`,
      )
  }
}

function MethodSwitch({ s, c }: { s: SfcState; c: SurfaceFromCurvesScene }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("建法", "Method")}</span>
      <Segmented size="sm" aria-label={t("建法", "Method")} value={s.method} onValueChange={(m: Method) => c.setMethod(m)} options={METHODS.map((m) => ({ value: m, label: SHORT[m] }))} />
    </div>
  )
}

/** Step 1: the method, and what it does with the curves. */
function MethodPanel({ s, c }: { s: SfcState; c: SurfaceFromCurvesScene }) {
  const dev = deviationOf(s.method, s.crown).d
  return (
    <>
      <MethodSwitch s={s} c={c} />
      <Hint tone={dev > 0.2 ? "warning" : undefined}>{methodNote(s.method, dev)}</Hint>
    </>
  )
}

/** Step 2: why a result strays once the middle is raised. */
function CrownHint({ s }: { s: SfcState }) {
  const d = deviationOf(s.method, s.crown).d
  if (d <= 0.2) return null
  if (s.method === "edge")
    return (
      <Hint tone="warning">
        {t(
          `边缘曲线没用中间的曲线：中间多拱的 ${fmt(s.crown)} mm 全丢了，面的中间只是四条边的混合。要管住中间，就把中间的曲线交给命令：网线、双轨扫掠，或者放样多加一条截面。`,
          `Edge curves doesn't use the middle curve: the extra ${fmt(s.crown)} mm of crown is lost, and the middle is just a blend of the four edges. To hold the middle, give the command the middle curve: a network, a two-rail sweep, or a loft with one more section.`,
        )}
      </Hint>
    )
  return (
    <Hint tone="warning">
      {t(
        `单轨扫掠的截面处处一样：中间抬高，两端也跟着抬，四个角离设计意图 ${d.toFixed(1)} mm。`,
        `A one-rail sweep keeps the same section everywhere: raise the middle and the ends rise too, leaving the four corners ${d.toFixed(1)} mm off the intent.`,
      )}
    </Hint>
  )
}

/** What the right pick teaches, per curve set. */
const SET_OK: string[] = [
  t("两个方向各三条曲线，互相交叉：网线把六条全用上，面同时贴住每一条。", "Three curves each way, crossing: a curve network uses all six, and the surface follows every one of them."),
  t("一条 U 形截面加一条路径：截面沿路径走，形状处处一样。排水槽、装饰条、密封条都这样建。", "One U-shaped section and one path: the section travels along the path and keeps its shape. Gutters, trim strips and seals are built this way."),
  t("四条边首尾相接围成一圈，中间没有别的曲线：边缘曲线最直接。", "Four edges joined end to end in a loop, with nothing in between: edge curves is the direct way."),
  t("四条截面排开，彼此不相交：放样依次穿过它们。船体、瓶身、机翼都这样建。", "Four sections spaced out, not touching: a loft passes through them in turn. Hulls, bottles and wings are built this way."),
  t("两条轨道管住两条边，起点有一条截面：截面沿两条轨道走，跟着变宽。", "Two rails hold the two edges, with one section at the start: it travels along both rails and widens with them."),
]
const ALSO_OK = t(
  "也能建出来：四条边也可以看成 2 × 2 的网，或两条轨道加两条截面。只有四条边时，边缘曲线最省事。",
  "That works too: four edges are also a 2 × 2 network, or two rails and two sections. With only four edges, edge curves is the simplest.",
)
const NEEDS: Record<Method, string> = {
  loft: t("放样要几条排开、互不相交的截面。", "A loft needs several sections spaced out, not crossing each other."),
  sweep1: t("单轨扫掠要一条截面加一条路径。", "Sweep along one rail needs a section and a path."),
  sweep2: t("双轨扫掠要两条轨道，截面横跨在两条轨道之间。", "Sweep along two rails needs two rails, with sections spanning between them."),
  network: t("网线要两个方向互相交叉的曲线。", "A curve network needs curves in two directions that cross each other."),
  edge: t("边缘曲线要 2–4 条首尾相接、围成一圈的边。", "Edge curves needs two to four edges joined end to end in a loop."),
}
/** Picks that do build something but throw input away. */
const PARTLY: Record<string, string> = {
  "0:loft": t("能放样出来，但只用上一个方向的三条，另一个方向的三条被忽略，面不一定贴得住它们。", "You can loft it, but only the three curves in one direction are used. The other three are ignored, and the surface may not follow them."),
  "0:sweep2": t("能扫出来：两条做轨道，三条做截面。但中间那条纵向曲线被忽略了。", "You can sweep it: two curves as rails, three as sections. But the middle curve along the rails is ignored."),
  "2:loft": t("能在两条对边之间放样，但另外两条边被忽略了。", "You can loft between two opposite edges, but the other two edges are ignored."),
  "4:sweep1": t("能扫出来，但只有一条轨道起作用，另一条边管不住。", "You can sweep it, but only one rail counts. The other edge isn't held."),
}

function MatchGame({ s, c }: { s: SfcState; c: SurfaceFromCurvesScene }) {
  const cs = c.curveSet(s.set)
  const pick = s.pick
  const verdict = pick && c.verdict(s.set, pick)
  return (
    <>
      <div className="mt-2 flex items-center gap-3">
        <span className="text-small font-medium">{t("曲线组", "Curve set")}</span>
        <Segmented
          size="sm"
          aria-label={t("曲线组", "Curve set")}
          value={String(s.set)}
          onValueChange={(v) => c.setSet(Number(v))}
          options={s.matched.map((m, i) => ({ value: String(i), label: m ? `${i + 1} ✓` : String(i + 1) }))}
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {METHODS.map((m) => (
          <Button key={m} size="sm" variant={pick === m ? "primary" : "secondary"} onClick={() => c.pickMethod(m)}>
            {FULL[m]}
          </Button>
        ))}
      </div>
      {pick && verdict === "fits" && <Hint>{pick === cs.best ? SET_OK[s.set] : ALSO_OK}</Hint>}
      {pick && verdict === "partly" && <Hint tone="warning">{PARTLY[`${s.set}:${pick}`]}</Hint>}
      {pick && verdict === "wrong" && <Hint tone="warning">{`${NEEDS[pick]}${t("这组曲线对不上，建不出想要的面。", " These curves don't fit it, so there's no surface as intended.")}`}</Hint>}
    </>
  )
}

/** Step 5: the order and C's direction, and what goes wrong. */
function OrderPanel({ s, c }: { s: SfcState; c: SurfaceFromCurvesScene }) {
  const name: OrderName | "" = (Object.keys(ORDERS) as OrderName[]).find((k) => ORDERS[k].length === s.order.length && ORDERS[k].every((o, i) => o === s.order[i])) ?? ""
  const reversed = s.flipped[2] !== s.flipped[0]
  const { fold, twist } = loftTrouble(s.order, s.flipped)
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <span className="w-14 shrink-0 text-small font-medium">{t("顺序", "Order")}</span>
        <Segmented
          size="sm"
          aria-label={t("顺序", "Order")}
          value={name}
          onValueChange={(v) => v && c.setOrder(v)}
          options={[
            { value: "abcd", label: "A B C D" },
            { value: "acbd", label: "A C B D" },
          ]}
        />
      </div>
      <div className="flex items-center gap-3">
        <span className="w-14 shrink-0 text-small font-medium">{t("截面 C", "Section C")}</span>
        <Segmented
          size="sm"
          aria-label={t("截面 C 的方向", "Section C's direction")}
          value={reversed ? "rev" : "same"}
          onValueChange={(v) => c.setReversedC(v === "rev")}
          options={[
            { value: "same", label: t("和其他同向", "Same way") },
            { value: "rev", label: t("反向", "Reversed") },
          ]}
        />
      </div>
      {fold && (
        <Hint tone="warning">
          {t(
            "顺序乱了：放样按选的顺序依次连接截面，顺序跳来跳去，曲面就折回来，自己叠在自己身上。按位置依次选，从哪头开始都行。",
            "Out of order: a loft joins the sections in the order picked, so jumping back and forth folds the surface back over itself. Pick them in turn by position, from either end.",
          )}
        </Hint>
      )}
      {twist && (
        <Hint tone="warning">
          {t(
            "方向不一致：起点连起点时，方向反了的那条截面上，连线交叉，曲面就拧过去。把它反过来，或者每条都在同一端点选。",
            "Not all one way: joining start to start, the connections cross at the reversed section, and the surface twists. Flip it, or pick every section near the same end.",
          )}
        </Hint>
      )}
    </div>
  )
}

/** Step 6: three clean sections, or nine measured ones and their error. */
function RipplePanel({ s, c }: { s: SfcState; c: SurfaceFromCurvesScene }) {
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <span className="text-small font-medium">{t("截面", "Sections")}</span>
        <Segmented
          size="sm"
          aria-label={t("截面", "Sections")}
          value={s.many ? "9" : "3"}
          onValueChange={(v) => c.setMany(v === "9")}
          options={[
            { value: "3", label: t("3 条", "3") },
            { value: "9", label: t("9 条，测量来的", "9, measured") },
          ]}
        />
      </div>
      {s.many && (
        <ParamSlider
          className="px-0"
          label={t("测量误差", "Measurement error")}
          value={s.err}
          min={0}
          max={1}
          step={0.1}
          onChange={(v) => c.setErr(v)}
          hint={t("中间 7 条截面上的每个点，最多偏这么多。", "How far each point on the 7 inner sections may be off, at most.")}
        />
      )}
      <Readout label={t("控制点", "Control points")} value={s.many ? "9 × 5 = 45" : "3 × 5 = 15"} />
      {rippled(s) && (
        <Hint tone="warning">
          {t(
            `9 条截面排在 120 mm 里，相邻只隔 15 mm；每条带着最多 ±${fmt(s.err)} mm 的误差，放样要硬穿过去，斜率来回变，斑马纹起了波纹。误差调到 0，9 条也是光顺的：毛病出在误差，截面一密就把它放大了。`,
            `Nine sections in 120 mm sit only 15 mm apart; each is off by up to ±${fmt(s.err)} mm, the loft has to pass through every one, the slope keeps changing, and the stripes ripple. With no error, nine are smooth too: the trouble is the error, and close sections magnify it.`,
          )}
        </Hint>
      )}
    </div>
  )
}

const STEPS: StepDef<SfcState, SurfaceFromCurvesScene>[] = [
  {
    title: t("同一个面，五种建法", "One surface, five ways to build it"),
    label: t("建法", "Methods"),
    say: t(
      "这块面板四条边都拱起，中间再多拱 4 mm。同一个形状，能用五种命令从曲线建出来。蓝线是命令用到的曲线；用的曲线不够，面就偏离设计意图。",
      "This panel is arched along all four edges, and its middle rises another 4 mm. The same shape can be built from curves with five commands. The blue lines are the curves each command uses; give it too few, and the surface strays from the design intent.",
    ),
    // The ones that match come with 「五种命令」, the two that stray with 「用的曲线不够」.
    show: ({ c, at }) => {
      at(0.34, () => c.showMethod("sweep2"))
      at(0.46, () => c.showMethod("network"))
      at(0.66, () => c.showMethod("sweep1"))
      at(0.84, () => c.showMethod("edge"))
    },
    params: ({ s, c }) => <MethodPanel s={s} c={c} />,
    body: byLocale(
      <>
        <p>面板 120 × 80 mm，像车顶或一个盖子。蓝线是命令用到的输入曲线；细线是结果的结构线（isoparm），表示曲面的控制点排在哪里；灰色半透明的是设计意图，结果偏离时才显示。</p>
        <p>结构线跟着输入曲线走：放样的落在截面上，网线的落在两个方向的曲线上。看结构线，大致能看出一张面是怎么建的。</p>
      </>,
      <>
        <p>
          The panel is 120 × 80 mm, like a car roof or a lid. The blue lines are the input curves each command uses; the thin lines are the result's structure lines (isoparms), which show where
          the surface's control points sit; the translucent grey is the design intent, shown only when the result strays from it.
        </p>
        <p>Structure lines follow the input curves: a loft's sit on its sections, a network's on the curves in both directions. Reading them tells you roughly how a surface was built.</p>
      </>,
    ),
    task: { label: t("可以自己切换五种建法，对比结构线和偏差", "Switch through all five methods yourself and compare their structure lines and deviation, if you like"), done: (s) => METHODS.every((m) => s.seen.includes(m)) },
    note: t(
      "Rhino：放样 Loft、单轨扫掠 Sweep1、双轨扫掠 Sweep2、网线 NetworkSrf、边缘曲线 EdgeSrf。SOLIDWORKS：放样曲面、扫描曲面、边界曲面（两个方向都能给曲线，接近网线）、填充曲面。Fusion：放样、扫掠、面片。各软件的算法不同，同样的曲线建出来的面会有细微差别。",
      "Rhino: Loft, Sweep1, Sweep2, NetworkSrf, EdgeSrf. SOLIDWORKS: Lofted Surface, Swept Surface, Boundary Surface (takes curves in both directions, close to a network) and Filled Surface. Fusion: Loft, Sweep, Patch. The algorithms differ, so the same curves give slightly different surfaces in each package.",
    ),
    noteTitle: t("各软件叫法", "What each package calls them"),
    terms: ["loft", "sweep"],
  },
  {
    title: t("谁在听中间那条线", "Who listens to the middle curve"),
    label: t("中间曲线", "Middle curve"),
    say: t(
      "命令只认你选给它的曲线。把中间拱高从 4 加到 12 mm，用了中间曲线的网线和放样都跟着拱起来。边缘曲线只用四条边，中间纹丝不动，差了整整 12 mm。",
      "A command only knows the curves you give it. Raise the crown in the middle from 4 to 12 mm, and the network and the loft, which use the middle curve, rise with it. Edge curves uses only the four edges: its middle doesn't move, a full 12 mm off.",
    ),
    // 「从 4 加到 12」 is said at about a quarter, 「边缘曲线只用四条边」 at about two thirds.
    show: ({ c, at }) => {
      at(0.22, () => c.crownTo(12))
      at(0.68, () => c.showMethod("edge"))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("中间拱高", "Crown in the middle")} value={s.crown} min={0} max={14} step={0.5} onChange={(v) => c.setCrown(v)} />
        <MethodSwitch s={s} c={c} />
        <div className="mt-3">
          <Readout label={t("离设计意图", "Off the intent")} value={deviationOf(s.method, s.crown).d.toFixed(1)} unit="mm" tone={deviationOf(s.method, s.crown).d > 0.2 ? "warning" : "success"} />
        </div>
        <CrownHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>设计意图里，中间的拱高是独立的，四条边定不了它。中间不多拱时，边缘曲线也和设计意图吻合，因为中间正好是四条边的混合；中间要多拱一点，就得有一条曲线管着。</p>
        <p>单轨扫掠的截面处处一样：中间抬高，两端也跟着抬。双轨扫掠用两条长边做轨道、三条截面管形状，中间同样跟得上。</p>
      </>,
      <>
        <p>
          In the design intent, the crown in the middle is independent: the four edges can't set it. With no extra crown, edge curves matches the intent too, since the middle is exactly a blend of
          the edges; for any extra crown, a curve has to hold it.
        </p>
        <p>A one-rail sweep keeps the same section everywhere: raise the middle and the ends rise too. A two-rail sweep uses the long edges as rails and three sections for the shape, so it follows the middle as well.</p>
      </>,
    ),
    task: {
      label: t("可以上下拖视图里中间的蓝色圆点，再切到「边缘」看看", "Drag the blue dot in the middle of the view up or down, then switch to Edges, if you like"),
      done: (s) => s.crownChanged && s.sawEdgeAfterCrown,
    },
    extra: ({ c }) => (
      <Predict
        question={t("把中间拱高从 4 mm 加到 12 mm，「边缘曲线」建出来的面会怎样？", "You raise the extra crown in the middle from 4 mm to 12 mm. What happens to the edge-curve surface?")}
        options={byLocale(
          ["跟着拱起来", "不变：中间的曲线根本没被选进去", "报错，曲线不再首尾相接"],
          ["It rises with it", "Nothing: the middle curve was never selected", "It fails, because the curves no longer meet end to end"],
        )}
        answer={1}
        explain={t(
          "边缘曲线只用四条边，中间是四条边的混合。想让中间听话，就得把中间的曲线交给命令：网线、双轨扫掠，或者放样多加一条截面。",
          "Edge curves uses only the four edges, and the middle is a blend of them. To control the middle, give the command the middle curve: a network, a two-rail sweep, or a loft with one more section.",
        )}
        onReveal={() => c.raiseCrown()}
      />
    ),
  },
  {
    title: t("看曲线，选命令", "Read the curves, pick the command"),
    label: t("选命令", "Pick a command"),
    say: t(
      "拿到一组曲线，先看它们之间的关系，再选命令。排开的截面用放样，截面加路径用扫掠，两个方向交叉用网线，围成一圈的边用边缘曲线。选错了，要么建不出想要的面，要么丢掉一部分曲线。",
      "Handed a set of curves, look at how they relate before you pick a command. Spaced sections take a loft, a section and a path a sweep, curves crossing both ways a network, edges in a loop edge curves. Pick wrong, and you either get no surface as intended or lose some of the curves.",
    ),
    // Each pairing as it is named; then a wrong one with 「选错了」.
    show: ({ c, at }) => {
      at(0.26, () => c.showMatch(3, "loft"))
      at(0.36, () => c.showMatch(1, "sweep1"))
      at(0.46, () => c.showMatch(0, "network"))
      at(0.57, () => c.showMatch(2, "edge"))
      at(0.74, () => c.showMatch(1, "network"))
    },
    params: ({ s, c }) => <MatchGame s={s} c={c} />,
    body: byLocale(
      <p>有的曲线组用几种命令都能建，但有的建法会丢掉一部分曲线：两个方向交叉的曲线拿去放样，只用上一个方向，另一个方向被忽略，面不一定贴得住它们。选能把所有曲线都用上的那个。</p>,
      <p>Some sets can be built several ways, but some ways throw curves away: loft curves that cross in two directions and only one direction is used, the other is ignored, and the surface may not follow it. Pick the command that uses all of them.</p>,
    ),
    task: { label: t("可以给五组曲线都配上合适的命令", "Match all five curve sets to a suitable command, if you like"), done: (s) => s.matched.every(Boolean) },
  },
  {
    title: t("边缘曲线：围成一圈", "Edge curves: a closed loop"),
    label: t("边缘曲线", "Edge curves"),
    say: t(
      "边缘曲线要几条边首尾相接，围成一圈。角上有缺口，边界不闭合，就建不出面。一条边缩成一个点，四边面就退化成三角面。结构线全挤到那一点，那里是奇点。",
      "Edge curves needs edges joined end to end in a loop. Leave a gap at a corner, and the boundary isn't closed: no surface. Shrink one edge to a point, and the four-sided patch degenerates into a triangle: its structure lines crowd into that point, a singularity.",
    ),
    // 「角上有缺口」 at about a quarter; 「一条边缩成一个点」 just past halfway.
    show: ({ c, at }) => {
      at(0.24, () => c.gapTo(6))
      at(0.48, () => c.gapTo(0))
      at(0.55, () => c.tipTo(0))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("角上缺口", "Gap at the corner")} value={s.gap} min={0} max={10} step={0.5} onChange={(v) => c.setGap(v)} />
        <ParamSlider
          className="px-0"
          label={t("右端那条边", "Far edge")}
          value={s.tip}
          min={0}
          max={TIP}
          step={2}
          onChange={(v) => c.setTip(v)}
          hint={t("调到 0，这条边就缩成了一个点。", "At 0, this edge has shrunk to a point.")}
        />
        {edgeOpen(s) && (
          <Hint tone="warning">
            {t(
              `失败：右上角差 ${fmt(s.gap)} mm 没接上，四条边围不成一圈。边界不闭合，就围不出一块面。先把端点接到一起，缺口要小于建模公差，再建面。`,
              `Failed: the far corner is ${fmt(s.gap)} mm apart, so the four edges don't make a loop. An open boundary encloses no surface. Join the ends first, closer than the modeling tolerance, then build the surface.`,
            )}
          </Hint>
        )}
        {edgePole(s) && (
          <Hint tone="warning">
            {t(
              "右端那条边缩成了一个点，四边面退化成三角面。这一点上，一个方向的结构线全挤在一起，法向算不准，偏移、加厚、抽壳容易在这里出问题。",
              "The far edge has shrunk to a point, and the four-sided patch has degenerated into a triangle. There, the structure lines one way all crowd together and the normal is ill-defined, so offsets, thickening and shells tend to run into trouble at that point.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>CAD 用建模公差判断曲线接没接上：端点之间的距离小于公差就算接上，大于公差就是缺口。曲线从投影、相交得来时，端点可能差一点没接上，先把它们接好再建面。</p>
        <p>NURBS 曲面本质上是四边的。三条边围出来的区域，要么让一条边缩成一个点（退化），要么建一张大一点的四边面再修剪。对外观要求高的面，一般避开退化点：拆成几块四边面，或者用修剪。</p>
      </>,
      <>
        <p>
          CAD decides whether curves meet by the modeling tolerance: ends closer than it count as joined, farther apart they're a gap. Curves that come from projections or intersections may miss by
          a little, so join them before you build the surface.
        </p>
        <p>
          A NURBS surface is four-sided at heart. A region bounded by three edges either shrinks one edge to a point (a degenerate patch), or is cut from a larger four-sided surface by trimming. On
          surfaces where looks matter, degenerate points are usually avoided: split the region into four-sided patches, or trim.
        </p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("只给三条首尾相接的边（右端那条缩成一个点），还能建出面吗？", "Only three edges joined end to end (the far one shrunk to a point). Can you still build the surface?")}
        options={byLocale(
          ["建不出来，必须四条边", "能建，但那个角是奇点，结构线都挤在那里", "能建，和四条边的面没有区别"],
          ["No: it needs four edges", "Yes, but that corner is a singular point where the structure lines crowd together", "Yes, and it's no different from a four-edge surface"],
        )}
        answer={1}
        explain={t(
          "三条边也能建：把第四条边当成长度为 0。代价是那个点：一个方向的结构线全挤在那里，法向算不准，后面的偏移、加厚容易在那里出问题。",
          "Three edges do build: the fourth is taken as an edge of length 0. The price is that point: the structure lines one way all crowd there, the normal is ill-defined, and later offsets or thickening tend to run into trouble there.",
        )}
        onReveal={() => c.setTip(0)}
      />
    ),
  },
  {
    title: t("放样：顺序和方向", "Loft: order and direction"),
    label: t("放样方向", "Loft direction"),
    say: t(
      "放样按你选的顺序连接截面，起点连起点，终点连终点。顺序乱了，曲面会折回来；有一条截面方向反了，曲面就拧成麻花。把它反过来，面就顺了。",
      "A loft joins the sections in the order you pick them, start to start and end to end. Pick them out of order, and the surface folds back; if one section runs the other way, it twists. Flip that one, and the surface runs smooth.",
    ),
    // The fold with 「顺序乱了」, the twist with 「方向反了」, clean with 「把它反过来」.
    show: ({ c, at }) => {
      at(0.38, () => c.showOrder(ORDERS.acbd, [false, false, false, false]))
      at(0.57, () => c.showOrder(ORDERS.abcd, [false, false, true, false]))
      at(0.85, () => c.showOrder(ORDERS.abcd, [false, false, false, false]))
    },
    params: ({ s, c }) => <OrderPanel s={s} c={c} />,
    body: byLocale(
      <>
        <p>圆点是每条截面的起点，箭头是它的方向。放样把相邻截面上对应的点连起来：顺序决定谁和谁相邻，方向决定哪一头连哪一头。</p>
        <p>闭合的截面（圆、矩形）也一样，看的是每条的起点，也就是接缝：起点错开，侧面也会扭。</p>
      </>,
      <>
        <p>The dot marks each section's start, the arrow its direction. A loft joins matching points on neighbouring sections: the order decides which sections are neighbours, the direction which end joins which.</p>
        <p>Closed sections (circles, rectangles) work the same way through each one's start point, the seam: start points out of line twist the sides as well.</p>
      </>,
    ),
    task: {
      label: t("可以自己选一遍：点「重新选择」，再在视图里依次点 A、B、C、D；点箭头能把方向反过来", "Pick them yourself if you like: click “Pick again”, then click A, B, C and D in the view in turn; click an arrow to flip that section"),
      done: (s) => s.pickedClean,
    },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("按 A、B、C、D 的顺序放样，其中 C 的箭头朝另一边，会得到什么？", "You loft A, B, C, D in order, and C's arrow points the other way. What do you get?")}
          options={byLocale(
            ["一张正常的面，软件会自动对齐方向", "C 附近拧成麻花", "C 被跳过"],
            ["A normal surface: the software lines the directions up for you", "A twist around C", "C gets skipped"],
          )}
          answer={1}
          explain={t(
            "放样把起点连起点。C 的起点在另一侧，连线交叉，面就拧过去了。不要指望软件替你对齐：Rhino 要在曲线的同一端点选，或用「对齐曲线」点端点反转；SOLIDWORKS 里点选轮廓的位置决定连接点。",
            "A loft joins start to start. C starts on the other side, so the connections cross and the surface twists. Don't count on the software to line them up: in Rhino, pick the curves near the same end or use Align curves to flip one; in SOLIDWORKS, where you click on each profile decides the connection points.",
          )}
          onReveal={() => c.loftAsIs()}
        />
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => c.resetOrder()}>
            <RotateCcw />
            {t("重新选择", "Pick again")}
          </Button>
          <Readout label={t("已选", "Picked")} value={s.order.length ? s.order.map((i) => "ABCD"[i]).join(" → ") : "–"} />
        </div>
        {s.clean && <Hint>{t("顺序对，方向一致：一张干净的面，结构线均匀地排在四条截面上。", "In order and all one way: a clean surface, its structure lines evenly on the four sections.")}</Hint>}
      </>
    ),
    terms: ["loft"],
  },
  {
    title: t("截面越多越好吗", "Are more sections better?"),
    label: t("截面数量", "Section count"),
    say: t(
      "截面越多越准吗？测量来的截面总带着零点几毫米的误差，放样又必须穿过每一条。截面一密，误差就变成波纹，斑马纹跟着扭。少而干净的截面，面才光顺。",
      "Are more sections more accurate? Measured sections always carry errors of a few tenths of a millimetre, and a loft must pass through every one. Pack them close, and the errors become ripples that bend the zebra stripes. Few, clean sections make a smooth surface.",
    ),
    // 「截面一密」 is said about halfway.
    show: ({ c, at }) => at(0.5, () => c.setMany(true)),
    params: ({ s, c }) => <RipplePanel s={s} c={c} />,
    body: byLocale(
      <>
        <p>截面靠得越近，同样的误差造成的斜率变化越大，反光就跟着起伏。点数一多，曲面也更「重」，后面更难改。</p>
        <p>好的做法：用尽量少的截面表达形状，各截面的点数和阶数一致；多出来的测量数据留着做检查，不拿来建面。</p>
      </>,
      <>
        <p>The closer the sections, the bigger the change in slope from the same error, and the reflections ripple with it. More points also make the surface heavier and harder to edit later.</p>
        <p>Good practice: describe the shape with as few sections as you can, each with the same point count and degree. Keep the extra measurements for checking, not for building.</p>
      </>,
    ),
    task: { label: t("可以把测量误差调到 0，再看 9 条截面的斑马纹", "Set the measurement error to 0 and look at the stripes on 9 sections, if you like"), done: (s) => s.many && s.err === 0 },
    extra: ({ c }) => (
      <Predict
        question={t(`同一块面板，用 9 条带 ±${fmt(ERR)} mm 误差的截面放样，会比 3 条截面更好吗？`, `The same panel, lofted through 9 sections with errors of ±${fmt(ERR)} mm. Is it better than 3 sections?`)}
        options={byLocale(
          ["更好：截面越多越准", "斑马纹出现波纹：面要硬穿过每一条误差", "看不出区别"],
          ["Better: more sections, more accuracy", "Ripples in the zebra stripes: the surface has to pass through every error", "No visible difference"],
        )}
        answer={1}
        explain={t(
          "放样必须穿过每一条截面，误差不会被平均掉，只会变成波纹。少而干净的截面，面才光顺；多余的数据拿来检查偏差。",
          "A loft must pass through every section, so the errors aren't averaged out; they become ripples. Few, clean sections give a smooth surface; use the extra data to check the deviation.",
        )}
        onReveal={() => {
          c.setErr(ERR)
          c.setMany(true)
        }}
      />
    ),
    note: t(
      "要消掉截面之间的波纹，得减少截面，或建完后把曲面重建成更少的控制点；代价是曲面不再严格穿过每条截面。只重建每条截面本身，消不掉截面之间的起伏。",
      "To remove ripples between sections, use fewer sections, or rebuild the finished surface with fewer control points; the cost is that it no longer passes exactly through every section. Rebuilding each section on its own doesn't remove the waviness between them.",
    ),
    noteTitle: t("怎么消掉波纹", "Getting rid of ripples"),
  },
]

/** 思路卡: the order, how to ask an agent for this panel, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "定设计意图：面板投影 120 × 80 mm，四条边拱起，中心比四条边的拱再高 4 mm",
      "画曲线：两端截面、两条长边，加上中间截面和中线；端点、交点都接上",
      "看曲线的关系选命令：两个方向交叉，用网线（边界曲面），六条都用上",
      "改用放样时，长边没有曲线管着；截面按位置依次选、方向一致，少而干净",
      "建完看结构线和斑马纹，量中心高度和四个角",
    ],
    prompt:
      "建一块拱形面板曲面，只要曲面、不加厚。面板投影 120×80 mm，长边沿 X，原点在投影中心，Z 朝上。先画六条曲线，每条都是过三个点的光顺曲线：两端截面在 x = ±60 的平面里，从 (±60, −40, 0) 经 (±60, 0, 8) 到 (±60, 40, 0)；两条长边在 y = ±40 的平面里，从 (−60, ±40, 0) 经 (0, ±40, 6) 到 (60, ±40, 0)；中间截面在 x = 0 的平面里，从 (0, −40, 6) 经 (0, 0, 18) 到 (0, 40, 6)；中线在 y = 0 的平面里，从 (−60, 0, 8) 经 (0, 0, 18) 到 (60, 0, 8)。四个角和九个交点都要真正接上。用网线建面（两个方向的曲线一起用，有的软件叫边界曲面），不要只用四条边。把中心高度 18 做成参数。建完量一下中心点的高度和四个角的坐标，再看一眼斑马纹。",
    check: [
      "中心点是不是 18 mm 高：让它量出来。只用四条边建，中心只有 14，中间那 4 mm 就丢了",
      "两个方向的六条曲线是不是都用上了：只拿一个方向的三条去放样，另一个方向会被忽略，面不一定贴得住它们",
      "四个角、九个交点是不是真的接上：有缺口，边界不闭合，面建不出来",
      "结构线顺不顺：拧成麻花，先查截面的方向和起点是否一致；有没有哪个角的结构线挤成一点（退化点）",
      "斑马纹顺不顺：有波纹，先查是不是截面太多又带误差；该减少截面、统一点数和阶数，而不是再加截面",
    ],
  },
  {
    order: [
      "Settle the design intent: a panel 120 × 80 mm in plan, arched along all four edges, its center 4 mm higher than the edges' arches give",
      "Draw the curves: the two end sections, the two long edges, plus the middle section and the spine; ends and crossings all joined",
      "Pick the command from how the curves relate: crossing in two directions means a network (boundary surface), using all six",
      "A loft instead leaves the long edges unheld; pick its sections in turn by position, all one way, few and clean",
      "Check the structure lines and the zebra stripes, and measure the center height and the four corners",
    ],
    prompt:
      "Build an arched panel surface, a surface only, not thickened. The panel is 120×80 mm in plan, long side along X, origin at the center of the plan, Z up. First draw six curves, each a smooth curve through three points: the end sections in the planes x = ±60, from (±60, −40, 0) through (±60, 0, 8) to (±60, 40, 0); the two long edges in the planes y = ±40, from (−60, ±40, 0) through (0, ±40, 6) to (60, ±40, 0); the middle section in the plane x = 0, from (0, −40, 6) through (0, 0, 18) to (0, 40, 6); the spine in the plane y = 0, from (−60, 0, 8) through (0, 0, 18) to (60, 0, 8). The four corners and the nine crossings must really meet. Build the surface as a curve network (the curves in both directions together; some packages call it a boundary surface), not from the four edges alone. Make the center height 18 a parameter. When done, measure the center point's height and the four corners' coordinates, and take a look at the zebra stripes.",
    check: [
      "Is the center 18 mm high? Have it measured. Built from the four edges alone, the center is only 14: the middle 4 mm is lost",
      "Are all six curves in both directions used? Loft three curves one way and the other way is ignored, and the surface may not follow it",
      "Do the four corners and nine crossings really meet? With a gap, the boundary isn't closed and the surface can't be built",
      "Do the structure lines run smoothly? If the surface twists, check that the sections share one direction and start point; does any corner have its structure lines crowding into one point (a degenerate point)?",
      "Do the zebra stripes run smoothly? If they ripple, check for too many sections carrying errors; use fewer sections with the same point count and degree, rather than adding more",
    ],
  },
)

function chip(s: SfcState) {
  if (s.step <= STEP.crown) return FULL[s.method]
  if (s.step === STEP.match) return t(`曲线组 ${s.set + 1}`, `Curve set ${s.set + 1}`)
  if (s.step === STEP.edges) return FULL.edge
  if (s.step === STEP.order) return FULL.loft
  return t("斑马纹", "Zebra stripes")
}

const lesson: LessonDef<SfcState, SurfaceFromCurvesScene> = {
  id: "surface-from-curves",
  codes: ["5.2.1"],
  title: t("由曲线生成曲面", "Surfaces from curves"),
  create: (v, emit) => new SurfaceFromCurvesScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "先看曲线的关系再选命令：排开的截面用放样，截面加路径用扫掠，两个方向交叉用网线，围成一圈的边用边缘曲线",
      "命令只知道你给它的曲线：边缘曲线不管中间，单轨扫掠的截面处处一样",
      "边界要首尾相接、围成一圈；一条边缩成一个点，那里就是奇点",
      "放样的截面要顺序对、方向一致、少而干净，否则会折、会扭、会起波纹",
    ],
    [
      "Read how the curves relate before picking a command: spaced sections → loft, section plus path → sweep, curves crossing both ways → network, edges in a loop → edge curves",
      "A command only knows the curves you give it: edge curves ignores the middle, and a one-rail sweep keeps the same section everywhere",
      "Edges must meet end to end in a closed loop; shrink one to a point and that point is a singularity",
      "Loft sections need the right order, one direction, and few clean curves; otherwise the surface folds, twists or ripples",
    ],
  ),
  next: {
    to: "/learn/lesson/surface-matching",
    label: t("曲面连续性与匹配", "Surface continuity and matching"),
    text: t("面建好了，下一步让相邻的面接得光顺。", "With the surfaces built, the next step is making neighbours meet smoothly."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>
        <Layers />
        {chip(s)}
      </SceneChip>
      {s.step === STEP.crown && <SceneChip tone="primary">{t(`中间拱高 ${s.crown.toFixed(1)} mm`, `Crown ${s.crown.toFixed(1)} mm`)}</SceneChip>}
      {s.step === STEP.ripples && <SceneChip tone="primary">{s.many ? t("9 条截面", "9 sections") : t("3 条截面", "3 sections")}</SceneChip>}
    </div>
  ),
}

export default lesson
