import { Eye, Link2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { LEVEL_ROWS, SurfaceMatchingScene, masterWrong, slaveRows, squeezed, type Level, type MatchState, type Pick } from "./surface-matching.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

/**
 * 5.2.2 「曲面连续性与匹配」: the rows that carry G0 / G1 / G2 → zebra stripes → a moved point breaks the
 * seam → matching reshapes B → which face is the master. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md): each step acts out its match, the level, the moved point,
 * B's degree and the master can be turned, and each one's way of going wrong is drawn: a gap or a crease
 * short of G1, offset stripes, a seam broken by a moved point, a degree-3 B rewritten all over by a G2
 * match, the top face rewritten when B is the master.
 *
 * The numbers in `say` and the panel (a 5.4 mm gap, 6° at G0, 3.5 mm against 1.6 mm far from the seam)
 * come from the patches in surface-matching.scene.ts and are read live where they are shown.
 */
type Ctx = StepCtx<MatchState, SurfaceMatchingScene>

const LEVEL_LABEL: Record<Level, string> = {
  none: t("未匹配", "Unmatched"),
  G0: t("G0 位置", "G0 position"),
  G1: t("G1 相切", "G1 tangent"),
  G2: t("G2 曲率", "G2 curvature"),
}

function LevelSwitch({ s, c, withNone = true }: Ctx & { withNone?: boolean }) {
  const all: Level[] = withNone ? ["none", "G0", "G1", "G2"] : ["G0", "G1", "G2"]
  return (
    <div className="mt-2 flex items-center gap-3">
      <span className="text-small font-medium">{t("匹配到", "Match to")}</span>
      <Segmented size="sm" aria-label={t("匹配到", "Match to")} value={s.level} onValueChange={(l: Level) => c.setLevel(l)} options={all.map((l) => ({ value: l, label: l === "none" ? LEVEL_LABEL.none : l }))} />
    </div>
  )
}

function ChangeScale() {
  return (
    <div className="mt-3">
      <div className="h-2 rounded-xs bg-linear-to-r from-scene-good via-scene-modified to-axis-x" />
      <div className="mt-1 flex justify-between text-caption text-muted-foreground">
        <span>{t("没动", "Unchanged")}</span>
        <span>{t("变了 6 mm 以上", "Moved 6 mm or more")}</span>
      </div>
    </div>
  )
}

function SeamReadouts({ s }: { s: MatchState }) {
  const r = s.report
  const rad = (k: number) => (Math.abs(k) < 1e-5 ? "∞" : Math.round(1 / Math.abs(k)).toString())
  return (
    <div className="mt-3 space-y-1 rounded-md bg-sunken px-3 py-2">
      <div>
        <Readout label={t("缝隙", "Gap")} value={r.gap < 0.005 ? "0" : r.gap.toFixed(2)} unit="mm" tone={r.gap < 0.02 ? "success" : "warning"} />
        <Readout label={t("法向夹角", "Normal angle")} value={r.angle < 0.05 ? "0" : r.angle.toFixed(1)} unit="°" tone={r.angle < 0.1 ? "success" : "warning"} />
      </div>
      <div>
        <Readout label={t("横跨接缝的曲率半径 A / B", "Radius across the seam, A / B")} value={`${rad(r.kA)} / ${rad(r.kB)}`} unit="mm" tone={r.level === "G2" ? "success" : undefined} />
      </div>
    </div>
  )
}

/** What the seam's level means, under the readouts (steps 0 and 1). */
function SeamHint({ s }: { s: MatchState }) {
  const r = s.report
  if (r.level === "none")
    return (
      <Hint tone="warning">
        {t(
          `没接上：B 的边离 A 还有 ${r.gap.toFixed(1)} mm。位置都不连续，缝合不成一个实体。`,
          `Not touching: B's edge is still ${r.gap.toFixed(1)} mm from A. Not even position is continuous, so the two can't be joined into one solid.`,
        )}
      </Hint>
    )
  if (r.level === "G0")
    return (
      <Hint tone="warning">
        {s.zebra
          ? t(
              `只到 G0：两面的法向在接缝处差 ${r.angle.toFixed(0)}°，反光跟着跳，条纹就错开了。`,
              `Only G0: the normals differ by ${r.angle.toFixed(0)}° at the seam, the reflection jumps with them, and the stripes are offset.`,
            )
          : t(
              `只到 G0：两面接上了，但法向在接缝处差 ${r.angle.toFixed(0)}°，那里是一道折痕。B 的第 1 排还没和 A 对齐。`,
              `Only G0: the faces touch, but their normals differ by ${r.angle.toFixed(0)}° at the seam, which is a crease. B's row 1 isn't lined up with A yet.`,
            )}
      </Hint>
    )
  if (r.level === "G1")
    return (
      <Hint>
        {s.zebra
          ? t("G1：法向连上了，曲率没连上，条纹在接缝处突然拐弯。", "G1: the normals meet but the curvature doesn't, so the stripes turn a corner at the seam.")
          : t("G1：切平面相同，但两侧横跨接缝的曲率半径不一样，反光在这里会拐个弯。", "G1: the tangent planes agree, but the radius across the seam differs on each side, and reflections turn a corner there.")}
      </Hint>
    )
  return null
}

function PullControls({ s, c }: Ctx) {
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <span className="text-small font-medium">{t("动哪个点", "Move")}</span>
        <Segmented
          size="sm"
          aria-label={t("动哪个点", "Move")}
          value={s.pick}
          onValueChange={(p: Pick) => c.setPick(p)}
          options={[
            { value: "A", label: t("A 倒数第 2 排", "A, 2nd-to-last") },
            { value: "B1", label: t("B 第 1 排", "B, row 1") },
            { value: "B2", label: t("B 第 2 排", "B, row 2") },
          ]}
        />
      </div>
      <ParamSlider className="px-0" label={t("上下移动", "Up or down")} value={Math.round(s.pull)} min={-15} max={15} onChange={(v) => c.setPull(v)} />
      <SeamReadouts s={s} />
      {s.broken && (
        <Hint tone="warning">
          {s.report.level === "G1"
            ? t(
                "接缝断到 G1：动的是只管曲率的 B 第 2 排，位置和相切都还在，曲率断了。",
                "The seam is down to G1: the point moved is in B's row 2, which only carries curvature, so position and tangency hold and curvature breaks.",
              )
            : t(
                `接缝断到 G0：动的是管相切的一排（B 的第 1 排，或 A 的倒数第 2 排），两面的法向差了 ${s.report.angle.toFixed(1)}°。重新匹配，B 照着现在的 A 重摆。`,
                `The seam is down to G0: the point moved is in a row that carries tangency (B's row 1, or A's second-to-last row), and the normals are ${s.report.angle.toFixed(1)}° apart. Match again, and B is placed to suit A as it is now.`,
              )}
        </Hint>
      )}
      <Button size="sm" variant="secondary" className="mt-1" onClick={() => c.rematch()}>
        <Link2 />
        {t("重新匹配", "Match again")}
      </Button>
    </div>
  )
}

function DegreeControls({ s, c }: Ctx) {
  const rows = slaveRows(s)
  const used = LEVEL_ROWS[s.level]
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <span className="text-small font-medium">{t("B 的阶数", "B's degree")}</span>
        <Segmented
          size="sm"
          aria-label={t("B 的阶数", "B's degree")}
          value={String(s.degree)}
          onValueChange={(v) => c.setDegree(Number(v) as 3 | 5)}
          options={[
            { value: "3", label: t("3 阶 · 4 排", "Degree 3 · 4 rows") },
            { value: "5", label: t("5 阶 · 6 排", "Degree 5 · 6 rows") },
          ]}
        />
      </div>
      <LevelSwitch s={s} c={c} withNone={false} />
      <ChangeScale />
      <div className="rounded-md bg-sunken px-3 py-2">
        <Readout label={t("匹配占用的控制点", "Control points the match takes")} value={`${used * 4} / ${rows * 4}`} />
        <Readout label={t("远离接缝那一半最多变了", "Far half moved by up to")} value={s.farChange.toFixed(1)} unit="mm" tone={squeezed(s) ? "warning" : undefined} />
      </div>
      {squeezed(s) && (
        <Hint tone="warning">
          {t(
            `B 只剩 ${rows - used} 排是自己的：远离接缝的那一半也变了 ${s.farChange.toFixed(1)} mm，原来的形状被挤到了最后一段。升到 5 阶，或在接缝附近加结构线。`,
            `B keeps only ${rows - used} row of its own: even its half away from the seam moved ${s.farChange.toFixed(1)} mm, and its own shape is squeezed into the last span. Raise it to degree 5, or add isoparms near the seam.`,
          )}
        </Hint>
      )}
    </div>
  )
}

function MasterControls({ s, c }: Ctx) {
  return (
    <div className="mt-2 space-y-2">
      <div className="flex items-center gap-3">
        <span className="text-small font-medium">{t("主面", "Master")}</span>
        <Segmented
          size="sm"
          aria-label={t("主面", "Master")}
          value={s.master}
          onValueChange={(m) => c.setMaster(m as "A" | "B")}
          options={[
            { value: "A", label: t("A 顶面", "A, top face") },
            { value: "B", label: t("B 过渡面", "B, transition") },
          ]}
        />
      </div>
      <ChangeScale />
      <div className="rounded-md bg-sunken px-3 py-2">
        <Readout label={s.master === "A" ? t("B 最多变了", "B moved by up to") : t("A 最多变了", "A moved by up to")} value={s.change.toFixed(1)} unit="mm" tone={masterWrong(s) ? "warning" : undefined} />
      </div>
      {masterWrong(s) && (
        <Hint tone="warning">
          {t(
            "顶面 A 靠接缝的三排都被改了：它的高光变了，和 A 相接的其他面也要跟着重新匹配。",
            "The three rows of top face A nearest the seam were rewritten: its highlights changed, and every other face joined to A must be matched again.",
          )}
        </Hint>
      )}
    </div>
  )
}

const STEPS: StepDef<MatchState, SurfaceMatchingScene>[] = [
  {
    title: t("一排控制点管一阶", "One row of control points per order"),
    label: t("连续性", "Continuity"),
    say: t(
      "顶面 A 和往下转折的 B 之间，有一条接缝。匹配只改 B，从接缝往外一排一排地摆。第 0 排贴到 A 的边上，是 G0，可接缝处还有折痕。第 1 排和 A 的最后两排连成直线，是 G1。第 2 排再顺着 A 的弯曲摆好，是 G2。",
      "Top face A and face B, which turns down from it, meet at a seam. Matching changes only B, placing its rows one at a time from the seam outward. Row 0 goes onto A's edge: that's G0, yet the seam still shows a crease. Row 1 lines up with A's last two rows: G1. Row 2 then follows how A bends: G2.",
    ),
    // 「第 0 排」 about a third in, 「第 1 排」 at 60%, 「第 2 排」 at 80%.
    show: ({ c, at }) => {
      at(0.35, () => c.levelTo("G0"))
      at(0.58, () => c.levelTo("G1"))
      at(0.79, () => c.levelTo("G2"))
    },
    params: (ctx) => (
      <>
        <LevelSwitch {...ctx} />
        <SeamReadouts s={ctx.s} />
        <SeamHint s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>为什么一排管一阶：曲面在边上的位置只由边上那一排控制点决定；横跨这条边的切向，由前两排决定；曲率由前三排决定。所以每升一阶，就多用掉一排。</p>
        <p>G1 只要第 1 排和 A 的最后两排在一条直线上，间距可以不同。G2 还要第 2 排跟上 A 的弯曲，读数上就是两侧横跨接缝的曲率半径相同。</p>
      </>,
      <>
        <p>
          Why one row per order: where a surface&apos;s edge lies depends only on the row of control points on that edge; its tangent across the edge, on the first two rows; its curvature, on the first
          three. So each order up uses one more row.
        </p>
        <p>
          G1 only needs row 1 in line with A&apos;s last two rows; the spacing can differ. G2 also needs row 2 to follow how A bends, which in the readouts means the radius across the seam is the
          same on both sides.
        </p>
      </>,
    ),
    task: {
      label: t("想自己试：依次切到 G0、G1、G2，看哪一排在动", "If you like: switch to G0, G1 and G2 in turn and watch which row moves"),
      done: (s) => (["G0", "G1", "G2"] as Level[]).every((l) => s.seen.includes(l)),
    },
    extra: ({ c }) => (
      <Predict
        question={t("从 G1 改成 G2，B 的哪些控制点会动？", "Going from G1 to G2, which of B's control points move?")}
        options={byLocale(["B 的全部控制点", "只有第 2 排", "第 0 到第 2 排都要重新摆"], ["All of B's control points", "Only row 2", "Rows 0 to 2 all get placed again"])}
        answer={1}
        explain={t(
          "第 0、1 排已经满足位置和相切，G2 只再管一排：第 2 排。每升一阶，就多用掉一排控制点。",
          "Rows 0 and 1 already give position and tangency, so G2 takes over just one more row: row 2. Each order up uses one more row of control points.",
        )}
        onReveal={() => c.g1ToG2()}
      />
    ),
    note: t(
      "Rhino 用「匹配」MatchSrf，连续性选位置、正切或曲率；「混接曲面」BlendSrf 则在两面之间另建一块过渡面。SOLIDWORKS 的边界曲面、填充曲面在边线上设相切或曲率条件；Fusion 的面片可选 G0 / G1 / G2。",
      "Rhino uses MatchSrf, with Position, Tangency or Curvature continuity; BlendSrf instead builds a new transition surface between the two. SOLIDWORKS sets tangent or curvature conditions on the edges of a Boundary or Filled Surface; Fusion's Patch offers G0 / G1 / G2.",
    ),
    noteTitle: t("各软件叫法", "What each package calls it"),
  },
  {
    title: t("用斑马纹验收接缝", "Check the seam with zebra stripes"),
    label: t("斑马纹", "Zebra"),
    say: t(
      "控制点摆对了，还要用反光验收。斑马纹下，G0 的条纹在接缝处错开；G1 接上了，却拐出一个折；只有 G2，条纹顺滑地流过接缝。",
      "With the control points placed, check it with reflections. Under zebra stripes, at G0 the stripes are offset at the seam; at G1 they join, but kink; only at G2 do they flow smoothly across.",
    ),
    // 「G1 接上了」 about halfway, 「只有 G2」 at 70%.
    show: ({ c, at }) => {
      at(0.5, () => c.levelTo("G1"))
      at(0.71, () => c.levelTo("G2"))
    },
    params: (ctx) => (
      <>
        <LevelSwitch {...ctx} withNone={false} />
        <div className="mt-2 flex items-center gap-3">
          <span className="text-small font-medium">{t("显示", "Display")}</span>
          <Segmented
            size="sm"
            aria-label={t("显示", "Display")}
            value={ctx.s.zebra ? "zebra" : "shaded"}
            onValueChange={(v) => ctx.c.setZebra(v === "zebra")}
            options={[
              { value: "shaded", label: t("着色", "Shaded") },
              { value: "zebra", label: t("斑马纹", "Zebra stripes") },
            ]}
          />
        </div>
        <SeamHint s={ctx.s} />
      </>
    ),
    body: byLocale(
      <>
        <p>斑马纹是一排平行的条形灯管在曲面上的反光。反光落在哪里，由法向决定：法向一跳（G0），条纹就断开错位；法向连续、曲率一跳（G1），条纹的走向在接缝处突然拐弯。</p>
        <p>着色图上，G1 和 G2 几乎看不出差别，所以验收看反光，不看着色。条纹会随视角移动，要转着看，让条纹扫过整条接缝。</p>
      </>,
      <>
        <p>
          Zebra stripes are the reflection of a row of parallel strip lights in the surface. Where a reflection lands depends on the normal: where the normal jumps (G0) the stripes break and shift;
          where the normal is continuous but the curvature jumps (G1) they suddenly change direction at the seam.
        </p>
        <p>In plain shading G1 and G2 look almost the same, so check with reflections, not shading. The stripes move with the view: orbit so they sweep along the whole seam.</p>
      </>,
    ),
    task: {
      label: t("想自己试：转一转视图，在斑马纹下比较 G0、G1、G2", "If you like: orbit the view and compare G0, G1 and G2 under zebra stripes"),
      done: (s) => (["G0", "G1", "G2"] as Level[]).every((l) => s.seenZebra.includes(l)),
    },
  },
  {
    title: t("拖坏它，再匹配回来", "Break it, then match it again"),
    label: t("重新匹配", "Re-match"),
    say: t(
      "匹配不是一劳永逸。动一下主面 A 倒数第二排的一个点，接缝马上断回 G0，条纹又错开了。改了主面，就要把 B 重新匹配一次，再验一遍。",
      "A match isn't forever. Move one point in master A's second-to-last row, and the seam drops straight back to G0, with the stripes offset again. Change the master, and B has to be matched again, then checked again.",
    ),
    // 「动一下」 a sixth in, 「就要把 B 重新匹配」 at about 70%.
    show: ({ c, at }) => {
      at(0.16, () => c.pullTo(8))
      at(0.7, () => c.rematch(false))
    },
    params: (ctx) => <PullControls {...ctx} />,
    body: byLocale(
      <>
        <p>哪一排动了，接缝就断在哪一阶：B 的第 1 排和 A 的倒数第 2 排管相切，动它们会掉到 G0；B 的第 2 排只管曲率，动它只掉到 G1。离接缝三排以外的点，动了也不影响接缝。</p>
        <p>重新匹配时，B 照着改过的 A 重新摆好三排，接缝回到 G2；改过的 A 留着。</p>
      </>,
      <>
        <p>
          The row that moves decides which order breaks: B&apos;s row 1 and A&apos;s second-to-last row carry tangency, so moving them drops the seam to G0; B&apos;s row 2 only carries curvature, so
          moving it drops it to G1. Points more than three rows from the seam can move without touching the seam.
        </p>
        <p>Matching again places B&apos;s three rows to suit the changed A, and the seam is back to G2; A keeps its change.</p>
      </>,
    ),
    task: { label: t("想自己试：拖一个圆点把接缝弄坏，再重新匹配", "If you like: drag a dot to break the seam, then match again"), done: (s) => s.rematched },
  },
  {
    title: t("匹配会改变 B 的形状", "Matching reshapes B"),
    label: t("控制点数", "Control points"),
    say: t(
      "匹配会改 B 的形状。G2 要用掉从接缝数起的三排控制点，B 是 3 阶的话只有 4 排，自己只剩最外一排，整片都被改写。升到 5 阶有 6 排，改动就主要留在接缝附近。",
      "Matching reshapes B. G2 takes the three rows counted from the seam; at degree 3, B has only 4 rows, so just the outermost is its own and the whole face is rewritten. Raise it to degree 5, with 6 rows, and the change stays mostly near the seam.",
    ),
    // 「升到 5 阶」 about two thirds in.
    show: ({ c, at }) => at(0.68, () => c.degreeTo(5)),
    params: (ctx) => <DegreeControls {...ctx} />,
    body: byLocale(
      <>
        <p>接缝处的改动免不了：第 0 排要挪到 A 的边上。要看的是远离接缝的那一半，它应该基本保持 B 自己的形状。颜色表示 B 偏离自己原来形状的程度，灰色半透明的是匹配前的 B。</p>
        <p>在接缝附近加结构线（插入节点）和升阶一样，都是在接缝旁多给几排控制点，让匹配占用的三排挤在接缝附近。</p>
      </>,
      <>
        <p>
          Some change at the seam is unavoidable: row 0 has to move onto A&apos;s edge. What matters is the half away from the seam, which should keep B&apos;s own shape. The colours show how far B
          moved from its own shape; the translucent grey is B before matching.
        </p>
        <p>Adding isoparms (inserting knots) near the seam works like raising the degree: more rows beside the seam, so the three the match takes are packed close to it.</p>
      </>,
    ),
    task: { label: t("想自己试：3 阶和 5 阶都试一下，再换 G1 比一比", "If you like: try degree 3 and degree 5, then compare G1"), done: (s) => s.triedDegree3 && s.triedDegree5 },
    extra: ({ c }) => (
      <Predict
        question={t("B 是 3 阶，有 4 排控制点。G2 匹配要动其中几排？", "B is degree 3, with 4 rows of control points. How many rows does a G2 match move?")}
        options={byLocale(["1 排", "3 排：只剩 1 排是 B 自己的", "4 排全部"], ["1 row", "3 rows: only one is left as B's own", "All 4 rows"])}
        answer={1}
        explain={t(
          "位置、相切、曲率各占一排，G2 一共用掉 3 排。控制点越少，匹配改掉的部分越大。",
          "Position, tangency and curvature take one row each, so G2 uses 3 rows. The fewer control points, the more of the face the match rewrites.",
        )}
        onReveal={() => c.setDegree(3)}
      />
    ),
  },
  {
    title: t("谁当主面", "Which face is the master"),
    label: t("主面", "Master"),
    say: t(
      "匹配时不动的一方叫主面，另一方去迁就它。以 B 为主试试：被改写的成了顶面 A，它的高光跟着变，接在 A 上的面也得重做。所以让定稿的大面 A 当主面，小的过渡面去迁就它。",
      "In a match, the face that stays put is the master, and the other adapts to it. Try B as the master: now top face A is the one rewritten, its highlights shift, and every face joined to A has to be redone. So make the signed-off large face A the master, and let the small transition face adapt.",
    ),
    // 「以 B 为主」 a fifth in, 「所以让…A 当主面」 at about two thirds.
    show: ({ c, at }) => {
      at(0.22, () => c.masterTo("B"))
      at(0.68, () => c.masterTo("A"))
    },
    params: (ctx) => <MasterControls {...ctx} />,
    body: byLocale(
      <p>怎么挑主面：面积大的、外观上看得见的、还有别的面也接在它身上的。被匹配的一方一定会变形，让变形落在不显眼、没有别的面依赖它的过渡面上。</p>,
      <p>How to pick the master: the larger face, the visible face, the face other surfaces also connect to. The matched face always deforms, so let that happen on a transition face that is out of sight and that nothing else depends on.</p>,
    ),
    task: { label: t("想自己试：以 B 为主试一次，再换回 A", "If you like: try B as the master, then switch back to A"), done: (s) => s.backToA },
    note: t(
      "Rhino「匹配」有「互相衔接」选项：两个面都改，各让一步。只在两个面同样重要时用。",
      "Rhino's MatchSrf has an Average surfaces option: both faces change and meet halfway. Use it only when the two faces matter equally.",
    ),
  },
]

/** 思路卡: the order, how to ask an agent for this match, what to check in what comes back (the old quiz's misreadings). */
const IDEA: Idea = byLocale(
  {
    order: [
      "定主面：已经定稿的大面 A 不动，过渡面 B 去迁就它",
      "给 B 留够控制点：G2 要用掉从接缝数起的三排，3 阶只有 4 排，先升到 5 阶，或在接缝附近加结构线",
      "把 B 匹配到 A，连续性选 G2：第 0 排管位置，第 1 排管相切，第 2 排管曲率",
      "用读数和斑马纹验收：缝隙 0、法向夹角 0、两侧曲率半径相同，条纹顺滑流过接缝",
      "以后改了 A，就把 B 重新匹配一次，再验一遍",
    ],
    prompt:
      "顶面 A 是已经定稿的外观大面，约 90×90 mm，微微拱起；B 是从 A 的一条直边往下转折的过渡面，宽约 70 mm。两面在这条 90 mm 长的边上相接，接缝沿 Y 方向，在 x = 0 处。把 B 匹配到 A：A 当主面，它的控制点一个都不许动；连续性要 G2（曲率连续）。B 现在是 3 阶、只有 4 排控制点，先升到 5 阶（或在接缝附近加结构线），让匹配只改从接缝数起的三排，B 远离接缝的那一半尽量保持原样。做完报告接缝上的最大缝隙、最大法向夹角和两侧横跨接缝的曲率半径，说一下 B 远离接缝的那一半最多变了多少，再用斑马纹看接缝：条纹要顺滑流过，不能错开，也不能拐折。",
    check: [
      "A 有没有被动：主面的控制点一个都不该变，被改的只有 B",
      "连续性要量出来报数：缝隙、法向夹角、两侧曲率半径；着色图上 G1 和 G2 几乎看不出差别",
      "斑马纹：条纹错开是 G0，接上但拐折是 G1，顺滑流过才是 G2；从 G1 改到 G2 只需再摆第 2 排，第 0、1 排不用动",
      "B 远离接缝的那一半有没有被改形：3 阶的 B 做 G2，只剩 1 排是自己的，整片都会变；要升阶或加结构线",
      "条纹要转着看：换几个视角，让条纹扫过整条接缝",
      "以后改过 A，要重新匹配 B、再验一遍：A 倒数第 2 排一动，接缝就断回 G0",
    ],
  },
  {
    order: [
      "Pick the master: the signed-off large face A stays put, and transition face B adapts to it",
      "Give B enough control points: G2 takes the three rows counted from the seam, and degree 3 has only 4, so raise it to degree 5 first, or add isoparms near the seam",
      "Match B to A at G2: row 0 carries position, row 1 tangency, row 2 curvature",
      "Check with the readouts and zebra stripes: a gap of 0, a normal angle of 0, the same radius on both sides, and stripes flowing smoothly across",
      "Whenever A changes later, match B again and check it again",
    ],
    prompt:
      "Top face A is a signed-off visible face, about 90×90 mm and gently domed; B is a transition face, about 70 mm wide, turning down from one straight edge of A. They meet along that 90 mm edge, a seam along Y at x = 0. Match B to A: A is the master and none of its control points may move; the continuity must be G2 (curvature continuous). B is degree 3 with only 4 rows of control points, so first raise it to degree 5 (or add isoparms near the seam) so that the match changes only the three rows counted from the seam and B's half away from the seam keeps its shape as far as possible. When you're done, report the largest gap and the largest normal angle along the seam, the radius across the seam on each side, and how far B's half away from the seam moved; then look at the seam under zebra stripes: they must flow smoothly across, neither offset nor kinked.",
    check: [
      "Did A move? None of the master's control points should change; only B is rewritten",
      "Have the continuity measured and reported: gap, normal angle, the radius on each side. In plain shading G1 and G2 look almost the same",
      "Zebra stripes: offset is G0, joined but kinked is G1, flowing smoothly is G2. Going from G1 to G2 only needs row 2 placed again; rows 0 and 1 stay",
      "Was B's half away from the seam reshaped? A degree-3 B matched to G2 keeps one row of its own and changes all over; raise the degree or add isoparms",
      "Orbit while you look: from a few views, so the stripes sweep the whole seam",
      "After A changes, match B again and check again: move a point in A's second-to-last row and the seam drops back to G0",
    ],
  },
)

const lesson: LessonDef<MatchState, SurfaceMatchingScene> = {
  id: "surface-matching",
  codes: ["5.2.2"],
  title: t("曲面连续性与匹配", "Surface continuity and matching"),
  create: (v, emit) => new SurfaceMatchingScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "从接缝往外：第 0 排管位置（G0），第 1 排管相切（G1），第 2 排管曲率（G2）",
      "匹配会改被匹配面的形状：给它留够控制点，让变化只落在接缝附近",
      "主面选重要、已定稿的大面；改了主面要重新匹配，再用斑马纹验收",
    ],
    [
      "Working out from the seam: row 0 sets position (G0), row 1 tangency (G1), row 2 curvature (G2)",
      "Matching reshapes the matched face: give it enough control points so the change stays near the seam",
      "Make the important, signed-off face the master; after changing it, match again and check with zebra stripes",
    ],
  ),
  next: {
    to: "/learn/lesson/trim-stitch",
    label: t("修剪、分割、缝合与封闭", "Trim, split, join and close"),
    text: t("面接好了，再把它们修剪、缝合成一个封闭的实体。", "With the faces meeting well, trim and join them into a closed solid."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
      <SceneChip>
        <Eye />
        {s.zebra ? t("斑马纹", "Zebra stripes") : s.step >= 3 ? t("偏离原形", "Change from own shape") : t("着色", "Shaded")}
      </SceneChip>
      <SceneChip tone="primary">{LEVEL_LABEL[s.level]}</SceneChip>
      {s.step === 4 && <SceneChip>{s.master === "A" ? t("主面 A", "Master A") : t("主面 B", "Master B")}</SceneChip>}
    </div>
  ),
}

export default lesson
