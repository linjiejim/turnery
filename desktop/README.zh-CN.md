<p><img src="resources/icon-64.png" width="64" alt="Turnery"></p>

# Turnery

[English](README.md) · 简体中文

让本机的 coding agent（Claude Code、Codex……）通过 MCP 或命令行建参数化零件；你在 Turnery 窗口里实时看它每一步建了什么，拖参数、改特征，在面或边上留备注，agent 下一次调用就会知道。

名字：turnery 是车削工坊，把料夹在轴上一刀刀车出形状的地方；turn 也是 agent 的一轮。标志是一个拉出厚度的小写 t，顶上斜切一刀：草图拉伸成实体。标志和图标由 `resources/logo/make-logo.py`（build123d 精确生成几何）和 `scripts/make-icons.py` 生成。

- 建模能力和网页版 Turnery 工作台是同一套：特征树 JSON、语义选择器、OpenCascade 内核（`app/src/studio`）。
- AI 来自你自己的 agent（这时 Turnery 不调用任何模型，也不需要 key），或者来自内置助手：右栏的「对话」图标，用你自己配的模型和 key（`~/.turnery/providers.json`，或环境变量 `TURNERY_API_KEY_<预设>`）。命令行是 `turnery model`、`turnery ask "<一句话>"`。助手只能调建模命令；它和外部 agent 各记各的「自你上次调用以来」。
- 不用先有项目：首页就有同一个对话框。直接说要做什么，或者先聊想法；agent 动手之前什么文件都不写。要做的时候它自己起名、建项目，窗口切过去，对话接着在右栏里，并记在这个项目名下。输入框下面选新项目放哪：不选就是临时项目，也可以选本机、共享空间或一个文件夹。重名时自动加编号。
- 临时项目和别的项目一样在 `~/.turnery/projects/`，只多一个标记，在首页单独归一类，不会自动删除。点名字旁边的「临时」，或者卡片的 ⋯ 菜单，可以保留、移到文件夹或共享空间（版本历史和对话跟着走），或放进废纸篓。
- 对话窗口也可以交给你本机的 Codex 或 OpenCode：点对话栏下方的模型名，在「谁来回答」里选。Codex 用的是你自己装的 `codex`（≥ 0.171.0）和你用 `codex login` 登录的 ChatGPT 订阅；OpenCode 用的是你自己装的 `opencode`（≥ 1.16），它自带免费模型，`opencode auth login` 能加上你自己的服务商。Turnery 不替你登录，也不碰它们的凭证。agent 在项目文件夹里工作（在首页时，在 `~/.turnery/chats/work/` 下这段对话自己的空文件夹里），建模命令直接执行，改文件、跑命令之前会在对话里先问你（Codex 用别的工具前也问，OpenCode 抓网页前也问）。模型、推理强度和模式在对话栏下方选。设置存在 `~/.turnery/agents.json`。协议是 ACP：Codex 的适配器 codex-acp 打包在 `dist/agents/`；OpenCode 自己就会说（`opencode acp`）。
- 消息可以带图（照片、手绘、截图）：拖进对话栏、粘贴，或点图片按钮；最多 6 张，大图先缩到 1600 px。内置助手的模型能看图时（模型设置里的开关）才收图；Codex 和 OpenCode 直接收。
- agent 做的时候可以接着说。Codex 和 OpenCode 当场把补充并进正在跑的这一轮（ACP 的 `_session/steering`，OpenCode 1.x 用第二个 prompt）；内置助手随它下一条建模命令的结果收到，跟新备注一样。收不进去的，这一轮结束后作为下一条消息发出；按了停止的话，放回输入框。
- 零件就是一个 `.turnery.json` 文件（特征树 JSON），可以放进 git、可以直接编辑；备注在旁边的 `.notes.json`。
- 一个文件夹就是一个项目。左栏和「移到…」只列出含零件或装配的文件夹及其上级。在 Turnery 里新建的空文件夹会保留到关闭项目，方便移入第一个文件。隐藏目录不影响磁盘内容。每层依次显示装配、文件夹和零件，文件夹右侧是它下面（含子文件夹）的模型文件数；文件读不了或有未处理的备注时，文件右侧会写出来。顶层的 `archive/` 和「归档」默认折叠，`archive/` 排在文件夹最后。折叠状态按项目记在本机。把文件或文件夹拖到另一个文件夹上就是移进去（⌘ 或 ⇧ 点击多选）；引用它的 `uses`、component 和 import 路径（装配和零件里）会按新位置重写，备注文件跟着走。每行的 ⋯ 里有新建文件夹、改名、零件信息…（料号、材料、供应商、分类、标签、说明，零件清单会列出，改它不重建）、移到…、归档（就是移到 `archive/`）和在访达中显示。扫描读 8 层、2000 个文件；行数超过几百时只画看得见的那一部分。「文件 → 新建项目」建一个文件夹，里面放同名的空装配和共享参数文件、`turnery-project.json` 和一份 `.gitignore`（忽略 `exports/` 和 `.turnery/`）；装配的特征树底部「+ 零件」新建零件（放在 `parts/` 下，共用项目参数）、放进已有零件或 STEP。
- 新建项目缺省放在 `~/.turnery/projects/` 下，不改名就用时间命名（`YYYYMMDDhhmmss`）。项目文件夹顶层的 `turnery-project.json`（可选，字段 name、description、entry、cover）说了这是项目根（从零件往上找最近的一个，不越过主目录）、左栏显示的项目名和打开项目时先开哪个文件（entry）；没有它就照旧猜，打开项目时优先打开和文件夹同名的装配。推荐的目录：大项目按功能模块分文件夹，每个模块放自己的子装配和零件；`lib/` 放元件库拷来的件，`refs/` 放外购 STEP，`exports/` 放导出，`archive/` 放归档。
- 一个窗口一个项目，几个项目可以同时开、互不干扰：每个窗口有自己的引擎和内核线程。当前窗口已经有项目时，「新建项目」「打开项目」会开一个新窗口；同一个项目只在一个窗口里打开。「文件 → 新建窗口」（⌥⌘N）开一个空窗口。
- 悬停在右栏图标上或用键盘聚焦，可以查看标签名称。点底部状态栏右端的齿轮打开「设置」，可切换外观、主题色和语言。外观和语言默认跟随系统。
- 标题栏的首页按钮（⇧⌘H）关掉这个窗口的项目，回到首页；首页左边选项目在哪：最近打开的、本机的（打开过的，加上 `~/.turnery/projects/` 里的）、每个共享空间，右边用封面列出那里的项目，也能按名字搜。名字、说明和封面取自项目的 `turnery-project.json`；没写封面就用项目根的 `cover.png` 或 `cover.jpg`。卡片的 ⋯ 菜单能把本机项目从列表里移除（文件夹不动，再打开就回来），或给空间里的项目改文件夹名、从空间删除。新建空项目、模板和接入 agent 在右上角的 ⋯ 里。还没有项目时，首页是对话框、模板和随 App 带的示例（传感器外壳）。打开示例会把它拷到 `~/.turnery/projects/sensor-enclosure/`，改动都留在那份拷贝里。Turnery 启动时总是停在首页，除非你是用它打开某个文件。
- 界面上的说明收在灰色 ⓘ 里：鼠标指上去就全部显示，移开就收起；单击会保持打开，直到点别处或按 Esc。
- ⌘= / ⌘- / ⌘0 缩放整个窗口，下次启动还是这个比例。装配里选中零件后按 H 隐藏，⇧H 显示全部隐藏的零件（选中零件的工具栏里也有这两个按钮）。

## 装好、跑起来

```bash
cd app && npm install --registry=https://registry.npmmirror.com      # 共用的代码和依赖
cd ../desktop
ELECTRON_MIRROR=https://registry.npmmirror.com/-/binary/electron/ NODE_USE_ENV_PROXY=1 \
  npm install --registry=https://registry.npmmirror.com
npm run build      # 构建到 dist/
npm start          # 打开 Turnery
```

- Electron 的二进制从 GitHub 下载，本机直连慢时用上面的镜像；`NODE_USE_ENV_PROXY=1` 让 Node 的 fetch 走 `https_proxy`。
- `npm run dev`：窗口走 Vite 开发服务器（热更新），主进程和引擎改了要重新运行。
- `npm run dist`：打包成 `release/mac-arm64/Turnery.app`，再由 `scripts/release.mjs` 用 Developer ID 证书签名、公证，在 `release/upload/` 里做出 dmg 和更新用的 zip（见「发布」）。签名凭据（见下）没配齐时它会停下并说明缺什么；本机测试包用 `npm run dist -- --allow-adhoc`。本机打的包不生成更新清单，也不会推送给已安装的 App。

## 下载安装和更新

从 [GitHub Releases](https://github.com/linjiejim/turnery/releases/latest) 下载 `Turnery-<版本>-arm64.dmg`（Intel Mac 选 `x64`），把 Turnery 拖进「应用程序」。从 0.15.0 起 Turnery 已签名并经过 Apple 公证，第一次打开时 macOS 只弹一次「从互联网下载的 App」确认。

装好以后 Turnery 会自己更新：启动 15 秒后检查一次，之后每 6 小时检查一次。下载好以后，标题栏出现「重启以更新到 x.y.z」；不点也没关系，下次退出 Turnery 时会换上新版本。退出以后安装要几秒，电脑忙时要半分钟左右；这时候又打开 Turnery，它会说一声、先让开，装好后自动打开（`desktop/src/update/installing.ts`）。怎么下载取决于这份 App 的代码签名（第一次检查时读出来）：

- 有团队签名的 App 用 Electron 自带的更新器（Squirrel.Mac）。它读最新 release 里的 `turnery-feed-darwin-<架构>.json`；更新源里有从当前版本出发的增量包，就只下增量（只含改动，通常几 MB），没有或增量出了任何问题，就下完整 zip。下载断了，下次检查时接着下。新 App 的代码签名要满足当前 App 的签名要求才装；这样的 App 不会退回下面那种方式。
- 其他 App（ad hoc 签名的，比如 0.14.x）读 `turnery-update.json`，下载这台机器对应的 zip，校验大小、SHA-256 和签名（公钥内置在 App 里，`desktop/src/update/public-key.ts`），解压到 App 旁边的隐藏文件夹 `.turnery-update/`。

- 菜单 Turnery → 检查更新…：立即检查，结果会提示出来（已是最新、正在下载、失败原因）。
- 更新后第一次打开，右上角会说几秒「已更新到 x.y.z · 查看更新内容」；点「查看更新内容」列出从你原来那一版之后每一版改了什么。菜单 Turnery → 查看更新内容… 列出全部。更新内容打包在 App 里（`desktop/CHANGELOG.zh-CN.md`，跟随窗口的语言）；第一次安装不提示。
- 菜单 Turnery → 自动检查更新：取消勾选后就不再自动检查，设置存在 `~/.turnery/settings.json`。
- 只有放在可写位置的 Turnery.app 能自动更新：直接从 dmg 里运行不行，被 macOS 隔离运行（App Translocation）时也不行，检查更新会说明原因。
- 下载跟随系统代理（清单和更新源走 Chromium 的网络栈，Squirrel 的下载走 macOS 的）。Squirrel 自己不报下载进度：百分比是看它下载时写的临时文件（`$TMPDIR` 里的 `CFNetworkDownload_*.tmp`）有多大、占更新源里写的大小多少算出来的。同时有别的 App 也在这样下载、分不出是哪个文件时，就不显示百分比。
- 测试时可以用环境变量 `TURNERY_UPDATE_URL` 指向另一份清单、`TURNERY_FEED_URL` 指向另一份更新源；签名照样要校验。

### 强制更新

遇到安全漏洞或者会弄坏文件的 bug（不是为了新功能），一个 release 可以要求所有更旧的 App 先更新才能再用。从哪个版本算起写在 [`update-policy.json`](update-policy.json)：

```json
{ "minimum": "1.4.0", "why": { "zh": "1.3.x 保存装配时可能把共用参数写坏。", "en": "1.3.x can damage shared parameters when it saves an assembly." } }
```

- `minimum` 为 `0.0.0` 表示不要求。其他值不能高于这次发布的版本（否则 `release.mjs` 停下，`npm test` 也会拿提交的文件和 `package.json` 对一遍），`why` 中英文都要写：窗口里会显示它。
- `release.mjs` 用更新密钥给这个版本号签名（签的是单独的一段声明：`turnery-minimum` 加版本号），把 `minimum`（版本、签名、`why`）放在 `turnery-update.json` 和每一份 `turnery-feed-darwin-*.json` 的最外层。Squirrel 只读 `currentRelease` 和 `releases`，不理会它。没有密钥就不写 `minimum`，并给出警告。`why` 和 `notes` 一样不在签名里。
- 每次检查（自动的或者菜单里点的）都从本来就要读的更新源或清单里读出最低版本（`src/update/manifest.ts` 的 `requiredMinimum`）。格式不对或者不是 Turnery 的钥匙签的，就忽略，日志里留一条警告；不高于当前版本的，什么也不要求。
- 当前版本低于它时，照常开始下载，窗口被「Turnery 需要更新」盖住，关不掉：写着原因、下载进度，下载好后是「重启以更新」。下载失败会说原因，并提供「重新下载」；「从网页下载」打开最新的 release。不能替换自己的 App（直接从 dmg 运行、被 App Translocation 隔离）会显示原因。
- 这期间 agent 的工具都停用：经过 App 的每个调用（MCP 或命令行）、内置助手的调用都返回失败，说明这个版本已停用、原因和怎么更新（`src/main/main.ts` 的 `stoppedForUpdate`）。`turnery … --no-app`，以及 App 起不来时的命令行，用的是自己的引擎，不会被停。
- 一直到 Turnery 重启到新版本为止；或者之后的更新源要求变低（最低版本降下来或者去掉），下次检查时解除。它不跨启动保存：用旧版本再打开，要到第一次检查（启动 15 秒后）才再次停用。
- 关掉「自动检查更新」后不会自己检查，所以也不会被要求更新，直到手动检查。没打包的运行（`npm start`）从不检查。
- 之后的版本里不要把最低版本改回去：跳过修复版本的 App 仍然需要它。只有下一次同类修复才再提高。

### 发布

改了什么只写一份：[`CHANGELOG.zh-CN.md`](CHANGELOG.zh-CN.md) 和英文的 [`CHANGELOG.md`](CHANGELOG.md)，每一版一节，分「注意 / 新增 / 改进 / 修复」（Heads-up / New / Improved / Fixed）四组，写法见 jim-uiux 的 `references/patterns/updates.md`。Release 页面的说明、`turnery-update.json` 里的 `notes`、App 里的「更新内容」都从这里来。

1. 从上一个 tag 以来的提交起草下一节（`feat`、`fix`、`perf` 和破坏性改动会进来；版本号按改动推算，也可以用 `--version x.y.z` 指定）：
   ```bash
   cd desktop
   node scripts/release-notes.mjs draft --write --tag-prefix turnery-v
   node scripts/release-notes.mjs draft --write --tag-prefix turnery-v --file CHANGELOG.zh-CN.md
   ```
2. 把两份草稿改成用的人看得懂的话：一条说一件事，放进对的组，删掉用的人感觉不到的；不写提交号、PR 号、模块名、重构。只有网站才有的改动用「网站：」（Website:）开头，或者删掉。两份文件的版本、分组、条数一一对应（`app/src/tests/unit/release-notes.test.ts`）。
3. 把 `desktop/package.json` 的 `version`（同时改 `package-lock.json` 顶部的版本）改成草稿的版本号，和更新内容一起提交为 `chore(turnery): <版本>`，合并进 main。`package.json` 的版本号在任一份文件里没有对应的一节，CI 就会失败。这一版修的是安全漏洞或者会弄坏文件的 bug 时，在同一个提交里把 `update-policy.json` 的 `minimum` 提到这一版，`why` 写中英文（见「强制更新」）。
4. 推送 `turnery-v<版本>` tag。工作流 `.github/workflows/turnery-release.yml` 会核对 main 上最近一次完整端到端测试是否通过（`e2e-full.yml`，每晚跑；没通过就手动重跑一次），核对 tag 和版本号是否一致，在 macOS 上构建 arm64 和 x64 两个包，签名并公证（见下），建一个草稿 release，上传 dmg、zip、增量包、更新源和 `turnery-update.json`。草稿的说明是这一版的那一节，先英文、后中文，最后是下载说明；`turnery-update.json` 带同样的 `notes`（签名不覆盖它）。这一版没有对应的一节时，从提交起草，运行记录里留一条警告：发布前改好。已经存在的 release 不覆盖它的说明。
5. 检查草稿，然后发布，并设为 latest：`gh release edit turnery-v<版本> --draft=false --latest`。已安装的 App 只读最新一个已发布的 release，发布这一步才算推送了更新。这个仓库的 latest release 只留给 Turnery 用。

签名在 CI 里做，放在单独的 `sign` 任务里，只有它能拿到签名密钥。密钥是仓库 `release` 环境里的 secret，只有 `turnery-v*` 和 `turnery-dryrun-*` 这两类 tag 能用，tag 规则也只让管理员建这两类 tag：

| `release` 环境里 | 是什么 |
| --- | --- |
| secret `DEVELOPER_ID_P12` | Developer ID Application 证书连私钥，导出成 `.p12` 再 base64 编码 |
| secret `DEVELOPER_ID_P12_PASSWORD` | `.p12` 的密码 |
| secret `APPLE_API_KEY` | 用来公证的 App Store Connect API key（`.p8` 的文本） |
| secret `APPLE_API_ISSUER` | 这个 key 的 Issuer ID |
| secret `TURNERY_UPDATE_KEY` | 更新密钥（见下） |
| 变量 `DEVELOPER_ID_APPLICATION`、`APPLE_TEAM_ID`、`APPLE_API_KEY_ID` | 证书名称、团队和 key 的 ID（不是秘密：每个签过名的 App 上都看得到前两个） |

`build` 任务装 npm 依赖（会跑它们的安装脚本）、打出两个包，全程没有任何 secret；`sign` 任务只把这两个包当数据拿过来，npm 的东西只装锁文件里的 `@electron/osx-sign`，而且关掉安装脚本。它把证书导入一个临时钥匙串，把 API key 写成只有自己能读的文件，结束时不管成败都删掉。`scripts/macos-sign.mjs` 在 hardened runtime 下给 App 里的每个 Mach-O 单独签名（主程序和普通 Helper 用 `resources/entitlements.mac.plist`，GPU、Renderer、Plugin 三个 Helper 用 osx-sign 自带的声明），证书按团队挑；然后给 dmg 签名、公证一次（Apple 的票同时覆盖里面的 App）、staple，再让 Gatekeeper 分别判 dmg 和 App。App 本身不 staple，这样 dmg 里、zip 里、用户装好的 App 逐字节一致，下一版的增量包正好从它出发。增量包从上一个已发布版本的 zip 出发，在任务里下载。

试跑（改了签名相关的东西，或换了密钥以后核对一下）：推一个 `turnery-dryrun-<随便>` 的 tag。它按目录树里的版本号构建、签名、公证、做增量包，什么都不发布，只列出做了什么。跑完把 tag 删掉。

没有签名密钥时工作流照样构建，但出的是 ad hoc 包，运行页上有 `::warning::`：别的 Mac 上会被 Gatekeeper 拦，也没有更新源。维护者仍然可以在本机给草稿签名、替换文件，再发布。

更新源和里面的增量包，只在发布出去的包带上团队签名时做：CI 里是密钥齐备时，本机是用 `--keep-signature` 处理在别处签好的包时。ad hoc 包（CI 的警告情形，或本机 `--allow-adhoc`）没有 `turnery-feed-darwin-*.json`：有团队签名的 App 不收 ad hoc 的 zip，给它写更新源只会让它每次检查都下载一遍再拒掉（没有更新源时它会说「已是最新」）。

```bash
node scripts/release.mjs --keep-signature --key ~/.arbor-release/update-key.pem --notes notes.md --delta-from <目录>
```

`--keep-signature` 保留包上的团队签名，不重签也不公证；没有团队签名就报错，包必须已经公证并 staple 过。它给新的 zip 重新签 `turnery-update.json`，所以要带密钥。`--delta-from <目录>`（CI 里自动带上）里放上一版发布出去时一模一样的 `mac-arm64/Turnery.app` 和 `mac/Turnery.app`：每个架构先确认两个包都完好、新包满足旧包的签名要求（designated requirement，已安装的 App 就是按它核对），再用 Sparkle 的 `BinaryDelta`（版本固定在 `scripts/binary-delta.mjs` 里）做增量包，套用一遍、确认能逐文件还原出新包，不超过 zip 一半才写进更新源。新包不满足旧包的签名要求时整个发版停下（已安装的 App 连完整 zip 也会拒）；增量包做不出来或核对不过，只是不发增量包，并打印原因。只给上一个版本做增量包；更早的版本下完整 zip。

ad hoc 从来不是默认结果。本机测试包用 `npm run dist -- --allow-adhoc`（或 `node scripts/release.mjs --allow-adhoc`）：会打印醒目的警告，产出未签名、未公证的包，别的 Mac 上会被 Gatekeeper 拦，也不写更新源。不带这个 flag 时，缺任何凭据都会在清空 `release/upload/` 之前停下，列出要设的变量，并说明两条出路。

只给 Mach-O 文件单独签名。数据文件（`.pak`、`.nib`、`.dat`；`@electron/osx-sign` 默认会签它们）单独签名后，签名存在扩展属性里，`BinaryDelta` 遇到就拒绝做增量包（「Diffing code signed extended attributes are not supported」）；这些文件本来就由框架的 `CodeResources` 覆盖。

更新内容要在打 tag 之前改在 CHANGELOG 里，不要只改草稿：App 里显示的是打包时的那一份。已经发布的那一节不再改，写错了就在下一版里说。

仓库先后叫过 `featuretree`（到 2026-11-08）和 `arbor`（到 2026-11-10），App 也叫过 Arbor。改名时更新包的 bundle id 变了（`com.linjiejim.arbor` → `com.linjiejim.turnery`），所以 Arbor 0.5.x 及更早的 App 不会自动更新到 Turnery：要手动下载一次。以后不要再建名叫 `featuretree` 或 `arbor` 的仓库，否则 GitHub 对旧地址的转发会断。旧文件照常能用：`*.arbor.json`、`*.arbor-asm.json` 仍然能打开和保存，新建的文件用 `*.turnery.json`；第一次启动 Turnery 时，`~/.arbor` 会整个改名为 `~/.turnery`（旧的 Arbor 还在运行时不动）。

更新包的签名用一把 ed25519 私钥，存在 `release` 环境的 secret `TURNERY_UPDATE_KEY`（PEM 格式）；维护者本机备份在 `~/.arbor-release/update-key.pem`。已安装的 App 只认这把钥匙签的更新：换钥匙就要同时换掉 `public-key.ts`，并且所有人都得手动重新下载一次。`release.mjs` 写清单前会先用内置公钥验一遍签名，钥匙不对就在发布时报错，不会等到用户那边才失败。

## 接入 agent

窗口右上角「接入 Agent」会给出这台机器上的完整命令。形式是：

```bash
claude mcp add --scope user turnery -- /Applications/Turnery.app/Contents/Resources/bin/turnery mcp
```

```bash
codex mcp add turnery -- /Applications/Turnery.app/Contents/Resources/bin/turnery mcp
```

Claude Code 也可以装插件，除了 MCP 服务还带一个 `build-part` skill：

```
/plugin marketplace add linjiejim/turnery
/plugin install turnery@turnery
```

插件在仓库的 `plugin/` 下，`plugin/scripts/turnery-mcp.sh` 负责找到已安装的 Turnery（`/Applications`、`~/Applications` 或环境变量 `TURNERY_BIN`），找不到时在 stderr 里说明去哪装。`packages/turnery-mcp/` 是同样作用的 npm 启动包，给 MCP Registry 和只认 `npx` 的客户端用。

从源码跑时，把路径换成 `desktop/bin/turnery`。其他支持 MCP 的 agent 写进它们的 `mcpServers` 配置（`command` + `args: ["mcp"]`）。

不用 MCP、靠 skills + 命令行干活的 agent 用命令行，工具和 MCP 一样（见[命令行](#命令行)）。先把它放进 PATH，运行一次：

```bash
/Applications/Turnery.app/Contents/Resources/bin/turnery setup --link
```

能写 `/usr/local/bin` 就链接到那里，否则放进 `~/.local/bin`（这个目录不在 PATH 里会提示）；`--link <目录>` 自己选。只会替换旧的链接，不会覆盖文件。

然后对 agent 说，例如：「用 turnery 建一个 80×50×30 的盒子，壁厚 2，外圆角 R4，四角 M3 螺纹孔，建完核对尺寸再看一眼。」

### 对话窗口里的外部 agent

用 Codex 时，模型菜单先显示上次保存的选项。启动时，Turnery 在后台通过本机 `codex app-server` 的 `model/list` 刷新列表，不创建对话，也不发消息。升级 Codex 后可以在模型设置里点「重新检查」主动刷新。查询失败时保留原列表，已有会话以该会话提供的选项为准。

对话窗口可以交给用户自己装、自己登录的 agent。Turnery 启动它的 ACP 适配器（或 agent 自带的 ACP 模式），把 Turnery 的 MCP 服务交给它；从不替人登录，也不读、不存、不转发 agent 的凭证，凭证由 agent 自己管，和在终端里一样。

agent 拿到的网络设置也和在终端里一样。从 Finder 打开的应用没有终端里的代理变量，所以 Turnery 像读 `PATH` 一样，从用户的登录 shell 读 `https_proxy` 这类变量；那里没有，就用系统代理，连同系统里「不经过代理的地址」，每次启动 agent 时现读。没有代理变量时，Codex 的请求仍走系统代理，但连服务的 WebSocket 会直连，在连不上的网络里，每开一个新对话都要等约两分钟，Codex 才退回到 HTTPS。agent 报告的、不属于回答的内容（警告、上下文已压缩）以 ACP notice 发来，在回答里显示成一行灰字，警告和错误前面加个标记。

| Agent | 官方怎么说 | Turnery 怎么做 |
| --- | --- | --- |
| Codex | 本机或开源应用可以用 Codex app-server 的登录，商业或托管服务不行（[Codex App Server](https://learn.chatgpt.com/docs/app-server)）。 | 用用户自己的 `codex`（`codex login` 登录），经 `@agentclientprotocol/codex-acp`（Apache-2.0）连接。Turnery 免费、开源、在用户本机运行。以后要是收费或托管，必须改用 Sign in with ChatGPT。 |
| Claude Code | 在别的产品里运行它要同意 Commercial Terms；程序不能改、登录方式不能动，不能收集、保存或经手 claude.ai 的凭证（[Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance)）。 | 还没接。要接的话：只用用户自己的、未修改的 `claude`，登录只走 Anthropic 自己的流程，功能名不用「Claude Code」。 |
| OpenCode | 开源（MIT）；它的 ACP 模式（`opencode acp`）开放给任何 ACP 客户端（[ACP](https://opencode.ai/docs/acp/)）。 | 用用户自己的 `opencode`，登录和服务商归它自己管（`opencode auth login`）。Turnery 经 ACP 交给它 MCP 服务，并通过 `OPENCODE_CONFIG_CONTENT` 加一条设置：改文件、跑 shell 命令、抓网页之前先问。 |
| 其他（Gemini CLI、Kimi、Qwen Code……） | 各自支持 ACP，各用各的登录。 | 接入前逐个查条款，在这里加一行。 |

## 怎么工作

```
Claude Code / Codex ──MCP (stdio)──► turnery mcp ──HTTP 127.0.0.1──► Turnery 主进程：引擎 ◄──IPC──► 窗口
                     turnery CLI ───────────────────┘                  │ OpenCascade 在 worker 线程里
                                                                      ▼
                                              你的项目目录：part.turnery.json、part.notes.json
```

- **引擎**（`app/src/desktop/core/engine.ts`）管打开的零件、撤销、备注和全部命令；和平台无关，Electron 主进程和命令行用的是同一份。
- **内核**在 Node 的 worker 线程里跑（`desktop/src/engine/kernel-thread.ts`），每个零件一个内核（最近用的 4 个），切回一个零件时直接用上次的结果，不重建；wasm 堆超过 1.4 GB 就换一个线程，只重放当前零件，其余零件下次用到时再建。
- **`turnery mcp`** 每次调用都转给正在运行的 App，所以窗口里能看到每一步；App 没开时会自动启动它（不抢焦点）；启动不了就在自己进程里起一个无窗口的引擎：这时 `look` 用机器上的 Chrome / Chromium 出图（见下面的「没有桌面」），`request_pick` 不可用。
- **多个窗口时调用发到哪**：发到这个项目所在的窗口（零件或文件夹在哪个窗口的项目里）；`open_project` 打开一个还没打开的项目时，用空窗口或新开一个窗口；首页对话里的调用留在它自己的窗口；其余情况留在这个 agent 上次用的窗口。所以两个 agent 各做各的项目，各在各的窗口里。窗口关掉后，agent 10 分钟内还在用的引擎会留着（`look` 会再开窗口），否则释放。
- **无窗口模式**：`turnery mcp --headless`（或环境变量 `TURNERY_HEADLESS=1`）在 App 没运行时把它在后台启动，不显示窗口也不占 Dock，`look` 在隐藏的窗口里照常出图。运行 Turnery 或 `turnery open` 会把窗口叫出来；agent 调 `request_pick` 时也会弹出窗口。没人调用 30 分钟后自动退出。已经在运行的 App 不管是不是无窗口，都直接用它。
- **没有桌面**（Linux 服务器、CI、容器、没人登录的 Mac）：没有 App 可启动，或者加了 `--no-app` 时，引擎在 `turnery mcp` 或命令行自己的进程里跑，`look` 和导出 png 由机器上的 Chrome / Chromium 在后台、不开窗口地画，用的是窗口同一份画图代码，图一样（`src/engine/offscreen.ts`）。Turnery 不自带浏览器：设了 `TURNERY_CHROME=<路径>` 就用它，否则在 `PATH` 里找 `chrome-headless-shell`、`google-chrome`、`chromium` 等，再找常见的安装位置。找不到时 `look` 会说要装什么，其余命令照常。Mac 上只有登录在屏幕前的那个用户（包括这个用户 ssh 进来的会话）能启动 App，其他情况都像这样在本进程里跑。
  - Linux 上没有 App：用 Node 22 或更新的版本直接跑构建产物 `node dist/cli.mjs`（自己构建 `desktop/`，或者从 Mac 上拷 `Turnery.app/Contents/Resources/app/dist`）。
  - 本机的 agent 想用另一台机器上的 Turnery，可以经 ssh 启动 MCP 服务，比如 `claude mcp add turnery-remote -- ssh <主机> 'cd ~/work && /Applications/Turnery.app/Contents/Resources/bin/turnery mcp --headless'`。图随工具结果传回来；路径是远程机器上的。
- **谁改的都算**：agent、窗口里的你、直接改文件（编辑器、git），每次改动都记在「动态」里、都能撤销。agent 下一次调用时，结果开头会写「自你上次调用以来，用户改了：W 40 → 45」，避免它把你的改动改回去。
- **版本历史**（只在桌面版有）：项目的历史存在 `<项目>/.turnery/history.git`，是用 isomorphic-git 操作的 git 仓库（不用装 git；`.turnery/.gitignore` 让你自己的 git 看不见它，项目自己的 `.git` 也不会被动）。这几种时候存一版：agent 一轮结束（对话窗口里的外部 agent 或内置助手）、项目里约 30 秒没有新的写入、切换或关闭项目、退出应用、你点「存一版…」（自己写说明，可标为里程碑）。说明从改动里拼出来（「fan：参数 W 40 → 45；加了「圆角1」」），并记下是谁改的（你、agent、助手或文件本身）。收进历史的是模型、共享参数、备注、`turnery-project.json` 和导入用的文件（STEP、STL、OBJ、SVG、DXF、PNG、JPG，单个不超过 50 MB），不收 `exports/` 和点开头的文件夹；同一时间只有一个进程在存（`.turnery/history.lock`，超过 2 分钟算过期）。「动态」面板的下半部分是存下的版本：点一版只读地打开它（连同它要用的文件解到 `.turnery/versions/<本窗口自己的文件夹>/<版本>/` 下，顶上一条提示带「回到现在」和「恢复这一版」，并列出参数和步骤和现在的差别）；每一行的 ⋯ 可以恢复整版或只恢复当前文件。恢复先把现在存一版，再用和普通改动一样的路径写回旧文件（打开着的文件能用 ⌘Z 撤销，当前文件的那一步撤销会把没打开的也一起还原），那一版之后新建的文件不删，最后存一版「恢复到 …」；历史从不改写。一个文件只有在它现在的内容已经在历史里时才会被覆盖（太大没收进去、或另一个进程正在存的，会列出来、不动它）；目标实际落在项目外的（文件夹是指向别处的链接）整个拒绝；写的时候被别人保存过的算没恢复成功。预览用的是那一版自己的共享参数、组件和 STEP（那一版没有的，在差别里注明用的是现在的），离开预览、换看别的版本、关闭项目时删掉解出来的副本：只删本窗口自己的（每个 Turnery 进程，窗口或 `--no-app` 调用，各有自己的文件夹），超过一天没人动过的文件夹在打开项目时清掉。没有打开项目时（命令行 `--no-app`），`history`、`restore_version` 按 `--part` 或所在文件夹找到项目。版本号写全名精确匹配，短的只在唯一时认，认到以后都按完整的号去读。状态栏写「已存版本 · 3 分钟前」或「有改动还没存成版本」（文件本身总是存好的）。agent 有 `history` 和 `restore_version`；网页工作台没有这些。
- **元件库**（只在桌面版有）：存起来反复用的零件和装配。本机库是 `~/.turnery/library/`，每个共享空间的 `library/` 文件夹也是一个库（存进去就推送给空间里的人），也可以添加别的文件夹（在「存到元件库…」对话框里），记在 `~/.turnery/library.json`（`{ "folders": [...] }`）。一个元件是一个文件夹，入口文件是和文件夹同名的 `*.turnery.json` 或 `*.turnery-asm.json`（没有同名的就取那里唯一的模型文件），或者库顶层的一个模型文件；名称、分类、料号、标签就是入口文件的 `info`，不另建清单，文件夹里的 `preview.png` 是它的图（存进去时窗口能画就生成）。文件 ⋯ 菜单里的「存到元件库…」会把文件和它用到的一切拷进去，共享参数写进各个文件里（项目的 `.params.json` 不带）。装配里「+ 零件」下的「从元件库…」带搜索、分类和缩略图，标准件（螺钉、螺母、垫圈、热熔螺母，按规格）是其中单独的一栏。元件放进项目时拷成 `lib/<名字>/`，里面有 `.turnery-origin.json`（`library`：库里的 id、内容哈希和拷贝时的文件清单）；已经有同一份（哈希相同）就直接用，不再拷，但前提是它的文件还全在、没动过（项目里改过名或改过内容的，另拷一份）。存进库的元件里，引用一律写成相对于所在文件的路径；元件不齐（引用的文件缺了、深过 6 层、超过 200 个文件，或者单个文件却用了共享参数文件）就拒绝放进来，并说缺什么。不会写到项目外面（`lib/` 是指向别处的链接时，放进和更新都拒绝）。库里那份的哈希变了，结构区那一行显示「库里有新版本」：点一下先列差异，确认后用库里的覆盖 `lib/` 里的拷贝（拷贝在项目里被改过时会提醒，会盖掉的你自己的文件也列出来）。确认的就是应用的：列差异之后库或拷贝又变了，就不写，重新列新的差异再确认。拷贝在项目里改过（或者挡路的是你自己的文件）时，要覆盖的文件必须都已经在版本历史里（否则一个也不更新，并说是哪些）；没动过的拷贝里只有库里的旧版本，照常更新；库里入口文件改了名时拒绝更新（先从装配里删掉，再重新放进来）。存到元件库时清空分类或标签，只清库里那一份。agent 有 `library_search`、`library_insert`、`library_save`；网页工作台没有这些。
- **发现**：App 启动时把端口和随机 token 写进 `~/.turnery/engine.json`（权限 600），把怎么启动自己写进 `~/.turnery/app.json`；只监听 127.0.0.1，并检查 Host 头。

## 给 agent 的工具（54 个）

| 类 | 工具 |
| --- | --- |
| 零件和装配 | `guide`、`open_project`（一个文件夹作为项目，`create` 建出空装配和参数文件，`title`、`brief` 写标题和定下来的内容）、`list_projects`（这台电脑上和共享空间里的所有项目）、`open_part`（零件 `.turnery.json` 或装配 `.turnery-asm.json`；带 `context` 就是在装配里改这个零件，其他零件半透明显示在旁边）、`list_parts`（项目里的全部装配和零件）、`get_state`、`share_params`（几个零件共用一个参数文件 `*.params.json`）、`template`（列出模板库，或把一个模板复制成新项目并打开）、`open_package`（把 `.turnery` 分享包先检查再放进一个新项目）、`move_file`（把项目里的文件或文件夹移到另一个文件夹，引用跟着改；`archive` 就是归档）、`set_info`（写零件信息：料号、材料、供应商等；外购件和标准件用 `component` 指到装配里的那一行）|
| 建模（和网页工作台同一套） | `set_params`、`sketch`、`extrude`、`revolve`、`fillet`、`chamfer`、`shell`、`hole`、`linear_pattern`、`circular_pattern`、`mirror`、`sweep`、`loft`、`draft`、`split`、`rib`、`edit_feature`、`delete_feature` |
| 只有桌面版的建模 | `import`：读一个 STEP 文件（开发板、元件的官方模型），缺省作参考体；`component`：装配里放一个零件文件、子装配、STEP 或标准件（`standard`：ISO 螺钉、螺母、垫圈、热熔螺母），用 `rotate` / `at` 或 `mates` 贴合摆放（面贴面、平齐、同轴；选中几个孔就放几个）；`thread`：真实螺纹几何（外螺纹、内螺纹，M2–M12 粗牙或自定螺距，可加打印间隙）。建模工具还多几个写法：加料时 `part` 写新名字就新建零件、`mode: "intersect"` 求交、`revolve.start` / `symmetric`、草图点的 `spline` 和拐角圆角 `r`、`extrude.onto` 沿平面或圆柱面等深刻字、`hole` 的 `fit: "insert"` 热熔螺母孔、选边的 `outer`（只要面的外轮廓） |
| 整体改 | `set_tree`（可带 `base_rev` 防止覆盖）、`move_feature`、`undo`、`redo` |
| 观测 | `inspect`、`look`（窗口渲染的视图图片；`focus` 特写、`section` 剖视、`dir` 任意方向、`hide` 藏零件，最后一步改动很小时自动加一张特写，结果写比例尺）、`measure`（面、边、特征、零件之间；给出坐标） |
| 核对与交付 | `check`（和网页工作台同一张需求核对表：存进零件，每次重建自动重算；桌面版多几项：`position` 坐标、`gap` 两处之间的距离（`max: 0` = 必须贴上）、`clearance` 间隙、`interference` 不干涉，后两项可以对参考体或零件）、`export`（step / stl（多零件打包成 zip）/ py / json / bom 零件清单，标准件按规格合并计数 / turnery 分享包） |
| 版本历史（桌面版） | `history`（存下的版本；写 `version` 看那一版改了什么、和现在差在哪）、`restore_version`（恢复整个项目或一个文件） |
| 元件库（桌面版） | `library_search`（本机库、添加的文件夹、共享空间的元件库和标准件）、`library_insert`（把元件放进装配：同一个元件只拷一份进 `lib/`；标准件写 `standard`）、`library_save`（把一个零件连同它用到的文件存进本机库） |
| 共享空间（桌面版） | `space_list`（本机的空间和当前项目同步到哪了）、`space_projects`（一个空间的项目）、`space_open`（打开一个）、`space_sync`（拉取同事的改动；推送要你在窗口里确认） |
| 和人协作 | `get_notes`、`resolve_note`、`request_pick`（请你在窗口里点一个面或边，等你点完）、`show`（在窗口里高亮给你看） |

每一步的结果会提示几种常见问题：新加的料没接上（写出距离）、只碰到边或点、极小的碎面、窄缝（对面的两个面不到 1 mm、中间是空的）、薄壁（不到 0.8 mm）、新零件和别的零件重叠。不写 `after` 加的特征会自动排在末尾的文字特征前面。

工具列表（MCP `tools/list`）里，选面、选边、基准面的写法每个工具只写一次（`$defs` + `$ref`），`set_tree` 只说明写法、由引擎校验：选择器里的 `not` 只写「字段和上面一样」，同一个工具里写了两遍的其他结构（路径和折线的点、距离的两端）也只写一次：整个列表约 6.8 万字符（最初约 24 万，0.5.1 是 8.7 万）。

装配的写法和规则也在 MCP 的 instructions 里（「零件和装配」一节，`guide` 能读到）。

完整的说明在 MCP 的 instructions 里（`guide` 也能读到），坐标约定和选择器写法和网页工作台的提示词是同一份。

## 分享包和模板

- **打一个分享包**：导出 →「导出分享包（.turnery）…」（或 `export` 带 `format: "turnery"`）把打开的零件或装配和它读到的每个文件（零件、共享参数文件、STEP 模型）放进一个 `.turnery` 文件，附一张预览图。窗口里的备注、对话和文件夹里的其他东西都不放。格式见 [`docs/dev/file-format.md`](../docs/dev/file-format.md)。
- **打开分享包**：双击，或者「文件 → 打开…」。先整个检查一遍（版本比这个 Turnery 新的、路径跑出包外的、不是模型文件的、特征树超出上限的，一律拒绝，什么都不写），再把文件放进 `~/.turnery/projects` 里以包标题命名的新项目。agent 用 `open_package` 做同样的事。
- **模板**：欢迎页列出模板库（[`templates/`](../templates)，随 App 一起发布），点一个就按窗口的语言复制成新项目。agent 用 `template` 列出和使用模板。怎么加一个模板见 [`docs/dev/templates.md`](../docs/dev/templates.md)。
- **更新的 Turnery 存的文件**：文件格式更新的 Turnery 存下的零件、装配或分享包会写明要哪个版本，这个版本不打开也不改动它。

## 命令行

```bash
turnery help
turnery tools                                          # MCP 的工具；turnery tools look 看一个的完整说明和参数 schema
turnery call guide                                     # MCP 放在 instructions 里的建模说明
turnery call open_part path=box create=true
turnery call set_params '{"set":{"L":80,"W":50}}'
turnery call sketch @sketch.json --part box            # 参数从文件读；- 从标准输入读
turnery check box '{"items":[{"id":"size","said":"80×50×30","kind":"size","expect":[80,50,30]}]}'
turnery check box                                      # 再量一遍存着的核对项；不需要窗口，有 ✗ 时退出码为 1
turnery export box out/box.step
turnery look box -o shots/                             # App 没运行会自动打开；没有 App 时用 Chrome 画
turnery look box section.plane=XZ size=large -o shots/ # look 的参数都能用
turnery setup                                          # 打印接入各个 agent 的命令
```

- **和 MCP 一样**：`turnery call <工具>` 收的参数、打印的文字和 MCP 工具一样；失败时退出码为 1。和 `turnery mcp` 一样，App 在运行就用它，没运行就启动它（不抢焦点）；`check` 和 `export` 则不开窗口直接算（`export` 导出 png 时会启动 App）。图片存成 PNG（`-o <目录>`，不写就新建一个临时目录；`turnery look` 缺省存到当前目录），按视图命名（`box-iso.png`、`box-closeup.png`…），路径列在文字后面。`--json` 打印完整结果，带图片和 `files`。
- **参数**（`call`、`check`、`export`、`look` 都一样）：JSON（`'{"a":1}'`）、`@文件`、`-`（标准输入），或 `key=value`（值按 JSON 解析，不是 JSON 就当文字；`a.b=1` 写嵌套）。`key=value` 可以跟在前三种后面，改其中的值。
- **作用在哪个零件**：同一个文件夹里跑的 `turnery` 算一个会话，和一个 MCP 连接一样：发到同一个窗口，作用在上次 `open_part` 的零件上。`--part <文件>` 指定零件；两个 agent 在同一个文件夹里干活时，各自设 `TURNERY_SESSION=<名字>` 分开。没有 App 时（`--no-app`，或者 App 启动不了），每次运行都是单独的，每次都要加 `--part`。
- `--headless`：App 没运行时在后台启动它，不显示窗口（见上面的无窗口模式）。
- `--no-app`：不连 App，在自己的进程里算（适合服务器、CI 和脚本，这时要用 `--part` 指定零件；`look` 用 Chrome / Chromium 出图，见上面的「没有桌面」）。环境变量 `TURNERY_NO_APP=1`、`TURNERY_HEADLESS=1` 对 MCP 和命令行都一样。`--no-app` 就是以前的 `--headless`，0.5.0 起改名。

## 开发

```bash
cd app && npx vitest run src/tests/unit/desktop.test.ts   # 引擎的单元测试（真内核）
cd desktop && npm run check                               # 主进程、引擎、MCP、CLI 的类型检查
npm test                                                   # 单元测试：更新、命令行参数、setup --link
npm run build && npm run parity                            # MCP 和命令行列出的工具、返回的结果一样
node scripts/verify-window.mjs                             # 用隔离配置在无窗口 Electron 里检查设置、右栏布局和元件库高度
node scripts/smoke-mcp.mjs                                 # 用官方 MCP 客户端走一遍（不连 App；本机有 Chrome 时 look 也测）
node scripts/smoke-mcp.mjs --app                           # 连正在运行的 App，含 look 和 show
TURNERY_HOME=/tmp/turnery-dev npm start                         # 和装好的 Turnery 互不影响（单实例锁、~/.turnery 都换成这个目录）
npm start -- --remote-debugging-port=9223                  # 然后：
node scripts/cdp.mjs shot out.png                          #   给窗口截图（多个窗口：TURNERY_CDP_WINDOW=<序号>，cdp.mjs windows 列出）
node scripts/cdp.mjs click 520 470                         #   在窗口里点（CSS 像素）
../.venv/bin/python -I resources/logo/make-logo.py         # 重新生成标志（SVG、网页用的路径、favicon）
python3 -I scripts/make-icons.py                           # 从标志生成 App 图标
```

代码在哪：

| 位置 | 内容 |
| --- | --- |
| `app/src/desktop/core/` | 引擎、命令表（MCP 和 CLI 从这里生成）、核对、备注、改动摘要、协议类型 |
| `app/src/desktop/` | 窗口：复用网页工作台的视口、特征树、参数、测量和剖视组件 |
| `app/vite.desktop.config.ts`、`app/desktop.html` | 窗口的构建入口 |
| `desktop/src/main/` | Electron 主进程、preload、接入命令 |
| `desktop/src/engine/` | 内核线程、文件、`~/.turnery`、本机 HTTP、连接 App 或无窗口引擎，以及给它出图的后台浏览器 |
| `desktop/src/mcp/`、`desktop/src/cli/` | `turnery mcp` 和 `turnery` 命令行 |

## 已知局限

- 只有 macOS 包（arm64 和 x64）。
- 没有「代码特征」：特征树表达不了的形状还做不了。
- 贴合只用来摆放（按顺序算一次），不是约束求解，也没有运动；标准件只有公制粗牙 M2–M12，螺钉上的螺纹画成光杆。
- 真实螺纹一个要几秒，面也多，放在最后；build123d 导出里省略螺纹（build123d 本身没有螺纹命令）。
- 导入的 STEP 的面能选来测量、核对、贴草图和打孔（选择器里 `of` 写 import 的 id），但在窗口里还点不到，`extrude` 的 `until` 也还不能长到它的面；STEP 的面没有稳定的名字，只能按位置和朝向选。`mode: "cut"` 减去的是元件本身的外形，要留间隙得先在别处把它放大。
- `request_pick` 一次最多等 280 秒；没等到就返回，agent 用同一句 prompt 再调用会接着等，期间你点的也不会丢。
