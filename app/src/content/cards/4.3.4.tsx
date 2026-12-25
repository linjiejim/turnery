import { Arrow, Svg, T } from "@/components/card-figure"
import { byLocale, t } from "@/lib/i18n"
import type { CardDef } from "./types"

/** 4.3.4 展开图与 DXF 输出. */

const card: CardDef = {
  code: "4.3.4",
  title: t("展开图与 DXF 输出", "Flat patterns and DXF export"),
  minutes: 4,
  sections: [
    {
      heading: t("工厂要的是展开的样子", "The shop needs it flat"),
      body: byLocale(
        <>
          <p>激光切的是平板，折弯在后面。所以交给工厂的不是折好的三维模型，而是展开以后的平面轮廓，通常是一个 DXF 文件，再配一张折弯图。</p>
          <p>展开长多少，由板厚、折弯半径和 K 因子算出来。这几个数要用工厂的，不同的机器和模具，同样折 90°，展开长能差零点几毫米。最稳的做法，是把 STEP 和 DXF 一起发，让工厂按自己的参数核一遍。</p>
        </>,
        <>
          <p>A laser cuts flat sheet; bending comes later. So what the shop needs isn't the folded 3D model but its flat outline, usually as a DXF file, with a bending drawing beside it.</p>
          <p>How long the flat piece is comes from the thickness, the bend radius and the K-factor. Use the shop's numbers: with other machines and dies, the same 90° bend can differ by a few tenths of a millimeter. Safest is to send the STEP along with the DXF and let them check it against their own.</p>
        </>,
      ),
    },
    {
      heading: t("DXF 里只留要切的线", "Only cut lines in the DXF"),
      body: byLocale(
        <>
          <p>激光机不会看图，图层上有一条线，它就切一条。所以：</p>
          <ul>
            <li>1:1，毫米，全部画在一个平面上。</li>
            <li>外形和每个孔都是首尾相接的封闭轮廓，没有缺口，没有重叠的线。</li>
            <li>图框、尺寸、中心线、说明文字全部去掉，另外发一张 PDF。</li>
            <li>文字转成轮廓。O、A 这些字中间会掉下来，要留桥。</li>
            <li>攻螺纹的孔，画底孔的直径，在 PDF 里注明螺纹。</li>
          </ul>
        </>,
        <>
          <p>A laser doesn't read drawings. If there is a line on the layer, it cuts it. So:</p>
          <ul>
            <li>1:1, in millimeters, everything in one plane.</li>
            <li>The outline and every hole are closed loops, end to end, with no gaps and no lines on top of each other.</li>
            <li>No borders, dimensions, center lines or notes: send those in a separate PDF.</li>
            <li>Text converted to outlines. The middles of O and A fall out, so leave bridges.</li>
            <li>For a tapped hole, draw the tap-drill diameter and note the thread in the PDF.</li>
          </ul>
        </>,
      ),
    },
    {
      heading: t("折弯线单独放一层", "Bend lines on a layer of their own"),
      body: byLocale(
        <>
          <p>折弯线要给，但不能和切割线混在一起，不然真的会被切开。放到单独的图层，名字写清楚，比如 CUT 和 BEND；向上折、向下折，再分开。角度、半径和折弯方向，写在 PDF 里。</p>
          <p>多数软件能直接从钣金零件导出展开图。Onshape 在展开视图里右键就有，折弯中心线、折弯切线要不要带，都可以勾选。</p>
        </>,
        <>
          <p>Include the bend lines, but never mixed with the cut lines, or they really will be cut. Give them a layer with a clear name, CUT and BEND for example, and separate bends up from bends down. Angle, radius and direction go in the PDF.</p>
          <p>Most packages export a flat pattern straight from the sheet-metal part. In Onshape, right-click the flat view; you can choose whether to include the bend centerlines and the bend tangent lines.</p>
        </>,
      ),
    },
    {
      heading: t("容易弄错的地方", "Easy to get wrong"),
      body: byLocale(
        <ul>
          <li>单位弄错。英寸当成毫米，零件就小成二十五分之一。在 PDF 上标一个总长，工厂打开一量就知道对不对。</li>
          <li>用普通零件「压平」当展开图。要用钣金功能建，它才知道哪里是折弯，才会按 K 因子算长度。</li>
          <li>把折弯切线当成折弯中心线交出去。一条折弯会有三条线，说清楚哪一条是中心。</li>
          <li>导出以后不再看。用别的软件打开 DXF，量一遍总长、数一遍孔，有没有多出来的线，一眼就能看到。</li>
        </ul>,
        <ul>
          <li>Wrong units. Read inches as millimeters and the part is a twenty-fifth of its size. Put one overall length on the PDF, so the shop can check on opening the file.</li>
          <li>Flattening an ordinary part and calling it a flat pattern. Build it with sheet-metal features, which know where the bends are and work out the length from the K-factor.</li>
          <li>Handing over bend tangent lines as if they were bend centerlines. One bend can show three lines: say which is the center.</li>
          <li>Not looking at it after export. Open the DXF in another program, measure the overall length, count the holes, and any stray line shows at once.</li>
        </ul>,
      ),
    },
  ],
  figure: {
    Figure: () => (
      <Svg w={320} h={188} label={t("左边是折好的 L 形件，右边是它的展开图：实线切割，虚线折弯，各在一个图层", "On the left the folded L-shaped part, on the right its flat pattern: solid lines are cut, the dashed line is bent, each on its own layer")}>
        <g>
          <path d="M 18 118 L 62 140 L 106 118 L 62 96 Z" className="fill-muted" strokeWidth={2} />
          <path d="M 18 118 V 66 L 62 44 V 96" className="fill-muted" strokeWidth={2} />
          <ellipse cx={40} cy={82} rx={6} ry={9} transform="rotate(-14 40 82)" className="fill-background" strokeWidth={2} />
          <ellipse cx={64} cy={118} rx={10} ry={5} className="fill-background" strokeWidth={2} />
        </g>
        <g className="text-muted-foreground">
          <Arrow x1={114} y1={92} x2={140} y2={92} />
        </g>
        <rect x={152} y={52} width={156} height={74} strokeWidth={2} />
        <circle cx={190} cy={89} r={9} strokeWidth={2} />
        <circle cx={270} cy={89} r={9} strokeWidth={2} />
        <g className="text-primary">
          <path d="M 230 46 V 132" strokeDasharray="7 4" strokeWidth={2} />
          <T x={230} y={38} anchor="middle" tone="primary">
            {t("BEND：向上折 90°", "BEND: up 90°")}
          </T>
        </g>
        <T x={230} y={150} anchor="middle">
          {t("CUT：封闭的轮廓", "CUT: closed loops")}
        </T>
        <T x={62} y={164} anchor="middle" tone="muted">
          {t("折好的零件", "Folded")}
        </T>
        <T x={230} y={172} anchor="middle" tone="muted">
          {t("交给工厂的 DXF", "The DXF for the shop")}
        </T>
      </Svg>
    ),
    caption: t("实线在切割层，虚线在折弯层。文字只是说明，真正的 DXF 里没有它们。", "Solid lines are on the cut layer, the dashed one on the bend layer. The words are only for this picture: a real DXF has none."),
    after: 2,
  },
  table: {
    caption: t("切割件的起步尺寸（t 是板厚）", "Starting sizes for cut parts (t is the thickness)"),
    head: byLocale(["部位", "至少", "3 mm 板"], ["Where", "At least", "3 mm sheet"]),
    rows: byLocale(
      [
        ["孔的直径", "1 t", "3"],
        ["两条切口之间留的料", "1 t，且不小于 1 mm", "3"],
        ["内角半径", "0.5 t", "1.5"],
        ["折边的长度（外侧量）", "4 t", "12"],
        ["孔到折弯的距离", "4 t", "12"],
      ],
      [
        ["Hole diameter", "1 t", "3"],
        ["Material between two cuts", "1 t, and at least 1 mm", "3"],
        ["Inside corner radius", "0.5 t", "1.5"],
        ["Flange length, measured outside", "4 t", "12"],
        ["Hole to bend", "4 t", "12"],
      ],
    ),
    after: 1,
    nowrap: [1],
    note: t("这是一家激光切割厂公布的下限，不同工厂不一样，下单前以对方的为准。", "One laser-cutting shop's published minimums. Others differ: go by your own shop's before ordering."),
  },
  terms: { concepts: ["k-factor"] },
  takeaways: byLocale(
    ["交展开的平面轮廓：1:1、毫米、封闭、不重线", "切割和折弯分两个图层，尺寸和说明放进另一张 PDF", "展开长按工厂的 K 因子算，把 STEP 一起发过去核对"],
    ["Hand over the flat outline: 1:1, millimeters, closed, no doubled lines", "Cuts and bends on separate layers, dimensions and notes in a separate PDF", "Work out the flat length from the shop's K-factor, and send the STEP along for checking"],
  ),
  sources: [
    { title: "Laser Cutting Design Guide", publisher: "lasercut.parts", url: "https://lasercut.parts/en/design-guide" },
    { title: "How to Prepare a DXF File for Laser Cutting", publisher: "Sigma Laser", url: "https://sigmalasertech.com/guides/dxf-file-for-laser-cutting/" },
    { title: "Sheet Metal Table and Flat View", publisher: t("Onshape 帮助", "Onshape Help"), url: "https://cad.onshape.com/help/Content/PartStudio/sheet_metal_table.htm" },
  ],
  related: { lessons: ["sheet-metal-bend", "process-cost"], cards: ["0.3.2", "3.1.4"] },
}

export default card
