import * as React from "react"
import { CircleCheck, CircleDashed } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, SceneChip } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import type { ViewName } from "@/three/viewer"
import { CoordinatesScene, lyingDown, type CoordState, type Hand, type Up } from "./coordinates.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 0.1.1 · 0.1.2 「坐标系与视图」: axes and the right-hand rule, orbit / pan / zoom about a center, the
 * standard views, finding a face with them, Z-up vs Y-up, and a part that lies down when brought across.
 * Played step by step (docs/specs/2026-11-30-lesson-playback.md): each step acts its change out, its
 * key setting can be turned, a left-handed frame, a center off the part and a Z-up part read as Y-up
 * each show how they go wrong, and the idea card says how to ask an agent for the L-block shown here.
 */

function Checklist({ items }: { items: [string, boolean][] }) {
  return (
    <ul className="mt-3 space-y-1.5 text-body">
      {items.map(([text, done]) => (
        <li key={text} className={cn("flex items-center gap-2", done ? "text-foreground" : "text-muted-foreground")}>
          {done ? <CircleCheck className="size-4 text-success" /> : <CircleDashed className="size-4 text-faint-foreground" />}
          {text}
        </li>
      ))}
    </ul>
  )
}

const AXES = [
  { name: "X", line: "stroke-axis-x", text: "fill-axis-x" },
  { name: "Y", line: "stroke-axis-y", text: "fill-axis-y" },
  { name: "Z", line: "stroke-axis-z", text: "fill-axis-z" },
]

/**
 * The lesson's own axis triad, replacing the viewer's (which always shows the site's right-handed Z-up
 * world). It follows the model frame, so in Y-up mode, or left-handed, the corner indicator agrees with
 * the big arrows. It sits above the play bar.
 */
function ModelTriad({ c }: { c: CoordinatesScene }) {
  const lines = React.useRef<(SVGLineElement | null)[]>([])
  const labels = React.useRef<(SVGTextElement | null)[]>([])
  React.useEffect(
    () =>
      c.onCamera(() => {
        c.screenAxes().forEach((p, i) => {
          lines.current[i]?.setAttribute("x2", String(28 + p.x * 18))
          lines.current[i]?.setAttribute("y2", String(28 + p.y * 18))
          labels.current[i]?.setAttribute("x", String(28 + p.x * 25))
          labels.current[i]?.setAttribute("y", String(28 + p.y * 25 + 4))
        })
      }),
    [c],
  )
  return (
    <svg viewBox="0 0 56 56" className="pointer-events-none absolute bottom-16 left-3 size-14 rounded-md bg-scene" aria-hidden>
      {AXES.map((a, i) => (
        <g key={a.name}>
          <line
            ref={(el) => {
              lines.current[i] = el
            }}
            x1="28"
            y1="28"
            x2="28"
            y2="28"
            className={a.line}
            strokeWidth="2"
            strokeLinecap="round"
          />
          <text
            ref={(el) => {
              labels.current[i] = el
            }}
            textAnchor="middle"
            className={cn("text-caption font-semibold", a.text)}
          >
            {a.name}
          </text>
        </g>
      ))}
    </svg>
  )
}

const UP_OPTIONS: { value: Up; label: string }[] = [
  { value: "z", label: t("Z 朝上", "Z up") },
  { value: "y", label: t("Y 朝上", "Y up") },
]

const HAND_OPTIONS: { value: Hand; label: string }[] = [
  { value: "right", label: t("右手系", "Right-handed") },
  { value: "left", label: t("左手系", "Left-handed") },
]

const VIEW_SHORT: Record<ViewName, string> = byLocale(
  { front: "前", back: "后", left: "左", right: "右", top: "上", bottom: "下", iso: "等轴测" },
  { front: "Front", back: "Back", left: "Left", right: "Right", top: "Top", bottom: "Bottom", iso: "Iso" },
)

/** Where each view stands to look (the viewport's chip). */
const VIEW_FROM: Record<ViewName, string> = byLocale(
  { front: "前视图 · 从 −Y 看", back: "后视图 · 从 +Y 看", left: "左视图 · 从 −X 看", right: "右视图 · 从 +X 看", top: "上视图 · 从 +Z 看", bottom: "下视图 · 从 −Z 看", iso: "等轴测" },
  { front: "Front · from −Y", back: "Back · from +Y", left: "Left · from −X", right: "Right · from +X", top: "Top · from +Z", bottom: "Bottom · from −Z", iso: "Isometric" },
)

/** What a view looks straight at, on this part. */
const VIEW_FACES: Record<ViewName, string> = byLocale(
  {
    front: "前视图从 −Y 看，正对朝 −Y 的面：零件的前面。",
    back: "后视图从 +Y 看，正对朝 +Y 的面。站到背面看，X 就朝左了。",
    left: "左视图从 −X 看，正对朝 −X 的面：立板外侧的端面，孔就开在这里。",
    right: "右视图从 +X 看，正对所有朝 +X 的面：底板的右端面，和立板朝里的那一面。",
    top: "上视图从 +Z 往下看，正对朝 +Z 的面：底板顶面和立板顶面。",
    bottom: "下视图从 −Z 往上看，正对底面。",
    iso: "等轴测斜着看，三个方向的面各露一部分，没有哪个面是正对着的。",
  },
  {
    front: "The front view looks from −Y, straight at the faces pointing −Y: the part's front.",
    back: "The back view looks from +Y, straight at the faces pointing +Y. Seen from behind, X points left.",
    left: "The left view looks from −X, straight at the faces pointing −X: the upright's outer end, where the hole is.",
    right: "The right view looks from +X, straight at every face pointing +X: the base's right end and the upright's inner face.",
    top: "The top view looks down from +Z, straight at the faces pointing +Z: the tops of the base and the upright.",
    bottom: "The bottom view looks up from −Z, straight at the bottom face.",
    iso: "Isometric looks at a slant: it shows part of the faces in three directions, and none of them straight on.",
  },
)

/** Whether the hole can be seen from a view. */
const HOLE_IN_VIEW: Record<ViewName, string> = byLocale(
  {
    front: "前视图里孔被挡住了。工程图上，被挡住的孔画成虚线。",
    back: "后视图里孔被挡住了。",
    left: "左视图正对朝 −X 的面：孔是一个整圆，看得清清楚楚。",
    right: "右视图从另一头看，孔在零件背面，被挡住了。",
    top: "上视图里孔被挡住了。工程图上，被挡住的孔画成虚线。",
    bottom: "下视图里孔被挡住了。",
    iso: "等轴测从 +X 这一侧斜着看，朝 −X 的面背对着你，孔看不到。",
  },
  {
    front: "In the front view the hole is hidden. A drawing shows a hidden hole with dashed lines.",
    back: "In the back view the hole is hidden.",
    left: "The left view faces the −X side: the hole is a full circle, plain to see.",
    right: "The right view looks from the other end: the hole is on the far side, hidden.",
    top: "In the top view the hole is hidden. A drawing shows a hidden hole with dashed lines.",
    bottom: "In the bottom view the hole is hidden.",
    iso: "Isometric looks from the +X side at a slant: the −X face is turned away, so the hole doesn't show.",
  },
)

/** The six views laid out like an unfolded view cube, isometric in the corner. */
const VIEW_GRID: (ViewName | null)[] = [null, "top", null, "iso", "left", "front", "right", "back", null, "bottom", null, null]

function ViewPicker({ view, onPick }: { view: ViewName | null; onPick: (v: ViewName) => void }) {
  return (
    <div role="group" aria-label={t("视图", "Views")} className="mt-2 grid grid-cols-4 gap-1">
      {VIEW_GRID.map((v, i) =>
        v ? (
          <Button key={v} size="sm" variant="secondary" aria-pressed={view === v} className={cn("px-1", view === v && "border-primary bg-selected text-primary")} onClick={() => onPick(v)}>
            {VIEW_SHORT[v]}
          </Button>
        ) : (
          <span key={`gap-${i}`} />
        ),
      )}
    </div>
  )
}

const STEPS: StepDef<CoordState, CoordinatesScene>[] = [
  {
    title: t("三根轴与右手定则", "Three axes and the right-hand rule"),
    label: t("右手定则", "Right hand"),
    say: t(
      "每个零件都有自己的坐标系：一个原点，三根互相垂直的轴，X 红、Y 绿、Z 蓝。Z 朝哪边由右手定则决定：拇指指向 X，食指指向 Y，中指指的就是 Z。",
      "Every part has its own coordinate system: an origin and three perpendicular axes, X red, Y green, Z blue. The right-hand rule decides which way Z points: thumb along X, index finger along Y, and your middle finger points along Z.",
    ),
    show: ({ c, at }) => {
      // Beats land on their words in the narration: 拇指 → X, 食指 → Y, 中指 → Z grows.
      at(0.7, () => c.pulse(0))
      at(0.79, () => c.pulse(1))
      at(0.87, () => c.showZ())
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("坐标系", "Frame")}</span>
          <Segmented size="sm" aria-label={t("坐标系", "Frame")} value={s.hand} onValueChange={(h) => c.setHand(h)} options={HAND_OPTIONS} />
        </div>
        {s.hand === "left" && (
          <Hint tone="warning">
            {t(
              "左手系里，X、Y 不变，Z 指向反面。常见的 CAD 软件都用右手系；把左手系的坐标原样读进来，零件就成了自己的镜像。",
              "In a left-handed frame X and Y stay put and Z points the other way. Common CAD software is right-handed; read left-handed coordinates in as they are, and the part comes out as its own mirror image.",
            )}
          </Hint>
        )}
      </div>
    ),
    body: byLocale(
      <>
        <p>几乎所有 CAD 软件都用同一套颜色：X 红、Y 绿、Z 蓝。</p>
        <p>三根轴的方向遵守右手定则：右手拇指指向 X，食指指向 Y，中指自然伸出的方向就是 Z。写成式子是 Z = X × Y。</p>
      </>,
      <>
        <p>Almost every CAD package colors the axes the same way: X red, Y green, Z blue.</p>
        <p>Their directions follow the right-hand rule: point your right thumb along X and your index finger along Y, and your middle finger, held out naturally, points along Z. As a formula, Z = X × Y.</p>
      </>,
    ),
    task: { label: t("可以自己比一下右手，在视图里点出 Z 轴的正方向", "Try it with your right hand, and click the positive Z direction in the view"), done: (s) => s.zFound },
    extra: ({ s, c }) => (
      <>
        {s.zShown && !s.zFound && (
          <Button size="sm" variant="secondary" className="mt-3" onClick={() => c.hideZ()}>
            {t("藏起 Z 轴自己找", "Hide Z to find it")}
          </Button>
        )}
        {s.wrongZ && !s.zFound && (
          <Hint tone="warning">{t("这边是 −Z。拇指朝红色的 X，食指朝绿色的 Y，中指朝哪边？", "That's −Z. Thumb toward the red X, index finger toward the green Y: which way does your middle finger point?")}</Hint>
        )}
        {s.zFound && <Hint>{t("对。Z = X × Y，这三根轴构成一个右手坐标系。", "Right. Z = X × Y: the three axes form a right-handed coordinate system.")}</Hint>}
        <Predict
          question={t("X 轴朝右、Z 轴朝上，按右手定则，Y 轴朝哪？", "X points right and Z points up. By the right-hand rule, which way does Y point?")}
          options={byLocale(["朝屏幕外，指向你", "朝屏幕里，远离你", "朝下"], ["Out of the screen, toward you", "Into the screen, away from you", "Down"])}
          answer={1}
          explain={t(
            "拇指朝右（X）、中指朝上（Z），食指就指向屏幕里面。这正是 Z 朝上软件的前视图：Y 轴指向远处，在画面里缩成一个点。",
            "Thumb right (X), middle finger up (Z): your index finger points into the screen. That is exactly the front view in a Z-up package, with the Y axis pointing away from you, shrunk to a dot.",
          )}
          onReveal={() => {
            c.setHand("right")
            c.showZ()
            c.view("front")
          }}
        />
      </>
    ),
  },
  {
    title: t("转、移、缩放", "Orbit, pan, zoom"),
    label: t("视图操作", "Navigate"),
    say: t(
      "看 3D 只有三个动作：旋转，绕着中心转；平移，把中心挪开；缩放，拉近拉远。动的是相机，零件没动。中心挪远了再转，零件会甩出画面；把中心挪回零件上就好。",
      "Looking at 3D takes three moves: orbit turns around a center, pan moves that center, zoom goes closer or farther. The camera moves, the part doesn't. Move the center far off and then orbit, and the part swings out of view; bring the center back onto the part.",
    ),
    show: ({ c, at }) => {
      // 旋转 · 平移 · 缩放 · 动的是相机 · 中心挪远了 · 再转 (the part swings out) · 把中心挪回.
      at(0.11, () => c.glide({ orbit: 50 }))
      at(0.255, () => c.glide({ pan: 60 }))
      at(0.405, () => c.glide({ zoom: 0.65 }))
      at(0.53, () => c.glide({ orbit: 0, pan: 0, zoom: 1 }))
      at(0.67, () => c.glide({ pan: 180 }, 800))
      at(0.72, () => c.glide({ orbit: 150 }, 1400))
      at(0.86, () => c.glide({ pan: 0 }, 1100))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("绕中心转", "Turn about the center")} unit="°" value={s.orbit} min={-180} max={180} onChange={(v) => c.turn(v)} />
        <ParamSlider className="px-0" label={t("中心沿 X 挪开", "Move the center along X")} value={s.pan} min={0} max={200} onChange={(v) => c.shift(v)} />
        {s.lost && (
          <Hint tone="warning">
            {t(
              "旋转绕的是中心。中心挪到零件外面，一转，零件就绕着它甩出画面。把中心挪回零件上（拉回 0），零件就回来了。",
              "Orbiting turns about the center. Move the center off the part, and a turn swings the part around it and out of view. Bring the center back onto the part (back to 0) and the part returns.",
            )}
          </Hint>
        )}
      </>
    ),
    body: byLocale(
      <>
        <p>旋转绕着看的中心转，平移把这个中心挪开，缩放把相机拉近拉远。零件和坐标轴一直没动。</p>
        <p>在这里：左键拖动旋转，右键拖动平移，滚轮缩放。视图方块下面的小房子回到等轴测方向。</p>
      </>,
      <>
        <p>Orbit turns around the point you look at, pan moves that point, and zoom moves the camera closer or farther. The part and the axes never move.</p>
        <p>Here, drag with the left button to orbit, drag with the right button to pan, and scroll to zoom. The little house under the view cube turns back to the isometric direction.</p>
      </>,
    ),
    task: {
      label: t("可以用鼠标试试：转、平移、缩放各一下，再点小房子回到等轴测", "Try it with the mouse: orbit, pan and zoom once each, then click the little house to go back to isometric"),
      done: (s) => s.orbited && s.panned && s.zoomed && s.backToIso,
    },
    extra: ({ s }) => (
      <Checklist
        items={[
          [t("旋转", "Orbit"), s.orbited],
          [t("平移", "Pan"), s.panned],
          [t("缩放", "Zoom"), s.zoomed],
          [t("回到等轴测", "Back to isometric"), s.backToIso],
        ]}
      />
    ),
    note: t(
      "每个软件的鼠标习惯不同：SOLIDWORKS 中键拖动旋转、Ctrl + 中键平移；Fusion 中键平移、Shift + 中键旋转；Onshape 右键拖动旋转、中键平移。滚轮都是缩放。",
      "Each package uses the mouse its own way. SOLIDWORKS: middle-drag to orbit, Ctrl + middle-drag to pan. Fusion: middle-drag to pan, Shift + middle-drag to orbit. Onshape: right-drag to orbit, middle-drag to pan. In all of them the scroll wheel zooms.",
    ),
  },
  {
    title: t("标准视图", "Standard views"),
    label: t("标准视图", "Views"),
    say: t(
      "视图方块把常用方向固定下来：前、后、左、右、上、下六个正视图，加上等轴测。视图的名字说的是站在哪边看：右视图，就是站在正 X 那一侧往回看，正对所有朝正 X 的面。",
      "The view cube pins down the common directions: six straight-on views, front, back, left, right, top and bottom, plus isometric. A view is named for where you stand: the right view looks back from the plus X side, straight at every face that points plus X.",
    ),
    show: ({ c, at }) => {
      // 前 · 上 · 右视图.
      at(0.165, () => c.showView("front"))
      at(0.295, () => c.showView("top"))
      at(0.625, () => c.showView("right"))
    },
    params: ({ s, c }) => (
      <>
        <ViewPicker view={s.view} onPick={(v) => c.view(v)} />
        <Hint>{s.view ? VIEW_FACES[s.view] : t("现在不在标准视图上：点一个视图。", "You're between views: pick one.")}</Hint>
      </>
    ),
    body: byLocale(
      <>
        <p>转来转去容易迷路。右上角的视图方块把常用方向固定下来：点方块的一个面，相机就转到正对那一面的方向。</p>
        <p>视图的名字说的是「站在哪边看」：右视图，就是站在 +X 那一侧往回看。</p>
      </>,
      <>
        <p>Orbiting around, it's easy to get lost. The view cube at the top right pins down the common directions: click a face of the cube and the camera turns to look squarely at that side.</p>
        <p>A view is named for “where you stand to look”: the right view is what you see standing on the +X side, looking back toward the origin.</p>
      </>,
    ),
    task: { label: t("可以自己用视图方块转到右视图（先转开一点再点）", "Try using the view cube to reach the right view (orbit away a little first)"), done: (s) => s.atRight },
    extra: ({ c }) => (
      <Predict
        question={t("相机放在 +X 方向、朝原点看过去，看到的是哪个视图？", "The camera sits out along +X, looking toward the origin. Which view is that?")}
        options={byLocale(["前视图", "右视图", "左视图"], ["Front view", "Right view", "Left view"])}
        answer={1}
        explain={t(
          "从 +X 往 −X 看就是右视图。看到的是所有朝 +X 的面：底板的右端面，和立板朝里的那一面。",
          "Looking from +X toward −X gives the right view. You see every face that points +X: the right end of the base, and the inner face of the upright.",
        )}
        onReveal={() => c.view("right")}
      />
    ),
  },
  {
    title: t("用视图找面", "Finding a face with the views"),
    label: t("找面", "Find a face"),
    say: t(
      "零件上有一个盲孔，从等轴测看不到。每个正视图只正对一组朝向相同的面，挨个换着看：前视图没有，上视图也没有，左视图正对朝负 X 的面，孔就在这里。",
      "The part has a blind hole you can't see from isometric. Each straight-on view faces one set of faces pointing the same way, so try them in turn: not in the front view, not in the top view; the left view faces the minus X side, and there it is.",
    ),
    show: ({ c, at }) => {
      // 前视图没有 · 上视图也没有 · 左视图正对.
      at(0.555, () => c.showView("front"))
      at(0.625, () => c.showView("top"))
      at(0.715, () => c.showView("left"))
    },
    params: ({ s, c }) => (
      <>
        <ViewPicker view={s.view} onPick={(v) => c.view(v)} />
        <Hint>{s.view ? HOLE_IN_VIEW[s.view] : t("转到一个正视图看看。", "Turn to a straight-on view.")}</Hint>
      </>
    ),
    body: byLocale(
      <>
        <p>每个正视图都正对一组朝向相同的面：前视图正对朝 −Y 的面，右视图正对朝 +X 的面。孔开在朝 −X 的面上，只有左视图能正对它。</p>
        <p>视图方块只露出朝着你的几面。想点「左」或「后」，先把画面转过去一点。</p>
      </>,
      <>
        <p>Each straight-on view looks squarely at the faces that point one way: the front view at faces pointing −Y, the right view at faces pointing +X. The hole is in a face pointing −X, and only the left view looks straight at it.</p>
        <p>The view cube only shows the faces turned toward you. To click “Left” or “Back”, orbit the view a little first.</p>
      </>,
    ),
    task: { label: t("可以在视图里点几个面，看它们各朝哪边，再点带孔的那个面", "Click a few faces in the view to see which way each points, then the face with the hole"), done: (s) => s.foundHole },
    extra: ({ s }) => (
      <>
        {s.wrongFace && !s.foundHole && (
          <Hint tone="warning">{byLocale(<>这个面朝 {s.wrongFace}，上面没有孔。换个方向看看。</>, <>This face points {s.wrongFace} and has no hole. Look from another direction.</>)}</Hint>
        )}
        {s.foundHole && (
          <Hint>
            {t(
              "找到了。这个面朝 −X，只有左视图能正对它。在前视图和上视图里，这个孔被挡住，工程图上要画成虚线。",
              "Found it. This face points −X, so only the left view looks straight at it. In the front and top views the hole is hidden, and a drawing shows it with dashed hidden lines.",
            )}
          </Hint>
        )}
      </>
    ),
  },
  {
    title: t("Z 朝上，还是 Y 朝上", "Z up, or Y up?"),
    label: t("Z 朝上", "Z up"),
    say: t(
      "哪根轴算「上」，各家软件约定不同：Onshape、Fusion、NX 默认 Z 朝上，SOLIDWORKS 默认 Y 朝上。切到 Y 朝上，零件没动，坐标轴转了 90 度，水平的上视基准面就从 XY 变成了 XZ。",
      "Which axis counts as up depends on the software: Onshape, Fusion and NX are Z-up by default, SOLIDWORKS is Y-up. Switch to Y-up: the part stays put, the axes turn 90°, and the horizontal Top plane changes from XY to XZ.",
    ),
    // 切到 Y 朝上.
    show: ({ c, at }) => at(0.53, () => c.setUp("y")),
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="flex items-center gap-3">
          <span className="text-small font-medium">{t("向上轴", "Up axis")}</span>
          <Segmented size="sm" aria-label={t("向上轴", "Up axis")} value={s.up} onValueChange={(u) => c.setUp(u)} options={UP_OPTIONS} />
        </div>
        <Hint>
          {s.up === "y"
            ? t(
                "Y 朝上时，从上往下看到的是 XZ 平面。教程说「在上视基准面上画草图」，换一个软件，可能是另一对轴。",
                "With Y up, looking down from the top shows the XZ plane. When a tutorial says “sketch on the Top plane”, in another package that may be a different pair of axes.",
              )
            : t("Z 朝上时，水平的上视基准面是 XY，竖着的前视基准面是 XZ。", "With Z up, the horizontal Top plane is XY and the upright Front plane is XZ.")}
        </Hint>
      </div>
    ),
    body: byLocale(
      <>
        <p>零件放在桌上，「上」是哪根轴，各家软件的约定不同。Onshape、Fusion、Rhino、NX、build123d 默认 Z 朝上；SOLIDWORKS 默认 Y 朝上。</p>
        <p>零件没动，坐标轴转了 90°。水平的那块「上视基准面」从 XY 变成了 XZ。</p>
      </>,
      <>
        <p>With a part sitting on a table, which axis is “up” depends on the software's convention. Onshape, Fusion, Rhino, NX and build123d are Z-up by default; SOLIDWORKS is Y-up.</p>
        <p>The part stays put while the axes turn 90°. The horizontal “Top plane” changes from XY to XZ.</p>
      </>,
    ),
    task: { label: t("可以切到 Y 朝上，再用视图方块看一次「上」", "Switch to Y up, then use the view cube to look from “Top”"), done: (s) => s.topInY },
    extra: ({ s, c }) => (
      <>
        {s.topInY && (
          <Hint>{t("从上往下看，水平的这块是 XZ：在 Y 朝上的软件里，它才是上视基准面。", "Looking down, the horizontal plane is XZ: in a Y-up package, that is the Top plane.")}</Hint>
        )}
        <Predict
          question={t("在 SOLIDWORKS 里新建零件，水平的「上视基准面」是哪个平面？", "In a new SOLIDWORKS part, which plane is the horizontal “Top Plane”?")}
          options={byLocale(["XY 平面", "XZ 平面", "YZ 平面"], ["The XY plane", "The XZ plane", "The YZ plane"])}
          answer={1}
          explain={t(
            "SOLIDWORKS 默认 Y 轴朝上，水平面是 XZ，前视基准面才是 XY。在 Onshape 这类 Z 朝上的软件里，上视基准面是 XY。",
            "SOLIDWORKS is Y-up by default, so the horizontal plane is XZ, and it's the Front Plane that is XY. In a Z-up package such as Onshape, the Top plane is XY.",
          )}
          onReveal={() => c.setUp("y")}
        />
      </>
    ),
    note: t(
      "Fusion 新建设计默认 Z 朝上，可以在首选项「常规 › 默认建模方向」里改成 Y 朝上，只影响之后新建的设计。早期的 Fusion 默认 Y 朝上，跟老教程做时先对一下。",
      "New Fusion designs are Z-up by default. You can switch to Y-up in Preferences under “General › Default modeling orientation”; it only affects designs you create afterward. Early versions of Fusion were Y-up by default, so check this before you follow an old tutorial.",
    ),
  },
  {
    title: t("导进来，零件躺倒了", "Imported, and lying down"),
    label: t("导入", "Import"),
    say: t(
      "从 Z 朝上的软件把零件原样导进 Y 朝上的软件，坐标值没变，原来朝上的正 Z 现在指向前方，零件就躺倒了。导入时选对向上轴，或者绕 X 转 90 度，就能摆正。",
      "Bring a part from a Z-up package into a Y-up one as it is: the numbers don't change, but the +Z that pointed up now points to the front, so the part lies down. Pick the up axis when you import, or turn it 90° about X, and it stands up again.",
    ),
    show: ({ c, at }) => {
      // 指向前方 (tips over before 躺倒) · 或者绕 X 转 90 度 (stands up by 摆正).
      at(0.47, () => c.setAsIs(true))
      at(0.765, () => c.setAsIs(false))
    },
    params: ({ s, c }) => (
      <div className="mt-2 space-y-2">
        <div className="flex items-center gap-3">
          <span className="w-14 shrink-0 text-small font-medium">{t("这边", "Here")}</span>
          <Segmented size="sm" aria-label={t("向上轴", "Up axis")} value={s.up} onValueChange={(u) => c.setUp(u)} options={UP_OPTIONS} />
        </div>
        <div className="flex items-center gap-3">
          <span className="w-14 shrink-0 text-small font-medium">{t("导入", "Import")}</span>
          <Segmented
            size="sm"
            aria-label={t("导入方式", "Import")}
            value={s.asIs ? "as-is" : "upright"}
            onValueChange={(v) => c.setAsIs(v === "as-is")}
            options={[
              { value: "as-is", label: t("坐标原样", "As it is") },
              { value: "upright", label: t("摆正", "Stood up") },
            ]}
          />
        </div>
        {lyingDown(s) ? (
          <Hint tone="warning">
            {t(
              "坐标值原样搬过来，原来朝上的 +Z 在 Y 朝上的软件里指向前方，零件就躺倒了。导入时选好向上轴，或者绕 X 转 90° 摆正。",
              "Carried over as they are, the coordinates put the old +Z, which was up, toward the front in a Y-up package, so the part lies down. Pick the up axis when you import, or turn it 90° about X to stand it up.",
            )}
          </Hint>
        ) : s.up === "z" && s.asIs ? (
          <Hint>{t("两边都是 Z 朝上，坐标原样导进来，零件照样立着。", "Both sides are Z-up: brought over as it is, the part still stands.")}</Hint>
        ) : null}
      </div>
    ),
    body: byLocale(
      <>
        <p>坐标值没变，变的是对「上」的约定。零件是按 Z 朝上建的，它的高度在 +Z 上；到了 Y 朝上的软件里，+Z 指向前方，零件就像躺倒了。</p>
        <p>文件没坏，单位也没错。导入时选好向上轴，或者转 90° 摆正即可。</p>
      </>,
      <>
        <p>The coordinates didn't change; the convention for “up” did. The part was built Z-up, with its height along +Z; in a Y-up package +Z points to the front, so the part looks as if it's lying down.</p>
        <p>The file isn't damaged and the units are fine. Choose the up axis when you import, or rotate the part 90° to stand it up.</p>
      </>,
    ),
    task: { label: t("可以切回 Z 朝上，再选「坐标原样」：零件还躺着吗？", "Switch back to Z up and choose “As it is”: is the part still lying down?"), done: (s) => s.up === "z" && s.asIs },
  },
]

/** 思路卡: the order, how to ask an agent for the L-block shown here, what to check in what comes back. */
const IDEA: Idea = byLocale(
  {
    order: [
      "先定方向：Z 朝上，单位 mm，原点放在底面中心",
      "在前视基准面 XZ 上画 L 形轮廓：底板长 60、厚 12；立板在负 X 端，厚 12，顶到 Z = 44",
      "轮廓两侧对称拉伸 40：Y 从 −20 到 20，底面落在 XY 上",
      "在朝 −X 的端面上开盲孔：直径 12、深 8，中心在 Y = 0、Z = 30",
      "用六个正视图各看一眼：孔只在左视图里正对着你",
    ],
    prompt:
      "建一个 L 形块，Z 朝上，单位 mm，原点在底面中心。在前视基准面（XZ）上画 L 形轮廓：底板沿 X 从 −30 到 30、厚 12（Z 从 0 到 12）；立板在负 X 端，X 从 −30 到 −18，顶面到 Z = 44。把轮廓两侧对称拉伸 40（Y 从 −20 到 20）。在朝 −X 的端面上开一个直径 12、深 8 的盲孔，孔轴沿 X，中心在 Y = 0、Z = 30。不要圆角和倒角。建完量一下外形尺寸，再给我前视、上视、左视三张图。",
    check: [
      "外形是不是 60 × 40 × 44：让它量出来，别只看截图",
      "方向对不对：零件立着，底面在 XY 上。前视图里 X 朝右、Z 朝上，+Y 指向屏幕里面；立板应在左边，在右边就是 X 反了",
      "孔在哪个面：只有左视图（从 −X 看）正对着它；前视图、上视图里它被挡住，工程图上画成虚线",
      "「上视基准面」是哪个：Z 朝上时是 XY；SOLIDWORKS 默认 Y 朝上，它的上视基准面是 XZ。说需求时连轴名一起说，别只说「上视」",
      "导进别的软件后零件躺倒了：文件没坏，是两边的向上轴不同；导入时选好向上轴，或者绕 X 转 90°",
    ],
  },
  {
    order: [
      "Settle the orientation first: Z up, millimeters, origin at the center of the bottom face",
      "On the Front plane, XZ, sketch the L profile: a base 60 long and 12 thick; an upright at the −X end, 12 thick, up to Z = 44",
      "Extrude the profile 40, symmetric: Y from −20 to 20, the bottom face on XY",
      "Put a blind hole in the end face pointing −X: 12 across, 8 deep, centered at Y = 0, Z = 30",
      "Look from each of the six straight-on views: only the left view faces the hole",
    ],
    prompt:
      "Build an L-shaped block, Z up, in millimeters, with the origin at the center of the bottom face. On the Front plane (XZ), sketch the L profile: a base along X from −30 to 30, 12 thick (Z from 0 to 12); an upright at the −X end, X from −30 to −18, with its top at Z = 44. Extrude the profile 40, symmetric (Y from −20 to 20). In the end face pointing −X, add a blind hole 12 in diameter and 8 deep, its axis along X, centered at Y = 0, Z = 30. No fillets or chamfers. When you're done, measure the overall size and give me the front, top and left views.",
    check: [
      "Is it 60 × 40 × 44? Have it measured, don't go by a screenshot",
      "Is it the right way round? It stands with its bottom on XY. In the front view X points right, Z up, and +Y into the screen; the upright should be on the left. On the right means X is flipped",
      "Which face has the hole? Only the left view (from −X) looks straight at it; in the front and top views it's hidden, and a drawing shows it dashed",
      "Which plane is the “Top plane”? With Z up it's XY; SOLIDWORKS is Y-up by default, and its Top plane is XZ. Name the axes when you ask, not just “top”",
      "Lying down after an import into another package? The file is fine; the two use different up axes. Pick the up axis when you import, or turn it 90° about X",
    ],
  },
)

const lesson: LessonDef<CoordState, CoordinatesScene> = {
  id: "coordinates",
  codes: ["0.1.1", "0.1.2"],
  title: t("坐标系与视图", "Coordinate systems and views"),
  create: (v, emit) => new CoordinatesScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    [
      "X 红、Y 绿、Z 蓝，三根轴的方向由右手定则决定",
      "视图名说的是从哪一侧看：右视图从 +X 往回看，正对朝 +X 的面",
      "Z 朝上还是 Y 朝上因软件而异，「上视基准面」可能是 XY，也可能是 XZ",
    ],
    [
      "X is red, Y green, Z blue, and the right-hand rule sets which way each axis points",
      "A view is named for the side you look from: the right view looks back from +X, straight at the faces that point +X",
      "Z-up or Y-up depends on the software, so the “Top plane” can be XY or XZ",
    ],
  ),
  next: {
    to: "/learn/lesson/datum-planes",
    label: t("基准面", "Datum planes"),
    text: t("有了坐标系，再看建模的第一块参照。", "With the coordinate system in place, meet the first reference you model from."),
  },
  triad: false,
  overlay: ({ s, c }) => (
    <>
      {(s.step === 2 || s.step === 3) && s.view && (
        <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
          <SceneChip tone="primary">{VIEW_FROM[s.view]}</SceneChip>
        </div>
      )}
      {s.step >= 4 && (
        <div className="pointer-events-none absolute left-3 top-3 flex gap-2">
          <SceneChip tone="primary">{s.up === "z" ? t("Z 朝上 · Onshape、Fusion、NX", "Z up · Onshape, Fusion, NX") : t("Y 朝上 · SOLIDWORKS 默认", "Y up · SOLIDWORKS default")}</SceneChip>
        </div>
      )}
      <ModelTriad c={c} />
    </>
  ),
}

export default lesson
