import { Link } from "react-router"
import { ParamSlider } from "@/components/param-slider"
import { Hint, Predict, Readout } from "@/components/lesson-ui"
import type { Idea } from "@/components/play/idea-card"
import { byLocale, t } from "@/lib/i18n"
import { chord, exactVolume, KNOB, openEdges, torn, triangles, volume } from "./solid-surface-mesh.part"
import { RepScene, type RepState } from "./solid-surface-mesh.scene"
import type { LessonDef, StepDef } from "./types"

/**
 * 0.3.1 「实体、曲面、网格」: three ways to store one knob → solid → surface → mesh → how fine → what can be edited →
 * watertight. Played step by step (docs/dev/lesson-authoring.md). Triangle counts, volumes, the error against the
 * circle and the open edges are all counted on the mesh on screen (solid-surface-mesh.part.ts).
 */
const cm3 = (v: number) => (v / 1000).toFixed(2)
const cls = "underline underline-offset-4 hover:text-foreground"

const STEPS: StepDef<RepState, RepScene>[] = [
  {
    title: t("一个外形，三种存法", "One shape, stored three ways"),
    label: t("三种数据", "Three kinds"),
    say: t(
      "同一个旋钮，电脑里可以有三种存法：实体、曲面和网格。远远看去一模一样，能做的事却差很多。先分清手里是哪一种，再决定拿它做什么。",
      "A computer can store the same knob three ways: as a solid, a surface or a mesh. From a distance they look the same, but what you can do with them is very different. Know which one you have before deciding what to use it for.",
    ),
    body: byLocale(
      <p>拿到一个文件，先问它是哪一种。STEP 里通常是实体或者曲面，STL 和 OBJ 里是网格。渲染出来都很好看，看图是分不出来的。</p>,
      <p>When a file arrives, ask first which kind it is. A STEP file usually holds solids or surfaces; STL and OBJ hold meshes. They all render nicely, so you can't tell from a picture.</p>,
    ),
  },
  {
    title: t("实体：里外分得清", "Solid: it knows inside from outside"),
    label: t("实体", "Solid"),
    say: t(
      "实体，是里外分得清的一块料。剖开来，中间是满的。它知道自己的体积和重量，也记得哪个面是平面，哪个是圆柱。做零件、加工、出图，用的都是实体。",
      "A solid is a piece of material that knows its inside from its outside. Cut it open and it's full. It knows its volume and weight, and remembers which face is a plane and which a cylinder. Parts, machining and drawings all use solids.",
    ),
    show: ({ c, at }) => at(0.16, () => c.open(2000)),
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("剖开", "Cut open")} unit="%" value={Math.round(s.cut * 100)} min={0} max={100} onChange={(v) => c.pick({ cut: v / 100 })} />
        <Readout label={t("体积", "Volume")} value={cm3(exactVolume(s.bore))} unit="cm³" />
        <Readout label={t("做成铝的，重", "In aluminum, it weighs")} value={Math.round((exactVolume(s.bore) / 1000) * 2.7)} unit="g" />
      </>
    ),
    body: byLocale(
      <>
        <p>它存的是一张张精确的面，和面与面在哪里相接，行话叫边界表示（B-rep）。圆就是真的圆，放大一千倍，也还是圆。</p>
        <p>「满」不是真的往里面填了东西，是这些面严丝合缝围成了一圈，软件才敢说哪边是里面。铝的重量按每立方厘米 2.7 克算。</p>
      </>,
      <>
        <p>What it stores is exact faces and where they meet, known as a boundary representation (B-rep). A circle is a true circle: enlarge it a thousand times and it still is.</p>
        <p>“Full” doesn't mean anything was poured in. The faces close up without a gap, so the software can say which side is inside. The weight uses 2.7 g per cubic centimeter for aluminum.</p>
      </>,
    ),
  },
  {
    title: t("曲面：只有一层皮", "Surface: only a skin"),
    label: t("曲面", "Surface"),
    say: t(
      "曲面，只有一层皮，没有厚度。剖开来，中间是空的。它最擅长捏外形，鼠标、车身常常从曲面开始。要做成真东西，还得把它封闭起来，或者加上厚度，变成实体。",
      "A surface is only a skin, with no thickness. Cut it open and there's nothing inside. It is best at shaping the outside: mice and car bodies often start as surfaces. To make a real thing, close it up or give it a thickness, and it becomes a solid.",
    ),
    show: ({ c, at }) => at(0.14, () => c.open(2000)),
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("剖开", "Cut open")} unit="%" value={Math.round(s.cut * 100)} min={0} max={100} onChange={(v) => c.pick({ cut: v / 100 })} />
        <Readout label={t("体积", "Volume")} value={t("没有", "none")} tone="warning" />
        <Readout label={t("厚度", "Thickness")} value={0} unit="mm" tone="warning" />
      </>
    ),
    body: byLocale(
      <>
        <p>它和实体用的是同一种精确的面，只是没有围拢。面上那些线，是它自带的坐标网格，不是真的棱。</p>
        <p>
          怎么把一堆面缝起来、封成实体，选修里的<Link className={cls} to="/learn/lesson/trim-stitch">修剪、缝合与封闭</Link>专门讲。
        </p>
      </>,
      <>
        <p>It uses the same exact faces as a solid; they just don't close. The lines on it are its own coordinate grid, not real edges.</p>
        <p>
          Sewing surfaces together and closing them into a solid is the subject of <Link className={cls} to="/learn/lesson/trim-stitch">Trimming and stitching</Link>, in the electives.
        </p>
      </>,
    ),
    terms: ["thicken"],
  },
  {
    title: t("网格：小三角形拼的壳", "Mesh: a shell of small triangles"),
    label: t("网格", "Mesh"),
    say: t(
      "网格，是用许多小三角形拼出来的壳。圆的地方，其实是一圈小平面。三角形简单，电脑算得快，所以渲染、游戏和 3D 打印都用它。",
      "A mesh is a shell put together from many small triangles. What looks round is a ring of little flats. Triangles are simple and quick to compute, so rendering, games and 3D printing all use them.",
    ),
    show: ({ c, at }) => {
      at(0.3, () => c.piecesTo(10, 900))
      at(0.6, () => c.piecesTo(48, 1600))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("一圈分几段", "Pieces round the circle")} unit="" value={s.n} min={6} max={96} step={2} onChange={(n) => c.pick({ n })} />
        <Readout label={t("三角形", "Triangles")} value={triangles(s.n).length} />
      </>
    ),
    body: byLocale(
      <p>网格只记得一堆点，和哪三个点连成一个三角形。它不记得哪里是圆柱、哪里是圆角，有的格式连单位都不记，STL 就是这样：同一个文件，有人按毫米打开，有人按英寸打开。</p>,
      <p>A mesh remembers only points, and which three make a triangle. It doesn't remember that this was a cylinder and that a fillet. Some formats don't even store the unit, STL among them: one person opens the file in millimeters, another in inches.</p>,
    ),
  },
  {
    title: t("分多细才够", "How fine is fine enough"),
    label: t("精度", "Accuracy"),
    say: t(
      "三角形越多，越接近真的圆，文件也越大。这里一圈分 12 段，边上差了 0.75 mm；分 48 段，就不到 0.05 mm。导出的时候要自己选精度，别碰运气。",
      "The more triangles, the closer to a true circle, and the bigger the file. With 12 pieces round this one, the edge is 0.75 mm out; with 48, less than 0.05. Choose the accuracy yourself when you export, and don't leave it to luck.",
    ),
    show: ({ c, at }) => at(0.52, () => c.piecesTo(48, 1800)),
    params: ({ s, c }) => {
      const e = chord(s.n)
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("一圈分几段", "Pieces round the circle")} unit="" value={s.n} min={6} max={96} step={2} onChange={(n) => c.pick({ n })} />
          <Readout label={t("离真圆最远", "Furthest from the circle")} value={e.toFixed(3)} unit="mm" tone={e > 0.1 ? "warning" : "success"} />
          <Readout label={t("三角形", "Triangles")} value={triangles(s.n).length} />
          <Readout label={t("体积少了", "Volume lost")} value={`${((1 - volume(triangles(s.n)) / exactVolume()) * 100).toFixed(1)}%`} />
          {e > 0.1 && <Hint tone="warning">{t("误差和打印机一层的厚度差不多，甚至更大，打出来看得见棱。", "The error is about as thick as a printed layer, or more: the flats will show.")}</Hint>}
        </>
      )
    },
    body: byLocale(
      <>
        <p>段数翻倍，误差只剩四分之一。所以加到够用就停：打印件，误差做到 0.05 mm 左右，再细也看不出来，文件却越来越大。</p>
        <p>导出对话框里它叫弦高公差或者偏差，说的就是图上这一小段：直边的中点，离真圆有多远。</p>
      </>,
      <>
        <p>Twice the pieces, a quarter of the error. So stop when it is enough: for a printed part, around 0.05 mm is finer than you'll see, and past that only the file grows.</p>
        <p>Export dialogs call it chordal tolerance or deviation. It is exactly this short gap: from the middle of a straight piece to the true circle.</p>
      </>,
    ),
    task: { label: t("把一圈减到 10 段以内，看它差多少", "Go down to 10 pieces or fewer and see the error"), done: (s) => s.coarse },
  },
  {
    title: t("想改尺寸，差别就出来了", "Try to change a size"),
    label: t("能不能改", "Editing"),
    say: t(
      "想改尺寸，差别就出来了。实体里，孔是一个圆柱面，改一个数，它就变大。网格里没有孔，只有一圈三角形，没有哪个数可以改。所以从实体变成网格很容易，反过来很难。",
      "Try to change a size, and the difference shows. In the solid, the hole is one cylindrical face: change a number and it grows. The mesh has no hole, only a ring of triangles, and no number to change. So going from solid to mesh is easy, and going back is hard.",
    ),
    show: ({ c, at }) => {
      at(0.24, () => c.boreTo(9, 1500))
      at(0.8, () => c.boreTo(6, 900))
    },
    params: ({ s, c }) => (
      <>
        <ParamSlider className="mt-2 px-0" label={t("实体的孔径", "The solid's bore")} value={s.bore * 2} min={6} max={22} onChange={(v) => c.pick({ bore: v / 2 })} />
        <Readout label={t("网格的孔径", "The mesh's bore")} value={t("改不了", "can't change")} tone="warning" />
      </>
    ),
    body: byLocale(
      <>
        <p>要改一个只有网格的模型，常见的办法是量出尺寸，照着重建一个实体；或者用逆向工具，一块块去猜哪些三角形原来是平面、哪些是圆柱。</p>
        <p>
          所以网上下载的模型，有 STEP 就别只拿 STL。各种格式带走了什么、丢了什么，见<Link className={cls} to="/learn/card/0.3.2">文件格式与交换</Link>。
        </p>
      </>,
      <>
        <p>To change a model that exists only as a mesh, the usual way is to measure it and build a solid again, or to use reverse-engineering tools that guess which triangles used to be a plane and which a cylinder.</p>
        <p>
          So when you download a model, take the STEP if there is one, not only the STL. What each format keeps and loses: <Link className={cls} to="/learn/card/0.3.2">File formats and exchange</Link>.
        </p>
      </>,
    ),
    extra: ({ c }) => (
      <Predict
        question={t("把 STL 转成 STEP，孔就能改了吗？", "Convert the STL to a STEP file. Can the hole be edited now?")}
        options={byLocale(["能，STEP 是实体格式", "多半不能，里面还是那些三角形小平面"], ["Yes, STEP is a solid format", "Probably not: it still holds the same little flats"])}
        answer={1}
        explain={t("换了格式，没有换内容。直接转换得到的，是几百个三角形平面拼成的实体，圆柱面并没有回来。", "The format changed; the content didn't. A plain conversion gives a solid made of hundreds of flat triangles. The cylinder hasn't come back.")}
        onReveal={() => c.pick({ bore: 9 })}
      />
    ),
  },
  {
    title: t("网格最怕漏", "A mesh must not leak"),
    label: t("水密", "Watertight"),
    say: t(
      "网格还怕漏。少一个三角形，软件就分不清哪边是里面，切片的时候会出错。打印之前先查一遍：每条边，都要正好连着两个三角形，这叫水密。",
      "A mesh must not leak. With one triangle missing, software can't tell which side is inside, and slicing goes wrong. Check before printing: every edge has to join exactly two triangles. That's called watertight.",
    ),
    show: ({ c, at }) => {
      at(0.12, () => c.tear(1))
      at(0.36, () => c.tear(4))
      at(0.86, () => c.tear(0))
    },
    params: ({ s, c }) => {
      const open = openEdges(torn(triangles(s.n), s.missing)).length
      return (
        <>
          <ParamSlider className="mt-2 px-0" label={t("少几个三角形", "Triangles missing")} unit="" value={s.missing} min={0} max={8} onChange={(missing) => c.pick({ missing })} />
          <Readout label={t("只连着一个三角形的边", "Edges with one triangle")} value={open} tone={open ? "warning" : "success"} />
          <Readout label={t("能不能打印", "Printable")} value={open ? t("先补上", "patch it first") : t("可以", "yes")} tone={open ? "warning" : "success"} />
        </>
      )
    },
    body: byLocale(
      <>
        <p>切片软件大多会自动补小洞，补得对不对，要看一眼切片预览。洞大了，它可能补出一块你没画过的面。</p>
        <p>从封闭的实体导出，网格天生就是水密的。漏洞多半来自曲面模型、扫描，或者把几个壳硬凑在一起。</p>
      </>,
      <>
        <p>Most slicers patch small holes by themselves; look at the preview to see whether they got it right. A larger hole may be closed with a face you never drew.</p>
        <p>Export from a closed solid and the mesh is watertight by nature. Leaks mostly come from surface models, scans, or shells pushed together.</p>
      </>,
    ),
    task: { label: t("弄破它，再数数漏了几条边", "Tear it, and count the open edges"), done: (s) => s.tore },
  },
]

const IDEA: Idea = byLocale(
  {
    order: [
      "先问用来做什么：改设计、加工、出图，要实体；捏外形用曲面；打印、渲染用网格",
      "能用实体建的，从头到尾留着实体，它是源头",
      "曲面做完，缝合、封闭或者加厚，变成实体再往下走",
      "要打印或者渲染时，再从实体导出网格，精度自己定",
      "网格用完就扔，改设计回到实体去改，再导一次",
    ],
    prompt:
      `建一个旋钮，Z 朝上，轴线在 Z 轴上：直径 ${KNOB.r * 2}，高 ${KNOB.h}，顶边倒圆角 R${KNOB.fillet}，中间从顶面往下一个直径 ${KNOB.bore * 2}、深 ${KNOB.h - KNOB.floor} 的盲孔。用旋转建成一个封闭的实体，把孔径做成参数。导出两份：一份 STEP，给别人继续改；一份 3MF 或 STL，用来打印，弦高偏差不超过 0.05 mm，单位毫米。导出后检查：STEP 里是一个实体，不是几张面；网格是水密的；两份的体积相差不超过 0.5%。把这几个数告诉我。`,
    check: [
      "给你的是哪一种：问它文件里是实体、曲面，还是网格",
      "实体有没有体积；体积报不出来，多半只是一层皮",
      "网格的偏差是多少，圆的地方放大看有没有棱",
      "网格是不是水密，单位是不是毫米",
      "从 STL 转来的 STEP，点一下圆孔：选中的是一整个圆柱面，还是一小片平面",
    ],
  },
  {
    order: [
      "Ask what it is for: editing, machining and drawings need a solid; shaping the outside, surfaces; printing and rendering, a mesh",
      "If it can be built as a solid, keep it a solid all the way: that is the source",
      "When the surfaces are done, stitch, close or thicken them into a solid before going on",
      "Export a mesh from the solid only when you print or render, and set the accuracy yourself",
      "Throw meshes away after use: change the solid, and export again",
    ],
    prompt:
      `Build a knob, Z up, its axis on Z: ${KNOB.r * 2} in diameter, ${KNOB.h} high, an R${KNOB.fillet} fillet round the top edge, and in the middle a blind hole ${KNOB.bore * 2} in diameter and ${KNOB.h - KNOB.floor} deep from the top. Make it one closed solid by revolving, with the hole's diameter as a parameter. Export two files: a STEP for others to edit, and a 3MF or STL for printing, with a chordal deviation of at most 0.05 mm, in millimeters. Then check that the STEP holds one solid rather than loose faces, that the mesh is watertight, and that the two volumes differ by no more than 0.5%. Give me those numbers.`,
    check: [
      "Which kind did you get? Ask whether the file holds a solid, surfaces or a mesh",
      "Does the solid have a volume? If it can't report one, it's probably only a skin",
      "How far off is the mesh? Zoom in on the round parts and look for flats",
      "Is the mesh watertight, and in millimeters?",
      "In a STEP converted from an STL, click the round hole: is a whole cylinder selected, or one small flat?",
    ],
  },
)

const lesson: LessonDef<RepState, RepScene> = {
  id: "solid-surface-mesh",
  codes: ["0.3.1"],
  title: t("实体、曲面、网格", "Solids, surfaces and meshes"),
  create: (v, emit) => new RepScene(v, emit),
  steps: STEPS,
  idea: IDEA,
  takeaways: byLocale(
    ["实体有里有外，能改、能加工；曲面是一层皮；网格是三角形拼的壳", "从实体到网格容易，反过来难：源头留实体", "导出网格要自己定精度，再查一遍是不是水密"],
    ["A solid has an inside and can be edited and machined; a surface is a skin; a mesh is a shell of triangles", "Solid to mesh is easy, back again is hard: keep the solid as the source", "Set a mesh's accuracy yourself, and check that it is watertight"],
  ),
  next: { to: "/learn/card/0.3.2", label: t("文件格式与交换", "File formats and exchange"), text: t("STEP、STL、3MF 各带走了什么。", "What STEP, STL and 3MF each take with them.") },
}

export default lesson
