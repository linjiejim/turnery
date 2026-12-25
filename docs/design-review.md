# 打印前复核配合

[English](design-review.en.md) · 简体中文

可以直接对 Turnery 的 agent 说「审查这根线能不能插到底，分清模型能证明什么、还要试什么」，或「算 TF-18 前轴颈的最坏间隙，生成试片」。桌面内置助手、MCP 和 CLI 共用这些工具。下面从仓库根目录运行，使用临时目录里的副本。用 MCP 时先用 `open_part` 打开相应文件，再把 JSON 交给同名工具。

## 设计审查

从原话中每次摘一条要求，把用户给的数值和设计估计分开。用 `get_state`、`inspect`、`measure` 确认意图、特征和测量位置，用 `check` 保存约定的数值目标。调用者提供原话、特征 id、要复测的核对 id 和下一步试验。`design_review` 只重测，不改文件。没有证据就写 `checks: []`。

```sh
work=$(mktemp -d)
cp -R templates/sensor-enclosure templates/snap-box templates/tf18-turbofan "$work/"
sensor="$work/sensor-enclosure/enclosure.turnery.json"
box="$work/snap-box/snap-box.turnery-asm.json"
turnery call design_review --part "$sensor" '{"requirement":"USB-C 插头能插到底","feature":"usb","params":["usb_w","usb_h","usb_z"],"checks":["usb_height","usb_pitch"],"next":"定位插座，按插头包胶外形和行程检查路径，再试插。"}'
review='{"requirement":"盖子能扣入并保持","feature":"lid","params":["lift","fit","snap"],"checks":["closed","seated","seam"],"next":"用同料试打验证按压力、回弹和保持。"}'
turnery call design_review --part "$box" "$review"
turnery call set_params --part "$box" '{"set":{"lift":3}}'
turnery call design_review --part "$box" "$review"
turnery call set_params --part "$box" '{"set":{"lift":0}}'
```

- **传感器外壳**的名义槽宽高为 9.5 × 3.6 mm，中心 Z = 8 mm。CAD 量到上下平面间距 3.6 mm、两端圆弧轴距 5.9 mm。缺插座位置和插头包络，插到底仍待验证。
- **卡扣盒**闭合时接缝间隙为 0.2 mm。在 `lift=3` 时刚体相交 6.4 mm³，扣入要让位。两个姿态无法确定扣入力或保持力。

✓ 只针对当前姿态的指定 CAD 核对。✗ 表示不满足，? 表示证据不足。要核实选择器和原有目标是否覆盖用户要求。缺这些 id 的旧文件仍可打开，在副本中查清测量位置再补核对。调用成功本身不能证明配合合格。

## 最坏情况配合预算

两侧名义尺寸、带符号偏差和可选的最小间隙要求 `minimum` 用同一口径。单位均为 mm，最多六位小数。`diameter` 输入直径，`per_side` 输入半径，`axial` 输入轴向长度。只有同轴配合才在直径与单边间换算。名义尺寸可用数值或当前模型参数表达式，先用 CAD 实测对照。

```sh
tf="$work/tf18-turbofan"
asm="$tf/tf18-turbofan.turnery-asm.json"
turnery call measure --part "$tf/parts/fan-case.turnery.json" '{"a":{"face":{"of":"bearing","kind":"cylinder"}}}'
turnery call measure --part "$tf/parts/front-journal.turnery.json" '{"a":{"face":{"of":"land","kind":"cylinder"}}}'
budget='{"unit":"mm","basis":"diameter","space":{"nominal":"2*(journalR+fit)","deviation":{"low":-0.2,"high":0.05,"source":"假设孔径，非实测"}},"part":{"nominal":"2*journalR","deviation":{"low":-0.05,"high":0.1,"source":"假设轴径，非实测"}},"minimum":0.25}'
turnery call fit_budget --part "$tf/parts/front-journal.turnery.json" "$budget"
```

模型孔径为 15.1，轴径为 14.6。示例偏差和目标均为**演算假设**。给每组偏差写明来源，未知就省略 `deviation`。两侧都提供偏差才算极限，包括明确给定零偏差的情况。

最小间隙等于空间下限减去零件上限，反向取极值得最大间隙。最小间隙减去要求得到最坏余量。此例直径间隙名义为 0.50，极限为 0.20–0.60，余量 −0.05 mm。单边各值减半。负余量表示低于目标，负间隙表示存在干涉。一维预算不计偏心、变形，也不推断良率。

## 接口试片

```sh
turnery call test_coupon --part "$asm" into="$work/trial"
plate="$work/trial/coupon.turnery-asm.json"
turnery check "$plate"
turnery export "$plate" "$work/trial.3mf"
```

工具把试片作为独立原生项目放入新目录或空目录并打开。目前支持保留共享参数和原有特征结构的 TF-18 前轴颈接口。三件轮毂沿用回转截面和通孔切除，共用同一件带扁孔和倒角的轴颈。不带外围导叶和机匣。试片冻结生成时的输入，源模型改了要重新生成。

1. +Z 朝上，材料、方向、层高、外壁设置和后处理与最终零件一致。切片后检查轮廓、通孔、扁孔和标记小孔。一、二、三点分别代表单边 `fit − 0.05`、`fit`、`fit + 0.05` mm。配合面只改变孔径。
2. 同一轴颈逐一试装，记录能否插入、转一圈有无卡滞、晃动情况。选择转动顺畅且晃动最小的一档。都不合适就调整范围再试。局部试片不能验证整机同轴度。
3. 以下**模拟选择**默认三点档，在源项目副本将共享 `fit` 改为 0.30。复核其他受影响的接口、整机和预算，重新导出受影响的零件。原模板和上一版试片保持不变。

```sh
turnery call set_params --part "$asm" '{"set":{"fit":0.30}}'
turnery check "$asm"
turnery call fit_budget --part "$tf/parts/front-journal.turnery.json" "$budget"
turnery call test_coupon --part "$asm" into="$work/trial-2"
```

此时前轴颈的单边间隙变为 0.30 mm，沿用同一组假设，直径余量变为 +0.05 mm。切片只能预估刀路，实物配合仍要试打和测量。
