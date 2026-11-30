import { RotateCcw } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  bFirst,
  flatError,
  FRAME_CELLS,
  FRAME_NAME,
  GdtScene,
  HOLE,
  MAG,
  num,
  perpError,
  posError,
  SETUP,
  setupError,
  SIZE_TOL,
  SYMBOL_PATHS,
  TOL,
  type Datum,
  type FrameKind,
  type GdtState,
  type Standard,
} from "./gdt-basics.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 3.2.2 「GD&T 入门：基准与公差带」: frames, flatness, perpendicularity, position, the datum frame, GB vs ASME.
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step pushes the actual feature out
 * of its zone (a bulge, a lean, an offset hole, B seated first, a bend judged by ASME), the numbers can be
 * turned, and the idea card says how to ask an agent for this plate and its frames.
 */

/** A feature control frame, the same as in the 3D view. */
function Fcf({ kind, className }: { kind: FrameKind; className?: string }) {
  return (
    <span className={cn("inline-flex items-stretch border border-foreground bg-popover font-mono text-small tabular", className)}>
      <span className="flex items-center px-1.5 py-0.5">
        <svg viewBox="0 0 24 16" width={24} height={16} fill="none" stroke="currentColor" strokeWidth={1.4} aria-label={FRAME_NAME[kind]}>
          <path d={SYMBOL_PATHS[kind]} />
        </svg>
      </span>
      {FRAME_CELLS[kind].map((c) => (
        <span key={c} className="flex items-center border-l border-foreground px-1.5 py-0.5">
          {c}
        </span>
      ))}
    </span>
  )
}

const FRAME_TEXT: Record<FrameKind, string> = {
  flat: t(
    "平面度 0.05：顶面必须整个夹在相距 0.05 的两个平行平面之间。属于形状公差，不用基准。",
    "Flatness 0.05: the whole top face must lie between two parallel planes 0.05 apart. It is a form tolerance and uses no datum.",
  ),
  perp: t(
    "垂直度 0.05，基准 A：B 面必须夹在相距 0.05、并且垂直于基准 A 的两个平行平面之间。属于方向公差。",
    "Perpendicularity 0.05 to datum A: face B must lie between two parallel planes 0.05 apart that are perpendicular to datum A. It is an orientation tolerance.",
  ),
  pos: t(
    "位置度 Ø0.1，基准 A、B、C：孔的轴线必须落在直径 0.1 的圆柱里，圆柱的轴线在理论正确位置上。属于位置公差。",
    "Position Ø0.1 to datums A, B and C: the hole's axis must lie inside a cylinder 0.1 in diameter whose axis is at the true position. It is a location tolerance.",
  ),
}

const STANDARDS: { value: Standard; label: string }[] = [
  { value: "iso", label: t("国标 · 独立原则", "GB · independency principle") },
  { value: "asme", label: "ASME · Rule #1" },
]

/** The two setups to compare: the frame's order, and B first. */
const ORDERS: { value: string; label: string }[] = [
  { value: "ABC", label: "A → B → C" },
  { value: "BAC", label: "B → A → C" },
]

const DOF = [0, 3, 5, 6]

const verdict = (ok: boolean) => (ok ? t("合格", "in tolerance") : t("超差", "out of tolerance"))

function Status({ s }: { s: GdtState }) {
  const chip = (text: string, ok: boolean) => <SceneChip className={ok ? "text-success" : "text-destructive"}>{text}</SceneChip>
  return (
    // Stops short of the view cube on the right: on a phone the chips wrap below each other instead of under it.
    <div className="pointer-events-none absolute left-3 right-36 top-3 flex flex-wrap gap-2">
      <SceneChip>{t(`几何误差放大 ${MAG} 倍`, `Geometric errors shown ${MAG}× larger`)}</SceneChip>
      {s.step === 1 && chip(t(`平面度误差 ${flatError(s).toFixed(3)} · ${verdict(flatError(s) <= TOL.flat)}`, `Flatness error ${flatError(s).toFixed(3)} · ${verdict(flatError(s) <= TOL.flat)}`), flatError(s) <= TOL.flat)}
      {s.step === 2 && chip(t(`垂直度误差 ${perpError(s).toFixed(3)} · ${verdict(perpError(s) <= TOL.perp)}`, `Perpendicularity error ${perpError(s).toFixed(3)} · ${verdict(perpError(s) <= TOL.perp)}`), perpError(s) <= TOL.perp)}
      {s.step === 3 && chip(t(`位置度误差 Ø${posError(s).toFixed(3)} · ${verdict(posError(s) <= TOL.pos + 1e-9)}`, `Position error Ø${posError(s).toFixed(3)} · ${verdict(posError(s) <= TOL.pos + 1e-9)}`), posError(s) <= TOL.pos + 1e-9)}
      {s.step === 4 && (
        <SceneChip tone="primary">
          {t("已限制自由度", "Degrees of freedom removed:")} {DOF[s.order.length]} / 6{s.order.length > 0 && ` · ${s.order.join(" → ")}`}
        </SceneChip>
      )}
      {s.step === 5 &&
        chip(
          t(
            `弯曲 ${s.bow.toFixed(2)} · ${s.standard === "iso" ? "国标" : "ASME"}判${s.standard === "iso" || s.bow <= SIZE_TOL ? "合格" : "超差"}`,
            `Bend ${s.bow.toFixed(2)} · ${s.standard === "iso" ? "GB" : "ASME"}: ${s.standard === "iso" || s.bow <= SIZE_TOL ? "in tolerance" : "out of tolerance"}`,
          ),
          s.standard === "iso" || s.bow <= SIZE_TOL,
        )}
    </div>
  )
}

const STEPS: StepDef<GdtState, GdtScene>[] = [
  {
    title: t("框格：一行写清一个要求", "The feature control frame: one requirement per line"),
    label: t("框格", "Frame"),
    say: t(
      "尺寸公差只管大小。顶面平不平、左面歪不歪、孔偏没偏，要靠几何公差。每个要求写进一个框格，从左到右是特征符号、公差值、基准字母。",
      "A size tolerance controls only size. Whether the top is flat, the left face square, the hole in place: that takes geometric tolerances. Each requirement goes in a frame, left to right: symbol, tolerance value, datum letters.",
    ),
    // Each frame lights its face as its question is named.
    show: ({ c, at }) => {
      at(0.13, () => c.pointAt("flat"))
      at(0.22, () => c.pointAt("perp"))
      at(0.3, () => c.pointAt("pos"))
    },
    body: byLocale(
      <>
        <p>老教材把几何公差叫形位公差，英文常说 GD&amp;T。</p>
        <p>框格用指引线连到被测要素上。基准字母写在方框里，用一个三角形连到作为基准的面上，叫基准符号。这块板的底面是 A，左面是 B，前面是 C。</p>
        <p>读图时别把两者看反：指引线指的是要检验的面，三角形标的是拿来当参照的面。</p>
      </>,
      <>
        <p>Older Chinese textbooks call geometric tolerances form and position tolerances; in English they usually go by GD&amp;T.</p>
        <p>
          A frame is joined by a leader line to the toleranced feature. A datum letter sits in a square, joined by a triangle to the face that serves as the datum: this is the datum feature symbol. On this plate, the
          bottom face is A, the left face B and the front face C.
        </p>
        <p>Don't read them the wrong way round: the leader points at the face being inspected, the triangle marks the face used as the reference.</p>
      </>,
    ),
    task: { label: t("可以自己点 3D 里的三个框格，看各管哪个面", "Click the three frames in the 3D view yourself to see which face each one controls"), done: (s) => s.seen.length >= 3 },
    extra: ({ s }) =>
      s.frame ? (
        <div className="mt-4 rounded-lg border p-3">
          <Fcf kind={s.frame} />
          <p className="mt-2 text-body">{FRAME_TEXT[s.frame]}</p>
        </div>
      ) : (
        <Hint>{t("框格亮起的那个面，就是它管的被测要素。", "The face that lights up is the toleranced feature that frame controls.")}</Hint>
      ),
    note: t(
      "GB/T 1182—2018（对应 ISO 1101:2017）把几何公差分成形状、方向、位置、跳动四类。形状公差只看要素自己，方向和位置公差都要相对基准。",
      "GB/T 1182—2018 (equivalent to ISO 1101:2017) sorts geometric tolerances into four types: form, orientation, location and run-out. A form tolerance looks only at the feature itself; orientation and location tolerances are both relative to datums.",
    ),
    noteTitle: t("国标", "GB standard"),
  },
  {
    title: t("平面度：两个平行平面", "Flatness: two parallel planes"),
    label: t("平面度", "Flatness"),
    say: t(
      "平面度的公差带是两个平行平面，相距 0.05，顶面要整个夹在中间。起伏超过 0.05，就超差。两个平面能跟着面一起斜，所以面整个斜了不算。",
      "Flatness: two parallel planes 0.05 apart, with the whole top face between them. A bulge over 0.05 fails. The planes may tilt with the face, so a tilt of the whole face doesn't count.",
    ),
    show: ({ c, at }) => {
      at(0.44, () => c.bulgeTo(0.07))
      at(0.62, () => c.bulgeTo(0.03))
      at(0.7, () => c.tiltTo(0.1))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("起伏", "Bulge")} value={s.bulge} min={0} max={0.1} step={0.005} onChange={(v) => c.setBulge(v)} />
        <ParamSlider
          className="px-0"
          label={t("整个面倾斜", "Tilt of the whole face")}
          value={s.tilt}
          min={-0.12}
          max={0.12}
          step={0.01}
          onChange={(v) => c.setTilt(v)}
          hint={t("面的一端比另一端高出多少。", "How much higher one end of the face is than the other.")}
        />
        {flatError(s) > TOL.flat + 1e-9 && (
          <Hint tone="warning">
            {t(
              `超差：起伏 ${num(s.bulge)} 比公差值 0.05 大。两个相距 0.05 的平行平面，怎么摆、怎么斜，都夹不住整个顶面。`,
              `Out of tolerance: the bulge, ${num(s.bulge)}, is more than the 0.05 allowed. However two planes 0.05 apart are placed or tilted, they can't hold the whole top face.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>评定时，在所有方向里找一对能夹住整个面、间距最小的平行平面，这个间距就是平面度误差（最小区域法）。这对平面朝哪都行，所以面斜不斜不影响结果；要管倾斜，得用相对基准的方向公差。</p>
        <p>视图里的几何误差都放大了 100 倍：0.05 画成 5 mm，读数是真实值。</p>
      </>,
      <>
        <p>
          To judge it, find, over every orientation, the closest pair of parallel planes that holds the whole face: their distance is the flatness error (the minimum zone). The pair may face any way, so a tilt makes no
          difference; to control tilt you need an orientation tolerance relative to a datum.
        </p>
        <p>The geometric errors in the view are drawn 100 times larger: 0.05 shows as 5 mm. The readouts give the real values.</p>
      </>,
    ),
    task: {
      label: t(
        "可以自己拖顶面中间的蓝点，让起伏超差；再调回 0.05 以内，把整个面倾斜看看",
        "Drag the blue dot in the middle of the top face until the bulge is out of tolerance; then bring it back within 0.05 and tilt the whole face, if you like",
      ),
      done: (s) => s.sawFlatFail && s.triedTilt,
    },
    extra: ({ c }) => (
      <Predict
        question={t("顶面本身很平（起伏 0.02），但整个面斜了 0.1。平面度 0.05 合格吗？", "The top face itself is very flat (a bulge of 0.02), but the whole face is tilted by 0.1. Does it pass flatness 0.05?")}
        options={byLocale(["不合格，斜了 0.1", "合格：公差带跟着面一起斜", "要先看基准"], ["No: it's tilted by 0.1", "Yes: the tolerance zone tilts with the face", "You need to know the datum first"])}
        answer={1}
        explain={t(
          "平面度只管面自己平不平，不管它朝哪。两个平行平面跟着斜过去，0.02 的起伏照样夹得住。要管倾斜，得用相对基准的方向公差。",
          "Flatness controls only whether the face itself is flat, not which way it faces. The two parallel planes tilt along with it and still hold the 0.02 bulge. To control tilt, you need an orientation tolerance relative to a datum.",
        )}
        onReveal={() => {
          c.setBulge(0.02)
          c.setTilt(0.1)
        }}
      />
    ),
  },
  {
    title: t("垂直度：相对基准 A", "Perpendicularity: relative to datum A"),
    label: t("垂直度", "Perpendicularity"),
    say: t(
      "垂直度也是两个平行平面，相距 0.05，但必须垂直于底面 A。B 面可以平移，不能歪：顶边向外偏出 0.08，面再平也超差。",
      "Perpendicularity is also two parallel planes 0.05 apart, but square to the bottom face, A. Face B may shift but not lean: tip its top edge out 0.08, and however flat it is, it fails.",
    ),
    show: ({ c, at }) => at(0.6, () => c.leanTo(0.08)),
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("B 面倾斜", "Lean of face B")}
          value={s.lean}
          min={-0.1}
          max={0.1}
          step={0.005}
          onChange={(v) => c.setLean(v)}
          hint={t("顶边比底边向外偏出多少；负值是向里。", "How far the top edge sits out past the bottom edge; negative leans in.")}
        />
        <Readout label={t("垂直度误差", "Perpendicularity error")} value={perpError(s).toFixed(3)} unit="mm" tone={perpError(s) <= TOL.perp ? "success" : "warning"} />
        {perpError(s) > TOL.perp + 1e-9 && (
          <Hint tone="warning">
            {t(
              `超差：公差带必须垂直于基准 A，不能跟着 B 面斜。B 面歪了 ${num(perpError(s))}，0.05 宽的两个竖直平面夹不住它。面再平也没用：平面度合格，垂直度照样超差。`,
              `Out of tolerance: the zone must be perpendicular to datum A; it can't lean with face B. Face B leans ${num(perpError(s))}, and two upright planes 0.05 apart can't hold it. However flat it is, flatness passes and perpendicularity still fails.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>同样是倾斜，平面度不在乎，垂直度在乎。区别就在基准：方向公差的公差带要对着基准摆正。</p>
        <p>垂直度只管方向，不管位置：B 面整体往外挪了多少、离孔多远，要靠尺寸或位置度去管。</p>
      </>,
      <>
        <p>The same tilt that flatness ignores, perpendicularity catches. The difference is the datum: an orientation tolerance zone has to be squared up to its datum.</p>
        <p>Perpendicularity controls direction, not location: how far face B has shifted as a whole, or how far it is from the hole, is up to a size or a position tolerance.</p>
      </>,
    ),
    task: {
      label: t("可以自己拖 B 面顶边的蓝点让它倾斜：先超差，再拖回合格", "Drag the blue dot on face B's top edge to make it lean, if you like: first out of tolerance, then back in"),
      done: (s) => s.sawPerpFail && s.sawPerpPass,
    },
    extra: ({ c }) => (
      <Predict
        question={t("B 面很平，只是向外斜了 0.08。平面度 0.05 和垂直度 0.05 分别合格吗？", "Face B is very flat, but it leans out by 0.08. Does it pass flatness 0.05? Does it pass perpendicularity 0.05?")}
        options={byLocale(["都合格", "平面度合格，垂直度超差", "都超差"], ["Both pass", "Flatness passes, perpendicularity fails", "Both fail"])}
        answer={1}
        explain={t(
          "面是平的，平面度的公差带跟着斜就能夹住；垂直度的公差带必须垂直于 A，0.05 宽的两个竖直平面夹不住斜出 0.08 的面。",
          "The face is flat, so the flatness zone just tilts with it and holds it. The perpendicularity zone must be perpendicular to A: two vertical planes 0.05 apart can't hold a face that leans out 0.08.",
        )}
        onReveal={() => c.setLean(0.08)}
      />
    ),
    note: t(
      "方向公差顺带管住形状：B 面的平面度误差不可能超过它的垂直度公差。所以已经标了垂直度，就不必再标同样大小的平面度。",
      "An orientation tolerance also controls form: face B's flatness error can't exceed its perpendicularity tolerance. So once perpendicularity is specified, there's no need to add a flatness tolerance of the same value.",
    ),
    noteTitle: t("顺带", "A free bonus"),
  },
  {
    title: t("位置度：圆柱形公差带", "Position: a cylindrical tolerance zone"),
    label: t("位置度", "Position"),
    say: t(
      "方框里的 30 和 25 是理论正确尺寸，只定孔该在哪，本身不带公差。Ø0.1 是一个圆柱公差带，孔的轴线要整个落在里面。不管往哪边，偏离超过半径 0.05，就超差。",
      "The boxed 30 and 25 are theoretically exact: they only say where the hole belongs, with no tolerance. Ø0.1 is a cylindrical zone that the whole axis must lie in. Off by more than its radius, 0.05, in any direction, it fails.",
    ),
    show: ({ c, at }) => at(0.72, () => c.holeTo(0.065, 0)),
    params: ({ s, c }) => {
      const out = posError(s) > TOL.pos + 1e-9
      const inSquare = Math.abs(s.dx) <= TOL.pos / 2 + 1e-9 && Math.abs(s.dy) <= TOL.pos / 2 + 1e-9
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("偏 X", "Offset X")} value={s.dx} min={-0.09} max={0.09} step={0.005} onChange={(v) => c.setHole(v, s.dy)} />
          <ParamSlider className="px-0" label={t("偏 Y", "Offset Y")} value={s.dy} min={-0.09} max={0.09} step={0.005} onChange={(v) => c.setHole(s.dx, v)} />
          <Readout label={t("位置度", "Position")} value={`Ø${posError(s).toFixed(3)}`} tone={out ? "warning" : "success"} />
          {out && (
            <Hint tone="warning">
              {t(
                `超差：轴线离理论正确位置 ${num(Math.hypot(s.dx, s.dy))}，超过了圆柱的半径 0.05。位置度误差按直径报，是 Ø${posError(s).toFixed(2)}，比 Ø0.1 大。`,
                `Out of tolerance: the axis is ${num(Math.hypot(s.dx, s.dy))} from the true position, more than the cylinder's radius, 0.05. Position error is given as a diameter: Ø${posError(s).toFixed(2)}, more than Ø0.1.`,
              )}
              {inSquare &&
                t(
                  "它还在 ±0.05 的虚线方框里：按坐标公差算合格，按位置度不合格。",
                  " It's still inside the dashed ±0.05 square: a coordinate tolerance would pass it, position doesn't.",
                )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>位置度误差按直径报：轴线偏离理论正确位置 0.03，误差就是 Ø0.06。轴线要整根落在圆柱里，孔打歪了、上下两端偏得不一样，按偏得多的那端算。</p>
        <p>对比 ±0.05 的坐标公差（虚线方框）：往斜角偏 0.07 的孔也算合格，往正右偏 0.06 却不合格。螺钉穿不穿得过去只看偏了多远，不看往哪偏，所以圆柱公差带更合理。</p>
      </>,
      <>
        <p>
          Position error is given as a diameter: an axis 0.03 from the true position is an error of Ø0.06. The whole axis must lie in the cylinder: if the hole is drilled at a slant and its two ends are off by different
          amounts, the end that is further off counts.
        </p>
        <p>
          Compare a ±0.05 coordinate tolerance (the dashed square): with it, a hole off by 0.07 toward a corner passes, yet one off by 0.06 straight to the right fails. Whether a screw goes through depends only on how far
          the hole is off, not in which direction, so a cylindrical zone makes more sense.
        </p>
      </>,
    ),
    task: { label: t("可以自己拖孔的中心：拖出公差带，再拖回来", "Drag the hole's center out of the tolerance zone and back in, if you like"), done: (s) => s.sawPosOut && s.posBack },
    extra: ({ c }) => (
      <Predict
        question={t("孔往斜角偏了，X、Y 各偏 0.04。按 ±0.05 的坐标公差它合格。按位置度 Ø0.1 呢？", "The hole is off toward a corner, 0.04 in X and 0.04 in Y. A ±0.05 coordinate tolerance passes it. What about position Ø0.1?")}
        options={byLocale(["也合格", "超差", "要先看基准"], ["It passes too", "Out of tolerance", "You need to know the datums first"])}
        answer={1}
        explain={t(
          "斜着偏 0.04、0.04，离理论位置约 0.057，超过圆柱的半径 0.05，位置度误差约 Ø0.11。方框在斜角方向放得更宽，所以坐标公差会放过它。",
          "Off 0.04 and 0.04 toward a corner, it's about 0.057 from the true position, more than the cylinder's radius of 0.05: a position error of about Ø0.11. The square is wider toward its corners, which is why a coordinate tolerance lets it through.",
        )}
        onReveal={() => c.setHole(0.04, 0.04)}
      />
    ),
    note: t(
      "ASME Y14.5 把理论正确尺寸叫基本尺寸（basic dimension），同样画方框。孔的位置度常在公差值后加 Ⓜ（最大实体要求）：孔做得越大，允许的位置偏差也越大，国标和 ASME 都有这个规则。",
      "ASME Y14.5 calls a theoretically exact dimension a basic dimension, and boxes it the same way. A hole's position tolerance often has Ⓜ after the value (the maximum material requirement; MMC in ASME): the larger the hole is made, the more position error is allowed. GB and ASME both have this rule.",
    ),
    noteTitle: t("GB 与 ASME", "GB and ASME"),
  },
  {
    title: t("基准 A、B、C：按顺序装夹", "Datums A, B, C: set the part up in order"),
    label: t("基准顺序", "Datum order"),
    say: t(
      "框格里 A、B、C 的顺序，就是装夹的顺序：A 先贴平平台，三点接触；再靠 B，两点；最后顶住 C，一点。B 面略斜，先靠 B 的话，零件被带歪，同一个孔就测成超差。",
      "The order of A, B and C in the frame is the setup order: A flat on the surface plate, three points; then B, two; last C, one. Face B leans a little: seat B first, the part tilts, and the same hole measures out of tolerance.",
    ),
    show: ({ c, at }) => {
      at(0.27, () => c.seat("A", "demo"))
      at(0.43, () => c.seat("B", "demo"))
      at(0.52, () => c.seat("C", "demo"))
      at(0.72, () => c.setupAs(["B", "A", "C"], "demo"))
    },
    seconds: 12,
    params: ({ s, c }) => {
      const done = s.order.length === 3
      return (
        <>
          <div className="mt-2 flex items-center gap-3">
            <span className="text-small font-medium">{t("装夹顺序", "Setup order")}</span>
            <Segmented
              size="sm"
              aria-label={t("装夹顺序", "Setup order")}
              value={done ? s.order.join("") : ""}
              onValueChange={(v) => c.setupAs([...v] as Datum[], "learner")}
              options={ORDERS}
            />
          </div>
          {done && !bFirst(s.order) && s.order[0] === "A" && (
            <Hint>
              {byLocale(
                <>
                  A 面先贴平，孔的轴线和平台垂直。B 面斜，只有顶边碰到靠山，孔中心离靠山 {(HOLE.x + SETUP.ex + SETUP.lean).toFixed(2)}，位置度 Ø{setupError(s.order).toFixed(2)}，合格。
                </>,
                <>
                  With A seated flat first, the hole's axis is perpendicular to the surface plate. Face B leans, so only its top edge touches the angle plate: the hole's center is {(HOLE.x + SETUP.ex + SETUP.lean).toFixed(2)}{" "}
                  from it, and the position error is Ø{setupError(s.order).toFixed(2)}, in tolerance.
                </>,
              )}
            </Hint>
          )}
          {done && bFirst(s.order) && (
            <Hint tone="warning">
              {byLocale(
                <>
                  超差：先靠 B，零件被斜的 B 面带着转了一个角，底面只剩一条边挨着平台，孔的轴线也跟着斜了。同一个零件，位置度从 Ø{setupError(["A", "B", "C"]).toFixed(2)} 变成 Ø{setupError(s.order).toFixed(2)}。
                </>,
                <>
                  Out of tolerance: seated against B first, the part is turned by the leaning face B, only one edge of the bottom face touches the surface plate, and the hole's axis tilts with it. Same part, but the
                  position error goes from Ø{setupError(["A", "B", "C"]).toFixed(2)} to Ø{setupError(s.order).toFixed(2)}.
                </>,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>第一基准限制 3 个自由度，第二基准 2 个，第三基准 1 个，六个自由度全部定住，这叫 3-2-1 定位。</p>
        <p>这块板的 B 面向外斜了 0.04（垂直度合格），孔中心离 B 面底边 29.94。基准面不完美时，顺序一换，零件摆的姿态就不同，测出来的位置度也不同。</p>
        <p>A 是装配时贴合的安装面，所以图纸让它当第一基准：检验时零件的摆法和装上去时一样。</p>
      </>,
      <>
        <p>The primary datum removes 3 degrees of freedom, the secondary 2 and the tertiary 1, so all six are fixed. This is called 3-2-1 location.</p>
        <p>
          On this plate, face B leans out by 0.04 (within its perpendicularity tolerance), and the hole's center is 29.94 from face B's bottom edge. When the datum faces aren't perfect, a different order sets the part
          down differently, and the position error measured changes with it.
        </p>
        <p>A is the mounting face that seats against the mating part in the assembly, which is why the drawing makes it the primary datum: the part is held for inspection the way it sits once assembled.</p>
      </>,
    ),
    task: {
      label: t("可以自己点基准符号，按 A、B、C 装一遍；再重新装夹，先靠 B", "Click the datum symbols to set the part up in the order A, B, C yourself; then set it up again, starting with B"),
      done: (s) => s.doneABC && s.triedBFirst,
    },
    extra: ({ s, c }) => (
      <div className="mt-4 flex items-center gap-2">
        <Fcf kind="pos" />
        <Button size="sm" variant="secondary" disabled={s.order.length === 0} onClick={() => c.resetSetup()}>
          <RotateCcw />
          {t("重新装夹", "Set up again")}
        </Button>
      </div>
    ),
    note: t(
      "ASME Y14.5 和 GB/T 1182 都用框格里的字母顺序表示第一、第二、第三基准，建立方式也一样；ASME 把平台、靠山这些叫 datum feature simulator（基准要素模拟体）。",
      "ASME Y14.5 and GB/T 1182 both use the letter order in the frame for the primary, secondary and tertiary datums, and set them up the same way. ASME calls the surface plate, the angle plate and the like datum feature simulators.",
    ),
    noteTitle: t("GB 与 ASME", "GB and ASME"),
  },
  {
    title: t("国标与 ASME：尺寸公差管不管形状", "GB versus ASME: does a size tolerance control form?"),
    label: t("独立原则", "Independency"),
    say: t(
      "板厚要求 19.9 到 20.1。这块板弯了 0.15，每处厚度还是 20.00。国标默认独立原则，只看局部厚度，合格。ASME 默认包容原则，板得放进相距 20.1 的两个平面，超差。",
      "The plate must be 19.9 to 20.1 thick. This one is bent 0.15 but measures 20.00 everywhere. GB defaults to the independency principle: only local thickness counts, so it passes. ASME defaults to the envelope principle: it must fit between planes 20.1 apart, so it fails.",
    ),
    show: ({ c, at }) => {
      at(0.15, () => c.bowTo(0.15))
      at(0.6, () => c.judgeBy("asme"))
    },
    params: ({ s, c }) => (
      <>
        <div className="mt-2">
          <Segmented size="sm" aria-label={t("按哪个标准判", "Standard to judge by")} value={s.standard} onValueChange={(v) => c.setStandard(v)} options={STANDARDS} />
        </div>
        <ParamSlider className="mt-2 px-0" label={t("弯曲", "Bend")} value={s.bow} min={0} max={0.2} step={0.01} onChange={(v) => c.setBow(v)} />
        {s.bow > SIZE_TOL + 1e-9 &&
          (s.standard === "asme" ? (
            <Hint tone="warning">
              {t(
                `超差：弯了 ${num(s.bow)}，加上 20.00 的厚度，放不进 20.1 的包容边界。按 ASME，尺寸公差顺带管着形状。`,
                `Out of tolerance: bent by ${num(s.bow)} on top of its 20.00 thickness, it no longer fits the 20.1 envelope. Under ASME, the size tolerance controls form as well.`,
              )}
            </Hint>
          ) : (
            <Hint>
              {t(
                "每处厚度都是 20.00，在 19.9 到 20.1 之间：按国标合格。要限制弯曲，图上得另外标出来。",
                "Every local thickness is 20.00, between 19.9 and 20.1: it passes under GB. To limit the bend, the drawing has to call it out separately.",
              )}
            </Hint>
          ))}
      </>
    ),
    body: byLocale(
      <ul className="list-disc space-y-1 pl-5">
        <li>国标 GB/T 4249（对应 ISO 8015）默认独立原则：尺寸公差只管局部尺寸，两点一量都在 19.9 到 20.1 之间就合格。要管形状，另标平面度、直线度，或在尺寸后加 Ⓔ（包容要求）。</li>
        <li>ASME Y14.5 默认 Rule #1（包容原则）：尺寸做到最大实体 20.1 时，形状必须完美，所以整块板要能放进相距 20.1 的两个平行平面之间。</li>
      </ul>,
      <ul className="list-disc space-y-1 pl-5">
        <li>
          GB/T 4249 (equivalent to ISO 8015) defaults to the independency principle: a size tolerance controls only local sizes, so if every two-point measurement is between 19.9 and 20.1, it passes. To control form, add a
          flatness or straightness tolerance, or put Ⓔ (the envelope requirement) after the size.
        </li>
        <li>ASME Y14.5 defaults to Rule #1 (the envelope principle): at the maximum material size, 20.1, the form must be perfect, so the whole plate must fit between two parallel planes 20.1 apart.</li>
      </ul>,
    ),
    task: {
      label: t("可以自己拖板中间的蓝点把板压弯 0.1 以上，用两种标准各判一次", "Drag the blue dot in the middle of the plate to bend it by more than 0.1, then judge it under each standard, if you like"),
      done: (s) => s.judged.length >= 2,
    },
    note: t(
      "ASME 图纸上想取消包容原则，在尺寸后加 Ⓘ（独立原则）；国标图纸上没标几何公差的要素，形状按 GB/T 1184 的未注公差检验。",
      "On an ASME drawing, to waive the envelope principle, put Ⓘ (independency) after the size. On a GB drawing, a feature with no geometric tolerance has its form inspected against the general tolerances of GB/T 1184.",
    ),
    noteTitle: t("读图时", "Reading the drawing"),
  },
]

/** 思路卡: the order to specify this plate in, how to ask an agent for it, and what to check (the old quiz's misreadings). */
const IDEA: Idea = byLocale(
  {
    order: [
      "先建零件：80 × 50 × 20 的板，一个 Ø14 的竖直通孔，孔心距左面 30、距前面 25",
      "定基准：装配时贴合的底面做 A，再定左面 B、前面 C",
      "孔位 30、25 标成理论正确尺寸：加方框，不带公差",
      "孔的位置度 Ø0.1，基准按 A、B、C 的顺序",
      "再按功能补方向和形状公差：左面对 A 的垂直度 0.05，顶面的平面度 0.05",
      "写明按哪个标准读：国标默认独立原则，要管弯曲就另标平面度，或加 Ⓔ",
    ],
    prompt:
      "建一块带孔的板，再出一张标注几何公差的工程图，单位 mm，按国标（GB/T 1182）标注。零件：Z 朝上，长 80（沿 X）、宽 50（沿 Y）、厚 20，厚度 20 ± 0.1；一个直径 14 的竖直通孔，孔心距左端面 30、距前面 25。基准：底面为 A，左端面为 B，前面为 C，各画一个基准符号。几何公差：顶面平面度 0.05；左端面对基准 A 的垂直度 0.05；孔的位置度 Ø0.1，基准依次为 A、B、C。孔位 30 和 25 标成理论正确尺寸，加方框，不要再给它们标 ± 公差。标完列出每个框格的内容，和它的指引线指向哪个要素。",
    check: [
      "框格从左到右读：特征符号、公差值、基准字母。位置度的公差值前要有 Ø，有 Ø 才是圆柱形公差带",
      "左面的要求要带基准 A：只标平面度，面平但整个歪了也照样合格，管不住方向",
      "孔位 30、25 要画方框、不带 ±：标成 30 ± 0.05 就成了坐标公差，方框形的公差带在斜角方向放得更宽",
      "基准字母的顺序就是装夹顺序，不能随手换：A 是安装面，要当第一基准；换了顺序，基准面不完美时测出的位置度就不一样",
      "按哪个标准读：国标默认独立原则，厚度 20 ± 0.1 只管局部厚度，板弯了也可能合格。要限制弯曲就另标平面度，或在尺寸后加 Ⓔ；别拿 ASME 的包容原则判国标图纸",
    ],
  },
  {
    order: [
      "Build the part first: an 80 × 50 × 20 plate with a vertical Ø14 through hole, its center 30 from the left face and 25 from the front face",
      "Pick the datums: the bottom face, which seats in the assembly, is A; then the left face B and the front face C",
      "Give the hole's location, 30 and 25, as theoretically exact dimensions: boxed, with no tolerance",
      "Position Ø0.1 for the hole, with the datums in the order A, B, C",
      "Then add orientation and form where the function needs them: the left face perpendicular to A within 0.05, the top face flat within 0.05",
      "Say which standard the drawing follows: GB defaults to the independency principle, so to limit bending, add flatness or Ⓔ",
    ],
    prompt:
      "Build a plate with a hole, then make an engineering drawing with geometric tolerances, in mm, to the GB standard (GB/T 1182). The part: Z up; 80 long (along X), 50 wide (along Y) and 20 thick, the thickness 20 ± 0.1; one vertical through hole of diameter 14, its center 30 from the left end face and 25 from the front face. Datums: the bottom face is A, the left end face B and the front face C, each with a datum feature symbol. Geometric tolerances: flatness 0.05 on the top face; perpendicularity 0.05 of the left end face to datum A; position Ø0.1 for the hole, to datums A, B and C in that order. Give the hole's location, 30 and 25, as theoretically exact dimensions, boxed, with no ± tolerance on them. When done, list every feature control frame and the feature its leader points to.",
    check: [
      "Read each frame left to right: symbol, tolerance value, datum letters. The position value needs its Ø: only with Ø is the zone a cylinder",
      "The left face's requirement needs datum A: flatness alone passes a face that is flat but leans as a whole, so it doesn't control direction",
      "The hole's 30 and 25 must be boxed, with no ±: written as 30 ± 0.05 it becomes a coordinate tolerance whose square zone is wider toward its corners",
      "The datum letters' order is the setup order, not to be swapped: A is the mounting face and must be primary; in another order, with imperfect datum faces, the measured position changes",
      "Which standard: GB defaults to the independency principle, so 20 ± 0.1 controls only local thickness and a bent plate may still pass. To limit bending, add flatness or put Ⓔ after the size; don't judge a GB drawing by ASME's envelope rule",
    ],
  },
)

const lesson: LessonDef<GdtState, GdtScene> = {
  id: "gdt-basics",
  codes: ["3.2.2"],
  title: t("GD&T 入门：基准与公差带", "Introduction to GD&T: datums and tolerance zones"),
  create: (v, emit) => new GdtScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "框格从左到右：特征符号、公差值（带 Ø 是圆柱形公差带）、基准字母（按第一、第二、第三的顺序）",
      "平面度：两平行平面，可随意倾斜；垂直度：两平行平面，必须垂直于基准；位置度：以理论正确尺寸定出的真实位置为轴线的圆柱",
      "基准按 A、B、C 的顺序 3-2-1 建立；国标默认独立原则，ASME 默认包容原则（Rule #1）",
    ],
    [
      "A feature control frame reads left to right: characteristic symbol, tolerance value (a Ø means a cylindrical zone), then datum letters in primary, secondary, tertiary order",
      "Flatness: two parallel planes, free to tilt. Perpendicularity: two parallel planes that must be perpendicular to the datum. Position: a cylinder whose axis is the true position set by theoretically exact dimensions",
      "Datums are set up 3-2-1 in the order A, B, C. GB defaults to the independency principle; ASME defaults to the envelope principle (Rule #1)",
    ],
  ),
  overlay: ({ s }) => <Status s={s} />,
}

export default lesson
