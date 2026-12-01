import { Arrow, Svg, T } from "@/components/card-figure"
import { byLocale, t } from "@/lib/i18n"
import type { CardDef } from "./types"

/** 1.5.1 全局变量与方程. */

const card: CardDef = {
  code: "1.5.1",
  title: t("全局变量：改一处，全局联动", "Global variables and equations"),
  minutes: 4,
  sections: [
    {
      heading: t("从一个零件的参数，到一组零件的参数", "From one part's parameters to parameters for several parts"),
      body: byLocale(
        <>
          <p>「参数与方程」讲的是零件内部：宽度、壁厚、孔距。真实产品里，同一个数会出现在好几个零件上：电路板的宽度决定外壳的内宽，电路板的孔位决定外壳里螺丝柱的位置，也决定盖子上开孔的位置。</p>
          <p>把这些共用的数放在一个地方，各零件只引用它，这就是全局变量。改它一次，所有引用它的零件一起更新，不会出现「外壳改了、盖子忘了改」。</p>
        </>,
        <>
          <p>
            “Parameters and equations” is about the inside of one part: width, wall thickness, hole spacing. In a real product the same number turns up in several parts: the circuit board's width sets the enclosure's inside width, and the
            board's hole positions set where the screw bosses go inside the enclosure, and also where the holes in the lid go.
          </p>
          <p>
            Put these shared numbers in one place and have each part only reference them: that is a global variable. Change it once and every part that references it updates together, so you never end up with “changed the enclosure,
            forgot the lid”.
          </p>
        </>,
      ),
    },
    {
      heading: t("各软件怎么共享", "How each package shares them"),
      body: byLocale(
        <ul>
          <li>SOLIDWORKS：全局变量写在「方程式」对话框里。要跨文件共享，把方程式导出成文本文件并「链接到外部文件」：改这个文本文件，所有链接它的零件和装配体都会更新。</li>
          <li>Fusion：用户参数属于单个设计。要跨设计共享，把一个只放公共参数的设计「衍生」到其他设计里，帮助里把这种用法叫「公用参数」。</li>
          <li>Onshape：Variable Studio 里的变量可以给同一文档里的所有 Part Studio 和装配体用，也能插入别的文档（源文档要先建版本）。</li>
          <li>FreeCAD：没有全局变量。用一张电子表格存参数，给单元格设别名，任何表达式都能读；跨文档引用也可以，但主文档要先保存，而且不能改名。</li>
        </ul>,
        <ul>
          <li>
            SOLIDWORKS: global variables go in the “Equations” dialog. To share them across files, export the equations to a text file and “Link to external file”: edit that text file, and every part and assembly linked to it updates.
          </li>
          <li>Fusion: user parameters belong to a single design. To share them across designs, “Derive” a design that holds only the common parameters into the other designs; the help calls these “common parameters”.</li>
          <li>
            Onshape: variables in a Variable Studio can be used by every Part Studio and Assembly in the same document, and can be inserted into other documents too (create a version of the source document first).
          </li>
          <li>
            FreeCAD: there are no global variables. Keep the parameters in a spreadsheet and give the cells aliases, and any expression can read them. References across documents work too, but the master document has to be saved first and
            can't be renamed.
          </li>
        </ul>,
      ),
    },
    {
      heading: t("管好一张参数表", "Keeping a parameter table in order"),
      body: byLocale(
        <ul>
          <li>只放真正共用的数：总体尺寸、配合间隙、标准件规格。零件内部的细节留在零件里。</li>
          <li>
            名字说清楚意思：<code>pcb_width</code>、<code>gap</code>，不要 <code>a1</code>。
          </li>
          <li>
            派生值写公式，不要复制数字：<code>case_inner = pcb_width + 2 * gap</code>。
          </li>
          <li>不要循环：A 由 B 算、B 又由 A 算，就说明还没想清楚谁决定谁。SOLIDWORKS 会把循环的方程式标出来并警告，Onshape 的「派生」不接受循环参考。</li>
        </ul>,
        <ul>
          <li>Only put in numbers that really are shared: overall dimensions, fit clearances, standard part sizes. Details internal to one part stay in that part.</li>
          <li>
            Use names that say what they mean: <code>pcb_width</code>, <code>gap</code>, not <code>a1</code>.
          </li>
          <li>
            Write derived values as formulas instead of copying numbers: <code>case_inner = pcb_width + 2 * gap</code>.
          </li>
          <li>
            No loops: if A is computed from B and B from A, you haven't yet decided which one drives the other. SOLIDWORKS marks circular equations and warns you; Onshape's “Derived” doesn't accept circular references.
          </li>
        </ul>,
      ),
    },
    {
      heading: t("容易弄错的地方", "Easy to get wrong"),
      body: byLocale(
        <ul>
          <li>
            外壳、盖子和支架都用电路板宽度 50，就在每个零件里各输入一次，或者只在外壳里输入、其他零件照着对齐。各输入一次，迟早有一个忘了改；照着对齐建立的是隐含的依赖，没人看得见。放进共享的参数表，三个零件都引用它。
          </li>
          <li>
            以为在 SOLIDWORKS 里，两个零件复制粘贴同样的尺寸就算共用了。复制粘贴只是一次性的，之后两边各改各的；把方程式导出成文本文件并链接到外部文件后，它们只能在外部文件里改，改完所有链接它的零件和装配体都会更新。
          </li>
          <li>以为写了 A = B + 2、B = A − 2，软件会自动解出唯一的值。这是循环引用，软件会警告或拒绝，参数算不出来；挑一个做输入，另一个由它派生。</li>
        </ul>,
        <ul>
          <li>
            Typing the board width, 50, into the enclosure, the lid and the bracket separately, or typing it only in the enclosure and lining the other parts up with it. Type it into each part and sooner or later one gets forgotten;
            lining parts up with another creates a hidden dependency that no one can see. Put it in a shared parameter table and have all three parts reference it.
          </li>
          <li>
            Thinking two SOLIDWORKS parts share dimensions once you copy and paste the same ones into both. Copy and paste is a one-time thing: after that, each side changes on its own. Export the equations to a text file and link to
            it: from then on they can only be edited in that external file, and after an edit every part and assembly linked to it updates.
          </li>
          <li>
            Thinking that with A = B + 2 and B = A − 2 the software solves for a unique value. It's a circular reference: the software warns or refuses, and the parameters can't be computed. Pick one as the input and derive the other
            from it.
          </li>
        </ul>,
      ),
    },
  ],
  figure: {
    Figure: () => (
      <Svg w={320} h={158} label={t("一张参数表，三个零件引用它", "One parameter table, referenced by three parts")}>
        <rect x={80} y={8} width={160} height={66} rx={6} className="fill-info-subtle text-primary" strokeWidth={1.5} />
        <T x={160} y={28} anchor="middle" tone="primary" className="font-medium">
          {t("参数表", "Parameter table")}
        </T>
        <T x={160} y={47} anchor="middle" className="font-mono">
          pcb_width = 50
        </T>
        <T x={160} y={65} anchor="middle" className="font-mono">
          gap = 0.5
        </T>
        <g className="text-primary">
          <Arrow x1={130} y1={76} x2={55} y2={116} />
          <Arrow x1={160} y1={76} x2={160} y2={116} />
          <Arrow x1={190} y1={76} x2={265} y2={116} />
        </g>
        {[
          { x: 10, label: t("外壳", "Enclosure") },
          { x: 115, label: t("盖子", "Lid") },
          { x: 220, label: t("电路板支架", "PCB bracket") },
        ].map((p) => (
          <g key={p.label}>
            <rect x={p.x} y={118} width={90} height={32} rx={6} className="fill-muted" />
            <T x={p.x + 45} y={139} anchor="middle">
              {p.label}
            </T>
          </g>
        ))}
      </Svg>
    ),
    caption: t("共用的数只存一份，零件只引用它。改 pcb_width，三个零件一起更新。", "The shared number is stored once, and the parts only reference it. Change pcb_width and all three parts update together."),
    after: 0,
  },
  table: {
    caption: t("放在哪里，怎么跨文件", "Where they live, and how they cross files"),
    head: byLocale(["软件", "放在哪里", "跨文件共享"], ["Package", "Where they live", "Sharing across files"]),
    rows: byLocale(
      [
        ["SOLIDWORKS", "方程式：全局变量", "链接到外部文件（文本文件）"],
        ["Fusion", "更改参数：用户参数", "衍生（公用参数）"],
        ["Onshape", "Variable Studio", "插入 Variable Studio（源文档先建版本）"],
        ["FreeCAD", "电子表格 + 别名", "跨文档表达式（主文档保存且不改名）"],
      ],
      [
        ["SOLIDWORKS", "Equations: global variables", "Link to external file (a text file)"],
        ["Fusion", "Change Parameters: user parameters", "Derive (common parameters)"],
        ["Onshape", "Variable Studio", "Insert the Variable Studio (version the source document first)"],
        ["FreeCAD", "Spreadsheet + aliases", "Cross-document expressions (master document saved and not renamed)"],
      ],
    ),
    after: 1,
  },
  terms: { concepts: ["parameter", "design-intent", "external-reference"] },
  takeaways: byLocale(
    [
      "多个零件共用的数只存一份，放在全局变量或参数表里，各处引用",
      "SOLIDWORKS 链接外部文件，Fusion 衍生公用参数，Onshape 用 Variable Studio，FreeCAD 用电子表格",
      "表里只放真正共用的数，名字说清楚，派生值写公式，不要循环",
    ],
    [
      "A number several parts share is stored once, in global variables or a parameter table, and referenced everywhere",
      "SOLIDWORKS links an external file, Fusion derives common parameters, Onshape uses a Variable Studio, FreeCAD a spreadsheet",
      "Only truly shared numbers go in the table: clear names, formulas for derived values, no loops",
    ],
  ),
  sources: [
    { title: "在模型中共享方程式", publisher: t("SOLIDWORKS 2022 帮助", "SOLIDWORKS 2022 Help"), url: "https://help.solidworks.com/2022/chinese-simplified/SolidWorks/sldworks/c_sharing_equations_among_models.htm" },
    { title: "导出并链接方程式到外部文件", publisher: t("SOLIDWORKS 2024 帮助", "SOLIDWORKS 2024 Help"), url: "https://help.solidworks.com/2024/chinese-simplified/SolidWorks/sldworks/t_exporting_and_linking_equations.htm" },
    { title: "循环引用警告", publisher: t("SOLIDWORKS 2020 帮助", "SOLIDWORKS 2020 Help"), url: "https://help.solidworks.com/2020/chinese-simplified/SolidWorks/sldworks/c_circular_reference_warnings.htm" },
    { title: "衍生设计功能", publisher: t("Autodesk Fusion 帮助", "Autodesk Fusion Help"), url: "https://help.autodesk.com/cloudhelp/CHS/Fusion-Assemble/files/ASM-DERIVED-DESIGN-FEATURES.htm" },
    { title: "Variable Studio", publisher: t("Onshape 帮助", "Onshape Help"), url: "https://cad.onshape.com/help/zh_CN/Content/VariableStudio/variable_studio.htm" },
    { title: "派生", publisher: t("Onshape 帮助", "Onshape Help"), url: "https://cad.onshape.com/help/zh_CN/Content/PartStudio/derived.htm" },
    { title: t("Expressions（全局变量与跨文档引用）", "Expressions (global variables and cross-document references)"), publisher: "FreeCAD Wiki", url: "https://wiki.freecad.org/Expressions" },
  ],
  related: { teardowns: ["enclosure"], cards: ["1.5.2", "1.1.6"] },
}

export default card
