# Turnery 怎么工作

简体中文 · [English](how-it-works.en.md)

这里讲 Turnery 为什么这样做、怎么搭起来、agent 手里有哪些工具，以及它和同类项目的区别。简短的版本见 [README](../README.zh-CN.md)。每个工具的参数、命令行和打包发布见 [`desktop/README.zh-CN.md`](../desktop/README.zh-CN.md)。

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

![Turnery 窗口：壁厚改成 3 之后，核对表把「壁厚 2」标出来](media/window-check.png)

### 说不清的地方，指给它看

点一个面，写「USB-C 口再宽 1 mm」。agent 下一次调用就读到这条备注，连同这个面、它来自哪个特征、一个只选中它的选择器。反过来，agent 拿不准你指的是哪个面时，也会请你在模型上点一下。

![在前壁上给 agent 留一条备注](media/window-note.png)

## 结构

```
Claude Code / Codex ──MCP (stdio)──► turnery mcp ──HTTP 127.0.0.1──► Turnery 主进程：引擎 ◄──IPC──► 窗口
                     turnery CLI ───────────────────┘                  │ OpenCascade（WASM）在 worker 线程里
                                                                      ▼
                                              你的项目目录：part.turnery.json、part.notes.json
```

- 一个文件夹就是一个项目。零件是 `*.turnery.json`，装配是 `*.turnery-asm.json`，共享参数是 `*.params.json`，窗口里留的备注在 `*.notes.json`；项目根可以放一个 `turnery-project.json` 写项目名和主装配，零件和装配可以带料号、材料、供应商（`info`）。要交给别人时打成一个 `.turnery` 分享包：模型和它用到的文件，不带备注。文件里用到更新版本才有的东西时会写明要哪个版本，旧版本不打开也不改动它（[`docs/dev/file-format.md`](dev/file-format.md)）。
- agent、窗口里的你、编辑器或 git 都可以改，全部记在同一份历史里，都能撤销。你改过以后，agent 下一次调用的结果开头会写出你改了什么，它就不会把你的改动改回去。桌面版还会把项目存成一版一版的历史（agent 做完一轮、你停手约 30 秒、或你自己存一版时），任何一版都能看，也能恢复。
- 同一个引擎不开窗口也能跑：`turnery check part.turnery.json --no-app` 可以放进 CI；没有桌面的机器（服务器、CI）上，`look` 用机器上的 Chrome / Chromium 在后台出图。

## 设计上的取舍

- **带 schema 的工具，不是生成代码。** agent 只能通过校验过的工具调用来改特征树，Turnery 不执行模型写的代码。某一步失败时，结果里写着原因和修法，agent 修这一步，而不是在上面再叠一个特征绕开。
- **按意思选面选边。** 面和边用描述来选（`{ normal: "+Z", extreme: "+Z" }`、「顶面的外轮廓边」），每次重建重新解析。前面的特征改了，也没有会失效的面编号；解析出来的数量不对会报错并列出候选。
- **agent 能看、能量。** `look` 给它渲染视图、剖面和特写，带比例尺；`measure` 的距离由内核算出。
- **需求存下来，反复核对。** `check` 把「80×50×28、壁厚 2、四个 M3 孔」变成内核每次改动后都重量一遍的条目，存在零件文件里，一个月后打开还在。
- **和你双向配合。** 你在面上留的备注带着这个面、它来自哪个特征和一个已验证只选中它的选择器；agent 拿不准时用 `request_pick` 请你点一下。
- **用你自己的 agent 和订阅。** 接了 Claude Code 或 Codex 时，Turnery 不调用任何模型，不需要 API key；窗口的对话栏也能交给你本机的 Codex 或 OpenCode。窗口里的内置助手用你自己选的模型和 key，key 存在 `~/.turnery/providers.json`，不进项目文件夹。

## 工具

| 类 | 工具 |
| --- | --- |
| 零件和装配 | `open_project` `list_projects` `open_part` `list_parts` `move_file` `get_state` `share_params` `set_info`（料号、材料、供应商）`guide` · `template`（从现成的模板开始）· `open_package`（打开 `.turnery` 分享包） |
| 建模 | `set_params` `sketch` `extrude` `revolve` `sweep` `loft` `fillet` `chamfer` `shell` `draft` `hole` `thread` `rib` `split` `mirror` `linear_pattern` `circular_pattern` |
| 外购件和标准件 | `import`（STEP 作参考体）· `component`（零件、子装配、STEP、ISO 螺钉、螺母、垫圈、热熔螺母，用贴合摆放） |
| 改特征树 | `edit_feature` `delete_feature` `move_feature` `set_tree` `undo` `redo` |
| 观测 | `look`（视图、剖视、特写，带比例尺）· `inspect` · `measure` · `set_appearance`（颜色和质感） |
| 核对与交付 | `check` · `export`（STEP、STL、3MF、build123d 代码、JSON、零件清单、PNG 图和 SVG 线图、`.turnery` 分享包） |
| 版本历史（桌面版） | `history` `restore_version` |
| 和人协作 | `get_notes` `resolve_note` `request_pick` `show` |

同一套命令也能在终端里用：`turnery check`、`turnery export`、`turnery look`，以及让内置助手干活的 `turnery ask "把壁厚改成 3，再核对一遍" --part box`。

## Turnery 和同类项目

「给 coding agent 装上 CAD 能力」现在是个热闹的方向，有几个项目在各自的部分做得很好。截至 2026 年 11 月：

| 如果你想要 | 可以看 | Turnery 的不同 |
| --- | --- | --- |
| agent 写 CAD 代码，代码就是源文件 | [text-to-cad](https://github.com/earthtojake/text-to-cad)、[agentcad](https://github.com/jdilla1277/agentcad)、[torno](https://github.com/luisg0nc/torno)（build123d）、[CADAM](https://github.com/Adam-CAD/CADAM)（OpenSCAD） | 模型是一棵不用读代码就能看懂、能改的特征树。需要脚本时可以导出 build123d。 |
| 一个带 agent 接口的完整开源 CAD | [SolidCraft](https://github.com/tangency-labs/solidcraft)、[Chili3D](https://github.com/xiangechen/chili3d)、[Zoo Design Studio](https://github.com/KittyCAD/modeling-app) | Turnery 不是通用 CAD。它更窄：agent 来建，内核来核对，人来定方向。面按意思选，需求作为核对项留在文件里。 |
| 在你已经在用的 CAD 里加一个 agent | [freecad-mcp](https://github.com/neka-nat/freecad-mcp)、Autodesk 的 Fusion MCP、Onshape 的 FeatureScript MCP | 不需要任何 CAD 软件。文件是你仓库里的纯 JSON。 |

我们没在别处见到集中在一个工具里的：语义选择器、持久的需求核对表、钉在面上的备注，以及 agent 在你说不清时请你点一下面。如果有项目已经做了而我们没看到，请提 issue，我们改这张表。

## 还不行的

- **只有 macOS 包**（Apple 芯片和 Intel）。Windows 和 Linux 在计划里。
- **建模工具里没有草图约束求解。** 草图用参数和表达式来写。
- **没有「代码特征」**：特征树表达不了的形状还做不了。
- **贴合只按顺序摆放一次**，不是约束求解，也没有运动。
- **导入的 STEP 的面能测量、核对、贴草图**，但在窗口里还点不到。
- **导入的 STEP 不会变回特征树**：它作为参考体或并入的实体存在。

## 名字

turnery 是车削工坊，把料夹在轴上一刀刀车出形状的地方；turn 也是 agent 的一轮。标志是一个拉出厚度的小写 t，顶上斜切一刀：草图拉伸成实体，参数化建模的第一步。
