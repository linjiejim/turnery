import { Shuffle, Palette } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import {
  CAP_MAX_STRETCH,
  CurvatureAnalysisScene,
  RANGES,
  RANGE,
  STEP,
  TAPER,
  BODY,
  capFails,
  hasLowDraft,
  hasUndercut,
  saturated,
  washedOut,
  type CurvState,
  type DevShape,
  type MapKind,
  type Probe,
  type Shape,
} from "./curvature-analysis.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.3.2 「曲率分析（高斯曲率、平均曲率）与拔模分析」: principal curvatures → Gaussian → mean → a hidden
 * dent → developable surfaces → draft analysis, played step by step (docs/specs/2026-11-30-lesson-playback.md).
 * Turned too far, the scene shows it: a normal pointing in reads a convex dome as concave, a colour range
 * too wide washes the dent out, a sphere pressed flat has to stretch its rim, and a parting line off the
 * widest line leaves an undercut.
 */
type Ctx = StepCtx<CurvState, CurvatureAnalysisScene>

const SHAPES: { value: Shape; label: string }[] = [
  { value: "dome", label: t("球面", "Dome") },
  { value: "saddle", label: t("马鞍面", "Saddle") },
  { value: "cylinder", label: t("圆柱面", "Cylinder") },
  { value: "cone", label: t("圆锥面", "Cone") },
]

function ShapeSwitch({ s, c }: Ctx) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("曲面", "Surface")}</span>
      <Segmented size="sm" aria-label={t("曲面", "Surface")} value={s.shape} onValueChange={(v: Shape) => c.setShape(v)} options={SHAPES} />
    </div>
  )
}

function MapSwitch({ s, c, shaded }: Ctx & { shaded?: boolean }) {
  const opts: { value: MapKind; label: string }[] = [
    ...(shaded ? [{ value: "shaded" as const, label: t("着色", "Shaded") }] : []),
    { value: "gauss", label: t("高斯曲率", "Gaussian") },
    { value: "mean", label: t("平均曲率", "Mean") },
  ]
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("显示", "Display")}</span>
      <Segmented size="sm" aria-label={t("显示", "Display")} value={s.map} onValueChange={(v: MapKind) => c.setMap(v)} options={opts} />
    </div>
  )
}

function NormalSwitch({ s, c }: Ctx) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("法向", "Normal")}</span>
      <Segmented
        size="sm"
        aria-label={t("法向", "Normal")}
        value={s.flip ? "in" : "out"}
        onValueChange={(v) => c.setFlip(v === "in")}
        options={[
          { value: "out", label: t("朝外", "Outward") },
          { value: "in", label: t("朝里", "Inward") },
        ]}
      />
    </div>
  )
}

function RangeSwitch({ s, c }: Ctx) {
  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-small font-medium">{t("色谱范围", "Colour range")}</span>
        <Segmented
          size="sm"
          aria-label={t("色谱范围", "Colour range")}
          value={String(s.range)}
          onValueChange={(v) => c.setRange(Number(v))}
          options={RANGES.map((r) => ({ value: String(r), label: `±1/${r}` }))}
        />
      </div>
      <p className="mt-1 text-caption text-muted-foreground">
        {t(
          "曲率到这么大就是色谱两端最深的颜色，单位 /mm；高斯曲率按它的平方。",
          "Curvature this large gets the deepest colour at either end, in /mm; Gaussian curvature uses its square.",
        )}
      </p>
    </div>
  )
}

function Scale({ map }: { map: MapKind }) {
  if (map === "shaded") return null
  const [neg, zero, pos] =
    map === "gauss"
      ? [t("负 · 马鞍", "Negative · saddle"), t("0 · 可展", "0 · developable"), t("正 · 穹顶", "Positive · dome")]
      : [t("负 · 凹", "Negative · concave"), "≈ 0", t("正 · 凸", "Positive · convex")]
  return (
    <div className="mt-3">
      <div className="h-2 rounded-xs bg-linear-to-r from-primary via-scene-good to-axis-x" />
      <div className="mt-1 flex justify-between text-caption text-muted-foreground">
        <span>{neg}</span>
        <span>{zero}</span>
        <span>{pos}</span>
      </div>
    </div>
  )
}

const kText = (k: number) => (Math.abs(k) < 1e-4 ? "0" : `${k < 0 ? "−" : ""}1/${Math.round(1 / Math.abs(k))}`)
const signText = (x: number, eps: number) => (x > eps ? "> 0" : x < -eps ? "< 0" : "= 0")

function ProbeReadout({ p }: { p: Probe | null }) {
  if (!p) return <p className="mt-3 text-small text-muted-foreground">{t("在面上点一下，看那一点的两条主截线。", "Click a point on the surface to see its two principal sections.")}</p>
  return (
    <div className="mt-3">
      <Readout label="k1" value={kText(p.k1)} unit="/mm" />
      <Readout label="k2" value={kText(p.k2)} unit="/mm" />
      <Readout label="K = k1·k2" value={signText(p.K, 2e-7)} tone="primary" />
      <Readout label="H" value={kText(p.H)} unit="/mm" />
    </div>
  )
}

const DEVS: { value: DevShape; label: string }[] = [
  { value: "cylinder", label: t("圆柱", "Cylinder") },
  { value: "cone", label: t("圆锥", "Cone") },
  { value: "sphere", label: t("球面", "Sphere") },
]

function DraftLegend() {
  const rows = [
    { cls: "bg-scene-good", text: t("拔模足够：随所在一侧的模具脱出", "Enough draft: releases with its mold half") },
    { cls: "bg-scene-modified", text: t("拔模不足：低于 1°", "Too little draft: under 1°") },
    { cls: "bg-axis-x", text: t("倒扣：反着开模方向倾斜", "Undercut: leans against the pull direction") },
  ]
  return (
    <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      {rows.map((r) => (
        <div key={r.cls} className="contents">
          <span className={`size-3 rounded-xs ${r.cls}`} />
          <span>{r.text}</span>
        </div>
      ))}
    </div>
  )
}

const STEPS: StepDef<CurvState, CurvatureAnalysisScene>[] = [
  {
    title: t("两个主曲率", "Two principal curvatures"),
    label: t("主曲率", "Principal"),
    say: t(
      "在曲面上一点沿不同方向切开，截线弯得不一样。最弯和最不弯的两个方向互相垂直，叫主方向，它们的曲率叫主曲率。圆柱上一条是圆弧，一条是直线；马鞍上两条朝相反两边弯。",
      "Cut a surface through a point in different directions, and the cuts bend by different amounts. The most and least curved directions are at right angles: they are the principal directions, and their curvatures the principal curvatures. On a cylinder one is an arc and the other a straight line; on a saddle the two bend opposite ways.",
    ),
    // The two sections appear as the cutting is described; 「马鞍」 comes near the end.
    show: ({ c, at }) => {
      at(0.22, () => c.probeAt(0.5, 0.5))
      at(0.84, () => c.showProbe("saddle"))
    },
    params: (ctx) => (
      <>
        <ShapeSwitch {...ctx} />
        <ProbeReadout p={ctx.s.probe} />
      </>
    ),
    body: byLocale(
      <>
        <p>在一点上，各个方向切出来的截线，曲率都夹在 k1 和 k2 之间：k1 最大，k2 最小。两条主截线总是互相垂直。</p>
        <p>曲率是半径的倒数，1/60 就是半径 60 mm 的弯，直线是 0。球面上每个方向弯得一样，k1 = k2，哪个方向都能算主方向。</p>
      </>,
      <>
        <p>At a point, the cut in every direction has a curvature between k1 and k2: k1 is the largest, k2 the smallest. The two principal sections are always at right angles.</p>
        <p>Curvature is one over the radius: 1/60 is a bend of radius 60 mm, and a straight line is 0. On a sphere every direction bends the same, k1 = k2, and any direction will do as a principal one.</p>
      </>,
    ),
    task: { label: t("可以自己在面上点几个点，换几种面，看两条主截线怎么转", "Click a few points on the surface and try other surfaces, if you like, and watch the two principal sections turn"), done: (s) => s.probed },
  },
  {
    title: t("高斯曲率：是什么形", "Gaussian curvature: what kind of shape"),
    label: t("高斯曲率", "Gaussian"),
    say: t(
      "两个主曲率相乘，就是高斯曲率。穹顶两个方向朝同一边弯，是正的；马鞍朝两边弯，是负的。圆柱看着是弯的，可沿轴线是直的，高斯曲率为 0。",
      "Multiply the two principal curvatures and you get the Gaussian curvature. A dome bends the same way in both directions: positive; a saddle bends both ways: negative. A cylinder looks curved, but it's straight along its axis, so its Gaussian curvature is 0.",
    ),
    show: ({ c, at }) => {
      at(0.47, () => c.showShape("saddle"))
      at(0.66, () => c.showShape("cylinder"))
    },
    params: (ctx) => (
      <>
        <ShapeSwitch {...ctx} />
        <Scale map={ctx.s.map} />
      </>
    ),
    body: byLocale(
      <>
        <p>高斯曲率 K = k1 × k2，单位是 1/mm²。它的正负和法向朝哪边无关：法向反过来，两个主曲率一起反号，乘积不变。所以它说明的是「什么形」：穹顶、马鞍，还是可展。</p>
        <p>圆柱、圆锥这类有一个方向是直的面，高斯曲率处处为 0，叫可展面。第 5 步再看它们为什么能摊平。</p>
      </>,
      <>
        <p>
          Gaussian curvature K = k1 × k2, in 1/mm². Its sign doesn't depend on which way the normal points: turn the normal round and both principal curvatures change sign, so the
          product stays the same. That's why it tells you what kind of shape it is: dome, saddle or developable.
        </p>
        <p>Surfaces straight in one direction, like cylinders and cones, have zero Gaussian curvature everywhere: they are developable. Step 5 shows why they can lie flat.</p>
      </>,
    ),
    task: { label: t("可以自己把四种面都切换一遍", "Switch through all four surfaces yourself, if you like"), done: (s) => s.seenShapes.length === 4 },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("圆柱面明明是弯的。它的高斯曲率是？", "A cylinder is clearly curved. What is its Gaussian curvature?")}
          options={byLocale(["正：它是凸的", "零：沿轴线方向是直的，k2 = 0", "负"], ["Positive: it's convex", "Zero: it is straight along the axis, so k2 = 0", "Negative"])}
          answer={1}
          explain={t(
            "高斯曲率是两个主曲率的乘积。圆柱沿轴线方向不弯，乘出来就是 0，整个面都是绿色。",
            "Gaussian curvature is the product of the two principal curvatures. Along its axis a cylinder doesn't bend, so the product is 0, and the whole surface is green.",
          )}
          onReveal={() => c.setShape("cylinder")}
        />
        <ProbeReadout p={s.probe} />
      </>
    ),
    note: t(
      "Rhino：曲率分析 CurvatureAnalysis，样式有高斯、平均、最小半径、最大半径。SOLIDWORKS：视图里的「曲率」显示。Fusion：曲率映射分析，类型含高斯。软件里平均曲率的正负取决于曲面法向朝哪边。",
      "Rhino: CurvatureAnalysis, with Gaussian, Mean, Min radius and Max radius styles. SOLIDWORKS: the Curvature display. Fusion: Curvature Map Analysis, including a Gaussian type. In software, the sign of mean curvature depends on which way the surface normal points.",
    ),
    noteTitle: t("各软件叫法", "What each package calls it"),
  },
  {
    title: t("平均曲率：弯多少、朝哪边", "Mean curvature: how much, and which way"),
    label: t("平均曲率", "Mean"),
    say: t(
      "平均曲率是两个主曲率的平均，看弯多少、朝哪边。它的正负跟着法向走：法向朝里，凸面就显成凹的。马鞍一正一负，平均接近 0，所以要和高斯曲率配着看。",
      "Mean curvature is the average of the two principal curvatures: how much it bends, and which way. Its sign follows the normal: with the normal pointing in, a convex surface reads as concave. A saddle's two cancel to about 0, so read it together with the Gaussian map.",
    ),
    // 「法向朝里」 flips the dome's colours; 「马鞍」 puts the normal back and shows the saddle.
    show: ({ c, at }) => {
      at(0.45, () => c.showFlip(true))
      at(0.65, () => {
        c.showFlip(false)
        c.showShape("saddle")
      })
    },
    params: (ctx) => (
      <>
        <ShapeSwitch {...ctx} />
        <NormalSwitch {...ctx} />
        <Scale map={ctx.s.map} />
        {ctx.s.flip &&
          (ctx.s.map === "mean" ? (
            <Hint tone="warning">
              {t(
                "法向朝里：平均曲率整片反了号，凸的显成了凹的。曲面本身没变，变的只是「朝哪边算凸」。看平均曲率之前，先确认法向朝外。",
                "Normal pointing in: the mean curvature has flipped sign everywhere, and convex reads as concave. The surface hasn't changed, only which side counts as convex. Before reading mean curvature, make sure the normal points out.",
              )}
            </Hint>
          ) : (
            <Hint>
              {t(
                "高斯曲率没变：两个主曲率一起反号，乘积不变。换回平均曲率看看。",
                "The Gaussian map hasn't changed: both principal curvatures change sign, and their product stays the same. Switch back to mean curvature and look.",
              )}
            </Hint>
          ))}
      </>
    ),
    body: byLocale(
      <>
        <p>平均曲率 H = (k1 + k2) / 2。这里按「向外凸为正」上色。高斯曲率看「是什么形」，平均曲率看「弯多少、朝哪边」：凸、凹，还是两边抵消。</p>
        <p>曲面的法向由它的参数方向决定，不一定朝外。法向朝里时，平均曲率的颜色整片反过来，高斯曲率不受影响。</p>
      </>,
      <>
        <p>
          Mean curvature H = (k1 + k2) / 2. Here it is coloured with convex as positive. Gaussian curvature tells you what kind of shape it is; mean curvature tells you how much it bends
          and which way: convex, concave, or cancelling out.
        </p>
        <p>A surface's normal comes from its parameter directions and doesn't have to point out. When it points in, the mean curvature map flips its colours everywhere; the Gaussian map stays the same.</p>
      </>,
    ),
    task: { label: t("可以用平均曲率看看马鞍面和圆柱面", "Look at the saddle and the cylinder in mean curvature, if you like"), done: (s) => s.seenMean.includes("saddle") && s.seenMean.includes("cylinder") },
    extra: (ctx) => (
      <>
        <Predict
          question={t("马鞍面中心的平均曲率是多少？", "What is the mean curvature at the centre of the saddle?")}
          options={byLocale(["很大的正值", "接近 0：两个方向一正一负，抵消了", "很大的负值"], ["Large and positive", "Close to 0: one direction is positive, the other negative, and they cancel", "Large and negative"])}
          answer={1}
          explain={t(
            "马鞍一个方向向上弯、一个方向向下弯，曲率一正一负。平均下来接近 0，可高斯曲率是负的。两种着色要配合着看。",
            "A saddle bends up one way and down the other, so its curvatures have opposite signs. They average to about 0, yet the Gaussian curvature is negative. Read the two maps together.",
          )}
          onReveal={() => {
            ctx.c.setMap("mean")
            ctx.c.setShape("saddle")
          }}
        />
        <MapSwitch {...ctx} />
        <ProbeReadout p={ctx.s.probe} />
      </>
    ),
  },
  {
    title: t("盲测：找出凹坑", "Blind test: find the dent"),
    label: t("找凹坑", "Find a dent"),
    say: t(
      "这块微凸的面板上，藏着一个 0.3 mm 深的浅凹，着色下几乎看不出来。换成平均曲率着色，色谱范围太宽时，它还是淡得看不见；范围收窄，它就显成一块颜色相反的斑。",
      "This gently domed panel hides a dent 0.3 mm deep, and in the shaded view you can hardly see it. Switch to mean curvature: with the colour range too wide, it still fades away; narrow the range, and it shows up as a patch of the opposite colour.",
    ),
    show: ({ c, at }) => {
      at(0.46, () => {
        c.setRange(RANGES[RANGES.length - 1])
        c.showMap("mean")
      })
      at(0.77, () => c.setRange(RANGE))
      at(0.9, () => c.reveal())
    },
    params: (ctx) => (
      <>
        <MapSwitch {...ctx} shaded />
        <RangeSwitch {...ctx} />
        <Scale map={ctx.s.map} />
        {washedOut(ctx.s) && (
          <Hint tone="warning">
            {t(
              "色谱范围太宽：凹坑的曲率变化只占色谱的一小段，颜色和周围差不多，看不出来。范围要按想找的东西来设。",
              "Colour range too wide: the dent's change of curvature covers only a sliver of the scale, so it's coloured much like the rest and you can't see it. Set the range for what you're looking for.",
            )}
          </Hint>
        )}
        {saturated(ctx.s) && (
          <Hint>
            {t(
              "范围很窄：面板本身的曲率已经到了色谱一头，颜色只分得出正负、分不出多少。面上细小的起伏，也会显成一块块颜色。",
              "A very narrow range: the panel's own curvature already reaches one end of the scale, so the colours only tell the sign, not how much. Any slight unevenness shows up as patches of colour too.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>平均曲率在凹坑处翻成负的（凹）；高斯曲率在凹坑中心是正的（碗形），周围一圈是负的，那是马鞍状的过渡。</p>
        <p>
          色谱两端对应多大的曲率，决定了颜色有多灵敏。这块面板本身约 1/600，凹坑中心约 −1/150。范围设到 ±1/10，两者都挤在色谱中间，颜色几乎一样；设到 ±1/2000，整块面板都到了色谱一头。范围如果按整块面上最大的曲率来定，一处小圆角或折线就能把它撑宽。
        </p>
        <p>检查外观件时，曲率着色和斑马纹要一起用。</p>
      </>,
      <>
        <p>Mean curvature turns negative (concave) in the dent; Gaussian curvature is positive at its centre (a bowl) and negative in a ring around it, the saddle-shaped transition.</p>
        <p>
          The curvature at the two ends of the scale decides how sensitive the colours are. The panel itself is about 1/600, the dent's centre about −1/150. With a range of ±1/10 both sit in
          the middle of the scale and look alike; at ±1/2000 the whole panel is already at one end. A range set by the largest curvature on the surface can be stretched wide by one small
          fillet or crease.
        </p>
        <p>On visible parts, use curvature maps and zebra stripes together.</p>
      </>,
    ),
    task: { label: t("可以换一块面板，先别看答案，自己在视图里点出凹坑", "Get a new panel, and click the dent in the view yourself before looking, if you like"), done: (s) => s.found },
    extra: ({ s, c }) => (
      <>
        <div className="mt-3 flex items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => c.newPanel()}>
            <Shuffle />
            {t("换一块面板", "New panel")}
          </Button>
          <Readout label={t("点了", "Clicks")} value={s.guesses.length} />
        </div>
        {s.found && (
          <Hint>
            {t(
              "找到了。浅凹在着色里只是一点点明暗变化，曲率着色却把它变成一块颜色反过来的斑。",
              "Found it. In the shaded view a shallow dent is a barely visible change in shading; a curvature map turns it into a patch of opposite colour.",
            )}
          </Hint>
        )}
        {!s.found && s.guesses.length > 0 && <Hint tone="warning">{t("不在这里。换成曲率着色再找。", "Not here. Switch to a curvature map and look again.")}</Hint>}
      </>
    ),
  },
  {
    title: t("可展面：能不能摊平", "Developable surfaces: can it lie flat?"),
    label: t("可展面", "Developable"),
    say: t(
      "高斯曲率处处为 0 的面叫可展面。圆柱、圆锥都是，能不拉伸地摊平。球面不行：硬压平，边缘要拉长约 9%，薄板会撕开或起皱。",
      "A surface with zero Gaussian curvature everywhere is developable. Cylinders and cones are, and they unroll flat without stretching. A sphere isn't: pressed flat, its rim must stretch about 9%, and thin sheet tears or wrinkles.",
    ),
    show: ({ c, at }) => {
      at(0.2, () => c.unrollTo("cylinder"))
      at(0.36, () => c.unrollTo("cone"))
      at(0.56, () => c.unrollTo("sphere"))
    },
    seconds: 11,
    params: ({ s, c }) => (
      <>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="text-small font-medium">{t("曲面", "Surface")}</span>
          <Segmented size="sm" aria-label={t("曲面", "Surface")} value={s.dev} onValueChange={(v: DevShape) => c.setDev(v)} options={DEVS} />
        </div>
        <ParamSlider className="mt-2 px-0" label={t("摊平", "Flatten")} unit="%" value={Math.round(s.unroll * 100)} min={0} max={100} step={5} onChange={(v) => c.setUnroll(v / 100)} />
        <Readout
          label={t("最大拉伸", "Largest stretch")}
          value={s.dev === "sphere" ? (CAP_MAX_STRETCH * s.unroll * 100).toFixed(1) : "0"}
          unit="%"
          tone={s.dev === "sphere" && s.unroll > 0.1 ? "warning" : "success"}
        />
        {capFails(s) && (
          <Hint tone="warning">
            {t(
              `摊不平：从中心量出去的距离保持不变，外圈就比球面上那一圈长，边缘得拉长 ${(CAP_MAX_STRETCH * 100).toFixed(1)}%。纸和薄板会撕开或起皱，只能靠冲压、加热拉伸这类让材料变形的办法。`,
              `It won't lie flat: keep the distances from the centre, and the outer circle is longer than the same circle on the sphere, so the rim has to stretch ${(CAP_MAX_STRETCH * 100).toFixed(1)}%. Paper and thin sheet tear or wrinkle; only pressing, or heating and stretching, makes the material change shape to fit.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>可展面能不拉伸地摊平；反过来，一张平板也能不拉伸地弯成它们。圆柱摊开是矩形，圆锥摊开是一段扇环。</p>
        <p>钣金卷圆和折弯、纸盒和平板包装、胶合板弯曲、贴膜和包覆，都靠这一点。高斯曲率不为 0 的面，摊平时一定要拉伸或压缩：钣金要冲压，薄膜要加热拉伸，布料要收省。</p>
        <p>这片球面半径 60 mm，从中心量出去 42 mm。球面越平，要拉的越少，但只要高斯曲率不为 0，就不会是 0。</p>
      </>,
      <>
        <p>A developable surface unrolls flat without stretching, and a flat sheet bends into it without stretching. A cylinder unrolls into a rectangle, a cone into a sector of a ring.</p>
        <p>
          Rolled and bent sheet metal, cardboard boxes and flat-pack, bent plywood, film wraps and coverings all rely on this. A surface with non-zero Gaussian curvature has to stretch or
          shrink to lie flat: sheet metal is pressed, film is heated and stretched, fabric gets darts.
        </p>
        <p>This piece of sphere has a radius of 60 mm and reaches 42 mm out from its centre. The flatter the sphere, the less it has to stretch, but as long as the Gaussian curvature isn't 0, it never gets to none.</p>
      </>,
    ),
    task: {
      label: t("可以自己拖「摊平」：把圆柱和圆锥拖到 100%，再试试球面", "Drag Flatten yourself, if you like: take the cylinder and the cone to 100%, then try the sphere"),
      done: (s) => s.unrolledCyl && s.unrolledCone && s.triedSphere,
    },
    extra: ({ c }) => (
      <Predict
        question={t("把这片球面摊平，会怎样？", "You flatten this piece of a sphere. What happens?")}
        options={byLocale(
          ["和圆柱一样平整摊开", "边缘要被拉长约 9%，纸或薄板会撕开、起皱", "中间被拉长，边缘不变"],
          ["It lies flat like the cylinder", "The rim has to stretch by about 9%; paper or thin sheet tears or wrinkles", "The middle stretches and the rim stays the same"],
        )}
        answer={1}
        explain={t(
          "保持从中心量出去的距离，摊平后的外圈比球面上的那一圈长，边缘就得被拉长。这片球面的边缘要拉长约 9%。",
          "Keep the distances measured out from the centre and the outer circle on the flat is longer than the same circle on the sphere, so the rim must stretch. For this piece, about 9%.",
        )}
        onReveal={() => c.playUnroll("sphere")}
      />
    ),
  },
  {
    title: t("拔模分析：同一张面，换个看法", "Draft analysis: the same surface, another view"),
    label: t("拔模分析", "Draft"),
    say: t(
      "拔模分析按开模方向，给每一点上色。分型线在底部时，最宽处以下往里收的一圈是倒扣。分型线移到最宽处，倒扣没了，竖直的侧面还缺拔模；给侧面加一点斜度，拔模才处处够。",
      "Draft analysis colours each point by the pull direction. With the parting line at the bottom, the band below the widest line tucks in: an undercut. Move the parting line up to the widest line and the undercut goes, but the vertical sides still lack draft; slope them a little, and there's enough draft everywhere.",
    ),
    show: ({ c, at }) => {
      at(0.5, () => c.partingTo(BODY.zw))
      at(0.8, () => c.taperTo(TAPER))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("分型线高度", "Parting line height")} value={s.parting} min={0} max={20} step={0.5} onChange={(v) => c.setParting(v)} />
        <ParamSlider
          className="px-0"
          label={t("侧面斜度（造型上加的拔模）", "Side slope (draft added to the styling)")}
          unit="°"
          value={s.taper}
          min={0}
          max={3}
          step={0.25}
          onChange={(v) => c.setTaper(v)}
        />
        <div className="mt-2">
          <Readout label={t("倒扣", "Undercut")} value={s.undercut.toFixed(1)} unit="%" tone={hasUndercut(s) ? "warning" : "success"} />
          <Readout label={t("拔模不足", "Too little draft")} value={s.lowDraft.toFixed(1)} unit="%" tone={hasLowDraft(s) ? "warning" : "success"} />
        </div>
        <DraftLegend />
        {hasUndercut(s) && (
          <Hint tone="warning">
            {s.parting < BODY.zw
              ? t(
                  `有倒扣：分型线在最宽处（${BODY.zw} mm）以下，最宽处往下往里收的那一圈也得随型腔往上脱，开模时会卡住。`,
                  `Undercut: the parting line is below the widest line (${BODY.zw} mm), so the band tucking in below the widest line also has to come out upward with the cavity, and it catches when the mold opens.`,
                )
              : t(
                  `有倒扣：分型线在最宽处（${BODY.zw} mm）以上，最宽处往上往里收的那一圈得随型芯往下脱，开模时会卡住。分型线放高了和放低了一样会坏。`,
                  `Undercut: the parting line is above the widest line (${BODY.zw} mm), so the band tucking in above it has to come out downward with the core, and it catches when the mold opens. Too high fails just like too low.`,
                )}
          </Hint>
        )}
        {!hasUndercut(s) && hasLowDraft(s) && (
          <Hint tone="warning">
            {t(
              "拔模不足：最宽处附近的侧面是竖直的，脱模时会和模具擦着走。要在造型上给侧面加一点斜度。",
              "Too little draft: near the widest line the sides are vertical, and they drag along the mold as it opens. The styling needs a little slope on the sides.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>曲率分析看形状，拔模分析看能不能脱模：按每一点的法向和开模方向的夹角上色。造型面上拔模角连续变化，分析结果是一片片区域，而不是一个个面。</p>
        <p>分型线以上的面随型腔往上脱，以下的随型芯往下脱。分型线比最宽处低，最宽处以下往里收的一圈成了倒扣；比它高，最宽处以上往里收的一圈也是倒扣。所以分型线要落在最宽处，最好落在上下两段斜面相交的折线上。</p>
      </>,
      <>
        <p>
          Curvature analysis checks the shape; draft analysis checks whether it will come out of the mold, colouring each point by the angle between its normal and the pull direction.
          On a styled surface the draft changes continuously, so the result is a set of regions rather than whole faces.
        </p>
        <p>
          Faces above the parting line come out upward with the cavity, those below downward with the core. With the parting line below the widest line, the band tucking in below it
          is an undercut; above it, the band tucking in above the widest line is one too. So the parting line belongs on the widest line, best on the crease where an upper and a lower
          sloped face meet.
        </p>
      </>,
    ),
    task: {
      label: t("可以自己从头来：把分型线和斜度拖回 0，再一步步去掉红色和橙色", "Start over yourself, if you like: drag the parting line and the slope back to 0, then clear the red and orange step by step"),
      done: (s) => s.cleanedDraft,
    },
    note: t(
      "这里按 1° 判断拔模是否足够。实际最小拔模角看材料、深度和表面纹理，以模具厂和材料商的建议为准。Rhino：拔模角度分析；SOLIDWORKS 和 Fusion：拔模分析。",
      "Here 1° counts as enough draft. The real minimum depends on the material, the depth and the surface texture; follow your molder's and material supplier's advice. Rhino: DraftAngleAnalysis; SOLIDWORKS and Fusion: Draft Analysis.",
    ),
    terms: ["draft"],
  },
]

/** 思路卡: the order, how to ask an agent for the housing and its analyses, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定开模方向和分型线：开模沿 Z，分型线放在侧面最宽的那条线上，这里离底面 8 mm",
      "画平面轮廓和侧面：侧面在最宽线上下各向里斜 1.5°，往上收成穹顶",
      "建完先做拔模分析：最小 1°，倒扣和拔模不足都要清掉",
      "再做曲率分析：先确认法向朝外；高斯曲率看是什么形，平均曲率看弯多少、朝哪边",
      "色谱范围按要看的那块面来设，找浅凹、缩痕这类颜色相反的斑",
      "要用整张平板或薄膜包上去的面，查高斯曲率是不是处处为 0",
    ],
    prompt:
      "建一个鼠标形外壳的外表面，只要外表面、不加厚。底面在上视基准面 XY 上，Z 朝上，开模方向沿 Z。平面轮廓中心在原点，是一个圆润的圆角矩形（超椭圆，指数约 2.6），最宽处长 120 mm（沿 X）、宽 76 mm（沿 Y）。侧面从底边往上逐渐外扩，离底面 8 mm 处最宽；以这条最宽线为界，上下两段侧面各向里斜 1.5°，在最宽线上交成一条折线，分型线就放在这条折线上。再往上收成穹顶，顶点高 29 mm，顶面光顺、没有凹坑。把最宽线高度 8 和侧面斜度 1.5° 做成参数。建完做拔模分析：开模方向 +Z，分型线以上随型腔向上、以下随型芯向下，最小拔模角 1°，报出倒扣和拔模不足各占侧面面积的多少。再用平均曲率和高斯曲率各看一遍顶面：先确认法向朝外，色谱范围按顶面自己的曲率来设，别让分型线处的折线把范围撑宽。",
    check: [
      "倒扣和拔模不足是不是都清掉了：让它报出面积，别只看截图。分型线要正好在 8 mm 的最宽线上，放低、放高，夹在中间的一圈都会成倒扣",
      "侧面是不是真的带了 1.5° 斜度：最宽线附近竖直的一圈，分型线放对了也还是拔模不足",
      "平均曲率着色里，凸的顶面是不是显成了凹的：是的话先查法向。平均曲率的正负跟着法向走，高斯曲率不受影响",
      "色谱范围合不合适：太宽，浅凹淡得和周围一样；太窄，整片都在色谱一头，只分得出正负",
      "找浅凹看平均曲率着色：着色视图里几乎看不出，拔模分析只看倾斜，对浅凹也不敏感",
      "高斯曲率怎么读：穹顶为正，马鞍为负，圆柱、圆锥看着弯却是 0。要整张贴膜或钣金包上去的面，处处为 0 才能不拉伸地贴上，不为 0 的地方会起皱、变薄",
    ],
  },
  {
    order: [
      "Settle the pull direction and the parting line first: the mold opens along Z, and the parting line goes on the sides' widest line, here 8 mm above the bottom",
      "Draw the plan outline and the sides: the sides lean in by 1.5° above and below the widest line, and close into a dome on top",
      "Once built, run a draft analysis first: minimum 1°, and clear every undercut and every patch short of draft",
      "Then a curvature analysis: make sure the normal points out; Gaussian curvature tells the kind of shape, mean curvature how much and which way it bends",
      "Set the colour range for the face you're looking at, and look for patches of the opposite colour: shallow dents, sink marks",
      "For a face to be covered by one flat sheet or film, check that its Gaussian curvature is 0 everywhere",
    ],
    prompt:
      "Build the outer surface of a mouse-shaped housing, the outer surface only, not thickened. The bottom sits on the Top plane XY, Z up, and the mold opens along Z. The plan outline is centred on the origin, a soft rounded rectangle (a superellipse, exponent about 2.6), 120 mm long (along X) and 76 mm wide (along Y) at its widest. The sides flare out gradually from the bottom edge and are widest 8 mm above the bottom; above and below that widest line the sides each lean in by 1.5°, meeting in a crease on the widest line, and the parting line goes on that crease. Above it, close into a dome with its top 29 mm high, smooth and without dents. Make the widest line's height 8 and the side slope 1.5° parameters. When done, run a draft analysis: pull direction +Z, faces above the parting line releasing upward with the cavity and those below downward with the core, minimum draft 1°, and report what share of the side area is undercut and what share is short of draft. Then look at the top in mean and in Gaussian curvature: make sure the normal points out first, and set the colour range by the top's own curvature, so the crease at the parting line doesn't stretch it wide.",
    check: [
      "Are the undercut and the low draft all gone? Have it report the areas, don't go by a screenshot. The parting line must sit right on the widest line at 8 mm: too low or too high, the band in between becomes an undercut",
      "Do the sides really have the 1.5° slope? A vertical band near the widest line is short of draft even with the parting line in the right place",
      "In the mean curvature map, does the convex top read as concave? Then check the normal first: the sign of mean curvature follows the normal; Gaussian curvature doesn't",
      "Is the colour range right? Too wide, and a shallow dent looks like the rest; too narrow, and the whole face sits at one end of the scale, showing only the sign",
      "Look for shallow dents in a mean curvature map: they hardly show in the shaded view, and a draft analysis only looks at slope and barely notices them",
      "How to read Gaussian curvature: a dome is positive, a saddle negative, and cylinders and cones look curved but are 0. A face to be wrapped in one piece of film or sheet metal needs 0 everywhere to go on without stretching; where it isn't, the material wrinkles or thins",
    ],
  },
)

function overlayMap(s: CurvState) {
  if (s.map === "gauss") return t("高斯曲率", "Gaussian curvature")
  if (s.map === "mean") return t("平均曲率", "Mean curvature")
  return t("着色", "Shaded")
}

const lesson: LessonDef<CurvState, CurvatureAnalysisScene> = {
  id: "curvature-analysis",
  codes: ["5.3.2"],
  title: t("曲率分析与拔模分析", "Curvature analysis and draft analysis"),
  create: (v, emit) => new CurvatureAnalysisScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "k1、k2 是一点上最弯和最不弯的两个方向；高斯 K = k1·k2 看形状类型，平均 H = (k1 + k2) / 2 看弯多少、朝哪边，正负跟着法向走",
      "K > 0 是穹顶，K < 0 是马鞍，K = 0 可展：能由平板不拉伸地弯成",
      "曲率着色能找出肉眼看不出的浅凹，色谱范围要按要找的东西来设；拔模分析按开模方向上色，分型线放在最宽处，侧面要留斜度",
    ],
    [
      "k1 and k2 are the most and least curved directions at a point; Gaussian K = k1·k2 tells the kind of shape, mean H = (k1 + k2) / 2 how much and which way it bends, its sign following the normal",
      "K > 0 is a dome, K < 0 a saddle, K = 0 developable: it bends from a flat sheet without stretching",
      "Curvature maps find dents your eye misses, with a colour range set for what you're looking for; draft analysis colours by the pull direction: put the parting line at the widest line and give the sides some slope",
    ],
  ),
  next: {
    to: "/learn/lesson/draft-analysis",
    label: t("注塑：拔模与分型线", "Injection molding: draft and parting lines"),
    text: t("在一个注塑盖子上，看拔模、分型线、倒扣和滑块怎么配合。", "See how draft, parting lines, undercuts and slides work together on a molded cover."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>
        <Palette />
        {s.step <= STEP.dent ? overlayMap(s) : s.step === STEP.dev ? t("拉伸量", "Stretch") : t("拔模分析 · 最小 1°", "Draft analysis · min 1°")}
      </SceneChip>
      {s.step <= STEP.mean && <SceneChip tone="primary">{SHAPES.find((x) => x.value === s.shape)?.label}</SceneChip>}
      {s.step === STEP.dent && s.map !== "shaded" && <SceneChip>{`±1/${s.range}`}</SceneChip>}
    </div>
  ),
}

export default lesson
