import { Arrow, Svg, T } from "@/components/card-figure"
import { byLocale, t } from "@/lib/i18n"
import type { CardDef } from "./types"

/** 3.1.1 图纸、图框与标题栏. */

const card: CardDef = {
  code: "3.1.1",
  title: t("图纸、图框与标题栏", "Sheets, borders and title blocks"),
  minutes: 4,
  sections: [
    {
      heading: t("纸：五种基本幅面", "Paper: five basic sizes"),
      body: byLocale(
        <>
          <p>图纸幅面按 GB/T 14689-2008，优先用 A0 到 A4 五种。每小一号，就是把上一号沿长边对折一次：两张 A4 拼成一张 A3。</p>
          <p>选多大，看零件要画几个视图、标多少尺寸，不看零件本身多大。一个小零件细节很多，也可以用 A3。</p>
        </>,
        <>
          <p>Sheet sizes follow GB/T 14689-2008, which prefers the five sizes A0 to A4. Each is the one above it folded once across its long side: two A4 sheets make an A3.</p>
          <p>Choose by how many views and dimensions the part needs, not by how big the part is. A small part with a lot of detail may well need A3.</p>
        </>,
      ),
    },
    {
      heading: t("框：留不留装订边", "Border: with or without a binding margin"),
      body: byLocale(
        <p>图框线用粗实线画。要装订的，左边留 25 mm，其余三边留得少；不装订的，四边一样宽。现在大多数图发 PDF，不装订，用四边等宽的就行。同一套图只用一种。</p>,
        <p>The border is a thick solid line. A sheet that will be bound leaves 25 mm on the left and less on the other three sides; one that won't leaves the same on all four. Most drawings now go out as PDFs, so equal margins will do. Use one style throughout a set.</p>,
      ),
    },
    {
      heading: t("标题栏：图纸的身份证", "Title block: the drawing's identity card"),
      body: byLocale(
        <>
          <p>放在右下角，读标题栏的方向就是看图的方向。按 GB/T 10609.1-2008，它分成四块：更改区、签字区、名称及代号区、其他区，分区可以按需要增减。</p>
          <p>真正不能空的是这几格：图样代号、名称、材料、比例、版本或更改标记、共几张第几张。再加上投影符号，看图的人才不会把左右看反。</p>
        </>,
        <>
          <p>It sits in the lower right corner, and the way you read it is the way you read the drawing. GB/T 10609.1-2008 divides it into four areas, changes, signatures, name and number, and others, which you may add to or trim.</p>
          <p>The ones that can't be empty: drawing number, name, material, scale, revision, and sheet x of y. Add the projection symbol, so nobody reads left as right.</p>
        </>,
      ),
    },
    {
      heading: t("比例：图上比实物", "Scale: drawing to object"),
      body: byLocale(
        <>
          <p>比例写成「图上 : 实物」。1:2 是缩小一半，2:1 是放大一倍。GB/T 14690-1993 优先用 1、2、5 这几个数：1:1、1:2、1:5、1:10，放大用 2:1、5:1。</p>
          <p>尺寸数字永远写实物的大小，和比例无关。图是按 1:2 画的，100 mm 长的边仍然标 100。</p>
        </>,
        <>
          <p>Scale is written drawing : object. 1:2 is half size, 2:1 is double. GB/T 14690-1993 prefers the numbers 1, 2 and 5: 1:1, 1:2, 1:5 and 1:10, and 2:1 or 5:1 for enlargements.</p>
          <p>Dimensions always give the real size, whatever the scale. On a 1:2 drawing, an edge 100 mm long is still marked 100.</p>
        </>,
      ),
    },
    {
      heading: t("容易弄错的地方", "Easy to get wrong"),
      body: byLocale(
        <ul>
          <li>以为模板是软件自带的就能用。多数软件的默认模板是别国标准：第三角画法、英寸、别家的标题栏。先做一份自己的模板：幅面、第一角、毫米、标题栏，全公司都从它开始。</li>
          <li>以为打印出来的图可以拿尺子量。打印时选了「适合页面」，比例就不准了；没标的尺寸去问人，或者去量模型，不要量图。</li>
          <li>标题栏的名称、材料、重量手工填。零件改了，图上还是旧的。让它们从零件属性里自动取，只在一处填。</li>
        </ul>,
        <ul>
          <li>Thinking the template that came with the software will do. Many defaults follow another country's standard: third angle, inches, someone else's title block. Make your own first, with size, first angle, millimeters and title block, and start every drawing from it.</li>
          <li>Thinking you can measure a printout with a ruler. “Fit to page” already spoils the scale. For a missing dimension ask, or measure the model, never the print.</li>
          <li>Typing the name, material and weight into the title block by hand. The part changes and the drawing keeps the old ones. Link them to the part's properties, and fill them in once.</li>
        </ul>,
      ),
    },
  ],
  figure: {
    Figure: () => (
      <Svg w={320} h={212} label={t("一张留装订边的 A3 图纸：左边 25，其余 5，标题栏在右下角", "An A3 sheet with a binding margin: 25 on the left, 5 elsewhere, the title block in the lower right corner")}>
        <rect x={12} y={10} width={296} height={176} className="stroke-muted-foreground" />
        <rect x={32} y={16} width={270} height={164} strokeWidth={2.5} />
        <g className="text-primary">
          <rect x={186} y={136} width={116} height={44} strokeWidth={2} />
          <path d="M 226 136 V 180 M 266 136 V 180 M 186 158 H 226 M 266 158 H 302" />
          <T x={246} y={162} anchor="middle" tone="primary">
            {t("名称", "Name")}
          </T>
        </g>
        <T x={180} y={150} anchor="end" tone="primary">
          {t("标题栏", "Title block")}
        </T>
        <g className="text-muted-foreground">
          <Arrow x1={12} y1={98} x2={32} y2={98} both />
          <T x={38} y={102} tone="muted">
            {t("装订边 25", "Binding 25")}
          </T>
          <Arrow x1={270} y1={62} x2={302} y2={62} />
          <T x={266} y={66} anchor="end" tone="muted">
            {t("其余 5", "5 elsewhere")}
          </T>
        </g>
        <T x={160} y={206} anchor="middle" tone="muted">
          A3 · 420 × 297
        </T>
      </Svg>
    ),
    caption: t("外面的细线是纸边，里面的粗线是图框。标题栏贴着图框的右下角。", "The thin outer line is the edge of the paper, the thick inner one the border. The title block sits in the border's lower right corner."),
    after: 1,
  },
  table: {
    caption: t("基本幅面和图框留边（mm）", "Basic sizes and margins (mm)"),
    head: byLocale(["幅面", "尺寸", "不装订：四边", "装订：左边", "装订：其余"], ["Size", "Dimensions", "Unbound: all sides", "Bound: left", "Bound: others"]),
    rows: [
      ["A0", "841 × 1189", "20", "25", "10"],
      ["A1", "594 × 841", "20", "25", "10"],
      ["A2", "420 × 594", "10", "25", "10"],
      ["A3", "297 × 420", "10", "25", "5"],
      ["A4", "210 × 297", "10", "25", "5"],
    ],
    after: 1,
    nowrap: [0, 1],
  },
  terms: { concepts: ["projection"] },
  takeaways: byLocale(
    ["幅面看内容多少来选，优先 A0 到 A4；图框要么留 25 的装订边，要么四边等宽", "标题栏在右下角，代号、材料、比例、版本不能空，最好从零件属性里自动取", "比例是图上比实物，尺寸数字永远写实物大小"],
    ["Choose a sheet by how much goes on it, A0 to A4 first; the border has either a 25 mm binding margin or equal sides", "The title block sits lower right; number, material, scale and revision can't be empty, and are best linked to the part", "Scale is drawing to object, and dimensions always give the real size"],
  ),
  sources: [
    { title: "GB/T 14689-2008 技术制图 图纸幅面和格式", publisher: t("国家标准全文公开系统", "National standards portal (China)"), url: "https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=6C3BD0FCD8FFFE7CEC6404FB0180EA96" },
    { title: "图纸幅面和格式（摘自 GB/T 14689-2008）", publisher: t("机械工具网", "mechtool.cn"), url: "https://www.mechtool.cn/drawingandaccuracy/drawingandaccuracy_drawingformat.html" },
    { title: "GB/T 10609.1-2008 技术制图 标题栏", publisher: t("国家标准全文公开系统", "National standards portal (China)"), url: "https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=0F8577CB9AB82D5819048A87920CABAB" },
    { title: "机械制图工程手册（第二版）1.3 标题栏", publisher: t("QQ 阅读", "QQ Reading"), url: "https://m.ibooks.qq.com/read/1025794949/7" },
    { title: "GB/T 14690-1993 技术制图 比例", publisher: t("国家标准全文公开系统", "National standards portal (China)"), url: "https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=C111329A862219BCCCAAF32E14FF4CD0" },
  ],
  related: { lessons: ["projection"], cards: ["3.1.2", "3.2.3"] },
}

export default card
