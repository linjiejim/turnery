# Turnery 怎么工作

简体中文 · [English](how-it-works.en.md)

[README](../README.md) 讲 Turnery 为什么这样做；这里讲它怎么搭起来、agent 手里有哪些工具，以及它和同类项目的区别。每个工具的参数、命令行和打包发布见 [`desktop/README.zh-CN.md`](../desktop/README.zh-CN.md)。

## 结构

```
Claude Code / Codex ──MCP (stdio)──► turnery mcp ──HTTP 127.0.0.1──► Turnery 主进程：引擎 ◄──IPC──► 窗口
                     turnery CLI ───────────────────┘                  │ OpenCascade（WASM）在 worker 线程里
                                                                      ▼
                                              你的项目目录：part.turnery.json、part.notes.json
```

- 一个文件夹就是一个项目。零件是 `*.turnery.json`，装配是 `*.turnery-asm.json`，共享参数是 `*.params.json`，窗口里留的备注在 `*.notes.json`。
- agent、窗口里的你、编辑器或 git 都可以改，全部记在同一份历史里，都能撤销。你改过以后，agent 下一次调用的结果开头会写出你改了什么，它就不会把你的改动改回去。
- 同一个引擎不开窗口也能跑：`turnery check part.turnery.json --no-app` 可以放进 CI。

## 设计上的取舍

- **带 schema 的工具，不是生成代码。** agent 只能通过校验过的工具调用来改特征树，Turnery 不执行模型写的代码。某一步失败时，结果里写着原因和修法，agent 修这一步，而不是在上面再叠一个特征绕开。
- **按意思选面选边。** 面和边用描述来选（`{ normal: "+Z", extreme: "+Z" }`、「顶面的外轮廓边」），每次重建重新解析。前面的特征改了，也没有会失效的面编号；解析出来的数量不对会报错并列出候选。
- **agent 能看、能量。** `look` 给它渲染视图、剖面和特写，带比例尺；`measure` 的距离由内核算出。
- **需求存下来，反复核对。** `check` 把「80×50×28、壁厚 2、四个 M3 孔」变成内核每次改动后都重量一遍的条目，存在零件文件里，一个月后打开还在。
- **和你双向配合。** 你在面上留的备注带着这个面、它来自哪个特征和一个已验证只选中它的选择器；agent 拿不准时用 `request_pick` 请你点一下。
- **用你自己的 agent 和订阅。** 接了 Claude Code 或 Codex 时，Turnery 不调用任何模型，不需要 API key。窗口里的内置助手用你自己选的模型和 key，key 存在 `~/.turnery/providers.json`，不进项目文件夹。

## 工具

| 类 | 工具 |
| --- | --- |
| 零件和装配 | `open_project` `open_part` `list_parts` `get_state` `share_params` `guide` |
| 建模 | `set_params` `sketch` `extrude` `revolve` `sweep` `loft` `fillet` `chamfer` `shell` `draft` `hole` `thread` `rib` `split` `mirror` `linear_pattern` `circular_pattern` |
| 外购件和标准件 | `import`（STEP 作参考体）· `component`（零件、子装配、STEP、ISO 螺钉、螺母、垫圈、热熔螺母，用贴合摆放） |
| 改特征树 | `edit_feature` `delete_feature` `move_feature` `set_tree` `undo` `redo` |
| 观测 | `look`（视图、剖视、特写，带比例尺）· `inspect` · `measure` · `set_appearance`（颜色和质感） |
| 核对与交付 | `check` · `export`（STEP、STL、3MF、build123d 代码、JSON、零件清单、PNG 图和 SVG 线图） |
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
