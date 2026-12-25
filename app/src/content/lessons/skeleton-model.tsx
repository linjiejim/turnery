import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { CourseLink, TextLink } from "@/components/text-link"
import { byLocale, t } from "@/lib/i18n"
import { POST, room, SkeletonScene, WALL, type SkeletonState } from "./skeleton-model.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 2.3.2 「骨架模型与主模型」: each part on its own → the layout → parts from it → one change, all follow → a master model
 * split in two → refer to the skeleton, not to each other. Played step by step (docs/dev/lesson-authoring.md).
 * External references and how packages update them: the card 2.3.1 and its sources.
 */

const STEPS: StepDef<SkeletonState, SkeletonScene>[] = [
  {
    title: t("各画各的，改起来就错开", "Drawn separately, they drift"),
    label: t("各画各的", "Separate"),
    say: t(
      "三个零件叠在一起，用同样四颗螺丝固定。要是每个零件各画各的孔，眼下对得上，一改就出事：底壳的孔挪了 3 mm，电路板和盖子不知道，孔就错开了。",
      "Three parts stack on the same four screws. If each one draws its own holes, they line up today and go wrong at the first change: the case's holes move 3 mm, the board and the cover don't know, and the holes no longer meet.",
    ),
    show: ({ c, at }) => at(0.6, () => c.to("drift", 6, 1300)),
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("底壳的孔往外挪", "Case holes move out")} value={s.drift / 2} min={0} max={4} step={0.5} onChange={(v) => c.pick({ drift: v * 2 })} />
        <Readout label={t("要改几个零件", "Parts to change")} value={3} tone="warning" />
        <Readout label={t("改了几个", "Changed")} value={s.drift ? 1 : 0} />
      </>
    ),
    body: byLocale(
      <p>同一个数写在三个地方，迟早有一处忘了改。这不是细心就能解决的：零件越多，改得越勤，漏掉的机会就越大。办法是让这个数只存在于一个地方。</p>,
      <p>Write the same number in three places, and sooner or later one is forgotten. Being careful doesn't fix that: the more parts and the more changes, the more chances to miss one. The answer is to keep the number in one place only.</p>,
    ),
    task: { label: t("自己挪一下，看孔怎么错开", "Move them yourself and watch the holes part"), done: (s) => s.drifted },
  },
  {
    title: t("骨架：先把共用的画在一处", "The skeleton: what is shared, drawn once"),
    label: t("骨架", "Skeleton"),
    say: t(
      "骨架模型，就是把大家都要用的东西，先画在一处：外形、螺丝的位置、每一层的高度。里面只有线和平面，没有实体。它不会出现在成品里，只负责说了算。",
      "A skeleton model puts everything the parts share in one place first: the outline, the screw positions, the height of each level. It has only lines and planes, no solids. It never appears in the finished product; it just has the final say.",
    ),
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("长", "Length")} value={s.length} min={70} max={110} onChange={(length) => c.pick({ length })} />
        <ParamSlider className="px-0" label={t("孔离边", "Hole inset")} value={s.inset} min={6} max={16} step={0.5} onChange={(inset) => c.pick({ inset })} />
      </>
    ),
    body: byLocale(
      <>
        <p>什么该放进骨架？问一句：是不是有两个以上的零件要用它。外形、孔位、分界面、转轴，都是。只有一个零件用的筋、圆角、刻字，留在那个零件里。</p>
        <p>
          各软件叫法不同：布局草图、骨架零件、主草图，都是它。有些软件还能把一组几何「发布」出来，别的零件只能引用发布过的，用起来更稳。
        </p>
      </>,
      <>
        <p>What belongs in it? Ask whether two or more parts need it. The outline, hole positions, parting planes and pivots do. Ribs, fillets and lettering that only one part has stay in that part.</p>
        <p>Packages have different names for it: layout sketch, skeleton part, master sketch. Some can “publish” a set of geometry, so other parts may refer only to what has been published, which is safer still.</p>
      </>,
    ),
    terms: ["sketch", "plane"],
  },
  {
    title: t("每个零件都从骨架长出来", "Every part grows from the skeleton"),
    label: t("引用", "Refer"),
    say: t(
      "然后，每个零件都引用骨架来建。底壳拿外形和孔位，长出外壳和螺丝柱；电路板拿同样的孔位；盖子也一样。大家共用一个原点，放进装配里，不用再一个个去对。",
      "Then every part is built from the skeleton. The case takes the outline and the holes and grows walls and screw posts; the board takes the same holes; so does the cover. They share one origin, so in the assembly there's nothing to line up.",
    ),
    show: ({ c, at }) => {
      at(0.24, () => c.change({ built: 1 }))
      at(0.46, () => c.change({ built: 2 }))
      at(0.58, () => c.change({ built: 3 }))
    },
    params: ({ s, c }) => (
      <Segmented
        className="mt-2"
        size="sm"
        aria-label={t("建到哪个零件", "Parts built")}
        value={String(s.built)}
        onValueChange={(v) => c.pick({ built: Number(v) })}
        options={[
          { value: "0", label: t("骨架", "Skeleton") },
          { value: "1", label: t("底壳", "Case") },
          { value: "2", label: t("电路板", "Board") },
          { value: "3", label: t("盖子", "Cover") },
        ]}
      />
    ),
    body: byLocale(
      <>
        <p>每个零件里的草图，不再标外形和孔距的尺寸，而是把骨架的线投影过来用。要是看到某个零件里又写了一遍 90，那就是漏掉的一处。</p>
        <p>
          电路板的外形和孔位，也从这里导出给画板子的人。两边用的是同一份，板子才装得进壳里。板子那边怎么画，见 Ohmwork 的<CourseLink course="ohmwork" path="/learn/design/pcb-basics">PCB 基础</CourseLink>。
        </p>
      </>,
      <>
        <p>A sketch inside a part no longer dimensions the outline or the hole spacing; it projects the skeleton's lines. If one of them has 90 typed in again, that's a spot that was missed.</p>
        <p>
          The board's outline and holes are exported from here for whoever lays out the board. Both sides work from the same source, and that's why the board fits the case. For the board's side of it, see <CourseLink course="ohmwork" path="/learn/design/pcb-basics">PCB basics</CourseLink> in Ohmwork.
        </p>
      </>,
    ),
    terms: ["extrude"],
  },
  {
    title: t("改一处，全都跟着走", "Change one, all follow"),
    label: t("联动", "Follow"),
    say: t(
      "现在要改，只改骨架。长度加大，孔位跟着走，三个零件一起变，孔还是对着孔。不过，骨架只保证对得上，不保证放得下：孔离边太近，螺丝柱就会长进壁里。",
      "Now a change is made only in the skeleton. Make it longer, the holes go along, all three parts change together, and hole still meets hole. But a skeleton only keeps things aligned; it doesn't make them fit. Put the holes too near the edge, and the posts grow into the wall.",
    ),
    show: ({ c, at }) => {
      at(0.18, () => c.to("length", 106, 1700))
      at(0.76, () => c.to("inset", 4.5, 1200))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("长", "Length")} value={s.length} min={70} max={110} onChange={(length) => c.pick({ length })} />
        <ParamSlider className="px-0" label={t("孔离边", "Hole inset")} value={s.inset} min={4} max={16} step={0.5} onChange={(inset) => c.pick({ inset })} />
        <Readout label={t("改了几处", "Changed")} value={1} tone="success" />
        <Readout label={t("跟着变的零件", "Parts that followed")} value={3} tone="success" />
        <Readout label={t("柱子离壁", "Post to wall")} value={room(s.inset)} unit="mm" tone={room(s.inset) < 0 ? "warning" : "success"} />
        {room(s.inset) < 0 && (
          <Hint tone="warning">
            {t(`孔离边至少要 ${POST + WALL}：柱子半径 ${POST}，加壁厚 ${WALL}。把这个限制写进骨架的参数里，下次就改不出来了。`, `The inset has to be at least ${POST + WALL}: the post's radius ${POST} plus the wall ${WALL}. Put that limit into the skeleton's parameters and it can't happen again.`)}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <p>
        还能更进一步，把尺寸之间的关系也写进去：孔离边 = 柱子半径 + 壁厚 + 2。壁厚一改，孔位自己让开。数字怎么互相引用，见<TextLink to="/learn/card/1.5.1">全局变量与多零件联动</TextLink>。
      </p>,
      <p>
        You can go further and write down how sizes depend on each other: inset = post radius + wall + 2. Change the wall, and the holes make room by themselves. How numbers refer to each other: <TextLink to="/learn/card/1.5.1">Global variables across parts</TextLink>.
      </p>,
    ),
    task: { label: t("改到螺丝柱长进壁里，再救回来", "Push the posts into the wall, then rescue them"), done: (s) => s.crowded && room(s.inset) >= 0 },
  },
  {
    title: t("主模型：先整体，再切开", "Master model: whole first, then split"),
    label: t("主模型", "Master"),
    say: t(
      "外形要一气呵成的产品，常用主模型：先做一个完整的外形，再一刀切成上下两半。两半的边是同一刀切出来的，天生对得齐。改圆角，改分界的高度，两边一起变。",
      "For a product whose outside should read as one piece, use a master model: build the whole outer body first, then split it into an upper and a lower half. Both edges come from the same cut, so they match by nature. Change the corners or the split height, and both sides change together.",
    ),
    show: ({ c, at }) => {
      at(0.36, () => c.to("apart", 18, 1300))
      at(0.76, () => c.to("corner", 20, 1000))
      at(0.88, () => c.to("split", 20, 900))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("圆角", "Corner radius")} value={s.corner} min={3} max={22} onChange={(corner) => c.pick({ corner })} />
        <ParamSlider className="px-0" label={t("分界高度", "Split height")} value={s.split} min={6} max={22} onChange={(split) => c.pick({ split })} />
        <ParamSlider className="px-0" label={t("拉开", "Pull apart")} value={s.apart} min={0} max={24} onChange={(apart) => c.pick({ apart })} />
      </>
    ),
    body: byLocale(
      <>
        <p>骨架给的是线和平面，主模型给的是整块的面。鼠标、遥控器、耳机盒，外面是连续的曲面，光靠线说不清楚，就用主模型。两种常常一起用：骨架管孔位和高度，主模型管外形。</p>
        <p>
          切开以后，壳体、止口、螺丝柱在各自的零件里接着做。怎么选分界线，见选修里的<TextLink to="/learn/lesson/shell-split">外观件拆件</TextLink>。
        </p>
      </>,
      <>
        <p>A skeleton hands out lines and planes; a master model hands out whole faces. A mouse, a remote or an earphone case has one continuous outside that lines can't describe, so it uses a master model. The two often work together: the skeleton looks after holes and heights, the master after the shape.</p>
        <p>
          After the split, walls, lips and screw posts carry on in each part. For choosing where to split, see <TextLink to="/learn/lesson/shell-split">Splitting a shell</TextLink> in the electives.
        </p>
      </>,
    ),
  },
  {
    title: t("只认骨架，不要互相引用", "Refer to the skeleton, not to each other"),
    label: t("依赖", "Dependence"),
    say: t(
      "最后一条规矩：零件只引用骨架，不要互相引用。要是盖子引用电路板，电路板又引用底壳，中间拿掉一个，后面的就断了。都指着骨架，少了谁，都不影响别人。",
      "One last rule: parts refer to the skeleton, never to each other. If the cover refers to the board and the board to the case, take out the middle one and the rest breaks. When all of them point to the skeleton, losing one doesn't touch the others.",
    ),
    show: ({ c, at }) => {
      at(0.2, () => c.change({ chain: true }))
      at(0.5, () => c.change({ removed: true }))
      at(0.76, () => c.change({ chain: false }))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented
          size="sm"
          aria-label={t("怎么引用", "References")}
          value={s.chain ? "chain" : "star"}
          onValueChange={(v) => c.pick({ chain: v === "chain" })}
          options={[
            { value: "star", label: t("都引用骨架", "All to the skeleton") },
            { value: "chain", label: t("一个引用一个", "One to the next") },
          ]}
        />
        <Segmented
          size="sm"
          aria-label={t("电路板", "Board")}
          value={s.removed ? "out" : "in"}
          onValueChange={(v) => c.pick({ removed: v === "out" })}
          options={[
            { value: "in", label: t("电路板还在", "Board in place") },
            { value: "out", label: t("拿掉电路板", "Board removed") },
          ]}
        />
        <Readout label={t("断掉的引用", "Broken references")} value={s.chain && s.removed ? 1 : 0} tone={s.chain && s.removed ? "warning" : "success"} />
      </div>
    ),
    body: byLocale(
      <>
        <p>
          链条还有两个毛病：改一处，要一个个往后传，传到哪一步出错很难找；绕一圈回到自己，就成了循环引用。外部参考的更多风险，见<TextLink to="/learn/card/2.3.1">装配上下文设计</TextLink>。
        </p>
        <p>骨架自己也有代价：动它，所有零件一起动。所以改之前先存一个版本，改完把每个零件都看一遍。</p>
      </>,
      <>
        <p>
          A chain has two more faults: a change is passed along one part at a time, and it's hard to see where it went wrong; and if it loops back on itself, you have a circular reference. More risks: <TextLink to="/learn/card/2.3.1">In-context design</TextLink>.
        </p>
        <p>The skeleton has a price too: move it and everything moves. Save a version first, and look over every part afterwards.</p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("要给盖子单独加一排散热孔，该画在哪里？", "The cover alone needs a row of vents. Where should they be drawn?")}
        options={byLocale(["画进骨架，统一管理", "画在盖子里"], ["In the skeleton, with everything else", "In the cover"])}
        answer={1}
        explain={t("只有盖子用得上，就留在盖子里。骨架里东西越多，越没有人敢动它。", "Only the cover uses them, so they stay in the cover. The more a skeleton holds, the less anyone dares to touch it.")}
        onReveal={() => c.pick({ chain: false, removed: false })}
      />
    ),
    task: { label: t("把链条弄断一次", "Break the chain once"), done: (s) => s.cutChain },
  },
]

const IDEA: Idea = byLocale(
  {
    order: [
      "列出两个以上零件都要用的东西：外形、孔位、分界面、转轴",
      "把它们画进一个骨架零件：一张布局草图，几个高度平面，参数起好名字",
      "每个零件都从骨架投影外形和孔位，自己不再标这些尺寸",
      "外形是连续曲面的，先做整块主模型，再切成几个零件",
      "零件之间不互相引用；改骨架之前存一个版本，改完逐个检查",
    ],
    prompt:
      `用自顶向下的方法建一个小盒子，三个零件：底壳、电路板、盖子。先建一个骨架，只有草图和平面，没有实体：外形 90 × 56、四角 R8，中心在原点；四个螺丝孔，离长边和短边各 9；再加电路板高度和分界高度两个平面。参数命名为 length、width、corner、inset、wall，并加一条限制：inset 不小于柱子半径 ${POST} 加 wall。三个零件都引用这个骨架的外形和孔位，自己不写这些尺寸，零件之间也不互相引用。底壳壁厚 ${WALL}，四个螺丝柱；电路板厚 1.6，四边比内壁小 1；盖子厚 4。建完把 length 改成 106，再把 inset 改成 11，每次都检查三个零件的孔是不是同心，把结果告诉我，最后改回来。`,
    check: [
      "骨架里只有线、平面和参数，没有实体；物料清单里也不该出现它",
      "在零件里搜一下 90、56、9 这几个数，不该再出现",
      "改长度、改孔位各试一次，三个零件的孔还对不对得上",
      "看引用关系：都指向骨架，没有零件指向零件",
      "限制起不起作用：把 inset 改到 4，应该被拦住",
    ],
  },
  {
    order: [
      "List what two or more parts need: outline, hole positions, parting planes, pivots",
      "Draw it in one skeleton part: a layout sketch, a few height planes, parameters with clear names",
      "Every part projects its outline and holes from the skeleton and no longer dimensions them itself",
      "If the outside is one continuous surface, build a whole master body first and split it into parts",
      "Parts never refer to each other; save a version before changing the skeleton, and check each part after",
    ],
    prompt:
      `Build a small case top-down, in three parts: case, board and cover. Start with a skeleton that has only sketches and planes, no solids: an outline 90 × 56 with R8 corners, centered on the origin; four screw holes, 9 from the long and the short sides; and two planes, one for the board's height and one for the split. Name the parameters length, width, corner, inset and wall, and add a limit: inset is at least the post radius ${POST} plus wall. All three parts take their outline and holes from this skeleton, write none of those sizes themselves, and never refer to each other. The case has ${WALL} mm walls and four screw posts; the board is 1.6 thick and 1 smaller than the inside all round; the cover is 4 thick. When it's done, change length to 106, then inset to 11, and each time check that the holes in all three parts are concentric. Tell me the results and set the values back.`,
    check: [
      "The skeleton holds only lines, planes and parameters, no solid, and shouldn't show up in the parts list",
      "Search the parts for 90, 56 and 9: they shouldn't appear again",
      "Change the length once and the inset once: do the holes in all three parts still meet?",
      "Look at the references: all to the skeleton, none from part to part",
      "Does the limit work? Setting inset to 4 should be refused",
    ],
  },
)

const lesson: LessonDef<SkeletonState, SkeletonScene> = {
  id: "skeleton-model",
  codes: ["2.3.2"],
  title: t("骨架模型与主模型", "Skeleton and master models"),
  create: (v, emit) => new SkeletonScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["两个以上零件要用的尺寸，只在骨架里写一次", "连续的外形先做整块主模型，再切开，两半天生对齐", "零件都引用骨架，不互相引用；骨架保证对得上，放不放得下还要自己查"],
    ["A size two or more parts need is written once, in the skeleton", "For a continuous outside, build one master body and split it: the halves match by nature", "Parts refer to the skeleton, not to each other; it keeps them aligned, but checking that things fit is up to you"],
  ),
  next: { to: "/learn/card/2.3.3", label: t("下一张图文卡", "The next card"), text: t("把标准件也用起来。", "Now put standard parts to use.") },
}

export default lesson
