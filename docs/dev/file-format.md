# 文件格式的版本和分享包

简体中文 · [English](file-format.en.md)

零件（`*.turnery.json`）、装配（`*.turnery-asm.json`）和共享参数文件（`*.params.json`）是人、agent 和 git 都在改的 JSON。这一页讲两件事：文件格式加了新东西以后，旧版本的 Turnery 怎么对待新文件；以及 `.turnery` 分享包里装什么、打开时查什么。

## 格式的版本

代码在 [`app/src/studio/format.ts`](../../app/src/studio/format.ts)。

- **第 1 版**是加上版本规则时格式里已有的全部东西，一条路径一行列在 [`format-baseline.json`](../../app/src/studio/format-baseline.json)。路径的写法：`features[]<op=extrude>.distance`（一个字段）、`features[]<op=thread>`（一种特征）、`features[]<op=import>.mode=cut`（一个选项）。选面、选边和基准面各只写一次，写成 `#FaceSelector.normal` 这样。
- **之后加的**每个特征、字段和选项登记在 `SINCE` 里：路径 → 版本号（2、3……）和第一个能读它的发布版本。
- **文件头**：只用了第 1 版东西的文件不带头，任何版本都能打开。用了更新东西的文件，保存时在最上面写

  ```json
  "turnery": { "format": 2, "app": "0.22.0" }
  ```

  `format` 是这个文件用到的最新版本号，`app` 是能读它的最早发布版本。
- **旧版本遇到新文件**：认得的版本号比文件的小，就不打开，说明要更新到 `app` 那一版（网页工作台总是最新版），也不往这个文件里写任何东西。装配里的零件、共享参数文件、分享包都按同一条规则。
- **新版本读旧文件**永远可以。要是哪天一个字段的意思变了，就把这个路径用新的版本号重新登记，读进来时把版本号更小的文件迁移过来。

### 给格式加东西时

改了特征的 schema（[`features/<op>/meta.ts`](../../app/src/studio/features)、[`features/fields.ts`](../../app/src/studio/features/fields.ts)）或 [`dsl.ts`](../../app/src/studio/dsl.ts) 里的其余格式（新的 `op`、新字段、`enum` 新选项）以后，`format.test.ts` 会列出还没登记的路径。逐条加进 `SINCE`：

```ts
export const SINCE: Record<string, { rev: number; app: string }> = {
  "checks[]<kind=bed>.fits": { rev: 2, app: "0.22.0" },
}
```

- 同一次发布加的东西用同一个版本号；`app` 写会带上它的那个版本。
- 不要往 `format-baseline.json` 里加：那是第 1 版本来的样子。
- 测试只看得出新路径。放宽取值范围（比如上限从 200 改到 500）测不出来，但旧版本会拒绝新的取值，也要登记。

## 项目清单、零件信息和目录

- **`turnery-project.json`**（项目根，可选）：`{ "name", "description", "entry", "cover" }`，每个字段都可以省，`entry` 和 `cover` 是相对项目根的路径。桌面版首页用 `name`、`description` 和 `cover`（png、jpg 或 webp，要在项目里面）列出项目，没写 `cover` 就找根目录的 `cover.png`、`cover.jpg`。代码在 [`app/src/desktop/core/project.ts`](../../app/src/desktop/core/project.ts)。
  - 项目根是从打开的文件所在的文件夹往上找到的第一个有它的文件夹，最多找到主目录的下一层，不越过主目录；找不到就按老办法猜（项目里有装配的文件夹）。有了它，从多深的零件打开，项目根都是它。
  - 左栏的项目名用 `name`，没写就用文件夹名；打开项目时先开 `entry`，没写或文件不在就按老办法选。
  - 文件名不以 `.turnery.json` 结尾，扫描不会把它当零件。
  - 新项目（`open_project` 的 `create`）建出它和一份 `.gitignore`（忽略 `exports/` 和 `.turnery/`）；已有的不覆盖。
- **零件信息 `info`**：零件、装配和装配里的 component 都可以带，字段有 `title`、`partNumber`、`material`、`supplier`、`category`、`tags`、`description`，都是可选的。登记在格式第 3 版（0.23.0）。它给人、零件清单和元件库看，不影响形状：所有几何缓存的键都不含它，改它不触发重建。零件清单（`export` 的 `bom`）在有任何一项时多出料号、材料、供应商三列，component 上写的盖过零件文件里的。`set_tree` 没写 `info` 时保留原来的，要改用 `set_info`。
- **目录约定**（推荐，不强制）：大项目按功能模块分文件夹，每个模块放自己的子装配和零件；`lib/` 放元件库拷来的件，`refs/` 放外购 STEP，`exports/` 放导出，`archive/` 放归档。

## 备注文件和共享空间的说明文件

- **备注**（零件旁的 `<名字>.notes.json`，装配旁的 `<名字>.asm.notes.json`）：`{ "next", "notes": [...] }`，代码在 [`app/src/desktop/core/notes.ts`](../../app/src/desktop/core/notes.ts)。每条有 `id`、`n`（图钉上的编号）、`text`、`status` 等。共享空间里的项目（#176）多记几个字段：`author`（写的人的 GitHub 名）、`editedAt`、`statusAt`、`statusBy`；`id` 写成 `n3-k2x9`，后面几个字母让两台机器同时写的备注不撞号，框选图存成 `<id>.png`。这几个字段是 0.27.0 加的，不带文件头：旧版 Turnery 读得了新备注，不认识的字段照原样留着；新版读旧备注照常。
- **`turnery-space.json`**（共享空间仓库的根）：`name` 是空间的名字，`include` 是另外同步的文件名规则（[`studio.md`](studio.md)「共享空间」）。空间里的文件用了更新的格式时，推送的那个提交在这里写上和模型文件一样的文件头 `"turnery": { "format", "app" }`，只升不降；比这个 Turnery 认得的新，就只拉不推，提示更新。

## `.turnery` 分享包

代码在 [`app/src/desktop/core/package.ts`](../../app/src/desktop/core/package.ts)。分享包是一个 zip：

| 文件 | 内容 |
| --- | --- |
| `turnery-package.json` | 说明：`kind: "turnery-package"`、`format`（包里文件用到的最新版本号）、`app`、`title`、`entry`（要打开的零件或装配）、`files`（全部模型文件）、`preview`、`madeWith`（做包的 Turnery 版本）、`from`（项目从哪个模板或分享包来） |
| 模型文件 | 入口文件，加上它经 `uses`、`import`、`component` 读到的每个文件，保持原来的文件夹结构，路径相对装下它们的最深的文件夹 |
| `preview.png` | 窗口画得出来时附一张图 |

- **不放进去的**：窗口里的备注（`*.notes.json`）、对话、导出的文件、项目清单 `turnery-project.json`（旧版本的 Turnery 也要能打开包）和文件夹里的其他东西。
- **打不了包的**：模型用绝对路径引用文件，或者用到项目文件夹外面的文件、不是零件、装配、共享参数或 STEP 的文件；文件加起来超过 100 MB 或超过 200 个。
- **打开时先整个检查**，任何一项不过都不写任何东西：
  - 说明文件的格式不对，或者版本比这个 Turnery 新；
  - 路径不是包里的普通相对路径（`..`、绝对路径、以 `.` 开头的名字）；
  - 列出的文件缺了，或者不是零件、装配、共享参数文件和 STEP；
  - 零件或装配经 `uses`、`import`、`component` 用到的文件不在包里（绝对路径、`..` 跳出包、没列出的文件）；
  - 特征树超过网页导入用的上限（[`limits.ts`](../../app/src/studio/limits.ts)），STEP 文件开头不是 `ISO-10303-21`；
  - 解压出来比 zip 里写的大小还大。
- **打开以后**是一个新项目（桌面版在 `~/.turnery/projects`，网页工作台在浏览器里），项目里多一个 `.turnery-origin.json` 记着它从哪来，和一份由 Turnery 生成的 `turnery-project.json`（`name` 是包的标题，`entry` 是包的入口）；再从这个项目打包时写进 `from`。从元件库拷进项目 `lib/<名字>/` 的件也有一个 `.turnery-origin.json`，里面是 `library`：`id`（库里的 id）、`hash`（拷贝时库里的内容哈希：入口文件和它用到的文件按路径排序后的 sha256，不含 `preview.png`）、`files`（这个哈希算的是哪些文件）。

模板库也用分享包：构建时每个模板按两种语言各打一个包（[`templates.md`](templates.md)）。
