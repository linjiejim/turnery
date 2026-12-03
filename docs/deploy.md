# 部署

网站是纯静态站：`app/dist/` 加上烘焙好的 `app/public/models/`（构建时会一起拷进 `dist/models/`）。没有后端：工作台的 CAD 内核在浏览器里跑；2026-11-22 去掉网页上的对话和分享以后，也不再有 API（见下面的「历史」）。

## 构建

```bash
cd app
npm ci --registry=https://registry.npmmirror.com
npm run check     # 类型检查、lint、设计守卫
npm run build     # 产出 app/dist，最后一步生成每个页面的 HTML、sitemap.xml 和 robots.txt
```

模型只有在改了 `models/` 之后才需要重新烘焙（`npm run bake`，需要 Python 环境，见 `docs/dev/models.md`）。烘焙结果提交在仓库里，所以只改前端时不需要 Python。

## 线上：GitHub Pages

站点在 <https://turnery.linjiejim.com>，托管在 GitHub Pages（2026-12-01 从 jim-server 搬过来，和 design.linjiejim.com 一样）。DNS 在腾讯云 DNSPod：`turnery` 是 `CNAME → linjiejim.github.io.`；自定义域名、HTTPS 在仓库 Settings → Pages 里。

- push 到 `main`（改了 `app/**` 或工作流本身）时，`.github/workflows/deploy.yml` 跑 `npm ci` → `npm run build`，不再重复测试：检查和测试在 PR 上已经跑过。
- 整理成 Pages 的产物（见下面的「GitHub Pages」），上传并发布。
- 最后检查首页、一个深层路由、英文页和模型索引都返回 200，深层路由拿到的是它自己的 canonical。

测试分三档：

| 什么时候 | 跑什么 | 工作流 |
| --- | --- | --- |
| 每个 PR（只改 `docs/`、`*.md` 的除外） | 桌面版检查。改了 `app/` 再加：类型、lint、设计守卫、单测，和冒烟 e2e（所有页面和功能测试，每个方向的第一节课，第一个零件和第一个装配体拆解）加上改到的课程和拆解，分 3 个任务并行 | `ci.yml` |
| PR 改了所有课程共用的东西（渲染、播放器、课程和拆解页、走课的测试本身、依赖、`ci.yml`）；手动对分支运行 CI | 完整 e2e：每节课逐步走完、每个拆解，分 6 个任务并行 | `ci.yml` |
| 每晚 02:00（北京时间）在 `main` 上（`main` 没变就跳过）；手动 | 完整 e2e，分 6 个任务。发桌面版（`turnery-v*` 标签）时不再重跑，只核对最近一次是否通过，没通过就不出草稿 | `e2e-full.yml` |

按改动选测试的规则在 `app/e2e/select.mjs`；测试逐条轮流分给各个任务（`app/e2e/shard.mjs`），长课不会挤在同一个任务里。

夜里的完整 e2e 失败，说明 `main` 上有改动弄坏了某节课：修好，或者按下面回滚。

回滚：在 Actions → Deploy 对旧提交 Run workflow，或者在 `main` 上 revert。

### GitHub Pages

Pages 不能配响应头，所以原来在服务器上做的事要么交给 Pages，要么在构建产物里解决（`deploy.yml` 的「Prepare Pages artifact」一步）：

- **类型和压缩**：Pages 自己给 `.glb` 返回 `model/gltf-binary`、`.wasm` 返回 `application/wasm`，并按需 gzip，所以 `precompress.mjs` 生成的 `.br` / `.gz` 在上传前删掉（Pages 不会用它们）。23 MB 的 OpenCascade wasm 走 gzip 约 7 MB，比原来的 brotli（5 MB）大一些。
- **缓存**：Pages 对所有文件都是 `Cache-Control: max-age=600`。带哈希的资源不再是长期缓存；`/version.json` 最多晚 10 分钟看到新版本，「新版本已发布」的提示随之最多晚 10 分钟。
- **不带斜杠的页面地址**：预渲染的页面是 `<页面>/index.html`，Pages 对 `/learn/lesson/revolve` 会先 301 到带斜杠的地址，而 canonical 不带斜杠。所以每个 `<页面>/index.html` 旁边再放一份 `<页面>.html`，Pages 直接用它回答 canonical 地址。
- **未知路由**：`404.html` 是首页那份，单页应用接手路由（状态码是 404，内容照常）。
- **建模内核的国内镜像**：国内访问 Pages 走东京节点，实测约 50 KB/s，工作台第一次打开要等两分多钟。所以时区在大中华区（上海、香港、澳门、台北；机器的时区不一定照实设，深圳的 Mac 也可能是台北）的访客先从 npmmirror 下载 `replicad-opencascadejs` 的 npm 包（15 MB，国内实测 11 MB/s），在浏览器里解出 wasm，和网站自带那份的大小、SHA-256 都对上才用；8 秒没有响应、中途卡住 15 秒、校验不过、浏览器不支持解压，就退回 Pages 上自带的那份。其他地区先用自带的，失败再试镜像。桌面版（`turnery://`）和本机开发（http）只用自带的。npmmirror 的单文件接口只给白名单里的包用，所以取整个包。升级 `replicad-opencascadejs` 不用改别处：镜像地址、包内路径、大小和哈希都在构建时从装好的包算出来（`vite.config.ts` 的 `KERNEL_MIRROR`，`src/studio/kernel-wasm.ts`）。

### 每个页面一份 HTML

网站是单页应用，微信、X 和搜索引擎的爬虫不运行 JavaScript，只看 HTML 里的 `<title>` 和 meta。所以 `npm run build` 的最后一步（`app/scripts/prerender.mjs`）把 `dist/index.html` 复制成每个页面一份，写入：

- 这一页的 `<title>` 和 description
- canonical 链接
- Open Graph / Twitter 标签：绝对地址，分享图中文页是 `/og.png`、英文页是 `/og-en.png`（由 `docs/brand/social-card.html` 生成），都是 1200×630

| 文件 | 页面 |
| --- | --- |
| `dist/index.html` | 首页，也是未知路由的回落页 |
| `dist/<页面>/index.html` | `studio`、`desktop`，以及学习栏目的 `learn`、`learn/teardown`、`learn/atlas`、`learn/glossary` |
| `dist/learn/<章>/index.html` | 每一章（大纲的模块，如 `learn/1.2`） |
| `dist/learn/lesson/<id>/index.html` | 每节已注册的课 |
| `dist/learn/card/<编号>/index.html` | 每张图文卡 |
| `dist/learn/teardown/<id>/index.html` | 每个烘焙好的模型 |
| `dist/en/…/index.html` | 上面每个页面的英文版（`/en`、`/en/learn`、`/en/learn/lesson/<id>`……），和中文版用 `hreflang` 互指 |
| 旧地址 `dist/lesson/<id>/`、`card/<编号>/`、`teardown/`、`teardown/<id>/`、`atlas/`、`glossary/`（也有 `/en` 的） | 2026-11-30 学习栏目搬到 `/learn` 下之前的地址。内容是新页面那份，`canonical` 指向新地址，不进 sitemap；浏览器里由前端换到新地址，查询参数和 `#` 原样带上（`src/lib/learn-paths.ts`） |
| `dist/sitemap.xml`、`dist/robots.txt` | 上面除了旧地址以外的全部页面 |

用 `curl -s https://turnery.linjiejim.com/learn/lesson/revolve | grep '<title>'` 验证，应该看到这节课的标题。

### 旧地址

学习栏目搬家（2026-11-30）以后，旧地址靠上面的预渲染副本加前端跳转。Pages 不能配 301，所以这些副本要一直留着。

### 可选登录和进度同步（账号中心）

学习进度可以登录后同步，用 Jim 各门课共用的账号中心 <https://account.jimlin.me>。账号服务、协议、课程登记表和这里用的客户端核心都在 [jim-learn](https://github.com/linjiejim/jim-learn)；这里只有 `app/src/auth/`：界面、中英文和进度的对接。构建时没有 `VITE_ACCOUNT_BASE` 就是纯本地，不显示登录，登录的代码也不进包。打开它要两步：

1. jim-learn 的 `courses.ts` 已经登记了 Turnery（`https://turnery.linjiejim.com`），从 jim-learn 部署一次账号服务，登记才生效（步骤见 jim-learn 的 [docs/deploy.md](https://github.com/linjiejim/jim-learn/blob/main/docs/deploy.md)）。
2. 本仓库 Settings → Secrets and variables → Actions → Variables 新增 `VITE_ACCOUNT_BASE = https://account.jimlin.me`，再部署一次（`deploy.yml` 的构建步骤会读它）。

同步的是 `done`：大纲编号、拆解的模型 id、工作台练习（`practice:<id>` 在账号中心记成 `practice/<id>`），各带完成时间。「上次看到哪」只留在本机（以前的小测记录还在本机，不再读）。

本地开发：`npm run dev` 纯本地，不连账号服务。联调登录和同步用 `app/` 下的 `npm run dev:account`：它用 jim-learn 带的 `jim-learn-account` 起本地账号中心（<http://127.0.0.1:8787>，零依赖，已登记 `http://localhost:5287`，数据存在 `app/.account.sqlite`），再带着 `VITE_ACCOUNT_BASE` 跑 vite。

### 历史：jim-server（到 2026-12-01）

2026-12-01 以前网站在 jim-server 上：Caddy 从 `/srv/turnery/current` 发静态文件（先找 `{path}/index.html`，再回落到 `/index.html`；显式给 `.glb` 设 `model/gltf-binary` 并压缩；`/assets/*` 长期缓存、`/models/*` 缓存 1 小时、页面 `no-cache`），部署是 rsync 到 `/srv/turnery/releases/<sha7>` 再切软链。搬到 GitHub Pages 时这些都撤掉了，服务器上不再有 Turnery 的任何东西。

- **旧域名**：项目改过两次名（2026-11-08 FeatureTree → Arbor，2026-11-10 → Turnery）。`arbor.linjiejim.com` 和 `featuretree.linjiejim.com` 曾经用 `moved.html`（`app/public/moved.html`、`src/lib/moved.ts`）把旧域名上的本地进度带到新域名，2026-12-01 两个旧域名下线，这一页不再有人访问。`app/scripts/move-to-turnery.sh` 是当时的搬迁脚本，只剩记录作用。
- **工作台 API**：网页工作台原来的对话建模和分享链接由 `app/server`（进程 `turnery-api`）提供，2026-11-22 去掉（`docs/specs/2026-11-22-web-without-chat.md`），服务器上的残留由 `app/scripts/retire-api.sh` 清理过；旧的分享链接 `/studio/s/:id` 不再可用。

## 体积参考

| 内容 | 大小 |
| --- | --- |
| 首页入口 JS | 约 177 KB（gzip） |
| three.js 分块 | 约 178 KB（gzip），长期缓存 |
| 每节课 | 4–10 KB（gzip），按需加载 |
| 一个零件的一组参数（含全部步骤） | 40–750 KB（未压缩） |
| 全部烘焙模型 | 约 14 MB，按需加载，只下载看到的那组 |

面向国内用户时，把静态资源放在国内可访问的节点上，不要依赖 jsDelivr、unpkg 这类境外 CDN。
