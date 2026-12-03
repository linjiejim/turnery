import { Eye, Fingerprint, LocateFixed } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, SceneChip } from "@/components/lesson-ui"
import { cn } from "@/lib/utils"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import {
  FinishScene,
  METALS,
  PLASTICS,
  anodizedSteel,
  flawsShow,
  halfMetal,
  showsOf,
  type Base,
  type Finish,
  type FinishState,
  type Rating,
  type Tone,
} from "./materials-finishes.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 6.3.1 「材质与表面处理」: roughness → metalness → the plastic surfaces a mold gives → metal finishes
 * and paint → which surface fears fingerprints and scratches, played step by step
 * (docs/specs/2026-11-30-lesson-playback.md). Turned too far, the scene says so: a metalness halfway
 * between plastic and metal, anodizing on stainless steel, a finish on the handled top face that shows
 * its fingerprints and scratches clearly.
 */
type Ctx = StepCtx<FinishState, FinishScene>

const NAME: Record<Finish, string> = {
  custom: t("自定义", "Custom"),
  gloss: t("高光", "Gloss"),
  matte: t("哑光", "Matte"),
  texture: t("咬花", "Textured"),
  soft: t("类肤感", "Soft-touch"),
  anodized: t("阳极氧化", "Anodized"),
  brushed: t("拉丝", "Brushed"),
  painted: t("喷漆", "Painted"),
}

const BASE: Record<Base, string> = { alu: t("铝合金", "Aluminum"), steel: t("不锈钢", "Stainless steel") }

/** How each finish is made, and on what. */
function process(s: FinishState) {
  switch (s.finish) {
    case "custom":
      return t("自定义材质", "Custom material")
    case "gloss":
      return t("塑料 · 模具镜面抛光", "Plastic · mirror-polished mold")
    case "matte":
      return t("塑料 · 模具喷砂或油石", "Plastic · blasted or stoned mold")
    case "texture":
      return t("塑料 · 模具蚀纹", "Plastic · etched mold texture")
    case "soft":
      return t("塑料 · 软触涂层", "Plastic · soft-touch coating")
    case "anodized":
      return `${BASE[s.base]} · ${t("喷砂 + 阳极氧化", "bead blast + anodize")}`
    case "brushed":
      return `${BASE[s.base]} · ${t("拉丝", "brushed")}`
    case "painted":
      return t("金属漆 + 清漆", "Metallic base coat + clear coat")
  }
}

function FinishPicker({ s, c, group, label }: Ctx & { group: Finish[]; label: string }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="w-10 shrink-0 text-small font-medium">{label}</span>
      <Segmented size="sm" aria-label={label} value={s.finish} onValueChange={(f: Finish) => c.setFinish(f)} options={group.map((f) => ({ value: f, label: NAME[f] }))} />
    </div>
  )
}

function RoughnessSlider({ s, c, hint }: Ctx & { hint?: string }) {
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={t("粗糙度", "Roughness")}
      unit=""
      value={s.roughness}
      min={0}
      max={1}
      step={0.01}
      onChange={(v) => c.setRoughness(v)}
      hint={hint ?? t("0 是镜面，1 是完全漫射。", "0 is a mirror, 1 fully diffuse.")}
    />
  )
}

function MetalnessSlider({ s, c }: Ctx) {
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={t("金属度", "Metalness")}
      unit=""
      value={s.metalness}
      min={0}
      max={1}
      step={0.01}
      onChange={(v) => c.setMetalness(v)}
      hint={t("0 是塑料、漆、玻璃这类非金属，1 是裸金属。", "0 is a non-metal such as plastic, paint or glass; 1 is bare metal.")}
    />
  )
}

const LEVEL = [t("不显", "Hides it"), t("会显", "Shows"), t("很显", "Shows clearly")]

function Meter({ value }: { value: Rating }) {
  return (
    <span className="inline-flex items-center gap-1">
      {[0, 1, 2].map((i) => (
        <span key={i} className={cn("h-1.5 w-4 rounded-full", i <= value ? (value === 2 ? "bg-warning" : "bg-foreground") : "bg-muted")} />
      ))}
      <span className="ml-1.5 text-small text-muted-foreground">{LEVEL[value]}</span>
    </span>
  )
}

function Shows({ s }: { s: FinishState }) {
  const r = showsOf(s)
  if (!r) return null
  const rows: [string, Rating][] = [
    [t("指纹", "Fingerprints"), r.prints],
    [t("细划痕", "Fine scratches"), r.scratches],
    [t("凹陷起伏", "Dents and waviness"), r.dents],
  ]
  return (
    <div className="mt-3 rounded-lg border p-3">
      <div className="text-small font-medium text-muted-foreground">
        {NAME[s.finish]} · {t("大致倾向", "Typical tendency")}
      </div>
      <div className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <span className="text-small">{k}</span>
            <Meter value={v} />
          </div>
        ))}
      </div>
    </div>
  )
}

/** Why the finish on the handled top face fails, per finish. */
const FLAW_WHY: Partial<Record<Finish, string>> = {
  gloss: t(
    "失败：常摸的面做成高光，指纹把倒影弄糊，划痕和凹陷也都看得见。换成咬花或喷砂，高光留给不常摸的地方。",
    "Failed: gloss on a face hands touch all day. Fingerprints blur the reflection, and the scratches and the dent show too. Use texture or bead blast here, and keep gloss for places nobody touches.",
  ),
  painted: t(
    "失败：清漆面和高光塑料一样，指纹、划痕、凹陷都显。常摸的地方别用高光清漆。",
    "Failed: a clear-coated face is as glossy as gloss plastic, so prints, scratches and the dent all show. Don't put a glossy clear coat where hands go.",
  ),
  matte: t(
    "失败：深色哑光上，指纹的油膜让那一小块变光，反而发亮。换成咬花，或者颜色浅一些。",
    "Failed: on dark matte, a fingerprint's oil makes that spot glossier, so it shines. Use texture, or a lighter color.",
  ),
  soft: t(
    "失败：深色类肤感显油印，常摸的地方还会磨亮。换成咬花，或者颜色浅一些。",
    "Failed: dark soft-touch shows the oil, and where it's handled it wears shiny. Use texture, or a lighter color.",
  ),
}

const STEPS: StepDef<FinishState, FinishScene>[] = [
  {
    title: t("粗糙度：高光的大小和清晰度", "Roughness: how big and how sharp the highlight is"),
    label: t("粗糙度", "Roughness"),
    say: t(
      "顶面上那条亮带，是后上方长灯箱的倒影。粗糙度说的是表面微观上有多不平。越光滑，倒影越清楚，像一面镜子。越粗糙，光散得越开，倒影就变成一大片柔和的亮。",
      "The bright band on the top face is the reflection of a long softbox above and behind. Roughness is how uneven the surface is at a microscopic scale. The smoother it is, the crisper the reflection, like a mirror. The rougher it is, the more the light spreads, until the reflection is a broad, soft glow.",
    ),
    // Mirror at 「越光滑」, then broad and soft at 「越粗糙」.
    show: ({ c, at }) => {
      at(0.46, () => c.roughnessTo(0.04, 900))
      at(0.68, () => c.roughnessTo(0.65, 1500))
    },
    params: (ctx) => (
      <>
        <RoughnessSlider {...ctx} />
        {ctx.s.roughness <= 0.05 && (
          <Hint>
            {t(
              "接近镜面：灯箱的边都看得清。这么光的面，一点点不平也会把倒影弄弯，第 5 步细看。",
              "Close to a mirror: you can see the softbox's edges. A face this glossy bends its reflection at the slightest unevenness; step 5 looks at that.",
            )}
          </Hint>
        )}
        {ctx.s.roughness >= 0.85 && (
          <Hint>
            {t("倒影散成了一片，看不出灯箱的形状：几乎完全漫射。", "The reflection has spread into a glow with no softbox shape left: almost fully diffuse.")}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>判断一个表面光不光，看的是倒影清不清楚、边缘利不利，不是亮不亮。所以评审外观要在有灯箱的环境里看：四周是一片均匀的灰，粗糙度的差别就看不出来。</p>
        <p>这里的粗糙度是渲染用的 0 到 1，和加工图上的表面粗糙度 Ra 方向一致，都是越大越粗，但两者没有固定的换算。给模具厂、加工厂提要求，用 Ra，或者 SPI、VDI 这类等级。</p>
      </>,
      <>
        <p>
          Whether a surface is glossy shows in how crisp its reflection is and how sharp the reflection's edges are, not in how bright it is. So review a finish in a room with softboxes: in an even gray
          surround, differences in roughness don't show.
        </p>
        <p>
          The roughness here is the 0-to-1 of rendering. It runs the same way as the surface roughness Ra on a drawing, bigger is coarser, but there is no fixed conversion between them. To brief a mold
          maker or a machine shop, use Ra, or grades such as SPI and VDI.
        </p>
      </>,
    ),
    task: { label: t("可以自己把粗糙度拉到 0.1 以下，再拉到 0.6 以上", "If you like, drag the roughness below 0.1, then above 0.6"), done: (s) => s.lowR && s.highR },
    extra: ({ c }) => (
      <Predict
        key="rough"
        question={t("粗糙度从 0.04 拉到 0.6，灯箱的倒影会怎样？", "Roughness goes from 0.04 to 0.6. What happens to the softbox's reflection?")}
        options={byLocale(
          ["越来越暗，最后消失", "变大变糊，光摊开了", "不变，只是颜色变浅"],
          ["It gets darker and finally disappears", "It grows and blurs as the light spreads out", "Nothing, it just gets paler"],
        )}
        answer={1}
        explain={t(
          "反射的总光量差不多，只是分散到更大的角度里：倒影变大、边缘变糊、最亮处变暗。",
          "About the same total light is reflected, just spread over a wider range of angles: the reflection grows, its edges blur, and its peak gets dimmer.",
        )}
        onReveal={() => c.sweepRoughness()}
      />
    ),
  },
  {
    title: t("金属度：高光是什么颜色", "Metalness: what color the highlight is"),
    label: t("金属度", "Metalness"),
    say: t(
      "金属度管高光的颜色。塑料、漆这类非金属，颜色在底下的漫反射里，表面那层高光是白的。金属没有漫反射，高光本身就带着颜色。真实材料的金属度，基本只有 0 和 1。",
      "Metalness sets the highlight's color. In non-metals such as plastic and paint, the color is in the diffuse light underneath, and the highlight on the surface is white. Metals have no diffuse light, and the highlight itself carries the color. Real materials are almost always metalness 0 or 1.",
    ),
    // The surface turns to metal at 「金属没有漫反射」.
    show: ({ c, at }) => at(0.52, () => c.metalnessTo(1, 1100)),
    params: (ctx) => (
      <>
        <MetalnessSlider {...ctx} />
        <RoughnessSlider {...ctx} />
        {halfMetal(ctx.s) && (
          <Hint tone="warning">
            {t(
              `失败：金属度 ${ctx.s.metalness.toFixed(2)}，既不是塑料也不是金属。漫反射少了一截，高光又带上了颜色，看起来像蒙了灰的金属，现实里没有这种材料。塑料、漆用 0，金属用 1。`,
              `Failed: metalness ${ctx.s.metalness.toFixed(2)} is neither plastic nor metal. Part of the diffuse light is gone and the highlight has picked up color, so it looks like dusty metal, and no real material looks like that. Use 0 for plastic and paint, 1 for metal.`,
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>非金属表面那层反光很弱：正对着看，只反射约 4% 的光；斜着看会变强，所以塑料件上和视线几乎平行的面，看起来更亮。</p>
        <p>金属正对着看也反射大部分的光，反光的颜色就是金属本身的颜色：黄铜的高光是黄的，铝和不锈钢的近乎白色。</p>
        <p>中间值只用来近似混合的东西，比如漆里混了金属片、金属上积了灰。这节课的金属漆就是这样近似的。</p>
      </>,
      <>
        <p>
          The reflection on a non-metal is weak: looking straight on, only about 4% of the light is reflected; it grows at a glancing angle, which is why faces of a plastic part seen nearly edge-on look
          brighter.
        </p>
        <p>A metal reflects most of the light even straight on, and the reflection takes the metal's own color: brass has yellow highlights, aluminum and stainless steel nearly white ones.</p>
        <p>In-between values only approximate mixtures, such as metal flakes in paint or dust on metal. That's how the metallic paint in this lesson is approximated.</p>
      </>,
    ),
    task: { label: t("可以自己把金属度拉到 0，再拉到 1，看高光的颜色", "If you like, drag the metalness to 0, then to 1, and watch the highlight's color"), done: (s) => s.m0 && s.m1 },
  },
  {
    title: t("塑料的四种表面", "Four plastic surfaces"),
    label: t("塑料表面", "Plastics"),
    say: t(
      "注塑件的高光、哑光和咬花，都是把模具钢面的样子复制到塑料上。模具抛成镜面出来是高光，打毛是哑光，蚀出纹路就是咬花。类肤感不是模具做的，是喷一层软涂层，或者包一层软胶。",
      "Gloss, matte and texture on a molded part are all copies of the mold steel's surface. A mirror-polished mold gives gloss, a roughened one matte, and an etched pattern texture. Soft-touch doesn't come from the mold: it's a soft coating sprayed on, or a layer of soft rubber molded over.",
    ),
    // Each surface as it is named; the part starts glossy.
    show: ({ c, at }) => {
      at(0.53, () => c.showFinish("matte"))
      at(0.61, () => c.showFinish("texture"))
      at(0.71, () => c.showFinish("soft"))
    },
    params: (ctx) => (
      <>
        <FinishPicker {...ctx} group={PLASTICS} label={t("表面", "Surface")} />
        <RoughnessSlider {...ctx} hint={t("模具抛得越光，粗糙度越低。", "The more polished the mold, the lower the roughness.")} />
        {ctx.s.finish === "soft" && (
          <Hint>
            {t(
              "类肤感摸着舒服，但涂层不耐磨：常摸的地方会磨亮，有的涂层几年后还会发黏。",
              "Soft-touch feels good, but the coating wears: spots that are handled a lot get shiny, and some coatings turn sticky after a few years.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>高光：模具镜面抛光，常用 SPI A 级（钻石膏抛光）。</li>
          <li>哑光：模具用油石或喷砂打毛，对应 SPI C、D 级。</li>
          <li>咬花：模具表面化学蚀纹（Mold-Tech 等纹理厂）或激光纹理，皮纹、砂纹、几何纹都有。</li>
          <li>类肤感：软触漆（弹性聚氨酯涂层），或者包胶（TPE）。</li>
        </ul>
        <p>表面是模具给的，零件出来就带着，不会掉；要改就得改模具。模具面越光，缩痕这类注塑缺陷越显，下一节细看。</p>
        <p>咬花做在侧壁上，要比光面留更大的拔模角，不然脱模时纹路会被刮花。</p>
      </>,
      <>
        <ul className="list-disc space-y-1 pl-5">
          <li>High gloss: a mirror-polished mold, typically SPI grade A (diamond buff).</li>
          <li>Matte: the mold is stoned or bead-blasted, SPI grades C and D.</li>
          <li>Textured: the mold surface is chemically etched (by texture houses such as Mold-Tech) or laser-textured, in leather, sand or geometric patterns.</li>
          <li>Soft-touch: a soft-touch paint (an elastomeric polyurethane coating), or an overmold (TPE).</li>
        </ul>
        <p>
          A surface that comes from the mold is on every part as it's molded and can't wear off; changing it means changing the mold. The more polished the mold, the more molding flaws such as sink marks
          show; the next lesson looks at them.
        </p>
        <p>Texture on a side wall needs more draft than a smooth face, or the texture gets scuffed as the part comes out of the mold.</p>
      </>,
    ),
    task: { label: t("可以自己把四种表面挨个切一遍，比较倒影", "If you like, switch through all four surfaces and compare the reflections"), done: (s) => PLASTICS.every((f) => s.seen.includes(f)) },
    note: t(
      "SPI 是美国塑料工业协会的模具表面等级（A 光、B 砂纸、C 油石、D 喷砂）；VDI 3400 是按粗糙度分级的电火花纹理，数字越大越粗。",
      "SPI is the US plastics industry's grading of mold finishes (A polished, B paper, C stone, D blasted); VDI 3400 grades EDM textures by roughness, and the higher the number, the coarser.",
    ),
    noteTitle: t("标准", "Standards"),
  },
  {
    title: t("金属和喷漆", "Metal and paint"),
    label: t("金属工艺", "Metal finishes"),
    say: t(
      "金属件的表面靠后处理。阳极氧化在铝的表面长出一层硬膜，膜里能染色，钢做不了。拉丝刷出平行的细纹，高光被拉成一条，和纹路垂直。喷漆是有色的底漆上罩一层清漆，金属漆里的铝片还会闪。",
      "Metal surfaces come from finishing. Anodizing grows a hard film out of the aluminum surface that can be dyed; steel can't do it. Brushing draws fine parallel lines, and the highlight stretches into a band at right angles to them. Paint is a colored base coat under a clear coat, and the aluminum flakes in metallic paint sparkle.",
    ),
    // 「钢做不了」: the same finish on stainless fails; then brushing, its lines turned at 「和纹路垂直」, then paint.
    show: ({ c, at }) => {
      at(0.37, () => c.showBase("steel"))
      at(0.44, () => c.showFinish("brushed"))
      at(0.62, () => c.showBrushAcross(true))
      at(0.71, () => c.showFinish("painted"))
    },
    params: (ctx) => {
      const { s, c } = ctx
      return (
        <>
          <FinishPicker {...ctx} group={METALS} label={t("工艺", "Finish")} />
          <div className="mt-2 flex items-center gap-3">
            <span className="w-10 shrink-0 text-small font-medium">{t("基材", "Metal")}</span>
            <Segmented
              size="sm"
              aria-label={t("基材", "Metal")}
              value={s.base}
              onValueChange={(b: Base) => c.setBase(b)}
              options={[
                { value: "alu", label: BASE.alu },
                { value: "steel", label: BASE.steel },
              ]}
            />
          </div>
          {s.finish === "brushed" && (
            <div className="mt-2 flex items-center gap-3">
              <span className="w-10 shrink-0 text-small font-medium">{t("纹路", "Lines")}</span>
              <Segmented
                size="sm"
                aria-label={t("纹路", "Lines")}
                value={s.brushAcross ? "across" : "along"}
                onValueChange={(v) => c.setBrushAcross(v === "across")}
                options={[
                  { value: "along", label: t("沿长边", "Lengthwise") },
                  { value: "across", label: t("沿短边", "Crosswise") },
                ]}
              />
            </div>
          )}
          {s.finish === "painted" && <Hint>{t("漆盖住了基材，铝和不锈钢上都能喷。", "The paint covers the metal: aluminum and stainless steel can both be painted.")}</Hint>}
          {anodizedSteel(s) && (
            <Hint tone="warning">
              {t(
                "失败：阳极氧化是让铝自己长出一层多孔的氧化膜再染色，钢上长不出这样的膜。要这种效果就改用铝合金；不锈钢要上色，一般靠 PVD 镀膜或喷涂。",
                "Failed: anodizing grows a porous oxide film out of the aluminum itself and dyes it, and steel can't grow such a film. For this look, switch to aluminum; stainless steel is usually colored with a PVD coating or paint.",
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>阳极氧化的膜是从铝本身长出来的，不是涂上去的，所以不会起皮；膜是多孔的，染色以后再封孔。钛和镁合金也能做。先喷砂再氧化，就是笔记本外壳那种细腻的哑光。</p>
        <p>拉丝的细纹，截面是一排小沟，法向在横过纹路的方向上来回变，光就往这个方向散开，所以亮带和纹路垂直。顺着纹路的划痕几乎看不见，横着纹路的很显眼。</p>
        <p>喷漆的两层各管一件事：清漆给出清楚的倒影，底漆给颜色和闪点。</p>
      </>,
      <>
        <p>
          The anodized film grows out of the aluminum itself rather than being coated on, so it can't peel; it is porous, and is sealed after dyeing. Titanium and magnesium alloys can be anodized too.
          Bead-blast first and then anodize, and you get the fine matte of a laptop case.
        </p>
        <p>
          In cross-section, brush lines are rows of tiny grooves, so the normal swings back and forth across the lines and spreads the light in that direction: the band runs at right angles to the lines.
          Scratches along the lines almost vanish; scratches across them stand out.
        </p>
        <p>The two coats of paint each do one job: the clear coat gives the crisp reflection, the base coat the color and the sparkle.</p>
      </>,
    ),
    task: {
      label: t("可以自己三种都看一遍，再把拉丝转个方向", "If you like, look at all three, then turn the brushing direction"),
      done: (s) => METALS.every((f) => s.seen.includes(f)) && s.turned,
    },
  },
  {
    title: t("哪种表面最怕指纹和划痕", "Which surface fears fingerprints and scratches most"),
    label: t("瑕疵", "Flaws"),
    say: t(
      "顶面天天被手摸，现在加上两枚指纹、几道细划痕和一个浅凹陷。高光面像镜子，样样都显。深色哑光也怕指纹，油膜在上面反而发亮。咬花把光打散，小瑕疵都混在里面。",
      "The top face is handled every day, so here come two fingerprints, a few fine scratches and a shallow dent. A glossy face is a mirror, and all of it shows. Dark matte fears fingerprints too: the oil film shines on it. Texture scatters the light, and small flaws blend in.",
    ),
    // The flaws go on at 「加上」; matte at 「深色哑光」, texture at 「咬花」.
    show: ({ c, at }) => {
      at(0.15, () => c.showFlaws(true))
      at(0.54, () => c.showFinish("matte"))
      at(0.78, () => c.showFinish("texture"))
    },
    params: (ctx) => {
      const { s, c } = ctx
      const why = flawsShow(s) ? FLAW_WHY[s.finish] : undefined
      return (
        <>
          <FinishPicker {...ctx} group={PLASTICS} label={t("塑料", "Plastic")} />
          <FinishPicker {...ctx} group={METALS} label={t("其他", "Other")} />
          {PLASTICS.includes(s.finish) && (
            <div className="mt-2 flex items-center gap-3">
              <span className="w-10 shrink-0 text-small font-medium">{t("颜色", "Color")}</span>
              <Segmented
                size="sm"
                aria-label={t("颜色", "Color")}
                value={s.tone}
                onValueChange={(v: Tone) => c.setTone(v)}
                options={[
                  { value: "dark", label: t("深灰", "Dark gray") },
                  { value: "mid", label: t("中灰", "Mid gray") },
                ]}
              />
            </div>
          )}
          <Shows s={s} />
          {why && <Hint tone="warning">{why}</Hint>}
        </>
      )
    },
    body: byLocale(
      <>
        <p>为了看得见，这里的凹陷稍微夸张了。</p>
        <p>指纹是一层油：在光面上把倒影弄糊，在哑光面上让那一小块变光，反而发亮。颜色越深，油印和细划痕越显。凹陷改变的是形状，只有清楚的倒影才会把它弯给你看，和颜色关系不大。</p>
        <p>所以常被手摸的面用咬花、喷砂，或者浅一些的哑光；高光留给不常摸、也不容易磕碰的地方。</p>
      </>,
      <>
        <p>The dent is slightly exaggerated here so you can see it.</p>
        <p>
          A fingerprint is a film of oil: on a glossy face it blurs the reflection; on a matte one it makes that spot glossier, so it shines. The darker the color, the more oil and fine scratches show. A
          dent changes the shape, and only a crisp reflection bends to show it, whatever the color.
        </p>
        <p>So faces that hands touch get texture, bead blast or a lighter matte; gloss goes where nobody touches it and nothing knocks it.</p>
      </>,
    ),
    task: {
      label: t("可以自己开着瑕疵，比较至少四种表面（包括高光和咬花）", "If you like, with the flaws on, compare at least four surfaces (including gloss and textured)"),
      done: (s) => s.flawSeen.length >= 4 && s.flawSeen.includes("gloss") && s.flawSeen.includes("texture"),
    },
    extra: ({ s, c }) => (
      <>
        <Predict
          key="flaws"
          question={t("同样的指纹、划痕和凹陷，哪种表面上最显眼？", "Same fingerprints, scratches and dent. On which surface do they stand out most?")}
          options={byLocale(["咬花", "高光", "喷砂阳极氧化"], ["Textured", "High gloss", "Bead-blasted anodized"])}
          answer={1}
          explain={t(
            "高光面像一面镜子：油膜把倒影弄糊，划痕把光散开，凹陷让倒影弯掉，样样都看得见。咬花和喷砂本身就把光打散了，小瑕疵混在里面。",
            "A glossy face is a mirror: the oil blurs the reflection, the scratches scatter light and the dent bends the reflection, so all of it shows. Texture and bead blast already scatter the light, so small flaws blend in.",
          )}
          onReveal={() => c.setFinish("gloss")}
        />
        <Button size="sm" variant={s.flaws ? "secondary" : "primary"} className="mt-3" onClick={() => c.setFlaws(!s.flaws)}>
          <Fingerprint />
          {s.flaws ? t("去掉瑕疵", "Remove flaws") : t("加上瑕疵", "Add flaws")}
        </Button>
        {s.finish === "brushed" && (
          <Hint>{t("拉丝面上，顺着纹路的划痕几乎看不见，横着纹路的很显眼。", "On brushed metal, scratches along the lines almost vanish; scratches across them stand out.")}</Hint>
        )}
      </>
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this housing and its finish, what to check in what comes back (rewritten from the old quiz). */
const IDEA: Idea = byLocale(
  {
    order: [
      "先建外形：圆角的块，顶面一圈倒大圆角；表面处理不改几何",
      "定哪些面常被手摸、会不会被磕碰，在什么灯光下看",
      "按部位选材料和工艺：塑料的高光、哑光、咬花来自模具，类肤感是涂层或包胶；金属靠阳极氧化、拉丝、喷漆",
      "核对材料和工艺配不配：阳极氧化只用于铝、钛、镁合金",
      "渲染时金属度只用 0 或 1，粗糙度按表面给；在有灯箱的环境里看倒影，常摸的面加上指纹、划痕再看一遍",
    ],
    prompt:
      "建一个手持小产品的外壳实体（像充电宝），Z 朝上。在上视基准面（XY）上画一个关于原点对称的矩形，长 110（沿 X）、宽 64（沿 Y），四个角倒 R16；向 +Z 拉伸 20。顶面一圈边倒 R6，底面一圈边倒 R1.5。把长、宽、高和三个圆角半径做成参数。外观设成深灰、哑光。另外列一份 CMF 说明：材料是注塑 PC/ABS，深灰；顶面和侧面常被手握，用模具蚀纹的细皮纹咬花，不要高光；渲染时金属度 0，粗糙度约 0.6（经验值）。建完量一下外形尺寸，并从斜上方截一张图给我。",
    check: [
      "外形是不是 110×64×20，四角 R16、顶边 R6：让它量出来，别只看截图",
      "材料和工艺配不配：「不锈钢阳极氧化」是错的，阳极氧化只用于铝（还有钛、镁合金）；不锈钢要上色，一般靠 PVD 镀膜或喷涂",
      "常摸的面是不是避开了高光：手握的面、遥控器背壳用咬花、喷砂或浅色哑光；深色哑光和类肤感会显油印，类肤感还会磨亮",
      "工艺名写对没有：塑料的高光、哑光、咬花是模具表面做的，类肤感是涂层或包胶，不是模具",
      "渲染参数：金属度是不是 0 或 1（金属漆这类混合的除外），粗糙度和写的表面对得上",
      "拉丝件标没标纹路方向：亮带和纹路垂直，顺着纹路的划痕才藏得住",
    ],
  },
  {
    order: [
      "Build the shape first: a rounded block with a large round along the top edge; the finish doesn't change the geometry",
      "Decide which faces hands touch, whether they get knocked, and under what light they're seen",
      "Pick material and process by zone: gloss, matte and texture on plastics come from the mold, soft-touch is a coating or an overmold; metals get anodized, brushed or painted",
      "Check that the material and the process go together: anodizing is only for aluminum, titanium and magnesium alloys",
      "In renders, use metalness 0 or 1 and a roughness that fits the surface; look at the reflections under softboxes, and look again at the handled faces with fingerprints and scratches",
    ],
    prompt:
      "Build the housing of a small handheld product (like a power bank) as a solid, Z up. On the Top plane (XY), sketch a rectangle symmetric about the origin, 110 long along X and 64 wide along Y, with R16 corners, and extrude it 20 toward +Z. Round the top edge all round with R6 and the bottom edge with R1.5. Make the length, width, height and the three radii parameters. Set the appearance to dark gray, matte. Also write a CMF note: injection-molded PC/ABS in dark gray; the top and sides are held in the hand, so give them a fine leather grain etched into the mold, no gloss; for renders, metalness 0 and roughness about 0.6 (a rule of thumb). When you're done, measure the overall size and send me a screenshot from above at an angle.",
    check: [
      "Is it 110×64×20 with R16 corners and an R6 top edge? Have it measured, don't go by a screenshot",
      "Do the material and process go together? “Anodized stainless steel” is wrong: anodizing is for aluminum (and titanium and magnesium alloys); stainless steel is usually colored with a PVD coating or paint",
      "Does gloss stay off the handled faces? Grips and a remote's back shell want texture, bead blast or a light matte; dark matte and soft-touch show oil, and soft-touch wears shiny",
      "Are the processes named right? Gloss, matte and texture on plastics are made by the mold surface; soft-touch is a coating or an overmold, not the mold",
      "Render settings: is the metalness 0 or 1 (mixtures such as metallic paint aside), and does the roughness match the surface named?",
      "Does a brushed part say which way the lines run? The band runs at right angles to them, and only scratches along the lines hide",
    ],
  },
)

const lesson: LessonDef<FinishState, FinishScene> = {
  id: "materials-finishes",
  codes: ["6.3.1"],
  title: t("材质与表面处理", "Materials and finishes"),
  create: (v, emit) => new FinishScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "粗糙度管高光的大小和清晰度，金属度管高光有没有颜色、有没有漫反射；真实材料的金属度基本只有 0 或 1",
      "工艺名要对：塑料的光面、哑光、咬花来自模具表面；类肤感是涂层或包胶；阳极氧化只用于铝、钛、镁",
      "越光的表面越显指纹、划痕和凹陷；常被手摸的地方用咬花、喷砂或哑光",
    ],
    [
      "Roughness sets how big and sharp a highlight is; metalness sets whether the highlight is colored and whether there is diffuse light. Real materials are almost always metalness 0 or 1",
      "Name processes correctly: gloss, matte and texture on plastics come from the mold surface; soft-touch is a coating or an overmold; anodizing is for aluminum, titanium and magnesium",
      "The glossier the surface, the more it shows fingerprints, scratches and dents; use texture, bead blast or matte where hands touch",
    ],
  ),
  next: {
    to: "/learn/lesson/sink-marks",
    label: t("光面会放大缺陷", "Sink marks on gloss"),
    text: t("同一个凹陷，为什么在高光面上一眼可见，在咬花面上几乎看不到。", "Why the same dent jumps out on a glossy face and nearly vanishes on a textured one."),
  },
  overlay: ({ s, c }) => (
    <div className="absolute left-3 top-3 flex flex-wrap gap-2">
      <SceneChip>
        <Eye />
        {process(s)}
      </SceneChip>
      <SceneChip tone="primary">
        {t("粗糙度", "Roughness")} {s.roughness.toFixed(2)} · {t("金属度", "Metalness")} {s.metalness.toFixed(2)}
      </SceneChip>
      <button type="button" className="pointer-events-auto" onClick={() => c.keyView()} aria-label={t("回到原视角", "Back to the original view")} title={t("回到原视角", "Back to the original view")}>
        <SceneChip>
          <LocateFixed />
        </SceneChip>
      </button>
    </div>
  ),
}

export default lesson
