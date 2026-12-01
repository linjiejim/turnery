# Turnery 桌面版：改用 Electron 自带的更新器，支持增量更新

- 状态：done（linjiejim/turnery#80；验收 1–7 全部在本机通过，见落地记录）。confirmed：Jim 2026-11-30「你来写 specs，然后开新的工作区，推进实施，验证，提交 PR」
- 日期：2026-11-30
- 范围：macOS 桌面版的自动更新。正式签名的 Turnery 改用 Electron 自带的 `autoUpdater`（Squirrel.Mac）：读每个架构一份的静态 JSON 更新源，有从当前版本出发的 Sparkle BinaryDelta 增量包就只下增量，没有或出错就下完整 zip。发版脚本生成更新源和增量包。没有正式签名的包（ad hoc，包括现在已经装出去的 0.14.x）继续走现有的自写更新器，`turnery-update.json` 照常发布。
- 不在范围：
  - 签名和公证怎么做（发版前的步骤，不在本仓库）；
  - 界面热更新（只换前端代码、不重启）；
  - 从上上个版本或更早版本出发的增量包（这些用户下完整 zip）；
  - 去掉自写更新器、换掉 ed25519 更新密钥；
  - 分批灰度、更新频道；Windows、Linux；
  - 标题栏和菜单里更新相关的交互（保持现状，只是下载中不再显示百分比，见 D6）。
- 相关：`desktop/src/main/updater.ts`、`desktop/src/update/`、`desktop/scripts/release.mjs`、`docs/distribution.md`、`desktop/README.md`「Updates」

## 为什么

现在每次更新都要下完整的 Turnery.app 压缩包，每个架构约 125 MB。可 289 MB 的 App 里，Electron 框架占了 243 MB，从 2026-11-07 到 0.14.1 的 18 个版本里一次都没变；真正每版都变的是 41 MB 的 `Resources/app`，其中还有 22 MB 是很少变的建模内核 wasm。从 GitHub 下载在国内常常每秒只有几十到几百 KB，125 MB 动辄要半小时，下到一半断了还得从头来。

Electron 44.7.0 起，自带的 macOS 更新器 Squirrel.Mac 会把更新包边下边写到磁盘、断了下次接着下，也会在更新源提供 `delta` 时，把 Sparkle 格式的二进制增量包套用到正在运行的 App 上，结果核对 Apple 签名后再安装，任何一步出问题都在同一次检查里改下完整 zip（Squirrel/Squirrel.Mac#327、#328，electron/electron#52820、#54204）。Turnery 用的 Electron 45.2.3 自带的 `Squirrel.framework` 已经包含这些功能（二进制里有 `from_version`、`SQRLDownloader`、`packageDigest`）。直接用它，比自己写增量、续传、替换都可靠。

Squirrel.Mac 只在正在运行的 App 有正式签名、且新包和它的签名要求一致时才工作，所以 ad hoc 的包还要靠现有的自写更新器。

## 设计

### 两条更新路径，启动时选一次

| 正在运行的 App | 用哪条 | 读什么 | 怎么验 |
| --- | --- | --- | --- |
| 有 Team ID 的正式签名 | Squirrel（新） | `turnery-feed-darwin-<arch>.json` | Squirrel 核对新包满足当前 App 的签名要求（designated requirement）；zip 和增量包各自核对 sha256、大小 |
| ad hoc 或没签名 | 自写更新器（现有，不改行为） | `turnery-update.json` | ed25519 签名 + sha256 + 大小 |

判断方法：启动后对自己的 `.app` 跑一次 `/usr/bin/codesign -dv`，输出里 `TeamIdentifier=` 后面不是 `not set`、也没有 `Signature=adhoc`，就是正式签名。只判断一次，结果缓存。

正式签名的 App **不会**退回自写更新器（D3）：如果更新源里的包没签名或换了团队，Squirrel 会拒绝，用户看到「检查更新失败」，不会装上。

### 更新源（Squirrel 的静态 JSON 格式）

每个架构一份，作为发布资产放在每个 release 里，App 读 `https://github.com/linjiejim/turnery/releases/latest/download/turnery-feed-darwin-<arch>.json`（测试时用环境变量 `TURNERY_FEED_URL` 指向别处，和现有的 `TURNERY_UPDATE_URL` 一样）。

```json
{
  "currentRelease": "0.15.1",
  "releases": [
    {
      "version": "0.15.1",
      "updateTo": {
        "version": "0.15.1",
        "name": "Turnery 0.15.1",
        "notes": "这一版的更新说明（和 turnery-update.json 的 notes 相同）",
        "pub_date": "2026-12-02T08:00:00.000Z",
        "url": "https://github.com/linjiejim/turnery/releases/download/turnery-v0.15.1/Turnery-0.15.1-mac-arm64.zip",
        "sha256": "…64 位十六进制…",
        "size": 131170888,
        "delta": {
          "from_version": "0.15.0",
          "url": "https://github.com/linjiejim/turnery/releases/download/turnery-v0.15.1/Turnery-0.15.1-from-0.15.0-mac-arm64.delta",
          "sha256": "…",
          "size": 4194304
        }
      }
    }
  ]
}
```

- `from_version` 对应正在运行的 App 的 `CFBundleVersion`。Turnery 的 `CFBundleVersion` 和 `CFBundleShortVersionString` 相同（都是 `x.y.z`）。
- `delta` 的四个键缺一个 Squirrel 就忽略它；`sha256`、`size` 格式不对也会被忽略（只记日志）。生成时就保证它们齐全、格式正确。
- 只放一个增量包，从上一个版本出发（D4）。

代码：`desktop/src/update/feed.ts`（纯函数，不 import electron）：

```ts
export type FeedDelta = { from_version: string; url: string; sha256: string; size: number }
export type FeedUpdate = { version: string; name: string; notes?: string; pub_date: string; url: string; sha256: string; size: number; delta?: FeedDelta }
export type Feed = { currentRelease: string; releases: { version: string; updateTo: FeedUpdate }[] }
export function buildFeed(update: FeedUpdate): Feed          // 校验字段，生成上面的结构
export function parseFeed(json: unknown): FeedUpdate         // App 先自己读一遍，拿到版本号给界面用
export const feedUrl = (arch: string) => string              // 默认地址；TURNERY_FEED_URL 优先
export function teamSigned(codesignOutput: string): boolean  // 解析 codesign -dv 的输出
```

### App 端（`desktop/src/main/updater.ts`）

对外接口（`supported`、`status`、`check`、`autoUpdate`、`setAutoUpdate`、`start`、`restart`、`installOnQuit`）不变，`main.ts` 和界面不用改。内部按启动时的判断分两条：

- 自写更新器：原样保留。
- Squirrel：
  1. `start()`：和现在一样先清掉 `.turnery-update/` 里上次留下的旧包（第一个签名版就是被自写更新器换上来的，旧包还留在那里），然后 `autoUpdater.setFeedURL({ url: feedUrl(arch), serverType: "json" })`。
  2. `check()`：先用 `net.fetch` 自己读一遍更新源，`parseFeed` 拿到版本号。不比当前新：手动检查时提示「已是最新版本」，结束。比当前新：状态设成 `downloading`（`percent: null`），调 `autoUpdater.checkForUpdates()`，由 Squirrel 下载、套用增量或下完整 zip、核对签名。
  3. `update-downloaded` → 状态 `ready`，手动检查时提示「已下载好，重启后生效」。`error` → 状态回 `idle`，手动检查时提示「检查更新失败：…」，自动检查只记日志。
  4. `restart()` → `autoUpdater.quitAndInstall()`。不点重启、正常退出时，由 Squirrel 在退出后安装（`installOnQuit()` 在这条路径上什么都不做）。
- 两条路径都保留 `cannotReplace()` 的检查（从 dmg 或隔离位置运行、没有写权限时不更新，并说明原因）。
- `electron-builder.yml` 的 `extendInfo` 加 `ElectronSquirrelPreventDowngrades: true`：Squirrel 不会装比当前旧的版本。

### 发版端

- `desktop/scripts/release.mjs`（CI 和本机 `npm run dist` 都用）：在写 `turnery-update.json` 的同时，用 `buildFeed` 给每个架构写一份 `turnery-feed-darwin-<arch>.json`（不带 `delta`）。**实施时改了：只给有团队签名的包写，见 D7。** 加两个参数：
  - `--keep-signature`：包已经有正式签名时不再 ad hoc 重签（给发版前签过名的包重新打包用）；必须带更新密钥（D11）；
  - `--delta-from <目录>`：目录里放着上一版发布出去的 `mac-arm64/Turnery.app`、`mac/Turnery.app`，有就为对应架构生成增量包并写进更新源。
- `desktop/scripts/binary-delta.mjs`：下载并缓存 Sparkle 官方发布包（固定版本和 sha256，缓存在 `~/Library/Caches/turnery-release/`），用里面的 `BinaryDelta create` 生成格式 4 的增量包，生成后立刻用 `BinaryDelta apply` 在临时目录里套一遍，结果必须和新包逐文件一致、`codesign --verify --deep --strict` 通过，否则不发这个增量包。增量包大于完整 zip 的一半也不发（不划算）。
- 增量包必须从**真正发布出去的那两个 .app** 生成：签名、公证、staple 之后，打 zip 之前的那份。（实施时细化：和用户手里的包逐字节一致的那份，见 D12；新包不满足上一版的签名要求时整个发版停下，见 D10。）

## 验收标准

1. 正式签名的 Turnery（本机构建 A）读到更新源里的新版本 B：后台下载，标题栏出现「重启以更新到 B」；点重启后 App 以 B 启动，`.app` 的 `CFBundleShortVersionString` 是 B，`codesign --verify --deep --strict` 通过。
2. 更新源带着从 A 出发的增量包时，A 只请求增量包、不请求 zip（本机 HTTP 服务器的访问日志为证），装好后同第 1 条。
3. 增量包损坏（sha256 对不上）时，同一次检查里改下完整 zip，最后同样装上 B。
4. 下载好之后不点重启、直接退出 Turnery，再打开就是 B。
5. 正式签名的 App 遇到 ad hoc 的新包：不安装，手动检查时提示失败；不会退回自写更新器。
6. ad hoc 的 App 照旧走自写更新器：现有 `npm test`（`src/update/*.test.ts`）全部通过；`release.mjs` 照旧写出 `turnery-update.json`，并多写两份更新源。（D7 之后：ad hoc 的包不写更新源，团队签名的包才写。）
7. `feed.ts`（`buildFeed`、`parseFeed`、`teamSigned`）和增量包大小门槛有单元测试，在 CI 的 desktop 任务里跑；`docs/distribution.md`、`desktop/README.md` 写明新的更新方式和发版步骤。（实施时 `parseFeed` 换成了宽松的 `feedVersion`，见 D8；`docs/distribution.md` 讲的是插件收录，不涉及，没改。）

1–5 需要正式签名的两个本机构建和本机 HTTP 服务器，在 PR 里写明怎么做和结果；CI 跑不了这几条。

## 决定

- **D1 用 Electron 自带的 `autoUpdater`（Squirrel.Mac）加静态 JSON 更新源，放在 GitHub Releases。** Squirrel.Mac 是 VS Code、Slack、GitHub Desktop 都在用的更新器，增量的应用部分直接用的是 Sparkle 的原版代码；增量、续传、签名核对、退出时安装都不用自己写。没选：electron-updater（分块差分只对手上有缓存 zip 的用户有效，从 dmg 安装的第一次更新照样整包，签名后重打 zip 还得重新生成分块清单，最后还是交给 Squirrel 装，用不上它的增量）；update.electronjs.org（不支持增量，多依赖一个外部服务，国内访问没把握）；自己写文件级增量（同样的事 Squirrel 已经做好了）。
- **D2 按正在运行的 App 有没有正式签名来选路径，ad hoc 继续用自写更新器。** Squirrel.Mac 要求正在运行的 App 有正式签名，0.14.x 这些 ad hoc 的老用户只能靠自写更新器把第一个签名版整包送过去；以后万一有没签名的构建，也还能自己更新。没选：直接删掉自写更新器（老用户就卡在 ad hoc 版上了）。
- **D3 正式签名的 App 不退回自写更新器。** 如果 Squirrel 拒绝了新包（没签名、换了团队），退回 ed25519 那条路就等于绕开了签名核对，两把钥匙里任意一把泄露都能推送更新。宁可这一版更新不了、提示失败。没选：Squirrel 失败就自动改走自写更新器。
- **D4 每个架构只发一个增量包，从上一版出发。** Squirrel 的静态 JSON 格式只取 `currentRelease` 那一条的 `updateTo`，一份更新源只能带一个 `delta`；大多数人开着自动更新，几天内就跟上了，落后多个版本的人下完整 zip。没选：按用户当前版本给不同的更新源地址（要多维护一组文件，收益小）。
- **D5 增量包用 Sparkle 官方的 `BinaryDelta`，格式 4，固定版本和 sha256。** Squirrel 内置的是 Sparkle 的应用代码，只认格式 3/4；Electron Forge 的增量工具（electron/forge#4417）还没合并发布，自己固定下载 Sparkle 发布包最直接。生成后先在本机套一遍、逐文件比对，才放心发。没选：等 Forge 的 npm 包；自己写 bsdiff。
- **D6 下载中不显示百分比。** Electron 45 的 `autoUpdater` 没有下载进度事件；`UpdateStatus` 里 `percent` 本来就可以是 `null`，界面已经处理了不显示百分比的情况。没选：去读 Squirrel 缓存目录里文件的大小来估进度（依赖 Squirrel 的内部目录结构，不稳）。

实施中新增的决定（2026-11-30，无人值守模式下自己定的，读 PR 的人可以推翻）：

- **D7 更新源只给有团队签名的包写，CI 的 ad hoc 草稿不带（取代设计里「CI 也写」）。** 正式签名的 App 不收 ad hoc 的 zip；要是有人直接发布了 CI 草稿，它每次检查都会下 125 MB 再拒掉。没有更新源时它读到 404，说「已是最新」。没选：照写，靠发版流程别出错。
- **D8 App 读更新源只取版本号（`feedVersion`），严格校验只在发版端（`buildFeed`）。** 已装出去的 App 比 Squirrel 更挑剔的话，以后更新源换个写法（比如增量包的格式变了）就会把它们卡住，而 Squirrel 本来会忽略增量包、改下 zip。没选：App 也按发版端的规则全量校验（原来的 `parseFeed`）。
- **D9 读不出签名时不当成「没签名」。** `codesign` 没跑起来或读不到包时，这次检查失败、下次再问，不走自写更新器；否则一个正式签名的 App 会绕开签名核对（违反 D3）。
- **D10 新包不满足上一版的签名要求时整个发版停下；增量包做不出来或核对不过，只是不发增量包。** 前者意味着已安装的 App 连完整 zip 也会拒；后者只是少省点流量（细化 D5 的「否则不发这个增量包」）。
- **D11 `--keep-signature` 必须带更新密钥。** zip 换了，`turnery-update.json`（ad hoc 的老版本靠它更新到第一个签名版）也得重新签，不然它们全部「SHA-256 和清单不符」。
- **D13 只给 Mach-O 文件单独签名（2026-12-01 补测增量包时发现）。** `@electron/osx-sign` 默认把 `.pak`、`.nib`、`.dat` 这些数据文件也单独签一遍，签名存进扩展属性，Sparkle 的 `BinaryDelta` 遇到就拒绝做增量包；这些文件本来就由框架的 `CodeResources` 覆盖。签名步骤不在本仓库，README 写明了这条要求。没选：做增量包前清掉扩展属性（会破坏签名）。
- **D12 发布的 App 本身不单独 staple，只 staple 外层的 dmg。** staple 会往包里加文件；只有这样，从 dmg 装的人、通过更新装的人手里的 App 才和做增量包用的那份逐字节一致，增量包对所有人都能套上。dmg 上的票覆盖里面的 App；zip 只给更新器用，不带隔离标记，Gatekeeper 不查。

## 实施清单

- [x] `desktop/src/update/feed.ts` + 单元测试（`buildFeed`、`feedVersion`、`signatureKind`/`teamSigned`、增量大小门槛；另有 `tree.ts` 的逐文件比对）
- [x] `updater.ts` 分两条路径；Squirrel 路径接 `autoUpdater` 的事件；`TURNERY_FEED_URL`
- [x] `electron-builder.yml`：`ElectronSquirrelPreventDowngrades`
- [x] `release.mjs`：写每个架构的更新源（只给团队签名的包）；`--keep-signature`、`--delta-from`
- [x] `scripts/binary-delta.mjs`：固定版本的 Sparkle `BinaryDelta`，生成 + 自检 + 签名要求检查
- [x] 本机验证验收 1–5：全部通过（2、3 在 2026-12-01 补测）
- [x] `desktop/README.md`（中英）更新；`docs/distribution.md` 不涉及
- [x] 收尾：状态改 done，补落地记录

## 落地记录

2026-11-30，分支 `worktree-squirrel-delta-updates`，无人值守（/yolo）完成，PR 开出、未合并、未发版。

**交付了什么**
- App 端：`updater.ts` 两条路径（D2）；正式签名的走 Squirrel.Mac + 每个架构一份静态 JSON 更新源，不退回自写更新器（D3）；更新源宽松读取（D8）；签名三态判断（D9）；重启安装失败会提示，已下载的版本保留，可以再点重启（Squirrel 记得下载过这一版，重新检查只会说没有新版本，Codex 审查指出）；已下载的版本以 Squirrel 报的为准。
- 发版端：`release.mjs` 的 `--keep-signature`（D11）、`--delta-from`（D10）；更新源只给团队签名的包（D7）；`scripts/binary-delta.mjs`（D5）。
- 测试：`src/update/feed.test.ts`，`npm test` 25 项全过；`npm run check` 通过。

**验证（本机，两个用本团队开发证书签名的测试构建 0.15.0 → 0.15.1，独立 bundle id，`LSEnvironment` 把主目录和更新源钉在 `/tmp`，本机 HTTP 服务器）**
- 验收 1：通过。点「重启以更新」约 3 秒装好 0.15.1，`codesign --verify --deep --strict` 通过，新版本由 ShipIt 重新启动。
- 验收 4：通过。不点重启直接退出，约 2 秒后装好，没有自己再启动。
- 验收 5：通过。给正式签名的 A 一个 ad hoc 的 B：Squirrel 下完后报「code failed to satisfy specified code requirement(s)」，不装，仍是 0.15.0，日志只记一次。
- 验收 6、7：通过（ad hoc 打包不写更新源；`--keep-signature` 不带密钥会报错）。
- 验收 2、3（增量包）：2026-12-01 Jim 同意运行 Sparkle 的 `BinaryDelta` 后补测，用 PR 最终代码（d6aad99）重新构建的 A、B，五个场景全部重跑通过。
  - `release.mjs --keep-signature --delta-from` 做出 50 KB 的增量包（完整 zip 131 MB；两个测试版只差版本号和签名，正常发版会是几 MB），自检（套回去逐文件比对、`codesign --verify`）通过。
  - 验收 2：A 只请求了 `.delta`，没请求 zip，Squirrel 日志「Applying delta update.delta」，退出后装好 0.15.1。
  - 验收 3：增量包改坏一个字节，Squirrel 报「Delta update from 0.15.0 could not be used」，同一次检查里接着下了 zip，点重启后装好并重新启动。
  - 第一次跑时 `BinaryDelta` 拒绝做增量包：签名时数据文件也被单独签了（D13）。`release.mjs` 按 D10 只是不发增量包、照常出了完整包；改成只签 Mach-O 后通过。
  - `checkPair` 的签名要求检查：签名版 B 满足 A 的要求，ad hoc 的 0.14.1 被拦。

**和计划不同的地方**：D7–D12；`parseFeed` 改为 `feedVersion`；`docs/distribution.md` 不涉及。

**已知、没修**
- 本机端到端测试抓到并修了：`--keep-signature` 读不到 `codesign -dv` 的输出（它写在 stderr）；更新出错的日志记两遍。
- 两轮独立审查：第一轮 P1 1 / P2 5，全部修掉；第二轮 P2 2（重复点击重启、spec 和代码不一致），已修。
- 没修：`install.ts` 里 `cannotReplace` 把 `/Volumes/` 下的路径都当成 dmg（装在外接盘上的 Turnery 不会自动更新），这是原来就有的，现在也挡住 Squirrel 路径；`checkPair` 在 `release.mjs` 里会跑两遍（多花几十秒，无害）；重启安装失败那条提示只读过代码，没有真正触发过。
- 第一个签名版只能由自写更新器整包送到 0.14.x 用户手上（D2），它的更新源不带增量包；从第二个签名版起才有增量包。
