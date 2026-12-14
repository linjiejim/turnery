# 参与贡献

[English](CONTRIBUTING.md) · 简体中文

> 代码按 MIT，课程文字和文档按 CC BY 4.0 发布；提交贡献即表示你同意按同样的许可发布。

欢迎改错字、纠正说法、报 bug、提新课，也欢迎直接写一节课或一个拆解模型。这份说明讲怎么跑起来、提交前查什么，以及内容纠错为什么一定要给出处。

## 跑起来

需要：

- Node.js 22。CI 用的是这个版本，20 以上一般也行。
- 改 `models/` 时还要 Python 3.11 以上。

```bash
git clone https://github.com/linjiejim/turnery.git
cd turnery/app
npm ci              # 国内网络慢时加 --registry=https://registry.npmmirror.com
npm run dev         # http://localhost:5287
```

只改前端不需要 Python：烘焙好的模型已经提交在 `app/public/models/`。

桌面版（Electron、MCP 服务和命令行）在 `desktop/`，窗口从 `app/` 构建：

```bash
cd desktop
npm ci
npm run build                             # 产物在 desktop/dist
TURNERY_HOME=/tmp/turnery-dev npm start   # 打开窗口，和装好的 Turnery 互不干扰
```

想让 agent 连到你正在改的版本，用 `node desktop/dist/cli.mjs mcp` 代替装好的 App（见 [`desktop/README.zh-CN.md`](desktop/README.zh-CN.md)）。

## 仓库结构

```
app/                 网站：React 19 + Vite 8 + TypeScript + Tailwind v4 + three.js r187
  src/three/         轻量 CAD 视口引擎：按需渲染、主题配色、视图方块、剖切、烘焙模型加载
  src/content/       课程（lessons/）、命令与术语、课程大纲
  src/studio/        工作台（网页和桌面版共用）：特征树格式、浏览器内核（Worker）、给 agent 的工具和提示词
  src/desktop/       桌面版 Turnery 的引擎核心（core/）和窗口
  e2e/               Playwright 冒烟测试
  public/models/     烘焙好的模型（manifest.json + 每组参数一个 GLB）
desktop/             桌面版 Turnery：Electron 主进程、MCP 服务和 turnery 命令行、打包
templates/           模板库：现成的模型，从它开始改（docs/dev/templates.md）；首次启动时打开其中的传感器外壳
plugin/              Claude Code / Codex 插件：MCP 服务和 build-part skill（.claude-plugin/marketplace.json 在仓库根目录）
packages/turnery-mcp/  登记到 MCP Registry 用的 npm 启动包：找到已安装的 Turnery 并启动它的 MCP 服务
connectors/          WorkBuddy 连接器的打包脚本
models/              build123d 模型源码和烘焙器 turnerybake
docs/
  how-it-works.md    桌面版怎么工作、工具、和同类项目的比较
  course.md          课程各板块和网站的技术取舍
  media/             README 用的图和介绍动画
  dev/               写课程、写模型、工作台的说明
  research/          调研报告（课程说法的出处之一）
  DESIGN.md          设计规范（基于 jim-uiux）
  deploy.md          部署
spikes/              浏览器内 OCCT 内核（replicad）实测
```

## 提交前检查

```bash
cd app
npm run check       # 类型检查 + oxlint + 设计守卫 + 单元测试
npm run build       # 生产构建，并为每个页面生成带标题和描述的 HTML
npm run e2e         # Playwright，改了界面时跑
```

```bash
cd desktop
npm run check && npm test && npm run build && npm run parity
```

这些都要通过；CI 也跑同样的步骤。

- oxlint 要零警告。
- 设计守卫（`src/tests/design`）会拦住：
  - 裸色值
  - 12px 以下的字号
  - 手写的弹层

### 冒烟测试

`app/e2e/` 走一遍每节课（用播放条从第 1 步走到思路卡、完成本课）和每个拆解（逐步、切参数、装配播放和爆炸），再看首页、学习路径、图鉴和术语表。课程从 `src/content/lessons/index.ts`、模型从 `public/models/index.json` 自动发现，新增内容不用改测试。任何页面报错、`console.error` 或画布空白都算失败，失败截图按路由命名，在 `test-results/` 和 `npx playwright show-report` 里看。

- 第一次跑先装浏览器：`npx playwright install chromium`。本机下载慢时加 `PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright`；还是装不上，用本机的 Google Chrome：`E2E_CHANNEL=chrome npm run e2e`。
- 只跑一部分：`npx playwright test -g revolve`；看着跑：`npm run e2e:ui`。端口被占用时设 `E2E_PORT`。
- WebGL 用 SwiftShader 软件渲染，不需要显卡。
- CI（`.github/workflows/ci.yml`）按 PR 改了什么来跑（`app/e2e/select.mjs`）：没改 `app/` 就不跑 app 的检查；否则跑 check、build 和冒烟集（没打 `@full` 标签的测试），加上改到的课程和拆解；改了所有课程共用的东西（渲染、播放器、走课的测试本身、依赖）就全部跑。测试逐条轮流分给几个并行任务（`app/e2e/shard.mjs`；本机：`node e2e/shard.mjs 1/3`）。每晚在 main 上全部跑一遍（`e2e-full.yml`），手动对分支运行 CI 也是全部跑。部署（`deploy.yml`）不再重复测试。失败时报告作为 `playwright-report-<序号>` 制品上传。
- CI 上的 check 只建改动可能弄坏的模板：改了内核、引擎或依赖时全建，否则只建改到的模板文件夹（`TURNERY_TEMPLATES`，[docs/dev/templates.md](docs/dev/templates.md)）。本机跑 `npm run check` 全建。

### PR 里的截图和录屏

有视觉改动请在 PR 里附前后截图。有本仓库推送权限的话：

```bash
node .github/scripts/pr-assets.mjs 12 before.png after.png demo.mp4   # 12 是 PR 号；还没开 PR 就写 draft
```

脚本把文件提交到本仓库的 `refs/pr-assets/pr-12`，在标准输出打印一段 markdown，直接贴进 PR 描述：竖图 240 宽每行三张，横图 460 宽每行两张，文件名当图注。链接钉在提交 SHA 上，之后再传也不会失效。

- 这个 ref 不在 `refs/heads` 下，`git clone`、`git fetch` 默认都不拉，仓库不会因为截图变大（`git clone --mirror` 会拉）。工作区和暂存区不受影响。只要 Node 和 git，不用 `npm ci`。
- 支持 png / jpg / webp / gif / mp4 / mov，单个文件不超过 50 MB。视频会用 ffmpeg 转成 GIF 内嵌（`brew install ffmpeg`），另附原片链接；没装 ffmpeg 就只有链接。
- **传上去就永久公开**：任何人拿到链接都能打开，旧的 ref 不清理，删掉也不保证马上打不开。截图里不能有真实用户的数据、密钥、token、本机路径。
- 要有本仓库的推送权限。从 fork 提 PR 的外部贡献者用不了，照旧把图拖进 GitHub 网页的输入框就行。
- Claude 云端会话只能推 `refs/heads/*`：脚本被拒后会自动改推临时分支 `pr-assets-inbox/<PR号>-<随机>`，[PR assets inbox](.github/workflows/pr-assets-inbox.yml) 工作流把素材搬进 `refs/pr-assets/pr-<PR号>`，再删掉这个分支。CI 不跑这些分支。打印出的链接推上去就能用，搬完以后也一直能用。
- 想看一个 PR 传过哪些文件：`git fetch origin refs/pr-assets/pr-12 && git ls-tree -r --name-only FETCH_HEAD`。

## 写一节课

完整说明见 [`docs/dev/lesson-authoring.md`](docs/dev/lesson-authoring.md)。要点：

- 一节课由两个文件组成，放在 `app/src/content/lessons/`：
  - `<id>.scene.ts`：场景控制器。
  - `<id>.tsx`：步骤（标签、解读、演示、调一调）和思路卡。
- 参考 `sketch-to-solid`（播放式的样板）和 `revolve`（场景最简洁）。
- 播放式，4–8 步，一步一个概念：
  - 每步自动转到关键视角，把变化演出来，一两句解读（中文配音，`scripts/voice/build.py`）。
    生成配音要维护者的 MiniMax key，你不需要。从 fork 提的 PR 里，配音没有或对不上只是警告，合并前由维护者重新生成。
  - 暂停就能调这一步的参数，调过头就看到它怎么坏。
  - 易错处先猜再看。
- 最后是思路卡，不出题：按什么顺序建、怎么对 agent 说、拿到结果验收什么。
- 开发模式下打开 `/learn/lesson/<文件名>` 就能试；上线前在 `lessons/index.ts` 里注册。

## 写一个拆解模型

完整说明见 [`docs/dev/models.md`](docs/dev/models.md)。

模型用 [build123d](https://github.com/gumyr/build123d) 写在 `models/parts/<id>.py` 或 `models/assemblies/<id>.py`，由烘焙器 `turnerybake` 离线算成 GLB。

```bash
python3 -m venv .venv
.venv/bin/pip install -r models/requirements.txt
cd models && ../.venv/bin/python -m turnerybake <id>    # 只烘焙一个模型
```

规则：

- 每个特征前写 `# @step <id>`，每个特征后调用一次 `r.solid` 或 `r.sketch`。
- 失败的参数组合是教学内容，给它写好 `failures` 解释。
- 改了模型就重新烘焙，把 `app/public/models/<id>/` 的变化一起提交。

## MCP 和命令行

agent 可以通过 MCP（`turnery mcp`）或命令行（`turnery tools`、`turnery call`）用 Turnery，两边拿到的东西要一样：

- 新工具写进命令表（`app/src/desktop/core/catalog.ts`），MCP 和命令行都从那里列出。不要只加到其中一边。
- 调用前后的处理（什么时候启动 App、哪些调用要窗口、给结果加的提示）写在两边共用的 `desktop/src/engine/agent-call.ts`。`desktop/src/mcp/server.ts` 和 `desktop/src/cli/cli.ts` 只负责把结果换成各自的形式。
- MCP 能带、shell 带不了的，命令行换成文件或文字：图片存成 PNG，路径列在文字后面；MCP 的 instructions 就是 `turnery call guide`。
- 快捷命令（`check`、`export`、`look`）收工具的全部参数，写法和 `call` 一样。
- `npm run parity`（在 `desktop/` 里跑，CI 也跑）用构建好的 `turnery` 两边各调一遍，工具列表、建模说明或结果不一样就失败。

## 设计规则

界面基于 jim-uiux，项目自己的约定见 [`docs/DESIGN.md`](docs/DESIGN.md)。最常碰到的几条：

- **颜色**：只用语义 token（`bg-primary`、`text-muted-foreground`、`--scene-*`），不写颜色值。3D 场景的颜色也从主题 token 读取。
- **字号**：只用字号阶梯（`text-caption` 及以上），不小于 12px。
- **字重**：只用 400 / 500 / 600。
- **弹层**：用 `components/ui/` 里的对话框、抽屉、浮层，不手写。
- **ui 组件**：`components/ui/` 下的组件和 jim-uiux 上游保持一致，要改请先提 Issue 说明。
- **文案**：
  - 简体中文，短句。
  - 引号用「」。
  - 中英文、中文与数字之间加空格。
  - 按钮写「动词 + 对象」，不超过 6 个字。
- **坐标**：Z 轴朝上；提到 SOLIDWORKS 时说明它默认 Y 轴朝上。

## 中英两种语言

界面有中文和英文两版：网站的英文页面在 `/en/…` 下，桌面版默认跟随系统语言，点击状态栏的齿轮可以切换。机制和规则见 [`docs/i18n.md`](docs/i18n.md)，最常碰到的几条：

- 界面上的每一句都写成一对：`t("回到最新", "Back to latest")`。中文原样保留（测试按中文匹配），英文写在旁边。
- 给 agent、模型看的文字（MCP 说明、工具描述、工具结果、内核和引擎的消息、系统提示）用 `ta("中文", "English")`，它跟随 agent 的语言，不用 `t()`。会被代码解析的输出（✓ ✗ ⚠ 开头、行的格式）两种语言保持一样的结构。
- 互动课和图文卡在原处写两种语言（富文本用 `byLocale(<>中文</>, <>English</>)`，「先猜再看」的选项两种语言顺序一致）。课程目录和拆解讲解的英文是 `app/src/content/en/` 里的覆盖层；重新烘焙的模型有了新文字，英文也要补上。
- 英文文案：句首大写其余小写，短句，按钮用动词，不写 “Please”。
- `npm run check` 里有一项守卫：`t()` 的英文一半不能还留着中文。

## Issue、PR 和文档各写什么

要做的功能、要讨论的事都开 Issue，不在仓库里写方案文档。过程会过时，Issue 和 PR 自带时间和状态，关掉就是归档；仓库里的文档要随时都是对的。

- **Issue**：要做什么、为什么、验收标准；讨论和最后的决定也写在这里。还没定的加 `discussion` 标签，定了去掉。
- **PR**：怎么做的、怎么验证的、和 Issue 里说的哪里不一样。正文写 `Closes #N`，合并时 Issue 自动关掉。小修小补可以不开 Issue。
- **提交说明**：这一处为什么这样改。
- **仓库里的文档**：只写现在成立的事：怎么用、怎么参与、代码怎么组织、要守的规则。改了行为，就在同一个 PR 里改文档。
- **代码注释**：这里为什么这样写，原因直接写在注释里。要指向背景，写 Issue 或 PR 编号（`#123`），或者写现在成立的那份文档（`docs/dev/`、README），不指向方案和过程记录。

不写进仓库：带日期的方案和进度、「状态：待合并」这类状态行、分支名、谁在什么时候说了什么。一个决定如果会约束以后的代码，就写成一条规则加一句原因，放进相应的文档（例如 [`desktop/README.zh-CN.md`](desktop/README.zh-CN.md)「外部 agent」里 Turnery 不碰 agent 凭证那条）。

## 提交规范

用 [Conventional Commits](https://www.conventionalcommits.org/zh-hans/v1.0.0/)，主题用中文，一个提交只做一件事：

```
fix(app): 3D 打印课第一步把零件拉近
feat(content): 新增「尺寸公差与配合」互动课
docs: 添加许可证与第三方声明
```

- 类型：`feat`、`fix`、`docs`、`refactor`、`test`、`chore`、`ci`。
- 范围：
  - `app`：网站代码。
  - `content`：课程文字、术语、大纲。
  - `models`：模型和烘焙器。
  - `ci`：工作流。
- 正文写为什么这样改；内容纠错在正文里写出处。
- `feat`、`fix`、`perf` 的标题是桌面版更新内容的初稿（[`desktop/README.zh-CN.md`](desktop/README.zh-CN.md#发布)「发布」），写成用的人看得懂的一句话，不写改了哪个组件。

## 内容纠错：必须给出处

课程里的工程说法会被当成「标准答案」学，所以每一处纠错都要能查到依据。

1. **先开 Issue**，用「内容纠错」模板。写清：
   - 哪节课、哪一步
   - 原文怎么写
   - 应该怎么写
   - 出处
2. **出处按可信度从高到低**：
   - **标准原文**：GB/T、ISO、ASME 等，写明标准号、年份和条款，例如「GB/T 4457.5-2013 第 4.1 条」。
   - **软件官方帮助**：写明软件、版本和界面语言，并附链接，例如「SOLIDWORKS 2022 帮助（简体中文）· 图纸属性」。
   - **正式出版的教材、手册**：写明书名、版次和页码。
   - **论坛帖子和个人博客**：只能作旁证，不能单独作依据。
3. **软件叫法因版本、语言而异时**，写清是哪个版本，或者改成「因版本而异」，不要以偏概全。
4. **改动合并后**，出处写进提交正文。需要时也写进课程里的注释，例如「见 GB/T 14692」。

没有出处的修改建议也欢迎提，我们会去核对；但在找到依据之前不会改课程文字。

## 许可

提交的代码按 MIT（[`LICENSE`](LICENSE)），课程文字和文档按 CC BY 4.0（[`LICENSE-content`](LICENSE-content)）发布。引入新的第三方依赖或素材时，在 [`THIRD_PARTY.md`](THIRD_PARTY.md) 里补上许可证和链接。不接受许可证和 MIT 不兼容的依赖，例如 GPL 的库直接打进网站产物。
