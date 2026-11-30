import { Eraser, Eye, LocateFixed } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { A_GRIDS, CORNER_RADIUS, chopPatches, fitCheck, kindOf, roleOf, type AGrid, type Role } from "./patch-layout.mouse"
import { PatchScene, aTooSparse, seamLength, type Display, type PatchState, type Split } from "./patch-layout.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.4.1 「分面/布面：主面、过渡面、圆角面的层级」: one mouse as one big trimmed surface (A) and as layers
 * (B) → zebra stripes → sort B's patches → build it layer by layer → the transitions set the character.
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step acts out its change, and each
 * one's way of going wrong is drawn: A's sparse net that can't make the edge, B chopped into small
 * pieces, a top so low the transitions don't fit, transitions wider than the plan corners' radius.
 *
 * The numbers in the panel (patch counts, seam lengths, the corner radius) are computed from the
 * mouse in patch-layout.mouse.ts and read live.
 */
type Ctx = StepCtx<PatchState, PatchScene>

const DISPLAY_LABEL: Record<Display, string> = {
  shade: t("着色", "Shaded"),
  iso: t("等参线", "Isoparms"),
  zebra: t("斑马纹", "Zebra"),
}

const ROLE_LABEL: Record<Role, string> = {
  primary: t("主面", "Primary"),
  transition: t("过渡面", "Transition"),
  fillet: t("圆角面", "Fillet"),
}

const DOT: Record<Role, string> = {
  primary: "bg-(--scene-highlight)",
  transition: "bg-(--scene-good)",
  fillet: "bg-(--scene-modified)",
}

const KIND_TEXT = {
  top: t("顶面：最大、最缓的一块，定下整体体量。", "The top: the largest, gentlest patch; it sets the overall volume."),
  wall: t("侧面：大而简单，和顶面一起定下体量。", "A side: large and simple; together with the top it sets the volume."),
  cornerWall: t("竖向转角：把两块侧面接起来的带子，宽窄可以单独调。", "A vertical corner: the band that joins two sides, with a width you can adjust on its own."),
  edgeBlend: t("顶面和侧面之间的过渡带：两边都 G2 接上，决定边缘看着软还是硬。", "The band between top and side: G2 to both, it decides whether the edge looks soft or crisp."),
  cornerPatch: t("三条过渡汇到一起的角片：靠周围的面定形，最后才做，和圆角同一层。", "The corner patch where three transitions meet: shaped by its neighbours and made last, in the same layer as fillets."),
}

const GRID_LABEL = (g: AGrid) => `${A_GRIDS[g][0]} × ${A_GRIDS[g][1]}`

function DisplaySwitch({ s, c, only }: Ctx & { only?: Display[] }) {
  const all: Display[] = only ?? ["shade", "iso", "zebra"]
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("显示", "Display")}</span>
      <Segmented size="sm" aria-label={t("显示", "Display")} value={s.display} onValueChange={(d: Display) => c.setDisplay(d)} options={all.map((d) => ({ value: d, label: DISPLAY_LABEL[d] }))} />
    </div>
  )
}

function RoleName({ r }: { r: Role }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`size-2.5 rounded-full ${DOT[r]}`} />
      {ROLE_LABEL[r]}
    </span>
  )
}

function Legend() {
  return (
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-small">
      {(["primary", "transition", "fillet"] as Role[]).map((r) => (
        <RoleName key={r} r={r} />
      ))}
    </div>
  )
}

function Labelling({ s, c }: Ctx) {
  const sc = PatchScene.score(s)
  const last = s.last
  const right = last ? s.labels[last] === roleOf(last) : false
  return (
    <>
      <div className="mt-4 flex items-center gap-3">
        <span className="text-small font-medium">{t("标为", "Label as")}</span>
        <Segmented
          size="sm"
          aria-label={t("标为", "Label as")}
          value={s.brush}
          onValueChange={(r: Role) => c.setBrush(r)}
          options={(["primary", "transition", "fillet"] as Role[]).map((r) => ({ value: r, label: <RoleName r={r} /> }))}
        />
      </div>
      <div className="mt-3 flex items-center">
        <Readout label={t("已标", "Labelled")} value={sc.done} unit={`/ ${sc.total}`} />
        <Readout label={t("标对", "Correct")} value={sc.right} unit={`/ ${sc.total}`} tone={sc.right === sc.total ? "success" : undefined} />
        <Button size="sm" variant="ghost" className="ml-auto" onClick={() => c.clearLabels()}>
          <Eraser />
          {t("全部清除", "Clear all")}
        </Button>
      </div>
      {last && (
        <Hint tone={right ? undefined : "warning"}>
          {right ? t("对。", "Right. ") : t(`不是${ROLE_LABEL[s.labels[last]!]}。`, `Not a ${ROLE_LABEL[s.labels[last]!].toLowerCase()}. `)}
          {KIND_TEXT[kindOf(last)]}
        </Hint>
      )}
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => c.resetView()}>
        <LocateFixed />
        {t("回到原视角", "Back to the original view")}
      </Button>
    </>
  )
}

function GridControls({ s, c }: Ctx) {
  return (
    <>
      <DisplaySwitch s={s} c={c} />
      <div className="mt-2 flex items-center gap-3">
        <span className="text-small font-medium">{t("A 的控制点", "A's control points")}</span>
        <Segmented
          size="sm"
          aria-label={t("A 的控制点", "A's control points")}
          value={s.aGrid}
          onValueChange={(g: AGrid) => c.setAGrid(g)}
          options={(["sparse", "base", "dense"] as AGrid[]).map((g) => ({ value: g, label: GRID_LABEL(g) }))}
        />
      </div>
      {aTooSparse(s) && (
        <Hint tone="warning">
          {t(
            "失败：控制点只有 5 × 8，网格的间距比边缘的圆滚还宽，急弯根本做不出来。剪裁边忽高忽低，条纹连顶面中间都乱了。切到着色看剪裁边。",
            "Failed: with only 5 × 8 control points, the net's spacing is wider than the roll over the edge, so the sharp turn can't be made at all. The trim edge wobbles up and down, and the stripes tangle even in the middle of the top. Switch to shaded and look at the trim edge.",
          )}
        </Hint>
      )}
      {s.aGrid === "dense" && (
        <Hint>
          {t(
            "边缘跟得紧了一些，可网只能整张加密：平缓的顶面也从 9 × 15 个点变成了 17 × 29 个，改形时要一起照顾；剪裁边上的条纹照样折断。切到等参线看看。",
            "The edge follows more closely, but the net can only get denser all over: the gentle top went from 9 × 15 points to 17 × 29 too, and every one of them has to be looked after when you reshape it; the stripes still break at the trim edge. Switch to isoparms and see.",
          )}
        </Hint>
      )}
    </>
  )
}

function SplitControls({ s, c }: Ctx) {
  const n = { form: 17, chop: chopPatches({ h0: s.h0, ts: s.ts }) }
  const len = seamLength(s)
  const chopped = s.split === "chop"
  return (
    <>
      <div className="mt-2 flex items-center gap-3">
        <span className="text-small font-medium">{t("分法", "Split")}</span>
        <Segmented
          size="sm"
          aria-label={t("分法", "Split")}
          value={s.split}
          onValueChange={(v: Split) => c.setSplit(v)}
          options={[
            { value: "form", label: t("按造型分", "Along the form") },
            { value: "chop", label: t("切成小块", "Chopped up") },
          ]}
        />
      </div>
      <div className="mt-3 rounded-md bg-sunken px-3 py-2">
        <Readout label={t("面片", "Patches")} value={n[s.split]} tone={chopped ? "warning" : undefined} />
        <Readout label={t("接缝总长", "Seams in all")} value={Math.round((chopped ? len.chop : len.form) / 10) * 10} unit="mm" tone={chopped ? "warning" : undefined} />
      </div>
      {chopped && (
        <Hint tone="warning">
          {t(
            `失败：同一个形状切成了 ${n.chop} 块，接缝从约 ${Math.round(len.form / 10) * 10} mm 变成约 ${Math.round(len.chop / 10) * 10} mm。每条接缝都要做到 G2 再验收；切在过渡带中间的那几条正压在高光上，连续性稍差就一眼看出来。一件事分给了几张面，也就没有哪一张单独管体量了。`,
            `Failed: the same shape cut into ${n.chop} pieces, with about ${Math.round(len.chop / 10) * 10} mm of seams instead of ${Math.round(len.form / 10) * 10}. Every seam has to be brought to G2 and checked; the ones cut along the middle of the transitions lie right on the highlights, where any lapse in continuity shows at a glance. One job is now shared by several patches, and none of them sets the volume on its own.`,
          )}
        </Hint>
      )}
    </>
  )
}

function OrderControls({ s, c }: Ctx) {
  const f = fitCheck({ h0: s.h0, ts: s.ts })
  return (
    <>
      <div className="mt-2 flex items-center gap-3">
        <span className="text-small font-medium">{t("搭到", "Built to")}</span>
        <Segmented
          size="sm"
          aria-label={t("搭到", "Built to")}
          value={String(s.layer)}
          onValueChange={(v) => c.setLayer(Number(v))}
          options={byLocale(["1 主面", "2 过渡面", "3 角片"], ["1 Primaries", "2 Transitions", "3 Corners"]).map((l, i) => ({ value: String(i + 1), label: l }))}
        />
      </div>
      <ParamSlider
        className="mt-2 px-0"
        label={t("顶面高度", "Top height")}
        value={s.h0}
        min={20}
        max={44}
        step={0.5}
        onChange={(v) => c.setH0(v)}
        hint={t("顶面一改，过渡和角片都按新的顶面重建。", "Change the top, and the transitions and corners rebuild against it.")}
      />
      {f.low && (
        <Hint tone="warning">
          {t(
            `失败：顶面低到 ${s.h0} mm，最矮的那个角上，侧面已经放不下过渡带，过渡伸到了地面以下（红线）。主面还在，坏的只是从它上面长出来的过渡和角片；把顶面抬回去，它们照常重建。`,
            `Failed: with the top down at ${s.h0} mm, the side wall at the lowest corner has no room left for the transition, which runs into the ground (the red line). The primaries are still there; only what grows out of them, the transitions and corners, fails. Raise the top again and they rebuild as before.`,
          )}
        </Hint>
      )}
    </>
  )
}

function TransitionControls({ s, c }: Ctx) {
  const f = fitCheck({ h0: s.h0, ts: s.ts })
  const r = Math.round(CORNER_RADIUS)
  return (
    <>
      <DisplaySwitch s={s} c={c} />
      <ParamSlider
        className="mt-2 px-0"
        label={t("过渡宽度", "Transition width")}
        value={s.ts}
        min={5}
        max={20}
        step={0.5}
        onChange={(v) => c.setTs(v)}
        hint={t(`从尖边往顶面、侧面各退多远。平面转角最紧处的半径约 ${r} mm。`, `How far the transition reaches from the sharp edge onto the top and the side. The plan corners are about ${r} mm in radius at their tightest.`)}
      />
      {f.fold && (
        <Hint tone="warning">
          {t(
            `失败：过渡带在顶面上往里收了约 ${Math.round(f.inset)} mm，比平面转角的半径（约 ${r} mm）还大。往里收的距离一超过转角半径，这条边界在角上就折出尖角、自己交叉（红线），角上的过渡面跟着折叠，建不出来。把过渡收窄，或者把平面的转角做得更圆。`,
            `Failed: the transition reaches about ${Math.round(f.inset)} mm in from the edge on the top, more than the plan corners' radius (about ${r} mm). Once the inset is larger than the corner's radius, its line on the top turns into a sharp point and crosses itself at each corner (the red line), and the corner transitions fold with it and can't be built. Narrow the transitions, or make the plan corners rounder.`,
          )}
        </Hint>
      )}
    </>
  )
}

const STEPS: StepDef<PatchState, PatchScene>[] = [
  {
    title: t("同一只鼠标，两种布面", "One mouse, two patch layouts"),
    label: t("布面", "Layout"),
    say: t(
      "同一只鼠标，两种布面。左边 A 用一张大面包住顶面和边缘，再用侧壁硬剪出轮廓。右边 B 先定几张大而简单的主面，再用过渡面把它们接起来。细线是等参线：A 的被剪裁边随意切断，B 的顺着造型走。",
      "One mouse, two patch layouts. On the left, A wraps the top and the edge in one big surface, and the side wall trims the outline out of it. On the right, B first sets a few large, simple primaries, then joins them with transitions. The thin lines are isoparms: A's are cut off at random by the trim edge, B's follow the form.",
    ),
    // 「细线是等参线」 at about 70%.
    show: ({ c, at }) => at(0.68, () => c.showDisplay("iso")),
    params: (ctx) => <DisplaySwitch {...ctx} only={["shade", "iso"]} />,
    body: byLocale(
      <>
        <p>等参线是曲面内部 u、v 两个方向的参数线，看得出一张面的控制点怎么排。等参线顺着造型走，说明每张面只管一段形状。</p>
        <p>A 的等参线是一张规则的网，被剪裁边横着切断，和造型没有关系。这样的面后面很难改：沿剪裁边倒圆角、再接别的面，都得去迁就一条随意的边。</p>
      </>,
      <>
        <p>Isoparms are the parameter lines running through a surface in its u and v directions; they show how its control points are laid out. When they follow the form, each patch is looking after one stretch of the shape.</p>
        <p>
          A&apos;s isoparms are one regular net cut across by the trim edge, with nothing to do with the form. A surface like that is hard to change later: a fillet along the trim edge, or the next
          surface joined to it, has to make do with an arbitrary edge.
        </p>
      </>,
    ),
    task: { label: t("想自己试：转动视图，比较两边的等参线", "If you like: orbit the view and compare the isoparms of the two"), done: (s) => s.orbited },
  },
  {
    title: t("斑马纹：谁更顺", "Zebra stripes: which is smoother?"),
    label: t("斑马纹", "Zebra"),
    say: t(
      "换成斑马纹看反光。B 的条纹在主面上平稳，经过过渡面时顺滑地转弯。A 只有一张面，要兼顾平缓的顶面和急转的边缘，控制点不够用，条纹就扭动、疏密不匀，到剪裁边又突然折断。",
      "Switch to zebra stripes and look at the reflections. On B the stripes run steadily over the primaries and turn smoothly across the transitions. A is a single surface that must be both the gentle top and the sharp turn at the edge; short of control points, its stripes wriggle and bunch up, then break off at the trim edge.",
    ),
    show: ({ c, at }) => at(0.06, () => c.showDisplay("zebra")),
    params: (ctx) => <GridControls {...ctx} />,
    body: byLocale(
      <>
        <p>斑马纹是一排平行灯管在曲面上的反光。条纹平稳、宽窄渐变，说明曲率变化平缓；条纹扭动、忽密忽疏，说明那里的曲率在起伏。</p>
        <p>一张面的控制点是一张规则的网，不能只在边缘加密：要在边缘加，整张面都得加。平缓的顶面多了用不上的点，改形时就容易起伏。</p>
      </>,
      <>
        <p>Zebra stripes are the reflection of a row of parallel strip lights. Steady stripes that widen and narrow gradually mean the curvature changes gently; stripes that wriggle and bunch mean it ripples there.</p>
        <p>
          A surface&apos;s control points form one regular net, and you can&apos;t add them only at the edge: add them there and you add them everywhere. The gentle top gets points it doesn&apos;t
          need, and starts to ripple when you reshape it.
        </p>
      </>,
    ),
    task: { label: t("想自己试：在着色和斑马纹之间切换，转着看两边", "If you like: switch between shaded and zebra, and orbit to compare the two"), done: (s) => s.zebraSeen },
    extra: (ctx) => (
      <Predict
        question={t("A 用一张面包住顶面和边缘。它的斑马纹在边缘附近会怎样？", "A wraps the top and the edge in one surface. What will its zebra stripes do near the edge?")}
        options={byLocale(
          ["和 B 一样顺", "条纹扭动、疏密不匀，到剪裁边就断", "整张面都是平行的直条纹"],
          ["Just as smooth as B", "They wriggle and bunch up, then break at the trim edge", "Straight, parallel stripes over the whole surface"],
        )}
        answer={1}
        explain={t(
          "一张面的控制点是一张规则的网，不能只在边缘加密。顶面嫌多、边缘不够，急转的地方曲率起伏，反光就扭了。",
          "A surface's control points form one regular net; you can't add them only at the edge. Too many for the top and too few for the edge, so the curvature ripples where the surface turns sharply and the reflections wriggle.",
        )}
        onReveal={() => ctx.c.setDisplay("zebra")}
      />
    ),
  },
  {
    title: t("给面分层", "Sort the patches into layers"),
    label: t("分层", "Layers"),
    say: t(
      "把 B 的面分成三层。主面最大、最缓，定下体量。过渡面是把主面接起来的带子。最小的一层是圆角和角片，四个角上三条过渡在这里汇合。每张面只干一件事。",
      "Sort B's patches into three layers. The primaries are the largest and gentlest, and set the volume. The transitions are the bands that join them. The smallest layer is fillets and corner patches, where three transitions meet at each corner. Each patch does one job.",
    ),
    // 「主面」 a sixth in, 「过渡面」 at about a third, 「最小的一层」 at about half.
    show: ({ c, at }) => {
      at(0.14, () => c.revealTo(1))
      at(0.32, () => c.revealTo(2))
      at(0.5, () => c.revealTo(3))
    },
    params: (ctx) => (
      <>
        <Legend />
        <SplitControls {...ctx} />
      </>
    ),
    body: byLocale(
      <>
        <p>分辨的办法是看它靠谁定形。主面自己定形：大、简单、控制点少。过渡面的两条长边贴着两张主面，形状由它们决定。角片四周都是别的面，最后才做，和圆角同一层。</p>
        <p>按造型分出来的边界，就是造型换性格的地方：从平缓的主面转进过渡带。随手切成小块，边界和造型无关，接缝却一条都不会少。</p>
      </>,
      <>
        <p>
          To tell them apart, look at what shapes each one. A primary shapes itself: large, simple, few control points. A transition&apos;s two long edges lie along two primaries, which decide its
          shape. A corner patch has other surfaces all round it, is made last, and sits in the same layer as fillets.
        </p>
        <p>Boundaries that follow the form are where the form changes character, from a gentle primary into a transition. Chop it up at random and the boundaries mean nothing, but every seam still has to be made.</p>
      </>,
    ),
    task: {
      label: t("想自己试：点「全部清除」，选一个层级再点面片，把 17 块都标一遍（左右对称的两块一起标）", "If you like: click “Clear all”, pick a layer and click patches until all 17 are labelled (mirror-image pairs go together)"),
      done: (s) => PatchScene.score(s).right === PatchScene.score(s).total,
    },
    extra: (ctx) => <Labelling {...ctx} />,
  },
  {
    title: t("先主面，后过渡，最后圆角", "Primaries first, then transitions, fillets last"),
    label: t("建模顺序", "Build order"),
    say: t(
      "按层搭一遍。第一层只有主面，做得比最终大，互相交出尖边。第二层用过渡面接起来，同时把主面剪回去。第三层补上角片。主面一改，后面各层跟着重建。",
      "Build it layer by layer. Layer one is the primaries alone, made larger than they end up, meeting at sharp edges. Layer two joins them with transitions and trims the primaries back. Layer three fills in the corners. Change a primary, and every later layer rebuilds with it.",
    ),
    // 「第二层」 at about 40%, 「第三层」 at about two thirds, 「主面一改」 at about 80%.
    show: ({ c, at }) => {
      at(0.38, () => c.showLayer(2))
      at(0.65, () => c.showLayer(3))
      at(0.77, () => c.h0To(33))
    },
    params: (ctx) => <OrderControls {...ctx} />,
    body: byLocale(
      <>
        <p>主面先做、尽量简单：它是后面所有面的输入。控制点少、形状单纯，改起来快，高光也好控制；复杂的主面会把问题传给每一张过渡面。</p>
        <p>圆角放最后：它依赖所有的面，放最后改起来代价最小，做不出来也只坏它自己。</p>
      </>,
      <>
        <p>
          Primaries come first and stay as simple as possible: they are the input to every surface after them. With few control points and a plain shape they are quick to change and their
          highlights are easy to control; a complicated primary passes its problems on to every transition.
        </p>
        <p>Fillets go last: they depend on every other surface, so last is where changes cost least, and if one fails only the fillet breaks.</p>
      </>,
    ),
    task: { label: t("想自己试：一层一层点过去，再改一次顶面高度", "If you like: step through the three layers, then change the top height"), done: (s) => s.steppedAll && s.h0Changed },
  },
  {
    title: t("过渡面定气质", "Transitions set the character"),
    label: t("过渡面", "Transitions"),
    say: t(
      "主面定体量，过渡面定气质。过渡带宽，边缘看着软、圆润；窄，就利落、紧绷。但它不能宽过平面转角的半径，否则角上的面会自己折叠。在这个范围里，条纹始终连着，因为过渡面和两边都是 G2。",
      "Primaries set the volume; transitions set the character. A wide transition makes the edge look soft and full; a narrow one, crisp and taut. But it can't be wider than the plan corners' radius, or the surface folds over at the corners. Within that range the stripes stay connected, because the transitions are G2 to both sides.",
    ),
    // 「宽」 a seventh in, 「窄」 at about 30%, 「不能宽过」 at about 40%, 「在这个范围里」 at about two thirds.
    show: ({ c, at }) => {
      at(0.13, () => c.tsTo(13, 900))
      at(0.28, () => c.tsTo(6, 900))
      at(0.4, () => c.tsTo(17, 900))
      at(0.66, () => c.tsTo(11, 900))
    },
    params: (ctx) => <TransitionControls {...ctx} />,
    body: byLocale(
      <>
        <p>分面线放在曲率变化的地方，顺着造型走，别横穿最显眼的高光：边界正是造型换性格的地方，每张面只做一件事；横穿高光的边界，连续性稍差就一眼看出来。</p>
        <p>
          过渡宽度有上限。过渡带落在顶面上的那条线，是平面轮廓往里收一段距离；收的距离一超过转角的半径，这条线就在角上折出尖角、自己交叉。圆角半径大过相邻转角的半径就做不出来，是同一个道理。
        </p>
      </>,
      <>
        <p>
          Put patch boundaries where the curvature changes, running with the form, and keep them off the most visible highlights: a boundary is where the form changes character, so each patch does one
          job; one that cuts across a highlight shows any lapse in continuity at a glance.
        </p>
        <p>
          Transition width has a limit. Where the transition lands on the top is the plan outline offset inwards; once the offset is larger than a corner&apos;s radius, that line comes to a point and
          crosses itself there. It&apos;s the same reason a fillet larger than the radius of the corner next to it can&apos;t be built.
        </p>
      </>,
    ),
    task: { label: t("想自己试：在斑马纹下拖动过渡宽度，看条纹在边缘怎么转弯", "If you like: drag the transition width with zebra stripes on, and watch how the stripes turn at the edge"), done: (s) => s.tsChanged },
    note: t(
      "Rhino 用 BlendSrf（选曲率连续）做过渡面；SOLIDWORKS 常用「边界曲面」，或带「曲率连续」选项的圆角。命令各家不同，层级的思路一样。",
      "In Rhino, BlendSrf (set to curvature continuity) makes transitions; in SOLIDWORKS you'd typically use a Boundary Surface, or a fillet with the Curvature continuous option. The commands differ from package to package; the layered approach is the same.",
    ),
    noteTitle: t("各软件做法", "In each package"),
  },
]

/** 思路卡: the build order, how to ask an agent for this shell, what to check in what comes back (the old quiz's misreadings). */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定主面：一张平缓拱起的顶面和四个侧面，大而简单，先做得比最终大，互相交出尖边",
      "再做过渡面：相邻侧面之间的竖向转角，顶面和侧面之间的一圈过渡带，两边都 G2，同时把主面剪回去",
      "最后做角片：四个角上三条过渡汇合的地方，靠周围的面定形",
      "分面线放在曲率变化的地方，顺着造型走；不切在过渡带中间，也不切成一堆小块",
      "用等参线和斑马纹验收，再改一次顶面高度和过渡宽度，看能不能跟着重建",
    ],
    prompt:
      "做一个鼠标外壳的外观曲面：长约 114 mm、宽约 62 mm，顶面最高约 38 mm；底面在上视基准面（XY）上，Z 朝上，长度沿 Y，关于 YZ 平面左右对称。按层级分面，不要用一张大面包住顶面和边缘再用侧壁硬剪。第 1 层主面：一张平缓拱起的顶面，四个向内倾约 6° 的侧面；主面先做得比最终大，互相交出尖边。第 2 层过渡面：相邻侧面之间的竖向转角做成曲率连续的过渡，最紧处半径约 17 mm；顶面和侧面之间一圈过渡带，从尖边往顶面、侧面各退约 11 mm，和两边都做到 G2，同时把主面剪回去；过渡宽度要小于平面转角的半径。第 3 层：四个角上三条过渡汇合的角片，最后做。分面线放在曲率变化的地方，不要切在过渡带中间，也不要把面切成一堆小块。顶面高度和过渡宽度做成参数。做完给我看等参线和斑马纹，报告一共几张面、每条接缝的连续性。",
    check: [
      "数一数面片和层级：主面几张、过渡几条、角片几块；顶面和边缘是不是被一张大面包住，再用侧壁硬剪出来的",
      "看等参线：顺着造型走才对；被剪裁边随意切断的，面的结构和造型无关，后面倒圆角、改形都难",
      "斑马纹转着看：主面上条纹平稳、宽窄渐变，经过过渡面顺滑转弯；扭动、疏密不匀、在边上折断的地方要改",
      "分面线在哪：要在曲率变化处、顺着造型走；切在过渡带中间、横穿高光，或切成一堆小块的，要重分",
      "主面是不是简单：控制点少、形状单纯；复杂的主面会把问题传给每一张过渡面",
      "改一次参数：顶面高度、过渡宽度变一变，过渡和角片能不能跟着重建；过渡宽过转角半径、顶面压得太低，都会建不出来",
    ],
  },
  {
    order: [
      "Primaries first: a gently domed top and four sides, large and simple, made larger than they end up and meeting at sharp edges",
      "Then the transitions: the vertical corners between neighbouring sides and a band all round between top and sides, G2 to both, trimming the primaries back",
      "Corner patches last: where three transitions meet at each corner, shaped by the surfaces round them",
      "Put boundaries where the curvature changes, running with the form; not along the middle of a transition, and not chopped into small pieces",
      "Check with isoparms and zebra stripes, then change the top height and transition width once and see that everything rebuilds",
    ],
    prompt:
      "Make the outer surfaces of a mouse shell: about 114 mm long and 62 mm wide, with the top at most about 38 mm high; the bottom on the Top plane (XY), Z up, the length along Y, symmetric about the YZ plane. Build it in layers of patches; don't wrap the top and the edge in one big surface and trim it hard with the side wall. Layer 1, primaries: a gently domed top and four sides leaning in by about 6°, made larger than they end up so they meet at sharp edges. Layer 2, transitions: the vertical corners between neighbouring sides as curvature-continuous blends, about 17 mm in radius at their tightest; and a band all round between the top and the sides, reaching about 11 mm from the sharp edge onto each, G2 to both, trimming the primaries back. Keep the transition width below the plan corners' radius. Layer 3: the corner patches where three transitions meet, made last. Put patch boundaries where the curvature changes; don't cut along the middle of a transition, and don't chop the surfaces into small pieces. Make the top height and the transition width parameters. When you're done, show me the isoparms and zebra stripes, and report how many patches there are and the continuity of every seam.",
    check: [
      "Count the patches and layers: how many primaries, transitions and corner patches. Are the top and the edge one big surface, trimmed by the side wall?",
      "Look at the isoparms: they should follow the form. Ones cut off at random by a trim edge mean the surface's structure ignores the form, and fillets and changes will be hard",
      "Orbit under zebra stripes: steady stripes over the primaries, widening gradually, turning smoothly across the transitions. Fix wherever they wriggle, bunch or break at an edge",
      "Where are the boundaries? Where the curvature changes, running with the form. Ones along the middle of a transition, across a highlight, or a surface chopped into small pieces need splitting again",
      "Are the primaries simple: few control points, a plain shape? A complicated primary passes its problems on to every transition",
      "Change a parameter: move the top height and transition width. Do the transitions and corners rebuild? Transitions wider than the corner radius, or a top pushed too low, will fail",
    ],
  },
)

const lesson: LessonDef<PatchState, PatchScene> = {
  id: "patch-layout",
  codes: ["5.4.1"],
  title: t("分面/布面：主面、过渡面、圆角面的层级", "Patch layout: primary, transition and fillet surfaces"),
  create: (v, emit) => new PatchScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "先用少量大而简单的主面定体量，再做过渡面，最后做圆角和角片",
      "每张面只干一件事：等参线顺着造型走，斑马纹才好控制",
      "一张面包打天下，边缘急弯和硬剪裁会让高光扭动，也很难再改",
    ],
    [
      "Set the volume with a few large, simple primaries, then add transitions, and fillets and corner patches last",
      "Give each patch one job: when the isoparms follow the form, the zebra stripes are easy to control",
      "One surface for everything, with a sharp turn at the edge and a hard trim, gives wriggling highlights and is hard to change later",
    ],
  ),
  next: {
    to: "/learn/lesson/singularities",
    label: t("四边面、奇点与收敛点", "Four-sided patches, poles and singular points"),
    text: t("角片和圆顶为什么要尽量做成四边面，收敛到一点会出什么问题。", "Why corner patches and domes should be four-sided wherever possible, and what goes wrong when a surface collapses to a point."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>
        <Eye />
        {DISPLAY_LABEL[s.display]}
      </SceneChip>
      {s.step === 2 && PatchScene.score(s).done > 0 && (
        <SceneChip tone="primary">
          {t("标对", "Correct")} {PatchScene.score(s).right} / {PatchScene.score(s).total}
        </SceneChip>
      )}
      {s.step === 3 && <SceneChip tone="primary">{t(`第 ${s.layer} 层`, `Layer ${s.layer}`)}</SceneChip>}
    </div>
  ),
}

export default lesson
