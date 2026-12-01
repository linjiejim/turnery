import { CircleCheck, CircleX } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { deflection, GEO, junctionDiameter, MAT, mass, ribChecks, ribGap, ribSection, RULE, thicknessFor, type Panel } from "./stiffness-ribs.beam"
import { EXAG, faults, fmt, StiffnessScene, type Fault, type RibState } from "./stiffness-ribs.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.5.2 「刚度直觉：壁厚与筋」: stiffness goes with t³ → thickening costs mass → ribs instead → along
 * the bending → height beats thickness → moulded ribs: not too thick (sink), not too tall (draft thins the
 * tip), not too close (thin steel). Played step by step (docs/specs/2026-11-30-lesson-playback.md): each
 * change is acted out, and turned past the rules of thumb from the original lesson's sources (rib 40–60 %
 * of the wall, at most 3 walls tall, at least 2 walls apart) or laid across, the scene says what goes wrong.
 */

const PLAIN: Panel = { t: 2, n: 0, h: 0, r: 0, d: 0, across: false }
const D0 = deflection(PLAIN)
const M0 = mass(PLAIN)
const T1 = thicknessFor(1)
const M1 = mass({ ...PLAIN, t: T1 })

const pct = (x: number) => Math.round(x * 100)
const mm = (x: number) => String(Math.round(x * 10) / 10)

function Overlay({ s }: { s: RibState }) {
  const d = deflection(s)
  const m = mass(s)
  return (
    <div className="pointer-events-none absolute left-3 top-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        <SceneChip className="max-sm:hidden">{t(`ABS · 跨度 ${GEO.L} mm · 宽 ${GEO.b} mm · 中间压 ${GEO.F} N`, `ABS · span ${GEO.L} mm · width ${GEO.b} mm · ${GEO.F} N at mid-span`)}</SceneChip>
        <SceneChip>{s.section ? t("在跨中剖开", "Cut at mid-span") : t(`变形放大 ${EXAG} 倍`, `Bending drawn ${EXAG}× larger`)}</SceneChip>
      </div>
      <div className="w-fit rounded-lg border bg-popover px-3 py-2 shadow-popover">
        <div className="flex items-baseline gap-4 text-small">
          <span>
            <span className="text-muted-foreground">{t("变形", "Deflection")}</span> <span className={cn("font-mono font-medium tabular", d <= 1 && "text-success")}>{fmt(d)}</span>{" "}
            <span className="text-faint-foreground">mm</span>
          </span>
          <span>
            <span className="text-muted-foreground">{t("质量", "Mass")}</span> <span className="font-mono font-medium tabular">{m.toFixed(1)}</span> <span className="text-faint-foreground">g</span>
          </span>
          <span>
            <span className="text-muted-foreground">{t("刚度", "Stiffness")}</span> <span className="font-mono font-medium tabular">{(D0 / d).toFixed(1)}×</span>
          </span>
        </div>
        <div className="text-caption text-muted-foreground">{t("刚度以 2 mm 平板为 1×", "Stiffness relative to a plain 2 mm plate")}</div>
      </div>
    </div>
  )
}

/** Deflection and mass against wall thickness, both relative to the 2 mm plate. */
function ThickChart({ s }: { s: RibState }) {
  const W = 300
  const H = 150
  const x = (tt: number) => 30 + ((tt - 1.5) / 3.5) * (W - 56)
  const y = (r: number) => 10 + ((2.5 - Math.min(2.5, r)) / 2.5) * (H - 34)
  const ts = Array.from({ length: 36 }, (_, i) => 1.5 + i * 0.1)
  const path = (f: (tt: number) => number) => ts.map((tt, i) => `${i ? "L" : "M"} ${x(tt).toFixed(1)} ${y(f(tt)).toFixed(1)}`).join(" ")
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="mt-3 block text-foreground" aria-label={t("变形和质量随壁厚变化", "Deflection and mass against wall thickness")}>
      {[0, 1, 2].map((r) => (
        <g key={r} className="text-faint-foreground">
          <line x1={30} x2={W - 10} y1={y(r)} y2={y(r)} stroke="currentColor" strokeOpacity={r === 1 ? 0.6 : 0.25} />
          <text x={24} y={y(r) + 4} textAnchor="end" fill="currentColor" className="text-caption tabular">
            {r}×
          </text>
        </g>
      ))}
      {[2, 3, 4, 5].map((tt) => (
        <text key={tt} x={x(tt)} y={H - 8} textAnchor="middle" fill="currentColor" className="text-caption tabular text-muted-foreground">
          {tt} mm
        </text>
      ))}
      <path d={path((tt) => (2 / tt) ** 3)} fill="none" className="text-primary" stroke="currentColor" strokeWidth={2} />
      <path d={path((tt) => tt / 2)} fill="none" className="text-scene-modified" stroke="currentColor" strokeWidth={2} />
      <line x1={x(s.t)} x2={x(s.t)} y1={8} y2={H - 24} stroke="currentColor" strokeDasharray="3 3" />
      <text x={x(4.2)} y={y((2 / 4.2) ** 3) - 6} fill="currentColor" className="text-caption text-primary">
        {t("变形", "Deflection")}
      </text>
      <text x={x(3.9)} y={y(3.9 / 2) - 6} fill="currentColor" className="text-caption text-scene-modified">
        {t("质量", "Mass")}
      </text>
    </svg>
  )
}

type RibKey = "n" | "h" | "r" | "d"

function RibSliders({ s, c, only, maxN = 6 }: { s: RibState; c: StiffnessScene; only: RibKey[]; maxN?: number }) {
  return (
    <div className="mt-2 space-y-0.5">
      {only.includes("n") && <ParamSlider className="px-0" label={t("筋的数量", "Number of ribs")} unit="" value={s.n} min={0} max={maxN} onChange={(v) => c.setRib({ n: v })} />}
      {only.includes("h") && <ParamSlider className="px-0" label={t("筋高", "Rib height")} value={s.h} min={0} max={15} step={0.5} onChange={(v) => c.setRib({ h: v })} />}
      {only.includes("r") && <ParamSlider className="px-0" label={t("筋厚（根部）", "Rib thickness (root)")} value={s.r} min={0.6} max={3} step={0.1} onChange={(v) => c.setRib({ r: v })} />}
      {only.includes("d") && <ParamSlider className="px-0" label={t("拔模角（每侧）", "Draft (each side)")} unit="°" value={s.d} min={0} max={3} step={0.1} onChange={(v) => c.setRib({ d: v })} />}
    </div>
  )
}

/** Why each fault is one, in the panel (the scene labels it in short). */
function faultHint(f: Fault, s: RibState) {
  switch (f) {
    case "across":
      return t(
        "横着放的筋，沿跨度是一段段断开的，弯矩还得靠 2 mm 的板来扛。按梁的模型，它们不加这个方向的刚度，只加重量。",
        "Ribs laid across are broken up along the span, so the 2 mm plate still carries the bending. In the beam model they add no stiffness this way, only mass.",
      )
    case "thick":
      return t(
        `筋厚 ${mm(s.r)} mm，是壁厚的 ${pct(s.r / s.t)}%，超过 ${pct(RULE.ribMax)}%：筋和壁交汇处厚出一截，最后冷却、收缩最多，正面出缩痕。${pct(RULE.ribMin)}–${pct(RULE.ribMax)}% 是经验值。`,
        `The rib is ${mm(s.r)} mm, ${pct(s.r / s.t)}% of the wall, over ${pct(RULE.ribMax)}%: where it meets the wall is noticeably thicker, cools last, shrinks most, and the front sinks. ${pct(RULE.ribMin)}–${pct(RULE.ribMax)}% is a rule of thumb.`,
      )
    case "thin":
      return t(
        `筋厚 ${mm(s.r)} mm，不到壁厚的 ${pct(RULE.ribMin)}%：熔料流进去凝得早，可能充不满；筋也太软。${pct(RULE.ribMin)}% 是常见的下限，也是经验值。`,
        `The rib is ${mm(s.r)} mm, under ${pct(RULE.ribMin)}% of the wall: the melt freezes on its way in and may not fill it, and the rib is too flexible. Around ${pct(RULE.ribMin)}% is the usual lower limit, also a rule of thumb.`,
      )
    case "tall":
      return t(
        `筋高 ${mm(s.h)} mm，是壁厚的 ${(s.h / s.t).toFixed(1)} 倍，超过 ${RULE.height} 倍：又高又薄的筋难灌满、难排气，容易粘在模具里。${RULE.height} 倍是经验值；有的指南按筋根厚算，更保守。`,
        `The rib is ${mm(s.h)} mm tall, ${(s.h / s.t).toFixed(1)} walls, over ${RULE.height}: tall, thin ribs are hard to fill and vent and tend to stick in the mold. ${RULE.height} walls is a rule of thumb; some guides count from the rib's root, which is stricter.`,
      )
    case "pointed":
      return t(
        `每侧 ${mm(s.d)}° 的拔模，两侧在 ${mm(ribSection(s).he)} mm 处就合拢了，筋长不到 ${mm(s.h)} mm。减小拔模角或筋高；根部加厚也行，但别超过壁厚的 ${pct(RULE.ribMax)}%。`,
        `With ${mm(s.d)}° a side, the faces meet at ${mm(ribSection(s).he)} mm, so the rib can't reach ${mm(s.h)} mm. Use less draft or a shorter rib; a thicker root works too, but not over ${pct(RULE.ribMax)}% of the wall.`,
      )
    case "crowded":
      return t(
        `筋间空隙 ${mm(ribGap(s))} mm，不到壁厚的 ${RULE.spacing} 倍：模具里两根筋之间那片钢太薄，热量散不出去，冷却不好。${RULE.spacing} 倍是经验值。`,
        `Only ${mm(ribGap(s))} mm between ribs, under ${RULE.spacing} walls: the steel between them in the mold is too thin to carry the heat away. ${RULE.spacing} walls is a rule of thumb.`,
      )
  }
}

function FaultHints({ s }: { s: RibState }) {
  const list = faults(s)
  if (!list.length) return null
  return (
    <div className="mt-2 space-y-2">
      {list.map((f) => (
        <Hint key={f} tone="warning">
          {faultHint(f, s)}
        </Hint>
      ))}
    </div>
  )
}

function Rules({ s }: { s: RibState }) {
  const k = ribChecks(s)
  const gap = ribGap(s)
  const rows: [boolean, string][] = [
    [!k.thick && !k.thin, t(`筋厚 ${mm(s.r)} mm 是壁厚的 ${pct(s.r / s.t)}%（建议 40–60%）`, `Rib ${mm(s.r)} mm is ${pct(s.r / s.t)}% of the wall (aim for 40–60 %)`)],
    [!k.tall, t(`筋高 ${mm(s.h)} mm 是壁厚的 ${(s.h / s.t).toFixed(1)} 倍（不超过 ${RULE.height} 倍）`, `Rib height ${mm(s.h)} mm is ${(s.h / s.t).toFixed(1)}× the wall (no more than ${RULE.height}×)`)],
    [!k.pointed, t(`筋顶 ${Math.max(0, ribSection(s).tip).toFixed(2)} mm（拔模后还有厚度）`, `Tip ${Math.max(0, ribSection(s).tip).toFixed(2)} mm (some left after the draft)`)],
    [
      !k.crowded,
      Number.isFinite(gap)
        ? t(`筋间空隙 ${mm(gap)} mm（不小于 ${RULE.spacing} 倍壁厚）`, `Gap between ribs ${mm(gap)} mm (at least ${RULE.spacing}× the wall)`)
        : t(`筋间空隙不小于 ${RULE.spacing} 倍壁厚`, `Space between ribs at least ${RULE.spacing}× the wall`),
    ],
    [deflection(s) <= 1, t(`变形 ${fmt(deflection(s))} mm（不超过 1 mm）`, `Deflection ${fmt(deflection(s))} mm (1 mm at most)`)],
  ]
  return (
    <ul className="mt-3 space-y-1 text-small">
      {rows.map(([ok, text]) => (
        <li key={text} className={cn("flex items-start gap-1.5", ok ? "text-success" : "text-warning")}>
          {ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" /> : <CircleX className="mt-0.5 size-4 shrink-0" />}
          <span>{text}</span>
        </li>
      ))}
    </ul>
  )
}

const STEPS: StepDef<RibState, StiffnessScene>[] = [
  {
    title: t("加厚一倍，变形变成几分之一？", "Double the wall: what happens to the deflection?"),
    label: t("壁厚", "Wall"),
    say: t(
      "这块 ABS 板厚 2 mm，两端架在支撑上，跨度 150 mm。中间压 10 牛，大约一根手指用力按，它弯下去 5.7 mm。板的弯曲刚度和厚度的三次方成正比：加厚到 4 mm，变形只剩八分之一。",
      "This ABS plate is 2 mm thick, resting on supports 150 mm apart. Press 10 N on the middle, about a firm push with one finger, and it bends 5.7 mm. Bending stiffness goes with the cube of the thickness: at 4 mm, only an eighth of the bending is left.",
    ),
    // 「加厚到 4 mm」 is said about three quarters in.
    show: ({ c, at }) => at(0.74, () => c.thickenTo(4)),
    params: ({ s, c }) => (
      <ParamSlider
        className="mt-2 px-0"
        label={t("壁厚", "Wall thickness")}
        value={s.t}
        min={1.5}
        max={5}
        step={0.1}
        onChange={(v) => c.setT(v)}
        hint={t(`变形和壁厚的三次方成反比：现在是 2 mm 时的 ${((2 / s.t) ** 3).toFixed(2)} 倍`, `Deflection goes as 1 / t³: now ${((2 / s.t) ** 3).toFixed(2)} times the 2 mm plate's`)}
      />
    ),
    body: byLocale(
      <>
        <p>板受力弯曲，弯多少取决于两样东西：材料有多硬（弹性模量 E），截面是什么形状（惯性矩 I）。变形和 E·I 成反比。</p>
        <p>对宽 b、厚 t 的平板，I = b·t³/12。厚度翻倍，I 变成 2³ = 8 倍，重量却只翻一倍。</p>
      </>,
      <>
        <p>How far a plate bends under a load depends on two things: how stiff the material is (its modulus E) and the shape of the cross-section (its second moment of area I). Deflection goes as 1 / (E·I).</p>
        <p>For a flat plate of width b and thickness t, I = b·t³/12. Double the thickness and I becomes 2³ = 8 times larger, while the mass only doubles.</p>
      </>,
    ),
    task: { label: t("自己拖一下壁厚，看变形和质量各涨多快", "Drag the wall thickness yourself and see how fast deflection and mass change"), done: (s) => s.tChanged },
    extra: ({ c }) => (
      <Predict
        question={t("壁厚从 2 mm 加到 3 mm，弯曲刚度大约变成几倍？", "A wall goes from 2 mm to 3 mm. Roughly how many times stiffer in bending is the plate?")}
        options={byLocale(["1.5 倍：和厚度成正比", "2.25 倍：和厚度的平方成正比", "约 3.4 倍：和厚度的三次方成正比"], ["1.5×: in proportion to thickness", "2.25×: with the square of thickness", "About 3.4×: with the cube of thickness"])}
        answer={2}
        explain={t(
          `I = b·t³/12，所以刚度和 t³ 成正比：(3/2)³ ≈ 3.4。变形从 ${fmt(D0)} mm 降到 ${fmt(D0 / 3.375)} mm，重量只多 50%。`,
          `I = b·t³/12, so stiffness goes with t³: (3/2)³ ≈ 3.4. The deflection drops from ${fmt(D0)} mm to ${fmt(D0 / 3.375)} mm, and the mass rises only 50%.`,
        )}
        onReveal={() => c.thickenTo(3)}
      />
    ),
    note: t(
      `数值按简支梁公式 δ = F·L³ / (48·E·I) 算，E 取 ${MAT.E / 1000} GPa（ABS 的典型值，牌号不同在 2.0–2.6 GPa 之间），忽略了剪切变形和板沿宽度方向的弯曲。`,
      `Numbers come from the simply supported beam formula δ = F·L³ / (48·E·I), with E = ${MAT.E / 1000} GPa (typical for ABS; grades range from about 2.0 to 2.6 GPa), ignoring shear deflection and bending across the width.`,
    ),
    noteTitle: t("怎么算的", "How it's computed"),
  },
  {
    title: t("刚度来得便宜，重量来得贵", "Stiffness comes cheap, mass doesn't"),
    label: t("重量", "Mass"),
    say: t(
      "只靠加厚，要把变形压到 1 mm 以内，得加到 3.6 mm，重量多了近八成。注塑件更怕厚：冷却时间大约随壁厚的平方变长，厚的地方还容易缩痕、翘曲。",
      "Thickening alone, it takes 3.6 mm to get the bending under 1 mm: nearly 80% more mass. A molded part likes thickness even less: cooling time grows roughly with the square of the wall, and thick spots sink and warp.",
    ),
    // 「得加到 3.6 mm」 a little before a third.
    show: ({ c, at }) => at(0.28, () => c.thickenTo(T1)),
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("壁厚", "Wall thickness")} value={s.t} min={1.5} max={5} step={0.1} onChange={(v) => c.setT(v)} />
        <ThickChart s={s} />
        <div className="text-caption text-muted-foreground">{t("相对 2 mm 平板：蓝线是变形，橙线是质量", "Relative to the 2 mm plate: blue is deflection, orange is mass")}</div>
        <div className="mt-2">
          <Readout label={t("质量比 2 mm 多", "Mass over the 2 mm plate")} value={`${pct(mass(s) / M0 - 1)}`} unit="%" />
          <Readout label={t("冷却时间，约为 2 mm 的", "Cooling time, about")} value={((s.t / 2) ** 2).toFixed(1)} unit={t("倍", "×")} tone={s.t > 3 ? "warning" : undefined} />
        </div>
        {s.n === 0 && deflection(s) <= 1 && (
          <Hint>
            {t(
              `要 ${T1.toFixed(1)} mm 才够：质量从 ${M0.toFixed(0)} g 变成 ${M1.toFixed(0)} g，多了 ${pct(M1 / M0 - 1)}%。下一步换个办法。`,
              `It takes ${T1.toFixed(1)} mm: the mass goes from ${M0.toFixed(0)} g to ${M1.toFixed(0)} g, ${pct(M1 / M0 - 1)}% more. Next, another way.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>刚度按厚度的三次方涨，重量只按一次方涨，单看这两条，加厚很划算。贵在注塑：料多、周期长、厚处缩痕翘曲；外形尺寸也常常不许你往里加厚。</p>
        <p>冷却时间随壁厚平方变长，是粗略的经验关系，具体还看材料和模具。</p>
      </>,
      <>
        <p>
          Stiffness rises with the cube of the thickness and mass only in proportion to it, so on those two counts thickening is a bargain. The cost is in the molding: more material, a longer cycle, sink and warp
          in thick areas. And the outside dimensions often leave no room to thicken inwards.
        </p>
        <p>Cooling time growing with the square of the wall is a rough rule of thumb; material and mold decide the rest.</p>
      </>,
    ),
    task: { label: t("把壁厚拖回 2 mm，再自己找出刚好够 1 mm 的厚度", "Drag the wall back to 2 mm, then find the thickness that just makes 1 mm"), done: (s) => s.reached },
  },
  {
    title: t("用筋代替加厚", "Ribs instead of a thicker wall"),
    label: t("加筋", "Ribs"),
    say: t(
      "换个办法：壁厚还是 2 mm，在背面顺着跨度加 3 根筋，高 6 mm。变形降到 0.72 mm，重量只多 12%，加厚要多近八成。筋把材料放到离中性层远的地方，那里的材料最出刚度。",
      "Another way: keep the wall at 2 mm and add 3 ribs on the back along the span, 6 mm tall. The bending drops to 0.72 mm for only 12% more mass, where thickening took nearly 80%. Ribs put material far from the neutral axis, where it adds the most stiffness.",
    ),
    // 「加 3 根筋」 about a quarter in.
    show: ({ c, at }) => at(0.24, () => c.grow(3, 6)),
    params: ({ s, c }) => (
      <>
        <RibSliders s={s} c={c} only={["n", "h"]} />
        <div className="mt-2">
          <Readout label={t("加筋方案", "With ribs")} value={mass(s).toFixed(1)} unit="g" tone={s.n > 0 && deflection(s) <= 1 ? "success" : undefined} />
          <Readout label={t(`加厚到 ${T1.toFixed(1)} mm`, `Thickened to ${T1.toFixed(1)} mm`)} value={M1.toFixed(1)} unit="g" />
        </div>
        <div className="text-caption text-muted-foreground">{t("加厚方案按变形 1 mm 算", "The thickened plate is sized for a deflection of 1 mm")}</div>
        <FaultHints s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>筋是立在板背面的薄板。I 里每一块材料按它到中性层距离的平方加权，筋把材料放到了离中性层很远的地方，所以很少的料就换来很大的刚度。</p>
        <p>中性层是弯曲时既不伸长也不缩短的那一层：平板在厚度中间，加了筋就往筋那边移。</p>
      </>,
      <>
        <p>A rib is a thin wall standing on the back of the plate. In I, every bit of material is weighted by the square of its distance from the neutral axis, and a rib puts material far from it: a little material buys a lot of stiffness.</p>
        <p>The neutral axis is the layer that neither stretches nor shortens as it bends: mid-thickness in a plain plate, moving toward the ribs once they're added.</p>
      </>,
    ),
    task: { label: t("只用 2 根筋，把变形压到 1 mm 以内", "With only 2 ribs, get the deflection under 1 mm"), done: (s) => s.n === 2 && !s.across && deflection(s) <= 1 },
    extra: ({ c }) => (
      <Predict
        question={t("把这 3 根筋转 90°，横跨在板上。变形会怎样？", "Turn these 3 ribs through 90° so they run across the plate. What happens to the deflection?")}
        options={byLocale(["和顺着放一样小", "几乎回到没有筋的时候，只是更重了", "比没有筋时还大"], ["It stays as small as before", "It goes back to about the plain plate's, only heavier", "It gets bigger than with no ribs"])}
        answer={1}
        explain={t(
          "沿跨度方向看，横筋只是一段一段的凸块，弯矩还得靠 2 mm 的板来扛。按梁的模型，横筋不增加这个方向的刚度。",
          "Seen along the span, cross ribs are just a row of separate lumps; the 2 mm plate still carries the bending. In the beam model they add no stiffness in this direction.",
        )}
        onReveal={() => c.setAcross(true)}
      />
    ),
    terms: ["rib"],
  },
  {
    title: t("筋要顺着弯的方向", "Ribs must run with the bending"),
    label: t("方向", "Direction"),
    say: t(
      "筋要顺着弯曲的方向才管用。把这 3 根筋转 90°，横着放：沿跨度看，它们是一段段断开的凸块。变形几乎回到没有筋的时候，只是更重了。",
      "Ribs only help when they run the way the part bends. Turn these 3 ribs through 90° so they lie across: seen along the span, they're a row of separate lumps. The bending goes back to about the plain plate's, only heavier.",
    ),
    // 「转 90°」 a little before a third.
    show: ({ c, at }) => at(0.3, () => c.turn(true)),
    params: ({ s, c }) => (
      <>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-small font-medium">{t("筋的方向", "Rib direction")}</span>
          <Segmented
            size="sm"
            aria-label={t("筋的方向", "Rib direction")}
            value={s.across ? "across" : "along"}
            onValueChange={(v) => c.setAcross(v === "across")}
            options={[
              { value: "along", label: t("顺着跨度", "Along the span") },
              { value: "across", label: t("横跨", "Across") },
            ]}
          />
        </div>
        <FaultHints s={s} />
      </>
    ),
    body: byLocale(
      <p>真实的面板两个方向都会弯，所以筋常做成井字或放射状；这里只看一个方向的梁，规律是一样的：哪个方向要硬，就在那个方向上放连续的筋。</p>,
      <p>A real panel bends both ways, which is why ribs are often laid out as a grid or radially; this beam looks at one direction only, and the rule is the same: wherever it has to be stiff, run continuous ribs that way.</p>,
    ),
    task: { label: t("改回顺着放，看变形", "Turn them back along the span and watch the deflection"), done: (s) => s.backAlong },
    terms: ["rib"],
  },
  {
    title: t("加高比加厚管用", "Taller beats thicker"),
    label: t("筋高", "Height"),
    say: t(
      "同样多用一份料，筋该加厚还是加高？3 根筋高 3 mm，变形 2.45 mm。筋厚加倍，只降到 1.62 mm；筋高加倍，降到 0.72 mm。加高把材料推得离中性层更远。",
      "Same extra material: should a rib get thicker or taller? Three ribs 3 mm tall bend 2.45 mm. Double their thickness and it only drops to 1.62 mm; double their height and it drops to 0.72 mm. Height pushes the material further from the neutral axis.",
    ),
    // 「筋厚加倍」 a little before halfway, 「筋高加倍」 about two thirds in.
    show: ({ c, at }) => {
      at(0.42, () => c.ribsTo({ r: 2.4 }))
      at(0.66, () => c.ribsTo({ r: 1.2, h: 6 }))
    },
    params: ({ s, c }) => {
      const taller = deflection({ ...s, h: s.h * 2 })
      const thicker = deflection({ ...s, r: s.r * 2 })
      return (
        <>
          <RibSliders s={s} c={c} only={["h", "r"]} />
          {!s.across && s.n > 0 && s.h > 0 && (
            <div className="mt-2 text-small text-muted-foreground">
              {t(`现在 ${fmt(deflection(s))} mm。筋高加倍 → ${fmt(taller)} mm；筋厚加倍 → ${fmt(thicker)} mm。`, `Now ${fmt(deflection(s))} mm. Double the height → ${fmt(taller)} mm; double the thickness → ${fmt(thicker)} mm.`)}
            </div>
          )}
          <FaultHints s={s} />
        </>
      )
    },
    body: byLocale(
      <p>筋自己的 I 和高度的三次方成正比，和厚度只是一次方；而且越高，材料离中性层越远。所以要更硬，先加高。筋高也有上限，后面讲拔模时再说。</p>,
      <p>A rib's own I grows with the cube of its height but only in proportion to its thickness, and a taller rib puts material further from the neutral axis. So for stiffness, go taller first. Height has a limit too, which comes up with draft.</p>,
    ),
  },
  {
    title: t("筋不能太厚：缩痕", "Not too thick: sink marks"),
    label: t("筋厚", "Thickness"),
    say: t(
      "筋和板交汇的地方最厚：筋和壁一样厚时，塞得进的圆比壁厚大 25%。它最后冷却，收缩时把正面拉出一道凹痕，叫缩痕。经验值是筋厚取壁厚的 40% 到 60%：减到 1 mm，只多 6%。",
      "Where a rib meets the plate is the thickest spot: with the rib as thick as the wall, the largest circle that fits there is 25% wider than the wall. It cools last and, shrinking, pulls a dent into the front: a sink mark. The rule of thumb is a rib 40 to 60% of the wall: at 1 mm, only 6% more.",
    ),
    // 「减到 1 mm」 near the end.
    show: ({ c, at }) => at(0.82, () => c.ribsTo({ r: 1 })),
    params: ({ s, c }) => {
      const D = junctionDiameter(s.t, s.r)
      return (
        <>
          <RibSliders s={s} c={c} only={["r"]} />
          <div className="mt-2">
            <Readout label={t("根部内切圆", "Root circle")} value={`Ø${D.toFixed(2)}`} unit="mm" />
            <Readout label={t("比壁厚多", "Thicker than wall by")} value={`${pct(D / s.t - 1)}`} unit="%" tone={ribChecks(s).thick ? "warning" : "success"} />
          </div>
          <FaultHints s={s} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>壁厚 t、筋厚 r 时，根部那个圆的直径是 t + r²/(4t)：筋越厚，根部越厚，而且厚得越来越快。筋根倒圆角，这个圆还会再大一点。</p>
        <p>筋薄了不够硬，就加高或加条数，不要加厚。</p>
      </>,
      <>
        <p>With a wall t and a rib r, the circle at the root is t + r²/(4t) across: the thicker the rib, the thicker the root, and faster and faster. A fillet at the rib root makes it a little bigger still.</p>
        <p>If a thinner rib is too weak, make it taller or add more, not thicker.</p>
      </>,
    ),
    task: { label: t("把筋厚拖到 0.8 mm 以下，看提示怎么说", "Drag the rib under 0.8 mm and see what the warning says"), done: (s) => s.triedThin },
    note: t(
      "Protolabs 的注塑设计指南建议筋厚为相邻壁厚的 40–60%；Bayer（现 Covestro）的《Part and Mold Design》建议筋厚约为壁厚的一半、筋间距至少 2 倍壁厚，并把筋高限制在筋根部厚度的约 3 倍（比按壁厚算更保守）。具体数字随材料、外观要求和供应商不同，以模厂的意见为准。",
      "Protolabs' injection molding guidance puts rib thickness at 40–60 % of the adjoining wall; Bayer's (now Covestro's) Part and Mold Design guide suggests about half the wall, ribs spaced at least 2 walls apart, and a height of about 3 times the rib's base thickness (stricter than 3 times the wall). The exact numbers vary with material, cosmetic requirements and supplier, so follow your molder.",
    ),
    noteTitle: t("出处", "Sources"),
    terms: ["rib"],
  },
  {
    title: t("筋不能太高：拔模", "Not too tall: draft"),
    label: t("拔模", "Draft"),
    say: t(
      "筋要拔模才脱得出来，常见每侧 0.5° 到 1°。所以筋越高，顶端越薄：高到 15 mm，顶端不到根部的一半，熔料难灌满、气难排，还容易粘模。经验上筋高不超过壁厚的 3 倍。",
      "A rib needs draft to come out of the mold, commonly 0.5° to 1° a side. So the taller it is, the thinner its tip: at 15 mm the tip is under half the root, hard to fill and vent, and apt to stick. As a rule of thumb, keep a rib under 3 times the wall.",
    ),
    // The draft as it's named; 「高到 15 mm」 a little before halfway; back to 6 at 「不超过壁厚的 3 倍」.
    show: ({ c, at }) => {
      at(0.12, () => c.ribsTo({ d: 1 }))
      at(0.42, () => c.ribsTo({ h: 15 }))
      at(0.88, () => c.ribsTo({ h: 6 }))
    },
    params: ({ s, c }) => {
      const sec = ribSection(s)
      return (
        <>
          <RibSliders s={s} c={c} only={["h", "d"]} />
          <div className="mt-2">
            <Readout label={t("筋顶厚", "Tip thickness")} value={Math.max(0, sec.tip).toFixed(2)} unit="mm" tone={sec.tip <= 0 ? "warning" : undefined} />
            <Readout label={t("筋根厚", "Root thickness")} value={mm(s.r)} unit="mm" />
          </div>
          <FaultHints s={s} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>拔模角从开模方向量起，筋的两面各收一点：筋顶厚 = 筋根厚 − 2 × 筋高 × tan 拔模角。筋根受缩痕限制不能加厚，筋顶太薄又灌不满，所以筋高有上限。</p>
        <p>筋尖在受压一侧时，又高又薄的筋还可能侧向失稳。想更硬，就多加几根矮筋。</p>
      </>,
      <>
        <p>
          Draft is measured from the pull direction, and each face of the rib leans in a little: tip = root − 2 × height × tan(draft). The root can't get thicker because of sink, and a tip too thin won't fill, so
          height has a limit.
        </p>
        <p>With its tip on the compressed side, a tall, thin rib can also buckle sideways. For more stiffness, add more short ribs.</p>
      </>,
    ),
    task: { label: t("把筋高拖到 15，再加大拔模角，看筋顶", "Drag the height to 15, then add draft, and watch the tip"), done: (s) => s.tipGone },
    terms: ["rib", "draft"],
  },
  {
    title: t("筋不能太密：间距", "Not too close: spacing"),
    label: t("筋距", "Spacing"),
    say: t(
      "要更硬，就多加几根矮而薄的筋，别把一根筋加高加厚。但也不能太密：两根筋中间，是模具里的一片钢。空隙小于 2 倍壁厚，这片钢就太薄，冷却不好。",
      "For more stiffness, add more short, thin ribs rather than making one taller and thicker. Just not too close: between two ribs is a blade of steel in the mold. Leave less than 2 walls between them, and that blade is too thin to cool well.",
    ),
    // 「多加几根」 early; 「空隙小于 2 倍壁厚」 about two thirds in.
    show: ({ c, at }) => {
      at(0.15, () => c.ribsTo({ n: 5 }))
      at(0.64, () => c.ribsTo({ n: 18 }))
    },
    params: ({ s, c }) => (
      <>
        <RibSliders s={s} c={c} only={["n"]} maxN={20} />
        <Rules s={s} />
        <FaultHints s={s} />
      </>
    ),
    body: byLocale(
      <>
        <p>筋的背面朝着模具，两根筋之间的空隙在模具里就是一片钢。钢片薄，热量散不出去，那一带冷得慢、收缩不均。</p>
        <p>所以加刚度的顺序大致是：先顺着弯曲方向加筋，再在 3 倍壁厚以内加高，再加条数并留够间距，最后才考虑加厚壁。</p>
      </>,
      <>
        <p>The gap between two ribs is a blade of steel in the mold. Thin steel can't carry the heat away, so that area cools slowly and shrinks unevenly.</p>
        <p>So the order for stiffness is roughly: ribs along the bending first, then taller within 3 walls, then more ribs with room between them, and only last a thicker wall.</p>
      </>,
    ),
    task: { label: t("让每条规则都通过，变形仍在 1 mm 以内", "Pass every rule while keeping the deflection under 1 mm"), done: (s) => ribChecks(s).ok && s.n > 0 && !s.across && deflection(s) <= 1 },
    terms: ["rib"],
  },
]

/** 思路卡: the order, how to ask an agent for this panel, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定壁厚（这里 2 mm）和受力：两端支撑、中间受压，弯曲沿跨度方向",
      "不够硬先别加厚：在背面顺着弯曲方向加筋",
      "筋厚取壁厚的 40–60 %（经验值）：要刚度，别靠加厚筋",
      "筋高不超过壁厚的 3 倍，两面拔模 0.5–1°",
      "还不够就加条数，两根筋之间至少留 2 倍壁厚",
    ],
    prompt:
      "建一块注塑 ABS 面板：160×80，板在 XY 平面上，原点在上表面中心，上表面朝 +Z，壁厚 2（向 −Z）。使用时两端在 x = ±75 处各架在一根支撑上，中间朝 −Z 受压，所以筋沿 X 方向，顺着跨度。在背面（−Z）加 3 根筋，中心线在 y = −36、0、36，从 x = −69 到 69；筋高 6（壁厚的 3 倍），筋根厚 1（壁厚的 50 %），两面各 1° 拔模，筋顶变窄。壁厚、筋高、筋厚、拔模角、筋数写成参数，筋高和筋厚用壁厚乘比例表示。不要加厚板子，也不要横向的筋。建完量一下筋根厚、筋顶厚、筋高和相邻两根筋之间的空隙。",
    check: [
      "筋的方向：是不是沿 X、顺着跨度；横着放的筋不加这个方向的刚度，只加重量",
      "筋厚是不是按壁厚的比例给的：50 % 是 1，不是和板一样厚的 2；超过 60 % 正面会缩痕",
      "筋高有没有超过壁厚的 3 倍（这里是 6）；要更硬，加的是条数，不是把一根筋加高加厚",
      "筋有没有拔模、往哪边收：筋顶该比筋根窄，量一下还剩多厚（这里约 0.79）",
      "相邻两根筋之间的空隙是不是至少 2 倍壁厚（这里是 4）",
      "板有没有被顺手加厚：2 加到 3，刚度约 3.4 倍，可重量也多 50 %，冷却也更久",
    ],
  },
  {
    order: [
      "Fix the wall first (2 mm here) and the load: supported at both ends, pressed in the middle, bending along the span",
      "Not stiff enough? Don't thicken: add ribs on the back, running the way it bends",
      "Ribs 40–60 % of the wall (a rule of thumb): don't thicken them for stiffness",
      "No taller than 3 walls, with 0.5–1° of draft on both faces",
      "Still not enough? Add more ribs, at least 2 walls apart",
    ],
    prompt:
      "Build a molded ABS panel: 160×80 on the XY plane, the origin at the center of the top face, the top facing +Z, a 2 wall (toward −Z). In use it rests on supports at x = ±75 and is pressed toward −Z in the middle, so the ribs run along X, with the span. On the back (−Z) add 3 ribs with center lines at y = −36, 0 and 36, from x = −69 to 69; 6 tall (3 times the wall), 1 thick at the root (50 % of the wall), 1° of draft on both faces so the tip narrows. Make the wall, rib height, rib thickness, draft and rib count parameters, with the height and thickness written as the wall times a ratio. Don't thicken the plate, and no ribs across. When it's built, measure the root thickness, tip thickness and height of a rib, and the gap between two neighbours.",
    check: [
      "Rib direction: do they run along X, with the span? Ribs across add no stiffness this way, only mass",
      "Is the rib thickness a share of the wall? 50 % is 1, not 2 like the plate; over 60 % and the front sinks",
      "Is any rib taller than 3 walls (6 here)? For stiffness, add ribs rather than making one taller and thicker",
      "Do the ribs have draft, and which way? The tip should be narrower than the root; measure what's left (about 0.79 here)",
      "Is the gap between neighbouring ribs at least 2 walls (4 here)?",
      "Was the plate thickened on the side? 2 to 3 is about 3.4 times stiffer, but 50 % heavier and slower to cool",
    ],
  },
)

const lesson: LessonDef<RibState, StiffnessScene> = {
  id: "stiffness-ribs",
  codes: ["6.5.2"],
  title: t("刚度直觉：壁厚与筋", "A feel for stiffness: wall thickness and ribs"),
  create: (v, emit) => new StiffnessScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "弯曲刚度 ∝ E·I，平板的 I = b·t³/12：壁厚翻倍，刚度变 8 倍，重量只翻倍",
      "筋把材料放到远离中性层的地方，用很少的材料换很大的刚度；要顺着弯曲方向，高度比厚度管用",
      "注塑件的筋：厚度约为壁厚的 40–60%，高度一般不超过壁厚的 3 倍，要拔模，间距至少 2 倍壁厚",
    ],
    [
      "Bending stiffness goes with E·I, and a plate's I = b·t³/12: double the wall and it is 8 times stiffer for twice the mass",
      "Ribs put material far from the neutral axis, buying a lot of stiffness for little material; run them with the bending, and favour height over thickness",
      "Molded ribs: about 40–60 % of the wall thick, usually no taller than 3 walls, drafted, at least 2 walls apart",
    ],
  ),
  next: {
    to: "/learn/lesson/living-hinge",
    label: t("活动铰链", "Living hinges"),
    text: t("反过来：故意做一处很薄、很软的地方让它弯。", "The other way round: a spot made thin and flexible on purpose, so it bends."),
  },
  overlay: ({ s }) => <Overlay s={s} />,
}

export default lesson
