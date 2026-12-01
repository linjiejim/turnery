<p><img src="desktop/resources/icon-64.png" width="64" alt="Turnery"></p>

# Turnery

**Your agent builds. The kernel checks. You steer.**

agent 来建，内核来核对，你来定方向。

简体中文 · [English](README.en.md) · [下载 macOS 版](https://github.com/linjiejim/turnery/releases/latest) · [课程网站](https://turnery.linjiejim.com) · [在浏览器里试](https://turnery.linjiejim.com/studio) · [示例](examples/sensor-enclosure)

![需求里的每个数字先落到零件上，再落进由内核量的核对表](docs/media/turnery-intro-zh.gif)

<sub>27 秒的理念动画，不是录屏。带声音的版本：[`turnery-intro-zh.mp4`](docs/media/turnery-intro-zh.mp4)。</sub>

Turnery 有两部分：

- **桌面应用**：你电脑上的 Claude Code、Codex 等 agent 通过 MCP 调用四十多个建模工具，OpenCascade 内核算出几何。你在 3D 窗口里实时看每一步、改参数、在面上留备注。agent 交给你的是一棵看得懂、改得动、核得准的特征树。
- **课程**：一门讲参数化建模思路的互动课。它不教你在哪里点，教你一个物体是怎样一步步被建出来的。

## 为什么做它

学 CAD，大半时间花在找按钮上：命令在哪个菜单，先选面还是先点命令，对话框里哪一栏是什么。每个软件一套，换个软件再学一遍。可要表达的从来不是点击的顺序，而是想法：盒子多大，壁多厚，孔开在哪，改尺寸时哪些地方要跟着变。

现在 agent 能替人去点了，问题却换了个样子。让模型做一个零件，拿回来的要么是网格，想改只能重新生成，其余部分变没变看运气；要么是一段脚本，得读懂代码才能改，孔还在不在你要的位置，没人告诉你。人和 agent 之间缺一样东西：两边都读得懂、都能改，做没做到有人来量。

Turnery 想把人的时间还给想法本身：

- **你负责意图和判断**：要什么，哪里不对，往哪个方向改。
- **agent 负责执行**：把一句话拆成草图、拉伸、抽壳、开孔，一步一步建出来。
- **内核负责事实**：尺寸、壁厚、孔位由 OpenCascade 量出来，不靠 agent 自己说。

整个过程一直是活的。模型实时预览，改一个参数马上看到结果；哪里不满意，就在那个面上写一句，agent 下一轮就知道你指的是哪里。

## 核心思路

### 交出来的是特征树，不是网格，也不是脚本

| 你拿到的 | 说一句「壁厚改成 3」会怎样 |
| --- | --- |
| 网格（文生 3D） | 没法改。重新生成一次，其余部分还一样不一样看运气。 |
| 脚本（OpenSCAD、CadQuery……） | 能改，前提是你读得懂代码、改完还能跑。孔还在不在原位，没人告诉你。 |
| **Turnery 的特征树** | 把 `t` 从 2 改成 3。引用它的地方都跟着变，「壁厚 2」这项核对变红，因为这不是你当初要的。 |

特征树就是一个 JSON 文件：有名字的参数，一步步的特征，每一步都写着为什么这样做。它能 diff，能进 git，一个月后打开还能把壁厚改掉。

```json
{
  "id": "posts",
  "name": "螺丝柱",
  "intent": "柱子从内底一直长到内顶:分型后下半段装热熔螺母,上半段让螺钉穿过。改总高时柱子跟着变",
  "op": "extrude",
  "sketch": "sk_posts",
  "until": "next"
}
```

把总高 `H` 从 28 改成 40，螺丝柱自己长到 36 mm：这个特征写的是「长到下一个面为止」，不是「24 mm」。

### 做没做到，由内核来量

你说的每个数字都存成一项核对：外形、壁厚、孔数和孔径、零件之间贴没贴上、和导入的开发板之间的间隙。每次改动以后，内核重新量一遍。agent 不用相信自己的心算，你也不用。

![Turnery 窗口：壁厚改成 3 之后，核对表把「壁厚 2」标出来](docs/media/window-check.png)

### 说不清的地方，指给它看

点一个面，写「USB-C 口再宽 1 mm」。agent 下一次调用就读到这条备注，连同这个面、它来自哪个特征、一个只选中它的选择器。反过来，agent 拿不准你指的是哪个面时，也会请你在模型上点一下。

![在前壁上给 agent 留一条备注](docs/media/window-note.png)

## 桌面应用

一句话需求：

> 用 turnery 建一个传感器外壳：外形 80×50×28，壁厚 2，四角 R6。分成底壳和上盖，四角用 M3 沉头螺钉拧进底壳的热熔螺母。前壁开一个 USB-C 口，上盖开 5 条散热槽，刻上 TURNERY。建完核对尺寸再看一眼。

15 次工具调用之后，外壳一个特征一个特征长出来，5 项核对全部通过。再补一句「接缝不要平口对接，做成止口」，又 10 次调用，加上止口、止口槽和阴影线，核对变成 6 项。结果就是 [`examples/sensor-enclosure`](examples/sensor-enclosure)，Turnery 第一次启动时会打开它。

![外壳一个特征一个特征长出来](docs/media/feature-tree-steps.png)

### 安装

1. 从 [Releases](https://github.com/linjiejim/turnery/releases/latest) 下载 `Turnery-<版本>-arm64.dmg`（Apple 芯片）或 `-x64.dmg`（Intel），把 Turnery 拖进「应用程序」。App 已经签名并经过 Apple 公证，直接打开就行；之后会自动更新。
2. 接入 agent。装插件最省事，里面是 MCP 服务和一个告诉 agent 什么时候、怎么用它的 skill。

   Claude Code：

   ```
   /plugin marketplace add linjiejim/turnery
   /plugin install turnery@turnery
   ```

   Codex：

   ```bash
   codex plugin marketplace add linjiejim/turnery
   ```

   ```bash
   codex plugin add turnery@turnery
   ```

   WorkBuddy：在「插件」页点 **+** 添加插件市场 `linjiejim/turnery`，再安装 `turnery`。其他支持 MCP 的客户端，窗口右上角「接入 Agent」会给出这台机器上的命令。
3. 对 agent 说要建什么，以「用 turnery……」开头。

没有 agent 也能用：窗口里的「对话」用你自己选的模型和 key（DeepSeek、Kimi、通义、本机的 Ollama 等）跑同一套工具，它只能调 Turnery 的建模命令，碰不到别的文件。接了 Claude Code 或 Codex 时，Turnery 不调用任何模型，也不需要 API key。

工具清单、命令行和内部结构见 [怎么工作](docs/how-it-works.md)；每个工具的完整说明见 [`desktop/README.zh-CN.md`](desktop/README.zh-CN.md)。

## 课程

[turnery.linjiejim.com](https://turnery.linjiejim.com) 是一门讲参数化建模思路的课，和桌面版用同一个内核、同一种特征树。

它不手把手教你怎么用某个软件。点哪里、菜单叫什么，每个软件都不一样，过几个版本还会变；不变的是一个物体怎样一步步被建出来。这门课想让你看懂三件事：

- **一个零件是怎么来的**：先画什么草图，拉伸还是旋转，为什么先圆角再抽壳。每一步视角自动转到该看的地方，把变化演出来。
- **改一个参数会发生什么**：暂停就能调这一步的参数，零件立刻跟着变；调过头，就看到它怎么坏、为什么坏。
- **怎么把想法交给 agent**：每节课最后是一张思路卡，写着按什么顺序建、怎么对 agent 说、拿到结果验收什么。

![互动课：拔模角调过头，拉伸失败，并说明为什么](docs/media/course-lesson.png)

<p>
<img src="docs/media/course-teardown.png" width="49%" alt="案例拆解：马克杯一步步建出来，这一步新生成的面蓝色、被修改的面橙色">
<img src="docs/media/course-learn.png" width="49%" alt="学习栏目：左侧目录，从这里开始的五节课，按背景挑起点">
</p>

一条主线分四个阶段（空间与读图、参数化零件、装配与图纸、为制造而设计），另有两个选修方向（曲线曲面与造型、产品设计）：57 节 3D 互动课、24 张图文卡、12 个真实零件的拆解，还有 8 个软件的命令对照和一个浏览器里的工作台。中文有配音，整门课都有英文版。不用安装，打开网页就能学。

各板块的详细内容见 [课程](docs/course.md)。

## 现在做到哪了

0.15，更新很快。已经能用：单个零件、共用参数的多零件装配、标准紧固件、真实螺纹、导入 STEP 围着开发板做外壳、工程图、需求核对表、按特征回放建模过程，窗口、网站、课程和给 agent 看的文字都有中英两种语言。

还不行的：只有 macOS 包（Windows 和 Linux 在计划里）；建模工具里没有草图约束求解；贴合只按顺序摆放一次，没有运动；导入的 STEP 的面还不能在窗口里点选。和同类项目的比较见 [怎么工作](docs/how-it-works.md#turnery-和同类项目)。

## 参与

```bash
cd app && npm ci && npm run dev      # 网站，http://localhost:5287
npm run check                        # 类型检查、lint、设计守卫、单元测试
```

桌面版从源码跑、端到端测试、写课程和拆解模型、仓库结构，见 [`CONTRIBUTING.zh-CN.md`](CONTRIBUTING.zh-CN.md)。

- 问题、bug 和想法：[issues](https://github.com/linjiejim/turnery/issues)。纠正课程内容要给出处，模板里会问。
- 安全问题请私下报告，见 [`SECURITY.md`](SECURITY.md)。
- 参与的人都遵守[行为准则](CODE_OF_CONDUCT.md)。
- 每一版改了什么：[Releases](https://github.com/linjiejim/turnery/releases)。

## 许可

代码用 MIT（[`LICENSE`](LICENSE)），课程文字和文档用 CC BY 4.0（[`LICENSE-content`](LICENSE-content)）。第三方组件见 [`THIRD_PARTY.md`](THIRD_PARTY.md)，其中 OpenCascade 按 LGPL-2.1（附例外条款），作为单独的 WASM 文件发布。
