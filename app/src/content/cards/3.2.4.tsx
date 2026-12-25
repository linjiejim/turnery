import { Svg, T } from "@/components/card-figure"
import { byLocale, t } from "@/lib/i18n"
import type { CardDef } from "./types"

/** 3.2.4 表面粗糙度与技术要求. */

/** The surface-texture symbol standing on (x, y); `kind`: any process, material removed, material kept. */
const symbol = (x: number, y: number, kind: "any" | "cut" | "keep", text?: string) => (
  <g strokeWidth={2}>
    <path d={`M ${x - 12} ${y - 20} L ${x} ${y} L ${x + 24} ${y - 42}${text ? ` H ${x + 74}` : ""}`} />
    {kind === "cut" && <path d={`M ${x - 12} ${y - 20} H ${x + 11.4}`} />}
    {kind === "keep" && <circle cx={x} cy={y - 14} r={6.4} />}
    {text && (
      <T x={x + 29} y={y - 28}>
        {text}
      </T>
    )}
  </g>
)

const card: CardDef = {
  code: "3.2.4",
  title: t("表面粗糙度与技术要求", "Surface roughness and general notes"),
  minutes: 5,
  sections: [
    {
      heading: t("Ra 是什么", "What Ra is"),
      body: byLocale(
        <>
          <p>再光的表面，放大看也是一道道沟和脊。Ra 是把这些高低起伏取平均，单位是微米（µm），数字越小越光。Rz 看的是最高的脊到最深的沟，一道深划痕就能让它变得很大。</p>
          <p>一般的加工面用 Ra 就够；要密封、要承受来回受力的面，常常再加一个 Rz。</p>
        </>,
        <>
          <p>However smooth a surface looks, enlarged it is all grooves and ridges. Ra is the average height of those ups and downs, in micrometers (µm): the smaller, the smoother. Rz looks at the highest ridge to the deepest groove, so one deep scratch makes it large.</p>
          <p>For ordinary machined faces Ra is enough. Faces that seal, or carry repeated loads, often get an Rz as well.</p>
        </>,
      ),
    },
    {
      heading: t("符号怎么读", "Reading the symbol"),
      body: byLocale(
        <>
          <p>对勾形状的符号，尖端指着要管的那个面。对勾上加一横，表示要去除材料，也就是切、磨；加一个圆圈，表示不许去除材料，保持铸出来、轧出来的样子；什么都不加，用什么方法都行。数值写在横线下面，参数名不能省：写「Ra 3.2」，不写「3.2」。</p>
          <p>大多数面要求一样的，在标题栏附近写一次，图上只标例外的几个。写法见 GB/T 131-2006。</p>
        </>,
        <>
          <p>The symbol is a check mark whose tip points at the face it governs. With a bar across, material must be removed: cut or ground. With a circle, it must not be: leave the face as cast or rolled. With neither, any process will do. The value goes under the line, and never without its parameter: “Ra 3.2”, not “3.2”.</p>
          <p>When most faces have the same requirement, state it once near the title block and mark only the exceptions on the views. GB/T 131-2006 shows how.</p>
        </>,
      ),
    },
    {
      heading: t("该写多少", "How much to ask for"),
      body: byLocale(
        <p>从用途往回推：这个面要不要配合、密封、滑动、给人看？都不要，就写最宽的。每光一档，都要多走一遍更慢的刀，或者换成磨床，价钱跟着涨。下面的表是常见的对应，拿来起步；真要省钱，问一下工厂不加价能做到多少。</p>,
        <p>Work back from what the face does. Does it fit, seal, slide or show? If not, ask for the coarsest. Each step finer takes another, slower pass or a grinder, and the price goes up. The table gives common pairings to start from; to save money, ask the shop what it can do at no extra charge.</p>,
      ),
    },
    {
      heading: t("技术要求写什么", "What goes in the general notes"),
      body: byLocale(
        <>
          <p>视图和尺寸说不清的，用文字写在标题栏上方或左边。一条一件事，写得出来就要检得出来：</p>
          <ol>
            <li>未注尺寸公差按 GB/T 1804-m。</li>
            <li>未注圆角 R0.5，锐边倒钝 C0.3。</li>
            <li>去毛刺，清除切屑和油污。</li>
            <li>表面喷砂后阳极氧化，黑色；标 ★ 的孔遮蔽，不做处理。</li>
            <li>所有尺寸为表面处理后的尺寸。</li>
          </ol>
        </>,
        <>
          <p>What views and dimensions can't say goes in words above or to the left of the title block. One thing per line, and only what can be checked:</p>
          <ol>
            <li>Unstated tolerances to GB/T 1804-m.</li>
            <li>Unstated radii R0.5; break sharp edges C0.3.</li>
            <li>Deburr; remove chips and oil.</li>
            <li>Bead blast, then anodize black; mask holes marked ★.</li>
            <li>All dimensions apply after finishing.</li>
          </ol>
        </>,
      ),
    },
    {
      heading: t("容易弄错的地方", "Easy to get wrong"),
      body: byLocale(
        <ul>
          <li>整张图写一个「全部 Ra 0.8」。看不见的安装面也要磨，钱花在没人在意的地方。</li>
          <li>把粗糙度当公差。面可以很光，却是歪的、鼓的；平不平要用平面度去管。</li>
          <li>写「表面光滑」「无明显瑕疵」。两个人看法不同，就没法验收。给数值，或者约定一块样板。</li>
          <li>忘了镀层和氧化层也有厚度。配合面、螺纹要写清楚，尺寸是处理前的，还是处理后的。</li>
          <li>看老图不留神：旧标准里的 Rz 指十点高度，现在指最大高度，同一个字母，不是一回事。</li>
        </ul>,
        <ul>
          <li>One note for the whole drawing, “Ra 0.8 all over”. Hidden mounting faces get ground too, and the money goes where nobody looks.</li>
          <li>Treating roughness as a tolerance. A face can be very smooth and still tilted or bulging; use flatness to control that.</li>
          <li>Writing “smooth surface” or “no visible defects”. Two people will disagree, and it can't be accepted or refused. Give a number, or agree on a sample.</li>
          <li>Forgetting that plating and anodizing have a thickness. For fits and threads, say whether sizes are before or after the finish.</li>
          <li>Reading old drawings carelessly: Rz used to mean ten-point height and now means maximum height. Same letters, different things.</li>
        </ul>,
      ),
    },
  ],
  figure: {
    Figure: () => (
      <Svg w={320} h={132} label={t("三个表面结构符号：任何方法、去除材料、不去除材料", "Three surface-texture symbols: any process, material removed, material not removed")}>
        {symbol(46, 74, "any")}
        <g className="text-primary">{symbol(132, 74, "cut", "Ra 3.2")}</g>
        {symbol(258, 74, "keep")}
        <path d="M 14 75 H 94 M 104 75 H 214 M 224 75 H 306" className="stroke-muted-foreground" />
        <T x={54} y={98} anchor="middle">
          {t("方法不限", "Any process")}
        </T>
        <T x={159} y={98} anchor="middle" tone="primary">
          {t("要去除材料", "Machined")}
        </T>
        <T x={265} y={98} anchor="middle">
          {t("不去除材料", "Left as made")}
        </T>
        <T x={159} y={120} anchor="middle" tone="muted">
          {t("切削或磨，Ra 不超过 3.2 µm", "Cut or ground, Ra 3.2 µm at most")}
        </T>
      </Svg>
    ),
    caption: t("符号的尖端落在要管的那个面上。", "The tip of the symbol rests on the face it governs."),
    after: 1,
  },
  table: {
    caption: t("Ra、常见做法和用在哪里", "Ra, how it's usually made, and where"),
    head: byLocale(["Ra（µm）", "常见做法", "用在哪里"], ["Ra (µm)", "Usual process", "Where"]),
    rows: byLocale(
      [
        ["12.5", "粗车、粗铣", "不接触的面、外壳内侧"],
        ["6.3", "半精车、半精铣", "支架、罩壳"],
        ["3.2", "精车、精铣", "装配基准、静密封面"],
        ["1.6", "精铰、精车", "滑动配合、齿轮孔"],
        ["0.8", "磨削、精铰", "动密封、轴承颈"],
        ["0.4", "精磨、珩磨", "液压柱塞、精密量规"],
      ],
      [
        ["12.5", "Rough turning, rough milling", "Faces nothing touches, insides of housings"],
        ["6.3", "Semi-finish turning, milling", "Brackets, covers"],
        ["3.2", "Finish turning, finish milling", "Assembly datums, static seals"],
        ["1.6", "Fine reaming, fine turning", "Sliding fits, gear bores"],
        ["0.8", "Grinding, fine reaming", "Moving seals, bearing journals"],
        ["0.4", "Fine grinding, honing", "Hydraulic plungers, precision gauges"],
      ],
    ),
    after: 2,
    nowrap: [0],
  },
  terms: { concepts: ["datum"] },
  takeaways: byLocale(
    ["Ra 是平均起伏，越小越光；符号上一横是要加工，圆圈是不许动", "从用途往回推该多光，没有用途的面写最宽的", "技术要求一条一件事，写得出来就要检得出来"],
    ["Ra is the average roughness, smaller is smoother; a bar means machine it, a circle means leave it", "Work back from what a face does; where it does nothing, ask for the coarsest", "General notes: one thing per line, and only what can be checked"],
  ),
  sources: [
    { title: "GB/T 131-2006 技术产品文件中表面结构的表示法", publisher: t("国家标准全文公开系统", "National standards portal (China)"), url: "https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=E83E2264601B94071763C2D0537B927A" },
    { title: "GB/T 131-2006 技术产品文件中表面结构的表示法（与 1993 版的差别）", publisher: t("全国标准信息公共服务平台", "National standards platform (China)"), url: "https://std.samr.gov.cn/gb/search/gbDetailed?id=71F772D7C281D3A7E05397BE0A0AB82A" },
    { title: "Surface Finish Symbols: How to Read a Drawing Callout", publisher: "Wevolver", url: "https://www.wevolver.com/article/surface-finish-symbols-how-to-read-a-drawing-callout" },
    {
      title: "表面粗糙度 Ra1.6 / Ra3.2 / Ra0.8 到底怎么选？加工方法与配合关系",
      publisher: t("工程知识文章", "Engineering notes"),
      url: "https://www.engstudy.top/questions/articles/%E8%A1%A8%E9%9D%A2%E7%B2%97%E7%B3%99%E5%BA%A6-ra16-ra32-ra08-%E5%88%B0%E5%BA%95%E6%80%8E%E4%B9%88%E9%80%89%E5%8A%A0%E5%B7%A5%E6%96%B9%E6%B3%95%E4%B8%8E%E9%85%8D%E5%90%88%E5%85%B3%E7%B3%BB",
    },
  ],
  related: { lessons: ["cnc-rules-cost", "gdt-basics", "tolerance-fits"], cards: ["3.2.3"] },
}

export default card
