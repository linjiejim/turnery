import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { SheetScene, arcLength, bendAllowance, cracks, flatLength, fmt, holeRules, tooShort, type Arc, type SheetState } from "./sheet-metal-bend.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 4.3.1 · 4.3.2 · 4.3.3 「钣金：折弯、K 因子与展开」: one sheet → the neutral axis → the inside radius →
 * the bend allowance → the flat pattern → bend reliefs → the shortest flange → how near a hole may be.
 *
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): the sheet bends, K swings the neutral
 * axis through the thickness, R shrinks under T and the outside cracks, the flat length is worked out on
 * the inside and outside arcs (short, long) before the neutral one, the bracket unfolds, a partial flange
 * tears until reliefs are cut, a flange under 4T can't be bent, and a hole slid toward the bend is pulled
 * oval. The limits are rules of thumb from the suppliers the lesson already cites, and it says so.
 */

const mm = (n: number) => n.toFixed(2)

function Formula({ s }: { s: SheetState }) {
  const ba = bendAllowance(s)
  return (
    <div className="mt-3 rounded-md bg-sunken px-3 py-2 text-small">
      <div className="font-mono tabular">BA = π × (R + K × T) × θ / 180</div>
      <div className="mt-1 font-mono tabular text-muted-foreground">
        = π × ({fmt(s.R)} + {s.K.toFixed(2)} × {fmt(s.T)}) × {s.theta} / 180 = {mm(ba)} mm
      </div>
      <div className="mt-2">
        <Readout label={t("展开长 a + BA + b", "Flat length a + BA + b")} value={mm(flatLength(s))} unit="mm" tone="primary" />
      </div>
    </div>
  )
}

function KSlider({ s, c, className = "mt-2 px-0" }: { s: SheetState; c: SheetScene; className?: string }) {
  return (
    <ParamSlider
      className={className}
      label={t("K 因子", "K-factor")}
      unit=""
      value={s.K}
      min={0.25}
      max={0.5}
      step={0.01}
      onChange={(v) => c.setParam("K", v)}
      hint={t("中性层到内表面的距离 ÷ 料厚。", "Distance from the neutral axis to the inside surface ÷ thickness.")}
    />
  )
}

function FoldSlider({ s, c }: { s: SheetState; c: SheetScene }) {
  return <ParamSlider className="mt-2 px-0" label={t("折弯角度", "Bend angle")} unit="°" value={Math.round(s.fold * s.theta)} min={0} max={s.theta} onChange={(v) => c.setFold(v / s.theta)} />
}

function ThicknessSlider({ s, c, min = 0.6, max = 3 }: { s: SheetState; c: SheetScene; min?: number; max?: number }) {
  return <ParamSlider className="px-0" label={t("料厚 T", "Thickness T")} value={s.T} min={min} max={max} step={0.1} onChange={(v) => c.setParam("T", Math.round(v * 10) / 10)} />
}

const ARC_NAMES: Record<Arc, string> = byLocale({ inner: "内侧", neutral: "中性层", outer: "外侧" }, { inner: "inside", neutral: "neutral axis", outer: "outside" })

const STEPS: StepDef<SheetState, SheetScene>[] = [
  {
    title: t("一张板折出来", "Bent from one sheet"),
    label: t("钣金", "Sheet metal"),
    say: t(
      "钣金件是一整张等厚的板，先切出展开形状，再在折弯机上折成形。所以要用钣金特征来建，每个折弯都记着半径和料厚；拿实体切出来的形状，展不开。",
      "A sheet metal part is one sheet of constant thickness: its flat shape is cut first, then bent on a press brake. So build it with sheet metal features, where every bend keeps its radius and thickness; a shape cut out of a solid won't unfold.",
    ),
    // 「再在折弯机上折成形」 at about 25%: the sheet bends up.
    show: ({ c, at }) => at(0.22, () => c.foldTo(1)),
    params: ({ s, c }) => <FoldSlider s={s} c={c} />,
    body: byLocale(
      <>
        <p>基体法兰是第一块板，边线法兰从它的一条边上折出新的一段，中间的折弯带着内半径、料厚和 K 因子。软件靠这些才算得出展开图。</p>
        <p>拿一块实体切成 L 形，看着一样，软件却不知道哪里是折弯、板有多厚，也就展不开，交不了激光切割的图。</p>
      </>,
      <>
        <p>The base flange is the first sheet; an edge flange bends a new length up from one of its edges, and the bend between them carries the inside radius, the thickness and the K-factor. That's what the software works the flat pattern out from.</p>
        <p>Cut an L out of a solid block and it looks the same, but the software doesn't know where the bend is or how thick the sheet is, so it can't unfold it into a drawing for the laser cutter.</p>
      </>,
    ),
    task: { label: t("想自己试：把折弯角度拖回 0，再慢慢折起来", "If you like: drag the bend angle back to 0, then bend it up again slowly"), done: (s) => s.triedFold },
  },
  {
    title: t("中性层", "The neutral axis"),
    label: t("中性层", "Neutral axis"),
    say: t(
      "折弯时，内侧被压短，外侧被拉长。中间有一层长度不变，叫中性层，展开长度就按它算。它偏向内侧，离内表面 K × T；K 叫 K 因子，不超过 0.5。",
      "In a bend, the inside is squeezed shorter and the outside stretched longer. A layer in between keeps its length: the neutral axis, and the flat length is measured along it. It sits toward the inside, K × T from the inside surface; K is the K-factor, at most 0.5.",
    ),
    // 「K 因子」 at about 85%: K swings, and the dashed line moves through the thickness.
    show: ({ c, at }) => at(0.72, () => c.kSweep()),
    params: ({ s, c }) => <KSlider s={s} c={c} />,
    body: byLocale(
      <>
        <p>K 是经验值，和材料、R/T、折弯方式有关，只能实测或查供应商的表。Protolabs：R 小于 T 时，空气折弯约 0.33，压底折弯约 0.42，R 越大越接近 0.5。Xometry 的空气折弯表：R 在 1–3T 时软材料约 0.40。</p>
        <p>K 只说中性层在板厚里的位置，和回弹角、R/T 都不是一回事。</p>
      </>,
      <>
        <p>
          K is an empirical value that depends on the material, R/T and the bending method; it is measured, or taken from the supplier's table. Protolabs: with R less than T, about 0.33 for air bending and about 0.42 for bottoming,
          getting closer to 0.5 as R grows. Xometry's air bending table: about 0.40 for soft materials with R between 1T and 3T.
        </p>
        <p>K only says where the neutral axis lies in the thickness; it isn't the springback angle, and it isn't R/T.</p>
      </>,
    ),
    task: { label: t("想自己试：拖动 K，看虚线在板厚里移动", "If you like: drag K and watch the dashed line move through the thickness"), done: (s) => s.triedK },
  },
  {
    title: t("内折弯半径", "The inside bend radius"),
    label: t("内半径", "Bend radius"),
    say: t(
      "折弯的内半径 R 越小，外侧拉得越狠。经验上，R 至少取一倍料厚，硬的材料还要更大；再小，外侧就会开裂。",
      "The smaller the inside bend radius R, the harder the outside is stretched. As a rule of thumb, R is at least one thickness, and more for harder materials; any smaller, and the outside cracks.",
    ),
    // 「R 越小」 at the start: R comes down to T; 「再小，外侧就会开裂」 at about 80%: under T, it cracks.
    show: ({ c, at }) => {
      at(0.08, () => c.rTo(1.5))
      at(0.78, () => c.rTo(0.75, 900))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("内折弯半径 R", "Inside bend radius R")}
          value={s.R}
          min={0.5}
          max={6}
          step={0.25}
          onChange={(v) => c.setParam("R", v)}
          hint={t("Protolabs 的标准内半径：0.76、1.52、2.29、3.05 mm。", "Protolabs' standard inside radii: 0.76, 1.52, 2.29 and 3.05 mm.")}
        />
        <ThicknessSlider s={s} c={c} />
        <div className="mt-1">
          <Readout label="R / T" value={fmt(s.R / s.T)} tone={cracks(s) ? "warning" : undefined} />
        </div>
        {cracks(s) && (
          <Hint tone="warning">
            {t(
              `开裂：R ${fmt(s.R)} 小于料厚 ${fmt(s.T)}，外侧伸长太多。把 R 加大到至少 ${fmt(s.T)}。这是经验值：软钢、软铝大致如此，硬的材料要更大。`,
              `Cracked: R ${fmt(s.R)} is under the ${fmt(s.T)} thickness, and the outside stretches too far. Make R at least ${fmt(s.T)}. That's a rule of thumb: roughly right for mild steel and soft aluminium, more for harder materials.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>把中性层当在正中间估算，外表面的伸长率大约是 T ÷ (2R + T)，R 等于 T 时约三成。R 越小、板越厚，外表面拉得越多，超过材料能承受的伸长就裂开。</p>
        <p>能折多小的半径看材料和状态，以供应商给的最小折弯半径为准。折弯线和板材的轧制方向平行时更容易裂，能选的话让折弯线横过轧制方向。</p>
      </>,
      <>
        <p>Taking the neutral axis at mid-thickness, the outside surface stretches by roughly T ÷ (2R + T), about a third when R equals T. The smaller R and the thicker the sheet, the more it's pulled, and past what the material can take, it cracks.</p>
        <p>How tight a radius you can bend depends on the material and its temper; go by your supplier's minimum bend radius. A bend line running along the rolling direction cracks more easily, so where you can, run it across the grain.</p>
      </>,
    ),
    task: { label: t("想自己试：把料厚调到比 R 大，看外侧", "If you like: make the thickness larger than R, and watch the outside"), done: (s) => s.triedThin },
  },
  {
    title: t("折弯余量", "Bend allowance"),
    label: t("折弯余量", "Allowance"),
    say: t(
      "折弯区里中性层的那段弧长，叫折弯余量 BA，展开长就是两段直边加 BA。按内侧或外侧的弧长算，展开就短了或长了。只有按中性层算，折出来尺寸才对。",
      "The arc length of the neutral axis through the bend is the bend allowance, BA; the flat length is the two straight legs plus BA. Work it out along the inside or the outside arc, and the flat comes out short or long. Only along the neutral axis does the bent part come out to size.",
    ),
    // 「内侧」 at about 52%, 「外侧」 at about 58%, 「只有按中性层算」 at about 76%.
    show: ({ c, at }) => {
      at(0.5, () => c.showArc("inner"))
      at(0.6, () => c.showArc("outer"))
      at(0.78, () => c.showArc("neutral"))
    },
    params: ({ s, c }) => {
      const off = arcLength(s, s.arc) - bendAllowance(s)
      return (
        <>
          <div className="mt-2 flex items-center gap-3">
            <span className="text-small font-medium">{t("弧长按", "Arc along")}</span>
            <Segmented
              size="sm"
              aria-label={t("弧长按哪条线算", "Which arc the length is taken along")}
              value={s.arc}
              onValueChange={(v) => c.setArc(v)}
              options={[
                { value: "inner", label: t("内侧 R", "Inside R") },
                { value: "neutral", label: t("中性层", "Neutral") },
                { value: "outer", label: t("外侧 R + T", "Outside R + T") },
              ]}
            />
          </div>
          <KSlider s={s} c={c} className="mt-3 px-0" />
          <Formula s={s} />
          {s.arc !== "neutral" && (
            <Hint tone="warning">
              {t(
                `算错：按${ARC_NAMES[s.arc]}的弧长是 ${mm(arcLength(s, s.arc))} mm，展开${off < 0 ? "短" : "长"}了 ${mm(Math.abs(off))} mm，折出来的尺寸就差这么多。弧长要按中性层算。`,
                `Wrong: along the ${ARC_NAMES[s.arc]} the arc is ${mm(arcLength(s, s.arc))} mm, so the flat comes out ${mm(Math.abs(off))} mm too ${off < 0 ? "short" : "long"}, and so does the bent part. Take the arc along the neutral axis.`,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>中性层半径是 R + K·T，转过 θ 度，弧长就是上面的式子。a、b 量的是两段直边，到折弯切线为止。</p>
        <p>K 差一点，展开长只差零点几毫米，但钣金的公差也就这么紧。所以 K 要用供应商实测的值，不要随手填 0.5。</p>
      </>,
      <>
        <p>The neutral axis has radius R + K·T and turns through θ degrees, so its arc length is the formula above. a and b measure the two straight legs, up to the bend tangent lines.</p>
        <p>A K that's a little off moves the flat length by only tenths of a millimetre, but sheet metal tolerances are about that tight. So use your supplier's measured K rather than a casual 0.5.</p>
      </>,
    ),
    task: { label: t("想自己试：把 K 调到 0.5，看展开长怎么变", "If you like: set K to 0.5 and see how the flat length changes"), done: (s) => s.kHigh },
    extra: ({ c }) => (
      <Predict
        question={t("其他不变，K 从 0.4 增大到 0.5，展开长度会怎样？", "With everything else unchanged, K goes up from 0.4 to 0.5. What happens to the flat length?")}
        options={byLocale(["变长", "变短", "不变，K 只影响折弯力"], ["It gets longer", "It gets shorter", "It stays the same; K only affects the bending force"])}
        answer={0}
        explain={t(
          "K 越大，中性层离内侧越远，半径 R + K·T 越大，弧长 BA 越长，展开长度跟着变长。差值不大，但钣金的公差也很紧。",
          "A larger K puts the neutral axis further from the inside, so the radius R + K·T is larger, the arc length BA is longer, and the flat length grows with it. The difference is small, but sheet metal tolerances are tight too.",
        )}
        onReveal={() => c.raiseK()}
      />
    ),
  },
  {
    title: t("展开", "The flat pattern"),
    label: t("展开", "Flat pattern"),
    say: t(
      "钣金件最后交付的是展开图。展开时中性层长度不变，折弯区摊平成一条宽 BA 的带，中间画着折弯线，折弯机按它对位。",
      "What a sheet metal part finally goes out as is its flat pattern. Unfolding keeps the neutral axis's length: the bend lies flat as a strip BA wide, with the bend line down its middle for the press brake to line up on.",
    ),
    // 「展开时」 at about 25%: the bracket unfolds.
    show: ({ c, at }) => at(0.22, () => c.foldTo(0, 1200)),
    params: ({ s, c }) => (
      <>
        <FoldSlider s={s} c={c} />
        <div className="mt-1">
          <Readout label={t("展开长", "Flat length")} value={mm(flatLength(s))} unit="mm" tone="primary" />
        </div>
      </>
    ),
    body: byLocale(
      <>
        <p>展开图就是平板的外形，常导出 DXF 给激光切割。上面除了外轮廓和孔，还标着每条折弯线和折弯方向。</p>
        <p>拖动折弯角度时，展开长一直不变：折弯机把直边上的料拉进折弯区，中性层的总长没变。</p>
      </>,
      <>
        <p>The flat pattern is the outline of the blank, often exported as a DXF for laser cutting. Besides the outline and the holes, it marks every bend line and which way each bend goes.</p>
        <p>Drag the bend angle and the flat length never changes: the press brake draws material from the legs into the bend, and the neutral axis keeps its total length.</p>
      </>,
    ),
    task: { label: t("想自己试：把角度拖回去再放平，看展开长变不变", "If you like: drag the angle back up and down again, and see whether the flat length changes"), done: (s) => s.triedFlat },
  },
  {
    title: t("释放槽", "Bend relief"),
    label: t("释放槽", "Relief"),
    say: t(
      "法兰只占边的中间一段时，折弯区两端连着不折的板，会被撕裂或挤出鼓包。在折弯两端切出释放槽，把它和旁边的板分开。",
      "When the flange takes only the middle of an edge, the ends of the bend are joined to sheet that doesn't bend, and they tear or bulge. Cut a relief at each end of the bend to set it apart from the sheet beside it.",
    ),
    // 「切出释放槽」 at about 75%.
    show: ({ c, at }) => at(0.72, () => c.showRelief(true)),
    params: ({ s, c }) => (
      <>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-small font-medium">{t("折弯两端", "Ends of the bend")}</span>
          <Segmented
            size="sm"
            aria-label={t("释放槽", "Bend relief")}
            value={s.relief ? "on" : "off"}
            onValueChange={(v) => c.setRelief(v === "on")}
            options={[
              { value: "off", label: t("不处理", "Nothing") },
              { value: "on", label: t("释放槽", "Bend relief") },
            ]}
          />
        </div>
        {!s.relief && (
          <Hint tone="warning">
            {t(
              "撕裂、鼓包：折弯区两端还连着不折弯的板，金属在那里被强行撕开或挤出来。切出释放槽，让折弯区和旁边的板分开。",
              "Tearing, bulging: the ends of the bend are still joined to sheet that doesn't bend, and the metal there is forced to tear or bulge. Cut reliefs so the bend region is separate from the sheet beside it.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>释放槽要越过折弯区，伸进不折弯的那块板里一段，折弯区才和旁边真正分开。</p>
        <p>尺寸各家说法相反：Protolabs 给的是上限，宽不超过 0.76 mm；Fictiv 给的是下限，宽至少取 T 和 0.76 mm 中的较大者，深至少 1.5T。这里画的是宽 T、越过折弯区 1.5T。以供应商的 DFM 报告为准。</p>
      </>,
      <>
        <p>A relief has to run past the bend region, some way into the sheet that doesn't bend, before the bend is truly separate from what's beside it.</p>
        <p>
          Suppliers' guidance on the size points opposite ways: Protolabs gives an upper limit, no wider than 0.76 mm; Fictiv a lower limit, at least the larger of T and 0.76 mm wide, and at least 1.5T deep. The reliefs drawn
          here are T wide and run 1.5T past the bend region. Go by your supplier's DFM report.
        </p>
      </>,
    ),
    task: { label: t("想自己试：切回「不处理」，看两端", "If you like: switch back to “Nothing” and look at the ends"), done: (s) => s.triedRelief },
  },
  {
    title: t("最小法兰长度", "Minimum flange length"),
    label: t("最小法兰", "Min flange"),
    say: t(
      "法兰太短，折弯时搭不住下模的 V 槽，折不准，甚至折不了。常用的经验值是直段至少 4 倍料厚，这里料厚 1.5，就是 6 mm。",
      "Too short a flange can't span the V-die as it bends: the bend comes out inaccurate, or can't be made at all. A common rule of thumb is a straight length of at least 4 times the thickness: here 1.5 thick, so 6 mm.",
    ),
    // 「法兰太短」 at the start: it shrinks under 4T and fails; 「就是 6 mm」 at about 90%: back to 4T.
    show: ({ c, at }) => {
      at(0.06, () => c.bTo(4, 1300))
      at(0.84, () => c.bTo(6, 700))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("法兰直段 b", "Flange straight length b")}
          value={s.b}
          min={2}
          max={30}
          onChange={(v) => c.setParam("b", v)}
          hint={t(`4T = ${fmt(4 * s.T)} mm。这里按直段算，比按外形尺寸算更保守。`, `4T = ${fmt(4 * s.T)} mm. This counts only the straight length, which is more conservative than measuring to the outside.`)}
        />
        {tooShort(s) && (
          <Hint tone="warning">
            {t(
              `折不了：法兰 ${s.b} mm 短于 4T = ${fmt(4 * s.T)} mm，搭不住下模的 V 槽。把法兰加长到 4T 以上。`,
              `Can't be bent: the ${s.b} mm flange is shorter than 4T = ${fmt(4 * s.T)} mm and can't span the V-die. Make it longer than 4T.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>4T 是 Protolabs 的规则。折弯时板架在下模 V 槽的两条肩上，上模往下压；法兰得够长，折弯过程中一直搭在肩上，才折得准。</p>
        <p>所以最小法兰和下模的 V 槽宽度有关，各家的模具不同，数值也不同，以供应商为准。</p>
      </>,
      <>
        <p>4T is Protolabs' rule. In the press brake the sheet rests across the two shoulders of the V-die while the punch comes down; the flange has to be long enough to stay on its shoulder all through the bend to come out accurate.</p>
        <p>So the shortest flange depends on the width of the V-die. Suppliers' tooling differs, and so do their numbers: go by yours.</p>
      </>,
    ),
    task: { label: t("想自己试：把法兰拉到 4T 以下看失败，再改回来", "If you like: shorten the flange below 4T to see it fail, then set it back"), done: (s) => s.triedShort && !tooShort(s) },
  },
  {
    title: t("孔到折弯的距离", "How near a hole may be"),
    label: t("孔位", "Hole position"),
    say: t(
      "孔离折弯太近，折弯时会被拉成椭圆。经验值各家不同：一家要 4 倍料厚，一家要 2.5 倍料厚加 R。以供应商的规则为准。",
      "A hole too close to a bend gets pulled into an oval when it's bent. Suppliers' rules of thumb differ: one wants 4 times the thickness, another 2.5 times the thickness plus R. Go by your supplier's.",
    ),
    // 「太近」 at about 10%: the hole slides in and is pulled oval; 「4 倍料厚」 at about 50%: back out to 4T.
    show: ({ c, at }) => {
      at(0.08, () => c.holeTo(3, 1200))
      at(0.5, () => c.holeTo(6, 900))
    },
    params: ({ s, c }) => {
      const r = holeRules(s)
      return (
        <>
          <ParamSlider
            className="mt-2 px-0"
            label={t("孔边到折弯起点", "Hole edge to bend start")}
            value={s.hole}
            min={1}
            max={20}
            step={0.5}
            onChange={(v) => c.setHole(v)}
            hint={t("从孔边量到折弯切线，只算直段，偏保守。", "Measured from the hole's edge to the bend tangent line, straight length only: the stricter reading.")}
          />
          <ThicknessSlider s={s} c={c} min={0.8} max={2} />
          <div className="mt-1">
            <Readout label="Protolabs 4T" value={fmt(r.four)} unit="mm" tone={s.hole < r.four ? "warning" : undefined} />
            <Readout label="Fictiv 2.5T + R" value={fmt(r.fictiv)} unit="mm" tone={s.hole < r.fictiv ? "warning" : undefined} />
          </div>
          {s.hole < r.lo ? (
            <Hint tone="warning">
              {t(
                `变形：孔边离折弯 ${fmt(s.hole)} mm，两家的经验值都不够，折弯时孔会被拉变形。挪到 ${fmt(r.hi)} mm 以外。`,
                `Distorted: the hole's edge is ${fmt(s.hole)} mm from the bend, under both suppliers' rules, so bending pulls it out of shape. Move it out past ${fmt(r.hi)} mm.`,
              )}
            </Hint>
          ) : s.hole < r.hi ? (
            <Hint tone="warning">
              {t(
                `只满足一家：${fmt(s.hole)} mm 够 ${s.hole >= r.four ? "4T" : "2.5T + R"}，不够 ${s.hole >= r.four ? "2.5T + R" : "4T"}。下单前问清供应商用哪条。`,
                `Meets only one: ${fmt(s.hole)} mm clears ${s.hole >= r.four ? "4T" : "2.5T + R"} but not ${s.hole >= r.four ? "2.5T + R" : "4T"}. Ask your supplier which rule they use before ordering.`,
              )}
            </Hint>
          ) : null}
        </>
      )
    },
    body: byLocale(
      <>
        <p>Protolabs 要求孔在 4T 以外，Fictiv 给的是 2.5T + R。料厚一变，两条谁严谁松也会变：这里 R = 2，T = 1 时 2.5T + R 更严，T = 2 时 4T 更严。</p>
        <p>槽、缺口和其他切口也一样。实在要放在近处，常见的做法是折弯以后再加工这个孔，代价是多一道工序。</p>
      </>,
      <>
        <p>Protolabs wants holes more than 4T away, and Fictiv gives 2.5T + R. Change the thickness and which one is stricter changes too: here R = 2, and at T = 1, 2.5T + R is stricter; at T = 2, 4T is.</p>
        <p>Slots, notches and other cutouts are the same. If one really has to sit close, the usual way is to machine it after bending, at the cost of an extra operation.</p>
      </>,
    ),
    task: { label: t("想自己试：把孔拖到离折弯更近，看它什么时候变形", "If you like: drag the hole closer to the bend and see when it distorts"), done: (s) => s.triedHole },
  },
]

/** 思路卡: the order, how to ask an agent for this bracket, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定钣金参数：料厚 1.5、内折弯半径 2（不小于料厚）、K 因子 0.4",
      "基体法兰：底板宽 70，从板边到折弯起点的直段 40",
      "边线法兰：中间 40 宽的一段向上折 90°，直段 25（不短于 4 倍料厚）",
      "法兰只占边的一段：折弯两端切释放槽",
      "开孔：孔边离折弯起点至少 4 倍料厚",
      "展开：核对展开长，导出展开图给激光切割",
    ],
    prompt:
      "建一个钣金 L 形支架：料厚 1.5，内折弯半径 2，K 因子 0.4，折弯 90°。底板宽 70，从板边到折弯起点的直段 40。底板中间 40 宽的一段向上折成法兰，法兰直段 25。法兰两端各切一个释放槽，宽 1.5，伸过折弯起点 2.25。底板中线上开一个 Ø6 的通孔，孔边离折弯起点 10。用钣金特征建；不支持钣金的话，用等厚截面拉伸近似，折弯处内圆角 R2、外圆角 R3.5。建完告诉我按中性层算的展开长度；支持钣金的话，再导出展开图。",
    check: [
      "展开长：让它说出用的 K 因子和公式，自己按 BA = π × (R + K × T) × θ / 180 核一遍。这件是 69.08；按内侧弧长算是 68.14，按外侧是 70.50，都不对",
      "K 因子是中性层到内表面的距离除以料厚，不超过 0.5；把它当成回弹角或 R/T，就是弄混了",
      "是不是真的等厚：用拉伸近似时，内圆角 R2、外圆角 R3.5 要同心；外圆角不是 R3.5，折弯处就不等厚",
      "法兰只占边的一段，两端有没有释放槽：没有就会撕裂或鼓包",
      "内半径不小于料厚，法兰直段不短于 4 倍料厚，孔离折弯够远（4T，或 2.5T + R）：都是经验值，下单前以供应商的 DFM 报告为准",
    ],
  },
  {
    order: [
      "Set the sheet metal parameters first: thickness 1.5, inside bend radius 2 (no less than the thickness), K-factor 0.4",
      "Base flange: a plate 70 wide, with a straight length of 40 from its edge to where the bend starts",
      "Edge flange: the middle 40 of that edge bent up 90°, straight length 25 (no shorter than 4 times the thickness)",
      "The flange covers only part of the edge: cut reliefs at both ends of the bend",
      "The hole: its edge at least 4 times the thickness from where the bend starts",
      "Unfold it: check the flat length and export the flat pattern for laser cutting",
    ],
    prompt:
      "Build a sheet metal L bracket: thickness 1.5, inside bend radius 2, K-factor 0.4, bent 90°. The base plate is 70 wide, with a straight length of 40 from its edge to where the bend starts. The middle 40 of that edge is bent up into a flange with a straight length of 25. Cut a relief at each end of the flange, 1.5 wide, running 2.25 past where the bend starts. Put a Ø6 through hole on the base plate's centre line, its edge 10 from where the bend starts. Use sheet metal features; if sheet metal isn't supported, approximate it with a constant-thickness profile extruded, with an inside fillet of R2 and an outside fillet of R3.5 at the bend. When you're done, tell me the flat length worked out along the neutral axis, and if sheet metal is supported, export the flat pattern.",
    check: [
      "The flat length: have it name the K-factor and formula it used, and check it yourself with BA = π × (R + K × T) × θ / 180. This one is 69.08; along the inside arc it would be 68.14, along the outside 70.50, and both are wrong",
      "The K-factor is the distance from the neutral axis to the inside surface divided by the thickness, at most 0.5; taking it for the springback angle or R/T means it's mixed up",
      "Is it really one thickness throughout? Approximated by an extrude, the R2 inside fillet and the R3.5 outside fillet must share a centre; with any other outside fillet, the bend isn't the same thickness",
      "The flange covers only part of the edge: are there reliefs at both ends? Without them the ends tear or bulge",
      "Inside radius no less than the thickness, straight flange no shorter than 4 times the thickness, holes far enough from the bend (4T, or 2.5T + R): all rules of thumb, so go by your supplier's DFM report before ordering",
    ],
  },
)

const lesson: LessonDef<SheetState, SheetScene> = {
  id: "sheet-metal-bend",
  codes: ["4.3.1", "4.3.2", "4.3.3"],
  title: t("钣金：折弯、K 因子与展开", "Sheet metal: bends, K-factor and flat patterns"),
  create: (v, emit) => new SheetScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "钣金用钣金特征建：板厚不变，每个折弯带着 R、T、K，才能展开",
      "展开长 = 直段 + BA，BA 按中性层算：π(R + K·T)θ/180；按内侧或外侧算都不对",
      "内半径不小于料厚，法兰至少 4T，孔离折弯够远，局部法兰两端加释放槽；数值以供应商的 DFM 报告为准",
    ],
    [
      "Build sheet metal with sheet metal features: the thickness stays constant and every bend carries its R, T and K, so the part can be unfolded",
      "Flat length = straight lengths + BA, with BA along the neutral axis: π(R + K·T)θ/180; along the inside or the outside it's wrong",
      "Inside radius no less than the thickness, flanges at least 4T, holes well away from the bend, reliefs at both ends of a partial flange. Go by your supplier's DFM report for the numbers",
    ],
  ),
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      <SceneChip>
        T {fmt(s.T)} · R {fmt(s.R)} · K {s.K.toFixed(2)}
      </SceneChip>
      <SceneChip tone="primary">
        {Math.round(s.fold * s.theta)}° · {t("展开长", "Flat length")} {mm(flatLength(s))}
      </SceneChip>
    </div>
  ),
}

export default lesson
