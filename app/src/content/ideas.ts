import type { Idea } from "@/components/play/idea-card"
import { byLocale } from "@/lib/i18n"

/**
 * 思路卡 for the teardowns (by model id): the order the part is built in, how to ask an agent for it,
 * what to check in what comes back (docs/specs/2026-11-30-lesson-playback.md). A teardown without one
 * ends at its last step. The interactive lessons keep theirs in their LessonDef.
 */
export const TEARDOWN_IDEAS: Record<string, Idea> = {
  mug: byLocale<Idea>(
    {
      order: [
        "前视基准面上画杯身的半截面（杯高 96，杯口 Ø84，杯底 Ø72），绕中心线旋转出实心的杯身",
        "先给杯底外边倒 R9，再抽壳：壁厚 3.5，打开顶面。这样内底自然是同心的圆角",
        "杯口内外两条边倒 R1.2",
        "画把手路径（外伸 30、跨度 54）和椭圆截面（半轴 5.5×9），扫掠出把手并合并到杯身",
        "最后倒把手根部 R2：它用的是合并以后才有的交线",
      ],
      prompt:
        "建一个马克杯，Z 朝上：在前视基准面上画杯身半截面，杯高 96，杯口外径 84，杯底外径 72，绕 Z 轴旋转 360°。然后按这个顺序：杯底外边圆角 R9；抽壳，壁厚 3.5，去掉顶面；杯口内外边圆角 R1.2；在前视基准面上画把手路径（外伸 30，上下跨度 54，两端伸进杯壁），截面是半轴 5.5×9 的椭圆，扫掠并和杯身合并；最后在把手和杯身的交线上倒 R2。尺寸都做成参数。",
      check: [
        "剖开量壁厚和杯底厚，是不是 3.5；内底是同心圆角，不是尖角",
        "杯底圆角要明显大于壁厚：两个都是 5 时抽壳会失败，比壁厚小时内角变尖",
        "把手和杯身是一个实体，不是两个叠在一起；根部圆角在合并之后",
        "改壁厚或杯底圆角再重建一次：失败时 agent 有没有说清是哪一步、为什么",
      ],
    },
    {
      order: [
        "Sketch half the body's section on the Front plane (96 tall, Ø84 rim, Ø72 base) and revolve it into a solid body",
        "Fillet the outer base edge R9 first, then shell it: 3.5 walls, top face open. The inside of the base then gets a concentric fillet of its own",
        "Fillet the rim's inner and outer edges R1.2",
        "Sketch the handle's path (30 out, 54 span) and an elliptical section (5.5×9 semi-axes), sweep the handle and merge it into the body",
        "Fillet the handle's roots R2 last: they use the edges that only exist after the merge",
      ],
      prompt:
        "Build a mug, Z up: on the Front plane, sketch half the body's section, 96 tall, 84 outside diameter at the rim, 72 at the base, and revolve it 360° about Z. Then, in this order: fillet the outer base edge R9; shell it with 3.5 walls, removing the top face; fillet the rim's inner and outer edges R1.2; on the Front plane, sketch the handle's path (30 out, 54 top to bottom, both ends reaching into the wall) and sweep an ellipse with 5.5×9 semi-axes along it, merged with the body; finally fillet where the handle meets the body R2. Make every size a parameter.",
      check: [
        "Section it and measure the wall and base: 3.5? Is the inside of the base a concentric fillet, not a sharp corner?",
        "The base fillet must be clearly larger than the wall: at 5 and 5 the shell fails, and below the wall the inside corner goes sharp",
        "Handle and body are one solid, not two overlapping; the root fillet comes after the merge",
        "Change the wall or the base fillet and rebuild: if it fails, does the agent say which step and why?",
      ],
    },
  ),
  brick: byLocale<Idea>(
    {
      order: [
        "上视基准面画底面矩形，边长由凸点数算：8 × 个数 − 0.2，中心在原点",
        "拉伸 9.6，得到实心砖体",
        "先抽壳：壁厚 1.2，打开底面",
        "做第一个凸点 Ø4.8、高 1.8，再按节距 8 矩形阵列铺满顶面",
        "加底管 Ø6.51，从底面长到顶板下表面；最后凸点顶边倒 R0.3",
      ],
      prompt:
        "建一块 4×2 的积木砖，Z 朝上：长向凸点数 nx=4、宽向 ny=2 做成参数，节距 8，底面边长 = 8 × 个数 − 0.2，画在上视基准面上、中心在原点；拉伸高 9.6；抽壳，壁厚 1.2，去掉底面；在顶面做一个 Ø4.8、高 1.8 的凸点，再按节距 8 矩形阵列成 nx × ny 个，以砖的中心对称；在四个凸点中间加外径 6.51 的底管，从底面一直长到顶板下表面；最后凸点顶边倒 R0.3。先抽壳，再加凸点。",
      check: [
        "4×2 时外形是不是 31.8 × 15.8 × 9.6：两块并排要留 0.2 的缝",
        "凸点是实心的：先加凸点再抽壳，凸点会被掏成空心的小杯子",
        "底管下端和底面齐平，上端接到顶板下表面，不是悬空的",
        "把 nx 改成 2：外形、阵列个数和底管跟着变，凸点仍然居中",
      ],
    },
    {
      order: [
        "Sketch the base rectangle on the Top plane, its sides from the stud counts: 8 × count − 0.2, centered on the origin",
        "Extrude it 9.6 into a solid brick",
        "Shell it first: 1.2 walls, the bottom face open",
        "Make one stud, Ø4.8 and 1.8 tall, then a rectangular pattern at an 8 pitch across the top",
        "Add the Ø6.51 tube from the bottom up to the underside of the top; fillet the studs' top edges R0.3 last",
      ],
      prompt:
        "Build a 4×2 brick, Z up: make the stud counts parameters, nx=4 along the length and ny=2 across, with an 8 pitch; the base is 8 × count − 0.2 on each side, sketched on the Top plane and centered on the origin; extrude it 9.6; shell it with 1.2 walls, removing the bottom face; make one stud on top, Ø4.8 and 1.8 tall, and pattern it nx × ny at an 8 pitch, symmetric about the brick's center; add a tube of 6.51 outside diameter between the four middle studs, from the bottom face up to the underside of the top; finally fillet the studs' top edges R0.3. Shell first, then add the studs.",
      check: [
        "At 4×2, is it 31.8 × 15.8 × 9.6? Two bricks side by side need the 0.2 gap",
        "The studs are solid: add them before the shell and they come out as hollow cups",
        "The tube is flush with the bottom and reaches the underside of the top, not floating",
        "Set nx to 2: the size, the pattern count and the tube follow, and the studs stay centered",
      ],
    },
  ),
  box_fillet_first: byLocale<Idea>(
    {
      order: [
        "上视基准面画 60 × 40 的矩形，中心在原点",
        "拉伸 30，得到实心盒体",
        "先倒外圆角 R4：四条竖边和底面四条边，顶面那圈留作开口",
        "再抽壳：壁厚 2.5，去掉顶面。外圆角被偏移成同心的内圆角，R4 − 2.5 = R1.5",
      ],
      prompt:
        "建一个 60 × 40 × 30 的开口小盒，Z 朝上：上视基准面画矩形、中心在原点，拉伸 30；先给四条竖边和底面四条边倒 R4（顶面那圈不倒），然后抽壳，壁厚 2.5，去掉顶面。必须先圆角后抽壳，这样内角是同心圆角，转角处的壁和平面处一样厚。",
      check: [
        "剖开看转角：内角是圆的（R1.5），转角处壁厚和平面处一样是 2.5",
        "外圆角要明显大于壁厚：两者相等时抽壳失败，小于壁厚时内角变尖",
        "顶面是开口，顶边那圈没有倒圆角",
        "特征树里圆角排在抽壳前面；反过来就是小盒子 B，转角处的壁会变薄",
      ],
    },
    {
      order: [
        "Sketch a 60 × 40 rectangle on the Top plane, centered on the origin",
        "Extrude it 30 into a solid box",
        "Fillet the outside first, R4: the four vertical edges and the four bottom edges, leaving the top rim for the opening",
        "Then shell it: 2.5 walls, the top face removed. The fillets are offset into concentric inside fillets, R4 − 2.5 = R1.5",
      ],
      prompt:
        "Build an open box 60 × 40 × 30, Z up: sketch the rectangle on the Top plane centered on the origin and extrude it 30; fillet the four vertical edges and the four bottom edges R4 (not the top rim), then shell it with 2.5 walls, removing the top face. Fillet before the shell, so the inside corners are concentric fillets and the walls are as thick at the corners as on the flats.",
      check: [
        "Section a corner: the inside corner is round (R1.5), and the wall there is 2.5 like everywhere else",
        "The fillet must be clearly larger than the wall: equal and the shell fails, smaller and the inside corners go sharp",
        "The top is open, and its rim has no fillet",
        "The fillet comes before the shell in the feature tree; the other way round is box B, with thinner corners",
      ],
    },
  ),
  box_shell_first: byLocale<Idea>(
    {
      order: [
        "同样的 60 × 40 矩形，拉伸 30",
        "先抽壳：壁厚 2.5，去掉顶面。这时边都是尖的，内腔的角也是尖的",
        "再给外侧竖边和底边倒 R4：只圆了外面，转角处的壁变薄",
        "结论：要壁厚均匀，外圆角放在抽壳之前（小盒子 A 的做法）",
      ],
      prompt:
        "建一个 60 × 40 × 30 的开口小盒，Z 朝上：上视基准面画矩形、中心在原点，拉伸 30；先给四条竖边和底面四条边倒 R4，再抽壳，壁厚 2.5，去掉顶面。不要先抽壳再倒外圆角：那样转角处的壁会变薄。",
      check: [
        "剖开量转角：先抽壳后圆角时，竖边处的壁只剩约 1.9（4 − 1.41 × 1.5），底面三边交汇的角只剩约 1.4，都比 2.5 薄",
        "圆角越大、壁越薄，转角越容易被吃穿；有时结果看起来正常，其实内外表面互相穿过，要让 agent 做自相交检查",
        "特征树里圆角应该排在抽壳前面",
      ],
    },
    {
      order: [
        "The same 60 × 40 rectangle, extruded 30",
        "Shell it first: 2.5 walls, the top removed. The edges are still sharp, so the inside corners are sharp too",
        "Then fillet the outside vertical and bottom edges R4: only the outside gets round, and the walls thin at the corners",
        "The lesson: for an even wall, fillet the outside before the shell (box A's way)",
      ],
      prompt:
        "Build an open box 60 × 40 × 30, Z up: sketch the rectangle on the Top plane centered on the origin and extrude it 30; fillet the four vertical edges and the four bottom edges R4, then shell it with 2.5 walls, removing the top face. Don't shell first and fillet the outside after: the walls get thinner at the corners that way.",
      check: [
        "Section a corner: shelled first and filleted after, the wall is down to about 1.9 at the vertical edges (4 − 1.41 × 1.5) and about 1.4 where three edges meet at the bottom, both thinner than 2.5",
        "Bigger fillets and thinner walls eat through the corners sooner; sometimes the result looks fine but its inside and outside surfaces cross, so have the agent check for self-intersection",
        "In the feature tree, the fillet should come before the shell",
      ],
    },
  ),
  keycap: byLocale<Idea>(
    {
      order: [
        "上视基准面画 18 × 18 的底面；在高 8 的基准面上画 12.5 × 14 的顶面",
        "直纹放样连成四个斜面，斜面自带拔模",
        "用 R35 的球从顶面切出浅碟，碟口 Ø11；球的极点不要落在碟中心",
        "抽壳：壁厚 1.5，打开底面，顶板跟着碟面一样厚",
        "离底面 1 画轴座截面，拉伸到顶板下表面再多 0.3；最后顶面四边倒 R0.6",
      ],
      prompt:
        "建一个 1u 机械键盘键帽，Z 朝上：上视基准面画 18 × 18 的底面，在高 8 的偏移基准面上画 12.5 × 14 的顶面，两张草图顶点数一样，直纹放样成外形；用半径 35 的球从顶面切出碟口 Ø11 的浅碟，球的极点不要落在碟的中心；抽壳，壁厚 1.5，去掉底面；离底面 1 画 Ø5.5 的圆减掉 4 × 1.17 的十字，向上拉伸到顶板下表面再多伸 0.3，和顶板合成一体；最后顶面四条边倒 R0.6。尺寸都做成参数。",
      check: [
        "剖开看：顶板沿着碟面也是 1.5 厚，不是中间厚四周薄",
        "轴座和顶板是一个实体，中间没有一圈缝：顶板下表面是球面，离中心越远越高",
        "碟很浅：碟口 Ø11 时，R25 深约 0.6，R50 只有约 0.3；碟没有切到顶面边缘",
        "顶边圆角没有伸进碟面；放样没有扭成麻花（两张草图顶点数一样）",
      ],
    },
    {
      order: [
        "Sketch the 18 × 18 base on the Top plane, and the 12.5 × 14 top on a plane 8 up",
        "Loft them with ruled sides: the sloped sides are their own draft",
        "Cut a shallow dish from the top with an R35 sphere, Ø11 across; keep the sphere's pole off the dish's center",
        "Shell it: 1.5 walls, the bottom open; the top plate follows the dish at the same thickness",
        "Sketch the stem's section 1 up from the bottom and extrude it to the underside of the top plus 0.3; fillet the four top edges R0.6 last",
      ],
      prompt:
        "Build a 1u mechanical keycap, Z up: sketch an 18 × 18 base on the Top plane and a 12.5 × 14 top on an offset plane 8 up, both sketches with the same number of corners, and loft them with ruled sides; cut a shallow dish Ø11 across into the top with a sphere of radius 35, its pole away from the dish's center; shell it with 1.5 walls, removing the bottom face; 1 up from the bottom, sketch a Ø5.5 circle minus a 4 × 1.17 cross and extrude it up to the underside of the top plate plus 0.3, merged with the plate; finally fillet the four top edges R0.6. Make every size a parameter.",
      check: [
        "Section it: the top plate is 1.5 thick along the dish too, not thick in the middle and thin at the sides",
        "The stem and the top plate are one solid with no gap ring between them: the plate's underside is a sphere, higher the further out you go",
        "The dish is shallow: Ø11 across, about 0.6 deep at R25 and about 0.3 at R50; it doesn't reach the top's edges",
        "The top edge fillet doesn't run into the dish, and the loft isn't twisted (the two sketches have the same number of corners)",
      ],
    },
  ),
  gear: byLocale<Idea>(
    {
      order: [
        "各个圆都由模数 m 和齿数 z 算：分度圆 m × z，齿顶比分度圆高一个 m，齿根低 1.25 m；草图只画齿根圆，其余画成构造线",
        "拉伸齿宽 8，得到轮坯",
        "在顶面画一个渐开线齿（压力角 20°），拉伸一个齿宽并合并，齿脚伸进齿根圆一点",
        "圆周阵列成 z 个",
        "轴孔取分度圆的 0.4 倍左右、贯穿；最后孔口和齿顶倒角",
      ],
      prompt:
        "建一个直齿圆柱齿轮，Z 朝上：模数 m=1.5、齿数 z=18、压力角 20°、齿宽 8 都做成参数，分度圆、齿顶圆、齿根圆都用 m 和 z 的公式算，不要写死数字。先拉出齿根圆柱，再画一个渐开线齿廓，拉伸一个齿宽并和轮坯合并，齿脚伸进齿根圆一点；绕 Z 轴圆周阵列成 z 个；中心打一个约 0.4 倍分度圆的贯穿轴孔（m=1.5、z=18 时是 Ø11）；最后孔口倒 C0.5，齿顶两端倒小角。",
      check: [
        "直径对不对：分度圆 m × z = 27，齿顶圆 m × (z + 2) = 30，齿根圆 m × (z − 2.5) = 23.25",
        "所有齿和轮坯是一个实体：没合并的话会是好几个实体",
        "把 z 改成 24：分度圆变成 36，齿数和轴孔（约 Ø14）都跟着变",
        "齿数少于 17 时，真实加工会根切掉齿根一部分；模型里是理论齿形，要做真零件得让 agent 说明这一点",
      ],
    },
    {
      order: [
        "Every circle comes from the module m and the tooth count z: the pitch circle is m × z, the tips one m above it, the roots 1.25 m below; the sketch draws only the root circle, the rest as construction",
        "Extrude it 8 thick: the blank",
        "On the top, sketch one involute tooth (20° pressure angle), extrude it one face width and merge it, its foot reaching a little into the root circle",
        "Pattern it z times around the axis",
        "A through bore about 0.4 × the pitch circle; chamfer the bore and the tooth tips last",
      ],
      prompt:
        "Build a spur gear, Z up: module m=1.5, z=18 teeth, 20° pressure angle and an 8 face width as parameters, with the pitch, tip and root circles computed from m and z, not typed in as numbers. Extrude the root cylinder first, then sketch one involute tooth, extrude it one face width merged with the blank, its foot reaching a little into the root circle; pattern it z times around Z; bore a through hole at the center about 0.4 × the pitch diameter (Ø11 at m=1.5, z=18); finally chamfer the bore C0.5 and break the tooth tips.",
      check: [
        "The diameters: pitch m × z = 27, tip m × (z + 2) = 30, root m × (z − 2.5) = 23.25",
        "The teeth and the blank are one solid: unmerged, you get several",
        "Set z to 24: the pitch circle becomes 36, and the teeth and the bore (about Ø14) follow",
        "Below 17 teeth, real cutting undercuts the tooth roots; the model has the theoretical form, so for a real part have the agent say so",
      ],
    },
  ),
  enclosure_bottom: byLocale<Idea>(
    {
      order: [
        "上视基准面画 68 × 52、四角 R10 的圆角矩形：竖直的大圆角在草图里就有了",
        "拉伸 11：顶面就是分型面，上盖从这里对上",
        "外壁拔模 1°，中性面放在分型面 z = 11：这里的外形保持 68 × 52，越往下越收",
        "拔模之后再抽壳：壁厚 1.8，移除顶面，内壁也带着同样的拔模",
        "四个 Ø6 螺丝柱长到 z = 10.8，离侧壁约 3 mm；每个柱子向最近的两面侧壁各拉一条筋，筋厚取壁厚的 60%",
        "从底面打 Ø2.4 过孔穿过螺丝柱；最后柱根倒 R0.4",
      ],
      prompt:
        "建一个温湿度计的底壳，Z 朝上，尺寸都做成参数：在上视基准面上画 68 × 52、四角 R10 的圆角矩形，中心在原点，向上拉伸 11，顶面是和上盖对合的分型面。外侧面拔模 1°，中性面放在顶面 z = 11，这里的外形保持 68 × 52，往下收。然后抽壳，壁厚 1.8，去掉顶面。在底板上做四个外径 6 的螺丝柱，长到 z = 10.8，柱子离侧壁约 3 mm，不要贴着侧壁；每个柱子向最近的两面侧壁各拉一条加强筋，筋厚取壁厚的 60%，高 5.2。从底面打 Ø2.4 的通孔穿过每个螺丝柱，最后螺丝柱根部倒 R0.4。顺序是拉伸、拔模、抽壳、螺丝柱、筋、孔、圆角。",
      check: [
        "量顶面外形，还是 68 × 52；底面要小一点。中性面放在底面，分型面处的外形就变了，和上盖对不上",
        "剖开量壁厚：侧壁和底板都是 1.8，内壁也带 1° 拔模。先抽壳再拔模，内外两圈面容易漏选，壁厚会不均匀",
        "螺丝柱没有贴着侧壁，筋比壁薄：贴壁或筋和壁一样厚，外面都会缩出凹坑",
        "筋和螺丝柱、侧壁连成一个实体；柱根圆角是小圆角，太大等于在根部堆料",
      ],
    },
    {
      order: [
        "Sketch a 68 × 52 rectangle with R10 corners on the Top plane: the big vertical rounds are already in the sketch",
        "Extrude 11: the top face is the parting face, where the lid meets it",
        "Draft the outer walls 1° with the neutral plane on the parting face, z = 11: the outline stays 68 × 52 there and shrinks towards the bottom",
        "Shell after the draft: 1.8 walls, top face removed; the inner walls carry the same draft",
        "Four Ø6 screw bosses up to z = 10.8, about 3 mm off the walls; a rib from each boss to the two nearest walls, 60% of the wall thick",
        "Drill Ø2.4 clearance holes up through the bosses from the bottom; fillet the boss roots R0.4 last",
      ],
      prompt:
        "Build the bottom case of a thermo-hygrometer, Z up, with every size a parameter: on the Top plane, sketch a 68 × 52 rectangle with R10 corners centred on the origin and extrude it 11 up; the top face is the parting face where the lid closes on it. Draft the outer faces 1° with the neutral plane on the top face, z = 11, so the outline stays 68 × 52 there and shrinks downward. Then shell it with 1.8 walls, removing the top face. On the floor, add four screw bosses 6 across, up to z = 10.8, about 3 mm away from the walls, not touching them; run a rib from each boss to the two nearest walls, 60% of the wall thick and 5.2 tall. Drill a Ø2.4 hole up through each boss from the bottom, and fillet the boss roots R0.4 last. The order is extrude, draft, shell, bosses, ribs, holes, fillet.",
      check: [
        "Measure the outline at the top: still 68 × 52, smaller at the bottom. With the neutral plane at the bottom, the outline at the parting face changes and no longer meets the lid",
        "Section it and measure: walls and floor are 1.8, and the inner walls have the 1° draft too. Shelling before the draft means picking both rings of faces, which is easy to get wrong, and the walls end up uneven",
        "The bosses don't touch the walls and the ribs are thinner than the wall: either mistake makes a thick spot that sinks on the outside",
        "Ribs, bosses and walls are one solid; the root fillet is small, since a big one just piles up material",
      ],
    },
  ),
  mouse_shell: byLocale<Idea>(
    {
      order: [
        "上视基准面画俯视轮廓：112 × 62，一条左右对称的闭合样条，前窄后宽，控制点少而匀",
        "右视基准面画侧视脊线：前低，最高点 36 在中间偏后 12",
        "轮廓向上拉伸成毛坯，侧面同时拔模 1°，越往上越收；分模线就在最底下那圈边上",
        "沿脊线取 8 个截面，放样成顶面，用它切掉毛坯上部",
        "抽壳：壁厚 1.8，移除底面",
        "抽壳之后倒肩部圆角：外 R8、内 R8 − 1.8，内外同心",
        "切分割线：缝宽 0.6，中缝分开左右键，横缝在最高点前面，竖直切成三个零件",
        "螺丝柱带 0.5° 拔模、离开侧壁；按键下的压柱和加强筋，筋厚取壁厚的 60%",
      ],
      prompt:
        "建一个无线鼠标的顶壳，Z 朝上，尺寸都做成参数：在上视基准面上画俯视轮廓，长 112、宽 62，一条左右对称的闭合样条，前窄后宽，控制点少而匀；在右视基准面上画侧视脊线，前低后高，最高点 36，在中点后方 12。轮廓向上拉伸 46 成毛坯，侧面拔模 1° 往上收。沿脊线取 8 个位置，各画一段左右方向的圆弧，弧顶高度跟着脊线，放样成顶面，用它切掉毛坯的上部。抽壳，壁厚 1.8，去掉底面。抽壳之后再倒肩部圆角：外侧 R8，内侧 R6.2，保持同心。在俯视图上画分割线，缝宽 0.6：一条中缝分开左右键，一条横缝在最高点前方，竖直向下切开，得到左键、右键和手托三个零件。手托下面加两个外径 5.6、拔模 0.5°、底孔 Ø2 的螺丝柱，柱子离开侧壁，用筋连过去；每个按键下面一根压柱，筋厚取壁厚的 60%。",
      check: [
        "侧面没有倒扣：从底边往上处处往里收。侧面中间鼓出来比底边还宽，零件就卡在型腔里",
        "剖开肩部量壁厚：转角处也是 1.8，内圆角半径等于外圆角减壁厚。只倒外侧，转角会变薄",
        "这里是先抽壳、再内外各倒一次圆角：在这张曲面上先倒外圆角再抽壳，内核偏移不出来",
        "分割缝处处 0.6、竖直切，切完是三个独立的实体，缝两边的曲面对得上",
        "顶面打光看没有波纹：截面太多、间距不匀，曲面会起伏",
      ],
    },
    {
      order: [
        "Sketch the plan outline on the Top plane: 112 × 62, one closed spline, symmetric left to right, narrow at the front and wide at the back, with few, evenly spaced control points",
        "Sketch the side spine on the Right plane: low at the front, highest (36) 12 behind the middle",
        "Extrude the outline into a blank with 1° draft on the sides, narrowing upward; the parting line is the bottom edge",
        "Take 8 sections along the spine, loft them into the top surface, and cut the blank's top away with it",
        "Shell it: 1.8 walls, bottom face removed",
        "Fillet the shoulder after the shell: R8 outside, R8 − 1.8 inside, concentric",
        "Cut the split lines: 0.6 gaps, one down the middle between the buttons, one across in front of the high point, cut straight down into three parts",
        "Screw bosses with 0.5° draft, away from the walls; posts under the buttons and ribs 60% of the wall thick",
      ],
      prompt:
        "Build the top shell of a wireless mouse, Z up, with every size a parameter: on the Top plane, sketch the plan outline, 112 long and 62 wide, as one closed spline symmetric left to right, narrow at the front and wide at the back, with few, evenly spaced control points; on the Right plane, sketch the side spine, low at the front, highest at 36, 12 behind the middle. Extrude the outline 46 up into a blank with 1° draft on the sides, narrowing upward. At 8 places along the spine, sketch an arc across the mouse whose top follows the spine, loft them into the top surface, and cut away the blank above it. Shell it with 1.8 walls, removing the bottom face. After the shell, fillet the shoulder: R8 outside and R6.2 inside, concentric. On the plan view, sketch the split lines, 0.6 wide: one down the middle between the left and right buttons, one across in front of the high point, and cut straight down to get a left button, a right button and a palm rest. Under the palm rest, add two screw bosses 5.6 across with 0.5° draft and Ø2 pilot holes, away from the walls and tied to them with ribs; put a post under each button, ribs 60% of the wall thick.",
      check: [
        "No undercut on the sides: they narrow everywhere going up. A side that bulges wider than the bottom edge locks the part in the cavity",
        "Section the shoulder: the corner is 1.8 too, and the inner fillet radius is the outer one minus the wall. Filleting only the outside thins the corner",
        "Here it's shell first, then fillet inside and out: filleting the outside before the shell on this surface leaves an offset the kernel can't make",
        "The split gaps are 0.6 everywhere and cut straight; afterwards there are three separate solids, and the surfaces line up across the gaps",
        "No ripples when light runs over the top: too many sections, or uneven spacing, makes the surface wavy",
      ],
    },
  ),
  toothbrush_handle: byLocale<Idea>(
    {
      order: [
        "沿高度 0 → 190 画六个椭圆截面：底部近圆，握持段左右宽、前后扁，拇指处前面鼓起；间距大致均匀",
        "放样成一个光顺的实体",
        "底边倒 R4：在抽壳之前，而且比壁厚大",
        "在拇指鼓起处平切出按键平面（只切 z ≥ 80）",
        "抽壳：壁厚 2，只移除顶面，手柄是一个只在顶上开口的杯子",
        "前后各切一个包胶槽，深度等于包胶厚 1.2，槽边是垂直台阶",
        "按键区中间打 Ø5 孔，只穿前壁",
        "底部充电凹槽 Ø9 × 12：先在内腔里长一个杯子，再在杯子里切槽",
      ],
      prompt:
        "建一个电动牙刷手柄，Z 朝上，长 190，尺寸都做成参数：沿 Z 从 0 到 190 画六个椭圆截面，底部接近圆，握持段左右宽、前后扁，拇指的位置前面再鼓起一点，截面间距大致均匀，放样成一个光顺的实体。底边倒 R4。在拇指鼓起处平切一刀做按键平面：平面离中心线 10.8，只切 z ≥ 80 的部分，上下两头自然收在曲面上。抽壳，壁厚 2，只去掉顶面。前面按键处和背面握持处各切一个和外表面平行的包胶槽，深 1.2，槽边是垂直的台阶。在按键包胶区中间打一个 Ø5 的孔，只穿前壁，孔边离槽边至少 2。底部做一个 Ø9、深 12 的充电凹槽：先在内腔里长一个杯子，再在杯子里切槽，杯壁和杯底都是 2，手柄不能被切穿。",
      check: [
        "手柄只有顶上一个开口：底部、包胶槽和充电凹槽都不通到内腔。直接在底板上切 12 深的槽，就切穿了",
        "底部转角的内侧是同心圆角：R4 比壁厚大，而且在抽壳之前；圆角小于壁厚，内角是尖的，跌落时最先裂",
        "包胶槽处处 1.2 深，边是垂直台阶，没有切穿硬胶壁；边做成斜坡，软胶会溢边、翘起",
        "按键平面上下两头没有台阶，侧面光顺，截面之间没有鼓包",
      ],
    },
    {
      order: [
        "Sketch six elliptical sections from height 0 to 190: nearly round at the base, wide and flat through the grip, bulging forward at the thumb; roughly even spacing",
        "Loft them into one smooth solid",
        "Fillet the base edge R4: before the shell, and larger than the wall",
        "Cut a flat for the button where the thumb bulges (only above z = 80)",
        "Shell it: 2 walls, only the top face removed, so the handle is a cup open at the top",
        "Cut an overmould recess front and back, as deep as the soft layer (1.2), with a vertical step at its edge",
        "Drill a Ø5 hole in the middle of the button area, through the front wall only",
        "The charging recess at the base, Ø9 × 12: first grow a cup inside the cavity, then cut the recess into it",
      ],
      prompt:
        "Build an electric toothbrush handle, Z up, 190 long, with every size a parameter: sketch six elliptical sections along Z from 0 to 190, nearly round at the base, wide side to side and flat front to back through the grip, bulging forward a little where the thumb goes, with roughly even spacing, and loft them into one smooth solid. Fillet the base edge R4. Cut a flat for the button where the thumb bulges: the flat is 10.8 from the centre line and only cuts above z = 80, so its ends run out smoothly into the surface. Shell it with 2 walls, removing only the top face. Cut a recess parallel to the outer surface at the button on the front and at the grip on the back, 1.2 deep, with a vertical step at its edge. Drill a Ø5 hole in the middle of the button's recess, through the front wall only, its edge at least 2 from the recess edge. At the base, make a charging recess 9 across and 12 deep: first grow a cup inside the cavity, then cut the recess into the cup, with 2 walls and floor, so the handle is never cut through.",
      check: [
        "The handle has one opening, at the top: the base, the recesses and the charging recess don't reach the cavity. Cutting a 12 deep recess straight into the floor goes through",
        "The inside of the base corner is a concentric fillet: R4 is larger than the wall and comes before the shell; a fillet smaller than the wall leaves a sharp inside corner, the first place to crack in a drop",
        "The recesses are 1.2 deep everywhere with a vertical step at the edge, and don't cut through the wall; a sloped edge lets the soft layer flash and peel",
        "No step at either end of the button flat; the sides are smooth, with no bulges between sections",
      ],
    },
  ),
}
