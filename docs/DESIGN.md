# 设计

基于 jim-uiux 1.11.0（https://design.linjiejim.com）。本文只记录与默认值不同的地方。

## 旋钮

- 强调色：工程蓝 `#2759e0`（深色 `#7ea6ff`）。CAD 里欠定义的草图是蓝色、完全定义是黑色，强调色顺带承担「还没定 / 当前这一步」的含义。
- 圆角：默认 8
- 密度：舒适
- 默认外观：跟随系统
- 字体：IBM Plex Sans（界面）、IBM Plex Mono（等宽）。标题和按钮里的中文用 IBM Plex Sans SC，正文中文仍用系统字体（苹方、微软雅黑）。三个字体 token 写在 `turnery-theme.css` 的 `:root` 里（jim-uiux 1.9.0 起主题从 `:root` 读，写在 `@theme` 里只改得到 `font-*` 类，正文和标题会落回 Inter）。不装 Inter：重装 `@jim/theme` 时安装器会往 package.json 加 `@fontsource-variable/inter`，要删掉。

## 状态词表

| 词 | 色调 |
| --- | --- |
| 可体验（互动课、拆解、图文卡） | info |
| 已完成 | success |
| 规划中 | neutral / outline |
| 重建提示（参数被限制、几何退化） | warning |
| 先猜再看答错、调过头的失败 | danger |

## 例外

- **3D 场景色板**：`--scene-*` 和 `--axis-*` 写在 `src/styles/turnery-theme.css`，运行时由 `src/three/tokens.ts` 读出，亮暗模式随 UI 一起切换。坐标轴沿用所有 CAD 软件通用的 X 红 / Y 绿 / Z 蓝，只出现在坐标轴指示器、网格中轴线和拖动零件用的三向箭头上，不承担任何状态含义。箭头外面描一圈 `--scene-paper`，压在选中的（蓝色）零件上也看得清。
- **线描**：面用 `--scene-paper`，边线和曲面轮廓用 `--scene-ink`。暗色模式下 `--scene-edge` 几乎和背景一样黑，所以线描不用它，单独一对「纸 / 墨」，两种模式下都是浅底深线或深底浅线。
- **内容动效时长**：视口里「轮廓旋转成实体」「相机转到草图平面」这类动画本身就是讲解内容，时长 0.7–1.4s，不受 120–240ms 的界面动效限制。减少动态效果时一律直接跳到结果（`src/three/tween.ts`）。
- **外壳**：学习栏目（`/learn` 下）、桌面版介绍页和 404 用 jim-learn/kit 的外壳（`components/learn/learn-shell.tsx`，`docs/specs/2026-12-01-learn-kit-shell.md`），和 Ohmwork、Headroom 同一套：左侧 240 宽的侧栏，上面是继续学习、栏目的页面、工作台、桌面版，下面是 Turnery 自己的目录（主线 / 选修）；没有顶栏，语言和外观在侧栏顶上。768 以下侧栏收成抽屉，页面上方一条 48 高的栏打开它。外壳的组件是 kit 自带的那份 jim-uiux，和这里同为 1.11.0；两份并存，以后把这里的 ui 收敛到 kit 是单独的事。首页留在外壳外面，用自己的 48px 顶栏（学习 · 工作台 · 桌面版、搜索、GitHub、语言、外观）；工作台有自己的整屏布局。
- **课程页和拆解页**：外壳的「宽页面」，占满窗口，有自己的一条栏（侧栏收着时的「展开侧边栏」、返回所在章、标题）。侧栏展开时收起按钮在侧栏顶上，这条栏里不重复；选择记在本机，1440 宽以上默认展开；768 以下栏上的按钮打开同一个抽屉。拆解页的特征树在侧栏展开、宽度不到 1700 时收起，步骤在播放条上（`docs/specs/2026-11-30-lesson-playback.md`）。
- **⌘K**：`components/ui/command-palette.tsx` 是 jim-uiux 的组件。面板的内容按需加载，第一次打开才下载；外壳侧栏的「搜索」打开的也是它。
- **参数滑杆**：`src/components/param-slider.tsx` 用原生 range 加 `accent-primary`，带参数名、单位、精确数值输入框和「正在调」的高亮，56 个文件在用。jim-uiux 1.8.0 起有 `Slider`（Radix，读数在右，要精确值时旁边另放 Input），还没换：换不换、怎么换待定。
- **视口内的浮层**（视图方块、特征树小窗、时间轴、重建提示）浮在 3D 画面上，按「浮起来的东西」处理，用 `shadow-popover`。
- **图文卡**（`/learn/card/:code`）：阅读页，在外壳的侧栏旁边，用 720 宽的 narrow 页面。示意图是 SVG，画布宽 ≤ 320，手机上约 1:1 显示，文字不小于 12px；颜色只用主题类。
- **中文标题字体**：h1–h4（jim-theme.css）和按钮（`src/styles/turnery-theme.css`）走 `--font-display`，中文落到 Turnery Sans SC。它是 IBM Plex Sans SC 的子集：只有 500 和 600 两个字重，字是应用自己用到的加上 GB2312 一级字，按 unicode-range 分片，界面短文案（标题、按钮、标签）里的字排在最前面的小片里（`scripts/build-ui-fonts.py` 生成，产物在 `src/styles/fonts`），页面只取用到的片。400 字重的小标题（灰色的分组标签）加 `font-sans`，不走这套字。加了很多新中文文案后重跑脚本；子集里没有的字回退到系统字体。
- **首页英雄区**：模型按特征树自己建一遍后停住，不循环；「重播」按钮重新开始。图鉴卡片只在悬停或聚焦时回放一次。
- **工作台的叠放**：3D 画面上的东西分三处排。
  - 一个 `Viewport` 里面（它是 `isolate`）用组件内的 `z-[1]`–`z-[3]`：拖出来的框 1，工具栏、视图方块、提示、草图输入层 2，选中零件的工具条 3。
  - 页面一层：底部的特征树和时间轴、面板拖宽的把手是 `--z-sticky`（10）；弹层、提示框是 `--z-overlay`。
  - kit 在 10 和 40 之间没有层，工作台另加两层，写在 `turnery-theme.css`：`--z-bench-notice`（20：横幅、拖入导入的落点、盖在右侧面板上的步骤卡）和 `--z-bench-cover`（30：盖住 3D 画面的工程图，桌面版里 agent 的横幅在它上面，从参数连到模型的线）。
- **守卫的豁免**（`design-allow`）：
  - 图文卡 6.4.3 的明暗图：明暗就是深浅，所以这张图在深色模式下也画在浅色的纸上，纸和墨用 `dark:` 对调。
  - 换页进度条 8 秒爬到 85%：模拟下载进度，不是界面过渡。
- **kit 文案的英文**：`src/lib/kit-strings.ts` 是 kit 自带的 `en`，加上 Turnery 原来的 10 处措辞（ⓘ 叫 "About this"、弯引号的 What’s new 等）。kit 新加的文案直接有英文。
