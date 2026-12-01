import { Check, Eye, LocateFixed } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import { RADIUS, SIDE, ZebraScene, blendFits, reachOf, type Blend, type ZebraState } from "./zebra-stripes.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.3.1 · 5.3.3 「斑马纹：用反光看曲面质量」: shaded vs stripes → G0 → G1 → G2 → a blind test → why a
 * fillet isn't enough → checking from several angles, played step by step
 * (docs/specs/2026-11-30-lesson-playback.md). Each step acts out its change on the shoulder of a housing;
 * turned too far, the shaded view hides a G1 seam, G0 and G1 seams break or kink the stripes, a G2 blend
 * longer than the side face can't be built, and a seam that looks smooth from one angle may not from another.
 */
type Ctx = StepCtx<ZebraState, ZebraScene>

const BLEND_LABEL: Record<Blend, string> = {
  G0: t("G0 尖边", "G0 sharp edge"),
  G1: t("G1 圆角", "G1 fillet"),
  G2: t("G2 混接", "G2 blend"),
}

function BlendSwitch({ s, c, only }: Ctx & { only?: Blend[] }) {
  const all: Blend[] = only ?? ["G0", "G1", "G2"]
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("接法", "Joint")}</span>
      <Segmented
        size="sm"
        aria-label={t("接法", "Joint")}
        value={s.blend}
        onValueChange={(b: Blend) => c.setBlend(b)}
        options={all.map((b) => ({ value: b, label: BLEND_LABEL[b] }))}
      />
    </div>
  )
}

/** What the stripes say about the joint on screen. */
function JointHint({ s }: { s: ZebraState }) {
  if (s.blend === "G0")
    return (
      <Hint tone="warning">
        {t(
          "G0：法向在边上突变，倒影跳到另一组灯管上，条纹对不齐。要圆滑过渡，这里至少要 G1。",
          "G0: the normal changes abruptly at the edge, the reflection jumps to other tubes, and the stripes don't line up. For a smooth transition, this needs at least G1.",
        )}
      </Hint>
    )
  if (s.blend === "G1")
    return (
      <Hint tone="warning">
        {t(
          "G1：条纹接上了，可在圆角的两条边界上各折一下：曲率在那里从 0 跳到 1/R。接上不等于光顺。",
          "G1: the stripes connect, but kink at both edges of the fillet, where the curvature jumps from 0 to 1/R. Connected isn't the same as smooth.",
        )}
      </Hint>
    )
  return <Hint>{t("G2：曲率也连续，条纹顺滑流过，宽度渐变，没有折点。", "G2: the curvature is continuous too, so the stripes flow through, changing width gradually, with no kinks.")}</Hint>
}

function DisplaySwitch({ s, c }: Ctx) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="text-small font-medium">{t("显示", "Display")}</span>
      <Segmented
        size="sm"
        aria-label={t("显示", "Display")}
        value={s.zebra ? "zebra" : "shaded"}
        onValueChange={(v) => c.setZebra(v === "zebra")}
        options={[
          { value: "shaded", label: t("着色", "Shaded") },
          { value: "zebra", label: t("斑马纹", "Zebra stripes") },
        ]}
      />
    </div>
  )
}

function RadiusSlider({ s, c }: Ctx) {
  return <ParamSlider className="px-0" label={t("圆角大小 R", "Fillet size R")} value={s.radius} min={RADIUS.min} max={RADIUS.max} onChange={(v) => c.setRadius(v)} />
}

/** A G2 blend too long for the side face: why, with the numbers on screen. */
function FitFail({ s }: { s: ZebraState }) {
  if (blendFits(s.blend, s.radius)) return null
  const reach = reachOf(s.blend, s.radius)
  return (
    <Hint tone="warning">
      {t(
        `失败：G2 混接从离棱边 1.5 R = ${reach} mm 的地方开始弯，侧面只有 ${SIDE} mm 高，放不下。同样大小的 G1 圆角只占 R = ${s.radius} mm，还放得下。减小 R，或者把侧面做高。`,
        `Failed: a G2 blend starts bending 1.5 R = ${reach} mm from the sharp edge, and the side face is only ${SIDE} mm high, so it doesn't fit. A G1 fillet of the same size takes only R = ${s.radius} mm and would still fit. Use a smaller R, or a taller side.`,
      )}
    </Hint>
  )
}

function BlindTest({ s, c }: Ctx) {
  const picked = s.guess !== null ? s.order[s.guess] : null
  return (
    <>
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className="text-small font-medium">{t("样件", "Sample")}</span>
        <Segmented
          size="sm"
          aria-label={t("样件", "Sample")}
          value={String(s.sample)}
          onValueChange={(v) => c.setSample(Number(v))}
          options={[0, 1, 2].map((i) => ({ value: String(i), label: t(`样件 ${i + 1}`, `Sample ${i + 1}`) }))}
        />
      </div>
      <Button size="sm" variant="primary" className="mt-3" onClick={() => c.guess()}>
        <Check />
        {t("这个是 G2", "This one is G2")}
      </Button>
      {picked === "G2" && (
        <Hint>
          {t(
            "答对了。条纹从一个面流到另一个面，宽度渐变，没有折点：这是 G2。",
            "Correct. The stripes flow from one face to the other, changing width gradually, with no kinks: this is G2.",
          )}
        </Hint>
      )}
      {picked === "G1" && (
        <Hint tone="warning">
          {t(
            "这是 G1 圆角：条纹接上了，但在圆角的两条边界上拐了个折。再看看另外两个。",
            "This is the G1 fillet: the stripes connect, but they kink at both edges of the fillet. Look at the other two.",
          )}
        </Hint>
      )}
      {picked === "G0" && (
        <Hint tone="warning">
          {t("这是 G0 尖边：条纹在边上错开、断了。再看看另外两个。", "This is the G0 sharp edge: the stripes are offset and broken at the edge. Look at the other two.")}
        </Hint>
      )}
    </>
  )
}

const STEPS: StepDef<ZebraState, ZebraScene>[] = [
  {
    title: t("反光比形状更挑剔", "Reflections are pickier than shape"),
    label: t("斑马纹", "Zebra"),
    say: t(
      "这是外壳的肩部：顶面、侧面，中间一道圆角，着色看着很顺。斑马纹把一排平行灯管的倒影画成黑白条纹。反光对曲率变化极敏感，着色看不出的问题，条纹一眼就暴露。",
      "This is the shoulder of a housing: a top face, a side face and a fillet between them, and shaded, it looks smooth. Zebra stripes draw the reflections of a row of parallel light tubes in black and white. Reflections are extremely sensitive to changes in curvature: what the shaded view hides, the stripes show at a glance.",
    ),
    // 「斑马纹把……」 starts a little before halfway.
    show: ({ c, at }) => at(0.4, () => c.zebraOn()),
    params: (ctx) => (
      <div className="mt-2">
        <DisplaySwitch {...ctx} />
        {!ctx.s.zebra && (
          <Hint tone="warning">
            {t(
              "着色的明暗随法向变化。这个 G1 圆角的法向是连续的，明暗也连续，圆角边界上曲率的跳变在着色里很难看出来。",
              "Shading follows the normal. This G1 fillet's normal is continuous, so the shading is too, and the jump in curvature at the fillet's edges is hard to see.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>斑马纹不是贴在面上的图案，是反射：条纹落在哪，由视线和法向一起决定。所以转动视图，条纹会跟着流动。</p>
        <p>条纹的疏密和走向，跟着法向变化的快慢走，也就是曲率。曲率一跳，条纹就拐弯；着色里几乎看不出的跳变，条纹会把它画成一个折。</p>
      </>,
      <>
        <p>Zebra stripes aren't a pattern painted on the faces; they're reflections: where a stripe lands depends on the line of sight and the normal together. That's why the stripes flow as you turn the view.</p>
        <p>
          How close the stripes are and which way they run follow how fast the normal changes, that is, the curvature. Where the curvature jumps, the stripes turn a corner; a jump you can barely see in the shaded
          view, the stripes draw as a kink.
        </p>
      </>,
    ),
    task: {
      label: t("自己在着色和斑马纹之间切换，对比圆角的两条边界", "Switch between shaded and stripes yourself and compare the two edges of the fillet"),
      done: (s) => s.toggled && s.zebra,
    },
    note: t(
      "Rhino 用 Zebra，SOLIDWORKS 叫「斑马条纹」，Fusion 用 Zebra Analysis，Alias 还有 Light Tunnel 和 Iso-Angle。",
      "Rhino has Zebra, SOLIDWORKS calls it “Zebra Stripes”, Fusion has Zebra Analysis, and Alias also offers Light Tunnel and Iso-Angle.",
    ),
    noteTitle: t("各软件叫法", "What each package calls it"),
  },
  {
    title: t("G0：条纹断开", "G0: broken stripes"),
    label: t("G0 断开", "G0 breaks"),
    say: t(
      "先看 G0：顶面和侧面只在边上碰到，是一道尖边。法向在边上突变，倒影跟着跳，条纹在这里错开、断开。",
      "First, G0: the top and the side only meet at an edge, a sharp one. The normal changes abruptly there, the reflection jumps with it, and the stripes break and shift at the edge.",
    ),
    show: ({ c, at }) => at(0.1, () => c.blendTo("G0")),
    params: (ctx) => (
      <div className="mt-2">
        <BlendSwitch {...ctx} />
        <JointHint s={ctx.s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>有的设计要的就是这道棱；想要圆滑过渡的地方，停在 G0 就不行。</p>
        <p>折角只有几度的 G0 接缝，着色里很难看出来，条纹在接缝上照样对不齐。</p>
      </>,
      <>
        <p>Some designs want exactly this edge; where you want a smooth transition, G0 isn't enough.</p>
        <p>A G0 seam with a corner of only a few degrees is hard to see in the shaded view, but the stripes still don't line up across it.</p>
      </>,
    ),
  },
  {
    title: t("G1：条纹折一下", "G1: the stripes kink"),
    label: t("G1 折点", "G1 kinks"),
    say: t(
      "换成等半径圆角，就是 G1：法向连续，条纹接上了。但曲率在圆角边界上，从 0 一下跳到半径的倒数，条纹在这两条边上各折一下。",
      "Roll it with a constant-radius fillet and it's G1: the normal is continuous, and the stripes connect. But at the fillet's edges the curvature jumps from 0 to one over the radius, and the stripes kink at each of them.",
    ),
    show: ({ c, at }) => at(0.1, () => c.blendTo("G1")),
    params: (ctx) => (
      <div className="mt-2">
        <BlendSwitch {...ctx} />
        <JointHint s={ctx.s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>等半径圆角的截面是圆弧，曲率处处是 1/R；它和平面相切，平面的曲率是 0，所以在边界上曲率从 0 一步跳到 1/R。</p>
        <p>条纹接上，说明法向连续；拐了个折，说明曲率不连续。别把「条纹接上了」当成光顺。</p>
      </>,
      <>
        <p>A constant-radius fillet has an arc for its section, with a curvature of 1/R all along; it's tangent to a flat face, whose curvature is 0, so at the edge the curvature steps from 0 straight to 1/R.</p>
        <p>Connected stripes mean the normal is continuous; a kink means the curvature isn't. Don't take “the stripes connect” for smooth.</p>
      </>,
    ),
    terms: ["fillet"],
  },
  {
    title: t("G2：顺滑流过", "G2: flowing through"),
    label: t("G2 顺滑", "G2 flows"),
    say: t(
      "再换成曲率连续的 G2 混接：曲率从 0 慢慢升起，再落回 0。条纹从顶面顺滑地流到侧面，宽度渐变，没有折点。",
      "Now a curvature-continuous G2 blend: the curvature rises gradually from 0 and falls back to 0. The stripes flow smoothly from the top onto the side, changing width gradually, with no kinks.",
    ),
    show: ({ c, at }) => at(0.1, () => c.blendTo("G2")),
    params: (ctx) => (
      <div className="mt-2">
        <BlendSwitch {...ctx} />
        <JointHint s={ctx.s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>一条好记的规律：条纹的连续性比曲面低一阶。曲面 G0，条纹断开；曲面 G1，条纹连着但有折角；曲面 G2，条纹自己是顺滑的。</p>
        <p>这里的混接两端曲率都是 0，中间升到一个峰，和顶面、侧面都是 G2 相接。</p>
      </>,
      <>
        <p>
          A rule worth remembering: the stripes are one order less continuous than the surface. A G0 surface gives broken stripes; a G1 surface, stripes that connect but have corners; a G2 surface, stripes that
          are smooth themselves.
        </p>
        <p>The blend here has zero curvature at both ends and rises to one peak in between, meeting both the top and the side with G2.</p>
      </>,
    ),
    task: {
      label: t("自己把三种接法都切一遍，对比接缝上的条纹", "Switch through all three joints yourself and compare the stripes over the seam"),
      done: (s) => s.seenG0 && s.seenG1 && s.seenG2,
    },
  },
  {
    title: t("盲测：哪个是 G2", "Blind test: which one is G2?"),
    label: t("盲测", "Blind test"),
    say: t(
      "盲测：三个样件，顺序打乱，只看条纹挑出 G2。条纹断开的是 G0，接上却拐折的是 G1，宽度渐变、一路顺滑的才是 G2。",
      "A blind test: three samples, shuffled. Pick the G2 one from the stripes alone. Broken stripes are G0, connected but kinked are G1, and only stripes that change width gradually and flow all the way are G2.",
    ),
    show: ({ c, at }) => {
      // The three samples go by unnamed, then each is named as the words describe it.
      at(0.1, () => c.showSample(1))
      at(0.2, () => c.showSample(2))
      at(0.38, () => c.revealSample("G0"))
      at(0.55, () => c.revealSample("G1"))
      at(0.72, () => c.revealSample("G2"))
    },
    body: byLocale(
      <p>按这个顺序看：先看条纹在接缝上对不对得齐，对不齐是 G0；再看过接缝时拐不拐弯，拐弯是 G1；都没有，宽度又是渐变的，才是 G2。</p>,
      <p>Look in this order: first, do the stripes line up across the seam? If not, it's G0. Then, do they turn a corner as they cross it? If so, it's G1. Neither, and the width changes gradually: that's G2.</p>,
    ),
    task: { label: t("自己挑出 G2 的样件：换一个样件，它的名字就藏起来", "Pick the G2 sample yourself: turn to a sample, and its name is hidden"), done: (s) => s.guessedRight },
    extra: (ctx) => <BlindTest {...ctx} />,
  },
  {
    title: t("圆角为什么不够", "Why a fillet isn't enough"),
    label: t("圆角", "Fillet"),
    say: t(
      "等半径圆角的截面是圆弧，只有 G1。半径改大，折点还在，只是挪了位置。换成 G2 混接，折点才消失，代价是过渡要长约 1.5 倍。",
      "A constant-radius fillet has an arc for its section, so it's only G1. Make the radius bigger, and the kinks are still there, just moved. Switch to a G2 blend and they go, at the price of a transition about 1.5 times as long.",
    ),
    show: ({ c, at }) => {
      // 「半径改大」, then 「换成 G2 混接」.
      at(0.26, () => c.radiusTo(24))
      at(0.55, () => c.blendTo("G2"))
    },
    params: (ctx) => (
      <div className="mt-2 space-y-2">
        <BlendSwitch {...ctx} only={["G1", "G2"]} />
        <RadiusSlider {...ctx} />
        <FitFail s={ctx.s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>R 变了，曲率跳的高度 1/R 跟着变，跳本身还在：普通的等半径圆角（滚球圆角）无论多大都只有 G1。</p>
        <p>G2 混接要占更长的过渡距离（这里约 1.5 倍），换来的是没有断点的高光；面不够长，就放不下。SOLIDWORKS 圆角有「曲率连续」选项，Plasticity 的圆角有 G2 剖面，Rhino 用 BlendSrf。</p>
      </>,
      <>
        <p>Change R and the height of the curvature jump, 1/R, changes with it, but the jump stays: an ordinary constant-radius fillet (a rolling-ball fillet) is only G1, however large.</p>
        <p>
          A G2 blend takes a longer transition (about 1.5 times as long here), and in return the highlight has no breaks; if the face isn't long enough, it won't fit. SOLIDWORKS fillets have a “Curvature
          continuous” option, Plasticity's fillets have a G2 profile, and in Rhino you use BlendSrf.
        </p>
      </>,
    ),
    task: { label: t("改一改圆角大小，比较 G1 和 G2", "Change the fillet size and compare G1 with G2"), done: (s) => s.radiusChanged && s.seenG1 && s.seenG2 },
    extra: ({ c }) => (
      <Predict
        question={t("G1 圆角的半径从 14 加大到 28，条纹的折点会怎样？", "The G1 fillet's radius goes from 14 to 28. What happens to the kinks in the stripes?")}
        options={byLocale(
          ["消失，大半径就是 G2", "还在，只是换了位置；要去掉得改用曲率连续的混接", "变成断开"],
          ["They disappear; a large radius is G2", "They're still there, just in a different place; to get rid of them, switch to a curvature-continuous blend", "They turn into breaks"],
        )}
        answer={1}
        explain={t(
          "圆弧截面的圆角无论多大都只有 G1：曲率在边界上从 0 跳到 1/R。要光顺得换 G2 混接。",
          "A fillet with a circular cross-section is only G1, however large it is: the curvature jumps from 0 to 1/R at its edges. For smoothness, switch to a G2 blend.",
        )}
        onReveal={() => {
          c.setBlend("G1")
          c.setRadius(28)
        }}
      />
    ),
    terms: ["fillet"],
  },
  {
    title: t("汽车和家电上的高光", "Highlights on cars and appliances"),
    label: t("多角度", "Angles"),
    say: t(
      "车身、家电外壳上，人看到的就是这些高光线。条纹会随视角移动，检查时多转几个角度，让条纹扫过每一条接缝。一个角度看着顺，不算数。",
      "On a car body or an appliance housing, these highlight lines are what people see. The stripes move with the view, so when you check, turn it through several angles and let the stripes sweep across every seam. Smooth from one angle doesn't count.",
    ),
    show: ({ c, at }) => {
      // 「多转几个角度」: the stripes flow over the fillet as the view swings, then back to the key view.
      at(0.32, () => c.orbit(-35, 40))
      at(0.55, () => c.orbit(30, 20))
      at(0.8, () => c.orbit(0))
    },
    params: (ctx) => (
      <div className="mt-2 space-y-2">
        <BlendSwitch {...ctx} />
        <ParamSlider
          className="px-0"
          label={t("条纹密度", "Stripe density")}
          unit=""
          value={ctx.s.freq}
          min={4}
          max={20}
          onChange={(v) => ctx.c.setFreq(v)}
          hint={t("只改条纹的疏密，不改曲面。", "Changes only how close the stripes are, not the surface.")}
        />
        {ctx.s.blend !== "G2" && (
          <Hint tone="warning">
            {t(
              "转动视图：条纹跟着流动，接缝上的错开或折点换了位置，可一直都在。只有换成 G2，它才消失。",
              "Turn the view: the stripes flow, and the break or kink at the seam moves, but it's always there. Only a G2 blend makes it go.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>在展厅灯光下，高光一折，看上去就是「面没做好」。</p>
        <p>一般产品以 G2 为光顺的基本要求。汽车外观的 Class-A 曲面追求近乎完美的高光，接缝处常做到 G3。</p>
      </>,
      <>
        <p>Under showroom lights, a kinked highlight reads as “a badly made surface”.</p>
        <p>For general products, G2 is the basic requirement for smoothness. Class-A surfaces on car exteriors aim for near-perfect highlights and are often G3 at the seams.</p>
      </>,
    ),
    task: { label: t("自己转动视图，看条纹怎么流动", "Orbit the view yourself and watch how the stripes flow"), done: (s) => s.orbited },
    extra: ({ c }) => (
      <div className="mt-2">
        <Button size="sm" variant="ghost" onClick={() => c.resetView()}>
          <LocateFixed />
          {t("回到原视角", "Back to the original view")}
        </Button>
      </div>
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this shoulder, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定每条接缝要几阶：要光顺的外观面，一般以 G2 为基本要求",
      "在前视基准面 XZ 上画截面：顶面宽 55、侧面高 45，两面成 90°，沿 Y 对称拉伸 110",
      "顶面和侧面之间用曲率连续（G2）的混接，不用等半径圆角；两个面上都留够过渡的长度",
      "打开斑马纹，看条纹在接缝上对不对得齐、过接缝时拐不拐弯",
      "多转几个角度，让条纹扫过每一条接缝，再下结论",
    ],
    prompt:
      "建一个外壳肩部的试样：在前视基准面（XZ，Z 朝上）上画截面，顶面沿 -X 宽 55，侧面沿 -Z 高 45，两面在原点处成 90°，沿 Y 对称拉伸 110。顶面和侧面之间的棱不要用等半径圆角，用曲率连续（G2）的混接：从棱边往两侧各 21 mm 处开始弯，和顶面、侧面都 G2 相接。把顶面宽、侧面高、过渡长度做成参数。建完打开斑马纹，从两三个角度截图给我，条纹要扫过这条接缝；并报出混接两条边界上两侧的曲率。",
    check: [
      "条纹在接缝上对不对得齐：错开、断开是 G0，那里其实是一道尖边",
      "条纹接上了但在边界上折一下：那只是 G1，用的多半是等半径圆角；把半径改大也去不掉",
      "说是 G2，就看混接边界两侧的曲率是不是相等，别只看截图",
      "多转几个角度再下结论：条纹随视角移动，一个角度看着顺不算数",
      "过渡放不放得下：G2 混接比同样大小的圆角长约 1.5 倍，侧面太短会失败",
    ],
  },
  {
    order: [
      "First decide how continuous each seam must be: for visible surfaces meant to look smooth, G2 is the usual baseline",
      "Sketch the section on the Front plane XZ: a top 55 wide and a side 45 high at 90°, extruded 110 along Y",
      "Join the top and the side with a curvature-continuous (G2) blend rather than a constant-radius fillet, leaving room for the transition on both faces",
      "Turn on zebra stripes and see whether they line up across the seam and whether they turn a corner as they cross it",
      "Turn the view through several angles so the stripes sweep across every seam before you decide",
    ],
    prompt:
      "Build a test piece of a housing's shoulder: on the Front plane (XZ, Z up), sketch a section with a top 55 wide along -X and a side 45 high along -Z, meeting at 90° at the origin, and extrude it 110 along Y, symmetric. Don't round the edge between the top and the side with a constant-radius fillet; use a curvature-continuous (G2) blend that starts bending 21 mm from the edge on each face and meets both the top and the side with G2. Make the top width, side height and transition length parameters. When you're done, turn on zebra stripes and send me screenshots from two or three angles, with the stripes sweeping across the seam, and report the curvature on both sides of each edge of the blend.",
    check: [
      "Do the stripes line up across the seam? Broken and shifted stripes mean G0: there's really a sharp edge there",
      "Stripes that connect but kink at the edges are only G1, most likely a constant-radius fillet; a bigger radius won't remove the kink",
      "If it's said to be G2, check that the curvature is equal on both sides of each edge of the blend; don't go by a screenshot",
      "Turn the view through several angles before deciding: the stripes move with the view, and smooth from one angle doesn't count",
      "Does the transition fit? A G2 blend is about 1.5 times as long as a fillet of the same size, and on a short side it fails",
    ],
  },
)

/** What the stripes do over each kind of seam. */
const READING: Record<Blend, string> = {
  G0: t("条纹错开、断开", "stripes break and shift"),
  G1: t("条纹在圆角两边各折一下", "stripes kink at both edges"),
  G2: t("条纹顺滑流过", "stripes flow through"),
}

/** The display, and what the seam on screen is and does (the blind test names its sample only once revealed). */
function SceneBadges({ s }: { s: ZebraState }) {
  const blend = s.step === 4 ? s.order[s.sample] : s.blend
  const named = s.step !== 0 && (s.step !== 4 || s.reveal)
  const fits = blendFits(blend, s.radius)
  return (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2 pr-24">
      <SceneChip>
        <Eye />
        {s.zebra ? t("斑马纹", "Zebra stripes") : t("着色", "Shaded")}
      </SceneChip>
      {s.step === 4 && !s.reveal && (
        <SceneChip tone="primary">
          {t("样件", "Sample")} {s.sample + 1}
        </SceneChip>
      )}
      {named && (
        <SceneChip className={!fits ? "text-destructive" : blend === "G2" ? "text-primary" : "text-warning"}>
          {s.step === 4 && `${t(`样件 ${s.sample + 1}`, `Sample ${s.sample + 1}`)} · `}
          {BLEND_LABEL[blend]}
          {s.zebra && ` · ${fits ? READING[blend] : t("做不出来", "can't be built")}`}
        </SceneChip>
      )}
    </div>
  )
}

const lesson: LessonDef<ZebraState, ZebraScene> = {
  id: "zebra-stripes",
  codes: ["5.3.1", "5.3.3"],
  title: t("斑马纹：用反光看曲面质量", "Zebra stripes: judging surfaces by their reflections"),
  create: (v, emit) => new ZebraScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "斑马纹是平行灯管的反光：断开 = G0，拐折 = G1，顺滑流过 = G2",
      "等半径圆角只有 G1，改半径去不掉高光折点；要光顺用曲率连续的混接",
      "一般产品以 G2 为光顺底线，汽车 Class-A 常做到 G3；检查时多转几个角度",
    ],
    [
      "Zebra stripes are reflections of parallel light tubes: broken = G0, kinked = G1, flowing smoothly across = G2",
      "A constant-radius fillet is only G1, and changing the radius won't remove the kink in the highlight; for smoothness, use a curvature-continuous blend",
      "For general products, G2 is the minimum for smoothness, and automotive Class-A is often G3. Check from several angles",
    ],
  ),
  overlay: ({ s }) => <SceneBadges s={s} />,
}

export default lesson
