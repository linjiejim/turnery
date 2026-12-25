import { Link } from "react-router"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { APEX, BOSS, HOLE, PLATE, topHalf, web } from "./direct-modeling.part"
import { actual, DirectScene, SIZES, type DirectState, type Gone } from "./direct-modeling.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 1.4.1 「直接建模」: a part with no tree → push a face → move a hole → delete faces → how neighbours grow → a direct
 * edit on top of a sketch → which to choose. Played step by step (docs/dev/lesson-authoring.md). How each package
 * treats imported parts and records direct edits: the card 1.4.2 and its sources.
 */
const cls = "underline underline-offset-4 hover:text-foreground"

const GONE: { value: Gone; label: string }[] = [
  { value: "none", label: t("都在", "All there") },
  { value: "hole", label: t("孔", "Hole") },
  { value: "fillet", label: t("圆角", "Fillets") },
  { value: "side", label: t("凸台侧面", "Boss side") },
]

const STEPS: StepDef<DirectState, DirectScene>[] = [
  {
    title: t("没有特征树的零件", "A part with no feature tree"),
    label: t("没有历史", "No history"),
    say: t(
      "别人发来一个 STEP，打开一看，没有特征树，只有一整块形状。草图、尺寸都没有带过来。要改它，没有数字可以改，只能直接去动它的面。这就叫直接建模。",
      "Someone sends you a STEP file. Open it, and there's no feature tree, just one shape: no sketches, no dimensions. There is no number to change, so you move its faces themselves. That is direct modeling.",
    ),
    body: byLocale(
      <p>
        特征树记的是「怎么一步步做出来」，叫历史建模，或者参数化建模。直接建模只看「现在是什么样」。多数软件两种都有，可以混着用。导入的零件怎么检查、怎么修，见<Link className={cls} to="/learn/card/1.4.2">编辑导入几何</Link>。
      </p>,
      <p>
        A feature tree records how a part was made, step by step: history-based, or parametric, modeling. Direct modeling only looks at what is there now. Most packages offer both, and you can mix them. For checking and repairing an imported
        part, see <Link className={cls} to="/learn/card/1.4.2">Editing imported geometry</Link>.
      </p>,
    ),
  },
  {
    title: t("推拉面", "Push and pull a face"),
    label: t("推拉", "Push/pull"),
    say: t(
      "最常用的是推拉面：选中一个平面，往外拉，或者往里推。旁边的面自动跟着变长、变短，整个零件还是封闭的。不过推过了头，就会碰到孔，把孔推破。",
      "The most used one is push/pull: pick a flat face and pull it out or push it in. The faces beside it grow and shrink along, and the part stays closed. Push too far, though, and you reach the hole and break it open.",
    ),
    show: ({ c, at }) => {
      at(0.2, () => c.to("push", 18, 1400))
      at(0.72, () => c.to("push", -15, 1500))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("右侧面移动", "Move the right side")} value={s.push} min={-16} max={20} onChange={(push) => c.pick({ push })} />
        <Readout label={t("孔边还剩", "Left beside the hole")} value={Math.max(0, web(PLATE.x1 + s.push, HOLE.x))} unit="mm" tone={web(PLATE.x1 + s.push, HOLE.x) < 2 ? "warning" : "success"} />
      </>
    ),
    body: byLocale(
      <p>它对平面最好用。圆柱面推拉，变的是半径；圆角面推拉，变的是圆角大小。推之前先看清选中了几个面：只选了一半的圆柱，孔就会变成两半不一样大。</p>,
      <p>It works best on flat faces. Push a cylinder and its radius changes; push a fillet and the fillet's size changes. Check how many faces are selected first: with only half of a cylinder picked, the hole ends up in two sizes.</p>,
    ),
    task: { label: t("把侧面推到孔破边", "Push the side until the hole breaks"), done: (s) => s.broke },
    terms: ["extrude"],
  },
  {
    title: t("移动面：把孔搬走", "Move faces: carry the hole away"),
    label: t("移动面", "Move face"),
    say: t(
      "移动面，是把一组面整个挪个地方。选中孔的圆柱面，就能把孔搬走，原来的地方自动补平。可它不知道这个孔为什么在那里，挪到哪都行，挪出了边也不拦你。",
      "Move face carries a set of faces somewhere else. Pick the hole's cylinder and the hole goes with it, and its old place heals over. But it doesn't know why the hole was there: it'll go anywhere, even off the edge, and nothing stops you.",
    ),
    show: ({ c, at }) => {
      at(0.24, () => c.to("hole", 6, 1500))
      at(0.76, () => c.to("hole", 37, 1500))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("孔的位置", "Hole position")} value={s.hole} min={4} max={40} onChange={(hole) => c.pick({ hole })} />
        <Readout label={t("孔边还剩", "Left beside the hole")} value={Math.max(0, web(PLATE.x1, s.hole))} unit="mm" tone={web(PLATE.x1, s.hole) < 2 ? "warning" : "success"} />
      </>
    ),
    body: byLocale(
      <p>孔原来也许是对着另一个零件的螺丝，也许离边有个最小距离，这些意图都没有带过来。所以动手之前，先量一遍关键尺寸，记下来，改完再量一遍。沉头孔要把几个面一起选上：圆柱、台阶、倒角，漏一个就散了。</p>,
      <p>
        Perhaps the hole faced a screw in another part, or kept a minimum distance from the edge. None of that came along. So measure the important sizes before you touch anything, write them down, and measure again after. For a counterbored
        hole pick all its faces together, cylinders, step and chamfer: miss one and it comes apart.
      </p>
    ),
  },
  {
    title: t("删除面：旁边的面长过来", "Delete faces: the neighbors grow in"),
    label: t("删除面", "Delete face"),
    say: t(
      "删除面，是把面拿掉，让旁边的面自己长过来补上。删掉孔，板就平了；删掉圆角，角就尖了。要是旁边的面怎么延伸都合不拢，就像这个凸台的侧面，软件会报错。",
      "Delete face takes a face away and lets its neighbors grow in to close the gap. Delete the hole and the plate is whole; delete the fillets and the corners are sharp. If the neighbors can't meet however far they extend, as with this boss's side, the software reports an error.",
    ),
    show: ({ c, at }) => {
      at(0.3, () => c.remove("hole"))
      at(0.5, () => c.remove("fillet"))
      at(0.76, () => c.remove("side"))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented size="sm" aria-label={t("删掉哪些面", "Faces to delete")} value={s.gone} onValueChange={(gone) => c.pick({ gone })} options={GONE} />
        {s.gone === "side" && (
          <Hint tone="warning">
            {t("左右两个侧面和顶面越延伸离得越开，围不成一圈。要去掉凸台，就把它的五个面一起选上，让底板自己补平。", "The two sides and the top only spread apart as they extend, and never close. To remove the boss, pick all five of its faces together and let the plate heal.")}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <p>拿到复杂的 STEP，要做仿真或者简化外形时，这一招最省事：把小圆角、螺纹、刻字一批批删掉。顺序是先删小的，再删大的；先圆角，后孔和台阶。</p>,
      <p>For a complicated STEP that has to be simplified for simulation, nothing is quicker: delete small fillets, threads and lettering in batches. Go from small to large, fillets before holes and steps.</p>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("只删掉凸台的顶面，会怎样？", "Delete only the boss's top face. What happens?")}
        options={byLocale(["变成一个平顶的洞", "四个斜面往上延伸，合成一个尖顶", "一定报错"], ["It becomes an open box", "The four sloping sides extend up into a point", "It must fail"])}
        answer={1}
        explain={t("四个侧面都往里斜，延伸上去会碰头，围得拢，所以能补上，变成金字塔。侧面要是竖直的，永远碰不到，那就报错。", "The four sides all lean in, so they meet as they extend, close the gap and make a pyramid. If they were vertical they would never meet, and it would fail.")}
        onReveal={() => c.pick({ gone: "none" })}
      />
    ),
    task: { label: t("找到那个补不上的面", "Find the face that can't be healed"), done: (s) => s.failed },
  },
  {
    title: t("旁边的面怎么长", "How the neighbors grow"),
    label: t("延伸", "Extending"),
    say: t(
      "补的时候，旁边的面只会顺着自己原来的方向延伸。凸台的侧面是斜的，把顶面往上拉，顶面就越来越小。拉到四个斜面碰了头，顶面就没有了。",
      "Neighbors only extend the way they were already going. This boss has sloping sides, so as its top is pulled up, the top gets smaller. Pull until the four slopes meet, and there is no top left.",
    ),
    show: ({ c, at }) => {
      at(0.3, () => c.to("h", 30, 1600))
      at(0.68, () => c.to("h", 40, 1300))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("凸台高", "Boss height")} value={s.h} min={6} max={42} onChange={(h) => c.pick({ h })} />
        <Readout label={t("顶面边长", "Top width")} value={(2 * topHalf(s.h)).toFixed(1)} unit="mm" tone={s.h >= APEX ? "warning" : undefined} />
        <Readout label={t("最高能拉到", "Highest possible")} value={APEX.toFixed(1)} unit="mm" />
      </>
    ),
    body: byLocale(
      <p>
        侧面倾斜 {BOSS.lean}°，每拉高 1 mm，顶面每边缩进 0.36 mm。带拔模的塑料件，推拉以后尺寸对不上，多半是这个原因。要让顶面大小不变，就把侧面和顶面一起移动，或者改完再调斜度。
      </p>,
      <p>
        The sides lean {BOSS.lean}°, so each millimeter up takes 0.36 mm off every edge of the top. When a molded part with draft comes out the wrong size after a push, this is usually why. To keep the top as it is, move the sides with it, or
        adjust the draft afterwards.
      </p>
    ),
    task: { label: t("把顶面拉到消失", "Pull the top until it disappears"), done: (s) => s.vanished },
    terms: ["draft"],
  },
  {
    title: t("在有草图的零件上推拉", "Pushing a part that has a sketch"),
    label: t("混着用", "Mixing"),
    say: t(
      "有特征树的零件，也能直接推拉，软件会在树的最后，加一条移动面。看着省事，可是草图里写的还是 80，量出来却是 88。下一个人照着草图去改，就对不上了。",
      "You can push faces on a part with a feature tree too: the software adds a move-face feature at the end. It looks quick, but the sketch still says 80 while the part measures 88. The next person goes by the sketch, and nothing adds up.",
    ),
    show: ({ c, at }) => {
      at(0.28, () => c.to("moved", 8, 900))
      at(0.76, () => c.to("length", 90, 1100))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("草图里的长", "Length in the sketch")} value={s.length} min={64} max={92} onChange={(length) => c.pick({ length })} />
        <ParamSlider className="px-0" label={t("最后又移动了", "Then moved by")} value={s.moved} min={0} max={10} onChange={(moved) => c.pick({ moved })} />
        <Readout label={t("量出来", "Measured")} value={actual(s)} unit="mm" tone={s.moved ? "warning" : "success"} />
      </>
    ),
    body: byLocale(
      <>
        <p>能回到草图里改的，就回去改。移动面留给两种时候：上游的特征改不动了，或者只是临时试一下。</p>
        <p>接手别人的零件，先翻到树的最后，看看有没有「移动面」「删除面」。有，就先弄清它为什么在那里，再动草图。</p>
      </>,
      <>
        <p>If you can change the sketch, change the sketch. Keep move-face for two cases: something upstream can no longer be changed, or you're only trying an idea.</p>
        <p>Taking over someone's part, look at the end of the tree for “Move Face” and “Delete Face”. If there are any, find out why before touching a sketch.</p>
      </>,
    ),
  },
  {
    title: t("什么时候用哪一种", "Which one, when"),
    label: t("怎么选", "Choosing"),
    say: t(
      "怎么选？导入的、没有历史的、只改这一次的，直接动面最快。以后还要反复改，或者要出一个系列的，就老老实实用草图和参数：改一个数，三种长度的孔一起跟着走。",
      "Which to use? For an imported part with no history, or a one-time change, moving faces is quickest. If it will change again and again, or comes in a family of sizes, use sketches and parameters: change one number, and the holes in all three lengths follow.",
    ),
    show: ({ c, at }) => {
      at(0.62, () => c.to("inset", 32, 1300))
      at(0.86, () => c.to("inset", 14, 1000))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("孔离右边", "Hole from the right side")} value={s.inset} min={10} max={40} onChange={(inset) => c.pick({ inset })} />
        <Readout label={t("用参数", "With a parameter")} value={t("改 1 个数", "1 number")} tone="success" />
        <Readout label={t("直接动面", "Moving faces")} value={t(`改 ${SIZES.length} 次`, `${SIZES.length} edits`)} tone="warning" />
      </>
    ),
    body: byLocale(
      <>
        <p>对 agent 也一样。它手里有特征树文件，就让它改参数；只有一个 STEP，才让它动面。改完以后，凡是和别的零件配合的尺寸，要它再量一遍报给你。</p>
        <p>导入的零件如果以后要长期用，值得照着重建一遍：量尺寸，按特征树重新画。多花一两个小时，省下以后每一次的麻烦。</p>
      </>,
      <>
        <p>The same goes for an agent. If it has the feature tree, have it change parameters; if all it has is a STEP, have it move faces. Either way, ask it to measure every size that mates with another part and report back.</p>
        <p>An imported part you'll use for years is worth rebuilding: measure it and draw it again as a feature tree. It costs an hour or two and saves trouble at every change after that.</p>
      </>,
    ),
  },
]

const IDEA: Idea = byLocale(
  {
    order: [
      "先看有没有特征树。有，就回到草图和参数里改",
      "没有，先检查是不是封闭的实体，再把关键尺寸量下来记好",
      "一次只动一组面：推拉改长短，移动面改位置，删除面去掉不要的",
      "每动一次，看一眼旁边的面跟得对不对，孔有没有破边",
      "改完把记下的尺寸再量一遍；以后还要常改的，照着重建成有特征树的零件",
    ],
    prompt:
      `我给你一个 STEP 零件，没有特征树：一块 80 × 50 × 10 的底板，右边有一个直径 ${HOLE.r * 2} 的通孔，左边有一个带斜度的凸台。先量出这些数告诉我：底板长、宽、厚，孔径，孔心到右边的距离，凸台高和侧面斜度。然后只做两件事：把底板的右侧面往外移 10；把孔也往右移 10，让孔心到右边的距离不变。别动凸台和圆角。改完确认它还是一个封闭的实体，把上面的数重新量一遍，和原来的并排列出来。`,
    check: [
      "它动了哪几个面，说得清楚；没让它动的面，尺寸前后要一样",
      "孔的几个面是不是一起移动的，孔还是不是一个完整的圆柱",
      "还是不是一个封闭的实体，体积报得出来",
      "带斜度的地方，推拉以后顶面大小变了没有",
      "在有特征树的零件上，它是改了草图，还是在最后加了一条移动面；后者要说明理由",
    ],
  },
  {
    order: [
      "See first whether there is a feature tree. If there is, go back to the sketches and parameters",
      "If not, check that it is a closed solid, then measure the important sizes and write them down",
      "Move one set of faces at a time: push/pull for length, move face for position, delete face for what isn't wanted",
      "After each edit, see whether the faces beside it followed properly and no hole broke through",
      "Measure your list again at the end; if the part will keep changing, rebuild it with a feature tree",
    ],
    prompt:
      `I'm giving you a STEP part with no feature tree: an 80 × 50 × 10 plate with a ${HOLE.r * 2} mm through hole on the right and a boss with sloping sides on the left. First measure and tell me: the plate's length, width and thickness, the hole's diameter, the distance from its center to the right side, and the boss's height and side angle. Then do only two things: move the plate's right side out by 10, and move the hole right by 10, so its distance to the right side stays the same. Don't touch the boss or the fillets. When you're done, confirm it is still one closed solid, measure everything again, and list the numbers side by side with the old ones.`,
    check: [
      "Can it say exactly which faces it moved? Every other face should measure the same as before",
      "Did all the hole's faces move together, and is the hole still a whole cylinder?",
      "Is it still a closed solid that can report a volume?",
      "Where sides slope, did the top change size after a push?",
      "On a part with a tree, did it change the sketch, or add a move-face at the end? The second needs a reason",
    ],
  },
)

const lesson: LessonDef<DirectState, DirectScene> = {
  id: "direct-modeling",
  codes: ["1.4.1"],
  title: t("直接建模", "Direct modeling"),
  create: (v, emit) => new DirectScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["直接建模动的是面，不看它是怎么建出来的", "删掉或移动一个面，旁边的面顺着原来的方向延伸去补；补不上就报错", "只改一次的动面，要反复改的改参数，别让草图和实物对不上"],
    ["Direct modeling moves faces, whatever made them", "Delete or move a face and its neighbors extend the way they were going; if they can't close, it fails", "Move faces for a one-time change, parameters for repeated ones, and never let sketch and part disagree"],
  ),
  next: { to: "/learn/card/1.4.2", label: t("编辑导入几何", "Editing imported geometry"), text: t("检查、修复和改造别人发来的 STEP。", "Checking, repairing and changing a STEP someone sent you.") },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      {s.step <= 4 && <SceneChip>{t("导入的零件，没有特征树", "Imported, no feature tree")}</SceneChip>}
      {s.step === 5 && <SceneChip>{s.moved ? t("草图 → 拉伸 → 移动面", "Sketch → Extrude → Move face") : t("草图 → 拉伸", "Sketch → Extrude")}</SceneChip>}
    </div>
  ),
}

export default lesson
