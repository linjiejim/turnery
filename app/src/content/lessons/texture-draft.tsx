import { Eye } from "lucide-react"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import { TextureDraftScene, needed, ploughs, sineRelease, verdict, type Status, type TexState } from "./texture-draft.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 6.3.3 「咬花与拔模」: what a texture is → every bump a micro undercut → draft by depth → drag marks →
 * the core side, played step by step (docs/specs/2026-11-30-lesson-playback.md). Turned too far, the scene
 * says so: a call-out when the draft is short of the guideline for the depth, the grain the steel ploughs
 * through in the magnified section, drag marks on the walls, the inner walls red when the texture moves
 * onto the core. The numbers are the lesson's rules of thumb (Mold-Tech, Protolabs), not a texture
 * house's chart.
 */

function DepthSlider({ s, c, max = 150 }: { s: TexState; c: TextureDraftScene; max?: number }) {
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={t("纹理深度", "Texture depth")}
      unit="µm"
      value={s.depth}
      min={10}
      max={max}
      step={5}
      onChange={(v) => c.setDepth(v)}
      hint={t(`${(s.depth / 25.4).toFixed(1)} 千分之一英寸（纹理厂常用的单位）`, `${(s.depth / 25.4).toFixed(1)} thou (the unit texture houses often use)`)}
    />
  )
}

function DraftSlider({ s, c, max = 10 }: { s: TexState; c: TextureDraftScene; max?: number }) {
  return (
    <ParamSlider className="mt-1 px-0" label={t("拔模角", "Draft angle")} unit="°" value={s.draft} min={0} max={max} step={0.25} onChange={(v) => c.setDraft(v)} />
  )
}

const TONE: Record<Status, "success" | "warning" | undefined> = { good: "success", warn: "warning", bad: "warning" }
const WORD: Record<Status, string> = { good: t("够", "Enough"), warn: t("勉强", "Marginal"), bad: t("不够", "Too little") }

/** The guideline's range for the walls that carry the texture, in degrees, as text. */
function range(s: TexState) {
  const n = needed(s.textured ? s.depth : 0, s.inside)
  return `${n.lo.toFixed(1)}–${n.hi.toFixed(1)}`
}

function Need({ s }: { s: TexState }) {
  const v = verdict(s)
  const st = s.inside ? v.inner : v.outer
  return (
    <div className="mt-2">
      <Readout label={t("要", "Needs")} value={range(s)} unit="°" />
      <Readout label={t("现在", "Now")} value={`${s.draft}° · ${WORD[st]}`} tone={TONE[st]} />
    </div>
  )
}

function Legend() {
  const rows = [
    { cls: "bg-success", text: t("够：达到经验值的上限", "Enough: at the top of the guideline") },
    { cls: "bg-warning", text: t("勉强：在经验值范围里，看纹理厂怎么说", "Marginal: inside the guideline; ask the texture house") },
    { cls: "bg-destructive", text: t("不够：开模会刮花", "Too little: it will scuff on opening") },
  ]
  return (
    <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      {rows.map((r) => (
        <div key={r.cls} className="contents">
          <span className={cn("size-3 rounded-xs", r.cls)} />
          <span>{r.text}</span>
        </div>
      ))}
    </div>
  )
}

function WallSwitch({ s, c }: { s: TexState; c: TextureDraftScene }) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("外壁", "Outer walls")}</span>
      <Segmented
        size="sm"
        aria-label={t("外壁", "Outer walls")}
        value={s.textured ? "tex" : "smooth"}
        onValueChange={(v) => c.setTextured(v === "tex")}
        options={[
          { value: "smooth", label: t("光面", "Smooth") },
          { value: "tex", label: t("咬花", "Textured") },
        ]}
      />
    </div>
  )
}

function SideSwitch({ s, c }: { s: TexState; c: TextureDraftScene }) {
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("纹理在", "Texture on")}</span>
      <Segmented
        size="sm"
        aria-label={t("纹理在", "Texture on")}
        value={s.inside ? "in" : "out"}
        onValueChange={(v) => c.setInside(v === "in")}
        options={[
          { value: "out", label: t("外壁 · 型腔", "Outside · cavity") },
          { value: "in", label: t("内壁 · 型芯", "Inside · core") },
        ]}
      />
    </div>
  )
}

/** Below the guideline's lower end on the walls that carry the texture. */
const short = (s: TexState) => s.textured && (s.inside ? verdict(s).inner : verdict(s).outer) === "bad"

const STEPS: StepDef<TexState, TextureDraftScene>[] = [
  {
    title: t("咬花：刻在钢里的纹理", "Texture: etched into the steel"),
    label: t("咬花", "Texture"),
    say: t(
      "外观面上的皮纹、砂纹叫咬花。它先做在模具的钢面上，再复制到每一件塑料上。光面拔模 1° 就能脱模；换成咬花，同样的 1° 就不够了。",
      "The leather and sand grains on a show face are called texture. They're made on the mold steel first, then copied onto every molded part. A smooth wall releases with 1° of draft; give it a texture, and the same 1° isn't enough.",
    ),
    // The grain comes on as 「咬花」 is named; the call-out as 「不够了」 is said.
    show: ({ c, at }) => {
      at(0.15, () => c.showTexture())
      at(0.82, () => c.showCallout())
    },
    params: ({ s, c }) => (
      <>
        <WallSwitch s={s} c={c} />
        <DepthSlider s={s} c={c} />
        {short(s) && (
          <Hint tone="warning">
            {t(
              `拔模 ${s.draft}° 只够光面。咬花的每个凸起都是一个小倒扣，${s.depth} µm 深，经验上要 ${range(s)}°。`,
              `${s.draft}° of draft is only enough for a smooth wall. Every bump of a texture is a tiny undercut: ${s.depth} µm deep needs ${range(s)}° by the rule of thumb.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>常见的做法有三种：</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>化学蚀纹：钢面上贴好图案保护，再用酸腐蚀出凹凸。Mold-Tech 是最大的纹理厂之一，纹号写成 MT-11010 这样。</li>
          <li>电火花纹：按德国工程师协会的 VDI 3400 分级，数字越大越粗，VDI 12 约 Ra 0.4 µm，VDI 30 约 Ra 3.2 µm，VDI 45 约 Ra 18 µm。</li>
          <li>激光纹理：用激光一层层烧出图案，能做很规整的几何纹。</li>
        </ul>
        <p>纹理很浅时（比如 10 µm），1° 也够。纹理越深越粗，要的拔模越大。</p>
      </>,
      <>
        <p>There are three common ways to make it:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Chemical etching: the pattern is masked onto the steel and acid eats away the rest. Mold-Tech is one of the largest texture houses; its textures have numbers like MT-11010.</li>
          <li>EDM texture: graded by VDI 3400, a guideline of the Association of German Engineers, coarser as the number rises: VDI 12 is about Ra 0.4 µm, VDI 30 about Ra 3.2 µm, VDI 45 about Ra 18 µm.</li>
          <li>Laser texturing: a laser burns the pattern in layer by layer, which suits very regular geometric patterns.</li>
        </ul>
        <p>A very shallow texture (10 µm, say) is fine at 1°. The deeper and coarser the texture, the more draft it needs.</p>
      </>,
    ),
    task: { label: t("可以自己在光面和咬花之间切换，看表面怎么变", "If you like, switch between smooth and textured and see how the surface changes"), done: (s) => s.toggled },
  },
  {
    title: t("放大看：每个凸起都是一个小倒扣", "Up close: every bump is a tiny undercut"),
    label: t("微倒扣", "Micro undercut"),
    say: t(
      "这是侧壁的截面，横向放大了 10 倍，钢面是纹理的反形。拔模 1.5°，比凸起侧坡的斜角小，开模时钢得从凸起上犁过去。加到 4°，钢一动就离开了纹理。",
      "This is a section through the side wall, magnified 10× across; the steel carries the texture's negative. At 1.5° the draft is shallower than the bumps' flanks, so on opening the steel has to plough over them. At 4°, the steel clears the texture from its first move.",
    ),
    // The steel pulls off as 「开模时」 is said; the draft turns to 4° and it pulls again at 「加到 4°」.
    show: ({ c, at }) => {
      at(0.5, () => c.pullSteel())
      at(0.8, () => c.repull(4))
    },
    params: ({ s, c }) => (
      <>
        <DepthSlider s={s} c={c} />
        <DraftSlider s={s} c={c} />
        <div className="mt-2">
          <Readout label={t("这个纹理要", "This texture needs")} value={`≥ ${sineRelease(s.depth).toFixed(1)}`} unit="°" />
        </div>
        {s.pull > 0 && ploughs(s) && (
          <Hint tone="warning">
            {t(
              "拔模角小于凸起侧坡最陡处的斜角：钢一动就压在凸起上，只能把它刮掉。红色就是会被刮掉的那部分。",
              "The draft is less than the steepest flank of the bumps: the steel presses on them from its first move and can only scrape them off. The red is what gets scraped.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>开模时钢沿开模方向走。有拔模，钢往上走的同时也在离开壁面，拔模越大，离开得越快。凸起侧坡的斜角只要大过拔模角，钢就会压到凸起上。</p>
        <p>图里的纹理简化成了正弦，开模方向的箭头也和截面一样横向放大了。真实的皮纹凹凸不规则，最陡的那些侧坡决定要多少拔模。</p>
      </>,
      <>
        <p>When the mold opens, the steel moves along the pull direction. With draft, it also moves away from the wall as it rises, and the more draft, the faster it moves away. Wherever a bump's flank is steeper than the draft, the steel presses on the bump.</p>
        <p>The texture here is simplified to a sine, and the pull arrow is exaggerated across like the section. A real grain is irregular, and its steepest flanks decide how much draft it needs.</p>
      </>,
    ),
    task: {
      label: t("可以自己调深度和拔模，找出钢刚好不刮的角度", "If you like, turn the depth and the draft and find the angle where the steel just stops scraping"),
      done: (s) => s.sawRub && s.cleanPull,
    },
    extra: ({ c }) => (
      <Predict
        key="double"
        question={t("纹理深度从 50 µm 加到 100 µm，要的拔模角会怎样？", "The texture goes from 50 µm to 100 µm deep. What happens to the draft it needs?")}
        options={byLocale(["差不多不变", "大约翻一倍", "反而变小"], ["About the same", "Roughly doubles", "Gets smaller"])}
        answer={1}
        explain={t(
          "图案一样，深度翻倍，侧坡的斜率也翻倍。小角度下拔模角和斜率成正比，所以要的拔模大约也翻倍。",
          "Same pattern, twice as deep: the flanks are twice as steep. At small angles draft is proportional to that slope, so the draft needed roughly doubles too.",
        )}
        onReveal={() => c.setDepth(100)}
      />
    ),
  },
  {
    title: t("按深度给拔模", "Draft by depth"),
    label: t("拔模", "Draft"),
    say: t(
      "经验值：纹理每深 12.5 到 15 微米，侧壁加 1° 拔模。50 微米深，就要 3.3 到 4°。纹理再加深，同样的拔模又不够了。",
      "The rule of thumb: 1° of side-wall draft for every 12.5 to 15 µm of texture depth. At 50 µm that's 3.3 to 4°. Deepen the texture, and the same draft falls short again.",
    ),
    // The walls go from red to green as 「3.3 到 4°」 is said; the texture deepens at 「再加深」.
    show: ({ c, at }) => {
      at(0.48, () => c.draftTo(4))
      at(0.76, () => c.depthTo(75))
    },
    params: ({ s, c }) => (
      <>
        <DepthSlider s={s} c={c} />
        <DraftSlider s={s} c={c} />
        <Need s={s} />
        {short(s) && (
          <Hint tone="warning">
            {t(
              `拔模低于经验值的下限：${s.depth} µm 深要 ${range(s)}°。开模时钢会刮过纹理，留下拖花。加拔模，或者换浅一点的纹理。`,
              `The draft is below the guideline's lower end: ${s.depth} µm deep needs ${range(s)}°. On opening the steel will scrape the grain and leave drag marks. Add draft, or use a shallower texture.`,
            )}
          </Hint>
        )}
        <Legend />
      </>
    ),
    body: byLocale(
      <>
        <p>
          这个经验值出自 Mold-Tech 的技术资料：纹理每深 0.0005–0.0006″（12.5–15 µm），侧壁加 1° 拔模。以前流传的「每 0.001″ 1.5°」，它自己说已经不适用。Protolabs 的要求更直接：轻喷砂纹（PM-T1）至少 3°，中等（PM-T2）至少 5°。
        </p>
        <p>这些只是起点。同样的深度，图案和材料不同，要的拔模也不同：每个纹号最后以纹理厂和模厂给的数为准。</p>
      </>,
      <>
        <p>
          This rule of thumb comes from Mold-Tech's technical data sheet: 1° of side-wall draft for every 0.0005–0.0006″ (12.5–15 µm) of texture depth. The old “1.5° per 0.001″” it now calls no longer
          valid. Protolabs puts it more simply: at least 3° for a light bead-blast texture (PM-T1) and 5° for a medium one (PM-T2).
        </p>
        <p>These are starting points. At the same depth, different patterns and materials need different drafts: for each texture, go by the numbers the texture house and the molder give you.</p>
      </>,
    ),
    task: {
      label: t("可以自己把拔模加到四面重新变绿（纹理保持 75 µm 以上）", "If you like, add draft until all four walls are green again (keep the texture at 75 µm or more)"),
      done: (s) => s.depth >= 75 && verdict(s).worst === "good",
    },
    terms: ["draft"],
  },
  {
    title: t("拔模不够：开模时拖花", "Too little draft: drag marks on opening"),
    label: t("拖花", "Drag marks"),
    say: t(
      "纹理 75 微米，拔模只有 2°，开一次模。钢一路刮过去，把凸起磨平、磨亮，留下顺着开模方向的亮痕，这叫拖花。拔模加到 6°，再开一模，纹理就完好了。",
      "A 75 µm texture with only 2° of draft: open the mold. The steel scrapes all the way along, flattening and polishing the bumps into shiny streaks that run with the pull direction: drag marks. Add draft to 6°, mold another, and the texture comes out intact.",
    ),
    // The mould opens at 「开一次模」; it closes on a new shot and opens again at 「加到 6°」.
    show: ({ c, at }) => {
      at(0.17, () => c.eject())
      at(0.74, () => c.reshoot(6))
    },
    params: ({ s, c }) => {
      const st = verdict(s).outer
      return (
        <>
          <DraftSlider s={s} c={c} />
          <DepthSlider s={s} c={c} />
          <Need s={s} />
          {st === "bad" && (
            <Hint tone="warning">
              {t(
                `低于经验值的下限（要 ${range(s)}°）：钢面把凸起的顶刮平、磨亮，留下拖花。纹理越深越容易出，件也可能粘在型腔里。`,
                `Below the guideline's lower end (it needs ${range(s)}°): the steel rubs the tops of the bumps flat and shiny and leaves drag marks. The deeper the texture, the likelier; the part may stick in the cavity too.`,
              )}
            </Hint>
          )}
          {st === "warn" && (
            <Hint>{t("在经验值的范围里：可能有轻微的拖花，按纹理厂给的数定。", "Inside the guideline's range: there may be light drag marks; go by the texture house's number.")}</Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>怎么认：亮痕顺着开模方向，只出现在带纹理的侧壁上。顶面和开模方向垂直，钢直接离开，不会刮。</p>
        <p>别和银纹混了：材料没烘干造成的银纹顺着料流方向，和开模方向无关。</p>
      </>,
      <>
        <p>How to tell: the streaks run with the pull direction and only on the textured side walls. The top is square to the pull, so the steel leaves it straight away without rubbing.</p>
        <p>Don't confuse them with splay: the silver streaks from undried material run with the flow direction, unrelated to the pull direction.</p>
      </>,
    ),
    task: {
      label: t("可以自己把拔模调回 2° 看拖花，再加到亮痕消失", "If you like, set the draft back to 2° to see the drag marks, then add draft until the streaks are gone"),
      done: (s) => s.ejectedBad && s.ejectedClean,
    },
  },
  {
    title: t("型芯一侧更难", "The core side is harder"),
    label: t("型芯侧", "Core side"),
    say: t(
      "塑料冷却会收缩：外壁缩离型腔，帮着脱模；内壁却抱紧型芯。同样的纹理放到内壁，4° 就不够了，经验上要 2 到 3 倍的拔模。所以纹理尽量放在型腔一侧的外观面。",
      "Plastic shrinks as it cools: the outer walls pull away from the cavity, which helps release, but the inner walls grip the core. Put the same texture on the inner walls and 4° isn't enough; the rule of thumb is 2 to 3 times the draft. So keep texture on the show faces, on the cavity side.",
    ),
    // The texture moves inside, seen from below, as 「放到内壁」 is said.
    show: ({ c, at }) => at(0.36, () => c.showInside(true)),
    params: ({ s, c }) => (
      <>
        <SideSwitch s={s} c={c} />
        <DraftSlider s={s} c={c} max={12} />
        <Need s={s} />
        {s.inside && short(s) && (
          <Hint tone="warning">
            {t(
              `内壁抱紧型芯，纹理被压得更紧：${s.depth} µm 深在这里要 ${range(s)}°。给足拔模，或者换浅纹理、只在局部减浅。`,
              `The inner walls grip the core and press the texture in harder: ${s.depth} µm deep needs ${range(s)}° here. Give it the draft, or use a shallower texture, or make it shallower locally.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>2–3 倍也出自 Mold-Tech 的技术资料，说的是塑料收缩后抱紧钢面的地方，同样是经验值。</p>
        <p>内侧非要纹理：给足拔模，或者换浅纹理、只在局部减浅。拔模给得大，侧壁斜得明显，外形和内部空间都会跟着变。</p>
      </>,
      <>
        <p>The 2–3 times also comes from Mold-Tech's technical data, for faces the plastic shrinks onto, and it is a rule of thumb as well.</p>
        <p>If the inside really needs texture: give it plenty of draft, or use a shallower texture, or make it shallower locally. A large draft tilts the walls visibly, and the outside shape and the space inside change with it.</p>
      </>,
    ),
    task: {
      label: t("可以自己用拔模，或者更浅的纹理，让内壁变绿", "If you like, turn the inner walls green with draft or a shallower texture"),
      done: (s) => s.inside && verdict(s).inner === "good",
    },
    extra: ({ s, c }) => <DepthSlider s={s} c={c} max={100} />,
  },
]

/** 思路卡: the order, how to ask an agent for this cover, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定开模方向（这里 +Z）和外观面：纹理放在型腔一侧的外侧壁和顶面",
      "按纹理深度定拔模：经验值每 12.5–15 µm 加 1°，50 µm 取 4°；以纹理厂给的为准",
      "上视基准面画 72×46 的矩形，向 +Z 拉伸 26",
      "四个侧壁加拔模：以底面为中性面，往顶面收小",
      "从底面抽壳 2.2，开口朝下；内壁跟着带上同样的拔模",
      "在外观面上标纹号和深度，再做一次拔模分析",
    ],
    prompt:
      "建一个注塑外壳，Z 朝上，开模方向 +Z。在上视基准面（XY）上画关于原点对称的矩形，沿 X 72、沿 Y 46，向 +Z 拉伸 26。四个侧壁加 4° 拔模，以底面为中性面（底面尺寸不变），往顶面收小。再从底面抽壳，壁厚 2.2，开口朝下。外侧四个侧壁和顶面是咬花外观面，纹理深约 50 µm：4° 是按每 12.5–15 µm 加 1° 的经验值取的上限，最后以纹理厂给的为准。纹理不建成几何，用外观标在这些面上。把拔模角做成参数 Draft。建完以 +Z 为开模方向做一次拔模分析，列出每个内、外侧壁的拔模角。",
    check: [
      "带纹理的侧壁，拔模是不是按纹理深度给的：50 µm 约要 3.3–4°，不是沿用光面的 1°",
      "拔模方向对不对：以 +Z 为开模方向，侧壁往顶面收小；收反了就是倒拔模",
      "量对地方：底面是 72×46，顶面每边小 26 × tan 4° ≈ 1.8 mm，别拿顶面去对 72×46",
      "内壁（型芯一侧）如果也要纹理：拔模有没有给到外壁的 2–3 倍，或者换了浅纹理",
      "纹号和深度标在外观面上没有：4° 只是经验值的起点，以纹理厂给的为准",
      "试模件侧壁上有顺着开模方向的亮痕，先查这面的拔模够不够；顺着料流方向的银纹是材料受潮，是另一回事",
    ],
  },
  {
    order: [
      "First decide the pull direction (+Z here) and the show faces: texture goes on the outer walls and top, on the cavity side",
      "Set the draft from the texture depth: the rule of thumb is 1° per 12.5–15 µm, so 4° for 50 µm; go by the texture house in the end",
      "Sketch a 72×46 rectangle on the Top plane and extrude it 26 toward +Z",
      "Draft the four side walls: the bottom face is the neutral plane, and they narrow toward the top",
      "Shell it 2.2 from the bottom face, open at the bottom; the inner walls take the same draft",
      "Call out the texture and its depth on the show faces, then run a draft analysis",
    ],
    prompt:
      "Build an injection-molded cover, Z up, pull direction +Z. On the Top plane (XY), sketch a rectangle symmetric about the origin, 72 along X and 46 along Y, and extrude it 26 toward +Z. Draft the four side walls 4°, with the bottom face as the neutral plane (its size stays the same), narrowing toward the top. Then shell it from the bottom face, 2.2 thick, open at the bottom. The four outer side walls and the top are textured show faces, about 50 µm deep: 4° is the top of the 1° per 12.5–15 µm rule of thumb, and the texture house has the final word. Don't model the texture as geometry; mark it on those faces as an appearance. Make the draft angle a parameter, Draft. When you're done, run a draft analysis with +Z as the pull direction and list the draft of every inner and outer side wall.",
    check: [
      "Is the draft on the textured walls set from the texture depth? 50 µm needs about 3.3–4°, not the 1° left over from a smooth face",
      "Is the draft the right way round? With +Z as the pull direction the walls narrow toward the top; the other way is a back draft",
      "Measure the right place: the bottom is 72×46, and the top is 26 × tan 4° ≈ 1.8 mm smaller on each side, so don't hold the top to 72×46",
      "If the inner walls (core side) are textured too: did they get 2–3 times the outer walls' draft, or a shallower texture?",
      "Are the texture and its depth called out on the show faces? 4° is only the rule of thumb's starting point; the texture house has the final word",
      "Streaks along the pull direction on a molded part's side walls: check that face's draft first; silver streaks along the flow direction are wet material, a different problem",
    ],
  },
)

const lesson: LessonDef<TexState, TextureDraftScene> = {
  id: "texture-draft",
  codes: ["6.3.3"],
  title: t("咬花与拔模", "Texture and draft"),
  create: (v, emit) => new TextureDraftScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "纹理是钢面上的微小凹凸，开模时它们是一圈小倒扣：纹理越深，要的拔模越大",
      "起点：Mold-Tech 每 12.5–15 µm 深加 1°，Protolabs 轻纹理至少 3°、中等至少 5°；具体纹号以纹理厂和模厂为准",
      "型芯一侧（塑料抱紧钢面）要 2–3 倍拔模；纹理尽量放在外观面，拔模不够会拖花",
    ],
    [
      "A texture is tiny bumps and pits in the steel, and on opening they act as a field of small undercuts: the deeper the texture, the more draft",
      "Starting points: Mold-Tech's 1° per 12.5–15 µm of depth; Protolabs' 3° minimum for light and 5° for medium textures. For a specific texture, go by the texture house and the molder",
      "The core side, where the plastic shrinks onto the steel, needs 2–3 times the draft; keep texture on show faces, and too little draft leaves drag marks",
    ],
  ),
  next: {
    to: "/learn/lesson/draft-analysis",
    label: t("注塑：拔模与分型线", "Injection molding: draft and parting lines"),
    text: t("把整个零件拿来做拔模分析，再看分型线和倒扣。", "Run a draft analysis on a whole part, then look at the parting line and undercuts."),
  },
  overlay: ({ s }) => {
    const v = verdict(s)
    const st = s.inside ? v.inner : v.outer
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
        <SceneChip>
          <Eye />
          {s.step === 1
            ? t("截面 · 横向放大 10 倍", "Section · 10× across")
            : s.textured
              ? t(`咬花 ${s.depth} µm · ${s.inside ? "内壁" : "外壁"}`, `Texture ${s.depth} µm · ${s.inside ? "inside" : "outside"}`)
              : t("光面", "Smooth")}
        </SceneChip>
        <SceneChip tone="primary">
          {t("拔模", "Draft")} {s.draft}°{s.step !== 1 && s.textured ? ` · ${WORD[st]}` : ""}
        </SceneChip>
      </div>
    )
  },
}

export default lesson
