import type { ReactNode } from "react"
import { Eye } from "lucide-react"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { poleSpread, topEdgeLength, triGap, type Shape } from "./singularities.geom"
import { SPREAD_OK, SingScene, type CornerTopo, type Display, type SingState, type Topo } from "./singularities.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.4.2 「四边面、奇点与收敛点的处理」: the pole → zebra stripes and the trimmed four-sided top → a pole on
 * a revolved shape → the ring of control points next to the pole → a three-sided corner patch → what an
 * offset does to its degenerate point → two fixes. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md): each step closes the top edge, swaps the top, flattens the
 * ring, offsets the corner or swaps the corner patch. Where the meridians bring different normals into the
 * pole, the normals are drawn and labelled; an offset of the three-sided patch opens its degenerate point
 * into a curve, drawn and labelled in the scene.
 */
type Ctx = StepCtx<SingState, SingScene>

const DISPLAY_LABEL: Record<Display, string> = { shade: t("着色", "Shaded"), iso: t("等参线", "Isoparms"), zebra: t("斑马纹", "Zebra") }
const TOPO_LABEL: Record<Topo, string> = { pole: t("收敛到极点", "Pole"), quad: t("四边面剪裁", "Trimmed four-sided") }
const CORNER_LABEL: Record<CornerTopo, string> = { tri: t("三边面", "Three-sided"), split: t("三块四边面", "Three quads"), trim: t("四边面剪裁", "Trimmed quad") }

const f1 = (x: number) => (Math.round(x * 10) / 10).toFixed(1)

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="w-12 shrink-0 text-small font-medium">{label}</span>
      {children}
    </div>
  )
}

function DisplaySwitch({ s, c }: Ctx) {
  return (
    <Row label={t("显示", "Display")}>
      <Segmented size="sm" aria-label={t("显示", "Display")} value={s.display} onValueChange={(d: Display) => c.setDisplay(d)} options={(["shade", "iso", "zebra"] as Display[]).map((d) => ({ value: d, label: DISPLAY_LABEL[d] }))} />
    </Row>
  )
}

function TopoSwitch({ s, c }: Ctx) {
  return (
    <Row label={t("顶面", "Top")}>
      <Segmented size="sm" aria-label={t("顶面做法", "How the top is built")} value={s.topo} onValueChange={(v: Topo) => c.setTopo(v)} options={(["pole", "quad"] as Topo[]).map((v) => ({ value: v, label: TOPO_LABEL[v] }))} />
    </Row>
  )
}

function ShapeSwitch({ s, c }: Ctx) {
  return (
    <Row label={t("形状", "Shape")}>
      <Segmented
        size="sm"
        aria-label={t("形状", "Shape")}
        value={s.shape}
        onValueChange={(v: Shape) => c.setShape(v)}
        options={[
          { value: "round", label: t("圆形（回转体）", "Round (revolved)") },
          { value: "square", label: t("方圆形", "Rounded square") },
        ]}
      />
    </Row>
  )
}

function CornerSwitch({ s, c }: Ctx) {
  return (
    <Row label={t("角片", "Corner")}>
      <Segmented
        size="sm"
        aria-label={t("角片做法", "How the corner is built")}
        value={s.corner}
        onValueChange={(v: CornerTopo) => c.setCorner(v)}
        options={(["tri", "split", "trim"] as CornerTopo[]).map((v) => ({ value: v, label: CORNER_LABEL[v] }))}
      />
    </Row>
  )
}

/** 极点: how far up the surface reaches, and how long its top edge still is. */
function ReachParams({ s, c }: Ctx) {
  const len = s.topo === "pole" ? topEdgeLength(s.shape, s.eps, s.reach) : 0
  return (
    <>
      <ParamSlider
        className="mt-2 px-0"
        label={t("顶边位置 v", "Top edge at v")}
        unit=""
        value={s.reach}
        min={0.7}
        max={1}
        step={0.01}
        onChange={(v) => c.setReach(v)}
        hint={t("v 从边缘的 0 走到顶点的 1。", "v runs from 0 at the rim to 1 at the top.")}
      />
      <div className="mt-3 rounded-md bg-sunken px-3 py-2">
        <Readout label={t("顶边长度", "Top edge length")} value={f1(len)} unit="mm" tone={len < 0.05 ? "primary" : undefined} />
      </div>
    </>
  )
}

/** How far apart the normals at the top are, and what that breaks. */
function PoleStatus({ s }: { s: SingState }) {
  const spread = s.topo === "pole" ? poleSpread(s.shape, s.eps) : 0
  const bad = spread > SPREAD_OK
  const deg = Math.round(spread)
  return (
    <>
      <div className="mt-3 rounded-md bg-sunken px-3 py-2">
        <Readout label={t("顶点处法向最大夹角", "Widest angle between normals at the top")} value={`${deg}°`} tone={bad ? "warning" : "success"} />
      </div>
      {bad ? (
        <Hint tone="warning">
          {t(
            `各条经线在极点处的法向最多相差 ${deg}°：这里没有唯一的切平面，斑马纹拧成一团、起尖。偏移和抽壳在这一点上也没有确定的方向。`,
            `The meridians' normals at the pole differ by up to ${deg}°: there's no single tangent plane, so the zebra stripes twist and come to a point. Offsets and shells have no definite direction at that point either.`,
          )}
        </Hint>
      ) : (
        s.step === 3 &&
        s.topo === "pole" &&
        s.shape === "square" && (
          <Hint>
            {t(
              "压平以后法向只剩一个，尖没了。但形状不是回转体，极点处的曲率还是说不清，条纹仍有点拧。",
              "Flattened, there's one normal and the point is gone. But the shape isn't revolved, so the curvature at the pole is still ill-defined and the stripes still twist a little.",
            )}
          </Hint>
        )
      )}
    </>
  )
}

/** 偏移 / 修法: the inward offset of the corner patch, and what happens to the degenerate point. */
function OffsetParams({ s, c }: Ctx) {
  const tri = s.corner === "tri"
  const gap = tri ? triGap(s.offset) : 0
  const bad = gap >= 0.05
  return (
    <>
      <ParamSlider className="mt-2 px-0" label={t("向内偏移", "Inward offset")} value={s.offset} min={0} max={4} step={0.1} onChange={(v) => c.setOffset(v)} />
      <div className="mt-3 rounded-md bg-sunken px-3 py-2">
        <Readout label={t("角上那一点偏移后的宽度", "Width of the corner point after the offset")} value={f1(gap)} unit="mm" tone={bad ? "warning" : "success"} />
      </div>
      {bad && (
        <Hint tone="warning">
          {t(
            `失败：退化点被偏移成一段约 ${f1(gap)} mm 宽的曲线，偏移面的这条边不再缩成一点，和旁边的面接不上。偏移得越多，缺口越大；抽壳、加厚都要先偏移，所以也在这里出问题。`,
            `Failed: the offset turns the degenerate point into a curve about ${f1(gap)} mm across, so that edge of the offset no longer shrinks to a point and doesn't meet the faces beside it. The further the offset, the wider the gap; shells and thickens offset first, so they break here too.`,
          )}
        </Hint>
      )}
    </>
  )
}

const STEPS: StepDef<SingState, SingScene>[] = [
  {
    title: t("收敛到一点", "Collapsing to a point"),
    label: t("极点", "Pole"),
    say: t(
      "这个圆顶是一张面，经线从边缘一路放样到顶点。NURBS 面本来有四条边，这里顶上一整条边缩成了一点，这个点叫极点。",
      "This dome is one surface, its meridians lofted from the edge up to the top. A NURBS surface has four edges; here the whole top edge has shrunk into one point, called the pole.",
    ),
    // 「顶上一整条边缩成了一点」 starts at three fifths (by the clip).
    show: ({ c, at }) => at(0.6, () => c.collapse()),
    params: (ctx) => (
      <>
        <ReachParams {...ctx} />
        <DisplaySwitch {...ctx} />
      </>
    ),
    body: byLocale(
      <>
        <p>u 绕着圆顶走一圈，v 从边缘走到顶点。v = 1 的那条边长度是 0：绕圈的等参线越往上越小，经线那一组全挤进同一个点。极点也叫收敛点或奇点。</p>
        <p>面上一点的法向，通常由两个偏导数的叉积算出。在极点上，绕圈方向的偏导数是 0，叉积算不出来，法向只能沿着各条经线逼近过去。</p>
      </>,
      <>
        <p>
          u runs once round the dome, v from the edge up to the top. The edge at v = 1 has length 0: the isoparms running round get smaller towards the top, and all the meridians crowd into the same
          point. A pole is also called a collapsed or singular point.
        </p>
        <p>The normal at a point of a surface usually comes from the cross product of its two partial derivatives. At the pole the derivative round the dome is zero, so the cross product gives nothing, and the normal can only be approached along each meridian.</p>
      </>,
    ),
    task: { label: t("想自己试：在视图里点一下等参线收敛的那一点", "If you like: click the point where the isoparms converge"), done: (s) => s.clickedPole },
  },
  {
    title: t("用斑马纹找毛病", "Find the flaw with zebra stripes"),
    label: t("斑马纹", "Zebra"),
    say: t(
      "极点附近，每条经线带着自己的方向挤进同一点，法向和曲率都说不清，斑马纹在这里拧成一团。换成一张四边面，再按轮廓剪裁，条纹就顺顺地流过顶部。",
      "Near the pole every meridian squeezes into the same point from its own direction, so the normal and curvature there are ill-defined, and the zebra stripes twist into a knot. Make the top one four-sided patch trimmed by the outline, and the stripes flow evenly over it.",
    ),
    show: ({ c, at }) => {
      // 「斑马纹」 a little before halfway, 「换成一张四边面」 a little past (by the clip).
      at(0.42, () => c.displayTo("zebra"))
      at(0.57, () => c.topoTo("quad"))
    },
    params: (ctx) => (
      <>
        <TopoSwitch {...ctx} />
        <DisplaySwitch {...ctx} />
        <PoleStatus s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>顶上那一束线，是各条经线到极点时各自带进来的法向。它们不重合，说明这一点没有唯一的切平面。斑马纹照的是反光，反光跟着法向走，法向一乱，条纹就拧在一起。</p>
        <p>剪裁只是在面上划一条边界，底下还是那张完整的四边面，灰色是剪掉的部分。等参线平行、不收敛，法向和曲率处处有定义。</p>
      </>,
      <>
        <p>The bundle of lines on top is the normal each meridian brings into the pole. They don't coincide, so the point has no single tangent plane. Zebra stripes show reflections, reflections follow the normal, and where the normals scatter the stripes twist together.</p>
        <p>Trimming only draws a boundary on the surface; underneath is still the whole four-sided patch, and the grey is the part trimmed away. The isoparms run parallel and never converge, so the normal and curvature are defined everywhere.</p>
      </>,
    ),
    task: { label: t("想自己试：在斑马纹下，两种顶面都看一遍", "If you like: look at both tops with zebra stripes"), done: (s) => s.zebraPole && s.zebraQuad },
    extra: ({ c }) => (
      <Predict
        question={t("方圆形的圆顶收敛到极点。极点附近的斑马纹会怎样？", "This rounded-square dome collapses to a pole. What do the zebra stripes do near the pole?")}
        options={byLocale(["和别处一样顺", "条纹在极点处拧成一团，有个小尖", "条纹在极点处断开成两截"], ["The same as everywhere else", "They twist into a knot at the pole, with a little point", "They break into two at the pole"])}
        answer={1}
        explain={t(
          "极点处的切平面和曲率由极点旁那一圈控制点决定。经线长短不一、各弯各的，这一圈不在同一个平面上，反光就在那里拧起来、起个尖。",
          "The tangent plane and curvature at a pole are set by the ring of control points next to it. With meridians of different lengths, each bending its own way, that ring isn't in one plane, so the reflections twist and come to a point there.",
        )}
        onReveal={() => c.revealPole()}
      />
    ),
  },
  {
    title: t("回转体上的极点没问题", "A pole on a revolved shape is fine"),
    label: t("回转体", "Revolve"),
    say: t(
      "换成圆形，圆顶成了回转体：每条经线一模一样，极点正好在轴上。这里法向只有一个，条纹是同心圆。所以球和回转件的顶点上，极点可以放心用。",
      "Switch to round and the dome becomes a revolved shape: every meridian identical, the pole right on the axis. There's a single normal there, and the stripes are concentric circles. So at the tip of a sphere or a revolved part, a pole is safe to use.",
    ),
    // 「换成圆形」 is the first thing said.
    show: ({ c, at }) => at(0.04, () => c.shapeTo("round")),
    params: (ctx) => (
      <>
        <ShapeSwitch {...ctx} />
        <TopoSwitch {...ctx} />
        <DisplaySwitch {...ctx} />
        <PoleStatus s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>回转体上，极点旁那一圈控制点在同一个平面上、均匀分布，各条经线进极点的方向都躺在这个平面里，切平面只有一个。</p>
        <p>旋转命令本来就会在轴上生成极点：轮廓的端点落在旋转轴上，那一整条边就缩成了轴上的一点。</p>
      </>,
      <>
        <p>On a revolved shape the ring of control points next to the pole lies in one plane, evenly spread, so every meridian enters the pole along that plane, and there is one tangent plane.</p>
        <p>A revolve makes a pole on the axis anyway: where the profile's end point lies on the axis of revolution, that whole edge shrinks into one point on the axis.</p>
      </>,
    ),
    task: { label: t("想自己试：在斑马纹下切回方圆形，再切回圆形，比一比极点", "If you like: with zebra stripes, switch back to the rounded square and then to round again, and compare the poles"), done: (s) => s.roundPole },
    terms: ["revolve"],
  },
  {
    title: t("极点旁那一圈控制点", "The ring of control points next to the pole"),
    label: t("控制点", "Control ring"),
    say: t(
      "回到方圆形。极点旁那一圈控制点决定这里的切平面，这一圈高低不平，极点就被拉出一个尖。把它压平，尖没了，可条纹还有点拧：不是回转体，曲率还是说不清。",
      "Back to the rounded square. The ring of control points next to the pole sets the tangent plane there; when the ring is uneven, the pole is pulled into a point. Flatten it and the point goes, but the stripes still twist a little: it isn't revolved, so the curvature is still ill-defined.",
    ),
    // 「把它压平」 a little past halfway (by the clip).
    show: ({ c, at }) => at(0.55, () => c.epsTo(0)),
    params: (ctx) => (
      <>
        <ParamSlider
          className="mt-2 px-0"
          label={t("这一圈的高低差", "Height difference around the ring")}
          value={ctx.s.eps}
          min={0}
          max={3}
          step={0.1}
          onChange={(v) => ctx.c.setEps(v)}
          hint={t("0 表示这一圈在同一个水平面上。", "0 means the whole ring lies in one horizontal plane.")}
        />
        <DisplaySwitch {...ctx} />
        <PoleStatus s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>每条经线进极点的方向，是从它旁边那个控制点指向极点。所以这一圈控制点共面，各个方向才躺在同一个切平面里；这一圈高低不平，极点就成了一个小尖。</p>
        <p>修法：能换四边面就换。非留极点不可，就让这一圈控制点共面、均匀，并把极点放在平缓、不显眼的地方。</p>
      </>,
      <>
        <p>Each meridian enters the pole along the line from its control point next to the pole to the pole itself. So only when that ring is coplanar do all those directions lie in one tangent plane; an uneven ring turns the pole into a little point.</p>
        <p>Fixes: switch to a four-sided patch where you can. If you really must keep a pole, keep that ring of control points coplanar and evenly spread, and put the pole somewhere gentle and out of sight.</p>
      </>,
    ),
    task: { label: t("想自己试：把高低差拉大，看尖怎么长出来，再亲手压回 0", "If you like: raise the height difference to watch the point grow, then flatten it back to 0 yourself"), done: (s) => s.flattened },
    note: t(
      "这是简化演示：每条经线只有四个控制点，第三个点代表极点旁那一圈。真实曲面的控制网更密，道理一样。",
      "This is a simplified demonstration: each meridian has only four control points, and the third stands for the ring next to the pole. A real surface has a denser control net, but the principle is the same.",
    ),
    noteTitle: t("关于这个演示", "About this demo"),
  },
  {
    title: t("三边面：一条边缩成一点", "Three-sided patches: an edge shrunk to a point"),
    label: t("三边面", "Three-sided"),
    say: t(
      "盒子角上三条圆角相遇，要补一块三边的角片。省事的做法是把四边面的一条边缩成一点：等参线全挤到这个退化点，斑马纹在这里起尖。",
      "At a box corner three rounded edges meet, and a three-sided patch has to fill the gap. The quick way shrinks one edge of a four-sided patch to a point: the isoparms all crowd into that degenerate point, and the zebra stripes come to a point there.",
    ),
    show: ({ c, at }) => {
      // 「这个退化点」 at seven tenths, 「斑马纹」 just after (by the clip).
      at(0.7, () => c.namePoint())
      at(0.78, () => c.displayTo("zebra"))
    },
    params: (ctx) => <DisplaySwitch {...ctx} />,
    body: byLocale(
      <p>退化点和极点是一回事：面的一条边长度变成了 0。区别在位置：极点在回转体的轴上，旁边那圈控制点天然共面；三边面的退化点在自由造型的角上，三条圆角大小不同，旁边那排控制点很难共面。</p>,
      <p>
        A degenerate point and a pole are the same thing: one edge of the surface has length 0. The difference is where they sit: a pole on the axis of a revolved shape has a ring of control points that is coplanar by
        nature; the degenerate point of a three-sided patch sits on a free-form corner where three rounded edges of different sizes meet, and the row next to it rarely stays in one plane.
      </p>,
    ),
    task: { label: t("想自己试：在三边面上点一下退化点", "If you like: click the degenerate point on the three-sided patch"), done: (s) => s.foundPoint },
    note: t(
      "很多软件用三条边界线建面时，会自动把第四条边缩成一点；建完用等参线显示看一眼，就知道有没有退化点。",
      "Many packages quietly shrink the fourth edge to a point when you build a surface from three boundary curves. Turn on the isoparms afterwards and you'll see at once whether there's a degenerate point.",
    ),
  },
  {
    title: t("偏移在退化点上失败", "Offsets fail at the degenerate point"),
    label: t("偏移", "Offset"),
    say: t(
      "退化点旁那排控制点不共面，每条经线进来的方向不同，这一点就没有唯一的法向。往里偏移 3 mm，这一点被推成了一段曲线，偏移面合不上。抽壳和加厚，也最容易在这里失败。",
      "The row of control points next to the degenerate point isn't in one plane, so each meridian comes in from its own direction and the point has no single normal. Offset it 3 mm inward and the point is pushed out into a curve: the offset can't close. Shells and thickens fail here more than anywhere.",
    ),
    // 「往里偏移 3 mm」 a little before halfway (by the clip).
    show: ({ c, at }) => at(0.4, () => c.offsetTo(3)),
    params: (ctx) => <OffsetParams {...ctx} />,
    body: byLocale(
      <>
        <p>偏移就是把面上每个点沿法向挪同样的距离。普通的点只有一个法向，挪过去还是一个点；退化点有好几个法向，每条经线把它推到不同的地方，偏移面的这条边就不再缩成一点。</p>
        <p>抽壳、加厚底下都是偏移；等半径圆角的球心，也落在两张面各自的偏移面上。所以奇点附近，这几个特征最容易失败。</p>
      </>,
      <>
        <p>
          An offset moves every point of a surface the same distance along its normal. An ordinary point has one normal and lands on one point; the degenerate point has many, each meridian pushes it somewhere
          else, and that edge of the offset no longer shrinks to a point.
        </p>
        <p>Shell and thicken are offsets underneath, and the ball centre of a constant-radius fillet lies on the offsets of the two faces. That's why these features fail most often near a singular point.</p>
      </>,
    ),
    task: { label: t("想自己试：换成三块四边面，再看偏移面合不合得上", "If you like: switch to three four-sided patches and see whether the offset closes"), done: (s) => s.offsetClosed },
    extra: (ctx) => <CornerSwitch {...ctx} />,
    terms: ["shell", "thicken"],
  },
  {
    title: t("两种修法", "Two fixes"),
    label: t("修法", "Fixes"),
    say: t(
      "常用两种修法：分成三块四边面，在中间相交；或者用一张更大的四边面盖过去，再按三条边剪裁。这两种做法处处只有一个法向，偏移也合得上。",
      "Two common fixes: split it into three four-sided patches that meet in the middle, or lay one larger four-sided patch over it and trim it to the three edges. Either way every point has a single normal, and the offset closes.",
    ),
    show: ({ c, at }) => {
      // Each fix as it's named, then the offset at 「偏移也合得上」 (by the clip).
      at(0.09, () => c.cornerTo("split"))
      at(0.31, () => c.cornerTo("trim"))
      at(0.74, () => c.offsetTo(3))
    },
    params: (ctx) => (
      <>
        <CornerSwitch {...ctx} />
        <DisplaySwitch {...ctx} />
        <OffsetParams {...ctx} />
      </>
    ),
    body: byLocale(
      <>
        <p>三块相交的中点也是个特殊点：三条边汇在一起，和 SubD 的星形点一样，那里通常只能做到 G1。但每一块都是规则的四边面，比退化点好控制得多。</p>
        <p>剪裁的做法：底下是一张完整的四边面，灰色是剪掉的部分，三条边只是剪裁边界，等参线照样平行、不收敛。</p>
      </>,
      <>
        <p>
          The middle, where three patches meet, is a special point too: three edges meet there, just like a SubD star point, and it's usually only G1. But each patch is a regular four-sided surface, which is far
          easier to control than a degenerate point.
        </p>
        <p>The trimmed way: underneath is one whole four-sided patch, the grey is what's trimmed away, and the three edges are only trim boundaries; the isoparms still run parallel and never converge.</p>
      </>,
    ),
    task: { label: t("想自己试：三种角片来回切，比一比等参线和偏移", "If you like: switch between the three corners and compare the isoparms and the offset"), done: (s) => s.seenSplit && s.seenTrim },
  },
]

/** 思路卡: the order, how to ask an agent for this lid, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "顶盖、角片先想能不能用一张规则的四边面，再按轮廓剪裁",
      "回转件的顶点可以留极点：轮廓端点落在旋转轴上",
      "非留极点不可：极点旁那圈控制点要共面、均匀，放在平缓、不显眼的地方",
      "三条圆角相遇的角：分成三块四边面，或用一张更大的四边面剪裁，不用退化边",
      "先用等参线和斑马纹查一遍奇点，再做偏移、抽壳和圆角",
    ],
    prompt:
      "建一个方圆形的拱顶盖。在上视基准面 XY（Z 朝上）上画轮廓：60×60 的方圆形，关于原点对称，四边和四角连成一条光滑的曲线，介于正方形和圆之间。侧壁竖直，从 Z = 0 起；顶面是一个拱面，中心最高 Z = 28，落到轮廓边缘时 Z 约 11 到 15（四角低、四边中点高），中间处处光滑。顶面用一张四边面盖过整个轮廓，再按轮廓剪裁；不要用经线放样到中心、收成一个极点。然后去掉底面，整体向内抽壳 2 mm。建完告诉我顶面是几条边的面、有没有长度为 0 的边，在顶部中心剖开，查抽壳后那里有没有缝隙或自交。",
    check: [
      "顶面是不是四边面剪裁：问它顶面有几条边、有没有长度为 0 的退化边；打开等参线，看经线有没有全挤到中心一点",
      "极点只在回转体的轴上放心：形状不是回转体却收成了极点的，用斑马纹看中心，条纹有没有拧成一团、起尖",
      "毛病在面的结构上，不在显示精度：把显示网格调细不算修好；在奇点上再倒个圆角盖住，反而最容易失败",
      "三条圆角相遇的角：角片是不是三块四边面，或一张更大的四边面剪裁；三边面的退化点、或者干脆留个小洞，都不算好的封闭实体",
      "偏移、抽壳之后在奇点处剖开看：有没有缝隙、自交，壁厚是不是均匀",
    ],
  },
  {
    order: [
      "For a lid or a corner patch, first see whether one regular four-sided patch trimmed by the outline will do",
      "A pole is fine at the tip of a revolved part: the profile's end point lies on the axis",
      "If a pole must stay: keep the ring of control points next to it coplanar and even, somewhere gentle and out of sight",
      "Where three rounded edges meet: three four-sided patches, or one larger four-sided patch trimmed, never a collapsed edge",
      "Check the singular points with isoparms and zebra stripes before you offset, shell or fillet",
    ],
    prompt:
      "Build a rounded-square domed lid. On the Top plane XY (Z up), draw the outline: a 60×60 rounded square, symmetric about the origin, its sides and corners one smooth curve, between a square and a circle. The side wall is vertical, from Z = 0; the top is a dome, highest at the centre at Z = 28, coming down to Z of about 11 to 15 at the outline (lower at the corners, higher at the middle of each side), smooth everywhere. Make the top one four-sided patch laid over the whole outline and trimmed by it; don't loft meridians into the centre and collapse them to a pole. Then remove the bottom face and shell the whole thing 2 mm inward. When done, tell me how many edges the top surface has and whether any has length 0, then cut a section through the centre of the top and check for gaps or self-intersections there after the shell.",
    check: [
      "Is the top a trimmed four-sided patch? Ask how many edges it has and whether any is a degenerate edge of length 0; turn on the isoparms and see whether the meridians crowd into one point at the centre",
      "Poles are only safe on the axis of a revolved shape: if a shape that isn't revolved collapses to a pole, look at the centre with zebra stripes for a knot or a point",
      "The flaw is in the surface's structure, not the display quality: a finer display mesh isn't a fix, and a fillet on the singular point to hide it is one of the things most likely to fail",
      "Where three rounded edges meet: is the corner three four-sided patches, or one larger four-sided patch trimmed? A three-sided patch with a degenerate point, or a little hole left open, doesn't make a good closed solid",
      "After an offset or a shell, cut through the singular points: any gaps or self-intersections, and is the wall even?",
    ],
  },
)

const lesson: LessonDef<SingState, SingScene> = {
  id: "singularities",
  codes: ["5.4.2"],
  title: t("四边面、奇点与收敛点的处理", "Four-sided patches, poles and singular points"),
  create: (v, emit) => new SingScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "尽量用四边面：等参线不收敛，斑马纹和后面的偏移、圆角都好控制",
      "极点只在回转体的轴上可以放心用；自由造型上，极点旁那圈控制点要共面、均匀",
      "三边面别用退化边：拆成三块四边面，或用更大的四边面剪裁",
    ],
    [
      "Use four-sided patches wherever you can: isoparms that don't converge keep the zebra stripes, offsets and fillets under control",
      "Poles are only safe on the axis of a revolved shape; on a free-form shape the ring of control points next to the pole must be coplanar and even",
      "Don't make three-sided patches with a collapsed edge: split them into three four-sided patches, or trim a larger four-sided one",
    ],
  ),
  next: {
    to: "/learn/lesson/subd-modeling",
    label: t("SubD 推拉造型与转 NURBS", "SubD push-pull modelling and conversion to NURBS"),
    text: t("SubD 里的星形点是另一种特殊点：转成 NURBS 后，它们周围同样要小心。", "Star points in SubD are another kind of special point, and after conversion to NURBS they need the same care."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>
        <Eye />
        {DISPLAY_LABEL[s.display]}
      </SceneChip>
      <SceneChip tone="primary">{s.step >= 4 ? CORNER_LABEL[s.corner] : TOPO_LABEL[s.topo]}</SceneChip>
    </div>
  ),
}

export default lesson
