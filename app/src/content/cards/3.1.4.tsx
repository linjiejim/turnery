import { Svg, T } from "@/components/card-figure"
import { byLocale, t } from "@/lib/i18n"
import type { CardDef } from "./types"

/** 3.1.4 装配图、零件序号与明细表. */

const balloon = (x: number, y: number, n: number, tx: number, ty: number) => (
  <g className="text-primary">
    <path d={`M ${tx} ${ty} L ${x} ${y}`} />
    <circle cx={tx} cy={ty} r={1.8} className="fill-current" />
    <circle cx={x} cy={y} r={10} className="fill-background" />
    <T x={x} y={y + 4.5} anchor="middle" tone="primary">
      {n}
    </T>
  </g>
)

const card: CardDef = {
  code: "3.1.4",
  title: t("装配图、零件序号与明细表", "Assembly drawings, balloons and the parts list"),
  minutes: 4,
  sections: [
    {
      heading: t("装配图画给谁看", "Who an assembly drawing is for"),
      body: byLocale(
        <>
          <p>零件图告诉工厂一个零件怎么做，装配图告诉装的人它们怎么装到一起。所以它不重复零件的尺寸，只标装配时用得上的：</p>
          <ul>
            <li>外形尺寸：装进箱子、放上桌子要多大地方。</li>
            <li>安装尺寸：地脚孔的位置和大小。</li>
            <li>配合尺寸：哪里松、哪里紧，比如 H7/g6。</li>
            <li>装好以后才能量的尺寸：间隙、行程、拧紧力矩。</li>
          </ul>
        </>,
        <>
          <p>A part drawing tells the shop how to make one part. An assembly drawing tells the assembler how they go together. So it doesn't repeat the parts' dimensions; it gives only what assembly needs:</p>
          <ul>
            <li>Overall size: how much room it takes in a box or on a bench.</li>
            <li>Mounting sizes: where the fixing holes are and how big.</li>
            <li>Fits: what is loose and what is tight, H7/g6 for example.</li>
            <li>What can only be measured once it's together: gaps, travel, tightening torque.</li>
          </ul>
        </>,
      ),
    },
    {
      heading: t("序号：一种零件一个号", "Balloons: one number per kind of part"),
      body: byLocale(
        <p>规则在 GB/T 4458.2-2003。每一种零件编一个号，同样的四颗螺钉也只编一个。指引线从零件里面引出来，末端画一个小圆点；线和线不要交叉。序号在图的周围排成一行或一列，顺时针或逆时针依次排，找起来才快。</p>,
        <p>The rules are in GB/T 4458.2-2003. Every kind of part gets one number: four identical screws share one. The leader starts inside the part with a small dot, and leaders don't cross. Line the numbers up in a row or a column round the view, running clockwise or counterclockwise, so they are quick to find.</p>,
      ),
    },
    {
      heading: t("明细表：从装配里长出来", "The parts list: it comes from the assembly"),
      body: byLocale(
        <>
          <p>按 GB/T 10609.2-2009，明细栏放在标题栏上方，从下往上填，这样后来加零件，往上接着写就行。单独做成一页 A4 时，才从上往下写。</p>
          <p>基本的几列是：序号、代号、名称、数量、材料、重量、备注。软件能从装配体直接生成，也就是物料清单（BOM），数量是数出来的，不用手填。</p>
        </>,
        <>
          <p>By GB/T 10609.2-2009, the list sits above the title block and is filled in from the bottom up, so a part added later simply goes on top. Only when it is a separate A4 sheet does it run from the top down.</p>
          <p>The basic columns: item, number, name, quantity, material, weight, remarks. Software makes it straight from the assembly as a bill of materials (BOM), with the quantities counted for you.</p>
        </>,
      ),
    },
    {
      heading: t("容易弄错的地方", "Easy to get wrong"),
      body: byLocale(
        <ul>
          <li>序号和明细表对不上。手工改过其中一边，另一边就错了。序号要从明细表里取，加了零件重新排一次。</li>
          <li>明细表里漏了没有建模的东西：胶水、润滑脂、标签、扎带。它们也要买、也要装，手动加一行，数量写清楚。</li>
          <li>标准件只写「螺钉 M3」。长度、头型、材料都没有，买回来的不一定对。写全：标准号、规格、长度，比如「GB/T 70.1 M3×10」。</li>
          <li>把参考用的骨架零件、夹具也数了进去。在装配里把它们设成「不包括在明细表中」。</li>
        </ul>,
        <ul>
          <li>Balloons and list that disagree. Edit one by hand and the other is wrong. Take the numbers from the list, and renumber when a part is added.</li>
          <li>Leaving out what was never modeled: glue, grease, labels, cable ties. They have to be bought and fitted too. Add a line by hand, with the quantity.</li>
          <li>Writing only “screw, M3”. Without length, head and material, what arrives may not fit. Give the standard, the size and the length: “GB/T 70.1 M3×10”.</li>
          <li>Counting skeleton parts and fixtures. In the assembly, set them to be excluded from the parts list.</li>
        </ul>,
      ),
    },
  ],
  figure: {
    Figure: () => (
      <Svg w={320} h={214} label={t("盖板用螺钉装在底座上的剖视图，三个序号对应右下角的明细表", "A section through a cover screwed to a base, with three balloons matching the parts list at the lower right")}>
        <defs>
          <pattern id="card-314-a" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M 0 0 V 7" className="stroke-muted-foreground" strokeWidth={1} />
          </pattern>
          <pattern id="card-314-b" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <path d="M 0 0 V 7" className="stroke-muted-foreground" strokeWidth={1} />
          </pattern>
        </defs>
        <rect x={24} y={58} width={150} height={18} fill="url(#card-314-b)" strokeWidth={2} />
        <path d="M 24 76 H 174 V 126 H 24 Z" fill="url(#card-314-a)" strokeWidth={2} />
        <rect x={92} y={56} width={14} height={50} className="fill-background" strokeWidth={2} />
        <rect x={84} y={44} width={30} height={14} rx={2} className="fill-background" strokeWidth={2} />
        <path d="M 99 36 V 114" className="stroke-muted-foreground" strokeWidth={1} strokeDasharray="8 3 2 3" />
        {balloon(216, 28, 3, 108, 50)}
        {balloon(216, 60, 2, 160, 68)}
        {balloon(216, 92, 1, 160, 100)}
        <g>
          <path d="M 96 142 H 312 V 206 H 96 Z M 96 158 H 312 M 96 174 H 312 M 96 190 H 312 M 124 142 V 206 M 200 142 V 206 M 232 142 V 206" />
          {(
            [
              ["3", t("螺钉", "Screw"), "4", "GB/T 70.1"],
              ["2", t("盖板", "Cover"), "1", "6061"],
              ["1", t("底座", "Base"), "1", "6061"],
              [t("序号", "Item"), t("名称", "Name"), t("数量", "Qty"), t("材料、备注", "Material")],
            ] as const
          ).map((row, i) => (
            <g key={row[0]}>
              <T x={110} y={155 + i * 16} anchor="middle" tone={i < 3 ? "primary" : "muted"}>
                {row[0]}
              </T>
              <T x={162} y={155 + i * 16} anchor="middle" tone={i < 3 ? undefined : "muted"}>
                {row[1]}
              </T>
              <T x={216} y={155 + i * 16} anchor="middle" tone={i < 3 ? undefined : "muted"}>
                {row[2]}
              </T>
              <T x={272} y={155 + i * 16} anchor="middle" tone={i < 3 ? undefined : "muted"}>
                {row[3]}
              </T>
            </g>
          ))}
        </g>
      </Svg>
    ),
    caption: t("四颗一样的螺钉只有一个序号 3，数量写在明细表里。表头在最下面，零件往上加；相邻两个零件的剖面线方向相反。", "Four identical screws share the number 3, with the quantity in the list. The header is at the bottom and items are added upwards. Neighboring parts are hatched in opposite directions."),
    after: 2,
  },
  terms: { concepts: ["exploded-view", "section"] },
  takeaways: byLocale(
    ["装配图只标外形、安装、配合和装好才能量的尺寸", "一种零件一个序号，指引线不交叉，沿一个方向排", "明细表在标题栏上方，从下往上填；从装配体自动生成，再手动补上没建模的东西"],
    ["An assembly drawing gives only overall, mounting and fit sizes, and what can be measured once assembled", "One number per kind of part, leaders that don't cross, running one way round", "The list sits above the title block and grows upwards; generate it from the assembly, then add what was never modeled"],
  ),
  sources: [
    { title: "GB/T 4458.2-2003 机械制图 装配图中零、部件序号及其编排方法", publisher: t("国家标准全文公开系统", "National standards portal (China)"), url: "https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=6A25994FA2F4188305AE8AB6DF632347" },
    { title: "GB/T 10609.2-2009 技术制图 明细栏", publisher: t("国家标准全文公开系统", "National standards portal (China)"), url: "https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=9CEFF0911E541E55BCBCAFD161583376" },
    { title: "机械制图工程手册（第二版）1.4 明细栏", publisher: t("QQ 阅读", "QQ Reading"), url: "https://m.on.qq.com/read/1025794949/8" },
  ],
  related: { lessons: ["interference", "assembly-dof"], teardowns: ["enclosure"], cards: ["2.3.3", "3.1.1"] },
}

export default card
