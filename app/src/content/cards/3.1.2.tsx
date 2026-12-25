import { Arrow, Svg, T } from "@/components/card-figure"
import { byLocale, t } from "@/lib/i18n"
import type { CardDef } from "./types"

/** 3.1.2 由模型生成视图. */

const card: CardDef = {
  code: "3.1.2",
  title: t("由模型生成视图：选哪几个", "Creating views from the model: which ones"),
  minutes: 4,
  sections: [
    {
      heading: t("先定主视图", "Start with the front view"),
      body: byLocale(
        <>
          <p>软件从模型生成视图只要点几下，难的是选。先选主视图：把最能说明形状的那一面朝前，同时尽量按零件加工或者工作时的位置摆。轴类零件横着放，因为车床上它就是横着的。</p>
          <p>其他视图从主视图投影出来，自动对齐，改了模型一起更新。没有特别说明时，GB/T 4458.1-2002 用第一角画法。</p>
        </>,
        <>
          <p>Generating views from a model takes a few clicks; choosing them is the hard part. Start with the front view: turn the most telling side to the front, and if you can, place the part the way it is machined or used. Shafts lie horizontally, as they do in the lathe.</p>
          <p>The other views are projected from it, stay aligned with it, and update with the model. Unless stated otherwise, GB/T 4458.1-2002 uses first-angle projection.</p>
        </>,
      ),
    },
    {
      heading: t("够用就停", "Stop when it's enough"),
      body: byLocale(
        <>
          <p>每加一个视图，先问：它说了什么别的视图没说的？说不出来，就删掉。</p>
          <ul>
            <li>回转体：一个视图，加上直径符号，就够了。</li>
            <li>平板：一个视图，厚度写在标题栏或者注释里。</li>
            <li>一般零件：主视图加一到两个，里面有孔有腔的，用剖视代替虚线。</li>
          </ul>
        </>,
        <>
          <p>Before adding a view, ask what it says that the others don't. If there is no answer, drop it.</p>
          <ul>
            <li>A turned part: one view, plus diameter symbols.</li>
            <li>A flat plate: one view, its thickness in the title block or a note.</li>
            <li>Most other parts: the front view and one or two more; where there are holes and cavities, a section instead of hidden lines.</li>
          </ul>
        </>,
      ),
    },
    {
      heading: t("看不清的地方，换一种画法", "When something isn't clear, draw it another way"),
      body: byLocale(
        <p>内部用剖视，斜面用斜视图，小地方用局部放大图，太长的用断裂画法。下面的表列出了什么时候用哪一种。它们都要标清楚：剖在哪里、往哪看、放大几倍，用字母对上。</p>,
        <p>Use a section for the inside, an auxiliary view for a sloping face, a detail view for something small, a broken view for something long. The table shows when to use which. Each has to be labeled, with letters that match: where it was cut, which way you look, how much it is enlarged.</p>,
      ),
    },
    {
      heading: t("容易弄错的地方", "Easy to get wrong"),
      body: byLocale(
        <ul>
          <li>以为视图越多越清楚。同一个尺寸在两个视图里都看得到，就可能标两遍，改的时候漏掉一处。</li>
          <li>把软件自动生成的虚线全留着。虚线多了，谁也看不出哪条是哪个孔；换成剖视，或者关掉不需要的。</li>
          <li>等轴测图画得漂亮，就省掉了三视图。等轴测帮人一眼看懂，但不能用来标加工尺寸；放在右上角当说明就好。</li>
          <li>剖切线从筋和轴的正中间穿过，就给它们画上剖面线。国标的习惯是，纵向剖到的筋、实心轴和螺钉按不剖画，不然看上去像一整块实心。</li>
        </ul>,
        <ul>
          <li>Thinking more views make it clearer. When a dimension shows in two views, it may be given twice, and one gets missed at the next change.</li>
          <li>Keeping every hidden line the software drew. With enough of them, no one can tell which belongs to which hole. Use a section, or switch off the ones you don't need.</li>
          <li>Leaving out the orthographic views because the isometric looks good. An isometric helps people understand at a glance, but isn't for machining dimensions; put it in the upper right as an illustration.</li>
          <li>Hatching ribs and shafts when the cutting plane runs along them. By convention, ribs, solid shafts and screws cut lengthwise are drawn uncut, or they look like one solid lump.</li>
        </ul>,
      ),
    },
  ],
  figure: {
    Figure: () => (
      <Svg w={320} h={196} label={t("一根带键槽的轴：一个主视图、一个断面图、一个局部放大图", "A shaft with a keyway: one front view, one removed section and one detail view")}>
        <defs>
          <pattern id="card-312-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M 0 0 V 6" className="stroke-muted-foreground" strokeWidth={1} />
          </pattern>
        </defs>
        <path d="M 6 58 H 306" className="stroke-muted-foreground" strokeWidth={1} strokeDasharray="10 3 2 3" />
        <path d="M 16 40 H 96 V 30 H 206 V 40 H 296 V 76 H 206 V 86 H 96 V 76 H 16 Z" strokeWidth={2} />
        <path d="M 96 40 V 76 M 206 40 V 76" />
        <rect x={120} y={50} width={56} height={16} rx={8} strokeWidth={2} />
        <g className="text-primary">
          <path d="M 150 18 V 28 M 150 88 V 98" strokeWidth={2.5} />
          <Arrow x1={150} y1={21} x2={166} y2={21} />
          <Arrow x1={150} y1={95} x2={166} y2={95} />
          <T x={136} y={24} tone="primary">
            A
          </T>
          <T x={136} y={102} tone="primary">
            A
          </T>
          <circle cx={206} cy={36} r={13} />
          <T x={222} y={24} tone="primary">
            B
          </T>
        </g>
        <T x={74} y={122} anchor="middle" tone="muted">
          A–A
        </T>
        <path d="M 100.8 150 A 28 28 0 1 0 100.8 166 H 90 V 150 Z" fill="url(#card-312-hatch)" strokeWidth={2} />
        <T x={226} y={122} anchor="middle" tone="muted">
          B 4:1
        </T>
        <path d="M 184 178 V 142 H 222 Q 230 142 230 150 V 160 H 268" strokeWidth={2} />
        <path d="M 184 178 C 200 184 214 172 230 180 S 258 176 268 180 V 160" className="stroke-muted-foreground" strokeWidth={1} />
      </Svg>
    ),
    caption: t("这根轴只要一个主视图。键槽多深，看断面 A–A；台阶根部的小圆角，看放大四倍的 B。", "This shaft needs only one front view. Section A–A shows how deep the keyway is; detail B, four times enlarged, shows the small fillet at the shoulder."),
    after: 2,
  },
  table: {
    caption: t("什么时候用哪一种", "Which one, when"),
    head: byLocale(["画法", "用在哪里", "要标什么"], ["View", "Use it for", "Label it with"]),
    rows: byLocale(
      [
        ["基本视图", "从前后、左右、上下看过去的外形", "按位置放好就不用标"],
        ["向视图", "放不进原来位置的基本视图", "箭头和字母"],
        ["局部视图", "只有一小块没说清", "箭头和字母，断开处画波浪线"],
        ["斜视图", "正对着倾斜的面看", "箭头和字母，可以转正，加旋转符号"],
        ["剖视图", "里面的孔和腔", "剖切线、箭头、字母"],
        ["断面图", "只要看这一刀的形状：轴、筋、型材", "剖切线、字母"],
        ["局部放大图", "太小，标不下尺寸的地方", "圆圈、字母、放大比例"],
        ["断裂画法", "又长、截面又不变的零件", "尺寸仍然标全长"],
      ],
      [
        ["Basic view", "The outside from the front, sides, top and so on", "Nothing, if it is in its place"],
        ["Reference view", "A basic view that doesn't fit its place", "An arrow and a letter"],
        ["Partial view", "Only a small area left unclear", "An arrow and a letter, a wavy break line"],
        ["Auxiliary view", "Looking straight at a sloping face", "An arrow and a letter; a rotation sign if turned upright"],
        ["Section view", "Holes and cavities inside", "The cutting line, arrows and letters"],
        ["Cross-section", "Only the shape of the cut: shafts, ribs, profiles", "The cutting line and letters"],
        ["Detail view", "Something too small to dimension", "A circle, a letter and the scale"],
        ["Broken view", "A long part whose section doesn't change", "Still the full length"],
      ],
    ),
    after: 2,
    nowrap: [0],
  },
  terms: { concepts: ["projection", "section"] },
  takeaways: byLocale(
    ["主视图最要紧：选最说明形状的一面，按加工或工作位置放", "每个视图都要说出别的视图没说的，说不出就删", "里面用剖视，斜面用斜视图，小处放大，长件断开，都用字母标清楚"],
    ["The front view matters most: the most telling side, placed as machined or used", "Every view has to say something the others don't, or it goes", "Sections for the inside, auxiliary views for slopes, details for the small, breaks for the long, all labeled with letters"],
  ),
  sources: [
    { title: "GB/T 4458.1-2002 机械制图 图样画法 视图", publisher: t("国家标准全文公开系统", "National standards portal (China)"), url: "https://openstd.samr.gov.cn/bzgk/gb/newGbInfo?hcno=1B3AE836354647D640A592D775EDB683" },
    { title: "GB/T 4458.1-2002 机械制图 图样画法 视图", publisher: t("国家数字标准馆", "National Digital Standards Library (China)"), url: "https://www.ndls.org.cn/standard/detail/b58216091ed065712f76b8da59789231" },
    { title: "GB/T 4458.6-2002 机械制图 图样画法 剖视图和断面图", publisher: t("国家标准全文公开系统", "National standards portal (China)"), url: "https://openstd.samr.gov.cn/bzgk/std/newGbInfo?hcno=98FC4489987C8309C89CC2816AFFCE9C" },
  ],
  related: { lessons: ["projection", "section-views", "dimensioning"], cards: ["0.2.4", "3.1.1"] },
}

export default card
