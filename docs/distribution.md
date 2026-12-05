# 插件和市场收录

Turnery 的 agent 接入只有一样东西：`turnery mcp`（本机 stdio MCP 服务，在 Turnery.app 里）加上 `build-part` skill。各平台的包都从这两样生成，不另写一份。

| 包 | 位置 | 给谁 |
| --- | --- | --- |
| 插件 | `plugin/` | Claude Code（`.claude-plugin/plugin.json` + `.mcp.json`）、Codex / ChatGPT（`plugin.json` + `mcp.json`）、WorkBuddy / CodeBuddy（读 Claude 那套） |
| 插件市场 | `.claude-plugin/marketplace.json` | 三家都能直接 `marketplace add linjiejim/turnery` |
| npm 启动器 | `packages/turnery-mcp/` | `npx -y turnery-mcp`：WorkBuddy 连接器、MCP Registry、其他客户端 |
| npm 占名包 | `packages/turnery-npm-name/` | 不给谁用：只是占住 `turnery` 这个名字，免得别人发包，而 `npm i turnery` 是看到这个词的人第一个会试的东西。只有 README，**故意不带 `bin`**（`turnery setup --link` 已经把真 CLI 放在 PATH 上，第二个同名的会跟它打架）。已 `npm deprecate`，装的人在终端里直接看到去哪装 App。不进任何发版清单 |
| WorkBuddy 连接器 | `connectors/workbuddy/` | WorkBuddy 官方连接器市场，`pack.mjs` 打包 |

为什么 Claude 和 Codex 各有一份 MCP 配置：Claude Code 展开 `${CLAUDE_PLUGIN_ROOT}`（WorkBuddy 的文档说它也展开），Codex 不展开（会报 No such file or directory），它要 `mcp.json` 里写 `./scripts/...`。两份都指向同一个 `scripts/turnery-mcp.sh`。

Codex 还总是在插件自己的目录里启动 MCP 服务（写不写 `cwd` 都一样，2026-11-17 用 Codex CLI 0.162 实测），而 `turnery mcp` 按工作目录解析相对路径，零件会存进插件缓存、更新时被删。所以启动脚本发现自己在插件目录里时先切到 `~/.turnery/projects`，skill 也要求 agent 传绝对路径。

## 现状（2026-12-05）

| 平台 | 用户自己装 | 官方收录 | 卡在哪 |
| --- | --- | --- | --- |
| Claude Code / Claude | ✓ 本仓库市场 | 暂不提交 | 见下 |
| Codex / ChatGPT | ✓ 本仓库市场（Codex CLI 0.162 实测能装、能起服务） | 走不通 | 本地 MCP 插件只收白名单合作方 |
| WorkBuddy | ✓ 本仓库市场（WorkBuddy 5.3 自带 CLI 实测能装；会话里起服务还没实测） | 暂不提交 | 见下 |
| MCP Registry | — | ✓ 已登记 `io.github.linjiejim/turnery@1.0.0` | — |

**2026-12-05 决定：Claude 目录和 WorkBuddy 连接器市场都先不提交。** 两家用本仓库市场都装得上，官方收录只是多一个被搜到的入口，而代价是一边要付费 claude.ai 账号加人工 policy hold、一边要个人实名认证加约 7 个工作日审核，且连接器里的 skill 一改就要重交。MCP Registry 已经把「不等人工审就能被搜到」这件事办了。想做的时候材料都在下面各节里，连接器的提交说明也写好了，照着走就行。

## 前置：发布 turnery-mcp 到 npm

WorkBuddy 连接器和 MCP Registry 都靠 `npx -y turnery-mcp` 起服务。包里只有一个找 Turnery.app 再转交 stdio 的脚本。

**它的版本号和 Turnery 的发版无关**，自己从 1.0.0 开始编号：包里没有一行东西随发版改变，工具集和行为都在 App 里，App 自动更新后下次起服务就是新的。所以发版清单里没有它，只有 `bin/turnery-mcp.js` 真的改了才 bump 再发一次。三处版本号（`package.json`、`server.json` 顶层和 `packages[0]`）要一致，`pack.mjs --check` 单独核对这一组：MCP Registry 只接受 `server.json` 里的版本在 npm 上已经存在的提交。

```bash
cd packages/turnery-mcp
npm publish --access public --auth-type=web
```

`--auth-type=web` 不能省。npm 账号的 2FA 用的是 passkey，而 `npm publish` 不带它时会停在 `Enter OTP:` 要一个 authenticator app 的六位码——passkey 不产生码，这个提示永远填不上；网页登录拿到的 token 也不被接受发布，会直接 403 要求「2FA 或带 bypass 的 granular token」。加上它就走浏览器确认（Touch ID），不需要码。

发完 `npm view` 会有几分钟显示 `0.0.0-stage`、`"stub": true`、描述写着 staged publishing placeholder。**这是 npm 自己的分阶段发布，不是被人抢注**（看 `maintainers` 是自己就对了），等几分钟真包才上线。`npm deprecate` 这类针对具体版本的操作要等上线之后才找得到版本。

发完在一个空目录里试 `npx -y turnery-mcp`，应该停在等输入（它在等 MCP 客户端），Ctrl-C 退出。

## Claude 目录（claude.ai、Cowork、Claude Code）

一次提交，三处都能搜到。官方市场 `claude-plugins-official` 不收外部提交，进的是目录（标 Community / Verified）。

1. 需要付费 claude.ai 账号（Pro / Max / Ultra 自己就能交），并在 claude.ai 连上 GitHub（能推 `linjiejim/turnery` 的账号）。
2. 本地自查：`claude plugin validate ./plugin --strict`。
3. 打开 <https://claude.ai/directory/manage> → **Submit new** → **Plugin bundle**。
   - Repository：`linjiejim/turnery`
   - Plugin path：`plugin`
   - Branch：留空（跟 main）
4. **Validate**。目录展示的介绍读 `plugin/README.md` 和 `plugin/.claude-plugin/plugin.json`。
5. Data handling：插件不读也不存个人数据；除了本机 `127.0.0.1` 不连别的服务；零件文件存在用户自己的目录里。如实写上两点：`turnery mcp` 会在 App 没开时把它打开；App 里可选的内置助手（插件不用它）会把对话和当前零件发给用户自己配置的模型服务，密钥存在 `~/.turnery/providers.json`。
6. Compliance 勾四项 → **Submit for review**，保留默认的 GitHub push webhook。

预计会被「Policy hold」转人工：`scripts/turnery-mcp.sh` 里用了 `$TURNERY_BIN`、`$HOME`，还调用插件目录外的 Turnery.app。这是插件的本意，`plugin/README.md` 的「What it runs and connects to」写清楚了，等人工看就行，不是拒绝。

上架后：claude.ai 网页聊天不加载本地 MCP，只有 skill；Cowork 在本机跑时加载；Claude Code 里显示为 `turnery@synced`。之后发版改了 `version` 推到 main，门户会自动扫新版本。

## OpenAI 目录（ChatGPT 和 Codex 共用）

2026-07 起 ChatGPT 的 app 目录并进了插件目录，ChatGPT 和 Codex 用同一个。Turnery 是本地 stdio MCP，在 OpenAI 那边属于「Desktop only」插件：

- 只能在 ChatGPT 桌面端安装，只在本机运行的会话里能用；
- **只收白名单合作方**：要把 OpenAI Platform 组织 ID 发给 OpenAI 的对接人，等对方把组织加白，才能在门户里提交。没有对接人就走不通；
- 加白后：<https://platform.openai.com> 完成个人身份验证 → Plugins → Create plugin → **Skills only** → Upload ZIP（把 `plugin/` 整个打包，`mcp.json` 在里面）。还要准备 website / support / privacy / terms 四个 HTTPS 链接、5 个正例 3 个反例、一段演示录屏。

在那之前，Codex 用户用本仓库市场就能装（README 里的两条命令），装好就有 MCP 服务和 skill。`plugin/plugin.json` 里的 `extensions.com.openai.interface` 决定 Codex 插件列表里显示的名字、简介、图标和示例提示。

## WorkBuddy

**插件（不用审核，已经能用）**：WorkBuddy 的插件系统兼容 Claude Code 格式，「插件」页点 **+** 加市场 `linjiejim/turnery` 就能装。自带 CLI 实测能装；在 WorkBuddy 会话里让它调一次 `guide`，确认服务真的起来了。

**官方连接器市场**（<https://open.workbuddy.cn>）：个人认证就能上架连接器。

1. ~~先完成上面的 npm 发布~~ ✓ `turnery-mcp@1.0.0` 已在 npm（2026-12-05）。
2. 注册开放平台，做个人认证。
3. 打包：`node connectors/workbuddy/pack.mjs`，得到 `connectors/workbuddy/dist/turnery-workbuddy-<版本>.zip`（`connector-meta.json`、`mcp.json`、`icon.png`、`skills/build-part/SKILL.md`）。
4. 开放平台 → 连接器 → 新建，选 **MCP + Skill**，上传或照 zip 里的内容填写，在测试环境里连一次。
5. 提交审核：安全扫描 → AI 审核 → 人工抽检，网上的实测说法是 7 个工作日左右。通过后是「待发布」，自己点发布才上架。

审核员很可能没有 Mac 或没装 Turnery，提交说明里要把这件事说在前面。可以直接用这段：

```text
Turnery 是一个 macOS 桌面应用（参数化 CAD），这个连接器只是把它内置的本地 MCP 服务接进
WorkBuddy。审核要点：

1. 仅支持 macOS。审核环境如果不是 Mac，连接器会在 stderr 里提示去哪安装，不会报别的错。
2. 复现步骤：从 https://github.com/linjiejim/turnery/releases/latest 下载 Turnery.app，
   拖进「应用程序」并打开一次（首次打开需要在「系统设置 → 隐私与安全性」里允许），然后在
   WorkBuddy 里启用本连接器，让它调用一次 guide 工具，会返回中文的建模指南全文。
3. 不需要注册账号，不需要 API key，没有任何付费内容。
4. 网络行为：连接器用 npx 拉起 npm 上的 turnery-mcp 这个启动包（源码见
   https://github.com/linjiejim/turnery/tree/main/packages/turnery-mcp ，只有 20 行），
   它找到本机的 Turnery.app 并把 stdio 交给 App 内置的 MCP 服务。除了本机 127.0.0.1
   不连任何服务器，零件文件存在用户自己选的目录里。
5. 数据：不读取也不上传个人数据。App 里有一个可选的内置助手（本连接器不使用它），只有用户
   自己配置了模型服务时才会把对话和当前零件发给用户自己填的那个服务，密钥存在本机
   ~/.turnery/providers.json。
```

连接器的 MCP 写的是不锁版本的 `npx -y turnery-mcp`，Turnery 发版一般不用重交连接器；但连接器里的 skill 是提交时的那份，`build-part` 改了要重新打包、重交审核。

## MCP Registry

**已登记**（2026-12-05）：`io.github.linjiejim/turnery@1.0.0`，状态 active。核对：

```bash
curl -s "https://registry.modelcontextprotocol.io/v0/servers?search=turnery"
```

当时的步骤，重做时照这个来：

```bash
brew install mcp-publisher
cd packages/turnery-mcp
mcp-publisher login github   # 设备码流程，证明对 io.github.linjiejim 命名空间的所有权
mcp-publisher publish
```

登记的是启动包的版本，不是 Turnery 的版本，所以这一步也只在启动包自己改了时重做。

## 发版时一起改的版本号

`desktop/package.json`（和 lock）、`plugin/.claude-plugin/plugin.json`、`plugin/plugin.json`。`packages/turnery-mcp/` 不在这里面（见上面「前置」一节）。改完跑：

```bash
node connectors/workbuddy/pack.mjs --check
```

这个检查现在要手动跑，发版工作流（`turnery-release.yml`）只核对 tag 和 `desktop/package.json`。Claude 目录跟 main 自动扫；Codex、WorkBuddy 插件用户 `marketplace update` 就拿到新版；WorkBuddy 连接器只在 skill 改了时重交；npm 和 MCP Registry 不用动，`npx -y turnery-mcp` 起的还是 App 里的服务。
