import type * as React from "react"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { Hint, Predict, Readout, SceneChip } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { FilletShellOrderScene, R_VALUES, T_VALUES, bottomCornerWall, cornerWall, mm, type OrderState } from "./fillet-shell-order.scene"
import type { LessonDef, StepCtx, StepDef } from "./types"

type Ctx = StepCtx<OrderState, FilletShellOrderScene>

/**
 * 1.3.4 · 1.2.7 「先圆角还是先抽壳」: feature order changes the part. Played step by step
 * (docs/specs/2026-11-30-lesson-playback.md): the same box built both ways, each feature tree walked,
 * the corners cut open and magnified, then each order pushed to where the kernel gives up (A when the
 * fillet equals the wall, B when the fillet cuts through the corner). The idea card agrees with the
 * box_fillet_first / box_shell_first teardowns' (content/ideas.ts).
 */
function TreeStepper({ s, c, which }: Ctx & { which: 0 | 1 }) {
  const names =
    which === 0
      ? byLocale(["拉伸1", "圆角1", "抽壳1"], ["Extrude1", "Fillet1", "Shell1"])
      : byLocale(["拉伸1", "抽壳1", "圆角1"], ["Extrude1", "Shell1", "Fillet1"])
  const at = which === 0 ? s.ua : s.ub
  return (
    <div className="mt-3 flex flex-wrap gap-1.5">
      {names.map((n, i) => (
        <Button key={n} size="sm" variant={at === i + 1 ? "primary" : "secondary"} onClick={() => c.stepTo(which, i + 1)}>
          {i + 1}. {n}
        </Button>
      ))}
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-small font-medium">{label}</span>
      {children}
    </div>
  )
}

/** The outside fillet and the wall: the combinations baked in the kernel. */
function Numbers({ s, c }: Ctx) {
  return (
    <div className="mt-2 space-y-2">
      <Row label={t("外圆角", "Outside fillet")}>
        <Segmented
          size="sm"
          aria-label={t("外圆角", "Outside fillet")}
          value={String(s.r)}
          onValueChange={(v) => c.setParams(Number(v), s.t)}
          options={R_VALUES.map((v) => ({ value: String(v), label: `R${v}` }))}
        />
      </Row>
      <Row label={t("壁厚", "Wall")}>
        <Segmented
          size="sm"
          aria-label={t("壁厚", "Wall")}
          value={String(s.t)}
          onValueChange={(v) => c.setParams(s.r, Number(v))}
          options={T_VALUES.map((v) => ({ value: String(v), label: String(v) }))}
        />
      </Row>
    </div>
  )
}

/** What failed and why (the kernel's own reasons), or A gone sharp inside. */
function Outcome({ s, c }: Ctx) {
  return (
    <>
      {s.failA && (
        <Hint tone="warning">
          {t("A 失败：", "A failed: ")}
          {c.failureText(0)}
        </Hint>
      )}
      {s.failB && (
        <Hint tone="warning">
          {t("B 失败：", "B failed: ")}
          {c.failureText(1)}
        </Hint>
      )}
      {!s.failA && s.r < s.t && (
        <Hint>
          {t(
            "外圆角比壁厚小：A 的内圆角半径「R − 壁厚」是负的，抽壳后内角是尖的，和 B 一模一样。",
            "The fillet is smaller than the wall: A's inside radius, R − wall, is negative, so the shell leaves a sharp inside corner, exactly like B.",
          )}
        </Hint>
      )}
    </>
  )
}

const wallText = (w: number | null) => (w === null ? "—" : w <= 0 ? t("吃穿", "through") : mm(w))
/** Millimetres only after a number. */
const wallUnit = (w: number | null) => (w !== null && w > 0 ? "mm" : undefined)

const STEPS: StepDef<OrderState, FilletShellOrderScene>[] = [
  {
    title: t("同一个盒子，两种顺序", "One box, two orders"),
    label: t("特征顺序", "Order"),
    say: t(
      "同一个盒子建两遍：外形 60 × 40 × 30，外圆角 R4，壁厚 2.5，顶面开口。A 先圆角再抽壳，B 先抽壳再圆角。做完从外面看，几乎一模一样。",
      "The same box, built twice: 60 × 40 × 30 overall, R4 outside fillets, 2.5 walls, open at the top. A fillets, then shells; B shells, then fillets. Finished, they look almost the same from outside.",
    ),
    // Both start as the same block; the trees part as their order is named.
    show: ({ c, at }) => {
      at(0.56, () => {
        c.walk(0, 2)
        c.walk(1, 2)
      })
      at(0.7, () => {
        c.walk(0, 3)
        c.walk(1, 3)
      })
    },
    body: byLocale(
      <>
        <p>特征顺序不只是建模的先后。同样的特征、同样的尺寸，换个顺序，得到的可以是两个不同的零件。</p>
        <p>两个盒子拉伸完是同一块料，分歧从第三个特征开始。差别藏在里面，从外面看不出来，所以后面要剖开看。</p>
      </>,
      <>
        <p>Feature order is more than the sequence you modeled in. The same features with the same sizes, in a different order, can give two different parts.</p>
        <p>After the extrude, both boxes are the same block; they part at the third feature. The difference is inside, where you can't see it from outside, which is why we'll cut them open.</p>
      </>,
    ),
    terms: ["fillet", "shell"],
  },
  {
    title: t("A：先圆角，再抽壳", "A: fillet, then shell"),
    label: t("先圆角", "Fillet first"),
    say: t(
      "A 先在实心块上倒外圆角，再抽壳。抽壳把每个面向内偏移一个壁厚，外圆角也跟着偏移，变成同心的内圆角。半径是 4 减 2.5，等于 1.5。",
      "A fillets the solid block first, then shells it. The shell offsets every face inward by the wall thickness, and the fillets go with them, into concentric inside fillets: 4 minus 2.5, a radius of 1.5.",
    ),
    show: ({ c, at }) => {
      at(0.08, () => c.walk(0, 2))
      at(0.26, () => c.walk(0, 3))
    },
    body: byLocale(
      <>
        <p>为什么是同心的：抽壳就是把每个面沿法向往里偏移一个壁厚。圆柱面往里偏移，还是同一根轴线上的圆柱面，只是半径小了一个壁厚。</p>
        <p>所以 A 的转角，内外两条圆弧同心，中间的壁和平面处一样厚。实心块上倒圆角也最简单，不用担心壁厚。</p>
      </>,
      <>
        <p>Why concentric: a shell offsets every face inward along its normal by the wall thickness. A cylindrical face offset inward is still a cylinder on the same axis, its radius one wall thickness smaller.</p>
        <p>So at A's corners the inside and outside arcs share a center, and the wall between them is as thick as on the flats. Filleting a solid block is also the easy case: no wall to worry about.</p>
      </>,
    ),
    task: { label: t("可以自己点一遍 A 的三步，看抽壳新生成了哪些面", "Step through A's three features yourself, and see which faces the shell creates"), done: (s) => s.steppedA && s.ua === 3 },
    extra: (ctx) => <TreeStepper {...ctx} which={0} />,
  },
  {
    title: t("B：先抽壳，再圆角", "B: shell, then fillet"),
    label: t("先抽壳", "Shell first"),
    say: t(
      "B 先抽壳，这时边都是尖的，内腔的角也是尖的。之后再倒外圆角，只削外面，里面的尖角不会跟着变圆。",
      "B shells first, while every edge is still sharp, so the inside corners come out sharp too. The outside fillets added afterwards only cut the outside; the sharp corners inside stay sharp.",
    ),
    show: ({ c, at }) => {
      at(0.05, () => c.walk(1, 2))
      at(0.48, () => c.walk(1, 3))
    },
    body: byLocale(
      <>
        <p>圆角只改它选中的那些边。B 选的是外侧的四条竖边和底面四条边；抽壳早就做完了，内腔的边不在其中，所以保持尖角。</p>
        <p>从外面看，B 和 A 一样圆润，这正是它容易被忽略的原因。</p>
      </>,
      <>
        <p>A fillet only changes the edges it was given. B's are the four outside vertical edges and the four bottom edges; the shell was done long before, and the cavity's edges aren't among them, so they stay sharp.</p>
        <p>From outside, B looks as smooth as A, which is exactly why it's easy to miss.</p>
      </>,
    ),
    task: { label: t("可以自己点一遍 B 的三步", "Step through B's three features yourself"), done: (s) => s.steppedB && s.ub === 3 },
    extra: (ctx) => <TreeStepper {...ctx} which={1} />,
  },
  {
    title: t("剖开看转角", "Cut it open to see the corners"),
    label: t("剖切", "Section"),
    say: t(
      "在半高处水平剖开，把转角放大来看。A 的内外圆弧同心，壁处处都是 2.5；B 的内角是尖的，转角处的壁只剩约 1.9。",
      "Cut both at half height and magnify a corner. A's inside and outside arcs share a center, and the wall is 2.5 everywhere; B's inside corner is sharp, and the wall at the corner is down to about 1.9.",
    ),
    show: ({ c, at }) => {
      at(0.04, () => c.cutOpen())
      at(0.14, () => c.topView())
      at(0.2, () => c.magnify())
    },
    params: (ctx) => {
      const { s } = ctx
      const a = cornerWall(0, s.r, s.t)
      const b = cornerWall(1, s.r, s.t)
      return (
        <>
          <Numbers {...ctx} />
          <div className="mt-3 text-small text-muted-foreground">{t("转角处的壁厚（半高处剖开）", "Wall at the corner (cut at half height)")}</div>
          <div className="mt-1">
            <Readout label="A" value={wallText(a)} unit={wallUnit(a)} tone={a === null ? "warning" : "success"} />
            <Readout label="B" value={wallText(b)} unit={wallUnit(b)} tone={b !== null && b < s.t ? "warning" : undefined} />
          </div>
          <Outcome {...ctx} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>B 的转角：外圆弧的圆心离尖内角是「(R − 壁厚) × √2」，所以转角处的壁厚 = R − (R − 壁厚) × √2，外圆角越大越薄。</p>
        <p>最薄的地方在底部三条边交汇的角：R − (R − 壁厚) × 1.73，R4、壁厚 2.5 时只剩约 1.4。注塑时壁厚不均的地方容易应力集中、缩痕不均。</p>
      </>,
      <>
        <p>At B's corner the outside arc's center is (R − wall) × √2 from the sharp inside corner, so the wall there is R − (R − wall) × √2: the bigger the fillet, the thinner it gets.</p>
        <p>The thinnest place is the bottom corner where three edges meet: R − (R − wall) × 1.73, about 1.4 for R4 and a 2.5 wall. In a molded part, uneven walls are where stress concentrates and the plastic shrinks unevenly.</p>
      </>,
    ),
  },
  {
    title: t("先圆角的边界：内圆角半径", "Fillet first: the inside radius"),
    label: t("内圆角", "Inside radius"),
    say: t(
      "先圆角再抽壳，内圆角半径等于外圆角减壁厚。外圆角 R2 比壁厚小，半径是负的，内角变尖；外圆角和壁厚都是 4，半径是 0，抽壳失败。",
      "Fillet first, and the inside radius is the outside fillet minus the wall. An R2 fillet is smaller than the wall: the radius is negative and the inside corner goes sharp. Make both 4 and the radius is 0: the shell fails.",
    ),
    show: ({ c, at }) => {
      at(0.33, () => c.demo(2, 2.5))
      at(0.67, () => c.demo(4, 4))
    },
    params: (ctx) => {
      const { s } = ctx
      const ri = s.r - s.t
      return (
        <>
          <Numbers {...ctx} />
          <div className="mt-3">
            <Readout label={t("A 的内圆角半径 R − 壁厚", "A's inside radius, R − wall")} value={mm(ri)} unit="mm" tone={ri > 0 ? "success" : "warning"} />
          </div>
          <Outcome {...ctx} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>圆角面往里偏移一个壁厚，半径就小一个壁厚。大于 0，是同心的内圆角；等于 0，偏移出来的面退化成一条线，内核算不出来；小于 0，圆角面偏移后就没了，内角是尖的。</p>
        <p>所以先圆角时，外圆角要明显大于壁厚。这一步的模型都是 OpenCascade 内核实际算出来的，失败的组合也没有隐藏。</p>
      </>,
      <>
        <p>A fillet face offset inward by the wall thickness loses that much radius. Above 0, it's a concentric inside fillet; at exactly 0, the offset face degenerates into a line and the kernel can't compute it; below 0, the fillet face is gone after the offset, and the inside corner is sharp.</p>
        <p>So when you fillet first, make the fillet clearly larger than the wall. Every model in this step was computed by the OpenCascade kernel, and the failing combinations aren't hidden.</p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("外圆角 R4、壁厚也加到 4，哪个盒子会建不出来？", "Make the outside fillet R4 and the wall 4 as well. Which box can't be built?")}
        options={byLocale(["A 先圆角", "B 先抽壳", "都没问题"], ["A, fillet first", "B, shell first", "Both are fine"])}
        answer={0}
        explain={t(
          "A 的内圆角半径 = 外圆角 − 壁厚 = 0，偏移面退化，内核算不出来。B 先抽壳，没有圆角要偏移，照样成立。",
          "A's inside radius is fillet − wall = 0: the offset face degenerates and the kernel can't compute it. B shells before it has any fillets to offset, so it still builds.",
        )}
        onReveal={() => c.setParams(4, 4)}
      />
    ),
  },
  {
    title: t("先抽壳的边界：转角被吃穿", "Shell first: cut through at the corner"),
    label: t("转角吃穿", "Cut through"),
    say: t(
      "先抽壳再圆角，怕的是外圆角大、壁又薄。外圆角 R8、壁厚 1.5，圆角从外面把转角吃穿，内核建不出来。同样的参数，先圆角的 A 照样成立。",
      "Shell first, and the danger is a big fillet on a thin wall. With R8 and a 1.5 wall, the fillet cuts right through the corner from outside, and the kernel can't build it. With the same numbers, A, filleted first, still builds.",
    ),
    show: ({ c, at }) => at(0.28, () => c.demo(8, 1.5)),
    params: (ctx) => {
      const { s } = ctx
      const edge = cornerWall(1, s.r, s.t)
      const bottom = bottomCornerWall(s.r, s.t)
      return (
        <>
          <Numbers {...ctx} />
          <div className="mt-3 text-small text-muted-foreground">{t("B 转角处的壁厚", "B's wall at the corners")}</div>
          <div className="mt-1">
            <Readout label={t("竖边", "Vertical edge")} value={wallText(edge)} unit={wallUnit(edge)} tone={edge !== null && edge < s.t ? "warning" : undefined} />
            <Readout label={t("底角", "Bottom corner")} value={wallText(bottom)} unit={wallUnit(bottom)} tone={bottom < s.t ? "warning" : undefined} />
          </div>
          <Outcome {...ctx} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>外圆角从外面切进转角，内角却是尖的：竖边处的壁剩 R − (R − 壁厚) × 1.41，底部三边交汇的角剩 R − (R − 壁厚) × 1.73，底角最先被吃穿。</p>
        <p>壁很薄时内核直接拒绝。差一点点吃穿时，内核可能给出一个看起来正常、内外表面却互相穿过的实体，只有自相交检查能发现。</p>
      </>,
      <>
        <p>The outside fillet cuts into the corner while the inside corner is sharp: the wall left at a vertical edge is R − (R − wall) × 1.41, and at the bottom corner where three edges meet, R − (R − wall) × 1.73. The bottom corner goes through first.</p>
        <p>With a very thin wall the kernel refuses outright. When it only just cuts through, the kernel may return a solid that looks normal but whose inside and outside surfaces pass through each other, and only a self-intersection check finds it.</p>
      </>,
    ),
    task: { label: t("可以再找一组会失败的参数", "Find another combination that fails, if you like"), done: (s) => s.triedFail },
    extra: ({ c }) => (
      <Predict
        question={t("把外圆角加大到 R8、壁厚减到 1.5，哪个盒子会建不出来？", "Raise the outside fillet to R8 and cut the wall thickness to 1.5. Which box can't be built?")}
        options={byLocale(["A 先圆角", "B 先抽壳", "都没问题"], ["A, fillet first", "B, shell first", "Both are fine"])}
        answer={1}
        explain={t(
          "B 的外圆角从外面削进转角，壁太薄时直接把壁吃穿，内核拒绝。A 的内圆角半径是 8 − 1.5 = 6.5，照样成立。",
          "B's outside fillet cuts into the corner from the outside. With a wall this thin it cuts right through, and the kernel refuses. A's inside fillet has a radius of 8 − 1.5 = 6.5, so A still builds.",
        )}
        onReveal={() => c.setParams(8, 1.5)}
      />
    ),
    note: t(
      "SOLIDWORKS 帮助建议先圆角再抽壳；build123d 的茶杯示例却是先抽壳后圆角。两种都对，关键是知道各自会得到什么。",
      "The SOLIDWORKS help recommends filleting before shelling, yet build123d's tea cup example shells first and fillets afterwards. Both are valid; what matters is knowing what each one gives you.",
    ),
    noteTitle: t("各家做法", "How others do it"),
  },
]

/** 思路卡: in step with the box_fillet_first / box_shell_first teardowns' cards (content/ideas.ts). */
const IDEA: Idea = byLocale(
  {
    order: [
      "上视基准面画 60 × 40 的矩形，中心在原点，拉伸 30，得到实心盒体",
      "先倒外圆角 R4：四条竖边和底面四条边，顶面那圈留作开口",
      "再抽壳：壁厚 2.5，去掉顶面。外圆角被偏移成同心的内圆角，R4 − 2.5 = R1.5",
      "外圆角和壁厚做成参数，外圆角要明显大于壁厚",
    ],
    prompt:
      "建一个 60 × 40 × 30 的开口小盒，Z 朝上：上视基准面画矩形、中心在原点，拉伸 30；先给四条竖边和底面四条边倒 R4（顶面那圈不倒），然后抽壳，壁厚 2.5，去掉顶面。必须先圆角后抽壳，这样内角是同心圆角，转角处的壁和平面处一样厚。把外圆角和壁厚做成参数 r、t，r 要明显大于 t。建完在半高处剖开，量一下转角处的壁厚。",
    check: [
      "剖开看转角：内角是圆的（R1.5），转角处壁厚和平面处一样是 2.5",
      "特征树里圆角排在抽壳前面；反过来先抽壳，内角是尖的，竖边处的壁只剩约 1.9，底面三边交汇的角只剩约 1.4",
      "外圆角要明显大于壁厚：两者相等时抽壳失败，小于壁厚时内角变尖",
      "先抽壳再倒大圆角、壁又薄时，转角会被吃穿；有时结果看起来正常，其实内外表面互相穿过，要让 agent 做自相交检查",
      "顶面是开口，顶边那圈没有倒圆角",
    ],
  },
  {
    order: [
      "Sketch a 60 × 40 rectangle on the Top plane, centered on the origin, and extrude it 30 into a solid box",
      "Fillet the outside first, R4: the four vertical edges and the four bottom edges, leaving the top rim for the opening",
      "Then shell it: 2.5 walls, the top face removed. The fillets are offset into concentric inside fillets, R4 − 2.5 = R1.5",
      "Make the fillet and the wall parameters, and keep the fillet clearly larger than the wall",
    ],
    prompt:
      "Build an open box 60 × 40 × 30, Z up: sketch the rectangle on the Top plane centered on the origin and extrude it 30; fillet the four vertical edges and the four bottom edges R4 (not the top rim), then shell it with 2.5 walls, removing the top face. Fillet before the shell, so the inside corners are concentric fillets and the walls are as thick at the corners as on the flats. Make the fillet and the wall parameters r and t, with r clearly larger than t. When it's done, cut it at half height and measure the wall at a corner.",
    check: [
      "Section a corner: the inside corner is round (R1.5), and the wall there is 2.5 like everywhere else",
      "The fillet comes before the shell in the feature tree; shelled first, the inside corners are sharp, and the wall is down to about 1.9 at the vertical edges and about 1.4 where three edges meet at the bottom",
      "The fillet must be clearly larger than the wall: equal and the shell fails, smaller and the inside corners go sharp",
      "A big fillet after the shell on a thin wall cuts through the corners; sometimes the result looks fine but its inside and outside surfaces cross, so have the agent check for self-intersection",
      "The top is open, and its rim has no fillet",
    ],
  },
)

const lesson: LessonDef<OrderState, FilletShellOrderScene> = {
  id: "fillet-shell-order",
  codes: ["1.2.7", "1.3.4"],
  title: t("先圆角，还是先抽壳", "Fillet first, or shell first?"),
  create: (v, emit) => new FilletShellOrderScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["特征顺序会改变零件的形状和强度，不只是建模的先后", "先圆角再抽壳：内外同心，壁厚均匀", "失败的参数组合背后，是特征之间的几何约束"],
    [
      "Feature order changes the part's shape and strength; it's more than the sequence you modeled in",
      "Fillet, then shell: inside and outside are concentric, and the wall thickness is even",
      "Behind every failing combination of parameters is a geometric limit between features",
    ],
  ),
  next: {
    to: "/learn/teardown/box_fillet_first",
    label: t("小盒子拆解", "Small box teardown"),
    text: t("在拆解页里换更多参数组合，看每一步生成和修改了哪些面。", "Try more parameter combinations on the teardown page, and see which faces each step creates and modifies."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-2">
      <SceneChip>
        R{s.r} · {t("壁厚", "wall")} {s.t}
      </SceneChip>
      {s.section && <SceneChip tone="primary">{t("剖切中", "Section on")}</SceneChip>}
      {!s.ready && !s.error && <SceneChip>{t("正在加载两个模型……", "Loading the two models…")}</SceneChip>}
      {s.error && <SceneChip className="text-destructive">{t("模型没加载出来", "The models didn't load")}</SceneChip>}
    </div>
  ),
}

export default lesson
