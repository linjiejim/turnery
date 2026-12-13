# 写一个模板

简体中文 · [English](templates.en.md)

模板是现成的参数化模型，别人从它开始改：网站的[模板页](https://turnery.linjiejim.com/templates)、网页工作台的「从模板新建…」、桌面版的欢迎页，以及 agent 的 `template` 工具，用的都是仓库根目录下的 [`templates/`](../../templates)。

## 一个模板是什么

一个文件夹，文件夹名就是 id（小写字母、数字、连字符）：

```
templates/knob/
  template.json
  knob.turnery.json          模型文件：零件、装配、共享参数、STEP，像一个项目那样摆
  preview.png
```

`template.json`：

```json
{
  "title":   { "zh": "旋钮", "en": "Knob" },
  "summary": { "zh": "一句话：是什么、能改什么", "en": "One sentence" },
  "try":     { "zh": "一个马上能试的改法", "en": "One change to try right away" },
  "category": "workshop",
  "entry": "knob.turnery.json",
  "en": { "握持棱": "Grip ridges", "D 形轴孔": "D-shaped bore" }
}
```

- `category` 是它放在哪一类，必填：`storage` 收纳整理、`home` 桌面家居、`workshop` 工坊零件、`plants` 种植、`mechanisms` 机关玩具、`kits` 拼装模型（`app/src/desktop/core/templates.ts` 的 `TEMPLATE_CATEGORIES`，各类的名字也在那里）。
- `featured` 可选，填数字：放进「精选」，数字小的在前。桌面版欢迎页那一排显示前 4 个，模板库「全部」最上面是全部精选。两个模板不能用同一个数字。大多数模板不填。
- 顺序：按上面分类的顺序，同一类里精选的在前，然后文件少的（单个零件）排在大装配前面，最后按 id。
- `entry` 是打开模板时打开的零件或装配。模型读到的文件（`uses`、`import`、`component`）都要在这个文件夹里，用相对路径。
- 模型文件用中文写（特征名、设计意图、参数说明、核对的 `said`、零件名）。`en` 是一张对照表：文件里每一个含中文的字符串对应的英文。英文用户拿到的副本把这些字符串（包括作键的零件名）逐一换掉，所以同一个零件名在哪里都一致。少一条，构建就失败。

## 模型要过的关

- 每个特征有 id、简短的名字和真正的设计意图（为什么这样做、改参数时什么跟着变）；参数用简短的英文名，每个都写 `paramNotes`。
- 定义它的每个数字都是一项核对（外形 `size`、壁厚 `thickness`、孔 `holes`……），再加三项打印核对：`overhang`（写真实的打印朝向）、`min_wall`（0.4 喷嘴写 0.8）、`bed`（贴平台的面积；加上 `fits: [256, 256, 256]` 才核对放不放得进打印机，说明里写「放得进」就要有它）。
- 在内核上建出来没有失败的步骤，核对全部通过：`app/src/tests/unit/templates-build-*.test.ts` 对每个模板查这一点，模板分在这几个文件里并行建。只建某几个（在 `app/` 下，多个 id 用逗号隔开）：`TURNERY_TEMPLATES=tf18-turbofan npx vitest run templates-build`。PR 上只建它改到的模板，改了内核、引擎或依赖时全建（`app/e2e/select.mjs`）。自己查：`desktop/bin/turnery check --no-app --part <文件>`。

## 预览图

```bash
cd desktop
node scripts/build.mjs
node scripts/template-previews.mjs knob
```

它在无窗口的 Turnery 里打开模板（用临时的 `TURNERY_HOME`，不碰你自己的 `~/.turnery`），用和「导出视图」同一张图出 1200 × 900 的 `preview.png`。需要 python3 和 Pillow。

## 构建

`app/scripts/templates.ts` 检查每个模板，把模板库写成一个文件夹：`index.json`、每个模板两个分享包（`<id>.turnery` 中文、`<id>.en.turnery` 英文）和预览图。网站在 `npm run dev` 和 `npm run build` 时写进 `app/public/templates/`，桌面版构建时写进 `desktop/dist/templates/`。分享包的格式见 [`file-format.md`](file-format.md)。

## 投稿

提一个加了模板文件夹的 pull request，或者把 `.turnery` 分享包附在 issue 里，我们来整理成模板。
