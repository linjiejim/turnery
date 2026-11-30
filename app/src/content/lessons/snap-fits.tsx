import { MoveUp } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import {
  forceFactor,
  LOCK_ANGLE,
  MATERIALS,
  maxStrain,
  MIN_R,
  MU,
  passes,
  permissible,
  REPEAT,
  SnapScene,
  strainAt,
  type Material,
  type Mould,
  type SnapState,
} from "./snap-fits.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 4.4.6 「卡扣」: how a cantilever snap goes together, its peak strain, the root fillet, a tapered arm,
 * the material's permissible strain, the lead and return angles, and the hook as an undercut. Played
 * step by step (docs/specs/2026-11-30-lesson-playback.md): each step acts out its change, its sizes can
 * be turned, and what goes wrong is drawn: a root strained past the material's limit, a sharp root
 * corner, a lead angle that won't go on, a hook the mould can't let go of.
 */

const pct = (v: number) => v.toFixed(2)
const lock = Math.round(LOCK_ANGLE)

function Dims({ s, c }: { s: SnapState; c: SnapScene }) {
  return (
    <div className="mt-3">
      <ParamSlider className="px-0" label={t("梁长 L", "Beam length L")} value={s.L} min={6} max={24} step={0.5} onChange={(v) => c.setDims({ L: v })} />
      <ParamSlider className="px-0" label={t("根部厚 t", "Root thickness t")} value={s.t} min={1} max={3.5} step={0.1} onChange={(v) => c.setDims({ t: v })} />
      <ParamSlider className="px-0" label={t("钩深 y", "Hook depth y")} value={s.y} min={0.5} max={2.5} step={0.1} onChange={(v) => c.setDims({ y: v })} />
    </div>
  )
}

/** Live strain against the material's limit. */
function StrainMeter({ s }: { s: SnapState }) {
  const e = maxStrain(s)
  const pm = permissible(s)
  const max = Math.max(pm * 1.6, e * 1.1)
  return (
    <div className="mt-3 rounded-md border p-3">
      <div className="flex items-baseline justify-between text-small">
        <span className="font-medium">{s.tapered ? "ε ≈ 0.92 · t · y / L²" : "ε = 1.5 · t · y / L²"}</span>
        <span className="text-caption text-muted-foreground">{s.tapered ? t("渐缩到一半", "Tapered to half") : t("等截面", "Constant section")}</span>
      </div>
      <div className="relative mt-2 h-2.5 rounded-full bg-muted">
        <div className={cn("absolute inset-y-0 left-0 rounded-full", e > pm ? "bg-axis-x" : "bg-axis-y")} style={{ width: `${Math.min(100, (e / max) * 100)}%` }} />
        <div className="absolute -inset-y-1 w-0.5 bg-foreground" style={{ left: `${(pm / max) * 100}%` }} />
      </div>
      <div className="mt-2">
        <Readout label={t("最大应变", "Max strain")} value={pct(e)} unit="%" tone={e > pm ? "warning" : "success"} />
        <Readout label={t("许用", "Permissible")} value={pct(pm)} unit="%" />
      </div>
    </div>
  )
}

/** Past the limit: what happens to the root, and what to change. */
function StrainHint({ s }: { s: SnapState }) {
  if (passes(s)) return null
  return (
    <Hint tone="warning">
      {t(
        `超过许用应变：装配时根部被拉到 ${pct(maxStrain(s))}%，这种材料和用法只允许 ${pct(permissible(s))}%。根部会发白、开裂，或者弹不回原位。加长梁、减薄、减小钩深，或者做渐缩。`,
        `Past the permissible strain: assembly stretches the root to ${pct(maxStrain(s))}%, and this material and use allow ${pct(permissible(s))}%. The root whitens, cracks, or doesn't spring back. Lengthen the beam, thin it, make the hook shallower, or taper it.`,
      )}
    </Hint>
  )
}

const MATERIAL_OPTIONS = (Object.keys(MATERIALS) as Material[]).map((m) => ({ value: m, label: MATERIALS[m].name }))

/** Mating (or separating) force over deflection force, against the face angle: W/P = (μ + tan α) / (1 − μ tan α). */
function ForceChart({ s }: { s: SnapState }) {
  const W = 300
  const H = 150
  const L = 30
  const B = 24
  const T = 8
  const R = 10
  const yMax = 6
  const x = (deg: number) => L + (deg / 90) * (W - L - R)
  const y = (f: number) => T + (1 - Math.min(f, yMax) / yMax) * (H - T - B)
  const pts: string[] = []
  for (let a = 0; a < LOCK_ANGLE; a += 0.5) {
    const f = forceFactor(a)
    if (f > yMax) break
    pts.push(`${x(a).toFixed(1)},${y(f).toFixed(1)}`)
  }
  const mark = (deg: number, name: string, tone: string) => {
    const f = forceFactor(deg)
    const off = f === Infinity || f > yMax
    const cy = off ? y(yMax) : y(f)
    // Off the chart (self-locking): pinned to the top edge, its name below the dot.
    return (
      <g className={tone}>
        <circle cx={x(deg)} cy={cy} r={4} fill="currentColor" />
        <text x={x(deg) + (deg > 70 ? -7 : 7)} y={off ? cy + 16 : cy + 4} textAnchor={deg > 70 ? "end" : "start"} fill="currentColor" className="text-caption">
          {name}
        </text>
      </g>
    )
  }
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="mt-3 block max-w-full text-foreground" aria-label={t("装配力系数曲线", "Mating force factor curve")}>
      <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="currentColor" strokeOpacity={0.4} />
      <line x1={L} x2={L} y1={T} y2={y(0)} stroke="currentColor" strokeOpacity={0.4} />
      {[0, 30, 60, 90].map((a) => (
        <text key={a} x={x(a)} y={H - 8} textAnchor="middle" fill="currentColor" className="text-caption text-muted-foreground">
          {a}°
        </text>
      ))}
      {[0, 2, 4, 6].map((f) => (
        <text key={f} x={L - 5} y={y(f) + 4} textAnchor="end" fill="currentColor" className="text-caption text-muted-foreground">
          {f}
        </text>
      ))}
      <rect x={x(LOCK_ANGLE)} y={T} width={x(90) - x(LOCK_ANGLE)} height={y(0) - T} className="text-scene-modified" fill="currentColor" fillOpacity={0.12} />
      <line x1={x(LOCK_ANGLE)} x2={x(LOCK_ANGLE)} y1={T} y2={y(0)} stroke="currentColor" strokeDasharray="3 3" strokeOpacity={0.6} />
      <text x={x(LOCK_ANGLE) + 4} y={T + 12} fill="currentColor" className="text-caption text-muted-foreground">
        {t("自锁", "Self-locking")}
      </text>
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth={1.5} />
      {mark(s.lead, t("导入", "Lead"), forceFactor(s.lead) === Infinity ? "text-destructive" : "text-primary")}
      {mark(s.ret, t("退出", "Return"), "text-scene-modified")}
    </svg>
  )
}

const ratio = (v: number) => (v === Infinity ? "∞" : v.toFixed(2))

const STEPS: StepDef<SnapState, SnapScene>[] = [
  {
    title: t("卡扣怎么扣上", "How a snap fit goes together"),
    label: t("扣合", "Snap"),
    say: t(
      "零件 A 上立着一根悬臂梁，顶端带钩。零件 B 压下来，顺着钩子的斜面把梁推开。滑过钩尖以后，梁弹回原位，钩子扣住 B。装好后梁不再受力，要算的只是装配那一下。",
      "A cantilever beam with a hook on its end stands on part A. Part B comes down, and its edge rides the hook's slope and pushes the beam aside. Past the tip, the beam springs back and the hook holds B. Once assembled the beam is unloaded: what you size is that one moment of assembly.",
    ),
    // B comes down at 「压下来」 and pushes the arm aside up to the tip; past it at 「滑过钩尖」, it snaps home.
    show: ({ c, at }) => {
      at(0.2, () => c.toTip(2600))
      at(0.46, () => c.progressTo(1, 800))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("装配进度", "Assembly progress")}
          unit=""
          value={Math.round(s.progress * 100) / 100}
          min={0}
          max={1}
          step={0.01}
          onChange={(v) => c.setProgress(v)}
        />
        <Readout label={t("钩子此刻被推开", "Hook pushed aside now")} value={c.pushed().toFixed(2)} unit="mm" />
      </>
    ),
    body: byLocale(
      <>
        <p>梁被推开最多，是 B 的边正好压在钩尖上的时候：这时推开的距离等于钩深 y。下一步算应变，用的就是这个最大值。</p>
        <p>装好以后梁最好完全不受力。塑料一直受力会慢慢蠕变、松弛，一直顶着劲的卡扣，时间长了就扣不紧了。</p>
      </>,
      <>
        <p>The beam is pushed aside furthest when B's edge sits right on the hook's tip: then it's pushed aside by exactly the hook depth y. That maximum is what the next step sizes the strain from.</p>
        <p>Once assembled, the beam should carry no load at all. Plastic under constant load slowly creeps and relaxes, so a snap that is always under strain loosens over time.</p>
      </>,
    ),
    task: {
      label: t("想自己试：拖装配进度把 B 扣上，留意梁在哪一刻弯得最厉害", "If you like: drag the assembly progress to snap B on, and watch when the beam bends the most"),
      done: (s) => s.snapped,
    },
  },
  {
    title: t("最大应变：ε = 1.5 · t · y / L²", "Peak strain: ε = 1.5 · t · y / L²"),
    label: t("应变", "Strain"),
    say: t(
      "钩子被推开的距离就是钩深 y。根部的应变约等于 1.5 乘厚度 t 乘钩深 y，再除以梁长 L 的平方。梁越短、越厚，应变越大。超过材料的许用应变，根部就可能发白、开裂，或者弹不回原位。把梁加长到 14 mm，应变就回到许用值以内。",
      "The hook is pushed aside by its depth y. The root strain is about 1.5 times the thickness t times y, divided by the square of the length L. The shorter and thicker the beam, the higher the strain. Past the material's permissible strain, the root may whiten, crack, or not spring back. Lengthen the beam to 14 mm, and the strain is back within the limit.",
    ),
    // Starts over the limit (2.92% against 2.5%); 「加长到 14 mm」 brings it to 2.14%.
    show: ({ c, at }) => at(0.84, () => c.dimsTo({ L: 14 })),
    params: ({ s, c }) => (
      <>
        <Dims s={s} c={c} />
        <StrainMeter s={s} />
        <StrainHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>常见的误解是梁越厚越结实、越不容易断。卡扣被推开的距离由钩深定死，厚梁弯同样的距离，外层纤维拉得更多：应变和 t 成正比。</p>
        <p>所以要降应变，先加长梁（应变和 L² 成反比），再考虑减薄、减小钩深。梁的颜色是此刻的应变：根部最大，往上越来越小。</p>
      </>,
      <>
        <p>
          A common belief is that a thicker beam is stronger and less likely to break. But how far a snap is pushed aside is fixed by the hook depth, and a thicker beam bent by the same amount stretches its outer
          fibre more: strain is proportional to t.
        </p>
        <p>So to lower the strain, lengthen the beam first (strain goes with 1/L²), then think about thinning it or a shallower hook. The beam is coloured by the strain right now: highest at the root, falling off above.</p>
      </>,
    ),
    task: {
      label: t("想自己试：把梁调短或调厚，看它从哪里开始超过许用值", "If you like: make the beam shorter or thicker and see where it goes past the limit"),
      done: (s) => s.sawOver,
    },
    extra: ({ s, c }) => (
      <Predict
        question={t("其他不变，梁长 L 加倍，根部应变变成多少？", "With everything else the same, what happens to the root strain if you double the length L?")}
        options={byLocale(["一半", "四分之一", "不变"], ["Half", "A quarter", "No change"])}
        answer={1}
        explain={t(
          "应变和 L² 成反比，L 加倍应变变成四分之一。加长梁是降应变最有效的办法，前提是空间放得下。",
          "Strain goes with 1/L², so doubling L cuts it to a quarter. A longer beam is the most effective way to lower strain, if there's room for it.",
        )}
        onReveal={() => c.setDims({ L: Math.min(24, s.L * 2) })}
      />
    ),
    note: t(
      "公式来自 Covestro（原 Bayer）《Snap-Fit Joints for Plastics》表 1 的 y = 0.67 · ε · L² / t，是简化的梁理论，假设对面的零件不变形。拿它做估算，最后以样件实测为准。",
      "The formula is y = 0.67 · ε · L² / t from table 1 of Covestro's (formerly Bayer's) Snap-Fit Joints for Plastics: simplified beam theory, assuming the mating part doesn't flex. Use it to estimate, and confirm on samples.",
    ),
    noteTitle: t("出处", "Source"),
  },
  {
    title: t("根部要倒圆", "Round the root"),
    label: t("根部圆角", "Root fillet"),
    say: t(
      "梁根部是应变最大的地方，这里的内角要倒圆。尖角会让应力集中，实际应变比公式算的大得多，裂纹多从这里开始。经验上圆角至少 0.38 mm，常取梁厚的一半。",
      "The root is where the strain peaks, so its inside corners need rounding. A sharp corner concentrates stress: the real strain is far above the formula's, and cracks usually start there. As a rule of thumb, make the radius at least 0.38 mm, often about half the beam's thickness.",
    ),
    // The corner is sharp until 「经验上圆角至少」, then rounds to R1 (half of t = 2).
    show: ({ c, at }) => at(0.72, () => c.dimsTo({ r: 1 }, 1000)),
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("根部圆角 R", "Root radius R")} value={s.r} min={0} max={2} step={0.05} onChange={(v) => c.setDims({ r: v })} />
        <ParamSlider className="px-0" label={t("根部厚 t", "Root thickness t")} value={s.t} min={1} max={3.5} step={0.1} onChange={(v) => c.setDims({ t: v })} />
        <Readout label={t("圆角 / 梁厚", "Radius / thickness")} value={(s.r / s.t).toFixed(2)} />
        {s.r < MIN_R ? (
          <Hint tone="warning">
            {t(
              `尖角：应力集中在根部这条棱上，装配时裂纹从这里开始。公式里没有这一项，算出来的应变再低也救不了它。圆角至少 ${MIN_R} mm。`,
              `A sharp corner: stress concentrates along this edge at the root, and cracks start here during assembly. The formula has no term for it, so a low calculated strain won't save it. Make the radius at least ${MIN_R} mm.`,
            )}
          </Hint>
        ) : (
          s.r < s.t / 2 && (
            <Hint>
              {t(`够了最低要求；常见的做法是取到梁厚的一半，这里是 ${+(s.t / 2).toFixed(2)} mm。`, `That meets the minimum; a common practice is about half the thickness, here ${+(s.t / 2).toFixed(2)} mm.`)}
            </Hint>
          )
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>公式按理想的梁算，没有应力集中这一项。圆角降的是尖角处额外多出来的那一截局部应变，所以面板上公式算出的值不变，根部真实的应变变小。</p>
        <p>两侧的内角都要倒圆。钩子那一面在装配时受拉，裂纹最容易从那一侧的根部开始。</p>
      </>,
      <>
        <p>The formula is for an ideal beam and has no term for stress concentration. A fillet removes the extra local strain a sharp corner adds, so the formula's value in the panel stays the same while the real strain at the root drops.</p>
        <p>Round both inside corners. The hook side is stretched during assembly, and cracks most often start at its root.</p>
      </>,
    ),
    task: { label: t("想自己试：把圆角拖到 0.38 mm 以下，看根部", "If you like: drag the radius under 0.38 mm and look at the root"), done: (s) => s.sawSharp },
    extra: ({ c }) => (
      <Predict
        question={t("根部圆角从 0 加到 1 mm，公式算出的最大应变会怎样？", "Take the root radius from 0 to 1 mm. What happens to the peak strain the formula gives?")}
        options={byLocale(["变小", "不变", "变大"], ["It drops", "No change", "It rises"])}
        answer={1}
        explain={t(
          "公式里没有圆角这一项，算出来的值不变。圆角降的是尖角处的应力集中：公式值不变，根部真实的局部应变变小。",
          "The formula has no term for the fillet, so its value doesn't change. The fillet lowers the stress concentration at the corner: the formula's value stays, the real local strain at the root drops.",
        )}
        onReveal={() => c.setDims({ r: 1 })}
      />
    ),
    note: t(
      "0.38 mm（0.015 in）出自 Covestro（原 Bayer）《Snap-Fit Joints for Plastics》。「取梁厚的一半左右」是注塑件内圆角常见的经验做法，不是标准。",
      "0.38 mm (0.015 in) is from Covestro's (formerly Bayer's) Snap-Fit Joints for Plastics. “About half the thickness” is a common rule of thumb for inside corners on molded parts, not a standard.",
    ),
    noteTitle: t("出处", "Source"),
  },
  {
    title: t("渐缩梁", "A tapered beam"),
    label: t("渐缩", "Taper"),
    say: t(
      "等截面梁的应变全堆在根部，上半段几乎不出力。钩深加到 2 mm，这根梁就超了。让厚度从根部减到钩子处的一半，应变分布得更均匀，根部应变约降到原来的 61%，又能通过。",
      "In a constant-section beam the strain piles up at the root and the upper half hardly works. Deepen the hook to 2 mm, and this beam is over the limit. Let the thickness fall to half at the hook: the strain spreads more evenly, the root strain drops to about 61%, and it passes again.",
    ),
    // 「钩深加到 2 mm」: 3.06% against 2.5%; 「减到一半」: 1.87%.
    show: ({ c, at }) => {
      at(0.3, () => c.dimsTo({ y: 2 }))
      at(0.6, () => c.showTaper(true))
    },
    params: ({ s, c }) => (
      <>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-small font-medium">{t("梁", "Beam")}</span>
          <Segmented
            size="sm"
            aria-label={t("梁", "Beam")}
            value={s.tapered ? "taper" : "const"}
            onValueChange={(v) => c.setTapered(v === "taper")}
            options={[
              { value: "const", label: t("等截面", "Constant") },
              { value: "taper", label: t("渐缩到一半", "Tapered to half") },
            ]}
          />
        </div>
        <ParamSlider className="mt-2 px-0" label={t("钩深 y", "Hook depth y")} value={s.y} min={0.5} max={2.5} step={0.1} onChange={(v) => c.setDims({ y: v })} />
        <StrainMeter s={s} />
        <StrainHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>渐缩不改根部：根部还是 t，减薄的是往上的部分，梁的上半段也开始分担变形。</p>
        <p>Covestro 的说法反过来：同样的许用应变下，渐缩到一半的梁，许用钩深能多出 60% 以上。</p>
      </>,
      <>
        <p>The taper leaves the root alone: it's still t there, and only the beam above gets thinner, so its upper half starts to share the bending.</p>
        <p>Covestro puts it the other way round: for the same permissible strain, a beam tapered to half can take a hook more than 60% deeper.</p>
      </>,
    ),
    task: { label: t("想自己试：两种梁来回切换，比较颜色和读数", "If you like: switch between the two beams and compare the colors and readings"), done: (s) => s.triedTaper && s.triedConst },
    extra: ({ s }) => (
      <div className="mt-3">
        <Readout label={t("等截面", "Constant")} value={pct(strainAt({ ...s, tapered: false }, s.y) * 100)} unit="%" />
        <Readout label={t("渐缩", "Tapered")} value={pct(strainAt({ ...s, tapered: true }, s.y) * 100)} unit="%" />
      </div>
    ),
    note: t(
      "渐缩加在梁的背面，钩子那一面保持竖直：这样钩子下面那一面能从下方脱模（最后一步会看到）。也可以让宽度渐缩。",
      "The taper goes on the back of the beam and the hook side stays vertical, so the face under the hook can release downward (you'll see why in the last step). Tapering the width works too.",
    ),
    noteTitle: t("设计细节", "Design detail"),
  },
  {
    title: t("材料的许用应变", "The material's permissible strain"),
    label: t("许用应变", "Strain limit"),
    say: t(
      "许用应变看材料，也看用法。这些是设计指南给的经验值：PC 和 ABS 的合金只装一次约 2.5%，要反复拆装只取六成左右，这根梁就超了。换成 PC，一次约 4%，取六成也有 2.4%，又能通过。",
      "Permissible strain depends on the material and on the use. These are rule-of-thumb values from a design guide: a PC/ABS blend allows about 2.5% when assembled once, and only about 60% of that when taken apart often, which this beam exceeds. Switch to PC: about 4% once, still 2.4% at 60%, and it passes again.",
    ),
    // 「反复拆装」: 1.87% against 1.5%; 「换成 PC」: against 2.4%.
    show: ({ c, at }) => {
      at(0.52, () => c.setRepeated(true))
      at(0.74, () => c.setMaterial("pc"))
    },
    params: ({ s, c }) => (
      <>
        <div className="mt-2 text-small font-medium">{t("材料", "Material")}</div>
        <Segmented size="sm" className="mt-1.5" aria-label={t("材料", "Material")} value={s.material} onValueChange={(v) => c.setMaterial(v)} options={MATERIAL_OPTIONS} />
        <div className="mt-3 flex items-center gap-3">
          <span className="text-small font-medium">{t("用法", "Use")}</span>
          <Segmented
            size="sm"
            aria-label={t("用法", "Use")}
            value={s.repeated ? "repeat" : "once"}
            onValueChange={(v) => c.setRepeated(v === "repeat")}
            options={[
              { value: "once", label: t("装一次", "Assembled once") },
              { value: "repeat", label: t(`反复拆装 × ${REPEAT}`, `Repeated × ${REPEAT}`) },
            ]}
          />
        </div>
        <StrainMeter s={s} />
        <StrainHint s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>反复变形会累积损伤。所以要经常拆装的卡扣，比如电池盖，只取一次装配值的约 60%，别直接用表里的数。</p>
        <p>加玻纤的料更硬，许用应变反而更低：PC+GF20 约 2%，只有纯 PC 的一半。</p>
      </>,
      <>
        <p>Repeated flexing accumulates damage. So a snap that is opened often, such as a battery cover, uses only about 60% of the single-assembly value: don't take the table value as it is.</p>
        <p>Glass fibre makes the plastic stiffer and its permissible strain lower: about 2% for PC+GF20, half of plain PC.</p>
      </>,
    ),
    task: {
      label: t("想自己试：换成 ABS、反复拆装，再调尺寸让它重新通过", "If you like: switch to ABS, repeated, and adjust the sizes until it passes again"),
      done: (s) => s.material === "abs" && s.repeated && passes(s),
    },
    extra: ({ s, c }) => <Dims s={s} c={c} />,
    note: t(
      "数值来自 Covestro（原 Bayer）《Part and Mold Design》表 4-1：23 °C 下一次装配的短时许用应变（PA 干态 4%，调湿 6%；PC+GF20 指含 20% 玻纤的 PC）。这些是设计用的经验值，不同牌号、温度、玻纤含量都会变，以所用牌号的材料商数据为准。",
      "Values from table 4-1 of Covestro's (formerly Bayer's) Part and Mold Design guide: short-term permissible strain for a single assembly at 23 °C (PA 4% dry, 6% conditioned; PC+GF20 is PC with 20% glass fibre). They are rules of thumb for design and change with grade, temperature and glass content: use the supplier's data for your grade.",
    ),
    noteTitle: t("数据来源", "Data source"),
  },
  {
    title: t("导入角和退出角", "Lead angle and return angle"),
    label: t("钩子角度", "Hook angles"),
    say: t(
      "导入角管装配力，退出角管拆开的力，角度越大，力越大。按这里取的摩擦系数，大过约 59 度就自锁。退出角 90 度，拉不下来，只能拨开钩子；改成 45 度，一拉就开。导入角太大，就压不进去。",
      "The lead angle sets the force to put it together, the return angle the force to pull it apart, and the larger the angle, the larger the force. With the friction assumed here, past about 59° it self-locks. A 90° return won't pull off: the hook has to be pushed back. At 45° it comes off with a pull. A lead angle that large won't go on at all.",
    ),
    // 「退出角 90 度」: a pull that doesn't let go; 「改成 45 度」: it comes off; 「导入角太大」: back on at 60°, stuck on the lead face.
    show: ({ c, at }) => {
      at(0.5, () => c.pullOff())
      at(0.71, () => {
        c.setAngles({ ret: 45 })
        c.pullOff()
      })
      at(0.86, () => {
        c.setAngles({ lead: 60 })
        c.assemble(1400)
      })
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("导入角", "Lead angle")} unit="°" value={s.lead} min={15} max={75} onChange={(v) => c.setAngles({ lead: v })} />
        <ParamSlider className="px-0" label={t("退出角", "Return angle")} unit="°" value={s.ret} min={30} max={90} onChange={(v) => c.setAngles({ ret: v })} />
        <ForceChart s={s} />
        <div className="mt-1">
          <Readout label={t("装配力 / P", "Mating force / P")} value={ratio(forceFactor(s.lead))} tone={forceFactor(s.lead) === Infinity ? "warning" : undefined} />
          <Readout label={t("拆开力 / P", "Separating force / P")} value={ratio(forceFactor(s.ret))} tone={forceFactor(s.ret) === Infinity ? "warning" : undefined} />
        </div>
        {forceFactor(s.lead) === Infinity && (
          <Hint tone="warning">
            {t(
              `导入角 ${s.lead}° 过了自锁角（约 ${lock}°）：压得再用力，摩擦也把斜面卡死，钩子推不开，装不上。把导入角调小。`,
              `A ${s.lead}° lead angle is past the self-locking angle (about ${lock}°): however hard you press, friction locks the slope, the hook isn't pushed aside, and it won't go on. Make the lead angle smaller.`,
            )}
          </Hint>
        )}
        {forceFactor(s.ret) === Infinity && (
          <Hint tone="warning">
            {t(
              `退出角 ${s.ret}° 也过了自锁角：拉不开，是永久连接。要能拆（电池盖、检修口），退出角要小于约 ${lock}°，拆开力在样件上实测。`,
              `A ${s.ret}° return angle is past it too: it won't pull apart, which makes a permanent joint. To make it separable (a battery cover, an access hatch), keep the return angle under about ${lock}° and measure the pull-off force on samples.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>两个力算法相同：W = P · (μ + tan α) / (1 − μ · tan α)，P 是把梁推开的力。α 从装配方向量起：0° 是竖直的面，90° 是平的台阶。</p>
        <p>μ · tan α 到 1，分母为零，就是自锁，所以自锁角只看摩擦系数：μ 越大，自锁来得越早。退出角 90° 的永久连接，要拆只能用手或工具把钩子拨开。</p>
      </>,
      <>
        <p>Both forces follow the same formula: W = P · (μ + tan α) / (1 − μ · tan α), where P is the force that bends the beam aside. α is measured from the insertion direction: 0° is a vertical face, 90° a flat step.</p>
        <p>
          Once μ · tan α reaches 1 the denominator is zero: that's self-locking, so the self-locking angle depends only on the friction: the higher μ, the sooner it locks. A permanent joint with a 90° return angle
          comes apart only if you push the hook back by hand or with a tool.
        </p>
      </>,
    ),
    task: {
      label: t("想自己试：各拉一次，一个能拆的退出角，一个自锁的", "If you like: pull once with a separable return angle and once with a self-locking one"),
      done: (s) => s.pulledSeparable && s.pulledLocked,
    },
    extra: ({ s, c }) =>
      s.jammed ? (
        <Hint>{t("先把导入角调回自锁角以下，B 才装得上。", "Bring the lead angle back under the self-locking angle first, so B goes on.")}</Hint>
      ) : (
        <Button size="sm" variant="secondary" className="mt-3" onClick={() => c.pullOff(true)}>
          <MoveUp />
          {t("往上拉", "Pull off")}
        </Button>
      ),
    note: t(
      `μ 取 ${MU}：Covestro 表 3 里 PC 对钢约 0.45–0.55，同种塑料互相摩擦再乘约 1.2。μ 越大，自锁角越小（这里约 ${lock}°）。实际拆开力还受梁的变形和倒圆影响，以样件实测为准。`,
      `μ is ${MU}: Covestro's table 3 gives about 0.45–0.55 for PC on steel, times about 1.2 for two parts of the same plastic. The higher μ, the lower the self-locking angle (about ${lock}° here). The real pull-off force also depends on how the beam deforms and on edge radii: measure it on samples.`,
    ),
    noteTitle: t("摩擦系数", "Friction"),
  },
  {
    title: t("钩子本身就是倒扣", "The hook is an undercut"),
    label: t("倒扣", "Undercut"),
    say: t(
      "钩子下面那一面朝下，正下方是底板：型腔向上拔不出它，型芯向下也被底板挡住，这就是倒扣。常用做法是在钩子正下方的底板上开个窗，让型芯穿过窗口，从下面成形钩子，开模时原路退回。开不了窗，才用滑块。",
      "The face under the hook looks down, and right below it is the base: the cavity can't pull it out upward, and a core moving down is blocked by the base. That's an undercut. The usual answer is a window in the base right under the hook: a core comes up through it to form the hook from below, and drops back the way it came. Only where a window can't go do you use a slide.",
    ),
    // 「拔不出它」: the mould stays shut; 「开个窗」: the window; 「原路退回」: the core pin drops back through it.
    show: ({ c, at }) => {
      at(0.18, () => c.openMould())
      at(0.56, () => c.showMould("window"))
      at(0.78, () => c.openMould())
    },
    params: ({ s, c }) => (
      <>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-small font-medium">{t("钩子下面", "Under the hook")}</span>
          <Segmented
            size="sm"
            aria-label={t("钩子下面", "Under the hook")}
            value={s.mould}
            onValueChange={(v: Mould) => c.setMould(v)}
            options={[
              { value: "none", label: t("不处理", "Nothing") },
              { value: "window", label: t("底板开窗", "Window in base") },
              { value: "slide", label: t("滑块", "Slide") },
            ]}
          />
        </div>
        {s.mould === "none" && (
          <Hint tone="warning">
            {t(
              "不处理就开不了模：型腔往上走，钩子下面那块钢被钩子挡住；往下走又被底板挡住。加大拔模角也没用，倒扣不是斜度的问题。",
              "Left as it is, the mould can't open: the steel under the hook is caught by the hook going up and by the base going down. More draft won't help: an undercut isn't a matter of slope.",
            )}
          </Hint>
        )}
        {s.mould === "window" && (
          <Hint>
            {t(
              "窗口让零件 A 多了一个孔：有密封、防尘或外观要求时要先确认。镶针和窗口的对碰面要有拔模。",
              "The window adds a hole to part A: check it first if the part must seal, keep dust out or look clean. The faces where the pin meets the window need draft.",
            )}
          </Hint>
        )}
        {s.mould === "slide" && (
          <Hint>
            {t(
              "滑块也能做，但模具更贵、周期略长；一个零件上卡扣多，滑块就多。",
              "A slide works too, but it costs more and lengthens the cycle a little; with many snaps on one part, the slides multiply.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>判断倒扣：沿开模方向看，零件的每个面都要能被型腔或型芯之一「看见」。钩子下面朝下，只能从下方看见，所以下方要让出一条路。</p>
        <p>开窗以后，钩子那一面的梁直通到窗口里，根部只剩背面一个内角要倒圆。</p>
      </>,
      <>
        <p>To spot an undercut, look along the pull direction: every face of the part must be “seen” by either the cavity or the core. The underside of the hook faces down and can only be seen from below, so the way below has to be clear.</p>
        <p>With the window, the hook side of the beam runs straight down into it, leaving only the inside corner at the back of the root to round.</p>
      </>,
    ),
    task: { label: t("想自己试：换成「滑块」，看它先往哪边退", "If you like: switch to “Slide” and see which way it backs out first"), done: (s) => s.mould === "slide" && s.open >= 1 },
  },
]

/** 思路卡: the order, how to ask an agent for this snap, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定尺寸：按 ε ≈ 1.5 · t · y / L²（渐缩到一半约 0.92 · t · y / L²）估根部应变，对照材料的许用应变，反复拆装取六成",
      "建底板（零件 A），在前视基准面上画梁和钩子的侧面轮廓，沿宽度两侧对称拉伸",
      "钩子：导入面约 30°；要能拆，退出面小于自锁角（约 59°），永久连接做 90°",
      "梁做渐缩：背面斜，钩子那一面保持竖直",
      "根部内角倒圆，至少 0.38 mm，常取梁厚的一半",
      "钩子正下方的底板开窗，让型芯从下面成形钩子；L、t、y、角度、圆角都做成参数",
    ],
    prompt:
      "建一个悬臂卡扣（Z 朝上，装配方向 −Z）：底板 34×24×3，上表面在 Z=0。在前视基准面（XZ）上画梁和钩子的侧面轮廓，沿 Y 两侧对称拉伸 8。梁的正面（钩子那一面，+X 侧）在 X=0，保持竖直；根部厚 2，背面渐缩，到钩子处厚 1；从底板上表面到钩子下沿高 14。钩子朝 +X 伸出 2：退出面与 Z 轴成 45°（要能拆），导入面与 Z 轴成 30°，中间留 0.6 的竖直平台。梁根部与底板相交的内角倒圆 R1。钩子正下方的底板开一个窗口：沿 X 从 0 到 2.4，沿 Y 比梁宽两边各多 0.3。把梁长、根部厚、钩深、导入角、退出角、圆角做成参数 L、t、y、lead、ret、r。材料 PC，要反复拆装：许用应变按设计指南的经验值取 4% × 0.6 = 2.4%，用 ε ≈ 0.92 · t · y / L² 算出根部应变给我看。建完量一下外形尺寸和窗口位置。",
    check: [
      "根部应变有没有算、算得对不对：等截面用 1.5 · t · y / L²，渐缩到一半约 0.92 · t · y / L²；这里约 1.87%，不超过 2.4%",
      "应变超了时改的是什么：应该加长梁、减薄或做渐缩，不是加厚。推开的距离由钩深定死，梁越厚应变越大",
      "许用应变取的是不是反复拆装的值：经常拆的卡扣（电池盖、检修口）取一次装配值的六成左右；这些数是经验值，以牌号数据和样件为准",
      "退出角是不是小于约 59°（按 μ = 0.6）：90° 拆不开，是永久连接；导入角也不能大到压不进去。角度从装配方向（Z 轴）量起",
      "根部内角有没有倒圆、半径是不是至少 0.38 mm：截图上看不出，让它量",
      "钩子下面能不能脱模：窗口是不是在钩子正下方、盖住整个钩子的投影；没开窗就要滑块，加大拔模角解决不了倒扣",
    ],
  },
  {
    order: [
      "Size it first: estimate the root strain with ε ≈ 1.5 · t · y / L² (about 0.92 · t · y / L² tapered to half), against the material's permissible strain; use 60% of it if it's taken apart often",
      "Build the base (part A); on the Front plane, sketch the side profile of the beam and hook, and extrude it symmetric across the width",
      "The hook: a lead face of about 30°; to make it separable, a return face under the self-locking angle (about 59°); 90° for a permanent joint",
      "Taper the beam: slope the back, keep the hook side vertical",
      "Round the inside corners at the root: at least 0.38 mm, often about half the thickness",
      "Cut a window in the base right under the hook, so a core forms the hook from below; make L, t, y, the angles and the radius parameters",
    ],
    prompt:
      "Build a cantilever snap fit (Z up, assembled along −Z): a 34×24×3 base with its top face at Z=0. On the Front plane (XZ), sketch the side profile of the beam and hook and extrude it 8 along Y, symmetric. The beam's front face (the hook side, +X) is at X=0 and stays vertical; it is 2 thick at the root, tapering on the back to 1 at the hook; 14 high from the base's top face to the underside of the hook. The hook sticks out 2 toward +X: a return face at 45° to the Z axis (so it can be taken apart), a lead face at 30° to the Z axis, and a 0.6 vertical land between them. Round the inside corners where the beam meets the base with R1. Cut a window in the base right under the hook: X from 0 to 2.4, and in Y 0.3 wider than the beam on each side. Make the beam length, root thickness, hook depth, lead angle, return angle and radius parameters L, t, y, lead, ret and r. The material is PC, taken apart often: use the design-guide rule of thumb for permissible strain, 4% × 0.6 = 2.4%, and show me the root strain from ε ≈ 0.92 · t · y / L². Measure the overall size and the window's position when you're done.",
    check: [
      "Was the root strain worked out, and right? 1.5 · t · y / L² for a constant section, about 0.92 · t · y / L² tapered to half; about 1.87% here, no more than 2.4%",
      "When the strain was over, what changed? The beam should get longer, thinner or tapered, not thicker: the hook depth fixes how far it's pushed aside, so a thicker beam strains more",
      "Is the permissible strain the one for repeated assembly? A snap opened often (a battery cover, an access hatch) uses about 60% of the single-assembly value; these are rules of thumb: go by your grade's data and by samples",
      "Is the return angle under about 59° (with μ = 0.6)? At 90° it won't come apart: a permanent joint. Nor may the lead angle be so large it won't go on. Angles are measured from the insertion direction (the Z axis)",
      "Are the inside corners at the root rounded, with a radius of at least 0.38 mm? A screenshot won't tell you: have it measured",
      "Can the underside of the hook be molded? Is the window right under the hook, covering its whole footprint? Without one it needs a slide; more draft doesn't fix an undercut",
    ],
  },
)

const lesson: LessonDef<SnapState, SnapScene> = {
  id: "snap-fits",
  codes: ["4.4.6"],
  title: t("卡扣：悬臂梁怎么算、怎么脱模", "Snap fits: sizing a cantilever and molding it"),
  create: (v, emit) => new SnapScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "等截面悬臂卡扣 ε = 1.5 · t · y / L²：应变和厚度、钩深成正比，和梁长平方成反比；厚度渐缩到一半，同样钩深下应变约降到 61%；根部内角倒圆，至少 0.38 mm",
      "许用应变看材料和牌号（Covestro 的经验值，一次装配：PC 4%，PC/ABS 2.5%，ABS 1.8%）；反复拆装取约 60%",
      "导入角管装配力，退出角管能不能拆，μ · tan α 到 1 就自锁；钩子本身是倒扣，在它正下方开窗让型芯成形",
    ],
    [
      "For a constant-section cantilever snap, ε = 1.5 · t · y / L²: strain grows with thickness and hook depth and falls with the square of the length. Tapering to half thickness cuts it to about 61% for the same hook; round the root with at least 0.38 mm",
      "Permissible strain depends on material and grade (Covestro's rules of thumb, single assembly: PC 4%, PC/ABS 2.5%, ABS 1.8%); use about 60% for repeated assembly",
      "The lead angle sets the assembly force and the return angle whether it comes apart: it self-locks once μ · tan α reaches 1. The hook is an undercut: a window under it lets the core form it",
    ],
  ),
  next: {
    to: "/learn/lesson/shell-split",
    label: t("外观件拆件", "Splitting a styled housing"),
    text: t("卡扣和螺丝要连起来的上下壳：分在哪、止口怎么做、从哪边装。", "The two shells that snaps and screws hold together: where to split, how the lip works, which side to assemble from."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      <SceneChip>
        {MATERIALS[s.material].name} · {s.repeated ? t("反复拆装", "repeated") : t("装一次", "once")}
      </SceneChip>
      {s.step >= 1 && s.step <= 4 && (
        <SceneChip tone={passes(s) ? "primary" : undefined}>
          ε {pct(maxStrain(s))}% / {pct(permissible(s))}%
        </SceneChip>
      )}
      {s.step === 6 && <SceneChip>{t("开模方向 ±Z", "Pull direction ±Z")}</SceneChip>}
    </div>
  ),
}

export default lesson
