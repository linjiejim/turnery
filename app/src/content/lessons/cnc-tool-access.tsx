import type * as React from "react"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { bendRatio, DEPTH, leftoverArea, ruleRadius, type Relief, type Setup } from "./cnc-tool-access.part"
import { AccessScene, fits, setupsOf, tooThin, type AccessState } from "./cnc-tool-access.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 4.2.1 · 4.2.2 「刀具够不够得着」: subtracting → which direction reaches what → setups → the round inside
 * corner → radius against depth → dog-bones. Played step by step (docs/dev/lesson-authoring.md).
 *
 * Numbers: inside corner radius ≥ 1/3 of the depth, about 1 mm more for a better finish, one to two setups, cutting
 * length 3–4 × the diameter: Protolabs Network (Hubs), hubs.com/knowledge-base/how-design-parts-cnc-machining and
 * hubs.com/guides/cnc-machining. Tool bend: a cantilever's tip, F·L³/(3EI), I ∝ D⁴. The dog-bone's and the
 * T-bone's circles: plain geometry (cnc-tool-access.part.ts, checked in lesson-models.test.ts).
 */
const one = (v: number) => (Math.round(v * 10) / 10).toString()

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-small font-medium">{label}</span>
      {children}
    </div>
  )
}

const FROM: { value: Setup; label: string }[] = [
  { value: "top", label: t("从上", "Above") },
  { value: "front", label: t("从前", "Front") },
  { value: "under", label: t("从下", "Below") },
]

const RELIEFS: { value: Relief; label: string }[] = [
  { value: "round", label: t("圆角", "Round") },
  { value: "dogbone", label: t("狗骨", "Dog-bone") },
  { value: "tbone", label: t("T 骨", "T-bone") },
  { value: "tab", label: t("插件倒圆", "Round the insert") },
]

const STEPS: StepDef<AccessState, AccessScene>[] = [
  {
    title: t("从一整块料往下切", "Cut out of a solid block"),
    label: t("减材", "Subtract"),
    say: t(
      "CNC 加工是做减法：从一整块料开始，旋转的刀一层一层往下切，碰到哪里就切掉哪里。所以零件能做成什么样，先要看刀进不进得去。",
      "CNC machining subtracts. It starts from a solid block, and a spinning cutter takes away whatever it touches, layer by layer. So what a part can look like depends first on where the cutter can go.",
    ),
    show: ({ c, at }) => at(0.12, () => c.cutTo(1, 8200)),
    params: ({ s, c }) => (
      <ParamSlider
        className="mt-2 px-0"
        label={t("加工进度", "Progress")}
        unit="%"
        value={Math.round(s.cut * 100)}
        min={0}
        max={100}
        onChange={(v) => c.setCut(Math.max(0.02, v / 100))}
        hint={t("为了看得清，这里分三层切完；实际一层切多深，看材料、刀具和机床。", "Three passes here, to keep it readable; the real depth per pass depends on the material, the tool and the machine.")}
      />
    ),
    body: byLocale(
      <>
        <p>3D 打印担心的是「下面有没有东西托着」，CNC 担心的是「刀伸不伸得进来」。两种工艺的限制正好不一样，所以换工艺时，设计常常也要跟着改。</p>
        <p>这节课说的是三轴铣床：刀竖着，能沿 X、Y、Z 三个方向移动，自己不会歪过来。最常见，也最便宜。</p>
      </>,
      <>
        <p>3D printing worries about whether anything holds a layer up; CNC worries about whether the cutter can get in. The limits are different, so moving a part from one to the other often means changing the design.</p>
        <p>This lesson is about the three-axis mill: the cutter stands upright and moves along X, Y and Z, but never tilts. It is the most common kind, and the cheapest.</p>
      </>,
    ),
  },
  {
    title: t("够不够得着", "Can the cutter reach it?"),
    label: t("可达性", "Tool access"),
    say: t(
      "刀是直的，只能沿着它伸进来的方向切。从上面，够得着型腔；侧面的孔，要从侧面进刀；底面的沉孔，要从下面进。哪个方向都看不见的地方，普通铣刀就切不到。",
      "The cutter is straight, and only cuts along the direction it comes in from. From above it reaches the pocket; the side hole needs it to come from the side, and the counterbore underneath from below. A place you can't see from any direction, an ordinary end mill can't cut.",
    ),
    show: ({ c, at }) => {
      at(0.42, () => c.look("front"))
      at(0.62, () => c.look("under"))
      at(0.86, () => c.look("top"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-3">
        <Row label={t("进刀方向", "Cutter comes from")}>
          <Segmented size="sm" aria-label={t("进刀方向", "Cutter comes from")} value={s.from} onValueChange={(v) => c.setFrom(v)} options={FROM} />
        </Row>
        <div>
          <Readout label={t("型腔", "Pocket")} value={s.from === "top" ? t("够得着", "In reach") : t("够不着", "Out of reach")} tone={s.from === "top" ? "success" : "warning"} />
          <Readout label={t("侧孔", "Side hole")} value={s.from === "front" ? t("够得着", "In reach") : t("够不着", "Out of reach")} tone={s.from === "front" ? "success" : "warning"} />
          <Readout label={t("底面沉孔", "Counterbore below")} value={s.from === "under" ? t("够得着", "In reach") : t("够不着", "Out of reach")} tone={s.from === "under" ? "success" : "warning"} />
        </div>
      </div>
    ),
    body: byLocale(
      <>
        <p>判断很简单：沿着刀伸进来的方向看过去，看得见的面，刀才碰得到。转着模型看一圈，就能数出要从几个方向加工。</p>
        <p>
          看不见的地方叫倒扣。T 形槽和燕尾槽有专门的刀，刀头比刀杆宽，能伸进去再横着切。Hubs 的指南给的做法是：槽宽取整毫米的标准尺寸，旁边至少留出 4 倍倒扣深度的空隙，让刀伸得进去。
        </p>
      </>,
      <>
        <p>The test is simple: look along the way the cutter comes in. The faces you can see, it can touch. Turn the model around once and you can count the directions it has to be cut from.</p>
        <p>
          What you can't see is an undercut. T-slots and dovetails have cutters of their own, with a head wider than the shank that goes in and then cuts sideways. Hubs' guide says to keep the slot to a standard whole-millimeter width, and
          to leave at least four times the undercut's depth clear beside it, so the cutter can get in.
        </p>
      </>,
    ),
    task: { label: t("自己把三个方向都试一遍", "Try all three directions yourself"), done: (s) => s.triedFrom.length === 3 },
  },
  {
    title: t("每翻一次面，多装夹一次", "Every new side is another setup"),
    label: t("装夹", "Setups"),
    say: t(
      "三轴机床的刀只朝下，要翻的是零件。每换一面，就得松开、翻过来、重新找正，这叫一次装夹。照现在的画法，这个零件要装夹三次。把侧孔和沉孔都挪到顶面，一次就够。",
      "On a three-axis mill the cutter only points down, so it's the part that turns. Each new side means unclamping it, turning it over and lining it up again: one setup. As drawn, this part takes three. Move the side hole and the counterbore to the top, and one is enough.",
    ),
    show: ({ c, at }) => {
      at(0.3, () => c.nextSetup(1))
      at(0.52, () => c.nextSetup(2))
      at(0.8, () => c.allOnTop())
    },
    params: ({ s, c }) => {
      const list = setupsOf(s)
      const pick = [
        { value: "own", label: t("原来的面", "Its own side") },
        { value: "top", label: t("顶面", "The top") },
      ]
      return (
        <div className="mt-2 space-y-3">
          <Row label={t("侧孔开在", "Side hole on")}>
            <Segmented size="sm" aria-label={t("侧孔开在", "Side hole on")} value={s.sideOnTop ? "top" : "own"} onValueChange={(v) => c.setPlaces({ sideOnTop: v === "top" })} options={pick} />
          </Row>
          <Row label={t("沉孔开在", "Counterbore on")}>
            <Segmented size="sm" aria-label={t("沉孔开在", "Counterbore on")} value={s.boreOnTop ? "top" : "own"} onValueChange={(v) => c.setPlaces({ boreOnTop: v === "top" })} options={pick} />
          </Row>
          {list.length > 1 && (
            <Row label={t("看第几次", "Show setup")}>
              <Segmented size="sm" aria-label={t("看第几次装夹", "Show setup")} value={String(s.at)} onValueChange={(v) => c.showSetup(Number(v))} options={list.map((_, i) => ({ value: String(i), label: String(i + 1) }))} />
            </Row>
          )}
          <Readout label={t("装夹次数", "Setups")} value={list.length} tone={list.length === 1 ? "success" : list.length === 3 ? "warning" : undefined} />
          {list.length === 3 && (
            <Hint tone="warning">
              {t("三次装夹，就有两次重新找正。每次都会差一点点，分在两次装夹里加工的孔，相对位置最难保证。", "Three setups mean lining the part up twice more. Each time it lands slightly off, so the positions of holes cut in different setups are the hardest to hold.")}
            </Hint>
          )}
        </div>
      )
    },
    body: byLocale(
      <>
        <p>装夹是人工活，时间和工件大小几乎没关系，所以件数越少，它在单价里占得越多。Hubs 的建议是：三轴件尽量控制在一到两次装夹。实在不行，拆成两个简单零件再装起来，常常更便宜。</p>
        <p>还有一条容易漏：夹着的地方切不到。留一圈平整的侧面给虎钳夹，比四周全是曲面好加工得多。</p>
        <p>五轴机床能让刀斜过来，少翻几次面，代价是机时更贵。</p>
      </>,
      <>
        <p>
          A setup is done by hand and takes about as long for a small part as for a big one, so the fewer you make, the more of the price it is. Hubs suggests one or two setups for a three-axis part. When that won't do, two simple parts
          bolted together are often cheaper than one complicated one.
        </p>
        <p>Easy to forget: what the vise holds can't be cut. A band of flat side for the jaws makes a part far easier to machine than one that is curved all round.</p>
        <p>A five-axis machine can tilt the cutter and save setups, at a higher hourly rate.</p>
      </>,
    ),
    task: { label: t("把装夹次数降到一次", "Bring it down to one setup"), done: (s) => s.oneSetup },
  },
  {
    title: t("圆刀切不出方内角", "A round cutter leaves a round corner"),
    label: t("内角", "Inside corner"),
    say: t(
      "刀是圆的，切不出方的内角。走到型腔的角上，总有一小块料留在那里，圆角半径就是刀的半径。图上画成尖角，做出来还是圆的，不如一开始就画成圆角。",
      "The cutter is round, so it can't cut a square inside corner. In the corner of a pocket a sliver of stock is always left, and the corner's radius is the cutter's. Draw it sharp and it still comes out round, so draw the fillet from the start.",
    ),
    show: ({ c, at }) => at(0.1, () => c.visitCorner(5200)),
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("铣刀直径", "Cutter diameter")} value={s.d} min={4} max={20} step={2} onChange={(v) => c.setTool(v)} />
        <Readout label={t("内角最小半径", "Smallest inside radius")} value={s.d / 2} unit="mm" />
        <Readout label={t("每个角留下的料", "Left in each corner")} value={Math.round(leftoverArea(s.d / 2) * DEPTH)} unit="mm³" tone="warning" />
      </>
    ),
    body: byLocale(
      <>
        <p>只有竖着的内角受这个限制。外角随便多尖都行，刀从外面绕过去就是了。型腔底边也可以是尖的：平头铣刀的底本来就是平的。</p>
        <p>所以从型腔出发想，圆角要加在竖边上，底边留尖或者只给很小的圆角。底边圆角画大了，反而要换圆鼻刀或球头刀慢慢扫。</p>
      </>,
      <>
        <p>Only upright inside corners have this limit. Outside corners can be as sharp as you like: the cutter goes round them. The edge at the pocket's floor can be sharp too, since an end mill is flat at the bottom.</p>
        <p>So in a pocket, put the fillets on the upright edges and leave the floor edge sharp, or nearly. A large radius along the floor needs a bull-nose or ball-end cutter and slow passes.</p>
      </>,
    ),
    extra: () => (
      <Predict
        question={t("图上的内角画成尖的，加工厂会怎么做？", "The drawing shows a sharp inside corner. What does the shop do?")}
        options={byLocale(["用方的刀切", "来问你能不能改成圆角，或者改用电火花", "照样能切尖，就是慢一点"], ["Uses a square cutter", "Asks whether it can be a radius, or quotes EDM", "Cuts it sharp, only slower"])}
        answer={1}
        explain={t(
          "旋转的刀切出来的角一定是圆的。真要尖角，得用电火花把它烧出来，另外制作电极，贵得多。",
          "Anything a rotating tool cuts has a round corner. A truly sharp one takes electrical discharge machining with an electrode made for it, and costs far more.",
        )}
      />
    ),
    terms: ["fillet"],
  },
  {
    title: t("半径跟着腔深走", "The radius goes with the depth"),
    label: t("刀的长短", "Tool length"),
    say: t(
      "想让内角更尖，就得换更细的刀。腔又深，细刀伸得很长，一用力就弯，还会震。经验规则是：内角半径要大于腔深的三分之一。腔深 18 mm，内角至少 R6。",
      "A tighter corner takes a thinner cutter. In a deep pocket, a thin one has to reach a long way down: it bends under load and chatters. The rule of thumb: an inside corner radius of more than a third of the depth. For an 18 mm deep pocket, at least R6.",
    ),
    show: ({ c, at }) => {
      at(0.12, () => c.radiusTo(2.5, 1500))
      at(0.68, () => c.radiusTo(6.5, 1300))
    },
    params: ({ s, c }) => {
      const rel = bendRatio(s.r, s.depth)
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("内角半径", "Inside corner radius")} value={s.r} min={2} max={10} step={0.5} onChange={(v) => c.setRadius(v)} />
          <ParamSlider className="px-0" label={t("腔深", "Pocket depth")} value={s.depth} min={6} max={26} onChange={(v) => c.setDepth(v)} />
          <Readout label={t("至少要 R（腔深 ÷ 3）", "At least R (depth ÷ 3)")} value={one(ruleRadius(s.depth))} unit="mm" />
          <Readout label={t("刀的长径比", "Tool length ÷ diameter")} value={one(s.depth / (2 * s.r))} tone={tooThin(s) ? "warning" : "success"} />
          <Readout label={t("刀尖弯多少（和刚好够的刀比）", "Tip bends (vs. a tool that just meets the rule)")} value={`${rel >= 10 ? Math.round(rel) : one(rel)}×`} tone={tooThin(s) ? "warning" : "success"} />
          {tooThin(s) && (
            <Hint tone="warning">
              {t(
                `R${s.r} 配 ${s.depth} 深：刀太细太长。要么把圆角加大到 R${one(ruleRadius(s.depth))} 以上，要么把腔做浅。`,
                `R${s.r} at ${s.depth} deep: the tool is too thin for its length. Raise the radius past R${one(ruleRadius(s.depth))}, or make the pocket shallower.`,
              )}
            </Hint>
          )}
        </>
      )
    },
    body: byLocale(
      <>
        <p>刀夹在一头，另一头受力，是一根悬臂梁。刀尖弯多少，和伸出长度的三次方成正比，和直径的四次方成反比：同样深的腔，刀细一半，弯 16 倍。所以半径差一点点，加工难度能差很多。</p>
        <p>比三分之一再大 1 mm 左右更好。刀比圆角稍小一点，能走着弧线过角，不用在角上停下来急转，留下的刀纹也更少。</p>
        <p>整个零件的内角用同一个半径，一把刀做到底，不用换刀。</p>
      </>,
      <>
        <p>
          Held at one end and loaded at the other, the cutter is a cantilever. Its tip moves with the cube of the length and the inverse fourth power of the diameter: at the same depth, half the diameter bends 16 times as far. That is why a
          small difference in radius makes a big difference in the shop.
        </p>
        <p>About 1 mm more than a third is better still. A cutter slightly smaller than the corner goes round it in an arc, without stopping to turn, and leaves fewer marks.</p>
        <p>Use one radius for every inside corner of the part, and one cutter does them all.</p>
      </>,
    ),
    task: { label: t("把刀调到弯得厉害，再把它救回来", "Make the tool bend badly, then rescue it"), done: (s) => s.triedDeep && !tooThin(s) },
  },
  {
    title: t("方角的零件要装进来", "When a square insert has to go in"),
    label: t("狗骨", "Dog-bone"),
    say: t(
      "要是有个方角的零件得装进这个槽，圆角就会把它顶住。办法是在每个角上多切一刀，沿对角线让出一点，这叫狗骨；只往一条边上让，叫 T 骨。装进来的那件要是能改，把它的角倒圆更省事。",
      "If a square-cornered part has to go into this pocket, the round corners hold it up. Cut a little further into each corner, out along the diagonal, and you have a dog-bone; along one wall only, a T-bone. If the other part can change, rounding its corners is simpler still.",
    ),
    show: ({ c, at }) => {
      at(0.1, () => c.tryFit("round"))
      at(0.36, () => c.tryFit("dogbone"))
      at(0.6, () => c.tryFit("tbone"))
      at(0.82, () => c.tryFit("tab"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-3">
        <Segmented size="sm" aria-label={t("角上怎么处理", "What to do at the corners")} value={s.relief} onValueChange={(v) => c.pickRelief(v)} options={RELIEFS} />
        <Readout label={t("方角的插件", "The insert")} value={fits(s.relief) ? t("放得进去", "Goes in") : t("被圆角顶住", "Held up by the corners")} tone={fits(s.relief) ? "success" : "warning"} />
        {s.relief === "dogbone" && <Hint>{t("圆心在对角线上，离角一个刀具半径，圆正好经过角点。两条边各多切掉半径的 0.29 倍。", "The circle's center is one tool radius from the corner, on the diagonal, so it passes right through the corner. It cuts 0.29 of the radius past each wall.")}</Hint>}
        {s.relief === "tbone" && <Hint>{t("圆心在一条边上。另一条边保持完整，但这条边上要多切进一整个半径。", "The circle's center is on one wall. The other wall stays clean, but this one is cut a full radius deep.")}</Hint>}
      </div>
    ),
    body: byLocale(
      <>
        <p>狗骨常见在板材的插接件上：雕刻机切出来的木板、亚克力，槽和榫要插到底，四个角就都得让开。切口露在外面不好看时，用 T 骨把它藏到不显眼的那一边。</p>
        <p>它只解决角上打架，不管松紧。插件和槽之间的间隙，还得另外留。</p>
      </>,
      <>
        <p>Dog-bones are common in flat, slotted parts: wood or acrylic cut on a router, where a tab has to seat all the way into its slot. When the cut would show, a T-bone hides it along the less visible edge.</p>
        <p>They only stop the corners from clashing. How loose or tight the insert is needs its own clearance.</p>
      </>,
    ),
    task: { label: t("换三种办法，看哪种切口你能接受", "Try the three ways out, and see which cut you can live with"), done: (s) => s.triedRelief },
  },
]

const IDEA: Idea = byLocale(
  {
    order: [
      "先定从哪几面加工：把主要特征都放到同一面，争取一到两次装夹",
      "拉伸出整块料的外形，留一圈平整的侧面给虎钳夹",
      "从顶面往下切型腔，竖着的内角一律倒圆，半径大于腔深的三分之一，全件用同一个半径",
      "孔都从顶面打；非要开在侧面的，单独想清楚值不值得多一次装夹",
      "有方角零件要装进来的地方，加狗骨、T 骨，或者把那个零件的角倒圆",
    ],
    prompt:
      "建一个用三轴 CNC 铣的铝块：100 × 60 × 30，Z 朝上，外形中心在原点。从顶面切一个矩形型腔，54 × 42，深 18，左边离块的左侧面 8，前后居中；型腔四条竖边倒圆角 R7，底边不倒。在右侧打一个从顶面往下的沉头通孔：沉孔直径 16、深 8，通孔直径 6。再打一个直径 10、深 18 的盲孔，也从顶面打。所有特征都要能从顶面一次装夹加工完，不要在侧面和底面开任何特征。把型腔深度和圆角半径做成参数，圆角半径要大于深度的三分之一。建完告诉我：最深的型腔多深，最小的内角半径是多少，一共要几次装夹。",
    check: [
      "每条竖着的内角都有圆角，量一下最小的那个，要大于它那处腔深的三分之一",
      "从顶面往下看，所有特征都看得见。看不见的，就是要多装夹一次，或者根本切不到",
      "型腔底边留尖就行；底边给了大圆角，让它说明理由",
      "全件的内角半径是不是统一的，不统一就要多换一把刀",
      "三分之一是经验规则，不是硬界限；超了也能做，只是要慢、要贵，具体问加工厂",
    ],
  },
  {
    order: [
      "Decide which sides it is cut from first: put the main features on one side, and aim for one or two setups",
      "Extrude the block's outside, leaving a flat band of side for the vise",
      "Cut the pocket down from the top and fillet every upright inside corner with a radius of more than a third of the depth, the same radius throughout",
      "Drill every hole from the top; for one that has to be on the side, ask whether it is worth another setup",
      "Where a square-cornered part goes in, add dog-bones or T-bones, or round that part's corners",
    ],
    prompt:
      "Build an aluminum block to be milled on a three-axis CNC: 100 × 60 × 30, Z up, its outline centered on the origin. Cut a rectangular pocket from the top, 54 × 42 and 18 deep, 8 from the block's left side and centered front to back; fillet its four upright edges R7 and leave the floor edge sharp. On the right, add a counterbored through hole from the top: counterbore 16 in diameter and 8 deep, hole 6 in diameter. Add a blind hole 10 in diameter and 18 deep, also from the top. Every feature must be machinable from the top in one setup, with nothing on the sides or the bottom. Make the pocket depth and the corner radius parameters, the radius more than a third of the depth. When it's done, tell me the deepest pocket, the smallest inside corner radius, and how many setups it takes.",
    check: [
      "Every upright inside corner has a fillet; measure the smallest, which should be more than a third of the depth there",
      "Looking straight down from the top, every feature is visible. One that isn't means another setup, or can't be cut at all",
      "The pocket's floor edge can stay sharp; if it has a large radius, ask why",
      "One inside radius throughout, or the shop has to change cutters",
      "One third is a rule of thumb, not a hard limit: past it a part can still be made, slower and at a higher price. Ask the shop",
    ],
  },
)

const lesson: LessonDef<AccessState, AccessScene> = {
  id: "cnc-tool-access",
  codes: ["4.2.1", "4.2.2"],
  title: t("刀具够不够得着", "Can the cutter get there?"),
  create: (v, emit) => new AccessScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["刀从哪个方向看得见，才切得到；每多一个方向，多一次装夹", "圆刀切不出方内角：竖着的内角画成圆角，半径大于腔深的三分之一", "方角零件要装进来，就加狗骨、T 骨，或者把它的角倒圆"],
    [
      "The cutter reaches what it can see from the way it comes in; every other direction is another setup",
      "A round cutter can't cut a square inside corner: fillet the upright ones, with more than a third of the depth",
      "For a square-cornered insert, add dog-bones or T-bones, or round its corners",
    ],
  ),
  next: {
    to: "/learn/lesson/cnc-rules-cost",
    label: t("CNC 的比例、公差和成本", "CNC proportions, tolerances and cost"),
    text: t("够得着以后，再看腔多深、孔多深、壁多薄，以及哪些公差值得花钱。", "Once the cutter gets there: how deep, how thin, and which tolerances are worth paying for."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      {s.step === 1 && <SceneChip tone="primary">{FROM.find((f) => f.value === s.from)?.label}</SceneChip>}
      {s.step === 2 && (
        <SceneChip>
          {t("装夹", "Setups")} {setupsOf(s).length}
        </SceneChip>
      )}
      {s.step === 3 && <SceneChip>Ø{s.d}</SceneChip>}
      {s.step === 4 && (
        <SceneChip>
          R{s.r} · {t("深", "depth")} {s.depth}
        </SceneChip>
      )}
      {s.step === 5 && <SceneChip>{RELIEFS.find((r) => r.value === s.relief)?.label}</SceneChip>}
    </div>
  ),
}

export default lesson
