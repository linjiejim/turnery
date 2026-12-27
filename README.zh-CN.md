<p><img src="desktop/resources/icon-64.png" width="64" alt="Turnery"></p>

# Turnery

**Your agent builds. The kernel checks. You steer.**

agent 来建，内核来核对，你来定方向。

[English](README.md) · 简体中文 · [下载 macOS 版](https://github.com/linjiejim/turnery/releases/latest) · [在浏览器里试](https://turnery.linjiejim.com/studio?template=sensor-enclosure) · [课程网站](https://turnery.linjiejim.com/learn)

开源的参数化 CAD，给 Claude Code、Codex 等支持 MCP 的 agent 用。一句话说要什么零件，agent 在 OpenCascade 内核上一个特征一个特征地建出来，你在 3D 窗口里看着。交回来的不是网格，也不是脚本，而是一棵看得懂、改得动、核得准的特征树。

桌面版支持 macOS。想先看看，[在浏览器里打开一个做好的外壳](https://turnery.linjiejim.com/studio?template=sensor-enclosure)，回放它是怎么建的，改几个数试试，不用安装也不用注册。

![需求里的每个数字先落到零件上，再落进由内核量的核对表](docs/media/turnery-intro-zh.gif)

## 和别的做法有什么不同

- **指给它看，不用描述半天。** 点一个面，写「这个开口再宽 1 mm」，agent 下一次调用拿到的就是这个面和这句话。
- **内核来量，不靠 agent 自己说。** 你给的每个数字都变成一条核对（外形尺寸、壁厚、孔、间隙），每次修改后 OpenCascade 重新量一遍。
- **交出来的是特征树，不是网格。** 一个 JSON 文件：有名字的参数，加上按顺序排的特征，每个特征写着它为什么存在。壁厚从 2 改到 3，引用它的地方都跟着变。能 diff，能进 git。
- **团队的零件，放在你们自己的 GitHub 仓库。** 两个人可以改同一个零件，按参数合并。[下面细说](#和同事一起用)。

![在正面写一条备注：USB-C 开口再宽 1 mm](docs/media/window-note.png)

![壁厚改成 3 mm 后，「壁厚 2 mm」这条核对变红](docs/media/window-check.png)

## 开始用

1. 下载 [macOS 版](https://github.com/linjiejim/turnery/releases/latest)：Apple 芯片选 `arm64`，Intel 选 `x64`。已签名并通过公证，会自动更新。
2. 接上你的 agent。Claude Code：

   ```
   /plugin marketplace add linjiejim/turnery
   /plugin install turnery@turnery
   ```

   Codex：先 `codex plugin marketplace add linjiejim/turnery`，再 `codex plugin add turnery@turnery`。WorkBuddy：在「插件」页点 **+** 添加插件市场 `linjiejim/turnery`，再安装 `turnery`。其他 MCP 客户端：窗口右上角「接入 Agent」会给出命令。
3. 说要建什么，以「用 turnery……」开头。比如：*做一个传感器外壳，80×50×28，壁厚 2 mm，分成底壳和上盖，四颗 M3 螺丝固定，前面开一个 USB-C 口。做完核对一下尺寸。* 完整的需求和建出来的结果见 [`templates/sensor-enclosure`](templates/sensor-enclosure)。也可以从[模板](https://turnery.linjiejim.com/templates)开始：说「用 turnery 从旋钮模板开始……」。

接 Claude Code 或 Codex 时，Turnery 不调用任何模型，也不需要 API key。没有 agent 也能用：窗口里的「对话」用你自己选的模型和 key（DeepSeek、Kimi、通义、本机的 Ollama 等）跑同一套工具，[网页工作台](https://turnery.linjiejim.com/studio)里的「对话」也一样。

## 和同事一起用

一个共享空间就是你们自己的一个 GitHub 仓库，里面每个文件夹是一个项目，中间没有 Turnery 的服务器。

- **按模型合并，不是按文本合并。** 两个人改了同一个零件，参数、步骤、要求逐项合并，合完重新建一遍、核对一遍。两边改到同一处才问你。
- **Turnery 给 agent 的工具只能拉取，不能推送。** 同事的改动它可以拿下来；有你的改动要发出去时，窗口列出文件，等你点「同步」。
- **元件库大家共用。** 存进空间元件库的零件，全队都能用；出了新版本，用到它的地方会提示。

开始用：在桌面版里点「管理共享空间…」，用 GitHub 登录，再选好 [Turnery Spaces](https://github.com/apps/turnery-spaces) 这个 GitHub App 可以读写哪些仓库。

## 课程

[turnery.linjiejim.com](https://turnery.linjiejim.com/learn) 是一门免费课，中英双语，讲参数化建模的思路，不教某个软件里点哪里：66 节 3D 互动课、30 张图文卡、12 个真实零件的拆解，还有 8 个软件的命令对照。每节课像一段能暂停的片子，把参数调过头，就看到零件怎么坏、为什么坏。中英文都有配音，免费，打开网页就能学。

![互动课：拔模角调过头，拉伸失败，并说明为什么](docs/media/course-lesson.png)

![课程目录：每章一张卡片，一张示意图加一句话，鼠标指着的那张飘出这一章的关键词](docs/media/course-chapters.png)

## 更多课程

同一系列的其他交互式课程：

- **[Ohmwork](https://ohmwork.linjiejim.com)** · 电子电路：用能动手拨弄的仿真和动画学电子电路，从电压电流到传感器、射频与 PCB。
- **[Headroom](https://headroom.linjiejim.com)** · 系统设计：用能拖、能调、数值真算的小模型，讲排队、缓存、重试、复制、分片。
- **[Descent](https://descent.linjiejim.com)** · AI 原理：从梯度下降讲到大模型和 Agent，亲手训练一个小语言模型，再把它拆开看。
- **[Whitespace](https://whitespace.linjiejim.com)** · 界面设计：把难看的界面一步步改好，间距、对齐、字号、颜色、交互和设计系统，每一步都能自己动手，读数当场量。

## 现在做到哪了

更新很快。已经能用：单个零件、共用参数的多零件装配、标准紧固件、螺纹、导入 STEP、工程图、按特征回放建模过程、一步步播放装配过程。还不行的：Windows 和 Linux 版、草图约束求解、装配里的运动。

更多：[怎么工作、为什么这样做](docs/how-it-works.md) · [课程里有什么](docs/course.md) · [每个工具的说明](desktop/README.zh-CN.md)

## 参与

欢迎来自任何地方的贡献：写课、做拆解模型、翻译、修 bug、提想法。可以从 [good first issue](https://github.com/linjiejim/turnery/labels/good%20first%20issue) 挑一个，在 [Discussions](https://github.com/linjiejim/turnery/discussions) 提问，照 [`CONTRIBUTING.zh-CN.md`](CONTRIBUTING.zh-CN.md) 十分钟内跑起来。纠正课程内容要给出处。

## 许可

代码用 MIT（[`LICENSE`](LICENSE)），课程文字和文档用 CC BY 4.0（[`LICENSE-content`](LICENSE-content)）。第三方组件见 [`THIRD_PARTY.md`](THIRD_PARTY.md)。
