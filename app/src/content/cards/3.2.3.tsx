import { Svg, T } from "@/components/card-figure"
import { byLocale, t } from "@/lib/i18n"
import type { CardDef } from "./types"

/** 3.2.3 标准对照：GB/T、ISO 与 ASME Y14.5. */

const card: CardDef = {
  code: "3.2.3",
  title: t("标准对照：GB/T、ISO 与 ASME Y14.5", "Standards compared: GB/T, ISO and ASME Y14.5"),
  minutes: 5,
  sections: [
    {
      heading: t("其实是两家", "Really two families"),
      body: byLocale(
        <>
          <p>中国的 GB/T 大多照着 ISO 来定：GB/T 4249-2018 修改采用 ISO 8015:2011，GB/T 1182-2018 对应 ISO 1101:2017，GB/T 131-2006 等同采用 ISO 1302:2002。所以看懂国标图，ISO 图也就差不多看懂了。</p>
          <p>另一家是美国的 ASME Y14.5，现行的是 2018 版，2024 年重新确认过。符号长得很像，默认规则却有几处相反。</p>
        </>,
        <>
          <p>Most of China's GB/T standards are built on ISO's: GB/T 4249-2018 is a modified adoption of ISO 8015:2011, GB/T 1182-2018 corresponds to ISO 1101:2017, and GB/T 131-2006 is identical to ISO 1302:2002. If you can read a GB drawing, you can read most ISO ones.</p>
          <p>The other family is the American ASME Y14.5; the current edition is 2018, reaffirmed in 2024. Its symbols look much the same, but several defaults are the opposite.</p>
        </>,
      ),
    },
    {
      heading: t("最要命的一条：尺寸公差管不管形状", "The one that matters most: does a size tolerance control form?"),
      body: byLocale(
        <>
          <p>一根销子，直径 10 ± 0.1，弯了一点，但每个截面量出来都合格。按 ISO 和国标，尺寸只管尺寸，它是合格的；要管弯不弯，得另外标直线度，或者在尺寸后面加 Ⓔ。</p>
          <p>按 ASME，默认就有包容原则（Rule #1）：做到最粗的时候，形状必须是完美的，弯了就不合格。不想要这一条，才在尺寸后面加 Ⓘ。同一张图，换一套标准，判出来的结果不一样。</p>
        </>,
        <>
          <p>Take a pin, 10 ± 0.1 in diameter, slightly bent, with every cross-section in tolerance. By ISO and GB, size only controls size, so it passes. To control the bend, add a straightness tolerance, or put Ⓔ after the size.</p>
          <p>ASME starts with the envelope principle (Rule #1): at its thickest, the form has to be perfect, so a bent pin fails. If you don't want that, add Ⓘ after the size. The same drawing under the other standard gives a different verdict.</p>
        </>,
      ),
    },
    {
      heading: t("未注公差正在换代", "General tolerances are changing"),
      body: byLocale(
        <>
          <p>图上常见「未注公差按 ISO 2768-mK」。m 管尺寸，K 管形状和位置。K 所在的 ISO 2768-2 在 2021 年废止了，接替它的 ISO 22081 不再给现成的数值表。m 所在的 ISO 2768-1 在 2026 年 11 月由 ISO 2768:2026 取代，只管大小和角度，不再管孔距、台阶这类距离。</p>
          <p>老图照旧按当年的版本读，新图就别再写 mK 了，孔距也要自己标公差。国内图纸常写的是 GB/T 1804-m。</p>
        </>,
        <>
          <p>Drawings often say “general tolerances ISO 2768-mK”. The m covers sizes, the K form and position. ISO 2768-2, where K came from, was withdrawn in 2021, and its successor ISO 22081 has no ready-made table. ISO 2768-1, where m came from, was replaced in November 2026 by ISO 2768:2026, which covers only sizes and angles, no longer distances such as hole spacings and steps.</p>
          <p>Read old drawings by the edition of their day. On new ones, stop writing mK, and put your own tolerances on hole spacings. Chinese drawings usually say GB/T 1804-m.</p>
        </>,
      ),
    },
    {
      heading: t("容易弄错的地方", "Easy to get wrong"),
      body: byLocale(
        <ul>
          <li>图上没写用哪一套标准，就按自己习惯的读。先看标题栏里的标准号和投影符号，没有就去问，别猜。</li>
          <li>把第三角画法的图当成第一角。右视图放在右边的是第三角，放在左边的是第一角，看反了，零件就做成镜像。</li>
          <li>以为同轴度、对称度到处都能标。ASME 2018 版已经删掉这两个符号，改用位置度或者跳动；ISO 和国标还保留着。</li>
          <li>给国外工厂发图，把「GB/T 1804-m」翻译成「ISO 2768-m」就完事。数值大体一样，管的范围现在不同了，要紧的尺寸直接标出来最稳。</li>
        </ul>,
        <ul>
          <li>Reading a drawing by the standard you're used to when it doesn't name one. Look for a standard number and a projection symbol in the title block; if there are none, ask rather than guess.</li>
          <li>Taking a third-angle drawing for first angle. When the view from the right is on the right, it's third angle; on the left, first. Get it wrong and the part comes out mirrored.</li>
          <li>Thinking concentricity and symmetry can be used anywhere. ASME dropped both symbols in 2018 in favor of position or runout; ISO and GB still have them.</li>
          <li>Translating “GB/T 1804-m” to “ISO 2768-m” for a shop abroad and leaving it at that. The values are largely the same, but what they cover no longer is. For sizes that matter, state the tolerance.</li>
        </ul>,
      ),
    },
  ],
  figure: {
    Figure: () => (
      <Svg w={320} h={168} label={t("同一根弯了的销子：国标和 ISO 逐个截面量，合格；ASME 要能整根放进最大的圆柱里，不合格", "The same bent pin: GB and ISO measure it section by section and pass it; ASME needs the whole pin to fit inside the largest cylinder, and fails it")}>
        <T x={78} y={18} anchor="middle">
          GB/T · ISO
        </T>
        <T x={242} y={18} anchor="middle">
          ASME
        </T>
        <path d="M 14 78 Q 78 48 142 78 V 100 Q 78 70 14 100 Z" className="fill-muted" strokeWidth={2} />
        <g className="text-primary">
          <path d="M 40 60 V 98 M 36 68 L 40 66 M 78 58 V 90 M 116 60 V 98" strokeWidth={1.5} />
        </g>
        <T x={78} y={126} anchor="middle" tone="muted">
          {t("每一处都合格", "In size everywhere")}
        </T>
        <T x={78} y={150} anchor="middle" className="text-success">
          {t("合格", "Pass")}
        </T>
        <path d="M 178 78 Q 242 48 306 78 V 100 Q 242 70 178 100 Z" className="fill-muted" strokeWidth={2} />
        <g className="text-destructive">
          <path d="M 172 70 H 312 M 172 100 H 312" strokeDasharray="5 3" strokeWidth={1.5} />
        </g>
        <T x={242} y={126} anchor="middle" tone="muted">
          {t("放不进最大的圆柱", "Doesn't fit the envelope")}
        </T>
        <T x={242} y={150} anchor="middle" className="text-destructive">
          {t("不合格", "Fail")}
        </T>
      </Svg>
    ),
    caption: t("同一根销子，弯得一样多。左边只看每个截面的直径，右边要求整根都在两条虚线之间。", "One pin, bent the same. On the left only the diameter at each section counts; on the right the whole pin has to lie between the two dashed lines."),
    after: 1,
  },
  table: {
    caption: t("看图时先对这几条", "Check these first"),
    head: ["", "GB/T", "ISO", "ASME Y14.5"],
    rows: byLocale(
      [
        ["投影", "优先第一角", "第一角、第三角都有", "一般用第三角"],
        ["长度单位", "mm", "mm", "英寸或 mm，看标题栏"],
        ["尺寸管形状吗", "不管（独立原则）", "不管（独立原则）", "管（Rule #1）"],
        ["换成另一种", "加 Ⓔ", "加 Ⓔ", "加 Ⓘ"],
        ["同轴度、对称度", "有", "有", "2018 版起没有"],
        ["未注公差", "GB/T 1804-m", "ISO 2768:2026、ISO 22081", "写在标题栏里"],
        ["粗糙度", "GB/T 131-2006", "ISO 21920-1:2021", "Y14.36，常用微英寸"],
      ],
      [
        ["Projection", "First angle preferred", "Either", "Usually third angle"],
        ["Length unit", "mm", "mm", "Inch or mm: see the title block"],
        ["Does size control form?", "No (independency)", "No (independency)", "Yes (Rule #1)"],
        ["To switch", "Add Ⓔ", "Add Ⓔ", "Add Ⓘ"],
        ["Concentricity, symmetry", "Yes", "Yes", "Gone since 2018"],
        ["General tolerances", "GB/T 1804-m", "ISO 2768:2026, ISO 22081", "Stated in the title block"],
        ["Surface texture", "GB/T 131-2006", "ISO 21920-1:2021", "Y14.36, often microinches"],
      ],
    ),
    after: 2,
    nowrap: [0],
    note: t("标准会修订，动手之前到官方平台查一下是不是现行版本。这里核对于 2026 年 12 月。", "Standards get revised: check on the official site that yours is current before you rely on it. Checked here in December 2026."),
  },
  terms: { concepts: ["projection", "datum"] },
  takeaways: byLocale(
    ["国标跟着 ISO 走，ASME 是另一家；先看标题栏写的是哪一套", "国标和 ISO 的尺寸公差不管形状，ASME 默认管", "ISO 2768 的 mK 写法已经过时，要紧的尺寸和孔距直接标公差"],
    ["GB follows ISO, and ASME is another family: see first which one the title block names", "In GB and ISO a size tolerance doesn't control form; in ASME it does by default", "ISO 2768-mK is out of date: state tolerances on the sizes and hole spacings that matter"],
  ),
  sources: [
    { title: "GB/T 4249-2018 产品几何技术规范（GPS） 基础 概念、原则和规则", publisher: t("全国标准信息公共服务平台", "National standards platform (China)"), url: "https://std.samr.gov.cn/gb/search/gbDetailed?id=7643B2F25128267CE05397BE0A0AAF6A" },
    { title: "GB/T 131-2006 技术产品文件中表面结构的表示法", publisher: t("国家标准全文公开系统", "National standards portal (China)"), url: "https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=E83E2264601B94071763C2D0537B927A" },
    { title: "ISO vs ASME GD&T: Key Differences", publisher: "Sekkei Tech", url: "https://sekkei-tech.com/2026/06/20/iso-vs-asme-gdt-key-differences/" },
    { title: "ISO 2768 General Tolerances", publisher: "Shop Chart Book", url: "https://shopchartbook.com/iso-2768-general-tolerances/" },
    { title: "ISO 2768:2026", publisher: "iTeh Standards", url: "https://standards.iteh.ai/catalog/standards/iso/0c8e062e-4aa9-48d5-a245-94ade8dfd018/iso-2768-2026" },
    { title: "Surface Finish Symbols: How to Read a Drawing Callout", publisher: "Wevolver", url: "https://www.wevolver.com/article/surface-finish-symbols-how-to-read-a-drawing-callout" },
  ],
  related: { lessons: ["gdt-basics", "tolerance-fits", "projection"], cards: ["3.1.1", "3.2.4"] },
}

export default card
