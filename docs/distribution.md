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

Codex 还总是在插件自己的目录里启动 MCP 服务（写不写 `cwd` 都一样，Codex CLI 0.162 实测），而 `turnery mcp` 按工作目录解析相对路径，零件会存进插件缓存、更新时被删。所以启动脚本发现自己在插件目录里时先切到 `~/.turnery/projects`，skill 也要求 agent 传绝对路径。

## 官方目录

用户用本仓库的市场就能装（Claude Code、Codex 和 WorkBuddy 都实测能装），MCP Registry 已登记（见下）。要不要再提交 Claude 目录、OpenAI 目录和 WorkBuddy 连接器市场，以及提交要准备的材料，见 [#108](https://github.com/linjiejim/turnery/issues/108)。

## 发布 turnery-mcp 到 npm

WorkBuddy 连接器和 MCP Registry 都靠 `npx -y turnery-mcp` 起服务。包里只有一个找 Turnery.app 再转交 stdio 的脚本。

**它的版本号和 Turnery 的发版无关**，自己从 1.0.0 开始编号：包里没有一行东西随发版改变，工具集和行为都在 App 里，App 自动更新后下次起服务就是新的。所以发版清单里没有它，只有 `bin/turnery-mcp.js` 真的改了才 bump 再发一次。三处版本号（`package.json`、`server.json` 顶层和 `packages[0]`）要一致，`pack.mjs --check` 单独核对这一组：MCP Registry 只接受 `server.json` 里的版本在 npm 上已经存在的提交。

```bash
cd packages/turnery-mcp
npm publish --access public --auth-type=web
```

`--auth-type=web` 不能省。npm 账号的 2FA 用的是 passkey，而 `npm publish` 不带它时会停在 `Enter OTP:` 要一个 authenticator app 的六位码——passkey 不产生码，这个提示永远填不上；网页登录拿到的 token 也不被接受发布，会直接 403 要求「2FA 或带 bypass 的 granular token」。加上它就走浏览器确认（Touch ID），不需要码。

发完 `npm view` 会有几分钟显示 `0.0.0-stage`、`"stub": true`、描述写着 staged publishing placeholder。**这是 npm 自己的分阶段发布，不是被人抢注**（看 `maintainers` 是自己就对了），等几分钟真包才上线。`npm deprecate` 这类针对具体版本的操作要等上线之后才找得到版本。

发完在一个空目录里试 `npx -y turnery-mcp`，应该停在等输入（它在等 MCP 客户端），Ctrl-C 退出。

## WorkBuddy 插件

WorkBuddy 的插件系统兼容 Claude Code 格式，「插件」页点 **+** 加市场 `linjiejim/turnery` 就能装。连接器（`connectors/workbuddy/`）是给官方连接器市场的，`node connectors/workbuddy/pack.mjs` 打包，上架步骤见 [#108](https://github.com/linjiejim/turnery/issues/108)。

## MCP Registry

已登记 `io.github.linjiejim/turnery`。核对：

```bash
curl -s "https://registry.modelcontextprotocol.io/v0/servers?search=turnery"
```

启动包改了要重新登记时：

```bash
brew install mcp-publisher
cd packages/turnery-mcp
mcp-publisher login github   # 设备码流程，证明对 io.github.linjiejim 命名空间的所有权
mcp-publisher publish
```

登记的是启动包的版本，不是 Turnery 的版本，所以这一步也只在启动包自己改了时重做。

## 发版时一起改的版本号

`desktop/package.json`（和 lock）、`plugin/.claude-plugin/plugin.json`、`plugin/plugin.json`。`packages/turnery-mcp/` 不在这里面（见上面「发布 turnery-mcp 到 npm」）。改完跑：

```bash
node connectors/workbuddy/pack.mjs --check
```

这个检查现在要手动跑，发版工作流（`turnery-release.yml`）只核对 tag 和 `desktop/package.json`。Codex、WorkBuddy 和 Claude Code 的插件用户 `marketplace update` 就拿到新版；npm 和 MCP Registry 不用动，`npx -y turnery-mcp` 起的还是 App 里的服务。

`desktop/update-policy.json` 不是每版都改：只有这一版修了安全漏洞或者会弄坏文件的 bug，才把它的 `minimum` 提到这一版，已安装的老版本就必须先更新才能再用（agent 的工具也会停）。发版工作流不用另配，`release.mjs` 在 `sign` 任务里读它。做法和限制见 [desktop/README.zh-CN.md「强制更新」](../desktop/README.zh-CN.md#强制更新)。
