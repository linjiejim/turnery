import { Box, CircleAlert, CircleDot, RotateCcw, SquareRoundCorner, Trash2 } from "lucide-react"
import { cn } from "@/lib/utils"
import { byLocale, isEn, t } from "@/lib/i18n"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { EDGE_NAMES, filletLimit, type EdgeId } from "./fillet-chamfer.geom"
import { FilletScene, holeY, type FilletState } from "./fillet-chamfer.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 1.2.6 「圆角与倒角」: pick edges, radius limits, chamfer, G1 vs G0, fillets go last.
 *
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): three edges are picked and given
 * one radius, the two long top edges are pushed past what the 30 mm top face holds (drawn failing:
 * the strips cross), the same edges become a chamfer and then an unequal one, the normals on the
 * profile turn smoothly on a fillet and jump on a chamfer, and a hole dimensioned from a fillet's
 * tangent edge moves with it and fails when it's deleted, until the fillet goes last.
 */

function Selection({ s, c }: { s: FilletState; c: FilletScene }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <Readout label={t("已选", "Selected")} value={s.sel.length} unit={t("条边", s.sel.length === 1 ? "edge" : "edges")} tone={s.sel.length ? "primary" : undefined} />
      {s.sel.length > 0 && (
        <>
          <span className="text-small text-muted-foreground">{s.sel.map((e) => EDGE_NAMES[e]).join(t("、", ", "))}</span>
          <Button size="sm" variant="ghost" onClick={() => c.clearSel()}>
            <RotateCcw />
            {t("清空选择", "Clear selection")}
          </Button>
        </>
      )}
    </div>
  )
}

function Failed({ s, fix }: { s: FilletState; fix: string }) {
  return s.fail ? (
    <Hint tone="warning">
      {s.fail}
      {isEn ? " " : null}
      {fix}
    </Hint>
  ) : null
}

function RadiusSlider({ s, c, className = "mt-2 px-0" }: { s: FilletState; c: FilletScene; className?: string }) {
  return <ParamSlider className={className} label={t("半径 R", "Radius R")} value={Math.round(s.r)} min={1} max={25} onChange={(v) => c.setRadius(v)} />
}

const chamferAngle = (s: FilletState) => Math.round((Math.atan2(s.c2, s.c1) * 180) / Math.PI)

/** The radius-limit step's two edge sets: one edge, or the two that share the top face. */
const EDGE_SETS: Record<"one" | "two", EdgeId[]> = { one: ["tf"], two: ["tf", "tb"] }
const edgeSet = (s: FilletState) => (s.sel.length === 1 && s.sel[0] === "tf" ? "one" : s.sel.length === 2 && s.sel.includes("tf") && s.sel.includes("tb") ? "two" : "other")
const fmt = (v: number) => String(Math.round(v * 10) / 10)

const STEPS: StepDef<FilletState, FilletScene>[] = [
  {
    title: t("圆角作用在边上", "A fillet works on edges"),
    label: t("圆角", "Fillet"),
    say: t(
      "圆角把两个面之间的尖棱，换成一段圆弧面。做法是先选边，再给半径：这里选了三条边，共用一个半径，算一个特征。竖边和上边交汇的角上，会长出一块过渡面。",
      "A fillet replaces the sharp edge between two faces with a rounded face. You pick the edges first, then give a radius: here three edges share one radius and make one feature. Where the vertical edge meets the top edges, a blend face forms at the corner.",
    ),
    // 「先选边」 at about 30%: the three edges one after another; 「共用一个半径」 at about 52%: the radius grows on all three at once.
    show: ({ c, at }) => {
      at(0.28, () => c.pickEdge("tf"))
      at(0.34, () => c.pickEdge("tr"))
      at(0.41, () => c.pickEdge("vfr"))
      at(0.5, () => c.radiusTo(5))
    },
    params: ({ s, c }) => (
      <>
        <RadiusSlider s={s} c={c} />
        <Failed s={s} fix={t("把半径调小，或者少选一条边。", "Make the radius smaller, or pick one edge fewer.")} />
      </>
    ),
    body: byLocale(
      <>
        <p>外观件要手感，受力件要减小应力集中，注塑件要让料流得顺，都离不开圆角。</p>
        <p>半径相同的边放进同一个圆角特征：以后改一个数，这些边一起变。</p>
      </>,
      <>
        <p>Cosmetic parts need fillets to feel good in the hand, loaded parts need them to reduce stress concentration, and molded parts need them so the plastic flows smoothly.</p>
        <p>Put edges with the same radius into one fillet feature: later, one number changes them all.</p>
      </>,
    ),
    task: { label: t("想自己试：在模型上点选别的边，再点一次可以取消", "If you like: click other edges on the model; click one again to deselect it"), done: (s) => s.picked && s.sel.length >= 2 },
    extra: ({ s, c }) => <Selection s={s} c={c} />,
    note: t(
      "选中的边上画着粗线，新长出来的圆角面高亮。竖边和上边一起选，交汇处会生成一块过渡面。",
      "Selected edges are drawn with a thick line, and the new fillet faces are highlighted. Pick a vertical edge together with a top edge, and a blend face forms where they meet.",
    ),
    noteTitle: t("看图", "In the view"),
    terms: ["fillet"],
  },
  {
    title: t("半径有上限", "The radius has a limit"),
    label: t("半径上限", "Radius limit"),
    say: t(
      "圆角在两个相邻面上，各占掉一条和半径一样宽的带子。前后两条长边一起倒圆角，顶面只有 30 mm 宽；两条带子加起来超过 30，圆角就放不下，特征失败。",
      "A fillet uses up a strip as wide as its radius on each of the two faces it joins. Fillet the front and back long edges together, and the top face is only 30 mm wide: once the two strips add up to more than 30, the fillet doesn't fit and the feature fails.",
    ),
    // 「前后两条长边」 at about 31%: the radius grows; 「超过 30」 at about 71%: past what the top face holds.
    show: ({ c, at }) => {
      at(0.3, () => c.radiusTo(12))
      at(0.66, () => c.radiusTo(16, 1200))
    },
    params: ({ s, c }) => {
      const limit = filletLimit(s.sel)
      return (
        <>
          <div className="mt-2 flex items-center gap-3">
            <span className="text-small font-medium">{t("边", "Edges")}</span>
            <Segmented
              size="sm"
              value={edgeSet(s)}
              onValueChange={(v) => v !== "other" && c.setEdges(EDGE_SETS[v])}
              options={[
                { value: "one", label: t("只选前上边", "Front top only") },
                { value: "two", label: t("前后两条长边", "Both long top edges") },
              ]}
              aria-label={t("选哪几条边", "Which edges")}
            />
          </div>
          <RadiusSlider s={s} c={c} />
          {limit !== null && (
            <div className="mt-1">
              <Readout label={t("这组边放得下的最大半径", "Largest radius these edges take")} value={`R${fmt(limit)}`} tone={s.fail ? "warning" : undefined} />
            </div>
          )}
          <Failed s={s} fix={t("把半径调小，或者少选一条边。", "Make the radius smaller, or pick one edge fewer.")} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>两个半径正好加到 30 时，顶面被吃得只剩一条线，很多软件在这里也会失败。普通圆角不会自己把半径缩小，放不下就报错。</p>
        <p>虚线是每条带子本该停下的地方。前边那条越过了后边那条，就是两条带子在顶面上叠到了一起。</p>
      </>,
      <>
        <p>When the two radii add up to exactly 30, the top face is eaten down to a line, and many packages fail there too. An ordinary fillet doesn't shrink its own radius; if it doesn't fit, it reports an error.</p>
        <p>The dashed lines are where each strip would have to stop. When the front one lies past the back one, the two strips overlap on the top face.</p>
      </>,
    ),
    task: { label: t("想自己试：把半径推到失败，再调回能做出来", "If you like: push the radius until the fillet fails, then bring it back until it builds"), done: (s) => s.triedFail && !s.fail },
    extra: ({ s, c }) => (
      <>
        <Predict
          question={t("前后两条长边一起倒 R16，会怎样？", "You fillet the two long top edges, front and back, together at R16. What happens?")}
          options={byLocale(
            ["顶面变成一个半圆拱", "失败：两个圆角要占 32 mm，顶面只有 30 mm", "软件自动把半径缩小到放得下"],
            ["The top turns into a semicircular arch", "It fails: the two fillets need 32 mm, and the top face is only 30 mm", "The software shrinks the radius until it fits"],
          )}
          answer={1}
          explain={t(
            "每个圆角在顶面上占 16 mm，两个加起来 32 mm，超过了面宽。普通圆角不会自己缩小半径，只会报错。想要一个半圆的顶，用「完整圆角」这类专门的选项，或者直接在草图里画圆弧。",
            "Each fillet takes 16 mm of the top face, 32 mm for the two, which is more than the face is wide. An ordinary fillet doesn't shrink its own radius; it just reports an error. For a semicircular top, use a dedicated option such as a full round fillet, or draw the arc in the sketch.",
          )}
          onReveal={() => c.selectLongTop(16)}
        />
        <Selection s={s} c={c} />
      </>
    ),
    note: t(
      "单独一条边的上限，看它两侧较窄的那个面：前上边单独倒圆角，前侧面只有 20 mm 高，超过 R20 就放不下。两条边夹着同一个面时，两个半径加起来不能超过这个面。",
      "For a single edge, the narrower of its two faces sets the limit: fillet the front top edge on its own, and the front face is only 20 mm high, so anything over R20 won't fit. When two edges border the same face, their two radii together can't be more than that face is wide.",
    ),
    noteTitle: t("规律", "The rule"),
    terms: ["fillet"],
  },
  {
    title: t("倒角：距离 × 距离", "Chamfer: distance × distance"),
    label: t("倒角", "Chamfer"),
    say: t(
      "倒角把棱边切成一个斜面，常用「距离 × 距离」来定义：在两个相邻面上各退多少。两个距离相等，斜面是 45°；不相等时，要分清哪个距离量在哪个面上。",
      "A chamfer cuts the edge into a bevel, most often defined as distance × distance: how far it sets back on each of the two faces. Equal distances give a 45° bevel; with unequal ones, you have to know which distance is measured on which face.",
    ),
    // 「切成一个斜面」 at about 7%: the same edges turn into a chamfer; 「不相等时」 at about 70%: 5 × 10.
    show: ({ c, at }) => {
      at(0.08, () => c.showMode("chamfer"))
      at(0.7, () => c.chamferTo(5, 10))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("距离 1", "Distance 1")} value={Math.round(s.c1)} min={1} max={25} onChange={(v) => c.setChamfer(v, s.c2)} />
        <ParamSlider className="px-0" label={t("距离 2", "Distance 2")} value={Math.round(s.c2)} min={1} max={25} onChange={(v) => c.setChamfer(s.c1, v)} />
        <div className="mt-1">
          <Readout label={t("上边的斜面与顶面夹角", "Angle between the top-edge bevel and the top face")} value={chamferAngle(s)} unit="°" tone={Math.round(s.c1) === Math.round(s.c2) ? "success" : undefined} />
        </div>
        <p className="mt-2 text-caption text-muted-foreground">
          {t(
            "上边：距离 1 量在顶面上，距离 2 量在侧面上。竖边：距离 1 在长侧面，距离 2 在短侧面。",
            "Top edges: distance 1 is measured on the top face, distance 2 on the side face. Vertical edges: distance 1 on the long side face, distance 2 on the short one.",
          )}
        </p>
        <Failed s={s} fix={t("倒角也一样：面不够宽就放不下。", "Chamfers are the same: if the face isn't wide enough, the chamfer won't fit.")} />
      </>
    ),
    body: byLocale(
      <>
        <p>机加工件常用倒角去毛刺、给装配导向；外观件和注塑件更常用圆角。</p>
        <p>倒角在相邻面上也各占一条带子，宽度就是那一边的距离，所以和圆角一样有上限。</p>
      </>,
      <>
        <p>Machined parts often get chamfers to remove burrs and as lead-ins for assembly; cosmetic and molded parts more often get fillets.</p>
        <p>A chamfer also takes a strip of each neighboring face, as wide as the distance on that side, so it has a limit just like a fillet.</p>
      </>,
    ),
    task: {
      label: t("想自己试：把两个距离对调，比如 10 × 5，看斜面往哪边歪", "If you like: swap the two distances, say to 10 × 5, and see which way the bevel tilts"),
      done: (s) => s.triedUnequal,
    },
    extra: ({ s, c }) => <Selection s={s} c={c} />,
    note: t(
      "倒角还可以用「距离 × 角度」定义。不等距倒角要分清哪个距离在哪个面上，SOLIDWORKS 和 Fusion 都有一个「反转方向」按钮来交换两边。",
      "A chamfer can also be defined as “distance × angle”. With unequal distances, keep track of which distance goes on which face: SOLIDWORKS and Fusion both have a flip option that swaps the two sides.",
    ),
    terms: ["chamfer"],
  },
  {
    title: t("相切还是折角", "Tangent, or a corner"),
    label: t("相切", "Tangency"),
    say: t(
      "只给前上边做圆角，看左端面上的截面，短线是表面的法向。圆角处，法向一路平滑地转过去，和相邻面相切，叫 G1 连续。倒角处，法向在两条棱上突然转向，面和面只是接上，叫 G0 连续。",
      "Only the front top edge is filleted; look at its profile on the left end, where the short lines are the surface normals. On the fillet they turn smoothly all the way round: it's tangent to its neighbors, which is called G1 continuity. On a chamfer they jump at two edges: the faces only meet, which is called G0.",
    ),
    // 「倒角处」 at about 60%: the same edge as a chamfer.
    show: ({ c, at }) => at(0.6, () => c.showMode("chamfer")),
    params: ({ s, c }) => (
      <div className="mt-2 flex items-center gap-3">
        <span className="text-small font-medium">{t("类型", "Type")}</span>
        <Segmented
          size="sm"
          value={s.mode}
          onValueChange={(m) => c.setMode(m)}
          options={[
            { value: "fillet", label: t("圆角", "Fillet") },
            { value: "chamfer", label: t("倒角", "Chamfer") },
          ]}
          aria-label={t("类型", "Type")}
        />
      </div>
    ),
    body: byLocale(
      <>
        <p>G0 只要求位置连续：面和面接上了，没有缝。G1 再要求切线方向连续：接缝处摸不到折角。</p>
        <p>所以圆角和平面之间那条线画得很淡，它是「切线边」；倒角两侧是真正的尖棱。</p>
      </>,
      <>
        <p>G0 only asks for position: the faces meet, with no gap. G1 also asks for the tangent direction to carry on: there's no corner to feel at the seam.</p>
        <p>That's why the line between the fillet and the flat faces is drawn faintly: it's a “tangent edge”. On either side of a chamfer is a real sharp edge.</p>
      </>,
    ),
    task: {
      label: t("想自己看：在圆角和倒角之间来回切换，转一转视角对比法向", "If you like: switch between fillet and chamfer, and orbit to compare the normals"),
      done: (s) => s.seenFillet && s.seenChamfer,
    },
    note: t(
      "G1 只保证切线方向连续，曲率仍然会突变：光亮的外观件上，等半径圆角的边上能看到高光「断」一下。曲率连续（G2）的做法放在 T5 曲面部分讲。",
      "G1 only keeps the tangent direction continuous; the curvature still jumps. On a glossy cosmetic part you can see the highlight “break” at the edge of a constant-radius fillet. How to get curvature continuity (G2) is covered in T5, the surfacing track.",
    ),
    noteTitle: t("再往前一步", "One step further"),
    terms: ["fillet", "chamfer"],
  },
  {
    title: t("圆角放最后", "Fillets go last"),
    label: t("建模顺序", "Order"),
    say: t(
      "孔要离前边 12 mm。如果先倒圆角，孔又标在圆角的切线边上，圆角一改，孔就跟着跑；圆角一删，孔找不到参照，重建失败。圆角放到最后，孔参照原始棱边，改圆角就不牵连它。",
      "The hole should sit 12 mm from the front edge. Fillet first and dimension the hole from the fillet's tangent edge, and the hole moves whenever the fillet changes; delete the fillet, and the hole loses its reference and fails. Put the fillet last, reference the original edge, and changing the fillet leaves the hole alone.",
    ),
    // 「圆角一改」 at about 35%, 「圆角一删」 at about 48%, 「圆角放到最后」 at about 67%, 「改圆角」 at about 84%: the hole stays put.
    show: ({ c, at }) => {
      at(0.34, () => c.r4To(7))
      at(0.47, () => c.showFillet(false))
      at(0.66, () => c.showOrder("last"))
      at(0.83, () => c.r4To(4))
    },
    seconds: 12,
    params: ({ s, c }) => (
      <>
        <div className="mt-2 flex items-center gap-3">
          <span className="text-small font-medium">{t("顺序", "Order")}</span>
          <Segmented
            size="sm"
            value={s.order}
            onValueChange={(o) => c.setOrder(o)}
            options={[
              { value: "first", label: t("先圆角，后打孔", "Fillet, then hole") },
              { value: "last", label: t("先打孔，后圆角", "Hole, then fillet") },
            ]}
            aria-label={t("顺序", "Order")}
          />
        </div>
        <ParamSlider className="mt-2 px-0" label={t("圆角1 · 半径", "Fillet1 · radius")} value={Math.round(s.r4)} min={2} max={7} onChange={(v) => c.setR4(v)} />
        <Button size="sm" variant="secondary" className="mt-1" onClick={() => c.setFilletOn(!s.filletOn)}>
          {s.filletOn ? <Trash2 /> : <RotateCcw />}
          {s.filletOn ? t("删除圆角", "Delete fillet") : t("恢复圆角", "Restore fillet")}
        </Button>
        {s.order === "first" && !s.filletOn && (
          <Hint tone="warning">
            {t(
              "孔1 的尺寸标在圆角的切线边上。圆角删掉，这条边就不存在了，孔1 重建失败。",
              "Hole1 is dimensioned from the fillet's tangent edge. Delete the fillet and that edge no longer exists, so Hole1 fails to rebuild.",
            )}
          </Hint>
        )}
        {s.order === "first" && s.filletOn && (
          <Hint>
            {t(
              "孔中心离零件前面是 R + 12 mm：圆角一改，孔就跟着挪。可你的本意是「离前面 12 mm」。",
              "The hole center is R + 12 mm from the front face of the part: change the fillet and the hole moves with it. But what you meant was “12 mm from the front”.",
            )}
          </Hint>
        )}
        {s.order === "last" && (
          <Hint>
            {t(
              "孔1 标在拉伸1 的原始棱边上。圆角改多大、删不删，孔都不动。",
              "Hole1 is dimensioned from the original edge of Extrude1. Resize the fillet or delete it: the hole stays put.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>圆角会吃掉原来的尖棱，换成新的面和切线边。拿它们当参照，参照就跟着圆角变，或者随圆角一起消失。</p>
        <p>功能特征先做，参照拉伸出来的原始几何；圆角是修饰，放到最后，改起来不牵连别人。</p>
      </>,
      <>
        <p>A fillet consumes the original sharp edge and replaces it with new faces and tangent edges. Reference those, and the reference changes with the fillet, or disappears with it.</p>
        <p>Build the functional features first, referencing the original geometry of the extrude; the fillets are finishing touches that go last, so changing them drags nothing else along.</p>
      </>,
    ),
    task: { label: t("想自己试：两种顺序下，各改一次半径或删一次圆角", "If you like: in each order, change the radius or delete the fillet at least once"), done: (s) => s.triedFirst && s.triedLast },
    note: t(
      "常见的顺序：主体和功能特征（拉伸、孔、筋）→ 拔模 → 圆角 → 抽壳。抽壳通常放在外圆角之后，内壁才会跟着变圆、壁厚均匀。有些软件会尝试把丢失的参照接到新边上，但不可靠，别指望它。",
      "A common order: the main body and functional features (extrudes, holes, ribs) → draft → fillets → shell. The shell usually comes after the outside fillets, so that the inside walls get rounded too and the wall thickness stays even. Some packages try to reattach a lost reference to a new edge, but that isn't reliable; don't count on it.",
    ),
    noteTitle: t("建模顺序", "Modeling order"),
    terms: ["fillet", "hole"],
  },
]

/** 思路卡: the order, how to ask an agent for this block, what to check in what comes back (the old quiz's misconceptions included). */
const IDEA: Idea = byLocale(
  {
    order: [
      "在上视基准面 XY 上画 60 × 30 的矩形，关于原点对称，向 +Z 拉伸 20",
      "打孔：Ø8 通孔，圆心离前面 12，这个尺寸从拉伸出来的前棱边量",
      "最后倒圆角：前上边 R5；半径相同的边放进同一个圆角特征",
      "给半径估个上限：每个圆角在两个相邻面上各占一个半径宽",
      "零件再复杂一些，顺序一般是：主体和功能特征 → 拔模 → 圆角 → 抽壳",
    ],
    prompt:
      "建一个 60 × 30 × 20 的垫块：在上视基准面（XY，Z 朝上）上画一个关于原点对称的矩形，长 60（沿 X）、宽 30（沿 Y），向 +Z 拉伸 20。在顶面打一个 Ø8 的通孔，圆心在 X = 0，离前面（−Y 那一面）12，这个 12 从拉伸出来的前棱边量。最后给前上边加 R5 的圆角，半径做成参数 R。特征顺序是拉伸、孔、圆角，孔不要参照圆角的边。建完量孔中心到前面的距离；再把 R 改成 7，重新量一次，报给我。",
    check: [
      "孔中心到前面是不是 12：让它量出来，别只看截图。R 改成 7 以后还应该是 12；变成 R + 12（17、19），说明孔标在了圆角的切线边上",
      "特征树的顺序：拉伸 → 孔 → 圆角。圆角排在孔前面、孔又参照圆角的边，改圆角孔会跑，删圆角孔会重建失败",
      "半径有没有超过面能放下的宽度：前上边单独倒，前侧面高 20，最多 R20；前后两条长边一起倒，两个半径加起来不能超过顶面宽 30，最多约 R15，正好 15 时很多软件也会失败。报圆角失败先查这个，别指望软件自己缩小半径",
      "要光顺过渡就说「圆角」：圆角和相邻面相切（G1），交界是淡的切线边；倒角两侧是尖棱（G0），只是接上",
      "要的是不等距倒角时，看清哪个距离量在哪个面上：两边很容易弄反",
    ],
  },
  {
    order: [
      "On the Top plane, XY, sketch a 60 × 30 rectangle symmetric about the origin, and extrude it 20 toward +Z",
      "Add the hole: an Ø8 through hole, its center 12 from the front, measured from the extrude's front edge",
      "Fillet last: the front top edge at R5; edges with the same radius go into one fillet feature",
      "Estimate the radius limit: each fillet takes one radius of width on both faces next to it",
      "On a more complex part the order is usually: main body and functional features → draft → fillets → shell",
    ],
    prompt:
      "Build a 60 × 30 × 20 block: on the Top plane (XY, Z up), sketch a rectangle symmetric about the origin, 60 long along X and 30 wide along Y, and extrude it 20 toward +Z. In the top face, add an Ø8 through hole centered at X = 0 and 12 from the front face (the −Y side), with that 12 measured from the extrude's front edge. Then fillet the front top edge at R5, with the radius as a parameter R. The feature order is extrude, hole, fillet; the hole must not reference the fillet's edges. When it's built, measure the hole center's distance to the front face; then change R to 7, measure again, and report back.",
    check: [
      "Is the hole center 12 from the front? Have it measured, don't go by a screenshot. With R at 7 it should still be 12; if it's R + 12 (17, 19), the hole was dimensioned from the fillet's tangent edge",
      "The feature tree order: extrude → hole → fillet. With the fillet before the hole and the hole referencing its edges, changing the fillet moves the hole, and deleting it makes the hole fail",
      "Is the radius more than the faces can hold? The front top edge alone: the front face is 20 high, so R20 at most; both long top edges together: the two radii can't add up to more than the 30 mm top face, so about R15 at most, and many packages fail at exactly 15. When a fillet fails, check this first; don't expect the software to shrink the radius for you",
      "For a smooth transition, ask for a fillet: it's tangent to the faces next to it (G1), with a faint tangent edge at the seam; a chamfer has sharp edges on both sides (G0): the faces only meet",
      "For an unequal chamfer, check which distance is measured on which face: the two are easy to swap",
    ],
  },
)

const lesson: LessonDef<FilletState, FilletScene> = {
  id: "fillet-chamfer",
  codes: ["1.2.6"],
  title: t("圆角与倒角", "Fillets and chamfers"),
  create: (v, emit) => new FilletScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["圆角和倒角作用在边上：先选边，再给半径或距离", "圆角在每个相邻面上占一个半径宽，面不够宽就失败", "圆角与相邻面相切（G1），倒角只是连上（G0）", "圆角放最后，别让功能特征引用圆角的边"],
    [
      "Fillets and chamfers work on edges: pick the edges, then give a radius or distances",
      "A fillet takes one radius of width on each adjacent face; if a face isn't wide enough, it fails",
      "A fillet is tangent to the faces next to it (G1); a chamfer only joins them (G0)",
      "Put fillets last, and don't let functional features reference a fillet's edges",
    ],
  ),
  next: { to: "/learn/teardown/mug", label: t("马克杯拆解", "Mug teardown"), text: t("看圆角在一个真实零件的特征树里排在哪里。", "See where the fillets sit in the feature tree of a real part.") },
  overlay: ({ s }) => <Badges s={s} />,
}

function Badges({ s }: { s: FilletState }) {
  if (s.step < 4) {
    const name = s.mode === "fillet" ? t("圆角1", "Fillet1") : t("倒角1", "Chamfer1")
    // The first step picks its edges before it gives a radius.
    const value = s.mode === "fillet" ? (s.r >= 0.5 ? `R${Math.round(s.r)} · ` : "") : `${Math.round(s.c1)} × ${Math.round(s.c2)} · `
    return (
      <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
        <SceneChip tone={s.fail ? undefined : "primary"} className={cn(s.fail && "text-destructive")}>
          {s.fail ? <CircleAlert /> : <SquareRoundCorner />}
          {name} · {value}
          {s.sel.length} {t("条边", s.sel.length === 1 ? "edge" : "edges")}
          {s.fail ? t(" · 失败", " · failed") : ""}
        </SceneChip>
      </div>
    )
  }
  const holeBroken = holeY(s) === null
  const fillet = { icon: <SquareRoundCorner />, name: t("圆角1", "Fillet1"), bad: false, hidden: !s.filletOn }
  const hole = { icon: holeBroken ? <CircleAlert /> : <CircleDot />, name: t("孔1", "Hole1"), bad: holeBroken, hidden: false }
  const rows = [{ icon: <Box />, name: t("拉伸1", "Extrude1"), bad: false, hidden: false }, ...(s.order === "first" ? [fillet, hole] : [hole, fillet])].filter((r) => !r.hidden)
  return (
    <div className="pointer-events-none absolute left-3 top-3 w-40 rounded-lg border bg-popover p-1.5 shadow-popover">
      <div className="px-2 pb-1 pt-0.5 text-caption text-faint-foreground">{t("特征树", "Feature tree")}</div>
      {rows.map((r) => (
        <div
          key={r.name}
          className={cn("flex h-7 items-center gap-2 rounded-sm px-2 text-small [&_svg]:size-3.5 [&_svg]:text-muted-foreground", r.bad && "text-destructive [&_svg]:text-destructive")}
        >
          {r.icon}
          {r.name}
        </div>
      ))}
    </div>
  )
}

export default lesson
