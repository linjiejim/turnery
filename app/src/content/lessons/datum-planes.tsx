import * as React from "react"
import { Crosshair, FlipHorizontal2, PenLine, Square } from "lucide-react"
import { cn } from "@/lib/utils"
import { Segmented } from "@/components/ui/segmented"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict } from "@/components/lesson-ui"
import { byLocale, t } from "@/lib/i18n"
import type { Idea } from "@/components/play/idea-card"
import {
  ANGLE_SHOWN,
  DatumPlanesScene,
  OFFSET_MOVE,
  OFFSET_SHOWN,
  PLANE_NAMES,
  WIDTH_SHOWN,
  mirrorFault,
  mirrorX,
  type DatumState,
  type MirrorRef,
  type PlaneId,
} from "./datum-planes.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 0.1.3 「基准面」: default planes, offset, angle, mid-plane, and a sketch that follows its datum. Played step
 * by step (docs/specs/2026-11-30-lesson-playback.md): each step acts out its plane, the offset, angle and
 * width can be turned, a boss mirrored about the wrong plane lands off centre or off the block, and the
 * idea card says how to ask an agent for a block whose sketches and mirror hang on the right planes.
 */

const PLANE_TEXT: Record<PlaneId, string> = byLocale(
  {
    XY: "水平的那块。零件的底面轮廓、俯视形状常画在这里。",
    XZ: "竖直，正对前方。零件的正面轮廓、回转体的半截面常画在这里。",
    YZ: "竖直，朝向右侧。零件的侧面轮廓画在这里。",
  },
  {
    XY: "The horizontal one. The outline of a part's base, or its shape seen from above, usually goes here.",
    XZ: "Vertical, facing the front. A part's front outline, or the half cross-section of a revolved part, usually goes here.",
    YZ: "Vertical, facing the right. A part's side outline goes here.",
  },
)

const STEPS: StepDef<DatumState, DatumPlanesScene>[] = [
  {
    title: t("三个默认基准面", "The three default datum planes"),
    label: t("基准面", "Datums"),
    say: t(
      "新建零件，先有一个原点和三个互相垂直的基准面。Z 朝上时，水平的是上视基准面 XY，正对前方的是前视 XZ，朝右的是右视 YZ。改模型时它们不会动，是最稳的参照。",
      "A new part starts with an origin and three mutually perpendicular datum planes. With Z up, the flat one is the Top plane, XY; the one facing the front is the Front plane, XZ; the one facing right is the Right plane, YZ. Changing the model never moves them: they're the steadiest references.",
    ),
    // Each plane lights up as it is named, then all three rest.
    show: ({ c, at }) => {
      at(0.37, () => c.point("XY"))
      at(0.55, () => c.point("XZ"))
      at(0.67, () => c.point("YZ"))
      at(0.8, () => c.point(null))
    },
    body: byLocale(
      <p>基准面其实是无限大的平面，只是画成了方块，草图画到方块外面也没关系。后面所有的草图和特征，追根溯源都挂在它们上面；它们也删不掉。</p>,
      <p>A datum plane is really infinite, only drawn as a square, so a sketch can run past the square's edges. Every sketch and feature you add later traces back to these planes, and you can't delete them.</p>,
    ),
    task: { label: t("自己把三个基准面各点一下，看它们叫什么、常画什么", "Click each of the three planes yourself to see its name and what usually goes on it"), done: (s) => s.clicked.length === 3 },
    extra: ({ s }) =>
      s.lastClicked ? (
        <Hint>
          <span className="font-medium">
            {PLANE_NAMES[s.lastClicked]} {s.lastClicked}
            {t("：", ": ")}
          </span>
          {PLANE_TEXT[s.lastClicked]}
        </Hint>
      ) : null,
    note: t(
      "SOLIDWORKS 默认 Y 轴朝上，它的上视基准面是 XZ、前视基准面是 XY。名字相同，对应的轴不同。",
      "SOLIDWORKS is Y-up by default, so its Top Plane is XZ and its Front Plane is XY. Same names, different axes.",
    ),
    terms: ["plane"],
  },
  {
    title: t("偏移：平行挪一段距离", "Offset: parallel, a set distance away"),
    label: t("偏移", "Offset"),
    say: t(
      "最常用的新基准面是偏移：和参考面平行，隔开一段距离。这里把基准面1 从上视基准面往上推 30 mm，好在离底面 30 mm 高的地方画截面。",
      "The most common new datum plane is an offset plane: parallel to a reference, a set distance away. Here Plane1 is pushed 30 mm up from the Top plane, to draw a cross-section 30 mm above the base.",
    ),
    // 「往上推 30 mm」 is said a little past halfway.
    show: ({ c, at }) => at(0.5, () => c.offsetTo(OFFSET_SHOWN, 1100)),
    params: ({ s, c }) => <ParamSlider className="mt-2 px-0" label={t("偏移距离", "Offset distance")} value={s.offset} min={5} max={80} onChange={(v) => c.setOffset(v)} />,
    body: byLocale(
      <p>偏移基准面记住的只是一个数：离参考面多远，尺寸随时显示它。如果它要跟着零件的高度走，偏移量就引用高度参数，别写死：零件改高了，写死的平面还留在原处。</p>,
      <p>
        An offset plane remembers just one number, its distance from the reference, and the dimension always shows it. If the plane should follow the part's height, have the offset reference the height parameter rather
        than a fixed number: make the part taller, and a hard-coded plane stays where it was.
      </p>,
    ),
    task: {
      label: t("自己推一推基准面1：拖左下角的蓝点（每格 5 mm），或者用上面的滑杆", "Push Plane1 around yourself: drag the blue point at the lower left (5 mm a notch), or use the slider above"),
      done: (s) => s.offsetDragged,
    },
    terms: ["plane"],
  },
  {
    title: t("草图跟着基准面走", "The sketch goes where its plane goes"),
    label: t("草图附着", "Attached"),
    say: t(
      "在基准面1 上画一个圆，叫草图1。草图记住的是「画在基准面1 上」，不是某个高度。把基准面1 再往上移 20 mm，草图跟着上去，用它做的特征也会重新计算。",
      "A circle drawn on Plane1 is Sketch1. What the sketch remembers is “on Plane1”, not a height. Move Plane1 up another 20 mm, and the sketch goes with it, and the features built from it are recomputed.",
    ),
    show: ({ c, at }) => at(0.55, () => c.offsetTo(OFFSET_SHOWN + OFFSET_MOVE)),
    params: ({ s, c }) => (
      <ParamSlider className="mt-2 px-0" label={t("基准面1 · 偏移", "Plane1 · offset")} value={s.offset} min={5} max={80} onChange={(v) => c.setOffset(v)} />
    ),
    body: byLocale(
      <p>草图里的坐标是在基准面自己的二维坐标系里量的：圆心记的是它在平面上的位置，不是空间里的 X、Y、Z。平面挪了、转了，整张草图原样跟过去。</p>,
      <p>Coordinates in a sketch are measured in the plane's own 2D frame: the circle's center is stored as a position on the plane, not as X, Y, Z in space. Move or turn the plane, and the whole sketch goes along unchanged.</p>,
    ),
    task: { label: t("自己改一次基准面1 的偏移，看草图1 跟着走", "Change Plane1's offset yourself and watch Sketch1 follow"), done: (s) => s.sketchMoved },
    extra: ({ c }) => (
      <Predict
        question={t("把基准面1 再往上移 20 mm，草图1 会怎样？", "Move Plane1 up another 20 mm. What happens to Sketch1?")}
        options={byLocale(["留在原来的高度", "跟着基准面1 一起上移 20 mm", "报错，需要重画草图"], ["It stays at the old height", "It moves up 20 mm along with Plane1", "An error: the sketch has to be redrawn"])}
        answer={1}
        explain={t(
          "草图引用的是基准面1。参照动了，草图跟着动，用这个草图做的特征也会跟着重算。",
          "The sketch references Plane1. When the reference moves, the sketch moves with it, and the features built from the sketch are recomputed too.",
        )}
        onReveal={() => c.moveOffsetBy(20)}
      />
    ),
    noteTitle: t("设计意图", "Design intent"),
    note: t(
      "草图也能直接画在模型表面上。但表面可能在后面的修改里被切掉、分成两块，草图就丢了参照。关键的草图挂在基准面上，模型怎么改都找得到。",
      "You can also sketch straight on a model face. But a later change may cut that face away or split it in two; then the sketch loses its reference. Put key sketches on datum planes, and they can find their reference however the model changes.",
    ),
    terms: ["plane", "sketch"],
  },
  {
    title: t("角度：绕一根轴转", "Angle: turned about an axis"),
    label: t("角度", "Angle"),
    say: t(
      "斜孔、斜筋要一个斜着的基准面：选一根轴，再给一个和参考面的夹角。这里基准面2 过 X 轴，和上视基准面成 30°。说角度时，要说清绕哪根轴、从哪个面算起。",
      "An angled hole or rib needs an angled datum plane: pick an axis, then give an angle to a reference plane. Here Plane2 passes through the X axis at 30° to the Top plane. Whenever you give an angle, say which axis it turns about and which face it's measured from.",
    ),
    // Turns from 「过 X 轴」 and stops at 「成 30°」.
    show: ({ c, at }) => at(0.5, () => c.angleTo(ANGLE_SHOWN, 1400)),
    params: ({ s, c }) => (
      <ParamSlider className="mt-2 px-0" label={t("与上视基准面的夹角", "Angle to the Top plane")} unit="°" value={s.angle} min={0} max={90} onChange={(v) => c.setAngle(v)} />
    ),
    body: byLocale(
      <p>转轴不一定是坐标轴，模型上的一条直边也可以。同样是 30°，朝两个方向转会得到两个不同的平面，所以往哪边转也要说清。</p>,
      <p>The axis needn't be a coordinate axis: a straight edge of the model works too. And 30° turned one way or the other gives two different planes, so say which way it turns as well.</p>,
    ),
    task: { label: t("把基准面2 转到 90°，看它和哪个默认基准面重合", "Turn Plane2 to 90° and see which default plane it lands on"), done: (s) => s.angleTouched && s.angle === 90 },
    terms: ["plane"],
  },
  {
    title: t("中面：两个面的正中间", "Mid-plane: exactly halfway between two faces"),
    label: t("中面", "Mid-plane"),
    say: t(
      "左右对称的零件，要一个永远在正中间的平面。选左右两个端面，在正中建出中面，凸台以它镜像。块宽从 60 改到 80 mm，中面还在正中；换成固定距离偏移的平面，就偏了。",
      "A part that's symmetric left to right wants a plane that always stays in the middle. Pick the two end faces, and a mid-plane is built halfway between them; the boss is mirrored about it. Widen the block from 60 to 80 mm: the mid-plane stays centered. A plane at a fixed offset would be off center.",
    ),
    show: ({ c, at }) => {
      at(0.25, () => c.pickFace("+x"))
      at(0.32, () => c.pickFace("-x"))
      at(0.55, () => c.widthTo(WIDTH_SHOWN, 1000))
    },
    params: ({ s, c }) => <MirrorParams s={s} c={c} />,
    body: byLocale(
      <p>中面除了当镜像面，也能当草图里对称约束的参照。如果零件一开始就画成关于原点对称，右视基准面本身就在正中间，可以直接拿来当镜像面，不用另建中面。</p>,
      <p>
        Besides serving as a mirror plane, the mid-plane can be the reference for symmetric constraints in a sketch. If the part is drawn symmetric about the origin from the start, the Right plane is already in the middle
        and can serve as the mirror plane, with no mid-plane needed.
      </p>,
    ),
    task: {
      label: t("把镜像面换成「左端面」或「右视偏移 50」，再改改宽度，看凸台落到哪", "Switch the mirror plane to the left end face or Right + 50, change the width, and see where the boss lands"),
      done: (s) => s.mirror !== "mid" && s.widthChanged,
    },
    extra: ({ s }) =>
      s.mirror === "mid" && s.picked.length < 2 ? (
        <Hint>
          {s.picked.length === 0
            ? t("先点方块的一个端面（朝 −X 或 +X 的那面）。", "First click one end face of the block (the one facing −X or +X).")
            : t("视图转过来了，再点另一个端面。", "The view has turned around. Now click the other end face.")}
        </Hint>
      ) : s.mirror === "mid" && s.widthChanged ? (
        <Hint>{t("宽度变了，中面两侧仍然各占一半。用固定距离偏移出来的平面做不到这一点。", "The width changed, and the mid-plane still splits it in half. A plane offset by a fixed distance can't do that.")}</Hint>
      ) : null,
    terms: ["plane", "mirror"],
  },
]

/** Step 5's 调一调: what the boss is mirrored about, and the block's width; a wrong plane says why it fails. */
function MirrorParams({ s, c }: { s: DatumState; c: DatumPlanesScene }) {
  const fault = mirrorFault(s)
  return (
    <div className="mt-2 space-y-3">
      <div className="space-y-1.5">
        <span className="text-small font-medium">{t("镜像面", "Mirror plane")}</span>
        <Segmented<MirrorRef>
          size="sm"
          value={s.mirror}
          onValueChange={(m) => c.setMirror(m)}
          aria-label={t("镜像面", "Mirror plane")}
          options={[
            { value: "mid", label: t("中面", "Mid-plane") },
            { value: "face", label: t("左端面", "Left end face") },
            { value: "offset", label: t("右视偏移 50", "Right + 50") },
          ]}
        />
      </div>
      <ParamSlider className="px-0" label={t("块宽", "Block width")} value={s.width} min={30} max={90} onChange={(v) => c.setWidth(v)} />
      {fault ? (
        <Hint tone="warning">
          {s.mirror === "face"
            ? t(
                "以左端面为镜像面：凸台离左端面 12，镜像过去就落在块外 12 的地方，悬在空中。镜像面要在零件正中间。",
                "Mirrored about the left end face: the boss is 12 from that face, so its copy lands 12 outside the block, in the air. The mirror plane has to be in the middle of the part.",
              )
            : fault === "outside"
              ? t(
                  "这个平面离右视基准面固定 50，只在块宽 60 时正好居中。块一窄，凸台就被镜像到块外面去了。用两个端面的中面，宽度怎么改都居中。",
                  "This plane is a fixed 50 from the Right plane, centered only while the block is 60 wide. Narrow the block, and the boss is mirrored off its end. A mid-plane of the two end faces stays centered at any width.",
                )
              : t(
                  "这个平面离右视基准面固定 50，只在块宽 60 时正好居中。宽度一改它就偏了，镜像出来的凸台离右端面不再是 12。用两个端面的中面，宽度怎么改都居中。",
                  "This plane is a fixed 50 from the Right plane, centered only while the block is 60 wide. Change the width, and it's off center: the mirrored boss is no longer 12 from the right end. A mid-plane of the two end faces stays centered at any width.",
                )}
        </Hint>
      ) : s.mirror === "offset" ? (
        <Hint>{t("块宽 60 时，它恰好在正中间。改一下宽度试试。", "At a width of 60 it happens to be in the middle. Try another width.")}</Hint>
      ) : mirrorX(s) === null ? (
        <Hint>{t("中面还没建：两个端面都选上才有。", "No mid-plane yet: it needs both end faces picked.")}</Hint>
      ) : null}
    </div>
  )
}

/** `now`: the row belongs to the step on screen; on a phone only those rows show, so the tree doesn't cover the view. */
type Row = { icon: React.ReactNode; name: string; value?: string; depth?: number; current?: boolean; now?: boolean }

function DatumTree({ s }: { s: DatumState }) {
  const rows: Row[] = [
    { icon: <Crosshair />, name: t("原点", "Origin") },
    { icon: <Square />, name: t("上视基准面", "Top plane"), current: s.step === 0 && s.lastClicked === "XY", now: s.step === 0 },
    { icon: <Square />, name: t("前视基准面", "Front plane"), current: s.step === 0 && s.lastClicked === "XZ", now: s.step === 0 },
    { icon: <Square />, name: t("右视基准面", "Right plane"), current: s.step === 0 && s.lastClicked === "YZ", now: s.step === 0 },
  ]
  if (s.step >= 2 || (s.step === 1 && s.offset >= 1))
    rows.push({ icon: <Square />, name: t("基准面1", "Plane1"), value: `${s.offset}`, current: s.step === 1, now: s.step === 1 || s.step === 2 })
  if (s.step >= 2) rows.push({ icon: <PenLine />, name: t("草图1", "Sketch1"), depth: 1, current: s.step === 2, now: s.step === 2 })
  if (s.step >= 3) rows.push({ icon: <Square />, name: t("基准面2", "Plane2"), value: `${s.angle}°`, current: s.step === 3, now: s.step === 3 })
  if (s.step >= 4) {
    const m = mirrorX(s)
    if (m !== null && s.mirror !== "face") rows.push({ icon: <Square />, name: t("基准面3", "Plane3"), value: s.mirror === "mid" ? t("中面", "Mid") : "50", current: true, now: true })
    if (m !== null)
      rows.push({ icon: <FlipHorizontal2 />, name: t("镜像1", "Mirror1"), value: s.mirror === "face" ? t("左端面", "End face") : t("基准面3", "Plane3"), current: s.mirror === "face", now: true })
  }
  return (
    <div
      className={cn(
        "pointer-events-none absolute left-3 top-3 w-48 rounded-lg border bg-popover p-1.5 shadow-popover max-sm:w-40",
        !rows.some((r) => r.now) && "max-sm:hidden",
      )}
    >
      <div className="px-2 pb-1 pt-0.5 text-caption text-faint-foreground">{t("特征树", "Feature tree")}</div>
      {rows.map((r) => (
        <div
          key={r.name}
          className={cn(
            "flex h-7 items-center gap-2 rounded-sm px-2 text-small [&_svg]:size-3.5 [&_svg]:text-muted-foreground",
            r.current && "bg-selected",
            !r.now && "max-sm:hidden",
          )}
          style={{ paddingLeft: 8 + (r.depth ?? 0) * 14 }}
        >
          {r.icon}
          {r.name}
          {r.value && <span className="ml-auto font-mono text-caption tabular text-faint-foreground">{r.value}</span>}
        </div>
      ))}
    </div>
  )
}

/** 思路卡: the block of step 5 with its boss on an offset plane and mirrored about the mid-plane. */
const IDEA: Idea = byLocale(
  {
    order: [
      "认清参照：原点和三个默认基准面；Z 朝上时，水平的是上视基准面 XY",
      "块的轮廓画在上视基准面上，拉伸出高度",
      "要在某个高度画草图，从上视基准面偏移出基准面1，偏移量引用高度参数",
      "左右对称的特征，以两个端面的中面为镜像面",
      "要斜孔、斜筋时，再建一个过轴、和参考面成角度的基准面",
    ],
    prompt:
      "建一个 60×50×30 的块，Z 朝上：在上视基准面（XY）上画矩形，左边在 X=20，沿 +X 长 60，沿 Y 关于原点对称宽 50，向 +Z 拉伸 30。长、宽、高做成参数 L、W、H。从上视基准面向 +Z 偏移 H 建基准面1，和顶面齐平；在基准面1 上画一个直径 10 的圆，圆心在 Y=0、离左端面 12，向 +Z 拉伸 6 做凸台。再用块左右两个端面建一个中面，把凸台以它镜像到右边。凸台的草图挂在基准面1 上，不要画在顶面上。建完把 L 改成 80，量一下两个凸台离各自端面是不是都还是 12。",
    check: [
      "外形是不是 60×50×30，高沿 Z：让它量出来，别只看截图",
      "凸台的草图挂在哪：应该在基准面1 上，不在顶面上。顶面以后被切掉或分开，画在上面的草图就丢了参照",
      "把 H 改成 40：基准面1 和凸台应该一起升到新的顶面。凸台埋进了块里，说明偏移量写死成了 30",
      "把 L 改成 80：中面还在正中，两个凸台离各自端面都是 12。拿固定距离偏移的平面当镜像面，凸台会偏；拿端面当镜像面，凸台会被镜像到块外面",
    ],
  },
  {
    order: [
      "Know the references: the origin and the three default planes; with Z up, the flat one is the Top plane, XY",
      "Sketch the block's outline on the Top plane and extrude it to height",
      "To sketch at a height, offset Plane1 from the Top plane, with the offset referencing the height parameter",
      "Mirror left–right features about the mid-plane of the two end faces",
      "For an angled hole or rib, add a plane through an axis at an angle to a reference plane",
    ],
    prompt:
      "Build a 60×50×30 block, Z up: on the Top plane (XY), sketch a rectangle with its left side at X=20, 60 long toward +X and 50 wide along Y, symmetric about the origin, and extrude it 30 toward +Z. Make length, width and height parameters L, W and H. Create Plane1 offset H from the Top plane toward +Z, flush with the top face; on Plane1, sketch a Ø10 circle centered at Y=0, 12 from the left end face, and extrude it 6 toward +Z as a boss. Then create a mid-plane between the block's two end faces and mirror the boss about it to the right. Keep the boss sketch on Plane1, not on the top face. When done, change L to 80 and measure whether both bosses are still 12 from their end faces.",
    check: [
      "Is it 60×50×30, with the height along Z? Have it measured, don't go by a screenshot",
      "Where does the boss sketch hang? It should be on Plane1, not on the top face. If the top face is later cut away or split, a sketch on it loses its reference",
      "Change H to 40: Plane1 and the boss should rise to the new top face together. A boss buried in the block means the offset was hard-coded as 30",
      "Change L to 80: the mid-plane stays in the middle and both bosses are 12 from their end faces. Mirror about a plane at a fixed offset and the boss drifts; mirror about an end face and it lands outside the block",
    ],
  },
)

const lesson: LessonDef<DatumState, DatumPlanesScene> = {
  id: "datum-planes",
  codes: ["0.1.3"],
  title: t("基准面：一切几何的参照", "Datum planes: the reference for all geometry"),
  create: (v, emit) => new DatumPlanesScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["原点和三个默认基准面是最稳的参照", "新基准面的三种常见建法：偏移、过轴成角度、两面中间", "草图挂在基准面上：基准面一动，草图和后续特征跟着动"],
    [
      "The origin and the three default datum planes are the most stable references",
      "Three common ways to make a new datum plane: offset, through an axis at an angle, and midway between two faces",
      "Sketches hang on datum planes: move the plane, and the sketch and the features after it move too",
    ],
  ),
  next: {
    to: "/learn/lesson/projection",
    label: t("正投影与三视图", "Orthographic projection and three views"),
    text: t("三维的零件怎么画成二维的图纸。", "How a 3D part becomes a 2D drawing."),
  },
  overlay: ({ s }) => <DatumTree s={s} />,
}

export default lesson
