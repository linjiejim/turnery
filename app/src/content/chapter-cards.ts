import { t } from "@/lib/i18n"

/**
 * What each chapter's card on /learn says: one sentence that fits two lines, the words that drift over the drawing
 * while the card is pointed at, and which item's drawing (content/art/) stands for the chapter: the first one when
 * left out. src/tests/unit/chapter-art.test.ts checks that no chapter is missing and nothing runs too long.
 */
export type ChapterCardWords = { line: string; terms: string[]; cover?: string }

const words = (zh: string, en: string) => t(zh, en).split("|")

export const CHAPTER_CARDS: Record<string, ChapterCardWords> = {
  "0.1": { line: t("先认得清上下左右：坐标、视图，和一切尺寸的参照。", "Which way is up: coordinates, views, and where sizes are measured from."), terms: words("坐标系|基准面|右手定则|等轴测|原点", "Coordinates|Datum plane|Right-hand rule|Isometric|Origin") },
  "0.2": { line: t("一张图纸怎么说清一个零件，看不见的地方怎么剖开看。", "How a drawing pins down a part, and how to cut into what you can't see."), terms: words("三视图|剖视|第一角|投影|剖面线", "Three views|Section|First angle|Projection|Hatching"), cover: "section-views" },
  "0.3": { line: t("同一个零件，换种格式存就少了些东西；算重量先选对材料。", "What a part loses in another file format, and what it weighs."), terms: words("STEP|STL|网格|密度|单位", "STEP|STL|Mesh|Density|Units") },
  "1.1": { line: t("从一张平面草图开始，画到尺寸一改、形状跟着对。", "A flat sketch, drawn so the shape survives when a size changes."), terms: words("草图|约束|自由度|设计意图|拉伸|方程", "Sketch|Constraints|Freedom|Design intent|Extrude|Equations"), cover: "constraints-dof" },
  "1.2": { line: t("大多数零件就这几招：旋转、扫掠、阵列、圆角、抽壳。", "Most parts take a few moves: revolve, sweep, pattern, fillet, shell."), terms: words("旋转|抽壳|圆角|阵列|扫掠|放样", "Revolve|Shell|Fillet|Pattern|Sweep|Loft"), cover: "mug" },
  "1.3": { line: t("特征有先后，谁依赖谁。改一处不塌，靠的是建的时候想好。", "Features depend on each other. Parts that survive changes are planned."), terms: words("特征树|父子关系|重建|拓扑命名|先后顺序", "Feature tree|Parent and child|Rebuild|Naming|Order"), cover: "1.3.5" },
  "1.4": { line: t("别人给的模型没有特征树，照样能改；几个零件一起画。", "Change an imported model with no history; draw several parts together."), terms: words("直接编辑|多实体|导入|配合面", "Direct edit|Multibody|Import|Mating faces"), cover: "1.4.3" },
  "1.5": { line: t("一个数管住三个零件，一张表生成一整个系列。", "One number drives three parts, and one table makes a whole family."), terms: words("全局变量|配置|设计表|体积|脚本", "Variables|Configurations|Design table|Volume|Scripts") },
  "2.1": { line: t("把零件装到一起：每个配合锁住几个方向，剩下的就能动。", "Each mate locks some directions. What is left can move."), terms: words("配合|自由度|铰链|爆炸图|子装配", "Mates|Freedom|Hinge|Exploded view|Subassembly") },
  "2.2": { line: t("拉一下灯臂，看重心什么时候越过底座、灯就倒了。", "Pull the lamp's arm and see when its weight passes the base and it tips."), terms: words("连杆|重心|行程|干涉|关节", "Linkage|Center of mass|Travel|Clash|Joint") },
  "2.3": { line: t("在装配里照着别的零件画新零件，省事，也会埋雷。", "Model a part against its neighbors: quick, and easy to trip over."), terms: words("外部参考|骨架|标准件|螺钉|孔对齐", "References|Skeleton|Standard parts|Screws|Hole alignment") },
  "3.1": { line: t("尺寸从哪标起，误差就在哪累积。", "Where you measure from decides where the error piles up."), terms: words("基准|尺寸链|累积误差|标注", "Datum|Chain|Stack-up|Dimensions") },
  "3.2": { line: t("没有绝对准的零件，只有说好能差多少。", "No part is exact. What matters is how far off it may be."), terms: words("公差|配合|H7|位置度|间隙|过盈", "Tolerance|Fit|H7|Position|Clearance|Interference") },
  "4.0": { line: t("做十个和做一万个，该用的工艺不一样。", "Ten pieces and ten thousand call for different processes."), terms: words("注塑|复模|单件成本|开模|批量", "Molding|Casting|Unit cost|Tooling|Volume") },
  "4.1": { line: t("悬空多少度要加支撑，怎么摆才打得好。", "How steep an overhang can get without support, and how to lay a part."), terms: words("支撑|悬垂|45°|层高|摆放|间隙", "Support|Overhang|45°|Layers|Orientation|Clearance") },
  "4.2": { line: t("从整块料往下切：刀伸得进去的地方才做得出来。", "Cut down from a block: only what the cutter can reach gets made."), terms: words("铣刀|装夹|内角半径|狗骨|腔深|粗糙度", "End mill|Setup|Inside radius|Dog-bone|Depth|Roughness") },
  "4.3": { line: t("一块平板折成盒子，先算出展开要多长。", "A flat sheet folds into a box once you know how long to cut it."), terms: words("折弯|K 因子|展开|中性层|折弯半径", "Bend|K-factor|Flat pattern|Neutral axis|Radius") },
  "4.4": { line: t("塑料件要脱得了模：斜度、倒扣、壁厚，一样不对就卡住。", "A molded part has to come out: draft, undercuts and walls decide."), terms: words("拔模|倒扣|分型线|卡扣|加强筋|壁厚", "Draft|Undercut|Parting line|Snap fit|Ribs|Wall"), cover: "mouse_shell" },
  "5.1": { line: t("一条曲线顺不顺，看它的曲率梳，不看线本身。", "To judge a curve, look at its curvature comb, not at the line."), terms: words("控制点|曲率梳|G2|阶数|节点", "Control points|Comb|G2|Degree|Knots"), cover: "nurbs-curves" },
  "5.2": { line: t("几条线撑起一张面，面和面接得看不出缝。", "A few curves hold up a surface; surfaces meet with no visible seam."), terms: words("放样|匹配|缝合|修剪|加厚|偏移", "Loft|Match|Stitch|Trim|Thicken|Offset"), cover: "surface-from-curves" },
  "5.3": { line: t("眼睛看不出的毛病，斑马纹一照就露出来。", "Zebra stripes show the flaws your eye misses."), terms: words("斑马纹|高斯曲率|反光|拔模分析", "Zebra|Gaussian|Reflection|Draft analysis") },
  "5.4": { line: t("汽车外壳那样的面怎么分块：先大面，再过渡，最后圆角。", "Splitting a car-body surface: big faces, then blends, then fillets."), terms: words("主面|过渡面|奇点|单跨度|A 级曲面", "Main faces|Blends|Singularity|Single span|Class-A") },
  "5.5": { line: t("像捏泥一样推拉出形状，再转成能加工的面。", "Push and pull a shape like clay, then turn it into real surfaces."), terms: words("SubD|推拉|笼线|细分|转换", "SubD|Push and pull|Cage|Subdivide|Convert") },
  "5.6": { line: t("好看的外形要拆成零件，拆完还得做得出来。", "Split a good-looking shape into parts that can actually be made."), terms: words("分型线|止口|缩水|壁厚|拆件", "Parting line|Lip|Sink|Wall|Split") },
  "6.0": { line: t("先搞清楚给谁做、做什么，再动手画。", "Work out who it is for and what it does before drawing anything."), terms: words("双钻|访谈|任务书|发散|收敛", "Double diamond|Interviews|Brief|Diverge|Converge") },
  "6.1": { line: t("同样大小，怎么做看着更薄、更稳、更精神。", "Same size, made to look thinner, steadier or sharper."), terms: words("比例|特征线|高光|减薄|圆角层级", "Proportion|Character line|Highlight|Thinning|Fillet order"), cover: "fillet-hierarchy" },
  "6.2": { line: t("人有大有小：多粗好握，多远够得着，按键多重合适。", "People vary: what is easy to grip, within reach, and right to press."), terms: words("百分位|握径|可达范围|按键手感|视线", "Percentile|Grip|Reach|Click feel|Sight line"), cover: "reach-vision" },
  "6.3": { line: t("同一个形状，换个表面就换了气质，也换了难度。", "A new finish changes how a shape feels, and how hard it is to make."), terms: words("咬花|高光|缩水|喷砂|拔模", "Texture|Gloss|Sink|Blasting|Draft"), cover: "sink-marks" },
  "6.4": { line: t("把想法画出来、拍出来，让别人一眼看懂。", "Sketch it and light it so others get it at a glance."), terms: words("透视|椭圆|布光|明暗|线条", "Perspective|Ellipse|Lighting|Shading|Line weight"), cover: "product-lighting" },
  "6.5": { line: t("外壳里面的事：缝多宽，够不够硬，防不防水，拆不拆得开。", "Inside the shell: gaps, stiffness, seals, and how it comes apart."), terms: words("缝隙|段差|O 形圈|活动铰链|加强筋|可拆解", "Gap|Flush|O-ring|Living hinge|Ribs|Disassembly"), cover: "gap-flush" },
  "6.6": { line: t("从一块泡沫到能卖的产品：每一步的原型要回答什么。", "From a block of foam to a product: what each prototype has to answer."), terms: words("保真度|安全认证|跌落|开箱|试产", "Fidelity|Safety|Drop test|Unboxing|Pilot run") },
}
