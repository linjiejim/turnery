import type { ModelMessage } from "ai"
import type { AgentLang } from "../lib/agent-lang"

// How to write a feature tree well: numbers, datum planes, sweep / loft / draft, habits, text,
// selectors. Every agent reads these as the last sections of the agent guide (desktop/core/catalog.ts
// puts them after its own): outside agents over MCP and the built-in assistant alike.
const SECTIONS_ZH = `## 数值
所有数值字段都可以写数字，也可以写引用参数的表达式字符串，如 "L/2+3"、"2*t"、"sqrt(2)*r"；三角函数用度。坐标写成数组 [x, y] 或 [x, y, z]。

## 坐标与基准面
- Z 轴朝上，单位毫米，角度用度；零件底面中心在原点，通常从 XY 基准面（z = 0）往上建。
- XY（上视）：草图 (x, y) → (X, Y)，法向 +Z。XZ（前视）：(x, y) → (X, Z)，法向 -Y。YZ（右视）：(x, y) → (Y, Z)，法向 +X。
- offset 是沿法向那根轴的坐标：XY 的 offset 是 Z 值，XZ 的是 Y 值，YZ 的是 X 值。
- 拉伸默认沿草图法向，XY 上的草图往 +Z 长。在顶面上加凸台：草图 on = {"plane":"XY","face":{"normal":"+Z","extreme":"+Z"}}。
- 斜面：on.face 选中的平面与 plane 不平行时，草图贴在这个斜面上，原点在面的中心，x 沿面内水平方向，y 沿斜坡往上，法向朝外；在斜面上加凸台、打孔都这样贴。还没有斜面时，用 on.tilt 把基准面转一个角度。
- 回转体：在 XZ 上画半截面（x ≥ 0，可以贴着轴），绕 Z 轴旋转。
- 螺钉孔用标准孔：standard = {"size":"M3"} 是普通过孔，加 "fit":"tap" 是螺纹孔（钻底孔、标装饰螺纹），加 "head":"cbore" / "csink" 是沉头、埋头过孔；这时不写 d。学习者说「M4 螺纹孔」「M3 沉头螺钉孔」就用它。
- 孔：on 是孔口所在的平面，孔沿该平面法向的反方向钻入。从顶面往下打孔：on = {"plane":"XY","face":{"normal":"+Z","extreme":"+Z"}}；从底面往上：on = {"plane":"XY"}，并设 reverse = true。

## 扫掠、放样、拔模
- 扫掠：路径画在一个基准面上（坐标规则同草图），截面自动放在路径起点并垂直于路径。杯子把手：在 XZ 上画 C 形路径，两端伸进杯壁里，再用 add 合并。
- 放样：每个截面是单独的草图，画在平行的偏移平面上（例如 XY offset 0 和 offset 20），按顺序列出。
- 拔模：选侧壁面，中性面一般取底面（XY offset 0），不在基准面上的分型面用 neutral.face；拔模放在圆角之前。注塑凸台、带斜度的槽直接在拉伸上写 draft（度）。
- 拉伸只写用得到的字段：普通的拉伸、刻字就是 sketch + distance（+ mode、direction），不要写 thin、until、draft。改错了用 edit_feature，写 null 删掉多余的字段（{ "id": "e1", "changes": { "thin": null } }），不要删掉重建。
- 成形到：柱子、凸台要「长到碰到上面那块板为止」时用 extrude 的 until: "next"（或 until: { face }），不写 distance，不要自己算距离；这样改板的高度柱子也跟着变。
- 薄壁：角钢、U 形槽、等厚的外壳侧壁用 extrude 的 thin: { t, side }，不要自己画内外两条轮廓。开放的线用草图图形 {"type":"path","points":[...]}（不会自动闭合），只能用于 thin 和 rib。
- 拆件：外壳要分成底壳和上盖、太长的零件要切成几段打印时，先把整体建好（封闭的外壳：拉一个实心块，再拉伸切除一个内腔，不要抽壳开口后再补顶板），再用 split 一刀切开（parts 先写法向背面一侧，XY 的法向是 +Z：先下后上）。拆开后只改一个零件就写 part；切除和孔不写 part 时会穿过碰到的所有零件。
- 筋：加强筋用 rib：草图里画一条 path（筋的斜边或中线），线的两端不用碰到墙，会自动延长；材料长在被实体围住的一侧，两侧都围住时用 flip 指定。

## 建模习惯
- 先草图后特征；草图图形都是闭合的（path 除外），多个图形会合并，cut = true 的图形从前面的图形里挖掉。
- 外观圆角、倒角放在后面。抽壳时外圆角半径要大于壁厚，否则内侧出尖角或失败；常见顺序是 拉伸 → 外圆角 → 抽壳。
- 重复的结构用阵列或镜像，不要一个个画。阵列个数也可以是参数（count: "n"），学习者就能拖着改个数。
- 轴、杯子、法兰这类回转体，优先在 XZ 上画一个半截面再旋转，而不是叠几段拉伸。

## 文字（刻字、凸字）
- 文字是草图里的一种图形：{"type":"text","text":"AR-01","size":6,"center":[0,0]}。size 是字号（汉字高度约等于它，大写字母约 0.73 倍）；center 是文字外框的中心；angle 旋转；"\\n" 换行。
- 刻字：文字草图贴在面上（on.face），extrude mode="cut"，深 0.3–1；凸字：extrude 加料，高 0.5–1。拉伸沿基准面法向：面朝向和基准面法向相同（顶面 +Z、前面 -Y、右面 +X）时，刻字要 direction="reverse"、凸字用默认方向；面朝向相反（底面、背面、左面）时正好反过来。
- 贴在背面、底面、左面上时，工作台会自动镜像文字，从外面看是正的，坐标照常写。
- 字要落在面内：一个汉字约 size 宽，英文和数字约 0.6 倍；放不下就减小 size 或换行。
- 字体是思源黑体（Noto Sans SC），支持常用汉字（GB2312）、英文、数字和常用符号；⌀ 会刻成 Ø。
- 文字边很多：文字特征放在最后（不写 after 加的特征会自动排在末尾的文字前面），不要对文字的边做圆角、倒角或抽壳。

## 选择器
选面和选边都用语义条件（全部同时满足），不要用编号。每次重建都会重新解析，所以改参数后依然选得对。
- 顶面：{"normal":"+Z","extreme":"+Z"}；底面：{"normal":"-Z"}
- 竖直的棱：{"parallel":"Z"}；某个特征的竖直棱：{"of":"base","parallel":"Z"}
- 顶面一圈边：{"faces":{"normal":"+Z","extreme":"+Z"}}；只要外轮廓、不要面上孔口的边：再加 "outer": true
- 孔口的圆边：{"kind":"circle","of":"h1","extreme":"+Z"}
- 圆柱底面那一整圈边是一条边：{"kind":"circle","extreme":"-Z"}；接缝线不算边，不会被选中
- 除了顶面一圈以外的所有边：{"not":{"extreme":"+Z"}}
- 只要一个：加 "near":[x,y,z]；确认数量：加 "expect": n
选中的数量不符时会报错并列出候选，照着候选改选择器。
`

const SECTIONS_EN = `## Numbers
Every numeric field takes a number or an expression string that refers to parameters, such as "L/2+3", "2*t", "sqrt(2)*r"; trigonometric functions use degrees. Write coordinates as arrays [x, y] or [x, y, z].

## Coordinates and datum planes
- Z points up, units are millimeters, angles are in degrees; the center of the part's bottom face is at the origin, and you usually build up from the XY datum plane (z = 0).
- XY (top): sketch (x, y) → (X, Y), normal +Z. XZ (front): (x, y) → (X, Z), normal -Y. YZ (right): (x, y) → (Y, Z), normal +X.
- offset is the coordinate along the normal's axis: for XY offset is a Z value, for XZ a Y value, for YZ an X value.
- Extrusions go along the sketch normal by default: a sketch on XY grows toward +Z. A boss on the top face: sketch on = {"plane":"XY","face":{"normal":"+Z","extreme":"+Z"}}.
- Inclined faces: when the planar face on.face selects isn't parallel to plane, the sketch sits on that inclined face, with the origin at the face's center, x level within the face, y up the slope, and the normal pointing outward; bosses and holes on an inclined face are placed the same way. When there is no inclined face yet, tilt the datum plane by an angle with on.tilt.
- Solids of revolution: draw a half cross-section on XZ (x ≥ 0; it may touch the axis) and revolve it about the Z axis.
- Screw holes use standard holes: standard = {"size":"M3"} is a plain clearance hole; add "fit":"tap" for a tapped hole (drills the tap drill and marks a cosmetic thread), or "head":"cbore" / "csink" for a counterbored / countersunk clearance hole; then leave out d. Use it when the learner says “M4 tapped hole” or “M3 countersunk screw hole”.
- Holes: on is the plane the hole opens on; the hole is drilled opposite to that plane's normal. Down from the top face: on = {"plane":"XY","face":{"normal":"+Z","extreme":"+Z"}}; up from the bottom face: on = {"plane":"XY"} with reverse = true.

## Sweep, loft, draft
- Sweep: draw the path on a datum plane (same coordinate rules as a sketch); the profile is placed at the start of the path, perpendicular to it, automatically. A mug handle: draw a C-shaped path on XZ with both ends reaching into the mug wall, then merge it with add.
- Loft: each profile is its own sketch, on parallel offset planes (e.g. XY offset 0 and offset 20), listed in order.
- Draft: select the side wall faces; the neutral plane is usually the bottom face (XY offset 0); for a parting face that isn't on a datum plane use neutral.face; draft goes before fillets. For molded bosses and sloped slots, write draft (degrees) right on the extrusion.
- Write only the extrude fields you use: a plain extrusion or lettering is sketch + distance (+ mode, direction); don't write thin, until or draft. To fix a mistake use edit_feature and remove extra fields with null ({ "id": "e1", "changes": { "thin": null } }); don't delete and rebuild.
- Up to: when a post or boss should “grow until it hits the plate above”, use extrude's until: "next" (or until: { face }), without distance; don't compute the distance yourself. Then the post follows when the plate's height changes.
- Thin walls: for angle sections, U channels and enclosure side walls of even thickness, use extrude's thin: { t, side }; don't draw inner and outer profiles yourself. An open line is the sketch shape {"type":"path","points":[...]} (not closed automatically), only for thin and rib.
- Split: when an enclosure must become a base and a lid, or a part too long must be cut into pieces to print, first build the whole thing (a closed enclosure: extrude a solid block, then extrude-cut a cavity; don't shell it open and then add a top plate back), then cut it once with split (in parts, the side behind the normal comes first; XY's normal is +Z: bottom first, then top). After the split, set part to change only one part; cuts and holes without part go through every part they touch.
- Ribs: use rib for stiffening ribs: draw a path in the sketch (the rib's slanted edge or centerline); the line's ends needn't touch the walls, they are extended automatically; the material goes on the side enclosed by the solid; when both sides are enclosed, choose with flip.

## Modeling habits
- Sketch first, then features; sketch shapes are all closed (except path); several shapes are merged, and shapes with cut = true are cut out of the shapes before them.
- Cosmetic fillets and chamfers go late. When shelling, outside fillet radii must be larger than the wall thickness, or the inside gets sharp corners or the shell fails; the usual order is extrude → outside fillets → shell.
- Use a pattern or a mirror for repeated features; don't draw them one by one. A pattern count can be a parameter too (count: "n"), so the learner can drag it.
- For solids of revolution such as shafts, cups and flanges, prefer drawing a half cross-section on XZ and revolving it to stacking several extrusions.

## Text (engraving and embossing)
- Text is a kind of sketch shape: {"type":"text","text":"AR-01","size":6,"center":[0,0]}. size is the font size (a Chinese character is about that tall, a capital letter about 0.73 times); center is the center of the text's bounding box; angle rotates it; "\\n" starts a new line.
- Engraving: put the text sketch on the face (on.face), extrude with mode="cut", 0.3–1 deep; embossing: extrude adding material, 0.5–1 high. The extrusion follows the datum plane's normal: when the face points the same way as the datum plane's normal (top +Z, front -Y, right +X), engraving needs direction="reverse" and embossing uses the default direction; when it points the opposite way (bottom, back, left), it's the other way round.
- On a back, bottom or left face, the workbench mirrors the text automatically so it reads correctly from outside; write the coordinates as usual.
- The text must fit on the face: a Chinese character is about size wide, English letters and digits about 0.6 times that; if it doesn't fit, reduce size or break the line.
- The font is Source Han Sans (Noto Sans SC), with common Chinese characters (GB2312), English letters, digits and common symbols; ⌀ is engraved as Ø.
- Text has many edges: put text features last (features added without after go before the text at the end automatically); don't fillet, chamfer or shell text edges.

## Selectors
Select faces and edges by semantic conditions (all of them must hold), never by number. They are resolved again on every rebuild, so they still select the right thing after parameters change.
- Top face: {"normal":"+Z","extreme":"+Z"}; bottom face: {"normal":"-Z"}
- Vertical edges: {"parallel":"Z"}; one feature's vertical edges: {"of":"base","parallel":"Z"}
- The loop of edges around the top face: {"faces":{"normal":"+Z","extreme":"+Z"}}; only the outer boundary, not the edges of holes in the face: add "outer": true
- The circular edge of a hole's opening: {"kind":"circle","of":"h1","extreme":"+Z"}
- The full circle at the bottom of a cylinder is one edge: {"kind":"circle","extreme":"-Z"}; seam lines aren't edges and are never selected
- All edges except the loop around the top: {"not":{"extreme":"+Z"}}
- Only one: add "near":[x,y,z]; to confirm the count: add "expect": n
When the count is wrong, the error lists the candidates; fix the selector from them.
`

/** The guide's modeling sections in one language, a blank line apart. */
export const guideSections = (lang: AgentLang) => (lang === "en" ? SECTIONS_EN : SECTIONS_ZH).split(/\n(?=## )/).join("\n\n")

/**
 * Added to the built-in assistant's system prompt when the person uses the window in English. The
 * guide is English then too; this only says which language to write in.
 */
const ENGLISH_REPLIES = `## Language
The person is using Turnery in English. Write everything they will read in English: your replies, feature names (name), design intents (intent), parameter notes, and the wording of checks (said, in their own words).`

/** The system prompt's language rule for a request: nothing for Chinese. */
export const languageRule = (lang: unknown) => (lang === "en" ? `\n\n${ENGLISH_REPLIES}` : "")

/**
 * Attach the state to the latest user message. Within a turn that message
 * doesn't change, so every step re-reads system + tools + history from cache;
 * the tree's progress is already in the tool results.
 */
export function withState(messages: ModelMessage[], state: string): ModelMessage[] {
  let i = messages.length - 1
  while (i >= 0 && messages[i].role !== "user") i--
  if (i < 0) return messages
  const m = messages[i] as Extract<ModelMessage, { role: "user" }>
  const parts = typeof m.content === "string" ? [{ type: "text" as const, text: m.content }] : m.content
  const out = [...messages]
  out[i] = { ...m, content: [...parts, { type: "text", text: state }] }
  return out
}
