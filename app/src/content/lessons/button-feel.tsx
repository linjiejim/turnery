import { Play } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { CourseLink } from "@/components/text-link"
import type { Idea } from "@/components/play/idea-card"
import { domeCurve, F1_RANGE, noClick, SNAP_RANGE, staysDown, type Curve } from "./button-feel.dome"
import { ButtonFeelScene, SAMPLES, type DomeState } from "./button-feel.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.2.3 「按键手感：力–行程曲线」: press a rubber dome → read F1 / F2 → the snap ratio → tune the web's
 * thickness and angle → too snappy and it sticks. Played step by step (docs/dev/lesson-authoring.md):
 * each step presses the key or changes its web, and the curve draws itself. What goes wrong is drawn over
 * the key: a web that leaves it down (bistable), one with no click, and a feel outside the usual ranges.
 */

const curveOf = (s: DomeState) => domeCurve({ t: s.thick, angle: s.angle })
const pct = (x: number) => `${Math.round(x * 100)}%`
const inSnap = (c: Curve) => c.snap >= SNAP_RANGE[0] && c.snap <= SNAP_RANGE[1]
const inF1 = (c: Curve) => c.F1 >= F1_RANGE[0] && c.F1 <= F1_RANGE[1]
/** The force on the key now: on the press curve, or on the return curve once it has bottomed. */
const forceNow = (s: DomeState, c: Curve) => ((s.bottomed && !s.dragging) || s.stuck ? c.ret(Math.min(s.travel, c.contact)) : c.press(s.travel))

function PressButton({ c }: { c: ButtonFeelScene }) {
  return (
    <Button size="sm" variant="secondary" className="mt-3" onClick={() => c.pressOnce()}>
      <Play />
      {t("按一次看看", "Press it once")}
    </Button>
  )
}

function Values({ s }: { s: DomeState }) {
  const c = curveOf(s)
  return (
    <div className="mt-3">
      <Readout label="F1" value={c.F1.toFixed(0)} unit="gf" tone={s.step >= 3 ? (inF1(c) ? "success" : "warning") : undefined} />
      <Readout label="F2" value={c.F2.toFixed(0)} unit="gf" />
      {s.step >= 2 && <Readout label={t("咔嗒比", "Snap ratio")} value={pct(c.snap)} tone={inSnap(c) ? "success" : "warning"} />}
    </div>
  )
}

/** The web's sliders: thickness, and from the structure step on the angle too. */
function WebSliders({ s, c, angle }: { s: DomeState; c: ButtonFeelScene; angle?: boolean }) {
  return (
    <>
      <ParamSlider className="mt-2 px-0" label={t("裙边壁厚", "Web thickness")} value={s.thick} min={0.3} max={0.9} step={0.05} onChange={(v) => c.setThick(v)} />
      {angle && <ParamSlider className="px-0" label={t("裙边角度", "Web angle")} unit="°" value={s.angle} min={30} max={55} onChange={(v) => c.setAngle(v)} />}
    </>
  )
}

/** Why this web fails, or what's off about its feel, and which way to turn it. */
function Verdict({ s }: { s: DomeState }) {
  const c = curveOf(s)
  const angle = s.step >= 3
  if (s.stuck || staysDown(c))
    return (
      <Hint tone="warning">
        {t(
          "失败：过峰后的力掉到了零以下，回程曲线也碰到了零，松手后按键停在下面回不来，这叫双稳态。加厚裙边或放缓角度，让回程曲线一直在零以上。",
          "Failed: past the peak the force falls below zero, and the return curve reaches zero too, so the key stays down when you let go: it's bistable. Thicken the web or ease the angle until the return curve stays above zero.",
        )}
      </Hint>
    )
  if (noClick(c))
    return (
      <Hint tone="warning">
        {t(
          "失败：力一路升到接触点，没有下降段，也就没有咔嗒，手指感觉不到什么时候按到了。减薄裙边或加大角度。",
          "Failed: the force keeps rising all the way to the contact, with no drop, so there's no click and the finger can't feel when the key has gone down. Thin the web or steepen it.",
        )}
      </Hint>
    )
  const lines: string[] = []
  if (c.snap < SNAP_RANGE[0])
    lines.push(
      angle
        ? t("咔嗒比低于 40%–60%：过峰后力掉得少，按着发闷。减薄裙边或加大角度。", "Snap ratio under 40–60%: the force drops little after the peak, and it feels mushy. Thin the web or steepen it.")
        : t("咔嗒比低于 40%–60%：过峰后力掉得少，按着发闷。把裙边减薄。", "Snap ratio under 40–60%: the force drops little after the peak, and it feels mushy. Thin the web."),
    )
  if (c.snap > SNAP_RANGE[1])
    lines.push(
      angle
        ? t("咔嗒比高于 40%–60%：咔嗒更脆，寿命更短，离卡住也更近。加厚裙边或放缓角度。", "Snap ratio over 40–60%: a crisper click, but a shorter life, and closer to sticking. Thicken the web or ease the angle.")
        : t("咔嗒比高于 40%–60%：咔嗒更脆，寿命更短，离卡住也更近。把裙边加厚。", "Snap ratio over 40–60%: a crisper click, but a shorter life, and closer to sticking. Thicken the web."),
    )
  if (angle && c.F1 > F1_RANGE[1]) lines.push(t("F1 高于目标 120–160 gf：按着偏重。减薄裙边或放缓角度。", "F1 over the 120–160 gf target: the key feels heavy. Thin the web or ease the angle."))
  if (angle && c.F1 < F1_RANGE[0]) lines.push(t("F1 低于目标 120–160 gf：按着偏轻。加厚裙边或加大角度。", "F1 under the 120–160 gf target: the key feels light. Thicken the web or steepen it."))
  if (!lines.length) return null
  return (
    <Hint tone="warning">
      {lines.map((l) => (
        <span key={l} className="block">
          {l}
        </span>
      ))}
    </Hint>
  )
}

// ------------------------------------------------------------------ the chart

const W = 300
const H = 206
const L = 34
const R = W - 10
const T = 24
const B = H - 30
const XMAX = 2
const YMAX = 300
const px = (w: number) => L + (w / XMAX) * (R - L)
const py = (f: number) => B - (Math.max(-30, Math.min(YMAX, f)) / YMAX) * (B - T)

function path(pts: [number, number][]) {
  return pts.length > 1 ? `M${pts.map(([x, y]) => `${px(x).toFixed(1)},${py(y).toFixed(1)}`).join(" L")}` : ""
}

/** Recorded samples as runs of visited points (a gap where a sample wasn't visited). */
function runs(arr: number[], c: Curve) {
  const out: [number, number][][] = []
  let cur: [number, number][] = []
  arr.forEach((f, k) => {
    if (Number.isNaN(f)) {
      if (cur.length) out.push(cur)
      cur = []
    } else cur.push([(k / SAMPLES) * c.end, f])
  })
  if (cur.length) out.push(cur)
  return out
}

function ForceChart({ s }: { s: DomeState }) {
  const c = curveOf(s)
  const theory: [number, number][] = []
  for (let w = 0; w <= c.end + 1e-6; w += c.end / 80) theory.push([w, c.press(w)])
  const ret: [number, number][] = []
  for (let w = 0; w <= c.contact + 1e-6; w += c.contact / 60) ret.push([w, c.ret(w)])
  const showTheory = s.step >= 1
  const now = (s.bottomed && !s.dragging) || s.stuck ? c.ret(Math.min(s.travel, c.contact)) : c.press(s.travel)
  const marks = s.step >= 1
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full text-foreground" aria-label={t("力–行程曲线", "Force–travel curve")}>
      {s.step === 3 && (
        <g className="text-success">
          <rect x={L} y={py(F1_RANGE[1])} width={R - L} height={py(F1_RANGE[0]) - py(F1_RANGE[1])} fill="currentColor" fillOpacity={0.12} />
          <text x={R - 4} y={py(F1_RANGE[1]) - 3} textAnchor="end" fill="currentColor" className="text-caption">
            {t("F1 目标", "F1 target")}
          </text>
        </g>
      )}
      {[0, 100, 200, 300].map((f) => (
        <g key={f} className="text-muted-foreground">
          <line x1={L} x2={R} y1={py(f)} y2={py(f)} stroke="currentColor" strokeOpacity={f === 0 ? 0.5 : 0.12} />
          <text x={L - 4} y={py(f) + 4} textAnchor="end" fill="currentColor" className="text-caption tabular">
            {f}
          </text>
        </g>
      ))}
      {[0, 0.5, 1, 1.5, 2].map((w) => (
        <text key={w} x={px(w)} y={B + 15} textAnchor="middle" fill="currentColor" className="text-caption tabular text-muted-foreground">
          {w}
        </text>
      ))}
      <text x={R} y={B + 28} textAnchor="end" fill="currentColor" className="text-caption text-muted-foreground">
        {t("行程 mm", "Travel, mm")}
      </text>
      <text x={L - 30} y={T - 12} fill="currentColor" className="text-caption text-muted-foreground">
        {t("力 gf", "Force, gf")}
      </text>
      {showTheory && (
        <g className="text-muted-foreground">
          <path d={path(theory)} fill="none" stroke="currentColor" strokeOpacity={0.45} strokeDasharray="3 3" />
          <path d={path(ret)} fill="none" stroke="currentColor" strokeOpacity={0.3} strokeDasharray="2 3" />
        </g>
      )}
      {marks && (
        <g className="text-muted-foreground">
          <line x1={px(c.contact)} x2={px(c.contact)} y1={T} y2={B} stroke="currentColor" strokeOpacity={0.5} strokeDasharray="2 2" />
          <text x={px(c.contact) + 3} y={T + 10} fill="currentColor" className="text-caption">
            {t("接触", "Contact")}
          </text>
        </g>
      )}
      {runs(s.down, c).map((r, i) => (
        <path key={`d${i}`} d={path(r)} fill="none" className="text-primary" stroke="currentColor" strokeWidth={2} />
      ))}
      {runs(s.up, c).map((r, i) => (
        <path key={`u${i}`} d={path(r)} fill="none" className="text-foreground" stroke="currentColor" strokeOpacity={0.6} strokeWidth={1.5} />
      ))}
      {marks && (
        <g className="text-foreground">
          <circle cx={px(c.S1)} cy={py(c.F1)} r={3.5} fill="currentColor" />
          <text x={px(c.S1)} y={py(c.F1) - 7} textAnchor="middle" fill="currentColor" className="text-caption font-medium tabular">
            F1 {c.F1.toFixed(0)}
          </text>
          <circle cx={px(c.contact)} cy={py(c.F2)} r={3.5} fill="currentColor" />
          <text x={px(c.contact) - 5} y={py(c.F2) + (c.F2 < 40 ? -8 : 14)} textAnchor="end" fill="currentColor" className="text-caption font-medium tabular">
            F2 {c.F2.toFixed(0)}
          </text>
        </g>
      )}
      <circle cx={px(s.travel)} cy={py(now)} r={4.5} className="text-primary" fill="currentColor" stroke="var(--background)" strokeWidth={1.5} />
    </svg>
  )
}

function Panel({ s, className }: { s: DomeState; className: string }) {
  const c = curveOf(s)
  return (
    <div className={className}>
      <div className="mb-1 flex items-baseline justify-between text-small">
        <span className="font-medium">{t("力–行程曲线", "Force–travel curve")}</span>
        <span className="text-caption text-muted-foreground">{t("实线：这次按下 · 细线：回弹", "Solid: this press · thin: return")}</span>
      </div>
      <ForceChart s={s} />
      {s.step >= 2 && (
        <div className={cn("mt-1 text-small", inSnap(c) ? "text-success" : "text-warning")}>
          {t("咔嗒比", "Snap ratio")} (F1 − F2) / F1 = {pct(c.snap)}
          {staysDown(c) && <span className="text-destructive">{t(" · 回不来", " · won't return")}</span>}
        </div>
      )}
    </div>
  )
}

/** A narrow screen has no room for the curve over the view: it heads 「调一调」 instead. */
function NarrowChart({ s }: { s: DomeState }) {
  return <Panel s={s} className="mt-2 rounded-md bg-sunken p-3 lg:hidden" />
}

/** Over the view: the curve on a wide screen; on a narrow one just the numbers (the curve is in 「调一调」). */
function Overlay({ s }: { s: DomeState }) {
  const c = curveOf(s)
  const fail = s.stuck || staysDown(c) || noClick(c)
  return (
    <div className="pointer-events-none absolute left-3 top-3 space-y-2">
      <div className="flex gap-2 max-lg:hidden">
        <SceneChip>{t("硅胶按键 · 剖开一半", "Silicone key · cut in half")}</SceneChip>
        <SceneChip>{t("简化模型", "Simplified model")}</SceneChip>
      </div>
      <Panel s={s} className="w-[20rem] rounded-lg border bg-popover p-3 shadow-popover max-lg:hidden" />
      <SceneChip className={cn("tabular lg:hidden", fail ? "text-destructive" : s.step >= 2 && !inSnap(c) && "text-warning")}>
        F1 {c.F1.toFixed(0)} · F2 {c.F2.toFixed(0)} gf{s.step >= 2 && <> · {t("咔嗒比", "snap")} {pct(c.snap)}</>}
      </SceneChip>
    </div>
  )
}

/** Steps 1–2's 调一调: move the key yourself (as a test machine would) and, from step 2, read the force where it is. */
function TravelParams({ s, c, read }: { s: DomeState; c: ButtonFeelScene; read?: boolean }) {
  const cv = curveOf(s)
  const w = s.travel
  const where =
    w >= cv.contact - 1e-3
      ? t("接通了：这一点的力就是 F2。再往下是在压实心橡胶，力陡升。", "Contact: the force here is F2. Further down you're squeezing solid rubber, and the force climbs steeply.")
      : Math.abs(w - cv.S1) < 0.06
        ? t("峰值 F1：再往下，裙边就失稳了。", "The F1 peak: any further and the web buckles.")
        : w > cv.S1
          ? t("下降段：测试机控制位移，能停在这里；手指压着的力基本不变，停不住，会一下落到接触点。", "The falling part: a test machine controls travel and can stop here; a finger pushes with about the same force, can't stop, and drops to the contact.")
          : t("上升段：越往下压，力越大。", "The rising part: the further down, the more force.")
  return (
    <>
      <NarrowChart s={s} />
      <ParamSlider className="mt-2 px-0" label={t("行程", "Travel")} value={Math.round(w * 100) / 100} min={0} max={Math.floor(cv.end * 100) / 100} step={0.01} onChange={(v) => c.moveTo(v)} />
      <div className="mt-2">
        <Readout label={t("这一点的力", "Force here")} value={forceNow(s, cv).toFixed(0)} unit="gf" tone="primary" />
      </div>
      {read && (
        <>
          <Values s={s} />
          <Hint>{where}</Hint>
        </>
      )}
    </>
  )
}

const STEPS: StepDef<DomeState, ButtonFeelScene>[] = [
  {
    title: t("按下去，画出曲线", "Press it and draw the curve"),
    label: t("力–行程", "Force–travel"),
    say: t(
      "硅胶按键剖开一半看：按键架在一圈锥形裙边上，底下是导电碳粒和板上的触点。把它匀速压到底再松开，每一点的力连起来，就是力–行程曲线。",
      "A silicone key, cut in half: the key sits on a conical skirt, the web, with a carbon pill under it and contacts on the board. Press it steadily to the bottom and let go: the force at every point, joined up, is the force–travel curve.",
    ),
    // 「匀速压到底」 comes a little past halfway.
    show: ({ c, at }) => at(0.55, () => c.demoPress()),
    params: ({ s, c }) => <TravelParams s={s} c={c} />,
    body: byLocale(
      <>
        <p>遥控器、计算器上的硅胶按键都是这种结构。视图里灰色是硅胶，蓝色是裙边的剖面，按键下面黑色的是碳粒。</p>
        <p>曲线的横轴是行程，按下去多少毫米；纵轴是力，常用 gf（克力）做单位，1 gf 约 0.0098 N。</p>
      </>,
      <>
        <p>The silicone keys on remote controls and calculators are built like this. In the view, gray is silicone, blue is the web's section, and the black disc under the key is the carbon pill.</p>
        <p>The curve's horizontal axis is travel, how many millimeters the key has gone down; the vertical axis is force, usually in gf (gram-force), where 1 gf is about 0.0098 N.</p>
      </>,
    ),
    task: { label: t("自己拖住按键上的圆点，按到底再松开", "Drag the dot on the key down yourself, all the way, then let go"), done: (s) => s.pressedOnce && s.releasedOnce },
  },
  {
    title: t("读曲线：F1 和 F2", "Reading the curve: F1 and F2"),
    label: t("F1 和 F2", "F1 and F2"),
    say: t(
      "力先升到峰值 F1，然后裙边失稳，力反而往下掉。碳粒碰到触点时的力叫 F2。松手走下面那条回程线，弹回来的力比按下时小。",
      "The force rises to a peak, F1; then the web buckles, and the force actually falls. The force when the pill touches the contacts is F2. Let go, and the key comes back along the lower return curve, pushing with less force than it took.",
    ),
    // Up to the peak as F1 is named, slowly down the falling part to the contact (F2), let go at 「松手」.
    show: ({ c, at }) => {
      at(0.04, () => c.pressTo(c.curve.S1, 1200))
      at(0.27, () => c.pressTo(c.curve.contact + 0.02, 2400))
      at(0.62, () => c.letGo())
    },
    params: ({ s, c }) => <TravelParams s={s} c={c} read />,
    body: byLocale(
      <>
        <p>F1 叫动作力，F2 叫接触力。接触点在峰值之后：先咔嗒，后接通。碰到触点以后再压，就是在压实心的橡胶，力陡升，这是曲线最右边那段。</p>
        <p>回程线在下面，是因为橡胶有滞后：按下时存进去的能量，有一部分变成热散掉了，弹回来的力就小一些。</p>
      </>,
      <>
        <p>
          F1 is the actuation force and F2 the contact force. The contact comes after the peak: click first, then the circuit closes. Press on past the contact and you're squeezing solid rubber, so the force
          climbs steeply: that's the right-hand end of the curve.
        </p>
        <p>The return curve runs lower because rubber has hysteresis: part of the energy stored on the way down is lost as heat, so it pushes back with less force.</p>
      </>,
    ),
    task: { label: t("把按键停在 F1 峰值附近", "Stop the key near the F1 peak"), done: (s) => s.stoppedAtPeak },
    extra: ({ c }) => (
      <Predict
        question={t("手指按下去，哪一刻感到「咔嗒」？", "As a finger presses, when does it feel the “click”?")}
        options={byLocale(
          ["刚碰到按键时", "力过了 F1、开始变小的那一刻", "碳粒碰到触点时"],
          ["When it first touches the key", "When the force passes F1 and starts to fall", "When the pill touches the contacts"],
        )}
        answer={1}
        explain={t(
          "手指施加的力大致不变。过了 F1，裙边的反力越来越小，手指一下子落到底：这一下就是「咔嗒」。测试机控制的是位移，所以能把下降段画出来；手指做不到。",
          "A finger pushes with roughly constant force. Past F1 the web pushes back less and less, so the finger drops straight through to the bottom: that is the click. A test machine controls travel, so it can trace the falling part; a finger can't.",
        )}
        onReveal={() => c.pressOnce()}
      />
    ),
  },
  {
    title: t("咔嗒比", "Snap ratio"),
    label: t("咔嗒比", "Snap ratio"),
    say: t(
      "咔嗒比是过峰后力掉下的比例：F1 减 F2，再除以 F1。这个按键裙边太厚，只有 20%，按着发闷。壁厚减到 0.6 mm，回到 50% 左右，在常用的 40% 到 60% 之间。",
      "The snap ratio is how much the force drops after the peak: F1 minus F2, over F1. This key's web is too thick: only 20%, and it feels mushy. Thin the wall to 0.6 mm and it's back near 50%, inside the usual 40 to 60%.",
    ),
    // Press the thick one as 「只有 20%」 is said, thin it at 「壁厚减到」, press again for 「回到 50%」.
    show: ({ c, at }) => {
      at(0.36, () => c.demoPress())
      at(0.6, () => c.shapeTo({ thick: 0.6 }))
      at(0.68, () => c.demoPress())
    },
    params: ({ s, c }) => (
      <>
        <NarrowChart s={s} />
        <WebSliders s={s} c={c} />
        <Values s={s} />
        <Verdict s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>金属弹片厂商 Snaptron 把它叫触感比，算法一样：0 表示力一路上升，没有咔嗒；100% 表示按下去不用力也能停住。</p>
        <p>40%–60% 是硅胶按键设计指南里的经验值（Diamond HMI）。低于这个范围手感发闷，但寿命更长；高于它咔嗒更脆，寿命更短。</p>
      </>,
      <>
        <p>Snaptron, a metal dome maker, calls it the tactile ratio and computes it the same way: 0 means the force keeps rising, with no click; 100% means the key stays down with no force at all.</p>
        <p>40–60% is a rule of thumb from silicone keypad design guides (Diamond HMI). Below it the feel goes mushy, though the key lasts longer; above it the click is crisper and the life shorter.</p>
      </>,
    ),
    task: { label: t("找一个让咔嗒比超过 60% 的壁厚", "Find a thickness that puts the snap ratio over 60%"), done: (s) => curveOf(s).snap > SNAP_RANGE[1] },
    extra: ({ c }) => <PressButton c={c} />,
  },
  {
    title: t("用结构调手感", "Tuning the feel with the structure"),
    label: t("裙边结构", "The web"),
    say: t(
      "裙边越厚、越陡，F1 越大。这个按键又重又脆：先把角度放缓，它变轻了，可还是太脆；再把裙边加厚一点，F1 回到 140 克力左右，咔嗒比约 50%。",
      "A thicker or steeper web gives a higher F1. This key is heavy and too snappy: ease the angle and it gets lighter, but it's still too snappy; thicken the web a little, and F1 is back near 140 gf with a snap ratio of about 50%.",
    ),
    // Press the heavy one at 「又重又脆」, ease the angle at 「先把角度放缓」, thicken at 「再把裙边加厚」, press the result.
    show: ({ c, at }) => {
      at(0.17, () => c.demoPress())
      at(0.35, () => c.shapeTo({ angle: 40 }))
      at(0.58, () => c.shapeTo({ thick: 0.6 }))
      at(0.7, () => c.demoPress())
    },
    params: ({ s, c }) => (
      <>
        <NarrowChart s={s} />
        <WebSliders s={s} c={c} angle />
        <Values s={s} />
        <Verdict s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>裙边越厚、角度越陡，F1 越大，这是硅胶按键厂商设计指南里的共识（比如 Silicone Technology）。Silicone Dynamics 建议一般消费类按键用约 130 gf、咔嗒比约 50%；这里的目标 120–160 gf 就是围着它定的经验范围。</p>
        <p>壁厚和角度都会同时改变轻重和咔嗒比：加厚让它变重、变闷，变陡让它变重、变脆。所以要两个一起调。</p>
      </>,
      <>
        <p>
          A thicker or steeper web gives a higher F1: silicone keypad makers' design guides agree on that (Silicone Technology's, for one). Silicone Dynamics suggests about 130 gf with a snap ratio of about 50% for
          most consumer keys; the 120–160 gf target here is a rule-of-thumb band around it.
        </p>
        <p>Thickness and angle each change both the force and the snap: thicker makes it heavier and mushier, steeper makes it heavier and snappier. So tune them together.</p>
      </>,
    ),
    task: { label: t("自己调一组进目标：F1 120–160 gf，咔嗒比 40%–60%", "Tune one into the target yourself: F1 at 120–160 gf, snap ratio 40–60%"), done: (s) => s.tuned },
    extra: ({ c }) => <PressButton c={c} />,
    note: t(
      "曲线来自一个简化模型：把裙边当成会失稳的斜撑，再加上随壁厚变化的弯曲刚度。它能画出真实曲线的形状和趋势，数值只是示意；真实按键要靠打样和测试机定。",
      "The curve comes from a simplified model: the web is treated as a strut pair that snaps through, plus a bending stiffness that grows with thickness. It reproduces the shape and the trends of a real curve, but the numbers are illustrative; real keys are settled by sampling and testing.",
    ),
    noteTitle: t("关于模型", "About the model"),
  },
  {
    title: t("太脆会卡住", "Too snappy and it sticks"),
    label: t("双稳态", "Bistable"),
    say: t(
      "咔嗒比不是越高越好。裙边太薄、太陡，过峰后的力会掉到零以下，松手后按键停在下面，弹不回来。加厚裙边、放缓角度，回程力回到零以上，它就能弹回来。",
      "A higher snap ratio isn't always better. With a web too thin and too steep, the force after the peak falls below zero: let go, and the key stays down. Thicken the web and ease the angle, the return force is above zero again, and the key comes back.",
    ),
    // Thin and steep at 「太薄、太陡」, press so it sticks by 「停在下面」, then the fix and a press that returns.
    show: ({ c, at }) => {
      at(0.13, () => c.shapeTo({ thick: 0.3, angle: 55 }))
      at(0.3, () => c.demoPress())
      at(0.65, () => c.shapeTo({ thick: 0.6, angle: 40 }))
      at(0.8, () => c.demoPress())
    },
    params: ({ s, c }) => (
      <>
        <NarrowChart s={s} />
        <WebSliders s={s} c={c} angle />
        <Values s={s} />
        <Verdict s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>Snaptron 把这种按下去就停住的状态叫双稳态，只有一次性开关之类的场合才会故意这样做。</p>
        <p>回程曲线要一直留着足够的回弹力，才能把按键推回去。咔嗒比接近 100% 时，回弹力已经所剩无几，离卡住只差一点。</p>
        <p>手指只按了一下，触点却会弹好几次，单片机可能数成好几下。电路和程序怎么处理，见 Ohmwork 的<CourseLink course="ohmwork" path="/learn/mcu/gpio">单片机与 GPIO</CourseLink>。</p>
      </>,
      <>
        <p>Snaptron calls a dome that stays down once pressed bistable; it's only done on purpose for things like one-time switches.</p>
        <p>The return curve has to keep enough force all the way up to push the key back. Near a 100% snap ratio there's hardly any left, and the key is close to sticking.</p>
        <p>Your finger presses once, but the contacts bounce, and a microcontroller may count several presses. How circuits and code deal with that: <CourseLink course="ohmwork" path="/learn/mcu/gpio">Microcontrollers and GPIO</CourseLink> in Ohmwork.</p>
      </>,
    ),
    task: { label: t("让按键卡住一次，再调到能弹回来", "Make the key stick once, then make it come back"), done: (s) => s.sawStuck && !s.stuck && !staysDown(curveOf(s)) },
    extra: ({ c }) => <PressButton c={c} />,
  },
]

/** 思路卡: the order, how to ask an agent for this key, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "在前视基准面上画半个截面：底片、裙边、按键和底下的短柱，一个封闭轮廓",
      "裙边按斜长、壁厚、和底片的角度标注，三个都做成参数",
      "绕竖直轴旋转成实体；碳粒单独做一个实体，贴在按键底面中心",
      "按装配位置量碳粒到触点的间隙：它就是接通前的行程，要让按键先过峰、后接通",
      "手感在 CAD 里量不出来：打样，上测试机测力–行程曲线，再回头改壁厚和角度",
    ],
    prompt:
      "建一个硅胶按键，用来打样测手感。在前视基准面（XZ，Z 朝上）上画半个截面，绕 Z 轴旋转 360°。底片厚 0.8 mm；按键直径 6.8 mm、高 4.2 mm，顶边倒角 0.6 mm；按键下缘接一圈锥形裙边，斜长 2.0 mm、壁厚 0.6 mm、和底片成 40°，下端连在底片上；按键底面中心向下伸出一个直径 3 mm、长 0.3 mm 的短柱，柱底贴一个直径 2.8 mm、厚 0.4 mm 的导电碳粒，碳粒单独一个实体。底片贴在电路板上时，碳粒底面离触点约 1.3 mm。把裙边壁厚 T、角度 A、斜长 L 做成参数。目标手感按经验值：F1 约 130 gf，咔嗒比 40%–60%，最后以打样实测为准。建完剖开，量裙边壁厚、角度和碳粒到触点的间隙。",
    check: [
      "裙边壁厚、角度、斜长是不是参数：改壁厚，截面跟着变，模型能重建",
      "剖开量：裙边壁厚是不是均匀的 0.6 mm，和底片是不是 40°；碳粒到触点是不是约 1.3 mm",
      "接通在峰值之后：碳粒到触点的间隙够深，按下去先咔嗒、后接通",
      "咔嗒比按（F1 − F2）/ F1 算：F1 150、F2 75 是 50%，不是 F1 / F2 的 200%，也不是差出来的 75 gf",
      "手感发闷就改裙边：减薄或加陡，把咔嗒比提上来；加长行程、放大键帽，曲线的形状不变",
      "咔嗒比不是越高越好：接近 100% 时回程力掉到零，按键会卡在下面",
      "这些数是经验值和简化模型给的方向，手感要打样、上测试机测过才算数",
    ],
  },
  {
    order: [
      "On the Front plane, sketch half the section: the mat, the web, the key and the stem under it as one closed outline",
      "Dimension the web by its slope length, its wall thickness and its angle to the mat, and make all three parameters",
      "Revolve it about the vertical axis; make the carbon pill a separate body, centered under the key",
      "Measure the gap from the pill to the contacts as assembled: it's the travel before contact, and the key should pass its peak before the circuit closes",
      "The feel can't be measured in CAD: make samples, test the force–travel curve on a machine, then come back to the thickness and angle",
    ],
    prompt:
      "Build a silicone keypad key to sample and test for feel. On the Front plane (XZ, Z up), sketch half the section and revolve it 360° about the Z axis. The mat is 0.8 mm thick; the key is 6.8 mm across and 4.2 mm tall, with a 0.6 mm chamfer on its top edge; from the key's lower edge a conical web runs down to the mat, 2.0 mm long along its slope, 0.6 mm thick and at 40° to the mat; from the center of the key's underside a short stem 3 mm across runs down 0.3 mm, with a conductive carbon pill 2.8 mm across and 0.4 mm thick under it, as a separate body. With the mat on the circuit board, the bottom of the pill is about 1.3 mm above the contacts. Make the web's thickness T, angle A and slope length L parameters. Aim for the rule-of-thumb feel: F1 about 130 gf and a snap ratio of 40–60%, to be confirmed by testing samples. When it's done, cut it open and measure the web's thickness and angle and the gap from the pill to the contacts.",
    check: [
      "Are the web's thickness, angle and slope length parameters? Change the thickness: does the section follow and the model rebuild?",
      "Cut it open and measure: is the web an even 0.6 mm thick, at 40° to the mat? Is the pill about 1.3 mm above the contacts?",
      "Contact after the peak: is the gap from the pill to the contacts deep enough that the key clicks first and closes the circuit after?",
      "The snap ratio is (F1 − F2) / F1: F1 150 and F2 75 make 50%, not F1 / F2's 200%, and not the 75 gf difference",
      "A mushy key is fixed in the web: thinner or steeper raises the snap ratio; a longer travel or a bigger cap leaves the curve's shape as it was",
      "A higher snap ratio isn't always better: near 100% the return force falls to zero and the key stays down",
      "These numbers are rules of thumb and a simplified model's direction: the feel counts once samples have been tested on a machine",
    ],
  },
)

const lesson: LessonDef<DomeState, ButtonFeelScene> = {
  id: "button-feel",
  codes: ["6.2.3"],
  title: t("按键手感：力–行程曲线", "Button feel: the force–travel curve"),
  create: (v, emit) => new ButtonFeelScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "力–行程曲线：力先升到峰值 F1，过峰后降到接触点的 F2，再陡升；回程曲线在下面",
      "咔嗒比 =（F1 − F2）/ F1，硅胶按键一般做 40–60%：太低发闷，太高寿命短，接近 100% 会卡住",
      "裙边越厚、越陡，F1 越大；结构要和咔嗒比一起调，最后靠打样和测试定",
    ],
    [
      "The force–travel curve: force rises to the F1 peak, falls to F2 at contact, then climbs steeply; the return curve runs below",
      "Snap ratio = (F1 − F2) / F1, usually 40–60% for silicone keys: too low feels mushy, too high wears faster, near 100% sticks",
      "A thicker or steeper web raises F1; tune the structure and the snap ratio together, and settle them with samples and testing",
    ],
  ),
  next: {
    to: "/learn/lesson/reach-vision",
    label: t("视线与可达范围", "Sight lines and reach"),
    text: t("按键放在哪里，才看得见、够得着。", "Where to put the buttons so they can be seen and reached."),
  },
  overlay: ({ s }) => <Overlay s={s} />,
}

export default lesson
