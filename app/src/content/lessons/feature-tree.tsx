import { TriangleAlert } from "lucide-react"
import { cn } from "@/lib/utils"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { OpIcon } from "@/components/op-icon"
import { Hint, Predict, Readout } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { C, HOLE, L, R, W } from "./feature-tree.model"
import { DEFAULT_DEPTH, EDGE7, FEATURES, FeatureTreeScene, THICK_DEPTH, THIN_DEPTH, derive, type FtState, type RowKey } from "./feature-tree.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 1.3.1 · 1.3.2 · 1.3.3 「特征树、父子关系与拓扑命名」. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md): the tree is pointed at feature by feature and rerun from
 * the top, rolled back to Hole1, Fillet1 is suppressed (Chamfer1 loses its edge and fails), the extrude
 * is thinned until the hole breaks through (the edges are renumbered and the chamfer silently lands on
 * the wrong end), and the chamfer's reference is changed to one that holds whatever the depth. The
 * rollback bar, the fillet, the depth and the reference can be turned; the idea card says how to ask an
 * agent for this block.
 */

function Legend() {
  return (
    <div className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-1.5 text-small">
      <span className="size-3 rounded-xs bg-primary" />
      <span>{t("这个特征生成的面", "Faces this feature created")}</span>
      <span className="size-3 rounded-xs bg-scene-modified" />
      <span>{t("这个特征改动过的面（被切、被裁短）", "Faces this feature changed (cut into or trimmed)")}</span>
    </div>
  )
}

function DepthSlider({ s, c }: { s: FtState; c: FeatureTreeScene }) {
  return (
    <ParamSlider
      className="mt-2 px-0"
      label={t("拉伸1 · 深度", "Extrude1 · depth")}
      value={s.depth}
      min={12}
      max={40}
      onChange={(v) => c.setDepth(v)}
      hint={t(`孔1 深 ${HOLE.depth} mm，从顶面往下量；深度到 ${HOLE.depth} mm 以下，孔就打穿了底面。`, `Hole1 is ${HOLE.depth} mm deep, measured down from the top; at ${HOLE.depth} mm or less it breaks through the bottom.`)}
    />
  )
}

function WrongEdgeHint() {
  return (
    <Hint tone="warning">
      {t(
        `比报错更糟：孔打穿后多出一圈边，编号跟着变，${EDGE7}指向了左端的边。倒角悄悄换了位置，模型看起来没问题。虚线是本来想倒的边。`,
        `Worse than an error: the hole breaking through adds a loop of edges, the numbers shift, and ${EDGE7} now points to the edge at the left end. The chamfer has quietly moved, and the model looks fine. The dashed line is the edge you meant.`,
      )}
    </Hint>
  )
}

const STEPS: StepDef<FtState, FeatureTreeScene>[] = [
  {
    title: t("模型是一串特征", "A model is a list of features"),
    label: t("特征树", "Feature tree"),
    say: t(
      "参数化模型不是一块形状，而是一串按顺序执行的特征：先拉伸出方块，再打孔、倒圆角，最后倒角。改了参数，软件就从上往下，把这串特征重新算一遍。",
      "A parametric model isn't a shape but a list of features run in order: extrude a block, then a hole, a fillet, and last a chamfer. Change a parameter, and the software reruns the list from the top.",
    ),
    // Each feature lights up as it is named; the rerun plays on 「从上往下」.
    show: ({ c, at }) => {
      at(0.34, () => c.point("extrude1"))
      at(0.45, () => c.point("hole1"))
      at(0.5, () => c.point("fillet1"))
      at(0.56, () => c.point("chamfer1"))
      at(0.72, () => c.replay())
    },
    body: byLocale(
      <>
        <p>特征树更像一段程序，模型是它的运行结果。每个特征只记下「做什么、用什么参数、参考谁」，形状每次都是重新算出来的。</p>
        <p>每个面都记得自己是哪个特征生成的，被后面哪些特征改过：</p>
        <Legend />
      </>,
      <>
        <p>A feature tree is more like a program, and the model is what you get when it runs. Each feature only records what to do, with which parameters, and what it references; the shape is computed afresh every time.</p>
        <p>Every face remembers which feature created it, and which later features changed it:</p>
        <Legend />
      </>,
    ),
    task: {
      label: t("想自己试：点特征树里的两个特征，或直接点模型上的面，看它们各自生成了哪些面", "If you like: click two features in the feature tree (or faces on the model) to see which faces each one created"),
      done: (s) => s.seen.length >= 2,
    },
    terms: ["extrude", "hole", "fillet", "chamfer"],
  },
  {
    title: t("回滚：倒回去看", "Rollback: step back and look"),
    label: t("回滚", "Rollback"),
    say: t(
      "回滚条把特征树停在某一行：下面的特征暂时不算，模型退回到当时的样子。它们没被删除，只是在树里变灰，拉回去就又算上了。",
      "The rollback bar stops the tree at a row: the features below it are skipped for now, and the model goes back to how it was then. Nothing is deleted; they just gray out in the tree, and drag the bar back and they count again.",
    ),
    // Rolled back a row on 「停在某一行」, to Hole1 on 「退回到当时的样子」.
    show: ({ c, at }) => {
      at(0.14, () => c.rollDemo(3))
      at(0.38, () => c.rollDemo(2))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="text-small font-medium">{t("回滚条停在", "Rollback bar at")}</div>
        <Segmented
          size="sm"
          value={String(s.upTo)}
          onValueChange={(v) => c.rollTo(Number(v))}
          options={FEATURES.map((f, i) => ({ value: String(i + 1), label: f.name }))}
          aria-label={t("回滚条位置", "Rollback bar position")}
        />
      </div>
    ),
    body: byLocale(
      <>
        <p>高亮的是回滚条上方最后一个特征：蓝色是它新生成的面，橙色是它改动过的面。</p>
        <p>回滚之后再加的新特征，会插在回滚条的位置，而不是树的最后。想在圆角之前补一个孔，就先回滚到圆角上方再加。</p>
      </>,
      <>
        <p>The highlight is on the last feature above the rollback bar: blue for the faces it created, orange for the faces it changed.</p>
        <p>A new feature you add while rolled back goes in at the rollback bar, not at the end of the tree. To add a hole before the fillet, roll back to just above the fillet first, then add it.</p>
      </>,
    ),
    task: {
      label: t("想自己试：把回滚条退到最上面的「拉伸1」，再拉回最后", "If you like: roll the bar back to “Extrude1” at the top, then drag it back to the end"),
      done: (s) => s.triedRollback && s.upTo === 4,
    },
    note: t(
      "SOLIDWORKS 叫「退回控制棒」，在 FeatureManager 设计树底部；Fusion 拖动时间轴末端的标记；Onshape 拖动特征列表里的回滚条。",
      "SOLIDWORKS has a rollback bar at the bottom of the FeatureManager design tree; in Fusion you drag the marker at the end of the timeline; in Onshape you drag the rollback bar in the Feature list.",
    ),
  },
  {
    title: t("父子关系：谁引用了谁", "Parent and child: what references what"),
    label: t("父子关系", "Parent–child"),
    say: t(
      "特征树右边的箭头是引用：孔1 画在拉伸1 的顶面上，倒角1 用的是圆角1 生成的边。压缩圆角1，倒角1 找不到那条边，就报错变红；孔1 不引用圆角1，照样没事。",
      "The arrows on the right of the tree are references: Hole1 sits on Extrude1's top face, and Chamfer1 uses an edge that Fillet1 made. Suppress Fillet1, and Chamfer1 can't find that edge, so it fails and turns red; Hole1 doesn't reference Fillet1 and is fine.",
    ),
    // Each pair lights up as it is named; Fillet1 is suppressed on 「压缩圆角1」, and Hole1 lights up again on 「孔1 不引用」.
    show: ({ c, at }) => {
      at(0.13, () => c.light(["extrude1", "hole1"]))
      at(0.31, () => c.light(["fillet1", "chamfer1"]))
      at(0.5, () => {
        c.light([])
        c.suppressDemo()
      })
      at(0.79, () => c.light(["hole1"]))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("圆角1", "Fillet1")}</span>
          <Segmented
            size="sm"
            value={s.filletSuppressed ? "off" : "on"}
            onValueChange={(v) => c.suppressFillet(v === "off")}
            options={[
              { value: "on", label: t("计算", "Computed") },
              { value: "off", label: t("压缩", "Suppressed") },
            ]}
            aria-label={t("圆角1", "Fillet1")}
          />
        </div>
        {s.filletSuppressed && (
          <Hint tone="warning">
            {t(
              "倒角1 要的那条圆弧边是圆角1 生成的。圆角一压缩，这条边就不存在了，倒角1 生成不出来，在特征树里变红。孔1 只引用拉伸1，不受影响。",
              "The arc edge Chamfer1 needs was made by Fillet1. Suppress the fillet and that edge no longer exists, so Chamfer1 can't be built and turns red in the feature tree. Hole1 references only Extrude1 and isn't affected.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>被引用的是父，引用别人的是子。圆角1 选了拉伸1 的一条边；倒角1 选的是圆角1 和右端面相交的那条圆弧边。</p>
        <p>改动或删掉父特征，子特征就要重新找参考，找不到就是重建错误。出错的只看引用关系，不看前后：孔1 排在圆角1 前面，它不引用圆角1，就不受影响。</p>
      </>,
      <>
        <p>The feature being referenced is the parent; the one that references it is the child. Fillet1 uses an edge of Extrude1; Chamfer1 uses the arc edge where Fillet1 meets the right end face.</p>
        <p>
          Change or delete a parent, and its children have to find their references again; if they can't, that's a rebuild error. What fails follows the references, not the order: Hole1 comes before Fillet1 and doesn't reference it, so it isn't
          affected.
        </p>
      </>,
    ),
    task: { label: t("想自己试：恢复圆角1，再自己压缩一次，看哪个特征变红", "If you like: unsuppress Fillet1, then suppress it yourself and see which feature turns red"), done: (s) => s.triedSuppress },
    extra: ({ c }) => (
      <Predict
        question={t("把圆角1 压缩掉（暂时不算），哪个特征会出错？", "Suppress Fillet1 (skip it for now). Which feature fails?")}
        options={byLocale(
          ["孔1，它在圆角1 前面", "倒角1，它用的边是圆角1 生成的", "都不会，软件会自动处理"],
          ["Hole1, because it comes before Fillet1", "Chamfer1, because the edge it uses was made by Fillet1", "Neither: the software sorts it out automatically"],
        )}
        answer={1}
        explain={t(
          "出错的只有引用了圆角1 的子特征。孔1 在圆角1 之前，只引用拉伸1，完全不受影响。",
          "Only the children that reference Fillet1 fail. Hole1 comes before Fillet1 and references only Extrude1, so it isn't affected at all.",
        )}
        onReveal={() => c.suppressFillet(true)}
      />
    ),
    note: t(
      "压缩（Suppress）是暂时跳过一个特征，随时能恢复；删除才是真的去掉。想知道删一个特征会牵连谁，先压缩试试。",
      "Suppressing a feature skips it for now, and you can unsuppress it at any time; deleting really removes it. To find out what deleting a feature would drag down with it, suppress it first.",
    ),
    noteTitle: t("压缩和删除", "Suppress vs. delete"),
  },
  {
    title: t("拓扑命名：边换了名字", "Topological naming: an edge changes its name"),
    label: t("拓扑命名", "Naming"),
    say: t(
      "软件靠编号记住倒角用的是哪条边，比如 7 号边。拉伸改薄到 20 mm 以下，孔就打穿底面，多出一圈边，编号跟着变了。现在的 7 号边在左端，倒角悄悄跳了过去，而且不报错。",
      "The software remembers which edge the chamfer uses by a number, say Edge7. Make the extrude 20 mm thick or less, and the hole breaks through the bottom: a new loop of edges appears and the numbers shift. Edge7 is now the edge at the left end, and the chamfer quietly jumps there, with no error.",
    ),
    // Thinned from 「拉伸改薄」: the hole breaks through about 「孔就打穿底面」, and the chamfer lands on the left end.
    show: ({ c, at }) => at(0.35, () => c.depthTo(THIN_DEPTH, 2000)),
    params: ({ s, c }) => (
      <>
        <DepthSlider s={s} c={c} />
        {derive(s).wrongEdge && <WrongEdgeHint />}
      </>
    ),
    body: byLocale(
      <>
        <p>软件记住「倒角1 用的是哪条边」，靠的是给面和边起的内部名字。上游一变，模型重算，面和边可能被重新编号，下游特征拿着旧编号，就指到了别处。</p>
        <p>这就是拓扑命名问题（TNP）。最麻烦的是它不一定报错：模型看起来没问题，不细看、不量就发现不了。</p>
      </>,
      <>
        <p>The software remembers “which edge Chamfer1 uses” by the internal names it gives faces and edges. When something upstream changes, the model is recomputed, faces and edges may be numbered differently, and a downstream feature holding an old number points somewhere else.</p>
        <p>This is the topological naming problem (TNP). The worst of it is that it needn't report an error: the model looks fine, and unless you look closely or measure, you won't notice.</p>
      </>,
    ),
    task: { label: t(`想自己试：把深度拖回 ${HOLE.depth} mm 以上，看倒角回不回右端`, `If you like: drag the depth back above ${HOLE.depth} mm and see whether the chamfer returns to the right end`), done: (s) => s.triedDepth },
    extra: ({ c }) => (
      <Predict
        question={t("改了拉伸深度，倒角还在原来的边上吗？", "Once the extrude depth has changed, is the chamfer still on its original edge?")}
        options={byLocale(
          ["在，倒角跟着那条边走", "不一定：边被重新编号，倒角可能跳到别的边上", "倒角会被自动删掉"],
          ["Yes: the chamfer follows that edge", "Not necessarily: the edges get renumbered, and the chamfer may jump to a different edge", "The chamfer is deleted automatically"],
        )}
        answer={1}
        explain={t(
          "倒角记住的是编号 7 号边。重算之后 7 号边指向了左端的边，倒角就做在了那里，而且不报错。这就是拓扑命名问题（TNP）。",
          "The chamfer remembers the number Edge7. After the rebuild, Edge7 points to the edge at the left end, so that's where the chamfer goes, without any error. This is the topological naming problem (TNP).",
        )}
        onReveal={() => c.setDepth(THIN_DEPTH)}
      />
    ),
    note: t(
      "这里用最朴素的方式演示：只按编号记边。FreeCAD 1.0 以前经常这样出错，1.0 加入了缓解算法但没有根治。SOLIDWORKS、Fusion、Onshape 的内部命名更稳，多数改动能跟住，但边被分割、合并或消失时，照样会丢参考或选错。",
      "This demo uses the crudest method: edges remembered by number alone. FreeCAD often went wrong this way before 1.0; version 1.0 added an algorithm that mitigates the problem but doesn't cure it. SOLIDWORKS, Fusion and Onshape name things more robustly and keep up with most changes, but when an edge is split, merged or disappears, they can still lose the reference or pick the wrong one.",
    ),
    noteTitle: t("各软件", "Across CAD packages"),
  },
  {
    title: t("选更稳的参考", "Choose references that hold up"),
    label: t("稳定参考", "Stable refs"),
    say: t(
      "办法是让参考表达设计意图：倒角改成参考「右端面和圆角面的交线」，厚度怎么改，它都留在右端。参考基准面、草图，或者指明哪个特征的哪个面，都比按编号找边稳。圆角、倒角放在最后，别让别的特征引用它们的边。",
      "The cure is a reference that states the design intent: point the chamfer at where the right end face meets the fillet face, and it stays at the right end however thick the block is. Datum planes, sketches, or naming which feature's which face all hold up better than an edge number. Put fillets and chamfers last, so nothing references their edges.",
    ),
    // The reference changes on 「倒角改成参考」, the depth swings on 「厚度怎么改」; the tree lights the datum plane and the
    // sketch, then the chamfer's face reference, then the details at the end.
    show: ({ c, at }) => {
      at(0.14, () => c.refTo("intent"))
      at(0.3, () => c.depthTo(THICK_DEPTH, 1300))
      at(0.4, () => c.depthTo(THIN_DEPTH, 1300))
      at(0.47, () => c.light(["plane", "sketch1"]))
      at(0.59, () => c.light(["chamfer1"]))
      at(0.75, () => c.light(["fillet1", "chamfer1"]))
    },
    params: ({ s, c }) => (
      <>
        <div className="mt-2 space-y-2">
          <div className="text-small font-medium">{t("倒角1 的参考", "Chamfer1's reference")}</div>
          <Segmented
            size="sm"
            value={s.refMode}
            onValueChange={(m) => c.setRefMode(m)}
            options={[
              { value: "index", label: t("按编号：7 号边", "By number: Edge7") },
              { value: "intent", label: t("右端面 ∩ 圆角面", "Right end face ∩ fillet face") },
            ]}
            aria-label={t("倒角1 的参考", "Chamfer1's reference")}
          />
        </div>
        <DepthSlider s={s} c={c} />
        {derive(s).wrongEdge && <WrongEdgeHint />}
        {s.refMode === "intent" && (
          <Hint>
            {t(
              "换了参考，深度随便改，倒角都留在右端。但它仍然依赖圆角1：压缩圆角，它照样会断。这就是「细节放最后」的理由。",
              "With the new reference, change the depth all you like and the chamfer stays at the right end. But it still depends on Fillet1: suppress the fillet and it breaks just the same. That's the reason details go last.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>办法不是记住更多编号，而是让参考表达设计意图：「右端面和圆角面的交线」说的是你要哪条边，深度怎么改都指向它；「第 7 条边」只是重算时碰巧排在第 7。</p>
        <p>建模时的三条习惯：</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>草图画在基准面上，少画在模型表面上。</li>
          <li>尺寸和位置参考原点、基准面和草图几何，少参考特征生成的边。</li>
          <li>圆角、倒角这类细节放在特征树最后，别让其他特征引用它们的边。</li>
        </ul>
      </>,
      <>
        <p>
          The cure isn't to remember more numbers but to make the reference express design intent: “where the right end face meets the fillet face” says which edge you want, and points to it however the depth changes; “edge number 7” is just whatever
          came seventh in the rebuild.
        </p>
        <p>Three habits for modeling:</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Draw sketches on datum planes rather than on model faces.</li>
          <li>Reference dimensions and positions to the origin, datum planes and sketch geometry rather than to edges that features create.</li>
          <li>Put details such as fillets and chamfers at the end of the feature tree, and don't let other features reference their edges.</li>
        </ul>
      </>,
    ),
    task: {
      label: t("想自己试：把参考换回「按编号」，看倒角跑到哪，再换回来", "If you like: switch the reference back to “By number”, see where the chamfer goes, then switch it back"),
      done: (s) => s.triedIndex && s.refMode === "intent",
    },
    note: t(
      "Onshape 按「哪个特征、哪条草图线生成了这个面」来记参考；Fusion 教程建议把圆角放到时间线最后；FreeCAD 建议参考基准面而不是生成的边。说法不同，原则一样。",
      "Onshape records a reference by “which feature, and which sketch line, created this face”; Fusion's tutorials advise putting fillets at the end of the timeline; FreeCAD advises referencing datum planes rather than generated edges. Different words, same principle.",
    ),
    noteTitle: t("各软件", "Across CAD packages"),
  },
]

/** 思路卡: this block, asked of an agent with its order, sizes and references; the old quiz's misreadings go into the checks. */
const IDEA: Idea = byLocale(
  {
    order: [
      `上视基准面 XY 上画草图1：关于原点对称的 ${L}×${W} 矩形，拉伸1 向 +Z 拉 ${DEFAULT_DEPTH}`,
      `孔1：顶面上直径 ${HOLE.r * 2}、深 ${HOLE.depth} 的盲孔，孔心用到原点的尺寸定位`,
      `圆角1：前上边 R${R}`,
      `倒角1 放最后：右端面上那条圆弧边，连同和它相切的边，倒 ${C} mm`,
      "参考基准面、草图和面，不引用会被重新编号的边；改一次厚度，看下游特征还在不在原处",
    ],
    prompt: `建一个带孔、圆角和倒角的方块，Z 朝上。在上视基准面（XY）上画一个关于原点对称的矩形，长 ${L}（沿 X）、宽 ${W}（沿 Y），向 +Z 拉伸 ${DEFAULT_DEPTH}。在顶面上打一个直径 ${HOLE.r * 2}、深 ${HOLE.depth} 的盲孔，孔心在 X=${HOLE.x}、Y=${HOLE.y}，用到原点的尺寸定位。把前上边（Y=${-W / 2} 的那条长边）倒 R${R} 圆角。最后在右端面（X=${L / 2}）上，沿圆角和右端面相交的圆弧边，连同和它相切的顶边、前边，倒 ${C} mm 等距倒角。特征顺序：拉伸、孔、圆角、倒角。倒角的参考用「右端面和圆角面的交线」这样的面来指定，不要按边的编号。把长、宽、厚、孔深做成参数。建完把厚度改成 ${THIN_DEPTH}，孔会打穿，确认倒角还在右端，再改回 ${DEFAULT_DEPTH}。`,
    check: [
      `外形是不是 ${L}×${W}×${DEFAULT_DEPTH}，孔是不是直径 ${HOLE.r * 2}、深 ${HOLE.depth} 的盲孔：让它量出来，别只看截图`,
      "特征顺序是不是拉伸、孔、圆角、倒角，细节在最后；草图画在基准面上，而不是模型的面上",
      `把厚度改成 ${THIN_DEPTH} 再看：孔打穿以后，倒角还在不在右端。没报错不等于对，倒角可能悄悄跳到了左端或别的边上`,
      "删一个特征前，先看谁引用它：删掉圆角，出错的应该只有倒角；孔不引用圆角，不受影响",
      "回滚不是删除：回滚条下面的特征只是暂时不算。回滚状态下加的特征会插在回滚条处，看它在树里的位置对不对",
    ],
  },
  {
    order: [
      `Sketch1 on the Top plane, XY: an ${L}×${W} rectangle symmetric about the origin; Extrude1 takes it ${DEFAULT_DEPTH} toward +Z`,
      `Hole1: a blind hole Ø${HOLE.r * 2}, ${HOLE.depth} deep, in the top face, its center dimensioned from the origin`,
      `Fillet1: R${R} on the top front edge`,
      `Chamfer1 last: ${C} mm on the arc edge at the right end face, with the edges tangent to it`,
      "Reference datum planes, sketches and faces, not edges that get renumbered; change the thickness once and see that downstream features stay put",
    ],
    prompt: `Build a block with a hole, a fillet and a chamfer, Z up. On the Top plane (XY), sketch a rectangle symmetric about the origin, ${L} long along X and ${W} wide along Y, and extrude it ${DEFAULT_DEPTH} toward +Z. In the top face, make a blind hole Ø${HOLE.r * 2}, ${HOLE.depth} deep, centered at X=${HOLE.x}, Y=${HOLE.y}, dimensioned from the origin. Fillet the top front edge (the long edge at Y=${-W / 2}) R${R}. Last, at the right end face (X=${L / 2}), chamfer ${C} mm equal-distance along the arc edge where the fillet meets the end face, together with the top and front edges tangent to it. Feature order: extrude, hole, fillet, chamfer. Give the chamfer its reference by faces, as “where the right end face meets the fillet face”, not by edge number. Make the length, width, thickness and hole depth parameters. When done, change the thickness to ${THIN_DEPTH}: the hole breaks through; check the chamfer is still at the right end, then set it back to ${DEFAULT_DEPTH}.`,
    check: [
      `Is it ${L}×${W}×${DEFAULT_DEPTH}, and is the hole a blind Ø${HOLE.r * 2}, ${HOLE.depth} deep? Have it measured, don't go by a screenshot`,
      "Is the order extrude, hole, fillet, chamfer, with the details last? Are sketches on datum planes rather than on faces of the model?",
      `Change the thickness to ${THIN_DEPTH}: once the hole breaks through, is the chamfer still at the right end? No error doesn't mean right; it may have quietly jumped to the left end or another edge`,
      "Before deleting a feature, see what references it: delete the fillet and only the chamfer should fail; the hole doesn't reference the fillet and is fine",
      "Rolling back isn't deleting: features below the bar are only skipped for now. A feature added while rolled back goes in at the bar, so check where it landed in the tree",
    ],
  },
)

/** The feature tree drawn as a dependency graph: rows are features, arcs are references. */
function FeatureGraph({ s, c }: { s: FtState; c: FeatureTreeScene }) {
  const d = derive(s)
  const rows: { key: RowKey; name: string; op: "plane" | "sketch" | "extrude" | "hole" | "fillet" | "chamfer"; caption: string; fi: number }[] = [
    { key: "plane", name: t("上视基准面", "Top plane"), op: "plane", caption: t("基准", "Datum"), fi: 0 },
    { key: "sketch1", name: t("草图1", "Sketch1"), op: "sketch", caption: t("画在 上视基准面", "On the Top plane"), fi: 0 },
    { key: "extrude1", name: t("拉伸1", "Extrude1"), op: "extrude", caption: t(`轮廓：草图1 · 深 ${s.depth}`, `Profile: Sketch1 · depth ${s.depth}`), fi: 1 },
    {
      key: "hole1",
      name: t("孔1", "Hole1"),
      op: "hole",
      caption: t(`拉伸1 的顶面 · Ø${HOLE.r * 2} 深 ${HOLE.depth}`, `Top face of Extrude1 · Ø${HOLE.r * 2}, ${HOLE.depth} deep`),
      fi: 2,
    },
    { key: "fillet1", name: t("圆角1", "Fillet1"), op: "fillet", caption: s.filletSuppressed ? t("已压缩", "Suppressed") : t(`拉伸1 的一条边 · R${R}`, `An edge of Extrude1 · R${R}`), fi: 3 },
    {
      key: "chamfer1",
      name: t("倒角1", "Chamfer1"),
      op: "chamfer",
      caption: d.chamferError
        ? s.refMode === "intent"
          ? t("找不到圆角面", "Can't find the fillet face")
          : t("找不到 7 号边", "Can't find Edge7")
        : s.refMode === "intent"
          ? t("右端面 ∩ 圆角面", "Right end face ∩ fillet face")
          : d.wrongEdge
            ? t("7 号边 · 选错了边，没报错", "Edge7 · wrong edge, no error")
            : t(`圆角1 的 7 号边 · ${C} mm`, `Fillet1's Edge7 · ${C} mm`),
      fi: 4,
    },
  ]
  const at = (key: RowKey) => rows.findIndex((r) => r.key === key)
  const arrows: { from: RowKey; to: RowKey; tone?: "error" | "warning" }[] =
    s.step >= 2
      ? [
          { from: "plane", to: "sketch1" },
          { from: "sketch1", to: "extrude1" },
          { from: "extrude1", to: "hole1" },
          { from: "extrude1", to: "fillet1" },
          { from: "fillet1", to: "chamfer1", tone: d.chamferError ? "error" : d.wrongEdge ? "warning" : undefined },
          ...(s.refMode === "intent" ? [{ from: "extrude1" as const, to: "chamfer1" as const }] : []),
        ]
      : []
  const interactive = s.step === 0 || s.step === 1
  /** The reference arcs, drawn for a row height (the tree is compact on a narrow screen: no captions, shorter rows). */
  const arcs = (row: number, reach: number, className: string) => (
    <svg className={cn("pointer-events-none absolute right-0 top-0 h-full overflow-visible", className)} aria-hidden>
      {arrows.map((a) => {
        const i = at(a.from)
        const j = at(a.to)
        const y1 = i * row + row / 2
        const y2 = j * row + row / 2
        const k = reach * (10 + (j - i) * 9 + (a.from === "extrude1" && a.to === "chamfer1" ? 8 : 0))
        const cls = a.tone === "error" ? "text-destructive" : a.tone === "warning" ? "text-warning" : "text-muted-foreground"
        return (
          <g key={`${a.from}-${a.to}`} className={cls} fill="none" stroke="currentColor" strokeWidth={1.25}>
            <path d={`M 2 ${y1} C ${k} ${y1}, ${k} ${y2}, 2 ${y2}`} strokeDasharray={a.tone === "error" ? "3 3" : undefined} />
            <path d={`M 7 ${y2 - 3.5} L 2 ${y2} L 7 ${y2 + 3.5}`} />
          </g>
        )
      })}
    </svg>
  )
  return (
    <div className="absolute left-3 top-3 w-64 rounded-lg border bg-popover p-1.5 shadow-popover max-lg:w-40">
      <div className="flex items-center justify-between px-2 pb-1 pt-0.5 text-caption text-faint-foreground">
        <span>{t("特征树", "Feature tree")}</span>
        {s.step >= 2 && <span className="max-lg:hidden">{t("箭头：父 → 子", "Arrows: parent → child")}</span>}
      </div>
      <div className="relative">
        {rows.map((r) => {
          const active = r.fi === 0 || r.fi <= s.upTo
          const focus = (s.step === 0 && s.selected === r.key) || (s.step === 1 && r.fi === s.upTo) || (s.step >= 2 && s.lit.includes(r.key))
          const error = r.key === "chamfer1" && d.chamferError
          const warn = r.key === "chamfer1" && d.wrongEdge
          const suppressed = r.key === "fillet1" && s.filletSuppressed
          const Row = interactive && r.fi > 0 ? "button" : "div"
          return (
            <div key={r.key}>
              <Row
                type={Row === "button" ? "button" : undefined}
                onClick={Row === "button" ? () => (s.step === 0 ? c.select(FEATURES[r.fi - 1].id) : c.rollTo(r.fi)) : undefined}
                className={cn(
                  "flex h-10 w-[calc(100%-56px)] items-center gap-2 rounded-sm px-2 text-left max-lg:h-7 max-lg:w-[calc(100%-40px)] [&_svg]:size-3.5",
                  Row === "button" && "hover:bg-accent",
                  focus && "bg-selected",
                  !active && "opacity-40",
                )}
              >
                {error ? <TriangleAlert className="shrink-0 text-destructive" /> : <OpIcon op={r.op} className={cn("shrink-0", warn ? "text-warning" : "text-muted-foreground")} />}
                <span className="min-w-0">
                  <span className={cn("block truncate text-small", error && "text-destructive", warn && "max-lg:text-warning", suppressed && "text-faint-foreground line-through")}>{r.name}</span>
                  <span className={cn("block truncate text-caption max-lg:hidden", error ? "text-destructive" : warn ? "text-warning" : "text-faint-foreground")}>{r.caption}</span>
                </span>
              </Row>
              {s.step === 1 && r.fi === s.upTo && (
                <div className="mx-2 my-0.5 h-0.5 w-[calc(100%-72px)] rounded-full bg-primary max-lg:w-[calc(100%-56px)]" aria-label={t("回滚条", "Rollback bar")} />
              )}
            </div>
          )
        })}
        {arrows.length > 0 && (
          <>
            {arcs(40, 1, "w-14 max-lg:hidden")}
            {arcs(28, 0.75, "w-10 lg:hidden")}
          </>
        )}
      </div>
      {s.step >= 3 && (
        <div className="border-t px-2 pt-1.5 text-caption text-muted-foreground">
          <Readout label={t("孔1", "Hole1")} value={s.depth <= HOLE.depth ? t("已打穿", "Through") : t("盲孔", "Blind")} tone={s.depth <= HOLE.depth ? "warning" : undefined} />
          {s.depth !== DEFAULT_DEPTH && <Readout label={t("深度", "Depth")} value={s.depth} unit="mm" />}
        </div>
      )}
    </div>
  )
}

const lesson: LessonDef<FtState, FeatureTreeScene> = {
  id: "feature-tree",
  codes: ["1.3.1", "1.3.2", "1.3.3"],
  title: t("特征树、父子关系与拓扑命名", "The feature tree, parent–child links and topological naming"),
  create: (v, emit) => new FeatureTreeScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "特征树是按顺序重算的程序，回滚条决定算到哪一步",
      "子特征引用父特征的面和边：父特征变了或没了，子特征就要重新找参考，找不到就报错",
      "拓扑命名问题：上游一改，面和边会重新编号，下游可能悄悄选错；参考基准面和草图，细节特征放最后",
    ],
    [
      "A feature tree is a program rerun in order, and the rollback bar decides how far it runs",
      "Children reference their parents' faces and edges: when a parent changes or goes away, its children must find their references again, and fail if they can't",
      "The topological naming problem: change something upstream and faces and edges get renumbered, so downstream features may quietly pick the wrong ones. Reference datum planes and sketches, and put detail features last",
    ],
  ),
  next: {
    to: "/learn/teardown/mug",
    label: t("马克杯拆解", "Mug teardown"),
    text: t("在一个真实零件上逐个特征回滚，看每一步生成了哪些面。", "Roll a real part back one feature at a time and see which faces each step created."),
  },
  overlay: ({ s, c }) => <FeatureGraph s={s} c={c} />,
}

export default lesson
