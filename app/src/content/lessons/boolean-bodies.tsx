import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { R, relation, volumes } from "./boolean-bodies.part"
import { BooleanScene, FEATURES, type BoolState, type Op } from "./boolean-bodies.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 1.2.3 「布尔与多实体」: the tool body → join → cut, and which from which → intersect → the feature tree read as
 * Booleans → new body → where a Boolean fails. Played step by step (docs/dev/lesson-authoring.md).
 * The volumes are exact (boolean-bodies.part.ts, checked in lesson-models.test.ts).
 */
type Ctx = StepCtx<BoolState, BooleanScene>
const cm3 = (v: number) => (v / 1000).toFixed(1)

const OPS: { value: Op; label: string }[] = [
  { value: "none", label: t("先不算", "Apart") },
  { value: "join", label: t("合并", "Join") },
  { value: "cut", label: t("A 减 B", "A − B") },
  { value: "cutBA", label: t("B 减 A", "B − A") },
  { value: "meet", label: t("相交", "Intersect") },
]

/** Which operation, how far B stands, and the volume that comes of it. */
function Tune({ s, c, ops = OPS }: Ctx & { ops?: typeof OPS }) {
  const v = volumes(s.off)
  const now = s.op === "none" ? null : v[s.op]
  return (
    <div className="mt-2 space-y-2">
      <Segmented size="sm" aria-label={t("布尔运算", "Boolean")} value={s.op} onValueChange={(op) => c.pickOp(op)} options={ops} />
      <ParamSlider className="px-0" label={t("B 的轴线伸出 A 的右边", "B's axis past A's right side")} value={s.off} min={-10} max={24} onChange={(off) => c.pickOff(off)} />
      <div>
        <Readout label="A" value={cm3(v.a)} unit="cm³" />
        <Readout label="B" value={cm3(v.b)} unit="cm³" />
        <Readout label={t("重叠", "Overlap")} value={cm3(v.both)} unit="cm³" />
        {now !== null && <Readout label={t("结果", "Result")} value={cm3(now)} unit="cm³" tone="primary" />}
      </div>
    </div>
  )
}

const STEPS: StepDef<BoolState, BooleanScene>[] = [
  {
    title: t("先有一块，再问怎么算", "First a body, then a question"),
    label: t("工具体", "Tool body"),
    say: t(
      "每次拉伸或者旋转，先得到一块实体，叫工具体。接着要回答一个问题：它和已经有的那块，怎么算到一起？这就是布尔运算。",
      "Every extrude or revolve first makes a body: the tool body. Then comes a question: how does it combine with the body that's already there? That is a Boolean operation.",
    ),
    show: ({ c, at }) => at(0.5, () => c.slide(2, 2200)),
    params: ({ s, c }) => <ParamSlider className="mt-2 px-0" label={t("B 的轴线伸出 A 的右边", "B's axis past A's right side")} value={s.off} min={-10} max={34} onChange={(off) => c.pickOff(off)} />,
    body: byLocale(
      <>
        <p>现在 A 和 B 只是碰巧占了同一块地方，互相穿过去，谁也不影响谁。布尔运算才把它们算成一个结果。</p>
        <p>拉伸对话框里的那几个选项：新建、合并、切除、相交，问的就是这件事。各软件叫法不同，意思一样。</p>
      </>,
      <>
        <p>For now, A and B only happen to share some space. They pass through each other and neither changes. A Boolean is what turns them into one result.</p>
        <p>The choices in an extrude dialog, new, join, cut and intersect, ask exactly this. The names differ from one package to the next; the meaning doesn't.</p>
      </>,
    ),
    terms: ["boolean", "extrude"],
  },
  {
    title: t("合并：两块变一块", "Join: two become one"),
    label: t("合并", "Join"),
    say: t(
      "合并，是把两块占的地方都要。重叠的部分只算一次，夹在中间的面也消失了，从此就是一整块。凸台和加强筋，背后都是合并。",
      "A join keeps the space of both. The overlap counts once, the faces buried between them disappear, and from now on it is a single body. Bosses and ribs are joins.",
    ),
    show: ({ c, at }) => at(0.12, () => c.apply("join")),
    params: (ctx) => <Tune {...ctx} />,
    body: byLocale(
      <p>体积能对上：合并后的体积 = A + B − 重叠。拿到一个模型，体积比各块加起来小，差的就是重叠；如果正好相等，说明它们其实没有长在一起。</p>,
      <p>The volumes add up: joined = A + B − overlap. If a model's volume is less than its pieces' sum, the difference is the overlap; if it is exactly the sum, the pieces never really grew together.</p>,
    ),
  },
  {
    title: t("切除：谁减谁", "Cut: which from which"),
    label: t("切除", "Cut"),
    say: t(
      "切除，是从一块里减掉另一块占的地方。孔、槽，背后都是切除。谁减谁不能弄反：从 A 里减掉 B，板边留下一个缺口；反过来，留下的是圆柱被削过的样子。",
      "A cut takes the space of one body out of another. Holes and slots are cuts. Which is taken from which matters: B out of A leaves a notch in the slab; the other way round, what's left is the cylinder with a bite out of it.",
    ),
    show: ({ c, at }) => {
      at(0.1, () => c.apply("cut"))
      at(0.76, () => c.apply("cutBA"))
    },
    params: (ctx) => <Tune {...ctx} />,
    body: byLocale(
      <>
        <p>蓝色的面是工具体留下的：切除以后，圆柱本身不见了，它的侧面却印在了 A 上。选圆角、定基准时，要清楚这个面是哪个特征带来的。</p>
        <p>合并和相交不分先后，切除分。</p>
      </>,
      <>
        <p>The blue faces come from the tool body: after the cut the cylinder is gone, but its side is printed into A. When you pick a face for a fillet or a datum, know which feature brought it.</p>
        <p>Joins and intersections don't care about order. Cuts do.</p>
      </>,
    ),
    task: { label: t("把五种结果都看一遍", "Look at all five results"), done: (s) => s.triedOps.length >= 5 },
    terms: ["cut"],
  },
  {
    title: t("相交：只留重叠", "Intersect: keep only the overlap"),
    label: t("相交", "Intersect"),
    say: t(
      "相交，只留下两块重叠的部分。平时用得少，有些外形却特别合适：把正面的轮廓和顶面的轮廓各拉伸一块，再取相交，一步就得到两个方向都对的形状。",
      "An intersection keeps only the overlap. It is used less, but suits some shapes perfectly: extrude the front outline and the top outline as two bodies, intersect them, and one step gives a shape that's right from both directions.",
    ),
    show: ({ c, at }) => at(0.12, () => c.apply("meet")),
    params: (ctx) => <Tune {...ctx} />,
    body: byLocale(
      <p>手柄、鼠标、楔形按键常这么起形：两张草图各管一个方向，互不打扰，哪个轮廓要改就改哪张。</p>,
      <p>Handles, mice and wedge-shaped keys often start this way: two sketches, each in charge of one direction, and you change whichever outline needs it.</p>,
    ),
    extra: ({ s, c }) => (
      <Predict
        question={t("A、B 一点都没碰上，取相交会得到什么？", "A and B don't touch at all. What does intersecting them give?")}
        options={byLocale(["A 和 B 都留着", "什么都不剩", "软件自动把它们挪到一起"], ["Both A and B", "Nothing", "The software moves them together"])}
        answer={1}
        explain={t("没有重叠，就没有东西可留。多数软件会报错，不会给你一个空的结果。", "With no overlap there is nothing to keep. Most packages report an error rather than hand you an empty result.")}
        onReveal={() => {
          if (s.op !== "meet") c.pickOp("meet")
          c.pickOff(20)
        }}
      />
    ),
  },
  {
    title: t("特征树，换一种读法", "Reading the feature tree this way"),
    label: t("特征", "Features"),
    say: t(
      "所以特征树可以换一种读法。底板，是新建一块；凸台，是合并；通孔，是切除；安装孔，也是切除。每个特征，都是先造一块工具体，再做一次布尔。",
      "So a feature tree can be read another way. The plate is a new body; the boss is a join; the bore is a cut, and so are the bolt holes. Every feature makes a tool body, then does one Boolean.",
    ),
    show: ({ c, at }) => {
      at(0.36, () => c.nextFeature(2))
      at(0.5, () => c.nextFeature(3))
      at(0.64, () => c.nextFeature(4))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented size="sm" aria-label={t("建到哪一步", "Built up to")} value={String(s.stage)} onValueChange={(v) => c.pickStage(Number(v))} options={FEATURES.map((f, i) => ({ value: String(i + 1), label: f.name }))} />
        <ul className="text-small">
          {FEATURES.map((f, i) => (
            <li key={f.name} className={i < s.stage ? "flex justify-between py-0.5" : "flex justify-between py-0.5 text-faint-foreground"}>
              <span>
                {i + 1}. {f.name}
              </span>
              <span className={i === s.stage - 1 ? "text-primary" : "text-muted-foreground"}>{f.op}</span>
            </li>
          ))}
        </ul>
      </div>
    ),
    body: byLocale(
      <>
        <p>圆角、抽壳看起来不像布尔，算到最后也是：外凸的圆角是切掉一条边料，内凹的圆角是补上一条，抽壳是减掉里面缩小了一圈的那块。</p>
        <p>这也说明了顺序为什么要紧：先切孔再合并凸台，凸台会把孔堵上。</p>
      </>,
      <>
        <p>Fillets and shells don't look like Booleans, but they end as one: rounding an outside edge cuts a strip off, rounding an inside edge adds one, and a shell subtracts a smaller copy of the inside.</p>
        <p>It also shows why order matters: cut the hole first and join the boss after, and the boss plugs the hole.</p>
      </>,
    ),
  },
  {
    title: t("新建实体：先别合并", "New body: don't join yet"),
    label: t("多实体", "Multibody"),
    say: t(
      "两块以后要是得分开，就选新建实体，不合并。盒子和盖子画在同一个零件里，共用一张草图，尺寸自然对得上。要是误选了合并，盖子就和盒子长成一块，再也打不开。",
      "If the two have to come apart later, choose new body and don't join. Draw a box and its lid in the same part, from the same sketch, and their sizes match by themselves. Pick join by mistake, and the lid grows onto the box and never opens again.",
    ),
    show: ({ c, at }) => {
      c.setLid(true)
      at(0.12, () => c.setLid(false))
      at(0.3, () => c.liftTo(22))
      at(0.68, () => {
        c.liftTo(0, 500)
      })
      at(0.76, () => c.setLid(true))
      at(0.94, () => {
        c.setLid(false)
        c.liftTo(22, 700)
      })
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented
          size="sm"
          aria-label={t("盖子怎么算", "How the lid combines")}
          value={s.merged ? "join" : "new"}
          onValueChange={(v) => c.pickLid({ merged: v === "join" })}
          options={[
            { value: "new", label: t("新建实体", "New body") },
            { value: "join", label: t("合并", "Join") },
          ]}
        />
        {!s.merged && <ParamSlider className="px-0" label={t("把盖子拿起来", "Lift the lid")} value={Math.round(s.lift)} min={0} max={30} onChange={(lift) => c.pickLid({ lift })} />}
        <Readout label={t("实体数", "Bodies")} value={s.merged ? 1 : 2} tone={s.merged ? "warning" : "success"} />
      </div>
    ),
    body: byLocale(
      <>
        <p>一个零件里可以有好几个实体，这叫多实体建模。验收时看一眼实体数：该是一块的多出来一块，多半是哪里没有合并上；该是两块的只有一块，就是误合并了。</p>
        <p>有多个实体时，切除还要说清切哪几块。盖子和盒子上同一颗螺钉的孔，一刀切穿两块，孔自然对齐；只想切盖子，就只选盖子。</p>
      </>,
      <>
        <p>One part can hold several bodies: multibody modeling. When you check a model, look at the body count. One too many usually means something didn't join; one too few, that something joined by mistake.</p>
        <p>With several bodies, a cut also has to say which ones it goes through. One cut through both lid and box puts a screw's holes in line; to cut only the lid, select only the lid.</p>
      </>,
    ),
    task: { label: t("误合并一次，看实体数怎么变", "Join them by mistake once, and watch the body count"), done: (s) => s.triedLid },
  },
  {
    title: t("布尔什么时候失败", "When a Boolean fails"),
    label: t("失败", "Failing"),
    say: t(
      "布尔也会失败。两块只贴着一条线，合并出来的地方没有厚度，软件会报错。完全没碰上，切除就什么也切不到。要连在一起，就让它们实实在在重叠一点。",
      "Booleans fail too. When two bodies touch only along a line, the join has no thickness there, and the software reports an error. When they don't touch, a cut cuts nothing. If they are meant to be one, let them really overlap.",
    ),
    show: ({ c, at }) => {
      c.apply("join")
      at(0.12, () => c.slide(R, 1300))
      at(0.52, () => {
        c.apply("cut")
        c.slide(22, 1000)
      })
      at(0.78, () => {
        c.apply("join")
        c.slide(6, 1000)
      })
    },
    params: (ctx) => (
      <>
        <Tune {...ctx} ops={OPS.filter((o) => o.value === "join" || o.value === "cut")} />
        {relation(ctx.s.off) === "line" && <Hint tone="warning">{t(`正好伸出 ${R}，等于半径：圆柱和板边只剩一条公共的线。`, `Exactly ${R} out, the radius: the cylinder and the slab share only a line.`)}</Hint>}
      </>
    ),
    body: byLocale(
      <>
        <p>真实的东西不可能靠一条没有粗细的线连着，所以多数软件直接拒绝，提示里常有「零厚度」几个字。面正好贴着面是能合并的，只是差一丝没贴上时，肉眼看不出来。</p>
        <p>稳妥的做法：要合并的，让工具体伸进去一点；要切穿的，让工具体从两头都多伸出一点，别正好停在面上。</p>
      </>,
      <>
        <p>
          Nothing real can hang together by a line of no width, so most packages refuse, often with “zero thickness” in the message. Two faces that meet exactly do join, but if they miss by a hair, you can't see it.
        </p>
        <p>To be safe: when joining, let the tool body reach a little way in; when cutting through, let it stick out at both ends instead of stopping right at the face.</p>
      </>,
    ),
    task: { label: t("自己把它拖到只剩一条线", "Drag it until only a line is left"), done: (s) => s.triedLine },
  },
]

const IDEA: Idea = byLocale(
  {
    order: [
      "先建主体，一块实体，挂在基准上",
      "往上加的都是合并，让新的那块伸进主体一点，别只贴着面或线",
      "再切孔和槽，要切穿的就两头都伸出一点",
      "以后要分开的零件，选新建实体，共用同一张草图",
      "每做一步，看一眼实体数和体积，跟预想的对不对",
    ],
    prompt:
      "建一个法兰，Z 朝上，中心在原点。第一步，底板：84 × 56、四角 R8，拉伸 10，新建实体。第二步，凸台：直径 36，从底板顶面往上 24，和底板合并。第三步，中心通孔：直径 20，从上到下切穿。第四步，四个安装孔：直径 6.4，孔距 64 × 40，切穿底板。按这个顺序建，每个特征起个名字。建完告诉我：一共几个实体（应该是一个），总体积是多少。",
    check: [
      "实体数对不对：法兰是一个；盒子加盖子是两个",
      "孔是不是真的切穿了，从底面看一眼",
      "凸台是在通孔前面合并的，不然孔会被堵住",
      "体积和手算的差多少：差得多，多半是哪一步没合并上或者没切到",
      "有没有刚好贴着一条线、一个点的地方，那里以后改尺寸最容易报错",
    ],
  },
  {
    order: [
      "Build the main body first, one solid, set on the datums",
      "Whatever is added is a join: let each new piece reach a little into the body, never just touch a face or a line",
      "Then cut the holes and slots; to go right through, let the cut stick out at both ends",
      "Parts that have to separate later are new bodies, drawn from the same sketch",
      "After each step, look at the body count and the volume: are they what you expected?",
    ],
    prompt:
      "Build a flange, Z up, centered on the origin. First the plate: 84 × 56 with R8 corners, extruded 10, as a new body. Second the boss: 36 in diameter, 24 up from the plate's top, joined to the plate. Third the center bore: 20 in diameter, cut through from top to bottom. Fourth, four bolt holes: 6.4 in diameter on a 64 × 40 pattern, cut through the plate. Build it in this order and name each feature. When it's done, tell me how many bodies there are (it should be one) and the total volume.",
    check: [
      "Is the body count right? A flange is one; a box with a lid is two",
      "Do the holes really go through? Look from below",
      "The boss is joined before the bore is cut, or it plugs the bore",
      "How far the volume is from a hand calculation: far off usually means a step that didn't join or didn't cut",
      "Is anything touching only along a line or at a point? That's where a later change breaks first",
    ],
  },
)

const lesson: LessonDef<BoolState, BooleanScene> = {
  id: "boolean-bodies",
  codes: ["1.2.3"],
  title: t("布尔与多实体", "Booleans and multiple bodies"),
  create: (v, emit) => new BooleanScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["每个特征都是一块工具体加一次布尔：合并、切除或者相交", "以后要分开的，选新建实体；验收时数一数实体", "只贴着一条线合并会失败，让它们重叠一点"],
    ["Every feature is a tool body and one Boolean: join, cut or intersect", "What has to separate later is a new body; count the bodies when you check", "A join along a line fails: let the bodies overlap a little"],
  ),
  next: { to: "/learn/lesson/fillet-shell-order", label: t("先圆角，还是先抽壳", "Fillet first, or shell first?"), text: t("同样几个特征，换个顺序，得到的就不是同一个零件。", "The same features in another order make another part.") },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      {s.step !== 4 && s.step !== 5 && s.op !== "none" && <SceneChip tone="primary">{OPS.find((o) => o.value === s.op)?.label}</SceneChip>}
      {s.step === 5 && (
        <SceneChip>
          {t("实体数", "Bodies")} {s.merged ? 1 : 2}
        </SceneChip>
      )}
    </div>
  ),
}

export default lesson
