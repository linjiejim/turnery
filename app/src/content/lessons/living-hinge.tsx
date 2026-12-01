import { CircleCheck, CircleDashed } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import {
  FLEXES,
  L_GUIDE,
  lengthCheck,
  lengthFor,
  LivingHingeScene,
  MATERIALS,
  PC_ONCE,
  PC_REPEAT,
  springStrip,
  strain180,
  T_GUIDE,
  T_SOFT_MAX,
  thicknessCheck,
  type Gate,
  type HingeState,
} from "./living-hinge.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.5.4 「活动铰链」: a one-piece box → the strain when it closes (≈ π·t ÷ 2L) → PP/PE only → a gate
 * that sends the melt across the hinge → flex it warm → thickness and length by the guides. Played step
 * by step (docs/specs/2026-11-30-lesson-playback.md): each step acts out its change, and turned past the
 * rules of thumb (a rigid plastic, a gate along the hinge or at both ends, no warm flex, a web thinner or
 * thicker than every guide, a strip long enough for a rigid plastic) the scene says what goes wrong.
 */

const GATES: { value: Gate; label: string }[] = [
  { value: "side", label: t("侧边进胶", "Side gate") },
  { value: "two", label: t("两头进胶", "Two gates") },
  { value: "base", label: t("底座进胶", "Base gate") },
]

/** Strain at 180° on a 0–40 % bar, with PC's snap-fit limits marked. */
function StrainGauge({ e }: { e: number }) {
  const W = 248
  const max = 40
  const x = (v: number) => 4 + (Math.min(max, Math.max(0, v)) / max) * (W - 8)
  return (
    <svg width={W} height={40} viewBox={`0 0 ${W} 40`} className="mt-1 block text-foreground" aria-hidden>
      <rect x={4} y={8} width={W - 8} height={8} rx={2} fill="currentColor" fillOpacity={0.08} />
      <rect x={4} y={8} width={x(PC_ONCE) - 4} height={8} className="text-success" fill="currentColor" fillOpacity={0.3} />
      <line x1={x(e)} x2={x(e)} y1={3} y2={21} stroke="currentColor" strokeWidth={2} className="text-primary" />
      <line x1={x(PC_REPEAT)} x2={x(PC_REPEAT)} y1={8} y2={24} stroke="currentColor" strokeOpacity={0.5} />
      <text x={x(PC_REPEAT)} y={36} fill="currentColor" className="text-caption text-muted-foreground">
        {t(`PC 反复弯折约 ${PC_REPEAT}%`, `PC, repeated: ~${PC_REPEAT}%`)}
      </text>
      <text x={W - 4} y={36} textAnchor="end" fill="currentColor" className="text-caption text-muted-foreground tabular">
        {max}%
      </text>
    </svg>
  )
}

function CheckRow({ ok, warn, children }: { ok: boolean; warn?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("flex items-center gap-1.5 text-small", ok ? "text-success" : warn ? "text-warning" : "text-muted-foreground")}>
      {ok ? <CircleCheck className="size-3.5" /> : <CircleDashed className="size-3.5" />}
      <span>{children}</span>
    </div>
  )
}

function HingePanel({ s }: { s: HingeState }) {
  const e = strain180(s.t, s.L)
  if (s.step === 3)
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
        <SceneChip>{t("俯视 · 模具打开时的样子", "Top view · as moulded")}</SceneChip>
        <SceneChip tone="primary">{s.fill <= 0 ? t("还没注射", "Not filled yet") : s.fill < 1.2 ? t("注射中", "Filling") : t("蓝色：已充满", "Blue: filled")}</SceneChip>
      </div>
    )
  return (
    <div className="pointer-events-none absolute left-3 top-3 space-y-2">
      <div className="flex gap-2">
        <SceneChip>{t(`一个零件 · ${s.material}`, `One part · ${s.material}`)}</SceneChip>
        {s.step === 0 && <SceneChip tone="primary">{t(`开合 ${Math.round((s.phi * 180) / Math.PI)}°`, `Folded ${Math.round((s.phi * 180) / Math.PI)}°`)}</SceneChip>}
        {/* A small viewport has no room for the card: the strain alone (the panel below has the rest). */}
        {s.step >= 1 && (
          <SceneChip tone="primary" className="lg:hidden">
            {t(`合上时外侧应变 ${e.toFixed(1)}%`, `Outer strain closed ${e.toFixed(1)}%`)}
          </SceneChip>
        )}
      </div>
      {s.step >= 1 && (
        <div className="hidden w-72 rounded-lg border bg-popover p-3 shadow-popover lg:block">
          <div className="flex items-baseline justify-between text-small">
            <span className="font-medium">{t("合上 180° 时外侧应变", "Outer strain, folded 180°")}</span>
            <span className="font-mono font-medium tabular text-primary">{e.toFixed(1)}%</span>
          </div>
          <StrainGauge e={e} />
          <div className="text-caption text-muted-foreground">{t("简化：ε ≈ π·t ÷ 2L", "Simplified: ε ≈ π·t ÷ 2L")}</div>
          {s.step === 5 && (
            <div className="mt-2 space-y-1 border-t pt-2">
              <CheckRow ok={FLEXES(s.material)}>{t(`材料 ${s.material}`, `Material ${s.material}`)}</CheckRow>
              <CheckRow ok={thicknessCheck(s.t) === "good"} warn={thicknessCheck(s.t) === "warn"}>
                {t(`厚度 ${s.t.toFixed(2)} mm（指南 ${T_GUIDE[0]}–${T_GUIDE[1]}）`, `Thickness ${s.t.toFixed(2)} mm (guide ${T_GUIDE[0]}–${T_GUIDE[1]})`)}
              </CheckRow>
              <CheckRow ok={lengthCheck(s.L) === "good"} warn={lengthCheck(s.L) === "warn"}>
                {t(`长度 ${s.L.toFixed(1)} mm（约 1.5）`, `Length ${s.L.toFixed(1)} mm (about 1.5)`)}
              </CheckRow>
              <CheckRow ok={s.gate === "base"}>{t("熔体横穿铰链", "Melt flows across the hinge")}</CheckRow>
              <CheckRow ok={s.flexed}>{t("出模后趁热折过", "Flexed warm, out of the mould")}</CheckRow>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const STEPS: StepDef<HingeState, LivingHingeScene>[] = [
  {
    title: t("一个零件，自带铰链", "One part with its own hinge"),
    label: t("活动铰链", "Living hinge"),
    say: t(
      "药盒、翻盖瓶盖，盒子和盖子是同一个注塑件，中间连着一层很薄的塑料，这就是活动铰链。它省掉了销轴和一道装配，代价是每开合一次，这层薄膜都要被狠狠弯一次。",
      "Pill boxes and flip-top caps: the box and its lid are one moulding, joined by a very thin strip of plastic. That's a living hinge. It saves a pin and an assembly step; the price is that the strip gets bent hard every time the lid opens or closes.",
    ),
    // 「每开合一次」 about three quarters in.
    show: ({ c, at }) => at(0.73, () => c.foldTo(Math.PI)),
    params: ({ s, c }) => (
      <ParamSlider
        className="mt-2 px-0"
        label={t("开合角度", "Fold angle")}
        unit="°"
        value={Math.round((s.phi * 180) / Math.PI)}
        min={0}
        max={180}
        step={5}
        onChange={(v) => c.setPhi((v * Math.PI) / 180)}
      />
    ),
    body: byLocale(
      <>
        <p>注塑时盒子是打开着成型的：两半口朝上并排，铰链连在两个口沿之间。合上，就要把这层薄膜折过 180°。</p>
        <p>常见的还有洗发水瓶的翻盖、工具盒里的小格子。</p>
      </>,
      <>
        <p>The box is moulded open: the two halves lie side by side, rims up, with the hinge between the two rims. Closing it folds that strip through 180°.</p>
        <p>Flip-top shampoo caps and the little compartments in a tackle box work the same way.</p>
      </>,
    ),
    task: { label: t("自己拖一下盖子上的蓝点，把盒子合上", "Drag the blue dot on the lid yourself to close the box"), done: (s) => s.closedOnce },
  },
  {
    title: t("弯 180°，外侧拉长多少", "Folded 180°: how far the outside stretches"),
    label: t("应变", "Strain"),
    say: t(
      "合上时，薄膜弯成半圆，外侧被拉长，内侧被压短。外侧的应变约等于 π 乘厚度，再除以两倍的长度。厚 0.3、长 1.5 mm 的铰链，外侧要拉长约 31%。按卡扣设计的经验值，PC 反复弯折只允许约 2.4%。",
      "Closed, the strip bends into a semicircle: the outside stretches, the inside is squashed. The outer strain is about π times the thickness, divided by twice the length. A hinge 0.3 mm thick and 1.5 mm long stretches about 31% on the outside. By the rule of thumb for snap-fits, PC flexed again and again allows only about 2.4%.",
    ),
    // Closes as it starts; closer on the web while the formula is said.
    show: ({ c, at }) => {
      at(0.04, () => c.foldTo(Math.PI))
      at(0.3, () => c.zoomHinge())
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider className="px-0" label={t("铰链厚度 t", "Hinge thickness t")} value={s.t} min={0.1} max={1} step={0.01} onChange={(v) => c.setT(v)} />
        <ParamSlider className="px-0" label={t("铰链长度 L", "Hinge length L")} value={s.L} min={0.5} max={20} step={0.1} onChange={(v) => c.setL(v)} />
        <div>
          <Readout label={t("合上时外侧应变", "Outer strain, closed")} value={strain180(s.t, s.L).toFixed(1)} unit="%" tone={springStrip(s) ? "success" : "primary"} />
          <Readout label={t("弯曲半径", "Bend radius")} value={(s.L / Math.PI).toFixed(2)} unit="mm" />
          <Readout label={t(`压到 ${PC_REPEAT}% 要多长`, `Length for ${PC_REPEAT}%`)} value={lengthFor(s.t, PC_REPEAT).toFixed(0)} unit="mm" />
        </div>
        {springStrip(s) && (
          <Hint tone="warning">
            {t(
              `厚 ${s.t.toFixed(2)} mm 时要约 ${lengthFor(s.t, PC_REPEAT).toFixed(0)} mm 长，应变才压到 ${PC_REPEAT}%：那已经是一根弹簧片，盖子会晃，也不像铰链了。所以活动铰链只能靠扛得住大应变的材料。`,
              `At ${s.t.toFixed(2)} mm thick it takes about ${lengthFor(s.t, PC_REPEAT).toFixed(0)} mm to get the strain down to ${PC_REPEAT}%: that's a spring strip, the lid flops about, and it's no longer a hinge. So a living hinge needs a material that survives huge strain.`,
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>简化估算：应变 ε ≈ t ÷ 2R；薄膜长 L 弯成半圆，R ≈ L ÷ π，所以 ε ≈ π·t ÷ 2L。应变和厚度成正比，和长度成反比：铰链做厚不是更结实，而是被拉得更狠。</p>
        <p>
          4% 和 2.4% 出自 Covestro 的卡扣设计指南：PC 一次性卡扣的允许应变约 4%，反复使用再打六折。这里拿它当硬塑料的标尺；ABS、PS 是同一量级或更低，以材料商的资料为准。
        </p>
      </>,
      <>
        <p>
          As a simple estimate, the strain is ε ≈ t ÷ 2R; a strip of length L bent into a semicircle has R ≈ L ÷ π, so ε ≈ π·t ÷ 2L. Strain goes up with thickness and down with length: a thicker hinge isn't
          stronger, it's stretched harder.
        </p>
        <p>
          The 4% and 2.4% come from Covestro's snap-fit design guide: about 4% for a PC snap assembled once, and about 60% of that for repeated use. Here it's the yardstick for rigid plastics; ABS and PS are of the
          same order or lower, so go by the resin maker's data.
        </p>
      </>,
    ),
    task: { label: t("把应变压到 2.4% 以下，看铰链要多长", "Bring the strain under 2.4% and see how long the hinge gets"), done: (s) => s.triedLong },
    extra: ({ c }) => (
      <Predict
        question={t("铰链长度从 1.5 mm 加到 3 mm，应变会怎样？", "Make the hinge 3 mm long instead of 1.5 mm. What happens to the strain?")}
        options={byLocale(["减半", "变成四分之一", "不变，只看厚度"], ["It halves", "It drops to a quarter", "No change: only thickness matters"])}
        answer={0}
        explain={t("长度加倍，半圆的半径也加倍，外侧的拉伸减半：31% 变成约 16%。", "Twice the length gives a semicircle of twice the radius, so the outer stretch halves: 31% becomes about 16%.")}
        onReveal={() => c.setL(3)}
      />
    ),
    note: t(
      "这里把薄膜当成均匀弯成圆弧的薄板。真实铰链两端有圆角过渡，弯曲集中在最薄处，局部应变更大。",
      "This treats the strip as a thin plate bent evenly into an arc. A real hinge has radiused shoulders and bends most at its thinnest point, so the local strain is higher.",
    ),
    noteTitle: t("简化", "Simplified"),
  },
  {
    title: t("材料：PP 和 PE", "Material: PP and PE"),
    label: t("材料", "Material"),
    say: t(
      "所以活动铰链只用 PP，其次是 PE。它们第一次弯折时被冷拉，分子顺着弯折方向排开，之后反复开合，远超屈服点也不断。换成 ABS，它只承受得了几个百分点：第一次就发白，几次后开裂。",
      "So a living hinge is made in PP, or else PE. They're cold-drawn the first time they fold: the molecules line up across the fold, and from then on it opens and closes again and again, far past yield, without breaking. In ABS, which takes only a few percent, it whitens on the first fold and cracks a few folds later.",
    ),
    // PP runs its ten cycles while 「冷拉」 is explained; 「换成 ABS」 about two thirds in.
    show: ({ c, at }) => {
      at(0.1, () => c.runCycles("PP"))
      at(0.64, () => c.runCycles("ABS"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented size="sm" value={s.material} onValueChange={(m) => c.tryMaterial(m)} options={MATERIALS.map((m) => ({ value: m, label: m }))} aria-label={t("材料", "Material")} />
        <Readout
          label={t("开合 10 次", "10 cycles")}
          value={s.cracked ? t(`第 ${s.cycles} 次开裂`, `Cracked at ${s.cycles}`) : s.cycles >= 10 ? t("完好", "Intact") : `${s.cycles}`}
          tone={s.cracked ? "warning" : s.cycles >= 10 ? "success" : undefined}
        />
        {!FLEXES(s.material) && (
          <Hint tone="warning">
            {t(
              `${s.material} 合上时外侧要拉长约 ${strain180(s.t, s.L).toFixed(0)}%，可它只承受得了几个百分点：第一次就发白，几次后开裂（次数看牌号，这里只是示意）。翻盖改用销轴铰链，或者这个件改用 PP。`,
              `Closing stretches the outside of ${s.material} by about ${strain180(s.t, s.L).toFixed(0)}%, and it only takes a few percent: it whitens on the first fold and cracks after a few (how many depends on the grade; this is illustrative). Give the lid a pin hinge, or make this part in PP.`,
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>PP 和 PE 扛得住，不是因为应变小，而是它们能被冷拉。一份 PP 铰链设计资料提到，做得好的均聚 PP 铰链测到约一百万次还没坏。PP 是首选，PE 其次。</p>
        <p>ABS、PC、PS 做翻盖，要用真的销轴铰链，或者别的结构。把铰链做薄救不了它：厚度减半，合上时应变还有十几个百分点。</p>
      </>,
      <>
        <p>PP and PE survive not because the strain is small but because they can be cold-drawn. One PP hinge design guide reports that well-made homopolymer PP hinges had not failed after about a million flexes. PP comes first, PE second.</p>
        <p>A lid in ABS, PC or PS needs a real pin hinge, or some other design. A thinner hinge won't save it: at half the thickness, closing still means well over 10% strain.</p>
      </>,
    ),
    task: {
      label: t("各试一种能用和不能用的材料", "Try one material that works and one that doesn't"),
      done: (s) => s.materialsRun.some(FLEXES) && s.materialsRun.some((m) => !FLEXES(m)),
    },
    extra: ({ c }) => (
      <Predict
        question={t("同样的铰链改用 ABS 做，开合 10 次会怎样？", "Make the same hinge in ABS and open and close it 10 times. What happens?")}
        options={byLocale(["和 PP 一样", "发白，几次后开裂", "根本合不上"], ["Same as PP", "It whitens and cracks after a few folds", "It won't close at all"])}
        answer={1}
        explain={t(
          "合上时外侧要拉长 30% 左右，ABS 只承受得了几个百分点。第一次就发白，几次后开裂（次数看牌号，这里只是示意）。",
          "Closing stretches the outside by about 30%, and ABS only takes a few percent. It whitens on the first fold and cracks after a few (how many depends on the grade; this is illustrative).",
        )}
        onReveal={() => c.tryMaterial("ABS")}
      />
    ),
  },
  {
    title: t("进胶方向：料要横穿铰链", "Gating: melt must cross the hinge"),
    label: t("浇口", "Gate"),
    say: t(
      "铰链的寿命来自分子取向，浇口要让料横穿铰链。从侧边进胶，料顺着铰链走，容易沿折痕撕开。两头进胶，两股料在铰链上碰头，留下熔接线，一折就裂。从底座远端进胶，料一口气穿过薄膜，取向跨过折痕。",
      "A hinge's life comes from molecular orientation, so the gate has to send the melt across the hinge. Gate it from the side and the melt runs along the hinge, so it splits along the fold. Gate both ends and the two fronts meet on the hinge, leaving a weld line that cracks on the first fold. Gate the far end of the base, and the melt crosses the strip in one go, with the orientation across the fold.",
    ),
    // 「从侧边进胶」, 「两头进胶」 and 「从底座远端进胶」 as each is said.
    show: ({ c, at }) => {
      at(0.24, () => c.playFill("side"))
      at(0.46, () => c.playFill("two"))
      at(0.74, () => c.playFill("base"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented size="sm" value={s.gate} onValueChange={(g) => c.tryGate(g)} options={GATES} aria-label={t("浇口位置", "Gate position")} />
        {s.gate === "side" && (
          <Hint tone="warning">
            {t(
              "侧边进胶：料顺着铰链流，分子取向和折痕平行，一弯就容易沿折痕撕开。",
              "A side gate: the melt runs along the hinge, the orientation lies parallel to the fold, and it splits along the fold when bent.",
            )}
          </Hint>
        )}
        {s.gate === "two" && (
          <Hint tone="warning">
            {t(
              "两头进胶：两股料各走一半，正好在中间的铰链上碰头。熔接线处分子没有连成一片，是最弱的地方，一折就裂。",
              "Two gates: each front fills half and they meet exactly on the hinge in the middle. At a weld line the molecules don't knit together, so it's the weakest spot and cracks on the first fold.",
            )}
          </Hint>
        )}
        {s.gate === "base" && (
          <Hint>{t("底座远端进胶：料先充满底座，再一口气横穿铰链充满盖子。", "A gate at the far end of the base: the melt fills the base, then crosses the hinge in one go to fill the lid.")}</Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>料流过去时，分子顺着流动方向被拉开排齐。横穿铰链，分子就跨过折痕，弯折时拉的是分子链本身；顺着铰链流，分子和折痕平行，一弯就从分子之间裂开。</p>
        <p>所以浇口放在离铰链最远的一端，让料先充满一半，再一口气穿过铰链。铰链上不能有熔接线。</p>
      </>,
      <>
        <p>
          As the melt flows, the molecules are drawn out along the flow. Across the hinge, they span the fold, and bending pulls on the chains themselves; along the hinge, they lie parallel to the fold, and a bend splits
          it between them.
        </p>
        <p>So the gate goes at the end farthest from the hinge: the melt fills one half, then crosses the hinge in one go. No weld line on the hinge.</p>
      </>,
    ),
    task: { label: t("三种浇口各注一次，比一比铰链上留下什么", "Fill from each of the three gates and compare what each leaves on the hinge"), done: (s) => s.gatesRun.length >= 3 },
    extra: ({ c }) => (
      <Predict
        question={t("底座和盖子各开一个浇口，两边同时进胶，铰链会怎样？", "Gate both the base and the lid, filling from both ends at once. What happens at the hinge?")}
        options={byLocale(["进胶更快，铰链更好", "两股料在铰链上相遇，留下熔接线", "没有区别"], ["Faster fill, better hinge", "The two fronts meet on the hinge and leave a weld line", "No difference"])}
        answer={1}
        explain={t(
          "两股料各走一半，正好在中间的铰链上碰头。熔接线处分子没有连成一片，是最弱的地方。",
          "Each front fills half and they meet exactly on the hinge in the middle. At a weld line the molecules don't knit together, so it's the weakest spot.",
        )}
        onReveal={() => c.tryGate("two")}
      />
    ),
  },
  {
    title: t("出模就趁热折几下", "Flex it warm, straight out of the mould"),
    label: t("趁热折", "Flex warm"),
    say: t(
      "刚出模、还温热的时候，把铰链折几下。薄膜被冷拉，分子顺着弯折方向排开，取向定下来，寿命高得多。",
      "Fold the hinge a few times straight out of the mould, while it's still warm. The strip is cold-drawn, the molecules line up across the fold, the orientation sets, and it lasts far longer.",
    ),
    // 「把铰链折几下」 about a quarter in.
    show: ({ c, at }) => at(0.22, () => c.flexWarm()),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("出模后", "Out of the mould")}</span>
          <Segmented
            size="sm"
            aria-label={t("出模后", "Out of the mould")}
            value={s.flexed ? "warm" : "skip"}
            onValueChange={(v) => c.setFlex(v === "warm")}
            options={[
              { value: "warm", label: t("趁热折几下", "Flex it warm") },
              { value: "skip", label: t("不折", "Leave it") },
            ]}
          />
        </div>
        {s.flexSkipped && (
          <Hint tone="warning">
            {t("没趁热折：取向没在出模时定下来，寿命要短得多。这一步是工艺，模型里看不出来，只能写进说明。", "Not flexed warm: the orientation didn't set out of the mould, and it dies far sooner. This is a process step the model can't show; it has to be written into the notes.")}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>冷拉，就是把薄膜拉过屈服点，让分子顺着弯折方向排开。PP、PE 拉过以后能反复弯折；硬塑料一过屈服就发白开裂（见「材料」那一步）。</p>
        <p>这一步不在模型里：给 agent 或模厂的说明里要写上「出模趁热折几下」。</p>
      </>,
      <>
        <p>Cold drawing means pulling the strip past its yield point so the molecules line up across the fold. PP and PE flex again and again after it; rigid plastics whiten and crack once past yield (the Material step).</p>
        <p>None of this is in the model: write “flex it warm out of the mould” into the notes for the agent or the moulder.</p>
      </>,
    ),
    task: { label: t("把「出模后」换成「不折」，比一比", "Switch “Out of the mould” to “Leave it” and compare"), done: (s) => s.triedSkip },
  },
  {
    title: t("厚度和长度照指南定", "Size it by the guides"),
    label: t("厚度", "Thickness"),
    say: t(
      "厚度各家指南说法不一，常见约 0.2 到 0.4 mm，长约 1.5 mm，都是经验值。太薄，料挤不过去，会缺料、会撕；太厚，拉得更狠，取向也差，寿命短。先从薄的做，以后要改厚，模具上去掉一点钢料就行。",
      "Guides disagree on thickness: commonly about 0.2 to 0.4 mm, about 1.5 mm long, all rules of thumb. Too thin, and the melt can't get through: short shots and tearing. Too thick, and it stretches harder, orients worse and dies early. Start thin: making it thicker later only means cutting a little steel out of the mould.",
    ),
    // 「太薄」, 「太厚」, then back to thin as 「先从薄的做」 is said.
    show: ({ c, at }) => {
      at(0.44, () => c.thickTo(0.12))
      at(0.59, () => c.thickTo(0.6))
      at(0.76, () => c.thickTo(0.25))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider className="px-0" label={t("铰链厚度 t", "Hinge thickness t")} value={s.t} min={0.1} max={1} step={0.01} onChange={(v) => c.setT(v)} />
        <ParamSlider className="px-0" label={t("铰链长度 L", "Hinge length L")} value={s.L} min={0.5} max={6} step={0.1} onChange={(v) => c.setL(v)} />
        {s.t < T_GUIDE[0] && <Hint tone="warning">{t("太薄：熔体挤不过去，容易缺料，铰链会撕。", "Too thin: the melt struggles through, short shots are likely and the hinge tears.")}</Hint>}
        {s.t > T_SOFT_MAX && (
          <Hint tone="warning">
            {t(
              `太厚：外侧拉长约 ${strain180(s.t, s.L).toFixed(0)}%，取向也不够，寿命短，合盖也更费劲。这里引用的指南最厚到 ${T_SOFT_MAX} mm。`,
              `Too thick: the outside stretches about ${strain180(s.t, s.L).toFixed(0)}%, it orients poorly, dies early and is stiffer to close. The guides quoted here go up to ${T_SOFT_MAX} mm at most.`,
            )}
          </Hint>
        )}
        {thicknessCheck(s.t) === "warn" && (
          <Hint tone="warning">{t("偏厚：取向不够，弯折寿命下降，合盖也更费劲。", "On the thick side: less orientation, shorter flex life, and the lid is stiffer to close.")}</Hint>
        )}
        {lengthCheck(s.L) !== "good" && (
          <Hint>
            {s.L < L_GUIDE[0]
              ? t("太短：弯曲集中，应变更大。", "Too short: the bend is concentrated and the strain is higher.")
              : t("偏长：盖子容易晃、对不齐，铰链也更难充满。", "On the long side: the lid wobbles and misaligns, and the hinge is harder to fill.")}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>
          各家的数：Protolabs 建议约 0.3 mm 厚、1.5 mm 长；一份 PP 铰链设计资料建议先做 0.20–0.25 mm，需要时加到 0.38 mm；Fictiv 写 0.2–0.5 mm。按材料商和模厂的资料定。
        </p>
        <p>从薄的开始，是因为改模时把铰链改厚是去钢料，容易；要改薄就得往模具上补钢料，难得多。</p>
      </>,
      <>
        <p>
          The numbers: Protolabs suggests about 0.3 mm thick and 1.5 mm long; one PP hinge design guide says start at 0.20–0.25 mm and go up to 0.38 mm if needed; Fictiv says 0.2–0.5 mm. Go by your resin
          supplier's and moulder's data.
        </p>
        <p>Start thin because making the hinge thicker later means removing steel from the mould, which is easy; making it thinner means adding steel back, which is much harder.</p>
      </>,
    ),
    task: {
      label: t("把厚度拖到 0.2 以下、再拖到 0.5 以上，看各坏在哪，最后调回指南范围", "Drag the thickness under 0.2, then over 0.5, see what fails, and bring it back into the guide range"),
      done: (s) => s.triedThin && s.triedThick && thicknessCheck(s.t) === "good",
    },
    note: t(
      "绿色的长度范围（1–3 mm）只是围绕常见的 1.5 mm 画的示意，不是标准值。",
      "The green length band (1–3 mm) is only drawn round the common 1.5 mm for illustration; it isn't a standard value.",
    ),
    noteTitle: t("说明", "Note"),
  },
]

/** 思路卡: the order, how to ask an agent for this box, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定材料：PP（首选）或 PE；外壳必须是 ABS、PC 的，翻盖改用销轴铰链",
      "按模具里打开的样子建：盒体和盖子口朝上并排，铰链连在两个口沿之间",
      "铰链是一条薄膜：厚约 0.3、长约 1.5，厚度和长度写成参数",
      "用 π·t ÷ 2L 估一下合上时的外侧应变，厚度、长度别往大应变那边走",
      "写进说明：浇口放在离铰链最远的一端，让料横穿铰链；出模趁热折几下",
    ],
    prompt:
      "建一个一体注塑的 PP 小盒，带活动铰链，按模具里打开的样子建（Z 朝上）。盒体：40×28×10 的开口盒，口朝上（+Z），侧壁和底都厚 1.4，四个竖直角 R3，X 方向居中，Y 方向从 −28 到 0。盖子和盒体一样大，也口朝上，沿 +Y 并排，两者之间留 1.5 的间隙。在间隙里加活动铰链：一条薄膜连接两个口沿，宽 32（沿 X 居中），长 1.5（就是这个间隙），厚 0.3，上表面和口沿齐平。盒体、铰链和盖子是同一个实体。把铰链厚度 T 和长度 L 做成参数。不要加别的圆角。建完量一下铰链的厚度和长度，再按 π×T÷(2×L) 算出合上 180° 时外侧的应变。在零件说明里写上：材料 PP；浇口放在盒体离铰链最远的一端（y = −28），让料横穿铰链，铰链上不能有熔接线；出模后趁热把铰链折几下。",
    check: [
      "是不是一个实体：盒体、铰链、盖子连成一体，不是三个零件拼起来",
      "材料是不是 PP 或 PE：别用 ABS、PC 把铰链做薄了凑合，那样合上时应变还有十几个百分点",
      "铰链厚度量出来是不是 0.3：做厚不是更结实，应变和厚度成正比，厚一倍就被拉得狠一倍",
      "铰链长度是不是 1.5：太短弯曲集中、应变更大；太长盖子会晃、对不齐",
      "应变算得对不对：0.3 厚、1.5 长约 31%；把 T 改成 0.6 再算，应该翻倍",
      "说明里有没有浇口位置和「出模趁热折几下」：侧边进胶，料顺着铰链走；两头进胶，铰链上会有熔接线",
    ],
  },
  {
    order: [
      "Material first: PP (first choice) or PE; if the housing has to be ABS or PC, give the lid a pin hinge",
      "Build it as it sits in the mould, open: the box and the lid side by side, rims up, the hinge between the two rims",
      "The hinge is a thin strip: about 0.3 thick and 1.5 long, with thickness and length as parameters",
      "Estimate the outer strain when it closes with π·t ÷ 2L, and don't let thickness or length drift towards more strain",
      "Write into the notes: gate at the end farthest from the hinge so the melt crosses it; flex it warm out of the mould",
    ],
    prompt:
      "Build a one-piece moulded PP box with a living hinge, modelled as it sits in the mould, open (Z up). The box: an open box 40×28×10, rim up (+Z), walls and floor 1.4 thick, R3 on the four vertical corners, centered in X, running from −28 to 0 in Y. The lid is the same size, also rim up, beside it along +Y with a 1.5 gap between them. In the gap add a living hinge: a thin strip joining the two rims, 32 wide (centered in X), 1.5 long (the gap) and 0.3 thick, its top face flush with the rims. Box, hinge and lid are one solid. Make the hinge thickness T and length L parameters. No other fillets. When it's built, measure the hinge's thickness and length, and work out the outer strain when it closes 180° as π×T÷(2×L). In the part notes write: material PP; gate at the end of the box farthest from the hinge (y = −28) so the melt crosses the hinge, with no weld line on it; flex the hinge a few times while warm, straight out of the mould.",
    check: [
      "Is it one solid? Box, hinge and lid joined, not three parts put together",
      "Is it PP or PE? Not ABS or PC with a thinner hinge to make do: closing still means well over 10% strain",
      "Does the hinge measure 0.3 thick? Thicker isn't stronger: strain goes with thickness, twice as thick is stretched twice as hard",
      "Is the hinge 1.5 long? Too short concentrates the bend and the strain; too long and the lid wobbles and misaligns",
      "Is the strain worked out right? About 31% at 0.3 thick and 1.5 long; set T to 0.6 and it should double",
      "Do the notes give the gate position and “flex it warm out of the mould”? A side gate sends the melt along the hinge; gates at both ends leave a weld line on it",
    ],
  },
)

const lesson: LessonDef<HingeState, LivingHingeScene> = {
  id: "living-hinge",
  codes: ["6.5.4"],
  title: t("活动铰链", "Living hinges"),
  create: (v, emit) => new LivingHingeScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "合上 180° 时外侧应变 ≈ π·t ÷ 2L，常见尺寸下是几十个百分点，远超硬塑料的允许值",
      "只用 PP（首选）或 PE；ABS、PC、PS 会发白开裂，翻盖改用销轴铰链",
      "浇口让熔体横穿铰链、别在铰链上留熔接线；出模趁热折几下；厚度约 0.2–0.4 mm，以材料商和模厂的资料为准",
    ],
    [
      "Folded 180°, the outer strain is ≈ π·t ÷ 2L: tens of percent at usual sizes, far beyond what rigid plastics allow",
      "Use PP (first choice) or PE only; ABS, PC and PS whiten and crack, so give those a pin hinge",
      "Gate so the melt crosses the hinge with no weld line on it, flex it warm out of the mould, and take the thickness (about 0.2–0.4 mm) from your resin supplier's and moulder's guides",
    ],
  ),
  next: {
    to: "/learn/lesson/electronics-layout",
    label: t("电子件布局与开孔公差", "PCB layout and opening tolerances"),
    text: t("把电路板、电池和接口装进外壳。", "Fit the board, the battery and the connector into the housing."),
  },
  overlay: ({ s }) => <HingePanel s={s} />,
}

export default lesson
