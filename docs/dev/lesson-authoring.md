# 写一节互动课

简体中文 · [English](lesson-authoring.en.md)

Turnery 的每节互动课由两个文件组成，放在 `app/src/content/lessons/`：

| 文件 | 内容 |
| --- | --- |
| `<id>.scene.ts` | 场景控制器：继承 `LessonScene<S>`（`scene.ts`），拥有 3D 场景和课程状态 |
| `<id>.tsx` | 课程定义 `LessonDef<S, C>`（`types.ts`）：步骤、解读、演示、参数、试一试、思路卡 |

互动课是**播放式**的：3D 视图加一条播放条，一步步自动转视角、演出变化、配一两句解读（中英文配音，字幕在播放条上方）；暂停就能调这一步的参数；最后是思路卡（怎么建、怎么对 agent 说、怎么验收）。没有小测。

参考实现：`sketch-to-solid.scene.ts` + `sketch-to-solid.tsx`（播放式的样板），`revolve.scene.ts` + `revolve.tsx`（场景和拖拽写法最简洁）。

写好后在开发服务器里打开 `/learn/lesson/<id>` 就能试（开发模式下未注册的课按文件名打开）。上线要在 `lessons/index.ts` 里注册；那里的 `minutes`（目录里的「约 N 分钟」）按「配音总长 + 每步半分钟调参 + 1 分钟思路卡」取整，`src/tests/unit/voice.test.ts` 会核对，差 1 分钟以内。`node scripts/lesson-sheet.mjs <id>`（加 `--en`、`--mobile`）把每一步拍成一张联系表，放在 `app/.cache/lessons/`。

## 控制器

- `constructor(v, emit)`：调用 `super(v, emit, initialState)`；把自己的对象加到 `this.root`（销毁时自动清理）。网格用 `v.setGrid(半宽, 间距)`。
- `enter(step)`：把场景带到这一步的**起点**。学习者可能直接跳到第 5 步，也可能从第 7 步跳回第 3 步，所以要按这一步完整地重建状态，不能只往前补（参考 `sketch-to-solid.scene.ts` 的 `enter`：从初始状态开始，按步数补齐前面几步的结果，学员自己做过的标记留着）。同时设置这一步的**关键视角**：`v.setView("front")`、`v.flyTo(pos, target)` 或 `v.fit(box, { dir })`。
- 播放式还要一些「演出来」的动作方法（`sketch-to-solid.scene.ts` 的 `wiggle`、`growTo`、`draftTo`）：用补间，记下 `this.gen`，换步以后旧的补间不再写状态。
- 动作方法（由面板按钮、滑杆调用）：改状态用 `this.set(patch)`，它会发出状态并调用 `render()`。
- `render()`：根据状态重建几何。用 `this.clear(group)` 清掉旧的。
- 拖拽：参考 `revolve.scene.ts` 的 `handle()`：CSS2D 圆点，`pointerdown` 时禁用轨道控制，`v.rayOnPlane(ev, plane)` 求落点。
- 动画：`v.tweens.run(ms, k => ..., { tag })`，减少动态效果时自动跳到结果。讲解性动画 0.7–1.4 s。
- 需要逐帧更新时用 `this.own(v.onFrame(...))`，返回 true 表示还在动。

可用的几何与绘制工具（不要改它们，需要新工具就写在自己的文件里）：

- `three/geom.ts`：`lathe`、`sweepEllipse`、`loft`、`extrude`、`draftedPrism`、`roundedRect`、`filletCorner`、`arc`、`flipFaces`、`capLoop`…
- `three/build.ts`：`face`（带 feature/role 标签的面 + 边线）、`edges`、`edgeLine`、`line`（粗线，草图用）、`label`、`tag`、`datumPlane`、`linearDim`、`paint`。
- `three/materials.ts`：`v.kit` 上的材质。`model` 静止的面、`highlight` 这一步新生成的面（强调色）、`modified` 被修改的面（橙）、`ghost` 后续特征预示；线：`edge`、`edgeSoft`、`sketch`（欠定义，蓝）、`sketchDefined`（完全定义，黑/白）、`construction`（虚线）、`dimension`、`path`。
- `lessons/solids.ts`：带型腔、通孔、侧孔的棱柱块（`solid`、`prism`、`rect`、`circle`），外壳封闭，剖开是实的；`cnc-tool.ts` 画铣刀和钻头。
- 颜色一律来自主题 token，不要在代码里写颜色值。

## 课程定义

```tsx
const lesson: LessonDef<MyState, MyScene> = {
  id: "my-lesson",           // 和文件名一致
  codes: ["1.2.6"],          // 覆盖的课程编号（见 curriculum.json）
  title: "圆角与倒角",
  create: (v, emit) => new MyScene(v, emit),
  steps: [ { title, label, say, show?, seconds?, params?, task?, extra?, body?, note?, terms? }, ... ],   // 4–8 步
  takeaways: ["…", "…", "…"],
  idea: { order: ["…"], prompt: "…", check: ["…"] },   // 思路卡
  next: { to, label, text },  // 可选：下一步去哪
  overlay: ({ s }) => <SceneChip>…</SceneChip>,  // 视口左上角的浮层
}
export default lesson
```

- `label`：播放条上这一段下面的短标签，中文 2–4 个字、英文一两个词，是这一步讲的建模名词或操作名（「基准面」「约束」「拉伸」「拔模」），不是句子。整节课的标签连起来读，应该就是这节课的脉络。
- `say`：播放时的解读，一两句：这一步做什么、为什么这样做、什么时候会失败。不讲「点哪个按钮」。它是配音稿，也是字幕：显示在播放条上方，播放时按句号（长句再按逗号）一句一句跟着配音走，暂停时显示整段；右栏不再显示它。所以写成念得顺、也好读的短句，一句最好不超过 30 字，长句用逗号断开（`src/tests/unit/cues.test.ts` 要求断出来的每行不超过 40 字）。`say: t("中文", "English")` 必须是字面量（配音脚本按这个格式取中文）。每步停留的时间按配音长度（没有配音时按文字长短，5–10 秒），`seconds` 是下限。这一步的配音还没下载好时，计时和 `show` 里的节拍都停下来等它，最多 8 秒，过了就按时间往下走（`components/play/step-clock.ts`）。
- `show({ s, c, at, after })`：`enter(step)` 之后把这一步演到结果，用控制器的动作方法；分几拍的用 `at(0.4, fn)`（这一步播到 40% 时，大致落在念到它的那个词上）或 `after(ms, fn)`，换步或学员动手时自动取消，按播放速度缩放。
- `params({ s, c })`：「调一调」，这一步的 1–2 个关键参数（`ParamSlider`、`Segmented`），一直显示，一碰就暂停。找一个「调过头会坏」的值，在场景里画出失败并写明为什么（样板：拔模角太大，侧壁在顶面之前合拢）。
- `task`、`extra`：暂停时的「试一试」，不做也能接着播；`task.done(state)` 只在学员自己做到时打勾（演示不替学员打勾）。`Predict`（先猜再看）和别的额外控件放在 `extra` 里。
- `body`：这一步的核心知识点展开，直接显示在右栏的「多说两句」里（不折叠）：原理、为什么、常见误区。别重复 `say` 已经说过的话；没有要补充的可以不写。
- `body` 里的链接用 `components/text-link.tsx`：`TextLink` 到本课的别的页面，`CourseLink` 到同系列的其他课（只链已经上线的页面）。
- `idea`：思路卡。`order` 一步一句的建模顺序；`prompt` 一段能直接发给 agent 的需求，尺寸、约束、顺序都写进去；`check` 拿到结果要验收什么、容易错在哪。
- `terms` 用 `content/ops.ts` 里的命令 id，显示各软件叫法。

## 教学原则（来自调研，见 docs/research/report.md）

1. 一步一个概念，一节课 4–8 步，播一遍 1–2 分钟，停下来调参再加几分钟。
2. 每一步自动转到看得清的关键视角；不依赖学习者自己转。
3. 变化在 3D 里演出来；能动手的（拖、点、拉、调参）放在暂停时，不挡着往下走。
4. 结果值得预测的地方先用 `Predict` 问，再在 3D 里揭示（`onReveal` 里执行那个操作）。
5. 动画只用在「变化本身就是知识」的地方；播放时文字少。
6. 不出题、不打分。真实的误解写进解读或思路卡的「验收」，写成要检查的事（「孔距是不是直接标的」），不写「agent 常常……」这种没有根据的频率判断。
7. 明确讲策略和设计意图（为什么这样做、什么时候会失败），不只讲点哪里。
8. 不承诺「学会就会用任何软件」；用术语卡对照各软件叫法。

## 文案

- 简体中文，短句。中英文、中文与数字之间加空格；单位紧跟数字（`20 mm` 例外：mm 前加空格保持一致即可，全课统一）。
- 引号用「」。不用感叹号，不用「请」开头的长句。
- 按钮写动词加对象，≤ 6 个字。
- 坐标约定：Z 轴朝上；上视基准面 XY、前视基准面 XZ、右视基准面 YZ。提到 SOLIDWORKS 时说明它默认 Y 轴朝上。

## 检查

```bash
cd app
npx tsc -p tsconfig.app.json --noEmit
npx oxlint src/content/lessons
npx vitest run src/tests/design   # 设计守卫：不许写颜色值等
npx playwright test -g <id>       # 这节课的冒烟测试
```

注册到 `lessons/index.ts` 的课会自动进冒烟测试（`app/e2e/lessons.e2e.ts`），不通过就不能合并、不能部署。它用播放条上的「下一步」走到思路卡，再点「完成，下一节」。所以：

- 每一步不做试一试也要能往下播：下一步的 `enter(step)` 照常进入。
- 视口每一步都要画出东西（不能整块空白），整个过程不能有未捕获的异常或 `console.error`。
- 播放式的课要有配音：`set -a; source ~/.config/letpot-film/minimax.env; set +a` 之后 `python3 scripts/voice/build.py lesson <id>`（中文）和 `python3 scripts/voice/build.py --lang en lesson <id>`（英文，念 `say` 的英文那半），在 `app/` 里跑，文件进 `public/voice/lesson/<id>/`。改了 `say` 的哪种语言就重跑哪种，`src/tests/unit/voice.test.ts` 会检查每段对得上。生成完听一遍：数字、单位、英文词念得对不对；念错的符号加到脚本的 `SPOKEN` 表里。生成配音要维护者的 MiniMax key，外部贡献者不需要：从 fork 提的 PR 里配音对不上只是警告，合并前由维护者重新生成。
- 上线前在 `app/src/content/en/lessons.ts` 写上这节课的英文标题和一句话简介，`src/tests/unit/i18n-curriculum.test.ts` 会检查。

- 章节页的卡片上有这节课的示意图，画在 `app/src/content/art/<章>.tsx`（见下文「画章节页的示意图」），`src/tests/unit/chapter-art.test.ts` 会检查没有漏画。

怎么跑见根目录 [`CONTRIBUTING.zh-CN.md`](../../CONTRIBUTING.zh-CN.md) 的「冒烟测试」一节。

# 写一张图文卡

交互必要性为 0–1 的课（见 `curriculum.json` 的 `interactive`）做成图文卡：几段短文、一张示意图或一张表、要点。学习路径上显示「图文」标签，点底部的「读完了」就算完成。没有小测：常见误解写进最后一段「容易弄错的地方」。

## 文件

一张卡一个文件：`app/src/content/cards/<课程编号>.tsx`，比如 `0.3.2.tsx`，默认导出一个 `CardDef`（`cards/types.ts`）。写好后在 `cards/index.ts` 里按课程顺序加一行注册，卡会单独打包、按需加载：

```ts
{ code: "0.3.2", load: () => import("./0.3.2") },
```

注册后 `/learn/card/0.3.2` 就能打开。目录（`app/src/content/toc.ts`）按大纲编号排：同一个编号有几种课时都列出来，先互动课，其次拆解，最后图文卡。

参考实现：`0.3.2.tsx`（示意图加表格），`1.5.4.tsx`（代码示例）。

## CardDef

```tsx
const card: CardDef = {
  code: "0.3.2",                 // 和文件名一致，必须在 curriculum.json 里
  title: "文件格式：导出时带走了什么",
  minutes: 4,                    // 3–5 分钟读完
  sections: [ { heading, body }, ... ],          // 3–5 段，最后一段是「容易弄错的地方」；body 写 <p>、<ul>、<ol>、<code>
  figure: { Figure: () => <Svg …>…</Svg>, caption, after: 0 },   // 可选：画在第几段后面
  table: { caption, head, rows, after, nowrap, note },           // 可选
  terms: { ops: ["hole"], concepts: ["tnp"] },   // ops.ts 的命令 id、terms.ts 的概念 id
  takeaways: ["…", "…", "…"],
  sources: [ { title, publisher, url }, ... ],   // 至少一条，http(s) 链接
  related: { lessons: ["feature-tree"], teardowns: ["mug"], cards: ["1.3.6"] },
}
export default card
```

- 示意图用 `components/card-figure.tsx` 的 `Svg`、`T`（文字）、`Arrow`。画布宽不超过 320，文字用默认的 `text-small`：手机上 SVG 按约 1:1 显示，文字不会小于 12px。颜色只用主题类（`text-primary`、`fill-muted`、`text-muted-foreground`…），线条默认是 `currentColor`。
- `Figure` 写成对象里的箭头函数，辅助函数用小写名字，这样卡片文件不会触发 oxlint 的 fast-refresh 警告。
- 剖面线用 `<pattern>`，id 带上卡片编号（如 `card-124-hatch`），避免和别的 SVG 冲突。
- 表格在手机上横向滚动；标准号、零件号这类不能断行的列放进 `nowrap`。

## 内容

- 每个事实都要有出处，写进 `sources`：优先各软件官方帮助（中文版）、标准原文或国家标准平台的记录、厂商技术文档；其次是权威参考。不复制原文，用自己的话说，一张卡最多引一句短句。
- 命令名用各软件官方中文界面的叫法，和 `ops.ts`、`terms.ts` 已有的说法保持一致；各软件叫法不同时用一张对照表。
- 工程约定以国标为准，写明标准号；标准会修订，写之前确认是否现行。
- 真实的误解写进最后一段「容易弄错的地方」（「容易以为……，其实……」），不出题。
- 不确定的说法宁可不写，或者写「以帮助为准」「因版本而异」。

## 检查

`npm run check` 里的 `src/tests/unit/cards.test.ts` 会检查：每张卡都已注册且按课程顺序、编号在大纲里、3–5 段且最后一段是「容易弄错的地方」、没有 `quiz`、至少一条 http(s) 来源、引用的命令 / 概念 / 课 / 拆解 / 卡都存在。

# 画章节页的示意图

章节页上每节课、每张图文卡、每个拆解是一张卡片，左边一张图。图在 `app/src/content/art/<章>.tsx`，默认导出 `{ "<课 id / 图文卡编号 / 模型 id>": 图 }`，漏画了 `src/tests/unit/chapter-art.test.ts` 会报。

- 画布 320 × 180、线宽、灰度、怎么用颜色，和同系列的其他课一样，见 jim-learn 的[示意图](https://github.com/linjiejim/jim-learn/blob/main/docs/kit.md#示意图)；共用的零件从 `jim-learn/kit/art` 引。
- 立体的东西用 `app/src/content/art/parts/` 里的等轴测零件，尺寸按真实投影算，不目测；Z 轴朝上。
- 一张图只说这一课的那个想法，用一个颜色标出正在讲的特征。拆解画的是建模的顺序或思路，不是成品的样子。
- 图里尽量不写字；要写就用 `t("中文", "English")`。
