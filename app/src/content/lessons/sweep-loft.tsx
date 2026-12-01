import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import { MID_D, TWIST_COLLAPSE, SweepLoftScene, fmt, guideMisses, isTight, riseOf, type SweepLoftState } from "./sweep-loft.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 1.2.8 「扫掠与放样」: a profile along a path; profiles blended, their start points lined up, a guide curve
 * for the middle. Played step by step (docs/specs/2026-11-30-lesson-playback.md): the profile sweeps along,
 * the path changes and the sweep follows, the bend tightens until the inside folds onto itself, the loft
 * grows from square to round, the top start point turns and the sides twist, the guide curve bows the sides.
 * Pushed too far: a bend radius no bigger than the profile's fails the sweep, start points far apart all but
 * pinch the loft shut, and a guide curve that misses a section fails the loft.
 */

/** Why the sweep can't be built, when it can't. */
function SweepFail({ s }: { s: SweepLoftState }) {
  if (!isTight(s)) return null
  return (
    <Hint tone="warning">
      {t(
        `失败：最急的那个弯，弯曲半径 R${fmt(s.minBend)} 不比截面半径 R${fmt(s.radius)} 大。截面在弯曲内侧伸过了弯曲中心，相邻的截面互相穿插，扫出来的实体自己穿过自己。CAD 内核不接受自交的实体，也不会替你改路径。把弯的圆角改大，或者把截面改小。`,
        `Failed: at the tightest bend, the bend radius R${fmt(s.minBend)} is no bigger than the profile radius R${fmt(s.radius)}. On the inside of the bend the profile reaches past the bend's center, neighboring profiles pass through each other, and the swept solid runs through itself. A CAD kernel doesn't accept a self-intersecting solid, and it won't change the path for you. Give the bend a larger radius, or make the profile smaller.`,
      )}
    </Hint>
  )
}

const STEPS: StepDef<SweepLoftState, SweepLoftScene>[] = [
  {
    title: t("扫掠：截面沿路径走", "Sweep: a profile follows a path"),
    label: t("扫掠", "Sweep"),
    say: t(
      "扫掠要两样东西：一个闭合的截面，一条路径。截面沿路径走一遍，扫过的空间就是实体。把手、管子、线缆都这样建。",
      "A sweep needs two things: a closed profile and a path. The profile travels along the path, and the space it passes through becomes the solid. Handles, pipes and cables are built this way.",
    ),
    // 「截面沿路径走一遍」 starts a little before halfway.
    show: ({ c, at }) => at(0.38, () => c.sweepTo(100)),
    params: ({ s, c }) => <ParamSlider className="mt-2 px-0" label={t("截面半径", "Profile radius")} value={s.radius} min={3} max={14} step={0.5} onChange={(v) => c.setRadius(v)} />,
    body: byLocale(
      <>
        <p>默认情况下，截面走到哪里都保持和路径垂直，所以管子在弯处也是圆的。</p>
        <p>截面粗细不变、沿着一条曲线走的形状，用扫掠；截面形状一路在变的，用放样（后半节课）。直的圆轴拉伸或旋转就够了，不必扫掠。</p>
      </>,
      <>
        <p>By default, the profile stays perpendicular to the path all the way along, so the tube is still round at the bends.</p>
        <p>
          A shape of constant cross-section that follows a curve is a sweep; one whose cross-section changes along the way is a loft (the second half of this lesson). A straight
          round shaft only needs an extrude or a revolve.
        </p>
      </>,
    ),
    task: { label: t("可以拖一下「扫掠过程」，看截面一路怎么走", "Drag “Sweep progress” to watch the profile travel, if you like"), done: (s) => s.scrubbed },
    extra: ({ s, c }) => <ParamSlider className="mt-3 px-0" label={t("扫掠过程", "Sweep progress")} unit="%" value={s.sweep} min={0} max={100} onChange={(v) => c.setSweep(v)} />,
    terms: ["sweep"],
  },
  {
    title: t("改路径，实体跟着走", "Change the path, and the solid follows"),
    label: t("路径", "Path"),
    say: t(
      "路径就是一张普通草图，这里画在前视基准面上，直线连着圆弧。截面画在路径起点，和路径垂直。路径一改，扫掠跟着重新计算。",
      "The path is an ordinary sketch, here on the Front plane: straight lines joined by arcs. The profile sits at the start of the path, perpendicular to it. Change the path, and the sweep recomputes.",
    ),
    // 「路径一改」 is the last sentence.
    show: ({ c, at }) => at(0.78, () => c.riseTo(40)),
    params: ({ s, c }) => (
      <div className="mt-2">
        <ParamSlider
          className="px-0"
          label={t("高度差", "Rise")}
          value={riseOf(s)}
          min={20}
          max={90}
          onChange={(v) => c.setRise(v)}
          hint={t("路径草图的一个尺寸：上下两段直线之间的距离。", "One dimension of the path sketch: how far the upper line sits above the lower one.")}
        />
        <SweepFail s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>这条路径是两段水平线加一段斜线，两个拐角各倒了一个圆角。圆角的半径就是这一处的弯曲半径，下一步要说它。</p>
        <p>截面要放在路径起点，并且垂直于路径。没放对，有的软件会报错，有的会扫出一个歪斜的结果。</p>
      </>,
      <>
        <p>This path is two level lines and a slanted one, with both corners rounded. The radius of a rounding is the bend radius there, which is the next step.</p>
        <p>The profile has to sit at the start of the path and be perpendicular to it. If it isn't, some packages report an error, and others sweep a skewed result.</p>
      </>,
    ),
    task: { label: t("可以拖一拖路径的蓝色拐点，改出一个新形状", "Drag the blue corners of the path into a new shape, if you like"), done: (s) => s.dragged },
  },
  {
    title: t("弯太急会自交", "A bend that's too tight self-intersects"),
    label: t("弯曲半径", "Bend radius"),
    say: t(
      "截面靠弯曲内侧的部分，走的路比路径短，弯越急越挤。路径的弯曲半径一旦小于截面半径，内侧就折到自己身上。这叫自交，扫掠会失败。",
      "The part of the profile on the inside of a bend travels less than the path does, and the tighter the bend, the more it's squeezed. Once the path's bend radius is smaller than the profile radius, the inside folds onto itself. That's a self-intersection, and the sweep fails.",
    ),
    // 「弯越急越挤」: tighter but still fine; 「小于截面半径」: past the profile radius, and it fails.
    show: ({ c, at }) => {
      at(0.26, () => c.bendTo(12))
      at(0.45, () => c.bendTo(3))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider className="px-0" label={t("弯曲半径", "Bend radius")} value={s.bend} min={2} max={40} step={0.5} onChange={(v) => c.setBend(v)} />
        <ParamSlider className="px-0" label={t("截面半径", "Profile radius")} value={s.radius} min={3} max={20} step={0.5} onChange={(v) => c.setRadius(v)} />
        <SweepFail s={s} />
      </div>
    ),
    body: byLocale(
      <>
        <p>弯曲中心离路径只有一个弯曲半径远。截面往内侧伸得比这还远，就伸过了中心，相邻的截面互相穿插。正好相等时，内侧收成一个尖点，也成不了正常的实体。</p>
        <p>圆截面看半径；别的截面，看它朝弯曲内侧伸出去多远。路径上要是有没倒圆角的尖角，那里的弯曲半径是 0，什么截面都会自交。</p>
        <p>经验上，路径的弯曲半径至少取截面半径的 1.5 倍，留出余量。</p>
      </>,
      <>
        <p>
          The center of a bend is one bend radius from the path. If the profile reaches further than that toward the inside, it reaches past the center and neighboring
          profiles pass through each other. When the two are equal, the inside pinches to a point, which isn&apos;t a proper solid either.
        </p>
        <p>For a round profile, look at its radius; for any other, at how far it reaches toward the inside of the bend. A sharp corner left unrounded in the path has a bend radius of 0, and any profile self-intersects there.</p>
        <p>As a rule of thumb, make the path&apos;s bend radius at least 1.5 times the profile radius, to leave a margin.</p>
      </>,
    ),
    task: { label: t("可以把它修好：调大弯曲半径，或者调小截面半径", "Fix it if you like: a larger bend radius, or a smaller profile"), done: (s) => s.fixed },
    extra: ({ c }) => (
      <Predict
        question={t(
          "截面半径 7 mm，把路径的弯改急到弯曲半径只有 4 mm，会怎样？",
          "The profile radius is 7 mm. You tighten the bend in the path until its bend radius is only 4 mm. What happens?",
        )}
        options={byLocale(
          ["照样扫出来，只是弯处更扁一点", "弯的内侧截面互相穿插，自交失败", "软件自动把弯改大，正常生成"],
          [
            "It still sweeps, just a little flatter at the bend",
            "On the inside of the bend, the profiles pass through each other: it self-intersects and fails",
            "The software opens up the bend by itself and builds it normally",
          ],
        )}
        answer={1}
        explain={t(
          "内侧离弯曲中心只有 4 mm，可截面要往里伸 7 mm，伸过了中心，相邻的截面就互相穿插。CAD 内核不接受自交的实体，这一步会失败。",
          "The center of the bend is only 4 mm from the path, but the profile reaches 7 mm inward, past the center, so neighboring profiles pass through each other. A CAD kernel doesn't accept a self-intersecting solid, so this step fails.",
        )}
        onReveal={() => {
          c.setRadius(7)
          c.bendTo(4)
        }}
      />
    ),
    note: t(
      "虚线圆是最急那一处的「密切圆」，它的半径就是弯曲半径；从路径往圆心画的那一小段，是截面往内侧伸出去的长度。",
      "The dashed circle is the “osculating circle” at the tightest point, and its radius is the bend radius. The short line from the path toward its center is how far the profile reaches inward.",
    ),
    noteTitle: t("怎么看", "Reading the view"),
  },
  {
    title: t("放样：截面之间过渡", "Loft: blending between profiles"),
    label: t("放样", "Loft"),
    say: t(
      "放样不需要路径，只要两个或更多截面，软件在它们之间生成过渡面。这里是方变圆：底部 40 × 40 的方，顶部直径 40 的圆，相距 60 mm。",
      "A loft needs no path, only two or more profiles; the software builds the transition surfaces between them. This is a square-to-round: a 40 × 40 square at the bottom and a ⌀40 circle at the top, 60 mm apart.",
    ),
    // 「软件在它们之间生成过渡面」 is the second half of the first sentence.
    show: ({ c, at }) => at(0.27, () => c.loftTo(100)),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <Segmented
          size="sm"
          value={String(s.sections) as "2" | "3"}
          onValueChange={(v) => c.setSections(v === "3" ? 3 : 2)}
          options={[
            { value: "2", label: t("两个截面", "Two profiles") },
            { value: "3", label: t("加中间截面", "Add a middle profile") },
          ]}
          aria-label={t("截面数量", "Number of profiles")}
        />
        {s.sections === 3 && (
          <>
            <ParamSlider className="px-0" label={t("中间截面直径", "Middle profile diameter")} value={s.mid} min={8} max={64} onChange={(v) => c.setMid(v)} />
            <Hint>
              {t(
                `中间加了一个直径 ${s.mid} 的圆：放样光顺地穿过每一个截面，${s.mid < MID_D + 8 ? "收出一个腰" : s.mid > 48 ? "鼓出一个肚子" : "侧面跟着它弯"}。截面越多，形状越可控。`,
                `A ⌀${s.mid} circle is added in the middle: the loft passes smoothly through every profile and ${s.mid < MID_D + 8 ? "pinches in at a waist" : s.mid > 48 ? "bulges out" : "its sides follow it"}. The more profiles, the more control over the shape.`,
              )}
            </Hint>
          </>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>截面形状一路在变、又没有明确的路径，就用放样。截面通常画在一组平行的平面上，按顺序连起来。</p>
        <p>只有两个截面、不加起止约束时，侧面基本是直的。想让它鼓起来或收进去，就加中间截面、设起止相切，或者用引导线（最后一步）。</p>
      </>,
      <>
        <p>When the cross-section changes along the way and there&apos;s no clear path, use a loft. The profiles are usually drawn on a set of parallel planes and joined in order.</p>
        <p>
          With only two profiles and no start or end constraints, the sides are basically straight. To make them bulge out or pull in, add a middle profile, set start and end
          tangency, or use a guide curve (the last step).
        </p>
      </>,
    ),
    task: { label: t("可以拖回「放样过程」，看过渡面一层层长出来", "Drag “Loft progress” back to watch the transition grow, if you like"), done: (s) => s.loftScrubbed },
    extra: ({ s, c }) => <ParamSlider className="mt-3 px-0" label={t("放样过程", "Loft progress")} unit="%" value={s.loft} min={0} max={100} onChange={(v) => c.setLoft(v)} />,
    terms: ["loft"],
  },
  {
    title: t("起点要对齐", "Line up the start points"),
    label: t("起点", "Start points"),
    say: t(
      "放样从各截面的起点开始，把上面的点一一对应连起来。起点对齐，侧面是顺的；起点错开，连线就斜着绕上去，侧面扭了。",
      "A loft joins the points of each profile one to one, counting from each profile's start point. Line the start points up and the sides run straight; offset them, and the connecting lines wind up at a slant: the loft twists.",
    ),
    // 「起点错开」 begins the last third.
    show: ({ c, at }) => at(0.64, () => c.twistTo(90)),
    params: ({ s, c }) => (
      <div className="mt-2">
        <ParamSlider className="px-0" label={t("顶部起点转角", "Top start point rotation")} unit="°" value={s.twist} min={0} max={180} step={5} onChange={(v) => c.setTwist(v)} />
        {s.twist >= TWIST_COLLAPSE ? (
          <Hint tone="warning">
            {t(
              `转了 ${s.twist}°：每条连线都从中轴附近穿过，中间几乎收成一点。几何退化，实际软件会生成自交的面或直接失败。`,
              `Turned ${s.twist}°: every connecting line passes close to the central axis, and the middle all but shrinks to a point. The geometry degenerates: real software produces self-intersecting faces or simply fails.`,
            )}
          </Hint>
        ) : s.twist > 0 ? (
          <Hint tone="warning">
            {t(
              `起点错开了 ${s.twist}°：底部的每个点都连到了转开 ${s.twist}° 的那个点上，连线斜着走，侧面就扭了。软件不会报错，它照做，只是做出来的不是你要的。拉回 0，起点对齐，侧面就顺了。`,
              `The start points are ${s.twist}° apart: each point at the bottom joins the one ${s.twist}° further round, the lines run at a slant, and the sides twist. The software doesn't report an error. It does what it was told; it's just not what you wanted. Back to 0, the start points line up and the sides straighten out.`,
            )}
          </Hint>
        ) : null}
      </div>
    ),
    body: byLocale(
      <>
        <p>蓝点是每个截面的起点，虚线是起点之间的连线。圆的形状转多少都一样，但对应关系变了：放样看的是哪个点连哪个点。</p>
        <p>放样扭了，先检查起点。各软件都能指定对应点或起点，原理一样：放样前先看清每个截面的起点在哪。</p>
      </>,
      <>
        <p>The blue dots are each profile&apos;s start point, and the dashed line joins them. A circle looks the same however far it&apos;s turned, but the correspondence changes: a loft goes by which point joins which.</p>
        <p>When a loft twists, check the start points first. Every package lets you set corresponding points or start points, and the principle is the same: before you loft, check where each profile starts.</p>
      </>,
    ),
    task: { label: t("可以自己把顶部起点转开 30° 以上，看侧面怎么扭", "Turn the top start point 30° or more yourself to watch the sides twist, if you like"), done: (s) => s.triedTwist },
    extra: ({ c }) => (
      <Predict
        question={t("把顶部圆的起点转 90°，其他都不变，放样会怎样？", "You rotate the top circle's start point by 90° and change nothing else. What happens to the loft?")}
        options={byLocale(
          ["没变化：圆怎么转都还是那个圆", "侧面扭起来，像拧过的毛巾", "放样失败，直接报错"],
          ["Nothing: a circle is the same circle however you turn it", "The sides twist, like a wrung-out towel", "The loft fails with an error"],
        )}
        answer={1}
        explain={t(
          "圆的形状没变，但对应关系变了：底部角点要连到转开 90° 的那个点上，每条连线都斜着走，侧面就扭了。",
          "The circle's shape hasn't changed, but the correspondence has: each corner at the bottom now connects to a point 90° further round, so every connecting line runs at a slant and the sides twist.",
        )}
        onReveal={() => c.twistTo(90)}
      />
    ),
  },
  {
    title: t("引导线：管住中间", "Guide curves: controlling the middle"),
    label: t("引导线", "Guide curve"),
    say: t(
      "截面只管两头，中间怎么走由软件插值。引导线穿过每个截面，侧面必须沿着它走：它往外弯，侧面就鼓出来。引导线碰不到截面，放样就失败。",
      "Profiles only control the ends; the software interpolates the middle. A guide curve passes through every profile, and the sides have to follow it: bow it out, and the sides bulge. If the guide curve misses a profile, the loft fails.",
    ),
    // 「它往外弯」 is a little past halfway.
    show: ({ c, at }) => at(0.53, () => c.bulgeTo(10)),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <ParamSlider
          className="px-0"
          label={t("引导线外凸", "Guide curve bulge")}
          value={s.bulge}
          min={-10}
          max={15}
          onChange={(v) => c.setBulge(v)}
          hint={t("负值是内收。截面不变，变的是中间。", "Negative values pull it inward. The profiles stay the same; only the middle changes.")}
        />
        <ParamSlider className="px-0" label={t("引导线顶端偏离截面", "Guide curve's top end off the profile")} value={s.miss} min={0} max={10} step={0.5} onChange={(v) => c.setMiss(v)} />
        {guideMisses(s) && (
          <Hint tone="warning">
            {t(
              `失败：引导线的顶端离顶部截面还差 ${fmt(s.miss)} mm，没碰到它。引导线要和每个截面相交，通常交在截面的顶点上；碰不到，侧面就没法同时贴着截面和引导线，放样算不出来。`,
              `Failed: the guide curve's top end is ${fmt(s.miss)} mm short of the top profile and doesn't touch it. A guide curve has to intersect every profile, usually at one of its vertices; if it misses, the sides can't follow both the profile and the guide, and the loft can't be computed.`,
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>这里四个角各有一条相同的引导线，图上只画出一条，它从方的角出发，落在圆的起点上。</p>
        <p>扫掠也能加引导线，让截面边走边变大小。</p>
      </>,
      <>
        <p>Each of the four corners has an identical guide curve; only one is drawn. It starts at a corner of the square and lands on the circle&apos;s start point.</p>
        <p>Sweeps can take guide curves too, so that the profile changes size as it travels.</p>
      </>,
    ),
    task: { label: t("可以自己改一次引导线的形状", "Change the shape of the guide curve yourself, if you like"), done: (s) => s.triedBulge },
  },
]

/** 思路卡: the order, how to ask an agent for these two parts, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "弯管：先在前视基准面上画路径，直线连着圆弧，拐角都倒圆角",
      "截面画在路径起点、垂直于路径，再扫掠",
      "扫掠前看路径最急的弯：弯曲半径要大于截面半径，最好 1.5 倍以上",
      "方变圆：在两个平行的基准面上分别画正方形和圆",
      "确认两个截面的起点对齐，再放样；中间要控制形状，加截面或引导线",
    ],
    prompt:
      "做两个零件，分开建。一、弯管：在前视基准面（XZ，Z 朝上）上画扫掠路径，从 (−60, 20) 水平到 (−15, 20)，斜着上到 (15, 80)，再水平到 (60, 80)，两个拐角倒 R24 的圆角；截面是直径 14 的圆，放在路径起点、垂直于路径，扫掠成实心管。二、方变圆接头：在上视基准面上画 40×40、关于原点对称的正方形；在往上偏移 60 的平行基准面上画直径 40、圆心在 Z 轴上的圆；两个截面放样连接，侧面不要扭。把管径、拐角圆角、正方形边长、圆的直径和高度做成参数。建完量一下两个零件的外形尺寸。",
    check: [
      "弯管：最急的那个弯，弯曲半径要大于管子半径（R24 对半径 7）；路径上有没倒圆角的尖角，那里一定自交",
      "截面在不在路径起点、和路径垂直：放歪了，管子会扫斜，或者直接失败",
      "方变圆有没有扭：侧面的线应该从方的角顺着上到圆上；扭成麻花，多半是两个截面的起点没对齐，不是截面太少",
      "用的特征对不对：粗细不变、沿曲线走的是扫掠；截面形状在变的是放样；直的圆轴拉伸或旋转就够了",
      "把管径加到 50（半径 25 大于 R24），重建应该报自交失败；agent 不该悄悄改掉路径或圆角，要它先说清楚",
    ],
  },
  {
    order: [
      "Bent tube: first sketch the path on the Front plane, straight lines joined by arcs, every corner rounded",
      "Draw the profile at the start of the path, perpendicular to it, then sweep",
      "Before sweeping, check the path's tightest bend: its radius must be larger than the profile's, preferably 1.5 times or more",
      "Square-to-round: sketch the square and the circle on two parallel datum planes",
      "Make sure the two profiles' start points line up, then loft; to control the middle, add profiles or guide curves",
    ],
    prompt:
      "Build two parts, separately. 1. A bent tube: on the Front plane (XZ, Z up), sketch the sweep path from (−60, 20) level to (−15, 20), up at a slant to (15, 80), then level to (60, 80), with both corners rounded R24. The profile is a ⌀14 circle at the start of the path, perpendicular to it; sweep it into a solid tube. 2. A square-to-round fitting: on the Top plane, sketch a 40×40 square symmetric about the origin; on a parallel plane offset 60 above it, sketch a ⌀40 circle centered on the Z axis; loft the two profiles, with no twist in the sides. Make the tube diameter, the corner radius, the square's side, the circle's diameter and the height parameters. Measure the overall size of both parts when you're done.",
    check: [
      "Tube: at the tightest bend, the bend radius must be larger than the tube's radius (R24 against 7); a sharp corner left unrounded in the path always self-intersects",
      "Is the profile at the start of the path, perpendicular to it? Placed askew, the tube sweeps skewed, or fails",
      "Is the square-to-round twisted? The side lines should run straight from the square's corners up to the circle; a rope-like twist almost always means the two profiles' start points don't line up, not that there are too few profiles",
      "Is it the right feature? Constant thickness along a curve is a sweep; a changing cross-section is a loft; a straight round shaft only needs an extrude or a revolve",
      "Set the tube diameter to 50 (radius 25, more than R24): the rebuild should fail with a self-intersection. The agent shouldn't quietly change the path or the corner radius; have it say so first",
    ],
  },
)

const lesson: LessonDef<SweepLoftState, SweepLoftScene> = {
  id: "sweep-loft",
  codes: ["1.2.8"],
  title: t("扫掠与放样", "Sweep and loft"),
  create: (v, emit) => new SweepLoftScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "扫掠 = 截面 + 路径：截面放在路径起点并垂直于路径，路径的弯曲半径要大于截面半径",
      "放样 = 两个以上截面之间过渡：各截面的起点（对应点）不对齐就会扭",
      "截面只管两头，中间的走向用更多截面或引导线来控制",
    ],
    [
      "Sweep = profile + path: the profile sits at the start of the path, perpendicular to it, and the path's bend radius must be larger than the profile radius",
      "Loft = a transition between two or more profiles: if their start points (corresponding points) don't line up, it twists",
      "Profiles only control the ends; control the middle with more profiles or with guide curves",
    ],
  ),
  next: {
    to: "/learn/teardown/mug",
    label: t("马克杯拆解", "Mug teardown"),
    text: t("杯把就是一次扫掠：看截面和路径在真实零件里怎么放。", "The handle is a single sweep: see how the profile and the path are placed in a real part."),
  },
  overlay: ({ s }) => (
    <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-2">
      {s.step <= 2 ? (
        <>
          <SceneChip>{t("草图1 路径 · 前视基准面 XZ", "Sketch1 path · Front plane XZ")}</SceneChip>
          <SceneChip tone={isTight(s) ? undefined : "primary"} className={isTight(s) ? "text-destructive" : undefined}>
            {isTight(s) ? t("扫掠失败：自交", "Sweep failed: self-intersection") : t(`扫掠 ${s.sweep}%`, `Sweep ${s.sweep}%`)}
          </SceneChip>
        </>
      ) : (
        <>
          <SceneChip>
            {s.sections} {t("个截面", "profiles")}
          </SceneChip>
          {guideMisses(s) ? (
            <SceneChip className="text-destructive">{t("放样失败", "Loft failed")}</SceneChip>
          ) : (
            <SceneChip tone="primary">
              {t("放样", "Loft")} {s.loft}%
            </SceneChip>
          )}
        </>
      )}
    </div>
  ),
}

export default lesson
