# 传感器外壳

[English](README.md) · 简体中文

![两件式外壳](../../docs/media/enclosure.png)

一个两件式、可 3D 打印的外壳，由 coding agent 通过 Turnery 的 MCP 工具建成：从空文件到核对通过，一共 15 次工具调用；后来补了一句接缝的要求，又用了 10 次。这个文件夹里的内容都是 agent 写的，没有手工改过。

## 需求

> 用 turnery 建一个传感器外壳：外形 80×50×28，壁厚 2，四角 R6。分成底壳和上盖，四角用 M3 沉头螺钉拧进底壳的热熔螺母。前壁开一个 USB-C 口，上盖开 5 条散热槽，刻上 TURNERY。建完核对尺寸再看一眼。

后来补的一句：

> 接缝不要平口对接：做成止口，侧面和顶部留好间隙，外缘做一道阴影线。

## agent 交出来的

`enclosure.turnery.json` 就是整个零件：16 个有名字的参数、23 个特征、6 项需求核对。

| # | 特征 | 工具 | 为什么（agent 写的 `intent`） |
| --- | --- | --- | --- |
| 1 | 实心外形 | `sketch` + `extrude` | 先拉出一整块实心，两半的外形天然对齐 |
| 2 | 顶面圆角 | `fillet` | 上盖外缘倒圆 |
| 3 | 挖内腔 | `sketch` + `extrude`（切除） | 上下各留一个壁厚 |
| 4 | 螺丝柱 | `sketch` + `extrude`（`until: "next"`） | 柱子长到碰到内顶为止，所以跟着总高变 |
| 5 | 分成底壳和上盖 | `split` | 在 `zs` 高度一刀切开，螺丝柱和外形保持对齐 |
| 6 | 热熔螺母孔 | `hole`（`M3`、`fit: "insert"`） | 标准的热熔螺母孔，不用查表 |
| 7 | 沉头螺钉孔 | `hole`（`M3`、`head: "csink"`） | 螺钉头和顶面齐平 |
| 8 | USB-C 开口 | `sketch` + `extrude`（切除） | 切穿前壁 |
| 9 | 散热槽 ×5 | `extrude`（切除）+ `linear_pattern` | 个数和间距可以直接改 |
| 10 | 止口 | `sketch` + `extrude`（底壳） | 底壳口沿凸起一圈（宽 0.85、高 1.5），插进上盖的槽里：两件不会错位，接缝也不再一眼看穿 |
| 11 | 止口槽 | `sketch` + `extrude`（切除，上盖） | 侧面单边留 0.15，顶部留 0.3：止口顶不碰，靠外口沿贴合 |
| 12 | 阴影线 | `chamfer` ×2 | 两件口沿外缘各倒 0.3，合成一道 V 形缝，差一点也看不出段差 |
| 13 | 刻字 | `sketch`（文字）+ `extrude`（切除） | 浅刻 0.4 mm |

![特征树一步一步长出来](../../docs/media/feature-tree-steps.png)

核对项存在文件里，每次重建由内核重新量一遍：

```
✓ size     外形 80×50×28              要求 80 × 50 × 28，实际 80 × 50 × 28
✓ inserts  四角 M3 热熔螺母           要求 4 个 ⌀4，实际 4 个 ⌀4
✓ screws   上盖 4 个 M3 沉头过孔      要求 4 个 ⌀3.4，实际 4 个 ⌀3.4
✓ seat     上盖要落在底壳上,不能有缝  要求 贴在一起，实际 接触（距离 0）
✓ wall     壁厚 2                     要求 2 mm，实际 2 mm
✓ lip      接缝做成止口,不要平口对接  要求 底壳 ↔ 上盖：非平口对接、配合间隙 ≥ 0.15 mm、止口顶部避空，
                                      实际 止口/阶梯定位，间隙 0.15 mm，避空 0.3 mm
```

`wall` 量的是底壳的侧壁：上盖在接缝那一圈要让出止口槽，只剩 0.85 的裙边，这是有意的。`inspect`（`what: "seams"`）看这条接缝：

```
✓ 底壳 ↔ 上盖：止口/阶梯定位（贴合面 Z=20，全向侧向限位，侧面间隙 0.15 mm，顶部避空 0.3 mm，……外观边：倒角阴影线）
```

![过两根螺丝柱的剖面：止口插在上盖的槽里](../../docs/media/enclosure-section.png)

## 试一下

在 Turnery 里打开这个文件（「文件 → 打开…」，或者 `turnery open examples/sensor-enclosure/enclosure.turnery.json`），然后：

- 在「参数」里把 `t` 从 2 拖到 3。内腔、螺丝柱、孔和止口都跟着变；`wall` 这项核对变红，因为需求写的是 2。止口那一步还会提示一处薄壁：止口跟着往里挪，挤到了螺丝柱上的热熔螺母孔。
- 把 `fit` 改成 0。`lip` 这项核对变红：止口侧面成了零间隙，打印出来多半装不进去。
- 把 `H` 改成 40。螺丝柱是按「长到下一个面为止」建的，会跟着盒子长高。
- 点前壁，留一条备注，例如「把 USB-C 口换成 Micro-USB，宽 8 高 3」，再让 agent 去读备注。
- 不开窗口重新核对：`turnery check examples/sensor-enclosure/enclosure.turnery.json --no-app`
- 导出：`turnery export examples/sensor-enclosure/enclosure.turnery.json out/enclosure.step`（或者 `.stl`：每个零件一个文件，打成一个 zip）。
